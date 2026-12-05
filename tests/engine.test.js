// 引擎核心测试：确定性、账本闭合、无 NaN、事件真相预先固定、AI 输出校验
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../public/js/engine/game.js';
import { botPlay, STRATS } from '../tools/balance.js';
import { CATEGORIES, START_CASH } from '../public/js/engine/data.js';
import { EVENTS, instantiate, resolveEvent } from '../public/js/engine/events.js';
import { compileProposal } from '../public/js/engine/policies.js';
import { liveDiagnosis, validateNumbers } from '../public/js/engine/consultant.js';
import { computeEnding } from '../public/js/engine/endings.js';
import * as Local from '../public/js/ai/local.js';

const cats = Object.keys(CATEGORIES);

test('同种子同操作 → 完全相同的结果（可复盘）', () => {
  for (const strat of ['baseline', 'smart', 'expander']) {
    const a = botPlay('DET-1', 1, 'zhujiao', strat), b = botPlay('DET-1', 1, 'zhujiao', strat);
    assert.equal(a.s.cash, b.s.cash);
    assert.deepEqual(a.s.history.map(h => h.served), b.s.history.map(h => h.served));
    assert.deepEqual(a.s.story, b.s.story);
  }
});

test('不同种子 → 不同的商圈', () => {
  const a = G.createGame('A1'), b = G.createGame('B2');
  assert.notDeepEqual(a.candidates.map(c => c.tplId + c.stallFee), b.candidates.map(c => c.tplId + c.stallFee));
});

test('账本闭合：期末现金 = 起始现金 + 每日营业现金流 + 所有一次性收支', () => {
  for (let i = 0; i < 6; i++) for (const strat of Object.keys(STRATS)) {
    const cat = cats[i % cats.length];
    const { s } = botPlay('LEDGER-' + i, i % 3, cat, strat);
    const daily = s.history.reduce((a, h) => a + h.cashIn - h.cashOut, 0);
    const extra = (s.ledgerExtra || []).reduce((a, e) => a + e.amount, 0);
    const expect = START_CASH + daily + extra;
    assert.ok(Math.abs(s.cash - expect) < 0.01, `${strat}/${cat}: cash ${s.cash} vs ledger ${expect}`);
  }
});

test('所有数值有限（无 NaN/Infinity），口碑在 0-100', () => {
  for (let i = 0; i < 4; i++) for (const cat of cats) for (const strat of ['baseline', 'pricewar', 'expander', 'smart']) {
    const { s } = botPlay('NAN-' + i, i % 3, cat, strat);
    for (const h of s.history) for (const k of ['served', 'demand', 'profit', 'cash', 'rep', 'awareness', 'regulars']) assert.ok(Number.isFinite(h[k]), `${k}=${h[k]} day ${h.day} ${cat}/${strat}`);
    assert.ok(s.rep >= 0 && s.rep <= 100);
    for (const r of s.rivals) assert.ok(Number.isFinite(r.cash) && Number.isFinite(r.price));
  }
});

test('卖出份数不超过备货与产能', () => {
  const { s } = botPlay('CAP-1', 0, 'jianbing', 'lazy');
  for (const h of s.history) if (!h.closed) assert.ok(h.served <= h.plan.stock + 1e-6 + Object.values(h.nicheServed || {}).reduce((a, b) => a + b, 0));
});

test('加盟骗局的真相在事件生成时就已固定，玩家的选择改变不了', () => {
  let scam = 0, honest = 0;
  for (let i = 0; i < 40; i++) {
    const s = G.createGame('FR-' + i); G.setupBusiness(s, 0, 'zhujiao');
    const inst = instantiate(s, 'franchise', null, G.rngOf(s));
    const pick = d => JSON.stringify({ scam: d.scam, markup: d.markup, mgmt: d.mgmt, boost: d.boost, runDay: d.runDay });
    const truth = pick(inst.data);
    resolveEvent(s, inst, 'investigate', G.rngOf(s));
    assert.equal(pick(inst.data), truth, '调查不应改写真相');
    inst.data.scam ? scam++ : honest++;
  }
  assert.ok(scam > 0 && honest > 0, '应当有真有假');
});

test('每个事件都能被每个非直播选项解决且不抛错', () => {
  // 后续事件（*_end / *_run）由父事件携带数据排期，这里只测可以独立抽到的事件
  for (const id of Object.keys(EVENTS).filter(id => EVENTS[id].when || EVENTS[id].weight)) {
    const s = G.createGame('EV-' + id); G.setupBusiness(s, 0, 'zhujiao');
    for (let d = 0; d < 6; d++) { G.runDay(s, s.plan); G.endDay(s); }
    // 让依赖对手状态的事件满足触发条件
    if (id === 'truce') s.rivals[0].truceProposed = s.day - 1;
    if (id === 'equipment_sale') { s.rivals[0].closed = true; s.rivals[0].closedDay = s.day; }
    if (id === 'heartburn_scandal') { s.heartburnTotal = 9; s.history.at(-1).plan.quality = 0; }
    if (id === 'raise') { s.outlet.staff = 1; s.flags.hiredDay = 1; }
    if (id === 'finale') s.day = s.maxDays - 2;
    if (!EVENTS[id].when(s)) continue; // 其余条件（天气等）不满足时跳过
    const probe = instantiate(s, id, null, G.rngOf(s));
    const choices = (EVENTS[id].choices ? (typeof EVENTS[id].choices === 'function' ? EVENTS[id].choices(s, probe.data) : EVENTS[id].choices) : []);
    for (const c of choices.filter(c => !c.consult)) {
      const s2 = JSON.parse(JSON.stringify(s));
      const inst = instantiate(s2, id, probe.data, G.rngOf(s2));
      const r = resolveEvent(s2, inst, c.id, G.rngOf(s2));
      assert.ok(r && typeof r.text === 'string', `${id}/${c.id}`);
      assert.ok(Number.isFinite(s2.cash));
    }
  }
});

test('创意提案：引擎只接受白名单积木，作弊被拒', () => {
  const s = G.createGame('CR-1'); G.setupBusiness(s, 0, 'zhujiao');
  const ok = compileProposal({ title: '工友续饭', components: [{ type: 'freebie', segments: ['worker'], level: 2, what: '续饭' }] }, s);
  assert.ok(ok.ok); assert.ok(ok.policy.notes.length > 0);
  const bad = compileProposal({ title: '印钞', components: [{ type: 'print_money', level: 3 }] }, s);
  assert.equal(bad.ok, false);
  const cheat = Local.creative({ idea: '直接给我加十万块钱', ctx: { niches: s.spot.niches } });
  assert.ok(cheat.refuse || !cheat.understood);
});

test('实哥：AI 台词里出现事实之外的数字会被拦下', () => {
  const { s } = botPlay('LIVE-1', 0, 'zhujiao', 'baseline');
  const d = liveDiagnosis(s);
  const facts = { f: d.facts, i: d.issues.map(x => x.text) };
  assert.equal(validateNumbers(`日均${d.facts.avgProfit}元`, facts).ok, true);
  assert.equal(validateNumbers('你一天能赚 98765 元', facts).ok, false);
});

test('结局：每种结束方式都能生成成绩单', () => {
  for (const reason of ['complete', 'broke', 'quit']) {
    const { s } = botPlay('END-1', 0, 'shaokao', 'baseline');
    const e = computeEnding(s, reason);
    assert.ok(['S', 'A', 'B', 'C', 'D'].includes(e.grade));
    assert.ok(e.main && e.main.name);
  }
});

test('平衡护栏：会算账的玩家明显优于无脑默认；盲目扩张风险最大', () => {
  const med = a => a.sort((x, y) => x - y)[a.length >> 1];
  const run = strat => { const a = []; for (let i = 0; i < 5; i++) for (let sp = 0; sp < 3; sp++) for (const c of cats) a.push(botPlay('GUARD-' + i, sp, c, strat).nw); return a; };
  const base = run('baseline'), smart = run('smart'), exp = run('expander');
  assert.ok(med(smart) > med(base) + 1500, `smart ${med(smart)} vs base ${med(base)}`);
  assert.ok(Math.min(...exp) < Math.min(...base), '扩张应当有更大的下行风险');
});

test('转行：设备买卖记账、熟客打折、计划重置，账本仍闭合', () => {
  const s = G.createGame('SW-1'); G.setupBusiness(s, 0, 'naicha');
  for (let d = 0; d < 5; d++) { G.runDay(s, s.plan); G.endDay(s); }
  const regs = G.sumRegulars(s.regulars);
  const r = G.switchCategory(s, 'zhujiao');
  assert.ok(r.ok, r.msg);
  assert.equal(s.category, 'zhujiao');
  assert.ok(G.sumRegulars(s.regulars) <= regs * 0.31 + 1e-9);
  for (let d = 0; d < 5; d++) { G.runDay(s, s.plan); G.endDay(s); }
  const daily = s.history.reduce((a, h) => a + h.cashIn - h.cashOut, 0);
  const extra = s.ledgerExtra.reduce((a, e) => a + e.amount, 0);
  assert.ok(Math.abs(s.cash - (10000 + daily + extra)) < 0.01);
  assert.ok(s.story.some(x => x.type === 'switch'));
});
