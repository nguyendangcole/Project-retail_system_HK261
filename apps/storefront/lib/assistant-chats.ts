/**
 * Saved assistant chats (docs/ASSISTANT-WORKSPACE.md § 11): what one stored
 * conversation looks like, and the field-by-field check every message goes
 * through before it is written. The browser sends the conversation as the chat
 * shows it (public/assistant.js); nothing it sends is trusted.
 *
 * Plain functions with no imports, so scripts/test-assistant-chats.mjs can run
 * them with Node alone. Storage is lib/assistant-chat-store.ts.
 *
 * What is kept: the text of every message, product cards (title, price, link,
 * image URL), links, follow-up chips, tool notes and the rich blocks a tool
 * drew (palette, order status). What is never kept: photos (a photo message
 * keeps only its file name), failed replies, tool cards still being filled in,
 * and the policy excerpts behind an answer.
 */

export const MAX_MESSAGES = 40;
/** Chats per customer; saving one more deletes the oldest. */
export const MAX_CHATS = 50;
/** A chat nobody has opened or added to for this long is deleted. */
export const KEEP_DAYS = 180;
/** Upper bound of one stored conversation, as JSON. */
export const MAX_CHAT_BYTES = 200 * 1024;

const TEXT_MAX = { user: 500, bot: 4000, system: 300 } as const;
const MAX_CARDS = 24;
const MAX_MORE_CARDS = 48;
const MAX_BLOB = 4 * 1024;
const TOOLS = ['colour', 'size', 'order', 'request', 'contact'] as const;
const BLOCKS = ['select-size', 'palette', 'order'] as const;
const TOOL_TITLES: Record<string, string> = {
  colour: 'Colour match',
  size: 'Find my size',
  order: 'Order tracking',
  request: 'Return or exchange',
  contact: 'Message to our team',
};

export type ChatRole = 'user' | 'bot' | 'system' | 'tool';

export interface ChatCard {
  product_id: number;
  title: string;
  url: string;
  image: string | null;
  vendor: string;
  price: string;
  compare_at_price: string | null;
  available: boolean;
  variant_id: number | null;
  note: string | null;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  text?: string;
  /** A photo search: the file name only, the photo itself is never stored. */
  image?: { name: string; thumb: null };
  /** "Similar" on a card: the product it was similar to. */
  similar?: string;
  products?: ChatCard[];
  more?: { products: ChatCard[]; total: number; turn: Record<string, unknown> | null; followups: string[] } | null;
  links?: { label: string; url: string }[];
  followups?: string[];
  tools?: string[];
  blocks?: { type: string; data: Record<string, unknown> }[];
  turn?: Record<string, unknown> | null;
  fromTool?: true;
  /** role 'tool': the finished tool and its one-line summary. */
  tool?: string;
  done?: true;
  summary?: string | null;
}

export interface ChatSummary {
  id: string;
  title: string;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface Chat extends ChatSummary {
  messages: ChatMessage[];
}

/** Ids are made in the browser (random, at least 16 characters) so a save can be repeated safely. */
export function isChatId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(value);
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '';
}

/** One line: whitespace collapsed. */
function line(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** A same-site path, as the chat only ever links to those. */
function sitePath(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 500) return null;
  return v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') && !/[\u0000-\u001f]/.test(v) ? v : null;
}

/** Product images: https or same-site. Never data: URIs, which would carry a photo. */
function imageUrl(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 1000) return null;
  return /^https:\/\/[^\s]+$/.test(v) || sitePath(v) ? v : null;
}

function int(v: unknown): number | null {
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null;
}

/** Small opaque objects (a reply's `turn`, a block's data): plain JSON, size-capped. */
function blob(v: unknown): Record<string, unknown> | null {
  if (!isObject(v)) return null;
  try {
    const json = JSON.stringify(v);
    return json.length <= MAX_BLOB ? (JSON.parse(json) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function strings(v: unknown, count: number, max: number): string[] {
  return Array.isArray(v) ? v.map((s) => line(s, max)).filter(Boolean).slice(0, count) : [];
}

export function cleanCard(v: unknown): ChatCard | null {
  if (!isObject(v)) return null;
  const url = sitePath(v.url);
  const title = line(v.title, 200);
  if (!url || !title) return null;
  return {
    product_id: int(v.product_id) ?? 0,
    title,
    url,
    image: imageUrl(v.image),
    vendor: line(v.vendor, 100),
    price: line(v.price, 40),
    compare_at_price: line(v.compare_at_price, 40) || null,
    available: v.available !== false,
    variant_id: int(v.variant_id),
    note: line(v.note, 120) || null,
  };
}

function cards(v: unknown, max: number): ChatCard[] {
  return Array.isArray(v) ? v.map(cleanCard).filter((c): c is ChatCard => !!c).slice(0, max) : [];
}

let fallbackSeq = 0;
function messageId(v: unknown): string {
  return typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : `m${Date.now().toString(36)}${(fallbackSeq++).toString(36)}`;
}

/** One message, or null when it is not worth keeping (an error, an unfinished tool card, empty). */
export function cleanMessage(v: unknown): ChatMessage | null {
  if (!isObject(v) || v.error) return null;
  const id = messageId(v.id);

  switch (v.role) {
    case 'user': {
      const m: ChatMessage = { id, role: 'user', text: text(v.text, TEXT_MAX.user) };
      if (isObject(v.image)) m.image = { name: line(v.image.name, 120) || 'photo', thumb: null };
      const similar = sitePath(v.similar);
      if (similar) m.similar = similar;
      return m.text || m.image || m.similar ? m : null;
    }
    case 'system': {
      const t = line(v.text, TEXT_MAX.system);
      return t ? { id, role: 'system', text: t } : null;
    }
    case 'tool': {
      // A tool card still open is a form in progress: it is not part of the record.
      if (v.done !== true || typeof v.tool !== 'string' || !(TOOLS as readonly string[]).includes(v.tool)) return null;
      return { id, role: 'tool', tool: v.tool, done: true, summary: line(v.summary, TEXT_MAX.system) || null };
    }
    case 'bot': {
      const m: ChatMessage = { id, role: 'bot', text: text(v.text, TEXT_MAX.bot) };
      const products = cards(v.products, MAX_CARDS);
      if (products.length) m.products = products;
      if (isObject(v.more)) {
        const more = cards(v.more.products, MAX_MORE_CARDS);
        if (more.length) {
          const total = int(v.more.total) ?? products.length + more.length;
          m.more = { products: more, total, turn: blob(v.more.turn), followups: strings(v.more.followups, 4, 120) };
        }
      }
      const links = Array.isArray(v.links)
        ? v.links
            .map((l) => (isObject(l) ? { label: line(l.label, 80), url: sitePath(l.url) } : null))
            .filter((l): l is { label: string; url: string } => !!l && !!l.label && !!l.url)
            .slice(0, 6)
        : [];
      if (links.length) m.links = links;
      const followups = strings(v.followups, 4, 120);
      if (followups.length) m.followups = followups;
      const tools = Array.isArray(v.tools) ? v.tools.filter((t): t is string => (TOOLS as readonly string[]).includes(t as string)).slice(0, 3) : [];
      if (tools.length) m.tools = [...new Set(tools)];
      const blocks = Array.isArray(v.blocks)
        ? v.blocks
            .map((b) => (isObject(b) && (BLOCKS as readonly string[]).includes(b.type as string) ? { type: b.type as string, data: blob(b.data) } : null))
            .filter((b): b is { type: string; data: Record<string, unknown> } => !!b && !!b.data)
            .slice(0, 4)
        : [];
      if (blocks.length) m.blocks = blocks;
      const turn = blob(v.turn);
      if (turn) m.turn = turn;
      if (v.fromTool === true) m.fromTool = true;
      return m.text || products.length || blocks.length ? m : null;
    }
    default:
      return null;
  }
}

/**
 * The conversation as it will be stored: valid messages only, the newest
 * MAX_MESSAGES, then the oldest dropped until it fits MAX_CHAT_BYTES.
 * Empty when there is nothing a customer said or was told.
 */
export function cleanMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return [];
  const out = value.slice(-MAX_MESSAGES * 2).map(cleanMessage).filter((m): m is ChatMessage => !!m).slice(-MAX_MESSAGES);
  const seen = new Set<string>();
  for (const m of out) {
    while (seen.has(m.id)) m.id = messageId(null);
    seen.add(m.id);
  }
  while (out.length > 1 && JSON.stringify(out).length > MAX_CHAT_BYTES) out.shift();
  return out.some((m) => m.role === 'user' || m.role === 'bot' || m.role === 'tool') ? out : [];
}

/** The name in the chat list: the customer's first question, cut at a word, else what the chat was for. */
export function chatTitle(messages: ChatMessage[]): string {
  const first = messages.find((m) => m.role === 'user');
  const said = first ? line(first.text, 200) : '';
  if (said) {
    if (said.length <= 60) return said;
    const cut = said.slice(0, 60);
    const space = cut.lastIndexOf(' ');
    return (space > 30 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?-]+$/, '') + '…';
  }
  if (first?.image) return 'Photo search';
  if (first?.similar) return 'Similar styles';
  const tool = messages.find((m) => m.role === 'tool' && m.tool);
  return (tool && TOOL_TITLES[tool.tool!]) || 'Chat';
}

/** How many messages the list shows for a chat: what the customer and the assistant said. */
export function countMessages(messages: ChatMessage[]): number {
  return messages.filter((m) => m.role === 'user' || m.role === 'bot').length;
}
