import type { NextRequest } from 'next/server';
import { EPC } from '@/lib/kiosk';
import { cleanChannel, publishStatus, publishTags, type RelayStatus } from '@/lib/kiosk-relay';
import { fail, guard, ok } from '../../_shared';

export const dynamic = 'force-dynamic';

const READERS: RelayStatus['reader'][] = ['connected', 'reconnecting', 'disconnected', 'none'];
const numOrNull = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : null);

/**
 * POST /api/kiosk/reader/events { channel, tags?: [{ epc, rssi, count }], beats?: true, status?: RelayStatus }
 * From /kiosk/reader: the reads of the Bluetooth reader, passed on to the
 * kiosk screens listening on that channel (lib/kiosk-relay.ts).
 */
export async function POST(req: NextRequest) {
  // ~7 posts a second while tags are read, ~3 (empty) while none are, plus a status every few seconds.
  const blocked = guard(req, 'reader-events', 1500, { admin: true });
  if (blocked) return blocked;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail(400, 'invalid', 'JSON body expected.');
  const channel = cleanChannel(body.channel);

  if (body.status && typeof body.status === 'object') {
    const s = body.status as Record<string, unknown>;
    const reader = READERS.includes(s.reader as RelayStatus['reader']) ? (s.reader as RelayStatus['reader']) : 'disconnected';
    publishStatus(channel, {
      reader,
      name: typeof s.name === 'string' ? s.name.slice(0, 60) : null,
      power: numOrNull(s.power, 0, 30),
      rssi_min: numOrNull(s.rssi_min, -100, -20),
    });
  }

  if (Array.isArray(body.tags)) {
    const tags: { epc: string; rssi: number | null; count: number }[] = [];
    for (const t of body.tags.slice(0, 200)) {
      if (!t || typeof t !== 'object') continue;
      const o = t as Record<string, unknown>;
      const epc = typeof o.epc === 'string' ? o.epc.trim().toUpperCase() : '';
      if (!EPC.test(epc)) continue;
      tags.push({ epc, rssi: numOrNull(o.rssi, -100, -20), count: numOrNull(o.count, 1, 10000) ?? 1 });
    }
    publishTags(channel, tags, body.beats === true);
  }
  return ok({ ok: true });
}
