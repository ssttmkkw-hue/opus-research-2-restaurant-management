// 全局状态容器 + 存档
export const App = { S: null, ui: { screen: 'title' }, render: () => {} };
const KEY = 'bsx-save-v3';
export function save() {
  if (!App.S) return;
  try { localStorage.setItem(KEY, JSON.stringify({ S: App.S, ui: { screen: App.ui.screen, scout: App.ui.scout } , t: Date.now() })); } catch (e) { console.warn('save failed', e); }
}
export function loadSave() {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
export function clearSave() { localStorage.removeItem(KEY); }
