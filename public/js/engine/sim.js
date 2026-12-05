// 市场模拟：顾客选择（多项 logit + 产能/库存约束 + 排队等待）。
// 纯函数：给定商圈客流和各商家报价，返回各商家的销量明细。去掉 AI 也完全成立。
import { SLOTS, SEGMENTS, SEGMENT_IDS, CATEGORIES, QUALITY, PORTION } from './data.js';

// 每个时段每类客群"想吃一顿"的概率（正餐 / 饮品零食）
export const NEED = {
  meal: {
    morning:   { worker: 0.65, office: 0.45, student: 0.55, auntie: 0.5, commuter: 0.45, nightowl: 0 },
    lunch:     { worker: 0.92, office: 0.75, student: 0.6, auntie: 0.3, commuter: 0.35, nightowl: 0.4 },
    afternoon: { worker: 0.06, office: 0.06, student: 0.12, auntie: 0.06, commuter: 0.08, nightowl: 0.1 },
    dinner:    { worker: 0.78, office: 0.45, student: 0.5, auntie: 0.3, commuter: 0.35, nightowl: 0.5 },
    night:     { worker: 0.3, office: 0.15, student: 0.25, auntie: 0.02, commuter: 0.1, nightowl: 0.5 },
  },
  snack: {
    morning:   { worker: 0.03, office: 0.12, student: 0.1, auntie: 0.02, commuter: 0.08, nightowl: 0 },
    lunch:     { worker: 0.05, office: 0.38, student: 0.42, auntie: 0.03, commuter: 0.08, nightowl: 0.2 },
    afternoon: { worker: 0.08, office: 0.45, student: 0.55, auntie: 0.06, commuter: 0.12, nightowl: 0.3 },
    dinner:    { worker: 0.05, office: 0.25, student: 0.38, auntie: 0.03, commuter: 0.1, nightowl: 0.25 },
    night:     { worker: 0.05, office: 0.1, student: 0.3, auntie: 0.01, commuter: 0.05, nightowl: 0.3 },
  },
};
// 不在附近吃（外卖、回家、别的街）的吸引力
export const OUTSIDE_U = { meal: -0.15, snack: 0.05 };
export const ATTACH = { worker: 0.3, office: 0.3, student: 0.35, auntie: 0.12, commuter: 0.2, nightowl: 0.6 };

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// 一个商家（玩家或对手）在某客群眼中的效用分解
export function utilityParts(seller, segId, slotId, wait) {
  const seg = SEGMENTS[segId];
  const cat = CATEGORIES[seller.cat];
  const fit = (cat.slotFit[slotId] || 0) * (cat.aff[segId] || 0);
  const q = QUALITY[seller.quality];
  const p = PORTION[seller.portion];
  const price = seller.price * (seller.priceMultBySeg?.[segId] ?? 1);
  const relPrice = price / (cat.ref * seg.wealth);
  const parts = {
    fit: Math.log(Math.max(0.005, fit)),
    quality: seg.aq * (q.taste + (seller.tastePenalty || 0) + (seller.perceived || 0)) * 0.9,
    rep: seg.aq * ((seller.rep - 50) / 50) * 0.55,
    // 两层价格感：和同品类行情比（贵不贵），和自己的心理价位比（吃不吃得起）
    price: -seg.bp * (relPrice - 1) - seg.bp * 0.5 * Math.max(0, Math.log(price / (cat.kind === 'snack' ? seg.snackBudget : seg.budget))),
    wait: -seg.bw * wait * (1 - (seller.waitPerceived || 0)),
    portion: seg.port * cat.portionMatters * p.val * 0.35,
    bonus: (seller.utilBonus?.[segId] || 0) + (seller.utilBonusAll || 0),
  };
  parts.total = parts.fit + parts.quality + parts.rep + parts.price + parts.wait + parts.portion + parts.bonus;
  return parts;
}

export function satisfaction(seller, segId, wait) {
  const seg = SEGMENTS[segId];
  const cat = CATEGORIES[seller.cat];
  const q = QUALITY[seller.quality];
  const p = PORTION[seller.portion];
  const price = seller.price * (seller.priceMultBySeg?.[segId] ?? 1);
  const rel = price / (cat.ref * seg.wealth);
  let s = 0.6
    + 0.16 * seg.aq * (q.taste + (seller.tastePenalty || 0) + (seller.perceived || 0) * 0.5)
    + 0.06 * seg.bp * (1 - rel)
    + 0.08 * seg.port * cat.portionMatters * p.val
    - 0.25 * seg.bw * Math.max(0, wait - 2)
    + (seller.satBonus?.[segId] || 0);
  return clamp(s, 0.05, 1);
}

function serviceRate(seller) {
  // 每小时能出多少份：老板 1 人 + 帮工（帮工效率 0.85）× 设备倍率
  const people = 1 + (seller.staff || 0) * 0.85;
  return (3600 / CATEGORIES[seller.cat].prepSec) * people * (seller.capMult || 1);
}

function waitMinutes(lambdaPerHour, mu, prepSec) {
  const rho = clamp((lambdaPerHour * 1.6) / mu, 0, 0.985); // 高峰集中系数 1.6
  return Math.min(30, (60 * rho) / (mu * (1 - rho)) + prepSec / 60);
}

/**
 * @param market { passers: {slot:{seg:n}}, niches: [{id, slot, count, seg, sellerId}] , rainFactor:{sellerId: m} }
 * @param sellers 商家数组（见 game.js 的 buildSellerOffer）
 * @param rng 若为 null 则返回期望值（用于预估）
 */
export function simulateDay(market, sellers, rng) {
  const res = {};
  for (const s of sellers) {
    res[s.id] = {
      id: s.id, served: 0, demand: 0, lostQueue: 0, lostSoldOut: 0, revenue: 0, addonRevenue: 0, addonUnits: 0,
      bySeg: {}, regularVisits: {}, regularMissed: {}, slots: {}, toRivals: {}, satSum: 0, waitSum: 0, nicheServed: {},
      stockLeft: s.stock, soldOutAt: null,
    };
    for (const g of SEGMENT_IDS) res[s.id].bySeg[g] = { served: 0, anon: 0, sat: 0 };
  }
  const totals = { pool: {}, outside: 0 };
  // 团餐等预订单：早上先把货留出来（提前打包，不占用现场出餐）
  for (const n of market.niches || []) {
    if (!n.fixed) continue;
    const s = sellers.find(x => x.id === n.sellerId); if (!s || s.closed || !s.slots[n.slot]) continue;
    const r = res[s.id];
    const keep = Math.min(n.count, r.stockLeft);
    r.stockLeft -= keep; r.reserved = (r.reserved || 0) + keep; n._reserved = keep;
  }
  // 对每个商家记录：失去的顾客流向谁
  for (const slot of SLOTS) {
    const t = slot.id;
    const pass = market.passers[t] || {};
    for (const kind of ['meal', 'snack']) {
      const open = sellers.filter(s => CATEGORIES[s.cat].kind === kind && s.slots[t] && !s.closed);
      // 每个商家本时段需求（含熟客）
      const dem = {}; const segDem = {};
      for (const s of open) { dem[s.id] = 0; segDem[s.id] = {}; }
      let waits = Object.fromEntries(open.map(s => [s.id, CATEGORIES[s.cat].prepSec / 60]));
      let outside = 0, slotPool = 0;
      for (let iter = 0; iter < 4; iter++) {
        for (const s of open) { dem[s.id] = 0; segDem[s.id] = {}; }
        outside = 0;
        for (const g of SEGMENT_IDS) {
          const pool = (pass[g] || 0) * (NEED[kind][t][g] || 0) * (market.segMult?.[g] ?? 1);
          if (pool <= 0) continue;
          if (iter === 0) { totals.pool[g] = (totals.pool[g] || 0) + pool; slotPool += pool; }
          // 熟客：每天按频率来，若该店本时段开门且对他依然可接受，就优先来
          let regTotal = 0;
          const regBy = {};
          for (const s of open) {
            const R = s.regulars?.[g] || 0;
            if (R <= 0) continue;
            const slotShare = market.slotShare?.[g]?.[t] ?? 0;
            const want = R * SEGMENTS[g].freq * slotShare;
            const u = utilityParts(s, g, t, waits[s.id]).total;
            const keep = 1 / (1 + Math.exp(-(u + 2.2))); // 熟客忠诚 +2.2
            regBy[s.id] = want * keep; regTotal += want * keep;
          }
          const anon = Math.max(0, pool - regTotal);
          const outU = OUTSIDE_U[kind] + (market.outsideAdj?.[kind]?.[t] || 0);
          let denom = Math.exp(outU);
          const w = {};
          for (const s of open) {
            const u = utilityParts(s, g, t, waits[s.id]).total;
            w[s.id] = Math.exp(u) * clamp(s.awareness, 0.02, 1);
            denom += w[s.id];
          }
          for (const s of open) {
            const d = anon * w[s.id] / denom + (regBy[s.id] || 0);
            dem[s.id] += d; segDem[s.id][g] = { d, reg: regBy[s.id] || 0 };
          }
          outside += anon * Math.exp(outU) / denom;
        }
        // 用需求更新等待时间（阻尼）
        for (const s of open) {
          const mu = serviceRate(s);
          const nw = waitMinutes(dem[s.id] / slot.hours, mu, CATEGORIES[s.cat].prepSec);
          waits[s.id] = iter === 0 ? nw : waits[s.id] * 0.5 + nw * 0.5;
        }
      }
      totals.slot = totals.slot || {};
      (totals.slot[t] = totals.slot[t] || {})[kind] = { pool: slotPool, outside };
      // 产能与库存约束；抽样噪声
      for (const s of open) {
        const r = res[s.id];
        const mu = serviceRate(s);
        const rainM = market.rainFactor?.[s.id] ?? 1;
        let demand = dem[s.id] * rainM * (s.demandMult || 1) * (s.slotMult?.[t] ?? 1);
        if (rng) demand = rng.count(demand);
        const cap = mu * slot.hours * 0.78;
        const afterQueue = Math.min(demand, cap);
        const lostQueue = demand - afterQueue;
        const servedN = Math.min(afterQueue, r.stockLeft);
        const lostSold = afterQueue - servedN;
        if (lostSold > 0.5 && r.soldOutAt == null) r.soldOutAt = t;
        r.stockLeft -= servedN;
        r.served += servedN; r.demand += demand; r.lostQueue += lostQueue; r.lostSoldOut += lostSold;
        r.waitSum += waits[s.id] * servedN;
        r.slots[t] = { demand, served: servedN, lostQueue, lostSold, wait: waits[s.id], cap };
        // 按客群分摊
        const tot = Object.values(segDem[s.id]).reduce((a, b) => a + b.d, 0) || 1;
        const ratio = demand > 0 ? servedN / demand : 0;
        for (const g of Object.keys(segDem[s.id])) {
          const share = segDem[s.id][g].d / tot;
          const served = demand * share * ratio;
          const regShare = segDem[s.id][g].d > 0 ? segDem[s.id][g].reg / segDem[s.id][g].d : 0;
          const sat = satisfaction(s, g, waits[s.id]);
          const bs = r.bySeg[g];
          bs.served += served; bs.anon += served * (1 - regShare); bs.sat += sat * served;
          r.regularVisits[g] = (r.regularVisits[g] || 0) + served * regShare;
          r.regularMissed[g] = (r.regularMissed[g] || 0) + demand * share * (1 - ratio) * regShare;
          r.satSum += sat * served;
          const price = s.price * (s.priceMultBySeg?.[g] ?? 1);
          r.revenue += served * price;
          if (s.addonOn) {
            const add = served * (ATTACH[g] || 0.2) * (s.addonAttachMult || 1);
            r.addonUnits += add; r.addonRevenue += add * CATEGORIES[s.cat].addon.price;
          }
        }
      }
      // 记录玩家顾客流向（用于"被谁抢走了"）
      const me = open.find(s => s.isPlayer);
      if (me) {
        for (const s of open) if (!s.isPlayer) res[me.id].toRivals[s.id] = (res[me.id].toRivals[s.id] || 0) + dem[s.id];
      }
    }
  }
  // 小众需求（经营创意解锁的隐藏客群、团餐订单）——固定量、按约定价格
  for (const n of market.niches || []) {
    const s = sellers.find(x => x.id === n.sellerId);
    if (!s || s.closed || !s.slots[n.slot]) continue;
    const r = res[s.id];
    let d = n.count * (n.ignoreRain ? 1 : (market.rainFactor?.[s.id] ?? 1));
    if (rng && !n.fixed) d = rng.count(d);
    if (n.fixed) {
      const served = n._reserved || 0;
      r.served += served; r.revenue += served * (n.price ?? s.price);
      r.nicheServed[n.id] = (r.nicheServed[n.id] || 0) + served;
      r.satSum += served * (n.sat ?? 0.7);
      continue;
    }
    const spare = Math.max(0, (r.slots[n.slot]?.cap ?? serviceRate(s) * 2) - (r.slots[n.slot]?.served ?? 0));
    const served = Math.min(d, spare, r.stockLeft);
    r.stockLeft -= served; r.served += served; r.revenue += served * (n.price ?? s.price);
    r.nicheServed[n.id] = (r.nicheServed[n.id] || 0) + served;
    r.lostSoldOut += Math.max(0, Math.min(d, spare) - served);
    r.lostQueue += Math.max(0, d - spare);
    r.satSum += served * (n.sat ?? 0.7);
  }
  for (const s of sellers) {
    const r = res[s.id];
    r.avgSat = r.served > 0 ? r.satSum / r.served : 0;
    r.avgWait = r.served > 0 ? r.waitSum / r.served : 0;
    for (const g of SEGMENT_IDS) { const b = r.bySeg[g]; b.sat = b.served > 0 ? b.sat / b.served : 0; }
  }
  res._totals = totals;
  return res;
}

// 比较玩家与对手在某客群眼里差在哪儿——用于解释"被谁抢走了、为什么"
export function explainGap(me, rival, segId, slotId, waitMe, waitRival) {
  const a = utilityParts(me, segId, slotId, waitMe), b = utilityParts(rival, segId, slotId, waitRival);
  const diffs = ['price', 'quality', 'rep', 'wait', 'portion', 'fit', 'bonus'].map(k => ({ k, d: b[k] - a[k] }));
  diffs.sort((x, y) => y.d - x.d);
  return diffs[0].d > 0.05 ? diffs[0].k : 'awareness';
}
