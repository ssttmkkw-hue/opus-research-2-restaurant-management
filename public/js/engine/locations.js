// 商圈：每个候选摊位是一个路口，东南西北四个方向各有设施（POI）。
// 客流 = 各 POI 按时段产生的人群之和。线索给玩家"看"，真实数字由引擎掌握。
import { SLOT_IDS, SEGMENT_IDS } from './data.js';

// pop: {slot: {seg: 人次}}
export const POI = {
  site: {
    name: '工地', emoji: '🏗️', color: '#e0a030',
    pop: { morning: { worker: 75 }, lunch: { worker: 130 }, afternoon: { worker: 10 }, dinner: { worker: 95 }, night: { worker: 25 } },
    clues: ['围挡上写着"文明施工"，门口停着三辆渣土车', '中午十一点半，安全帽像潮水一样涌出来', '工头在门口打电话："饭钱月底一起结"'],
  },
  metro: {
    outside: { meal: { morning: 0.2 }, snack: { morning: 0.2, dinner: 0.2 } }, name: '地铁口', emoji: '🚇', color: '#3a7bd5',
    pop: { morning: { commuter: 270, office: 45 }, lunch: { commuter: 30 }, afternoon: { commuter: 40, student: 10 }, dinner: { commuter: 210, office: 35 }, night: { commuter: 45, nightowl: 15 } },
    clues: ['早高峰人很多，但几乎每个人都在小跑', '出站口离路口有 80 米，中间隔着一个红绿灯', '晚上出站的人走得慢一点，有人在看手机找吃的'],
  },
  office: {
    outside: { meal: { lunch: 0.35, dinner: 0.2 }, snack: { afternoon: 0.3 } }, name: '写字楼', emoji: '🏢', color: '#5a8fa8',
    pop: { morning: { office: 60 }, lunch: { office: 165 }, afternoon: { office: 45 }, dinner: { office: 70 }, night: { office: 25, nightowl: 10 } },
    clues: ['大堂立着牌子：外卖请放一楼外卖柜', '十二点电梯口排长队，有人拿着饭盒下楼', '晚上九点还有半栋楼亮着灯'],
  },
  residence: {
    name: '老小区', emoji: '🏘️', color: '#b06a50',
    pop: { morning: { auntie: 95, student: 25, worker: 10 }, lunch: { auntie: 40 }, afternoon: { auntie: 55, student: 20 }, dinner: { auntie: 60, worker: 15 }, night: { auntie: 6, nightowl: 12 } },
    clues: ['门口小黑板写着：本周三广场舞比赛', '大妈们一边买菜一边比价，声音很大', '楼下停满电动车，看起来住得很满'],
  },
  school: {
    outside: { meal: { morning: 0.3, lunch: 0.5, dinner: 0.4 }, snack: { afternoon: 0.3 } }, name: '大学东门', emoji: '🏫', color: '#7a5ac8',
    pop: { morning: { student: 85 }, lunch: { student: 70 }, afternoon: { student: 80 }, dinner: { student: 100 }, night: { student: 70, nightowl: 20 } },
    clues: ['公告栏贴着：期末考试周第 3 周开始', '学生三五成群，手里几乎都拿着饮料', '晚上十点后校门口还有不少人'],
  },
  market: {
    outside: { meal: { morning: 0.25 } }, name: '菜市场', emoji: '🥬', color: '#5aa85a',
    pop: { morning: { auntie: 120, worker: 15 }, lunch: { auntie: 25 }, afternoon: { auntie: 20 }, dinner: { auntie: 40 }, night: {} },
    clues: ['早上七点最热闹，菜价比超市便宜两成', '猪肉摊老板说今年猪价比去年低', '十点以后人就散了'],
  },
  netcafe: {
    name: '网吧', emoji: '🎮', color: '#444466',
    pop: { morning: {}, lunch: { nightowl: 10, student: 10 }, afternoon: { student: 20, nightowl: 10 }, dinner: { nightowl: 20, student: 15 }, night: { nightowl: 55, student: 20 } },
    clues: ['招牌写着"通宵 15 元"', '凌晨还有人出来抽烟、买吃的', '门口有人喊："老板，泡面卖完了！"'],
  },
  nightmarket: {
    outside: { meal: { dinner: 0.6, night: 1.0 }, snack: { dinner: 0.4, night: 0.6 } }, name: '夜市街', emoji: '🏮', color: '#d04040',
    pop: { morning: {}, lunch: {}, afternoon: { nightowl: 10 }, dinner: { nightowl: 50, auntie: 20, student: 20 }, night: { nightowl: 150, student: 40, worker: 20 } },
    clues: ['白天冷冷清清，晚上七点后突然热闹', '摊位挤成一排，烟火气很重', '有人说这条街每年都有两次"整治"'],
  },
  factory: {
    outside: { meal: { lunch: 0.15, dinner: 0.1 } }, name: '电子厂', emoji: '🏭', color: '#6a7a8a',
    pop: { morning: { worker: 60 }, lunch: { worker: 70 }, afternoon: {}, dinner: { worker: 80 }, night: { worker: 45 } },
    clues: ['厂门口贴着"招普工 包吃住"——食堂据说很难吃', '晚上八点有一拨人下班，凌晨还有一拨', '门卫说：三班倒，夜班的人最饿'],
  },
  hospital: {
    name: '区医院', emoji: '🏥', color: '#40a0a0',
    pop: { morning: { auntie: 40, office: 10 }, lunch: { auntie: 35, office: 15 }, afternoon: { auntie: 20 }, dinner: { auntie: 30 }, night: { nightowl: 10 } },
    clues: ['住院部门口有家属拎着保温桶', '有人问：附近有没有清淡点的？', '医院食堂中午排到门外'],
  },
  gym: {
    name: '健身房', emoji: '🏋️', color: '#d07020',
    pop: { morning: { office: 10 }, lunch: { office: 10 }, afternoon: {}, dinner: { office: 15 }, night: { office: 10 } },
    clues: ['玻璃门上贴着"私教课 买十送二"', '出来的人手里拿着蛋白粉摇杯', '有人边走边说："这附近一顿正经鸡胸肉都买不到"'],
  },
  park: {
    name: '街心公园', emoji: '🌳', color: '#4a9a4a',
    pop: { morning: { auntie: 50 }, lunch: {}, afternoon: { auntie: 30, student: 10 }, dinner: { auntie: 35 }, night: { auntie: 20, nightowl: 10 } },
    clues: ['早上有人打太极，晚上有广场舞', '长椅上坐着几个代驾师傅在等单', '傍晚遛狗的人很多'],
  },
};

// 隐藏客群（需要玩家通过"经营创意"主动开发）。tags 用于本地模式关键词匹配，AI 模式由模型判断。
export const NICHES = {
  gym: { id: 'gym', name: '健身党', emoji: '💪', baseSeg: 'office', slots: { lunch: 25, dinner: 30 }, tags: ['健身', '高蛋白', '蛋白', '减脂', '鸡胸', '轻食', '低卡', '增肌', '撸铁'], hint: '健身房的人抱怨附近没有正经的高蛋白餐', priceTol: 1.4 },
  rider: { id: 'rider', name: '外卖骑手', emoji: '🛵', baseSeg: 'worker', slots: { lunch: 15, afternoon: 30, dinner: 15, night: 15 }, tags: ['骑手', '外卖小哥', '外卖员', '快递', '充电', '歇脚', '小哥'], hint: '骑手们错峰吃饭，常在路边蹲着吃', priceTol: 0.9 },
  nightshift: { id: 'nightshift', name: '夜班工人', emoji: '🌃', baseSeg: 'worker', slots: { night: 55 }, tags: ['夜班', '宵夜', '夜宵', '凌晨', '通宵', '下夜班', '三班倒', '夜间'], hint: '凌晨下夜班的人找不到热饭', priceTol: 1.0 },
  family: { id: 'family', name: '陪护家属', emoji: '🍲', baseSeg: 'auntie', slots: { lunch: 25, dinner: 25 }, tags: ['医院', '陪护', '病人', '清淡', '家属', '送饭', '营养', '粥'], hint: '医院家属想买清淡、干净的饭', priceTol: 1.2 },
  officegroup: { id: 'officegroup', name: '公司团餐', emoji: '📦', baseSeg: 'office', slots: { lunch: 40 }, tags: ['团餐', '订餐', '企业', '公司', '预订', '团购', '包月', '工作餐', '写字楼'], hint: '写字楼行政在找稳定的工作餐供应', priceTol: 1.1 },
  elderly: { id: 'elderly', name: '老人助餐', emoji: '👴', baseSeg: 'auntie', slots: { morning: 20, lunch: 25 }, tags: ['老人', '老年', '软烂', '助餐', '长者', '敬老', '大爷', '爷爷奶奶'], hint: '小区里独居老人多，做饭不方便', priceTol: 0.85 },
  exam: { id: 'exam', name: '自习党', emoji: '📚', baseSeg: 'student', slots: { night: 35, afternoon: 15 }, tags: ['自习', '考研', '考试', '复习', '图书馆', '熬夜', '期末', '学习'], hint: '期末周学生熬夜复习，晚上饿', priceTol: 1.0 },
  driver: { id: 'driver', name: '代驾司机', emoji: '🚕', baseSeg: 'nightowl', slots: { night: 30 }, tags: ['代驾', '司机', '网约车', '出租', '的哥', '等单', '停车'], hint: '公园长椅上的代驾师傅半夜等单', priceTol: 0.9 },
};

export const SPOT_TEMPLATES = [
  {
    id: 'chengzhongcun', name: '城中村路口', desc: '握手楼夹着一条窄街，烟火气十足', stallFee: 55, shopRent: 210, transfer: 6000,
    dirs: { N: ['residence'], E: ['site'], S: ['market'], W: ['netcafe', 'park'] },
    niches: ['rider', 'driver', 'elderly'], strictness: 0.3,
    events: { siteEnd: [19, 25] },
  },
  {
    id: 'kejiyuan', name: '科技园后街', desc: '写字楼背面的小街，中午挤满出来觅食的打工人', stallFee: 110, shopRent: 420, transfer: 15000,
    dirs: { N: ['office'], E: ['metro'], S: ['office'], W: ['gym'] },
    niches: ['gym', 'officegroup', 'rider'], strictness: 0.8, popMult: { office: 0.85 },
  },
  {
    id: 'daxuecheng', name: '大学城东门', desc: '学生多、钱少、爱尝鲜，晚上比白天热闹', stallFee: 75, shopRent: 300, transfer: 9000,
    dirs: { N: ['school'], E: ['netcafe'], S: ['nightmarket'], W: ['residence'] },
    niches: ['exam', 'rider'], strictness: 0.5, popMult: { auntie: 0.5 },
  },
  {
    id: 'gongyequ', name: '工业区工地旁', desc: '一边是新楼工地，一边是电子厂，房租便宜得感人', stallFee: 35, shopRent: 150, transfer: 4000,
    dirs: { N: ['site'], E: ['factory'], S: ['site'], W: ['park'] },
    niches: ['nightshift', 'driver'], strictness: 0.2, popMult: { worker: 0.85 },
    events: { siteEnd: [16, 22] },
  },
  {
    id: 'laocheng', name: '老城菜市场', desc: '老街坊的地盘，熟人比价格更重要', stallFee: 65, shopRent: 250, transfer: 8000,
    dirs: { N: ['market'], E: ['residence'], S: ['hospital'], W: ['residence', 'park'] },
    niches: ['family', 'elderly'], strictness: 0.4,
  },
  {
    id: 'ditiekou', name: '地铁站B口', desc: '人流巨大的换乘站，但大家都在赶时间', stallFee: 140, shopRent: 480, transfer: 18000,
    dirs: { N: ['metro'], E: ['office'], S: ['residence'], W: ['metro', 'park'] },
    niches: ['driver', 'officegroup'], strictness: 0.9,
  },
];

// 生成一个具体的摊位实例（带随机扰动），passers 是"平日、晴天"的基础客流
export function makeSpot(tpl, rng) {
  const vary = () => rng.range(0.85, 1.15);
  const segVar = Object.fromEntries(SEGMENT_IDS.map(g => [g, vary() * (tpl.popMult?.[g] ?? 1)]));
  const pois = [];
  for (const [dir, list] of Object.entries(tpl.dirs)) for (const pid of list) pois.push({ dir, id: pid, scale: rng.range(0.85, 1.2) });
  const passers = spotPassers({ pois, segVar });
  const spot = {
    tplId: tpl.id, name: tpl.name, desc: tpl.desc,
    stallFee: Math.round(tpl.stallFee * vary()), shopRent: Math.round(tpl.shopRent * vary() / 10) * 10,
    transfer: Math.round(tpl.transfer * vary() / 500) * 500,
    pois, segVar, passers, niches: tpl.niches.slice(), strictness: tpl.strictness,
    siteEndDay: tpl.events?.siteEnd ? rng.int(tpl.events.siteEnd[0], tpl.events.siteEnd[1]) : null,
  };
  return spot;
}

export const POP_SCALE = 2;
// 计算客流；poiMult 可让某类设施客流变化（如工地完工 site: 0.15）
export function spotPassers(spot, poiMult = {}) {
  const passers = {};
  for (const t of SLOT_IDS) {
    passers[t] = {};
    for (const p of spot.pois) {
      const m = poiMult[p.id] ?? 1;
      for (const [g, n] of Object.entries(POI[p.id].pop[t] || {})) passers[t][g] = (passers[t][g] || 0) + n * POP_SCALE * p.scale * spot.segVar[g] * m;
    }
    for (const g of Object.keys(passers[t])) passers[t][g] = Math.round(passers[t][g]);
  }
  return passers;
}

// 熟客在各时段吃饭的分布（与客流成正比）
export function slotShares(passers) {
  const share = {};
  for (const g of SEGMENT_IDS) {
    const tot = SLOT_IDS.reduce((a, t) => a + (passers[t]?.[g] || 0), 0);
    share[g] = {};
    for (const t of SLOT_IDS) share[g][t] = tot > 0 ? (passers[t]?.[g] || 0) / tot : 0;
  }
  return share;
}

// 工地线索里的竣工日期
export function siteClue(spot) {
  return spot.siteEndDay ? `围挡公示牌：主体结构预计第 ${spot.siteEndDay} 天完工，届时大部分工人撤场` : null;
}

// 附近的"别的选择"（食堂、夜市同行、外卖）：让外部选项更有吸引力。返回 {kind:{slot:加成}}
export function outsideAdj(spot) {
  const out = { meal: {}, snack: {} };
  for (const p of spot.pois) {
    const o = POI[p.id].outside; if (!o) continue;
    for (const kind of Object.keys(o)) for (const [t, v] of Object.entries(o[kind])) out[kind][t] = Math.min(1.2, (out[kind][t] || 0) + v * p.scale);
  }
  return out;
}
