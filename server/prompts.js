// AI 任务协议：每个任务 = 系统提示 + 用户消息构造 + 结构化输出 JSON Schema。
// 关键原则：模型只负责"说"和"理解"，不负责"算"。所有数字都由引擎给出，回复会被引擎校验。

const STYLE = `你在为一款原创的市井餐饮经营喜剧游戏《老板，不烧心！》写台词。风格：中国城市街头的烟火气，幽默来自真实经营情境和反差（账本 vs 雄心、讨价还价、打工人的疲惫），不要堆砌网络流行语，不要用真实名人的名字或台词。所有角色都是原创虚构人物。`;

const SEGS = ['worker', 'office', 'student', 'auntie', 'commuter', 'nightowl'];
const COMP_TYPES = ['discount', 'freebie', 'marketing', 'membership', 'variant', 'addon', 'niche', 'delivery', 'charity', 'service'];

const component = {
  type: 'object', additionalProperties: false,
  required: ['type', 'segments', 'level', 'pct', 'what', 'price', 'nicheId'],
  properties: {
    type: { type: 'string', enum: COMP_TYPES },
    segments: { type: 'array', items: { type: 'string', enum: [...SEGS, 'all'] } },
    level: { type: 'integer', enum: [1, 2, 3] },
    pct: { type: 'integer', description: '仅 discount 用：折扣百分比 5-50，其余填 0' },
    what: { type: 'string', description: '具体是什么（如"免费续饭""高蛋白鸡胸饭""酸梅汤"），不超过 10 个字' },
    price: { type: 'number', description: '仅 addon 用：加购价（元），其余填 0' },
    nicheId: { type: 'string', description: '仅 niche 用：从给定隐藏客群 id 中选一个，其余填空串' },
  },
};

export const TASKS = {
  npc_open: {
    maxTokens: 600,
    system: `${STYLE}
你扮演一位来摊位吃饭的重点顾客，说一两句话（不超过 60 字）。要求：
- 体现他的身份和性格；必须基于"今天的真实体验"（引擎给出的事实），不能编造价格、等待时间等数字；可以引用记忆里发生过的事。
- 如果给了"想提的请求"，自然地把请求说出来（意思不变，可以换说法）。
- 只输出 JSON。`,
    schema: { type: 'object', additionalProperties: false, required: ['line'], properties: { line: { type: 'string' } } },
    user: p => JSON.stringify({ 顾客: p.npc, 记忆: p.memory, 今天的真实体验: p.exp, 想提的请求: p.req?.text || '（无，随便聊一句）' }),
  },
  npc_reply: {
    maxTokens: 1200,
    system: `${STYLE}
玩家（摊主）用自由文字回复了一位顾客的请求。你要做两件事：
1) 判断玩家的意思：如果和某个固定选项等价，填 mappedOption 为该选项 id；
2) 如果玩家提出了固定选项之外的具体承诺/条件（如"每周三送你一个卤蛋""你带五个工友来就打八折"），把它转写为 custom：用给定的积木（components）表达，档位 level 1-3 表示力度，promiseText 用一句话概括承诺；mappedOption 填空串。积木说明见 catalog。如果承诺涉及"保证用好料"，minQuality 填 2；涉及"保证不涨价"，maxPrice 填当前价格；否则都填 -1。
3) 如果玩家的话含糊、自相矛盾或者不可能做到（比如承诺免费吃一辈子），在 clarify 里以顾客口吻追问或吐槽，mappedOption 与 custom 都留空。
npcReply：顾客对玩家这句话的即时反应（不超过 50 字），要符合性格。不能编造数字。只输出 JSON。`,
    schema: {
      type: 'object', additionalProperties: false, required: ['mappedOption', 'hasCustom', 'custom', 'npcReply', 'clarify'],
      properties: {
        mappedOption: { type: 'string' },
        hasCustom: { type: 'boolean' },
        custom: {
          type: 'object', additionalProperties: false, required: ['title', 'promiseText', 'components', 'minQuality', 'maxPrice', 'onlyThisCustomer'],
          properties: { title: { type: 'string' }, promiseText: { type: 'string' }, components: { type: 'array', items: component }, minQuality: { type: 'integer' }, maxPrice: { type: 'number' }, onlyThisCustomer: { type: 'boolean' } },
        },
        npcReply: { type: 'string' }, clarify: { type: 'string' },
      },
    },
    user: p => JSON.stringify({ 顾客: p.npc, 记忆: p.memory, 顾客的请求: p.req, 固定选项: p.options, 玩家原话: p.playerText, 积木说明catalog: p.catalog, 当前价格: p.price, 客群id说明: p.segs }),
  },
  creative: {
    maxTokens: 1500,
    system: `${STYLE}
玩家（摊主）提出了一个经营创意。你是游戏的"创意翻译官"：把它转写为规则引擎能执行的积木组合（最多 3 个）。规则：
- 只能使用 catalog 里的积木类型；力度用 level 1-3（引擎会把档位换算成真实成本——效果越大代价越大，你不需要也不能给出具体数字）。
- 如果创意针对附近某个"隐藏客群"（nichesNearby 给出 id、名称、线索），且玩家的点子确实是在服务这群人，用 niche 积木并填 nicheId。玩家提到的人群附近不存在时，不要硬套，在 risks 里说明。
- 如果点子不可行、越权或作弊（凭空加钱、改变世界事实、违法、虐待员工、地沟油等），understood=true 但 refuse 写明原因（带点幽默），components 为空。
- 如果太含糊，understood=false，clarify 里追问一句。
- title 不超过 10 个字；summary 用一句话说明你怎么理解的；risks 写 1-3 条真实经营风险；prerequisites 写前提（如"需要门面才能上外卖平台"）；flavor 用一句俏皮话点评这个点子。
- duration：限时活动的天数，长期政策填 0。只输出 JSON。`,
    schema: {
      type: 'object', additionalProperties: false,
      required: ['understood', 'clarify', 'refuse', 'title', 'summary', 'components', 'duration', 'risks', 'prerequisites', 'flavor'],
      properties: {
        understood: { type: 'boolean' }, clarify: { type: 'string' }, refuse: { type: 'string' }, title: { type: 'string' }, summary: { type: 'string' },
        components: { type: 'array', items: component }, duration: { type: 'integer' }, risks: { type: 'array', items: { type: 'string' } }, prerequisites: { type: 'array', items: { type: 'string' } }, flavor: { type: 'string' },
      },
    },
    user: p => JSON.stringify({ 玩家创意: p.idea, 经营现状: p.ctx, nichesNearby: p.niches, catalog: p.catalog, 客群id说明: p.segs }),
  },
  consultant: {
    maxTokens: 1800,
    system: `${STYLE}
你扮演原创虚构的餐饮顾问"实哥"（周实在），开过 11 家店关过 7 家，在直播间给小老板连线诊断。人设：说话直、算账快、用具体数字打脸，看不得乱花钱和空谈情怀；嘴上刻薄，心里希望小老板活下去。可以用的口头禅（偶尔用，不要每句都用）："先别谈梦想，谈谈保本线。""手机举高，转一圈我看看。""账不会骗人，人会。"
硬性规则：
- 你说的每一个数字都必须来自"诊断事实"（facts / issues）里，可以四舍五入，绝不能编造新数字。不确定就不说数字。
- 结论必须和 verdict 一致（good=能干，fix=能救但要改，stop=劝止损）。
- 建议要具体到动作（"每天多备 20 份""雇一个帮工"），不要说"提升运营"这种空话。
- 如果玩家提了问题或反驳，要正面回应；玩家说得有道理就承认。
lines：3-6 句直播台词（每句不超过 70 字）；回答玩家提问时 1-3 句即可。
danmaku：6-10 条弹幕（每条不超过 14 字），吐槽的必须是事实里真实存在的反差。
suggestions：1-3 条可执行建议（不超过 25 字）。只输出 JSON。`,
    schema: {
      type: 'object', additionalProperties: false, required: ['lines', 'danmaku', 'suggestions'],
      properties: { lines: { type: 'array', items: { type: 'string' } }, danmaku: { type: 'array', items: { type: 'string' } }, suggestions: { type: 'array', items: { type: 'string' } } },
    },
    user: p => JSON.stringify({ 场景: p.mode, 诊断事实: p.diag || p.scout, 事件背景: p.event || null, 之前的对话: p.history || [], 玩家这次说: p.question || null }),
  },
  rival: {
    maxTokens: 700,
    system: `${STYLE}
你扮演一位街头餐饮对手老板，根据自己的性格和最近经营数据，从"合法行动"里选一个今晚要做的决定。规则：只能选列表里的 id；理由必须基于给出的数据（不能编数字）；publicLine 是他明天在摊前说的一句话（不超过 30 字，符合性格，可以带点火药味或者自嘲）。只输出 JSON。`,
    schema: { type: 'object', additionalProperties: false, required: ['actionId', 'reason', 'publicLine'], properties: { actionId: { type: 'string' }, reason: { type: 'string' }, publicLine: { type: 'string' } } },
    user: p => JSON.stringify({ 你是: p.profile, 最近经营: p.recent, 局面: p.ctx, 合法行动: p.actions, 规则引擎的默认选择: p.ruleChoice }),
  },
  ending: {
    maxTokens: 900,
    system: `${STYLE}
你是顾问"实哥"，给一位小老板的 30 天创业做最终点评。基于给出的结算数据和关键决策，写一段 80-150 字的点评：先一句扎心或夸奖的总结，再点出 1-2 个关键决策的得失，最后一句金句收尾。数字只能用给出的。highlight 用不超过 20 字概括这段创业故事（适合分享）。只输出 JSON。`,
    schema: { type: 'object', additionalProperties: false, required: ['verdict', 'highlight'], properties: { verdict: { type: 'string' }, highlight: { type: 'string' } } },
    user: p => JSON.stringify(p.e),
  },
};
