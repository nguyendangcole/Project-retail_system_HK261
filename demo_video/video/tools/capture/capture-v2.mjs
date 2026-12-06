// v2 capture: every case of demo_video/README.md (2026-12-04 revision) through the real storefront
// + AI backend. Stills at 2x, plus meta.json with reply text, cards (SKU from href), card boxes,
// the multimodal notice box ("Multimodal search (blend) · 4 matches") and, for cases whose target
// is not in the first 4 cards, the revealed extra cards ("Show N more" / "See all N").
//   node capture-v2.mjs <out> <demo_video/assets> [only,keys]
import fs from 'node:fs';
import path from 'node:path';
import { launch, BASE, ask, stopMotion } from './lib.mjs';

const OUT = process.argv[2];
const ASSETS = process.argv[3];
const ONLY = process.argv[4] ? process.argv[4].split(',') : null;
fs.mkdirSync(OUT, { recursive: true });
const metaFile = path.join(OUT, 'meta.json');
const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
const save = () => fs.writeFileSync(metaFile, JSON.stringify(meta, null, 2));

const EMAIL = 'demo.shopper@moda.test';
const PASS = process.env.DEMO_PASS; // the placeholder account's password, from the environment
const STATE = path.join(OUT, 'state.json');
const { browser, ctx, page } = await launch({ state: fs.existsSync(STATE) ? STATE : null });

const want = (k) => !ONLY || ONLY.includes(k);
const img = (p) => path.join(ASSETS, p);
const calmCss = '.announcement-bar *{animation:none!important;transform:none!important}*{caret-color:transparent!important}';

async function lastReply() {
  return page.evaluate(() => {
    const log = document.querySelector('[data-assistant-log]');
    const msgs = [...log.querySelectorAll('.assistant-msg')];
    const bots = msgs.filter((m) => /--bot/.test(m.className));
    const m = bots[bots.length - 1];
    if (!m) return null;
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const bubble = m.querySelector('.assistant-msg__bubble') || m;
    const cards = [...m.querySelectorAll('.assistant-card')].map((c) => {
      const href = c.querySelector('.assistant-card__title')?.getAttribute('href') || c.querySelector('a')?.getAttribute('href') || '';
      const sku = (href.match(/-([a-z0-9]+)(?:\?|$)/i) || [])[1]?.toUpperCase() || null;
      return {
        title: c.querySelector('.assistant-card__title')?.textContent.trim(),
        note: c.querySelector('.assistant-card__note')?.textContent.trim(),
        price: c.querySelector('.assistant-card__price')?.textContent.trim(),
        href,
        sku,
        box: box(c),
      };
    });
    const sys = [...log.querySelectorAll('.assistant-system')].map((s) => ({ text: s.textContent.trim(), box: box(s) }));
    const notice = sys.filter((s) => /search|Photo/i.test(s.text)).slice(-1)[0] || null;
    const users = msgs.filter((x) => /--user/.test(x.className));
    const user = users[users.length - 1];
    const reveal = [...m.querySelectorAll('.assistant-links button.assistant-link')].find((b) => /more|all/i.test(b.textContent));
    return {
      className: m.className,
      text: bubble.innerText.slice(0, 3000),
      bubble: box(bubble),
      cards,
      notice,
      user: user ? { box: box(user), photo: box(user.querySelector('.assistant-msg__photo, img')) } : null,
      reveal: reveal ? { text: reveal.textContent.trim(), box: box(reveal) } : null,
      sources: [...m.querySelectorAll('a, .assistant-chip')].filter((a) => /section|policy|§/i.test(a.textContent)).map((a) => ({ text: a.textContent.trim(), box: box(a) })),
    };
  });
}

async function scrollLog(where) {
  await page.locator('[data-assistant-log]').evaluate((el, where) => {
    if (where === 'bottom') el.scrollTop = el.scrollHeight;
    else {
      const users = [...el.querySelectorAll('.assistant-msg')].filter((m) => /user/.test(m.className));
      const a = users[users.length - 1];
      el.scrollTop = a ? a.offsetTop - 16 : 0;
    }
  }, where);
  await page.waitForTimeout(450);
}

async function freshAssistantPage() {
  await page.goto(BASE + '/assistant', { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  await stopMotion(page);
  const reset = page.locator('[data-assistant-reset]').first();
  if (await reset.isVisible()) {
    await reset.click();
    await page.waitForTimeout(800);
  }
}

async function turn(name, text, image = null, { reveal = false } = {}) {
  const shots = {};
  const r = await ask(page, text, { image, shot: path.join(OUT, name) });
  shots.typed = `${name}-typed.png`;
  shots.sent = `${name}-sent.png`;
  await scrollLog('top');
  await page.screenshot({ path: path.join(OUT, `${name}-top.png`) });
  const top = await lastReply();
  shots.top = `${name}-top.png`;
  await scrollLog('bottom');
  await page.screenshot({ path: path.join(OUT, `${name}-bottom.png`) });
  const bottom = await lastReply();
  shots.bottom = `${name}-bottom.png`;
  let more = null;
  if (reveal && bottom?.reveal) {
    await page.locator('[data-assistant-log] .assistant-msg--bot').last().locator('.assistant-links button.assistant-link').filter({ hasText: /more|all/i }).first().click();
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => [...document.querySelectorAll('[data-assistant-log] img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 30000 }).catch(() => {});
    await scrollLog('top');
    await page.screenshot({ path: path.join(OUT, `${name}-more-top.png`) });
    const moreTop = await lastReply();
    await scrollLog('bottom');
    await page.screenshot({ path: path.join(OUT, `${name}-more-bottom.png`) });
    more = { top: moreTop, bottom: await lastReply() };
    shots.moreTop = `${name}-more-top.png`;
    shots.moreBottom = `${name}-more-bottom.png`;
  }
  meta[name] = { text, image: image ? path.basename(image) : null, ms: r.ms, shots, top, bottom, more };
  save();
  const skus = (more?.bottom || bottom)?.cards?.map((c) => c.sku).join(',');
  console.log(`✓ ${name} ${r.ms}ms · ${skus} · ${top?.notice?.text || ''} · ${(top?.text || '').slice(0, 110).replace(/\n/g, ' ')}`);
  return { top, bottom, more };
}

async function step(key, fn) {
  if (!want(key)) return;
  try {
    await fn();
  } catch (e) {
    console.log(`✗ ${key}: ${e.message.split('\n')[0]}`);
    meta[`${key}__error`] = e.message.split('\n')[0];
    save();
  }
}

// ---------- store intro: home (scroll frames) + collection ----------
await step('intro', async () => {
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  await page.addStyleTag({ content: calmCss });
  const ys = [0, 620, 1240, 1860, 2480];
  for (let i = 0; i < ys.length; i++) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), ys[i]);
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(OUT, `home-s${i}.png`) });
  }
  await page.goto(BASE + '/collections/all', { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  await page.addStyleTag({ content: calmCss });
  await page.screenshot({ path: path.join(OUT, 'collection.png') });
  meta.intro = { files: ys.map((_, i) => `home-s${i}.png`).concat('collection.png') };
  save();
  console.log('✓ intro');
});

// ---------- account ----------
await step('login', async () => {
  await page.goto(BASE + '/account', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  if (/login/.test(page.url()) || (await page.locator('#LoginEmail').count())) {
    await page.goto(BASE + '/account/login', { waitUntil: 'load' });
    await page.fill('#LoginEmail', EMAIL);
    await page.fill('#LoginPassword', PASS);
    await Promise.all([page.waitForLoadState('load'), page.click('#customer_login [type=submit], #customer_login button')]);
    await page.waitForTimeout(2000);
    await page.goto(BASE + '/account', { waitUntil: 'load' });
    await page.waitForTimeout(1200);
  }
  await page.screenshot({ path: path.join(OUT, 'account.png') });
  await ctx.storageState({ path: STATE });
  meta.login = { url: page.url() };
  save();
  console.log('✓ login', page.url());
});

// ---------- composer geometry on a fresh page ----------
await step('composer', async () => {
  await freshAssistantPage();
  await page.screenshot({ path: path.join(OUT, 'assistant-empty.png') });
  meta.composer = await page.evaluate(() => {
    const i = document.querySelector('[data-assistant-input]');
    const r = i.getBoundingClientRect();
    const cs = getComputedStyle(i);
    return { x: r.x, y: r.y, w: r.width, h: r.height, font: cs.font, padL: cs.paddingLeft, color: cs.color };
  });
  save();
  console.log('✓ composer', JSON.stringify(meta.composer));
});

await step('p1', async () => {
  await freshAssistantPage();
  await turn('p1_chitchat', 'Hello! Can you help me?');
});

await step('p2', async () => {
  await freshAssistantPage();
  await turn('p2_q01', 'How many days do I have to return or exchange full-price items?');
  await turn('p2_q02', 'Can I get a refund on items discounted by 30%?');
  await turn('p2_q03', 'Can I still return an item if I already cut off the RFID tag?');
});

await step('p3', async () => {
  await freshAssistantPage();
  await turn('p3_c9', "Find me a Black Men's polo shirt in size L under 350,000 VND");
  await freshAssistantPage();
  await turn('p3_c5', "Men's polo shirt without stripes");
  await freshAssistantPage();
  await turn('p3_b1a', 'What should I wear to a job interview?');
  await freshAssistantPage();
  await turn('p3_b1b', 'What should I wear for the picnic');
});

await step('p4', async () => {
  await freshAssistantPage();
  await turn('p4_t1', 'I want to look better, recommend me something.');
  await turn('p4_t2', 'A dark-colored jacket for men under 500,000 VND');
});

await step('p5', async () => {
  await freshAssistantPage();
  await turn('p5_mixed', "Do you have men's polo shirts, and how many days do I have to return full-price items?");
});

await step('p6', async () => {
  await freshAssistantPage();
  const { top } = await turn('p6_m1007', '', img('image_search/query/M1_007_query_BCSP25F020_SV012_01.jpg'));
  const hit = (top?.cards || []).find((c) => c.sku === 'BCSP25F020') || (top?.cards || [])[0];
  if (!hit?.href) return;
  await page.goto(BASE + hit.href, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  await page.addStyleTag({ content: calmCss });
  await page.screenshot({ path: path.join(OUT, 'p6_pdp.png') });
  const sw = page.locator('label.pdp__swatch[title="Dark Blue"]');
  let swBox = null;
  if (await sw.count()) {
    swBox = await sw.boundingBox();
    await sw.click();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(OUT, 'p6_pdp_blue.png') });
  }
  const colorLine = await page.evaluate(() => {
    const el = [...document.querySelectorAll('*')].find((e) => /^Colou?r:/.test(e.textContent.trim()) && e.children.length <= 2);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { text: el.textContent.trim(), x: r.x, y: r.y, w: r.width, h: r.height };
  });
  const swatches = await page.evaluate(() => [...document.querySelectorAll('label.pdp__swatch')].map((l) => l.getAttribute('title')));
  meta.p6_pdp = { href: hit.href, swatch: swBox, colorLine, swatches };
  save();
  console.log('✓ p6 pdp', hit.href, swatches.join('/'));
});

// ---------- Part 7: all nine CIR cases (reveal more cards where the target may sit past card 4) ----------
const MM = [
  ['p7_m1', 'multimodal/query/M1_ATN7020_DDO_01.jpg', 'Find the red t-shirt the model is wearing.', true],
  ['p7_m2', 'multimodal/query/M2_002_query_ACN6010_GXM_01.jpg', "Find a similar women's sun protection jacket but in blue color.", false],
  ['p7_m3', 'multimodal/query/M3_010_query_AKM7018_DEN_10.jpg', 'Same black style and polyester fabric, but as a jacket.', false],
  ['p7_m4a', 'multimodal/query/M4_014_query_AKM5037_XTH_01.jpg', 'Find a similar item but in black color, designed as a bomber jacket.', true],
  ['p7_m4b', 'multimodal/query/M4_018_query_AKM7015_TIT_12.jpg', 'Find a similar item but in black color, designed as a jacket, tailored for kids.', false],
  ['p7_diff', 'multimodal/query/DiffColor_query_AKM7018_DEN_10.jpg', 'Find me a similar product but in a different color', false],
  ['p7_limit', 'multimodal/query/KCPJ25F038_f060.jpg', 'Find a similar black hooded puffer jacket for kids.', true],
  ['p7_m1003', 'multimodal/query/M1_003_query_APM7440.jpg', 'Find the black polo shirt the model is wearing.', false],
  ['p7_m1010', 'multimodal/query/M1_010_query_BTN7006.jpg', 'Find the dark blue lounge set the model is wearing.', true],
];
for (const [k, file, text, reveal] of MM) {
  await step(k, async () => {
    await freshAssistantPage();
    await turn(k, text, img(file), { reveal });
  });
}

// ---------- Part 0: saved chats, captured last so the list holds this run's chats ----------
await step('p0', async () => {
  await page.goto(BASE + '/collections/all', { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  await page.addStyleTag({ content: calmCss });
  await page.evaluate(() => { try { sessionStorage.clear(); } catch {} });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(2500);
  await page.addStyleTag({ content: calmCss });
  await page.screenshot({ path: path.join(OUT, 'p0_a_page.png') });
  await page.click('[data-assistant-toggle]');
  await page.waitForTimeout(1200);
  const dock = page.locator('[data-assistant-dock]');
  if ((await dock.isVisible()) && (await dock.getAttribute('aria-pressed')) !== 'true') {
    await dock.click();
    await page.waitForTimeout(1200);
  }
  await page.screenshot({ path: path.join(OUT, 'p0_b_docked.png') });
  const btn = page.locator('[data-assistant-past-btn]');
  const btnBox = await btn.boundingBox();
  await btn.click();
  await page.waitForSelector('.assistant__past-item', { timeout: 20000 });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(OUT, 'p0_c_past.png') });
  const items = await page.evaluate(() => [...document.querySelectorAll('.assistant__past-item')].map((el) => {
    const r = el.getBoundingClientRect();
    const d = el.querySelector('.assistant__past-delete');
    const b = d ? d.getBoundingClientRect() : null;
    return { name: el.querySelector('.assistant__past-name')?.textContent.trim(), meta: el.querySelector('.assistant__past-meta')?.textContent.trim(), x: r.x, y: r.y, w: r.width, h: r.height, del: b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null };
  }));
  const panel = await page.evaluate(() => { const p = document.querySelector('#AssistantPast, [data-assistant-past]'); if (!p) return null; const r = p.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  let idx = items.findIndex((i) => /interview/i.test(i.name || ''));
  if (idx < 0) idx = Math.min(2, items.length - 1);
  const target = items[idx];
  await page.locator('.assistant__past-item').nth(idx).locator('.assistant__past-open, button, a').first().click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, 'p0_d_reopened.png') });
  const reset = page.locator('[data-assistant-reset]');
  const resetBox = await reset.boundingBox();
  await reset.click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'p0_e_newchat.png') });
  meta.p0 = { items, panel, btnBox, resetBox, reopened: target };
  save();
  console.log('✓ p0 saved chats:', items.length, 'reopened', target?.name);
});

await browser.close();
console.log('done');
