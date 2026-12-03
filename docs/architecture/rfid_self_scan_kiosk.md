# MODA — RFID self-scan kiosk and in-store AI assistant

Spec for extending MODA to RFID. A shopper places an item on a reader, a screen (touchscreen or tablet) shows the product, and the team's AI assistant is embedded on that same screen to give advice.

Vietnamese version: [rfid_self_scan_kiosk.vi.md](rfid_self_scan_kiosk.vi.md).

This spec builds on what already exists:

| Existing piece | Where | Reused by the kiosk for |
| --- | --- | --- |
| Catalogue by SKU (`products`, `variants.sku`, `variants.barcode`, `inventory_quantity`) | `apps/storefront/supabase/schema.sql` | Looking a product up from an RFID tag |
| Assistant in page mode (`ContactBubble` + `embedded`, `mode() = 'page'`) | `apps/storefront/docs/ASSISTANT-WORKSPACE.md` § 3.3 | The chat embedded on the kiosk |
| *Find my size* and *Talk to a person* tools | `POST /api/assistant/tools/<tool>` | Buttons on the product screen |
| AI chat (retrieval + Qwen), photo search | FastAPI backend `POST /api/v1/chat`, `POST /api/v1/search/image` | Advice replies |
| Store policy knowledge RAG | Backend `POST /api/v1/search/knowledge`, `data/knowledge/so_tay_chinh_sach_moda_store.md` (on `main`) | Answers on returns, warranty, RFID tags |

The store policy handbook (§ 1.1) already sets the rule: **every item carries an RFID tag on its label, holding the SKU, the size and a unique ID for that individual piece**. The tag's anti-theft function is disabled at checkout, but the tag stays on the item. This spec keeps those rules.

---

## 1. Goals and scope

### 1.1 Why

| In-store problem | What the kiosk does |
| --- | --- |
| Shoppers have to find a staff member to ask "do you have this in M?" or "does it come in other colours?" | One scan shows stock by size and colour in this store |
| The label shows only the price: no fabric, care instructions or styling ideas | The screen shows the same detail as the website |
| The AI assistant only exists on the website; shoppers in the store never use it | The same assistant, already knowing which item the shopper is holding |
| Not enough staff to advise shoppers at peak hours | Shoppers serve themselves and call staff only when they need to |

### 1.2 In scope

- Shoppers scan one or a few items themselves and see product details, stock, and other sizes and colours.
- An embedded AI assistant that knows which items were scanned.
- Calling a staff member from the kiosk.
- A QR code that opens the product on the shopper's phone (to keep browsing or buy online).
- A simulator mode for development and demos without hardware.

### 1.3 Out of scope (this phase)

- **Self-checkout**: needs payment, EAS (anti-theft) deactivation and fraud prevention.
- **Writing or encoding tags**: the kiosk only *reads*; it never writes or kills a tag.
- A stock-take app for staff, smart mirrors in fitting rooms (see § 11).

---

## 2. Decisions

| Question | Decision | Why |
| --- | --- | --- |
| RFID type | **UHF RFID, EPC Gen2 (ISO 18000-63)**, in the band allowed in Vietnam (920–923 MHz; to be confirmed with the reader supplier) | The standard in fashion retail: cheap tags, many tags read at once, and it matches the handbook (whole-basket checkout, fast stock checks). NFC/HF reads one tag at a few centimetres and cannot do stock-takes. |
| Kiosk reader | **A short-range desktop reader** (tray or pad, low power) inside a shielded tray | UHF reads several metres away; the kiosk must read only the item placed on it, not the stock hanging nearby (§ 4.3). |
| Screen | **A full-screen web app**, one codebase for both touchscreens (PC / mini PC) and tablets | Reuses the storefront and the existing assistant; changing hardware does not mean rewriting the app. |
| Connecting the reader to the page | **Three modes, one event format** (§ 4.2): keyboard emulation (HID), local bridge (WebSocket), simulator | HID works out of the box with no driver; the bridge allows filtering by signal strength; the simulator lets the team work without a reader. |
| Tag → product | **An `rfid_tags` table** mapping each EPC to a variant (`variant_id`), with the status of that piece | The handbook needs *per-piece* identification (sale date, returns). Decoding SGTIN-96 → GTIN → `variants.barcode` is only a fallback. |
| In-store stock | **Count tags** with `status = 'in_store'` per variant and store | This is RFID's main benefit: stock counted piece by piece, not typed in by hand. `inventory_quantity` stays the online stock. |
| Kiosk assistant | **The same assistant and API** (`POST /api/assistant`), plus a `scanned` field (§ 6.2) | No second chatbot to maintain; every improvement to the web assistant reaches the kiosk. |
| Shopper session | **No sign-in, nothing kept.** After 90 seconds without interaction, the conversation is cleared and the screen returns to idle | The kiosk is shared; the next shopper must not see the previous one's conversation. |
| Language | **Vietnamese by default, with a switch to English** | Most in-store shoppers are Vietnamese; the storefront is in English (`GLOSSARY.md`), so the kiosk screens need translations. |
| How it is built | As in the storefront: **server-rendered markup + plain JavaScript** (`public/kiosk.js`), no client-side React | Follows `PORTING.md` and assistant v2/v3. |

---

## 3. Architecture

```
  ┌─────────────────── In store ───────────────────┐      ┌─────────── Server ─────────────┐
  │                                                │      │                                │
  │  UHF tag on the label                          │      │  Storefront (Next.js)          │
  │        │ 920–923 MHz                           │      │   /kiosk            (page)     │
  │        ▼                                       │      │   /api/kiosk/scan   (tag look- │
  │  Desktop reader (shielded tray)                │      │                      up)       │
  │        │ USB (HID) │ USB/BT (SDK)              │HTTPS │   /api/kiosk/staff  (call      │
  │        ▼           ▼                           │◀────▶│                      staff)    │
  │  Kiosk browser ◀── WebSocket ── RFID bridge    │      │   /api/assistant    (chat)     │
  │  (full screen)      localhost                  │      │        │                       │
  │   ├ product screen                             │      │        ▼                       │
  │   └ embedded assistant                         │      │  PostgreSQL (Supabase)         │
  │                                                │      │   products, variants,          │
  └────────────────────────────────────────────────┘      │   rfid_tags, kiosks,           │
                                                          │   kiosk_scans                  │
                                                          │        │                       │
                                                          │        ▼                       │
                                                          │  AI backend (FastAPI)          │
                                                          │   /api/v1/chat                 │
                                                          │   /api/v1/search/knowledge     │
                                                          └────────────────────────────────┘
```

One scan, end to end:

```
Shopper places a jacket on the tray
  → the reader reads the EPC (several times a second)
  → kiosk.js filters noise; the item counts as placed after ~0.5 s (§ 4.3)
  → POST /api/kiosk/scan { epcs }
  → server: rfid_tags → variant → product + in-store stock
  → product screen is shown (target: < 1 s from placing the item)
  → the assistant receives `scanned` with every following message
The shopper lifts the item off: it leaves the screen as soon as it counts as lifted (§ 4.3 rule 4). The next item on the tray takes its place, and an empty tray goes back to the start screen; the chat and the language stay until the session times out.
```

---

## 4. Hardware and reading tags

### 4.1 Set-ups

| Set-up | Devices | Pros | Cons | Use for |
| --- | --- | --- | --- | --- |
| **A. Touchscreen + USB reader** | 21–32" touchscreen + mini PC (or an all-in-one), desktop UHF reader over USB | Stable, large readable screen, fixed position | Most expensive; needs floor space and power | The main kiosk on the shop floor |
| **B. Tablet + Bluetooth / USB-OTG reader** | 10–11" Android tablet, handheld or sled UHF reader | Cheap, flexible, can sit near the fitting rooms | Small screen; iPad has no Web Serial/HID, so it needs a bridge app | Secondary spots, fitting rooms, demos |
| **C. Network reader + antenna** | Fixed reader (Ethernet, LLRP or the vendor's REST API) + near-field antenna inside the kiosk | One reader for several kiosks; central management | Complex and expensive; a server must route events to the right kiosk | Rolling out to many stores |

**Recommended for the project:** start with **A using a USB reader in HID mode** (a laptop can stand in for the mini PC). Set-up B uses the same code, so it can be added later.

Reader requirements:

- EPC Gen2, in a band allowed in Vietnam.
- Adjustable transmit power (to cut the read range to about 10–30 cm).
- Both a keyboard emulation (HID) mode **and** an SDK / serial port that reports RSSI (signal strength).
- At least a few dozen tags per second (shoppers may place several items).

### 4.2 Three input modes, one event format

Every mode produces the same event in `kiosk.js`:

```js
{ type: 'tags', source: 'hid' | 'bridge' | 'sim', tags: [{ epc: 'E280...', rssi: -48, antenna: 1, seen: 1729651200123 }] }
```

| Mode | How it works | Notes |
| --- | --- | --- |
| `hid` | The reader "types" the EPC as hex followed by Enter, like a keyboard. `kiosk.js` listens for keys at document level, groups characters that arrive quickly (< 30 ms apart) into one code, and checks the format (24 hex characters for EPC-96) | No driver needed. No RSSI, so it only works with a well-shielded tray. The chat input must never receive these characters. |
| `bridge` | A small process on the kiosk machine (Python or Node) reads the reader through its SDK / serial port and publishes events on `ws://127.0.0.1:8765` | Has RSSI, antenna and start/stop; supports Android tablets and Bluetooth readers. Listens on localhost only. |
| `sim` | A simulator panel (only when `KIOSK_SIMULATOR=1`) lists the catalogue's SKUs; tap to "place" or "lift" a piece | For development, automated tests and demos without hardware. |

Chromium browsers can also read a reader directly through Web Serial / WebHID without a bridge. This is only an option: it does not work on Safari / iPad and needs the user to grant permission.

### 4.3 Read only the item placed on the tray

UHF can read tags several metres away, so the kiosk can easily "see" stock hanging nearby. The defences, in order:

1. **Physical:** a tray or pocket lined with metal on the base and sides, antenna facing up; the lowest transmit power that still reads tags in the tray reliably.
2. **Signal strength:** reads weaker than `KIOSK_RSSI_MIN` (starting at −55 dBm, calibrated on site) are stock hanging nearby and are ignored.
3. **Dwell (no accidental swipes):** an EPC counts as "present" only when it keeps being read for ≥ 500 ms, at least 3 times, with no pause longer than 600 ms. An item swept across the tray is read strongly but for only a fraction of a second, so it does not change the screen.
4. **Removal:** an EPC counts as "lifted" when it has not been read for 1.5 seconds; lifting and replacing an item within that time does not change the screen. When reads arrive in bursts (a relay over a busy Wi-Fi, a throttled reader tab), the pause of rule 3 and this time stretch to 2.5 bursts, so an item lying still is neither a swipe nor lifted between them.
5. **Several tags:** if > 1 EPC is stable, show them all (up to 4) as cards to choose from; if > 4, show "Please place up to 4 items".
6. **Exclusion:** EPCs whose status is not a sellable item (hanger tags, test tags) are ignored.

The thresholds live in a constants block at the top of `public/kiosk.js` and in the bridge's `.env`, so they can be tuned during installation. Rules 2–4 apply to every reader that streams reads (the relay from `/kiosk/reader`, the NHR reader over Web Bluetooth, the bridge, and the simulator, which can also play a swipe and stock hanging nearby); while a reader reconnects, missing reads count as neither a lift nor a swipe, and the same goes for a relay that goes silent: `/kiosk/reader` also sends an empty batch every 300 ms while it reads nothing (`beats`), so if nothing arrives at all, the reads are being held up on the way, not lifted. This happens when the server stops for ~2 s to reload the catalogue, for 3–13 s while `next dev` compiles a route, or when Wi-Fi drops for a moment. The kiosk waits up to 20 s in that case. If the reader page is gone while the server is still running, the server reports it as `none` within ~9 s and the kiosk stops waiting; a keyboard-mode (HID) reader reports neither signal strength nor removal, so it relies on rule 1. The reader log (`/kiosk?log=1`, or the simulator sheet) shows each decision for demonstrations.

### 4.4 Tag encoding (EPC)

- **Recommended:** SGTIN-96 (GS1): EPC = company prefix + item reference (one per variant: style + colour + size) + a serial number for each piece. This is how a tag "holds the SKU, the size and a unique ID", as the handbook describes.
- The server **does not depend** on the encoding: it looks up `rfid_tags.epc` first. Only when that fails, and the EPC is a valid SGTIN-96, does it decode the GTIN and compare it with `variants.barcode`.
- Test data: a `seed:rfid` script generates fake EPCs (a few pieces for each variant of the 50 MODA SKUs) and prints the list, to stick on or encode onto real tags once an encoder is available.

---

## 5. Data

### 5.1 New tables

```sql
create table if not exists stores (
  id     text primary key,                -- 'hcm-q1'
  name   text not null
);

create table if not exists rfid_tags (
  epc         text primary key,           -- hex, upper case
  variant_id  bigint not null references variants(id) on delete cascade,
  store_id    text references stores(id),
  status      text not null default 'in_store'
              check (status in ('in_store', 'sold', 'returned', 'transfer', 'void')),
  encoded_at  timestamptz not null default now(),
  sold_at     timestamptz,
  order_id    bigint references orders(id)
);
create index if not exists rfid_tags_variant_idx on rfid_tags (variant_id, store_id, status);

create table if not exists kiosks (
  id          text primary key,           -- 'hcm-q1-floor-1'
  store_id    text not null references stores(id),
  name        text not null,
  token_hash  text not null,              -- hash of KIOSK_TOKEN
  active      boolean not null default true
);

create table if not exists kiosk_scans (
  id          bigserial primary key,
  kiosk_id    text not null references kiosks(id),
  session_id  text not null,              -- random, renewed each time the kiosk returns to idle
  epc         text,
  variant_id  bigint,
  scanned_at  timestamptz not null default now()
);
```

RLS is enabled on every table with no public policies, like the existing tables; only the server (service role) reads and writes.

### 5.2 Rules

- **In-store stock** for a variant = the number of `rfid_tags` with `status = 'in_store'` and the kiosk's `store_id`.
- **Online stock** stays `variants.inventory_quantity`; the kiosk shows the two separately.
- A tag with `status = 'sold'` (a shopper scanning something they already bought) still shows the product, but **never** `sold_at`, `order_id` or any customer data. Those fields are for the customer service desk only (returns process, handbook § 2).
- `kiosk_scans` holds no personal data; it is only used for statistics (§ 9).

---

## 6. API

### 6.1 Storefront

Every kiosk endpoint requires the header `Authorization: Kiosk <KIOSK_TOKEN>`; the server checks `kiosks.token_hash` to identify the kiosk and its store. Missing or wrong token → `401`. Rate-limited per kiosk (reusing `lib/rate-limit.ts`).

| Endpoint | Request | Response (200) |
| --- | --- | --- |
| `POST /api/kiosk/scan` | `{ session_id, epcs: [{ epc, rssi? }] }` (up to 20) | `{ items: [{ epc, status, product: AssistantCard, variant: { id, sku, size, colour }, stock_here: [{ size, colour, count }], stock_online: boolean, related: AssistantCard[] }], unknown: string[] }` |
| `GET /api/kiosk/product/<handle>` | — | Same as one `items` entry, without `epc`; used when the shopper picks another colour or size on screen |
| `POST /api/kiosk/staff` | `{ session_id, sku?, reason: 'size' \| 'fitting_room' \| 'question' \| 'other', note? }` | `{ ok: true, reply }`. Written to `contact_messages` (type `kiosk`) so no new system is needed; a later phase pushes real-time notifications to staff devices |

`AssistantCard` is the assistant's existing product card type (`toCard` in `lib/assistant.ts`), so the kiosk screen and the chat show products the same way.

### 6.2 Assistant: scanned-product context

`POST /api/assistant` accepts one more optional field:

```json
{ "message": "What trousers go with this jacket?",
  "history": [],
  "scanned": [{ "sku": "SP00140-M", "handle": "linen-blazer" }],
  "channel": "kiosk" }
```

- The server accepts `scanned` only when the request carries a valid kiosk token (the website never sends it).
- `scanned` resolves "this", "this jacket", "the second one". When the AI backend is called, the question is rewritten with the product name (the same way v2 rewrites follow-ups) and `product_ids` are sent as context.
- `channel: 'kiosk'` lets the assistant answer for the store setting: "2 left in size M in this store", "the fitting rooms are at the end of aisle B", and offer *Call staff* instead of *Add to cart*.
- Policy questions (returns, warranty, "I cut the RFID tag off, can I still return it?") go to the knowledge RAG `POST /api/v1/search/knowledge` when the AI backend is available; otherwise the built-in assistant answers from the store settings, as it does today.

### 6.3 RFID bridge (localhost)

| Channel | Content |
| --- | --- |
| `ws://127.0.0.1:8765` → page | `{ type: 'tags', tags: [...] }` (§ 4.2), `{ type: 'status', reader: 'connected' \| 'disconnected', model, power_dbm }` |
| Page → bridge | `{ type: 'start' }`, `{ type: 'stop' }` (stop reading while on the settings screen) |

The bridge has **no** command to write, lock or kill a tag. The reader's access password is set so the kiosk cannot write.

---

## 7. Screens

### 7.1 States

| State | Content | Goes to |
| --- | --- | --- |
| **Idle** | Animation pointing at the tray: "Place an item on the tray to see its details". Buttons: *Ask the assistant* (chat without scanning), *Call staff*, VI/EN | Tag read → *Product*; tap *Ask the assistant* → *Chat* |
| **Reading** | A small spinner on the on-screen tray (only after > 300 ms) | Result → *Product*; not recognised → *Not recognised* |
| **Product** | One product (§ 7.2), or 2–4 products as cards to pick from or compare | Another item scanned → update; timeout → *Idle* |
| **Not recognised** | "We couldn't recognise this item. Place the label flat on the tray, or call staff." | Scan again / call staff |
| **Disconnected** | Reader lost: "The reader is paused — you can still ask the assistant". Network lost: idle screen with a notice only | Reconnected → previous state |

**Timeout:** after 90 seconds with no touch and no tag on the tray, show "Are you still there?" for 10 seconds, then clear the conversation and `sessionStorage`, create a new `session_id`, and return to *Idle*.

### 7.2 Product screen

```
Landscape ≥ 1280 px (kiosk)
┌───────────────────────────────────────────┬─────────────────────────────┐
│ [large photo, swipe for more]             │  MODA Assistant     [VI|EN] │
│                                           │ ─────────────────────────── │
│ Linen blazer                              │  Viewing: Linen blazer      │
│ 1,290,000₫  (was 1,590,000₫)              │  · Beige · M                │
│ Colour:  ● Beige  ○ Black  ○ Moss green   │                             │
│ Sizes in this store:                      │  [What goes with this?]     │
│   S ✓ 3   M ✓ 1   L ✕   XL ✓ 2           │  [Which size am I?]         │
│   (Online: in stock)                      │  [Other colours?]           │
│ Fabric · Care   (expand)                  │  [Returns policy]           │
│                                           │                             │
│ WEAR IT WITH  [card] [card] [card]        │                             │
│                                           │                             │
│ [📏 Find my size] [🙋 Call staff] [▣ QR] │ [🎤] [Ask the assistant…][➤]│
└───────────────────────────────────────────┴─────────────────────────────┘
          ~ 60 %                                      ~ 40 %

Portrait tablet (< 900 px): product on top; the assistant is a sheet pulled
up from the bottom (collapsed to just the input + suggestion chips).
```

- **Sizes in this store** come from `stock_here`; "Only 1 left" when the count is 1. Tapping a sold-out size or colour: "Size L is sold out in this store. Order online, or ask staff to check the stockroom" (handbook FAQ 11: transfer from the warehouse in 2–3 days).
- **Wear it with**: from the backend's recommendations when available, otherwise from the same collection.
- **QR code** opens `/products/<handle>?variant=<id>&utm_source=kiosk` on the shopper's phone. There is no *Add to cart* on the kiosk because there is no checkout here.
- **Find my size** opens the existing *Find my size* tool in the chat, tied to the product on screen.
- **Call staff** asks for a reason (4 buttons), sends `POST /api/kiosk/staff`, and shows "A staff member will be with you shortly".

### 7.3 Embedded assistant

- Reuses `ContactBubble` in page mode (`embedded`), plus `data-kiosk`, so that `assistant.js`:
  - does not use `localStorage` (the style profile is off on the kiosk) and does not remember the layout;
  - sends `scanned` and `channel` with every message;
  - hides *Photo search* and camera-based *Colour match* (no photographing shoppers on a shared device);
  - hides *Track my order* (it needs an email and order number, which should not be typed on a public machine) and offers the QR code to open it on the phone instead.
- When a new item is scanned, the chat inserts a system note "Viewing: …" instead of clearing the history, so the shopper can ask "how does it compare with the last one?".
- Suggestion chips follow the product: a sold-out size → "Where can I get size L?"; on sale → "How long is the sale on?".

### 7.4 Touch and accessibility

- Touch targets at least 48 × 48 px with ≥ 8 px between buttons; body text ≥ 18 px on the kiosk screen.
- The on-screen keyboard must type Vietnamese: tablets use the OS keyboard; a kiosk PC needs an on-screen keyboard with Telex/VNI (or runs Android / ChromeOS). Voice input (🎤) is optional, in a later phase.
- No two-finger or long-press gestures for core features; every feature has a button.
- Contrast meets WCAG AA; on portrait screens the main controls sit in the lower half so shorter people and wheelchair users can reach them.
- The browser runs in kiosk mode (Chrome `--kiosk`, Android screen pinning or a device management app), blocking the address bar, right-click and downloads.

---

## 8. Security and privacy

| Risk | Mitigation |
| --- | --- |
| Someone calls the kiosk API from outside | One token per kiosk, stored hashed; revocable (`active = false`); rate limits |
| The next shopper sees the previous one's conversation | Session cleared on timeout; no `localStorage`; no sign-in on the kiosk |
| Purchase history leaking through a sold tag | The kiosk API never returns `sold_at`, `order_id` or customer data |
| RFID tags tracking shoppers after they leave | The EPC is only a product code + serial, never linked to a shopper on the kiosk; the handbook already tells shoppers they can cut the tag once they are sure they are keeping the item |
| The kiosk overwriting or destroying tags | The bridge has no write commands; the reader has an access password; HID readers only read |
| Face photos on a public device | Camera-based tools are off on the kiosk |

---

## 9. Evaluation

| Metric | How it is measured | Starting target |
| --- | --- | --- |
| Read accuracy | In test sessions: times the screen shows the right item / times an item is placed (in the tray, with stock hanging 0.5–1 m away) | ≥ 98 %, with no reads of nearby stock |
| Time to display | From a stable read to the screen finishing rendering (logged in `kiosk.js`) | p95 < 1 s |
| Usage | Sessions, scans and chat messages per session (`kiosk_scans` + assistant log) | — |
| Self-service rate | Sessions with chat but no *Call staff* | — |
| Conversion | QR scans (`utm_source=kiosk`) and the online orders that follow | — |
| Usability | SUS questionnaire after 5–10 people do 3 tasks: find a size in stock, ask for styling advice, ask about the returns policy | SUS ≥ 70 |
| Answer quality | 30 questions with product context ("can this jacket go in the washing machine?") added to the existing RAG evaluation set | ≥ 85 % correct |

---

## 10. Rollout plan

| Phase | Scope | Hardware needed? |
| --- | --- | --- |
| R0 | Tables `stores`, `rfid_tags`, `kiosks`, `kiosk_scans`; `seed:rfid` script; `POST /api/kiosk/scan`, `GET /api/kiosk/product/<handle>`; `/kiosk` page with the simulator | No |
| R1 | Full product screen (§ 7.2), states and timeout; VI/EN | No |
| R2 | Embedded assistant with `scanned` + `channel`; product-specific chips; policy questions via knowledge RAG; *Call staff* | No |
| R3 | USB reader in HID mode; calibrate the tray, power and thresholds; measure read accuracy | Desktop reader + tags |
| R4 | RFID bridge (WebSocket, RSSI); tablet + Bluetooth reader set-up | Reader with an SDK |
| R5 | User testing, measure the metrics in § 9, iterate | Complete kiosk |

R0–R2 can be built on a development machine right away, so the work is not blocked on buying hardware.

**Status (2026-10-23):** the R1–R2 screens run in the storefront at `/kiosk`, tuned for an 11" iPad Air (see `apps/storefront/README.md`, *In-store kiosk*). R0 uses a demo tag registry built from the catalogue (`lib/kiosk.ts`) instead of the `rfid_tags` table. The `hid` mode is in place, so R3 only needs a reader in keyboard mode paired with the device. The kiosk token (`KIOSK_TOKEN`) is optional.

**Update (2026-11-06), getting R3 ready for the Nextwaves hardware:**

- `/kiosk/reader` (Chrome on a computer) connects the near-field desktop pad over USB (reads and **writes** tags) and the NHR-10 handheld over Bluetooth. The page is used to calibrate, register tags or write new EPCs, and relay the reads to the iPad kiosk (`/kiosk?relay=…`, SSE).
- The `rfid_tags` table (or `.data/rfid-tags.json`) replaces the demo tags once tags are registered.
- The vendor's Sense Inventory software is not used.
- Setup guide (Vietnamese): [rfid_reader_setup.vi.md](rfid_reader_setup.vi.md).

---

## 11. Later

- **Fitting room mirror / screen:** a reader in the fitting room recognises the items taken in; the shopper taps "Bring another size" and staff bring it.
- **Stock-take app for staff:** a handheld reader scans a whole rack and updates `rfid_tags.status` and `store_id`.
- **Self-checkout:** scan the whole basket, pay (VNPay-QR), mark tags `sold` and disable EAS.
- **Recommendations from in-store behaviour:** items often scanned together → styling suggestions (data from `kiosk_scans`).

---

## 12. Open questions for the team

1. Budget and the exact reader model (set-up A or B for the demo)?
2. Tag encoding: SGTIN-96 with a real GS1 prefix, or a project-specific EPC scheme?
3. Where does the kiosk go: mid-floor, near the fitting rooms, or both? (affects *Call staff* and the assistant's answers)
4. Should the kiosk show stock in other stores (needs a `store_id` on every tag)?
5. Policy questions on the kiosk: always through the knowledge RAG, or keep the built-in assistant as on the website?
6. Does the kiosk live in the storefront (route `/kiosk`) or as a separate app in `apps/`? This spec assumes the storefront, to reuse the assistant and catalogue.
