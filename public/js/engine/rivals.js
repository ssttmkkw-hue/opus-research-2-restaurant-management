// 经营对手：与玩家遵守同一套市场模拟和账本规则；每晚根据自身经营状况选择行动。
// 行动集合是有限且可校验的；AI 模式下由模型在合法行动中挑选并给出理由，引擎仍负责校验与执行。
import { CATEGORIES, QUALITY, PORTION, SLOT_IDS } from './data.js';

export const ARCHETYPES = {
  lowprice: {
    id: 'lowprice', names: ['刘大锅', '胡一勺', '老钱'], title: '薄利多销派', emoji: '🧔',
    priceMult: 0.78, quality: 1, portion: 2, staff: 2, costEff: 0.82, cash: 12000, rep: 55, aw: 0.85,
    motto: '一份赚一块，一天卖三百份，你算算', aggression: 0.8, stubborn: 0.2, coop: 0.4,
  },
  craftsman: {
    id: 'craftsman', names: ['陈师傅', '老马', '周师傅'], title: '手艺流', emoji: '👨‍🍳',
    priceMult: 1.18, quality: 2, portion: 1, staff: 0, costEff: 1.0, cash: 7000, rep: 70, aw: 0.8,
    motto: '火候到了，价钱自然就到了', aggression: 0.1, stubborn: 0.9, coop: 0.6,
  },
  influencer: {
    id: 'influencer', names: ['糖糖', '朵朵', '小鹿'], title: '网红营销派', emoji: '🤳',
    priceMult: 1.3, quality: 1, portion: 0, staff: 1, costEff: 1.05, cash: 16000, rep: 52, aw: 0.7,
    motto: '先出片，再出餐', aggression: 0.5, stubborn: 0.3, coop: 0.5, marketing: true,
  },
  chain: {
    id: 'chain', names: ['宇宙第一{c}', '巷口满分{c}', '一品{c}'], title: '连锁品牌', emoji: '🏪',
    priceMult: 1.0, quality: 1, portion: 1, staff: 2, costEff: 0.88, cash: 22000, rep: 58, aw: 0.95, rentMult: 3.0,
    motto: '标准化，就是不出错也不出彩', aggression: 0.5, stubborn: 0.5, coop: 0.2, kpiDays: 8,
  },
  neighbor: {
    id: 'neighbor', names: ['王婶', '李姐', '张阿婆'], title: '熟人经济', emoji: '👩‍🦳',
    priceMult: 0.92, quality: 1, portion: 1, staff: 0, costEff: 0.95, cash: 6000, rep: 66, aw: 0.85, regularsBoost: 1.5,
    motto: '街坊邻居的，抹个零算啥', aggression: 0.15, stubborn: 0.6, coop: 0.7,
  },
  expander: {
    id: 'expander', names: ['阿飞', '大鹏', '小强'], title: '盲目扩张派', emoji: '😎',
    priceMult: 0.95, quality: 1, portion: 1, staff: 1, costEff: 1.0, cash: 9000, rep: 50, aw: 0.75,
    motto: '先把规模做起来，利润以后再说', aggression: 0.6, stubborn: 0.2, coop: 0.3, expands: true,
  },
};

// 根据商圈选对手：品类要和商圈搭（玩家在"转一圈"时就能看到他们的招牌和价格）
export function generateRivals(spot, rng) {
  const segTotals = {};
  for (const t of SLOT_IDS) for (const [g, n] of Object.entries(spot.passers[t])) segTotals[g] = (segTotals[g] || 0) + n;
  const catScore = c => Object.entries(segTotals).reduce((a, [g, n]) => a + n * (CATEGORIES[c].aff[g] || 0), 0) * (CATEGORIES[c].kind === 'snack' ? 0.55 : 1);
  const cats = Object.keys(CATEGORIES).sort((a, b) => catScore(b) - catScore(a));
  const n = rng.chance(0.5) ? 3 : 2;
  const types = rng.shuffle(Object.keys(ARCHETYPES));
  const catList = [cats[0]];
  for (const c of rng.shuffle(cats.slice(1, 5))) if (catList.length < n) catList.push(c);
  const usedNames = new Set();
  return catList.map((c, i) => makeRival(types[i], c, spot, rng, usedNames, i));
}

export function makeRival(typeId, cat, spot, rng, usedNames = new Set(), idx = 0) {
  const a = ARCHETYPES[typeId];
  const C = CATEGORIES[cat];
  let name = rng.pick(a.names).replace('{c}', C.name.replace('铺', ''));
  if (usedNames.has(name)) name = a.names.find(x => !usedNames.has(x.replace('{c}', C.name))) || name + '二号';
  usedNames.add(name);
  const price = roundPrice(C.ref * a.priceMult * rng.range(0.95, 1.05), C);
  const slots = Object.fromEntries(SLOT_IDS.map(t => [t, (C.slotFit[t] || 0) >= 0.5]));
  return {
    id: 'r' + idx + '_' + typeId, type: typeId, name, cat, emoji: a.emoji, title: a.title, motto: a.motto,
    price, basePrice: price, quality: a.quality, portion: a.portion, staff: a.staff, capMult: 1,
    costEff: a.costEff, cash: a.cash, rep: a.rep, awareness: a.aw, slots,
    fixed: Math.round((a.rentMult ? spot.shopRent * 0.6 * a.rentMult / 3 + 80 : spot.stallFee + 20) + a.staff * (a.rentMult ? 150 : 90) + (CATEGORIES[cat].overhead || 0)),
    regulars: {}, history: [], promo: null, closed: false, lossStreak: 0, mood: 'normal',
    trust: 0, truce: null, stockMult: 1.05, lastAction: null, expanded: false,
  };
}

export function roundPrice(p, C) {
  const step = C.priceStep;
  return Math.max(C.minPrice, Math.round(p / step) * step);
}

export function rivalUnitCost(r) {
  const C = CATEGORIES[r.cat];
  return C.cost * QUALITY[r.quality].costMult * PORTION[r.portion].costMult * r.costEff;
}

// 对手的合法行动（AI 模式下作为候选列表给模型）
export function legalRivalActions(r, ctx) {
  const C = CATEGORIES[r.cat];
  const unit = rivalUnitCost(r);
  const acts = [{ id: 'hold', label: '按兵不动' }];
  if (r.price - C.priceStep >= unit * 1.08) acts.push({ id: 'cut', label: `降价到 ${fmt(r.price - C.priceStep)} 元` });
  if (r.price - 2 * C.priceStep >= unit * 1.08) acts.push({ id: 'cut2', label: `大降价到 ${fmt(r.price - 2 * C.priceStep)} 元` });
  if (r.price + C.priceStep <= C.ref * 1.6) acts.push({ id: 'raise', label: `涨价到 ${fmt(r.price + C.priceStep)} 元` });
  if (r.cash > 1500 && !r.promo) acts.push({ id: 'promo', label: '搞三天"第二份半价"（花推广费）' });
  if (r.cash > 2000 && r.quality < 2) acts.push({ id: 'quality_up', label: '升级食材' });
  if (r.quality > 0) acts.push({ id: 'quality_down', label: '换便宜食材省成本' });
  if (r.cash > 3000 && r.staff < 3) acts.push({ id: 'hire', label: '加一个帮工' });
  if (r.staff > 0) acts.push({ id: 'fire', label: '辞掉一个帮工' });
  if (ctx.priceWar && !r.truce && ctx.sameKind) acts.push({ id: 'propose_truce', label: '找玩家谈"错峰不打价格战"' });
  if (r.lossStreak >= 7 || r.cash < r.fixed * 3 || (ARCHETYPES[r.type].kpiDays && r.lossStreak >= ARCHETYPES[r.type].kpiDays)) acts.push({ id: 'exit', label: '关店转让设备' });
  if (ARCHETYPES[r.type].expands && !r.expanded && r.cash > 6000) acts.push({ id: 'expand', label: '开第二个档口' });
  return acts;
}

const fmt = x => (Math.round(x * 10) / 10).toString();

// 规则型决策：根据性格与近况打分，返回 {id, reason}
export function decideRival(r, ctx, rng) {
  const a = ARCHETYPES[r.type];
  const acts = legalRivalActions(r, ctx);
  const h = r.history.slice(-3);
  const avgProfit = h.length ? h.reduce((x, y) => x + y.profit, 0) / h.length : 0;
  const lostToPlayer = ctx.lostToPlayer || 0;
  // 小老板不会天天折腾：刚动过手的几天里更倾向观望（快亏死时除外）
  const since = r.lastAction && r.lastAction.id !== 'hold' ? (ctx.day ?? 99) - r.lastAction.day : 99;
  const calm = since < 3 && r.cash > r.fixed * 5 ? 2.6 - since * 0.6 : 0;
  const scores = {};
  for (const act of acts) {
    let s = 0;
    switch (act.id) {
      case 'hold': s = 1 + a.stubborn * 1.5 + (avgProfit > 200 ? 1 : 0) + calm; break;
      case 'cut': s = (avgProfit < 100 ? 1.2 : 0) + a.aggression * (lostToPlayer > 15 ? 1.5 : 0.3) + (ctx.playerCheaper ? a.aggression : 0); break;
      case 'cut2': s = a.aggression * (lostToPlayer > 30 ? 1.4 : 0) + (r.cash > 8000 ? 0.3 : -0.5); break;
      case 'raise': s = (ctx.soldOutOften ? 1.6 : 0) + (avgProfit > 400 ? 0.6 : 0) + (ctx.playerPricier ? 0.6 : 0) - a.aggression * 0.5; break;
      case 'promo': s = (a.marketing ? 1.5 : 0.3) + (avgProfit < 0 ? 0.5 : 0); break;
      case 'quality_up': s = (a.stubborn > 0.5 ? 0.5 : 0) + (ctx.playerBetterQuality ? 0.8 : 0) + (r.rep < 50 ? 0.6 : 0); break;
      case 'quality_down': s = (avgProfit < -100 ? 0.9 : 0) - a.stubborn; break;
      case 'hire': s = (ctx.queueLoss > 15 ? 1.6 : 0) - 0.3; break;
      case 'fire': s = (avgProfit < 0 && !ctx.queueLoss ? 1.0 : -0.5); break;
      case 'propose_truce': s = a.coop * 2.2; break;
      case 'exit': s = (r.lossStreak >= 10 ? 4 : 0.3) + (r.cash < r.fixed * 3 ? 4 : 0) + (a.kpiDays && r.lossStreak >= a.kpiDays ? 5 : 0); break;
      case 'expand': s = 1.5; break;
    }
    scores[act.id] = s + rng.range(0, 0.6);
  }
  const best = acts.reduce((x, y) => (scores[y.id] > scores[x.id] ? y : x));
  return { id: best.id, label: best.label, reason: explainChoice(best.id, r, ctx, avgProfit) };
}

function explainChoice(id, r, ctx, avgProfit) {
  const p = Math.round(avgProfit);
  switch (id) {
    case 'hold': return avgProfit > 0 ? `最近日均赚 ${p} 元，觉得没必要折腾` : `日均 ${p} 元，但他决定再观察观察`;
    case 'cut': case 'cut2': return ctx.lostToPlayer > 15 ? `昨天约有 ${Math.round(ctx.lostToPlayer)} 位顾客去了你那儿，他坐不住了` : `生意不好（日均 ${p} 元），想用低价拉人`;
    case 'raise': return ctx.soldOutOften ? '他家最近总是卖断货，干脆涨价' : `你卖得比他贵，他觉得自己也能涨`;
    case 'promo': return '想搞点动静，花钱做推广';
    case 'quality_up': return ctx.playerBetterQuality ? '听说你家料更足，他也换了好料' : '口碑在下滑，想挽回';
    case 'quality_down': return `连续亏钱（日均 ${p} 元），开始省料`;
    case 'hire': return '排队太长丢了不少客，加了个人';
    case 'fire': return '生意淡，减人省工资';
    case 'propose_truce': return '价格战打得两败俱伤，想找你谈谈';
    case 'exit': return `连续亏损 ${r.lossStreak} 天、现金只剩 ${Math.round(r.cash)} 元`;
    case 'expand': return '觉得自己行了，要开第二个档口';
  }
  return '';
}

// 执行行动（引擎校验：AI 给出的 id 不在合法列表里就退回规则决策）
export function applyRivalAction(r, actId, ctx) {
  const C = CATEGORIES[r.cat];
  const legal = legalRivalActions(r, ctx).map(a => a.id);
  if (!legal.includes(actId)) return false;
  switch (actId) {
    case 'cut': r.price = roundPrice(r.price - C.priceStep, C); break;
    case 'cut2': r.price = roundPrice(r.price - 2 * C.priceStep, C); break;
    case 'raise': r.price = roundPrice(r.price + C.priceStep, C); break;
    case 'promo': r.promo = { until: ctx.day + 3 }; r.cash -= 600; r.awareness = Math.min(1, r.awareness + 0.05); break;
    case 'quality_up': r.quality = Math.min(2, r.quality + 1); break;
    case 'quality_down': r.quality = Math.max(0, r.quality - 1); break;
    case 'hire': r.staff += 1; r.fixed += 150; break;
    case 'fire': r.staff -= 1; r.fixed -= 150; break;
    case 'propose_truce': r.truceProposed = ctx.day; break;
    case 'exit': r.closed = true; r.closedDay = ctx.day; break;
    case 'expand': r.expanded = true; r.fixed += 260; r.cash -= 5000; r.awareness = Math.min(1, r.awareness + 0.05); break;
  }
  r.lastAction = { day: ctx.day, id: actId };
  return true;
}
