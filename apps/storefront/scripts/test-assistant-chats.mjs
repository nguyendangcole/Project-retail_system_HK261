#!/usr/bin/env node
/**
 * npm run test:chats — checks lib/assistant-chats.ts, the check every saved
 * assistant chat goes through before it is stored (docs/ASSISTANT-WORKSPACE.md
 * § 9). Node runs the TypeScript file directly (type stripping, Node ≥ 22.18).
 * No server, no database.
 */
import assert from 'node:assert/strict';
import { chatTitle, cleanCard, cleanMessages, countMessages, isChatId, MAX_CHAT_BYTES, MAX_MESSAGES } from '../lib/assistant-chats.ts';

let passed = 0;
const failures = [];
function check(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
}

const card = (over = {}) => ({
  product_id: 7,
  title: 'Linen shirt',
  url: '/products/linen-shirt',
  image: 'https://cdn.example.com/a.jpg',
  vendor: 'MODA',
  price: '499.000₫',
  compare_at_price: null,
  available: true,
  variant_id: 70,
  note: null,
  ...over,
});
const user = (text, over = {}) => ({ id: 'u' + text.length, role: 'user', text, ...over });
const bot = (text, over = {}) => ({ id: 'b' + text.length, role: 'bot', text, ...over });

check('ids: random ids from the browser only', () => {
  assert.equal(isChatId('3f2a9c1b8e7d4f60a1b2c3d4e5f60718'), true);
  assert.equal(isChatId('short'), false);
  assert.equal(isChatId('../../etc/passwd-aaaaaaaaaaaa'), false);
  assert.equal(isChatId('a'.repeat(65)), false);
  assert.equal(isChatId(42), false);
});

check('keeps a normal exchange as it was', () => {
  const out = cleanMessages([user('Office outfit'), bot('Here are some ideas', { products: [card()], followups: ['Cheaper'], tools: ['size'] })]);
  assert.equal(out.length, 2);
  assert.equal(out[0].text, 'Office outfit');
  assert.equal(out[1].products[0].title, 'Linen shirt');
  assert.deepEqual(out[1].followups, ['Cheaper']);
  assert.deepEqual(out[1].tools, ['size']);
});

check('never keeps a photo, only its name', () => {
  const thumb = 'data:image/jpeg;base64,' + 'A'.repeat(5000);
  const [m] = cleanMessages([user('', { image: { name: 'dress.jpg', thumb } }), bot('Similar pieces')]);
  assert.deepEqual(m.image, { name: 'dress.jpg', thumb: null });
  assert.ok(!JSON.stringify(m).includes('base64'));
});

check('drops failed replies and tool cards still open; keeps finished tools', () => {
  const out = cleanMessages([
    user('hi'),
    bot('Sorry — I couldn’t reach the assistant just now.', { error: true }),
    { id: 't1', role: 'tool', tool: 'size', done: false, context: { height: 170 } },
    { id: 't2', role: 'tool', tool: 'size', done: true, summary: 'Your size: M', context: { height: 170 } },
  ]);
  assert.deepEqual(out.map((m) => m.id), ['u2', 't2']);
  assert.equal(out[1].summary, 'Your size: M');
  assert.equal('context' in out[1], false);
});

check('links and cards only point inside the shop', () => {
  const [, m] = cleanMessages([
    user('x'),
    bot('Links', {
      links: [
        { label: 'Shipping', url: '/pages/shipping' },
        { label: 'Evil', url: 'https://evil.example' },
        { label: 'Evil 2', url: '//evil.example' },
        { label: 'Evil 3', url: '/\\evil.example' },
        { label: 'Script', url: 'javascript:alert(1)' },
      ],
      products: [card(), card({ url: 'https://evil.example/p' }), card({ image: 'javascript:alert(1)' }), card({ image: 'data:image/png;base64,AAAA' })],
    }),
  ]);
  assert.deepEqual(m.links.map((l) => l.label), ['Shipping']);
  assert.equal(m.products.length, 3);
  assert.equal(m.products[1].image, null);
  assert.equal(m.products[2].image, null);
});

check('caps text, cards and follow-ups', () => {
  const [u, b] = cleanMessages([
    user('x'.repeat(900)),
    bot('y'.repeat(9000), { products: Array.from({ length: 40 }, (_, i) => card({ product_id: i + 1 })), followups: ['a', 'b', 'c', 'd', 'e', 'f'] }),
  ]);
  assert.equal(u.text.length, 500);
  assert.equal(b.text.length, 4000);
  assert.equal(b.products.length, 24);
  assert.equal(b.followups.length, 4);
});

check('unknown tools and blocks are left out; a large block is dropped', () => {
  const [, m] = cleanMessages([
    user('x'),
    bot('Your colours', {
      tools: ['size', 'hack', 'size'],
      blocks: [
        { type: 'palette', data: { season: 'autumn' } },
        { type: 'script', data: { x: 1 } },
        { type: 'order', data: { note: 'z'.repeat(10_000) } },
      ],
    }),
  ]);
  assert.deepEqual(m.tools, ['size']);
  assert.deepEqual(m.blocks, [{ type: 'palette', data: { season: 'autumn' } }]);
});

check('a chat with only notes is not worth saving', () => {
  assert.deepEqual(cleanMessages([{ id: 's', role: 'system', text: 'Photo search is unavailable' }]), []);
  assert.deepEqual(cleanMessages('nope'), []);
  assert.deepEqual(cleanMessages([{ role: 'admin', text: 'x' }]), []);
});

check('keeps the newest messages and stays under the size limit', () => {
  const many = Array.from({ length: 120 }, (_, i) => (i % 2 ? bot('reply ' + i, { id: 'b' + i }) : user('question ' + i, { id: 'u' + i })));
  const out = cleanMessages(many);
  assert.equal(out.length, MAX_MESSAGES);
  assert.equal(out[out.length - 1].id, 'b119');

  const heavy = Array.from({ length: 40 }, (_, i) =>
    i % 2 ? bot('z'.repeat(4000), { id: 'b' + i, products: Array.from({ length: 24 }, () => card({ title: 'T'.repeat(200) })) }) : user('q', { id: 'u' + i })
  );
  const fit = cleanMessages(heavy);
  assert.ok(JSON.stringify(fit).length <= MAX_CHAT_BYTES);
  assert.equal(fit[fit.length - 1].id, 'b39');
});

check('message ids are unique', () => {
  const out = cleanMessages([user('a', { id: 'same' }), bot('b', { id: 'same' }), user('c', { id: '<script>' })]);
  assert.equal(new Set(out.map((m) => m.id)).size, 3);
  assert.ok(out.every((m) => /^[A-Za-z0-9_-]+$/.test(m.id)));
});

check('titles: the first question, cut at a word', () => {
  assert.equal(chatTitle(cleanMessages([user('Office outfit'), bot('ok')])), 'Office outfit');
  const long = chatTitle(cleanMessages([user('I need a dress for a summer wedding on the beach, something light and not too formal please'), bot('ok')]));
  assert.ok(long.length <= 61, long);
  assert.ok(long.endsWith('…'));
  assert.ok(!/\s…$/.test(long));
  assert.equal(chatTitle(cleanMessages([user('', { image: { name: 'a.jpg' } }), bot('ok')])), 'Photo search');
  assert.equal(chatTitle(cleanMessages([{ id: 't', role: 'tool', tool: 'size', done: true, summary: 'M' }])), 'Find my size');
});

check('the list counts what was said', () => {
  const out = cleanMessages([user('a'), bot('b'), { id: 's', role: 'system', text: 'note' }, { id: 't', role: 'tool', tool: 'order', done: true }]);
  assert.equal(countMessages(out), 2);
});

check('cards: a card needs a title and a shop link', () => {
  assert.equal(cleanCard({ title: 'x' }), null);
  assert.equal(cleanCard({ url: '/products/x' }), null);
  assert.equal(cleanCard(card({ available: false })).available, false);
});

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.error('  ✗ ' + f);
process.exit(failures.length ? 1 : 0);
