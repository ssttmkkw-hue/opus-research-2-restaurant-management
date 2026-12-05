// 游戏核心：状态、每日流程、账本结算。所有经营结果由这里的规则决定，AI 不能改账。
import { Rng } from './rng.js';
import { SLOTS, SLOT_IDS, SEGMENTS, SEGMENT_IDS, CATEGORIES, QUALITY, PORTION, FORMATS, WAGE, START_CASH, MAX_DAYS } from './data.js';
import { SPOT_TEMPLATES, makeSpot, spotPassers, slotShares, NICHES, outsideAdj } from './locations.js';
import { simulateDay, NEED, explainGap } from './sim.js';
import { generateRivals, decideRival, applyRivalAction, rivalUnitCost, roundPrice, legalRivalActions, makeRival, ARCHETYPES } from './rivals.js';
import { aggregatePolicies, nicheDemand, compileProposal } from './policies.js';
import { pickEvent, processScheduled } from './events.js';
import { initNpcs, pickVisitor, checkCommitments } from './npcs.js';
import { buildComments } from './text.js';

export const VERSION = 3;
export const rngOf = state => new Rng(state.rngS);
const r1 = x => Math.round(x * 10) / 10;
const r0 = x => Math.round(x);

export function createGame(seed, opts = {}) {
  const s = String(seed || Math.random().toString(36).slice(2, 8)).toUpperCase();
  const rng = Rng.fromSeed(s);
  const tpls = rng.shuffle(SPOT_TEMPLATES).slice(0, 3);
  const candidates = tpls.map(t => {
    const spot = makeSpot(t, rng);
    spot.rivals = generateRivals(spot, rng);
    return spot;
  });
  return {
    version: VERSION, seed: s, rngS: rng.s, day: 0, maxDays: opts.maxDays || MAX_DAYS, phase: 'scout',
    cash: START_CASH, debt: 0, prepaid: 0, candidates, spot: null, category: null, rivals: [],
    outlet: { format: 'stall', staff: 0, pots: 0, sign: false, canopy: false, decor: 0, equipValue: 0 },
    plan: null, inventory: { units: 0, unitCost: 0, premadeAge: 0 },
    rep: 50, awareness: 0.4, regulars: Object.fromEntries(SEGMENT_IDS.map(g => [g, 0])), anchorPrice: null,
    fatigue: 0, sickDays: 0, discountExpect: 0, pendingComplaints: [], heartburnTotal: 0,
    policies: [], npcs: {}, mods: { supplierMult: 1, poiMult: {}, demandMult: 1, demandUntil: 0, fees: [] },
    flags: {}, history: [], news: [], story: [], scheduled: [], eventsSeen: {}, today: null,
    totals: { revenue: 0, profit: 0, served: 0, waste: 0, invest: 0, decor: 0, marketing: 0, interest: 0, peakCash: START_CASH, minCash: START_CASH },
    diagnoses: 0, liveCount: 0, ai: { calls: 0, fallbacks: 0, latencyMs: 0 }, ended: null,
    createdAt: Date.now(),
  };
}

// ——— 开局：选址 + 选品 ———
export function setupBusiness(state, spotIdx, catId) {
  const spot = state.candidates[spotIdx];
  const cat = CATEGORIES[catId];
  state.spot = spot; state.category = catId;
  state.rivals = spot.rivals;
  // 对手初始熟客
  for (const r of state.rivals) {
    const k = r.type === 'neighbor' ? 0.12 : r.type === 'craftsman' ? 0.08 : r.type === 'chain' ? 0.03 : 0.05;
    const pools = segPools(state, r.cat);
    for (const g of SEGMENT_IDS) r.regulars[g] = pools[g] * k * (CATEGORIES[r.cat].aff[g] || 0);
  }
  pay(state, cat.equip, 'equip', `${cat.name}设备`);
  state.outlet.equipValue = cat.equip;
  state.totals.invest += cat.equip;
  state.plan = defaultPlan(state);
  state.anchorPrice = state.plan.price;
  initNpcs(state, rngOf(state));
  state.story.push({ day: 0, type: 'start', text: `在「${spot.name}」支起了${cat.name}小摊，设备花了 ${cat.equip} 元` });
  state.phase = 'morning';
  startDay(state);
  return state;
}

export function defaultPlan(state) {
  const cat = CATEGORIES[state.category];
  // 默认开最对路的时段：适配度 ≥0.75 的全开；不足两个时补一个 ≥0.5 的
  const slots = Object.fromEntries(SLOT_IDS.map(t => [t, (cat.slotFit[t] || 0) >= 0.75]));
  if (Object.values(slots).filter(Boolean).length < 2) {
    const next = SLOT_IDS.filter(t => !slots[t] && cat.slotFit[t] >= 0.5).sort((a, b) => cat.slotFit[b] - cat.slotFit[a])[0];
    if (next) slots[next] = true;
  }
  return { price: cat.ref, quality: 1, portion: 1, stock: 60, slots, addon: true, leftover: 'carry', rest: false };
}

// 每个客群一天里想吃这一类东西的人次（用于熟客上限等）
export function segPools(state, catId) {
  const kind = CATEGORIES[catId].kind;
  const passers = currentPassers(state, 1);
  const out = {};
  for (const g of SEGMENT_IDS) out[g] = SLOT_IDS.reduce((a, t) => a + (passers[t]?.[g] || 0) * (NEED[kind][t][g] || 0), 0);
  return out;
}

export function dayOfWeek(day) { return ((day - 1) % 7 + 7) % 7; } // 0=周一
export const DOW_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const WEEKEND = { office: 0.25, commuter: 0.35, worker: 0.85, student: 0.85, auntie: 1.15, nightowl: 1.35 };

export function currentPassers(state, day = state.day) {
  const base = spotPassers(state.spot, state.mods.poiMult);
  const wk = dayOfWeek(day) >= 5;
  const out = {};
  for (const t of SLOT_IDS) { out[t] = {}; for (const [g, n] of Object.entries(base[t])) out[t][g] = n * (wk ? WEEKEND[g] : 1); }
  return out;
}

export const WEATHER = {
  sunny: { name: '晴', icon: '☀️', pass: 1, stall: 1, shop: 1, snack: 1 },
  cloudy: { name: '多云', icon: '⛅', pass: 1, stall: 1, shop: 1, snack: 0.95 },
  hot: { name: '高温', icon: '🥵', pass: 0.9, stall: 0.9, shop: 1, snack: 1.35 },
  rain: { name: '小雨', icon: '🌧️', pass: 0.85, stall: 0.45, shop: 0.85, snack: 0.85, canopy: 0.75 },
  storm: { name: '暴雨', icon: '⛈️', pass: 0.6, stall: 0.15, shop: 0.6, snack: 0.7, canopy: 0.45 },
};
function rollWeather(rng, day) {
  return rng.weighted(Object.keys(WEATHER), w => ({ sunny: 0.45, cloudy: 0.27, hot: 0.1, rain: 0.15, storm: day > 3 ? 0.03 : 0 })[w]);
}

// ——— 每天开始：天气、计划事件、来访顾客 ———
export function startDay(state) {
  const rng = rngOf(state);
  state.day += 1;
  if (!state.weatherForecast) state.weatherForecast = 'sunny';
  const w = rng.chance(0.85) ? state.weatherForecast : rollWeather(rng, state.day);
  state.today = { day: state.day, weather: w, event: null, eventDone: false, visitor: null, visitDone: false, notes: [], result: null };
  state.weatherForecast = rollWeather(rng, state.day + 1);
  // 工地完工
  if (state.spot.siteEndDay && state.day >= state.spot.siteEndDay && !state.flags.siteEnded) {
    state.flags.siteEnded = true; state.mods.poiMult.site = 0.15;
    state.today.notes.push('🏗️ 工地主体完工，大部分工人撤场了——中午的安全帽少了一大半。');
    state.story.push({ day: state.day, type: 'world', text: '工地完工，工人撤场' });
  }
  if (state.mods.demandUntil && state.day > state.mods.demandUntil) { state.mods.demandMult = 1; state.mods.demandUntil = 0; }
  // 生病
  if (state.fatigue >= 12) {
    state.today.sick = true; state.fatigue = 4; state.sickDays += 1;
    state.today.notes.push('🤒 连轴转太久，老板今天发烧起不来，只能歇业一天（摊位费照交）。');
    state.story.push({ day: state.day, type: 'sick', text: '累病了，歇业一天' });
  }
  processScheduled(state, rng);
  if (!state.today.event) state.today.event = pickEvent(state, rng);
  state.today.visitor = state.today.sick ? null : pickVisitor(state, rng);
  state.phase = 'morning';
  return state.today;
}

// ——— 成本与报价 ———
export function unitCost(state, plan = state.plan) {
  const C = CATEGORIES[state.category];
  return C.cost * QUALITY[plan.quality].costMult * PORTION[plan.portion].costMult * state.mods.supplierMult;
}

export function capMult(state) {
  return (1 + 0.45 * state.outlet.pots) * (state.outlet.format === 'shop' ? 1.3 : 1);
}

export function perceivedBonus(state) {
  const f = FORMATS[state.outlet.format];
  return f.perceived + (state.outlet.sign ? 0.04 : 0) + Math.min(0.2, Math.log10(1 + state.outlet.decor / 2000) * 0.15);
}

export function playerOffer(state, plan, agg) {
  const C = CATEGORIES[state.category];
  const stockTotal = plan.stock;
  const carried = Math.min(state.inventory.units, stockTotal);
  const tastePenalty = C.premade && carried > 0 ? -0.5 * (carried / Math.max(1, stockTotal)) : 0;
  const ub = { ...agg.utilBonus };
  // 打折甩卖养成"等打折"的习惯
  if (state.discountExpect > 0) for (const g of ['auntie', 'student', 'worker']) ub[g] = (ub[g] || 0) - state.discountExpect * 3;
  if (state.mods.segBoost && state.mods.segBoost.until >= state.day) for (const [g, v] of Object.entries(state.mods.segBoost)) if (g !== 'until') ub[g] = (ub[g] || 0) + v;
  // 品牌知名度"加盟"加成等
  const bonusAll = (state.mods.utilAll || 0);
  // 有座位（门面或桌凳）：白领、街坊更愿意坐下吃
  if (state.outlet.format === 'shop' || state.outlet.canopy) { ub.office = (ub.office || 0) + 0.15; ub.auntie = (ub.auntie || 0) + 0.1; }
  return {
    id: 'player', isPlayer: true, cat: state.category, price: plan.price, quality: plan.quality, portion: plan.portion,
    slots: { ...plan.slots }, staff: state.outlet.staff, capMult: capMult(state), stock: stockTotal,
    awareness: Math.min(0.98, state.awareness + FORMATS[state.outlet.format].visibility + (state.outlet.sign ? 0.06 : 0)),
    rep: state.rep, perceived: perceivedBonus(state), tastePenalty, regulars: state.regulars,
    utilBonus: ub, utilBonusAll: bonusAll, satBonus: agg.satBonus, priceMultBySeg: agg.priceMultBySeg,
    addonOn: plan.addon, demandMult: state.mods.demandMult, closed: plan.rest || state.today?.sick,
    waitPerceived: agg.waitPerceived,
  };
}

function rivalOffer(state, r) {
  const C = CATEGORIES[r.cat];
  const est = r.lastDemand ?? 80;
  const promoOn = r.promo && r.promo.until >= state.day;
  return {
    id: r.id, cat: r.cat, price: promoOn ? r.price * 0.8 : r.price, quality: r.quality, portion: r.portion, slots: r.truce ? { ...r.slots, [r.truce.rivalGivesUp]: false } : r.slots,
    staff: r.staff, capMult: r.capMult, stock: Math.max(25, est * r.stockMult + 8), awareness: r.awareness, rep: r.rep,
    perceived: r.type === 'chain' ? 0.15 : r.type === 'influencer' ? 0.1 : 0, regulars: r.regulars, closed: r.closed,
    utilBonus: promoOn ? { student: 0.3, office: 0.15 } : {}, addonOn: true, demandMult: r.type === 'influencer' && promoOn ? 1.15 : 1,
  };
}

export function buildMarket(state, day, offers, weatherId) {
  const W = WEATHER[weatherId];
  const pass = currentPassers(state, day);
  for (const t of SLOT_IDS) for (const g of Object.keys(pass[t])) pass[t][g] *= W.pass;
  const rainFactor = {};
  for (const o of offers) {
    if (o.isPlayer) {
      const fmt = state.outlet.format;
      rainFactor[o.id] = fmt === 'shop' ? W.shop : (state.outlet.canopy && W.canopy ? W.canopy : W.stall);
    } else rainFactor[o.id] = W.shop * 0.95; // 对手大多有固定门面或雨棚
    if (CATEGORIES[o.cat].kind === 'snack') rainFactor[o.id] *= W.snack;
  }
  return { passers: pass, slotShare: slotShares(pass), rainFactor, niches: [], outsideAdj: outsideAdj(state.spot) };
}

// 期望值预估（无随机），用于"预计"与提案评估
export function forecast(state, plan = state.plan, extraPolicies = null) {
  const agg = aggregatePolicies(extraPolicies ? { ...state, policies: [...state.policies, ...extraPolicies] } : state, state.day + (extraPolicies ? 1 : 0));
  const me = playerOffer(state, plan, agg);
  const offers = [me, ...state.rivals.filter(r => !r.closed).map(r => rivalOffer(state, r))];
  const market = buildMarket(state, state.day, offers, state.today?.weather || 'sunny');
  market.niches = playerNiches(state, plan, agg);
  const res = simulateDay(market, offers, null);
  return { res: res.player, all: res, agg };
}

function playerNiches(state, plan, agg) {
  const out = [];
  for (const n of agg.niches) for (const d of nicheDemand(state, n, plan.price)) out.push({ ...d, sellerId: 'player' });
  if (agg.delivery) {
    const C = CATEGORIES[state.category];
    const base = agg.delivery.base * (0.5 + state.rep / 100) * (C.kind === 'snack' ? 1.2 : 1);
    const openSlots = SLOT_IDS.filter(t => plan.slots[t] && C.slotFit[t] >= 0.5);
    for (const t of openSlots) out.push({ id: 'delivery', slot: t, count: base / Math.max(1, openSlots.length), price: plan.price, sat: 0.62, ignoreRain: true });
  }
  for (const o of state.orders || []) {
    if (o.startDay <= state.day && o.endDay >= state.day && !o.cancelled) out.push({ id: 'order:' + o.id, slot: o.slot, count: o.count, price: o.price, sat: 0.7, fixed: true, ignoreRain: true });
  }
  return out;
}

// ——— 营业：跑一天 ———
export function runDay(state, planIn) {
  const rng = rngOf(state);
  const C = CATEGORIES[state.category];
  const plan = sanitizePlan(state, planIn);
  state.plan = plan;
  const today = state.today;
  const agg = aggregatePolicies(state, state.day);
  const uc = unitCost(state, plan);
  const L = { lines: [], cash0: state.cash };
  const closed = plan.rest || today.sick;

  // 1. 早上进货（库存先用，不够再买）
  const inv = state.inventory;
  let fresh = closed ? 0 : Math.max(0, plan.stock - inv.units);
  const affordable = Math.floor(Math.max(0, state.cash) / uc);
  if (fresh > affordable) { today.notes.push(`💸 现金只够买 ${affordable} 份料，原计划 ${fresh} 份`); fresh = affordable; }
  const purchase = fresh * uc;
  const fromCredit = Math.min(state.supplierCredit || 0, purchase);
  if (fromCredit) state.supplierCredit -= fromCredit;
  state.cash -= purchase - fromCredit;
  const stockTotal = closed ? 0 : inv.units + fresh;
  const planUsed = { ...plan, stock: stockTotal };

  // 2. 市场
  const me = playerOffer(state, planUsed, agg);
  // 露天烧烤的烟：街道越严，越容易被投诉提前收摊（门面有排烟，不受影响）
  if (!closed && C.id === 'shaokao' && plan.slots.night && state.outlet.format === 'stall' && rng.chance(0.04 + state.spot.strictness * 0.14)) {
    me.slotMult = { night: 0.45 };
    today.notes.push('🚨 楼上住户投诉油烟，城管让你十点前收摊——夜宵只做了半场');
    today.smoke = true;
  }
  const rivalsOpen = state.rivals.filter(r => !r.closed);
  const offers = [me, ...rivalsOpen.map(r => rivalOffer(state, r))];
  const market = buildMarket(state, state.day, offers, today.weather);
  market.niches = closed ? [] : playerNiches(state, planUsed, agg);
  // 熟客中的会员（若有会员制）消费时优先扣预存
  const res = simulateDay(market, offers, rng);
  const R = res.player;

  // 3. 结算：先卖库存（先进先出）
  const sold = R.served;
  const fromInv = Math.min(inv.units, sold);
  const fromFresh = sold - fromInv;
  const cogs = fromInv * inv.unitCost + fromFresh * uc;
  let revenue = R.revenue; // 含小众/订单/外卖
  const addon = agg.addons[0];
  let addonRev = R.addonRevenue, addonCost = R.addonUnits * C.addon.cost;
  let extraAddon = 0, extraAddonCost = 0;
  if (addon && !closed) { const u = sold * addon.attach; extraAddon = u * addon.price; extraAddonCost = u * addon.cost; }
  // 政策：每份额外成本
  let policyVar = 0;
  for (const g of SEGMENT_IDS) policyVar += (R.bySeg[g].served || 0) * (agg.perServing[g] || 0);
  const nicheServed = Object.entries(R.nicheServed).filter(([k]) => !k.startsWith('order:') && k !== 'delivery').reduce((a, [, v]) => a + v, 0);
  policyVar += nicheServed * agg.nichePerServing;
  // 外卖：平台抽成与包装
  const deliv = R.nicheServed.delivery || 0;
  const commission = agg.delivery ? deliv * plan.price * agg.delivery.commission : 0;
  const packing = agg.delivery ? deliv * agg.delivery.pack : 0;
  // 会员预存消费：这部分收入不再进现金
  let prepaidUse = 0;
  if (agg.membership && state.prepaid > 0) {
    const regVisits = Object.values(R.regularVisits).reduce((a, b) => a + b, 0);
    prepaidUse = Math.min(state.prepaid, regVisits * plan.price * (1 - agg.membership.discount) * 0.5);
    revenue -= regVisits * 0.5 * plan.price * agg.membership.discount; // 会员折扣
    state.prepaid -= prepaidUse;
  }

  // 4. 剩货处理
  const left = Math.max(0, R.stockLeft);
  let clearSold = 0, clearRev = 0, carry = 0, waste = 0, donated = 0;
  if (!closed) {
    let rem = left;
    if (plan.leftover === 'sale' && rem > 0) {
      clearSold = Math.min(rem, Math.round(sold * 0.25 + 8));
      clearRev = clearSold * plan.price * 0.5; rem -= clearSold;
      state.discountExpect = Math.min(0.15, state.discountExpect + 0.03);
    } else state.discountExpect = Math.max(0, state.discountExpect - 0.02);
    if (plan.leftover === 'dump' || plan.leftover === 'donate') { waste = rem; if (plan.leftover === 'donate') donated = rem; }
    else { carry = Math.floor(rem * C.keep); waste = rem - carry; }
  }
  const leftCostAvg = stockTotal > 0 ? (inv.units * inv.unitCost + fresh * uc - cogs) / Math.max(1, left) : uc;
  const wasteCost = waste * leftCostAvg + clearSold * leftCostAvg;
  state.inventory = { units: carry, unitCost: carry ? leftCostAvg : 0 };

  // 5. 固定成本
  const F = FORMATS[state.outlet.format];
  const openSlots = closed ? 0 : SLOT_IDS.filter(t => plan.slots[t]).length;
  const fee = state.outlet.format === 'shop' ? state.spot.shopRent : state.spot.stallFee;
  const util = closed ? 0 : F.baseUtil + F.utilPerSlot * openSlots + (C.overhead || 0);
  const wages = state.outlet.staff * WAGE;
  const interest = state.debt * 0.001;
  const extraFees = state.mods.fees.filter(f => !f.until || f.until >= state.day);
  const feesTotal = extraFees.reduce((a, f) => a + (f.pct ? (revenue + addonRev) * f.pct : f.amount), 0);
  const fixed = fee + util + wages + agg.daily + interest + feesTotal;

  // 6. 现金与利润
  const totalRev = revenue + addonRev + extraAddon + clearRev;
  const cashIn = totalRev - prepaidUse;
  const cashOut = addonCost + extraAddonCost + policyVar + commission + packing + fixed;
  state.cash += cashIn - cashOut;
  const profit = totalRev - cogs - wasteCost - addonCost - extraAddonCost - policyVar - commission - packing - fixed;

  // 7. 口碑、熟客、知名度、烧心
  const pools = segPools(state, state.category);
  const poolSum = Object.values(pools).reduce((a, b) => a + b, 0) || 1;
  const repBefore = state.rep;
  if (!closed && sold > 0) {
    const target = 100 * R.avgSat;
    const w = Math.min(1, sold / 40) * 0.14;
    state.rep += (target - state.rep) * w;
    // 烧心投诉：两天后发酵
    const hb = rng.count(sold * QUALITY[plan.quality].heartburn * (C.premade && me.tastePenalty < 0 ? 1.5 : 1));
    if (hb > 0) { state.pendingComplaints.push({ day: state.day + 2, n: hb }); state.heartburnTotal += hb; }
    // 知名度
    const womSum = SEGMENT_IDS.reduce((a, g) => a + (R.bySeg[g].served || 0) * SEGMENTS[g].wom, 0);
    const wx = today.weather === 'rain' || today.weather === 'storm' ? 0.4 : 1;
    state.awareness = Math.min(0.98, state.awareness + (1 - state.awareness) * (0.02 + 0.45 * womSum / poolSum) * wx);
  }
  if (donated > 0) state.rep += Math.min(1.5, donated / 20);
  state.rep += agg.repDaily;
  // 发酵的投诉
  let complaintsToday = 0;
  state.pendingComplaints = state.pendingComplaints.filter(p => { if (p.day <= state.day) { complaintsToday += p.n; return false; } return true; });
  if (complaintsToday) state.rep -= Math.min(7, complaintsToday * 0.7);
  // 熟客
  const regBefore = sumRegulars(state.regulars);
  const anchor = state.anchorPrice ?? plan.price;
  const shock = plan.price > anchor * 1.08 ? Math.min(0.5, (plan.price / anchor - 1) * 1.6) : 0;
  const regDelta = {};
  for (const g of SEGMENT_IDS) {
    const b = R.bySeg[g];
    const Rg = state.regulars[g] || 0;
    const conv = closed ? 0 : 0.11 * Math.max(0, Math.min(1.2, (b.sat - 0.5) * 3)) * (0.7 + 0.3 * SEGMENTS[g].wom);
    const gained = b.anon * conv;
    let churn = Rg * (0.015 + (b.served > 0 ? Math.max(0, 0.56 - b.sat) * 0.6 : 0.01)) * agg.churnMult;
    churn += (R.regularMissed[g] || 0) * 0.25;
    churn += Rg * shock * (SEGMENTS[g].bp / 2.4);
    if (closed) churn += Rg * 0.03;
    const cap = pools[g] * 0.45;
    state.regulars[g] = Math.max(0, Math.min(cap, Rg + gained - churn));
    regDelta[g] = state.regulars[g] - Rg;
  }
  if (!closed) state.anchorPrice = anchor * 0.75 + plan.price * 0.25;
  // 会员入会
  if (agg.membership && !state.flags.membershipJoined) {
    state.flags.membershipJoined = true;
    const joiners = sumRegulars(state.regulars) * agg.membership.joinRate;
    const dep = joiners * agg.membership.deposit;
    state.prepaid += dep; receive(state, dep, 'prepaid', '会员预存');
    today.notes.push(`💳 ${r0(joiners)} 位熟客办了会员，预收 ${r0(dep)} 元（这是欠顾客的，不是赚的）`);
  }
  state.rep = Math.max(0, Math.min(100, state.rep));

  // 8. 体力
  // 夜宵时段更伤身（熬夜系数 1.4）
  const hours = closed ? 0 : SLOT_IDS.filter(t => plan.slots[t]).reduce((a, t) => a + SLOTS.find(s => s.id === t).hours * (t === 'night' ? 1.4 : 1), 0) + (C.premade ? 2 : 1);
  const load = hours * (1 - 0.18 * state.outlet.staff);
  state.fatigue = Math.max(0, state.fatigue + (closed ? -6 : load - 10.5));

  // 9. 对手结算与决策
  const rivalNews = settleRivals(state, res, offers, market, rng);

  // 10. 记录
  const lost = { queue: R.lostQueue, soldOut: R.lostSoldOut };
  const toRivals = Object.entries(R.toRivals).map(([id, n]) => ({ id, n, name: state.rivals.find(r => r.id === id)?.name })).sort((a, b) => b.n - a.n);
  const rec = {
    day: state.day, weather: today.weather, dow: dayOfWeek(state.day), plan: { ...plan, stock: stockTotal }, closed,
    served: sold, demand: R.demand, lostQueue: R.lostQueue, lostSoldOut: R.lostSoldOut, soldOutAt: R.soldOutAt, avgWait: R.avgWait, avgSat: R.avgSat,
    slots: R.slots, bySeg: R.bySeg, toRivals, nicheServed: R.nicheServed,
    revenue: revenue, addonRev: addonRev + extraAddon, clearRev, totalRev, cogs, wasteCost, waste, carry, clearSold, donated, purchase, unitCost: uc,
    addonCost: addonCost + extraAddonCost, policyVar, commission, packing, fee, util, wages, policyDaily: agg.daily, interest, feesTotal, fixed,
    profit, cashIn, cashOut: cashOut + purchase - fromCredit, cash: state.cash, cashStart: L.cash0, prepaidUse,
    repBefore, rep: state.rep, awareness: state.awareness, regulars: sumRegulars(state.regulars), regBefore, regDelta, complaints: complaintsToday,
    fatigue: state.fatigue, rivalNews, notes: today.notes.slice(), breakEven: breakEvenInfo(state, plan),
  };
  rec.market = marketView(state, plan, res, closed);
  rec.comments = buildComments(state, rec, res, offers, rng);
  state.history.push(rec);
  const T = state.totals;
  T.revenue += totalRev; T.profit += profit; T.served += sold; T.waste += wasteCost; T.interest += interest;
  T.peakCash = Math.max(T.peakCash, state.cash); T.minCash = Math.min(T.minCash, state.cash);
  today.result = rec;
  checkCommitments(state, rec);
  state.phase = 'evening';
  return rec;
}

export function sumRegulars(R) { return Object.values(R).reduce((a, b) => a + b, 0); }

export function sanitizePlan(state, p) {
  const C = CATEGORIES[state.category];
  const q = { ...state.plan, ...p };
  q.price = Math.max(C.minPrice, Math.min(C.maxPrice, Math.round(q.price / C.priceStep) * C.priceStep));
  q.quality = [0, 1, 2].includes(q.quality) ? q.quality : 1;
  q.portion = [0, 1, 2].includes(q.portion) ? q.portion : 1;
  q.stock = Math.max(0, Math.min(1500, Math.round(q.stock)));
  q.slots = Object.fromEntries(SLOT_IDS.map(t => [t, !!q.slots?.[t]]));
  // 错峰协议锁定的时段
  for (const r of state.rivals) if (r.truce && !r.closed && r.truce.playerGivesUp) q.slots[r.truce.playerGivesUp] = false;
  if (!['carry', 'dump', 'sale', 'donate'].includes(q.leftover)) q.leftover = 'carry';
  return q;
}

function settleRivals(state, res, offers, market, rng) {
  const news = [];
  // 反事实：如果没有玩家，对手会多多少需求（解释"抢了谁的客"）
  const withoutMe = simulateDay({ ...market, niches: [] }, offers.filter(o => !o.isPlayer), null);
  const meRes = res.player;
  for (const r of state.rivals) {
    if (r.closed) continue;
    const R = res[r.id];
    const C = CATEGORIES[r.cat];
    const uc = rivalUnitCost(r);
    const o = offers.find(x => x.id === r.id);
    const stock = o.stock;
    const left = Math.max(0, stock - R.served);
    const waste = left * (1 - C.keep) * uc;
    const rev = R.revenue + R.addonRevenue;
    const cost = R.served * uc + R.addonUnits * C.addon.cost + waste + r.fixed + (r.promo && r.promo.until >= state.day ? 120 : 0);
    const profit = rev - cost;
    r.cash += profit;
    r.lastDemand = R.demand;
    r.history.push({ day: state.day, served: R.served, price: o.price, profit, demand: R.demand });
    r.lossStreak = profit < 0 ? r.lossStreak + 1 : 0;
    if (R.served > 0) r.rep += (100 * R.avgSat - r.rep) * Math.min(1, R.served / 40) * 0.12;
    if (r.quality === 0) r.rep -= 0.25;
    const pools = segPools(state, r.cat);
    for (const g of SEGMENT_IDS) {
      const b = R.bySeg[g]; const Rg = r.regulars[g] || 0;
      const gain = b.anon * 0.1 * Math.max(0, Math.min(1.2, (b.sat - 0.5) * 3)) * (ARCHETYPES[r.type].regularsBoost || 1);
      const churn = Rg * (0.015 + (b.served > 0 ? Math.max(0, 0.56 - b.sat) * 0.6 : 0.01));
      r.regulars[g] = Math.max(0, Math.min(pools[g] * 0.45, Rg + gain - churn));
    }
    if (r.type === 'influencer') r.awareness = Math.max(0.35, r.awareness - 0.015); // 网红热度衰减
    // 决策
    const lostToPlayer = Math.max(0, (withoutMe[r.id]?.demand || 0) - R.demand);
    r.lastLostToPlayer = lostToPlayer;
    const sameKind = C.kind === CATEGORIES[state.category].kind;
    const myRel = state.plan.price / CATEGORIES[state.category].ref, rRel = r.price / C.ref;
    if (sameKind && myRel < 0.9 && rRel < 0.9) r.warDays = (r.warDays || 0) + 1; else r.warDays = 0;
    const ctx = {
      day: state.day, lostToPlayer, sameKind, playerCheaper: sameKind && myRel < rRel - 0.05, playerPricier: sameKind && myRel > rRel + 0.08,
      playerBetterQuality: sameKind && state.plan.quality > r.quality, soldOutOften: R.lostSoldOut > 10, queueLoss: R.lostQueue,
      priceWar: (r.warDays || 0) >= 3 || (sameKind && lostToPlayer > 25 && r.lossStreak >= 2),
    };
    r.ctx = ctx;
    if (state.day < 2) continue;
    const dec = r.aiDecision && legalRivalActions(r, ctx).some(a => a.id === r.aiDecision.id) ? r.aiDecision : decideRival(r, ctx, rng);
    r.aiDecision = null;
    if (dec.id !== 'hold' && applyRivalAction(r, dec.id, ctx)) {
      news.push({ rival: r.id, name: r.name, action: dec.id, label: dec.label, reason: dec.reason, line: dec.line || null, ai: !!dec.ai });
      if (dec.id === 'exit') state.story.push({ day: state.day, type: 'rival_exit', text: `${r.name}关店了（${dec.reason}）` });
    }
  }
  // 盲目扩张者：扩张后若持续亏损会被现金流拖垮
  // 空出来的位置：一段时间后可能来新对手
  const open = state.rivals.filter(r => !r.closed).length;
  if (open < 2 && state.day < state.maxDays - 6 && rng.chance(0.12) && !state.flags.newcomerDay) {
    state.flags.newcomerDay = state.day + 2;
  }
  return news;
}

// 晚间复盘用：你开门的时段里，附近"想吃这一口"的人都去哪了
function marketView(state, plan, res, closed) {
  if (closed) return null;
  const kind = CATEGORIES[state.category].kind;
  const slots = SLOT_IDS.filter(t => plan.slots[t]);
  const T = res._totals.slot || {};
  const pool = slots.reduce((a, t) => a + (T[t]?.[kind]?.pool || 0), 0);
  const mine = slots.reduce((a, t) => a + (res.player.slots[t]?.demand || 0), 0);
  const rivals = state.rivals.filter(r => !r.closed && res[r.id] && CATEGORIES[r.cat].kind === kind)
    .map(r => ({ name: r.name, cat: r.cat, price: r.price, n: slots.reduce((a, t) => a + (res[r.id].slots[t]?.demand || 0), 0) }))
    .filter(x => x.n > 0.5).sort((a, b) => b.n - a.n);
  const rivalSum = rivals.reduce((a, x) => a + x.n, 0);
  const other = Math.max(0, pool - mine - rivalSum);
  return { pool, mine, rivals, other, slots };
}

// ——— 账本工具 ———
export function pay(state, amount, kind, label) {
  state.cash -= amount;
  state.ledgerExtra = state.ledgerExtra || [];
  state.ledgerExtra.push({ day: state.day, kind, label, amount: -amount });
  if (kind === 'marketing') state.totals.marketing += amount;
  if (kind === 'decor') state.totals.decor += amount;
  if (kind === 'equip' || kind === 'decor' || kind === 'transfer' || kind === 'franchise') state.totals.invest += amount;
  // 一次性经营费用（推广、研发、罚款）计入当日利润
  if (['marketing', 'policy', 'fine', 'event'].includes(kind)) state.totals.profit -= amount;
}
export function receive(state, amount, kind, label) {
  state.cash += amount;
  state.ledgerExtra = state.ledgerExtra || [];
  state.ledgerExtra.push({ day: state.day, kind, label, amount });
  if (['event', 'sale_asset'].includes(kind)) state.totals.profit += kind === 'event' ? amount : 0;
}

export function breakEvenInfo(state, plan = state.plan) {
  const C = CATEGORIES[state.category];
  const uc = unitCost(state, plan);
  const margin = plan.price - uc;
  const F = FORMATS[state.outlet.format];
  const openSlots = SLOT_IDS.filter(t => plan.slots[t]).length;
  const fee = state.outlet.format === 'shop' ? state.spot.shopRent : state.spot.stallFee;
  const fixed = fee + F.baseUtil + F.utilPerSlot * openSlots + (CATEGORIES[state.category].overhead || 0) + state.outlet.staff * WAGE + state.debt * 0.001 + aggregatePolicies(state, state.day).daily;
  return { unitCost: uc, margin, fixed, units: margin > 0 ? Math.ceil(fixed / margin) : Infinity, grossPct: plan.price > 0 ? margin / plan.price : 0 };
}

// ——— 升级与投资 ———
export function upgradeOptions(state) {
  const C = CATEGORIES[state.category];
  const o = state.outlet; const F = FORMATS[o.format];
  const list = [];
  if (o.pots < 2) list.push({ id: 'pot', name: o.pots === 0 ? '加一套出餐设备' : '再加一套设备', cost: Math.round(C.equip * 0.55), desc: '出餐能力 +45%，高峰少排队', capex: true });
  if (o.staff < F.staffMax) list.push({ id: 'hire', name: '雇一个帮工', cost: 0, desc: `日薪 ${WAGE} 元；出餐 +85%，老板少累`, daily: WAGE });
  if (o.staff > 0) list.push({ id: 'fire', name: '辞掉一个帮工', cost: 0, desc: '省工资，但高峰会排队' });
  if (!o.sign) list.push({ id: 'sign', name: '做个灯箱招牌', cost: 600, desc: '知名度 +6%，看起来更靠谱', capex: true });
  if (o.format === 'stall' && !o.canopy) list.push({ id: 'canopy', name: '雨棚+折叠桌凳', cost: 900, desc: '下雨天少掉一半客，白领街坊愿意坐下吃', capex: true });
  if (o.format === 'stall') list.push({ id: 'shop', name: `盘下小门面（转让费 ${state.spot.transfer}）`, cost: state.spot.transfer + state.spot.shopRent * 15, desc: `日租 ${state.spot.shopRent} 元（含押金半个月 ${state.spot.shopRent * 15}）；出餐 +20%，风雨无阻，可上外卖`, capex: true });
  list.push({ id: 'decor', name: '装修升级', cost: 5000, desc: '顾客感知品质小幅提升（边际递减），钱花出去就回不来了', capex: true });
  return list;
}

export function applyUpgrade(state, id) {
  const opt = upgradeOptions(state).find(o => o.id === id);
  if (!opt) return { ok: false, msg: '这个选项现在不可用' };
  if (opt.cost > state.cash) return { ok: false, msg: `现金不够：需要 ${opt.cost} 元，手上只有 ${r0(state.cash)} 元` };
  const o = state.outlet;
  switch (id) {
    case 'pot': pay(state, opt.cost, 'equip', opt.name); o.pots += 1; o.equipValue += opt.cost; break;
    case 'hire': o.staff += 1; state.flags.hiredDay = state.flags.hiredDay || state.day; break;
    case 'fire': o.staff -= 1; break;
    case 'sign': pay(state, opt.cost, 'equip', opt.name); o.sign = true; o.equipValue += opt.cost; break;
    case 'canopy': pay(state, opt.cost, 'equip', opt.name); o.canopy = true; o.equipValue += opt.cost; break;
    case 'shop':
      pay(state, state.spot.transfer, 'transfer', '门面转让费');
      pay(state, state.spot.shopRent * 15, 'deposit', '门面押金');
      state.deposit = state.spot.shopRent * 15; o.format = 'shop'; o.canopy = true;
      state.story.push({ day: state.day, type: 'shop', text: `盘下了小门面，转让费 ${state.spot.transfer} 元` });
      break;
    case 'decor': pay(state, opt.cost, 'decor', '装修'); o.decor += opt.cost; state.story.push({ day: state.day, type: 'decor', text: `花 ${opt.cost} 元装修` }); break;
  }
  return { ok: true, msg: `${opt.name}：完成` };
}

// 转行：旧设备按三成卖掉，买新品类的设备；菜单换了，大部分熟客要重新攒
export function switchOptions(state) {
  const old = CATEGORIES[state.category];
  const resale = Math.round(old.equip * 0.3);
  return Object.values(CATEGORIES).filter(c => c.id !== state.category).map(c => ({ id: c.id, name: c.name, emoji: c.emoji, cost: c.equip, resale, net: c.equip - resale }));
}
export function switchCategory(state, catId) {
  const opt = switchOptions(state).find(o => o.id === catId);
  if (!opt) return { ok: false, msg: '不能这样转' };
  if (opt.net > state.cash) return { ok: false, msg: `现金不够：净花费 ${opt.net} 元，手上只有 ${r0(state.cash)} 元` };
  const old = CATEGORIES[state.category];
  receive(state, opt.resale, 'sale_asset', `旧${old.name}设备卖给收废品的`);
  pay(state, opt.cost, 'equip', `${opt.name}设备`);
  const lostInv = state.inventory.units * state.inventory.unitCost;
  if (lostInv > 0) state.totals.waste += lostInv;
  state.inventory = { units: 0, unitCost: 0 };
  state.outlet.equipValue = Math.max(0, state.outlet.equipValue - old.equip - old.equip * 0.55 * state.outlet.pots) + opt.cost;
  state.outlet.pots = 0;
  for (const g of SEGMENT_IDS) state.regulars[g] = (state.regulars[g] || 0) * 0.3;
  state.category = catId;
  state.plan = defaultPlan(state);
  state.anchorPrice = state.plan.price;
  state.flags.switched = (state.flags.switched || 0) + 1;
  state.story.push({ day: state.day, type: 'switch', text: `从${old.name}转行卖${opt.name}（旧设备卖了 ${opt.resale}，新设备 ${opt.cost}）` });
  return { ok: true, msg: `转行成功：明天开始卖${opt.name}。老熟客只剩三成。` };
}

export function borrow(state, amount) {
  amount = Math.max(0, Math.min(30000 - state.debt, Math.round(amount)));
  if (!amount) return { ok: false, msg: '借不到了（网贷额度 3 万）' };
  state.debt += amount; receive(state, amount, 'loan', '网贷到账');
  state.story.push({ day: state.day, type: 'loan', text: `借了 ${amount} 元网贷（日息千分之一）` });
  return { ok: true, msg: `到账 ${amount} 元。日息千分之一，年化约 36%。` };
}
export function repay(state, amount) {
  amount = Math.max(0, Math.min(state.debt, state.cash, Math.round(amount)));
  state.debt -= amount; pay(state, amount, 'repay', '还网贷');
  return { ok: amount > 0, msg: amount ? `还了 ${amount} 元` : '没钱可还' };
}

export function addPolicy(state, policy) {
  if (policy.oneTime > state.cash) return { ok: false, msg: `启动需要 ${r0(policy.oneTime)} 元，现金不够` };
  if (policy.oneTime) pay(state, policy.oneTime, policy.components.some(c => c.type === 'marketing') ? 'marketing' : 'policy', policy.name);
  for (const e of policy.effects) if (e.awareness) state.awareness = Math.min(0.98, state.awareness + e.awareness * (1 - state.awareness) * 1.4);
  state.policies.push(policy);
  state.story.push({ day: state.day, type: 'policy', text: `推出「${policy.name}」` });
  return { ok: true, msg: `「${policy.name}」已生效` };
}
export function cancelPolicy(state, id) {
  const p = state.policies.find(x => x.id === id);
  if (p) { p.cancelled = true; p.endDay = state.day; }
}
export function activePolicies(state) {
  return state.policies.filter(p => !p.cancelled && p.startDay <= state.day + 1 && (!p.endDay || p.endDay >= state.day));
}

// ——— 收尾：进入下一天 / 结局 ———
export function endDay(state) {
  if (state.cash < 0) {
    state.phase = 'broke';
    return 'broke';
  }
  if (state.day >= state.maxDays) { state.phase = 'ending'; return 'ending'; }
  startDay(state);
  return 'next';
}

export function netWorth(state) {
  return state.cash + state.inventory.units * state.inventory.unitCost + state.outlet.equipValue * 0.4 + (state.deposit || 0) - state.debt - state.prepaid;
}

import { bindGame } from './events.js';
import { bindGameNpc } from './npcs.js';
bindGame({ pay, receive, unitCost, sumRegulars, applyUpgrade });
bindGameNpc({ segPools, perceivedBonus, addPolicy, pay, receive });

export { CATEGORIES, SEGMENTS, SLOTS, SLOT_IDS, QUALITY, PORTION, NICHES, compileProposal };
