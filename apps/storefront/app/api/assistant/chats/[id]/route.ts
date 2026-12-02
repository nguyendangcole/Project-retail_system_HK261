import type { NextRequest } from 'next/server';
import { isChatId, MAX_CHAT_BYTES } from '@/lib/assistant-chats';
import { ChatIdTakenError, deleteChat, getChat, saveChat } from '@/lib/assistant-chat-store';
import { chatCustomer, fail, noContent, ok } from '../_shared';

export const dynamic = 'force-dynamic';

/**
 * One saved assistant chat of the signed-in customer (docs/ASSISTANT-WORKSPACE.md § 11.3).
 *
 *   GET    /api/assistant/chats/<id>  → { chat: Chat }
 *   PUT    /api/assistant/chats/<id>  { messages } → { chat: ChatSummary }
 *          The whole conversation, every time: created on the first save,
 *          replaced after that, so repeating a save is harmless. The id is made
 *          by the browser; 409 id_taken when it is another customer's.
 *   DELETE /api/assistant/chats/<id>  → 204 (also when there was no such chat)
 *
 * Errors: { error: { code, message } } with 400 invalid | empty, 401 signed_out,
 * 404 not_found, 409 id_taken, 413 too_large, 429 rate_limited, 503 unavailable.
 */

/** Room for the JSON around the messages; cleanMessages() then holds the chat to MAX_CHAT_BYTES. */
const MAX_BODY = MAX_CHAT_BYTES * 2;

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const who = await chatCustomer(req);
  if (typeof who !== 'number') return who;
  if (!isChatId(id)) return fail(404, 'not_found', 'That chat no longer exists.');
  try {
    const chat = await getChat(who, id);
    return chat ? ok({ chat }) : fail(404, 'not_found', 'That chat no longer exists.');
  } catch (err) {
    console.error('[assistant:chats]', err);
    return fail(503, 'unavailable', 'That chat can’t be opened right now.');
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const who = await chatCustomer(req);
  if (typeof who !== 'number') return who;
  if (!isChatId(id)) return fail(400, 'invalid', 'Invalid chat id.');
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return fail(413, 'too_large', 'That chat is too long to save.');

  const raw = await req.text().catch(() => '');
  if (raw.length > MAX_BODY) return fail(413, 'too_large', 'That chat is too long to save.');
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, 'invalid', 'Expected a JSON object.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'invalid', 'Expected a JSON object.');

  try {
    const chat = await saveChat(who, id, (body as Record<string, unknown>).messages);
    return chat ? ok({ chat }) : fail(400, 'empty', 'There is nothing in this chat to save.');
  } catch (err) {
    if (err instanceof ChatIdTakenError) return fail(409, 'id_taken', err.message);
    console.error('[assistant:chats]', err);
    return fail(503, 'unavailable', 'Your chat can’t be saved right now.');
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const who = await chatCustomer(req, 60);
  if (typeof who !== 'number') return who;
  if (!isChatId(id)) return noContent();
  try {
    await deleteChat(who, id);
    return noContent();
  } catch (err) {
    console.error('[assistant:chats]', err);
    return fail(503, 'unavailable', 'That chat can’t be deleted right now.');
  }
}
