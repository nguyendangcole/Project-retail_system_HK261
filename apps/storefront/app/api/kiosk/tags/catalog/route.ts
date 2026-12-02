import type { NextRequest } from 'next/server';
import { assignCatalogue } from '@/lib/kiosk';
import { guard, ok } from '../../_shared';

export const dynamic = 'force-dynamic';

/** GET /api/kiosk/tags/catalog → every product with its variants, to pick what a tag is (/kiosk/reader). */
export async function GET(req: NextRequest) {
  const blocked = guard(req, 'tags-catalog', 60, { admin: true });
  if (blocked) return blocked;
  return ok({ products: await assignCatalogue() });
}
