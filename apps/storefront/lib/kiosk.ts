import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import QRCode from 'qrcode';
import type { NextRequest } from 'next/server';
import type { Catalog, Image, Product, Variant } from './types';
import type { AssistantCard, AssistantReply } from './assistant';
import { getCatalog } from './data/catalog';
import { imgUrl, money } from './liquid';
import { swatchColor } from './swatch-color';
import { sizeOptionIndex } from './size-guide';
import { KIOSK_STRINGS, type KioskLang } from './kiosk-i18n';
import { allTags, assignTags, type RfidStatus } from './rfid-tags';

/**
 * The in-store RFID self-scan kiosk (spec: docs/architecture/rfid_self_scan_kiosk.md).
 *
 * Tags → products, from two registries:
 *
 *   real  pieces registered on /kiosk/reader (lib/rfid-tags.ts: the
 *         `rfid_tags` table or .data/rfid-tags.json)
 *   demo  built from the catalogue for the simulator: one EPC per piece in
 *         stock (status in_store) plus one already-sold piece, SGTIN-96 shaped:
 *           3034 · variant id (12 hex) · serial (8 hex)   serial 0 = the sold piece
 *         Off with KIOSK_DEMO_TAGS=0.
 *
 * A real registration wins over a demo EPC. "Sizes in this store" count the
 * real in_store tags as soon as at least one tag is registered (KIOSK_STOCK=tags
 * or =catalog forces one); before that they are the catalogue's
 * inventory_quantity, so the simulator still shows a full shop.
 */

/** What the kiosk shows for a piece: on sale here, or already sold (spec § 5.2). */
export type TagStatus = 'in_store' | 'sold';

interface Tag {
  epc: string;
  status: TagStatus;
  product: Product;
  variant: Variant;
  /** Registered on /kiosk/reader, not a demo EPC. */
  real: boolean;
}

const MAX_PIECES = 20;
/** Any Gen2 EPC: 32 to 256 bits, in 16-bit words (8–64 hex characters). EPC-96 is 24. */
export const EPC = /^(?:[0-9A-F]{4}){2,16}$/;

export function demoEpc(variantId: number, serial: number): string {
  return '3034' + variantId.toString(16).toUpperCase().padStart(12, '0') + serial.toString(16).toUpperCase().padStart(8, '0');
}

const demoRegistries = new WeakMap<Catalog, Map<string, Tag>>();

function demoRegistry(catalog: Catalog): Map<string, Tag> {
  let tags = demoRegistries.get(catalog);
  if (tags) return tags;
  tags = new Map();
  for (const product of catalog.products) {
    for (const variant of product.variants) {
      const pieces = Math.min(Math.max(variant.inventory_quantity, 0), MAX_PIECES);
      for (let serial = 1; serial <= pieces; serial++) {
        const epc = demoEpc(variant.id, serial);
        tags.set(epc, { epc, status: 'in_store', product, variant, real: false });
      }
      const sold = demoEpc(variant.id, 0);
      tags.set(sold, { epc: sold, status: 'sold', product, variant, real: false });
    }
  }
  demoRegistries.set(catalog, tags);
  return tags;
}

const demoTagsOn = () => process.env.KIOSK_DEMO_TAGS !== '0';

/** Registry status → what the kiosk does with the piece. Void tags (test tags, hanger tags) are ignored (§ 4.3). */
function kioskStatus(s: RfidStatus): TagStatus | null {
  if (s === 'void') return null;
  return s === 'sold' ? 'sold' : 'in_store';
}

function variantIndex(catalog: Catalog): Map<number, { product: Product; variant: Variant }> {
  const out = new Map<number, { product: Product; variant: Variant }>();
  for (const product of catalog.products) for (const variant of product.variants) out.set(variant.id, { product, variant });
  return out;
}

export interface TagIndex {
  /** EPC → piece, real registrations over demo EPCs. */
  byEpc: Map<string, Tag>;
  /** variant id → pieces on the shop floor. */
  counts: Map<number, number>;
  stock: 'tags' | 'catalog';
  /** Registered tags whose variant is no longer in the catalogue. */
  orphans: number;
  real: number;
}

export async function tagIndex(catalog: Catalog): Promise<TagIndex> {
  await importLegacyTags(catalog);
  const variants = variantIndex(catalog);
  const rows = await allTags();
  const byEpc = new Map(demoTagsOn() ? demoRegistry(catalog) : []);
  const realCounts = new Map<number, number>();
  let orphans = 0;
  for (const row of rows) {
    const hit = variants.get(row.variant_id);
    if (!hit) {
      orphans++;
      continue;
    }
    if (row.status === 'in_store') realCounts.set(row.variant_id, (realCounts.get(row.variant_id) ?? 0) + 1);
    const status = kioskStatus(row.status);
    if (status) byEpc.set(row.epc, { epc: row.epc, status, product: hit.product, variant: hit.variant, real: true });
    else byEpc.delete(row.epc);
  }
  const forced = process.env.KIOSK_STOCK?.trim();
  const stock: 'tags' | 'catalog' = forced === 'tags' || forced === 'catalog' ? forced : rows.length > orphans ? 'tags' : 'catalog';
  const counts =
    stock === 'tags'
      ? realCounts
      : new Map([...variants.values()].map(({ variant }) => [variant.id, Math.max(variant.inventory_quantity, 0)] as [number, number]));
  return { byEpc, counts, stock, orphans, real: rows.length };
}

function findSku(catalog: Catalog, sku: string): { product: Product; variant: Variant } | null {
  for (const product of catalog.products) {
    for (const variant of product.variants) if (variant.sku === sku) return { product, variant };
  }
  return null;
}

/** "Assign this tag" on the kiosk's unknown-tag screen: registers the piece to the variant with this SKU; false when no variant has it. */
export async function assignTag(epc: string, sku: string): Promise<boolean> {
  const hit = findSku(await getCatalog(), sku);
  if (!hit) return false;
  await assignTags([epc], hit.variant.id);
  return true;
}

/*
 * Before the registry, tags assigned from the kiosk were kept in
 * .data/rfid_tags.json as { "<EPC>": "<variant SKU>" }. The first time tags are
 * read, those not registered yet are registered (in_store) and the file is
 * renamed to rfid_tags.imported.json.
 */
const LEGACY_TAG_FILE = path.join(process.cwd(), '.data/rfid_tags.json');
let legacyImport: Promise<void> | null = null;

function importLegacyTags(catalog: Catalog): Promise<void> {
  legacyImport ??= (async () => {
    let data: unknown;
    try {
      data = JSON.parse(await fs.readFile(LEGACY_TAG_FILE, 'utf8'));
    } catch {
      return; // no file
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    const registered = new Set((await allTags()).map((t) => t.epc));
    const byVariant = new Map<number, string[]>();
    for (const [raw, sku] of Object.entries(data as Record<string, unknown>)) {
      const epc = raw.trim().toUpperCase();
      const hit = typeof sku === 'string' && EPC.test(epc) && !registered.has(epc) ? findSku(catalog, sku) : null;
      if (hit) byVariant.set(hit.variant.id, [...(byVariant.get(hit.variant.id) ?? []), epc]);
    }
    for (const [variantId, epcs] of byVariant) await assignTags(epcs, variantId);
    await fs.rename(LEGACY_TAG_FILE, LEGACY_TAG_FILE.replace(/\.json$/, '.imported.json'));
    console.info(`[rfid] registered ${[...byVariant.values()].flat().length} tag(s) from .data/rfid_tags.json`);
  })().catch((err) => console.warn('[rfid] could not import .data/rfid_tags.json:', err));
  return legacyImport;
}

/* ------------------------------------------------------------------ */
/* Access                                                              */
/* ------------------------------------------------------------------ */

/** The kiosk is on in development, and in production only with KIOSK_ENABLED=1. */
export function kioskEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.KIOSK_ENABLED === '1';
}

/** The scan simulator (spec § 4.2, mode `sim`): on unless KIOSK_SIMULATOR=0. */
export function simulatorEnabled(): boolean {
  return process.env.KIOSK_SIMULATOR !== '0';
}

/**
 * With KIOSK_TOKEN set, every kiosk call needs `Authorization: Kiosk <token>` (spec § 6.1).
 * `queryToken`: also accept `?token=` (EventSource cannot send headers).
 */
export function kioskAuthorized(req: NextRequest, queryToken = false): boolean {
  const token = process.env.KIOSK_TOKEN?.trim();
  if (!token) return true;
  const header = req.headers.get('authorization')?.replace(/^Kiosk\s+/i, '').trim() ?? '';
  const sent = header || (queryToken ? req.nextUrl.searchParams.get('token')?.trim() ?? '' : '');
  const a = Buffer.from(sent);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Changing tags (register, status, remove) and feeding reads to other screens:
 * open in development; in production only with a KIOSK_TOKEN (and that token).
 */
export function kioskAdminAllowed(req: NextRequest): boolean {
  if (!kioskAuthorized(req)) return false;
  return process.env.NODE_ENV !== 'production' || !!process.env.KIOSK_TOKEN?.trim();
}

/* ------------------------------------------------------------------ */
/* Product facts                                                       */
/* ------------------------------------------------------------------ */

function colourIndex(p: Pick<Product, 'options'>): number {
  return p.options.findIndex((o) => /colou?r|màu|mau/i.test(o));
}

export function colourOf(p: Product, v: Variant | null = null): string | null {
  const i = colourIndex(p);
  if (i < 0) return null;
  return (v ?? p.variants[0])?.options[i] ?? null;
}

function sizeOf(p: Product, v: Variant): string | null {
  const i = sizeOptionIndex(p);
  return i < 0 ? null : (v.options[i] ?? null);
}

/** The style without its colour: "Off White Dot A-line Dress" → "dot a-line dress". */
function styleKey(p: Product): string {
  const colour = colourOf(p)?.toLowerCase() ?? '';
  const title = p.title.toLowerCase();
  return `${p.type.toLowerCase()}|${colour && title.startsWith(colour) ? title.slice(colour.length).trim() : title}`;
}

/**
 * The product's own colours, in catalogue order. A catalogue may keep every
 * colour as variants of one product (YODY: Grey / Light Blue / Dark Blue × S–XL)
 * or make each colour its own product (siblingsOf).
 */
function coloursOf(p: Product): string[] {
  const i = colourIndex(p);
  if (i < 0) return [];
  return [...new Set(p.variants.map((v) => v.options[i]).filter((c): c is string => !!c))];
}

export interface SizeStock {
  variant_id: number;
  sku: string | null;
  size: string;
  colour: string | null;
  count: number;
}

/**
 * Pieces of each size on the shop floor (`counts` from tagIndex), in the
 * product's size order; with `colour`, only that colour's sizes.
 */
export function stockHere(p: Product, counts: Map<number, number>, colour: string | null = null): SizeStock[] {
  const i = colourIndex(p);
  return p.variants
    .filter((v) => !colour || i < 0 || v.options[i] === colour)
    .map((v) => ({ variant_id: v.id, sku: v.sku, size: sizeOf(p, v) ?? v.title, colour: colourOf(p, v), count: counts.get(v.id) ?? 0 }));
}

/**
 * The photos of one colour, its variants' photo first. The YODY seed labels
 * each photo with its colour ("<title> – <colour>", scripts/build-yody-seed.mjs),
 * and a photo the dataset files under several colours with none, so it is no
 * colour's. Not by file name: AKN7029_XLO_01.webp (Light Blue) is a copy of the
 * black DEN_01. Products in one colour, or with no labelled photo of this one,
 * keep all their photos, the variants' photo first.
 */
function photosOf(p: Product, colour: string | null): Image[] {
  const i = colourIndex(p);
  if (i < 0 || !colour || coloursOf(p).length < 2) return p.images;
  const variant = p.variants.find((v) => v.options[i] === colour && (v.featured_image || v.image));
  const lead = variant?.featured_image ?? variant?.image ?? null;
  const own = p.images.filter((im) => im.alt?.endsWith(` – ${colour}`));
  const list = own.length ? own : p.images;
  return lead && (!own.length || own.some((im) => im.src === lead.src)) ? [lead, ...list.filter((im) => im.src !== lead.src)] : list;
}

export interface KioskCard {
  handle: string;
  title: string;
  type: string;
  image: string | null;
  price: string;
  compare_at_price: string | null;
  available: boolean;
  colour: string | null;
  swatch: string | null;
}

function kioskCard(p: Product, fmt: string): KioskCard {
  const colour = colourOf(p);
  return {
    handle: p.handle,
    title: p.title,
    type: p.type,
    image: p.featured_image ? imgUrl(p.featured_image, 'large') : null,
    price: money(p.price, fmt),
    compare_at_price: p.compare_at_price > p.price ? money(p.compare_at_price, fmt) : null,
    available: p.available,
    colour,
    swatch: colour ? swatchColor(colour) : null,
  };
}

/** The same style in other colours. */
export function siblingsOf(p: Product, catalog: Catalog): Product[] {
  const key = styleKey(p);
  const own = colourOf(p)?.toLowerCase();
  const seen = new Set(own ? [own] : []);
  const out: Product[] = [];
  for (const q of catalog.products) {
    if (q.id === p.id || styleKey(q) !== key) continue;
    const c = colourOf(q)?.toLowerCase() ?? q.handle;
    if (seen.has(c)) continue;
    seen.add(c);
    out.push(q);
  }
  return out.slice(0, 6);
}

/** What to wear it with: a garment type → the types that complete the outfit. */
const PAIRS: Record<string, string[]> = {
  dress: ['jacket'],
  skirt: ['top', 'jacket'],
  top: ['skirt', 'leggings/tights', 'jacket'],
  jacket: ['dress', 'top', 'skirt'],
  'leggings/tights': ['top', 'jacket', 'dress'],
};
/** Garment types in the kiosk's language, for replies. */
const TYPE_NAMES: Record<string, Record<KioskLang, string>> = {
  dress: { vi: 'váy đầm', en: 'a dress' },
  skirt: { vi: 'chân váy', en: 'a skirt' },
  top: { vi: 'áo', en: 'a top' },
  jacket: { vi: 'áo khoác', en: 'a jacket' },
  'leggings/tights': { vi: 'quần legging', en: 'leggings' },
};
const typeName = (type: string, lang: KioskLang) => TYPE_NAMES[type.toLowerCase()]?.[lang] ?? type.toLowerCase();
const typeLabel = (type: string, lang: KioskLang) => {
  const name = TYPE_NAMES[type.toLowerCase()]?.[lang]?.replace(/^an? /, '');
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : type;
};

const NEUTRAL = /\b(black|white|off white|beige|light beige|grey|light grey|navy|cream|đen|trắng|be|xám|kem)\b/i;

export function pairsFor(p: Product, catalog: Catalog, limit = 4): Product[] {
  const types = PAIRS[p.type.toLowerCase()] ?? [];
  const pool = catalog.products.filter((q) => q.id !== p.id && q.available && (types.length ? types.includes(q.type.toLowerCase()) : q.type !== p.type));
  // A patterned or bold piece goes with neutrals; a neutral one with anything. Mix the types, stable per product.
  const boldOwn = !NEUTRAL.test(colourOf(p) ?? '');
  const score = (q: Product) =>
    (types.indexOf(q.type.toLowerCase()) >= 0 ? 10 - types.indexOf(q.type.toLowerCase()) * 2 : 0) +
    (boldOwn && NEUTRAL.test(colourOf(q) ?? '') ? 4 : 0) +
    (((q.id * 31 + p.id) % 7) / 7);
  const ranked = pool.sort((a, b) => score(b) - score(a));
  const out: Product[] = [];
  const perType = new Map<string, number>();
  for (const q of ranked) {
    const t = q.type.toLowerCase();
    if ((perType.get(t) ?? 0) >= Math.ceil(limit / Math.max(types.length, 1))) continue;
    perType.set(t, (perType.get(t) ?? 0) + 1);
    out.push(q);
    if (out.length === limit) break;
  }
  return out;
}

const DETAIL_LABELS: Record<string, Record<KioskLang, string>> = {
  material: { vi: 'Chất liệu', en: 'Fabric' },
  pattern: { vi: 'Họa tiết', en: 'Pattern' },
  fit: { vi: 'Dáng', en: 'Fit' },
  length: { vi: 'Độ dài', en: 'Length' },
  sleeves: { vi: 'Tay áo', en: 'Sleeves' },
  neckline: { vi: 'Cổ áo', en: 'Neckline' },
  season: { vi: 'Mùa', en: 'Season' },
};

/** "Material: Chiffon" lines from the description's list. */
export function detailsOf(p: Product, lang: KioskLang): { key: string; label: string; value: string }[] {
  const out: { key: string; label: string; value: string }[] = [];
  for (const m of p.description.matchAll(/<li>\s*([^<:]+):\s*([^<]+)<\/li>/gi)) {
    const key = m[1].trim().toLowerCase();
    if (key === 'product code') continue;
    out.push({ key, label: DETAIL_LABELS[key]?.[lang] ?? m[1].trim(), value: m[2].trim() });
  }
  return out;
}

/** Care advice by fabric. The label sewn into the garment has the final word. */
const CARE: [RegExp, Record<KioskLang, string>][] = [
  [/silk|lụa/i, { vi: 'Giặt tay nước lạnh hoặc giặt khô, không vắt mạnh, phơi trong bóng râm.', en: 'Hand wash cold or dry clean; don’t wring; dry in the shade.' }],
  [/chiffon|tulle|voan/i, { vi: 'Giặt tay nước lạnh, cho vào túi giặt nếu giặt máy, ủi nhiệt thấp.', en: 'Hand wash cold (or use a laundry bag in the machine); iron on low.' }],
  [/velvet|nhung/i, { vi: 'Giặt khô hoặc giặt tay nhẹ, không ủi trực tiếp lên mặt nhung.', en: 'Dry clean or gentle hand wash; never iron the pile directly.' }],
  [/lace|ren/i, { vi: 'Giặt tay nhẹ, lộn trái, phơi phẳng để giữ form.', en: 'Gentle hand wash inside out; dry flat to keep the shape.' }],
  [/knit|len/i, { vi: 'Giặt tay hoặc chế độ len, phơi phẳng để không giãn.', en: 'Hand or wool-cycle wash; dry flat so it doesn’t stretch.' }],
  [/faux leather|leather|\bda\b/i, { vi: 'Lau bằng khăn ẩm, không giặt máy, tránh nhiệt cao.', en: 'Wipe with a damp cloth; don’t machine wash; keep away from heat.' }],
  [/cotton|melange|woven|linen/i, { vi: 'Giặt máy 30°C, lộn trái, ủi nhiệt vừa.', en: 'Machine wash at 30°C inside out; iron on medium.' }],
];

export function careFor(p: Product, lang: KioskLang): string | null {
  const material = detailsOf(p, 'en').find((d) => d.key === 'material')?.value ?? p.title;
  for (const [re, text] of CARE) if (re.test(material)) return text[lang];
  return null;
}

/* ------------------------------------------------------------------ */
/* What the kiosk screen shows                                         */
/* ------------------------------------------------------------------ */

export interface KioskProduct {
  handle: string;
  title: string;
  vendor: string;
  type: string;
  /** The garment type in the kiosk's language ("Váy đầm"). */
  type_label: string;
  url: string;
  images: string[];
  price: string;
  compare_at_price: string | null;
  /** The colour on screen: the piece on the tray's, the one tapped, or the first. */
  colour: string | null;
  swatch: string | null;
  /** The product's own colours when it has several (coloursOf); empty otherwise. */
  colours: { name: string; swatch: string | null }[];
  /** The sizes of `colour`. */
  sizes: SizeStock[];
  online: boolean;
  summary: string;
  details: { key: string; label: string; value: string }[];
  care: string | null;
  siblings: KioskCard[];
  pairs: KioskCard[];
  qr: { url: string; svg: string };
}

export interface ScannedItem {
  epc: string;
  status: TagStatus;
  /** The piece on the tray. */
  held: { variant_id: number; sku: string | null; size: string | null; colour: string | null };
  product: KioskProduct;
}

async function qr(url: string): Promise<string> {
  return QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#FFFFFF' } });
}

export async function kioskProduct(
  p: Product,
  catalog: Catalog,
  lang: KioskLang,
  origin: string,
  variantId: number | null = null,
  counts?: Map<number, number>,
  colourName: string | null = null,
): Promise<KioskProduct> {
  const fmt = catalog.shop.money_format;
  counts ??= (await tagIndex(catalog)).counts;
  const own = coloursOf(p);
  const held = variantId ? p.variants.find((v) => v.id === variantId) ?? null : null;
  const asked = colourName ? own.find((c) => c.toLowerCase() === colourName.trim().toLowerCase()) ?? null : null;
  const colour = (held && colourOf(p, held)) ?? asked ?? colourOf(p);
  const link = `${origin}${p.url}?${variantId ? `variant=${variantId}&` : ''}utm_source=kiosk`;
  return {
    handle: p.handle,
    title: p.title,
    vendor: p.vendor,
    type: p.type,
    type_label: typeLabel(p.type, lang),
    url: p.url,
    images: photosOf(p, colour).slice(0, 4).map((i) => imgUrl(i, '1024x1024')),
    price: money(p.price, fmt),
    compare_at_price: p.compare_at_price > p.price ? money(p.compare_at_price, fmt) : null,
    colour,
    swatch: colour ? swatchColor(colour) : null,
    colours: own.length > 1 ? own.map((c) => ({ name: c, swatch: swatchColor(c) })) : [],
    sizes: stockHere(p, counts, colour),
    online: p.available,
    summary: p.summary,
    details: detailsOf(p, lang),
    care: careFor(p, lang),
    // With its colours in the product, products of the same title are other styles, not colours.
    siblings: own.length > 1 ? [] : siblingsOf(p, catalog).map((q) => kioskCard(q, fmt)),
    pairs: pairsFor(p, catalog).map((q) => kioskCard(q, fmt)),
    qr: { url: link, svg: await qr(link) },
  };
}

/** Upper-case hex EPCs, deduplicated, at most `max`. */
export function cleanEpcs(list: unknown, max = 20): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const item of list) {
    const raw = typeof item === 'string' ? item : item && typeof item === 'object' ? (item as { epc?: unknown }).epc : null;
    const epc = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (EPC.test(epc)) out.add(epc);
    if (out.size >= max) break;
  }
  return [...out];
}

/** POST /api/kiosk/scan: EPCs on the tray → products. Sold tags show the product, never the sale. */
export async function lookupTags(epcs: string[], lang: KioskLang, origin: string): Promise<{ items: ScannedItem[]; unknown: string[] }> {
  const catalog = await getCatalog();
  const index = await tagIndex(catalog);
  const items: ScannedItem[] = [];
  const unknown: string[] = [];
  for (const epc of epcs) {
    const tag = index.byEpc.get(epc);
    if (!tag) {
      unknown.push(epc);
      continue;
    }
    items.push({
      epc,
      status: tag.status,
      held: { variant_id: tag.variant.id, sku: tag.variant.sku, size: sizeOf(tag.product, tag.variant), colour: colourOf(tag.product, tag.variant) },
      product: await kioskProduct(tag.product, catalog, lang, origin, tag.variant.id, index.counts),
    });
  }
  return { items, unknown };
}

/* ------------------------------------------------------------------ */
/* The reader page (/kiosk/reader): what a tag is, and registering it  */
/* ------------------------------------------------------------------ */

export interface TagInfo {
  epc: string;
  /** real: registered on /kiosk/reader · demo: a simulator EPC · none: unknown */
  source: 'real' | 'demo' | 'none';
  status: RfidStatus | null;
  variant: { id: number; sku: string | null; size: string | null; colour: string | null } | null;
  product: { handle: string; title: string; image: string | null } | null;
  updated_at: string | null;
}

/** For each EPC: registered piece, demo EPC or unknown. `epcs` empty → every registered tag. */
export async function describeTags(epcs: string[]): Promise<{ tags: TagInfo[]; stock: 'tags' | 'catalog'; registered: number; orphans: number }> {
  const catalog = await getCatalog();
  const variants = variantIndex(catalog);
  const index = await tagIndex(catalog);
  const rows = await allTags();
  const real = new Map(rows.map((r) => [r.epc, r]));
  const demo = demoTagsOn() ? demoRegistry(catalog) : new Map<string, Tag>();
  const piece = (product: Product, variant: Variant) => ({
    variant: { id: variant.id, sku: variant.sku, size: sizeOf(product, variant), colour: colourOf(product, variant) },
    product: { handle: product.handle, title: product.title, image: product.featured_image ? imgUrl(product.featured_image, 'small') : null },
  });
  const list = epcs.length ? epcs : rows.map((r) => r.epc);
  const tags = list.map((epc): TagInfo => {
    const row = real.get(epc);
    if (row) {
      const hit = variants.get(row.variant_id);
      return { epc, source: 'real', status: row.status, updated_at: row.updated_at, ...(hit ? piece(hit.product, hit.variant) : { variant: null, product: null }) };
    }
    const d = demo.get(epc);
    if (d) return { epc, source: 'demo', status: d.status, updated_at: null, ...piece(d.product, d.variant) };
    return { epc, source: 'none', status: null, variant: null, product: null, updated_at: null };
  });
  return { tags, stock: index.stock, registered: rows.length, orphans: index.orphans };
}

/** Every product with its variants, for picking what a tag is (and the shop-floor counts). */
export async function assignCatalogue() {
  const catalog = await getCatalog();
  const { counts } = await tagIndex(catalog);
  return catalog.products.map((p) => ({
    handle: p.handle,
    title: p.title,
    sku: p.variants[0]?.sku?.replace(/-[^-]+$/, '') ?? '',
    image: p.featured_image ? imgUrl(p.featured_image, 'small') : null,
    colour: colourOf(p),
    variants: p.variants.map((v) => ({ id: v.id, sku: v.sku, size: sizeOf(p, v) ?? v.title, here: counts.get(v.id) ?? 0, online: v.inventory_quantity })),
  }));
}

/** The simulator's list (spec § 4.2): every product, one tag per size, plus a sold one. */
export async function simulatorCatalogue() {
  const catalog = await getCatalog();
  return catalog.products.map((p) => ({
    handle: p.handle,
    title: p.title,
    sku: p.variants[0]?.sku?.replace(/-[^-]+$/, '') ?? '',
    image: p.featured_image ? imgUrl(p.featured_image, 'small') : null,
    sizes: p.variants.map((v) => ({
      size: sizeOf(p, v) ?? v.title,
      sku: v.sku,
      epc: v.inventory_quantity > 0 ? demoEpc(v.id, 1) : null,
      sold: demoEpc(v.id, 0),
    })),
  }));
}

/* ------------------------------------------------------------------ */
/* The assistant on the kiosk (spec § 6.2)                             */
/* ------------------------------------------------------------------ */

/** What the kiosk sends with each chat message. */
export interface KioskChat {
  /** Handles of the products on the tray. */
  scanned: string[];
  /** The product on screen (scanned, or tapped in "Wear it with"). */
  viewing: string | null;
  lang: KioskLang;
}

export function parseKioskChat(value: unknown): KioskChat | null {
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const handle = (h: unknown) => (typeof h === 'string' && /^[a-z0-9-]{1,200}$/.test(h) ? h : null);
  const scanned = Array.isArray(o.scanned) ? o.scanned.map(handle).filter((h): h is string => !!h).slice(0, 4) : [];
  return { scanned, viewing: handle(o.viewing), lang: o.lang === 'en' ? 'en' : 'vi' };
}

const RE = {
  rfid: /rfid|cắt thẻ|cắt tem|cắt mác|tháo thẻ|\bcut\b.*\btag|\btag\b.*\bcut|removed? the tag/,
  policy: /đổi trả|đổi hàng|trả hàng|trả lại|đổi size|hoàn tiền|bảo hành|\breturns?\b|\bexchange|\brefund|warranty/,
  sizeAdvice: /mặc size|size nào (thì )?vừa|vừa size|size của (tôi|mình|em)|tôi mặc size|mình mặc size|(which|what) size|my size|size am i|fit me|chọn size/,
  stock: /còn size|size nào còn|còn hàng|còn không|còn bao nhiêu|hết hàng|hết size|in stock|available|sizes? (are )?left|any left|sold out|have (it|this|one) in/,
  colours: /màu khác|màu nào|có màu|những màu|màu (đen|trắng|đỏ|xanh|be|xám|hồng|nâu|vàng|tím)|other colou?rs?|which colou?rs?|another colou?r|come in|colou?r options|\bin (black|white|red|blue|beige|grey|gray|pink|green|navy|brown|yellow|purple)\b/,
  pair: /phối|mặc với|mặc cùng|đi với|kết hợp|hợp với|go(es)? with|wear (it |this )?with|\bpair|\bmatch|style (it|this)|complete the (look|outfit)/,
  material: /chất liệu|vải|giặt|\bủi\b|bảo quản|material|fabric|made of|\bwash|\bcare\b|\biron/,
  price: /giá|bao nhiêu tiền|giảm giá|khuyến mãi|\bsale\b|price|how much|discount|cost/,
};
const PRONOUN = /\b(this|it|this one|these|that one)\b|cái này|món này|áo này|váy này|đầm này|quần này|chân váy này|mẫu này|bộ này/;

/** Policy for in-store purchases, from the store handbook (data/knowledge/so_tay_chinh_sach_moda_store.md § 2–3). */
const POLICY: Record<'returns' | 'rfid', Record<KioskLang, string>> = {
  returns: {
    vi: 'Mua tại cửa hàng: hàng nguyên giá được đổi hoặc trả trong 30 ngày; hàng giảm giá dưới 50% chỉ được đổi trong 14 ngày; hàng giảm từ 50% không áp dụng đổi trả (trừ lỗi nhà sản xuất, bảo hành 90 ngày). Sản phẩm cần chưa mặc, chưa giặt, còn nguyên tem mác và thẻ RFID, kèm hóa đơn hoặc số điện thoại thành viên.',
    en: 'Bought in store: full-price items can be exchanged or refunded within 30 days; items under 50% off can be exchanged within 14 days; items 50% off or more can’t be returned (except manufacturing faults, covered for 90 days). Items must be unworn and unwashed, with the label and RFID tag still on, plus the receipt or your member phone number.',
  },
  rfid: {
    vi: 'Sau khi cắt thẻ RFID, sản phẩm không còn được đổi trả vì đổi ý hay không vừa size — nhưng vẫn được bảo hành 90 ngày nếu có lỗi từ nhà sản xuất (chỉ cần hóa đơn hoặc số điện thoại thành viên). Bạn nên giữ thẻ tới khi chắc chắn giữ sản phẩm nhé.',
    en: 'Once the RFID tag is cut off, the item can no longer be returned for a change of mind or the wrong size — but manufacturing faults are still covered for 90 days (just bring the receipt or your member phone number). Keep the tag on until you’re sure you’re keeping it.',
  },
};

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));

/**
 * Answers the questions a shopper asks about the item in their hands, in the
 * kiosk's language: stock here, other colours, what to wear it with, fabric
 * and care, price, the size finder, and the in-store returns / RFID policy.
 * Anything else returns null and goes to the normal assistant.
 */
export async function kioskAnswer(text: string, chat: KioskChat, card: (p: Product) => AssistantCard): Promise<AssistantReply | null> {
  const catalog = await getCatalog();
  const lang = chat.lang;
  const s = KIOSK_STRINGS[lang];
  const handle = chat.viewing ?? chat.scanned[0] ?? null;
  const p = handle ? catalog.products.find((x) => x.handle === handle) ?? null : null;
  const followups = (skip: string) =>
    (['prompt.pair', 'prompt.stock', 'prompt.colours', 'prompt.material'] as const).filter((k) => k !== skip).slice(0, 3).map((k) => s[k]);
  const reply = (r: Partial<AssistantReply> & { reply: string }): AssistantReply => ({
    products: [],
    links: [],
    followups: [],
    source: 'store',
    turn: null,
    notice: null,
    tools: [],
    ...r,
  });
  const vi = lang === 'vi';

  if (RE.rfid.test(text)) return reply({ reply: POLICY.rfid[lang], followups: [s['prompt.returns']] });
  if (RE.policy.test(text)) return reply({ reply: POLICY.returns[lang], followups: p ? followups('') : [] });
  if (!p) return null;

  if (RE.sizeAdvice.test(text)) {
    return reply({
      reply: vi
        ? `Mình sẽ tính size ${p.title} theo bảng size của MODA — bạn chỉ cần nhập chiều cao và cân nặng.`
        : `I’ll work out your size in the ${p.title} from MODA’s size chart — just enter your height and weight.`,
      tools: ['size'],
      followups: [s['prompt.stock']],
    });
  }

  if (RE.colours.test(text)) {
    const own = coloursOf(p);
    if (own.length > 1) {
      return reply({
        reply: vi
          ? `${p.title} có các màu: ${own.join(', ')}. Chạm vào một màu trên màn hình để xem ảnh và size còn hàng.`
          : `The ${p.title} comes in: ${own.join(', ')}. Tap a colour on the screen to see its photos and the sizes in stock.`,
        followups: followups('prompt.colours'),
      });
    }
    const sib = siblingsOf(p, catalog);
    const colour = colourOf(p) ?? '';
    if (sib.length) {
      const names = sib.map((q) => colourOf(q)).filter(Boolean).join(', ');
      return reply({
        reply: vi ? `Kiểu này còn có màu: ${names}. Chạm vào một mẫu để xem size còn hàng.` : `This style also comes in: ${names}. Tap one to see the sizes in stock.`,
        products: sib.slice(0, 4).map(card),
        followups: followups('prompt.colours'),
      });
    }
    return reply({
      reply: vi ? `Kiểu này tại MODA chỉ có màu ${colour}. Bạn có thể thử hỏi "món này phối với gì?".` : `At MODA this style only comes in ${colour}. Try asking "what goes with this?".`,
      followups: followups('prompt.colours'),
    });
  }

  if (RE.stock.test(text)) {
    const sizes = stockHere(p, (await tagIndex(catalog)).counts);
    // Colours as variants: every size comes once per colour, so name the colour too.
    const multi = coloursOf(p).length > 1;
    const label = (x: SizeStock) => (multi && x.colour ? `${x.colour} ${x.size}` : x.size);
    const have = sizes.filter((x) => x.count > 0);
    const out = sizes.filter((x) => x.count === 0);
    const asked = text.match(/\b(xxs|xs|s|m|l|xl|xxl|xxxl)\b/i)?.[1]?.toUpperCase();
    const ofSize = asked ? sizes.filter((x) => x.size.toUpperCase() === asked) : [];
    const one = ofSize.length === 1 ? ofSize[0] : null;
    let r: string;
    if (one) {
      r = one.count > 0 ? fill(s['product.sizeOkHint'], { size: one.size, n: one.count }) : fill(s['product.sizeOutHint'], { size: one.size });
    } else if (ofSize.length) {
      const left = ofSize.filter((x) => x.count > 0);
      r = left.length
        ? vi
          ? `Size ${ofSize[0].size} còn: ${left.map((x) => `${x.colour} (${x.count})`).join(', ')}.`
          : `Size ${ofSize[0].size} in this store: ${left.map((x) => `${x.colour} (${x.count})`).join(', ')}.`
        : fill(s['product.sizeOutHint'], { size: ofSize[0].size });
    } else if (!have.length) {
      r = vi ? `${p.title} đã hết tại cửa hàng.` : `The ${p.title} is sold out in this store.`;
    } else {
      const list = have.map((x) => `${label(x)} (${x.count})`).join(', ');
      r = vi ? `Tại cửa hàng, ${p.title} còn: ${list}.` : `In this store, the ${p.title} has: ${list}.`;
      if (out.length && !multi) r += vi ? ` Hết: ${out.map((x) => x.size).join(', ')}.` : ` Sold out: ${out.map((x) => x.size).join(', ')}.`;
      else if (out.length) r += vi ? ' Các size khác đã hết tại cửa hàng.' : ' The other sizes are sold out here.';
    }
    r += ` ${s['product.online']}: ${p.available ? s['product.onlineYes'] : s['product.onlineNo']}.`;
    return reply({ reply: r, followups: followups('prompt.stock'), tools: ['size'] });
  }

  if (RE.pair.test(text)) {
    const picks = pairsFor(p, catalog);
    if (!picks.length) return null;
    const colour = colourOf(p);
    const neutral = NEUTRAL.test(colour ?? '');
    return reply({
      reply: vi
        ? `Gợi ý phối với ${p.title}: ${[...new Set(picks.map((q) => typeName(q.type, lang)))].join(', ')}. ${neutral ? 'Màu trung tính nên phối được với hầu hết mọi màu.' : 'Món này đã nổi bật, nên đi cùng màu trung tính như đen, trắng hoặc be.'}`
        : `To wear with the ${p.title}: ${[...new Set(picks.map((q) => typeName(q.type, lang)))].join(' or ')}. ${neutral ? 'A neutral colour like this goes with almost anything.' : 'It’s a statement piece, so keep the rest neutral — black, white or beige.'}`,
      products: picks.map(card),
      followups: followups('prompt.pair'),
    });
  }

  if (RE.material.test(text)) {
    const details = detailsOf(p, lang);
    const care = careFor(p, lang);
    const facts = details.map((d) => `${d.label}: ${d.value}`).join(' · ');
    return reply({
      reply: [facts || p.summary, care ? (vi ? `Bảo quản: ${care}` : `Care: ${care}`) : null, vi ? 'Hướng dẫn trên tem mác là chính xác nhất.' : 'The care label inside has the final word.']
        .filter(Boolean)
        .join('\n'),
      followups: followups('prompt.material'),
    });
  }

  if (RE.price.test(text)) {
    const fmt = catalog.shop.money_format;
    const sale = p.compare_at_price > p.price;
    return reply({
      reply: vi
        ? `${p.title}: ${money(p.price, fmt)}${sale ? ` (giảm từ ${money(p.compare_at_price, fmt)})` : ''}.`
        : `${p.title}: ${money(p.price, fmt)}${sale ? ` (was ${money(p.compare_at_price, fmt)})` : ''}.`,
      followups: followups(''),
    });
  }

  return null;
}

/** "Does this come in…" → the product's title added, so the general assistant knows what "this" is. */
export async function kioskRewrite(message: string, chat: KioskChat): Promise<string> {
  const handle = chat.viewing ?? chat.scanned[0];
  if (!handle || !PRONOUN.test(message.toLowerCase())) return message;
  const p = (await getCatalog()).products.find((x) => x.handle === handle);
  return p ? `${message} (${p.title})` : message;
}
