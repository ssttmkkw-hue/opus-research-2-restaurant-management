// 每日循环：备战（事件+计划）→ 营业动画 → 重点顾客 → 收摊算账
import { App, save } from './store.js';
import { esc, yuan, sgn, r0, toast, sleep, srcTag, openModal, closeModal } from './util.js';
import * as G from '../engine/game.js';
import { CATEGORIES, SEGMENTS, SLOTS, SLOT_IDS, QUALITY, PORTION, FORMATS } from '../engine/data.js';
import { eventView, resolveEvent } from '../engine/events.js';
import { NPCS, visitExperience, npcRequest, requestOptions, applyResponse } from '../engine/npcs.js';
import { compileProposal, COMPONENTS } from '../engine/policies.js';
import { lostReasons } from '../engine/text.js';
import { ask, Local, useAI } from '../ai/client.js';
import { openLive, openPanel } from './panels.js';

const WNAME = w => G.WEATHER[w];

export function topbar() {
  const S = App.S;
  const regs = r0(G.sumRegulars(S.regulars));
  const stamina = Math.max(0, 12 - S.fatigue);
  return `<div class="topbar">
    <span class="day">第${S.day}天<small>/${S.maxDays}</small></span><span class="stat">${G.DOW_NAMES[G.dayOfWeek(S.day)]}${WNAME(S.today?.weather || 'sunny').icon}</span>
    <span class="stat cash">💰 ${yuan(S.cash)}</span>
    <span class="stat">⭐${r0(S.rep)}</span><span class="stat">👥${regs}</span><span class="stat" title="体力">${stamina <= 3 ? '🥵' : '💪'}${r0(stamina)}</span>
    <button class="menu" data-act="menu">☰</button>
  </div>`;
}

function draft() {
  const S = App.S;
  if (!App.ui.plan || App.ui.planDay !== S.day) {
    App.ui.plan = { ...S.plan, slots: { ...S.plan.slots } };
    App.ui.planDay = S.day;
    const last = lastOpen(S);
    if (last) App.ui.plan.stock = stockSuggest(last);
    else { const f = G.forecast(S, { ...App.ui.plan, stock: 9999 }); App.ui.plan.stock = Math.max(20, Math.round(f.res.served * 1.15 / 5) * 5); App.ui.firstHint = r0(f.res.served); }
  }
  // 错峰协议锁定
  for (const r of S.rivals) if (r.truce && !r.closed) App.ui.plan.slots[r.truce.playerGivesUp] = false;
  return App.ui.plan;
}

const lastOpen = S => S.history.slice().reverse().find(h => !h.closed);
const ordersToday = S => (S.orders || []).filter(o => o.startDay <= S.day && o.endDay >= S.day && !o.cancelled);
const orderServed = h => Object.entries(h.nicheServed || {}).filter(([k]) => k.startsWith('order:')).reduce((a, [, v]) => a + v, 0);
// 建议备货 = 上次散客需求 ×1.05 + 今天的团餐
const stockSuggest = (h, S = App.S) => Math.max(10, r0((h.served + h.lostSoldOut - orderServed(h)) * 1.05 + ordersToday(S).reduce((a, o) => a + o.count, 0)));
// ——— 备战 ———
export function renderMorning() {
  const S = App.S;
  const C = CATEGORIES[S.category];
  const p = draft();
  const ev = S.today.event && !S.today.eventDone ? eventView(S, S.today.event) : null;
  const evRes = S.today.eventResult && !App.ui.evAck ? S.today.eventResult : null;
  const uc = G.unitCost(S, p);
  const margin = p.price - uc;
  const be = G.breakEvenInfo(S, p);
  const fresh = Math.max(0, p.stock - S.inventory.units);
  const purchase = fresh * uc;
  const last = S.history.at(-1);
  const locked = new Set(S.rivals.filter(r => r.truce && !r.closed).map(r => r.truce.playerGivesUp));
  const blocking = !!ev;
  const W = WNAME(S.today.weather), WF = WNAME(S.weatherForecast);
  const pol = G.activePolicies(S);
  return `${topbar()}
  ${ev ? eventCard(ev) : ''}
  ${evRes ? `<div class="card"><div class="result ${evRes.tone || ''}">${esc(evRes.text)}</div><button class="btn small ghost" style="margin-top:8px" data-act="ev-ack">知道了</button></div>` : ''}
  ${S.today.notes.length ? `<div class="card tight">${S.today.notes.map(n => `<div>${esc(n)}</div>`).join('')}</div>` : ''}
  <div class="card tight">
    <div class="row between"><span>今天 ${W.icon} ${W.name} · ${G.DOW_NAMES[G.dayOfWeek(S.day)]}${G.dayOfWeek(S.day) >= 5 ? '（周末：上班族少、街坊和夜猫子多）' : ''}</span><span class="muted small">明天 ${WF.icon}${WF.name}</span></div>
    ${last ? `<div class="muted small" style="margin-top:4px">昨天：来了 ${r0(last.demand)} 人，卖出 ${r0(last.served)} 份${last.lostSoldOut > 1 ? `（卖断货跑了 ${r0(last.lostSoldOut)}）` : ''}${last.lostQueue > 1 ? `（排队跑了 ${r0(last.lostQueue)}）` : ''}，利润 <b class="${last.profit >= 0 ? 'good' : 'bad'}">${yuan(last.profit)}</b></div>` : `<div class="muted small" style="margin-top:4px">开张第一天！附近的人还不认识你（知名度 ${r0(S.awareness * 100)}%）。</div>`}
  </div>
  <div class="card ${blocking ? 'hidden' : ''}">
    <div class="ctrl">
      <div class="row between"><span class="lbl">💴 售价<small>参考价 ${C.ref} 元</small></span>
        <div class="stepper"><button data-act="price" data-d="-1">−</button><div class="val">${p.price}<small>元</small></div><button data-act="price" data-d="1">+</button></div></div>
      <div class="muted small">每份料本 ${uc.toFixed(1)} 元 → 毛利 <b class="${margin > 0 ? 'good' : 'bad'}">${margin.toFixed(1)}</b> 元（${r0(be.grossPct * 100)}%）· 保本线 <b>${be.units === Infinity ? '∞' : be.units}</b> 份/天</div>
    </div>
    <div class="ctrl"><div class="lbl">🥩 食材</div>
      <div class="seg">${QUALITY.map(q => `<button class="${p.quality === q.id ? 'on' : ''}" data-act="quality" data-v="${q.id}">${q.name}<small>${(C.cost * q.costMult * PORTION[p.portion].costMult * S.mods.supplierMult).toFixed(1)}元/份</small></button>`).join('')}</div>
      <div class="muted small" style="margin-top:3px">${esc(QUALITY[p.quality].desc)}</div></div>
    <div class="ctrl"><div class="lbl">🍚 份量<small>${C.portionMatters >= 0.9 ? '这个品类饭量很重要' : ''}</small></div>
      <div class="seg">${PORTION.map(q => `<button class="${p.portion === q.id ? 'on' : ''}" data-act="portion" data-v="${q.id}">${q.name}<small>料×${q.costMult}</small></button>`).join('')}</div></div>
    <div class="ctrl"><div class="lbl">⏰ 营业时段<small>开得越多越累，冷门时段白耗煤气</small></div>
      <div class="chips">${SLOTS.map(t => {
        const lk = locked.has(t.id);
        const ys = last?.slots?.[t.id]; const fit = C.slotFit[t.id];
        return `<button class="chip ${p.slots[t.id] ? 'on' : ''} ${lk ? 'lock' : ''}" data-act="slot" data-t="${t.id}" ${lk ? 'disabled' : ''}>${t.icon}${t.name}${lk ? '🔒' : ''}${ys ? ` · ${r0(ys.served)}` : fit < 0.3 ? ' · 冷' : ''}</button>`;
      }).join('')}</div>
      <div class="muted small" style="margin-top:3px">预计今天劳累 ${hoursOf(S, p)} 小时${p.slots.night ? '（熬夜按 1.4 倍算）' : ''} · 体力 ${r0(Math.max(0, 12 - S.fatigue))}/12${S.fatigue >= 8 ? ' <b class="bad">快累垮了！歇一天或雇个帮工</b>' : ''}</div></div>
    <div class="ctrl">
      <div class="row between"><span class="lbl">📦 备货<small>库存 ${r0(S.inventory.units)} 份${S.inventory.units && C.premade ? '（隔夜货，口感差）' : ''}</small></span>
        <div class="stepper"><button data-act="stock" data-d="-10">−</button><div class="val">${p.stock}<small>份</small></div><button data-act="stock" data-d="10">+</button></div></div>
      <div class="row wrap" style="margin-top:4px;gap:6px">
        ${lastOpen(S) ? `<button class="chip" data-act="stock-set" data-v="${stockSuggest(lastOpen(S))}">按${lastOpen(S) === last ? '昨天' : `第${lastOpen(S).day}天`}来客 ${r0(lastOpen(S).served + lastOpen(S).lostSoldOut)}</button>` : ''}
        ${App.ui.firstHint && !last ? `<span class="muted small">实哥粗估头一天能卖 ${App.ui.firstHint} 份上下（±30%）</span>` : ''}
        <button class="chip" data-act="stock" data-d="-50">−50</button><button class="chip" data-act="stock" data-d="50">+50</button>
      </div>
      ${ordersToday(S).length ? `<div class="small" style="margin-top:4px">📦 今天有团餐 <b>${ordersToday(S).map(o => `${o.count} 份（${SLOTS.find(t => t.id === o.slot).name}）`).join('、')}</b>，会先从备货里留出来${ordersToday(S).some(o => !p.slots[o.slot]) ? ' <b class="bad">⚠️ 那个时段你没开门！</b>' : ''}</div>` : ''}
      <div class="muted small">今早进货 ${fresh} 份，花 <b>${yuan(purchase)}</b>${purchase > S.cash ? ' <b class="bad">现金不够！</b>' : ''}</div>
    </div>
    <div class="ctrl row between"><span class="lbl">➕ 加购：${esc(C.addon.name)} ${C.addon.price} 元</span><button class="chip ${p.addon ? 'on' : ''}" data-act="addon">${p.addon ? '卖' : '不卖'}</button></div>
    <div class="ctrl"><div class="lbl">🗑️ 收摊剩货</div>
      <div class="seg">${[['carry', '留到明天', C.premade ? '回锅口感差' : `能留 ${r0(C.keep * 100)}%`], ['dump', '全部倒掉', '"人不能没良心"'], ['sale', '打折甩卖', '回点本，但养成等打折'], ['donate', '送环卫工', '攒口碑']].map(([v, n, d]) => `<button class="${p.leftover === v ? 'on' : ''}" data-act="leftover" data-v="${v}">${n}<small>${d}</small></button>`).join('')}</div></div>
  </div>
  ${pol.length ? `<div class="card tight"><b>生效中的政策</b>${pol.map(x => `<div class="small">· ${esc(x.name)}${x.endDay ? `（到第 ${x.endDay} 天）` : ''}${x.npc ? ` <span class="tag">对${NPCS[x.npc].name}的承诺</span>` : ''}</div>`).join('')}</div>` : ''}
  <div class="section-title ${blocking ? 'hidden' : ''}">经营工具</div>
  <div class="tools ${blocking ? 'hidden' : ''}">
    <button class="tool" data-act="panel" data-p="upgrade"><span class="em">🛠️</span>人手设备</button>
    <button class="tool" data-act="panel" data-p="creative"><span class="em">💡</span>经营创意${S.day >= 3 && !S.policies.some(x => x.source === 'creative') ? '<i class="dot"></i>' : ''}</button>
    <button class="tool" data-act="live"><span class="em">📺</span>连线实哥${liveReady(S) ? '<i class="dot"></i>' : ''}</button>
    <button class="tool" data-act="panel" data-p="ledger"><span class="em">📒</span>账本</button>
    <button class="tool" data-act="panel" data-p="npcs"><span class="em">👥</span>熟客</button>
    <button class="tool" data-act="panel" data-p="rivals"><span class="em">🏪</span>对手</button>
  </div>
  <div class="dock">
    <button class="btn ghost" data-act="rest" ${blocking ? 'disabled' : ''}>😴 歇业</button>
    <button class="btn grow big" data-act="go" ${blocking ? 'disabled' : ''}>${blocking ? '先处理上面的事' : S.today.sick ? '今天病了，歇业' : '出摊！'}</button>
  </div>`;
}

export function liveReady(S) { return S.day >= 4 && (!S.lastLiveDay || S.day - S.lastLiveDay >= 4); }

function hoursOf(S, p) {
  const C = CATEGORIES[S.category];
  return +(SLOT_IDS.filter(t => p.slots[t]).reduce((a, t) => a + SLOTS.find(s => s.id === t).hours * (t === 'night' ? 1.4 : 1), 0) + (C.premade ? 2 : 1)).toFixed(1);
}

function eventCard(ev) {
  return `<div class="card"><div class="event-card">
    <div class="speaker">${ev.emoji} ${esc(ev.speaker || '')}</div>
    <div class="etitle">${esc(ev.title)}</div>
    <div class="etext">${esc(ev.text)}</div>
    ${ev.choices.map(c => `<button class="choice" data-act="ev-choice" data-id="${c.id}"><b>${esc(c.label)}</b>${c.hint ? `<span class="hint">${esc(c.hint)}</span>` : ''}</button>`).join('')}
  </div></div>`;
}

export async function morningAction(act, el) {
  const S = App.S; const C = CATEGORIES[S.category];
  const p = draft();
  switch (act) {
    case 'price': p.price = Math.max(C.minPrice, Math.min(C.maxPrice, +(p.price + (+el.dataset.d) * C.priceStep).toFixed(1))); break;
    case 'quality': p.quality = +el.dataset.v; break;
    case 'portion': p.portion = +el.dataset.v; break;
    case 'slot': p.slots[el.dataset.t] = !p.slots[el.dataset.t]; break;
    case 'stock': p.stock = Math.max(0, p.stock + (+el.dataset.d)); break;
    case 'stock-set': p.stock = Math.max(0, +el.dataset.v); break;
    case 'addon': p.addon = !p.addon; break;
    case 'leftover': p.leftover = el.dataset.v; break;
    case 'ev-choice': {
      const id = el.dataset.id;
      const v = eventView(S, S.today.event);
      const ch = v.choices.find(c => c.id === id);
      if (ch?.consult) { openLive({ mode: 'event', event: { title: v.title, text: v.text, data: S.today.event.data } }); return; }
      const r = resolveEvent(S, S.today.event, id, G.rngOf(S));
      App.ui.evAck = false;
      // 事件可能改了计划（降价、换料等）
      App.ui.plan = { ...App.ui.plan, price: S.plan.price, quality: S.plan.quality, slots: { ...App.ui.plan.slots, ...lockedOff(S) } };
      if (r.endGame) { App.ui.screen = 'ending'; save(); App.render(); return; }
      break;
    }
    case 'ev-ack': App.ui.evAck = true; break;
    case 'rest': if (!confirm('今天歇业一天？（恢复体力，摊位费照交，熟客会有点失望）')) return; p.rest = true; return startBusiness();
    case 'go': p.rest = !!S.today.sick; return startBusiness();
  }
  save(); App.render();
}
function lockedOff(S) { const o = {}; for (const r of S.rivals) if (r.truce && !r.closed) o[r.truce.playerGivesUp] = false; return o; }

async function startBusiness() {
  const S = App.S;
  const p = App.ui.plan;
  if (!p.rest && !SLOT_IDS.some(t => p.slots[t])) return toast('一个时段都不开？那叫歇业。');
  if (!p.rest && p.stock <= 0) return toast('没备货卖什么？');
  const rec = G.runDay(S, { ...p });
  App.ui.plan.rest = false;
  App.ui.evAck = false;
  App.ui.screen = 'business';
  App.ui.anim = { day: S.day };
  save(); App.render(); window.scrollTo(0, 0);
  // AI 对手策略：营业后异步让 AI 改写（下一晚生效），不阻塞
  rivalAIRequest(S);
}

// ——— 营业动画 ———
export function renderBusiness() {
  const S = App.S; const rec = S.today.result; const C = CATEGORIES[S.category];
  const open = S.rivals.filter(r => !r.closed);
  const wcls = rec.weather === 'rain' || rec.weather === 'storm' ? 'rain' : '';
  return `${topbar()}
  <div class="street ${wcls}" id="street">
    <div class="road"></div>
    <div class="clock" id="clock">${rec.closed ? '歇业' : '6:00'}</div>
    <div class="sold-count" id="sold">已卖 0</div>
    ${open.slice(0, 3).map((r, i) => `<div class="rival-stall" style="left:${[6, 76, 30][i]}%" id="rv-${r.id}"><div class="body">${CATEGORIES[r.cat].emoji}</div>${esc(r.name)} ${r.price}元<div class="cnt" id="rc-${r.id}">0</div></div>`).join('')}
    <div class="mystall"><div class="name">${esc(S.flags.franchise && !S.flags.franchiseRan ? S.flags.franchise.brand : '我的' + C.name)} ${rec.plan.price}元</div><div class="awning"></div><div class="body">${C.emoji}${S.outlet.staff ? '🧑‍🍳'.repeat(S.outlet.staff) : ''}</div></div>
    <div class="queue-count" id="queue"></div>
  </div>
  <div class="slotbar" id="slotbar">${SLOTS.map(t => `<div class="${rec.plan.slots[t.id] && !rec.closed ? '' : 'off'}" id="sb-${t.id}">${t.icon}${t.name}</div>`).join('')}</div>
  <div class="card tight" id="biz-log" style="min-height:60px"><div class="muted">${rec.closed ? '今天歇业。' : '营业中……'}</div></div>
  <div class="dock"><button class="btn grow big ghost" data-act="skip-anim" id="skip">⏩ 跳过</button></div>`;
}

export async function runBusinessAnim() {
  const S = App.S; const rec = S.today.result;
  const token = App.ui.anim; token.running = true;
  const street = document.getElementById('street'); if (!street) return;
  const fast = !!App.ui.fastAnim;
  const log = document.getElementById('biz-log');
  const comments = rec.comments.slice();
  let sold = 0;
  const rcount = {};
  const clockTimes = { morning: ['6:00', '7:30'], lunch: ['11:00', '12:30'], afternoon: ['14:00', '15:30'], dinner: ['17:00', '18:30'], night: ['20:00', '22:30'] };
  log.innerHTML = '';
  for (const t of SLOTS) {
    if (token.cancel) return;
    const sl = rec.slots[t.id];
    const el = document.getElementById('sb-' + t.id);
    const open = rec.plan.slots[t.id] && !rec.closed;
    if (el) el.className = open ? 'now' : 'off';
    document.getElementById('clock').textContent = clockTimes[t.id][0];
    street.classList.toggle('night', t.id === 'night'); street.classList.toggle('dusk', t.id === 'dinner');
    if (!open) { await sleep(fast ? 80 : 250); continue; }
    const served = sl?.served || 0, lostQ = sl?.lostQueue || 0, lostS = sl?.lostSold || 0;
    const icons = Math.min(14, Math.ceil(served / 6));
    const segs = Object.entries(rec.bySeg).filter(([, b]) => b.served > 0).map(([g]) => SEGMENTS[g].emoji);
    for (let i = 0; i < icons; i++) spawn(street, segs[i % Math.max(1, segs.length)] || '🙂', 'me', i * (fast ? 30 : 90));
    for (let i = 0; i < Math.min(5, Math.ceil(lostQ / 5)); i++) spawn(street, '😤', 'leave', 300 + i * 120);
    for (let i = 0; i < Math.min(4, Math.ceil(lostS / 5)); i++) spawn(street, '😮', 'leave', 500 + i * 120);
    for (const r of S.rivals.filter(x => !x.closed).slice(0, 3)) {
      const rv = r.history.at(-1); if (!rv) continue;
      const share = rv.served / 5;
      rcount[r.id] = (rcount[r.id] || 0) + share;
      for (let i = 0; i < Math.min(4, Math.ceil(share / 10)); i++) spawn(street, '🙂', 'rv-' + r.id, i * 140);
    }
    const steps = 8;
    for (let k = 1; k <= steps; k++) {
      if (token.cancel) return;
      sold += served / steps;
      document.getElementById('sold').textContent = '已卖 ' + r0(sold);
      for (const r of S.rivals.filter(x => !x.closed).slice(0, 3)) { const e = document.getElementById('rc-' + r.id); if (e) e.textContent = r0((rcount[r.id] || 0) * k / steps + (rcount[r.id] - (r.history.at(-1)?.served || 0) / 5) * (1 - k / steps)); }
      document.getElementById('queue').textContent = sl.wait > 3 ? `排队约 ${r0(sl.wait)} 分钟` : '';
      if (k === 4) document.getElementById('clock').textContent = clockTimes[t.id][1];
      await sleep(fast ? 25 : 150);
    }
    const c = comments.shift();
    if (c) { bubble(street, c); log.insertAdjacentHTML('beforeend', `<div class="comment ${c.tone}"><span class="who">${c.who}</span><span class="txt">${esc(c.text)}</span></div>`); }
    let line = `${t.icon}${t.name}：卖出 ${r0(served)}`;
    if (lostQ > 1) line += ` · 排队走了 ${r0(lostQ)}`;
    if (lostS > 1) line += ` · <b class="bad">卖完了，扑空 ${r0(lostS)}</b>`;
    log.insertAdjacentHTML('beforeend', `<div class="small">${line}</div>`);
    if (el) el.className = 'done';
    await sleep(fast ? 60 : 350);
  }
  for (const c of comments) log.insertAdjacentHTML('beforeend', `<div class="comment ${c.tone}"><span class="who">${c.who}</span><span class="txt">${esc(c.text)}</span></div>`);
  document.getElementById('clock').textContent = '收摊';
  const skip = document.getElementById('skip'); if (skip) { skip.textContent = '收摊算账 →'; skip.classList.remove('ghost'); }
  token.done = true;
}

function spawn(street, emoji, target, delay) {
  setTimeout(() => {
    if (!street.isConnected) return;
    const e = document.createElement('span');
    e.className = 'cust'; e.textContent = emoji;
    const fromLeft = Math.random() < 0.5;
    e.style.left = fromLeft ? '-5%' : '100%';
    street.appendChild(e);
    requestAnimationFrame(() => {
      let x = 46 + (Math.random() * 8 - 4);
      if (target.startsWith('rv-')) { const rv = document.getElementById(target); x = rv ? parseFloat(rv.style.left) + 3 : 10; }
      e.style.left = x + '%';
      if (target === 'leave') setTimeout(() => { e.style.left = fromLeft ? '-8%' : '105%'; }, 1100);
      setTimeout(() => { e.style.opacity = '0'; }, target === 'leave' ? 2000 : 1300);
      setTimeout(() => e.remove(), 2600);
    });
  }, delay);
}
function bubble(street, c) {
  const b = document.createElement('div');
  b.className = 'bubble ' + c.tone; b.textContent = c.who + ' ' + c.text;
  b.style.left = (8 + Math.random() * 20) + '%'; b.style.top = (14 + Math.random() * 30) + '%';
  street.appendChild(b); setTimeout(() => b.remove(), 3300);
}

export function afterBusiness() {
  const S = App.S;
  if (App.ui.anim) App.ui.anim.cancel = true;
  if (S.today.visitor && !S.today.visitDone && !S.today.result.closed) {
    const id = S.today.visitor; const exp = visitExperience(S, id, S.today.result); const req = npcRequest(S, id, exp);
    if (req.type === 'chat') { quickChat(S, id, exp, req); App.ui.screen = 'evening'; }
    else { App.ui.screen = 'visit'; App.ui.visit = null; }
  }
  else App.ui.screen = 'evening';
  save(); App.render(); window.scrollTo(0, 0);
}

// 没有请求的熟客只是来吃饭聊两句：不单独占一个界面，台词显示在晚间复盘里
function quickChat(S, id, exp, req) {
  const n = NPCS[id];
  const memory = S.npcs[id].memory.slice(-6);
  applyResponse(S, id, req, 'chat', exp, G.rngOf(S));
  const vr = S.today.visitResult; vr.line = null; vr.chat = true;
  const local = () => Local.npcOpen({ npcId: id, exp, req, memory });
  ask('npc_open', { npc: { name: n.name, title: n.title, persona: n.persona }, memory, exp: { mood: exp.mood, facts: exp.facts }, req }, local,
    d => (typeof d.line === 'string' && d.line.length > 0 && d.line.length < 200 ? null : 'line')).then(r => {
    vr.line = r.line; vr.lineSrc = r.source; save();
    if (App.ui.screen === 'evening' && App.S === S) App.render();
  });
}

// ——— 重点顾客 ———
export function renderVisit() {
  const S = App.S; const id = S.today.visitor; const n = NPCS[id]; const st = S.npcs[id];
  const v = ensureVisit();
  const trust = st.trust;
  return `${topbar()}
  <div class="card">
    <div class="npc-head"><div class="npc-ava">${n.emoji}</div><div class="grow"><b>${n.name}</b> <span class="muted small">${esc(n.title)}</span>
      <div class="row"><span class="muted small">信任</span><div class="trust ${trust < 0 ? 'neg' : ''}"><i style="width:${Math.abs(trust)}%"></i></div><span class="small">${r0(trust)}</span></div></div></div>
    ${st.memory.length ? `<div class="memory">🧠 ${n.name}记得：${st.memory.slice(-3).map(m => `第${m.day}天${esc(m.text)}`).join('；')}</div>` : `<div class="memory">第一次来。</div>`}
    <div class="muted small" style="margin-top:6px">今天的真实体验（引擎计算）：${v.exp.facts.map(esc).join('；')}</div>
    ${v.line ? `<div class="say">${esc(v.line)} ${srcTag(v.lineSrc)}</div>` : `<div class="say muted"><span class="spinner"></span> ${n.name}正在说话……</div>`}
    ${v.chat.map(m => `<div class="${m.me ? 'me-say' : 'say'}">${esc(m.text)}${m.src ? ' ' + srcTag(m.src) : ''}</div>`).join('')}
    ${v.result ? `<div class="result good">${esc(v.result)}</div>` : v.pending ? `<div class="result info">${v.pending.html}</div>` : `
      ${v.options.map(o => `<button class="choice" data-act="npc-opt" data-id="${o.id}"><b>${esc(o.label)}</b>${o.hint ? `<span class="hint">${esc(o.hint)}</span>` : ''}</button>`).join('')}
      ${v.req.type !== 'chat' && v.req.type !== 'bring' ? `<div class="free-input"><input id="npc-free" maxlength="80" placeholder="或者自己说…（如：你带五个工友来，我给你打八折）"><button class="btn small" data-act="npc-free" ${v.busy ? 'disabled' : ''}>${v.busy ? '<span class="spinner"></span>' : '说'}</button></div>
      <div class="muted small">${useAI() ? 'AI 会理解你的话，并把承诺变成真实执行的规则（会记账、会被记住）。' : '本地模拟只能理解"行/不行/只给你"等简单意思。'}</div>` : ''}
    `}
  </div>
  <div class="dock"><button class="btn grow big" data-act="visit-done" ${v.result || v.req.type === 'chat' ? '' : 'disabled'}>${v.result || v.req.type === 'chat' ? '收摊算账 →' : `先回应${n.name}`}</button></div>`;
}

function ensureVisit() {
  const S = App.S;
  if (App.ui.visit && App.ui.visit.day === S.day) return App.ui.visit;
  const id = S.today.visitor;
  const exp = visitExperience(S, id, S.today.result);
  const req = npcRequest(S, id, exp);
  const options = requestOptions(S, id, req);
  const v = App.ui.visit = { day: S.day, id, exp, req, options, line: null, chat: [], result: null, tries: 0 };
  const n = NPCS[id];
  const local = () => Local.npcOpen({ npcId: id, exp, req, memory: S.npcs[id].memory });
  ask('npc_open', { npc: { name: n.name, title: n.title, persona: n.persona }, memory: S.npcs[id].memory.slice(-6), exp: { mood: exp.mood, facts: exp.facts }, req }, local, d => (typeof d.line === 'string' && d.line.length > 0 && d.line.length < 200 ? null : 'line')).then(r => {
    v.line = r.line; v.lineSrc = r.source;
    if (req.type === 'chat') v.result = null;
    if (App.ui.screen === 'visit') App.render();
  });
  return v;
}

export async function visitAction(act, el) {
  const S = App.S; const v = App.ui.visit; const id = v.id; const n = NPCS[id];
  if (act === 'npc-opt') {
    const opt = v.options.find(o => o.id === el.dataset.id);
    v.chat.push({ me: true, text: opt.label });
    const r = applyResponse(S, id, v.req, opt.id, v.exp, G.rngOf(S));
    v.result = r.text;
  } else if (act === 'npc-free') {
    const inp = document.getElementById('npc-free'); const text = inp.value.trim();
    if (!text) return;
    v.chat.push({ me: true, text }); v.busy = true; App.render();
    const payload = { npc: { name: n.name, title: n.title, persona: n.persona }, memory: S.npcs[id].memory.slice(-6), req: v.req, options: v.options.map(o => ({ id: o.id, label: o.label })), playerText: text, catalog: catalogText(), price: S.plan.price, segs: segText() };
    const r = await ask('npc_reply', payload, () => Local.npcReply({ npcId: id, req: v.req, options: v.options, playerText: text }), d => validateReply(d, v.options));
    v.busy = false; v.tries++;
    const custom = r.hasCustom && r.custom?.components?.length ? r.custom : null;
    if (r.mappedOption && v.options.some(o => o.id === r.mappedOption) && !custom) {
      if (r.npcReply) v.chat.push({ text: r.npcReply, src: r.source });
      const res = applyResponse(S, id, v.req, r.mappedOption, v.exp, G.rngOf(S));
      v.result = res.text;
    } else if (custom) {
      const comp = compileProposal({ title: custom.title, components: custom.components, target: custom.onlyThisCustomer ? 'npc:' + id : null, source: 'npc', summary: custom.promiseText, aiMade: r.source === 'ai' }, S);
      if (!comp.ok) { v.chat.push({ text: `（引擎：这个承诺执行不了——${comp.error}）`, src: r.source }); }
      else {
        if (r.npcReply) v.chat.push({ text: r.npcReply, src: r.source });
        const pol = comp.policy;
        v.pendingCustom = { policy: pol, kind: 'custom', promiseText: custom.promiseText, minQuality: custom.minQuality >= 0 ? custom.minQuality : undefined, maxPrice: custom.maxPrice >= 0 ? custom.maxPrice : undefined, reply: r.npcReply };
        v.pending = { html: `<b>引擎把你的承诺翻译成：</b>「${esc(pol.name)}」<br>${pol.notes.map(x => '· ' + esc(x)).join('<br>')}${pol.oneTime ? `<br>一次性花费 ${yuan(pol.oneTime)}` : ''}${pol.daily ? `<br>每天 ${yuan(pol.daily)}` : ''}<br><span class="muted small">答应了就会被${n.name}记住；以后做不到会掉信任和熟客。</span><div class="row" style="margin-top:8px"><button class="btn small" data-act="npc-commit">就这么办</button><button class="btn small ghost" data-act="npc-cancel">算了，再想想</button></div>` };
      }
    } else {
      v.chat.push({ text: r.clarify || `${n.name}没太听懂。`, src: r.source });
      if (v.tries >= 3) { const res = applyResponse(S, id, v.req, 'chat', v.exp, G.rngOf(S)); v.result = `${n.name}摆摆手：「算了算了，下次再说。」`; }
    }
  } else if (act === 'npc-commit') {
    const res = applyResponse(S, id, v.req, null, v.exp, G.rngOf(S), v.pendingCustom);
    v.result = res.text; v.pending = null;
  } else if (act === 'npc-cancel') { v.pending = null; v.pendingCustom = null; }
  else if (act === 'visit-done') {
    if (!v.result) applyResponse(S, id, v.req, 'chat', v.exp, G.rngOf(S));
    App.ui.screen = 'evening'; save(); App.render(); window.scrollTo(0, 0); return;
  }
  save(); App.render();
}

function validateReply(d, options) {
  if (typeof d.npcReply !== 'string' || d.npcReply.length > 200) return 'npcReply';
  if (d.mappedOption && !options.some(o => o.id === d.mappedOption)) d.mappedOption = '';
  if (d.hasCustom && (!Array.isArray(d.custom?.components) || d.custom.components.some(c => !COMPONENTS[c.type]))) return 'components';
  return null;
}
export function catalogText() { return Object.fromEntries(Object.entries(COMPONENTS).map(([k, v]) => [k, v.desc])); }
export function segText() { return Object.fromEntries(Object.entries(SEGMENTS).map(([k, v]) => [k, v.name + '：' + v.desc])); }

// ——— 收摊算账 ———
export function renderEvening() {
  const S = App.S; const rec = S.today.result; const C = CATEGORIES[S.category];
  const lost = lostReasons(S, rec);
  const maxN = Math.max(1, rec.demand, ...lost.map(l => l.n));
  const regD = rec.regulars - rec.regBefore;
  const repD = rec.rep - rec.repBefore;
  const vr = S.today.visitResult;
  const last = S.day >= S.maxDays;
  return `${topbar()}
  <div class="card">
    <div class="row between"><div><div class="muted small">第 ${rec.day} 天 · 今日利润</div><div class="big-num ${rec.profit >= 0 ? 'good' : 'bad'}">${yuan(rec.profit)}</div></div>
    <div style="text-align:right"><div class="muted small">现金</div><div style="font-size:20px;font-weight:800">${yuan(S.cash)}</div><div class="muted small">今天现金 ${sgn(rec.cash - rec.cashStart)}</div></div></div>
    <div class="kpis" style="margin-top:8px">
      <div class="kpi"><b>${r0(rec.served)}</b><span>卖出 / 来了 ${r0(rec.demand)}</span></div>
      <div class="kpi"><b class="delta ${repD >= 0 ? 'up' : 'down'}">${r0(rec.rep)} <small>${sgn(repD, 1)}</small></b><span>口碑</span></div>
      <div class="kpi"><b class="delta ${regD >= 0 ? 'up' : 'down'}">${r0(rec.regulars)} <small>${sgn(regD, 1)}</small></b><span>熟客</span></div>
    </div>
  </div>
  ${rec.notes.length ? `<div class="card tight">${rec.notes.map(n => `<div class="small">${esc(n)}</div>`).join('')}</div>` : ''}
  ${vr ? `<div class="card tight"><div class="npc-head"><div class="npc-ava">${NPCS[vr.npcId].emoji}</div><div class="grow"><b>${NPCS[vr.npcId].name}</b>${vr.chat ? ' <span class="muted small">来吃饭，顺便唠两句</span>' : ''}
      ${vr.chat ? (vr.line ? `<div class="say">${esc(vr.line)} ${srcTag(vr.lineSrc)}</div>` : '<div class="say muted"><span class="spinner"></span></div>') : ''}
      <div class="small muted">${esc(vr.chat ? vr.text.replace(/^.*?吃完点点头走了。/, '') || `信任 ${r0(vr.trust)}` : vr.text)}</div></div></div></div>` : ''}
  <div class="card"><h3>👂 路人说</h3>${rec.comments.map(c => `<div class="comment ${c.tone}"><span class="who">${c.who}</span><span class="txt">${esc(c.text)}</span></div>`).join('')}</div>
  ${rec.closed ? '' : funnel(S, rec, lost)}
  <div class="card"><h3>📒 今日账本</h3>${ledgerTable(rec)}</div>
  ${rec.rivalNews.length ? `<div class="card"><h3>🏪 对手动向</h3>${rec.rivalNews.map(n => `<div class="news"><b>${esc(n.name)}</b>：${esc(n.label)}<div class="muted small">${esc(n.reason)}${n.ai ? ' ' + srcTag('ai') : ''}</div>${n.line ? `<div class="small">「${esc(n.line)}」</div>` : ''}</div>`).join('')}</div>` : ''}
  <div class="dock">${S.cash < 0 ? `<button class="btn grow big" data-act="next-day">💸 现金为负……</button>` : `<button class="btn grow big" data-act="next-day">${last ? '月底结算 🏁' : '下一天 →'}</button>`}</div>`;
}

function funnel(S, rec, lost) {
  const M = rec.market; const C = CATEGORIES[S.category];
  const bar = (label, n, cls, max, extra = '') => `<div class="fbar"><span class="lbl">${label}</span><div class="bar ${cls}" style="width:${Math.max(1, n / max * 58)}%"></div><b>${r0(n)}</b>${extra}</div>`;
  if (!M) return '';
  const max = Math.max(1, M.pool);
  const word = C.kind === 'snack' ? '想喝点什么' : '想吃饭';
  const qs = lost.filter(l => l.k !== 'rival');
  return `<div class="card"><h3>🚶 附近的人都去哪了</h3>
    <div class="muted small" style="margin-bottom:6px">你开门的${M.slots.length}个时段里，路过且${word}的人（估算）：</div>
    <div class="funnel">
      ${bar(`${word}的路人`, M.pool, 'pool', max)}
      ${bar('<b>来你这儿</b>', M.mine, 'mine', max)}
      ${bar('　└ 吃上了', rec.served, '', max)}
      ${qs.map(l => bar(`　└ ${esc(l.label)}`, l.n, 'lost', max)).join('')}
      ${M.rivals.slice(0, 3).map(x => bar(`去了${esc(x.name)}`, x.n, 'rival', max, `<span class="muted small"> ${CATEGORIES[x.cat].emoji}${x.price}元</span>`)).join('')}
      ${bar(C.kind === 'snack' ? '没买/别处买' : '回家/食堂/外卖', M.other, 'other', max)}
    </div>
    <div class="muted small" style="margin-top:4px">平均等待 ${rec.avgWait.toFixed(1)} 分钟 · 满意度 ${r0(rec.avgSat * 100)}%${rec.weather === 'rain' || rec.weather === 'storm' ? ' · 下雨，很多人不出门' : ''}</div></div>`;
}

export function ledgerTable(rec) {
  const row = (k, v, cls = '') => `<tr class="${cls}"><td>${k}</td><td>${yuan(v, 0)}</td></tr>`;
  let h = '<table class="ledger">';
  h += row(`营业收入（${r0(rec.served)} 份 × ${rec.plan.price} 元，含订单/折扣）`, rec.revenue);
  if (rec.addonRev) h += row('加购收入', rec.addonRev, 'sub');
  if (rec.clearRev) h += row(`打折甩卖（${r0(rec.clearSold)} 份）`, rec.clearRev, 'sub');
  h += row(`料本（卖出部分，每份 ${rec.unitCost.toFixed(1)}）`, -rec.cogs);
  if (rec.wasteCost) h += row(`损耗（倒掉 ${r0(rec.waste)} 份${rec.donated ? '，送人' : ''}）`, -rec.wasteCost, 'sub');
  if (rec.addonCost) h += row('加购料本', -rec.addonCost, 'sub');
  if (rec.policyVar) h += row('活动/承诺成本', -rec.policyVar, 'sub');
  if (rec.commission) h += row('外卖平台抽成', -rec.commission, 'sub');
  if (rec.packing) h += row('外卖包装', -rec.packing, 'sub');
  h += row(rec.fee > 150 ? '房租' : '摊位费', -rec.fee);
  if (rec.util) h += row('水电燃气', -rec.util, 'sub');
  if (rec.wages) h += row('帮工工资', -rec.wages, 'sub');
  if (rec.policyDaily) h += row('政策日常开销', -rec.policyDaily, 'sub');
  if (rec.feesTotal) h += row('管理费/加薪等', -rec.feesTotal, 'sub');
  if (rec.interest) h += row('网贷利息', -rec.interest, 'sub');
  h += row('今日利润', rec.profit, 'total');
  h += '</table>';
  h += `<div class="muted small" style="margin-top:4px">利润 ≠ 现金：今早进货付了 ${yuan(rec.purchase)}，${r0(rec.carry)} 份剩货留作库存（${rec.carry ? '是资产不是亏损' : '无'}）${rec.prepaidUse ? `；会员预存抵扣 ${yuan(rec.prepaidUse)}` : ''}。</div>`;
  return h;
}

export async function eveningAction(act) {
  const S = App.S;
  if (act === 'next-day') {
    if (S.cash < 0) { openPanel('broke'); return; }
    const r = G.endDay(S);
    App.ui.plan = null; App.ui.visit = null; App.ui.evAck = false;
    if (r === 'ending') { App.ui.screen = 'ending'; }
    else App.ui.screen = 'morning';
    save(); App.render(); window.scrollTo(0, 0);
  }
}

// ——— AI 对手（异步，不阻塞） ———
async function rivalAIRequest(S) {
  if (!useAI()) return;
  // 每晚最多 1 个对手问 AI：选最受冲击的那个
  const cands = S.rivals.filter(r => !r.closed && r.ctx).sort((a, b) => (b.lastLostToPlayer || 0) - (a.lastLostToPlayer || 0));
  const r = cands[0]; if (!r || S.day < 3) return;
  const { legalRivalActions, decideRival, ARCHETYPES } = await import('../engine/rivals.js');
  const actions = legalRivalActions(r, r.ctx);
  const ruleChoice = decideRival(r, r.ctx, G.rngOf(S));
  const A = ARCHETYPES[r.type];
  const res = await ask('rival', {
    profile: { name: r.name, title: r.title, motto: r.motto, category: CATEGORIES[r.cat].name, price: r.price, quality: QUALITY[r.quality].name, cash: r0(r.cash), personality: { 进攻性: A.aggression, 固执: A.stubborn, 合作倾向: A.coop } },
    recent: r.history.slice(-4).map(h => ({ day: h.day, served: r0(h.served), profit: r0(h.profit), price: h.price })),
    ctx: { 被玩家抢走的客人: r0(r.ctx.lostToPlayer), 玩家更便宜: r.ctx.playerCheaper, 玩家更贵: r.ctx.playerPricier, 玩家料更好: r.ctx.playerBetterQuality, 价格战: r.ctx.priceWar, 连亏天数: r.lossStreak },
    actions: actions.map(a => ({ id: a.id, label: a.label })), ruleChoice: { id: ruleChoice.id, reason: ruleChoice.reason },
  }, () => Local.rival({ rival: r, decision: ruleChoice }), d => actions.some(a => a.id === d.actionId) ? null : 'illegal action');
  if (res.source === 'ai') {
    const a = actions.find(x => x.id === res.actionId);
    r.aiDecision = { id: res.actionId, label: a.label, reason: res.reason, line: res.publicLine, ai: true };
    save();
  }
}
