// RFID part: the real /kiosk page driven by its built-in simulator, with two real registered tags.
import fs from 'node:fs';
import { chromium } from 'playwright';
const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
const A = 'E28069150000502A18A4CD8D'; // real tag → Women's tweed jacket, XL, Light Blue
const B = 'E28069150000402A18A4818D'; // real tag → Women's sun-protective jacket, L, Grey
const meta = { A, B, steps: {} };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
await page.goto('http://localhost:3000/kiosk', { waitUntil: 'networkidle' });
await page.addStyleTag({ content: '*{caret-color:transparent!important}' });
await page.click('[data-kiosk-lang="en"]');
await page.waitForTimeout(800);

async function boxes() {
  return page.evaluate(() => {
    const out = {};
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden' && e.offsetParent !== null; };
    let n = 0;
    document.querySelectorAll('[class*="kiosk"], [data-kiosk-log], [data-kiosk-chat], .assistant-msg, .assistant-card, button').forEach((e) => {
      if (!vis(e)) return;
      const r = e.getBoundingClientRect();
      const key = (e.className && typeof e.className === 'string' ? e.className.split(' ')[0] : e.tagName.toLowerCase()) + '#' + n++;
      out[key] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), t: (e.innerText || '').trim().slice(0, 90).replace(/\s+/g, ' ') };
    });
    return out;
  });
}
async function shot(name, extra = {}) {
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await page.mouse.move(1179, 819);
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  meta.steps[name] = { at: Date.now(), state: await page.$eval('[data-kiosk-app]', (e) => e.dataset.state), boxes: await boxes(), ...extra };
  fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify(meta, null, 1));
}
async function openSim() {
  await page.click('[data-kiosk-sim-open]');
  await page.waitForSelector('.kiosk-sim__item', { timeout: 60000 });
  await page.waitForTimeout(300);
}
async function mode(m) { await page.click(`[data-kiosk-sim-mode="${m}"]`); await page.waitForTimeout(200); }
async function epc(e) {
  const f = page.locator('[data-kiosk-sim-epc]');
  await f.locator('input').fill(e);
  await f.locator('button, [type=submit]').first().click();
}
const titleIs = (re) => page.waitForFunction((src) => { const t = document.querySelector('.kiosk-info__title'); const busy = /Reading tag/.test(document.querySelector('[data-kiosk-stage]')?.innerText || ''); return t && new RegExp(src).test(t.textContent) && !busy && [...document.querySelectorAll('[data-kiosk-stage] img')].every((i) => i.complete); }, re, { timeout: 90000 });
const logHas = (re) => page.waitForFunction((src) => [...document.querySelectorAll('[data-kiosk-log-list] li')].some((l) => new RegExp(src).test(l.innerText)), re, { timeout: 30000 });
const logRows = () => page.$$eval('[data-kiosk-log-list] li', (ls) => ls.map((l) => l.innerText.replace(/\s+/g, ' ').trim()));

await shot('k01-idle');
// warm-up: place and lift A once so the product API is compiled, then start over
await openSim(); await mode('place'); await epc(A);
await page.waitForFunction(() => document.querySelector('[data-kiosk-app]').dataset.state === 'product', null, { timeout: 60000 });
await openSim(); await page.click('[data-kiosk-sim-clear]');
await page.waitForTimeout(2500);
await page.click('[data-kiosk-home]').catch(() => {});
await page.waitForTimeout(1500);
await page.click('[data-kiosk-lang="en"]').catch(() => {});
await page.waitForTimeout(500);
await shot('k02-idle-again');

// 1. place A, time it
await openSim(); await mode('place');
await page.screenshot({ path: `${OUT}/k03-sim-sheet.png` });
const t0 = Date.now();
await epc(A);
await page.waitForFunction(() => document.querySelector('[data-kiosk-app]').dataset.state === 'product', null, { timeout: 60000 });
const placeMs = Date.now() - t0;
await titleIs('tweed');
await page.waitForTimeout(1200);
await shot('k04-product-A', { placeMs });
console.log('place → product ms', placeMs);

// 2. ask the assistant
const chip = page.locator('button', { hasText: 'What goes with this?' }).first();
await chip.click();
await page.waitForTimeout(600);
await shot('k05-chat-sent');
await page.waitForFunction(() => !document.querySelector('[data-assistant]')?.classList.contains('is-busy'), null, { timeout: 120000 }).catch(() => {});
await page.waitForTimeout(2500);
await page.locator('[data-assistant-log]').evaluate((el) => { const u = [...el.querySelectorAll('.assistant-msg--user')].pop(); if (u) el.scrollTop = u.offsetTop - 16; });
await page.waitForTimeout(500);
await shot('k06-chat-answer', { reply: await page.$$eval('.assistant-msg', (ms) => ms.map((m) => m.className + ' :: ' + m.innerText.replace(/\s+/g, ' ').slice(0, 400))) });

// 3. reader log on, then swipe B
await openSim();
const logBtn = page.locator('[data-kiosk-sim-open] ~ *, [data-kiosk-sheet] [data-kiosk-log-toggle]').first();
await page.locator('[data-kiosk-sheet] [data-kiosk-log-toggle]').first().click().catch(async () => { await page.locator('[data-kiosk-log-toggle]').first().click(); });
await page.waitForTimeout(300);
await mode('swipe');
await page.screenshot({ path: `${OUT}/k07-sim-swipe.png` });
await epc(B);
await logHas('swept past');
await page.waitForTimeout(800);
await shot('k08-swipe-B', { log: await logRows() });

// 4. hang C nearby (a simulator demo tag)
await openSim(); await mode('nearby');
await page.fill('[data-kiosk-sim-search]', 'AKM7011');
await page.waitForTimeout(700);
await page.locator('.kiosk-sim__item').first().locator('button[data-sim-epc]').nth(1).click();
await logHas('Weak signal');
await page.waitForTimeout(800);
await shot('k09-nearby-C', { log: await logRows() });

// 5. place B for real
await openSim(); await mode('place'); await epc(B);
await titleIs('sun-protective');
await page.waitForTimeout(1200);
await shot('k10-place-B', { log: await logRows() });

// 6. lift A
await openSim(); await mode('place'); await epc(A);
await page.click('[data-kiosk-close]').catch(() => {});
await page.keyboard.press('Escape').catch(() => {});
await logHas('^Lifted');
await page.waitForTimeout(800);
await shot('k12-lift-A', { log: await logRows() });
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify(meta, null, 1));
await browser.close();
