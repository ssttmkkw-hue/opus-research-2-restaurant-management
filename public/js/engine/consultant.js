// 原创顾问"实哥"（周实在）的诊断：所有数字都从引擎账本和商圈数据算出来。
// AI 模式下，模型只负责把这些事实"说成直播间的话"，并且回复中出现的数字会被校验。
import { CATEGORIES, SEGMENTS, SEGMENT_IDS, SLOTS, SLOT_IDS, QUALITY, FORMATS } from './data.js';
import { NICHES, POI } from './locations.js';
import * as G from './game.js';

const r0 = Math.round;
const r1 = x => Math.round(x * 10) / 10;

export const CONSULTANT = {
  name: '实哥', full: '周实在', title: '开过 11 家店、关过 7 家的餐饮老炮',
  persona: '说话直、算账快、爱用具体数字打脸；看不得乱花钱和"情怀"；嘴上刻薄，心里希望小老板活下去。口头禅："先别谈梦想，谈谈保本线。""手机举高，转一圈我看看。""账不会骗人，人会。"',
};

// 开业前：评估一个"选址 + 品类"组合
export function scoutDiagnosis(state, spotIdx, catId) {
  const spot = state.candidates[spotIdx];
  const C = CATEGORIES[catId];
  const tmp = G.createGame(state.seed);
  const s = { ...tmp, rngS: tmp.rngS.slice(), candidates: JSON.parse(JSON.stringify(state.candidates)) };
  G.setupBusiness(s, spotIdx, catId);
  // 估算：开业初期（知名度低）与稳定期（知名度 0.75）的工作日期望客数
  const plan = { ...s.plan, stock: 9999 };
  s.today.weather = 'sunny';
  const early = G.forecast(s, plan).res;
  s.awareness = 0.75; s.rep = 58;
  const mature = G.forecast(s, plan).res;
  const be = G.breakEvenInfo(s, plan);
  const pools = G.segPools(s, catId);
  const fitList = SEGMENT_IDS.map(g => ({ g, pool: pools[g], aff: C.aff[g] || 0 })).filter(x => x.pool > 5).sort((a, b) => b.pool - a.pool);
  const matchScore = fitList.reduce((a, x) => a + x.pool * x.aff, 0) / Math.max(1, fitList.reduce((a, x) => a + x.pool, 0));
  const sameCat = spot.rivals.filter(r => r.cat === catId);
  const sameKind = spot.rivals.filter(r => CATEGORIES[r.cat].kind === C.kind);
  const bestSlots = SLOT_IDS.filter(t => plan.slots[t]).map(t => ({ t, n: mature.slots[t]?.served || 0 })).sort((a, b) => b.n - a.n);
  const dailyProfitMature = mature.served * be.margin + mature.addonRevenue * 0.7 - be.fixed;
  const issues = [];
  if (matchScore < 0.45) issues.push(`这儿的主力客群是${fitList.slice(0, 2).map(x => SEGMENTS[x.g].name).join('和')}，跟${C.name}不太对付（匹配度 ${r0(matchScore * 100)}%）`);
  if (sameCat.length) issues.push(`同品类对手：${sameCat.map(r => `${r.name}（${r.price} 元，${r.title}）`).join('、')}——你要么更便宜、要么更好、要么更快`);
  if (fitList.some(x => x.g === 'commuter' && x.pool > 80) && C.prepSec > 40) issues.push(`赶路人多，但${C.name}一份要 ${C.prepSec} 秒——一个人做，早高峰必排队`);
  if (spot.siteEndDay && fitList[0]?.g === 'worker') issues.push(`工地公示牌写着第 ${spot.siteEndDay} 天完工，工人一撤，你的主力客群少一大半`);
  if (be.fixed > 0 && spot.stallFee > 100) issues.push(`摊位费一天 ${spot.stallFee}，不低`);
  let verdict = 'ok';
  if (dailyProfitMature < 80) verdict = 'stop'; else if (dailyProfitMature < 250 || issues.length >= 2) verdict = 'risky';
  return {
    spot: spot.name, cat: C.name, fee: spot.stallFee, equip: C.equip,
    early: r0(early.served), mature: r0(mature.served), unitCost: r1(be.unitCost), price: plan.price, margin: r1(be.margin),
    fixed: r0(be.fixed), breakEven: be.units, matchScore: r0(matchScore * 100), dailyProfitMature: r0(dailyProfitMature),
    topSegs: fitList.slice(0, 3).map(x => ({ name: SEGMENTS[x.g].name, emoji: SEGMENTS[x.g].emoji, pool: r0(x.pool), aff: x.aff })),
    bestSlots: bestSlots.slice(0, 2).map(x => SLOTS.find(s => s.id === x.t).name),
    sameCat: sameCat.map(r => r.name), issues, verdict,
  };
}

// 营业中：读账本诊断
export function liveDiagnosis(state, context = {}) {
  const C = CATEGORIES[state.category];
  const H = state.history.filter(h => !h.closed);
  const recent = H.slice(-5);
  const n = Math.max(1, recent.length);
  const avg = k => recent.reduce((a, h) => a + (h[k] || 0), 0) / n;
  const be = G.breakEvenInfo(state);
  const revenue = avg('totalRev'), profit = avg('profit'), served = avg('served');
  const demand = avg('demand'), lostQ = avg('lostQueue'), lostS = avg('lostSoldOut'), waste = avg('waste'), wasteCost = avg('wasteCost');
  const fee = state.outlet.format === 'shop' ? state.spot.shopRent : state.spot.stallFee;
  const rentPct = revenue > 0 ? fee / revenue : 1;
  const totalPassers = SLOT_IDS.reduce((a, t) => a + Object.values(G.currentPassers(state)[t]).reduce((x, y) => x + y, 0), 0);
  const conv = totalPassers > 0 ? served / totalPassers : 0;
  const invest = state.totals.invest, decor = state.totals.decor;
  const cumProfit = state.totals.profit;
  const facts = {
    day: state.day, cat: C.name, spot: state.spot.name, format: FORMATS[state.outlet.format].name,
    price: state.plan.price, unitCost: r1(be.unitCost), margin: r1(be.margin), grossPct: r0(be.grossPct * 100),
    fixedPerDay: r0(be.fixed), breakEvenUnits: be.units === Infinity ? '永远' : be.units, avgServed: r0(served), avgRevenue: r0(revenue), avgProfit: r0(profit),
    passersPerDay: r0(totalPassers), conversionPct: r1(conv * 100), lostQueuePerDay: r0(lostQ), lostSoldOutPerDay: r0(lostS), wastePerDay: r0(waste), wasteCostPerDay: r0(wasteCost),
    rentPct: r0(rentPct * 100), cash: r0(state.cash), debt: r0(state.debt + (state.debtFamily || 0)), cumProfit: r0(cumProfit), invested: r0(invest), decor: r0(decor),
    rep: r0(state.rep), regulars: r0(G.sumRegulars(state.regulars)), staff: state.outlet.staff, quality: QUALITY[state.plan.quality].name,
    rivals: state.rivals.filter(r => !r.closed).map(r => ({ name: r.name, cat: CATEGORIES[r.cat].name, price: r.price, title: r.title })),
    heartburn: state.heartburnTotal, days: H.length,
  };
  const issues = [];
  const add = (pri, key, text, fix, danmaku) => issues.push({ pri, key, text, fix, danmaku });
  if (be.margin <= 0) add(10, 'negative_margin', `你一份卖 ${facts.price}，料本就要 ${facts.unitCost}。卖一份亏一份，卖得越多死得越快。`, '先把价格调到料本以上，或者降份量', '卖一份亏一份，这是行为艺术');
  if (profit < 0 && served < be.units) add(9, 'below_breakeven', `保本线是每天 ${facts.breakEvenUnits} 份，你最近平均只卖 ${facts.avgServed} 份，日均亏 ${-facts.avgProfit}。`, '要么开源（客流、转化）要么节流（固定成本）', `差 ${be.units - r0(served)} 份才保本`);
  if (lostQ > Math.max(8, served * 0.12)) add(8, 'queue', `每天有 ${facts.lostQueuePerDay} 个人排着排着走了。人都到门口了你接不住。`, `雇个帮工（日薪 170）或者加设备`, '人到门口了都接不住');
  if (lostS > Math.max(6, served * 0.1)) add(7, 'soldout', `每天卖断货跑掉 ${facts.lostSoldOutPerDay} 个人。备货太保守了。`, '按昨天的"需求"而不是"销量"备货', '饥饿营销把自己饿死了');
  if (waste > Math.max(8, served * 0.2)) add(7, 'waste', `每天倒掉 ${facts.wastePerDay} 份，扔掉 ${facts.wasteCostPerDay} 块钱。`, '少备点，或者剩货打折、送人', `每天往垃圾桶里扔 ${facts.wasteCostPerDay} 块`);
  if (rentPct > 0.3 && revenue > 0) add(6, 'rent', `${state.outlet.format === 'shop' ? '房租' : '摊位费'}占营业额 ${facts.rentPct}%。行业里超过 25% 就是在给房东打工。`, '提高翻台和客单，或者换个便宜的位置', '给房东打工实锤');
  if (state.plan.quality === 0) add(6, 'quality', `你用的是"将就"档的料。现在省下的钱，以后会以烧心投诉的形式还回来（已经 ${facts.heartburn} 起了）。`, '至少用"实在"档', '老板，吃了烧心');
  if (decor > 0 && cumProfit < decor) add(8, 'decor', `装修花了 ${facts.decor}，开业到现在一共才赚了 ${facts.cumProfit}。顾客是来吃饭的，不是来看墙的。`, '别再往装修里砸钱了', `装修 ${facts.decor} vs 利润 ${facts.cumProfit}`);
  if (state.flags.franchise && !state.flags.franchiseRan) add(7, 'franchise', `加盟以后，料本多了 ${r0(state.flags.franchise.markup * 100)}%，还要交营业额 ${r0(state.flags.franchise.mgmt * 100)}% 的管理费。你给总部打工，总部给谁打工？`, '看清合同；能止损就止损', '给总部打工');
  if (state.plan.price / C.ref < 0.8 && be.grossPct < 0.35) add(5, 'too_cheap', `毛利只有 ${facts.grossPct}%。便宜是本事，但得有量撑着——你的量撑不住。`, '低价要配高产能、高效率', '做慈善呢？');
  if (state.plan.price / C.ref > 1.3 && recent.at(-1)?.toRivals?.[0]?.n > 15) add(5, 'too_pricey', `你比${recent.at(-1).toRivals[0].name}贵，每天约 ${r0(recent.at(-1).toRivals[0].n)} 个人去了他家。`, '要么降价，要么让人觉得"值"', '贵得有理由吗');
  // 冷门时段
  const slotEff = SLOT_IDS.filter(t => state.plan.slots[t]).map(t => ({ t, n: recent.reduce((a, h) => a + (h.slots[t]?.served || 0), 0) / n })).filter(x => x.n < 8);
  if (slotEff.length && H.length >= 3) add(4, 'slot', `${slotEff.map(x => SLOTS.find(s => s.id === x.t).name).join('、')}平均只卖 ${slotEff.map(x => r0(x.n)).join('、')} 份，白耗煤气和体力。`, '关掉冷门时段，或者想办法开发那个时段的客人', '开着门等风来');
  if (state.cash < be.fixed * 5 && profit < 0) add(9, 'cash', `现金只剩 ${facts.cash}，按现在的亏法，撑不了几天。`, '先止血：砍成本、少备货；实在不行，及时止损', '现金流告急');
  // 隐藏客群提示（不说破，给线索）
  const unexplored = state.spot.niches.filter(nid => !state.policies.some(p => p.effects?.some(e => e.niches?.some(x => x.id === nid))));
  if (unexplored.length && H.length >= 4) { const nn = NICHES[unexplored[0]]; add(3, 'niche', `你转一圈的时候，注意到"${nn.hint}"了吗？`, '用"经营创意"针对这群人想点办法', null); }
  issues.sort((a, b) => b.pri - a.pri);
  let verdict = 'good';
  if (profit < -50 && (state.cash < 3000 || H.length > 10)) verdict = 'stop';
  else if (profit < 150 || issues.some(i => i.pri >= 8)) verdict = 'fix';
  return { facts, issues: issues.slice(0, 4), verdict, context };
}

// 本地模式的直播台词（模板拼装，明确标注"本地模拟"）
export function localLiveScript(diag, mode = 'live') {
  const f = diag.facts;
  const lines = [];
  lines.push({ who: 'host', text: `来，${f.spot}的${f.cat}老板，手机举高，转一圈我看看。` });
  lines.push({ who: 'host', text: `嗯……先别谈梦想。一份卖 ${f.price}，料本 ${f.unitCost}，毛利 ${f.grossPct}%。每天固定成本 ${f.fixedPerDay}，保本线 ${f.breakEvenUnits} 份。你最近每天卖 ${f.avgServed} 份，日均${f.avgProfit >= 0 ? '赚' : '亏'} ${Math.abs(f.avgProfit)}。` });
  for (const i of diag.issues.slice(0, 3)) lines.push({ who: 'host', text: i.text + (i.fix ? `——${i.fix}。` : '') });
  const v = { good: `结论：能干。账是正的，熟客 ${f.regulars} 个，口碑 ${f.rep}。继续保持，别飘。`, fix: '结论：能救，但得改。上面几条，一条一条改，一周后再来连线。', stop: `结论：劝你止损。现金 ${f.cash}，再开一天多亏一天。沉没成本不是成本，关了不丢人。` }[diag.verdict];
  lines.push({ who: 'host', text: v });
  return lines;
}

export function danmaku(diag, rng) {
  const f = diag.facts;
  const pool = ['老板挺住', '实哥又开始算账了', '我滴妈，这个数字', '治好了我的创业幻想', '看完决定老实上班', '这条街我去过！', '求老板地址', '心疼老板三秒'];
  for (const i of diag.issues) if (i.danmaku) pool.push(i.danmaku, i.danmaku);
  if (f.avgProfit > 300) pool.push('这都能赚？我酸了', '老板带带我');
  if (f.avgProfit < 0) pool.push('保本线：我在天上看着你', '亏麻了');
  if (f.decor > 10000) pool.push('装修行业感谢你', '墙比饭贵');
  if (f.rep > 70) pool.push('吃了不烧心！', '这家真的良心');
  const out = [];
  for (let k = 0; k < 10; k++) out.push(pool[Math.floor((rng ? rng.next() : Math.random()) * pool.length)]);
  return out;
}

// 校验 AI 回复里的数字是否都"有据可查"
export function validateNumbers(text, facts) {
  const allowed = new Set();
  const walk = v => { if (typeof v === 'number') { allowed.add(r0(v)); allowed.add(r1(v)); } else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); else if (typeof v === 'string') (v.match(/\d+(\.\d+)?/g) || []).forEach(x => allowed.add(parseFloat(x))); };
  walk(facts);
  const nums = (text.match(/\d+(\.\d+)?/g) || []).map(parseFloat);
  const bad = nums.filter(x => x > 10 && !allowed.has(x) && !allowed.has(r0(x)) && ![100, 20, 25, 30, 50, 15, 12, 11, 360].includes(x));
  return { ok: bad.length === 0, bad };
}
