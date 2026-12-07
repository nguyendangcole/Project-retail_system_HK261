// Shared helpers for driving the MODA assistant in a real browser and taking stills.
import { chromium } from 'playwright';

export const BASE = 'http://localhost:3000';

export async function launch({ width = 1440, height = 810, scale = 2, state = null } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, ...(state ? { storageState: state } : {}) });
  // Freeze the hero carousel and marquee so stills are stable.
  await ctx.addInitScript(() => {
    window.__freeze = true;
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  return { browser, ctx, page };
}

export async function stopMotion(page) {
  await page.addStyleTag({
    content: `*{animation-play-state:paused!important;caret-color:transparent!important}
      .announcement-bar *{animation:none!important;transform:none!important}`,
  });
}

export async function openChat(page, mode = 'dock') {
  const open = await page.$('[data-assistant].is-open');
  if (!open) await page.click('[data-assistant-toggle]');
  await page.waitForTimeout(600);
  if (mode === 'dock') {
    const b = await page.$('[data-assistant-dock]');
    if (b && (await b.getAttribute('aria-pressed')) !== 'true') await b.click();
  } else if (mode === 'expand') {
    const b = await page.$('[data-assistant-expand]');
    if (b && (await b.getAttribute('aria-pressed')) !== 'true') await b.click();
  }
  await page.waitForTimeout(700);
}

export async function waitImages(page) {
  await page.waitForFunction(
    () => [...document.querySelectorAll('[data-assistant-log] img')].every((i) => i.complete && i.naturalWidth > 0),
    null,
    { timeout: 60000 },
  ).catch(() => {});
}

/** Type a message (optionally with a photo), send it and wait for the reply. Returns timing info. */
export async function ask(page, text, { image = null, shot = null, typeDelay = 18 } = {}) {
  if (image) {
    await page.setInputFiles('[data-assistant-file]', image);
    await page.waitForFunction(() => !document.querySelector('[data-assistant]').textContent.includes('Preparing your photo'), null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1200);
  }
  const input = page.locator('[data-assistant-input]');
  await input.click();
  await input.fill('');
  if (text) await input.pressSequentially(text, { delay: typeDelay });
  if (shot) await page.screenshot({ path: `${shot}-typed.png` });
  const t0 = Date.now();
  await input.press('Enter');
  await page.waitForTimeout(700);
  if (shot) await page.screenshot({ path: `${shot}-sent.png` });
  await page.waitForFunction(() => !document.querySelector('[data-assistant]').classList.contains('is-busy'), null, { timeout: 240000 });
  const ms = Date.now() - t0;
  await page.waitForTimeout(900);
  await waitImages(page);
  await page.waitForTimeout(500);
  return { ms };
}

/** Screenshots of the reply: scrolled to the start of the last bot turn, then to the bottom. */
export async function shootReply(page, shot) {
  const log = page.locator('[data-assistant-log]');
  await log.evaluate((el) => {
    const kids = [...el.children];
    // last user message = the turn we just asked; scroll so it sits at the top
    const users = kids.filter((k) => /user|me|--out|from-user/i.test(k.className) || k.getAttribute('data-role') === 'user');
    const anchor = users.length ? users[users.length - 1] : kids[Math.max(0, kids.length - 2)];
    if (anchor) el.scrollTop = anchor.offsetTop - 12;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shot}-reply-top.png` });
  await log.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shot}-reply-bottom.png` });
}

/** The whole chat log as one tall image (log height unclamped for the shot). */
export async function shootLogTall(page, file) {
  const log = page.locator('[data-assistant-log]');
  const prev = await log.evaluate((el) => {
    const s = { h: el.style.height, mh: el.style.maxHeight, o: el.style.overflow, f: el.style.flex };
    el.style.height = 'auto'; el.style.maxHeight = 'none'; el.style.overflow = 'visible'; el.style.flex = 'none';
    return s;
  });
  await page.waitForTimeout(300);
  await log.screenshot({ path: file });
  await log.evaluate((el, s) => { el.style.height = s.h; el.style.maxHeight = s.mh; el.style.overflow = s.o; el.style.flex = s.f; }, prev);
}
