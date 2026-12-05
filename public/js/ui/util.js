// 通用小工具
export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const yuan = (x, d = 0) => (x < 0 ? '-' : '') + '¥' + Math.abs(x).toLocaleString('zh-CN', { maximumFractionDigits: d, minimumFractionDigits: d });
export const sgn = (x, d = 0) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d);
export const r0 = Math.round;
let toastTimer = null;
export function toast(msg, ms = 2200) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
export function openModal(html, { onClose, dismissable = true } = {}) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-bg"><div class="sheet">${html}</div></div>`;
  const bg = root.firstElementChild;
  bg.addEventListener('click', e => { if (e.target === bg && dismissable) closeModal(); });
  root._onClose = onClose;
  return bg.firstElementChild;
}
export function closeModal() {
  const root = document.getElementById('modal-root');
  const cb = root._onClose; root._onClose = null;
  root.innerHTML = '';
  if (cb) cb();
}
export function modalOpen() { return !!document.getElementById('modal-root').firstElementChild; }
export function srcTag(src) {
  if (src === 'ai') return '<span class="src ai">AI</span>';
  if (src === 'local-fallback') return '<span class="src fb">AI超时·本地兜底</span>';
  return '<span class="src local">本地模拟</span>';
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
