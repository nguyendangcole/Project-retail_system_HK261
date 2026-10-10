import 'server-only';
import type { Product, Settings } from './types';
import { getCatalog } from './data/catalog';
import { handleize, imgUrl, money } from './liquid';

/**
 * The shopping assistant behind the chat bubble (components/ContactBubble.tsx,
 * POST /api/assistant).
 *
 *   AI_BACKEND_URL set → the team's FastAPI assistant (POST /api/v1/chat:
 *                        product retrieval + Qwen answer) writes the reply.
 *   otherwise, or when that call fails → a built-in assistant answers store
 *                        questions (shipping, returns, sizing, orders, codes)
 *                        and recommends products from this store's catalogue.
 *
 * Product cards always come from this store's catalogue, so every card links
 * to a real product page and can be added to the cart. When the AI backend
 * names products this store sells (its product_id is the catalogue SKU, e.g.
 * SP00140, and the store's variant SKUs are SP00140-S, SP00140-M …), those
 * become the cards; otherwise the built-in recommendation's cards stay.
 */

export interface AssistantCard {
  title: string;
  url: string;
  image: string | null;
  vendor: string;
  price: string;
  compare_at_price: string | null;
  available: boolean;
  /** Set when the product has a single variant, so the card can add it straight to the cart. */
  variant_id: number | null;
}

export interface AssistantLink {
  label: string;
  url: string;
}

export interface AssistantReply {
  reply: string;
  products: AssistantCard[];
  links: AssistantLink[];
  source: 'ai' | 'store';
}

const MAX_CARDS = 4;

export async function answer(message: string): Promise<AssistantReply> {
  const { products, settings, shop } = await getCatalog();
  const local = localAnswer(message, products, settings, shop.money_format, shop.phone, shop.email);

  const backend = process.env.AI_BACKEND_URL?.replace(/\/$/, '');
  // Store questions (shipping, returns …) have exact answers here; only product talk goes to the model.
  if (!backend || local.intent !== 'products') return local.reply;

  try {
    const res = await fetch(`${backend}/api/v1/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: message.slice(0, 500), top_k: 5 }),
      signal: AbortSignal.timeout(Number(process.env.AI_BACKEND_TIMEOUT_MS) || 25000),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`AI backend responded ${res.status}`);
    const data = (await res.json()) as { answer?: string; products?: { product_id?: string }[] };
    if (!data.answer?.trim()) throw new Error('AI backend returned an empty answer');
    const matched = storeProductsFor(data.products ?? [], products);
    const cards = matched.length ? matched.slice(0, MAX_CARDS).map((p) => toCard(p, shop.money_format)) : local.reply.products;
    return { ...local.reply, reply: data.answer.trim(), products: cards, source: 'ai' };
  } catch (err) {
    console.warn('[assistant] AI backend unavailable, using the built-in assistant:', (err as Error).message);
    return local.reply;
  }
}

// ---------------------------------------------------------------------------
// Built-in assistant
// ---------------------------------------------------------------------------

type Intent = 'greeting' | 'thanks' | 'shipping' | 'returns' | 'size' | 'order' | 'discount' | 'contact' | 'payment' | 'products';

const INTENTS: [Intent, RegExp][] = [
  ['thanks', /^(thanks?|thank you|thx|cheers|great|perfect|ok(ay)?)\b/],
  ['greeting', /^(hi|hello|hey|good (morning|afternoon|evening)|xin chao|chao)\b/],
  ['returns', /\b(return|returns|exchange|refund|send (it )?back)\b/],
  ['shipping', /\b(ship|shipping|deliver|delivery|arrive|courier)\b/],
  ['size', /\b((what|which) size|size guide|size chart|sizing|measurements?|measure|too (big|small)|true to size|runs? (big|small))\b/],
  ['order', /\b(my order|order status|track|tracking|where is my|cancel)\b/],
  ['discount', /\b(discount|coupon|promo|code|voucher|deal|deals)\b/],
  ['payment', /\b(pay|payment|cod|cash on delivery|bank transfer|card)\b/],
  ['contact', /\b(contact|phone|call|hotline|email|human|agent|someone|zalo|messenger|support)\b/],
];

/** Everyday words that say nothing about the product being asked for. */
const STOPWORDS = new Set(
  'a an the i im me my we you your to for of and or with in on at is are be do does can could would should want need looking look find show give get got have has any some something anything item items piece pieces please pls what which that this these those it its style styles recommend suggest ideas idea outfit outfits wear wearing buy shop there here more other like love nice good best new under below less than over above around about max maximum budget price priced cost vnd dong k size sizes in color colour'.split(' ')
);

/** Words → the product categories (plain tags / product types) that answer them. */
const CATEGORY_SYNONYMS: Record<string, string[]> = {
  top: ['top', 't-shirt', 'shirt', 'sweater'], tops: ['top', 't-shirt', 'shirt', 'sweater'], tee: ['t-shirt'], tees: ['t-shirt'], tshirt: ['t-shirt'],
  blouse: ['shirt', 'top'], knit: ['sweater'], knitwear: ['sweater'], jumper: ['sweater'], pullover: ['sweater'],
  jacket: ['jacket', 'blazer', 'coat', 'outerwear'], jackets: ['jacket', 'blazer', 'coat', 'outerwear'], trench: ['coat', 'outerwear'], suit: ['blazer', 'trousers'],
  pants: ['trousers', 'jeans'], trouser: ['trousers'], slacks: ['trousers'], denim: ['jeans'], bottoms: ['trousers', 'jeans', 'skirt', 'leggings-tights'],
  leggings: ['leggings-tights'], legging: ['leggings-tights'], tights: ['leggings-tights'],
  gown: ['dress'], frock: ['dress'], shoe: ['shoes'], sneaker: ['shoes'], sneakers: ['shoes'], loafer: ['shoes'], loafers: ['shoes'], footwear: ['shoes'],
  handbag: ['bag'], tote: ['bag'], purse: ['bag'], bags: ['bag'], accessories: ['bag', 'shoes'], accessory: ['bag', 'shoes'],
};

/** Occasions → categories that suit them (a preference, like a category). */
const OCCASIONS: Record<string, string[]> = {
  office: ['blazer', 'jacket', 'shirt', 'top', 'trousers', 'dress'], work: ['blazer', 'jacket', 'shirt', 'top', 'trousers', 'dress'], meeting: ['blazer', 'jacket', 'shirt', 'trousers'],
  interview: ['blazer', 'jacket', 'shirt', 'trousers'], formal: ['blazer', 'jacket', 'dress', 'trousers'], business: ['blazer', 'jacket', 'shirt', 'trousers'],
  party: ['dress', 'skirt'], date: ['dress', 'skirt'], evening: ['dress'], wedding: ['dress'], dinner: ['dress', 'shirt'],
  casual: ['t-shirt', 'top', 'jeans', 'shoes', 'sweater'], weekend: ['t-shirt', 'top', 'jeans', 'shoes', 'sweater'], everyday: ['t-shirt', 'top', 'jeans', 'sweater'],
  summer: ['t-shirt', 'top', 'dress', 'skirt'], beach: ['dress', 't-shirt'], holiday: ['dress', 't-shirt', 'bag'], travel: ['t-shirt', 'jeans', 'bag', 'shoes'],
  winter: ['coat', 'jacket', 'outerwear', 'sweater'], cold: ['coat', 'jacket', 'outerwear', 'sweater'], warm: ['coat', 'jacket', 'outerwear', 'sweater'],
  autumn: ['coat', 'jacket', 'outerwear', 'sweater', 'blazer'], fall: ['coat', 'jacket', 'outerwear', 'sweater', 'blazer'], rain: ['coat', 'jacket', 'outerwear'],
  gift: ['bag', 'sweater', 'shirt'],
};

const MENS = new Set(['men', 'man', 'mens', 'male', 'guy', 'guys', 'him', 'his', 'husband', 'boyfriend']);
const WOMENS = new Set(['women', 'woman', 'womens', 'female', 'ladies', 'lady', 'her', 'wife', 'girlfriend']);
/** Colour words a shopper may ask for even when nothing in stock has them. */
const COLOR_WORDS = new Set('black white cream ivory beige camel brown tan khaki olive green navy blue denim gray grey charcoal red burgundy wine pink blush purple lilac yellow mustard orange gold silver'.split(' '));
const SIZES = new Set(['xs', 's', 'm', 'l', 'xl', 'xxl', '38', '39', '40', '41', '42']);

function detectIntent(text: string): Intent {
  for (const [intent, re] of INTENTS) if (re.test(text)) return intent;
  return 'products';
}

/** "under 800k", "below 1.5m", "< 500,000", "max 600000" → a price ceiling in VND. */
function priceCeiling(text: string): number | null {
  const m = text.match(/(?:under|below|less than|max(?:imum)?|up to|<|budget(?: of| is)?)\s*([\d.,]+)\s*(k|m|million|tr|trieu|vnd|₫|d|dong)?\b/);
  if (!m) return null;
  let n = Number(m[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = m[2] ?? '';
  if (unit === 'k') n *= 1_000;
  else if (['m', 'million', 'tr', 'trieu'].includes(unit)) n *= 1_000_000;
  else if (n < 10_000) n *= 1_000; // "under 800" almost always means 800k
  return n;
}

const isBest = (p: Product) => p.tags.some((t) => t.toLowerCase() === 'best-seller');
const categoriesOf = (p: Product) =>
  new Set([handleize(p.type), ...p.tags.filter((t) => !/^(size|color|colour|brand|mau)-/i.test(t) && !['new', 'best-seller'].includes(t.toLowerCase())).map(handleize)]);
const colorsOf = (p: Product) => new Set(p.variants.flatMap((v) => v.options.map(handleize)));
const wordsOf = (p: Product) => new Set(handleize(`${p.title} ${p.vendor} ${p.summary}`).split('-'));
const isMens = (p: Product) => p.collection_handles.includes('mens') || /\bmen'?s\b/i.test(p.title);

interface Request {
  categories: string[];
  occasion: string[];
  colors: string[];
  sizes: string[];
  gender: 'mens' | 'womens' | null;
  attributes: string[];
  ceiling: number | null;
  words: string[];
}

function parse(text: string, products: Product[]): Request {
  const allCategories = new Set(products.flatMap((p) => [...categoriesOf(p)]));
  const allColors = new Set(products.flatMap((p) => [...colorsOf(p)]));
  const singular = (w: string) => (allCategories.has(w) ? w : allCategories.has(w.replace(/(es|s)$/, '')) ? w.replace(/(es|s)$/, '') : w.replace(/s$/, ''));

  const ceiling = priceCeiling(text);
  const cleaned = text.replace(/t[- ]?shirts?/g, ' tee ').replace(/(under|below|less than|max(imum)?|up to|<|budget( of| is)?)\s*[\d.,]+\s*(k|m|million|tr|trieu|vnd|₫|d|dong)?\b/g, ' ');
  const words = handleize(cleaned).split('-').filter(Boolean);
  const req: Request = { categories: [], occasion: [], colors: [], sizes: [], gender: null, attributes: [], ceiling, words: [] };
  for (const w of words) {
    if (MENS.has(w)) req.gender = 'mens';
    else if (WOMENS.has(w)) req.gender = 'womens';
    else if (SIZES.has(w) && (w.length > 1 || /\bsize\s+[a-z]\b/.test(text) || /\b[sml]\b/.test(text))) req.sizes.push(w);
    else if (CATEGORY_SYNONYMS[w]) req.categories.push(...CATEGORY_SYNONYMS[w]);
    else if (allCategories.has(singular(w))) req.categories.push(singular(w));
    else if (OCCASIONS[w]) req.occasion.push(...OCCASIONS[w]);
    else if (allColors.has(w) || COLOR_WORDS.has(w)) req.colors.push(w === 'grey' ? 'gray' : w);
    else if (!STOPWORDS.has(w) && w.length > 2) req.attributes.push(w);
    if (!STOPWORDS.has(w)) req.words.push(w);
  }
  req.categories = [...new Set(req.categories)];
  req.occasion = [...new Set(req.occasion)];
  return req;
}

interface Pick {
  products: Product[];
  /** What had to be dropped to find anything, for an honest reply. */
  relaxed: ('color' | 'attributes' | 'size')[];
}

function recommend(products: Product[], req: Request): Pick {
  const base = products.filter(
    (p) =>
      p.available &&
      (!req.ceiling || p.price / 100 <= req.ceiling) &&
      (!req.gender || (req.gender === 'mens' ? isMens(p) : !isMens(p)))
  );
  const wanted = req.categories.length ? req.categories : req.occasion;
  const run = (useColor: boolean, useAttr: boolean, useSize: boolean) =>
    base
      .filter((p) => !wanted.length || wanted.some((c) => categoriesOf(p).has(c)))
      .filter((p) => !useColor || !req.colors.length || req.colors.some((c) => colorsOf(p).has(c)))
      .filter((p) => !useSize || !req.sizes.length || p.variants.some((v) => v.available && v.options.some((o) => req.sizes.includes(o.toLowerCase()))))
      .map((p) => {
        const words = wordsOf(p);
        const attr = req.attributes.filter((a) => words.has(a) || [...words].some((w) => w.length > 3 && w.startsWith(a))).length;
        // An exact category beats an occasion-level match; the first category asked for leads.
        const catRank = req.categories.length ? Math.max(0, ...req.categories.map((c, i) => (categoriesOf(p).has(c) ? req.categories.length - i : 0))) : 0;
        return { p, s: attr * 10 + catRank * 2 + (isBest(p) ? 1 : 0), attr };
      })
      .filter((x) => !useAttr || !req.attributes.length || x.attr > 0 || wanted.length > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.p);

  const nothingAsked = !wanted.length && !req.colors.length && !req.attributes.length && !req.sizes.length;
  if (nothingAsked && !req.ceiling && !req.gender) return { products: [], relaxed: [] };

  let found = run(true, true, true);
  if (found.length) return { products: found, relaxed: [] };
  if (req.sizes.length && (found = run(true, true, false)).length) return { products: found, relaxed: ['size'] };
  if (req.colors.length && (found = run(false, true, true)).length) return { products: found, relaxed: ['color'] };
  return { products: [], relaxed: [] };
}

/** The backend's products (by SKU, in its ranking order) that this store sells and has in stock. */
function storeProductsFor(found: { product_id?: string }[], products: Product[]): Product[] {
  const bySku = new Map<string, Product>();
  for (const p of products) {
    for (const v of p.variants) {
      const code = v.sku?.split('-')[0]?.toUpperCase();
      if (code && !bySku.has(code)) bySku.set(code, p);
    }
  }
  const picked = found
    .map((f) => bySku.get(String(f.product_id ?? '').trim().toUpperCase()))
    .filter((p): p is Product => !!p && p.available);
  return [...new Set(picked)];
}

function toCard(p: Product, moneyFormat: string): AssistantCard {
  const onSale = p.compare_at_price > p.price;
  return {
    title: p.title,
    url: p.url,
    image: p.featured_image ? imgUrl(p.featured_image, 'medium') : null,
    vendor: p.vendor,
    price: money(p.price, moneyFormat),
    compare_at_price: onSale ? money(p.compare_at_price, moneyFormat) : null,
    available: p.available,
    variant_id: p.variants.length === 1 && p.variants[0].available ? p.variants[0].id : null,
  };
}

function lines(text: unknown): string {
  return String(text ?? '').replace(/\s*\n\s*/g, ' ').trim();
}

export function localAnswer(
  message: string,
  products: Product[],
  settings: Settings,
  moneyFormat: string,
  phone: string,
  email: string
): { intent: Intent; reply: AssistantReply } {
  const text = message.toLowerCase().normalize('NFC').trim();
  const intent = detectIntent(text);
  const threshold = Number(settings.free_shipping_threshold) || 0;
  const freeShipping = threshold ? money(threshold * 100, moneyFormat) : null;
  const reply = (r: Partial<AssistantReply> & { reply: string }): { intent: Intent; reply: AssistantReply } => ({
    intent,
    reply: { products: [], links: [], source: 'store', ...r },
  });

  switch (intent) {
    case 'greeting':
      return reply({
        reply: 'Hi! I’m the MODA assistant. Tell me what you’re shopping for — an occasion, a colour, a budget — and I’ll pull a few pieces for you. I can also help with sizing, shipping and returns.',
      });
    case 'thanks':
      return reply({ reply: 'You’re welcome! Anything else I can help you find?' });
    case 'shipping':
      return reply({
        reply:
          (lines(settings.pdp_shipping_text) || 'We deliver nationwide in 2–4 business days.') +
          (freeShipping ? ` Orders from ${freeShipping} ship free; below that, standard shipping is 30,000₫.` : ''),
        links: [{ label: 'Shipping & returns policy', url: '/pages/returns-policy' }],
      });
    case 'returns':
      return reply({
        reply: 'You can return or exchange unworn items with their tags within 7 days of delivery. Contact us with your order number and we’ll arrange it; refunds are sent within 5 business days of receiving the item.',
        links: [{ label: 'Returns & exchanges policy', url: '/pages/returns-policy' }],
      });
    case 'size':
      return reply({
        reply: 'Every product page has a Size guide next to the size buttons, with chest, waist and height measurements for each size. Our fits are true to size — if you’re between sizes, size up for a relaxed fit or down for a closer one.',
        links: [{ label: 'Browse all products', url: '/collections/all' }],
      });
    case 'order':
      return reply({
        reply: 'You can see your orders and their status under My account. If you checked out as a guest, reply with your order number to our team and we’ll look it up.',
        links: [
          { label: 'My account', url: '/account' },
          { label: 'Contact us', url: '/pages/contact' },
        ],
      });
    case 'discount':
      return reply({
        reply: `Use code SALE10 for 10% off your first order${freeShipping ? `, and orders from ${freeShipping} ship free` : ''}. Everything currently on sale is in our Sale collection.`,
        links: [{ label: 'Shop the sale', url: '/collections/sale' }],
      });
    case 'payment':
      return reply({
        reply: 'At checkout you can pay cash on delivery (COD) or by bank transfer. Transfer details are shown on your order confirmation.',
        links: [{ label: 'Go to cart', url: '/cart' }],
      });
    case 'contact':
      return reply({
        reply: `Our team is happy to help${phone ? ` — call ${phone}` : ''}${email ? `${phone ? ' or' : ' —'} email ${email}` : ''}. You can also send us a message and we’ll reply within one business day.`,
        links: [{ label: 'Contact page', url: '/pages/contact' }],
      });
    default:
      break;
  }

  // Product recommendations.
  const req = parse(text, products);
  const pick = recommend(products, req);
  const budget = req.ceiling ? ` under ${money(req.ceiling * 100, moneyFormat)}` : '';

  if (!pick.products.length) {
    const nothingAsked = !req.categories.length && !req.occasion.length && !req.colors.length && !req.attributes.length && !req.sizes.length && !req.ceiling && !req.gender;
    return reply({
      reply: nothingAsked
        ? 'Tell me what you’re looking for — for example “a black dress for a party”, “shirts for work under 600k” or “white sneakers in size 40” — and I’ll find it.'
        : `I couldn’t find a match for that${budget} in our current collection. Try something like “black dress”, “shirt for work” or “sneakers under 1.5m” — or browse our newest arrivals.`,
      links: [
        { label: 'New arrivals', url: '/collections/new-arrivals' },
        { label: 'All products', url: '/collections/all' },
      ],
    });
  }

  const count = pick.products.length;
  const note = pick.relaxed.includes('color')
    ? `I don’t have that in ${req.colors.join(' or ')} right now, but here ${count === 1 ? 'is a close match' : 'are close matches'}${budget}:`
    : pick.relaxed.includes('size')
      ? `That size is sold out in these, but here ${count === 1 ? 'is what I found' : 'is what I found'}${budget}:`
      : null;
  const cards = pick.products.slice(0, MAX_CARDS).map((p) => toCard(p, moneyFormat));
  const searchUrl = `/search?type=product&q=${encodeURIComponent(req.words.join(' ') || text)}`;
  return reply({
    reply:
      note ??
      (count === 1
        ? `I found one piece that fits${budget}:`
        : count > MAX_CARDS
          ? `Here are my top ${MAX_CARDS} of ${count} pieces${budget}:`
          : `Here are ${count} pieces${budget} I think you’ll like:`),
    products: cards,
    links: count > MAX_CARDS ? [{ label: `See all ${count}`, url: searchUrl }] : [],
  });
}
