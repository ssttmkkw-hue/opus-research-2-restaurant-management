// "经营创意"与"承诺"的统一执行层：任何自由输入（玩家创意、对顾客的承诺、事件选择）
// 最终都要落成下面这些有限的"积木"，由引擎按档位换算成数字、核算成本、校验前提。
// AI 只能挑积木和档位（1-3），不能直接写数字——效果越大，代价越大。
import { CATEGORIES, SEGMENTS, SEGMENT_IDS } from './data.js';
import { NICHES } from './locations.js';

export const COMPONENTS = {
  discount: { name: '折扣/优惠', desc: '对某些客群或时段打折（直接少收钱）', params: ['segments', 'pct', 'slots'] },
  freebie: { name: '赠送/加量', desc: '免费续饭、送汤、送小菜等：每份多花料钱，顾客更满意', params: ['segments', 'level', 'what'] },
  marketing: { name: '宣传推广', desc: '传单、短视频、地推、联名海报：一次性花钱提升知名度', params: ['level', 'channel', 'segments'] },
  membership: { name: '会员/储值', desc: '熟客预存钱享折扣：先收现金（是负债不是收入），熟客更难流失', params: ['level'] },
  variant: { name: '菜品改良', desc: '少油版、加辣、软烂版、高蛋白版：针对某客群更对胃口，料本略升', params: ['segments', 'level', 'what'] },
  addon: { name: '新增加购品', desc: '新增一款可加购的小产品（饮料、小菜、甜品）', params: ['what', 'price', 'level'] },
  niche: { name: '开发隐藏客群', desc: '针对附近特定人群（骑手、夜班、健身党、陪护家属…）推出专门供应', params: ['nicheId', 'level', 'what'] },
  delivery: { name: '外卖/配送', desc: '上外卖平台：抽成约 22%，多一份包装费，下雨也有单', params: ['level'] },
  charity: { name: '公益/邻里', desc: '送环卫工早餐、给老人优惠：花小钱攒口碑', params: ['level', 'what'] },
  service: { name: '服务改进', desc: '扫码点单、提前预订、排队叫号：减少等待感', params: ['level', 'what'] },
};

const L = l => Math.max(1, Math.min(3, Math.round(l || 1)));
const clampPct = p => Math.max(5, Math.min(50, Math.round(p || 10)));

function segList(segs) {
  if (!segs || segs === 'all' || (Array.isArray(segs) && segs.includes('all'))) return SEGMENT_IDS.slice();
  return (Array.isArray(segs) ? segs : [segs]).filter(s => SEGMENTS[s]);
}

// 把一个组件编译成"效果 + 成本"。返回 {ok, error?, effect, oneTime, daily, notes[]}
export function compileComponent(c, state) {
  const cat = CATEGORIES[state.category];
  const unit = cat.cost; // 用品类基准料本衡量"加量"的钱
  const lv = L(c.level);
  const notes = [];
  const eff = { utilBonus: {}, satBonus: {}, priceMultBySeg: {}, perServing: {}, capMult: 1, awareness: 0, niches: [], addon: null, delivery: null, membership: null, churnMult: 1, repOnce: 0, slotOnly: null, waitPerceived: 0 };
  let oneTime = 0, daily = 0;
  switch (c.type) {
    case 'discount': {
      const pct = clampPct(c.pct);
      const segs = segList(c.segments);
      for (const g of segs) { eff.priceMultBySeg[g] = 1 - pct / 100; }
      if (Array.isArray(c.slots) && c.slots.length) eff.slotOnly = c.slots;
      notes.push(`${segs.length === SEGMENT_IDS.length ? '所有人' : segs.map(g => SEGMENTS[g].name).join('、')}打 ${(10 - pct / 10).toFixed(1)} 折，少收的钱就是成本`);
      break;
    }
    case 'freebie': {
      const segs = segList(c.segments);
      const extra = unit * [0, 0.12, 0.22, 0.35][lv];
      for (const g of segs) { eff.perServing[g] = extra; eff.satBonus[g] = [0, 0.05, 0.09, 0.13][lv]; eff.utilBonus[g] = [0, 0.18, 0.32, 0.45][lv] * (g === 'worker' || g === 'student' ? 1.3 : 0.8); }
      notes.push(`每位受惠顾客多花约 ${extra.toFixed(1)} 元料钱`);
      break;
    }
    case 'marketing': {
      oneTime = [0, 300, 900, 2200][lv];
      eff.awareness = [0, 0.06, 0.12, 0.2][lv];
      const segs = c.segments ? segList(c.segments) : [];
      for (const g of segs) eff.utilBonus[g] = 0.1 * lv;
      notes.push(`一次性花 ${oneTime} 元，知名度提升（越到后面越难涨）`);
      break;
    }
    case 'membership': {
      eff.membership = { deposit: [0, 100, 200, 300][lv], discount: [0, 0.05, 0.08, 0.12][lv], joinRate: [0, 0.35, 0.25, 0.15][lv] };
      eff.churnMult = [1, 0.75, 0.6, 0.5][lv];
      notes.push(`熟客充 ${eff.membership.deposit} 元享 ${(10 - eff.membership.discount * 100 / 10).toFixed(1)} 折；预收款是负债，消费时才算收入`);
      break;
    }
    case 'variant': {
      const segs = segList(c.segments);
      const costUp = [0, 0.05, 0.1, 0.18][lv];
      for (const g of segs) { eff.utilBonus[g] = [0, 0.15, 0.28, 0.4][lv]; eff.satBonus[g] = [0, 0.03, 0.05, 0.08][lv]; eff.perServing[g] = unit * costUp; }
      oneTime = [0, 100, 300, 700][lv];
      notes.push(`研发/试做 ${oneTime} 元；目标客群每份料本 +${Math.round(costUp * 100)}%`);
      break;
    }
    case 'addon': {
      const price = Math.max(1, Math.min(30, Math.round(c.price || 5)));
      const cost = price * [0, 0.45, 0.38, 0.3][lv];
      eff.addon = { name: String(c.what || '新品').slice(0, 10), price, cost, attach: [0, 0.12, 0.18, 0.25][lv] };
      oneTime = [0, 150, 400, 800][lv];
      notes.push(`加购价 ${price} 元，料本约 ${cost.toFixed(1)} 元，预计 ${Math.round(eff.addon.attach * 100)}% 的客人会加购（看客群）`);
      break;
    }
    case 'niche': {
      const n = NICHES[c.nicheId];
      if (!n) return { ok: false, error: '没有这个客群' };
      if (!state.spot.niches.includes(n.id)) return { ok: false, error: `附近其实没有成规模的「${n.name}」，这招在这儿使不上劲` };
      eff.niches.push({ id: n.id, level: lv });
      oneTime = [0, 200, 500, 1000][lv];
      const extra = unit * [0, 0.05, 0.1, 0.15][lv];
      eff.nichePerServing = extra;
      notes.push(`开发「${n.name}」：一次性 ${oneTime} 元（适配/地推），每份多 ${extra.toFixed(1)} 元`);
      break;
    }
    case 'delivery': {
      if (state.outlet.format !== 'shop') return { ok: false, error: '外卖平台开店要营业执照和食品经营许可证，流动小摊办不下来——得先有个门面' };
      eff.delivery = { level: lv, commission: 0.22, pack: 1.2, base: [0, 25, 40, 55][lv] };
      oneTime = [0, 300, 800, 1500][lv];
      notes.push(`平台抽成 22% + 每单包装 1.2 元；一次性上线/推广 ${oneTime} 元`);
      break;
    }
    case 'charity': {
      daily = [0, 25, 50, 90][lv];
      eff.repDaily = [0, 0.25, 0.45, 0.7][lv];
      eff.utilBonus.auntie = 0.08 * lv;
      notes.push(`每天花 ${daily} 元，口碑慢慢涨（街坊最吃这一套）`);
      break;
    }
    case 'service': {
      oneTime = [0, 200, 600, 1500][lv];
      eff.waitPerceived = [0, 0.15, 0.25, 0.35][lv];
      notes.push(`一次性 ${oneTime} 元；顾客对排队的不耐烦降低约 ${Math.round(eff.waitPerceived * 100)}%`);
      break;
    }
    default:
      return { ok: false, error: `引擎没有"${c.type}"这种积木` };
  }
  return { ok: true, effect: eff, oneTime, daily, notes };
}

// 把提案（若干组件）编译成一个持续生效的政策
export function compileProposal(prop, state) {
  const comps = (prop.components || []).slice(0, 4);
  if (!comps.length) return { ok: false, error: '没有可执行的内容' };
  const compiled = [];
  let oneTime = 0, daily = 0; const notes = [], errors = [];
  for (const c of comps) {
    const r = compileComponent(c, state);
    if (!r.ok) { errors.push(r.error); continue; }
    compiled.push({ comp: c, ...r }); oneTime += r.oneTime; daily += r.daily; notes.push(...r.notes);
  }
  if (!compiled.length) return { ok: false, error: errors.join('；') };
  const duration = prop.duration ? Math.max(1, Math.min(30, Math.round(prop.duration))) : null;
  return {
    ok: true, errors,
    policy: {
      id: 'p' + Math.floor(Math.random() * 1e9).toString(36), name: String(prop.title || '新点子').slice(0, 16), source: prop.source || 'creative',
      target: prop.target || null, components: compiled.map(x => x.comp), effects: compiled.map(x => x.effect),
      oneTime, daily, notes, startDay: state.day + (prop.startNow ? 0 : 1), endDay: duration ? state.day + duration : null,
      summary: prop.summary || '', risks: prop.risks || [], aiMade: !!prop.aiMade,
    },
  };
}

// 聚合所有生效政策，给市场模拟用
export function aggregatePolicies(state, day) {
  const agg = { utilBonus: {}, satBonus: {}, priceMultBySeg: {}, perServing: {}, capMult: 1, niches: [], addons: [], delivery: null, membership: null, churnMult: 1, daily: 0, repDaily: 0, waitPerceived: 0, nichePerServing: 0, npcOnly: [] };
  for (const p of state.policies) {
    if (p.startDay > day || (p.endDay && p.endDay < day) || p.cancelled) continue;
    if (p.target && p.target.startsWith('npc:')) { agg.npcOnly.push(p); agg.daily += p.daily; continue; }
    agg.daily += p.daily;
    for (const e of p.effects) {
      for (const [g, v] of Object.entries(e.utilBonus)) agg.utilBonus[g] = (agg.utilBonus[g] || 0) + v;
      for (const [g, v] of Object.entries(e.satBonus)) agg.satBonus[g] = (agg.satBonus[g] || 0) + v;
      for (const [g, v] of Object.entries(e.priceMultBySeg)) agg.priceMultBySeg[g] = Math.min(agg.priceMultBySeg[g] ?? 1, v);
      for (const [g, v] of Object.entries(e.perServing)) agg.perServing[g] = (agg.perServing[g] || 0) + v;
      agg.niches.push(...e.niches.map(n => ({ ...n, policyId: p.id })));
      if (e.addon) agg.addons.push(e.addon);
      if (e.delivery) agg.delivery = e.delivery;
      if (e.membership) agg.membership = e.membership;
      agg.churnMult *= e.churnMult;
      agg.repDaily += e.repDaily || 0;
      agg.waitPerceived = Math.max(agg.waitPerceived, e.waitPerceived || 0);
      agg.nichePerServing = Math.max(agg.nichePerServing, e.nichePerServing || 0);
    }
  }
  // 叠加封顶：防止堆政策无限加成
  for (const g of Object.keys(agg.utilBonus)) agg.utilBonus[g] = Math.min(0.9, agg.utilBonus[g]);
  for (const g of Object.keys(agg.satBonus)) agg.satBonus[g] = Math.min(0.2, agg.satBonus[g]);
  return agg;
}

// 隐藏客群的每日需求：受产品适配度和价格影响（引擎计算，AI 不能改）
export function nicheDemand(state, nicheRef, price) {
  const n = NICHES[nicheRef.id];
  const cat = CATEGORIES[state.category];
  const seg = SEGMENTS[n.baseSeg];
  const relPrice = price / (cat.ref * seg.wealth * n.priceTol);
  const priceFactor = Math.max(0.15, Math.min(1.3, 1 - (relPrice - 1) * 1.2));
  const levelFactor = [0, 0.55, 0.8, 1][nicheRef.level];
  const repFactor = 0.6 + state.rep / 125;
  const out = [];
  for (const [slot, cnt] of Object.entries(n.slots)) {
    out.push({ id: n.id, slot, count: cnt * priceFactor * levelFactor * repFactor, price, sat: 0.72 });
  }
  return out;
}
