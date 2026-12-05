// AI 管线集成测试：用本地假 API 验证 服务端请求构造 → 结构化输出解析 → 预算 → 日志 → 出错降级。
// 注意：这里验证的是"管线"，不是模型本身的表现。
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockAnthropic } from './mock-anthropic.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let mock, game, base;

async function startGame(env) {
  const port = 18000 + Math.floor(Math.random() * 2000);
  const p = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: { PATH: process.env.PATH, PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server start timeout')), 8000);
    p.stdout.on('data', d => { if (String(d).includes('http://localhost')) { clearTimeout(t); resolve(); } });
    p.stderr.on('data', d => process.stderr.write(d));
  });
  return { p, base: `http://127.0.0.1:${port}` };
}
const post = (b, body) => fetch(b + '/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());

before(async () => {
  mock = await startMockAnthropic();
  game = await startGame({ ANTHROPIC_API_KEY: 'test-not-a-real-key', ANTHROPIC_BASE_URL: `http://127.0.0.1:${mock.port}`, AI_BUDGET_PER_SESSION: '8' });
  base = game.base;
});
after(() => { game?.p.kill(); mock?.server.close(); });

test('status 报告 AI 可用，且不泄露密钥', async () => {
  const j = await fetch(base + '/api/status').then(r => r.json());
  assert.equal(j.aiAvailable, true);
  assert.ok(!JSON.stringify(j).includes('test-not-a-real-key'));
});

test('六个任务都能走通：请求带结构化输出 schema，回复被解析成 JSON', async () => {
  const cases = {
    npc_open: { npc: { name: '老张' }, memory: [], exp: { mood: 'ok', facts: ['售价 16 元'] }, req: { type: 'chat', text: '' } },
    npc_reply: { npc: { name: '老张' }, memory: [], req: { type: 'discount' }, options: [{ id: 'no', label: '不行' }], playerText: '你带五个工友来我就打九折', catalog: {}, price: 16, segs: {} },
    creative: { idea: '给健身房做鸡胸饭', ctx: {}, niches: [], catalog: {}, segs: {} },
    consultant: { mode: 'live', diag: { facts: { avgProfit: 120 } } },
    rival: { profile: {}, recent: [], ctx: {}, actions: [{ id: 'hold' }], ruleChoice: { id: 'hold' } },
    ending: { e: { 评级: 'B' } },
  };
  for (const [task, payload] of Object.entries(cases)) {
    const r = await post(base, { task, payload, sessionId: 'pipe-1' });
    assert.equal(r.ok, true, task + ' ' + r.error);
    assert.equal(typeof r.data, 'object');
  }
  const last = mock.requests.at(-1).body;
  assert.equal(last.model, 'claude-opus-5-5');
  assert.equal(last.output_config.format.type, 'json_schema');
  assert.equal(last.output_config.effort, 'low');
  assert.ok(mock.requests.every(q => q.headers['x-api-key'] === 'test-not-a-real-key' || q.headers.authorization === 'Bearer test-not-a-real-key'), '密钥只在服务端→API 这一跳出现');
});

test('每局调用预算用完后返回 429，前端据此降级本地模拟', async () => {
  let last;
  for (let i = 0; i < 10; i++) last = await post(base, { task: 'ending', payload: { e: {} }, sessionId: 'budget-1' });
  assert.equal(last.ok, false);
  assert.match(last.error, /预算/);
});

test('未知任务被拒绝', async () => {
  const r = await post(base, { task: 'hack', payload: {}, sessionId: 'x' });
  assert.equal(r.ok, false);
});

test('上游出错时返回错误（前端会标注"AI超时·本地兜底"）', async () => {
  const bad = await startMockAnthropic({ mode: 'error' });
  const g2 = await startGame({ ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: `http://127.0.0.1:${bad.port}`, AI_FALLBACKS: '0' });
  try {
    const r = await post(g2.base, { task: 'ending', payload: { e: {} }, sessionId: 'err' });
    assert.equal(r.ok, false);
  } finally { g2.p.kill(); bad.server.close(); }
});

test('没有密钥时：AI 不可用，/api/ai 返回 503', async () => {
  const g3 = await startGame({});
  try {
    const s = await fetch(g3.base + '/api/status').then(r => r.json());
    assert.equal(s.aiAvailable, false);
    const r = await fetch(g3.base + '/api/ai', { method: 'POST', body: '{}' });
    assert.equal(r.status, 503);
  } finally { g3.p.kill(); }
});
