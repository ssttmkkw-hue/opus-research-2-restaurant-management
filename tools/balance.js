// 无头平衡测试：多种子 × 多策略 × 多品类，检查是否存在单一必胜解、无解开局、现金错误等。
// 用法：node tools/balance.js [seeds=20] [--detail]
import * as G from '../public/js/engine/game.js';
import { eventView, resolveEvent, EVENTS } from '../public/js/engine/events.js';
import { visitExperience, npcRequest, requestOptions, applyResponse } from '../public/js/engine/npcs.js';
import { CATEGORIES, SLOT_IDS } from '../public/js/engine/data.js';

const args = process.argv.slice(2);
const NSEED = parseInt(args.find(a => /^\d+$/.test(a)) || '12');
const DETAIL = args.includes('--detail');

export const STRATS = {
  baseline: { priceMult: 1.0, quality: 1, portion: 1, adaptStock: true, hire: true },
  lowprice: { priceMult: 0.85, quality: 1, portion: 1, adaptStock: true, hire: true },
  pricewar: { priceMult: 0.72, quality: 1, portion: 2, adaptStock: true, hire: true },
  premium: { priceMult: 1.25, quality: 2, portion: 1, adaptStock: true, hire: true },
  cheapskate: { priceMult: 0.85, quality: 0, portion: 1, adaptStock: true, hire: false },
  expander: { priceMult: 1.0, quality: 1, portion: 1, adaptStock: true, hire: true, shopDay: 4, decorDay: 6, potDay: 5 },
  lazy: { priceMult: 1.0, quality: 1, portion: 1, adaptStock: false, hire: false, fixedStock: 80 },
  smart: { priceMult: 1.0, quality: 1, portion: 1, adaptStock: true, hire: true, smart: true },
};

export function botPlay(seed, spotIdx, cat, strat, opts = {}) {
  const s = G.createGame(seed);
  G.setupBusiness(s, spotIdx, cat);
  const C = CATEGORIES[cat];
  const st = STRATS[strat];
  let plan = { ...s.plan, price: Math.round(C.ref * st.priceMult / C.priceStep) * C.priceStep, quality: st.quality, portion: st.portion, stock: st.fixedStock || 60 };
  // 智能：只开有需求的时段
  const log = [];
  let guard = 0;
  while (s.phase !== 'ending' && s.phase !== 'broke' && guard++ < 60) {
    // 早上事件
    const ev = s.today.event;
    if (ev && !s.today.eventDone) {
      const v = eventView(s, ev);
      let choice = v.choices.find(c => !c.consult && pickPolicy(strat, ev.id, c.id)) || v.choices.filter(c => !c.consult).at(-1);
      let res = resolveEvent(s, ev, choice.id, G.rngOf(s));
      if (res.keepOpen) { const v2 = eventView(s, ev); const c2 = v2.choices.find(c => c.id === 'refuse') || v2.choices.filter(c => !c.consult).at(-1); res = resolveEvent(s, ev, c2.id, G.rngOf(s)); }
      log.push(`D${s.day} 事件 ${ev.id} → ${choice.id}`);
      if (res.endGame) break;
      plan = { ...plan, ...pickPlanOverrides(s, plan) };
    }
    // 升级
    if (st.shopDay && s.day === st.shopDay) { const r = G.applyUpgrade(s, 'shop'); log.push(`D${s.day} 盘门面 ${r.ok}`); }
    if (st.decorDay && s.day === st.decorDay) G.applyUpgrade(s, 'decor');
    if (st.potDay && s.day === st.potDay) G.applyUpgrade(s, 'pot');
    const last = s.history.at(-1);
    if (last && st.hire && last.lostQueue > 20 && s.outlet.staff < 2 && s.cash > 2000) { G.applyUpgrade(s, 'hire'); log.push(`D${s.day} 雇人`); }
    if (last && st.adaptStock) {
      const want = last.served + last.lostSoldOut * 0.9;
      plan.stock = Math.max(20, Math.round(want * 1.08));
    }
    if (st.smart && (s.day <= 1 || s.day % 3 === 1)) plan = { ...plan, ...optimizePlan(s, plan) };
    if (st.smart && s.fatigue > 7 && s.outlet.staff < 1 && s.cash > 3000) G.applyUpgrade(s, 'hire');
    if (s.fatigue > 9 && !st.hire) plan.rest = s.day % 7 === 0; else plan.rest = false;
    plan.slots = { ...plan.slots };
    const rec = G.runDay(s, plan);
    plan = { ...s.plan };
    // 来访顾客：默认答应"便宜"的请求，拒绝"贵"的
    if (s.today.visitor && !s.today.sick) {
      const exp = visitExperience(s, s.today.visitor, rec);
      const req = npcRequest(s, s.today.visitor, exp);
      const opts2 = requestOptions(s, s.today.visitor, req);
      const o = opts.npcAccept ? opts2[0] : (opts2.find(x => /no|excuse|free|more_stock/.test(x.id)) || opts2.at(-1));
      applyResponse(s, s.today.visitor, req, o.id, exp, G.rngOf(s));
    }
    if (DETAIL && opts.verbose) console.log(`D${rec.day} ${G.DOW_NAMES[rec.dow]} ${rec.weather} 价${rec.plan.price} 卖${rec.served.toFixed(0)}/${rec.demand.toFixed(0)} 排队丢${rec.lostQueue.toFixed(0)} 卖完丢${rec.lostSoldOut.toFixed(0)} 利润${rec.profit.toFixed(0)} 现金${rec.cash.toFixed(0)} 口碑${rec.rep.toFixed(0)} 熟客${rec.regulars.toFixed(0)} 知名${rec.awareness.toFixed(2)} 疲劳${rec.fatigue.toFixed(1)}`);
    const out = G.endDay(s);
    if (out === 'broke') {
      if (s.debt < 30000 && opts.borrow !== false) { G.borrow(s, Math.ceil(-s.cash / 1000) * 1000 + 2000); log.push(`D${s.day} 借网贷`); s.phase = 'evening'; const o2 = G.endDay(s); if (o2 === 'broke') break; }
      else break;
    }
  }
  return { s, log, nw: G.netWorth(s) - (s.debtFamily || 0), broke: s.phase === 'broke' };
}

// "会算账的玩家"：用引擎的期望值预估（玩家在界面里也能看到同样的保本线/预估）搜索价格、食材、时段
function optimizePlan(s, plan) {
  const C = CATEGORIES[s.category];
  const evalP = p => {
    const f = G.forecast(s, { ...p, stock: 9999 });
    const uc = G.unitCost(s, p);
    const be = G.breakEvenInfo(s, p);
    return f.res.revenue + f.res.addonRevenue - f.res.served * uc - (be.fixed || 0) + f.res.avgSat * 40; // 小幅看重满意度（口碑/熟客的长期价值）
  };
  let best = { ...plan }, bestV = evalP(best);
  for (const pm of [0.8, 0.9, 1, 1.1, 1.2, 1.35]) for (const q of [1, 2]) {
    const p = { ...best, price: Math.round(C.ref * pm / C.priceStep) * C.priceStep, quality: q };
    const v = evalP(p); if (v > bestV) { best = p; bestV = v; }
  }
  for (const t of SLOT_IDS) {
    const p = { ...best, slots: { ...best.slots, [t]: !best.slots[t] } };
    if (!SLOT_IDS.some(x => p.slots[x])) continue;
    const hours = SLOT_IDS.filter(x => p.slots[x]).length;
    if (hours > 3) continue;
    const v = evalP(p); if (v > bestV + 20) { best = p; bestV = v; }
  }
  return { price: best.price, quality: best.quality, slots: best.slots };
}

function pickPolicy(strat, evId, choiceId) {
  const prefs = {
    franchise: strat === 'expander' ? 'sign' : 'refuse', rent_hike: 'negotiate', newcomer: strat === 'lowprice' ? 'match' : 'hold',
    storm_warning: 'ok', group_order: 'accept', raise: 'half', supplier_deal: 'yes', uncle: strat === 'expander' ? 'yes' : 'no',
    weird_dish: 'try', inspection: 'cooperate', price_shock: strat === 'cheapskate' ? 'downgrade' : 'absorb', heartburn_scandal: 'apologize',
    truce: 'yes', equipment_sale: 'buy', finale: 'festival', franchise_run: 'report', newcomer_end: 'ok', supplier_end: 'ok', price_shock_end: 'ok',
  };
  return prefs[evId] === choiceId;
}
function pickPlanOverrides(s, plan) { return { price: s.plan.price, quality: s.plan.quality }; }

// ——— 主程序 ———
if (import.meta.url === `file://${process.argv[1]}`) {
  const t0 = Date.now();
  const rows = [];
  const cats = Object.keys(CATEGORIES);
  for (let i = 0; i < NSEED; i++) {
    const seed = 'BAL' + i;
    for (let sp = 0; sp < 3; sp++) for (const cat of cats) for (const strat of Object.keys(STRATS)) {
      const { s, nw, broke } = botPlay(seed, sp, cat, strat);
      rows.push({ seed, spot: s.spot.tplId, cat, strat, nw: Math.round(nw), broke, profit: Math.round(s.totals.profit), served: Math.round(s.totals.served), rep: Math.round(s.rep), regs: Math.round(G.sumRegulars(s.regulars)), days: s.day, rivalsClosed: s.rivals.filter(r => r.closed).length, sick: s.sickDays });
    }
  }
  const by = (key) => {
    const m = {};
    for (const r of rows) { const k = r[key]; (m[k] = m[k] || []).push(r); }
    return Object.entries(m).map(([k, rs]) => {
      const nws = rs.map(r => r.nw).sort((a, b) => a - b);
      return { [key]: k, n: rs.length, med: nws[Math.floor(nws.length / 2)], p10: nws[Math.floor(nws.length * 0.1)], p90: nws[Math.floor(nws.length * 0.9)], broke: (rs.filter(r => r.broke).length / rs.length * 100).toFixed(0) + '%', win: (rs.filter(r => r.nw > 10000).length / rs.length * 100).toFixed(0) + '%', rep: Math.round(rs.reduce((a, b) => a + b.rep, 0) / rs.length), regs: Math.round(rs.reduce((a, b) => a + b.regs, 0) / rs.length), sick: (rs.reduce((a, b) => a + b.sick, 0) / rs.length).toFixed(1) };
    });
  };
  console.log(`共 ${rows.length} 局，用时 ${Date.now() - t0} ms（净资产起点 10000；win=净资产>10000）`);
  console.table(by('strat'));
  console.table(by('cat'));
  console.table(by('spot'));
  // 品类 × 策略 中位数
  const grid = {};
  for (const r of rows) { grid[r.cat] = grid[r.cat] || {}; (grid[r.cat][r.strat] = grid[r.cat][r.strat] || []).push(r.nw); }
  const g2 = {};
  for (const [c, o] of Object.entries(grid)) { g2[c] = {}; for (const [st, a] of Object.entries(o)) { a.sort((x, y) => x - y); g2[c][st] = a[Math.floor(a.length / 2)]; } }
  console.table(g2);
  // 每个种子的最佳组合 vs 平均——检查是否"选址选品"有意义
  const seeds = {};
  for (const r of rows.filter(r => r.strat === 'smart')) { (seeds[r.seed] = seeds[r.seed] || []).push(r); }
  let spread = 0;
  for (const rs of Object.values(seeds)) { rs.sort((a, b) => b.nw - a.nw); spread += rs[0].nw - rs.at(-1).nw; }
  console.log('smart 策略：每个种子最好与最差选址选品的净资产差（平均）', Math.round(spread / Object.keys(seeds).length));
  const top = {};
  for (const rs of Object.values(seeds)) { rs.sort((a, b) => b.nw - a.nw); const k = rs[0].cat; top[k] = (top[k] || 0) + 1; }
  console.log('每个种子 smart 最佳品类分布：', top);
}
