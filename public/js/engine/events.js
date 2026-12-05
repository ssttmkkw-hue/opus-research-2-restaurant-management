// 事件与连续小短剧。原则：真相在事件生成时就由世界状态确定（例如加盟合同条款、是否跑路），
// 玩家的选择只决定"知道多少、承担什么"，不会临时改写真相。
import { CATEGORIES, SEGMENTS } from './data.js';
import { makeRival, roundPrice } from './rivals.js';

const r0 = Math.round;
// 循环依赖安全：只在运行时调用 game.js 里的函数
let G = null;
export function bindGame(g) { G = g; }

const lastProfit = (s, n = 3) => { const h = s.history.slice(-n); return h.length ? h.reduce((a, b) => a + b.profit, 0) / h.length : 0; };
const avgServed = (s, n = 3) => { const h = s.history.slice(-n); return h.length ? h.reduce((a, b) => a + b.served, 0) / h.length : 0; };

export const EVENTS = {
  // ——— 连续剧 1：加盟招商 ———
  franchise: {
    title: '加盟招商经理来了', emoji: '💼', speaker: '鑫旺财·招商部 小柯',
    when: s => s.day >= 6 && s.day <= 13 && !s.flags.franchiseDone, weight: () => 2.2, once: true,
    setup(s, rng) {
      const C = CATEGORIES[s.category];
      return { brand: `鑫旺财·${C.name.replace('铺', '')}`, fee: 8888, markup: r0(rng.range(0.32, 0.48) * 100) / 100, mgmt: r0(rng.range(4, 6)) / 100, boost: r0(rng.range(5, 10)) / 100, scam: rng.chance(0.6), runDay: s.day + rng.int(7, 10), investigated: false };
    },
    text(s, d) {
      return `一个穿着不合身西装的小伙子递来名片：「老板，您这摊子我们观察很久了！加入${d.brand}，加盟费只要 ${d.fee}，总部统一供货、统一门头、统一营销，三个月回本！名额只剩最后两个，今天签约送价值 3000 元的品牌物料包！」`;
    },
    choices(s, d) {
      const list = [
        { id: 'sign', label: `签约（付 ${d.fee} 元）`, hint: '统一供货、品牌引流' },
        { id: 'consult', label: '先连线实哥问问', hint: '顾问会用你的真实账本算一笔', consult: true },
        { id: 'refuse', label: '谢谢，不用了', hint: '' },
      ];
      if (!d.investigated) list.splice(1, 0, { id: 'investigate', label: '花 200 元查查底细', hint: '查工商信息、去他们"直营店"看看' });
      return list;
    },
    resolve(s, d, ch, rng) {
      if (ch === 'investigate') {
        G.pay(s, 200, 'event', '调查加盟品牌');
        d.investigated = true;
        const facts = d.scam
          ? `工商信息：公司成立 7 个月，参保人数 0；号称的"直营旗舰店"其实是间关了门的毛坯房；合同叫《品牌服务协议》而不是特许经营合同。进货价比菜市场贵 ${r0(d.markup * 100)}%，另收营业额 ${r0(d.mgmt * 100)}% 的管理费。`
          : `工商信息：公司成立 5 年，有 3 家直营店，生意一般。合同正规，但规定必须从总部进货（比菜市场贵 ${r0(d.markup * 100)}%），另收营业额 ${r0(d.mgmt * 100)}% 的管理费。品牌在本地几乎没人听说过。`;
        return { text: `你花了半天打听。${facts}`, keepOpen: true, tone: 'info' };
      }
      s.flags.franchiseDone = true;
      if (ch === 'sign') {
        if (s.cash < d.fee) return { text: '你掏遍口袋也凑不出加盟费，小柯的笑容消失了：「那您再考虑考虑。」', tone: 'neutral' };
        G.pay(s, d.fee, 'franchise', '加盟费');
        s.mods.supplierMult *= 1 + d.markup;
        s.mods.fees.push({ id: 'franchise_mgmt', label: '加盟管理费', pct: d.mgmt });
        s.mods.utilAll = (s.mods.utilAll || 0) + d.boost;
        s.awareness = Math.min(0.98, s.awareness + 0.06);
        s.flags.franchise = { ...d, day: s.day };
        if (d.scam) s.scheduled.push({ day: d.runDay, id: 'franchise_run' });
        s.story.push({ day: s.day, type: 'franchise', text: `签了${d.brand}的加盟（${d.fee} 元）` });
        return { text: `签约完成！门头换上了"${d.brand}"。从明天起：必须从总部进货（料本 +${r0(d.markup * 100)}%），每天交营业额 ${r0(d.mgmt * 100)}% 的管理费。小柯拍拍你肩膀：「老板，等着回本吧！」`, tone: 'warn' };
      }
      s.story.push({ day: s.day, type: 'franchise_refuse', text: '拒绝了加盟招商' });
      return { text: '小柯收起名片，转身走向了隔壁。临走前小声嘀咕：「穷人思维。」', tone: 'good' };
    },
  },
  franchise_run: {
    title: '总部电话打不通了', emoji: '📵', speaker: '加盟群',
    scheduledOnly: true,
    text: (s) => `加盟商群里炸了锅：「总部人呢？」「办公室搬空了！」「物料包里的门头灯是坏的！」——${s.flags.franchise?.brand || '总部'}跑路了。好消息是：你不用再从总部进货、也不用交管理费了；坏消息是：${s.flags.franchise?.fee || 8888} 元加盟费，打水漂了。`,
    choices: () => [
      { id: 'report', label: '和其他加盟商一起报警维权', hint: '花半天时间，可能追回一点' },
      { id: 'move_on', label: '认栽，换回原来的招牌', hint: '' },
    ],
    resolve(s, d, ch, rng) {
      const f = s.flags.franchise;
      s.mods.supplierMult /= 1 + f.markup;
      s.mods.fees = s.mods.fees.filter(x => x.id !== 'franchise_mgmt');
      s.mods.utilAll = (s.mods.utilAll || 0) - f.boost;
      s.flags.franchiseRan = true;
      s.story.push({ day: s.day, type: 'franchise_run', text: '加盟总部跑路' });
      if (ch === 'report') {
        const back = rng.chance(0.35) ? r0(f.fee * 0.3) : 0;
        if (back) G.receive(s, back, 'event', '加盟费追回');
        return { text: back ? `折腾了半天，警方冻结了公司账户，按比例退回 ${back} 元。实哥在直播里说：「能拿回三成，已经是祖坟冒青烟了。」` : '笔录做了三份，钱一分没回来。民警说：「这类案子，立案容易追款难。」', tone: back ? 'good' : 'bad' };
      }
      return { text: '你把"鑫旺财"的门头拆下来，垫在了蒸笼底下。至少它终于有点用了。', tone: 'neutral' };
    },
  },

  // ——— 房租/摊位费上涨 ———
  rent_hike: {
    title: '管理处要涨摊位费', emoji: '🧾', speaker: '街道市场管理处 老黄',
    when: s => s.day >= 10 && s.day <= 21 && !s.flags.rentHiked, weight: s => (lastProfit(s) > 300 ? 2 : 0.8), once: true,
    setup: (s, rng) => ({ pct: rng.pick([0.3, 0.4, 0.5]), soft: rng.chance(0.5 + (s.spot.strictness < 0.5 ? 0.2 : 0)) }),
    text(s, d) {
      const fmt = s.outlet.format === 'shop' ? '房租' : '摊位费';
      const cur = s.outlet.format === 'shop' ? s.spot.shopRent : s.spot.stallFee;
      return `老黄拿着保温杯过来：「最近你这儿生意不错嘛。上面说了，${fmt}下个月起涨 ${r0(d.pct * 100)}%，每天从 ${cur} 涨到 ${r0(cur * (1 + d.pct))}。」他喝了口茶，「其他人都同意了。」`;
    },
    choices: (s, d) => [
      { id: 'accept', label: '行吧，涨就涨', hint: '' },
      { id: 'negotiate', label: '找街坊熟客联名说情', hint: `熟客越多越有底气（现有 ${r0(G.sumRegulars(s.regulars))} 位）` },
      { id: 'ask_others', label: '先去问问其他摊主', hint: '看看"都同意了"是不是真的' },
    ],
    resolve(s, d, ch, rng) {
      s.flags.rentHiked = true;
      const key = s.outlet.format === 'shop' ? 'shopRent' : 'stallFee';
      const regs = G.sumRegulars(s.regulars);
      if (ch === 'ask_others') {
        if (d.soft) { s.spot[key] = r0(s.spot[key] * (1 + d.pct * 0.3)); return { text: `你挨个问了一圈——根本没人同意。几个摊主一起去找老黄，最后只涨了 ${r0(d.pct * 30)}%。老黄嘟囔：「你们这些人，团结起来比工会还难对付。」`, tone: 'good' }; }
        s.spot[key] = r0(s.spot[key] * (1 + d.pct));
        return { text: '其他摊主确实都签了，有人还劝你：「别折腾了，胳膊拧不过大腿。」涨价照常执行。', tone: 'neutral' };
      }
      if (ch === 'negotiate') {
        const p = Math.min(0.85, 0.15 + regs / 120 + (s.rep - 50) / 150);
        if (rng.chance(p)) { s.spot[key] = r0(s.spot[key] * (1 + d.pct * 0.4)); return { text: `${r0(regs)} 位熟客里有几十个在联名信上签了字，王姨还亲自去管理处坐了一下午。最后只涨了 ${r0(d.pct * 40)}%。`, tone: 'good' }; }
        s.spot[key] = r0(s.spot[key] * (1 + d.pct));
        return { text: '联名信只收集到七八个签名，老黄看了一眼就放抽屉里了。涨价照常。', tone: 'bad' };
      }
      s.spot[key] = r0(s.spot[key] * (1 + d.pct));
      return { text: `你点了点头。从明天起每天固定成本多 ${r0(s.spot[key] * d.pct / (1 + d.pct))} 元。`, tone: 'neutral' };
    },
  },

  // ——— 连续剧 2：对面开了同款低价店 ———
  newcomer: {
    title: '对面新开了一家同款', emoji: '🎉', speaker: '对面新店',
    when: s => s.day >= 7 && s.day <= 18 && !s.flags.newcomer && s.rivals.filter(r => !r.closed).length <= 3, weight: s => (avgServed(s) > 60 ? 2.4 : 1.2), once: true,
    setup(s, rng) { return { subsidyDays: rng.int(6, 10), cash: rng.int(5000, 8000) }; },
    text(s) {
      const C = CATEGORIES[s.category];
      const p = roundPrice(C.ref * 0.62, C);
      return `一阵鞭炮声后，街对面挂起了红色横幅：「开业大酬宾！${C.item}只要 ${p} 元！」老板是个二十出头的小伙子，叫小周，说是"互联网大厂出来创业的"。他站在门口喊：「家人们，薄利多销，交个朋友！」`;
    },
    choices: (s) => [
      { id: 'match', label: '跟！明天我也降到一样', hint: '价格战' },
      { id: 'hold', label: '不跟，守住品质和熟客', hint: '看他能撑多久' },
      { id: 'chat', label: '过去和小周聊聊', hint: '摸摸他的底' },
    ],
    resolve(s, d, ch, rng) {
      s.flags.newcomer = true;
      const C = CATEGORIES[s.category];
      const r = makeRival('expander', s.category, s.spot, rng, new Set(s.rivals.map(x => x.name)), s.rivals.length + 1);
      r.name = '小周'; r.emoji = '🧑‍💻'; r.title = '大厂创业青年'; r.motto = '先烧钱占市场，后面再盈利';
      r.price = roundPrice(C.ref * 0.62, C); r.basePrice = roundPrice(C.ref * 0.95, C); r.cash = d.cash; r.awareness = 0.75; r.quality = 1; r.staff = 1;
      r.subsidyUntil = s.day + d.subsidyDays; r.type = 'expander'; r.fixed = s.spot.shopRent + 150;
      s.rivals.push(r);
      s.scheduled.push({ day: s.day + d.subsidyDays + 1, id: 'newcomer_end', data: { rivalId: r.id } });
      s.story.push({ day: s.day, type: 'newcomer', text: `对面小周开了同款店，开业价 ${r.price} 元` });
      if (ch === 'match') { s.plan.price = r.price; return { text: `你把价牌改成了 ${r.price} 元。实哥要是看到，大概会抱着氧气瓶说：「料本 ${G.unitCost(s).toFixed(1)}，你卖 ${r.price}，这叫创业还是做慈善？」（今天的价格已改，可在备战页再调）`, tone: 'warn' }; }
      if (ch === 'chat') return { text: `小周递给你一瓶水：「哥，我们拿了天使轮，投资人说先把这条街占下来。」你瞥见他手机上的 Excel——补贴预算大概够撑 ${d.subsidyDays} 天。`, tone: 'info' };
      return { text: '你没动价格。王姨路过时说了一句：「便宜没好货，我还是吃你家的。」不过，也有不少人去对面尝鲜了。', tone: 'neutral' };
    },
  },
  newcomer_end: {
    title: '小周的补贴烧完了', emoji: '📉', speaker: '对面新店', scheduledOnly: true,
    text(s, d) {
      const r = s.rivals.find(x => x.id === d.rivalId);
      if (!r || r.closed) return '对面小周的店已经关门了，门上贴着"旺铺转让"。';
      return `对面的横幅换了：「新品上市，价格调整」。${r.name}的${CATEGORIES[r.cat].item}从 ${r.price} 元涨回了 ${r.basePrice} 元。他在门口抽烟，看起来很累：「投资人说要看到盈利模型……」`;
    },
    choices: () => [{ id: 'ok', label: '知道了', hint: '' }],
    resolve(s, d) {
      const r = s.rivals.find(x => x.id === d.rivalId);
      if (r && !r.closed) { r.price = r.basePrice; r.cash = Math.min(r.cash, 3000); }
      return { text: '价格战进入下半场。', tone: 'neutral' };
    },
  },

  // ——— 暴雨预警 ———
  storm_warning: {
    title: '暴雨预警', emoji: '⛈️', speaker: '天气预报',
    when: s => s.weatherForecast === 'storm' || (s.weatherForecast === 'rain' && s.outlet.format === 'stall' && !s.outlet.canopy && s.day > 3), weight: () => 3, cooldown: 6,
    text: s => `手机弹出预警：明天${s.weatherForecast === 'storm' ? '有暴雨，局部大暴雨' : '有雨'}。${s.outlet.format === 'stall' && !s.outlet.canopy ? '你的小摊连个棚都没有。' : '还好你有地方躲雨。'}`,
    choices: s => {
      const c = [{ id: 'ok', label: '知道了，明天少备点货', hint: '' }];
      if (s.outlet.format === 'stall' && !s.outlet.canopy) c.unshift({ id: 'canopy', label: '今天就买雨棚和桌凳（900 元）', hint: '以后下雨也能做生意' });
      return c;
    },
    resolve(s, d, ch) {
      if (ch === 'canopy') { const r = G.applyUpgrade(s, 'canopy'); return { text: r.ok ? '雨棚支起来了，蓝白条纹的，还挺有那味儿。' : r.msg, tone: r.ok ? 'good' : 'bad' }; }
      return { text: '记得明天在备战页调整备货。', tone: 'neutral' };
    },
  },

  // ——— 团餐订单 ———
  group_order: {
    title: '有人来谈团餐', emoji: '📦', speaker: '',
    when: s => s.day >= 5 && s.day <= s.maxDays - 5 && !(s.orders || []).some(o => o.endDay >= s.day), weight: s => (s.rep > 55 ? 1.5 : 0.6), cooldown: 7,
    setup(s, rng) {
      const C = CATEGORIES[s.category];
      const fromSite = s.spot.pois.some(p => p.id === 'site') && !s.flags.siteEnded && C.slotFit.lunch >= 0.5;
      const fromOffice = s.spot.pois.some(p => p.id === 'office' || p.id === 'school' || p.id === 'factory');
      const who = fromSite ? '工地包工头 老马' : fromOffice ? '隔壁单位的行政 小吴' : '社区活动中心 刘主任';
      const slot = C.slotFit.lunch >= 0.3 ? 'lunch' : C.slotFit.dinner >= 0.3 ? 'dinner' : 'morning';
      return { who, count: rng.int(3, 6) * 10, days: rng.int(5, 7), price: roundPrice(C.ref * rng.range(0.78, 0.9), C), slot, deposit: 0, reliable: rng.chance(0.8) };
    },
    text(s, d) {
      const C = CATEGORIES[s.category];
      return `${d.who}找上门：「每天${{ morning: '早上', lunch: '中午', dinner: '傍晚' }[d.slot]}要 ${d.count} 份${C.item}，连续 ${d.days} 天，${d.price} 元一份，月底统一结账。能接吗？」`;
    },
    choices: (s, d) => [
      { id: 'accept', label: `接（${d.count} 份 × ${d.days} 天）`, hint: '要备够货、要有产能；送不出要赔' },
      { id: 'counter', label: `还价到 ${roundPrice(d.price * 1.1, CATEGORIES[s.category])} 元`, hint: '可能谈崩' },
      { id: 'refuse', label: '产能不够，不接', hint: '' },
    ],
    resolve(s, d, ch, rng) {
      if (ch === 'refuse') return { text: '对方点点头：「那我找别家问问。」', tone: 'neutral' };
      let price = d.price;
      if (ch === 'counter') {
        if (rng.chance(0.45)) price = roundPrice(d.price * 1.1, CATEGORIES[s.category]);
        else return { text: '对方摆摆手：「那算了，隔壁说可以更便宜。」', tone: 'bad' };
      }
      s.orders = s.orders || [];
      s.orders.push({ id: 'o' + s.day, who: d.who, slot: d.slot, count: d.count, price, startDay: s.day + 1, endDay: s.day + d.days, delivered: 0, short: 0, reliable: d.reliable, paid: false });
      s.story.push({ day: s.day, type: 'order', text: `接了${d.who}的团餐：${d.count} 份 × ${d.days} 天` });
      return { text: `成交！从明天起每天${{ morning: '早上', lunch: '中午', dinner: '傍晚' }[d.slot]}多 ${d.count} 份订单，单价 ${price} 元（订单收入当天入账）。记得多备 ${d.count} 份货、并保证那个时段开门。`, tone: 'good' };
    },
  },

  // ——— 帮工要加薪 ———
  raise: {
    title: '帮工想加工资', emoji: '🙋', speaker: '帮工 阿芳',
    when: s => s.outlet.staff > 0 && (s.flags.hiredDay ? s.day - s.flags.hiredDay >= 5 : s.day > 12) && !s.flags.raiseDone, weight: () => 1.5, once: true,
    text: () => '阿芳擦着手说：「老板，隔壁奶茶店一天给 200，我在你这儿起早贪黑……你看能不能每天加 30？」',
    choices: () => [
      { id: 'yes', label: '加！每天多 30', hint: '' },
      { id: 'half', label: '先加 15，年底看情况', hint: '' },
      { id: 'no', label: '不加', hint: '她可能会走' },
    ],
    resolve(s, d, ch, rng) {
      s.flags.raiseDone = true;
      if (ch === 'yes') { s.mods.fees.push({ id: 'raise', label: '帮工加薪', amount: 30 * s.outlet.staff }); s.flags.staffHappy = true; return { text: '阿芳笑了：「老板大气！」第二天出餐好像都快了一点。', tone: 'good' }; }
      if (ch === 'half') { s.mods.fees.push({ id: 'raise', label: '帮工加薪', amount: 15 * s.outlet.staff }); return { text: '阿芳想了想：「行吧，那年底可得记着。」', tone: 'neutral' }; }
      if (rng.chance(0.55)) { s.outlet.staff -= 1; s.story.push({ day: s.day, type: 'staff_quit', text: '帮工辞职去了奶茶店' }); return { text: '第二天阿芳没来，微信上说："老板，我去奶茶店了，祝你生意兴隆。"你得自己扛了。', tone: 'bad' }; }
      return { text: '阿芳叹了口气，没说什么，继续干活了。', tone: 'neutral' };
    },
  },

  // ——— 供应商预付折扣 ———
  supplier_deal: {
    title: '菜场老板的预付套餐', emoji: '🥩', speaker: '菜场肉档 老林',
    when: s => s.day >= 4 && s.day <= s.maxDays - 8 && !s.flags.supplierDeal && s.cash > 2500, weight: () => 1, once: true,
    setup: (s, rng) => ({ prepay: 2000, off: 0.12, days: 10 }),
    text: (s, d) => `老林叼着烟：「你天天来我这儿拿货，我也不跟你绕弯子——先付 ${d.prepay}，接下来 ${d.days} 天货价给你打 ${10 - d.off * 10} 折。预付的钱从货款里扣。」`,
    choices: (s, d) => [
      { id: 'yes', label: `预付 ${d.prepay}`, hint: `省 ${r0(d.off * 100)}% 料钱，但现金被锁住` },
      { id: 'no', label: '现金要留着周转', hint: '' },
    ],
    resolve(s, d, ch) {
      s.flags.supplierDeal = true;
      if (ch === 'no') return { text: '老林耸耸肩：「随你，过这村没这店。」', tone: 'neutral' };
      G.pay(s, d.prepay, 'prepay', '供应商预付款');
      s.supplierCredit = d.prepay;
      s.mods.supplierMult *= 1 - d.off;
      s.scheduled.push({ day: s.day + d.days, id: 'supplier_end', data: d });
      return { text: `成交。接下来 ${d.days} 天料本 -${r0(d.off * 100)}%。（预付款按每天进货自动抵扣，用不完的到期退回）`, tone: 'good' };
    },
  },
  supplier_end: {
    title: '预付套餐到期', emoji: '🥩', speaker: '老林', scheduledOnly: true,
    text: s => `老林：「预付的那 ${2000} 块用得差不多了，价格恢复原样啊。」`,
    choices: () => [{ id: 'ok', label: '好', hint: '' }],
    resolve(s, d) {
      s.mods.supplierMult /= 1 - d.off;
      const back = Math.max(0, s.supplierCredit || 0);
      if (back > 0) G.receive(s, back, 'refund', '预付款余额退回');
      s.supplierCredit = 0;
      return { text: back > 0 ? `余额 ${r0(back)} 元退回。` : '货价恢复原价。', tone: 'neutral' };
    },
  },

  // ——— 二舅的旗舰店梦 ———
  uncle: {
    title: '二舅来视察了', emoji: '👔', speaker: '二舅',
    when: s => s.day >= 9 && s.day <= 20 && !s.flags.uncleDone && lastProfit(s) > 150, weight: () => 1.6, once: true,
    text: (s) => `二舅开着新提的车来了，围着你的摊子转了两圈：「就这？你要做大做强啊！我借你三万，你把隔壁门面盘下来，装修得气派点，搞个旗舰店！面子就是生意！」他拍着你的肩，「利息就算了，以后过年你多敬我两杯。」`,
    choices: () => [
      { id: 'yes', label: '借！搞旗舰店（借 3 万，装修 2.5 万）', hint: '面子拉满' },
      { id: 'consult', label: '先问问实哥', hint: '', consult: true },
      { id: 'no', label: '谢谢二舅，我先把小摊做明白', hint: '' },
    ],
    resolve(s, d, ch) {
      s.flags.uncleDone = true;
      if (ch === 'yes') {
        s.debtFamily = (s.debtFamily || 0) + 30000; G.receive(s, 30000, 'loan', '二舅借款');
        G.pay(s, 25000, 'decor', '旗舰店装修'); s.outlet.decor += 25000;
        s.story.push({ day: s.day, type: 'uncle', text: '借了二舅 3 万，装修花了 2.5 万' });
        return { text: '施工队连夜进场。三天后，你的摊子背后多了一面金色的"品牌墙"，二舅在墙前拍了九张照片发朋友圈。（亲戚借款 3 万，结算时计入负债）', tone: 'warn' };
      }
      s.story.push({ day: s.day, type: 'uncle_no', text: '婉拒了二舅的旗舰店计划' });
      return { text: '二舅摆摆手：「你啊，就是格局小。」然后在你摊上吃了两份，没给钱。', tone: 'neutral' };
    },
  },

  // ——— 奇怪新菜 ———
  weird_dish: {
    title: '学生提议了个怪菜', emoji: '🤪', speaker: '大学生 小雨',
    when: s => s.day >= 5 && !s.flags.weirdDone && (s.history.at(-1)?.bySeg.student?.served || 0) > 3, weight: () => 1.3, once: true,
    setup(s, rng) {
      const ideas = { baozi: '芝士流心榴莲包', jianbing: '螺蛳粉煎饼', zhujiao: '猪脚饭配冰美式', naicha: '老坛酸菜奶盖', shaokao: '烤冰淇淋串', hefan: '盒饭盲盒（随机一荤）' };
      return { dish: ideas[s.category] || '黑暗料理', good: rng.chance(0.55) };
    },
    text: (s, d) => `小雨举着手机：「老板！你做个「${d.dish}」吧！我保证发小红书，绝对爆！」旁边的同学一脸嫌弃：「你认真的？」`,
    choices: (s, d) => [
      { id: 'try', label: '试做三天（研发 150 元）', hint: '可能出圈，也可能被骂' },
      { id: 'no', label: '别闹，好好吃饭', hint: '' },
    ],
    resolve(s, d, ch) {
      s.flags.weirdDone = true;
      if (ch === 'no') return { text: '小雨撇撇嘴：「老古董。」', tone: 'neutral' };
      G.pay(s, 150, 'policy', '怪菜研发');
      s.awareness = Math.min(0.98, s.awareness + 0.05);
      const pol = { id: 'weird' + s.day, name: d.dish, source: 'event', target: null, components: [], effects: [{ utilBonus: d.good ? { student: 0.5, office: 0.15 } : { student: 0.15, auntie: -0.2 }, satBonus: d.good ? { student: 0.05 } : { student: -0.03, auntie: -0.05 }, priceMultBySeg: {}, perServing: {}, niches: [], churnMult: 1 }], oneTime: 0, daily: 0, notes: [], startDay: s.day + 1, endDay: s.day + 3 };
      s.policies.push(pol);
      s.story.push({ day: s.day, type: 'weird', text: `试卖「${d.dish}」${d.good ? '意外出圈' : '翻车了'}` });
      return d.good
        ? { text: `「${d.dish}」上了同城热榜第七！评论区：「难以置信，但真的好吃」「已经在路上了」。接下来三天学生客流大涨。`, tone: 'good' }
        : { text: `「${d.dish}」上了同城热榜……的"迷惑行为"板块。评论：「建议直接报警」「老板是被盗号了吗」。不过——黑红也是红，至少更多人知道你了。`, tone: 'warn' };
    },
  },

  // ——— 检查 ———
  inspection: {
    title: '市场监管来检查', emoji: '🕵️', speaker: '执法人员',
    when: s => s.day >= 6, weight: s => (s.spot.strictness * 0.6 + (s.plan?.quality === 0 ? 1.2 : 0) + Math.min(1.5, s.heartburnTotal / 8)), cooldown: 9,
    setup: (s) => ({ bad: s.plan.quality === 0 || s.heartburnTotal >= 8 }),
    text: (s, d) => `两位穿制服的人走过来：「例行检查。健康证、进货台账，拿出来看看。」${d.bad ? '其中一位盯着你的油桶看了很久。' : ''}`,
    choices: (s, d) => [
      { id: 'cooperate', label: '配合检查', hint: '' },
      { id: 'talk', label: '递根烟，套个近乎', hint: '……真的要这样吗' },
    ],
    resolve(s, d, ch) {
      if (ch === 'talk') { G.pay(s, 500, 'fine', '罚款'); s.rep -= 3; return { text: '对方把烟推回来：「别来这套。」顺手多查了两项，开了 500 元罚单。围观的街坊窃窃私语。', tone: 'bad' }; }
      if (d.bad) { G.pay(s, 800, 'fine', '罚款'); s.rep -= 5; s.story.push({ day: s.day, type: 'fine', text: '用便宜油被查，罚款 800' }); return { text: '进货台账对不上，油的来源说不清。罚款 800 元，责令整改。消息很快传遍了街坊群。', tone: 'bad' }; }
      s.rep += 1.5;
      return { text: '一切合规。执法人员走之前还买了一份：「味道不错，干净。」', tone: 'good' };
    },
  },

  // ——— 原料涨价 ———
  price_shock: {
    title: '原料涨价了', emoji: '📈', speaker: '菜场',
    when: s => s.day >= 8 && s.day <= s.maxDays - 6 && !s.flags.shockDone, weight: () => 1.1, once: true,
    setup: (s, rng) => ({ pct: rng.pick([0.15, 0.2, 0.25]), days: rng.int(6, 9) }),
    text: (s, d) => `菜场老林摊手：「上游涨价，这周开始${CATEGORIES[s.category].kind === 'snack' ? '奶和茶叶' : '肉'}贵了 ${r0(d.pct * 100)}%，我也没办法。」你算了算：每份料本要多 ${(G.unitCost(s) * d.pct).toFixed(1)} 元。`,
    choices: () => [
      { id: 'absorb', label: '自己扛，不涨价不降料', hint: '"宁可少挣，不坏规矩"' },
      { id: 'downgrade', label: '换便宜点的料（档次降一级）', hint: '短期省钱，烧心风险↑' },
      { id: 'raise', label: '跟着涨价', hint: '熟客可能有意见' },
    ],
    resolve(s, d, ch) {
      s.flags.shockDone = true;
      s.mods.supplierMult *= 1 + d.pct;
      s.scheduled.push({ day: s.day + d.days, id: 'price_shock_end', data: d });
      if (ch === 'downgrade') { s.plan.quality = Math.max(0, s.plan.quality - 1); s.story.push({ day: s.day, type: 'downgrade', text: '原料涨价时降了食材档次' }); return { text: '你换了家便宜的供货。今天的档次已调低（可在备战页改回）。', tone: 'warn' }; }
      if (ch === 'raise') { const C = CATEGORIES[s.category]; s.plan.price = roundPrice(s.plan.price + Math.max(C.priceStep, G.unitCost(s) * d.pct / (1 + d.pct)), C); return { text: `价牌改成了 ${s.plan.price} 元。（可在备战页再调）`, tone: 'neutral' }; }
      s.story.push({ day: s.day, type: 'absorb', text: '原料涨价时选择自己扛' });
      return { text: '你咬咬牙：利润薄一点，规矩不能坏。', tone: 'good' };
    },
  },
  price_shock_end: {
    title: '原料价格回落', emoji: '📉', speaker: '菜场', scheduledOnly: true,
    text: () => '老林：「好消息，价格回来了。」',
    choices: () => [{ id: 'ok', label: '好', hint: '' }],
    resolve(s, d) { s.mods.supplierMult /= 1 + d.pct; return { text: '料本恢复正常。', tone: 'good' }; },
  },

  // ——— 烧心曝光 ———
  heartburn_scandal: {
    title: '业主群里有人在说你', emoji: '📱', speaker: '业主群截图',
    when: s => s.heartburnTotal >= 7 && !s.flags.scandal && s.history.slice(-5).some(h => h.plan.quality === 0), weight: () => 4, once: true,
    text: s => `王姨把手机怼到你面前：「你看看！」业主群里有人发：「楼下那家${CATEGORIES[s.category].item}，我吃完烧心了一宿，不知道用的什么油。」下面已经有 ${Math.min(99, s.heartburnTotal * 3)} 条回复。`,
    choices: s => [
      { id: 'apologize', label: '公开道歉，换好料，前来者送一份', hint: '花钱止损（约 400 元）+ 档次升到"讲究"' },
      { id: 'deny', label: '在群里辩解：我的油是正规的', hint: '' },
      { id: 'ignore', label: '不理，过几天就忘了', hint: '' },
    ],
    resolve(s, d, ch) {
      s.flags.scandal = true;
      if (ch === 'apologize') { G.pay(s, 400, 'event', '道歉补偿'); s.plan.quality = 2; s.rep += 4; s.flags.promisedQuality = 2; s.story.push({ day: s.day, type: 'scandal_fix', text: '烧心风波后公开道歉、换了好料' }); return { text: '你在群里发了道歉和新的进货单照片，第二天给来的人每人多送了一份。有人回：「知错能改，我明天去试试。」——但你承诺了好料，再降档会被骂得更惨。', tone: 'good' }; }
      if (ch === 'deny') { s.rep -= 6; return { text: '你的辩解被截图转发到了三个群，配文："老板急了"。', tone: 'bad' }; }
      s.rep -= 3;
      return { text: '风波慢慢平息了，但有些人再也没来过。', tone: 'bad' };
    },
  },

  // ——— 对手提议错峰 ———
  truce: {
    title: '对手来找你谈', emoji: '🤝', speaker: '',
    when: s => s.rivals.some(r => r.truceProposed === s.day - 1 && !r.closed && !r.truce), weight: () => 5,
    setup(s) {
      const r = s.rivals.find(x => x.truceProposed === s.day - 1 && !x.closed);
      const C = CATEGORIES[s.category];
      // 选对方擅长的时段让玩家让出，玩家擅长的让对方让出
      const h = s.history.at(-1);
      const slots = Object.keys(C.slotFit).filter(t => C.slotFit[t] >= 0.5 && CATEGORIES[r.cat].slotFit[t] >= 0.5);
      if (slots.length < 2) return { rivalId: r.id, invalid: true };
      slots.sort((a, b) => (h?.slots[b]?.served || 0) - (h?.slots[a]?.served || 0));
      return { rivalId: r.id, rivalGivesUp: slots[0], playerGivesUp: slots[slots.length - 1] };
    },
    text(s, d) {
      const r = s.rivals.find(x => x.id === d.rivalId);
      if (d.invalid) return `${r.name}过来递了根烟：「最近大家都不好过啊……」聊了几句，发现你们的时段根本错不开，只好各自散了。`;
      const n = { morning: '早市', lunch: '午饭', afternoon: '下午', dinner: '晚饭', night: '夜宵' };
      return `${r.name}拎着两瓶啤酒过来：「兄弟，再这么打下去咱俩都得关门。这样——${n[d.rivalGivesUp]}我不卖了，让给你；${n[d.playerGivesUp]}你别出摊，归我。价格各卖各的，谁也别再降了，行不？」`;
    },
    choices: (s, d) => d.invalid ? [{ id: 'no', label: '好吧', hint: '' }] : [
      { id: 'yes', label: '成交，错峰经营', hint: '双方各让一个时段' },
      { id: 'no', label: '不了，各凭本事', hint: '' },
    ],
    resolve(s, d, ch) {
      const r = s.rivals.find(x => x.id === d.rivalId);
      r.truceProposed = null;
      if (ch === 'yes' && !d.invalid) {
        r.truce = { rivalGivesUp: d.rivalGivesUp, playerGivesUp: d.playerGivesUp, day: s.day };
        r.trust = (r.trust || 0) + 30;
        s.plan.slots[d.playerGivesUp] = false;
        s.story.push({ day: s.day, type: 'truce', text: `和${r.name}达成错峰协议` });
        return { text: `碰杯。从今天起你们错峰经营（该时段在备战页会锁定）。实哥点评：「不打价格战、各做各的时段，这叫共赢，不叫认怂。」`, tone: 'good' };
      }
      r.trust = (r.trust || 0) - 10;
      return { text: `${r.name}把啤酒拎了回去：「行，那就看谁先撑不住。」`, tone: 'neutral' };
    },
  },

  // ——— 设备转让 ———
  equipment_sale: {
    title: '隔壁转让设备', emoji: '🔧', speaker: '',
    when: s => s.rivals.some(r => r.closed && r.closedDay >= s.day - 2 && !r.sold) && s.outlet.pots < 2, weight: () => 4, cooldown: 8,
    setup(s) { const r = s.rivals.find(x => x.closed && x.closedDay >= s.day - 2 && !x.sold); return { rivalId: r.id, price: r0(CATEGORIES[s.category].equip * 0.22 / 50) * 50 }; },
    text(s, d) { const r = s.rivals.find(x => x.id === d.rivalId); return `${r.name}的店关了。他蹲在门口抽烟：「设备九成新，${d.price} 块全拿走，比收废品的强。」`; },
    choices: (s, d) => [
      { id: 'buy', label: `买下（${d.price} 元，出餐 +45%）`, hint: '' },
      { id: 'buy_regulars', label: `买下，再请他吃顿饭问问他的老客`, hint: `多花 100 元` },
      { id: 'no', label: '不需要', hint: '' },
    ],
    resolve(s, d, ch) {
      const r = s.rivals.find(x => x.id === d.rivalId); r.sold = true;
      if (ch === 'no') return { text: `${r.name}点点头，把设备装上了三轮车。`, tone: 'neutral' };
      const cost = d.price + (ch === 'buy_regulars' ? 100 : 0);
      if (s.cash < cost) return { text: '现金不够。', tone: 'bad' };
      G.pay(s, d.price, 'equip', '二手设备'); s.outlet.pots += 1; s.outlet.equipValue += d.price;
      if (ch === 'buy_regulars') {
        G.pay(s, 100, 'event', '请吃饭');
        for (const [g, n] of Object.entries(r.regulars)) if (CATEGORIES[s.category].aff[g] > 0.4) s.regulars[g] = (s.regulars[g] || 0) + n * 0.3;
        s.awareness = Math.min(0.98, s.awareness + 0.05);
        s.story.push({ day: s.day, type: 'acquire', text: `接手了${r.name}的设备和部分老客` });
        return { text: `饭桌上${r.name}喝多了，把熟客的口味习惯说了个遍，还在老客群里帮你吆喝了一句。部分老客转到了你这儿。`, tone: 'good' };
      }
      return { text: '设备到手，出餐能力 +45%。', tone: 'good' };
    },
  },

  // ——— 终局：收购邀约 / 美食节 ———
  finale: {
    title: '月底大事', emoji: '🏆', speaker: '',
    when: s => s.day === s.maxDays - 2 && !s.flags.finale, weight: () => 100, once: true,
    setup(s) {
      const prof = s.history.slice(-7).reduce((a, b) => a + b.profit, 0) / Math.max(1, Math.min(7, s.history.length));
      const regs = G.sumRegulars(s.regulars);
      const offer = prof > 250 && regs > 40 ? r0((prof * 60 + regs * 30 + s.outlet.equipValue * 0.5) / 1000) * 1000 : 0;
      return { offer, prof: r0(prof), regs: r0(regs) };
    },
    text(s, d) {
      if (d.offer > 0) return `一个连锁品牌的拓展经理找到你：「你这摊子熟客多、流水稳，我们想收购——设备、配方、熟客群，一口价 ${d.offer} 元。你可以留下来当店长，月薪五千。」同一天，街道办也发来通知：后天有"街坊美食节"，报名费 500 元。`;
      return `街道办发来通知：后天在路口办"街坊美食节"，报名费 500 元，评委是居民代表，按口碑和人气评奖。听说人流会是平时的两倍。`;
    },
    choices: (s, d) => {
      const c = [{ id: 'festival', label: '报名美食节（500 元）', hint: '最后两天人流翻倍，考验产能和备货' }, { id: 'skip', label: '不折腾了，正常经营', hint: '' }];
      if (d.offer > 0) c.unshift({ id: 'sell', label: `接受收购（${d.offer} 元）`, hint: '游戏在今天结束：落袋为安' });
      return c;
    },
    resolve(s, d, ch) {
      s.flags.finale = ch;
      if (ch === 'sell') { G.receive(s, d.offer, 'sale_asset', '出售生意'); s.flags.soldBusiness = d.offer; s.outlet.equipValue = 0; s.inventory.units = 0; s.story.push({ day: s.day, type: 'sold', text: `把生意以 ${d.offer} 元卖给了连锁品牌` }); s.phase = 'ending'; return { text: `你在合同上签了字。拓展经理握着你的手：「欢迎加入大家庭。」实哥在直播里说：「能把一个小摊卖出 ${d.offer}，这才叫真正的回本。」`, tone: 'good', endGame: true }; }
      if (ch === 'festival') { G.pay(s, 500, 'marketing', '美食节报名'); s.mods.demandMult = 1.9; s.mods.demandUntil = s.maxDays; s.flags.festival = true; s.story.push({ day: s.day, type: 'festival', text: '报名了街坊美食节' }); return { text: '报名成功！最后两天客流翻倍——记得多备货、多叫人手。', tone: 'good' }; }
      return { text: '你决定平平稳稳地把这个月过完。', tone: 'neutral' };
    },
  },
};

export function pickEvent(state, rng) {
  if (state.day < 3) return null;
  const cands = [];
  for (const [id, e] of Object.entries(EVENTS)) {
    if (e.scheduledOnly) continue;
    const seen = state.eventsSeen[id];
    if (e.once && seen) continue;
    if (e.cooldown && seen && state.day - seen < e.cooldown) continue;
    if (!e.when(state)) continue;
    cands.push({ id, w: e.weight(state) });
  }
  if (!cands.length) return null;
  const forced = cands.find(c => c.w >= 4);
  // 平均每 2 天左右一个事件，必发事件优先
  if (!forced && !rng.chance(0.5)) return null;
  const pick = forced || rng.weighted(cands, c => c.w);
  return instantiate(state, pick.id, null, rng);
}

export function instantiate(state, id, data, rng) {
  const e = EVENTS[id];
  const d = data || (e.setup ? e.setup(state, rng) : {});
  state.eventsSeen[id] = state.day;
  return { id, title: e.title, emoji: e.emoji, speaker: e.speaker, data: d };
}

export function eventView(state, inst) {
  const e = EVENTS[inst.id];
  return { ...inst, text: e.text(state, inst.data), choices: e.choices(state, inst.data) };
}

export function resolveEvent(state, inst, choiceId, rng) {
  const e = EVENTS[inst.id];
  const valid = e.choices(state, inst.data).some(c => c.id === choiceId);
  if (!valid) return { text: '无效选择', tone: 'bad', keepOpen: true };
  const r = e.resolve(state, inst.data, choiceId, rng);
  state.rep = Math.max(0, Math.min(100, state.rep));
  if (!r.keepOpen) state.today.eventDone = true;
  state.today.eventResult = r;
  return r;
}

export function processScheduled(state, rng) {
  const due = state.scheduled.filter(x => x.day <= state.day);
  state.scheduled = state.scheduled.filter(x => x.day > state.day);
  // 每天最多一个计划事件进入事件位，其余顺延
  if (due.length) {
    const first = due.shift();
    state.today.event = instantiate(state, first.id, first.data || {}, rng);
    for (const d of due) state.scheduled.push({ ...d, day: state.day + 1 });
  }
  // 团餐结算（订单结束后结账，若可靠）
  for (const o of state.orders || []) {
    if (!o.paid && o.endDay < state.day) {
      o.paid = true;
      if (o.short > o.count * 0.3) { state.rep -= 2; state.today.notes.push(`📦 ${o.who}的团餐有 ${r0(o.short)} 份没送出，对方很不满意。`); }
      else state.today.notes.push(`📦 ${o.who}的团餐顺利完成！`);
    }
  }
}
