import type { NextRequest } from 'next/server';
import { getCatalog } from '@/lib/data/catalog';
import { assignTag, cleanEpcs, describeTags, simulatorEnabled } from '@/lib/kiosk';
import { assignTags, isRfidStatus, nextModaEpc, removeTags, rfidStorage, setTagStatus } from '@/lib/rfid-tags';
import { fail, guard, ok } from '../_shared';

export const dynamic = 'force-dynamic';

/**
 * The shop's tag registry, for /kiosk/reader (lib/rfid-tags.ts).
 *
 * GET  /api/kiosk/tags?epcs=E280…,E280…   → { tags: TagInfo[], storage, stock, registered, orphans }
 * GET  /api/kiosk/tags                    → the same for every registered tag
 * POST /api/kiosk/tags { action: 'assign', epcs, variant_id, status? }
 *                      { action: 'status', epcs, status }
 *                      { action: 'remove', epcs }        → { ok, changed }
 *                      { action: 'next-epc', variant_id } → { epc }  (to write onto a blank tag)
 *                      { epc, sku }                       → { ok, epc, sku }
 *   The last one is the kiosk's unknown-tag screen ("Assign this tag"), a
 *   setup tool like the simulator: off with KIOSK_SIMULATOR=0.
 */
export async function GET(req: NextRequest) {
  const blocked = guard(req, 'tags', 600, { admin: true });
  if (blocked) return blocked;
  const epcs = cleanEpcs((req.nextUrl.searchParams.get('epcs') ?? '').split(',').filter(Boolean), 100);
  try {
    return ok({ ...(await describeTags(epcs)), storage: await rfidStorage() });
  } catch (err) {
    console.error('[kiosk/tags]', err);
    return fail(503, 'unavailable', String((err as Error)?.message ?? err));
  }
}

export async function POST(req: NextRequest) {
  const blocked = guard(req, 'tags-write', 240, { admin: true });
  if (blocked) return blocked;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.action === undefined && typeof body?.sku === 'string') {
    if (!simulatorEnabled()) return fail(404, 'not_found', 'Tag setup is off.');
    const [epc] = cleanEpcs([body.epc]);
    const sku = body.sku.trim();
    if (!epc || !sku) return fail(400, 'invalid', 'An EPC and a SKU are required.');
    try {
      if (!(await assignTag(epc, sku))) return fail(404, 'unknown_sku', 'No variant has this SKU.');
    } catch (err) {
      console.error('[kiosk/tags]', err);
      return fail(503, 'unavailable', String((err as Error)?.message ?? err));
    }
    return ok({ ok: true, epc, sku });
  }
  const variantExists = async (id: number) => (await getCatalog()).products.some((p) => p.variants.some((v) => v.id === id));
  if (body?.action === 'next-epc') {
    const variantId = Number(body.variant_id);
    if (!(await variantExists(variantId))) return fail(400, 'invalid', 'No such variant.');
    return ok({ epc: await nextModaEpc(variantId) });
  }
  const epcs = cleanEpcs(body?.epcs, 200);
  if (!epcs.length) return fail(400, 'empty', 'No valid EPC.');
  try {
    if (body?.action === 'assign') {
      const variantId = Number(body.variant_id);
      if (!(await variantExists(variantId))) return fail(400, 'invalid', 'No such variant.');
      const status = body.status === undefined ? 'in_store' : body.status;
      if (!isRfidStatus(status)) return fail(400, 'invalid', 'Unknown status.');
      return ok({ ok: true, changed: await assignTags(epcs, variantId, status) });
    }
    if (body?.action === 'status') {
      if (!isRfidStatus(body.status)) return fail(400, 'invalid', 'Unknown status.');
      return ok({ ok: true, changed: await setTagStatus(epcs, body.status) });
    }
    if (body?.action === 'remove') return ok({ ok: true, changed: await removeTags(epcs) });
    return fail(400, 'invalid', 'Unknown action.');
  } catch (err) {
    console.error('[kiosk/tags]', err);
    return fail(503, 'unavailable', String((err as Error)?.message ?? err));
  }
}
