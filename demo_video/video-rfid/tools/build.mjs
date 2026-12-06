#!/usr/bin/env node
/**
 * Part 8 of the MODA demo film: the RFID self-scan kiosk. Builds this HyperFrames project from
 *   narration.json            what is said, scene by scene (s15…s19)
 *   assets/voice/final.json   how long each line really is (VoxCPM2 clips, same voice as ../video)
 *   data/kiosk.json           what the real /kiosk page showed, step by step, with DOM boxes
 *                             (tools/capture/cap-kiosk.mjs: the kiosk's own simulator, two real tags)
 * and writes index.html, compositions/s15…s19.html and compositions/captions.html.
 * Its first frame repeats the last frame of ../video (the outro card), so the two renders join
 * without a visible cut (tools/join.sh). The voice is the clock, as in ../video/tools/build.mjs.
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
const K = rd('data/kiosk.json');
const voice = exists('assets/voice/final.json') ? rd('assets/voice/final.json') : {};
const f3 = (n) => Math.round(n * 1000) / 1000;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const words = (s) => (s.match(/[A-Za-z0-9'’]+/g) || []).length;

const RED = '#E11D48';
const INK = '#111111';
const PAPER = '#F4F1EB';
const GREEN = '#15803D';
const AMBER = '#C2410C';
const DARK = '#0f0f10';

/* ------------------------------------------------------------------ */
/* Timing: the voice is the clock                                      */
/* ------------------------------------------------------------------ */
const TIMING = {
  s15: { lead: 1.8, gap: 0.4, post: { s15_a: 0.8, s15_b: 1.2 }, tail: 2.0 },
  s16: { lead: 0.5, gap: 0.45, post: { s16_a: 1.3, s16_b: 0.9 }, tail: 3.0 },
  s17: { lead: 0.5, gap: 0.4, post: { s17_a: 0.9, s17_b: 1.2, s17_c: 1.1 }, tail: 2.2 },
  s18: { lead: 0.4, gap: 0.5, post: { s18_a: 1.0, s18_b: 1.1 }, tail: 1.8 },
  s19: { lead: 0.4, tail: 3.8 },
};

const durOf = (id, text) => (voice[id] ? voice[id].duration : words(text) / 2.8 + 0.3);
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
/* The kiosk capture: 1180×820 css px stills, DOM boxes per step        */
/* ------------------------------------------------------------------ */
const KW = 1180, KH = 820;
/** First DOM box of class `cls` (optionally whose text starts with `text`) in capture step `step`. */
function bx(step, cls, { text = null, nth = 0 } = {}) {
  const hits = Object.entries(K.steps[step].boxes).filter(([k, v]) => k.split('#')[0] === cls && (!text || v.t.startsWith(text)));
  if (!hits[nth]) throw new Error(`no ${cls}${text ? ` "${text}"` : ''} in ${step}`);
  const v = hits[nth][1];
  return { x: v.x, y: v.y, w: v.w, h: v.h };
}
const union = (rs, pad = 0) => {
  const x = Math.min(...rs.map((r) => r.x)) - pad, y = Math.min(...rs.map((r) => r.y)) - pad;
  const x2 = Math.max(...rs.map((r) => r.x + r.w)) + pad, y2 = Math.max(...rs.map((r) => r.y + r.h)) + pad;
  return { x, y, w: x2 - x, h: y2 - y };
};
const clipY = (r, bottom) => ({ ...r, h: Math.max(10, Math.min(r.h, bottom - r.y)) });
/** Log rows as the capture read them (newest first). */
const logOf = (step) => K.steps[step].log || [];
const weakRow = logOf('k09-nearby-C').find((r) => /Weak signal/.test(r)) || '';
const WEAK_DBM = (weakRow.match(/\((-\d+) dBm\)/) || [])[1] || '-70';
const swipeRow = logOf('k08-swipe-B').find((r) => /swept past/.test(r)) || '';
const SWIPE_S = (swipeRow.match(/\(([\d.]+) s\)/) || [])[1] || '0.3';
const placedRow = logOf('k08-swipe-B').find((r) => /^Accepted/.test(r)) || '';
const PLACED_S = (placedRow.match(/for ([\d.]+) s/) || [])[1] || '0.6';
const EPC_A = K.A; // the real tag on the tweed jacket
const EPC_B = K.B;

/* ------------------------------------------------------------------ */
/* Shared styles                                                        */
/* ------------------------------------------------------------------ */
const BASE_CSS = `
#root{position:absolute;inset:0;overflow:hidden;background:${PAPER};font-family:Inter,sans-serif;color:${INK}}
#root *{box-sizing:border-box}
.abs{position:absolute}
.eyebrow{position:absolute;font:700 22px/1 'JetBrains Mono',monospace;letter-spacing:.16em;text-transform:uppercase;color:${RED}}
.h1{position:absolute;font:800 78px/1.02 Inter,sans-serif;letter-spacing:-.035em;color:${INK}}
.lab{font:700 21px/1 'JetBrains Mono',monospace;letter-spacing:.14em;text-transform:uppercase;color:#6b665e}
.card{position:absolute;background:#fff;border-radius:22px;box-shadow:0 22px 54px rgba(17,17,17,.13),0 2px 6px rgba(17,17,17,.06)}
.dev{position:absolute;background:#17171a;border-radius:46px;padding:22px;box-shadow:0 44px 110px rgba(17,17,17,.30),inset 0 0 0 2px #2c2c31}
.dev .cam-dot{position:absolute;left:50%;top:8px;width:7px;height:7px;margin-left:-3px;border-radius:50%;background:#34343a}
.view{position:relative;overflow:hidden;background:#fff;border-radius:20px}
.cam{position:absolute;left:0;top:0;width:${KW}px;height:${KH}px;transform-origin:0 0}
.cam img{position:absolute;left:0;top:0;width:${KW}px;height:${KH}px}
.ov{position:absolute;inset:0;pointer-events:none}
.hl{position:absolute;border:4px solid ${RED};border-radius:14px;box-shadow:0 0 0 7px rgba(225,29,72,.16)}
.hl b{position:absolute;left:-4px;bottom:calc(100% + 10px);white-space:nowrap;background:${RED};color:#fff;font:700 22px/1 Inter,sans-serif;padding:10px 14px;border-radius:10px}
.hl.below b{bottom:auto;top:calc(100% + 10px)}
.hl.r b{left:auto;right:-4px}
.hl.side b{left:calc(100% + 16px);bottom:auto;top:50%;transform:translateY(-50%)}
.note{position:absolute;background:${INK};color:#fff;border-radius:16px;padding:16px 22px;font:600 26px/1.3 Inter,sans-serif;box-shadow:0 14px 34px rgba(0,0,0,.28);white-space:nowrap}
.note em{font-style:normal;color:#FF8FA8}
.note small{display:block;font:500 19px/1.3 'JetBrains Mono',monospace;color:#bdb6ab;margin-top:6px}
.mono{font-family:'JetBrains Mono',monospace}
.w{display:inline-block}
.verdict{display:inline-flex;align-items:center;gap:10px;border-radius:12px;padding:10px 16px;font:700 24px/1 Inter,sans-serif;color:#fff;white-space:nowrap}
.verdict.ok{background:${GREEN}}
.verdict.no{background:${AMBER}}
`;

/* ------------------------------------------------------------------ */
/* Scene context                                                        */
/* ------------------------------------------------------------------ */
const SFX = []; // { file, t (abs), vol }
const q = (sel) => JSON.stringify(sel);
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

/* ---------------- the kiosk tablet with real screenshots ---------------- */
function dev(c, { key, x, y, sw, shots, z = 5 }) {
  const b = sw / KW;
  const sh = Math.round(KH * b);
  const w = { key, x, y, sw, sh, b, st: { s: b, x: 0, y: 0 }, id: `${c.id}-${key}`, ov: [] };
  w.img = (i) => `#${w.id}-i${i}`;
  w.ix = (name) => shots.indexOf(name);
  c.add(`<div class="dev" id="${w.id}" style="left:${x}px;top:${y}px;width:${sw + 44}px;height:${sh + 44}px;z-index:${z};opacity:0"><i class="cam-dot"></i>
  <div class="view" style="width:${sw}px;height:${sh}px">
    <div class="cam" id="${w.id}-cam">${shots.map((s, i) => `<img id="${w.id}-i${i}" src="assets/ui/${s}.jpg" alt="" style="opacity:${i ? 0 : 1}">`).join('')}</div>
    <div class="ov" id="${w.id}-ov">@@OV:${w.id}@@</div>
  </div></div>`);
  c.tw(`tl.set("#${w.id}-cam",{scale:${f3(b)},x:0,y:0},0);`);
  c.wins = c.wins || {};
  c.wins[w.id] = w;
  return w;
}
function camFor(w, r, maxS = 2.0) {
  if (!r) return { s: f3(w.b), x: 0, y: 0 };
  let s = Math.min(w.sw / r.w, w.sh / r.h);
  s = Math.max(w.b, Math.min(s, maxS * w.b));
  let x = w.sw / 2 - (r.x + r.w / 2) * s;
  let y = w.sh / 2 - (r.y + r.h / 2) * s;
  x = Math.min(0, Math.max(w.sw - KW * s, x));
  y = Math.min(0, Math.max(w.sh - KH * s, y));
  return { s: f3(s), x: f3(x), y: f3(y) };
}
function cam(c, w, r, t, d = 0.9, maxS) {
  const st = camFor(w, r, maxS);
  w.st = st;
  c.tw(`tl.to("#${w.id}-cam",{scale:${st.s},x:${st.x},y:${st.y},duration:${d},ease:"power2.inOut"},${f3(t)});`);
  return st;
}
function swap(c, w, from, to, t, d = 0.28) {
  const a = typeof from === 'string' ? w.ix(from) : from;
  const b = typeof to === 'string' ? w.ix(to) : to;
  c.tw(`tl.to(${q(w.img(b))},{opacity:1,duration:${d},ease:"power1.inOut"},${f3(t)});`);
  if (a != null && a >= 0) c.tw(`tl.set(${q(w.img(a))},{opacity:0},${f3(t + d + 0.01)});`);
}
/** Highlight box over a css rect of the capture, placed for the camera state it will appear under. */
function hl(c, w, r, label, t, t2, { st = null, pad = 6, below = false, right = false, side = false, sfx = true } = {}) {
  if (t2 && t2 < t + 0.9) { console.warn(`  ! ${c.id}: highlight "${label}" would show ${f3(t2 - t)}s; holding 0.9s`); t2 = t + 0.9; }
  const S = st || w.st;
  const rr = { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
  const id = c.uid('hl');
  const L = f3(rr.x * S.s + S.x), Tp = f3(rr.y * S.s + S.y), W = f3(rr.w * S.s), H = f3(rr.h * S.s);
  const isBelow = !side && (below || Tp < 56);
  w.ov.push(`<div class="hl${isBelow ? ' below' : ''}${right ? ' r' : ''}${side ? ' side' : ''}" id="${id}" style="left:${L}px;top:${Tp}px;width:${W}px;height:${H}px;opacity:0">${label ? `<b>${label}</b>` : ''}</div>`);
  c.tw(`tl.fromTo("#${id}",{opacity:0,scale:1.05},{opacity:1,scale:1,duration:.32,ease:"power3.out"},${f3(t)});`);
  if (t2) c.tw(`tl.to("#${id}",{opacity:0,duration:.2},${f3(t2)});`);
  if (sfx) c.sfx('select_008.ogg', t + 0.02, 0.32);
  return id;
}
/** A dark callout inside the screen, in view coordinates. */
function note(c, w, html, x, y, t, t2) {
  const id = c.uid('note');
  w.ov.push(`<div class="note" id="${id}" style="left:${x}px;top:${y}px;opacity:0">${html}</div>`);
  c.tw(`tl.fromTo("#${id}",{opacity:0,y:14},{opacity:1,y:0,duration:.4,ease:"expo.out"},${f3(t)});`);
  if (t2) c.out(`#${id}`, t2);
  return id;
}
function closeWins(c) {
  for (const w of Object.values(c.wins || {})) {
    const i = c.html.findIndex((h) => h.includes(`@@OV:${w.id}@@`));
    c.html[i] = c.html[i].replace(`@@OV:${w.id}@@`, w.ov.join('\n'));
  }
}
function chapter(c, part, title, t, { x = 130, y = 92 } = {}) {
  const id = c.uid('ch');
  c.add(`<div class="abs" id="${id}" style="left:${x}px;top:${y}px;opacity:0"><div class="eyebrow" style="position:static">${esc(part)}</div><div style="font:800 54px/1.05 Inter,sans-serif;letter-spacing:-.03em;margin-top:14px">${esc(title)}</div></div>`);
  c.rise(`#${id}`, t, 0.7, 30);
  return id;
}

/* The tablet's place on screen for the real-UI scenes. */
const TAB = { x: 384, y: 88, sw: 1108 };

/* SVG bits */
const RFID_ICON = `<svg width="58" height="58" viewBox="0 0 24 24" fill="none" stroke="${RED}" stroke-width="1.6" stroke-linecap="round"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/><path d="M2 9a6 6 0 0 0 0 6M22 9a6 6 0 0 1 0 6"/></svg>`;
/** The hangtag with its UHF inlay (chip + meander antenna). */
function hangtag(id, { w = 150, h = 236 } = {}) {
  const ant = 'M14 30 h10 v-12 h10 v12 h10 v-12 h10 v12 h10 v-12 h10 v12 h10 M84 30 h10 v12 h10 v-12 h10 v12 h10 v-12 h10 v12 h10';
  return `<div class="abs" id="${id}" style="width:${w}px;height:${h}px;background:#fff;border-radius:14px;box-shadow:0 16px 36px rgba(17,17,17,.22);padding:18px 14px">
    <div style="position:absolute;left:50%;top:12px;width:16px;height:16px;margin-left:-8px;border-radius:50%;background:${PAPER};box-shadow:inset 0 0 0 2px #d8d2c8"></div>
    <div class="mono" style="margin-top:22px;text-align:center;font-weight:800;font-size:22px;letter-spacing:.22em">MODA</div>
    <div style="margin:10px auto 0;width:96px;height:30px;background:repeating-linear-gradient(90deg,${INK} 0 2px,transparent 2px 4px,${INK} 4px 5px,transparent 5px 8px)"></div>
    <div id="${id}-inlay" style="position:relative;margin:16px auto 0;width:${w - 28}px;height:${h - 136}px;border-radius:10px;background:rgba(225,29,72,.06);border:1.5px dashed rgba(225,29,72,.45)">
      <svg viewBox="0 0 182 60" width="100%" height="100%" style="position:absolute;inset:0"><path d="${ant}" transform="translate(-6,0) scale(.9,1)" fill="none" stroke="#B4883E" stroke-width="3" stroke-linejoin="round"/></svg>
      <div id="${id}-chip" style="position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;background:${INK};border-radius:3px;box-shadow:0 0 0 0 rgba(225,29,72,0)"></div>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Scene builders                                                       */
/* ------------------------------------------------------------------ */
const B = {};

/* s15 — from the outro card to how a tag is read */
B.s15 = (c) => {
  // 1. the outro card of ../video, exactly as its last frame shows it
  c.add(`<div class="abs" id="s15-dark" style="inset:0;background:${DARK}"></div>`);
  c.add(`<div class="abs" id="s15-logo" style="left:0;right:0;top:250px;text-align:center;font:900 200px/1 Inter,sans-serif;letter-spacing:.06em;color:#fff">${'MODA'.split('').map((ch) => `<span class="w">${ch}</span>`).join('')}</div>`);
  c.add(`<div class="abs" id="s15-three" style="left:0;right:0;top:500px;text-align:center;font:700 64px/1 Inter,sans-serif;letter-spacing:-.02em;color:#fff">${['reads.', 'looks.', 'remembers.'].map((w, i) => `<span class="w" style="margin:0 18px;${i === 1 ? `color:${RED}` : ''}">${w}</span>`).join('')}</div>`);
  c.add(`<div class="abs" id="s15-next" style="left:560px;top:650px;width:800px;height:120px;border-radius:22px;border:2px solid rgba(255,255,255,.25);display:flex;align-items:center;gap:26px;padding:0 30px;color:#fff;transform-origin:50% 50%">
    ${RFID_ICON}
    <div><div id="s15-next-k" style="font:700 18px/1 'JetBrains Mono',monospace;letter-spacing:.16em;color:${RED}">NEXT UP</div><div style="font:700 38px/1.2 Inter,sans-serif;margin-top:8px">RFID self-scan kiosk</div></div></div>`);
  c.add(`<div class="abs" id="s15-cred" style="left:0;right:0;top:880px;text-align:center;font:500 19px/1.6 'JetBrains Mono',monospace;color:#8f8a82">YODY catalogue · Next.js · FastAPI · Qdrant · FashionSigLIP · Grounding DINO · Qwen3 1.7B (Ollama)<br>Voice: VoxCPM2 · Video: HyperFrames · Music: Sascha Ende, ende.app (CC BY 4.0) · SFX: Kenney (CC0)</div>`);
  // the card clears away and the "next up" box becomes the chapter
  c.to('#s15-logo, #s15-three, #s15-cred', '{opacity:0,filter:"blur(10px)",duration:.5,ease:"power2.in"}', 0.25);
  c.to('#s15-next', '{y:-300,scale:1.25,duration:.8,ease:"power3.inOut"}', 0.35);
  c.set('#s15-next-k', '{textContent:"PART 8"}', 0.7);
  c.sfx('switch_002.ogg', 0.7, 0.4);
  const tA = c.T.s15_a.start;
  // paper floor comes up; the box moves to the corner as the chapter heading
  c.to('#s15-dark', `{opacity:0,duration:.7,ease:"power2.inOut"}`, tA + 0.9);
  c.to('#s15-next', `{x:-538,y:-600,scale:.78,borderColor:"rgba(17,17,17,.18)",color:"${INK}",duration:.8,ease:"power3.inOut"}`, tA + 0.9);

  // 2. the illustration: tray reader, jacket with hangtag, radio, the code, the lookup
  const TRAY = { x: 260, y: 800, w: 600, h: 86 };
  c.add(`<div class="abs" id="s15-floor" style="left:0;right:0;top:0;bottom:0;opacity:0"></div>`);
  c.add(`<div class="abs" id="s15-tray" style="left:${TRAY.x}px;top:${TRAY.y}px;width:${TRAY.w}px;height:${TRAY.h}px;border-radius:22px;background:linear-gradient(#2a2a2e,#141416);box-shadow:0 24px 50px rgba(17,17,17,.28),inset 0 2px 0 rgba(255,255,255,.12);opacity:0">
    <div style="position:absolute;left:26px;top:31px;width:12px;height:12px;border-radius:50%;background:${RED};box-shadow:0 0 12px ${RED}"></div>
    <div class="mono" style="position:absolute;left:52px;top:29px;font-size:18px;letter-spacing:.18em;color:#cfc9bf">RFID READER · TRAY</div></div>`);
  // radio rings from the tray
  const ringX = TRAY.x + TRAY.w / 2, ringY = TRAY.y + 10;
  for (let i = 0; i < 4; i++) c.add(`<div class="abs" id="s15-ring${i}" style="left:${ringX - 300}px;top:${ringY - 300}px;width:600px;height:600px;border-radius:50%;border:5px solid ${RED};opacity:0;clip-path:inset(0 0 50% 0)"></div>`);
  // the jacket card + hangtag (drops onto the tray)
  c.add(`<div class="abs" id="s15-piece" style="left:${ringX - 190}px;top:330px;width:330px;height:460px;opacity:0">
    <div class="card" style="left:0;top:0;width:300px;height:440px;padding:12px;overflow:hidden"><img src="assets/img/tweed_jacket.jpg" style="width:276px;height:416px;object-fit:cover;border-radius:12px;display:block"></div>
    <svg class="abs" style="left:252px;top:20px" width="90" height="80"><path d="M10 10 C 40 0, 70 30, 72 66" fill="none" stroke="#8f8a82" stroke-width="2.5"/></svg>
    ${hangtag('s15-tag')}
  </div>`);
  c.set('#s15-tag', '{left:262,top:96,rotation:-6}', 0);
  // magnifier for the inlay
  c.add(`<div class="abs" id="s15-lens" style="left:1010px;top:250px;width:380px;height:250px;border-radius:24px;background:#fff;box-shadow:0 24px 60px rgba(17,17,17,.18);opacity:0;padding:22px 26px">
    <div class="lab">inside the tag</div>
    <svg viewBox="0 0 300 120" width="300" height="120" style="margin-top:14px"><path d="M10 60 h22 v-30 h22 v30 h22 v-30 h22 v30 h20 M188 60 h20 v30 h22 v-30 h22 v30 h22 v-30 h22" fill="none" stroke="#B4883E" stroke-width="5" stroke-linejoin="round"/><rect x="130" y="42" width="38" height="38" rx="5" fill="${INK}"/></svg>
    <div class="mono" style="display:flex;justify-content:space-between;font-size:19px;color:#57534d;margin-top:8px"><span>antenna</span><span style="color:${INK};font-weight:700">chip</span><span>antenna</span></div>
  </div>`);
  // the path of the answer: tag → code → registry
  c.add(`<svg class="abs" id="s15-path" style="left:0;top:0;overflow:visible" width="1920" height="1080"><path id="s15-path-a" d="M ${ringX + 222} 544 C ${ringX + 330} 544, 900 604, 1000 604" fill="none" stroke="${RED}" stroke-width="3" stroke-dasharray="10 10" opacity="0"/><path id="s15-path-b" d="M 1040 676 L 1040 706" fill="none" stroke="${INK}" stroke-width="3" opacity="0"/></svg>`);
  // the code coming back
  const epc = EPC_A.match(/.{4}/g).join(' ');
  c.add(`<div class="abs" id="s15-code" style="left:1010px;top:540px;border-radius:20px;background:${INK};color:#fff;opacity:0;padding:20px 26px">
    <div class="mono" style="font-size:17px;letter-spacing:.16em;color:#FF8FA8">TAG ANSWERS · EPC</div>
    <div class="mono" id="s15-epc" style="font-size:36px;font-weight:700;letter-spacing:.04em;margin-top:12px;white-space:nowrap">${epc}</div></div>`);
  // lookup → product · colour · size
  c.add(`<div class="abs" id="s15-look-k" style="left:1010px;top:712px;opacity:0"><span class="lab">looked up in the tag registry</span></div>`);
  c.add(`<div class="abs" id="s15-look" style="left:1010px;top:752px;width:860px;opacity:0;display:flex;align-items:center;gap:16px">
    <div class="verdict" id="s15-k0" style="background:${INK};opacity:0">Women's tweed jacket</div>
    <div class="verdict" id="s15-k1" style="background:#5DA9E9;opacity:0">Light Blue</div>
    <div class="verdict" id="s15-k2" style="background:${RED};opacity:0">XL</div></div>`);

  const tB = c.T.s15_b.start, tC = c.T.s15_c.start;
  // the piece drops onto the tray while the chapter is named
  c.show('#s15-floor', tA + 0.9, 0.4);
  c.rise('#s15-tray', tA + 1.1, 0.6, 40);
  c.tw(`tl.fromTo("#s15-piece",{opacity:0,y:-520,rotation:-4},{opacity:1,y:0,rotation:0,duration:.9,ease:"bounce.out"},${f3(tA + 1.4)});`);
  c.sfx('drop_002.ogg', tA + 1.75, 0.55);
  // "small tag": tag wiggles, lens opens
  const tTag = c.at('s15_b', 'small tag');
  c.tw(`tl.to("#s15-tag",{rotation:4,scale:1.12,duration:.35,ease:"power2.out",yoyo:true,repeat:1},${f3(tTag - 0.1)});`);
  c.show('#s15-lens', tTag, 0.45, '{x:-30}');
  c.sfx('card-slide-2.ogg', tTag, 0.4);
  // "sends out radio": rings, repeating until the code comes back
  const tRadio = c.at('s15_b', 'sends out radio');
  const tAns = c.at('s15_b', 'answers');
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < 4; i++)
      c.tw(`tl.fromTo("#s15-ring${i}",{opacity:.95,scale:.12},{opacity:0,scale:1.15,duration:.95,ease:"power1.out",immediateRender:false},${f3(tRadio + k * 1.0 + i * 0.25)});`);
  c.sfx('glitch_002.ogg', tRadio + 0.05, 0.18);
  // "the tag answers": chip glows, the code types out
  c.tw(`tl.to("#s15-tag-chip",{background:"${RED}",boxShadow:"0 0 0 10px rgba(225,29,72,.25)",duration:.25,yoyo:true,repeat:3},${f3(tAns)});`);
  c.out('#s15-lens', tAns - 0.1, 0.25);
  c.show('#s15-code', tAns, 0.4, '{x:-30}');
  c.tw(`tl.fromTo("#s15-path-a",{opacity:0,strokeDashoffset:200},{opacity:1,strokeDashoffset:0,duration:.6,ease:"power2.out"},${f3(tAns - 0.15)});`);
  c.tw(`tl.fromTo("#s15-epc",{clipPath:"inset(0 100% 0 0)"},{clipPath:"inset(0 0% 0 0)",duration:1.1,ease:"steps(29)"},${f3(tAns + 0.25)});`);
  c.sfx('click_002.ogg', tAns + 0.25, 0.35);
  // "looks that code up: the exact product, colour and size"
  c.show('#s15-look, #s15-look-k', tC, 0.3);
  c.show('#s15-path-b', tC - 0.1, 0.3);
  [['product', 0], ['colour', 1], ['size', 2]].forEach(([ph, i]) => {
    c.pop(`#s15-k${i}`, c.at('s15_c', ph) - 0.05, 0.4);
    c.sfx('card-place-1.ogg', c.at('s15_c', ph), 0.35);
  });
  c.outBlur('#s15-piece, #s15-tray, #s15-code, #s15-look, #s15-look-k, #s15-next, #s15-path', c.dur - 0.35, 0.3);
};

/* s16 — the real kiosk screen, then the assistant */
B.s16 = (c) => {
  const shots = ['k01-idle', 'k04-product-A', 'k03-sim-sheet', 'k06-chat-answer'];
  const w = dev(c, { key: 'tab', ...TAB, shots });
  c.show(`#${w.id}`, 0, 0.45, '{y:40}');
  const tA = c.T.s16_a.start;
  // the idle screen's own tray graphic pulses as the jacket is set down
  const tray = bx('k01-idle', 'kiosk-tray');
  const tDown = c.at('s16_a', 'Set the jacket');
  hl(c, w, tray, 'Jacket on the tray', tDown, c.at('s16_a', 'a moment later') + 0.2, { below: true, pad: 4 });
  const tShow = c.at('s16_a', 'a moment later') + 0.25;
  swap(c, w, 'k01-idle', 'k04-product-A', tShow, 0.3);
  c.sfx('switch_002.ogg', tShow, 0.4);
  const price = bx('k04-product-A', 'kiosk-price__now');
  const sw = bx('k04-product-A', 'kiosk-swatches');
  const sizes = union([bx('k04-product-A', 'kiosk-sizes'), bx('k04-product-A', 'kiosk-hint')], 0);
  const tP = c.at('s16_a', 'price');
  const tSz = c.at('s16_a', 'sizes');
  hl(c, w, price, 'Price', tP, tSz + 0.3, { pad: 6, side: true });
  hl(c, w, { x: sw.x, y: sw.y, w: 250, h: sw.h }, 'Other colours', c.at('s16_a', 'colours'), c.T.s16_b.start + 0.1, { side: true });
  hl(c, w, sizes, 'In this store: XL, last one', tSz, c.T.s16_b.start + 0.1, { below: true });
  // two real tags; the simulator plays the reader
  const tB = c.T.s16_b.start;
  const hold = bx('k04-product-A', 'kiosk-holding');
  hl(c, w, hold, 'Real tag on this jacket', tB + 0.1, c.at('s16_b', 'for filming') - 0.05, { below: true });
  note(c, w, `<span class="mono" style="font-size:22px">EPC ${EPC_A.slice(0, 8)}…${EPC_A.slice(-6)}</span><small>registered to Women's tweed jacket · XL</small>`, 548, 520, tB + 0.45, c.at('s16_b', 'for filming') - 0.05);
  const tSim = c.at('s16_b', 'simulator');
  swap(c, w, 'k04-product-A', 'k03-sim-sheet', tSim - 0.15, 0.3);
  c.sfx('card-slide-5.ogg', tSim - 0.1, 0.35);
  const reader = bx('k04-product-A', 'kiosk-reader');
  // the simulator sheet: title + how the item reaches the reader
  hl(c, w, { x: 144, y: 50, w: 480, h: 64 }, '', tSim, c.T.s16_b.end + 0.3, { pad: 6, sfx: false });
  hl(c, w, { x: 368, y: 130, w: 444, h: 48 }, 'Place · swipe past · hang nearby', tSim + 0.5, c.T.s16_b.end + 0.3, { below: true });
  // assistant
  const tC = c.T.s16_c.start;
  swap(c, w, 'k03-sim-sheet', 'k04-product-A', tC - 0.25, 0.3);
  const stChat = cam(c, w, { x: 700, y: 110, w: 480, h: 640 }, tC - 0.1, 0.8);
  const chip = bx('k04-product-A', 'kiosk-prompt', { text: 'What goes' });
  const tAsk = c.at('s16_c', 'what goes');
  hl(c, w, chip, 'Tap', tAsk - 0.1, tAsk + 0.85, { st: stChat, pad: 4 });
  const tAns = tAsk + 0.8;
  swap(c, w, 'k04-product-A', 'k06-chat-answer', tAns, 0.3);
  c.sfx('card-place-3.ogg', tAns + 0.05, 0.4);
  const ans = bx('k06-chat-answer', 'assistant-msg', { text: 'To wear' });
  hl(c, w, { x: ans.x, y: ans.y, w: ans.w, h: 120 }, 'A skirt or a dress, kept neutral', tAns + 0.5, c.dur - 0.3, { st: stChat, pad: 4, below: true });
  c.out(`#${w.id}`, c.dur - 0.25, 0.25);
};

/* s17 — the two rules, as a simulation (values from the real reader log) */
B.s17 = (c) => {
  c.add(`<div class="eyebrow" style="left:130px;top:96px">When does a read count?</div>`);
  // left: top-down shop floor
  const M = { x: 110, y: 170, w: 820, h: 720 };
  const cx = M.x + 330, cy = M.y + 360;
  c.add(`<div class="card" id="s17-map" style="left:${M.x}px;top:${M.y}px;width:${M.w}px;height:${M.h}px;opacity:0;overflow:hidden">
    <div class="lab" style="position:absolute;left:28px;top:26px">shop floor · from above</div>
    <div class="abs" id="s17-zone" style="left:${cx - M.x - 170}px;top:${cy - M.y - 170}px;width:340px;height:340px;border-radius:50%;background:radial-gradient(circle,rgba(225,29,72,.22) 0%,rgba(225,29,72,.10) 55%,rgba(225,29,72,0) 72%)"></div>
    <div class="abs" style="left:${cx - M.x - 95}px;top:${cy - M.y - 60}px;width:190px;height:120px;border-radius:18px;background:linear-gradient(#2a2a2e,#141416);box-shadow:0 14px 30px rgba(17,17,17,.25)"><div class="mono" style="position:absolute;left:0;right:0;bottom:10px;text-align:center;font-size:20px;letter-spacing:.16em;color:#fff">TRAY</div></div>
    <div class="abs" id="s17-a" style="left:${cx - M.x - 38}px;top:${cy - M.y - 54}px;width:76px;height:76px;border-radius:50%;overflow:hidden;border:4px solid #fff;box-shadow:0 8px 20px rgba(0,0,0,.25);opacity:0"><img src="assets/img/tweed_jacket.jpg" style="width:100%;height:100%;object-fit:cover;object-position:50% 30%"></div>
    <div class="abs" style="left:40px;right:40px;top:${cy - M.y + 150}px;border-top:3px dashed #cfc9bf"></div>
    <div class="mono abs" style="left:44px;top:${cy - M.y + 160}px;font-size:20px;color:#57534d;letter-spacing:.12em">WALKWAY</div>
    <div class="abs" id="s17-walker" style="left:-140px;top:${cy - M.y + 70}px;width:110px;height:110px;border-radius:50%;overflow:hidden;border:4px solid #fff;box-shadow:0 8px 20px rgba(0,0,0,.25)"><img src="assets/img/sun_jacket.jpg" style="width:100%;height:100%;object-fit:cover;object-position:50% 30%"></div>
    <div class="abs" id="s17-rail" style="left:${M.w - 150}px;top:110px;width:110px;height:${M.h - 190}px;opacity:0">
      <div class="abs" style="left:52px;top:0;bottom:0;width:6px;border-radius:3px;background:#8f8a82"></div>
      ${[0, 1, 2, 3, 4].map((i) => `<div class="abs" style="left:14px;top:${30 + i * 92}px;width:82px;height:62px;border-radius:12px;background:${['#c9b8a3', '#6b7a8f', '#2f2f33', '#b5c4b1', '#d8a7a0'][i]};box-shadow:0 4px 10px rgba(0,0,0,.15)"></div>`).join('')}
      <div class="mono abs" style="left:0;right:0;bottom:-40px;text-align:center;font-size:20px;color:#57534d;letter-spacing:.1em">RAIL</div>
    </div>
    <div class="abs" id="s17-metre" style="left:${cx - M.x + 110}px;top:${cy - M.y - 6}px;width:${M.w - 150 - (cx - M.x + 110) + 10}px;opacity:0"><div style="border-top:2px solid ${INK};position:relative"><span style="position:absolute;left:0;top:-8px;height:14px;border-left:2px solid ${INK}"></span><span style="position:absolute;right:0;top:-8px;height:14px;border-left:2px solid ${INK}"></span></div><div class="mono" style="text-align:center;font-size:18px;margin-top:8px">≈ 1 m</div></div>
  </div>`);
  for (let i = 0; i < 3; i++) c.add(`<div class="abs" id="s17-ping${i}" style="left:${cx - 110}px;top:${cy - 110}px;width:220px;height:220px;border-radius:50%;border:3px solid ${RED};opacity:0"></div>`);
  for (let i = 0; i < 3; i++) c.add(`<div class="abs" id="s17-weak${i}" style="left:${M.x + M.w - 95 - 90}px;top:${M.y + 360 - 90}px;width:180px;height:180px;border-radius:50%;border:2px dashed rgba(225,29,72,.5);opacity:0"></div>`);

  // right: the two rules and three verdicts
  const R = { x: 990, y: 170, w: 830 };
  const row = (i, title, sub, tv, sv, ok) => `<div class="card" id="s17-r${i}" style="left:${R.x}px;top:${R.y + 150 + i * 182}px;width:${R.w}px;height:160px;opacity:0;padding:22px 26px">
      <div style="font:700 28px/1.1 Inter,sans-serif">${title}</div><div class="mono" style="font-size:19px;color:#57534d;margin-top:6px">${sub}</div>
      <div class="abs" style="left:26px;top:96px;width:300px;height:16px;border-radius:8px;background:#ece7df"><div id="s17-t${i}" style="height:100%;width:0;border-radius:8px;background:${INK}"></div><span style="position:absolute;left:150px;top:-8px;height:32px;border-left:3px solid ${RED}"></span></div>
      <div class="mono abs" id="s17-tv${i}" style="left:26px;top:122px;font-size:20px;color:#3a3732;opacity:0;white-space:nowrap">${esc(tv)}</div>
      <div class="abs" style="left:372px;top:96px;width:220px;height:16px;border-radius:8px;background:#ece7df"><div id="s17-s${i}" style="height:100%;width:0;border-radius:8px;background:${INK}"></div><span style="position:absolute;left:${(220 * 35) / 60}px;top:-8px;height:32px;border-left:3px solid ${RED}"></span></div>
      <div class="mono abs" id="s17-sv${i}" style="left:372px;top:122px;font-size:20px;color:#3a3732;opacity:0;white-space:nowrap">${esc(sv)}</div>
      <div class="abs" id="s17-v${i}" style="right:26px;top:84px;opacity:0"><span class="verdict ${ok ? 'ok' : 'no'}">${ok ? '✓ Accepted' : '✕ Ignored'}</span></div>
    </div>`;
  c.add(`<div class="abs" id="s17-rules" style="left:${R.x}px;top:${R.y}px;width:${R.w}px;opacity:0">
    <div style="display:flex;gap:46px;padding:0 26px">
      <div id="s17-rule0" style="width:300px;opacity:0"><div class="lab">rests on the tray</div><div style="font:800 40px/1.1 Inter,sans-serif;margin-top:10px">≥ 0.5 s</div></div>
      <div id="s17-rule1" style="width:260px;opacity:0"><div class="lab">signal</div><div style="font:800 40px/1.1 Inter,sans-serif;margin-top:10px">&gt; −55 dBm</div></div>
    </div></div>`);
  c.add(row(0, 'Tweed jacket, set down', 'on the tray', `${PLACED_S} s and still there`, 'strong', true));
  c.add(row(1, 'Another jacket, swiped past', 'carried along the walkway', `${SWIPE_S} s, then gone`, 'strong', false));
  c.add(row(2, 'Stock on the rail', 'hanging about a metre away', 'there all along', `${WEAK_DBM} dBm, too weak`, false));
  const label = (id, t) => c.show(`#${id}`, t, 0.25);
  // bars: time scale 0–1 s over 300 px (threshold 0.5 s at 150), signal −90…−30 over 220 px (threshold −55)
  const sigW = (dbm) => f3(((dbm + 90) / 60) * 220);
  const fill = (id, px, t, d, color = INK) => c.tw(`tl.fromTo("#${id}",{width:0,background:"${INK}"},{width:${px},background:"${color}",duration:${d},ease:"none"},${f3(t)});`);

  const tA = c.T.s17_a.start, tB = c.T.s17_b.start;
  c.show('#s17-map', 0.05, 0.5, '{y:30}');
  c.show('#s17-rail', 0.3, 0.4);
  c.pop('#s17-a', 0.5, 0.4);
  // "noisy for radio": the walkway and the rail both reach the reader
  c.tw(`tl.fromTo("#s17-walker",{x:0},{x:${M.w + 160},duration:2.2,ease:"none"},${f3(tA + 0.1)});`);
  for (let i = 0; i < 3; i++) c.tw(`tl.fromTo("#s17-weak${i}",{opacity:.8,scale:.3},{opacity:0,scale:1.2,duration:1.2,ease:"power1.out",repeat:1,immediateRender:false},${f3(tA + 0.2 + i * 0.35)});`);
  // the rules, as they are named
  c.show('#s17-rules', tB - 0.2, 0.3);
  c.rise('#s17-rule0', c.at('s17_b', 'rests') - 0.2, 0.5, 20);
  c.rise('#s17-rule1', c.at('s17_b', 'strong signal'), 0.5, 20);
  c.sfx('select_008.ogg', c.at('s17_b', 'rests') - 0.15, 0.3);
  c.sfx('select_008.ogg', c.at('s17_b', 'strong signal'), 0.3);
  // row 0: the jacket on the tray
  const t0 = c.at('s17_b', 'rests on the tray');
  c.show('#s17-r0', t0 - 0.1, 0.35, '{x:30}');
  for (let i = 0; i < 3; i++) c.tw(`tl.fromTo("#s17-ping${i}",{opacity:.8,scale:.4},{opacity:0,scale:1.3,duration:.9,ease:"power1.out",repeat:2,immediateRender:false},${f3(t0 + i * 0.3)});`);
  fill('s17-t0', f3(300 * Math.min(1, PLACED_S)), t0 + 0.2, 0.9, GREEN);
  label('s17-tv0', t0 + 1.1);
  fill('s17-s0', sigW(-41), c.at('s17_b', 'strong signal') + 0.1, 0.5, GREEN);
  label('s17-sv0', c.at('s17_b', 'strong signal') + 0.6);
  c.pop('#s17-v0', c.T.s17_b.end - 0.2, 0.4);
  c.sfx('card-place-1.ogg', c.T.s17_b.end - 0.15, 0.4);
  // row 1: swiped past
  const t1 = c.T.s17_c.start;
  c.show('#s17-r1', t1 - 0.1, 0.35, '{x:30}');
  c.tw(`tl.fromTo("#s17-walker",{x:0},{x:${M.w + 160},duration:1.6,ease:"none",immediateRender:false},${f3(t1 + 0.1)});`);
  const tCross = f3(t1 + 0.1 + (1.6 * (cx - M.x + 140 - 60)) / (M.w + 160));
  c.tw(`tl.fromTo("#s17-ping0",{opacity:.8,scale:.4},{opacity:0,scale:1.3,duration:.6,ease:"power1.out",immediateRender:false},${tCross});`);
  fill('s17-t1', f3(300 * Number(SWIPE_S)), tCross, 0.35, AMBER);
  label('s17-tv1', c.at('s17_c', 'a third'));
  fill('s17-s1', sigW(-45), tCross, 0.3, GREEN);
  label('s17-sv1', tCross + 0.35);
  c.pop('#s17-v1', c.at('s17_c', 'ignored') - 0.05, 0.4);
  c.sfx('impactSoft_medium_003.ogg', c.at('s17_c', 'ignored'), 0.35);
  // row 2: the rail
  const t2 = c.T.s17_d.start;
  c.show('#s17-r2', t2 - 0.1, 0.35, '{x:30}');
  c.show('#s17-metre', t2 + 0.1, 0.4);
  for (let i = 0; i < 3; i++) c.tw(`tl.fromTo("#s17-weak${i}",{opacity:.8,scale:.3},{opacity:0,scale:1.2,duration:1.2,ease:"power1.out",immediateRender:false},${f3(t2 + i * 0.35)});`);
  fill('s17-t2', 300, t2 + 0.2, 0.8, GREEN);
  label('s17-tv2', t2 + 1.0);
  fill('s17-s2', sigW(Number(WEAK_DBM)), c.at('s17_d', 'too weak') - 0.1, 0.4, AMBER);
  label('s17-sv2', c.at('s17_d', 'too weak') + 0.3);
  c.pop('#s17-v2', c.at('s17_d', 'ignored') - 0.05, 0.4);
  c.sfx('impactSoft_medium_003.ogg', c.at('s17_d', 'ignored'), 0.35);
  c.outBlur('#s17-map, #s17-rules, #s17-r0, #s17-r1, #s17-r2, #root .eyebrow', c.dur - 0.35, 0.3);
};

/* s18 — the real reader log, a second piece, a lift */
B.s18 = (c) => {
  const shots = ['k09-nearby-C', 'k10-place-B', 'k12-lift-A'];
  const w = dev(c, { key: 'tab', ...TAB, shots });
  c.show(`#${w.id}`, 0, 0.45, '{y:40}');
  const tA = c.T.s18_a.start;
  // the log panel, close up: each decision
  const head = bx('k09-nearby-C', 'kiosk-log__head');
  const list = bx('k09-nearby-C', 'kiosk-log__list');
  const panel = union([head, list], 12);
  const st = cam(c, w, { x: panel.x - 10, y: panel.y - 40, w: 760, h: panel.h + 80 }, tA - 0.2, 0.8, 2.2);
  const items = [0, 1, 2].map((i) => bx('k09-nearby-C', 'kiosk-log__item', { nth: i }));
  const tLog = c.at('s18_a', 'each decision');
  const tStay = c.at('s18_a', 'the screen stays');
  const labels = ['Rail: too weak', 'Swiped past', 'Set down'];
  items.forEach((r, i) => hl(c, w, r, labels[i], tA + 0.3 + i * 0.5, tStay + 0.2, { st, pad: 3, side: true, sfx: i === 0 }));
  // back out: still the tweed jacket
  const stFull = cam(c, w, null, tStay, 0.8);
  const title = bx('k09-nearby-C', 'kiosk-info__title');
  hl(c, w, union([title, bx('k09-nearby-C', 'kiosk-price__now')], 4), 'Still the tweed jacket', tStay + 0.6, c.T.s18_b.start - 0.1, { st: stFull });
  // a second piece, set down on purpose
  const tB = c.T.s18_b.start;
  const tSw = c.at('s18_b', 'and the screen');
  swap(c, w, 'k09-nearby-C', 'k10-place-B', tSw - 0.1, 0.3);
  c.sfx('switch_002.ogg', tSw - 0.05, 0.4);
  const strip = bx('k10-place-B', 'kiosk-tray-strip');
  hl(c, w, strip, 'Both on the tray', tSw + 0.3, c.T.s18_c.start + 0.5, { st: stFull, below: true });
  const tLift = c.at('s18_c', 'leaves the screen');
  swap(c, w, 'k10-place-B', 'k12-lift-A', Math.max(tLift - 0.25, c.T.s18_c.start + 0.6), 0.3);
  const lifted = bx('k12-lift-A', 'kiosk-log__item', { nth: 0 });
  hl(c, w, lifted, 'Lifted off', Math.max(tLift, c.T.s18_c.start + 0.8), c.dur - 0.2, { st: stFull });
  c.out(`#${w.id}`, c.dur - 0.25, 0.25);
};

/* s19 — outro */
B.s19 = (c) => {
  c.css.push(`#root{background:${DARK};color:#fff}`);
  c.add(`<div class="abs" style="left:0;right:0;top:300px;text-align:center;font:900 170px/1 Inter,sans-serif;letter-spacing:.06em">${'MODA'.split('').map((ch, i) => `<span class="w" id="s19-l${i}" style="opacity:0">${ch}</span>`).join('')}</div>`);
  const tA = c.T.s19_a.start;
  for (let i = 0; i < 4; i++) c.tw(`tl.fromTo("#s19-l${i}",{opacity:0,filter:"blur(10px)"},{opacity:1,filter:"blur(0px)",duration:.28,ease:"power3.out"},${f3(tA + i * 0.08)});`);
  c.sfx('impactBell_heavy_000.ogg', tA + 0.05, 0.45);
  const two = [['online', 'online'], ['in the store', 'in the store']];
  c.add(`<div class="abs" style="left:0;right:0;top:520px;text-align:center;font:700 60px/1 Inter,sans-serif;letter-spacing:-.02em">${two.map(([w], i) => `<span class="w" id="s19-t${i}" style="opacity:0;margin:0 16px;${i === 1 ? `color:${RED}` : ''}">${w}${i === 0 ? ' ·' : '.'}</span>`).join('')}</div>`);
  two.forEach(([, ph], i) => c.blurIn(`#s19-t${i}`, c.at('s19_a', ph) - 0.05, 0.18));
  c.add(`<div class="abs" id="s19-cred" style="left:0;right:0;top:860px;text-align:center;font:500 19px/1.6 'JetBrains Mono',monospace;color:#8f8a82;opacity:0">RFID kiosk: Next.js · Web Serial / Web Bluetooth · Nextwaves UHF readers · the kiosk's own simulator for this film<br>Voice: VoxCPM2 · Video: HyperFrames · Music: Sascha Ende, ende.app (CC BY 4.0) · SFX: Kenney (CC0)</div>`);
  c.show('#s19-cred', tA + 0.3, 0.6);
};

/* ------------------------------------------------------------------ */
/* Write files                                                          */
/* ------------------------------------------------------------------ */
fs.mkdirSync(path.join(ROOT, 'compositions'), { recursive: true });
for (const sc of SCENES) {
  const c = ctxFor(sc);
  B[sc.id](c);
  closeWins(c);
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

/* captions: one host, one group visible at a time (as in ../video) */
const groups = [];
for (const sc of SCENES) {
  for (const [, L] of Object.entries(sc.T)) {
    const parts = [];
    for (const seg of L.text.split(/(?<=[.?!:;,])\s+/)) {
      const ws = seg.split(/\s+/);
      if (ws.length <= 9) parts.push(seg);
      else { const h = Math.ceil(ws.length / 2); parts.push(ws.slice(0, h).join(' '), ws.slice(h).join(' ')); }
    }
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
const sfxLen = {};
for (const f of new Set(SFX.map((s) => s.file))) sfxLen[f] = f3(parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(ROOT, 'assets/sfx', f)]).toString()) - 0.01);
const lanes = [];
const sfxTags = SFX.sort((a, b) => a.t - b.t).map((s, i) => {
  let lane = 0;
  while ((lanes[lane] ?? -1) > s.t) lane++;
  lanes[lane] = s.t + sfxLen[s.file];
  return `      <audio id="fx${i}" src="assets/sfx/${s.file}" data-start="${s.t}" data-duration="${sfxLen[s.file]}" data-track-index="${5 + lane}" data-volume="${s.vol}"></audio>`;
});
const bed = exists('assets/music/bed.mp3') ? `      <audio id="bgm" src="assets/music/bed.mp3" data-start="0" data-duration="${TOTAL}" data-track-index="4" data-volume="1"></audio>` : '';
const index = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <title>MODA · Part 8 — RFID self-scan kiosk</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: ${DARK}; }
      #bg { position: absolute; inset: 0; background: ${PAPER}; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${TOTAL}" data-width="1920" data-height="1080">
      <div id="bg"></div>
${SCENES.map((s) => `      <div id="${s.id}" data-composition-id="${s.id}" data-composition-src="compositions/${s.id}.html" data-start="${s.start}" data-duration="${s.dur}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080"></div>`).join('\n')}
      <div id="captions" data-composition-id="captions" data-composition-src="compositions/captions.html" data-start="0" data-duration="${TOTAL}" data-track-index="2" data-track-kind="captions" data-width="1920" data-height="1080" style="z-index:50"></div>
${voiceTags.join('\n')}
${bed}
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
fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'data', 'timeline.json'), JSON.stringify({ total: TOTAL, lastVoiceEnd, scenes: SCENES.map((s) => ({ id: s.id, name: s.name, start: s.start, dur: s.dur })) }, null, 2));
console.log(`built ${SCENES.length} scenes · ${groups.length} caption groups · ${SFX.length} sfx · total ${TOTAL}s (${Math.floor(Math.round(TOTAL) / 60)}:${String(Math.round(TOTAL) % 60).padStart(2, '0')}) · voice clips ${voiceTags.length}`);
SCENES.forEach((s) => console.log(`  ${s.id} ${s.name.padEnd(32)} ${s.start.toFixed(1).padStart(6)} +${s.dur.toFixed(1)}`));
