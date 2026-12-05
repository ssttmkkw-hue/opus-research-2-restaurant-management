// UI 端到端试玩：手机视口下用真实界面打完一局，收集报错和截图
// 用法：node tools/playtest-ui.mjs [seed] [outDir] [strategy]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
import fs from 'node:fs';
const seed = process.argv[2] || 'ui-test-1';
const out = process.argv[3] || 'playtest-output';
const strat = process.argv[4] || 'normal';
const catPick = process.argv[5] || 'zhujiao';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('dialog', d => d.accept());
const base = process.env.URL || 'http://localhost:8787/';
await page.goto(base);
await page.evaluate(() => localStorage.clear());
await page.reload();
const shot = async (name) => page.screenshot({ path: `${out}/${name}.png`, fullPage: false });
const click = async (sel) => { await page.locator(sel).first().click(); await page.waitForTimeout(120); };
await page.waitForSelector('[data-act="new"]');
await shot('00-title');
await page.evaluate(s => { const d = document.querySelector('details'); d.open = true; document.getElementById('seed').value = s; }, seed);
await click('[data-act="new"]');
await page.waitForSelector('#pano');
// 转一圈：拖动全景，点几栋建筑，切时段
const box = await page.locator('#pano').boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + 100); await page.mouse.down(); await page.mouse.move(box.x + 40, box.y + 100, { steps: 8 }); await page.mouse.up();
for (const t of ['morning', 'lunch', 'night']) {
  await click(`[data-act="time"][data-t="${t}"]`);
  const b = page.locator('#pano .bldg').nth(4); const bb = await b.boundingBox();
  if (bb && bb.x > 0 && bb.x < 390) { await page.mouse.click(bb.x + 10, bb.y + 10); await page.waitForTimeout(150); }
}
await shot('01-scout');
await click(`[data-act="cat"][data-c="${catPick}"]`);
await click('[data-act="scout-diag"]');
await page.waitForTimeout(3500);
await shot('02-scout-live');
await page.click('[data-close]');
await click('[data-act="open-shop"]');
let day = 0, guard = 0, lastDay = -1, same = 0;
while (guard++ < 400) {
  const scr = await page.evaluate(() => document.getElementById('app').dataset.screen);
  if (scr === 'ending') break;
  if (await page.locator('#modal-root .sheet').count()) {
    // 破产面板等
    const loan = page.locator('[data-pa="loan"]'); if (await loan.count()) { await loan.click(); continue; }
    const end = page.locator('[data-pa="end"]'); if (await end.count()) { await end.click(); continue; }
    await page.click('[data-close]').catch(() => {}); continue;
  }
  if (scr === 'morning') {
    day = await page.evaluate(() => window.__game.App.S.day);
    if (day === lastDay) { if (++same > 12) { errors.push('stuck in morning day ' + day); await shot('stuck'); break; } } else { same = 0; lastDay = day; }
    if (day === 1) await shot('03-morning-d1');
    const ev = page.locator('[data-act="ev-choice"]');
    if (await ev.count()) {
      if (day < 4) await shot(`ev-d${day}`);
      // 选一个非 consult 的选项（尽量第二个），偶尔看直播
      const n = await ev.count();
      let idx = n > 1 ? 1 : 0;
      for (let i = 0; i < n; i++) { const t = await ev.nth(i).innerText(); if (/实哥/.test(t)) { if (day % 2) { await ev.nth(i).click(); await page.waitForTimeout(2500); await shot(`ev-live-d${day}`); await page.click('[data-close]'); } } }
      for (let i = 0; i < n; i++) { const t = await ev.nth(i).innerText(); if (!/实哥/.test(t)) { idx = i; if (i >= 1) break; } }
      await ev.nth(idx).click(); continue;
    }
    if (await page.locator('[data-act="ev-ack"]').count()) { await click('[data-act="ev-ack"]'); continue; }
    if (day === 3) { await click('[data-act="panel"][data-p="creative"]'); await page.fill('#idea', '给附近健身房的人做高蛋白套餐'); await click('[data-pa="submit"]'); await page.waitForTimeout(400); await shot('04-creative'); if (await page.locator('[data-pa="adopt"]').count()) await click('[data-pa="adopt"]'); else await page.click('[data-close]'); }
    if (day === 6) { const l = page.locator('[data-act="live"]'); if (await l.count() && await l.isEnabled()) { await l.click(); await page.waitForTimeout(4000); await shot('05-live'); await page.click('[data-close]'); } }
    if (day === 8) { await click('[data-act="panel"][data-p="upgrade"]'); await shot('06-upgrade'); const h = page.locator('[data-pa="buy"][data-id="hire"]'); if (await h.count()) await h.click(); else await page.click('[data-close]'); }
    if (day === 12) { await click('[data-act="panel"][data-p="rivals"]'); await shot('07-rivals'); await page.click('[data-close]'); await click('[data-act="panel"][data-p="ledger"]'); await shot('08-ledger'); await page.click('[data-close]'); }
    // 备货：按建议
    const sug = page.locator('[data-act="stock-set"]'); if (await sug.count()) await sug.last().click();
    if (strat === 'cheap' && day === 1) { for (let i = 0; i < 3; i++) await click('[data-act="price"][data-d="-1"]'); }
    await click('[data-act="go"]');
    continue;
  }
  if (scr === 'business') {
    if (day === 1) { await page.waitForTimeout(2500); await shot('09-business'); }
    await click('[data-act="skip-anim"]'); continue;
  }
  if (scr === 'visit') {
    await page.waitForTimeout(200);
    if (day < 10) await shot(`visit-d${day}`);
    const opt = page.locator('[data-act="npc-opt"]');
    if (await opt.count()) { await opt.first().click(); await page.waitForTimeout(200); }
    const commit = page.locator('[data-act="npc-commit"]'); if (await commit.count()) await commit.click();
    const done = page.locator('[data-act="visit-done"]');
    if (await done.isEnabled()) await done.click();
    else { errors.push(`visit stuck day ${day}`); const html = await page.locator('#app').innerHTML(); fs.writeFileSync(`${out}/stuck.html`, html); break; }
    continue;
  }
  if (scr === 'evening') {
    if (day === 1 || day === 10) await shot(`10-evening-d${day}`);
    await click('[data-act="next-day"]'); continue;
  }
  errors.push('unknown screen ' + scr); break;
}
await page.waitForTimeout(500);
await shot('11-ending');
await page.screenshot({ path: `${out}/11-ending-full.png`, fullPage: true });
const summary = await page.evaluate(() => { const S = window.__game.App.S; return S?.ending ? { grade: S.ending.grade, title: S.ending.main.name, gain: S.ending.gain, days: S.ending.days, reason: S.ending.reason } : null; });
console.log(JSON.stringify({ seed, strat, summary, errors }, null, 1));
await browser.close();
