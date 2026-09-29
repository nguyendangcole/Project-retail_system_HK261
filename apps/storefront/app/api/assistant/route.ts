import { NextResponse, type NextRequest } from 'next/server';
import { answer } from '@/lib/assistant';

export const dynamic = 'force-dynamic';

/** POST /api/assistant { message } → AssistantReply (see lib/assistant.ts). */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { message?: unknown } | null;
  const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 500) : '';
  if (!message) return NextResponse.json({ error: 'Please type a message.' }, { status: 400 });
  return NextResponse.json(await answer(message), { headers: { 'Cache-Control': 'no-store' } });
}
