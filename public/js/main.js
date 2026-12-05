// 入口：屏幕路由 + 事件委托
import { App, save, loadSave, clearSave } from './ui/store.js';
import { esc, toast, modalOpen } from './ui/util.js';
import * as G from './engine/game.js';
import { initAI, AI, useAI, setMode } from './ai/client.js';
import { renderScout, scoutAction, bindPano } from './ui/scout.js';
import { renderMorning, morningAction, renderBusiness, runBusinessAnim, afterBusiness, renderVisit, visitAction, renderEvening, eveningAction } from './ui/day.js';
import { renderEnding, endingAction } from './ui/ending.js';
import { openPanel, openLive } from './ui/panels.js';

const app = document.getElementById('app');

function renderTitle() {
  const saved = loadSave();
  const canContinue = saved?.S && saved.S.phase !== 'ending' && !saved.S.ending;
  return `<div class="title-screen">
    <div class="logo">老板，不烧心！<small>一万块、一辆三轮、三十天。<br>从路边摊开始的市井餐饮经营喜剧</small></div>
    <div class="stall-art">🛺🥟🧋🍢</div>
    ${canContinue ? `<button class="btn big" data-act="continue">继续：第 ${saved.S.day || 0} 天 · ${esc(saved.S.spot?.name || '选址中')}</button>` : ''}
    <button class="btn big ${canContinue ? 'ghost' : ''}" data-act="new">开一局新的</button>
    <details style="margin-top:14px;text-align:left"><summary class="muted small">指定种子（复盘 / 和朋友比同一条街）</summary><input class="seed" id="seed" maxlength="24" placeholder="留空 = 随机" value="${esc(App.ui.presetSeed || '')}"></details>
    <div class="card howto" style="margin:18px 0 0">
      <b>怎么玩</b>
      <ol style="padding-left:18px;margin:6px 0 0">
        <li>先在三条街<b>转一圈</b>：看人流、看同行、找线索，再决定卖什么。</li>
        <li>每天早上定价、选料、备货、选时段；营业结果由经营引擎算，<b>每一分钱都有账</b>。</li>
        <li>重点顾客会记住你说过的话。答应的事，引擎会真的执行——做不到就是失信。</li>
        <li>对手也在算账：降价、促销、挖人、谈判、关店。</li>
        <li>有点子就写下来，引擎会核算它的成本和效果。实在拿不准，连线<b>实哥</b>。</li>
      </ol>
    </div>
    <div class="ai-status">${AI.available ? `🤖 AI 已连接（${esc(AI.model)}）· 当前：${useAI() ? '真实 AI' : '本地模拟'} <a href="#" data-act="toggle-ai">切换</a>` : `🧩 本地模拟模式（${esc(AI.reason || 'AI 未配置')}）：顾客、顾问、对手台词由本地规则生成，玩法完整可玩。`}</div>
    <div class="muted small" style="margin-top:10px">原创虚构作品 · 人物、品牌与数据均为模拟</div>
  </div>`;
}

function newGame(seedIn) {
  const seed = (seedIn || '').trim() || Math.random().toString(36).slice(2, 8);
  App.S = G.createGame(seed);
  App.S.ai = { calls: 0, latencyMs: 0, fallbacks: 0, mode: useAI() ? 'ai' : 'local' };
  App.ui = { screen: 'scout' };
  save(); render(); window.scrollTo(0, 0);
}

function render() {
  const scr = App.ui.screen;
  if (!App.S && scr !== 'title') App.ui.screen = 'title';
  let html;
  switch (App.ui.screen) {
    case 'title': html = renderTitle(); break;
    case 'scout': html = renderScout(); break;
    case 'morning': html = renderMorning(); break;
    case 'business': html = renderBusiness(); break;
    case 'visit': html = renderVisit(); break;
    case 'evening': html = renderEvening(); break;
    case 'ending': html = renderEnding(); break;
    default: html = renderTitle();
  }
  app.innerHTML = html;
  app.dataset.screen = App.ui.screen;
  if (App.ui.screen === 'scout') bindPano();
  if (App.ui.screen === 'business') runBusinessAnim();
  if (App.ui.screen === 'title' && App.ui.autostart) { const s = App.ui.presetSeed; App.ui.autostart = false; newGame(s); }
}
App.render = render;

const MORNING = new Set(['price', 'quality', 'portion', 'slot', 'stock', 'stock-set', 'addon', 'leftover', 'ev-choice', 'ev-ack', 'rest', 'go']);
const SCOUT = new Set(['spot', 'time', 'cat', 'scout-diag', 'open-shop']);
const VISIT = new Set(['npc-opt', 'npc-free', 'npc-commit', 'npc-cancel', 'visit-done']);

app.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const act = el.dataset.act;
  if (act === 'poi') return; // 全景里的点击由 bindPano 处理
  e.preventDefault();
  try {
    if (act === 'new') return newGame(document.getElementById('seed')?.value);
    if (act === 'continue') return resume();
    if (act === 'toggle-ai') { setMode(useAI() ? 'local' : 'ai'); return render(); }
    if (act === 'menu') return openPanel('menu');
    if (act === 'panel') return openPanel(el.dataset.p);
    if (act === 'live') return openLive({ mode: 'live' });
    if (act === 'skip-anim') return afterBusiness();
    if (act === 'next-day') return eveningAction('next-day');
    if (['share', 'replay', 'new-game'].includes(act)) return endingAction(act);
    if (SCOUT.has(act)) return scoutAction(act, el);
    if (MORNING.has(act)) return morningAction(act, el);
    if (VISIT.has(act)) return visitAction(act, el);
    console.warn('unknown action', act);
  } catch (err) { console.error(err); toast('出错了：' + err.message); }
});

function resume() {
  const saved = loadSave();
  if (!saved?.S) return newGame();
  App.S = saved.S;
  App.ui = { screen: saved.ui?.screen || 'morning', scout: saved.ui?.scout };
  // 营业动画中断：直接看晚间账本；拜访中断：重新开始拜访
  if (App.ui.screen === 'business') App.ui.screen = App.S.today?.visitor && !App.S.today.visitDone ? 'visit' : 'evening';
  if (App.ui.screen === 'title') App.ui.screen = App.S.spot ? 'morning' : 'scout';
  render(); window.scrollTo(0, 0);
}

window.addEventListener('error', e => console.error('[global]', e.message));
(async function boot() {
  render();
  await initAI();
  if (App.ui.screen === 'title') render();
})();
// 调试钩子（测试用）
window.__game = { App, G, save, clearSave };
