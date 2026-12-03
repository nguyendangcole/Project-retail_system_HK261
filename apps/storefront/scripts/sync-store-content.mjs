#!/usr/bin/env node
/**
 * Pushes the store content from data/seed/tables.json to Supabase without
 * touching the catalogue: the pages, the content menus and their links, the
 * shop details and the theme settings that hold store information.
 *
 *   npm run seed:supabase:content -- --dry-run    show what would change
 *   npm run seed:supabase:content                 write it
 *
 * Why not `npm run seed:supabase`: that upserts the whole seed, catalogue
 * included, and only adds menu links (a menu that got shorter or longer keeps
 * stale rows). This script leaves products, images, variants, collections and
 * the catalogue's own menus (main-menu, categories) exactly as they are, and
 * merges only STORE_INFO_KEYS into the database's theme settings, so
 * catalogue-specific settings (homepage banners, category tiles) survive.
 *
 * Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local, as
 * scripts/seed-supabase.mjs does.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

for (const file of ['.env.local', '.env']) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (in .env.local) first.');
  process.exit(1);
}

/** Menus each catalogue seed builds for itself (scripts/build-*-seed.mjs); never touched here. */
const CATALOGUE_MENUS = new Set(['main-menu', 'categories']);

/** Theme settings that carry store information rather than catalogue wiring. */
const STORE_INFO_KEYS = [
  'announcement_text_1',
  'announcement_text_2',
  'usp1_title', 'usp1_text', 'usp2_title', 'usp2_text', 'usp3_title', 'usp3_text', 'usp4_title', 'usp4_text',
  'pdp_shipping_text',
  'contact_intro',
  'footer_about_text', 'footer_address', 'footer_hotline', 'footer_email',
  'footer_title_policy', 'footer_title_quick', 'footer_menu_policy', 'footer_menu_quick',
];

const dryRun = process.argv.includes('--dry-run');
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const tables = JSON.parse(fs.readFileSync(path.join(root, 'data/seed/tables.json'), 'utf8'));
const must = (res, what) => {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
};

async function run() {
  const menus = tables.menus.filter((m) => !CATALOGUE_MENUS.has(m.handle));
  const handles = menus.map((m) => m.handle);
  const links = tables.menu_links.filter((l) => handles.includes(l.menu_handle));
  const shop = tables.store_settings.find((s) => s.key === 'shop');
  const seedTheme = tables.store_settings.find((s) => s.key === 'theme').value;

  const current = must(await db.from('store_settings').select('key, value').eq('key', 'theme').maybeSingle(), 'read theme');
  const theme = { ...(current?.value ?? {}) };
  const themeChanges = STORE_INFO_KEYS.filter((k) => k in seedTheme && JSON.stringify(theme[k]) !== JSON.stringify(seedTheme[k]));
  for (const k of themeChanges) theme[k] = seedTheme[k];

  const livePages = must(await db.from('pages').select('id, handle'), 'read pages');
  const liveLinks = must(await db.from('menu_links').select('id').in('menu_handle', handles), 'read menu links');
  const newPages = tables.pages.filter((p) => !livePages.some((l) => l.id === p.id));
  const clash = tables.pages.find((p) => livePages.some((l) => l.handle === p.handle && l.id !== p.id));
  if (clash) throw new Error(`page "${clash.handle}" already exists in the database under another id; resolve that first`);

  console.log(`pages: ${tables.pages.length} upserted (${newPages.length} new: ${newPages.map((p) => p.handle).join(', ') || 'none'})`);
  console.log(`menus: ${handles.join(', ')} — ${liveLinks.length} links replaced by ${links.length}`);
  console.log(`shop details: ${JSON.stringify({ email: shop.value.email, phone: shop.value.phone })}`);
  console.log(`theme settings: ${themeChanges.length ? themeChanges.join(', ') : 'no change'}`);
  if (dryRun) {
    console.log('dry run: nothing written.');
    return;
  }

  must(await db.from('pages').upsert(tables.pages, { onConflict: 'id' }), 'pages');
  must(await db.from('menus').upsert(menus, { onConflict: 'handle' }), 'menus');
  must(await db.from('menu_links').delete().in('menu_handle', handles), 'clear menu links');
  must(await db.from('menu_links').insert(links), 'menu links');
  must(await db.from('store_settings').upsert([shop, { key: 'theme', value: theme }], { onConflict: 'key' }), 'store settings');
  must(await db.rpc('sync_id_sequences'), 'sync_id_sequences');
  console.log('done.');
}

run().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
