import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Catalog } from '../types';
import { tablesToCatalog, type Tables } from './tables';
import { isDatabaseConfigured, must, supabase } from './supabase';

/**
 * The read side of the store. The whole catalogue is small (a fashion shop has
 * hundreds of products, not millions), so it is loaded as one snapshot and
 * cached for CATALOG_TTL seconds; every page queries that snapshot in memory
 * (lib/data/queries.ts). Writes — carts, orders, customers — live in store.ts.
 *
 *   SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY set → read from Supabase
 *   otherwise                                     → data/seed/tables.json, or
 *                                     data/seed/tables.<CATALOG_SEED>.json
 *                                     (CATALOG_SEED=moda: the MODA test catalogue)
 */
const TTL_MS = (Number(process.env.CATALOG_TTL) || 60) * 1000;

let cached: { at: number; catalog: Promise<Catalog> } | null = null;

export function getCatalog(): Promise<Catalog> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.catalog;
  const catalog = loadTables().then(tablesToCatalog);
  cached = { at: Date.now(), catalog };
  // A failed load must not be cached for the whole TTL.
  catalog.catch(() => {
    if (cached?.catalog === catalog) cached = null;
  });
  return catalog;
}

/** Drop the snapshot, e.g. after checkout changed stock. */
export function invalidateCatalog() {
  cached = null;
}

async function loadTables(): Promise<Tables> {
  return isDatabaseConfigured() ? loadFromSupabase() : loadFromSeed();
}

async function loadFromSeed(): Promise<Tables> {
  const seed = process.env.CATALOG_SEED?.trim();
  const file = path.join(process.cwd(), seed ? `data/seed/tables.${seed}.json` : 'data/seed/tables.json');
  const tables = JSON.parse(await fs.readFile(file, 'utf8')) as Tables;
  // Stock sold in no-database mode is tracked in the local store file.
  const { localInventoryAdjustments } = await import('./local-store');
  const adjustments = await localInventoryAdjustments();
  for (const v of tables.variants) {
    if (adjustments[v.id]) v.inventory_quantity -= adjustments[v.id];
  }
  return tables;
}

/** Every row of a table — PostgREST caps a single select at 1000 rows. */
async function all<T>(table: string, filter?: (q: any) => any, orderBy: string[] = ['id']): Promise<T[]> {
  const db = supabase()!;
  const PAGE = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    // A stable order, or pages could overlap or skip rows.
    let q = db.from(table).select('*');
    for (const col of orderBy) q = q.order(col);
    if (filter) q = filter(q);
    const page = must<T[]>(await q.range(from, from + PAGE - 1), table);
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

async function loadFromSupabase(): Promise<Tables> {
  const published = (q: any) => q.eq('published', true);
  const [store_settings, products, product_images, variants, collections, collection_products, menus, menu_links, pages, blogs, articles, comments] =
    await Promise.all([
      all<Tables['store_settings'][number]>('store_settings', undefined, ['key']),
      all<Tables['products'][number]>('products', published),
      all<Tables['product_images'][number]>('product_images'),
      all<Tables['variants'][number]>('variants'),
      all<Tables['collections'][number]>('collections', published),
      all<Tables['collection_products'][number]>('collection_products', undefined, ['collection_id', 'product_id']),
      all<Tables['menus'][number]>('menus', undefined, ['handle']),
      all<Tables['menu_links'][number]>('menu_links'),
      all<Tables['pages'][number]>('pages', published),
      all<Tables['blogs'][number]>('blogs'),
      all<Tables['articles'][number]>('articles', published),
      all<{ article_id: number }>('article_comments', (q) => q.eq('status', 'published')),
    ]);
  const comment_counts: Record<number, number> = {};
  for (const c of comments) comment_counts[c.article_id] = (comment_counts[c.article_id] ?? 0) + 1;
  return { store_settings, products, product_images, variants, collections, collection_products, menus, menu_links, pages, blogs, articles, comment_counts };
}
