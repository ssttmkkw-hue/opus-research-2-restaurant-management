// 《老板，不烧心！》服务端：静态文件 + AI 代理。API 密钥只存在于服务端环境变量。
// 启动：ANTHROPIC_API_KEY=... npm start   （不设密钥则只提供本地模拟模式）
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TASKS } from './prompts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', 'public');
const PORT = +(process.env.PORT || 8787);
const MODEL = process.env.AI_MODEL || 'claude-opus-5-5';
const EFFORT = process.env.AI_EFFORT || 'low';
const BUDGET = +(process.env.AI_BUDGET_PER_SESSION || 80); // 每局最多调用次数
const TIMEOUT_MS = +(process.env.AI_TIMEOUT_MS || 20000);
const LOG_FILE = path.resolve(__dirname, '..', 'ai-calls.log');

let client = null;
let aiError = null;
const hasKey = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
if (hasKey && process.env.AI_DISABLED !== '1') {
  try {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    client = new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  } catch (e) { aiError = 'SDK 加载失败：' + e.message; }
}

const sessions = new Map(); // sessionId -> {calls, latency}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

async function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function callClaude(taskName, payload) {
  const task = TASKS[taskName];
  if (!task) throw new Error('unknown task');
  const user = task.user(payload);
  const params = {
    model: MODEL,
    max_tokens: task.maxTokens || 2000,
    system: task.system,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: EFFORT, format: { type: 'json_schema', schema: task.schema } },
  };
  let msg;
  if (process.env.AI_FALLBACKS !== '0') {
    // 拒答时由服务端自动切换到备用模型（可用 AI_FALLBACKS=0 关闭）
    msg = await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } else {
    msg = await client.messages.create(params);
  }
  if (msg.stop_reason === 'refusal') throw new Error('model refusal');
  if (msg.stop_reason === 'max_tokens') throw new Error('output truncated');
  const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const data = JSON.parse(text);
  return { data, usage: msg.usage, model: msg.model };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/status') {
      return send(res, 200, { aiAvailable: !!client, model: client ? MODEL : null, effort: EFFORT, budget: BUDGET, reason: client ? null : (aiError || (hasKey ? 'AI 已禁用' : '服务端未配置 ANTHROPIC_API_KEY')) });
    }
    if (url.pathname === '/api/ai' && req.method === 'POST') {
      if (!client) return send(res, 503, { ok: false, error: 'AI 不可用' });
      const body = JSON.parse(await readBody(req));
      const sid = String(body.sessionId || 'anon').slice(0, 64);
      const st = sessions.get(sid) || { calls: 0, latency: 0 };
      sessions.set(sid, st);
      if (st.calls >= BUDGET) return send(res, 429, { ok: false, error: `本局 AI 调用预算（${BUDGET} 次）已用完，已切换本地模拟` });
      st.calls += 1;
      const t0 = Date.now();
      try {
        const out = await callClaude(body.task, body.payload || {});
        const ms = Date.now() - t0; st.latency += ms;
        fs.appendFile(LOG_FILE, JSON.stringify({ t: new Date().toISOString(), sid, task: body.task, ms, model: out.model, in: out.usage?.input_tokens, out: out.usage?.output_tokens }) + '\n', () => {});
        return send(res, 200, { ok: true, data: out.data, latencyMs: ms, calls: st.calls, budget: BUDGET, model: out.model });
      } catch (e) {
        const ms = Date.now() - t0;
        fs.appendFile(LOG_FILE, JSON.stringify({ t: new Date().toISOString(), sid, task: body.task, ms, error: String(e.message || e) }) + '\n', () => {});
        return send(res, 502, { ok: false, error: String(e.message || e).slice(0, 200), latencyMs: ms });
      }
    }
    // 静态文件
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    const file = path.resolve(ROOT, '.' + p);
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  } catch (e) {
    send(res, 500, { ok: false, error: 'server error' });
  }
});

server.listen(PORT, () => {
  console.log(`《老板，不烧心！》 http://localhost:${PORT}`);
  console.log(client ? `AI 模式可用：${MODEL}（effort=${EFFORT}，每局预算 ${BUDGET} 次）` : `AI 不可用（${aiError || '未配置 ANTHROPIC_API_KEY'}）——游戏将使用本地模拟模式`);
});
