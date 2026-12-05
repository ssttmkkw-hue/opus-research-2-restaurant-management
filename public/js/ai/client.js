// AI 客户端：真实 AI（经服务端代理）与本地模拟统一接口；超时/失败自动降级并标注。
import * as Local from './local.js';
import { App } from '../ui/store.js';

export const AI = { available: false, model: null, reason: '', mode: localStorage.getItem('bsx-ai-mode') || 'ai', sessionId: Math.random().toString(36).slice(2), budget: 0 };

export async function initAI() {
  try {
    const r = await fetch('/api/status', { cache: 'no-store' });
    const j = await r.json();
    AI.available = !!j.aiAvailable; AI.model = j.model; AI.reason = j.reason || ''; AI.budget = j.budget || 0;
  } catch { AI.available = false; AI.reason = '无法连接服务端（可能是静态部署）'; }
  return AI;
}
export function setMode(m) { AI.mode = m; localStorage.setItem('bsx-ai-mode', m); }
export const useAI = () => AI.available && AI.mode === 'ai';

function stat(k, v = 1) { const s = App.S?.ai; if (s) s[k] = (s[k] || 0) + v; }

// task: 服务端任务名；payload：发给模型的数据；localFn：本地模拟实现；validate：校验函数（返回 null 或错误）
export async function ask(task, payload, localFn, validate = null) {
  if (!useAI()) return { ...localFn(), source: 'local' };
  const t0 = performance.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ task, payload, sessionId: App.S?.seed + '-' + AI.sessionId }), signal: ctrl.signal });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'AI error');
    const err = validate ? validate(j.data) : null;
    if (err) throw new Error('校验未通过：' + err);
    stat('calls'); stat('latencyMs', performance.now() - t0);
    return { ...j.data, source: 'ai', ms: Math.round(performance.now() - t0) };
  } catch (e) {
    stat('fallbacks');
    console.warn('AI fallback', task, e.message);
    return { ...localFn(), source: 'local-fallback', fallbackReason: e.name === 'AbortError' ? '超时' : e.message };
  } finally { clearTimeout(timer); }
}
export { Local };
