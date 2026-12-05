// 路人吐槽（弹幕式反馈）：每一句都由当天的真实数据触发，让玩家"听得到"经营问题。
import { CATEGORIES, SEGMENTS, QUALITY } from './data.js';

// 选一句最近 4 天没说过的；全说过了就随便挑（由调用方降优先级）
let RECENT = new Set();
const P = (rng, arr) => {
  const fresh = arr.filter(x => !RECENT.has(x));
  const pick = (fresh.length ? fresh : arr)[Math.floor(rng.next() * (fresh.length || arr.length))];
  return pick;
};
const r0 = Math.round;

export function buildComments(state, rec, res, offers, rng) {
  const C = CATEGORIES[state.category];
  const out = [];
  RECENT = new Set(state.history.slice(-4).flatMap(h => (h.comments || []).map(c => c.text)));
  const add = (pri, who, text, tone = 'neutral') => out.push({ pri: pri + rng.next() * 0.5 - (RECENT.has(text) ? 4 : 0), who, text, tone });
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
      const same = r.cat === state.category;
      const cheaper = r.price < price;
      if (!same && price >= r.price * 1.8) add(7, '👀', P(rng, [
        `你这一份的钱，够我在${r.name}吃${Math.floor(price / r.price)}顿${CATEGORIES[r.cat].name.replace('铺', '')}。`,
        `${price} 块？我去${r.name}那儿${r.price} 块就饱了，剩下的钱买瓶冰红茶不香吗。`,
      ]), 'bad');
      else if (same || !cheaper) add(7, '👀', cheaper ? P(rng, [
        `${r.name}那边才 ${r.price} 块，我先去那边了。`,
        `隔壁${r.name}便宜 ${Math.round((price - r.price) * 10) / 10} 块，一个月就是一顿火锅钱。`,
      ]) : P(rng, RIVAL_PULL[r.type](r, C)), 'bad');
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
  // 没什么大事时，来一句"人间烟火"（按今天最主要的客群）
  if (out.length < 2) add(1, SEGMENTS[top].emoji, P(rng, FLAVOR[top] || FLAVOR.worker), 'neutral');
  return finish(out);
}

const FLAVOR = {
  worker: ['吃完这碗，下午还能再扛二十袋水泥。', '老板，饭多给点，汤少给点，汗已经够咸了。', '我们工头说了，吃饱的人不偷懒。'],
  office: ['吃完回去开会，希望下午别被点名。', '这顿我要拍照报销……哦，不能报。', '我的午休只有一小时，排队用掉二十分钟，吃饭用掉五分钟，剩下的用来后悔。'],
  student: ['这顿吃完，这周生活费还剩 37 块。', '室友让我带饭，我先替他尝尝咸淡。', '比食堂好吃，比外卖便宜，我愿称之为平替之光。'],
  auntie: ['我是买菜顺路的，顺路顺了一个月了。', '我在小区群里问了，都说你家干净。', '小老板，下次少放点盐，我们老年人得注意。'],
  commuter: ['边走边吃，地铁上不让吃，我得快点。', '早上来不及吃饭，全靠你续命了。', '不用找零了……啊不，还是找一下吧。'],
  nightowl: ['凌晨了，人生的意义就是这一口热的。', '下夜班的人，就靠这口热乎的撑着。', '老板，再来一份，今天的烦恼还没吃完。'],
};

// 顾客为什么选了对手：按对手性格给理由
const RIVAL_PULL = {
  lowprice: r => [`${r.name}量大管饱，价格还低，我图啥呢。`, `${r.name}那锅从早炖到晚，香味飘半条街。`],
  craftsman: r => [`${r.name}的手艺没得说，贵点也认了。`, `${r.name}说他那锅老卤吊了十年，我信了。`],
  influencer: r => [`${r.name}家那面打卡墙拍照好看，我先去发个朋友圈。`, `${r.name}今天直播抽奖，排队的都是举着手机的。`],
  chain: r => [`${r.name}扫码领券减三块，系统还给我发了生日祝福。`, `连锁店好歹有个牌子，吃坏了能找总部投诉。`],
  neighbor: r => [`${r.name}看着我长大的，不去她家我妈会骂我。`, `${r.name}家人多，人多的肯定不会差吧。`, `我在${r.name}家吃惯了，换一家还得适应。`],
  expander: r => [`${r.name}又开了个档口，排场挺大，去凑个热闹。`, `${r.name}门口的充气拱门都立起来了，好像在搞活动。`],
};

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
