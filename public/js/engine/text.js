// 路人吐槽（弹幕式反馈）：每一句都由当天的真实数据触发，让玩家"听得到"经营问题。
import { CATEGORIES, SEGMENTS, QUALITY } from './data.js';

const P = (rng, arr) => arr[Math.floor(rng.next() * arr.length)];
const r0 = Math.round;

export function buildComments(state, rec, res, offers, rng) {
  const C = CATEGORIES[state.category];
  const out = [];
  const add = (pri, who, text, tone = 'neutral') => out.push({ pri: pri + rng.next() * 0.5, who, text, tone });
  if (rec.closed) {
    add(9, '🧹', P(rng, ['今天这摊子怎么没出？', '老板呢？我专门绕路过来的…', '没开门，那我去隔壁了。']), 'bad');
    return finish(out);
  }
  const price = rec.plan.price;
  const rel = price / C.ref;
  const seg = Object.entries(rec.bySeg).sort((a, b) => b[1].served - a[1].served);
  const top = seg[0]?.[0] || 'worker';
  // 排队
  if (rec.lostQueue > 8) {
    const peak = Object.entries(rec.slots).sort((a, b) => b[1].lostQueue - a[1].lostQueue)[0];
    add(8, '🏃', P(rng, [
      `排了 ${r0(peak[1].wait)} 分钟还没轮到我，地铁要开了！`,
      `前面还有十几个人？算了算了。`,
      `老板一个人忙不过来啊，招个帮手吧！`,
      `这队排的，我以为在抢演唱会门票。`,
    ]), 'bad');
  }
  // 卖完
  if (rec.lostSoldOut > 5) {
    add(8, '😮', P(rng, [
      `才${slotName(rec.soldOutAt)}就卖完了？明天我早点来。`,
      `又卖光了！老板你是在搞饥饿营销吗？`,
      `白跑一趟，卖完了。（约 ${r0(rec.lostSoldOut)} 人扑空）`,
    ]), 'bad');
  }
  // 剩太多
  if (rec.waste > Math.max(15, rec.served * 0.3)) {
    add(6, '🗑️', P(rng, [
      `收摊时倒掉了 ${r0(rec.waste)} 份，垃圾桶都吃饱了。`,
      `剩这么多，老板你是给流浪猫备的货吗？`,
    ]), 'bad');
  }
  // 价格
  if (rel > 1.25) add(7, SEGMENTS[top].emoji, P(rng, [
    `${price} 块？我一天工钱才几个 ${price} 块啊。`,
    `这价钱，我以为里面包了金箔。`,
    `贵是贵点，但……算了，还是贵。`,
  ]), 'bad');
  else if (rel < 0.8) add(5, '🤔', P(rng, [
    `${price} 块？老板你这样做真的不亏吗？`,
    `这么便宜，我都不好意思不来了。`,
    `便宜是便宜，我就怕用的不是好油……`,
  ]), rel < 0.7 ? 'neutral' : 'good');
  // 被对手抢客
  const tr = rec.toRivals?.[0];
  if (tr && tr.n > 20) {
    const r = state.rivals.find(x => x.id === tr.id);
    if (r) {
      const cheaper = r.price < price;
      add(7, '👀', cheaper ? P(rng, [
        `${r.name}那边才 ${r.price} 块，我先去那边了。`,
        `隔壁${r.name}便宜 ${Math.round((price - r.price) * 10) / 10} 块，一个月就是一顿火锅钱。`,
      ]) : P(rng, [
        `${r.name}家人多，人多的肯定不会差吧。`,
        `我在${r.name}家吃惯了，换一家还得适应。`,
      ]), 'bad');
    }
  }
  // 份量
  if (rec.plan.portion === 0 && C.portionMatters >= 0.9 && (rec.bySeg.worker?.served || 0) > 5) add(7, '👷', P(rng, [
    '这份量喂猫呢？我下午还要扛钢筋。',
    '吃完了，像没吃。老板再来一份……算了。',
  ]), 'bad');
  if (rec.plan.portion === 2 && (rec.bySeg.worker?.served || 0) > 5) add(6, '👷', P(rng, [
    '这碗饭实在！下午扛钢筋都有劲了。',
    '管饱！明天带工友一起来。',
  ]), 'good');
  // 品质
  if (rec.plan.quality === 2 && rec.avgSat > 0.66) add(6, '😋', P(rng, [
    '老板，贵是贵点，但吃了不烧心！',
    '这肉是真肉，我吃得出来。',
    '吃完胃里暖乎乎的，不腻。',
  ]), 'good');
  if (rec.plan.quality === 0 && rng.next() < 0.6) add(5, '😐', P(rng, [
    '味道还行……就是嘴里有点油哈喇味。',
    '便宜，能吃，别的不问了。',
  ]), 'neutral');
  if (rec.complaints > 0) add(9, '😣', P(rng, [
    `前天在这儿吃完，烧心了一晚上。（今天口碑发酵：${rec.complaints} 起烧心投诉）`,
    `业主群里有人说吃了这家胃不舒服……（${rec.complaints} 起投诉）`,
  ]), 'bad');
  // 等待太久但没走
  if (rec.avgWait > 8 && rec.lostQueue <= 8) add(5, '⌛', `平均等了 ${r0(rec.avgWait)} 分钟，饭都凉了心也凉了。`, 'bad');
  // 熟客
  if (rec.regulars > 15 && rec.regDelta && Object.values(rec.regDelta).reduce((a, b) => a + b, 0) > 0.5) add(4, '😊', P(rng, [
    '老板，老样子！',
    '我同事问我中午去哪吃，我说跟我走就行。',
    '这周第四次来了，你家快成我食堂了。',
  ]), 'good');
  const regLoss = rec.regBefore - rec.regulars;
  if (regLoss > 3) add(8, '💔', P(rng, [
    `有 ${r0(regLoss)} 位熟客这两天没再出现……`,
    `熟客少了 ${r0(regLoss)} 位，他们去哪儿了？`,
  ]), 'bad');
  // 天气
  if (rec.weather === 'rain' || rec.weather === 'storm') add(6, '☔', state.outlet.format === 'shop' || state.outlet.canopy ? '外面下雨，还好你这儿能躲雨。' : P(rng, ['雨这么大，谁站在路边吃啊。', '下雨天，路过都不想停。']), state.outlet.canopy || state.outlet.format === 'shop' ? 'good' : 'bad');
  if (rec.weather === 'hot' && C.kind === 'snack') add(5, '🥵', '这天气，来杯冰的续命！', 'good');
  // 小众客群
  for (const [k, n] of Object.entries(rec.nicheServed || {})) {
    if (n < 3) continue;
    if (k === 'delivery') add(5, '🛵', `外卖接了 ${r0(n)} 单，平台抽成 ${r0(rec.commission)} 元。`, 'neutral');
    else if (k.startsWith('order:')) add(5, '📦', `团餐订单送了 ${r0(n)} 份。`, 'good');
    else add(6, '✨', `新开发的客群来了 ${r0(n)} 人。`, 'good');
  }
  if (!out.length) add(1, '🙂', P(rng, ['平平无奇的一天。', '路人匆匆，生意一般。', '今天没什么特别的，就是累。']), 'neutral');
  return finish(out);
}

function finish(out) {
  return out.sort((a, b) => b.pri - a.pri).slice(0, 5).map(({ who, text, tone }) => ({ who, text, tone }));
}
function slotName(t) { return { morning: '早上', lunch: '中午', afternoon: '下午', dinner: '傍晚', night: '晚上' }[t] || '中途'; }

// 损失原因：给账本页用的"漏斗"
export function lostReasons(state, rec) {
  const items = [];
  if (rec.lostQueue > 0.5) items.push({ k: 'queue', n: rec.lostQueue, label: '排队太久走了', fix: '雇帮工 / 加设备 / 服务改进' });
  if (rec.lostSoldOut > 0.5) items.push({ k: 'soldout', n: rec.lostSoldOut, label: '来了但卖完了', fix: '多备点货' });
  for (const t of rec.toRivals || []) if (t.n > 1) items.push({ k: 'rival', n: t.n, label: `选了${t.name || '对手'}`, fix: '看看对手的价格和品质' });
  return items.sort((a, b) => b.n - a.n);
}
