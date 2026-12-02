import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import { sign } from './auth';
import { isDatabaseConfigured, must, supabase } from './data/supabase';
import { chatTitle, cleanMessages, countMessages, KEEP_DAYS, MAX_CHATS, type Chat, type ChatMessage, type ChatSummary } from './assistant-chats';

/**
 * Where signed-in customers' assistant chats are kept (docs/ASSISTANT-WORKSPACE.md § 11).
 * Every function takes the customer id from the session cookie, never from the
 * request, and only ever touches that customer's chats.
 *
 * Two backends, like lib/rfid-tags.ts:
 *   database  the `assistant_conversations` table (supabase/schema.sql), when the
 *             database is configured and the table exists
 *   file      .data/assistant-chats.json (git-ignored), otherwise
 * ASSISTANT_CHATS_STORE=file | database forces one.
 */

/** The id is someone else's chat: the browser picks a new id and saves again. */
export class ChatIdTakenError extends Error {
  constructor() {
    super('That chat id is taken.');
  }
}

interface Row extends ChatSummary {
  customer_id: number;
  messages: ChatMessage[];
}

interface Backend {
  name: 'file' | 'database';
  /** Newest first, only chats updated since `since`. */
  list(customerId: number, since: string): Promise<ChatSummary[]>;
  get(customerId: number, id: string): Promise<Chat | null>;
  /** Insert or replace; throws ChatIdTakenError when the id belongs to another customer. */
  put(customerId: number, chat: Omit<Chat, 'created_at'>): Promise<ChatSummary>;
  remove(customerId: number, id: string): Promise<void>;
  removeAll(customerId: number): Promise<void>;
  /** Drops chats older than `before` and all but the newest `keep`. */
  prune(customerId: number, before: string, keep: number): Promise<void>;
}

const summary = (r: ChatSummary): ChatSummary => ({
  id: r.id,
  title: r.title,
  message_count: r.message_count,
  created_at: r.created_at,
  updated_at: r.updated_at,
});

/* ------------------------------------------------------------------ */
/* File                                                                */
/* ------------------------------------------------------------------ */
const FILE = path.join(process.cwd(), '.data/assistant-chats.json');
let queue: Promise<unknown> = Promise.resolve();

async function readFile(): Promise<Row[]> {
  try {
    const data = JSON.parse(await fs.readFile(FILE, 'utf8'));
    return Array.isArray(data?.chats) ? data.chats : [];
  } catch {
    return [];
  }
}

/** Serialize read-modify-write cycles within this process (one dev server). */
function mutateFile<T>(fn: (rows: Row[]) => { rows: Row[]; result: T }): Promise<T> {
  const run = queue.then(async () => {
    const { rows, result } = fn(await readFile());
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify({ chats: rows }, null, 2));
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

const newestFirst = (a: ChatSummary, b: ChatSummary) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0);

const fileBackend: Backend = {
  name: 'file',
  async list(customerId, since) {
    return (await readFile())
      .filter((r) => r.customer_id === customerId && r.updated_at >= since)
      .sort(newestFirst)
      .slice(0, MAX_CHATS)
      .map(summary);
  },
  async get(customerId, id) {
    const r = (await readFile()).find((x) => x.id === id && x.customer_id === customerId);
    return r ? { ...summary(r), messages: r.messages } : null;
  },
  put(customerId, chat) {
    return mutateFile((rows) => {
      const i = rows.findIndex((r) => r.id === chat.id);
      if (i >= 0 && rows[i].customer_id !== customerId) throw new ChatIdTakenError();
      const row: Row = { ...chat, customer_id: customerId, created_at: i >= 0 ? rows[i].created_at : chat.updated_at };
      if (i >= 0) rows[i] = row;
      else rows.push(row);
      return { rows, result: summary(row) };
    });
  },
  remove(customerId, id) {
    return mutateFile((rows) => ({ rows: rows.filter((r) => !(r.id === id && r.customer_id === customerId)), result: undefined }));
  },
  removeAll(customerId) {
    return mutateFile((rows) => ({ rows: rows.filter((r) => r.customer_id !== customerId), result: undefined }));
  },
  prune(customerId, before, keep) {
    return mutateFile((rows) => {
      const mine = rows.filter((r) => r.customer_id === customerId).sort(newestFirst);
      const drop = new Set(mine.filter((r, i) => i >= keep || r.updated_at < before).map((r) => r.id));
      return { rows: drop.size ? rows.filter((r) => !drop.has(r.id)) : rows, result: undefined };
    });
  },
};

/* ------------------------------------------------------------------ */
/* Database                                                            */
/* ------------------------------------------------------------------ */
const db = () => supabase()!;
const TABLE = 'assistant_conversations';
const SUMMARY = 'id, title, message_count, created_at, updated_at';

const dbBackend: Backend = {
  name: 'database',
  async list(customerId, since) {
    const rows = must(
      await db()
        .from(TABLE)
        .select(SUMMARY)
        .eq('customer_id', customerId)
        .gte('updated_at', since)
        .order('updated_at', { ascending: false })
        .limit(MAX_CHATS),
      TABLE
    ) as ChatSummary[];
    return rows.map(summary);
  },
  async get(customerId, id) {
    const r = must(await db().from(TABLE).select(`${SUMMARY}, messages`).eq('id', id).eq('customer_id', customerId).maybeSingle(), TABLE) as
      | (ChatSummary & { messages: ChatMessage[] })
      | null;
    return r ? { ...summary(r), messages: Array.isArray(r.messages) ? r.messages : [] } : null;
  },
  async put(customerId, chat) {
    const existing = must(await db().from(TABLE).select('customer_id').eq('id', chat.id).maybeSingle(), TABLE) as { customer_id: number } | null;
    if (existing && Number(existing.customer_id) !== customerId) throw new ChatIdTakenError();
    const fields = { title: chat.title, messages: chat.messages, message_count: chat.message_count, updated_at: chat.updated_at };
    const res = existing
      ? await db().from(TABLE).update(fields).eq('id', chat.id).eq('customer_id', customerId).select(SUMMARY).single()
      : await db().from(TABLE).insert({ id: chat.id, customer_id: customerId, ...fields, created_at: chat.updated_at }).select(SUMMARY).single();
    // Two requests created the same id at once: the primary key turned the second away.
    if (res.error && (res.error as { code?: string }).code === '23505') throw new ChatIdTakenError();
    return summary(must(res, `${TABLE} save`) as ChatSummary);
  },
  async remove(customerId, id) {
    must(await db().from(TABLE).delete().eq('id', id).eq('customer_id', customerId), `${TABLE} delete`);
  },
  async removeAll(customerId) {
    must(await db().from(TABLE).delete().eq('customer_id', customerId), `${TABLE} delete`);
  },
  async prune(customerId, before, keep) {
    must(await db().from(TABLE).delete().eq('customer_id', customerId).lt('updated_at', before), `${TABLE} prune`);
    const extra = must(
      await db().from(TABLE).select('id').eq('customer_id', customerId).order('updated_at', { ascending: false }).range(keep, keep + 99),
      TABLE
    ) as { id: string }[];
    if (extra.length) {
      must(await db().from(TABLE).delete().eq('customer_id', customerId).in('id', extra.map((r) => r.id)), `${TABLE} prune`);
    }
  },
};

/* ------------------------------------------------------------------ */
/* Which one                                                           */
/* ------------------------------------------------------------------ */
let chosen: Promise<Backend> | null = null;

function backend(): Promise<Backend> {
  chosen ??= (async () => {
    const forced = process.env.ASSISTANT_CHATS_STORE?.trim();
    if (forced === 'file') return fileBackend;
    if (forced === 'database') return dbBackend;
    if (!isDatabaseConfigured()) return fileBackend;
    const probe = await db().from(TABLE).select('id').limit(1);
    if (!probe.error) return dbBackend;
    console.warn(`[assistant] table ${TABLE} not available (${probe.error.message}); chats are kept in .data/assistant-chats.json. Run supabase/schema.sql to use the database.`);
    return fileBackend;
  })().catch((err) => {
    console.warn('[assistant] database unreachable; chats are kept in .data/assistant-chats.json:', err);
    return fileBackend;
  });
  return chosen;
}

export async function chatStorage(): Promise<'file' | 'database'> {
  return (await backend()).name;
}

const cutoff = () => new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();

/**
 * The customer's chats, newest first, without their messages. Chats past
 * KEEP_DAYS are left out here and deleted by the customer's next save.
 */
export async function listChats(customerId: number): Promise<ChatSummary[]> {
  return (await backend()).list(customerId, cutoff());
}

export async function getChat(customerId: number, id: string): Promise<Chat | null> {
  return (await backend()).get(customerId, id);
}

/**
 * Saves the whole conversation under `id` (created on first save). Null when
 * nothing in `rawMessages` is worth keeping, so there is nothing to save.
 */
export async function saveChat(customerId: number, id: string, rawMessages: unknown): Promise<ChatSummary | null> {
  const messages = cleanMessages(rawMessages);
  if (!messages.length) return null;
  const b = await backend();
  const saved = await b.put(customerId, {
    id,
    title: chatTitle(messages),
    messages,
    message_count: countMessages(messages),
    updated_at: new Date().toISOString(),
  });
  await b.prune(customerId, cutoff(), MAX_CHATS);
  return saved;
}

export async function deleteChat(customerId: number, id: string): Promise<void> {
  await (await backend()).remove(customerId, id);
}

export async function deleteAllChats(customerId: number): Promise<void> {
  await (await backend()).removeAll(customerId);
}

/**
 * An opaque tag for the signed-in account, so the browser can tell that the
 * chat it holds was saved by a different account (and drop it) without ever
 * learning the customer id.
 */
export function chatOwnerTag(customerId: number): string {
  return sign(`assistant-chats:${customerId}`).slice(0, 22);
}
