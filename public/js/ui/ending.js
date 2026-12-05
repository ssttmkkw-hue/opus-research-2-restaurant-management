// 结局：成绩单 + 实哥点评 + 可分享的图片
import { App, save, clearSave } from './store.js';
import { esc, yuan, sgn, r0, toast, srcTag } from './util.js';
import { computeEnding, localVerdict } from '../engine/endings.js';
import { ask, Local } from '../ai/client.js';

export function renderEnding() {
  const S = App.S;
  if (!S.ending) {
    const reason = App.ui.endReason || S.endReason || (S.flags.soldBusiness ? 'sold' : S.cash < 0 ? 'broke' : 'complete');
    if (reason === 'quit') S.day = S.quitDay || S.day;
    S.endReason = reason;
    S.ending = computeEnding(S, reason);
    S.ending.verdict = null;
    S.phase = 'ending';
    save();
    fetchVerdict();
  }
  const e = S.ending;
  const reasonText = { complete: `${e.days} 天经营期满`, broke: '现金流断裂', quit: '主动止损', sold: '把生意卖了' }[e.reason] || '';
  return `
  <div class="report" id="report">
    <div class="report-head">
      <div class="muted small">老板，不烧心！· 创业成绩单</div>
      <div class="grade g-${e.grade}">${e.grade}</div>
      <div class="title-main">「${esc(e.main.name)}」</div>
      <div class="small">${esc(e.main.desc)}</div>
    </div>
    <div class="card tight">
      <div class="small muted">${esc(e.spot)} · ${e.catEmoji}${esc(e.cat)} · ${e.format === 'shop' ? '小门面' : '流动小摊'} · ${reasonText}</div>
      <div class="kpis" style="margin-top:6px">
        <div class="kpi"><b class="${e.gain >= 0 ? 'good' : 'bad'}">${sgn(e.gain)}</b><span>净资产变化</span></div>
        <div class="kpi"><b>${e.served}</b><span>卖出份数</span></div>
        <div class="kpi"><b>${e.regulars}</b><span>熟客</span></div>
      </div>
      <div class="kpis">
        <div class="kpi"><b>${yuan(e.revenue)}</b><span>总收入</span></div>
        <div class="kpi"><b class="${e.profit >= 0 ? 'good' : 'bad'}">${yuan(e.profit)}</b><span>经营利润</span></div>
        <div class="kpi"><b>${e.rep}</b><span>口碑</span></div>
      </div>
      <div class="small muted">起步 ¥10,000 → 结算净资产 ${yuan(e.nw)}（现金 ${yuan(e.cash)}${e.debt ? `，负债 ${yuan(e.debt)}` : ''}；设备按四成折价）</div>
    </div>
    ${e.titles.length > 1 ? `<div class="card tight"><b>其他称号</b>${e.titles.slice(1).map(t => `<div class="small" style="margin-top:4px">🏅 <b>${esc(t.name)}</b> <span class="muted">${esc(t.desc)}</span></div>`).join('')}</div>` : ''}
    <div class="card tight">
      <div class="row between"><b>🧔🏻‍♂️ 实哥点评</b>${e.verdict ? srcTag(e.verdictSrc) : ''}</div>
      <div style="margin-top:4px">${e.verdict ? esc(e.verdict) : '<span class="spinner"></span> 实哥在算账……'}</div>
      ${e.highlight ? `<div class="small muted" style="margin-top:4px">一句话：${esc(e.highlight)}</div>` : ''}
    </div>
    ${e.keyDecisions.length ? `<div class="card tight"><b>📜 这一个月</b>${e.keyDecisions.map(k => `<div class="small" style="margin-top:3px">第${k.day}天 · ${esc(k.text)}</div>`).join('')}</div>` : ''}
    ${(e.npcFans.length || e.npcHaters.length) ? `<div class="card tight small">${e.npcFans.length ? `❤️ 铁粉：${e.npcFans.map(esc).join('、')}` : ''}${e.npcHaters.length ? `<br>💢 拉黑你的：${e.npcHaters.map(esc).join('、')}` : ''}</div>` : ''}
    <div class="muted small center">种子 ${esc(e.seed)} · 同种子可复盘同一条街</div>
  </div>
  <div class="dock">
    <button class="btn ghost" data-act="share">📸 生成分享图</button>
    <button class="btn ghost" data-act="replay">同街再来</button>
    <button class="btn grow" data-act="new-game">新的一条街</button>
  </div>`;
}

async function fetchVerdict() {
  const S = App.S; const e = S.ending;
  const localText = localVerdict(e);
  const payload = { e: { 结束原因: e.reason, 评级: e.grade, 主称号: e.main.name, 称号说明: e.main.desc, 其他称号: e.titles.slice(1).map(t => t.name), 品类: e.cat, 地点: e.spot, 形态: e.format, 净资产变化: e.gain, 结算净资产: e.nw, 总收入: e.revenue, 经营利润: e.profit, 卖出份数: e.served, 熟客: e.regulars, 口碑: e.rep, 投资: e.invest, 装修: e.decor, 倒掉的货值: e.waste, 烧心投诉: e.heartburn, 倒闭对手: e.rivalsClosed, 铁粉: e.npcFans, 关键事件: e.keyDecisions.map(k => `第${k.day}天：${k.text}`) } };
  const r = await ask('ending', payload, () => Local.ending({ e, localText }), d => (d.verdict ? null : 'verdict'));
  if (App.S !== S) return;
  e.verdict = r.verdict; e.highlight = r.highlight || null; e.verdictSrc = r.source;
  save();
  if (App.ui.screen === 'ending') App.render();
}

export async function endingAction(act) {
  const S = App.S;
  if (act === 'share') return shareImage(S.ending);
  if (act === 'replay' || act === 'new-game') {
    const seed = act === 'replay' ? S.seed : null;
    clearSave(); App.S = null; App.ui = { screen: 'title', presetSeed: seed, autostart: true };
    App.render();
  }
}

// ——— 分享图（Canvas 绘制，本地生成，不上传） ———
function shareImage(e) {
  const W = 720, H = 1080, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#ffcf3a'); grad.addColorStop(1, '#ff7a3a');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fffaf0'; roundRect(g, 40, 120, W - 80, H - 200, 28); g.fill();
  g.textAlign = 'center'; g.fillStyle = '#3a1f00';
  g.font = 'bold 44px sans-serif'; g.fillText('老板，不烧心！', W / 2, 80);
  g.font = '26px sans-serif'; g.fillStyle = '#8a5a2b'; g.fillText(`${e.spot} · ${e.cat} · ${e.days}天创业`, W / 2, 180);
  g.font = 'bold 150px sans-serif'; g.fillStyle = { S: '#e0245e', A: '#ff7a00', B: '#2e9e5b', C: '#666', D: '#555' }[e.grade]; g.fillText(e.grade, W / 2, 340);
  g.fillStyle = '#3a1f00'; g.font = 'bold 48px sans-serif'; g.fillText(`「${e.main.name}」`, W / 2, 420);
  g.font = '24px sans-serif'; g.fillStyle = '#6b4a2b'; wrap(g, e.main.desc, W / 2, 465, W - 160, 34);
  const kp = [[sgn(e.gain), '净资产变化'], [String(e.served), '卖出份数'], [String(e.regulars), '熟客']];
  kp.forEach(([v, l], i) => { const x = 140 + i * 220; g.font = 'bold 40px sans-serif'; g.fillStyle = '#3a1f00'; g.fillText(v, x, 580); g.font = '22px sans-serif'; g.fillStyle = '#8a5a2b'; g.fillText(l, x, 615); });
  g.textAlign = 'left'; g.font = 'bold 26px sans-serif'; g.fillStyle = '#3a1f00'; g.fillText('实哥点评：', 80, 680);
  g.font = '24px sans-serif'; g.fillStyle = '#4a3420'; wrap(g, e.verdict || localVerdict(e), 80, 720, W - 160, 36, 'left', 6);
  if (e.titles.length > 1) { g.font = '22px sans-serif'; g.fillStyle = '#8a5a2b'; g.fillText('其他称号：' + e.titles.slice(1).map(t => t.name).join(' · '), 80, 950); }
  g.textAlign = 'center'; g.font = '20px sans-serif'; g.fillStyle = '#fff'; g.fillText(`种子 ${e.seed} · 原创虚构游戏，角色与数据均为模拟`, W / 2, H - 30);
  const url = c.toDataURL('image/png');
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-bg"><div class="sheet center"><div class="sheet-head"><h2>分享图</h2><button class="x" data-close>✕</button></div><img src="${url}" style="width:100%;border-radius:12px"><div class="muted small" style="margin:6px 0">手机上长按图片保存，发给朋友或朋友圈。</div><a class="btn" download="laoban-${e.seed}.png" href="${url}">下载图片</a></div></div>`;
  root.querySelector('[data-close]').onclick = () => { root.innerHTML = ''; };
  root.firstElementChild.onclick = ev => { if (ev.target === root.firstElementChild) root.innerHTML = ''; };
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function wrap(g, text, x, y, maxW, lh, align = 'center', maxLines = 3) {
  g.textAlign = align; let line = '', n = 0;
  for (const ch of String(text)) {
    if (g.measureText(line + ch).width > maxW) { g.fillText(line, x, y); y += lh; line = ch; if (++n >= maxLines - 1 && g.measureText(text).width > maxW * maxLines) { /* 继续但限制 */ } if (n >= maxLines) return; }
    else line += ch;
  }
  if (line) g.fillText(line, x, y);
}
