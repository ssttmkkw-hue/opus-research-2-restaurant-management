// 结局与称号：根据真实经营数据评定，多种成功路径（小摊稳赚、扩张、转手、止损都算）。
import { CATEGORIES, QUALITY, START_CASH } from './data.js';
import * as G from './game.js';
import { NPCS } from './npcs.js';

const r0 = Math.round;

export function computeEnding(state, reason = 'complete') {
  const C = CATEGORIES[state.category];
  const nw = G.netWorth(state) - (state.debtFamily || 0);
  const gain = nw - START_CASH;
  const T = state.totals;
  const H = state.history;
  const regs = G.sumRegulars(state.regulars);
  const days = H.length;
  const open = H.filter(h => !h.closed);
  const avgPrice = open.length ? open.reduce((a, h) => a + h.plan.price, 0) / open.length : C.ref;
  const avgQuality = open.length ? open.reduce((a, h) => a + h.plan.quality, 0) / open.length : 1;
  const rivalsClosed = state.rivals.filter(r => r.closed).length;
  const truce = state.rivals.some(r => r.truce);
  const npcFans = Object.entries(state.npcs).filter(([, v]) => v.trust >= 50).map(([k]) => NPCS[k].name);
  const npcHaters = Object.entries(state.npcs).filter(([, v]) => v.trust <= -40).map(([k]) => NPCS[k].name);
  const broken = Object.values(state.npcs).reduce((a, v) => a + v.promises.filter(p => p.broken).length, 0);
  const kept = Object.values(state.npcs).reduce((a, v) => a + v.promises.filter(p => !p.broken).length, 0);
  const titles = [];
  const T_ = (id, name, desc, score) => titles.push({ id, name, desc, score });
  if (reason === 'broke') T_('broke', '创业体验卡已到期', `现金流断了。最后一天账上 ${r0(state.cash)} 元。`, 100);
  if (reason === 'quit') T_('quit', gain > -3000 ? '及时止损大师' : '断臂求生者', `第 ${state.day} 天主动收摊，${gain >= 0 ? '带着' : '剩下'} ${r0(nw)} 元离场。沉没成本不是成本。`, 90);
  if (state.flags.soldBusiness) T_('sold', '小摊变现第一人', `把一个小摊卖出 ${state.flags.soldBusiness} 元。`, 95);
  if (T.decor >= 10000 && T.decor > Math.max(0, T.profit)) T_('decor', '装修行业杰出贡献者', `装修花了 ${r0(T.decor)}，经营利润 ${r0(T.profit)}。`, 92);
  if (state.flags.franchise) T_('franchise', state.flags.franchiseRan ? '加盟总部最爱的人' : '品牌事业合伙人', state.flags.franchiseRan ? `加盟费 ${state.flags.franchise.fee} 元换来一块门头和一个教训。` : '每天给总部交管理费。', 88);
  if (state.heartburnTotal >= 10) T_('heartburn', '烧心制造者', `累计引发 ${state.heartburnTotal} 起烧心投诉。`, 85);
  if (avgQuality >= 1.7 && state.rep >= 68 && gain > 0) T_('conscience', '良心商业鬼才', `坚持好料，口碑 ${r0(state.rep)}，还赚了 ${r0(gain)}。贵是贵点，但不烧心。`, 84);
  if (avgQuality >= 1.7 && gain <= 0) T_('martyr', '不烧心但烧钱', `口碑 ${r0(state.rep)}，可惜账本不认情怀。`, 80);
  if (state.outlet.format === 'stall' && gain >= 8000 && T.invest < 5000) T_('cashking', '小摊现金流之王', `一个流动小摊，30 天净赚 ${r0(gain)}。`, 83);
  if (avgPrice / C.ref <= 0.82 && T.served > 2500) T_('volume', '价格屠夫', `均价 ${avgPrice.toFixed(1)} 元，一个月卖出 ${r0(T.served)} 份。`, 75);
  if (regs >= 90) T_('regulars', '街坊团宠', `${r0(regs)} 位熟客把你当食堂。`, 78);
  if (rivalsClosed >= 2) T_('survivor', '卷王之王', `看着 ${rivalsClosed} 家对手关了门。`, 70);
  if (truce) T_('diplomat', '共赢外交家', '和对手错峰经营，不打价格战。', 72);
  if (state.outlet.format === 'shop' && gain > 0) T_('upgrade', '从小摊到门面', `盘下了门面，还赚了 ${r0(gain)}。`, 76);
  if (state.outlet.format === 'shop' && gain <= 0) T_('landlord', '房东的好朋友', `房租交了 ${r0(H.reduce((a, h) => a + (state.outlet.format === 'shop' ? h.fee : 0), 0))} 元。`, 74);
  if (broken >= 2) T_('liar', '画饼大师', `对熟客失信 ${broken} 次。`, 77);
  if (kept >= 3 && broken === 0) T_('promise', '一口唾沫一个钉', `答应熟客的 ${kept} 件事，件件做到。`, 73);
  if (T.waste > 2500) T_('waste', '垃圾桶喂养员', `一个月倒掉了价值 ${r0(T.waste)} 元的货。`, 71);
  if (state.sickDays >= 2) T_('sick', '用命换钱的人', `累倒了 ${state.sickDays} 次。`, 69);
  if (state.debt > 5000) T_('debt', '网贷 VIP', `欠着 ${r0(state.debt)} 元网贷。`, 79);
  if (state.flags.switched) T_('switch', state.flags.switched >= 2 ? '转行专业户' : '及时掉头的人', `中途转行 ${state.flags.switched} 次。方向错了，越努力越亏。`, 74);
  if (!titles.length || (gain > 0 && titles.every(t => t.score < 75))) {
    if (gain > 3000) T_('steady', '稳稳的幸福', `30 天赚了 ${r0(gain)}。不是每个创业故事都要大起大落。`, 60);
    else if (gain >= -2000) T_('steady', '平平无奇小老板', `30 天，${gain >= 0 ? '赚了' : '亏了'} ${r0(Math.abs(gain))}。累是真累，账也是真平。`, 60);
    else T_('tuition', '一万块的 MBA', `30 天交了 ${r0(-gain)} 元学费。学到的东西，下一次开摊时自然会兑现。`, 60);
  }
  titles.sort((a, b) => b.score - a.score);
  let grade;
  if (reason === 'broke') grade = 'D';
  else if (gain >= 25000) grade = 'S';
  else if (gain >= 12000) grade = 'A';
  else if (gain >= 4000) grade = 'B';
  else if (gain >= -2000) grade = 'C';
  else grade = 'D';
  const keyDecisions = state.story.filter(s => !['start'].includes(s.type)).slice(-8);
  return {
    reason, grade, nw: r0(nw), gain: r0(gain), cash: r0(state.cash), debt: r0(state.debt + (state.debtFamily || 0)), revenue: r0(T.revenue), profit: r0(T.profit),
    served: r0(T.served), rep: r0(state.rep), regulars: r0(regs), days, titles: titles.slice(0, 3), main: titles[0], cat: C.name, catEmoji: C.emoji, spot: state.spot.name,
    invest: r0(T.invest), decor: r0(T.decor), waste: r0(T.waste), heartburn: state.heartburnTotal, npcFans, npcHaters, rivalsClosed, keyDecisions,
    seed: state.seed, format: state.outlet.format,
  };
}

export function localVerdict(e) {
  const lines = {
    S: `这一个月，${e.spot}的${e.cat}净赚 ${e.gain}。说实话，我连线过的老板里，能做到这个数的不多。别飘，下个月房东就来了。`,
    A: `净赚 ${e.gain}，熟客 ${e.regulars} 个。小生意做到这样，已经是"活下来并且活得不错"了。`,
    B: `赚了 ${e.gain}，不多，但是真金白银。比那些装修完就关门的强一百倍。`,
    C: `基本打平。你交了一个月的学费，学到的东西值不值，看你下一次怎么选址。`,
    D: e.reason === 'broke' ? `现金流断了。记住：利润是观点，现金是事实。` : `亏了 ${-e.gain}。别难过，至少你没有签那个三个月回本的加盟。……你签了？那就更要记住了。`,
  };
  let extra = '';
  if (e.main?.id === 'decor') extra = ` 另外，墙装修得真好看，下次直接开个装修公司吧。`;
  if (e.main?.id === 'conscience') extra = ' 贵是贵点，但不烧心——这句话你是用账本证明的，不是用嘴。';
  if (e.main?.id === 'volume') extra = ' 低价不丢人，低价还能赚钱才是本事。';
  return lines[e.grade] + extra;
}
