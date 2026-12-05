// 重点顾客：有身份、预算、偏好、记忆。他们的"体验"由引擎按当天真实经营数据算出；
// AI 负责把体验说成人话、理解玩家的自由回复，并把承诺转成引擎可执行的政策。
import { CATEGORIES, SEGMENTS, QUALITY, PORTION } from './data.js';
import { satisfaction } from './sim.js';
import { compileProposal } from './policies.js';

const r0 = Math.round;
let G = null;
export function bindGameNpc(g) { G = g; }

export const NPCS = {
  laozhang: {
    name: '老张', emoji: '👷', seg: 'worker', title: '钢筋工，干了二十年工地',
    persona: '河南人，嗓门大，实在，最在乎吃饱和实惠；说话爱用"中""得劲"；对涨价敏感但讲义气，认准一家能吃三年。',
    budgetMult: 1.0, wants: { portion: 2, maxRel: 1.1 }, slot: 'lunch',
    influence: '工友',
  },
  xiaolin: {
    name: '小林', emoji: '🧑‍💻', seg: 'office', title: '写字楼的运营，每天被 KPI 追着跑',
    persona: '嘴毒心软的打工人，看重速度和卫生，吐槽像发朋友圈；排队超过五分钟就焦虑；愿意为好东西多付钱，但讨厌被当韭菜。',
    budgetMult: 1.3, wants: { maxWait: 5, minQuality: 1 }, slot: 'lunch',
    influence: '同事',
  },
  wangyi: {
    name: '王姨', emoji: '👵', seg: 'auntie', title: '小区广场舞领队，业主群群主',
    persona: '精明热心，一毛钱都要算清楚；喜欢讲价、喜欢"抹个零"；口碑传播力极强，夸你能带来半个小区，骂你也能。',
    budgetMult: 0.8, wants: { maxRel: 0.95, minQuality: 1 }, slot: 'morning',
    influence: '姐妹们',
  },
  xiaoyu: {
    name: '小雨', emoji: '🧑‍🎓', seg: 'student', title: '大二学生，美食博主（粉丝 800）',
    persona: '活泼、爱尝鲜、预算紧；喜欢拍照发小红书；说话带网络用语但不过度；希望老板给学生优惠。',
    budgetMult: 0.85, wants: { maxRel: 0.95 }, slot: 'afternoon',
    influence: '同学',
  },
  ahao: {
    name: '阿豪', emoji: '🤳', seg: 'nightowl', title: '探店博主"豪吃不贵"，粉丝 3.2 万',
    persona: '油滑但不坏，靠探店吃饭；会暗示要免单或推广费；视频风格夸张，但评论区会"诚实"地反映真实体验。',
    budgetMult: 1.2, wants: {}, slot: 'any', special: 'influencer',
    influence: '粉丝',
  },
};

export function initNpcs(state, rng) {
  const pools = G.segPools(state, state.category);
  for (const [id, n] of Object.entries(NPCS)) {
    const present = n.special === 'influencer' || (pools[n.seg] || 0) > 12;
    state.npcs[id] = { id, present, trust: 0, visits: 0, lastVisit: -9, memory: [], promises: [], gone: false, ahaoDay: n.special ? rng.int(8, 15) : null };
  }
}

function npcSlotOpen(state, n) {
  if (n.slot === 'any') return true;
  const C = CATEGORIES[state.category];
  const plan = state.plan;
  // 找这个客群最常出现的、玩家开门的时段
  return Object.keys(plan.slots).some(t => plan.slots[t] && (C.slotFit[t] || 0) > 0.2 && (state.spot.passers[t]?.[n.seg] || 0) > 5);
}

export function pickVisitor(state, rng) {
  if (state.day < 2) return null;
  const cands = [];
  for (const [id, n] of Object.entries(NPCS)) {
    const st = state.npcs[id];
    if (!st || !st.present || st.gone) continue;
    if (n.special === 'influencer') { if (state.day === st.ahaoDay || (st.visits === 1 && state.day === st.ahaoDay + 12)) cands.push({ id, w: 100 }); continue; }
    if (!npcSlotOpen(state, n)) continue;
    if (state.day - st.lastVisit < 2) continue;
    let w = 1 + (st.visits === 0 ? 1.2 : 0) + (st.promises.some(p => p.broken && !p.confronted) ? 3 : 0) + Math.max(0, st.trust) / 60;
    if (st.trust < -40) w *= 0.3;
    cands.push({ id, w });
  }
  if (!cands.length) return null;
  const forced = cands.find(c => c.w >= 4);
  if (!forced && !rng.chance(0.6)) return null;
  return (forced || rng.weighted(cands, c => c.w)).id;
}

// 引擎计算：这位顾客今天的真实体验
export function visitExperience(state, npcId, rec) {
  const n = NPCS[npcId];
  const C = CATEGORIES[state.category];
  const seg = SEGMENTS[n.seg];
  const plan = rec.plan;
  const slotId = n.slot === 'any' ? 'dinner' : n.slot;
  const sl = rec.slots[slotId] || Object.values(rec.slots).sort((a, b) => b.served - a.served)[0];
  const soldOut = rec.soldOutAt && ['morning', 'lunch', 'afternoon', 'dinner', 'night'].indexOf(rec.soldOutAt) <= ['morning', 'lunch', 'afternoon', 'dinner', 'night'].indexOf(slotId);
  const wait = sl ? sl.wait : 2;
  const rel = plan.price / (C.ref * seg.wealth);
  const offer = { cat: state.category, price: plan.price, quality: plan.quality, portion: plan.portion, perceived: G.perceivedBonus(state), satBonus: {} };
  let sat = satisfaction(offer, n.seg, wait);
  const facts = [];
  facts.push(`售价 ${plan.price} 元（参考价 ${C.ref}）`);
  facts.push(`食材：${QUALITY[plan.quality].name}，份量：${PORTION[plan.portion].name}`);
  facts.push(`来的时段平均等了 ${wait.toFixed(1)} 分钟`);
  if (soldOut) { facts.push('来的时候已经卖完了'); sat = 0.2; }
  if (rec.complaints > 0) facts.push(`最近有 ${rec.complaints} 起烧心投诉在街坊里传`);
  const st = state.npcs[npcId];
  const broken = st.promises.filter(p => p.broken && !p.confronted);
  if (broken.length) { facts.push(`老板之前答应过"${broken[0].text}"，但没做到`); sat -= 0.2; }
  const kept = st.promises.filter(p => !p.broken && p.active);
  if (kept.length) facts.push(`老板答应的"${kept[0].text}"一直做到了`);
  return { npcId, day: state.day, sat: Math.max(0, Math.min(1, sat)), soldOut, wait, rel, facts, mood: sat > 0.66 ? 'happy' : sat > 0.48 ? 'ok' : 'unhappy' };
}

// 根据体验挑一个"请求"（引擎决定可以提什么，AI 负责说法）
export function npcRequest(state, npcId, exp) {
  const n = NPCS[npcId];
  const st = state.npcs[npcId];
  const C = CATEGORIES[state.category];
  const plan = state.plan;
  const broken = st.promises.find(p => p.broken && !p.confronted);
  if (broken) return { type: 'confront', text: `你上次说"${broken.text}"，怎么不算数了？`, promiseId: broken.id };
  if (exp.soldOut) return { type: 'reserve', text: '能不能每天给我留一份？我白跑好几趟了。' };
  switch (npcId) {
    case 'laozhang':
      if (plan.portion < 2 && !hasPromise(st, 'free_refill')) return { type: 'free_refill', text: '老板，饭能不能管够？干活的人，这点不够塞牙缝。' };
      if (exp.rel > 1.1 && !hasPromise(st, 'discount')) return { type: 'discount', text: `${plan.price} 块有点贵了，工友们都嫌，能不能便宜点？` };
      if (st.trust >= 30 && !st.flags?.credit && state.day >= 8) return { type: 'credit', text: '这个月工资还没发，能不能先记账，月底一起给？我带十几个工友来吃。' };
      if (st.trust >= 50 && !st.flags?.bringFriends) return { type: 'bring', text: '你这儿实在！我跟工友们说说，以后都来你这儿。' };
      break;
    case 'xiaolin':
      if (exp.wait > 5 && !hasPromise(st, 'service')) return { type: 'service', text: `排了 ${exp.wait.toFixed(0)} 分钟，我午休就一个小时。能不能搞个提前下单？` };
      if (plan.quality === 0 && !hasPromise(st, 'quality')) return { type: 'quality', text: '说实话，吃完有点腻。能不能用点好油？我愿意多付两块。' };
      if (st.trust >= 40 && !st.flags?.group) return { type: 'group', text: '我们部门想订工作餐，每天三十份左右，你能接吗？' };
      break;
    case 'wangyi':
      if (exp.rel > 0.95 && !hasPromise(st, 'discount')) return { type: 'discount', text: `${plan.price} 块？抹个零嘛！我们老姐妹天天来，给个街坊价。` };
      if (plan.quality === 0 && !hasPromise(st, 'quality')) return { type: 'quality', text: '你这油……我闻得出来。街坊吃的东西，可不能将就。' };
      if (st.trust >= 40 && !st.flags?.bringFriends) return { type: 'bring', text: '你人不错，明天我在群里给你说说。' };
      break;
    case 'xiaoyu':
      if (!hasPromise(st, 'discount') && exp.rel > 0.85) return { type: 'discount', text: '老板，学生党能不能有个优惠？我给你发小红书！' };
      if (st.trust >= 30 && !st.flags?.post) return { type: 'post', text: '我想给你拍个视频，就拍你出餐的样子，可以吗？' };
      break;
    case 'ahao':
      if (st.visits === 0) return { type: 'influencer', text: '老板，我是"豪吃不贵"，3.2 万粉。这顿……能不能免个单？再给 300 推广费，我保证给你拍得漂漂亮亮的。' };
      return { type: 'chat', text: '老板，上次视频效果怎么样？' };
  }
  return { type: 'chat', text: '' };
}

const hasPromise = (st, kind) => st.promises.some(p => p.kind === kind && p.active && !p.broken);

// 请求对应的固定选项（自由回复由 AI/本地解析映射到这些选项或自定义承诺）
export function requestOptions(state, npcId, req) {
  const C = CATEGORIES[state.category];
  const n = NPCS[npcId];
  const segName = SEGMENTS[n.seg].name;
  switch (req.type) {
    case 'free_refill': return [{ id: 'yes_all', label: `行！以后${segName}饭管够`, hint: '所有工友多吃约 22% 料钱，更满意更爱来' }, { id: 'yes_him', label: '你来就给你多打点', hint: '只对老张，几乎不花钱' }, { id: 'no', label: '小本生意，加不了', hint: '' }];
    case 'discount': return [{ id: 'yes_seg', label: `给${segName}打九折`, hint: '少收 10%' }, { id: 'yes_him', label: '你的给你抹个零', hint: `只对${n.name}` }, { id: 'no', label: '价钱实在，不能再少了', hint: '' }];
    case 'credit': return [{ id: 'yes', label: '行，记账', hint: '月底收钱，有坏账风险' }, { id: 'no', label: '小本生意不赊账', hint: '' }];
    case 'bring': return [{ id: 'yes', label: '欢迎欢迎！', hint: '' }];
    case 'service': return [{ id: 'yes', label: '搞个微信预订+叫号（200 元）', hint: '排队焦虑降低' }, { id: 'no', label: '忙不过来，你早点来吧', hint: '' }];
    case 'quality': return [{ id: 'yes', label: '我保证换好料', hint: '料档升一级，以后降档会被记住' }, { id: 'no', label: '这价钱只能这样', hint: '' }];
    case 'group': return [{ id: 'yes', label: '接！每天三十份', hint: '工作日午饭团餐 5 天' }, { id: 'no', label: '产能不够', hint: '' }];
    case 'post': return [{ id: 'yes', label: '拍吧拍吧', hint: '' }, { id: 'no', label: '不了，我脸大', hint: '' }];
    case 'reserve': return [{ id: 'yes', label: '行，每天给你留一份', hint: '答应了就得做到' }, { id: 'more_stock', label: '我明天多备点货', hint: '' }, { id: 'no', label: '先到先得', hint: '' }];
    case 'confront': return [{ id: 'apologize', label: '是我不对，送你一份赔罪', hint: '' }, { id: 'excuse', label: '最近成本太高了……', hint: '' }];
    case 'influencer': return [{ id: 'pay', label: '免单 + 300 推广费', hint: '视频一定会发；效果看真实口碑' }, { id: 'free', label: '只免单，不给推广费', hint: '' }, { id: 'no', label: '按价付钱，好不好吃你自己说', hint: '' }];
    default: return [{ id: 'chat', label: '谢谢常来！', hint: '' }];
  }
}

function remember(st, day, type, text) {
  st.memory.push({ day, type, text });
  if (st.memory.length > 12) st.memory.splice(0, st.memory.length - 12);
}

// 执行玩家的选择。custom = AI 解析出的自定义承诺（已经过 compileProposal 校验）
export function applyResponse(state, npcId, req, optionId, exp, rng, custom = null) {
  const n = NPCS[npcId];
  const st = state.npcs[npcId];
  const C = CATEGORIES[state.category];
  st.flags = st.flags || {};
  st.visits += 1; st.lastVisit = state.day;
  const day = state.day;
  let trustD = (exp.sat - 0.5) * 40;
  let text = '';
  const mkPolicy = (title, comps, target, promiseKind, promiseText) => {
    const r = compileProposal({ title, components: comps, target, source: 'npc', startNow: false }, state);
    if (!r.ok) return null;
    const pol = r.policy; pol.npc = npcId;
    const res = G.addPolicy(state, pol);
    if (!res.ok) return null;
    st.promises.push({ id: pol.id, kind: promiseKind, text: promiseText, active: true, broken: false, day, policyId: pol.id });
    return pol;
  };
  if (custom) {
    const res = G.addPolicy(state, custom.policy);
    if (res.ok) {
      st.promises.push({ id: custom.policy.id, kind: custom.kind || 'custom', text: custom.promiseText || custom.policy.name, active: true, broken: false, day, policyId: custom.policy.id, minQuality: custom.minQuality, maxPrice: custom.maxPrice });
      trustD += 15; text = custom.reply || `${n.name}记下了你的承诺。`;
      remember(st, day, 'promise', `老板答应：${custom.promiseText || custom.policy.name}`);
    } else { text = res.msg; }
    return finishVisit(state, npcId, trustD, text, exp);
  }
  switch (req.type) {
    case 'free_refill':
      if (optionId === 'yes_all') { mkPolicy('工友饭管够', [{ type: 'freebie', segments: [n.seg], level: 2, what: '免费加饭' }], null, 'free_refill', `${SEGMENTS[n.seg].name}饭管够`); trustD += 25; text = `${n.name}一拍大腿：「中！明天我带工友来！」`; remember(st, day, 'promise', '老板答应工友饭管够'); }
      else if (optionId === 'yes_him') { st.flags.personalRefill = true; trustD += 12; text = `${n.name}嘿嘿一笑：「够意思。」`; remember(st, day, 'favor', '老板私下给我多打饭'); }
      else { trustD -= 10; text = `${n.name}叹气：「行吧，那我下午饿了再说。」`; remember(st, day, 'refused', '想要加饭被拒绝'); }
      break;
    case 'discount':
      if (optionId === 'yes_seg') { mkPolicy(`${SEGMENTS[n.seg].name}九折`, [{ type: 'discount', segments: [n.seg], pct: 10 }], null, 'discount', `${SEGMENTS[n.seg].name}打九折`); trustD += 18; text = `${n.name}笑得合不拢嘴：「这才像话！」`; remember(st, day, 'promise', `老板给${SEGMENTS[n.seg].name}打九折`); }
      else if (optionId === 'yes_him') { trustD += 8; text = `${n.name}：「就知道你会做人。」`; remember(st, day, 'favor', '老板给我抹了零'); }
      else { trustD -= 8; text = `${n.name}嘟囔：「一点情面都不讲。」`; remember(st, day, 'refused', '讲价被拒'); }
      break;
    case 'credit':
      if (optionId === 'yes') {
        st.flags.credit = true;
        const amount = r0(14 * state.plan.price * 6);
        state.receivables = (state.receivables || 0) + amount;
        state.scheduledCredit = { day: Math.min(state.maxDays, day + 8), amount, npcId, honest: npcId === 'laozhang' ? rng.chance(0.85) : rng.chance(0.6) };
        G.pay(state, r0(amount * 0.45), 'event', '赊账饭的料钱（先垫付）');
        trustD += 30; text = `${n.name}带着十几个工友，这周的饭都记在账本上（约 ${amount} 元，料钱先由你垫付）。`;
        remember(st, day, 'promise', '老板让我们记账吃饭，月底结');
      } else { trustD -= 12; text = `${n.name}：「理解理解。」但他今天没带工友来。`; remember(st, day, 'refused', '赊账被拒'); }
      break;
    case 'bring':
      st.flags.bringFriends = true;
      for (const g of [n.seg]) state.regulars[g] = (state.regulars[g] || 0) + 6;
      state.awareness = Math.min(0.98, state.awareness + 0.04);
      trustD += 5; text = `${n.name}说到做到——第二天来了好几个新面孔，都说"${n.name}介绍的"。`;
      remember(st, day, 'recommend', '把老板介绍给了' + n.influence);
      break;
    case 'service':
      if (optionId === 'yes') { const p = mkPolicy('微信预订+叫号', [{ type: 'service', level: 1 }], null, 'service', '可以提前预订'); trustD += p ? 20 : 0; text = p ? `${n.name}：「终于有人懂打工人了！」` : '现金不够，搞不起来。'; remember(st, day, 'promise', '老板搞了预订叫号'); }
      else { trustD -= 10; text = `${n.name}看了看表，没说话。`; remember(st, day, 'refused', '想预订被拒'); }
      break;
    case 'quality':
      if (optionId === 'yes') { state.plan.quality = Math.min(2, state.plan.quality + 1); st.promises.push({ id: 'q' + day, kind: 'quality', text: '用好料', active: true, broken: false, day, minQuality: state.plan.quality }); trustD += 18; text = `${n.name}：「好，我盯着呢。」（明天起食材档次已调高）`; remember(st, day, 'promise', '老板保证换好料'); }
      else { trustD -= 12; text = `${n.name}摇摇头走了。`; remember(st, day, 'refused', '要求用好料被拒'); }
      break;
    case 'group':
      st.flags.group = true;
      if (optionId === 'yes') {
        state.orders = state.orders || [];
        const slot = C.slotFit.lunch >= 0.3 ? 'lunch' : 'dinner';
        state.orders.push({ id: 'g' + day, who: `${n.name}的部门`, slot, count: 30, price: state.plan.price, startDay: day + 1, endDay: day + 5, delivered: 0, short: 0, reliable: true, paid: false });
        trustD += 15; text = `${n.name}：「太好了，明天开始，别迟到哦。」`; remember(st, day, 'promise', '老板接了我们部门的团餐');
      } else { text = `${n.name}：「好吧，那我找别家。」`; }
      break;
    case 'post':
      st.flags.post = true;
      if (optionId === 'yes') { const good = exp.sat > 0.6; state.awareness = Math.min(0.98, state.awareness + (good ? 0.07 : 0.03)); if (good) state.mods.segBoost = { student: 0.2, until: day + 5 }; text = good ? `${n.name}的视频小火了一把，评论区都在问地址。` : `${n.name}发了视频，评论区有人说"看着一般"。`; remember(st, day, 'favor', '给老板拍了视频'); trustD += 10; }
      else text = `${n.name}：「好吧～」`;
      break;
    case 'reserve':
      if (optionId === 'yes') { st.promises.push({ id: 'res' + day, kind: 'reserve', text: '每天留一份', active: true, broken: false, day }); trustD += 15; text = `${n.name}：「够意思！」`; remember(st, day, 'promise', '老板每天给我留一份'); }
      else if (optionId === 'more_stock') { trustD += 3; text = `${n.name}：「那我明天再来试试。」`; }
      else { trustD -= 10; text = `${n.name}：「行吧。」`; remember(st, day, 'refused', '想留一份被拒'); }
      break;
    case 'confront': {
      const p = st.promises.find(x => x.id === req.promiseId); if (p) p.confronted = true;
      if (optionId === 'apologize') { G.pay(state, Math.round(state.plan.price), 'event', '赔罪'); trustD += 15; text = `${n.name}哼了一声：「下不为例。」`; remember(st, day, 'apology', '老板为失信道了歉'); }
      else { trustD -= 15; text = `${n.name}：「成本高就能说话不算话？」说完转身就走了。`; remember(st, day, 'disappointed', '老板失信还找借口'); }
      break;
    }
    case 'influencer': {
      const cost = optionId === 'pay' ? 300 + state.plan.price * 2 : optionId === 'free' ? state.plan.price * 2 : 0;
      if (cost) G.pay(state, cost, 'marketing', '探店');
      const posts = optionId !== 'no' || exp.sat > 0.62;
      const views = posts ? r0((optionId === 'pay' ? 1.6 : 1) * (0.4 + exp.sat) * 30000) : 0;
      const good = exp.sat > 0.6 && !exp.soldOut;
      st.flags.video = { day, views, good, paid: optionId === 'pay' };
      if (posts) {
        state.mods.demandMult = good ? 1.5 : 1.15; state.mods.demandUntil = day + 3;
        state.awareness = Math.min(0.98, state.awareness + (good ? 0.12 : 0.06));
        if (!good) state.rep -= 4;
        state.story.push({ day, type: 'video', text: `探店视频播放 ${views}${good ? '，好评如潮' : '，评论区翻车'}` });
        text = good ? `三天后，"豪吃不贵"的视频播放 ${views}：「这家${C.item}，${state.plan.price} 块，我愿称之为街区天花板！」评论区：「已经在排队了」。接下来三天客流明显增加。`
          : `视频播放 ${views}，阿豪吹得天花乱坠，但评论区有人说"去过，${exp.soldOut ? '去了就卖完了' : exp.wait > 6 ? '排队排到怀疑人生' : '一般般，不值这个价'}"。热度带来了一些人，也带来了一些差评。`;
      } else text = '阿豪拍了几张照片，最后没发视频。也许他觉得没流量。';
      remember(st, day, posts ? 'video' : 'skip', posts ? `拍了视频（${good ? '好评' : '有差评'}）` : '没发视频');
      break;
    }
    default:
      text = exp.mood === 'happy' ? `${n.name}吃得很满意。` : exp.mood === 'ok' ? `${n.name}吃完点点头走了。` : `${n.name}看起来不太满意。`;
      remember(st, day, exp.mood === 'unhappy' ? 'disappointed' : 'visit', exp.mood === 'happy' ? '吃得满意' : exp.mood === 'ok' ? '还行' : '不太满意');
  }
  return finishVisit(state, npcId, trustD, text, exp);
}

function finishVisit(state, npcId, trustD, text, exp) {
  const st = state.npcs[npcId];
  const n = NPCS[npcId];
  st.trust = Math.max(-100, Math.min(100, st.trust + trustD));
  if (exp.soldOut) { st.memory.push({ day: state.day, type: 'missed', text: '来了却卖完了' }); }
  // 口碑影响：重点顾客是意见领袖
  const seg = n.seg;
  if (st.trust > 50 && !st.flags.advocate) { st.flags.advocate = true; state.regulars[seg] = (state.regulars[seg] || 0) + 4; text += `（${n.name}成了你的"自来水"，在${n.influence}里帮你说好话）`; }
  if (st.trust < -50 && !st.flags.detractor) { st.flags.detractor = true; state.regulars[seg] = (state.regulars[seg] || 0) * 0.85; state.rep -= 3; text += `（${n.name}在${n.influence}里说你坏话，部分熟客流失）`; state.story.push({ day: state.day, type: 'npc_angry', text: `${n.name}对你彻底失望` }); }
  state.today.visitDone = true;
  state.today.visitResult = { npcId, text, trust: st.trust };
  return state.today.visitResult;
}

// 每天收摊后检查承诺是否被违背（引擎判定，不靠 AI）
export function checkCommitments(state, rec) {
  for (const [id, st] of Object.entries(state.npcs)) {
    for (const p of st.promises) {
      if (!p.active || p.broken) continue;
      let broken = false, why = '';
      if (p.policyId) { const pol = state.policies.find(x => x.id === p.policyId); if (pol?.cancelled) { broken = true; why = `取消了「${pol.name}」`; } }
      if (p.kind === 'quality' && rec.plan.quality < (p.minQuality ?? 1)) { broken = true; why = '食材降档了'; }
      if (p.minQuality != null && p.kind !== 'quality' && rec.plan.quality < p.minQuality) { broken = true; why = '食材降档了'; }
      if (p.maxPrice != null && rec.plan.price > p.maxPrice) { broken = true; why = `价格涨到了 ${rec.plan.price}`; }
      if (p.kind === 'reserve' && rec.soldOutAt && !rec.closed) { const order = ['morning', 'lunch', 'afternoon', 'dinner', 'night']; if (order.indexOf(rec.soldOutAt) <= order.indexOf(NPCS[id].slot)) { broken = true; why = '他来的时候又卖完了'; } }
      if (broken) {
        p.broken = true; p.active = false; p.brokenDay = state.day; p.why = why;
        st.trust = Math.max(-100, st.trust - 35);
        const seg = NPCS[id].seg;
        state.regulars[seg] = (state.regulars[seg] || 0) * 0.88;
        state.rep = Math.max(0, state.rep - 2);
        st.memory.push({ day: state.day, type: 'broken', text: `老板说"${p.text}"，结果${why}` });
        rec.notes.push(`💔 你对${NPCS[id].name}的承诺"${p.text}"没做到（${why}）。${SEGMENTS[seg].name}熟客流失了一些。`);
        state.story.push({ day: state.day, type: 'broken', text: `对${NPCS[id].name}失信：${p.text}` });
      }
    }
  }
  // 团餐订单：记录送达情况
  for (const o of state.orders || []) {
    if (o.startDay <= state.day && o.endDay >= state.day) {
      const got = rec.nicheServed['order:' + o.id] || 0;
      o.delivered += got; o.short += Math.max(0, o.count - got);
      if (o.count - got > 3) rec.notes.push(`📦 ${o.who}的订单今天少送了 ${r0(o.count - got)} 份（${rec.plan.slots[o.slot] ? '货或产能不够' : '那个时段你没开门'}）`);
    }
  }
  // 赊账到期
  if (state.scheduledCredit && state.day >= state.scheduledCredit.day) {
    const c = state.scheduledCredit; state.scheduledCredit = null;
    state.receivables = Math.max(0, (state.receivables || 0) - c.amount);
    if (c.honest) { G.receive(state, c.amount, 'event', '赊账结清'); rec.notes.push(`💰 ${NPCS[c.npcId].name}发工资了，${c.amount} 元记账一分不少结清，还多塞了两包烟。`); state.npcs[c.npcId].trust += 15; state.story.push({ day: state.day, type: 'credit_ok', text: `${NPCS[c.npcId].name}按时结清了赊账` }); }
    else { const got = r0(c.amount * 0.4); G.receive(state, got, 'event', '赊账部分收回'); rec.notes.push(`💸 包工头卷款跑了，${NPCS[c.npcId].name}他们也没拿到工资——赊账只收回 ${got} 元。${NPCS[c.npcId].name}红着眼说一定会还。`); state.story.push({ day: state.day, type: 'credit_bad', text: `赊账只收回四成（包工头跑路）` }); }
  }
}

export function npcSummary(state, npcId) {
  const st = state.npcs[npcId];
  return { ...NPCS[npcId], ...st, memory: st.memory.slice(-6) };
}
