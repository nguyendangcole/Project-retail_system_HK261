import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { sessionCustomerId } from '@/lib/auth';
import { clientIp, rateLimited } from '@/lib/rate-limit';

/** Shared by the /api/assistant/chats routes (docs/ASSISTANT-WORKSPACE.md § 11.3). */
export function fail(status: number, code: string, message: string, headers?: Record<string, string>) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

export function ok(data: unknown) {
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

export function noContent() {
  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * The signed-in customer's id, or the response to send instead: 401 without a
 * customer session, 429 past `limit` calls a minute.
 */
export async function chatCustomer(req: NextRequest, limit = 120): Promise<number | NextResponse> {
  const customerId = await sessionCustomerId();
  if (!customerId) return fail(401, 'signed_out', 'Sign in to keep your chats.');
  const wait = rateLimited('assistant-chats', `${customerId}:${clientIp(req)}`, limit, 60_000);
  if (wait) return fail(429, 'rate_limited', 'Too many requests — try again in a moment.', { 'Retry-After': String(wait) });
  return customerId;
}
