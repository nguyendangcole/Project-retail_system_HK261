import type { NextRequest } from 'next/server';
import { getCatalog } from '@/lib/data/catalog';
import { kioskProduct } from '@/lib/kiosk';
import { fail, guard, langOf, ok, originOf } from '../../_shared';

export const dynamic = 'force-dynamic';

/** GET /api/kiosk/product/<handle>?lang=[&colour=] → KioskProduct: a product tapped on screen, not scanned, in one of its colours. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ handle: string }> }) {
  const blocked = guard(req, 'product', 240);
  if (blocked) return blocked;
  const { handle } = await params;
  const catalog = await getCatalog();
  const product = catalog.products.find((p) => p.handle === handle);
  if (!product) return fail(404, 'not_found', 'No such product.');
  const q = req.nextUrl.searchParams;
  return ok({ product: await kioskProduct(product, catalog, langOf(q.get('lang')), originOf(req), null, undefined, q.get('colour')?.slice(0, 60) ?? null) });
}
