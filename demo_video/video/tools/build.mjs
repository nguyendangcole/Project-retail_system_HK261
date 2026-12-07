#!/usr/bin/env node
/**
 * Builds the HyperFrames project for the MODA demo film from three sources:
 *   narration.json            what is said, scene by scene
 *   assets/voice/final.json   how long each line really is (VoxCPM2 clips)
 *   data/captures.json        what the real storefront showed (card boxes, replies) and, under
 *                             `live`, the backend facts the film states (tools/captures-from-meta.mjs)
 * and writes index.html, compositions/s01…s14.html and compositions/captions.html.
 * The voice is the clock: every beat is placed on the line that names it.
 *
 *   node tools/build.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const exists = (p) => fs.existsSync(path.join(ROOT, p));
const nar = rd('narration.json');
const cap = rd('data/captures.json');
const RF = rd('data/rfid.json'); // part 8: the real tag and the kiosk's read rules (../video-rfid capture, 2026-12-06)
const voice = exists('assets/voice/final.json') ? rd('assets/voice/final.json') : {};
const f3 = (n) => Math.round(n * 1000) / 1000;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const words = (s) => (s.match(/[A-Za-z0-9'’]+/g) || []).length;

const RED = '#E11D48';
const INK = '#111111';
const PAPER = '#F4F1EB';

/* ------------------------------------------------------------------ */
/* Timing: the voice is the clock                                      */
/* ------------------------------------------------------------------ */
const TIMING = {
  s01: { lead: 0.5, tail: 0.7 },
  s02: { lead: 0.25, gap: 0.4, post: { s02_a: 0.45 }, tail: 1.4 },
  s04: { lead: 0.6, post: { s04_a: 1.6 }, tail: 0.8 },
  s05: { lead: 0.4, gap: 0.4, tail: 2.45 },
  s06: { lead: 0.4, gap: 0.4, post: { s06_a: 1.1, s06_b: 0.6 }, tail: 6.8 },
  s07: { lead: 0.4, gap: 0.4, post: { s07_a: 0.8, s07_b: 2.9, s07_c: 1.8, s07_d: 0.8 }, tail: 1.2 },
  s08: { lead: 0.4, post: { s08_a: 4.6 }, tail: 0.7 },
  s09: { lead: 0.4, gap: 0.4, post: { s09_a: 0.8 }, tail: 3.6 },
  s10: { lead: 0.4, gap: 0.4, post: { s10_a: 0.45, s10_b: 0.8 }, tail: 0.6 },
  s11: { lead: 0.4, gap: 0.4, tail: 1.4 },
  s12: { lead: 0.6, gap: 0.5, post: { s12_a: 1.129 }, tail: 1.4 },
  s13: { lead: 0.4, gap: 0.4, post: { s13_a: 0.3, s13_c: 0.9, s13_d: 1.0 }, tail: 1.8 },
  s15: { lead: 0.4, gap: 0.4, post: { s15_a: 0.5, s15_b: 0.75, s15_c: 0.65 }, tail: 1.5 },
  s14: { lead: 0.5, tail: 2.6 },
};

const durOf = (id, text) => (voice[id] ? voice[id].duration : words(text) / 2.85 + 0.3);
const SCENES = [];
let clock = 0;
for (const s of nar.scenes) {
  const cfg = TIMING[s.id];
  const gap = cfg.gap ?? 0.4;
  let t = cfg.lead;
  const T = {};
  s.lines.forEach((l, i) => {
    const d = durOf(l.id, l.text);
    T[l.id] = { start: f3(t), end: f3(t + d), dur: f3(d), text: l.text };
    t += d + (i === s.lines.length - 1 ? 0 : cfg.post?.[l.id] ?? gap);
  });
  const dur = f3(t + cfg.tail);
  SCENES.push({ id: s.id, name: s.name, start: f3(clock), dur, T });
  clock += dur;
}
const TOTAL = f3(clock);

/** Time a phrase is spoken: start + duration × (its char offset / line length). */
function at(T, lineId, phrase = null, frac = null) {
  const L = T[lineId];
  if (!L) throw new Error(`no line ${lineId}`);
  if (frac != null) return f3(L.start + L.dur * frac);
  if (!phrase) return L.start;
  const i = L.text.toLowerCase().indexOf(phrase.toLowerCase());
  if (i < 0) throw new Error(`phrase "${phrase}" not in ${lineId}`);
  return f3(L.start + L.dur * (i / L.text.length) * 0.97);
}

/* ------------------------------------------------------------------ */
/* Shared styles                                                        */
/* ------------------------------------------------------------------ */
const BASE_CSS = `
#root{position:absolute;inset:0;overflow:hidden;background:${PAPER};font-family:Inter,sans-serif;color:${INK}}
#root *{box-sizing:border-box}
.abs{position:absolute}
.eyebrow{position:absolute;font:700 22px/1 'JetBrains Mono',monospace;letter-spacing:.16em;text-transform:uppercase;color:${RED}}
.h1{position:absolute;font:800 78px/1.02 Inter,sans-serif;letter-spacing:-.035em;color:${INK}}
.h2{position:absolute;font:700 46px/1.12 Inter,sans-serif;letter-spacing:-.02em}
.lab{font:700 21px/1 'JetBrains Mono',monospace;letter-spacing:.14em;text-transform:uppercase;color:#6b665e}
.pill{position:absolute;display:flex;align-items:center;gap:16px;background:${INK};color:#fff;border-radius:22px;padding:22px 30px;font:500 34px/1.25 Inter,sans-serif;box-shadow:0 18px 40px rgba(17,17,17,.18)}
.pill .tx{white-space:nowrap}
.pill .ic{width:34px;height:34px;flex:0 0 34px;border-radius:50%;background:${RED};display:flex;align-items:center;justify-content:center}
.chip{position:absolute;display:flex;align-items:center;gap:10px;border-radius:14px;padding:12px 18px;font:600 24px/1 'JetBrains Mono',monospace;background:#fff;color:${INK};border:2px solid ${INK};white-space:nowrap}
.chip.red{background:${RED};border-color:${RED};color:#fff}
.chip.dim{border-color:#cfc9bf;color:#a39d93}
.card{position:absolute;background:#fff;border-radius:22px;box-shadow:0 22px 54px rgba(17,17,17,.13),0 2px 6px rgba(17,17,17,.06)}
.polaroid{position:absolute;background:#fff;padding:14px 14px 0;border-radius:18px;box-shadow:0 24px 60px rgba(17,17,17,.18)}
.polaroid img{display:block;width:100%;border-radius:10px;object-fit:cover}
.polaroid .cap{font:700 20px/1 'JetBrains Mono',monospace;letter-spacing:.08em;text-transform:uppercase;color:#6b665e;padding:14px 4px 16px}
.win{position:absolute;border-radius:18px;overflow:hidden;background:#fff;box-shadow:0 34px 90px rgba(17,17,17,.22),0 0 0 1px rgba(17,17,17,.08)}
.win-bar{height:36px;background:#EAE6DF;display:flex;align-items:center;gap:8px;padding:0 16px}
.win-bar i{display:block;width:12px;height:12px;border-radius:50%;background:#d4cfc6}
.win-url{margin-left:18px;width:520px;height:24px;border-radius:7px;background:#fff;font:500 14px/24px Inter,sans-serif;color:#57534d;padding:0 12px;white-space:nowrap;overflow:hidden}
.view{position:relative;overflow:hidden;background:#fff}
.cam{position:absolute;left:0;top:0;width:1440px;height:810px;transform-origin:0 0}
.cam img{position:absolute;left:0;top:0;width:1440px;height:810px}
.ov{position:absolute;inset:0;pointer-events:none}
.hl{position:absolute;border:4px solid ${RED};border-radius:16px;box-shadow:0 0 0 7px rgba(225,29,72,.16)}
.hl b{position:absolute;left:-4px;bottom:calc(100% + 10px);white-space:nowrap;background:${RED};color:#fff;font:700 22px/1 Inter,sans-serif;padding:10px 14px;border-radius:10px}
.hl.below b{bottom:auto;top:calc(100% + 10px)}
.hl.r b{left:auto;right:-4px}
.note{position:absolute;background:${INK};color:#fff;border-radius:16px;padding:16px 22px;font:600 26px/1.3 Inter,sans-serif;box-shadow:0 14px 34px rgba(0,0,0,.28);white-space:nowrap}
.note em{font-style:normal;color:#FF8FA8}
.note small{display:block;font:500 19px/1.3 'JetBrains Mono',monospace;color:#bdb6ab;margin-top:6px}
.cover{position:absolute;background:#fff;transform-origin:100% 50%}
.crop{position:absolute;overflow:hidden;border-radius:16px;background:#fff;box-shadow:0 18px 44px rgba(17,17,17,.15)}
.crop img{position:absolute;max-width:none}
.tag{position:absolute;font:700 20px/1 'JetBrains Mono',monospace;letter-spacing:.06em;padding:9px 12px;border-radius:9px;background:${RED};color:#fff;white-space:nowrap}
.tag.ink{background:${INK}}
.arrow{position:absolute;height:4px;background:${INK};transform-origin:0 50%}
.w{display:inline-block}
`;

/* ------------------------------------------------------------------ */
/* Scene context                                                        */
/* ------------------------------------------------------------------ */
const SFX = []; // { file, t (abs), vol }
function ctxFor(sc) {
  let n = 0;
  const c = {
    id: sc.id,
    T: sc.T,
    dur: sc.dur,
    html: [],
    css: [],
    js: [],
    uid: (p = 'e') => `${sc.id}-${p}${n++}`,
    at: (line, phrase, frac) => at(sc.T, line, phrase, frac),
    sfx: (file, t, vol = 0.45) => SFX.push({ file, t: f3(sc.start + t), vol }),
    add: (h) => c.html.push(h),
    tw: (s) => c.js.push(s),
    // pacing reports: the scene must last until t; a beat runs `late` s after the line it goes with
    need: (t, what = '') => { if (t > (c.needT ?? 0)) { c.needT = f3(t); c.needWhat = what; } },
    lag: (line, planned, actual) => {
      if (actual - planned > 0.25) PACE.push(`  ~ ${sc.id}: "${line}" beat runs ${f3(actual - planned)}s after its line → add post before ${line}`);
      else if (planned - actual > 0.3) SLACK.push(`  · ${sc.id}: ${f3(planned - actual)}s spare before ${line}`);
    },
  };
  // animation verbs
  c.show = (sel, t, d = 0.35, from = '{}') => c.tw(`tl.fromTo(${q(sel)},Object.assign({opacity:0},${from}),{opacity:1,x:0,y:0,scale:1,duration:${d},ease:"power3.out"},${f3(t)});`);
  c.rise = (sel, t, d = 0.7, dy = 46) => c.tw(`tl.fromTo(${q(sel)},{opacity:0,y:${dy}},{opacity:1,y:0,duration:${d},ease:"expo.out"},${f3(t)});`);
  c.blurIn = (sel, t, d = 0.2, stagger = 0) =>
    c.tw(`tl.fromTo(${q(sel)},{opacity:0,filter:"blur(8px)"},{opacity:1,filter:"blur(0px)",duration:${d},ease:"power2.out"${stagger ? `,stagger:${stagger}` : ''}},${f3(t)});`);
  c.pop = (sel, t, d = 0.42) => c.tw(`tl.fromTo(${q(sel)},{opacity:0,scale:.82},{opacity:1,scale:1,duration:${d},ease:"back.out(1.5)"},${f3(t)});`);
  c.out = (sel, t, d = 0.22) => c.tw(`tl.to(${q(sel)},{opacity:0,duration:${d},ease:"power2.in"},${f3(t)});`);
  c.outBlur = (sel, t, d = 0.22) => c.tw(`tl.to(${q(sel)},{opacity:0,filter:"blur(8px)",duration:${d},ease:"power2.in"},${f3(t)});`);
  c.set = (sel, props, t) => c.tw(`tl.set(${q(sel)},${props},${f3(t)});`);
  c.to = (sel, props, t) => c.tw(`tl.to(${q(sel)},${props},${f3(t)});`);
  return c;
}
const q = (sel) => JSON.stringify(sel);

/** Typed text inside a pill: revealed left→right in character steps. */
function pill(c, { id, text, x, y, size = 34, maxW = null, icon = true }) {
  c.add(
    `<div class="pill" id="${id}" style="left:${x}px;top:${y}px;font-size:${size}px;opacity:0">${icon ? `<span class="ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M12 2.5 14.2 9 21 11.5l-6.8 2.5L12 20.5 9.8 14 3 11.5 9.8 9 12 2.5Z"/></svg></span>` : ''}<span class="tx" id="${id}-tx"${maxW ? ` style="white-space:normal;max-width:${maxW}px"` : ''}>${esc(text)}</span></div>`,
  );
}
function typePill(c, id, text, t, cps = 30) {
  const n = text.length;
  const d = f3(Math.min(2.6, n / cps));
  c.show(`#${id}`, t, 0.3, '{y:24}');
  c.tw(`tl.fromTo("#${id}-tx",{clipPath:"inset(0 100% 0 0)"},{clipPath:"inset(0 0% 0 0)",duration:${d},ease:"steps(${n})"},${f3(t + 0.15)});`);
  return f3(t + 0.15 + d);
}

/* ---------------- browser window with real screenshots ---------------- */
function win(c, { key, x, y, vw, url, shots, z = 5 }) {
  const vh = Math.round((vw * 810) / 1440);
  const b = vw / 1440;
  const w = { key, x, y, vw, vh, b, st: { s: b, x: 0, y: 0 }, shots, id: `${c.id}-${key}`, ov: [], moves: [], swaps: [], hls: [] };
  w.img = (i) => `#${w.id}-i${i}`;
  c.add(`<div class="win" id="${w.id}" style="left:${x}px;top:${y}px;width:${vw}px;height:${vh + 36}px;z-index:${z};opacity:0">
  <div class="win-bar"><i></i><i></i><i></i><div class="win-url" id="${w.id}-url">${esc(url)}</div></div>
  <div class="view" style="width:${vw}px;height:${vh}px">
    <div class="cam" id="${w.id}-cam">${shots.map((s, i) => `<img id="${w.id}-i${i}" src="assets/ui/${s}.jpg" alt="" style="opacity:${i ? 0 : 1}">`).join('')}</div>
    <div class="ov" id="${w.id}-ov">@@OV:${w.id}@@</div>
  </div></div>`);
  c.tw(`tl.set("#${w.id}-cam",{scale:${f3(b)},x:0,y:0},0);`);
  c.wins = c.wins || {};
  c.wins[w.id] = w;
  return w;
}
/** Camera target for a css rect (in the 1440×810 capture). */
function camFor(w, r, maxS = 2.1) {
  if (!r) return { s: w.b, x: 0, y: 0 };
  let s = Math.min(w.vw / r.w, w.vh / r.h);
  s = Math.max(w.b, Math.min(s, maxS * w.b));
  let x = w.vw / 2 - (r.x + r.w / 2) * s;
  let y = w.vh / 2 - (r.y + r.h / 2) * s;
  x = Math.min(0, Math.max(w.vw - 1440 * s, x));
  y = Math.min(0, Math.max(w.vh - 810 * s, y));
  return { s: f3(s), x: f3(x), y: f3(y) };
}
/* Camera and highlight boxes move as one (review of the 3:59 cut): the camera reaches its framing
   and settles, then the box appears; the box fades out before the camera moves on or the screen
   changes. Camera moves run a little slower than in the first cuts. */
const CAM_PACE = 1.15;
const HL_IN = 0.4, HL_OUT = 0.3, HL_SETTLE = 0.08;
const HL_REPORT = [];
const PACE = [];
const SLACK = [];
function cam(c, w, r, t, d = 0.9, maxS) {
  const st = camFor(w, r, maxS);
  d = f3(d * CAM_PACE);
  w.st = st;
  w.moves.push({ t: f3(t), d, st });
  c.tw(`tl.to("#${w.id}-cam",{scale:${st.s},x:${st.x},y:${st.y},duration:${d},ease:"power2.inOut"},${f3(t)});`);
}
function swap(c, w, from, to, t, d = 0.28) {
  w.swaps.push({ t: f3(t), d });
  c.tw(`tl.to(${q(w.img(to))},{opacity:1,duration:${d},ease:"power1.inOut"},${f3(t)});`);
  if (from != null) c.tw(`tl.set(${q(w.img(from))},{opacity:0},${f3(t + d + 0.01)});`);
}
/** A highlight box over a css rect, placed for the camera state it will appear under.
 *  Recorded here; closeWins() times it against the window's camera moves and screen swaps. */
function hl(c, w, r, label, t, t2, { st = null, pad = 6, below = false, clipBottom = 676, right = false, keepOnSwap = false } = {}) {
  w.hls.push({ r, label, t: f3(t), t2: t2 == null ? null : f3(t2), st: st || w.st, pad, below, clipBottom, right, keepOnSwap });
}
const sameSt = (a, b) => Math.abs(a.s - b.s) < 0.002 && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
/** How long a box must stay to be seen and its label read. */
const holdFor = (label) => (label ? Math.max(1.3, 0.5 + 0.22 * words(label)) : 1.0);
function placeHighlights(c, w) {
  const moves = [...w.moves].sort((a, b) => a.t - b.t);
  const init = { s: f3(w.b), x: 0, y: 0 };
  const sceneStart = SCENES.find((x) => x.id === c.id).start;
  for (const h of w.hls) {
    let t = h.t;
    const before = moves.filter((m) => m.t <= t + 0.001);
    const cur = before.length ? before[before.length - 1] : null;
    if (!sameSt(cur ? cur.st : init, h.st)) {
      const own = moves.find((m) => m.t > t && sameSt(m.st, h.st));
      if (own && own.t - t < 2) t = f3(own.t + own.d + HL_SETTLE);
      else console.warn(`  ✗ ${c.id}: box "${h.label}" at ${t}s is placed for another camera framing`);
    } else if (cur && cur.t + cur.d + HL_SETTLE > t) t = f3(cur.t + cur.d + HL_SETTLE);
    const nextMove = moves.find((m) => m.t > t + 0.001 && !sameSt(m.st, h.st));
    const nextSwap = h.keepOnSwap ? null : w.swaps.find((x) => x.t > t + 0.001);
    const limit = Math.min(nextMove ? nextMove.t : Infinity, nextSwap ? nextSwap.t : Infinity, c.dur);
    const end = f3(Math.min(h.t2 == null ? Infinity : h.t2, limit - HL_OUT));
    const shown = f3(end - t);
    const need = f3(holdFor(h.label));
    if (shown < need - 0.01)
      HL_REPORT.push({ scene: c.id, label: h.label || '(box)', at: f3(sceneStart + t), local: t, shown, need, by: nextMove && nextMove.t === limit ? 'camera move' : nextSwap && nextSwap.t === limit ? 'screen change' : limit === c.dur ? 'scene end' : 'its end time' });
    if (shown <= 0.2) continue;
    const S = h.st;
    const rr = { x: h.r.x - h.pad, y: h.r.y - h.pad, w: h.r.w + h.pad * 2, h: Math.min(h.r.h, h.clipBottom - h.r.y) + h.pad * 2 };
    const id = c.uid('hl');
    const L = f3(rr.x * S.s + S.x), Tp = f3(rr.y * S.s + S.y), W = f3(rr.w * S.s), H = f3(rr.h * S.s);
    const isBelow = h.below || Tp < 56;
    w.ov.push(`<div class="hl${isBelow ? ' below' : ''}${h.right ? ' r' : ''}" id="${id}" style="left:${L}px;top:${Tp}px;width:${W}px;height:${H}px;opacity:0">${h.label ? `<b>${h.label}</b>` : ''}</div>`);
    c.tw(`tl.fromTo("#${id}",{opacity:0,scale:1.04},{opacity:1,scale:1,duration:${HL_IN},ease:"power2.out"},${t});`);
    if (end < c.dur - HL_OUT) c.tw(`tl.to("#${id}",{opacity:0,duration:${HL_OUT},ease:"power1.in"},${end});`);
    c.sfx('select_008.ogg', t + 0.02, 0.32);
  }
}
/** A dark callout inside the window, in view coordinates. */
function note(c, w, html, x, y, t, t2) {
  const id = c.uid('note');
  w.ov.push(`<div class="note" id="${id}" style="left:${x}px;top:${y}px;opacity:0">${html}</div>`);
  c.tw(`tl.fromTo("#${id}",{opacity:0,y:14},{opacity:1,y:0,duration:.4,ease:"expo.out"},${f3(t)});`);
  if (t2) c.out(`#${id}`, t2);
  return id;
}
/** Typing into the real composer: a white cover over the typed screenshot shrinks in steps. */
const COMPOSER = cap.composer; // css box of the input on a fresh /assistant page
function typeInto(c, w, text, t, cps = 42, showAt = 0) {
  const id = c.uid('cover');
  const tw = Math.min(COMPOSER.w - 6, text.length * 8.1 + 14);
  const S = { s: w.b, x: 0, y: 0 };
  const L = f3((COMPOSER.x + 2) * S.s), Tp = f3((COMPOSER.y + 3) * S.s), W = f3(tw * S.s), H = f3((COMPOSER.h - 6) * S.s);
  w.ov.push(`<div class="cover" id="${id}" style="left:${L}px;top:${Tp}px;width:${W}px;height:${H}px;opacity:${showAt ? 0 : 1}"></div>`);
  if (showAt) c.tw(`tl.set("#${id}",{opacity:1},${f3(showAt)});`);
  const d = f3(Math.min(1.7, text.length / cps));
  c.tw(`tl.fromTo("#${id}",{scaleX:1},{scaleX:0,duration:${d},ease:"steps(${text.length})"},${f3(t)});`);
  c.tw(`tl.set("#${id}",{opacity:0},${f3(t + d + 0.01)});`);
  return f3(t + d);
}
function closeWins(c) {
  for (const w of Object.values(c.wins || {})) {
    placeHighlights(c, w);
    const i = c.html.findIndex((h) => h.includes(`@@OV:${w.id}@@`));
    c.html[i] = c.html[i].replace(`@@OV:${w.id}@@`, w.ov.join('\n'));
  }
}
const card = (k, i, which = 'top') => cap[k].shots[which].cards[i];
const cardsRow = (k, which = 'top') => {
  const cs = cap[k].shots[which].cards;
  const a = cs[0], z = cs[cs.length - 1];
  return { x: a.x, y: a.y, w: z.x + z.w - a.x, h: a.h };
};

/* ------------------------------------------------------------------ */
/* Scene builders                                                       */
/* ------------------------------------------------------------------ */
const B = {};

/* Live facts the film states, from the capture run (data/captures.json → live). */
const LIVE = cap.live;

/* Union of css rects, padded. */
const union = (rs, pad = 0) => {
  const x = Math.min(...rs.map((r) => r.x)) - pad, y = Math.min(...rs.map((r) => r.y)) - pad;
  const x2 = Math.max(...rs.map((r) => r.x + r.w)) + pad, y2 = Math.max(...rs.map((r) => r.y + r.h)) + pad;
  return { x, y, w: x2 - x, h: y2 - y };
};
/** The visible part of a rect inside the chat log (log top ≈ 170, composer ≈ 680 in the 1440×810 capture). */
const inLog = (r, top = 172, bottom = 676) => {
  const y = Math.max(r.y, top), y2 = Math.min(r.y + r.h, bottom);
  return { x: r.x, y, w: r.w, h: Math.max(20, y2 - y) };
};
const skuIdx = (k, sku, which = 'top') => cap[k].shots[which].cards.findIndex((c) => c.sku === sku);

/* s01 — Hook: what you type, what you show */
B.s01 = (c) => {
  const L = c.T.s01_a;
  c.css.push(`#root{background:#0f0f10}.hook{position:absolute;left:150px;font:800 84px/1.08 Inter,sans-serif;letter-spacing:-.035em;color:#fff}.hook .r{color:${RED}}`);
  const rows = [['What', 'if', 'an', 'online', "store's"], ['assistant', 'could', 'understand'], ['what', 'you', 'type,'], ['and', 'what', 'you', 'show', 'it?']];
  let k = 0;
  const all = rows.flat();
  rows.forEach((row, ri) => {
    c.add(`<div class="hook" style="top:${170 + ri * 104}px">${row.map((wd) => `<span class="w${/type|show/.test(wd) ? ' r' : ''}" id="s01-w${k++}" style="opacity:0">${esc(wd)}</span>`).join(' ')}</div>`);
  });
  c.set('#s01-w0,#s01-w1', '{opacity:1}', 0);
  all.forEach((wd, i) => { if (i > 1) c.blurIn(`#s01-w${i}`, L.start + (L.dur * 0.94 * i) / all.length, 0.16); });
  pill(c, { id: 's01-type', text: 'black polo, size L, under 350k', x: 860, y: 384, size: 30 });
  const tType = c.at('s01_a', 'type');
  typePill(c, 's01-type', 'black polo, size L, under 350k', tType, 40);
  c.add(`<div class="polaroid" id="s01-photo" style="left:1480px;top:300px;width:330px;opacity:0"><img src="assets/samples/M1_ATN7020_DDO_01.jpg" style="height:400px"><div class="cap">a photo</div></div>`);
  const tShow = c.at('s01_a', 'show');
  c.tw(`tl.fromTo("#s01-photo",{opacity:0,y:90,rotation:8},{opacity:1,y:0,rotation:-5,duration:.7,ease:"expo.out"},${tShow});`);
  c.sfx('card-place-1.ogg', tShow + 0.05, 0.5);
  c.outBlur('#root .hook, #s01-type, #s01-photo', c.dur - 0.3, 0.25);
};

/* s02 — Meet MODA: the YODY catalogue, in the plan's numbers */
B.s02 = (c) => {
  const files = fs.readdirSync(path.join(ROOT, 'assets/mosaic')).filter((f) => f.endsWith('.jpg')).sort();
  const m = files.filter((f) => f.startsWith('m_')), s = files.filter((f) => f.startsWith('s_'));
  const mix = [];
  for (let i = 0; i < Math.max(m.length, s.length); i++) { if (m[i]) mix.push(m[i]); if (s[i]) mix.push(s[i]); }
  const cols = 9, tw = 232, th = 310, g = 16;
  let tiles = '';
  mix.slice(0, 54).forEach((f, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const off = col % 2 ? th / 2 : 0;
    tiles += `<img src="assets/mosaic/${f}" style="position:absolute;left:${col * (tw + g)}px;top:${row * (th + g) + off}px;width:${tw}px;height:${th}px;object-fit:cover;border-radius:14px">`;
  });
  c.add(`<div id="s02-wall" class="abs" style="left:-130px;top:-200px;width:${cols * (tw + g)}px;height:2100px">${tiles}</div>`);
  c.add(`<div id="s02-veil" class="abs" style="inset:0;background:radial-gradient(ellipse at 50% 46%,rgba(244,241,235,.94) 0%,rgba(244,241,235,.86) 34%,rgba(244,241,235,.35) 70%,rgba(244,241,235,.15) 100%)"></div>`);
  c.tw(`tl.fromTo("#s02-wall",{y:0,rotation:-6},{y:-420,rotation:-6,duration:${c.dur},ease:"none"},0);`);
  c.tw(`tl.fromTo("#s02-wall",{opacity:0},{opacity:1,duration:.5},0);`);
  c.add(`<div id="s02-logo" class="abs" style="z-index:4;left:0;right:0;top:330px;text-align:center;font:900 230px/1 Inter,sans-serif;letter-spacing:.06em;color:${INK}">${'MODA'.split('').map((ch, i) => `<span class="w" id="s02-l${i}" style="opacity:0">${ch}</span>`).join('')}</div>`);
  c.add(`<div id="s02-sub" class="abs" style="left:0;right:0;top:590px;text-align:center;font:600 38px/1.2 Inter,sans-serif;color:#3a3732">${['fashion', 'web', 'store', '·', 'built', 'on', 'the', 'real', '<b style="color:' + RED + '">YODY</b>', 'catalogue'].map((wd, i) => `<span class="w" id="s02-s${i}" style="opacity:0">${wd}</span>`).join(' ')}</div>`);
  const tA = c.at('s02_a', 'MODA');
  for (let i = 0; i < 4; i++) c.tw(`tl.fromTo("#s02-l${i}",{opacity:.0,filter:"blur(10px)",y:20},{opacity:1,filter:"blur(0px)",y:0,duration:.3,ease:"power3.out"},${f3(tA + i * 0.08)});`);
  c.sfx('impactSoft_medium_001.ogg', tA + 0.05, 0.55);
  for (let i = 0; i < 10; i++) c.blurIn(`#s02-s${i}`, c.at('s02_a', 'our fashion') + i * 0.09, 0.16);
  // the real home page + the catalogue numbers
  const tB = c.T.s02_b.start;
  c.tw(`tl.to("#s02-logo",{x:-640,y:-262,scale:.4,duration:.8,ease:"power3.inOut"},${f3(tB - 0.3)});`);
  c.tw(`tl.to("#s02-sub",{y:-430,scale:.7,opacity:0,duration:.6,ease:"power3.inOut"},${f3(tB - 0.3)});`);
  c.tw(`tl.to("#s02-veil",{opacity:.0,duration:.6},${f3(tB - 0.3)});`);
  c.add(`<div id="s02-dim" class="abs" style="inset:0;background:rgba(244,241,235,.9);opacity:0"></div>`);
  c.tw(`tl.to("#s02-dim",{opacity:1,duration:.6},${f3(tB - 0.3)});`);
  const w = win(c, { key: 'w', x: 700, y: 210, vw: 1100, url: 'localhost:3000', shots: ['home-s0', 'home-s1', 'home-s2', 'home-s3', 'home-s4'] });
  c.rise(`#${w.id}`, tB, 0.8, 120);
  c.sfx('card-slide-2.ogg', tB, 0.4);
  const span = c.dur - tB - 1.6;
  for (let i = 1; i < 5; i++) {
    const t = tB + 1.0 + (span * (i - 1)) / 4;
    c.tw(`tl.fromTo(${q(w.img(i))},{opacity:0,y:90},{opacity:1,y:0,duration:.5,ease:"power2.out",immediateRender:false},${f3(t)});`);
    c.tw(`tl.set(${q(w.img(i - 1))},{opacity:0},${f3(t + 0.52)});`);
  }
  // 1,185 product styles
  c.add(`<div class="abs" id="s02-n" style="left:110px;top:250px;opacity:0"><div id="s02-nv" style="font:800 104px/1 Inter,sans-serif;letter-spacing:-.03em">0</div><div style="font:600 30px/1.3 Inter,sans-serif;color:#57534d;margin-top:8px">product styles (SKUs)</div></div>`);
  const tN = Math.max(c.at('s02_b', 'Eleven hundred') - 0.1, c.T.s02_b.start + 0.5); // after the logo has moved off
  c.rise('#s02-n', tN, 0.6, 30);
  c.tw(`(function(){var o={v:0},el=document.getElementById("s02-nv");tl.fromTo(o,{v:0},{v:1185,duration:1.3,ease:"power2.out",onUpdate:function(){el.textContent=Math.round(o.v).toLocaleString("en-US")}},${f3(tN + 0.05)});})();`);
  c.sfx('drop_001.ogg', tN + 0.05, 0.35);
  // the split by department (enriched catalogue, 1,182 SKUs)
  const split = [['Women', 483, 'for women'], ['Men', 474, ', men'], ['Kids', 214, 'kids'], ['Unisex', 11, null]];
  const maxW = 300;
  split.forEach(([lab, n, ph], i) => {
    const id = `s02-b${i}`;
    const bw = Math.max(6, Math.round((maxW * n) / 483));
    c.add(`<div class="abs" id="${id}" style="left:110px;top:${470 + i * 86}px;width:560px;height:64px;opacity:0">
      <div class="lab" style="position:absolute;left:0;top:22px;width:120px">${lab}</div>
      <div id="${id}-bar" style="position:absolute;left:130px;top:12px;width:${bw}px;height:40px;border-radius:8px;background:${i === 3 ? '#8a847a' : RED};transform-origin:0 50%"></div>
      <div style="position:absolute;left:${130 + bw + 16}px;top:12px;font:800 40px/1 Inter,sans-serif;letter-spacing:-.02em">${n}</div></div>`);
    const t = ph ? c.at('s02_b', ph) - 0.25 : c.at('s02_b', 'kids') + 0.35;
    c.show(`#${id}`, t, 0.25, '{x:-20}');
    c.tw(`tl.fromTo("#${id}-bar",{scaleX:0},{scaleX:1,duration:.5,ease:"power3.out"},${f3(t)});`);
    c.sfx(i % 2 ? 'drop_001.ogg' : 'drop_002.ogg', t + 0.04, 0.28);
  });
  c.add(`<div class="abs" id="s02-src" style="left:110px;top:820px;font:500 19px/1.3 'JetBrains Mono',monospace;color:#8a847a;opacity:0">split from the 1,182-SKU enriched catalogue</div>`);
  c.blurIn('#s02-src', c.T.s02_b.end + 0.2, 0.25);
  closeWins(c);
};


/* Chapter heading used by every case scene */
function chapter(c, part, title, t, { x = 130, y = 120 } = {}) {
  c.add(`<div class="eyebrow" id="${c.id}-eb" style="left:${x}px;top:${y}px;opacity:0">${part}</div>`);
  c.add(`<div class="h1" id="${c.id}-h1" style="left:${x}px;top:${y + 44}px;opacity:0">${title}</div>`);
  c.blurIn(`#${c.id}-eb`, t, 0.2);
  c.tw(`tl.fromTo("#${c.id}-h1",{opacity:0,filter:"blur(10px)"},{opacity:1,filter:"blur(0px)",duration:.22,ease:"power2.out"},${f3(t + 0.1)});`);
  c.sfx('card-slide-5.ogg', t, 0.32);
}
function sampleLabel(c, x, y, t, text = 'Sample') {
  const id = c.uid('lab');
  c.add(`<div class="lab abs" id="${id}" style="left:${x}px;top:${y}px;opacity:0">${text}</div>`);
  c.blurIn(`#${id}`, t, 0.2);
  return id;
}
/** The graphics stage leaves; the UI window takes over. */
function toUI(c, w, t) {
  c.tw(`tl.to("#${c.id}-stage",{opacity:0,y:-40,duration:.35,ease:"power3.in"},${f3(t - 0.1)});`);
  c.tw(`tl.fromTo("#${w.id}",{opacity:0,y:70,scale:.97},{opacity:1,y:0,scale:1,duration:.65,ease:"expo.out"},${f3(t)});`);
  c.sfx('card-slide-2.ogg', t, 0.32);
}
function stage(c, inner) {
  c.add(`<div class="abs" id="${c.id}-stage" style="inset:0">${inner}</div>`);
}
function staged(c, fn) {
  const before = c.html.length;
  fn();
  const inner = c.html.splice(before).join('\n');
  stage(c, inner);
}
/** Typed → sent → reply, on a window whose shots are [typed, sent, top, (bottom)]. */
function chatTurn(c, w, k, t, { typed = 0, sent = 1, top = 2, text = null, showAt = 0, cps = 52 } = {}) {
  const qq = text ?? cap[k].text;
  const tEnd = typeInto(c, w, qq, t, cps, showAt);
  c.sfx('click_002.ogg', tEnd + 0.12, 0.4);
  swap(c, w, typed, sent, tEnd + 0.12, 0.08);
  swap(c, w, sent, top, tEnd + 0.65, 0.3);
  return f3(tEnd + 0.95);
}
/** A css-rect crop of a still, shown at display width dispW. Returns its markup and scale. */
function cropOf(shot, r, dispW, x, y, extra = '') {
  const s = dispW / r.w;
  return {
    s,
    h: f3(r.h * s),
    html: `<div class="crop" style="left:${x}px;top:${y}px;width:${dispW}px;height:${f3(r.h * s)}px;${extra}"><img src="assets/ui/${shot}.jpg" style="width:${f3(1440 * s)}px;height:${f3(810 * s)}px;left:${f3(-r.x * s)}px;top:${f3(-r.y * s)}px"></div>`,
  };
}
const WIN = { x: 192, y: 24, vw: 1536 };
const URL_A = 'localhost:3000/assistant';

/* s04 — Part 0: sign in, open the assistant, saved chats */
B.s04 = (c) => {
  const w = win(c, { key: 'w', ...WIN, url: 'localhost:3000/collections/all', shots: ['p0_a_page', 'p0_b_docked', 'p0_c_past', 'p0_d_reopened', 'p0_e_newchat'] });
  c.rise(`#${w.id}`, 0.05, 0.7, 80);
  c.add(`<div class="tag ink" id="s04-tag" style="left:232px;top:80px;z-index:9;opacity:0;font-size:22px;padding:12px 16px">PART 0 · SIGN-IN & SAVED CHATS</div>`);
  c.show('#s04-tag', 0.35, 0.3, '{y:-10}');
  const p0 = cap.p0;
  const S0 = { s: w.b, x: 0, y: 0 };
  const acc = p0.header.account, spk = p0.header.toggle;
  hl(c, w, { x: acc.x - 6, y: acc.y - 6, w: acc.w + 12, h: acc.h + 12 }, 'signed in', c.at('s04_a', 'Sign in'), c.at('s04_a', 'chat bubble') - 0.05, { st: S0, below: true, pad: 2, right: true });
  const tBub = c.at('s04_a', 'chat bubble');
  const tOpen = Math.max(tBub + 1.7, c.T.s04_a.end + 0.3);
  hl(c, w, { x: spk.x - 6, y: spk.y - 6, w: spk.w + 12, h: spk.h + 12 }, 'open the assistant', tBub, tOpen - 0.3, { st: S0, pad: 2, clipBottom: 900 });
  swap(c, w, 0, 1, tOpen, 0.25);
  c.sfx('click_002.ogg', tOpen, 0.35);
  const L = c.T.s04_b;
  const tPast = Math.max(tOpen + 0.8, L.start - 0.1);
  c.lag('s04_b', L.start - 0.1, tPast);
  swap(c, w, 1, 2, tPast, 0.25);
  c.sfx('click_002.ogg', tPast, 0.35);
  const list = { x: p0.panel.x + 4, y: p0.panel.y + 30, w: p0.panel.w - 8, h: 560 };
  const HOLD = 1.4;
  const tRe = Math.max(c.at('s04_b', 'Reopen'), tPast + 0.35 + 1.8 + 0.35);
  hl(c, w, list, 'Your chats', tPast + 0.35, tRe - 0.35, { clipBottom: 900 });
  const d = p0.items[0].del;
  hl(c, w, { x: d.x - 4, y: d.y - 4, w: d.w + 8, h: d.h + 8 }, 'delete', tPast + 0.75, tRe - 0.35, { clipBottom: 900, pad: 4, right: true });
  const noteId = note(c, w, 'Signed in → <em>saved to your account</em><small>guests: this browser tab only</small>', 60, 560, tPast + 0.4, null);
  swap(c, w, 2, 3, tRe, 0.25);
  c.sfx('click_002.ogg', tRe, 0.35);
  const tNew = Math.max(c.at('s04_b', 'start a new'), tRe + 0.2 + HOLD + 0.35);
  hl(c, w, { x: p0.panel.x + 4, y: 110, w: p0.panel.w - 8, h: 520 }, 'Reopened', tRe + 0.2, tNew - 0.35, { clipBottom: 900, right: true });
  c.out(`#${noteId}`, tNew - 0.3);
  swap(c, w, 3, 4, tNew, 0.22);
  c.sfx('click_002.ogg', tNew, 0.35);
  const r = p0.resetBox;
  hl(c, w, { x: r.x, y: r.y + 2, w: r.width, h: r.height - 4 }, 'New chat', tNew + 0.15, null, { clipBottom: 900, pad: 4, below: true });
  c.need(tNew + 0.15 + HOLD + 0.3, 'New chat');
  closeWins(c);
};

/* s05 — Part 1: semantic routing · chitchat */
B.s05 = (c) => {
  const A = c.T.s05_a;
  staged(c, () => {
    chapter(c, 'Part 1 · Semantic routing pipeline', 'Chitchat', A.start - 0.1);
    sampleLabel(c, 130, 420, c.at('s05_a', 'Our first sample'));
    pill(c, { id: 's05-q', text: 'Hello! Can you help me?', x: 130, y: 462 });
    typePill(c, 's05-q', 'Hello! Can you help me?', c.at('s05_a', 'Our first sample') + 0.15);
    ['chitchat', 'policy', 'product', 'mixed'].forEach((r, i) => c.add(`<div class="chip" id="s05-r${i}" style="left:${130 + i * 230}px;top:660px;width:210px;justify-content:center;opacity:0">${r}</div>`));
    for (let i = 0; i < 4; i++) c.pop(`#s05-r${i}`, A.end - 0.4 + i * 0.07, 0.35);
    const tTag = c.at('s05_b', 'chitchat');
    c.tw(`tl.to("#s05-r0",{backgroundColor:"${RED}",borderColor:"${RED}",color:"#fff",duration:.2},${f3(tTag)});`);
    c.tw(`tl.to("#s05-r1,#s05-r2,#s05-r3",{opacity:.3,duration:.3},${f3(tTag)});`);
    c.add(`<div class="abs" id="s05-x" style="left:130px;top:760px;font:600 26px/1 'JetBrains Mono',monospace;color:#6b665e;opacity:0">route: chitchat · retrieval <s>skipped</s></div>`);
    c.blurIn('#s05-x', tTag + 0.05, 0.2);
    c.sfx('drop_001.ogg', tTag + 0.03, 0.4);
  });
  const w = win(c, { key: 'w', ...WIN, url: URL_A, shots: ['p1_chitchat-typed', 'p1_chitchat-sent', 'p1_chitchat-top'] });
  const tUI = c.at('s05_b', 'chitchat') + 1.4;
  toUI(c, w, tUI);
  const tR = chatTurn(c, w, 'p1_chitchat', tUI + 0.25, { cps: 60 });
  const sh = cap.p1_chitchat.shots.top;
  cam(c, w, union([sh.user.box, sh.bubble], 40), tR - 0.15, 0.8);
  hl(c, w, sh.bubble, 'a friendly reply · no cards', tR + 0.6, null);
  c.need(tR - 0.15 + 0.8 * CAM_PACE + 0.1 + holdFor('a friendly reply · no cards') + 0.2, 'friendly reply');
  closeWins(c);
};

/* s06 — Part 2: RAG policy pipeline */
B.s06 = (c) => {
  const A = c.T.s06_a;
  const Qs = [
    ['How many days do I have to return or exchange full-price items?', 0.35],
    ['Can I get a refund on items discounted by 30%?', 0.55],
    ['Can I still return an item if I already cut off the RFID tag?', 0.75],
  ];
  staged(c, () => {
    chapter(c, 'Part 2 · RAG policy pipeline', 'Grounded in store policy', A.start - 0.1);
    sampleLabel(c, 130, 380, c.at('s06_a', 'three sample'), 'Samples · 3 questions');
    Qs.forEach(([qq, fr], i) => {
      pill(c, { id: `s06-q${i}`, text: qq, x: 130, y: 420 + i * 112, size: 28 });
      typePill(c, `s06-q${i}`, qq, c.at('s06_a', 'three sample') + i * 0.75, 70);
    });
    const tB = c.T.s06_b.start;
    c.tw(`tl.to("#s06-q1,#s06-q2",{opacity:0,duration:.25},${f3(tB - 0.1)});`);
    c.tw(`tl.to("#s06-q0",{y:-80,scale:.8,transformOrigin:"0% 50%",duration:.5,ease:"power3.inOut"},${f3(tB - 0.1)});`);
    const eng = [['BM25', 'keyword search'], ['Semantic', 'multilingual-e5'], ['Reranker', 'cross-encoder']];
    eng.forEach(([n, s], i) => {
      c.add(`<div class="card" id="s06-e${i}" style="left:${130 + i * 290}px;top:560px;width:260px;height:130px;padding:22px;opacity:0"><div style="font:800 32px/1 Inter,sans-serif">${n}</div><div style="font:500 20px/1.3 'JetBrains Mono',monospace;color:#6b665e;margin-top:12px">${s}</div></div>`);
    });
    c.pop('#s06-e0', c.at('s06_b', 'keyword'));
    c.pop('#s06-e1', c.at('s06_b', 'semantic search'));
    c.pop('#s06-e2', c.at('s06_b', 'reranker'));
    const secs = LIVE.policySections;
    secs.forEach(([n, s], i) => {
      c.add(`<div class="card" id="s06-k${i}" style="left:1150px;top:${330 + i * 104}px;width:620px;height:86px;padding:0 24px;display:flex;align-items:center;gap:18px;opacity:0"><span style="font:800 28px/1 'JetBrains Mono',monospace;color:${RED};width:96px">${n}</span><span style="font:600 26px/1.15 Inter,sans-serif">${esc(s)}</span></div>`);
      c.rise(`#s06-k${i}`, c.at('s06_b', 'over the store policy') + i * 0.08, 0.5, 20);
    });
    c.add(`<div class="lab abs" id="s06-kl" style="left:1150px;top:290px;opacity:0">Q1 · top policy chunks (live)</div>`);
    c.blurIn('#s06-kl', c.at('s06_b', 'over the store policy'), 0.2);
    c.tw(`tl.to("#s06-k${LIVE.policyAnswerAt}",{boxShadow:"0 0 0 4px ${RED}, 0 22px 54px rgba(17,17,17,.13)",duration:.25},${f3(c.T.s06_b.end - 0.2)});`);
  });
  const w = win(c, { key: 'w', ...WIN, url: URL_A, shots: ['p2_q01-typed', 'p2_q01-sent', 'p2_q01-top', 'p2_q02-bottom', 'p2_q03-bottom'] });
  const tUI = c.T.s06_c.start - 0.1;
  toUI(c, w, tUI);
  const tR = chatTurn(c, w, 'p2_q01', tUI + 0.3, { cps: 60 });
  const sh = cap.p2_q01.shots.top;
  const link = { x: sh.bubble.x, y: sh.bubble.y + sh.bubble.h + 9.5, w: 160, h: 34 };
  cam(c, w, union([sh.user.box, sh.bubble, link], 30), tR - 0.1, 0.8);
  const tB1 = tR - 0.1 + 0.8 * CAM_PACE + 0.1;
  const tLink = Math.max(tB1 + 0.3, c.at('s06_c', 'a link'));
  const tEnd1 = Math.max(tB1 + 2.0, tLink + 1.8);
  hl(c, w, sh.bubble, '30 days for full-price items', tB1, tEnd1);
  hl(c, w, link, 'link to the policy page', tLink, tEnd1, { below: true, pad: 4 });
  const t2 = tEnd1 + 0.65;
  const b2 = cap.p2_q02.shots.bottom, b3 = cap.p2_q03.shots.bottom;
  cam(c, w, null, t2 - 0.3, 0.3);
  swap(c, w, 2, 3, t2, 0.3);
  cam(c, w, union([b2.user.box, b2.bubble], 30), t2 + 0.15, 0.6);
  note(c, w, 'Q2 · 30% off → <em>exchange only, 14 days</em>', 40, 30, t2 + 0.5, t2 + 2.55);
  swap(c, w, 3, 4, t2 + 2.6, 0.3);
  cam(c, w, union([b3.user.box, b3.bubble], 30), t2 + 2.6, 0.5);
  note(c, w, 'Q3 · tag cut → <em>no change-of-mind return</em>', 40, 30, t2 + 2.85, null);
  c.need(t2 + 2.85 + 2.3, 'Q3 note');
  closeWins(c);
};

/* s07 — Part 3: text search pipeline (LLM query understanding + filters) */
B.s07 = (c) => {
  const A = c.T.s07_a;
  const Q = "Find me a Black Men's polo shirt in size L under 350,000 VND";
  staged(c, () => {
    chapter(c, 'Part 3 · Text search pipeline', 'Four constraints, one sentence', A.start - 0.1);
    sampleLabel(c, 130, 380, c.at('s07_a', 'One sentence'));
    pill(c, { id: 's07-q', text: Q, x: 130, y: 420, size: 32 });
    typePill(c, 's07-q', Q, c.at('s07_a', 'One sentence') + 0.1, 42);
    const slots = [['gender', 'Men', 'gender'], ['colour', 'Black', 'colour'], ['size', 'L', 'size'], ['price', '≤ 350,000₫', 'budget']];
    slots.forEach(([k, v, ph], i) => {
      c.add(`<div class="chip" id="s07-s${i}" style="left:${130 + i * 300}px;top:580px;opacity:0"><span style="color:#8a847a">${k}</span> ${v}</div>`);
      const t = c.at('s07_b', ph);
      c.pop(`#s07-s${i}`, t);
      c.sfx(i % 2 ? 'drop_001.ogg' : 'drop_002.ogg', t + 0.04, 0.3);
    });
    const tHard = c.at('s07_b', 'hard price filter');
    c.tw(`tl.to("#s07-s3",{backgroundColor:"${RED}",borderColor:"${RED}",color:"#fff",duration:.2},${f3(tHard)});`);
    c.add(`<div class="tag abs" id="s07-hard" style="left:1030px;top:650px;opacity:0">hard filter · Qdrant payload</div>`);
    c.show('#s07-hard', tHard + 0.1, 0.25, '{y:-8}');
  });
  const w = win(c, { key: 'w', ...WIN, url: URL_A, shots: ['p3_c9-typed', 'p3_c9-sent', 'p3_c9-top', 'p3_c5-top'] });
  const tUI = c.at('s07_b', 'hard price filter') + 0.4;
  toUI(c, w, tUI);
  const tR = chatTurn(c, w, 'p3_c9', tUI + 0.45);
  note(c, w, '<em>FashionSigLIP</em> · ranks by meaning', 960, 700, c.at('s07_b', 'FashionSigLIP'), tR + 0.2);
  cam(c, w, { x: 60, y: 230, w: 1360, h: 460 }, tR - 0.1, 0.8);
  const prices = cap.p3_c9.shots.top.cards.map((x) => x.price).join(' · ');
  const tP9 = tR - 0.1 + 0.8 * CAM_PACE + 0.1;
  hl(c, w, inLog(cardsRow('p3_c9')), 'every price ≤ 350,000₫', tP9, tP9 + 1.9);
  note(c, w, `<em>hard filter</em> · ${prices}`, 760, 700, tP9 + 0.3, tP9 + 1.9);
  const tC = Math.max(c.T.s07_c.start, tP9 + 1.9 + 0.3 + 0.35);
  c.lag('s07_c', c.T.s07_c.start, tC);
  cam(c, w, null, tC - 0.35, 0.4);
  swap(c, w, 2, 3, tC, 0.3);
  const tNs = Math.max(c.at('s07_c', 'no stripes'), tC + 0.4 + 0.8 * CAM_PACE + 0.1);
  note(c, w, 'Men’s polo shirt <em>without stripes</em>', 560, 30, tC + 0.2, tNs + 1.8);
  cam(c, w, { x: 60, y: 230, w: 1360, h: 460 }, tC + 0.4, 0.8);
  hl(c, w, inLog(cardsRow('p3_c5')), 'no stripes on any card', tNs, tNs + 1.8);
  c.lag('s07_d', c.T.s07_d.start - 0.15, tNs + 1.8 + 0.3);
  // multi-query translation: the live plan for the picnic request
  const tD = c.T.s07_d.start;
  c.tw(`tl.to("#${w.id}",{opacity:0,scale:.96,duration:.3,ease:"power2.in"},${f3(tD - 0.3)});`);
  const mq = LIVE.picnicQueries;
  c.add(`<div class="abs" id="s07-mq" style="inset:0;opacity:0">
    <div class="eyebrow" style="left:130px;top:150px">multi-query translation · live plan</div>
    <div class="pill" style="left:130px;top:250px;font-size:32px"><span class="tx">What should I wear for the picnic</span></div>
    ${mq.map((s, i) => `<div class="chip" id="s07-mq${i}" style="left:860px;top:${230 + i * 92}px;opacity:0;font-size:26px">“${esc(s)}”</div>`).join('')}
    <svg class="abs" style="left:0;top:0" width="1920" height="1080">${mq.map((_, i) => `<path id="s07-mqp${i}" d="M770 286 C815 286 815 ${258 + i * 92} 852 ${258 + i * 92}" pathLength="100" stroke="${INK}" stroke-width="4" fill="none" stroke-dasharray="100 120" stroke-dashoffset="110"/>`).join('')}</svg>
    <div class="lab abs" style="left:860px;top:192px">planner → product queries</div>
  </div>`);
  c.show('#s07-mq', tD - 0.1, 0.35, '{y:24}');
  mq.forEach((_, i) => {
    const t = c.at('s07_d', 'one vague') + i * 0.25;
    c.tw(`tl.to("#s07-mqp${i}",{strokeDashoffset:0,duration:.3,ease:"power2.out"},${f3(t - 0.15)});`);
    c.pop(`#s07-mq${i}`, t);
    c.sfx(i % 2 ? 'drop_001.ogg' : 'drop_002.ogg', t + 0.03, 0.3);
  });
  // occasions: two crops side by side
  const tE = c.T.s07_e.start;
  c.tw(`tl.to("#s07-mq",{opacity:0,y:-30,duration:.3,ease:"power2.in"},${f3(tE - 0.3)});`);
  const occ = [['p3_b1a', 'job interview → formal shirts', 'job interview'], ['p3_b1b', 'picnic → lounge sets', 'a picnic']];
  occ.forEach(([k, label, ph], i) => {
    const r = cardsRow(k);
    const rr = { x: r.x - 6, y: r.y - 6, w: r.w + 12, h: Math.min(380, 680 - r.y) };
    const dispW = 860;
    const cr = cropOf(`${k}-top`, rr, dispW, 80 + i * 900, 330);
    const id = `s07-o${i}`;
    c.add(`<div class="abs" id="${id}" style="inset:0;opacity:0">${cr.html}</div>`);
    c.add(`<div class="pill" id="${id}-p" style="left:${80 + i * 900}px;top:210px;font-size:28px;opacity:0"><span class="tx">${esc(cap[k].text)}</span></div>`);
    c.add(`<div class="tag" id="${id}-t" style="left:${80 + i * 900}px;top:${f3(350 + cr.h)}px;opacity:0">${label}</div>`);
    const t = Math.max(tE, c.at('s07_e', ph) - 0.2);
    c.show(`#${id}-p`, t - 0.1, 0.3, '{y:16}');
    c.rise(`#${id}`, t, 0.6, 50);
    c.show(`#${id}-t`, t + 0.45, 0.25, '{y:-8}');
    c.sfx('card-place-3.ogg', t + 0.05, 0.35);
  });
  closeWins(c);
};

/* s08 — Part 4: clarification + multi-turn */
B.s08 = (c) => {
  const A = c.T.s08_a, Bl = c.T.s08_b;
  const slots = [['product type'], ['occasion'], ['colour'], ['budget'], ['for whom']];
  staged(c, () => {
    chapter(c, 'Part 4 · Clarification + multi-turn', 'Ask, don’t guess', A.start - 0.1);
    sampleLabel(c, 130, 380, c.at('s08_a', 'When a request'), 'Sample · turn 1');
    pill(c, { id: 's08-q', text: 'I want to look better, recommend me something.', x: 130, y: 420, size: 32 });
    typePill(c, 's08-q', 'I want to look better, recommend me something.', c.at('s08_a', 'When a request') + 0.1, 40);
    slots.forEach(([k], i) => {
      c.add(`<div class="card" id="s08-sl${i}" style="left:${130 + i * 300}px;top:580px;width:280px;height:110px;padding:18px 20px;opacity:0"><div class="lab">${k}</div><div style="font:700 32px/1 Inter,sans-serif;margin-top:16px;color:#bdb6ab">—</div></div>`);
      c.rise(`#s08-sl${i}`, c.at('s08_a', 'too vague') + i * 0.07, 0.5, 20);
    });
    c.add(`<div class="tag abs" id="s08-gate" style="left:130px;top:730px;opacity:0;font-size:24px">0 / 5 searchable slots → clarification gate</div>`);
    c.show('#s08-gate', c.at('s08_a', 'too vague') + 0.2, 0.3, '{y:-8}');
    c.sfx('glitch_002.ogg', c.at('s08_a', 'too vague') + 0.23, 0.25);
  });
  const w = win(c, { key: 'w', ...WIN, url: URL_A, shots: ['p4_t1-typed', 'p4_t1-sent', 'p4_t1-top', 'p4_t2-typed', 'p4_t2-sent', 'p4_t2-top'] });
  const tUI = c.at('s08_a', 'asks instead') + 0.45;
  toUI(c, w, tUI);
  const tR = chatTurn(c, w, 'p4_t1', tUI + 0.4);
  const sh = cap.p4_t1.shots.top;
  cam(c, w, union([sh.user.box, sh.bubble], 40), tR - 0.1, 0.8);
  const tQ1 = tR - 0.1 + 0.8 * CAM_PACE + 0.1;
  hl(c, w, sh.bubble, 'Clarification needed → a question', tQ1, tQ1 + 1.7);
  const tB = Math.max(Bl.start, tQ1 + 1.7 + 0.3 + 0.45);
  c.lag('s08_b', Bl.start, tB);
  cam(c, w, null, tB - 0.45, 0.4);
  const tR2 = chatTurn(c, w, 'p4_t2', tB, { typed: 3, sent: 4, top: 5, showAt: tB - 0.05 });
  c.tw(`tl.set(${q(w.img(3))},{opacity:1},${f3(tB - 0.02)});tl.set(${q(w.img(2))},{opacity:0},${f3(tB)});`);
  note(c, w, 'turn 2: <em>a dark-colored jacket · for men · under 500,000₫</em>', 330, 26, tB + 0.3, null);
  cam(c, w, { x: 60, y: 230, w: 1360, h: 460 }, tR2 - 0.1, 0.8);
  const c0 = card('p4_t2', 0);
  hl(c, w, inLog(c0), `${esc(c0.title)} · ${c0.price}`, tR2 + 0.75, null);
  c.need(Math.max(tR2 + 0.75, tR2 - 0.1 + 0.8 * CAM_PACE + 0.1) + holdFor(`${c0.title} · ${c0.price}`) + 0.2, 'turn-2 card');
  closeWins(c);
};

/* s09 — Part 5: mixed intent */
B.s09 = (c) => {
  const A = c.T.s09_a, Bl = c.T.s09_b;
  const Q = "Do you have men's polo shirts, and how many days do I have to return full-price items?";
  staged(c, () => {
    chapter(c, 'Part 5 · Mixed intent', 'Two questions, one reply', A.start - 0.1);
    sampleLabel(c, 130, 380, c.at('s09_a', 'Polo shirts'));
    pill(c, { id: 's09-q', text: Q, x: 130, y: 420, size: 30 });
    typePill(c, 's09-q', Q, c.at('s09_a', 'Polo shirts') + 0.05, 55);
    const subs = LIVE.mixedSubs;
    subs.forEach((s, i) => {
      c.add(`<div class="chip" id="s09-sub${i}" style="left:${i ? 760 : 130}px;top:600px;opacity:0;font-size:24px">${esc(s)}</div>`);
      c.pop(`#s09-sub${i}`, c.at('s09_b', 'splits') - 0.2 + i * 0.15);
    });
    c.add(`<div class="lab abs" id="s09-pl" style="left:130px;top:560px;opacity:0">planner sub-questions (live plan · route: ${LIVE.mixedRoute})</div>`);
    c.blurIn('#s09-pl', c.at('s09_b', 'splits') - 0.1, 0.2);
    c.sfx('card-place-1.ogg', c.at('s09_b', 'splits'), 0.35);
  });
  const w = win(c, { key: 'w', ...WIN, url: URL_A, shots: ['p5_mixed-typed', 'p5_mixed-sent', 'p5_mixed-top'] });
  const tUI = c.at('s09_b', 'answers both') + 0.1;
  toUI(c, w, tUI);
  const tR = chatTurn(c, w, 'p5_mixed', tUI + 0.4);
  const sh = cap.p5_mixed.shots.top;
  const link = { x: sh.bubble.x, y: sh.bubble.y + sh.bubble.h + 9.5, w: 160, h: 34 };
  cam(c, w, union([sh.user.box, sh.bubble, link], 30), tR - 0.1, 0.8);
  hl(c, w, sh.bubble, 'both answered · polos: yes · returns: 30 days', tR + 0.7, null);
  c.need(Math.max(tR + 0.7, tR - 0.1 + 0.8 * CAM_PACE + 0.1) + holdFor('both answered · polos: yes · returns: 30 days') + 0.2, 'mixed answer');
  hl(c, w, link, '', tR + 1.2, null, { pad: 4 });
  note(c, w, 'live route: <em>policy</em> · no product cards', 330, 26, tR + 0.05, null);
  closeWins(c);
};

/* s10 — Part 6: image search pipeline */
B.s10 = (c) => {
  const A = c.T.s10_a, C = c.T.s10_c;
  const Hq = 540, Wq = 405, sq = Hq / 1600;
  const [bx0, by0, bx1, by1] = LIVE.dino007.box;
  staged(c, () => {
    chapter(c, 'Part 6 · Image search pipeline', 'A photo, no words', A.start - 0.1);
    c.add(`<div class="polaroid" id="s10-q" style="left:130px;top:300px;width:${Wq + 28}px;opacity:0"><div style="position:relative;width:${Wq}px;height:${Hq}px"><img src="assets/samples/M1_007_query_BCSP25F020_SV012_01.jpg" style="width:${Wq}px;height:${Hq}px">
      <div id="s10-box" class="abs" style="left:${f3(bx0 * sq)}px;top:${f3(by0 * sq + 3)}px;width:${f3((bx1 - bx0) * sq)}px;height:${f3((by1 - by0) * sq - 6)}px;border:4px solid ${RED};border-radius:6px;opacity:0"><span class="tag" style="left:-4px;top:4px">DINO crop · ${LIVE.dino007.conf.toFixed(2)}</span></div>
    </div><div class="cap">sample · query photo, no text</div></div>`);
    c.rise('#s10-q', c.at('s10_a', 'model photo'), 0.7, 60);
    c.sfx('card-place-1.ogg', c.at('s10_a', 'model photo'), 0.4);
    // the composer: photo attached with the paperclip, nothing typed (crop of the real still)
    const comp = cap.p6_m1007.attach;
    const cr = cropOf('p6_m1007-typed', comp, 820, 640, 390, 'opacity:0');
    c.add(cr.html.replace('class="crop"', 'class="crop" id="s10-comp"'));
    c.add(`<div class="lab abs" id="s10-cl" style="left:650px;top:340px;opacity:0">the real composer · photo attached</div>`);
    c.show('#s10-comp', c.at('s10_a', 'paperclip') - 0.1, 0.35, '{y:20}');
    c.blurIn('#s10-cl', c.at('s10_a', 'paperclip') - 0.1, 0.2);
    c.sfx('click_002.ogg', c.at('s10_a', 'send it'), 0.35);
    c.tw(`tl.to("#s10-comp,#s10-cl",{opacity:0,duration:.25},${f3(c.T.s10_b.start - 0.15)});`);
    c.add(`<div class="polaroid" id="s10-t" style="left:1420px;top:300px;width:${330 + 28}px;opacity:0"><img src="assets/samples/M1_007_target_BCSP25F020_SK002_01.jpg" style="width:330px;height:440px"><div class="cap">expected · BCSP25F020</div></div>`);
    c.rise('#s10-t', c.T.s10_b.start, 0.6, 40);
    const tD = c.at('s10_b', 'Grounding DINO');
    c.tw(`tl.fromTo("#s10-box",{opacity:0,scale:1.15},{opacity:1,scale:1,duration:.35,ease:"power3.out"},${f3(tD)});`);
    c.sfx('switch_002.ogg', tD + 0.02, 0.3);
    const studio = fs.readdirSync(path.join(ROOT, 'assets/mosaic')).filter((f) => f.startsWith('s_')).sort().slice(0, 11);
    const grid = [...studio.slice(0, 7), '__T__', ...studio.slice(7, 11)];
    grid.forEach((f, i) => {
      const col = i % 4, row = Math.floor(i / 4);
      const src = f === '__T__' ? 'assets/samples/M1_007_target_BCSP25F020_SK002_01.jpg' : `assets/mosaic/${f}`;
      c.add(`<div class="abs" id="s10-g${i}" style="left:${650 + col * 160}px;top:${330 + row * 182}px;width:140px;height:168px;border-radius:12px;overflow:hidden;background:#fff;box-shadow:0 8px 20px rgba(0,0,0,.1);opacity:0"><img src="${src}" style="width:140px;height:168px;object-fit:cover"></div>`);
    });
    const tG = c.at('s10_b', 'FashionSigLIP');
    grid.forEach((_, i) => c.show(`#s10-g${i}`, tG - 0.2 + i * 0.04, 0.25, '{scale:.9}'));
    c.add(`<div class="lab abs" id="s10-gl" style="left:650px;top:290px;opacity:0">every studio shot · MaxSim</div>`);
    c.blurIn('#s10-gl', tG - 0.2, 0.2);
    c.add(`<div class="abs" id="s10-scan" style="left:650px;top:330px;width:140px;height:168px;border:4px solid ${RED};border-radius:12px;opacity:0"></div>`);
    const tS = c.at('s10_b', 'matches it');
    const hops = [0, 5, 2, 9, 7];
    c.tw(`tl.set("#s10-scan",{opacity:1},${f3(tS)});`);
    hops.forEach((h, i) => c.tw(`tl.set("#s10-scan",{x:${(h % 4) * 160},y:${Math.floor(h / 4) * 182}},${f3(tS + i * 0.16)});`));
    c.tw(`tl.to("#s10-g7",{scale:1.12,duration:.3,ease:"power3.out"},${f3(tS + 0.7)});`);
    c.tw(`tl.to("#s10-scan",{scale:1.12,duration:.3,ease:"power3.out"},${f3(tS + 0.7)});`);
    c.add(`<div class="tag abs" id="s10-ok" style="left:${650 + 3 * 160}px;top:${330 + 182 + 180}px;opacity:0">match ✓</div>`);
    c.show('#s10-ok', tS + 0.8, 0.25, '{y:-8}');
    c.sfx('impactBell_heavy_000.ogg', tS + 0.75, 0.28);
  });
  const w = win(c, { key: 'w', ...WIN, url: URL_A, shots: ['p6_m1007-sent', 'p6_m1007-top', 'p6_pdp_blue'] });
  const tUI = C.start - 0.6;
  toUI(c, w, tUI);
  swap(c, w, 0, 1, tUI + 0.7, 0.3);
  cam(c, w, { x: 60, y: 200, w: 1380, h: 470 }, tUI + 0.9, 0.8);
  const tEx = Math.max(tUI + 0.9 + 0.8 * CAM_PACE + 0.1, c.at('s10_c', 'The exact') + 0.4);
  const tKh = c.at('s10_c', 'shown in khaki');
  const tP = Math.max(c.T.s10_d.start, tEx + 1.9 + 0.6, tKh + 3.6 + 0.3);
  c.lag('s10_d', c.T.s10_d.start, tP);
  hl(c, w, inLog(card('p6_m1007', 0)), 'BCSP25F020 · the exact item', tEx, tP - 0.6);
  note(c, w, `card shows the <em>${esc(LIVE.p6CardColour)}</em> colourway<small>dataset limit: the matched studio photo is the khaki one</small>`, 700, 70, tKh, tP - 0.3);
  c.tw(`tl.set("#${w.id}-url",{textContent:"localhost:3000${cap.p6_pdp.href}"},${f3(tP)});`);
  cam(c, w, null, tP - 0.3, 0.35);
  swap(c, w, 1, 2, tP, 0.3);
  c.sfx('click_002.ogg', tP, 0.35);
  const pd = cap.p6_pdp;
  const S0 = { s: w.b, x: 0, y: 0 };
  const tDB = Math.max(c.at('s10_d', 'colour') - 0.2, tP - 0.3 + 0.35 * CAM_PACE + 0.1);
  hl(c, w, { x: pd.colorLine.x - 4, y: pd.colorLine.y - 2, w: 300, h: pd.colorLine.h + 6 }, 'Dark Blue = the photo’s colour', tDB, null, { st: S0, clipBottom: 900, below: true });
  c.need(tDB + holdFor('Dark Blue = the photo’s colour') + 0.2, 'Dark Blue');
  closeWins(c);
};

/* s11 — Part 7: multimodal search · photo and words blended into one search (storefront mode=blend since #30) */
B.s11 = (c) => {
  const T = c.T;
  c.add(`<div class="eyebrow" id="s11-eb" style="left:130px;top:110px;opacity:0">Part 7 · Multimodal search (CIR)</div>`);
  c.add(`<div class="h1" id="s11-h1" style="left:130px;top:154px;opacity:0">A photo, plus an instruction</div>`);
  c.blurIn('#s11-eb', T.s11_a.start - 0.1, 0.2);
  c.tw(`tl.fromTo("#s11-h1",{opacity:0,filter:"blur(10px)"},{opacity:1,filter:"blur(0px)",duration:.22,ease:"power2.out"},${f3(T.s11_a.start)});`);
  c.sfx('card-slide-5.ogg', T.s11_a.start, 0.32);
  const kw = (s0, words) => words.reduce((acc, w0) => acc.replace(w0, `<b class="kw">${w0}</b>`), esc(s0));
  c.css.push(`.kw{font-weight:600;border-radius:6px;padding:0 4px}.ex .tx{white-space:normal}`);
  c.add(`<div class="abs" id="s11-row0" style="left:0;top:360px;width:1000px;height:280px;opacity:0">
      <div class="polaroid" style="left:110px;top:0;width:${180 + 28}px;padding-bottom:14px"><img src="assets/samples/M2_002_query_ACN6010_GXM_01.jpg" style="width:180px;height:240px"></div>
      <div class="pill ex" style="left:360px;top:60px;width:560px;font-size:28px;padding:20px 26px"><span class="tx" id="s11-tx0">${kw("Find a similar women's sun protection jacket but in blue color.", ['but', 'in blue'])}</span></div>
    </div>`);
  c.rise('#s11-row0', c.at('s11_a', 'A photo'), 0.6, 40);
  c.sfx('card-place-1.ogg', c.at('s11_a', 'A photo'), 0.35);
  c.add(`<svg class="abs" style="left:0;top:0" width="1920" height="1080"><path id="s11-a0" d="M940 500 L1120 500" pathLength="100" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round" stroke-dasharray="100 120" stroke-dashoffset="110"/></svg>`);
  c.add(`<div class="card" id="s11-blend" style="left:1130px;top:390px;width:620px;height:210px;padding:26px 30px;border:3px solid ${RED};opacity:0">
    <div style="display:flex;align-items:center;gap:14px"><span class="chip red" style="position:static">blend</span><span class="lab">one search</span></div>
    <div style="font:600 28px/1.3 'JetBrains Mono',monospace;margin-top:20px">α · photo + (1 − α) · words</div>
    <div style="position:relative;margin-top:24px;height:8px;border-radius:5px;background:#ddd7cd"><div id="s11-knob" class="abs" style="left:0;top:-11px;width:30px;height:30px;border-radius:50%;background:${RED}"></div></div>
  </div>`);
  c.add(`<div class="tag ink abs" id="s11-alpha" style="left:1130px;top:620px;opacity:0">α = ${LIVE.alpha} · set by Qwen3 (live, every case)</div>`);
  const tB = c.at('s11_b', 'blends');
  c.tw(`tl.to("#s11-a0",{strokeDashoffset:0,duration:.4,ease:"power2.inOut"},${f3(tB - 0.3)});`);
  c.pop('#s11-blend', tB);
  c.sfx('switch_002.ogg', tB, 0.25);
  const tQ = c.at('s11_b', 'Qwen3');
  c.tw(`tl.to("#s11-tx0 .kw",{backgroundColor:"${RED}",color:"#fff",duration:.2,stagger:.25},${f3(tQ)});`);
  c.tw(`tl.fromTo("#s11-knob",{x:0},{x:${f3(LIVE.alpha * 560)},duration:1.0,ease:"power2.inOut"},${f3(c.at('s11_b', 'how much'))});`);
  c.show('#s11-alpha', c.at('s11_b', 'how much') + 0.7, 0.3, '{y:-8}');
  c.outBlur('#root > *', c.dur - 0.25, 0.22);
};

/* s12 — Part 7: the cases, each run live in the UI */
const CASES = [
  { line: 's12_a', k: 'p7_m1', id: 'M1_ATN7020', name: 'Target grounding', img: 'M1_ATN7020_DDO_01.jpg', exp: 'M1_target_ATN7020_DEN_10.jpg', target: 'ATN7020', at: 'comes back third' },
  { line: 's12_b', k: 'p7_m2', id: 'M2_002', name: 'Colour modification', img: 'M2_002_query_ACN6010_GXM_01.jpg', exp: 'M2_002_target_ACN6002_TIT_03.jpg', target: 'ACN6002', at: 'The blue target' },
  { line: 's12_c', k: 'p7_m3', id: 'M3_010', name: 'Attribute preservation', img: 'M3_010_query_AKM7018_DEN_10.jpg', exp: 'M3_010_target_AKM7019_DE1_01.jpg', target: 'AKM7019', at: 'The target' },
  { line: 's12_d', k: 'p7_m4a', id: 'M4_014', name: 'Multi-constraint', img: 'M4_014_query_AKM5037_XTH_01.jpg', exp: 'M4_014_target_AKM7018_DEN_10.jpg', target: 'AKM7018', at: 'Here the expected' },
  { line: 's12_e', k: 'p7_m4b', id: 'M4_018', name: 'Multi-constraint · kids', img: 'M4_018_query_AKM7015_TIT_12.jpg', exp: 'M4_018_target_AKK7002_DEN_10.jpg', target: 'AKK7002', at: "the kids'" },
  { line: 's12_f', k: 'p7_diff', id: 'DiffColor', name: 'Different colour', img: 'DiffColor_query_AKM7018_DEN_10.jpg', exp: 'DiffColor_target_AKM7021_GHI_01.jpg', target: 'AKM7021', at: 'on its own' },
];
B.s12 = (c) => {
  const W12 = { x: 640, y: 128, vw: 1220 };
  const w = win(c, { key: 'w', ...W12, url: URL_A, shots: CASES.map((k) => `${k.k}-top`) });
  c.rise(`#${w.id}`, 0.05, 0.6, 60);
  CASES.forEach((cs, i) => {
    const L = c.T[cs.line];
    const t0 = i ? L.start - 0.35 : 0.1;
    const t1 = i < CASES.length - 1 ? c.T[CASES[i + 1].line].start - 0.4 : c.dur;
    const live = LIVE.mm[cs.k];
    const idx = skuIdx(cs.k, cs.target);
    const pid = `s12-p${i}`;
    const hit = idx >= 0;
    c.add(`<div class="abs" id="${pid}" style="left:0;top:0;width:620px;height:960px;opacity:0">
      <div class="eyebrow" style="left:70px;top:132px">Part 7 · Case ${cs.id}</div>
      <div class="h2" style="left:70px;top:172px;width:540px">${cs.name}</div>
      <div class="polaroid" style="left:70px;top:262px;width:${210 + 24}px;padding:12px 12px 0"><img src="assets/samples/${cs.img}" style="width:210px;height:280px"><div class="cap">sample photo</div></div>
      <div class="polaroid" style="left:340px;top:302px;width:${150 + 24}px;padding:12px 12px 0;opacity:.95"><img src="assets/samples/${cs.exp}" style="width:150px;height:200px"><div class="cap">expected</div></div>
      <div class="tag ${hit ? '' : 'ink'}" style="left:340px;top:${302 + 270}px;font-size:17px">${cs.target} ${hit ? `✓ card ${idx + 1}` : '✗ not in top 4'}</div>
      <div class="pill" style="left:70px;top:640px;width:540px;font-size:23px;padding:16px 20px"><span class="tx" style="white-space:normal">${esc(cap[cs.k].text)}</span></div>
      <div class="chip ${live.mode === 'blend' ? 'red' : ''}" style="left:70px;top:${640 + 130}px;font-size:22px">${live.mode}${live.alpha != null ? ` · α ${live.alpha} (Qwen3)` : ''}</div>
    </div>`);
    c.show(`#${pid}`, t0, 0.3, '{x:-20}');
    if (i < CASES.length - 1) c.out(`#${pid}`, t1 - 0.05, 0.2);
    if (i) {
      cam(c, w, null, t0 - 0.05, 0.3);
      swap(c, w, i - 1, i, t0, 0.25);
      c.sfx('card-slide-2.ogg', t0, 0.25);
    }
    const sh = cap[cs.k].shots.top;
    const row = inLog(cardsRow(cs.k));
    const tHit = Math.min(c.at(cs.line, cs.at), t1 - 1.3);
    const camIn = Math.max(t0 + 0.35, tHit - 1.4);
    cam(c, w, union([sh.user.photo, row], 14), camIn, 0.7);
    const tEnd = i < CASES.length - 1 ? t1 + 0.05 : null;
    const missLabel = cs.k === 'p7_m4a' ? 'windbreakers · expected bomber not in top 4' : `${cs.target} not in top 4`;
    let boxAt = Math.max(tHit, camIn + 0.7 * CAM_PACE + 0.08);
    if (cs.k === 'p7_diff') {
      const tSw = Math.max(c.at(cs.line, 'the card switches'), camIn + 0.7 * CAM_PACE + 0.08);
      hl(c, w, inLog(sh.cards[0]), 'AKM7018 · new colourway', tSw, null);
      boxAt = Math.max(boxAt, tSw + 1.0);
    }
    if (hit) hl(c, w, inLog(sh.cards[idx]), `${cs.target} ✓`, boxAt, tEnd);
    else hl(c, w, row, missLabel, boxAt, tEnd);
    const needI = holdFor(hit ? `${cs.target} ✓` : missLabel);
    if (i < CASES.length - 1) c.lag(CASES[i + 1].line, c.T[CASES[i + 1].line].start - 0.35, boxAt + needI + 0.7);
    else c.need(boxAt + needI + 0.3, `${cs.target} box`);
  });
  closeWins(c);
};

/* s13 — Part 7: limitations (fine-grained look-alikes) */
B.s13 = (c) => {
  const T = c.T;
  c.add(`<div class="eyebrow" id="s13-eb" style="left:130px;top:96px;opacity:0">Part 7 · Limitations</div>`);
  c.add(`<div class="h2" id="s13-h" style="left:130px;top:136px;opacity:0">Fine-grained look-alikes</div>`);
  c.blurIn('#s13-eb', T.s13_a.start - 0.1, 0.2);
  c.blurIn('#s13-h', T.s13_a.start, 0.25);
  c.sfx('card-slide-5.ogg', T.s13_a.start, 0.3);
  const row = (k) => { const cs = cap[k].shots.top.cards; return { x: cs[0].x - 4, y: cs[0].y - 4, w: cs[cs.length - 1].x + cs[cs.length - 1].w - cs[0].x + 8, h: Math.min(214, 678 - cs[0].y) }; };
  // 1 · feedback photo
  const r1 = row('p7_limit');
  const c1 = cropOf('p7_limit-top', r1, 1160, 660, 300);
  const skus1 = cap.p7_limit.shots.top.cards.map((x) => x.sku).join(' · ');
  c.add(`<div class="abs" id="s13-a" style="inset:0;opacity:0">
    <div class="polaroid" style="left:130px;top:230px;width:${420 + 28}px"><div style="position:relative"><img src="assets/samples/KCPJ25F038_f060.jpg" style="width:420px;height:420px">
      <span class="tag ink" id="s13-l0" style="left:12px;top:16px;opacity:0">cluttered room</span>
      <span class="tag ink" id="s13-l1" style="left:150px;top:250px;opacity:0">hand + hangtag</span>
      <span class="tag ink" id="s13-l2" style="left:30px;top:370px;opacity:0">uneven light</span></div><div class="cap">case KCPJ25F038_f060 · customer photo</div></div>
    <div class="lab abs" style="left:660px;top:260px">“Find a similar black hooded puffer jacket for kids.” · live top 4</div>
    ${c1.html}
    <div class="abs" style="left:660px;top:${f3(318 + c1.h)}px;font:600 22px/1.3 'JetBrains Mono',monospace;color:#57534d">${skus1}</div>
    <div class="abs" id="s13-a3" style="left:660px;top:${f3(370 + c1.h)}px;width:1120px;font:600 28px/1.35 Inter,sans-serif;color:#3a3732;opacity:0">A very close puffer, <b>${cap.p7_limit.shots.top.cards[0].sku}</b>, comes first · KCPJ25F038 ${LIVE.limitRank ? `backend rank <b style="color:${RED}">#${LIVE.limitRank}</b> of 12` : `<b style="color:${RED}">not in the backend's top 12</b>`}</div>
  </div>`);
  c.show('#s13-a', T.s13_b.start - 0.15, 0.4, '{y:30}');
  [['s13-l0', 'clutter'], ['s13-l1', 'hand'], ['s13-l2', 'uneven light']].forEach(([id, ph]) => c.show(`#${id}`, c.at('s13_b', ph) - 0.1, 0.25, '{y:-6}'));
  c.blurIn('#s13-a3', c.at('s13_c', 'comes first') - 0.2, 0.25);
  // 2 · look-alike polo (the backend ranks the target high, but it is out of stock, so the shop shows the next one)
  const tD = T.s13_d.start;
  c.tw(`tl.to("#s13-a",{opacity:0,y:-20,duration:.3,ease:"power2.in"},${f3(tD - 0.3)});`);
  const r2 = row('p7_m1003');
  const c2 = cropOf('p7_m1003-top', r2, 1160, 660, 300);
  c.add(`<div class="abs" id="s13-b" style="inset:0;opacity:0">
    <div class="polaroid" style="left:130px;top:230px;width:${330 + 28}px"><img src="assets/samples/M1_003_query_APM7440.jpg" style="width:330px;height:440px"><div class="cap">case M1_003 · look-alike polo</div></div>
    <div class="lab abs" style="left:660px;top:260px">“Find the black polo shirt the model is wearing.” · live top 4</div>
    ${c2.html}
    <div class="abs" style="left:660px;top:${f3(318 + c2.h)}px;font:600 22px/1.3 'JetBrains Mono',monospace;color:#57534d">${cap.p7_m1003.shots.top.cards.map((x) => x.sku).join(' · ')}</div>
    <div class="abs" id="s13-b3" style="left:660px;top:${f3(370 + c2.h)}px;width:1120px;font:600 28px/1.35 Inter,sans-serif;color:#3a3732;opacity:0">Backend ranks the target APM7440 <b style="color:${RED}">#${LIVE.m1003Rank}</b>, behind ${LIVE.m1003Rank - 1 === 1 ? 'one look-alike polo' : `${LIVE.m1003Rank - 1} look-alike polos`}.<br><span style="color:#8a847a;font-size:24px">It is out of stock, so the shop shows the next match instead.</span></div>
  </div>`);
  c.show('#s13-b', tD - 0.1, 0.4, '{y:30}');
  c.blurIn('#s13-b3', tD + 0.25, 0.25);
  // 3 · sibling SKU
  const tE = T.s13_e.start;
  c.tw(`tl.to("#s13-b",{opacity:0,y:-20,duration:.3,ease:"power2.in"},${f3(tE - 0.3)});`);
  const r3 = row('p7_m1010');
  const c3 = cropOf('p7_m1010-top', r3, 1160, 660, 300);
  c.add(`<div class="abs" id="s13-c" style="inset:0;opacity:0">
    <div class="polaroid" style="left:130px;top:230px;width:${330 + 28}px"><img src="assets/samples/M1_010_query_BTN7006.jpg" style="width:330px;height:440px"><div class="cap">case M1_010 · sibling SKU</div></div>
    <div class="lab abs" style="left:660px;top:260px">“Find the dark blue lounge set the model is wearing.” · live top 4</div>
    ${c3.html}
    <div class="abs" style="left:660px;top:${f3(318 + c3.h)}px;font:600 22px/1.3 'JetBrains Mono',monospace;color:#57534d">${cap.p7_m1010.shots.top.cards.map((x) => x.sku).join(' · ')}</div>
    <div class="abs" id="s13-c3" style="left:660px;top:${f3(370 + c3.h)}px;width:1120px;font:600 28px/1.35 Inter,sans-serif;color:#3a3732;opacity:0">Its twin, BTN7005, comes ${LIVE.m1010SiblingRank === 1 ? 'first' : `#${LIVE.m1010SiblingRank}`}; expected BTN7006 is not in the top 4.<br><span style="color:#8a847a;font-size:24px">backend · sibling BTN7005 #${LIVE.m1010SiblingRank} · BTN7006 ${LIVE.m1010TargetRank ? `#${LIVE.m1010TargetRank}` : 'not in top 12'}</span></div>
  </div>`);
  c.show('#s13-c', tE - 0.1, 0.4, '{y:30}');
  c.blurIn('#s13-c3', tE + 0.2, 0.25);
};

/* s15 — Part 8: the RFID kiosk, the principle only (the live kiosk is shown on the real device in the talk) */
function hangtag(id, { w = 150, h = 236 } = {}) {
  const ant = 'M14 30 h10 v-12 h10 v12 h10 v-12 h10 v12 h10 v-12 h10 v12 h10 M84 30 h10 v12 h10 v-12 h10 v12 h10 v-12 h10 v12 h10';
  return `<div class="abs" id="${id}" style="width:${w}px;height:${h}px;background:#fff;border-radius:14px;box-shadow:0 16px 36px rgba(17,17,17,.22);padding:18px 14px">
    <div style="position:absolute;left:50%;top:12px;width:16px;height:16px;margin-left:-8px;border-radius:50%;background:${PAPER};box-shadow:inset 0 0 0 2px #d8d2c8"></div>
    <div style="margin-top:22px;text-align:center;font:800 22px/1 'JetBrains Mono',monospace;letter-spacing:.22em">MODA</div>
    <div style="margin:10px auto 0;width:96px;height:30px;background:repeating-linear-gradient(90deg,${INK} 0 2px,transparent 2px 4px,${INK} 4px 5px,transparent 5px 8px)"></div>
    <div style="position:relative;margin:16px auto 0;width:${w - 28}px;height:${h - 136}px;border-radius:10px;background:rgba(225,29,72,.06);border:1.5px dashed rgba(225,29,72,.45)">
      <svg viewBox="0 0 182 60" width="100%" height="100%" style="position:absolute;inset:0"><path d="${ant}" transform="translate(-6,0) scale(.9,1)" fill="none" stroke="#B4883E" stroke-width="3" stroke-linejoin="round"/></svg>
      <div id="${id}-chip" style="position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;background:${INK};border-radius:3px"></div>
    </div>
  </div>`;
}
B.s15 = (c) => {
  const T = c.T;
  const GREEN = '#15803D', AMBER = '#C2410C';
  c.add(`<div class="eyebrow" id="s15-eb" style="left:130px;top:96px;opacity:0">Part 8 · RFID self-scan kiosk</div>`);
  c.add(`<div class="h2" id="s15-h" style="left:130px;top:136px;opacity:0">Set it down. It knows what it is.</div>`);
  c.blurIn('#s15-eb', T.s15_a.start - 0.1, 0.2);
  c.blurIn('#s15-h', T.s15_a.start + 0.1, 0.25);
  c.sfx('card-slide-5.ogg', T.s15_a.start, 0.3);
  // the tray reader, the jacket with its hangtag, radio rings
  const TRAY = { x: 200, y: 820, w: 600, h: 86 };
  const rx = TRAY.x + TRAY.w / 2, ry = TRAY.y + 10;
  for (let i = 0; i < 4; i++) c.add(`<div class="abs" id="s15-ring${i}" style="left:${rx - 300}px;top:${ry - 300}px;width:600px;height:600px;border-radius:50%;border:5px solid ${RED};opacity:0;clip-path:inset(0 0 50% 0)"></div>`);
  c.add(`<div class="abs" id="s15-tray" style="left:${TRAY.x}px;top:${TRAY.y}px;width:${TRAY.w}px;height:${TRAY.h}px;border-radius:22px;background:linear-gradient(#2a2a2e,#141416);box-shadow:0 24px 50px rgba(17,17,17,.28),inset 0 2px 0 rgba(255,255,255,.12);opacity:0">
    <div style="position:absolute;left:26px;top:31px;width:12px;height:12px;border-radius:50%;background:${RED};box-shadow:0 0 12px ${RED}"></div>
    <div style="position:absolute;left:52px;top:28px;font:500 20px/1 'JetBrains Mono',monospace;letter-spacing:.18em;color:#e8e3da">RFID READER · TRAY</div></div>`);
  c.add(`<div class="abs" id="s15-piece" style="left:${rx - 190}px;top:350px;width:330px;height:460px;opacity:0">
    <div class="card" style="left:0;top:0;width:300px;height:440px;padding:12px;overflow:hidden"><img src="assets/img/tweed_jacket.jpg" style="width:276px;height:416px;object-fit:cover;border-radius:12px;display:block"></div>
    <svg class="abs" style="left:252px;top:20px" width="90" height="80"><path d="M10 10 C 40 0, 70 30, 72 66" fill="none" stroke="#8f8a82" stroke-width="2.5"/></svg>
    ${hangtag('s15-tag')}
  </div>`);
  c.set('#s15-tag', '{left:262,top:96,rotation:-6}', 0);
  c.add(`<div class="abs" id="s15-ok" style="left:${rx - 30}px;top:300px;opacity:0"><span class="verdict" style="display:inline-flex;align-items:center;border-radius:12px;padding:10px 16px;font:700 24px/1 Inter,sans-serif;color:#fff;background:${GREEN}">✓ on the tray</span></div>`);
  c.add(`<div class="abs" id="s15-swipe" style="left:-160px;top:600px;width:120px;height:120px;border-radius:50%;overflow:hidden;border:4px solid #fff;box-shadow:0 8px 20px rgba(0,0,0,.25);opacity:0"><img src="assets/img/sun_jacket.jpg" style="width:100%;height:100%;object-fit:cover;object-position:50% 30%"></div>`);
  // right column: inside the tag → the code → the registry
  const X = 1010;
  c.add(`<div class="abs" id="s15-lens" style="left:${X}px;top:290px;width:400px;height:250px;border-radius:24px;background:#fff;box-shadow:0 24px 60px rgba(17,17,17,.18);opacity:0;padding:22px 26px">
    <div class="lab">inside the tag</div>
    <svg viewBox="0 0 300 120" width="320" height="128" style="margin-top:14px"><path d="M10 60 h22 v-30 h22 v30 h22 v-30 h22 v30 h20 M188 60 h20 v30 h22 v-30 h22 v30 h22 v-30 h22" fill="none" stroke="#B4883E" stroke-width="5" stroke-linejoin="round"/><rect x="130" y="42" width="38" height="38" rx="5" fill="${INK}"/></svg>
    <div style="display:flex;justify-content:space-between;font:500 20px/1 'JetBrains Mono',monospace;color:#57534d;margin-top:6px"><span>antenna</span><span style="color:${INK};font-weight:700">chip</span><span>antenna</span></div>
  </div>`);
  c.add(`<svg class="abs" id="s15-path" style="left:0;top:0;overflow:visible" width="1920" height="1080"><path id="s15-path-a" d="M ${rx + 222} 564 C ${rx + 330} 564, ${X - 110} 624, ${X - 10} 624" fill="none" stroke="${RED}" stroke-width="3" stroke-dasharray="10 10" opacity="0"/></svg>`);
  const epc = RF.epc.match(/.{4}/g).join(' ');
  c.add(`<div class="abs" id="s15-code" style="left:${X}px;top:560px;border-radius:20px;background:${INK};color:#fff;opacity:0;padding:20px 26px">
    <div style="font:600 18px/1 'JetBrains Mono',monospace;letter-spacing:.16em;color:#FF8FA8">TAG ANSWERS · EPC</div>
    <div id="s15-epc" style="font:700 36px/1 'JetBrains Mono',monospace;letter-spacing:.04em;margin-top:14px;white-space:nowrap">${epc}</div></div>`);
  c.add(`<div class="abs" id="s15-look" style="left:${X}px;top:712px;opacity:0"><div class="lab">looked up in the tag registry</div>
    <div style="display:flex;gap:14px;margin-top:16px">${[[RF.product, INK], [RF.colour, '#3B82C4'], [RF.size, RED]].map(([t, bg], i) => `<span id="s15-k${i}" style="opacity:0;display:inline-block;border-radius:12px;padding:12px 18px;font:700 26px/1 Inter,sans-serif;color:#fff;background:${bg}">${esc(t)}</span>`).join('')}</div></div>`);
  // the read rule (s15_d)
  const row = (i, ok, what, why) => `<div class="abs" id="s15-r${i}" style="left:0;top:${150 + i * 78}px;width:760px;height:64px;opacity:0;display:flex;align-items:center;gap:18px;background:#fff;border-radius:16px;padding:0 20px;box-shadow:0 10px 24px rgba(17,17,17,.08)">
      <span style="display:inline-block;min-width:150px;text-align:center;border-radius:10px;padding:9px 12px;font:700 22px/1 Inter,sans-serif;color:#fff;background:${ok ? GREEN : AMBER}">${ok ? '✓ counts' : '✕ ignored'}</span>
      <span style="font:600 26px/1 Inter,sans-serif">${what}</span><span style="font:500 20px/1 'JetBrains Mono',monospace;color:#57534d;margin-left:auto">${why}</span></div>`;
  c.add(`<div class="abs" id="s15-rule" style="left:${X}px;top:290px;width:780px;height:420px;opacity:0">
    <div class="lab">a read counts only if the piece</div>
    <div style="display:flex;gap:14px;margin-top:16px"><span class="chip" style="position:static;font-size:24px">rests ≥ ${RF.rule.rest_s} s</span><span class="chip" style="position:static;font-size:24px">signal &gt; ${RF.rule.rssi_min_dbm} dBm</span></div>
    ${row(0, true, 'Set down on the tray', `${RF.log.placed_s} s`)}${row(1, false, 'Swiped past', `${RF.log.swipe_s} s`)}${row(2, false, 'Stock 1 m away', `${RF.log.weak_dbm} dBm`)}
    <div class="mono abs" style="left:0;top:392px;font-size:18px;color:#6b665e;white-space:nowrap">values from the kiosk's reader log (simulated reads)</div>
  </div>`);

  const tA = T.s15_a.start, tC = T.s15_c.start, tD = T.s15_d.start;
  c.rise('#s15-tray', tA + 0.2, 0.6, 40);
  c.tw(`tl.fromTo("#s15-piece",{opacity:0,y:-520,rotation:-4},{opacity:1,y:0,rotation:0,duration:.9,ease:"bounce.out"},${f3(tA + 0.5)});`);
  c.sfx('drop_002.ogg', tA + 0.85, 0.55);
  const tTag = c.at('s15_b', 'small tag');
  c.tw(`tl.to("#s15-tag",{rotation:4,scale:1.12,duration:.35,ease:"power2.out",yoyo:true,repeat:1},${f3(tTag - 0.1)});`);
  c.show('#s15-lens', tTag, 0.45, '{x:-30}');
  const tRadio = c.at('s15_b', 'sends out radio');
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < 4; i++)
      c.tw(`tl.fromTo("#s15-ring${i}",{opacity:.95,scale:.12},{opacity:0,scale:1.15,duration:.95,ease:"power1.out",immediateRender:false},${f3(tRadio + k * 1.0 + i * 0.25)});`);
  c.sfx('glitch_002.ogg', tRadio + 0.05, 0.18);
  const tAns = c.at('s15_b', 'answers');
  c.tw(`tl.to("#s15-tag-chip",{background:"${RED}",boxShadow:"0 0 0 10px rgba(225,29,72,.25)",duration:.25,yoyo:true,repeat:3},${f3(tAns)});`);
  c.out('#s15-lens', tAns - 0.1, 0.25);
  c.show('#s15-code', tAns, 0.4, '{x:-30}');
  c.tw(`tl.fromTo("#s15-path-a",{opacity:0,strokeDashoffset:200},{opacity:1,strokeDashoffset:0,duration:.6,ease:"power2.out"},${f3(tAns - 0.15)});`);
  c.tw(`tl.fromTo("#s15-epc",{clipPath:"inset(0 100% 0 0)"},{clipPath:"inset(0 0% 0 0)",duration:1.1,ease:"steps(29)"},${f3(tAns + 0.25)});`);
  c.sfx('click_002.ogg', tAns + 0.25, 0.35);
  c.show('#s15-look', tC, 0.3);
  [['product', 0], ['colour', 1], ['size', 2]].forEach(([ph, i]) => {
    c.pop(`#s15-k${i}`, c.at('s15_c', ph) - 0.05, 0.4);
    c.sfx('card-place-1.ogg', c.at('s15_c', ph), 0.35);
  });
  // the rule: the code column gives way to the three cases
  c.tw(`tl.to("#s15-code, #s15-look, #s15-path",{opacity:0,y:-16,duration:.3,ease:"power2.in"},${f3(tD - 0.35)});`);
  c.show('#s15-rule', tD - 0.05, 0.35, '{y:20}');
  const t0 = c.at('s15_d', 'rests on the tray');
  c.show('#s15-r0', t0 - 0.1, 0.3, '{x:24}');
  c.pop('#s15-ok', t0, 0.4);
  const t1 = c.at('s15_d', 'swipe past');
  c.tw(`tl.fromTo("#s15-swipe",{opacity:1,x:0},{opacity:1,x:${TRAY.w + 420},duration:.9,ease:"none",immediateRender:false},${f3(t1 - 0.2)});`);
  c.set('#s15-swipe', '{opacity:0}', t1 + 0.75);
  c.show('#s15-r1', t1, 0.3, '{x:24}');
  c.sfx('impactSoft_medium_003.ogg', t1 + 0.1, 0.3);
  const t2 = c.at('s15_d', 'stock nearby');
  c.show('#s15-r2', t2, 0.3, '{x:24}');
  c.sfx('impactSoft_medium_003.ogg', t2 + 0.1, 0.3);
  c.outBlur('#root > *', c.dur - 0.25, 0.22);
};

/* s14 — Outro */
B.s14 = (c) => {
  c.css.push(`#root{background:#0f0f10;color:#fff}`);
  c.add(`<div class="abs" id="s14-logo" style="left:0;right:0;top:250px;text-align:center;font:900 200px/1 Inter,sans-serif;letter-spacing:.06em">${'MODA'.split('').map((ch, i) => `<span class="w" id="s14-l${i}" style="opacity:0">${ch}</span>`).join('')}</div>`);
  const tA = c.T.s14_a.start;
  for (let i = 0; i < 4; i++) c.tw(`tl.fromTo("#s14-l${i}",{opacity:0,filter:"blur(10px)"},{opacity:1,filter:"blur(0px)",duration:.28,ease:"power3.out"},${f3(tA + i * 0.08)});`);
  c.sfx('impactBell_heavy_000.ogg', tA + 0.05, 0.45);
  const three = [['reads.', 'reads'], ['looks.', 'looks'], ['remembers.', 'remembers']];
  c.add(`<div class="abs" style="left:0;right:0;top:500px;text-align:center;font:700 64px/1 Inter,sans-serif;letter-spacing:-.02em">${three.map(([w], i) => `<span class="w" id="s14-t${i}" style="opacity:0;margin:0 18px;${i === 1 ? `color:${RED}` : ''}">${w}</span>`).join('')}</div>`);
  three.forEach(([, ph], i) => c.blurIn(`#s14-t${i}`, c.at('s14_a', ph) - 0.05, 0.18));
  c.add(`<div class="abs" id="s14-store" style="left:0;right:0;top:640px;text-align:center;font:600 40px/1 Inter,sans-serif;color:#cfc9bf;opacity:0">online · in the store</div>`);
  c.rise('#s14-store', c.at('s14_a', 'online') - 0.1, 0.6, 24);
  c.add(`<div class="abs" id="s14-cred" style="left:0;right:0;top:880px;text-align:center;font:500 19px/1.6 'JetBrains Mono',monospace;color:#8f8a82;opacity:0">YODY catalogue · Next.js · FastAPI · Qdrant · FashionSigLIP · Grounding DINO · Qwen3 1.7B (Ollama) · RFID: Nextwaves UHF readers<br>Voice: VoxCPM2 · Video: HyperFrames · Music: Sascha Ende, ende.app (CC BY 4.0) · SFX: Kenney (CC0)</div>`);
  c.show('#s14-cred', c.T.s14_a.start + 0.2, 0.6);
};

/* ------------------------------------------------------------------ */
/* Write files                                                          */
/* ------------------------------------------------------------------ */
fs.mkdirSync(path.join(ROOT, 'compositions'), { recursive: true });
for (const sc of SCENES) {
  const c = ctxFor(sc);
  B[sc.id](c);
  if (c.needT && c.needT > sc.dur + 0.05) PACE.push(`  ~ ${sc.id}: needs +${f3(c.needT - sc.dur)}s of tail (${c.needWhat})`);
  else if (c.needT && c.needT < sc.dur - 0.3) SLACK.push(`  · ${sc.id}: ${f3(sc.dur - c.needT)}s spare tail`);
  const file = `<template>
  <style>${BASE_CSS}${c.css.join('\n')}</style>
  <div id="root" data-composition-id="${sc.id}" data-width="1920" data-height="1080">
${c.html.join('\n')}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    ${c.js.join('\n    ')}
    tl.set({}, {}, ${sc.dur});
    window.__timelines["${sc.id}"] = tl;
  </script>
</template>
`;
  fs.writeFileSync(path.join(ROOT, 'compositions', `${sc.id}.html`), file);
}

/* captions: one host, one group visible at a time */
const groups = [];
for (const sc of SCENES) {
  for (const [id, L] of Object.entries(sc.T)) {
    // split at sentence/clause ends, then by length (≤ 9 words)
    const parts = [];
    for (const seg of L.text.split(/(?<=[.?!:,])\s+/)) {
      const ws = seg.split(/\s+/);
      if (ws.length <= 9) parts.push(seg);
      else { const h = Math.ceil(ws.length / 2); parts.push(ws.slice(0, h).join(' '), ws.slice(h).join(' ')); }
    }
    // merge tiny fragments into neighbours
    const merged = [];
    for (const p of parts) {
      if (merged.length && (words(p) <= 2 || words(merged[merged.length - 1]) <= 2) && words(merged[merged.length - 1]) + words(p) <= 10) merged[merged.length - 1] += ' ' + p;
      else merged.push(p);
    }
    const total = merged.reduce((a, p) => a + p.length, 0);
    let t = sc.start + L.start;
    merged.forEach((p, i) => {
      const d = (L.dur * p.length) / total;
      groups.push({ text: p, start: f3(t - 0.05), dur: f3(d + (i === merged.length - 1 ? 0.25 : 0.02)) });
      t += d;
    });
  }
}
const capHtml = `<template>
  <style>
    #root{position:absolute;inset:0;pointer-events:none}
    .cg{position:absolute;left:0;right:0;bottom:62px;display:flex;justify-content:center}
    .cg span{display:inline-block;max-width:1480px;text-align:center;background:rgba(17,17,17,.86);color:#fff;font:600 36px/1.3 Inter,sans-serif;padding:10px 26px;border-radius:14px;letter-spacing:-.005em}
  </style>
  <div id="root" data-composition-id="captions" data-width="1920" data-height="1080">
${groups.map((g, i) => `    <div class="cg clip" id="cg${i}" data-start="${g.start}" data-duration="${g.dur}" data-layout-allow-caption-zone><span id="cg${i}-t">${esc(g.text)}</span></div>`).join('\n')}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
${groups.map((g, i) => `    tl.fromTo("#cg${i}-t",{opacity:0},{opacity:1,duration:0.12},${g.start});tl.to("#cg${i}-t",{opacity:0,duration:0.1},${f3(g.start + g.dur - 0.1)});`).join('\n')}
    tl.set({}, {}, ${TOTAL});
    window.__timelines["captions"] = tl;
  </script>
</template>
`;
fs.writeFileSync(path.join(ROOT, 'compositions', 'captions.html'), capHtml);

/* root */
const lastVoiceEnd = (() => { const s = SCENES[SCENES.length - 1]; const L = Object.values(s.T).pop(); return f3(s.start + L.end); })();
const voiceTags = [];
for (const sc of SCENES)
  for (const [id, L] of Object.entries(sc.T)) {
    const file = voice[id]?.file ? `assets/voice/final/${voice[id].file}` : null;
    if (file) voiceTags.push(`      <audio id="v_${id}" src="${file}" data-start="${f3(sc.start + L.start)}" data-duration="${L.dur}" data-track-index="3" data-volume="1"></audio>`);
  }
// sfx lanes: a second lane only where two overlap
const sfxLen = {};
for (const f of new Set(SFX.map((s) => s.file))) sfxLen[f] = f3(parseFloat(execFileSync('/opt/homebrew/bin/ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(ROOT, 'assets/sfx', f)]).toString()) - 0.01);
const lanes = [];
const sfxTags = SFX.sort((a, b) => a.t - b.t).map((s, i) => {
  let lane = 0;
  while ((lanes[lane] ?? -1) > s.t) lane++;
  lanes[lane] = s.t + sfxLen[s.file];
  return `      <audio id="fx${i}" src="assets/sfx/${s.file}" data-start="${s.t}" data-duration="${sfxLen[s.file]}" data-track-index="${5 + lane}" data-volume="${s.vol}"></audio>`;
});
const index = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <title>MODA · AI Retail Assistant — demo</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: ${PAPER}; }
      #bg { position: absolute; inset: 0; background: ${PAPER}; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${TOTAL}" data-width="1920" data-height="1080">
      <div id="bg"></div>
${SCENES.map((s) => `      <div id="${s.id}" data-composition-id="${s.id}" data-composition-src="compositions/${s.id}.html" data-start="${s.start}" data-duration="${s.dur}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080"></div>`).join('\n')}
      <div id="captions" data-composition-id="captions" data-composition-src="compositions/captions.html" data-start="0" data-duration="${TOTAL}" data-track-index="2" data-track-kind="captions" data-width="1920" data-height="1080" style="z-index:50"></div>
${voiceTags.join('\n')}
      <audio id="bgm" src="assets/music/bed.mp3" data-start="0" data-duration="${TOTAL}" data-track-index="4" data-volume="1"></audio>
${sfxTags.join('\n')}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = gsap.timeline({ paused: true });
    </script>
  </body>
</html>
`;
fs.writeFileSync(path.join(ROOT, 'index.html'), index);
fs.writeFileSync(path.join(ROOT, 'data', 'timeline.json'), JSON.stringify({ total: TOTAL, lastVoiceEnd, scenes: SCENES.map((s) => ({ id: s.id, name: s.name, start: s.start, dur: s.dur })) }, null, 2));
const NEEDS = [];
if (SLACK.length) { console.log('spare time:'); SLACK.forEach((x) => console.log(x)); }
if (PACE.length) { console.log('beats running behind their lines:'); PACE.forEach((x) => console.log(x)); }
if (HL_REPORT.length) {
  console.log(`highlight boxes shown shorter than they need (${HL_REPORT.length}):`);
  for (const r of HL_REPORT) console.log(`  ~ ${r.scene} @${r.at.toFixed(1)}s (local ${r.local}) "${r.label}" ${r.shown}s < ${r.need}s, cut by ${r.by}`);
}
console.log(`built ${SCENES.length} scenes · ${groups.length} caption groups · ${SFX.length} sfx · total ${TOTAL}s (${Math.floor(Math.round(TOTAL) / 60)}:${String(Math.round(TOTAL) % 60).padStart(2, '0')}) · voice clips ${voiceTags.length}`);
SCENES.forEach((s) => console.log(`  ${s.id} ${s.name.padEnd(32)} ${s.start.toFixed(1).padStart(6)} +${s.dur.toFixed(1)}`));
