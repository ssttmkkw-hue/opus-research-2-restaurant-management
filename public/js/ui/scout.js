// 开局"转一圈"：可拖动的 360° 街景 + 时段切换 + 线索 + 选品类 + 实哥连线评估
import { App, save } from './store.js';
import { esc, yuan, r0, toast } from './util.js';
import { POI, NICHES, siteClue } from '../engine/locations.js';
import { CATEGORIES, SEGMENTS, SLOTS } from '../engine/data.js';
import * as G from '../engine/game.js';
import { scoutDiagnosis } from '../engine/consultant.js';
import { openLive } from './panels.js';

const DIRS = ['N', 'E', 'S', 'W'];
const DIR_NAME = { N: '北', E: '东', S: '南', W: '西' };
const SKY = { morning: 'linear-gradient(#ffd59a,#bfe0f2)', lunch: 'linear-gradient(#69b7ec,#cfe9f7)', afternoon: 'linear-gradient(#8cc4ea,#e3f1f8)', dinner: 'linear-gradient(#f08a4b,#f8cf98)', night: 'linear-gradient(#141a3a,#3a3d6a)' };
const PANEL_W = 360;

export function scoutState() {
  App.ui.scout = App.ui.scout || { spot: 0, time: 'lunch', cat: null, seen: {}, diag: {}, offset: 0 };
  return App.ui.scout;
}

export function renderScout() {
  const S = App.S, sc = scoutState();
  const spot = S.candidates[sc.spot];
  const crowd = crowdNow(spot, sc.time);
  const seenClues = Object.entries(sc.seen).filter(([k]) => k.startsWith(sc.spot + ':')).map(([, v]) => v);
  const diagLeft = 2 - S.diagnoses;
  return `
  <div class="topbar"><span class="day">开张前 · 转一圈</span><span class="stat cash">💰 ${yuan(S.cash)}</span><button class="menu" data-act="menu">☰</button></div>
  <div class="spot-tabs">${S.candidates.map((c, i) => `<button class="spot-tab ${i === sc.spot ? 'on' : ''}" data-act="spot" data-i="${i}"><b>${esc(c.name)}</b><span>摊位费 ${c.stallFee}/天</span></button>`).join('')}</div>
  <div class="card tight"><div class="muted">${esc(spot.desc)}。拖动下面的街景转一圈，点建筑看线索，切换时段看人流。</div></div>
  <div class="pano-wrap">
    <div class="pano" id="pano"><div class="pano-strip" id="pano-strip">${panoPanels(spot, sc)}</div></div>
    <div class="pano-ui"><span>⟵ 拖动转一圈 ⟶</span><span class="compass" id="compass">面向 北</span></div>
    <div class="timebar">${SLOTS.map(t => `<button class="${t.id === sc.time ? 'on' : ''}" data-act="time" data-t="${t.id}">${t.icon}${t.name}</button>`).join('')}</div>
  </div>
  <div class="card">
    <h3>此刻路过的人（${SLOTS.find(t => t.id === sc.time).time}，估算）</h3>
    <div class="crowd">${crowd.length ? crowd.map(c => `<span>${c.emoji}${c.name} 约${c.n}</span>`).join('') : '<span class="muted">冷冷清清，没什么人</span>'}</div>
    <div class="muted small" style="margin-top:4px">路过≠会买：赶路的人不爱排队，钱少的人嫌贵，品类不对胃口的人看都不看。</div>
  </div>
  <div class="card">
    <h3>🔍 观察笔记 <span class="muted small">${seenClues.length} 条</span></h3>
    ${seenClues.length ? seenClues.map(c => `<div class="clue">${esc(c)}</div>`).join('') : '<div class="muted">还没有线索——点街景里带 👆 的建筑看看。</div>'}
  </div>
  <div class="card">
    <h3>附近的同行</h3>
    ${spot.rivals.map(r => `<div class="news">${r.emoji} <b>${esc(r.name)}</b> · ${CATEGORIES[r.cat].emoji}${CATEGORIES[r.cat].name} <b>${r.price} 元</b> <span class="tag">${esc(r.title)}</span><div class="muted small">"${esc(r.motto)}"</div></div>`).join('')}
  </div>
  <div class="section-title">卖什么？</div>
  <div class="cat-grid" style="margin:0 12px">${Object.values(CATEGORIES).map(c => `
    <button class="cat ${sc.cat === c.id ? 'on' : ''}" data-act="cat" data-c="${c.id}">
      <div class="row"><span class="em">${c.emoji}</span><div><b>${c.name}</b><div class="muted small">参考价 ${c.ref} · 设备 ${c.equip}</div></div></div>
      <div class="tr">${c.traits.join(' · ')}</div>
    </button>`).join('')}</div>
  ${sc.cat ? `<div class="card"><b>${CATEGORIES[sc.cat].emoji} ${CATEGORIES[sc.cat].name}</b>：${esc(CATEGORIES[sc.cat].blurb)}</div>` : ''}
  <div class="dock">
    <button class="btn yellow" data-act="scout-diag" ${!sc.cat || diagLeft <= 0 ? 'disabled' : ''}>📺 连线实哥（剩 ${diagLeft} 次）</button>
    <button class="btn grow" data-act="open-shop" ${!sc.cat ? 'disabled' : ''}>就这儿，开张！</button>
  </div>`;
}

function crowdNow(spot, t) {
  const p = spot.passers[t] || {};
  return Object.entries(p).filter(([, n]) => n >= 8).sort((a, b) => b[1] - a[1]).map(([g, n]) => ({ emoji: SEGMENTS[g].emoji, name: SEGMENTS[g].name, n: Math.max(10, Math.round(n / 10) * 10) }));
}

function rivalDirs(spot) {
  // 对手分布在各个方向
  return spot.rivals.map((r, i) => DIRS[(i * 2 + 1) % 4]);
}

function panoPanels(spot, sc) {
  const rd = rivalDirs(spot);
  const one = DIRS.map(d => {
    const pois = spot.pois.filter(p => p.dir === d);
    let x = 20;
    const blds = pois.map((p, i) => {
      const P = POI[p.id];
      const w = 120 - (pois.length - 1) * 15, h = 70 + ((p.id.length * 13) % 50) + p.scale * 20;
      const key = `${sc.spot}:${p.dir}:${p.id}`;
      const html = `<div class="bldg tap ${Object.keys(sc.seen).some(k => k.startsWith(key + ':')) ? 'seen' : ''}" data-act="poi" data-key="${key}" data-poi="${p.id}" style="left:${x}px;width:${w}px;height:${h}px;background:${P.color}"><span class="em">${P.emoji}</span>${P.name}<div class="win"></div></div>`;
      x += w + 30;
      return html;
    }).join('');
    const rivals = spot.rivals.map((r, i) => rd[i] === d ? `<div class="rstall" style="left:${200 + (i % 2) * 70}px">${CATEGORIES[r.cat].emoji}${esc(r.name)}<br><b>${r.price}元</b></div>` : '').join('');
    const walkers = walkersFor(spot, pois, sc.time);
    return `<div class="pano-panel"><div class="sky" style="background:${SKY[sc.time]}"></div><div class="ground"></div><span class="dir-label">${DIR_NAME[d]}</span>${blds}${rivals}${walkers}</div>`;
  }).join('');
  return one + one + one;
}

function walkersFor(spot, pois, t) {
  let out = '';
  let k = 0;
  for (const p of pois) {
    const pop = POI[p.id].pop[t] || {};
    for (const [g, n] of Object.entries(pop)) {
      const cnt = Math.min(7, Math.round(n * p.scale / 28));
      for (let i = 0; i < cnt; i++) {
        k++;
        const fast = g === 'commuter';
        const dur = fast ? 2.5 + (k % 3) * 0.4 : 7 + (k % 5) * 1.5;
        const left = (k * 47) % 330;
        const dx = (k % 2 ? 1 : -1) * (fast ? 260 : 120);
        out += `<span class="walker" style="left:${left}px;bottom:${4 + (k % 4) * 5}%;--dx:${dx}px;animation-duration:${dur}s;animation-direction:${k % 3 ? 'alternate' : 'alternate-reverse'};animation-iteration-count:infinite">${SEGMENTS[g].emoji}</span>`;
      }
    }
  }
  return out;
}

export function bindPano() {
  const pano = document.getElementById('pano'); const strip = document.getElementById('pano-strip');
  if (!pano || !strip) return;
  const sc = scoutState();
  const total = PANEL_W * 4;
  const W = pano.clientWidth;
  // 默认居中在中间那份拷贝
  let off = sc.offset || 0;
  const apply = () => {
    off = ((off % total) + total) % total;
    strip.style.transform = `translateX(${-(off + total) + W / 2 - PANEL_W / 2}px)`;
    const idx = Math.round(off / PANEL_W) % 4;
    document.getElementById('compass').textContent = '面向 ' + DIR_NAME[DIRS[idx]];
    sc.offset = off;
  };
  apply();
  let dragging = false, sx = 0, so = 0, moved = 0;
  pano.addEventListener('pointerdown', e => { dragging = true; sx = e.clientX; so = off; moved = 0; pano.setPointerCapture?.(e.pointerId); });
  pano.addEventListener('pointermove', e => { if (!dragging) return; const dx = e.clientX - sx; moved = Math.max(moved, Math.abs(dx)); off = so - dx; apply(); });
  const end = e => {
    if (!dragging) return; dragging = false;
    if (moved < 6) { // 视为点击
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-act="poi"]');
      if (el) showClue(el.dataset.key, el.dataset.poi);
    }
  };
  pano.addEventListener('pointerup', end); pano.addEventListener('pointercancel', () => { dragging = false; });
}

function showClue(key, poiId) {
  const S = App.S, sc = scoutState();
  const spot = S.candidates[sc.spot];
  const P = POI[poiId];
  const ti = SLOTS.findIndex(t => t.id === sc.time);
  let clue = `${P.emoji}${P.name}：${P.clues[ti % P.clues.length]}`;
  if (poiId === 'site' && spot.siteEndDay && ti % 2 === 0) clue = `${P.emoji}${P.name}：${siteClue(spot)}`;
  sc.seen[`${key}:${sc.time}`] = clue; // 同一建筑不同时段线索不同
  toast(clue, 3200);
  save(); App.render();
}

export async function scoutAction(act, el) {
  const S = App.S, sc = scoutState();
  switch (act) {
    case 'spot': sc.spot = +el.dataset.i; sc.offset = 0; break;
    case 'time': sc.time = el.dataset.t; break;
    case 'cat': sc.cat = el.dataset.c; break;
    case 'scout-diag': {
      if (S.diagnoses >= 2) return toast('实哥说：连线两次够了，剩下的靠你自己判断。');
      S.diagnoses += 1;
      const d = scoutDiagnosis(S, sc.spot, sc.cat);
      sc.diag[`${sc.spot}:${sc.cat}`] = d;
      save();
      openLive({ mode: 'scout', scout: d });
      return;
    }
    case 'open-shop': {
      const C = CATEGORIES[sc.cat];
      if (!confirm(`在「${S.candidates[sc.spot].name}」开${C.name}？\n设备 ${C.equip} 元，开张后不能换地方（可以换品类，但设备得重买）。`)) return;
      G.setupBusiness(S, sc.spot, sc.cat);
      S.clues = Object.entries(sc.seen).filter(([k]) => k.startsWith(sc.spot + ':')).map(([, v]) => v);
      App.ui.screen = 'morning';
      save(); App.render(); window.scrollTo(0, 0);
      return;
    }
  }
  save(); App.render();
}
