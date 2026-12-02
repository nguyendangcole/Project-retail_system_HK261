import type { NextRequest } from 'next/server';
import { chatOwnerTag, deleteAllChats, listChats } from '@/lib/assistant-chat-store';
import { chatCustomer, fail, noContent, ok } from './_shared';

export const dynamic = 'force-dynamic';

/**
 * The signed-in customer's saved assistant chats (docs/ASSISTANT-WORKSPACE.md § 11.3).
 *
 *   GET    /api/assistant/chats   → { owner, chats: ChatSummary[] }  newest first
 *   DELETE /api/assistant/chats   → 204                               deletes every chat
 *
 * One chat: ./[id]/route.ts. 401 { error: { code: 'signed_out' } } without a
 * customer session; the chat then lives in the browser tab only, as before.
 * Writes use PUT and DELETE only, which a page on another site cannot send
 * with the shopper's cookie (the browser asks first, and gets no CORS answer).
 */

export async function GET(req: NextRequest) {
  const who = await chatCustomer(req);
  if (typeof who !== 'number') return who;
  try {
    return ok({ owner: chatOwnerTag(who), chats: await listChats(who) });
  } catch (err) {
    console.error('[assistant:chats]', err);
    return fail(503, 'unavailable', 'Your chats can’t be loaded right now.');
  }
}

export async function DELETE(req: NextRequest) {
  const who = await chatCustomer(req, 20);
  if (typeof who !== 'number') return who;
  try {
    await deleteAllChats(who);
    return noContent();
  } catch (err) {
    console.error('[assistant:chats]', err);
    return fail(503, 'unavailable', 'Your chats can’t be deleted right now.');
  }
}
