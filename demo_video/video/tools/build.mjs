#!/usr/bin/env node
/**
 * Builds the HyperFrames project for the MODA demo film from three sources:
 *   narration.json            what is said, scene by scene
 *   assets/voice/final.json   how long each line really is (VoxCPM2 clips)
 *   data/captures.json        what the real storefront showed (card boxes, replies)
 * and writes index.html, compositions/s01…s12.html and compositions/captions.html.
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
  s01: { lead: 0.6, tail: 0.8 },
  s02: { lead: 0.25, gap: 0.4, tail: 0.9 },
  s03: { lead: 0.3, gap: 0.3, tail: 0.9 },
  s04: { lead: 0.9, tail: 1.2 },
  s05: { lead: 0.4, gap: 0.4, tail: 2.6 },
  s06: { lead: 0.4, gap: 0.35, tail: 5.5 },
  s07: { lead: 0.4, gap: 0.35, post: { s07_b: 2.6, s07_c: 1.5 }, tail: 2.2 },
  s08: { lead: 0.4, post: { s08_a: 3.4 }, tail: 2.4 },
  s09: { lead: 0.4, gap: 0.4, tail: 2.8 },
  s10: { lead: 0.4, gap: 0.35, post: { s10_b: 0.7 }, tail: 2.6 },
  s11: { lead: 0.4, gap: 0.35, post: { s11_b: 1.9, s11_c: 1.0, s11_e: 1.3 }, tail: 2.4 },
  s12: { lead: 0.5, tail: 3.3 },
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
  const w = { key, x, y, vw, vh, b, st: { s: b, x: 0, y: 0 }, shots, id: `${c.id}-${key}`, ov: [] };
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
function cam(c, w, r, t, d = 0.9, maxS) {
  const st = camFor(w, r, maxS);
  w.st = st;
  c.tw(`tl.to("#${w.id}-cam",{scale:${st.s},x:${st.x},y:${st.y},duration:${d},ease:"power2.inOut"},${f3(t)});`);
}
function swap(c, w, from, to, t, d = 0.28) {
  c.tw(`tl.to(${q(w.img(to))},{opacity:1,duration:${d},ease:"power1.inOut"},${f3(t)});`);
  if (from != null) c.tw(`tl.set(${q(w.img(from))},{opacity:0},${f3(t + d + 0.01)});`);
}
/** A highlight box over a css rect, placed for the camera state it will appear under. */
function hl(c, w, r, label, t, t2, { st = null, pad = 6, below = false, clipBottom = 676 } = {}) {
  if (t2 && t2 < t + 0.9) { console.warn(`  ! ${c.id}: highlight "${label}" would show ${f3(t2 - t)}s; holding 0.9s`); t2 = t + 0.9; }
  const S = st || w.st;
  const rr = { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: Math.min(r.h, clipBottom - r.y) + pad * 2 };
  const id = c.uid('hl');
  const L = f3(rr.x * S.s + S.x), Tp = f3(rr.y * S.s + S.y), W = f3(rr.w * S.s), H = f3(rr.h * S.s);
  const isBelow = below || Tp < 56;
  w.ov.push(`<div class="hl${isBelow ? ' below' : ''}" id="${id}" style="left:${L}px;top:${Tp}px;width:${W}px;height:${H}px;opacity:0">${label ? `<b>${label}</b>` : ''}</div>`);
  c.tw(`tl.fromTo("#${id}",{opacity:0,scale:1.05},{opacity:1,scale:1,duration:.32,ease:"power3.out"},${f3(t)});`);
  if (t2) c.tw(`tl.to("#${id}",{opacity:0,duration:.2},${f3(t2)});`);
  c.sfx('select_008.ogg', t + 0.02, 0.32);
  return id;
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
  // what you type → a typed query; what you show → a photo
  pill(c, { id: 's01-type', text: 'black polo, size L, under 350k', x: 860, y: 384, size: 30 });
  const tType = c.at('s01_a', 'type');
  typePill(c, 's01-type', 'black polo, size L, under 350k', tType, 40);
  c.add(`<div class="polaroid" id="s01-photo" style="left:1480px;top:300px;width:330px;opacity:0"><img src="assets/samples/M1_ATN7020_DDO_01.jpg" style="height:400px"><div class="cap">a photo</div></div>`);
  const tShow = c.at('s01_a', 'show');
  c.tw(`tl.fromTo("#s01-photo",{opacity:0,y:90,rotation:8},{opacity:1,y:0,rotation:-5,duration:.7,ease:"expo.out"},${tShow});`);
  c.sfx('card-place-1.ogg', tShow + 0.05, 0.5);
  c.outBlur('#root .hook, #s01-type, #s01-photo', c.dur - 0.3, 0.25);
};

/* s02 — Meet MODA: the YODY catalogue */
B.s02 = (c) => {
  const files = fs.readdirSync(path.join(ROOT, 'assets/mosaic')).filter((f) => f.endsWith('.jpg')).sort();
  // interleave model and studio shots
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
  // logo
  c.add(`<div id="s02-logo" class="abs" style="z-index:4;left:0;right:0;top:330px;text-align:center;font:900 230px/1 Inter,sans-serif;letter-spacing:.06em;color:${INK}">${'MODA'.split('').map((ch, i) => `<span class="w" id="s02-l${i}" style="opacity:0">${ch}</span>`).join('')}</div>`);
  c.add(`<div id="s02-sub" class="abs" style="left:0;right:0;top:590px;text-align:center;font:600 38px/1.2 Inter,sans-serif;color:#3a3732">${['fashion', 'web', 'store', '·', 'built', 'on', 'the', 'real', '<b style="color:' + RED + '">YODY</b>', 'catalogue'].map((wd, i) => `<span class="w" id="s02-s${i}" style="opacity:0">${wd}</span>`).join(' ')}</div>`);
  const tA = c.at('s02_a', 'MODA');
  for (let i = 0; i < 4; i++) c.tw(`tl.fromTo("#s02-l${i}",{opacity:.0,filter:"blur(10px)",y:20},{opacity:1,filter:"blur(0px)",y:0,duration:.3,ease:"power3.out"},${f3(tA + i * 0.08)});`);
  c.sfx('impactSoft_medium_001.ogg', tA + 0.05, 0.55);
  for (let i = 0; i < 10; i++) c.blurIn(`#s02-s${i}`, c.at('s02_a', 'our fashion') + i * 0.09, 0.16);
  // part two: the real home page + numbers
  const tB = c.T.s02_b.start;
  c.tw(`tl.to("#s02-logo",{x:-640,y:-262,scale:.4,duration:.8,ease:"power3.inOut"},${f3(tB - 0.2)});`);
  c.tw(`tl.to("#s02-sub",{y:-430,scale:.7,opacity:0,duration:.6,ease:"power3.inOut"},${f3(tB - 0.2)});`);
  c.tw(`tl.to("#s02-veil",{opacity:.0,duration:.6},${f3(tB - 0.2)});`);
  c.add(`<div id="s02-dim" class="abs" style="inset:0;background:rgba(244,241,235,.9);opacity:0"></div>`);
  c.tw(`tl.to("#s02-dim",{opacity:1,duration:.6},${f3(tB - 0.2)});`);
  const w = win(c, { key: 'w', x: 640, y: 210, vw: 1160, url: 'localhost:3000', shots: ['home-s0', 'home-s1', 'home-s2', 'home-s3', 'home-s4'] });
  c.rise(`#${w.id}`, tB + 0.1, 0.8, 120);
  c.sfx('card-slide-2.ogg', tB + 0.1, 0.4);
  // scroll: each section slides up into place as the page moves
  const span = c.dur - tB - 1.6;
  for (let i = 1; i < 5; i++) {
    const t = tB + 1.0 + (span * (i - 1)) / 4;
    c.tw(`tl.fromTo(${q(w.img(i))},{opacity:0,y:90},{opacity:1,y:0,duration:.5,ease:"power2.out",immediateRender:false},${f3(t)});`);
    c.tw(`tl.set(${q(w.img(i - 1))},{opacity:0},${f3(t + 0.52)});`);
  }
  const stats = [
    ['1,182', 'products', 'eleven hundred products', 1182, ''],
    ['11,500+', 'colour × size variants', 'eleven thousand colour', 11500, '+'],
    ['10,000+', 'studio & model photos', 'ten thousand', 10000, '+'],
  ];
  stats.forEach(([, label, phrase, n, suf], i) => {
    const id = `s02-st${i}`;
    c.add(`<div class="abs" id="${id}" style="left:120px;top:${250 + i * 200}px;opacity:0"><div id="${id}-n" style="font:800 92px/1 Inter,sans-serif;letter-spacing:-.03em">0</div><div style="font:600 28px/1.3 Inter,sans-serif;color:#57534d;margin-top:8px">${label}</div></div>`);
    const t = c.at('s02_b', phrase) - 0.15;
    c.rise(`#${id}`, t, 0.6, 30);
    c.tw(`(function(){var o={v:0},el=document.getElementById("${id}-n");tl.fromTo(o,{v:0},{v:${n},duration:1.2,ease:"power2.out",onUpdate:function(){el.textContent=Math.round(o.v).toLocaleString("en-US")+(o.v>=${n}?"${suf}":"")}},${f3(t + 0.05)});})();`);
    c.sfx('drop_001.ogg', t + 0.05, 0.35);
  });
  closeWins(c);
};

/* s03 — How it works: one diagram that grows */
B.s03 = (c) => {
  c.add(`<div class="eyebrow" style="left:110px;top:92px">How it works</div>`);
  const node = (id, x, y, w, h, title, sub, red = false) =>
    c.add(`<div class="card" id="${id}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;padding:24px 26px;opacity:0;${red ? `border:3px solid ${RED};` : ''}"><div style="font:800 34px/1.1 Inter,sans-serif;letter-spacing:-.02em">${title}</div><div style="font:500 22px/1.35 'JetBrains Mono',monospace;color:#6b665e;margin-top:10px">${sub}</div></div>`);
  node('s03-shop', 90, 360, 300, 170, 'Shopper', 'message<br>or photo');
  node('s03-router', 470, 345, 320, 200, 'Semantic<br>router', 'intent → route', true);
  const routes = [
    ['chitchat', 'small-talk reply', 'small talk'],
    ['policy', 'BM25 + semantic + reranker', 'store policy'],
    ['product', 'LLM filters + FashionSigLIP', 'product search'],
    ['mixed', 'both pipelines', 'both at once'],
  ];
  routes.forEach(([r, p], i) => {
    c.add(`<div class="chip" id="s03-r${i}" style="left:880px;top:${222 + i * 118}px;width:200px;justify-content:center;opacity:0">${r}</div>`);
    c.add(`<div class="abs" id="s03-p${i}" style="left:1112px;top:${236 + i * 118}px;font:600 23px/1.2 'JetBrains Mono',monospace;color:#3a3732;opacity:0">${p}</div>`);
  });
  node('s03-qwen', 1500, 345, 330, 200, 'Qwen3 1.7B', 'local · Ollama<br>writes the reply', false);
  c.add(`<div class="abs" id="s03-out" style="left:1500px;top:572px;width:330px;font:600 24px/1.3 Inter,sans-serif;color:#3a3732;opacity:0">→ answer + real<br>product cards</div>`);
  c.add(`<div class="card" id="s03-photo" style="left:880px;top:740px;width:700px;height:96px;padding:18px 24px;opacity:0;display:flex;align-items:center;gap:18px"><span class="tag" style="position:static">photo</span><span style="font:600 24px/1.2 'JetBrains Mono',monospace">Grounding DINO → FashionSigLIP MaxSim</span></div>`);
  // connectors
  const P = (d, id) => `<path id="${id}" d="${d}" pathLength="100" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round" stroke-dasharray="100 120" stroke-dashoffset="110"/>`;
  let paths = P('M390 445 L470 445', 's03-c0');
  routes.forEach((_, i) => (paths += P(`M790 445 C835 445 835 ${255 + i * 118} 880 ${255 + i * 118}`, `s03-c${i + 1}`)));
  paths += P('M1440 445 L1500 445', 's03-c5');
  paths += P('M240 530 C240 788 600 788 880 788', 's03-c6');
  paths += P('M1580 788 C1665 788 1665 650 1665 545', 's03-c7');
  c.add(`<svg class="abs" style="left:0;top:0" width="1920" height="1080" viewBox="0 0 1920 1080">${paths}</svg>`);
  const draw = (id, t, d = 0.5) => c.tw(`tl.to("#${id}",{strokeDashoffset:0,duration:${d},ease:"power2.inOut"},${f3(t)});`);
  const tA = c.T.s03_a.start;
  c.rise('#s03-shop', tA, 0.6);
  draw('s03-c0', c.at('s03_a', 'every message'), 0.45);
  c.pop('#s03-router', c.at('s03_a', 'semantic router'));
  c.sfx('drop_002.ogg', c.at('s03_a', 'semantic router') + 0.05, 0.4);
  routes.forEach(([, , phrase], i) => {
    const t = c.at('s03_b', phrase) - 0.05;
    draw(`s03-c${i + 1}`, t - 0.2, 0.35);
    c.pop(`#s03-r${i}`, t);
    c.sfx(i % 2 ? 'drop_001.ogg' : 'drop_002.ogg', t + 0.04, 0.3);
  });
  const tC = c.at('s03_c', 'matching pipeline');
  routes.forEach((_, i) => c.blurIn(`#s03-p${i}`, tC + i * 0.08, 0.2));
  draw('s03-c6', tC + 0.1, 0.6);
  c.rise('#s03-photo', tC + 0.35, 0.6, 24);
  draw('s03-c5', c.at('s03_c', 'local Qwen3') - 0.25, 0.3);
  c.pop('#s03-qwen', c.at('s03_c', 'local Qwen3'));
  draw('s03-c7', c.at('s03_c', 'local Qwen3') + 0.2, 0.45);
  c.blurIn('#s03-out', c.at('s03_c', 'writes the reply'), 0.25);
  c.sfx('impactSoft_medium_003.ogg', c.at('s03_c', 'local Qwen3') + 0.03, 0.35);
  c.outBlur('#root > *', c.dur - 0.25, 0.22);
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
/** Wrap everything added by fn into the scene's graphics stage. */
function staged(c, fn) {
  const before = c.html.length;
  fn();
  const inner = c.html.splice(before).join('\n');
  stage(c, inner);
}
/** Typed → sent → reply, on a window whose shots are [typed, sent, top, (bottom)]. */
function chatTurn(c, w, k, t, { typed = 0, sent = 1, top = 2, text = null, showAt = 0 } = {}) {
  const q = text ?? cap[k].text;
  const tEnd = typeInto(c, w, q, t, 42, showAt);
  c.sfx('click_002.ogg', tEnd + 0.12, 0.4);
  swap(c, w, typed, sent, tEnd + 0.12, 0.08);
  swap(c, w, sent, top, tEnd + 0.8, 0.3);
  return f3(tEnd + 1.1);
}
const WIN = { x: 192, y: 24, vw: 1536 };
const URL_A = 'localhost:3000/assistant';

/* s04 — Part 0: saved chats */
B.s04 = (c) => {
  const w = win(c, { key: 'w', ...WIN, url: 'localhost:3000/collections/all', shots: ['p0_b_docked', 'p0_c_past', 'p0_d_reopened', 'p0_e_newchat'] });
  c.rise(`#${w.id}`, 0.05, 0.7, 80);
  c.add(`<div class="tag ink" id="s04-tag" style="left:232px;top:80px;z-index:9;opacity:0;font-size:22px;padding:12px 16px">PART 0 · SIGN-IN & SAVED CHATS</div>`);
  c.show('#s04-tag', 0.35, 0.3, '{y:-10}');
  const L = c.T.s04_a;
  const p0 = cap.p0;
  const tPast = Math.max(0.6, L.start - 0.1);
  swap(c, w, 0, 1, tPast, 0.25);
  c.sfx('click_002.ogg', tPast, 0.35);
  const list = { x: p0.panel.x + 4, y: p0.panel.y + 30, w: p0.panel.w - 8, h: 560 };
  hl(c, w, list, 'Your chats · saved to the account', tPast + 0.3, c.at('s04_a', 'Reopen') - 0.05, { clipBottom: 900 });
  note(c, w, 'Signed in → <em>saved to your account</em><small>guests: this browser tab only</small>', 60, 560, tPast + 0.4, c.at('s04_a', 'start a new'));
  const tRe = c.at('s04_a', 'Reopen');
  swap(c, w, 1, 2, tRe, 0.25);
  c.sfx('click_002.ogg', tRe, 0.35);
  hl(c, w, { x: p0.panel.x + 4, y: 110, w: p0.panel.w - 8, h: 520 }, 'Reopened: “job interview”', tRe + 0.2, c.at('s04_a', 'delete') - 0.05, { clipBottom: 900 });
  const tDel = c.at('s04_a', 'delete');
  swap(c, w, 2, 1, tDel, 0.2);
  const d = p0.items[0].del;
  hl(c, w, { x: d.x - 4, y: d.y - 4, w: d.w + 8, h: d.h + 8 }, 'delete', tDel + 0.15, c.at('s04_a', 'start a new') - 0.05, { clipBottom: 900, pad: 4 });
  const tNew = c.at('s04_a', 'start a new');
  swap(c, w, 1, 3, tNew, 0.22);
  c.sfx('click_002.ogg', tNew, 0.35);
  const r = p0.resetBox;
  hl(c, w, { x: r.x, y: r.y + 2, w: r.width, h: r.height - 4 }, 'New chat', tNew + 0.15, null, { clipBottom: 900, pad: 4, below: true });
  closeWins(c);
};

/* s05 — Part 1: chitchat */
B.s05 = (c) => {
  const A = c.T.s05_a, Bl = c.T.s05_b;
  staged(c, () => {
    chapter(c, 'Part 1 · Semantic routing', 'Chitchat', A.start - 0.1);
    sampleLabel(c, 130, 420, c.at('s05_a', 'Our first sample'));
    pill(c, { id: 's05-q', text: 'Hello! Can you help me?', x: 130, y: 462 });
    typePill(c, 's05-q', 'Hello! Can you help me?', c.at('s05_a', 'Our first sample') + 0.15);
    ['chitchat', 'policy', 'product', 'mixed'].forEach((r, i) => c.add(`<div class="chip" id="s05-r${i}" style="left:${130 + i * 230}px;top:660px;width:210px;justify-content:center;opacity:0">${r}</div>`));
    for (let i = 0; i < 4; i++) c.pop(`#s05-r${i}`, A.end - 0.4 + i * 0.07, 0.35);
    const tTag = c.at('s05_b', 'chitchat');
    c.tw(`tl.to("#s05-r0",{backgroundColor:"${RED}",borderColor:"${RED}",color:"#fff",duration:.2},${f3(tTag)});`);
    c.tw(`tl.to("#s05-r1,#s05-r2,#s05-r3",{opacity:.3,duration:.3},${f3(tTag)});`);
    c.add(`<div class="abs" id="s05-x" style="left:130px;top:760px;font:600 26px/1 'JetBrains Mono',monospace;color:#6b665e;opacity:0">product retrieval: <s>skipped</s></div>`);
    c.blurIn('#s05-x', tTag + 0.25, 0.2);
    c.sfx('drop_001.ogg', tTag + 0.03, 0.4);
  });
  const w = win(c, { key: 'w', ...WIN, url: URL_A, shots: ['p1_chitchat-typed', 'p1_chitchat-sent', 'p1_chitchat-top'] });
  const tUI = c.at('s05_b', 'no product search') + 0.5;
  toUI(c, w, tUI);
  const tR = chatTurn(c, w, 'p1_chitchat', tUI + 0.5);
  cam(c, w, { x: 300, y: 250, w: 810, h: 456 }, tR - 0.15, 0.8);
  note(c, w, 'route = <em>chitchat</em><small>LLM reply · no product search</small>', 1050, 560, tR + 0.6);
  closeWins(c);
};

/* s06 — Part 2: policy Q&A */
B.s06 = (c) => {
  const A = c.T.s06_a;
  const Qs = [
    ['How many days do I have to return or exchange full-price items?', 'return window'],
    ['Can I get a refund on items discounted by 30%?', 'discounted items'],
    ['Can I still return an item if I already cut off the RFID tag?', 'RFID tag'],
  ];
  staged(c, () => {
    chapter(c, 'Part 2 · RAG policy Q&A', 'Grounded in store policy', A.start - 0.1);
    sampleLabel(c, 130, 380, c.at('s06_a', 'three policy'), 'Samples · 3 questions');
    Qs.forEach(([q, ph], i) => {
      pill(c, { id: `s06-q${i}`, text: q, x: 130, y: 420 + i * 112, size: 28 });
      typePill(c, `s06-q${i}`, q, c.at('s06_a', ph) - 0.2, 60);
    });
    // retrieval stage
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
    const secs = [['§10', 'FAQ'], ['§2.1', 'Return window'], ['§2.2', 'Return conditions'], ['§2.4', 'Refunds & exchanges']];
    secs.forEach(([n, s], i) => {
      c.add(`<div class="card" id="s06-k${i}" style="left:1150px;top:${330 + i * 104}px;width:560px;height:86px;padding:0 24px;display:flex;align-items:center;gap:18px;opacity:0"><span style="font:800 30px/1 'JetBrains Mono',monospace;color:${RED};width:92px">${n}</span><span style="font:600 28px/1 Inter,sans-serif">${s}</span></div>`);
      c.rise(`#s06-k${i}`, c.at('s06_b', 'over the store policy') + i * 0.08, 0.5, 20);
    });
    c.add(`<div class="lab abs" id="s06-kl" style="left:1150px;top:290px;opacity:0">policy chunks · 510 in Qdrant</div>`);
    c.blurIn('#s06-kl', c.at('s06_b', 'over the store policy'), 0.2);
    c.tw(`tl.to("#s06-k0,#s06-k1",{boxShadow:"0 0 0 4px ${RED}, 0 22px 54px rgba(17,17,17,.13)",duration:.25},${f3(c.T.s06_b.end - 0.2)});`);
    c.tw(`tl.to("#s06-k2,#s06-k3",{opacity:.45,duration:.25},${f3(c.T.s06_b.end - 0.2)});`);
    c.add(`<div class="tag ink abs" id="s06-badge" style="left:1150px;top:770px;opacity:0">eval · hit@5 = 95% on 22 policy questions</div>`);
    c.show('#s06-badge', c.T.s06_b.end - 0.1, 0.3, '{y:10}');
  });
  const w = win(c, { key: 'w', ...WIN, url: URL_A, shots: ['p2_q01-typed', 'p2_q01-sent', 'p2_q01-top', 'p2_q02-bottom', 'p2_q03-bottom'] });
  const tUI = c.T.s06_c.start - 0.2;
  toUI(c, w, tUI);
  const tR = chatTurn(c, w, 'p2_q01', tUI + 0.45);
  cam(c, w, { x: 300, y: 230, w: 810, h: 456 }, tR - 0.1, 0.8);
  // bubble + source chip of Q01 (from the capture: answer 402–483, chip 496–525 at x 354)
  hl(c, w, { x: 352, y: 398, w: 676, h: 88 }, '30 days · from §2.1 / §10', tR + 0.45, tR + 1.85);
  hl(c, w, { x: 352, y: 494, w: 182, h: 34 }, 'source', tR + 0.85, tR + 1.85, { below: true, pad: 4 });
  const t2 = tR + 2.0;
  cam(c, w, null, t2 - 0.3, 0.5);
  swap(c, w, 2, 3, t2, 0.3);
  note(c, w, 'Q2 · <em>exchange only</em>', 360, 700, t2 + 0.3, t2 + 1.9);
  swap(c, w, 3, 4, t2 + 1.95, 0.3);
  note(c, w, 'Q3 · <em>no change-of-mind return</em>', 360, 700, t2 + 2.25, null);
  closeWins(c);
};

/* s07 — Part 3: text search + filters */
B.s07 = (c) => {
  const A = c.T.s07_a;
  const Q = "Find me a Black Men's polo shirt in size L under 350,000 VND";
  staged(c, () => {
    chapter(c, 'Part 3 · Text search + filters', 'Four constraints, one sentence', A.start - 0.1);
    sampleLabel(c, 130, 380, c.at('s07_a', 'This request'));
    pill(c, { id: 's07-q', text: Q, x: 130, y: 420, size: 32 });
    typePill(c, 's07-q', Q, c.at('s07_a', 'This request') + 0.1, 42);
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
  const tUI = c.at('s07_b', 'hard price filter') + 0.9;
  toUI(c, w, tUI);
  const tR = chatTurn(c, w, 'p3_c9', tUI + 0.45);
  const row = cardsRow('p3_c9');
  note(c, w, '<em>FashionSigLIP</em> · ranks by meaning', 960, 700, c.at('s07_b', 'FashionSigLIP'), tR + 0.2);
  cam(c, w, { x: 60, y: 230, w: 1360, h: 460 }, tR - 0.1, 0.8);
  hl(c, w, row, 'every price ≤ 350,000₫', tR + 0.45, c.T.s07_c.start - 0.1);
  // negative constraint
  const tC = c.T.s07_c.start;
  cam(c, w, null, tC - 0.35, 0.4);
  swap(c, w, 2, 3, tC, 0.3);
  note(c, w, 'Men’s polo shirt <em><s>with stripes</s></em> → without stripes', 560, 30, tC + 0.2, c.T.s07_d.start - 0.15);
  cam(c, w, { x: 60, y: 230, w: 1360, h: 460 }, tC + 0.4, 0.8);
  hl(c, w, cardsRow('p3_c5'), 'no stripes', c.at('s07_c', 'no stripes'), c.T.s07_d.start - 0.15);
  // occasions: two crops side by side
  const tD = c.at('s07_d', 'A job interview');
  c.tw(`tl.to("#${w.id}",{opacity:0,scale:.96,duration:.3,ease:"power2.in"},${f3(tD - 0.3)});`);
  const occ = [['p3_b1a', 'job interview → shirts', 'A job interview'], ['p3_b1b', 'picnic → lounge sets', 'a picnic']];
  occ.forEach(([k, label, ph], i) => {
    const r = cardsRow(k);
    const rr = { x: r.x - 6, y: r.y - 6, w: r.w + 12, h: 380 };
    const dispW = 860;
    const s = dispW / rr.w;
    const id = `s07-o${i}`;
    c.add(`<div class="crop" id="${id}" style="left:${80 + i * 900}px;top:330px;width:${dispW}px;height:${f3(rr.h * s)}px;opacity:0"><img src="assets/ui/${k}-top.jpg" style="width:${f3(1440 * s)}px;height:${f3(810 * s)}px;left:${f3(-rr.x * s)}px;top:${f3(-rr.y * s)}px"></div>`);
    c.add(`<div class="pill" id="${id}-p" style="left:${80 + i * 900}px;top:210px;font-size:28px;opacity:0"><span class="tx">${esc(cap[k].text)}</span></div>`);
    c.add(`<div class="tag" id="${id}-t" style="left:${80 + i * 900}px;top:${f3(350 + rr.h * s)}px;opacity:0">${label}</div>`);
    const t = c.at('s07_d', ph);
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
  const slots = [['product type', 'jacket'], ['occasion', null], ['colour', 'dark'], ['budget', '≤ 500,000₫'], ['for whom', 'men']];
  staged(c, () => {
    chapter(c, 'Part 4 · Clarification + multi-turn', 'Ask, don’t guess', A.start - 0.1);
    sampleLabel(c, 130, 380, c.at('s08_a', 'When a request'), 'Turn 1');
    pill(c, { id: 's08-q', text: 'I want to look better, recommend me something.', x: 130, y: 420, size: 32 });
    typePill(c, 's08-q', 'I want to look better, recommend me something.', c.at('s08_a', 'When a request') + 0.1, 40);
    slots.forEach(([k], i) => {
      c.add(`<div class="card" id="s08-sl${i}" style="left:${130 + i * 300}px;top:580px;width:280px;height:110px;padding:18px 20px;opacity:0"><div class="lab">${k}</div><div id="s08-v${i}" style="font:700 32px/1 Inter,sans-serif;margin-top:16px;color:#bdb6ab">—</div></div>`);
      c.rise(`#s08-sl${i}`, c.at('s08_a', 'too vague') + i * 0.07, 0.5, 20);
    });
    c.add(`<div class="tag abs" id="s08-gate" style="left:130px;top:730px;opacity:0;font-size:24px">0 / 5 searchable slots → clarification gate</div>`);
    c.show('#s08-gate', c.at('s08_a', 'too vague') + 0.5, 0.3, '{y:-8}');
    c.sfx('glitch_002.ogg', c.at('s08_a', 'too vague') + 0.53, 0.25);
  });
  const w = win(c, { key: 'w', ...WIN, url: URL_A, shots: ['p4_t1-typed', 'p4_t1-sent', 'p4_t1-top', 'p4_t2-typed', 'p4_t2-sent', 'p4_t2-top'] });
  const tUI = c.at('s08_a', 'asks instead') + 0.5;
  toUI(c, w, tUI);
  const tR = chatTurn(c, w, 'p4_t1', tUI + 0.4);
  cam(c, w, { x: 300, y: 300, w: 810, h: 456 }, tR - 0.1, 0.8);
  hl(c, w, { x: 345, y: 392, w: 410, h: 82 }, 'Clarification needed → a question', tR + 0.45, Bl.start - 0.25);
  // turn 2: the slots fill on the stage, then the second turn plays in the window
  const tB = Bl.start;
  cam(c, w, null, tB - 0.45, 0.4);
  const tR2 = chatTurn(c, w, 'p4_t2', tB, { typed: 3, sent: 4, top: 5, showAt: tB - 0.05 });
  // The same input box; before the 2nd turn the window is at the 3rd shot (index 2)
  c.tw(`tl.set(${q(w.img(3))},{opacity:1},${f3(tB - 0.02)});tl.set(${q(w.img(2))},{opacity:0},${f3(tB)});`);
  note(c, w, 'turn 1 + turn 2 → <em>jacket · dark · ≤ 500,000₫ · men</em>', 360, 26, tB + 0.3, null);
  cam(c, w, { x: 60, y: 230, w: 1360, h: 460 }, tR2 - 0.1, 0.8);
  hl(c, w, card('p4_t2', 0), 'Men’s fleece jacket · 289,500₫', tR2 + 0.75, null);
  closeWins(c);
};

/* s09 — Part 5: mixed intent */
B.s09 = (c) => {
  const A = c.T.s09_a, Bl = c.T.s09_b;
  const Q = "Do you have men's polo shirts, and how many days do I have to return full-price items?";
  staged(c, () => {
    chapter(c, 'Part 5 · Mixed intent', 'Two questions, one reply', A.start - 0.1);
    sampleLabel(c, 130, 380, c.at('s09_a', 'One message'));
    pill(c, { id: 's09-q', text: Q, x: 130, y: 420, size: 30 });
    typePill(c, 's09-q', Q, c.at('s09_a', 'One message') + 0.05, 50);
    const subs = ["Have you men's polo shirts?", 'How many days do I have to return full-price items?'];
    subs.forEach((s, i) => {
      c.add(`<div class="chip" id="s09-sub${i}" style="left:${i ? 760 : 130}px;top:600px;opacity:0;font-size:24px">${esc(s)}</div>`);
      c.pop(`#s09-sub${i}`, c.at('s09_b', 'splits') + i * 0.18);
    });
    c.add(`<div class="lab abs" id="s09-pl" style="left:130px;top:560px;opacity:0">planner sub-questions (from the live plan)</div>`);
    c.blurIn('#s09-pl', c.at('s09_b', 'splits') - 0.1, 0.2);
    c.sfx('card-place-1.ogg', c.at('s09_b', 'splits'), 0.35);
  });
  const w = win(c, { key: 'w', ...WIN, url: URL_A, shots: ['p5_mixed-typed', 'p5_mixed-sent', 'p5_mixed-bottom'] });
  const tUI = c.at('s09_b', 'answers both') - 0.2;
  toUI(c, w, tUI);
  const tR = chatTurn(c, w, 'p5_mixed', tUI + 0.4);
  cam(c, w, { x: 300, y: 260, w: 810, h: 456 }, tR - 0.1, 0.8);
  hl(c, w, { x: 350, y: 392, w: 684, h: 74 }, 'both answered · 30 days for full-price returns', tR + 0.7, null);
  hl(c, w, { x: 350, y: 471, w: 188, h: 38 }, 'policy source', tR + 1.2, null, { below: true, pad: 4 });
  closeWins(c);
};

/* s10 — Part 6: image search */
B.s10 = (c) => {
  const A = c.T.s10_a, Bl = c.T.s10_b, C = c.T.s10_c;
  const Hq = 540, Wq = 405, sq = Hq / 1600; // query photo shown 405×540
  staged(c, () => {
    chapter(c, 'Part 6 · Image search', 'A photo, no words', A.start - 0.1);
    c.add(`<div class="polaroid" id="s10-q" style="left:130px;top:300px;width:${Wq + 28}px;opacity:0"><div style="position:relative;width:${Wq}px;height:${Hq}px"><img src="assets/samples/M1_007_query_BCSP25F020_SV012_01.jpg" style="width:${Wq}px;height:${Hq}px">
      <div id="s10-dim" class="abs" style="inset:0;background:rgba(17,17,17,.55);opacity:0;clip-path:polygon(0 0,100% 0,100% 100%,0 100%,0 0,${354 * sq}px ${335 * sq}px,${354 * sq}px ${1312 * sq}px,${890 * sq}px ${1312 * sq}px,${890 * sq}px ${335 * sq}px,${354 * sq}px ${335 * sq}px)"></div>
      <div id="s10-box" class="abs" style="left:${354 * sq}px;top:${335 * sq}px;width:${(890 - 354) * sq}px;height:${(1312 - 335) * sq}px;border:4px solid ${RED};border-radius:6px;opacity:0"><span class="tag" style="left:-4px;top:-38px">trousers · 0.44</span></div>
    </div><div class="cap">query photo · no text</div></div>`);
    c.rise('#s10-q', c.at('s10_a', 'Our sample'), 0.7, 60);
    c.sfx('card-place-1.ogg', c.at('s10_a', 'Our sample'), 0.4);
    c.add(`<div class="polaroid" id="s10-t" style="left:1420px;top:300px;width:${330 + 28}px;opacity:0"><img src="assets/samples/M1_007_target_BCSP25F020_SK002_01.jpg" style="width:330px;height:440px"><div class="cap">expected · BCSP25F020</div></div>`);
    c.rise('#s10-t', c.at('s10_a', 'no text at all'), 0.6, 40);
    // DINO
    const tD = c.at('s10_b', 'Grounding DINO');
    c.tw(`tl.fromTo("#s10-box",{opacity:0,scale:1.15},{opacity:1,scale:1,duration:.35,ease:"power3.out"},${f3(tD)});`);
    c.tw(`tl.to("#s10-dim",{opacity:1,duration:.35},${f3(tD + 0.25)});`);
    c.sfx('switch_002.ogg', tD + 0.02, 0.3);
    // studio shots scanned by MaxSim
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
    // scan: a frame hops across tiles and lands on the target (index 7)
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
  hl(c, w, card('p6_m1007', 0), 'BCSP25F020 · the exact item', Math.max(tUI + 1.75, c.at('s10_c', 'The exact') + 0.4), c.at('s10_c', 'but the product page') - 0.1);
  note(c, w, 'card shows the <em>Greenish Khaki</em> colourway', 760, 90, c.at('s10_c', 'The card may'), c.at('s10_c', 'but the product page') - 0.1);
  const tP = c.at('s10_c', 'but the product page');
  c.tw(`tl.set("#${w.id}-url",{textContent:"localhost:3000/products/kids-fleece-sweatpants-bcsp25f020"},${f3(tP)});`);
  cam(c, w, null, tP - 0.3, 0.35);
  swap(c, w, 1, 2, tP, 0.3);
  c.sfx('click_002.ogg', tP, 0.35);
  const pd = cap.p6_pdp;
  const S0 = { s: w.b, x: 0, y: 0 };
  hl(c, w, { x: pd.colorLine.x - 4, y: pd.colorLine.y - 2, w: 300, h: pd.colorLine.h + 6 }, 'Dark Blue = the photo’s colour', tP + 0.5, null, { st: S0, clipBottom: 900, below: true });
  closeWins(c);
};

/* s11 — Part 7: multimodal (photo + instruction) */
B.s11 = (c) => {
  const T = c.T;
  staged(c, () => {
    chapter(c, 'Part 7 · Multimodal search (CIR)', 'A photo, plus an instruction', T.s11_a.start - 0.1);
    // a + b: sample for M2
    c.add(`<div class="polaroid" id="s11-q" style="left:130px;top:380px;width:${330 + 28}px;opacity:0"><img src="assets/samples/M2_002_query_ACN6010_GXM_01.jpg" style="width:330px;height:440px"><div class="cap">query photo · grey</div></div>`);
    c.rise('#s11-q', c.at('s11_a', 'a photo'), 0.6, 50);
    c.add(`<div class="abs" id="s11-plus" style="left:505px;top:540px;font:800 90px/1 Inter,sans-serif;color:${RED};opacity:0">+</div>`);
    c.pop('#s11-plus', c.at('s11_a', 'plus'));
    const Q = "Find a similar women's sun protection jacket but in blue color.";
    pill(c, { id: 's11-p', text: Q, x: 580, y: 548, size: 25, icon: false });
    typePill(c, 's11-p', Q, c.at('s11_a', 'an instruction'), 50);
    c.add(`<div class="polaroid" id="s11-t" style="left:1530px;top:330px;width:${260 + 28}px;opacity:0"><img src="assets/samples/M2_002_target_ACN6002_TIT_03.jpg" style="width:260px;height:347px"><div class="cap">expected · ACN6002</div></div>`);
    c.rise('#s11-t', c.at('s11_b', 'ask for it in blue'), 0.6, 40);
  });
  const w = win(c, { key: 'w', ...WIN, url: URL_A, shots: ['p7_m2-top', 'p7_diff-top', 'p7_diff-bottom'] });
  const tUI = c.at('s11_b', 'the blue version') - 0.25;
  toUI(c, w, tUI);
  cam(c, w, { x: 60, y: 260, w: 1380, h: 400 }, tUI + 0.6, 0.8);
  hl(c, w, card('p7_m2', 1), 'target ACN6002 ✓ blue', tUI + 1.35, T.s11_c.start - 0.15);
  // c: montage of M3 and M4b (real result rows, target marked)
  const tC = T.s11_c.start;
  c.tw(`tl.to("#${w.id}",{opacity:0,y:-30,duration:.3,ease:"power2.in"},${f3(tC - 0.3)});`);
  const rows = [
    ['p7_m3', 'M3_010_query_AKM7018_DEN_10.jpg', 'Same black style and polyester fabric, but as a jacket.', 2, 'AKM7019 ✓', 'Keep the black'],
    ['p7_m4b', 'M4_018_query_AKM7015_TIT_12.jpg', 'Find a similar item but in black color, designed as a jacket, tailored for kids.', 1, 'AKK7002 ✓ kids', 'Or stack'],
  ];
  rows.forEach(([k, img, text, hit, label, ph], i) => {
    const y0 = 60 + i * 450;
    const cs = cap[k].shots.top.cards;
    const r = { x: cs[0].x - 4, y: cs[0].y - 4, w: cs[3].x + cs[3].w - cs[0].x + 8, h: 210 };
    const dispW = 1040, s = dispW / r.w;
    const id = `s11-m${i}`;
    c.add(`<div class="abs" id="${id}" style="left:0;top:${y0}px;width:1920px;height:430px;opacity:0">
      <div class="polaroid" style="left:110px;top:0;width:${270 + 28}px"><img src="assets/samples/${img}" style="width:270px;height:360px"></div>
      <div class="pill" style="left:440px;top:10px;font-size:24px;padding:16px 22px"><span class="tx" style="white-space:normal;max-width:1300px">${esc(text)}</span></div>
      <div class="crop" style="left:440px;top:110px;width:${dispW}px;height:${f3(r.h * s)}px"><img src="assets/ui/${k}-top.jpg" style="width:${f3(1440 * s)}px;height:${f3(810 * s)}px;left:${f3(-r.x * s)}px;top:${f3(-r.y * s)}px"></div>
      <div class="hl" id="${id}-hl" style="left:${f3(440 + (cs[hit].x - r.x - 4) * s)}px;top:${f3(110 + (cs[hit].y - r.y - 4) * s)}px;width:${f3((cs[hit].w + 8) * s)}px;height:${f3((r.h - 4) * s)}px;opacity:0"><b>${label}</b></div>
    </div>`);
    const t = c.at('s11_c', ph);
    c.rise(`#${id}`, t - 0.1, 0.6, 50);
    c.tw(`tl.fromTo("#${id}-hl",{opacity:0,scale:1.05},{opacity:1,scale:1,duration:.3,ease:"power3.out"},${f3(t + 0.8)});`);
    c.sfx('card-place-3.ogg', t, 0.35);
    c.sfx('select_008.ogg', t + 0.82, 0.3);
  });
  // d: auto router + dynamic alpha
  const tD = T.s11_d.start;
  c.tw(`tl.to("#s11-m0,#s11-m1",{opacity:0,y:-30,duration:.3,ease:"power2.in"},${f3(tD - 0.25)});`);
  c.add(`<div class="abs" id="s11-ar" style="inset:0;opacity:0">
    <div class="card" style="left:150px;top:250px;width:420px;height:130px;padding:24px;display:flex;align-items:center;gap:20px"><img src="assets/samples/M2_002_query_ACN6010_GXM_01.jpg" style="width:70px;height:90px;object-fit:cover;border-radius:8px"><div><div class="lab">image embedding</div><div style="font:700 28px/1.2 Inter,sans-serif;margin-top:8px">FashionSigLIP</div></div></div>
    <div class="card" style="left:150px;top:420px;width:420px;height:130px;padding:24px"><div class="lab">text embedding</div><div style="font:700 26px/1.25 Inter,sans-serif;margin-top:10px">“…but in blue color.”</div></div>
    <div class="card" style="left:680px;top:330px;width:300px;height:140px;padding:24px;border:3px solid ${RED}"><div style="font:800 34px/1.1 Inter,sans-serif">Auto router</div><div class="lab" style="margin-top:12px">mode = auto</div></div>
    <div class="chip" id="s11-blend" style="left:1090px;top:300px">blend · α</div>
    <div class="chip" id="s11-rrf" style="left:1090px;top:430px">RRF · rank fusion</div>
    <div class="abs" style="left:1090px;top:600px;width:640px"><div class="lab">α · how much the words weigh</div>
      <div style="position:relative;margin-top:22px;height:10px;border-radius:6px;background:#ddd7cd"><div id="s11-knob" class="abs" style="left:0;top:-13px;width:36px;height:36px;border-radius:50%;background:${RED};box-shadow:0 4px 12px rgba(225,29,72,.4)"></div></div>
      <div style="display:flex;justify-content:space-between;margin-top:18px;font:600 22px/1 'JetBrains Mono',monospace;color:#6b665e"><span>image</span><span>text</span></div>
      <div style="font:600 22px/1.3 Inter,sans-serif;color:#3a3732;margin-top:16px">set per query by Qwen3 1.7B</div></div>
  </div>`);
  c.show('#s11-ar', tD - 0.05, 0.4, '{y:30}');
  c.tw(`tl.to("#s11-blend",{backgroundColor:"${RED}",borderColor:"${RED}",color:"#fff",duration:.2},${f3(c.at('s11_d', 'blending'))});`);
  c.tw(`tl.to("#s11-blend",{backgroundColor:"#fff",borderColor:"${INK}",color:"${INK}",duration:.2},${f3(c.at('s11_d', 'rank fusion'))});`);
  c.tw(`tl.to("#s11-rrf",{backgroundColor:"${RED}",borderColor:"${RED}",color:"#fff",duration:.2},${f3(c.at('s11_d', 'rank fusion'))});`);
  c.tw(`tl.fromTo("#s11-knob",{x:120},{x:380,duration:1.1,ease:"power2.inOut"},${f3(c.at('s11_d', 'Qwen3 decides'))});`);
  c.sfx('switch_002.ogg', c.at('s11_d', 'blending'), 0.25);
  // e: different colour → colourway on the card
  const tE = T.s11_e.start;
  c.tw(`tl.to("#s11-ar",{opacity:0,duration:.3},${f3(tE - 0.3)});`);
  c.tw(`tl.set(${q(w.img(1))},{opacity:1},${f3(tE - 0.3)});tl.set(${q(w.img(0))},{opacity:0},${f3(tE - 0.3)});`);
  cam(c, w, null, tE - 0.32, 0.01);
  c.tw(`tl.set("#${w.id}",{y:60},${f3(tE - 0.25)});tl.to("#${w.id}",{opacity:1,y:0,duration:.6,ease:"expo.out"},${f3(tE - 0.2)});`);
  c.sfx('card-slide-5.ogg', tE - 0.2, 0.3);
  note(c, w, 'query: <em>black</em> bomber AKM7018 · “in a different color”', 360, 26, tE + 0.1, null);
  cam(c, w, { x: 60, y: 260, w: 1380, h: 400 }, c.at('s11_e', 'the card switches') - 0.2, 0.7);
  hl(c, w, card('p7_diff', 0), 'same jacket · dark-grey colourway', c.at('s11_e', 'another colourway'), T.s11_f.start - 0.15);
  // f: limits
  const tF = T.s11_f.start;
  c.tw(`tl.to("#${w.id}",{opacity:0,duration:.3},${f3(tF - 0.25)});`);
  const lr = cap.p7_limit.shots.top.cards;
  const r = { x: lr[0].x - 4, y: lr[0].y - 4, w: lr[3].x + lr[3].w - lr[0].x + 8, h: 210 };
  const dispW = 1080, s = dispW / r.w;
  c.add(`<div class="abs" id="s11-lim" style="inset:0;opacity:0">
    <div class="eyebrow" style="left:130px;top:110px">Limitation · fine-grained look-alikes</div>
    <div class="polaroid" style="left:130px;top:190px;width:${420 + 28}px"><div style="position:relative"><img src="assets/samples/KCPJ25F038_f060.jpg" style="width:420px;height:560px">
      <span class="tag ink" id="s11-l0" style="left:12px;top:16px;opacity:0">cluttered background</span>
      <span class="tag ink" id="s11-l1" style="left:150px;top:300px;opacity:0">hand + hangtag</span>
      <span class="tag ink" id="s11-l2" style="left:30px;top:480px;opacity:0">uneven light</span></div><div class="cap">customer photo · KCPJ25F038</div></div>
    <div class="lab abs" style="left:660px;top:250px">expected KCPJ25F038 · live top-4</div>
    <div class="crop" style="left:660px;top:290px;width:${dispW}px;height:${f3(r.h * s)}px"><img src="assets/ui/p7_limit-top.jpg" style="width:${f3(1440 * s)}px;height:${f3(810 * s)}px;left:${f3(-r.x * s)}px;top:${f3(-r.y * s)}px"></div>
    <div class="abs" id="s11-l3" data-hold style="left:660px;top:${f3(320 + r.h * s)}px;width:1100px;font:600 28px/1.35 Inter,sans-serif;color:#3a3732;opacity:0">Near-identical black hooded puffers (MCPJ26F011, WCPJ26F011, PHN4000…) outrank the exact SKU.</div>
  </div>`);
  c.show('#s11-lim', tF - 0.05, 0.4, '{y:30}');
  ['s11-l0', 's11-l1', 's11-l2'].forEach((id, i) => c.show(`#${id}`, c.at('s11_f', 'noisy customer photo') + i * 0.25, 0.25, '{y:-6}'));
  c.blurIn('#s11-l3', c.at('s11_f', 'near-identical'), 0.25);
  closeWins(c);
};

/* s12 — Outro */
B.s12 = (c) => {
  c.css.push(`#root{background:#0f0f10;color:#fff}`);
  c.add(`<div class="abs" id="s12-logo" style="left:0;right:0;top:250px;text-align:center;font:900 200px/1 Inter,sans-serif;letter-spacing:.06em">${'MODA'.split('').map((ch, i) => `<span class="w" id="s12-l${i}" style="opacity:0">${ch}</span>`).join('')}</div>`);
  const tA = c.T.s12_a.start;
  for (let i = 0; i < 4; i++) c.tw(`tl.fromTo("#s12-l${i}",{opacity:0,filter:"blur(10px)"},{opacity:1,filter:"blur(0px)",duration:.28,ease:"power3.out"},${f3(tA + i * 0.08)});`);
  c.sfx('impactBell_heavy_000.ogg', tA + 0.05, 0.45);
  const three = [['reads.', 'reads'], ['looks.', 'looks'], ['remembers.', 'remembers']];
  c.add(`<div class="abs" style="left:0;right:0;top:500px;text-align:center;font:700 64px/1 Inter,sans-serif;letter-spacing:-.02em">${three.map(([w], i) => `<span class="w" id="s12-t${i}" style="opacity:0;margin:0 18px;${i === 1 ? `color:${RED}` : ''}">${w}</span>`).join('')}</div>`);
  three.forEach(([, ph], i) => c.blurIn(`#s12-t${i}`, c.at('s12_a', ph) - 0.05, 0.18));
  c.add(`<div class="abs" id="s12-next" style="left:560px;top:650px;width:800px;height:120px;border-radius:22px;border:2px solid rgba(255,255,255,.25);display:flex;align-items:center;gap:26px;padding:0 30px;opacity:0">
    <svg width="58" height="58" viewBox="0 0 24 24" fill="none" stroke="${RED}" stroke-width="1.6" stroke-linecap="round"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/><path d="M2 9a6 6 0 0 0 0 6M22 9a6 6 0 0 1 0 6"/></svg>
    <div><div style="font:700 18px/1 'JetBrains Mono',monospace;letter-spacing:.16em;color:${RED}">NEXT UP</div><div style="font:700 38px/1.2 Inter,sans-serif;margin-top:8px">RFID self-scan kiosk</div></div></div>`);
  c.rise('#s12-next', c.at('s12_a', 'Next up') - 0.1, 0.6, 30);
  c.add(`<div class="abs" id="s12-cred" style="left:0;right:0;top:880px;text-align:center;font:500 19px/1.6 'JetBrains Mono',monospace;color:#8f8a82;opacity:0">YODY catalogue · Next.js · FastAPI · Qdrant · FashionSigLIP · Grounding DINO · Qwen3 1.7B (Ollama)<br>Voice: VoxCPM2 · Video: HyperFrames · Music: Sascha Ende, ende.app (CC BY 4.0) · SFX: Kenney (CC0)</div>`);
  c.show('#s12-cred', c.T.s12_a.start + 1.6, 0.6);
};

/* ------------------------------------------------------------------ */
/* Write files                                                          */
/* ------------------------------------------------------------------ */
fs.mkdirSync(path.join(ROOT, 'compositions'), { recursive: true });
for (const sc of SCENES) {
  const c = ctxFor(sc);
  B[sc.id](c);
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
console.log(`built ${SCENES.length} scenes · ${groups.length} caption groups · ${SFX.length} sfx · total ${TOTAL}s (${Math.floor(TOTAL / 60)}:${String(Math.round(TOTAL % 60)).padStart(2, '0')}) · voice clips ${voiceTags.length}`);
SCENES.forEach((s) => console.log(`  ${s.id} ${s.name.padEnd(32)} ${s.start.toFixed(1).padStart(6)} +${s.dur.toFixed(1)}`));
