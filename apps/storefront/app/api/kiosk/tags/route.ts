import type { NextRequest } from 'next/server';
import { assignTag, cleanEpcs, simulatorEnabled } from '@/lib/kiosk';
import { fail, guard, ok } from '../_shared';

export const dynamic = 'force-dynamic';

/**
 * POST /api/kiosk/tags { epc, sku } → { ok, epc, sku }
 * Assigns a real tag (factory EPC) to a variant, for setting up a demo. A setup
 * tool like the simulator: off with KIOSK_SIMULATOR=0.
 */
export async function POST(req: NextRequest) {
  const blocked = guard(req, 'tags', 60);
  if (blocked) return blocked;
  if (!simulatorEnabled()) return fail(404, 'not_found', 'Tag setup is off.');
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const [epc] = cleanEpcs([body?.epc]);
  const sku = typeof body?.sku === 'string' ? body.sku.trim() : '';
  if (!epc || !sku) return fail(400, 'invalid', 'An EPC and a SKU are required.');
  if (!(await assignTag(epc, sku))) return fail(404, 'unknown_sku', 'No variant has this SKU.');
  return ok({ ok: true, epc, sku });
}
