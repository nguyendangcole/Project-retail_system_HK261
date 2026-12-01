import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isDatabaseConfigured, must, supabase } from './data/supabase';

/**
 * The shop's own RFID tag registry: which physical piece (EPC) is which
 * variant, and whether it is on the shop floor (spec § 5,
 * docs/architecture/rfid_self_scan_kiosk.md). Filled from /kiosk/reader by
 * reading a tag and picking its product; nothing comes from the reader
 * vendor's cloud.
 *
 * Two backends, like lib/data/store.ts:
 *   database  the `rfid_tags` table (supabase/schema.sql), when the database is
 *             configured and the table exists
 *   file      .data/rfid-tags.json (git-ignored), otherwise
 * RFID_TAGS_STORE=file | database forces one.
 */

export type RfidStatus = 'in_store' | 'sold' | 'returned' | 'transfer' | 'void';
export const RFID_STATUSES: readonly RfidStatus[] = ['in_store', 'sold', 'returned', 'transfer', 'void'];

export interface RfidTag {
  epc: string;
  variant_id: number;
  status: RfidStatus;
  note: string | null;
  encoded_at: string;
  updated_at: string;
}

interface Backend {
  name: 'file' | 'database';
  all(): Promise<RfidTag[]>;
  upsert(rows: RfidTag[]): Promise<void>;
  remove(epcs: string[]): Promise<number>;
}

/* ------------------------------------------------------------------ */
/* File                                                                */
/* ------------------------------------------------------------------ */
const FILE = path.join(process.cwd(), '.data/rfid-tags.json');
let queue: Promise<unknown> = Promise.resolve();

async function readFile(): Promise<RfidTag[]> {
  try {
    const data = JSON.parse(await fs.readFile(FILE, 'utf8'));
    return Array.isArray(data?.tags) ? data.tags : [];
  } catch {
    return [];
  }
}

function mutateFile<T>(fn: (tags: Map<string, RfidTag>) => T): Promise<T> {
  const run = queue.then(async () => {
    const tags = new Map((await readFile()).map((t) => [t.epc, t]));
    const result = fn(tags);
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify({ tags: [...tags.values()] }, null, 2));
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

const fileBackend: Backend = {
  name: 'file',
  all: readFile,
  upsert: (rows) => mutateFile((tags) => rows.forEach((r) => tags.set(r.epc, r))),
  remove: (epcs) => mutateFile((tags) => epcs.filter((e) => tags.delete(e)).length),
};

/* ------------------------------------------------------------------ */
/* Database                                                            */
/* ------------------------------------------------------------------ */
const db = () => supabase()!;
const COLUMNS = 'epc, variant_id, status, note, encoded_at, updated_at';

const dbBackend: Backend = {
  name: 'database',
  async all() {
    const rows = must(await db().from('rfid_tags').select(COLUMNS).order('updated_at', { ascending: false }).limit(10000), 'rfid_tags') as RfidTag[];
    return rows.map((r) => ({ ...r, variant_id: Number(r.variant_id) }));
  },
  async upsert(rows) {
    if (!rows.length) return;
    must(
      await db()
        .from('rfid_tags')
        .upsert(rows.map((r) => ({ ...r, sold_at: r.status === 'sold' ? r.updated_at : null })), { onConflict: 'epc' }),
      'rfid_tags upsert',
    );
  },
  async remove(epcs) {
    if (!epcs.length) return 0;
    const rows = must(await db().from('rfid_tags').delete().in('epc', epcs).select('epc'), 'rfid_tags delete') as unknown[];
    return rows.length;
  },
};

/* ------------------------------------------------------------------ */
/* Which one                                                           */
/* ------------------------------------------------------------------ */
let chosen: Promise<Backend> | null = null;

function backend(): Promise<Backend> {
  chosen ??= (async () => {
    const forced = process.env.RFID_TAGS_STORE?.trim();
    if (forced === 'file') return fileBackend;
    if (forced === 'database') return dbBackend;
    if (!isDatabaseConfigured()) return fileBackend;
    const probe = await db().from('rfid_tags').select('epc').limit(1);
    if (!probe.error) return dbBackend;
    console.warn(`[rfid] table rfid_tags not available (${probe.error.message}); tags are kept in .data/rfid-tags.json. Run supabase/schema.sql to use the database.`);
    return fileBackend;
  })().catch((err) => {
    console.warn('[rfid] database unreachable; tags are kept in .data/rfid-tags.json:', err);
    return fileBackend;
  });
  return chosen;
}

export async function rfidStorage(): Promise<'file' | 'database'> {
  return (await backend()).name;
}

export async function allTags(): Promise<RfidTag[]> {
  return (await backend()).all();
}

/** Register pieces (or re-register them to another variant). */
export async function assignTags(epcs: string[], variantId: number, status: RfidStatus = 'in_store'): Promise<number> {
  const b = await backend();
  const existing = new Map((await b.all()).map((t) => [t.epc, t]));
  const now = new Date().toISOString();
  const rows = epcs.map((epc) => ({
    epc,
    variant_id: variantId,
    status,
    note: existing.get(epc)?.note ?? null,
    encoded_at: existing.get(epc)?.encoded_at ?? now,
    updated_at: now,
  }));
  await b.upsert(rows);
  return rows.length;
}

/** Change the status of registered pieces; unregistered EPCs are skipped. */
export async function setTagStatus(epcs: string[], status: RfidStatus): Promise<number> {
  const b = await backend();
  const want = new Set(epcs);
  const now = new Date().toISOString();
  const rows = (await b.all()).filter((t) => want.has(t.epc)).map((t) => ({ ...t, status, updated_at: now }));
  await b.upsert(rows);
  return rows.length;
}

export async function removeTags(epcs: string[]): Promise<number> {
  return (await backend()).remove(epcs);
}

/**
 * EPCs this project writes onto blank tags (/kiosk/reader → "Ghi thẻ"), 96 bits:
 *
 *   4D4F4441 ("MODA" in ASCII) · variant id (8 hex) · serial (8 hex)
 *
 * A closed, in-house scheme for the research project — not GS1 SGTIN-96,
 * which needs a GS1 company prefix and GTINs (the catalogue has no barcodes).
 * The registry stays the source of truth; the layout just keeps EPCs unique
 * and readable.
 */
export const MODA_EPC_PREFIX = '4D4F4441';

export function modaEpc(variantId: number, serial: number): string {
  return MODA_EPC_PREFIX + variantId.toString(16).toUpperCase().padStart(8, '0') + serial.toString(16).toUpperCase().padStart(8, '0');
}

/** The next free MODA EPC for a variant: one past the highest serial written for it. */
export async function nextModaEpc(variantId: number): Promise<string> {
  const head = MODA_EPC_PREFIX + variantId.toString(16).toUpperCase().padStart(8, '0');
  let max = 0;
  for (const t of await allTags()) {
    if (t.epc.length === 24 && t.epc.startsWith(head)) max = Math.max(max, parseInt(t.epc.slice(16), 16) || 0);
  }
  return modaEpc(variantId, max + 1);
}

export function isRfidStatus(v: unknown): v is RfidStatus {
  return typeof v === 'string' && (RFID_STATUSES as readonly string[]).includes(v);
}
