import 'server-only';

/**
 * Reader relay: the computer holding the Bluetooth reader (/kiosk/reader in
 * Chrome) posts its reads here, and kiosk screens on other devices (an iPad in
 * Safari, which has no Web Bluetooth) receive them over Server-Sent Events.
 *
 *   /kiosk/reader ──POST /api/kiosk/reader/events──▶ relay ──SSE /api/kiosk/reader/stream──▶ /kiosk?relay=<channel>
 *
 * Messages use the bridge format of spec § 6.3, so kiosk.js treats relay,
 * local bridge and a directly connected reader the same:
 *   { type: 'tags', tags: [{ epc, rssi, count }], beats?: true }
 *     beats: the reader page also sends while it reads nothing (empty tags), so
 *     a kiosk that hears nothing at all knows the reads are held up on the way.
 *   { type: 'status', reader: 'connected' | 'reconnecting' | 'disconnected' | 'none', name, power, rssi_min }
 *
 * In memory, one server process (fine for `npm run dev` / `next start` on the
 * shop's computer). Kept on globalThis so every route bundle shares it.
 */

export interface RelayStatus {
  reader: 'connected' | 'reconnecting' | 'disconnected' | 'none';
  name: string | null;
  power: number | null;
  rssi_min: number | null;
}

interface Channel {
  subscribers: Set<(data: string) => void>;
  status: RelayStatus;
  /** Last message from the reader page; it sends a status every few seconds. */
  heardAt: number;
}

/** No word from the reader page for this long → 'none'. */
const STALE_MS = 9000;

const g = globalThis as unknown as { __modaKioskRelay?: Map<string, Channel> };
const channels = (g.__modaKioskRelay ??= new Map());

function channel(name: string): Channel {
  let c = channels.get(name);
  if (!c) {
    c = { subscribers: new Set(), status: { reader: 'none', name: null, power: null, rssi_min: null }, heardAt: 0 };
    channels.set(name, c);
  }
  return c;
}

export function cleanChannel(v: unknown): string {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return /^[a-z0-9-]{1,40}$/.test(s) && s !== '1' ? s : 'default';
}

function broadcast(c: Channel, payload: unknown) {
  const data = JSON.stringify(payload);
  c.subscribers.forEach((fn) => fn(data));
}

export function relayStatus(name: string): RelayStatus & { type: 'status'; viewers: number } {
  const c = channel(name);
  const stale = Date.now() - c.heardAt > STALE_MS;
  return { type: 'status', ...(stale ? { ...c.status, reader: 'none' } : c.status), viewers: c.subscribers.size };
}

export function publishTags(name: string, tags: { epc: string; rssi: number | null; count: number }[], beats = false) {
  const c = channel(name);
  c.heardAt = Date.now();
  // Empty batches too, from a reader page that beats: silence then means reads held up, not a piece lifted (kiosk.js relayBatch).
  if (beats) broadcast(c, { type: 'tags', tags, beats: true });
  else if (tags.length) broadcast(c, { type: 'tags', tags });
}

export function publishStatus(name: string, status: RelayStatus) {
  const c = channel(name);
  const changed = JSON.stringify(c.status) !== JSON.stringify(status) || Date.now() - c.heardAt > STALE_MS;
  c.status = status;
  c.heardAt = Date.now();
  if (changed) broadcast(c, relayStatus(name));
}

export function subscribe(name: string, fn: (data: string) => void): () => void {
  const c = channel(name);
  c.subscribers.add(fn);
  return () => c.subscribers.delete(fn);
}
