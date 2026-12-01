import os from 'node:os';
import type { NextRequest } from 'next/server';
import QRCode from 'qrcode';
import { cleanChannel, relayStatus } from '@/lib/kiosk-relay';
import { guard, ok, originOf } from '../../_shared';

export const dynamic = 'force-dynamic';

/**
 * GET /api/kiosk/reader/info?channel= → the addresses another device on the
 * same Wi-Fi can open the kiosk at (with a QR code each), and who is
 * listening. For /kiosk/reader, which usually runs at http://localhost.
 */
export async function GET(req: NextRequest) {
  const blocked = guard(req, 'reader-info', 120, { admin: true });
  if (blocked) return blocked;
  const channel = cleanChannel(req.nextUrl.searchParams.get('channel'));
  const origin = new URL(originOf(req));
  const port = origin.port || (origin.protocol === 'https:' ? '443' : '80');
  const token = req.nextUrl.searchParams.get('token')?.trim();
  const query = `relay=${encodeURIComponent(channel)}${token ? `&token=${encodeURIComponent(token)}` : ''}`;

  const addresses: { name: string; address: string }[] = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) addresses.push({ name, address: a.address });
    }
  }
  // Wi-Fi / Ethernet first (en0 on a Mac), virtual adapters last.
  addresses.sort((a, b) => Number(/^(utun|bridge|vboxnet|vmnet|docker|veth)/.test(a.name)) - Number(/^(utun|bridge|vboxnet|vmnet|docker|veth)/.test(b.name)));

  const urls = await Promise.all(
    addresses.map(async ({ name, address }) => {
      const url = `${origin.protocol}//${address}${port === '80' || port === '443' ? '' : `:${port}`}/kiosk?${query}`;
      return { name, url, svg: await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) };
    }),
  );
  return ok({ channel, here: `${origin.origin}/kiosk?${query}`, urls, status: relayStatus(channel) });
}
