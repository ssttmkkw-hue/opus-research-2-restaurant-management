// 本地模拟模式：不调用任何模型，用模板和关键词规则完成同样的任务协议。
// 所有输出都带 source:'local'，界面会明确标注"本地模拟"，不冒充真实 AI。
import { NPCS } from '../engine/npcs.js';
import { NICHES } from '../engine/locations.js';
import { SEGMENTS } from '../engine/data.js';
import { localLiveScript, danmaku } from '../engine/consultant.js';

const pick = (arr, seed) => arr[Math.abs(seed | 0) % arr.length];
const has = (t, words) => words.some(w => t.includes(w));

// ——— 重点顾客 ———
const OPENERS = {
  laozhang: {
    happy: ['中！今天这碗得劲。', '吃饱了，下午扛钢筋有劲儿了。', '这碗下去，工头骂人我都不往心里去了。', '跟俺娘做的一个味儿……不，比俺娘做的油多。'],
    ok: ['还中，就是……', '凑合，凑合。', '工头又拖工资了，先吃饱再说。', '这碗饭，顶得住一下午的太阳。', '吃是吃饱了，就是心里有点空。哦，那是想家了。'],
    unhappy: ['老板，这不中啊。', '今天这顿，有点亏。', '俺们干活的，吃不饱就是白干。'],
  },
  xiaolin: {
    happy: ['今天居然没排队，感动。', '这个出餐速度，可以写进年终总结。', '吃完这顿，下午的需求评审我能多忍半小时。'],
    ok: ['还行吧，打工人的午饭不配挑剔。', '嗯，能吃。', '今天的会开到十二点半，能吃上热的就是胜利。', '我在等一个"马上就好"的方案，先吃两口压压惊。', '老板，你这儿 Wi-Fi 密码多少？……开玩笑的。'],
    unhappy: ['我午休就一个小时……', '这体验我要发朋友圈吐槽了。', '我们组长都比你出餐快，他可是出了名的慢。'],
  },
  wangyi: {
    happy: ['小老板，今天这个实在！', '我跟姐妹们说了，你家干净。', '你这孩子实诚，比我那个只会点外卖的儿子强。'],
    ok: ['还行吧，就是贵了点。', '凑合，比菜市场那家强点。', '我孙子说网上都说你家好，我来替他尝尝。', '跳完广场舞过来的，饿死我了。', '你这摊子摆得端正，比上一个摆这儿的强。'],
    unhappy: ['你这个不行啊，街坊吃的东西要用心。', '我在群里说一句，你就知道厉害了。', '我买菜三十年，什么油什么肉，一口就吃得出来。'],
  },
  xiaoyu: {
    happy: ['好吃到我想尖叫！拍照拍照！', '这个出片率很高哦～', '已经发到宿舍群了，室友说我是美食雷达。'],
    ok: ['还不错～就是学生党钱包有点痛。', '嗯嗯，可以。', '明天考高数，吃饱了才有力气挂科。', '室友让我帮带三份，我先替她们试试毒～', '我在写一篇"大学城美食地图"，你暂时排第七。'],
    unhappy: ['呜呜，和想象的不一样。', '这个价格……我吃了三天泡面换的。', '我发的那条笔记，评论区都在问我是不是收钱了。'],
  },
  ahao: { happy: ['老铁们，看这个色泽！', '这一口，我先替你们吃了！'], ok: ['嗯——还行，镜头前我会说好吃的。', '我们拍探店的，好吃不好吃都得张大嘴。'], unhappy: ['这个……剪辑的时候我尽量。', '这条视频，可能要加点滤镜了。'] },
};

export function npcOpen({ npcId, exp, req, memory }) {
  const n = NPCS[npcId];
  const seed = (exp.wait * 10 + memory.length * 7 + (exp.sat || 0) * 100 + (exp.day || 0) * 13) | 0;
  let line = pick(OPENERS[npcId]?.[exp.mood] || ['……'], seed);
  const lastPromise = [...memory].reverse().find(m => m.type === 'promise');
  const lastBad = [...memory].reverse().find(m => ['broken', 'missed', 'disappointed'].includes(m.type));
  if (exp.soldOut) line = `我专门过来，又卖完了！`;
  else if (lastBad && req.type !== 'confront' && seed % 2 === 0) line += `（他还记得上次：${lastBad.text}）`;
  else if (lastPromise && seed % 3 === 0) line += `你说的"${lastPromise.text.replace('老板答应', '').replace('老板', '')}"，我可记着呢。`;
  if (req.text) line += ' ' + req.text;
  return { line, source: 'local' };
}

export function npcReply({ npcId, req, options, playerText }) {
  const t = playerText.trim();
  const n = NPCS[npcId];
  const yes = has(t, ['行', '好', '可以', '没问题', '答应', '成交', '中', '安排', '必须', '当然', '给你', '欢迎', '拍吧', '接']);
  const no = has(t, ['不行', '不能', '没法', '算了', '拒绝', '不了', '不可以', '没办法', '小本', '不赊', '不加', '不接']);
  const onlyHim = has(t, ['你的', '给你', '就你', '只给', '你一个', '私下', '你来']);
  const sorry = has(t, ['对不起', '抱歉', '是我不对', '赔', '下次']);
  let mapped = null;
  if (req.type === 'confront') mapped = sorry ? 'apologize' : 'excuse';
  else if (no && !yes) mapped = options.find(o => o.id === 'no')?.id || options.at(-1).id;
  else if (yes) mapped = (onlyHim && options.find(o => o.id === 'yes_him')) ? 'yes_him' : options[0].id;
  if (!mapped) return { mappedOption: null, clarify: `${n.name}挠挠头：「你这话……到底是行还是不行？」（本地模拟只能理解"行/不行/只给你"这类意思；开启 AI 模式可以谈更复杂的条件）`, source: 'local' };
  return { mappedOption: mapped, npcReply: null, source: 'local' };
}

// ——— 经营创意 ———
const RULES = [
  { words: ['续饭', '加饭', '管饱', '管够', '免费加', '续面', '续杯'], comp: ctx => ({ type: 'freebie', segments: ['worker', 'student'], level: 2, what: '免费续' }), title: '免费续/加量' },
  { words: ['会员', '储值', '充值', '办卡', '月卡', '次卡'], comp: () => ({ type: 'membership', level: 2 }), title: '会员储值' },
  { words: ['外卖', '配送', '送餐', '美团', '饿了么', '平台'], comp: () => ({ type: 'delivery', level: 2 }), title: '上外卖平台' },
  { words: ['第二份半价', '打折', '优惠', '折扣', '特价', '便宜'], comp: (ctx, t) => ({ type: 'discount', segments: segsFrom(t) || 'all', pct: t.includes('半价') ? 25 : 10 }), title: '限时优惠' },
  { words: ['学生'], comp: (ctx, t) => ({ type: 'discount', segments: ['student'], pct: 10 }), title: '学生优惠', weak: true },
  { words: ['老人', '敬老', '长者'], comp: () => ({ type: 'discount', segments: ['auntie'], pct: 10 }), title: '长者优惠', weak: true },
  { words: ['传单', '抖音', '小红书', '短视频', '宣传', '广告', '地推', '直播', '推广', '海报'], comp: (ctx, t) => ({ type: 'marketing', level: t.includes('直播') || t.includes('抖音') ? 2 : 1, channel: '线上线下' }), title: '宣传推广' },
  { words: ['少油', '清淡', '加辣', '少盐', '改良', '新口味', '软烂', '低卡', '高蛋白', '健康'], comp: (ctx, t) => ({ type: 'variant', segments: segsFrom(t) || ['office', 'auntie'], level: 2, what: '改良版' }), title: '菜品改良' },
  { words: ['豆浆', '饮料', '小菜', '汤', '甜品', '凉茶', '酸梅汤', '卤蛋', '鸡腿'], comp: (ctx, t) => ({ type: 'addon', what: matchWord(t, ['豆浆', '饮料', '小菜', '汤', '甜品', '凉茶', '酸梅汤', '卤蛋', '鸡腿']), price: 3, level: 2 }), title: '新增加购' },
  { words: ['环卫', '公益', '免费送', '送给', '爱心'], comp: () => ({ type: 'charity', level: 1 }), title: '爱心早餐' },
  { words: ['预订', '预约', '扫码', '叫号', '点单', '小程序'], comp: () => ({ type: 'service', level: 1 }), title: '预订叫号' },
];
function segsFrom(t) {
  const map = { worker: ['工人', '工友', '工地'], office: ['白领', '上班', '写字楼', '程序员'], student: ['学生', '大学'], auntie: ['大妈', '阿姨', '老人', '街坊', '居民'], commuter: ['赶路', '通勤', '地铁'], nightowl: ['夜猫', '年轻人', '夜宵'] };
  const out = Object.entries(map).filter(([, ws]) => ws.some(w => t.includes(w))).map(([k]) => k);
  return out.length ? out : null;
}
const matchWord = (t, ws) => ws.find(w => t.includes(w)) || '新品';

export function creative({ idea, ctx }) {
  const t = idea.trim();
  if (t.length < 3) return { understood: false, clarify: '说具体点？比如"给附近健身房的人做高蛋白套餐"。', source: 'local' };
  if (has(t, ['印钞', '偷', '地沟油', '假', '骗', '加钱给我', '无限', '作弊', '现金+'])) return { understood: false, refuse: '这个……实哥听了会报警。换个正经点子吧。', source: 'local' };
  const comps = []; const titles = [];
  // 隐藏客群
  for (const nid of ctx.niches) {
    const n = NICHES[nid];
    if (n.tags.some(w => t.includes(w))) { comps.push({ type: 'niche', nicheId: nid, level: has(t, ['合作', '联名', '包月', '专门']) ? 3 : 2, what: n.name }); titles.push(`${n.name}专供`); break; }
  }
  for (const r of RULES) {
    if (comps.length >= 3) break;
    if (r.words.some(w => t.includes(w))) {
      if (r.weak && comps.some(c => c.type === 'discount')) continue;
      comps.push(r.comp(ctx, t)); titles.push(r.title);
    }
  }
  if (!comps.length) {
    // 说中了别处的客群？给反馈：附近没有这群人
    const other = Object.values(NICHES).find(n => n.tags.some(w => t.includes(w)) && !ctx.niches.includes(n.id));
    if (other) return { understood: true, refuse: `想法不错，但你转一圈就知道：这附近没有成规模的「${other.name}」。`, source: 'local' };
    return { understood: false, clarify: '本地模拟没听懂这个点子（它只认识常见关键词，如"续饭""会员""外卖""夜宵""健身""团餐"等）。换个说法，或开启 AI 模式。', source: 'local' };
  }
  const days = (t.match(/(\d+)\s*天/) || [])[1];
  return { understood: true, title: titles.slice(0, 2).join('+'), summary: `把"${t.slice(0, 30)}"拆成了 ${comps.length} 个可执行动作`, components: comps, duration: days ? +days : null, risks: [], flavor: '（本地模拟：按关键词拆解）', source: 'local' };
}

// ——— 顾问 ———
export function consultant({ diag, question, mode, scout }) {
  if (mode === 'scout') {
    const d = scout;
    const v = { ok: '能干。', risky: '能干，但有坑。', stop: '劝你别干。' }[d.verdict];
    const lines = [
      { text: `来，${d.spot}，手机举高，转一圈我看看。` },
      { text: `主力客群：${d.topSegs.map(x => `${x.emoji}${x.name}约 ${x.pool} 人次`).join('、')}。跟${d.cat}的匹配度 ${d.matchScore}%。` },
      { text: `一份卖 ${d.price}，料本 ${d.unitCost}，每天固定成本 ${d.fixed}，保本要卖 ${d.breakEven} 份。` },
      { text: `我估一下：开张头几天一天 ${d.early} 份左右，做熟了能到 ${d.mature} 份上下，主要在${d.bestSlots.join('和')}。` },
      ...d.issues.slice(0, 2).map(i => ({ text: i })),
      { text: `结论：${v}` },
    ];
    return { lines, danmaku: ['转一圈！', '实哥上线了', d.verdict === 'stop' ? '快跑' : '有戏', '这条街我熟', '求带'], source: 'local' };
  }
  if (question) {
    const f = diag.facts; const q = question;
    let a;
    if (has(q, ['保本', '回本'])) a = `保本线每天 ${f.breakEvenUnits} 份，你现在每天 ${f.avgServed} 份。${f.avgServed >= f.breakEvenUnits ? '过了保本线，剩下的才是你的。' : `还差 ${Number(f.breakEvenUnits) - f.avgServed} 份。`}`;
    else if (has(q, ['涨价', '提价', '贵'])) a = `你现在 ${f.price}，毛利 ${f.grossPct}%。涨价前先看熟客——涨超过一成，价格敏感的人会跑。小步试，一次一个台阶。`;
    else if (has(q, ['降价', '便宜'])) a = `降价得算账：毛利 ${f.margin} 元一份，降一块就少 ${f.margin > 0 ? Math.round(100 / f.margin) : '∞'}% 的利润，得多卖这么多份才补得回来。`;
    else if (has(q, ['装修', '门面', '店面', '扩张', '分店'])) a = `你现在日均赚 ${f.avgProfit}，现金 ${f.cash}。门面要转让费加押金，房租一天几百——先把小摊做到每天稳定过保本线两倍再说。`;
    else if (has(q, ['加盟'])) a = '加盟先问三句：总部有几家直营店？进货价比菜市场贵多少？合同叫"特许经营"还是"服务协议"？答不上来就别签。';
    else if (has(q, ['帮工', '招人', '雇人'])) a = `每天排队走掉 ${f.lostQueuePerDay} 人。一个帮工日薪 170，你一份毛利 ${f.margin}，多卖 ${f.margin > 0 ? Math.ceil(170 / f.margin) : '∞'} 份就回本。`;
    else if (has(q, ['备货', '备多少', '剩'])) a = `每天卖断货跑 ${f.lostSoldOutPerDay} 人，倒掉 ${f.wastePerDay} 份。按昨天"来了多少人"备货，不是按"卖了多少"。`;
    else if (has(q, ['梦想', '情怀', '理想'])) a = '先别谈梦想，谈谈保本线。梦想不交房租。';
    else a = `这个问题本地模拟答不细（开启 AI 模式能自由聊）。我只说账：日均${f.avgProfit >= 0 ? '赚' : '亏'} ${Math.abs(f.avgProfit)}，保本线 ${f.breakEvenUnits} 份。`;
    return { lines: [{ text: a }], danmaku: danmaku(diag), source: 'local' };
  }
  return { lines: localLiveScript(diag).map(l => ({ text: l.text })), danmaku: danmaku(diag), source: 'local' };
}

export function rival({ rival: r, decision }) {
  return { actionId: decision.id, reason: decision.reason, publicLine: null, source: 'local' };
}

export function ending({ e, localText }) {
  return { verdict: localText, source: 'local' };
}
