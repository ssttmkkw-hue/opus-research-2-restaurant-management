// 弹层：人手设备、经营创意、实哥直播间、账本、熟客、对手、菜单、破产
import { App, save, clearSave } from './store.js';
import { esc, yuan, sgn, r0, toast, openModal, closeModal, srcTag, sleep } from './util.js';
import * as G from '../engine/game.js';
import { CATEGORIES, SEGMENTS, SLOTS, QUALITY } from '../engine/data.js';
import { NICHES } from '../engine/locations.js';
import { NPCS } from '../engine/npcs.js';
import { compileProposal, COMPONENTS } from '../engine/policies.js';
import { liveDiagnosis, validateNumbers, danmaku as localDanmaku, CONSULTANT } from '../engine/consultant.js';
import { ask, Local, AI, useAI, setMode } from '../ai/client.js';

const head = (t) => `<div class="sheet-head"><h2>${t}</h2><button class="x" data-close>✕</button></div>`;
function wire(sheet, handlers) {
  sheet.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) return closeModal();
    const el = e.target.closest('[data-pa]');
    if (el && handlers[el.dataset.pa]) handlers[el.dataset.pa](el);
  });
}

export function openPanel(name) {
  const fn = { upgrade, creative, ledger, npcs, rivals, menu, broke }[name];
  if (fn) fn();
}

// ——— 人手设备 ———
function upgrade() {
  const S = App.S;
  const opts = G.upgradeOptions(S);
  const sheet = openModal(`${head('🛠️ 人手 · 设备 · 门面')}
    <div class="muted small">现在：${S.outlet.format === 'shop' ? '小门面' : '流动小摊'} · 帮工 ${S.outlet.staff} 人 · 设备 ${1 + S.outlet.pots} 套${S.outlet.canopy ? ' · 有雨棚' : ''}${S.outlet.sign ? ' · 有灯箱' : ''}${S.outlet.decor ? ` · 装修 ${yuan(S.outlet.decor)}` : ''}</div>
    ${opts.map(o => `<button class="choice" data-pa="buy" data-id="${o.id}"><b>${esc(o.name)} ${o.cost ? `· ${yuan(o.cost)}` : ''}</b><span class="hint">${esc(o.desc)}${o.capex ? '（资产投入：不算当日亏损，但钱花出去了）' : ''}</span></button>`).join('')}
    <div class="section-title" style="margin-left:0">🔁 转行（选错品类时的后悔药）</div>
    <div class="muted small">旧设备按三成卖掉，买新设备；剩货作废，熟客只剩三成。</div>
    <div class="chips" style="margin-top:6px">${G.switchOptions(S).map(o => `<button class="chip" data-pa="switch" data-id="${o.id}">${o.emoji}${o.name} 净花 ${o.net}</button>`).join('')}</div>
    <div class="section-title" style="margin-left:0">💳 钱</div>
    <div class="muted small">网贷：已借 ${yuan(S.debt)}（日息千分之一，年化约 36%）${S.debtFamily ? ` · 欠二舅 ${yuan(S.debtFamily)}` : ''}${S.prepaid > 0 ? ` · 会员预存（欠顾客）${yuan(S.prepaid)}` : ''}</div>
    <div class="row" style="margin-top:6px"><button class="btn small ghost" data-pa="borrow">借 5000</button><button class="btn small ghost" data-pa="repay" ${S.debt <= 0 ? 'disabled' : ''}>还 5000</button></div>`);
  wire(sheet, {
    buy: el => {
      const o = opts.find(x => x.id === el.dataset.id);
      if (o.id === 'decor' && !confirm(`装修 5000 元？顾客感知品质只会小幅提升。\n（实哥：你先告诉我，日均赚多少？）`)) return;
      if (o.id === 'shop' && !confirm(`盘门面：转让费 ${S.spot.transfer} + 押金 ${S.spot.shopRent * 15}，之后每天房租 ${S.spot.shopRent}（现在摊位费 ${S.spot.stallFee}）。确定？`)) return;
      const r = G.applyUpgrade(S, o.id); toast(r.msg); save(); closeModal(); App.render();
    },
    switch: el => {
      const o = G.switchOptions(S).find(x => x.id === el.dataset.id);
      if (!confirm(`改卖${o.name}？\n旧设备卖 ${o.resale}，新设备 ${o.cost}，净花 ${o.net} 元。熟客只剩三成，剩货作废。\n（实哥：方向错了，越努力越亏。但别三天两头转。）`)) return;
      const r = G.switchCategory(S, o.id); toast(r.msg); if (r.ok) App.ui.plan = null; save(); closeModal(); App.render();
    },
    borrow: () => { const r = G.borrow(S, 5000); toast(r.msg); save(); closeModal(); App.render(); },
    repay: () => { const r = G.repay(S, 5000); toast(r.msg); save(); closeModal(); App.render(); },
  });
}

// ——— 经营创意 ———
function creative() {
  const S = App.S;
  const st = App.ui.creative = App.ui.creative || { text: '', prop: null, busy: false };
  const active = G.activePolicies(S);
  const draw = () => {
    const sheet = openModal(`${head('💡 经营创意')}
      <div class="muted small">用一句话说出你的点子。${useAI() ? 'AI 会把它翻译成引擎能执行的动作；' : '本地模拟按关键词拆解；'}成本、效果由规则引擎核算，不会凭空变钱。</div>
      <textarea id="idea" maxlength="160" placeholder="比如：给隔壁健身房的人做高蛋白鸡胸饭，办卡打九折">${esc(st.text)}</textarea>
      <div class="chips" style="margin:6px 0">${['工友免费续饭', '办储值会员卡', '晚上八点后第二份半价', '给附近公司做团餐', '拍抖音短视频宣传', '每天送环卫工一份早餐'].map(x => `<button class="chip" data-pa="ex" data-t="${x}">${x}</button>`).join('')}</div>
      <button class="btn big" data-pa="submit" ${st.busy ? 'disabled' : ''}>${st.busy ? '<span class="spinner"></span> 正在琢磨……' : '让引擎算一算'}</button>
      ${st.prop ? proposalCard(st.prop) : ''}
      ${active.length ? `<div class="section-title" style="margin-left:0">生效中</div>${active.map(p => `<div class="news row between"><span>${esc(p.name)}${p.endDay ? `（到第${p.endDay}天）` : ''}${p.npc ? ` <span class="tag red">对${NPCS[p.npc].name}的承诺</span>` : ''}<div class="muted small">${esc(p.notes.join('；'))}</div></span><button class="btn small ghost" data-pa="cancel" data-id="${p.id}">停掉</button></div>`).join('')}` : ''}`);
    wire(sheet, {
      ex: el => { st.text = el.dataset.t; draw(); },
      submit: async () => {
        st.text = sheet.querySelector('#idea').value.trim(); if (!st.text) return;
        st.busy = true; st.prop = null; draw();
        const ctx = creativeCtx(S);
        const niches = S.spot.niches.map(id => ({ id, name: NICHES[id].name, hint: NICHES[id].hint }));
        const r = await ask('creative', { idea: st.text, ctx, niches, catalog: Object.fromEntries(Object.entries(COMPONENTS).map(([k, v]) => [k, v.desc])), segs: Object.fromEntries(Object.entries(SEGMENTS).map(([k, v]) => [k, v.name])) },
          () => Local.creative({ idea: st.text, ctx: { niches: S.spot.niches } }),
          d => (Array.isArray(d.components) && d.components.every(c => COMPONENTS[c.type]) ? null : 'components'));
        st.busy = false;
        st.prop = evaluateProposal(S, r);
        draw();
      },
      adopt: () => {
        const p = st.prop; if (!p?.policy) return;
        const res = G.addPolicy(S, p.policy); toast(res.msg);
        if (res.ok) { st.prop = null; st.text = ''; }
        save(); closeModal(); App.render();
      },
      cancel: el => {
        const p = S.policies.find(x => x.id === el.dataset.id);
        if (p?.npc && !confirm(`这是你对${NPCS[p.npc].name}的承诺，停掉会被记住（失信）。确定？`)) return;
        G.cancelPolicy(S, el.dataset.id); save(); draw(); App.render();
      },
    });
  };
  draw();
}

function creativeCtx(S) {
  const C = CATEGORIES[S.category];
  const pools = G.segPools(S, S.category);
  return {
    品类: C.name, 售价: S.plan.price, 料本: +G.unitCost(S).toFixed(1), 食材档次: QUALITY[S.plan.quality].name, 形态: S.outlet.format === 'shop' ? '小门面' : '流动小摊',
    现金: r0(S.cash), 口碑: r0(S.rep), 熟客: r0(G.sumRegulars(S.regulars)),
    附近客群每日人次: Object.fromEntries(Object.entries(pools).filter(([, v]) => v > 5).map(([g, v]) => [g, r0(v)])),
    营业时段: SLOTS.filter(t => S.plan.slots[t.id]).map(t => t.name),
    玩家观察到的线索: (S.clues || []).slice(0, 8),
    已有政策: G.activePolicies(S).map(p => p.name),
  };
}

function evaluateProposal(S, r) {
  if (r.refuse) return { refuse: r.refuse, src: r.source };
  if (!r.understood || !r.components?.length) return { clarify: r.clarify || '没听懂这个点子。', src: r.source };
  const comps = r.components.map(c => ({ ...c, segments: c.segments?.length ? c.segments : 'all', pct: c.pct || 10, price: c.price || 5 }));
  const comp = compileProposal({ title: r.title, components: comps, duration: r.duration || null, source: 'creative', summary: r.summary, risks: r.risks, aiMade: r.source === 'ai' }, S);
  if (!comp.ok) return { refuse: comp.error, src: r.source, title: r.title };
  // 引擎预估：明天（期望值）有/没有这个政策的差别
  const plan = S.plan;
  const pol = { ...comp.policy, startDay: S.day + 1 };
  const base = G.forecast(S, { ...plan, stock: 9999 });
  const withP = G.forecast(S, { ...plan, stock: 9999 }, [pol]);
  const est = (f, agg) => {
    let v = 0; for (const g of Object.keys(f.res.bySeg)) v += (f.res.bySeg[g].served || 0) * (agg.perServing[g] || 0);
    return f.res.revenue + f.res.addonRevenue - f.res.served * G.unitCost(S) - v - agg.daily;
  };
  const dCust = withP.res.served - base.res.served;
  const dProfit = est(withP, withP.agg) - est(base, base.agg);
  return { ...r, policy: comp.policy, errors: comp.errors, dCust, dProfit, src: r.source };
}

function proposalCard(p) {
  if (p.refuse) return `<div class="result bad" style="margin-top:10px">${esc(p.refuse)} ${srcTag(p.src)}</div>`;
  if (p.clarify) return `<div class="result warn" style="margin-top:10px">${esc(p.clarify)} ${srcTag(p.src)}</div>`;
  const pol = p.policy;
  return `<div class="event-card" style="margin-top:10px">
    <div class="speaker">提案 ${srcTag(p.src)}</div><div class="etitle">${esc(pol.name)}</div>
    <div class="small">${esc(p.summary || '')}</div>
    <div style="margin-top:6px"><b>引擎核算：</b>${pol.notes.map(n => `<div class="small">· ${esc(n)}</div>`).join('')}</div>
    ${p.errors?.length ? `<div class="small bad">· 部分内容执行不了：${esc(p.errors.join('；'))}</div>` : ''}
    <div class="small">启动花费 <b>${yuan(pol.oneTime)}</b>${pol.daily ? ` · 每天 ${yuan(pol.daily)}` : ''}${pol.endDay ? ` · 持续到第 ${pol.endDay} 天` : ' · 长期'}</div>
    <div class="small" style="margin-top:4px">📈 引擎预估（明天，期望值）：客人 <b class="${p.dCust >= 0 ? 'good' : 'bad'}">${sgn(p.dCust)}</b> 位 · 毛利 <b class="${p.dProfit >= 0 ? 'good' : 'bad'}">${sgn(p.dProfit)}</b> 元/天<span class="muted">（不含口碑、熟客等长期影响）</span></div>
    ${p.risks?.length ? `<div class="small warn" style="margin-top:4px">⚠️ ${p.risks.map(esc).join('；')}</div>` : ''}
    ${p.prerequisites?.length ? `<div class="small muted">前提：${p.prerequisites.map(esc).join('；')}</div>` : ''}
    ${p.flavor ? `<div class="small muted" style="margin-top:4px">${esc(p.flavor)}</div>` : ''}
    <button class="btn green big" style="margin-top:8px" data-pa="adopt">采纳（明天生效）</button>
  </div>`;
}

// ——— 实哥直播间 ———
export async function openLive(opts = {}) {
  const S = App.S;
  const mode = opts.mode || 'live';
  const L = { lines: [], chat: [], danmaku: [], sugg: [], busy: true, src: null, filtered: 0 };
  const diag = mode === 'scout' ? null : liveDiagnosis(S, opts.event ? { event: opts.event.title } : {});
  if (mode === 'live') S.lastLiveDay = S.day, S.liveCount += 1, save();
  const viewers = 3000 + Math.floor(Math.random() * 9000);
  const sheet = openModal(`${head('📺 实哥看店 · 直播连线')}
    <div class="live">
      <div class="live-top"><span class="live-dot">LIVE</span><b>实哥看店</b><span class="muted small" style="color:#bbb">${viewers} 人在看</span></div>
      <div class="live-stage" id="stage"><div class="live-host">🧔🏻‍♂️📱</div><div class="center small" style="color:#ccc">${esc(CONSULTANT.full)} · ${esc(CONSULTANT.title)}</div></div>
      <div class="live-lines" id="live-lines"><div class="live-line"><span class="spinner"></span> 连线中……</div></div>
      <div class="free-input" style="padding:0 10px 10px"><input id="live-q" maxlength="80" placeholder="问实哥 / 反驳实哥…"><button class="btn small" data-pa="ask">发送</button></div>
    </div>`);
  const linesEl = sheet.querySelector('#live-lines');
  const stage = sheet.querySelector('#stage');
  const paint = () => {
    linesEl.innerHTML = L.lines.map(l => `<div class="live-line ${l.me ? 'me' : ''}">${l.me ? '🙋 ' : '🧔🏻‍♂️ '}${esc(l.text)}${l.src ? ' ' + srcTag(l.src) : ''}</div>`).join('')
      + (L.filtered ? `<div class="small" style="color:#f6a">（已过滤 ${L.filtered} 句含未核实数字的台词）</div>` : '')
      + L.sugg.map(s => `<div class="sugg">✅ ${esc(s)}</div>`).join('')
      + (L.busy ? '<div class="live-line"><span class="spinner"></span></div>' : '');
    linesEl.scrollTop = linesEl.scrollHeight;
  };
  const shoot = (arr) => arr.forEach((t, i) => setTimeout(() => {
    if (!stage.isConnected) return;
    const d = document.createElement('div'); d.className = 'dm'; d.textContent = t; d.style.top = (8 + (i * 23) % 95) + 'px';
    d.style.animationDuration = (6 + (i % 4)) + 's'; stage.appendChild(d); setTimeout(() => d.remove(), 10000);
  }, i * 700));
  const run = async (question) => {
    L.busy = true; paint();
    const payload = { mode, diag: diag ? { facts: diag.facts, issues: diag.issues.map(i => ({ text: i.text, fix: i.fix })), verdict: diag.verdict } : null, scout: opts.scout || null, event: opts.event || null, question: question || null, history: L.chat.slice(-6) };
    const facts = diag ? { f: diag.facts, i: diag.issues.map(x => x.text) } : opts.scout;
    const local = () => Local.consultant({ diag, question, mode, scout: opts.scout });
    const r = await ask('consultant', payload, local, d => (Array.isArray(d.lines) && d.lines.length ? null : 'lines'));
    let lines = (r.lines || []).map(x => typeof x === 'string' ? x : x.text);
    if (r.source === 'ai') {
      const ok = lines.filter(t => validateNumbers(t, facts).ok);
      L.filtered += lines.length - ok.length; lines = ok;
      if (!lines.length) lines = local().lines.map(x => x.text);
    }
    L.busy = false;
    for (const t of lines) { L.lines.push({ text: t, src: r.source }); L.chat.push({ role: 'host', text: t }); paint(); await sleep(lines.length > 2 ? 650 : 250); }
    const okNum = t => r.source !== 'ai' || validateNumbers(t, facts).ok;
    L.sugg = (r.suggestions || []).filter(okNum).slice(0, 3);
    if (r.danmaku) r.danmaku = r.danmaku.filter(okNum);
    paint();
    shoot((r.danmaku && r.danmaku.length ? r.danmaku : (diag ? localDanmaku(diag) : ['转一圈！', '实哥上线'])).slice(0, 10));
  };
  wire(sheet, {
    ask: () => {
      const inp = sheet.querySelector('#live-q'); const q = inp.value.trim(); if (!q || L.busy) return;
      inp.value = ''; L.lines.push({ text: q, me: true }); L.chat.push({ role: 'player', text: q });
      if (L.chat.filter(c => c.role === 'player').length > 4) { L.lines.push({ text: '今天就聊到这儿，后面还有十几个老板排队连线呢。', src: 'local' }); paint(); return; }
      run(q);
    },
  });
  sheet.querySelector('#live-q').addEventListener('keydown', e => { if (e.key === 'Enter') sheet.querySelector('[data-pa="ask"]').click(); });
  run(null);
}

// ——— 账本 ———
function ledger() {
  const S = App.S; const H = S.history;
  const maxAbs = Math.max(100, ...H.map(h => Math.abs(h.profit)));
  const bars = H.map(h => { const hgt = Math.abs(h.profit) / maxAbs * 45; return `<div class="b" title="第${h.day}天 ${r0(h.profit)}" style="height:${hgt}px;background:${h.profit >= 0 ? 'var(--green)' : 'var(--bad)'};${h.profit >= 0 ? 'margin-bottom:45px' : 'margin-bottom:' + (45 - hgt) + 'px'}"></div>`; }).join('');
  const T = S.totals;
  const sheet = openModal(`${head('📒 账本')}
    <div class="kpis"><div class="kpi"><b>${yuan(T.revenue)}</b><span>累计收入</span></div><div class="kpi"><b class="${T.profit >= 0 ? 'good' : 'bad'}">${yuan(T.profit)}</b><span>累计经营利润</span></div><div class="kpi"><b>${yuan(G.netWorth(S) - (S.debtFamily || 0))}</b><span>净资产（起点 ¥10,000）</span></div></div>
    <div class="muted small" style="margin:6px 0">投资 ${yuan(T.invest)}（设备/门面/装修/加盟，算资产或沉没成本，不进每日利润）· 损耗 ${yuan(T.waste)} · 利息 ${yuan(T.interest)}</div>
    <div class="bars" style="margin-top:10px">${bars}<div class="zero" style="bottom:45px"></div></div><div class="muted small">每日利润（绿赚红亏）</div>
    <table class="ledger" style="margin-top:8px"><tr><td><b>天</b></td><td><b>价</b></td><td><b>卖/来</b></td><td><b>利润</b></td><td><b>现金</b></td></tr>
    ${H.slice().reverse().map(h => `<tr><td>${h.day}${G.WEATHER[h.weather].icon}</td><td>${h.closed ? '歇' : h.plan.price}</td><td>${r0(h.served)}/${r0(h.demand)}</td><td class="${h.profit >= 0 ? 'good' : 'bad'}">${r0(h.profit)}</td><td>${r0(h.cash)}</td></tr>`).join('')}</table>`);
  wire(sheet, {});
}

// ——— 熟客 ———
function npcs() {
  const S = App.S;
  const regs = Object.entries(S.regulars).filter(([, v]) => v >= 0.5);
  const list = Object.entries(S.npcs).filter(([, v]) => v.present && (v.visits > 0 || v.memory.length));
  const sheet = openModal(`${head('👥 熟客')}
    <div class="crowd">${regs.length ? regs.map(([g, v]) => `<span>${SEGMENTS[g].emoji}${SEGMENTS[g].name} ${r0(v)}</span>`).join('') : '<span class="muted">还没有熟客</span>'}</div>
    <div class="muted small">熟客按频率回来吃，满意就带人来，失望或涨价会流失。</div>
    ${list.length ? list.map(([id, st]) => { const n = NPCS[id]; return `<div class="card tight" style="margin:10px 0"><div class="npc-head"><div class="npc-ava">${n.emoji}</div><div><b>${n.name}</b> <span class="muted small">${esc(n.title)}</span><div class="row"><span class="muted small">信任</span><div class="trust ${st.trust < 0 ? 'neg' : ''}"><i style="width:${Math.abs(st.trust)}%"></i></div><span class="small">${r0(st.trust)}</span></div></div></div>
      ${st.promises.length ? `<div class="small" style="margin-top:4px">承诺：${st.promises.map(p => `<span class="tag ${p.broken ? 'red' : 'green'}">${esc(p.text)}${p.broken ? '（失信）' : ''}</span>`).join('')}</div>` : ''}
      <div class="memory">${st.memory.slice(-5).map(m => `第${m.day}天 ${esc(m.text)}`).join('<br>') || '—'}</div></div>`; }).join('') : '<div class="muted" style="margin-top:10px">重点顾客还没上门。</div>'}`);
  wire(sheet, {});
}

// ——— 对手 ———
function rivals() {
  const S = App.S;
  const sheet = openModal(`${head('🏪 对手情报')}
    ${S.rivals.map(r => { const h = r.history.at(-1); return `<div class="card tight" style="margin:10px 0;${r.closed ? 'opacity:.55' : ''}">
      <div class="row between"><b>${r.emoji} ${esc(r.name)} · ${CATEGORIES[r.cat].emoji}${CATEGORIES[r.cat].name}</b><span class="tag">${esc(r.title)}</span></div>
      ${r.closed ? `<div class="bad small">第 ${r.closedDay} 天关门了</div>` : `<div class="small">售价 <b>${r.price}</b> 元 · 食材 ${QUALITY[r.quality].name} · 帮工 ${r.staff} · 口碑 ${r0(r.rep)}${r.promo && r.promo.until >= S.day ? ' · <b class="warn">促销中</b>' : ''}${r.truce ? ' · <span class="tag green">错峰协议</span>' : ''}</div>
      <div class="small muted">昨天约卖 ${h ? r0(h.served) : '?'} 份${h ? `，${h.profit >= 0 ? '看起来在赚钱' : '看起来在亏钱'}` : ''}${r.lossStreak >= 3 ? `，已连亏 ${r.lossStreak} 天` : ''}</div>`}
      <div class="small muted">"${esc(r.motto)}"</div>
      ${r.lastAction ? `<div class="small">最近动作：第 ${r.lastAction.day} 天 ${esc(actName(r.lastAction.id))}</div>` : ''}
    </div>`; }).join('')}
    <div class="muted small">对手和你遵守同一套规则：有自己的现金、成本和客群，亏多了也会关门。他们看得到你的价格。</div>`);
  wire(sheet, {});
}
const actName = id => ({ cut: '降价', cut2: '大降价', raise: '涨价', promo: '搞促销', quality_up: '升级食材', quality_down: '换便宜食材', hire: '加人', fire: '减人', propose_truce: '找你谈判', exit: '关店', expand: '开第二个档口' }[id] || id);

// ——— 菜单 ———
function menu() {
  const S = App.S;
  const sheet = openModal(`${head('☰ 菜单')}
    <div class="small">种子：<b>${esc(S?.seed || '-')}</b>（同种子 = 同样的商圈、对手和事件真相）</div>
    <div class="small" style="margin-top:4px">AI：${AI.available ? `服务端可用（${esc(AI.model)}）` : `不可用（${esc(AI.reason)}）`} · 当前：${useAI() ? '<b>真实 AI</b>' : '<b>本地模拟</b>'}</div>
    ${S?.ai ? `<div class="small muted">本局 AI 调用 ${S.ai.calls || 0} 次 · 平均 ${S.ai.calls ? r0((S.ai.latencyMs || 0) / S.ai.calls) : 0} ms · 降级 ${S.ai.fallbacks || 0} 次</div>` : ''}
    ${AI.available ? `<button class="btn ghost small" style="margin-top:6px" data-pa="toggle">切换到${useAI() ? '本地模拟' : '真实 AI'}</button>` : ''}
    <div style="margin-top:14px" class="row wrap">
      ${S && S.spot && S.phase !== 'ending' ? `<button class="btn ghost" data-pa="quit">🏳️ 及时止损（收摊结算）</button>` : ''}
      <button class="btn ghost" data-pa="title">回到标题</button>
      <button class="btn ghost" data-pa="restart">重新开一局</button>
    </div>
    <div class="muted small" style="margin-top:12px">进度自动保存在本机浏览器。</div>`);
  wire(sheet, {
    toggle: () => { setMode(useAI() ? 'local' : 'ai'); closeModal(); App.render(); toast(useAI() ? '已切换：真实 AI' : '已切换：本地模拟'); },
    quit: () => { if (!confirm('现在收摊止损？设备按四成卖掉，游戏结束。')) return; S.quitDay = S.day; App.ui.endReason = 'quit'; App.ui.screen = 'ending'; save(); closeModal(); App.render(); },
    title: () => { closeModal(); App.ui.screen = 'title'; App.render(); },
    restart: () => { if (!confirm('放弃当前进度，重新开一局？')) return; clearSave(); App.S = null; closeModal(); App.ui = { screen: 'title' }; App.render(); },
  });
}

// ——— 现金为负 ———
function broke() {
  const S = App.S;
  const need = Math.ceil(-S.cash / 1000) * 1000 + 1000;
  const can = S.debt + need <= 30000;
  const sheet = openModal(`${head('💸 现金断了')}
    <div>账上 <b class="bad">${yuan(S.cash)}</b>。明天进货的钱都没有了。</div>
    <div class="muted small" style="margin-top:6px">实哥：「利润是观点，现金是事实。」</div>
    ${can ? `<button class="choice" data-pa="loan"><b>借网贷 ${yuan(need)} 续命</b><span class="hint">日息千分之一，已借 ${yuan(S.debt)}，额度 3 万</span></button>` : '<div class="bad small" style="margin-top:8px">网贷额度也用完了。</div>'}
    <button class="choice" data-pa="end"><b>认了，关门结算</b><span class="hint">设备按四成卖掉</span></button>`, { dismissable: false });
  wire(sheet, {
    loan: () => { G.borrow(S, need); const r = G.endDay(S); closeModal(); App.ui.plan = null; App.ui.screen = r === 'ending' ? 'ending' : 'morning'; save(); App.render(); },
    end: () => { App.ui.endReason = 'broke'; App.ui.screen = 'ending'; closeModal(); save(); App.render(); },
  });
}
