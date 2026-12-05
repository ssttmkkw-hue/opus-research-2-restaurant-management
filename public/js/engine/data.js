// 静态数据：客群、时段、品类。所有数值都是"起点"，由 tools/balance.js 多种子测试后调整。

export const SLOTS = [
  { id: 'morning', name: '早市', time: '6:00-9:00', hours: 3, icon: '🌅' },
  { id: 'lunch', name: '午饭', time: '11:00-13:30', hours: 2.5, icon: '☀️' },
  { id: 'afternoon', name: '下午', time: '14:00-17:00', hours: 3, icon: '🌤️' },
  { id: 'dinner', name: '晚饭', time: '17:00-20:00', hours: 3, icon: '🌇' },
  { id: 'night', name: '夜宵', time: '20:00-24:00', hours: 4, icon: '🌙' },
];
export const SLOT_IDS = SLOTS.map(s => s.id);
export const slotById = Object.fromEntries(SLOTS.map(s => [s.id, s]));

// 客群：budget/snackBudget=一顿饭/一杯饮品的心理价位(元，超过就肉疼)；wealth=消费力(相对品类参考价)，bp=价格敏感，aq=品质看重，bw=每分钟等待厌恶，port=饭量看重，wom=口口相传，freq=熟客复购频率
export const SEGMENTS = {
  worker:   { id: 'worker', budget: 18, snackBudget: 8, name: '工友', emoji: '👷', wealth: 0.95, bp: 2.4, aq: 0.8, bw: 0.06, port: 1.6, wom: 1.0, freq: 0.75, desc: '看重实惠和饭量，干活饿得快' },
  office:   { id: 'office', budget: 30, snackBudget: 22, name: '白领', emoji: '🧑‍💼', wealth: 1.3, bp: 1.1, aq: 1.6, bw: 0.14, port: 0.3, wom: 1.0, freq: 0.5, desc: '赶时间、讲卫生，愿意为品质多掏两块' },
  student:  { id: 'student', budget: 15, snackBudget: 16, name: '学生', emoji: '🧑‍🎓', wealth: 0.85, bp: 2.4, aq: 0.9, bw: 0.05, port: 0.8, wom: 1.3, freq: 0.5, desc: '钱少、爱新鲜、爱拍照分享' },
  auntie:   { id: 'auntie', budget: 12, snackBudget: 6, name: '街坊', emoji: '👵', wealth: 0.8, bp: 3.0, aq: 1.4, bw: 0.04, port: 0.5, wom: 1.6, freq: 0.65, desc: '一毛钱都算得清，一张嘴能传遍整个小区' },
  commuter: { id: 'commuter', budget: 16, snackBudget: 12, name: '赶路人', emoji: '🏃', wealth: 1.0, bp: 1.5, aq: 0.6, bw: 0.3, port: 0.3, wom: 0.4, freq: 0.55, desc: '人多但都在跑，排队超过三分钟就走' },
  nightowl: { id: 'nightowl', budget: 45, snackBudget: 20, name: '夜猫子', emoji: '🍻', wealth: 1.1, bp: 1.3, aq: 1.2, bw: 0.02, port: 0.6, wom: 1.0, freq: 0.3, desc: '下班后的年轻人和夜班族，图个热闹' },
};
export const SEGMENT_IDS = Object.keys(SEGMENTS);

// 食材档次。heartburn = 每份引发"烧心"投诉的概率（延迟两天反映到口碑）
export const QUALITY = [
  { id: 0, name: '将就', desc: '便宜油、临期料，省钱但有人会烧心', costMult: 0.75, taste: -0.45, heartburn: 0.035 },
  { id: 1, name: '实在', desc: '正经菜场货，不坑人也不惊艳', costMult: 1.0, taste: 0, heartburn: 0.0012 },
  { id: 2, name: '讲究', desc: '好油好肉当天采购，吃了不烧心', costMult: 1.35, taste: 0.5, heartburn: 0 },
];
export const PORTION = [
  { id: 0, name: '小份', costMult: 0.8, val: -1 },
  { id: 1, name: '标准', costMult: 1.0, val: 0 },
  { id: 2, name: '管饱', costMult: 1.3, val: 1 },
];

// 品类。kind: meal=正餐（互相竞争），snack=饮品零食（另一个"胃"）
// cost=实在档单份料本；prepSec=一个人做一份的秒数；premade=提前做好（出餐快但剩货难保存）；keep=剩货次日可用比例
export const CATEGORIES = {
  baozi: {
    id: 'baozi', overhead: 15, name: '包子铺', emoji: '🥟', item: '两个大肉包', kind: 'meal', ref: 5, cost: 1.9, prepSec: 9, premade: true, keep: 0.45,
    equip: 2200, addon: { name: '豆浆', price: 2, cost: 0.5 },
    slotFit: { morning: 1.0, lunch: 0.3, afternoon: 0.15, dinner: 0.25, night: 0.05 },
    aff: { commuter: 1.0, auntie: 1.0, student: 0.8, worker: 0.6, office: 0.7, nightowl: 0.2 },
    portionMatters: 0.6, priceStep: 0.5, minPrice: 2, maxPrice: 15,
    blurb: '早市之王：出餐快、单价低、走量。剩包子回锅就不香了。',
    traits: ['早高峰爆发', '出餐极快', '利薄靠量', '剩货贬值'],
  },
  jianbing: {
    id: 'jianbing', overhead: 12, name: '煎饼果子', emoji: '🌯', item: '煎饼果子', kind: 'meal', ref: 8, cost: 2.6, prepSec: 70, premade: false, keep: 0.85,
    equip: 1800, addon: { name: '加蛋加肠', price: 3, cost: 1.0 },
    slotFit: { morning: 1.0, lunch: 0.35, afternoon: 0.4, dinner: 0.45, night: 0.45 },
    aff: { commuter: 0.9, student: 1.0, office: 0.85, worker: 0.6, auntie: 0.5, nightowl: 0.6 },
    portionMatters: 0.7, priceStep: 0.5, minPrice: 3, maxPrice: 25,
    blurb: '现做现卖，毛利高、不怕剩，就怕排队——一个人一分多钟才摊一张。',
    traits: ['现做不压货', '毛利高', '出餐慢易排队', '全天可卖'],
  },
  zhujiao: {
    id: 'zhujiao', overhead: 20, name: '猪脚饭', emoji: '🍖', item: '猪脚饭', kind: 'meal', ref: 16, cost: 7.5, prepSec: 22, premade: true, keep: 0.55,
    equip: 2800, addon: { name: '卤蛋', price: 2, cost: 0.6 },
    slotFit: { morning: 0.05, lunch: 1.0, afternoon: 0.2, dinner: 0.9, night: 0.45 },
    aff: { worker: 1.0, office: 0.75, nightowl: 0.6, student: 0.65, commuter: 0.3, auntie: 0.45 },
    portionMatters: 1.0, priceStep: 1, minPrice: 6, maxPrice: 45,
    blurb: '早上卤好一锅，中午打饭飞快。客单价高，饭量是灵魂。',
    traits: ['午晚双峰', '客单价高', '饭量敏感', '卤货可回锅'],
  },
  naicha: {
    id: 'naicha', overhead: 30, name: '奶茶', emoji: '🧋', item: '招牌奶茶', kind: 'snack', ref: 12, cost: 3.8, prepSec: 40, premade: false, keep: 0.8,
    equip: 3500, addon: { name: '加料（珍珠椰果）', price: 2, cost: 0.4 },
    slotFit: { morning: 0.25, lunch: 0.65, afternoon: 1.0, dinner: 0.8, night: 0.7 },
    aff: { student: 1.0, office: 0.9, nightowl: 0.7, commuter: 0.35, worker: 0.2, auntie: 0.12 },
    portionMatters: 0.2, priceStep: 1, minPrice: 3, maxPrice: 35,
    blurb: '不抢饭碗抢下午茶，毛利漂亮，但设备贵、客群挑、新鲜感掉得快。',
    traits: ['另一个胃', '毛利高', '客群挑剔', '吃营销'],
  },
  shaokao: {
    id: 'shaokao', overhead: 75, name: '烧烤', emoji: '🍢', item: '烧烤（人均）', kind: 'meal', ref: 38, cost: 18, prepSec: 110, premade: false, keep: 0.7,
    equip: 2600, addon: { name: '冰啤酒', price: 6, cost: 2.8 },
    slotFit: { morning: 0, lunch: 0.05, afternoon: 0.1, dinner: 0.55, night: 1.0 },
    aff: { nightowl: 1.0, worker: 0.75, student: 0.5, office: 0.55, commuter: 0.05, auntie: 0.1 },
    portionMatters: 0.6, priceStep: 2, minPrice: 10, maxPrice: 120,
    blurb: '夜宵主场，客单价最高，烤得慢、熬得晚，还要防城管和投诉。',
    traits: ['夜宵专场', '客单价最高', '出餐慢', '熬夜伤身'],
  },
  hefan: {
    id: 'hefan', overhead: 15, name: '工地盒饭', emoji: '🍱', item: '两荤一素盒饭', kind: 'meal', ref: 13, cost: 6.2, prepSec: 12, premade: true, keep: 0.15,
    equip: 1300, addon: { name: '加个鸡腿', price: 4, cost: 2.0 },
    slotFit: { morning: 0.02, lunch: 1.0, afternoon: 0.1, dinner: 0.8, night: 0.15 },
    aff: { worker: 1.0, office: 0.6, student: 0.55, commuter: 0.3, auntie: 0.35, nightowl: 0.15 },
    portionMatters: 1.2, priceStep: 1, minPrice: 5, maxPrice: 35,
    blurb: '设备最便宜、打饭最快、饭量最重要。剩饭基本只能倒掉。',
    traits: ['入门成本低', '出餐极快', '饭量敏感', '剩饭难留'],
  },
};
export const CATEGORY_IDS = Object.keys(CATEGORIES);

export const FORMATS = {
  stall: { id: 'stall', name: '流动小摊', staffMax: 2, utilPerSlot: 12, baseUtil: 0, rainMult: 0.35, visibility: 0, perceived: 0, seats: false },
  shop: { id: 'shop', name: '小门面', staffMax: 4, utilPerSlot: 18, baseUtil: 40, rainMult: 0.8, visibility: 0.2, perceived: 0.15, seats: true },
};

export const WAGE = 170; // 帮工日薪
export const START_CASH = 10000;
export const MAX_DAYS = 30;
