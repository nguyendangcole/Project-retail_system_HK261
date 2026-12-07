#!/usr/bin/env node
/**
 * Turns one capture run into the two data files the build reads:
 *   data/live_backend.json  what the AI backend returned for the same requests, called directly
 *                           (route/plan, fusion mode, α, detection box, top-12 product ids)
 *   data/captures.json      what the storefront showed (reply text, card SKUs, DOM boxes), plus
 *                           a `live` block with the facts the film states, taken from both.
 *
 *   node tools/captures-from-meta.mjs <capture>/meta.json <direct-calls dir>
 *
 * <capture>/meta.json comes from tools/capture/capture-v2.mjs (+ extra-v2.mjs); the direct-calls
 * dir holds the JSON of `curl … /api/v1/search/multimodal|image` and `/api/v1/chat` (tools/capture/direct.sh).
 * Image URLs and tokens are not copied.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [metaFile, directDir] = process.argv.slice(2);
const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
const rd = (f) => JSON.parse(fs.readFileSync(path.join(directDir, f), 'utf8'));

/* ---------- backend, called directly ---------- */
const searchKeys = { p7_m1: 'm1', p7_m2: 'm2', p7_m3: 'm3', p7_m4a: 'm4a', p7_m4b: 'm4b', p7_diff: 'diff', p7_limit: 'limit', p7_m1003: 'm1003', p7_m1010: 'm1010', p6_m1007: 'img007' };
const live = { search: {}, chat: {} };
for (const [k, f] of Object.entries(searchKeys)) {
  const d = rd(`${f}.json`);
  live.search[k] = {
    query: d.query ?? null,
    mode: d.mode ?? null,
    alpha: d.alpha ?? null,
    alpha_source: d.alpha_source ?? null,
    detection: d.detection ? { label: d.detection.label, confidence: d.detection.confidence, box: d.detection.box } : null,
    top12: (d.results || []).map((r) => r.product_id),
    first_matched_view: d.results?.[0]?.matched_view ?? null,
  };
}
for (const f of fs.readdirSync(directDir).filter((x) => /^chat_.*\.json$/.test(x))) {
  const d = rd(f);
  live.chat[f.slice(5, -5)] = {
    query: d.query,
    answer: d.answer,
    plan: d.plan,
    products: (d.products || []).map((p) => p.sku || p.product_id),
    sources: (d.sources || []).map((s) => ({ section_id: s.section_id, chunk_id: s.chunk_id })),
  };
}
fs.writeFileSync(path.join(ROOT, 'data/live_backend.json'), JSON.stringify(live, null, 2));

/* ---------- storefront stills ---------- */
const flatCards = (st) => (st?.cards || []).map((c) => ({ sku: c.sku, title: c.title, price: c.price, note: c.note, ...c.box }));
const shotOf = (m, which) => {
  const st = m[which];
  if (!st) return null;
  return { file: m.shots[which], cards: flatCards(st), bubble: st.bubble, notice: st.notice, user: st.user };
};
const cap = {};
for (const [k, m] of Object.entries(meta)) {
  if (!m || typeof m !== 'object' || !m.shots) continue;
  cap[k] = {
    text: m.text,
    image: m.image,
    ms: m.ms,
    reply: m.top?.text ?? null,
    shots: { typed: m.shots.typed, sent: m.shots.sent, top: shotOf(m, 'top'), bottom: shotOf(m, 'bottom') },
  };
}
cap.composer = meta.composer;
cap.p0 = meta.p0;
cap.p6_pdp = meta.p6_pdp;
cap.pdp_apm7440 = meta.pdp_apm7440;
// the composer with the photo attached (css box in p6_m1007-typed: attachment chip + input)
cap.p6_m1007.attach = { x: 300, y: 594, w: 520, h: 140 };

/* ---------- the facts the film states ---------- */
const S = live.search;
const rankOf = (k, sku) => { const i = S[k].top12.indexOf(sku); return i < 0 ? null : i + 1; };
const sec = { '2.1': 'Return window', '2.2': 'Return conditions', '2.4': 'Return & refund methods', '2.5': 'In-store return steps', '2.6': 'Returns for online orders', '10': 'FAQ' };
cap.live = {
  alpha: S.p7_m2.alpha,
  mm: Object.fromEntries(Object.keys(searchKeys).filter((k) => k.startsWith('p7_')).map((k) => [k, { mode: S[k].mode, alpha: S[k].alpha }])),
  dino007: { box: S.p6_m1007.detection.box, conf: S.p6_m1007.detection.confidence },
  limitRank: rankOf('p7_limit', 'KCPJ25F038'),
  m1003Rank: rankOf('p7_m1003', 'APM7440'),
  m1010SiblingRank: rankOf('p7_m1010', 'BTN7005'),
  m1010TargetRank: rankOf('p7_m1010', 'BTN7006'),
  p6CardColour: 'Greenish Khaki',
  // Q1's retrieved chunks, one row per policy section, in rank order
  policySections: [...new Set(live.chat.Q01.sources.map((s) => s.section_id))].map((id) => [`§${id}`, sec[id] || id]),
  policyAnswerAt: [...new Set(live.chat.Q01.sources.map((s) => s.section_id))].indexOf('2.1'),
  picnicQueries: live.chat.B1b.plan.product_queries,
  mixedSubs: live.chat.RM03.plan.policy_queries.slice(1),
  mixedRoute: live.chat.RM03.plan.route,
};
fs.writeFileSync(path.join(ROOT, 'data/captures.json'), JSON.stringify(cap, null, 2));
console.log('captures:', Object.keys(cap).length, 'keys · live:', JSON.stringify(cap.live, null, 0).slice(0, 600));
