/**
 * Demo content that does not come from the product import: shop details,
 * menus, pages, blog posts, collection copy and the Theme Customizer wiring
 * from docs/DEMO-STORE.md ("Wire the collections into the theme").
 * Consumed by scripts/build-seed.mjs.
 *
 * Homepage imagery (hero, promos, category tiles, showcase, shop the look,
 * social gallery, newsletter, journal covers) is the original images the live
 * Haravan demo store (aura-booking.myharavan.com) has configured, at full size
 * (Haravan's _1024x1024 / _grande size suffixes stripped).
 */
const CDN = 'https://cdn.hstatic.net/files/200001193703/';
const img = (name) => `${CDN}file/chatgpt_image_aug_30__2026_at_${name}.png`;
const file = (name) => `${CDN}file/${name}.png`;
const article = (name) => `${CDN}article/${name}.png`;

export const shop = {
  name: 'MODA',
  description: 'Minimal everyday clothing: considered design, made to last.',
  email: 'cskh@modastore.vn',
  phone: '1900 0000',
  address: '123 Nguyen Trai St, District 1, Ho Chi Minh City',
  currency: 'VND',
  money_format: '{{amount}}₫',
  money_with_currency_format: '{{amount}}₫ VND',
};

/** Overrides applied on top of settings_schema defaults + settings_data.json. */
export const settingsOverrides = {
  // Header: no logo image, so the header shows the shop name as a wordmark.
  logo: null,

  // Hero slider (images and layout from the live store)
  hero_slide1_image: file('gpt_image_aug_29__2026_at_11_36_46_pm_b20c92ea4c0444eeb78aa34e92a6f394'),
  hero_slide1_image_mobile: file('gpt_image_aug_30__2026_at_12_59_13_am_fa7d3f7832874c96be8e7cf5e968a1b6'),
  hero_slide1_subheading: 'New collection',
  hero_slide1_heading: 'Everyday minimal style',
  hero_slide1_button_label: 'Shop now',
  hero_slide1_button_link: '/collections/new-arrivals',
  hero_slide1_text_position: 'middle-left',
  hero_slide1_text_position_mobile: 'middle-left',
  hero_slide1_text_scheme: 'light',
  hero_slide2_image: file('gpt_image_aug_30__2026_at_12_47_51_am_5444dfb0a6434f0ca3c95ca211d5ece2'),
  hero_slide2_image_mobile: file('gpt_image_aug_30__2026_at_12_55_53_am_1edc7a842eb54fe992635dc52c030812'),
  hero_slide2_subheading: 'New season designs',
  hero_slide2_heading: 'Elegance in every movement',
  hero_slide2_button_label: 'Explore now',
  hero_slide2_button_link: '/collections/all',
  hero_slide2_text_position: 'middle-left',
  hero_slide2_text_position_mobile: 'bottom-left',
  hero_slide2_text_scheme: 'light',
  hero_slide3_image: file('gpt_image_aug_30__2026_at_12_49_01_am_2d81bb789f724119b3ded25c9eeb20c7'),
  hero_slide3_image_mobile: file('gpt_image_aug_30__2026_at_12_57_35_am_b7e3b5b722864d2da9807b6671045cd8'),
  hero_slide3_subheading: 'Workwear edit',
  hero_slide3_heading: 'Define your modern style',
  hero_slide3_button_label: 'Shop the collection',
  hero_slide3_button_link: '/collections/all',
  hero_slide3_text_position: 'middle-left',
  hero_slide3_text_position_mobile: 'middle-left',
  hero_slide3_text_scheme: 'light',

  // Category tiles (rounded-square tiles and images from the live store)
  cats_shape: 'rounded',
  cat1_collection: 'womens-tops',
  cat1_image: file('7_9d259e8c31f342f7b74748a6eb0fd0a3'),
  cat1_label: 'Tops',
  cat2_collection: 'womens-bottoms',
  cat2_image: file('8_2f792f6e77f24707a52143515b650203'),
  cat2_label: 'Trousers',
  cat3_collection: 'dresses-skirts',
  cat3_image: file('9_217703ae6ec540a5b2e2cd7e9bde1213'),
  cat3_label: 'Dresses & Skirts',
  cat4_collection: 'accessories',
  cat4_image: file('10_dce4d3f7fda04d1ca7e112d5d757a005'),
  cat4_label: 'Accessories',

  // Promo banners (mosaic, images from the live store)
  promos_eyebrow: 'New collection',
  promos_title: 'Autumn Offers',
  promo1_image: file('gpt_image_aug_29__2026_at_11_42_53_pm_0d7c23b18c8e4aeeae75946a366315d5'),
  promo1_link: '/collections/all',
  promo1_link_label: 'Explore',
  promo2_image: file('gpt_image_aug_30__2026_at_12_01_20_am_cc88ae98e5fc46b1a62b6915d4f2958c'),
  promo2_link: '/collections/all',
  promo2_link_label: 'Explore',
  promo3_image: file('gpt_image_aug_30__2026_at_12_01_54_am_e98d1285c13d4f16b6d1699b80b0f1a7'),
  promo3_link: '/collections/all',
  promo3_link_label: 'Explore',

  // Homepage product tabs
  ptabs_tab1_collection: 'new-arrivals',
  ptabs_tab2_collection: 'best-sellers',
  ptabs_tab3_collection: 'sale',

  // Collection showcase (background and tile images from the live store)
  show_background: file('17_027cf9be38c4409aa1745b7b1b46594f'),
  show_title: 'Featured collections',
  show1_collection: 'womens-tops',
  show1_image: file('7_9d259e8c31f342f7b74748a6eb0fd0a3'),
  show2_collection: 'womens-bottoms',
  show2_image: file('8_2f792f6e77f24707a52143515b650203'),
  show3_collection: 'dresses-skirts',
  show3_image: file('9_217703ae6ec540a5b2e2cd7e9bde1213'),

  // Shop the look (image and pin positions from the live store; pins point
  // at the closest match in this catalogue)
  stl_image: file('gpt_image_aug_30__2026_at_12_06_27_am_9ed55411a8fc46c5949daaa6784b3572'),
  stl_pin1_product: 'leather-tote-bag',
  stl_pin1_x: '54.5', stl_pin1_y: '45',
  stl_pin2_product: 'tailored-trousers-camel',
  stl_pin2_x: '47', stl_pin2_y: '55',
  stl_pin3_product: 'tailored-blazer-charcoal',
  stl_pin3_x: '46', stl_pin3_y: '31',

  // Social gallery (posts from the live store)
  sgal_handle_text: '@moda.store',
  sgal_handle_link: 'https://www.instagram.com/',
  sgal_post1_image: file('11_468099c69cff4eb2a0e34de695b263a5'),
  sgal_post2_image: file('12_6eb8f5d1bf7b428f9ffadbf4d449c863'),
  sgal_post3_image: file('gpt_image_aug_30__2026_at_12_32_14_am_9a24522476494e118656065a3da2728d'),
  sgal_post4_image: file('15_1af80b1f0d3240eb8a8e9e8f39905d87'),
  sgal_post5_image: file('13_c94c15962daf48f39026f52ef330dd72'),
  sgal_post6_image: file('17_cbdece3257314cc0948090d27939887d'),

  // Newsletter band (background from the live store)
  nlb_background: file('gpt_image_aug_30__2026_at_12_36_48_am_6f51780eaaea442b8a974f67aa0ebdbf'),

  // Footer social icons ("Stay connected")
  social_facebook: 'https://www.facebook.com/',
  social_instagram: 'https://www.instagram.com/',
  social_tiktok: 'https://www.tiktok.com/',

  // Product page sources
  pdp_fbt_collection: 'frontpage',
  pdp_related_collection: 'frontpage',

  // Menus
  main_menu: 'main-menu',
  footer_menu_policy: 'policies',
  footer_menu_quick: 'quick-links',
  coll_category_menu: 'categories',

  // Order confirmation (bank transfer)
  checkout_bank_details:
    'Bank: Vietcombank\nAccount name: MODA Fashion Co., Ltd\nAccount number: 0123 456 789\nReference: your order number',
};

export const extraCollections = [
  { handle: 'frontpage', title: 'Featured' },
  { handle: 'sale', title: 'Sale', description: 'Limited-time prices on our most-loved pieces.' },
  { handle: 'best-sellers', title: 'Best Sellers', description: 'The pieces everyone is reaching for this season.' },
  { handle: 'womens-tops', title: "Women's Tops", description: 'Tees, silk shirts, knitwear and blazers: the foundation of a minimal wardrobe.' },
  { handle: 'dresses-skirts', title: 'Dresses & Skirts', description: 'Silk slips, maxis and midi skirts for the workweek and the weekend.' },
  { handle: 'mens', title: "Men's", description: 'Shirts, blazers, trousers and denim for the modern man.' },
  { handle: 'womens-bottoms', title: "Women's Bottoms", description: 'Wide-leg and tailored trousers with a clean, elegant line.' },
  { handle: 'accessories', title: 'Bags & Accessories', description: 'Leather bags, sneakers and loafers to finish every outfit.' },
  // Automated collection: every product tagged "new" (DEMO-STORE.md).
  { handle: 'new-arrivals', title: 'New Arrivals', description: 'Fresh designs, just landed.', rule_tags: ['new'] },
];

export const menus = [
  {
    handle: 'main-menu',
    title: 'Main menu',
    links: [
      { title: 'New Arrivals', url: '/collections/new-arrivals' },
      {
        title: 'Women',
        url: '/collections/womens-tops',
        links: [
          { title: 'Tops', url: '/collections/womens-tops', links: [
            { title: 'T-shirts', url: '/collections/womens-tops/t-shirt' },
            { title: 'Shirts', url: '/collections/womens-tops/shirt' },
            { title: 'Knitwear', url: '/collections/womens-tops/sweater' },
            { title: 'Blazers & coats', url: '/collections/womens-tops/outerwear' },
          ] },
          { title: 'Bottoms', url: '/collections/womens-bottoms', links: [
            { title: 'Trousers', url: '/collections/womens-bottoms/trousers' },
          ] },
          { title: 'Dresses & Skirts', url: '/collections/dresses-skirts', links: [
            { title: 'Dresses', url: '/collections/dresses-skirts/dress' },
            { title: 'Skirts', url: '/collections/dresses-skirts/skirt' },
          ] },
        ],
      },
      {
        title: 'Men',
        url: '/collections/mens',
        links: [
          { title: 'Tops', url: '/collections/mens', links: [
            { title: 'T-shirts', url: '/collections/mens/t-shirt' },
            { title: 'Shirts', url: '/collections/mens/shirt' },
            { title: 'Blazers', url: '/collections/mens/blazer' },
          ] },
          { title: 'Bottoms', url: '/collections/mens', links: [
            { title: 'Trousers', url: '/collections/mens/trousers' },
            { title: 'Jeans', url: '/collections/mens/jeans' },
          ] },
        ],
      },
      { title: 'Accessories', url: '/collections/accessories', links: [
        { title: 'Bags', url: '/collections/accessories/bag' },
        { title: 'Shoes', url: '/collections/accessories/shoes' },
      ] },
      { title: 'Sale', url: '/collections/sale' },
      { title: 'Journal', url: '/blogs/news' },
    ],
  },
  {
    handle: 'categories',
    title: 'Shop by category',
    links: [
      { title: 'All products', url: '/collections/all' },
      { title: 'New Arrivals', url: '/collections/new-arrivals' },
      { title: 'Best Sellers', url: '/collections/best-sellers' },
      { title: "Women's Tops", url: '/collections/womens-tops' },
      { title: 'Dresses & Skirts', url: '/collections/dresses-skirts' },
      { title: "Women's Bottoms", url: '/collections/womens-bottoms' },
      { title: "Men's", url: '/collections/mens' },
      { title: 'Bags & Accessories', url: '/collections/accessories' },
      { title: 'Sale', url: '/collections/sale' },
    ],
  },
  // Footer column 1 (theme setting footer_menu_policy) and the "Store policies"
  // list at the foot of every policy page.
  {
    handle: 'policies',
    title: 'Customer care',
    links: [
      { title: 'Shipping & delivery', url: '/pages/shipping-policy' },
      { title: 'Payment methods', url: '/pages/payment-policy' },
      { title: 'Returns & exchanges', url: '/pages/returns-policy' },
      { title: 'Warranty', url: '/pages/warranty-policy' },
      { title: 'Complaints', url: '/pages/complaints-policy' },
      { title: 'Size guide', url: '/pages/size-guide' },
      { title: 'Garment care', url: '/pages/care-guide' },
      { title: 'FAQ', url: '/pages/faq' },
    ],
  },
  // Footer column 2 (theme setting footer_menu_quick).
  {
    handle: 'quick-links',
    title: 'About MODA',
    links: [
      { title: 'About us', url: '/pages/about-us' },
      { title: 'MODA Club', url: '/pages/moda-club' },
      { title: 'MODA Laundry', url: '/pages/laundry' },
      { title: 'Alterations & repairs', url: '/pages/alterations' },
      { title: 'Journal', url: '/blogs/news' },
      { title: 'Contact us', url: '/pages/contact' },
    ],
  },
  {
    handle: 'footer',
    title: 'Footer',
    links: [
      { title: 'Search', url: '/search' },
      { title: 'About', url: '/pages/about-us' },
      { title: 'Contact', url: '/pages/contact' },
    ],
  },
  // The small links beside the copyright line (components/Footer.tsx).
  {
    handle: 'legal',
    title: 'Legal',
    links: [
      { title: 'Privacy policy', url: '/pages/privacy-policy' },
      { title: 'Terms of service', url: '/pages/terms-of-service' },
      { title: 'Legal information', url: '/pages/legal-notice' },
    ],
  },
];

// ---------------------------------------------------------------------------
// Store pages: policies, guides, services and legal notices.
//
// The figures (fees, windows, prices, response times) come from the MODA
// Store policy & customer service handbook, version 1.0, and the customer FAQ
// and website content pack written with it (data/knowledge/policy/*.pdf). The
// MODA Virtual Assistant answers policy questions from the same documents, so
// change a figure there and here together.
//
// Section headings are real <h2>/<h3>: the policy template builds its
// contents list from them. Tables sit in .rte-table so they scroll sideways
// on a phone instead of squeezing (app/store-pages.css).
// ---------------------------------------------------------------------------
const h2 = (t) => `<h2>${t}</h2>`;
const h3 = (t) => `<h3>${t}</h3>`;
const p = (...lines) => lines.map((t) => `<p>${t}</p>`).join('\n');
const ul = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
const ol = (items) => `<ol>${items.map((i) => `<li>${i}</li>`).join('')}</ol>`;
const table = (head, rows) =>
  `<div class="rte-table"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>` +
  `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
/** A two-column fact sheet: the first cell of each row is its label. */
const facts = (rows) =>
  `<div class="rte-table"><table><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</tbody></table></div>`;
const lead = (t) => `<p class="policy__lead">${t}</p>`;
const note = (t) => `<p class="policy__note">${t}</p>`;
const faq = (q, ...answer) => `<details class="faq"><summary>${q}</summary>${p(...answer)}</details>`;
const doc = (...parts) => parts.join('\n');
const link = (handle, text) => `<a href="/pages/${handle}">${text}</a>`;

/** The line under the title: which handbook a page follows, or when it last changed. */
const HANDBOOK = '<p class="policy__meta">MODA Store policy handbook, version 1.0 · effective from 1 October 2026</p>';
const updated = (date) => `<p class="policy__meta">Last updated ${date}</p>`;

const HOTLINE = '1900 0000';
const EMAIL = '<a href="mailto:cskh@modastore.vn">cskh@modastore.vn</a>';
const ASSISTANT = 'the MODA Virtual Assistant (the chat bubble on every page, or Zalo OA “MODA Store”)';

export const pages = [
  {
    handle: 'contact',
    title: 'Contact',
    template_suffix: 'contact',
    // The contact template prints its own intro (settings.contact_intro) and
    // the address, hotline and email (settings.footer_*); this goes above them.
    content: doc(
      p('<strong>Customer Service desk</strong><br>In store, 09:00 – 21:30 every day, including public holidays. Closed from New Year’s Eve to the third day of Tet (Lunar New Year).'),
      p(`<strong>Hotline</strong><br>${HOTLINE}, 08:30 – 21:00 every day.`),
      p('<strong>MODA Virtual Assistant</strong><br>24/7, in the chat bubble on every page and on Zalo OA “MODA Store”. It checks stock by size, explains our policies and tracks your order.'),
      p(`Complaints are answered within 24 working hours. ${link('complaints-policy', 'How we handle complaints')}`)
    ),
  },
  {
    handle: 'about-us',
    title: 'About',
    template_suffix: 'about',
    content: doc(
      h2('We started with a sewing table'),
      p(
        'In 2016, MODA was an alterations shop of about fifteen square metres. No rails, no fitting room: just a sewing table, a mirror and a notebook with customers’ names and measurements in it. People brought in trousers two centimetres too long, wedding dresses that needed taking in the day before the wedding, and jackets with broken zips that their owners could not bring themselves to throw away.',
        'Three years of that work taught us something that later became the way the whole store runs: most trouble with clothes is not about buying the wrong thing, it is about being a few centimetres out. Trousers that fit at the waist but are too long stay in the wardrobe. We realised that a shop which both sold clothes and altered them on the spot would send people home with something they would actually wear.',
        'In 2019 we opened a retail floor with womenswear, menswear and kidswear. The workroom was not cleared out: it moved inside, directly behind the fitting rooms, and became the reason people came back. Taking up a pair of trousers bought in store is still free for 30 days, exactly as it was when we were only an alterations shop.',
        'In 2022 we opened MODA Laundry on the ground floor. More than half the damaged garments coming into the workroom had been damaged in the wash: jumpers shrunk by a hot cycle, prints peeling because an iron went straight over them. If we were going to tell people how to wash things properly, we might as well do the washing, including for garments that were not bought here.',
        'In 2024 every item in the store was fitted with an RFID tag. It is the change you notice least and the one that altered most. Staff know which sizes are left within seconds, checkout no longer means scanning items one at a time, and when you bring something back the tag itself can say where and when it was bought, even if you have lost the receipt.',
        'Today MODA Store has more than 3,000 styles, a workroom, a laundry and a virtual assistant that answers through the night. The sewing table is still there, behind the fitting rooms, doing the same job it always did: taking a few centimetres off something so that it becomes yours.'
      ),
      h2('Five things we believe'),
      ul([
        `<strong>Fitting you matters more than being on trend.</strong> The workroom sits behind the fitting rooms. Trousers bought here are taken up free for 30 days, buttons are replaced free, and waists can be taken in by up to 2 sizes.`,
        `<strong>A garment should be worn for years.</strong> A ${link('warranty-policy', '90-day warranty')} against manufacturing faults, ${link('care-guide', 'care guidance')} for 11 fabric groups, and patching, darning and zip replacement at listed prices.`,
        `<strong>You should know every number in advance.</strong> Laundry and alteration prices, delivery fees and return windows are published on this website. Nothing extra appears at the counter.`,
        `<strong>Technology should save you work, not show off.</strong> RFID tags mean size checks take seconds and returns work even when you have lost the receipt. You do not have to do anything differently.`,
        `<strong>Our services are open to everyone.</strong> ${link('laundry', 'MODA Laundry')} and the ${link('alterations', 'workroom')} take in garments from anywhere. Items bought here get 20% off; everything else is the list price.`,
      ]),
      h2('What is in the store'),
      h3('The shop floor'),
      p('Womenswear, menswear and kidswear, plus an accessories counter near the exit. Every item has an RFID tag, so if your size is not on the rail you do not have to guess: ask a member of staff and you will know straight away. If the warehouse has it, we can have it here in 2–3 days.'),
      h3('Fitting rooms and workroom'),
      p('The fitting rooms back onto the workroom, deliberately. If something is two centimetres too long, the tailor comes out and measures you there and then. Bring the shoes you usually wear with the trousers you want taken up: an old tailor’s tip that genuinely makes a difference.'),
      h3('The MODA Laundry counter'),
      p('We take in everything, including garments that were not bought here. Standard service comes back in 48 hours, express in 24, and same-day in 6 if you drop off before 10:00.'),
      h3('The Customer Service desk'),
      p(`Returns, warranty claims, ${link('moda-club', 'MODA Club')} sign-ups and Click &amp; Collect orders are handled here. Lost your receipt? Staff can look the purchase up by your membership phone number, or read the RFID tag on the garment itself.`),
      note(`MODA Store is a fictional store created for a university graduation project. See ${link('legal-notice', 'Legal information')}.`)
    ),
  },
  {
    handle: 'returns-policy',
    title: 'Returns & exchanges',
    template_suffix: 'policy',
    content: doc(
      HANDBOOK,
      lead('We want you to be completely happy with what you buy. If an item does not fit, does not suit you or is not what you expected, you can exchange or return it under the conditions below.'),
      h2('Return windows'),
      table(['Item', 'Window', 'What you can do'], [
        ['Full-price items', '30 days', 'Exchange for another size or colour, exchange for a different product, or get a refund'],
        ['Items discounted under 50%', '14 days', 'Exchange only (size, colour or a different product), no refund'],
        ['Clearance items (50% off or more) and free gifts', 'Not eligible', 'No exchange or return, except for manufacturing faults'],
        ['Items with a manufacturing fault', '90 days', `Free repair, replacement or a 100% refund (see ${link('warranty-policy', 'Warranty')})`],
        ['Full-price items bought by Gold members', '45 days', 'The same options as full-price items'],
      ]),
      p('The window runs from the date on the receipt for purchases in store, or from the date of successful delivery for online orders. If the last day falls while the store is closed for Tet, it moves to the next day the store is open.'),
      h2('Conditions for a return'),
      ul([
        'The item is unworn and unwashed, and free of odours (perfume, cigarette smoke, sweat), stains, make-up marks and pet hair.',
        'Both the paper price tag and the RFID tag are still attached. Items whose RFID tag has been cut off cannot be returned for a change of mind, the wrong size or because they do not suit you.',
        'You have the receipt (paper or electronic), or we can find the purchase from your membership phone number or online order number.',
        'Accessories and multi-piece sets are complete and in their original packaging.',
      ]),
      note('<strong>Tip:</strong> the RFID tag stays on the garment after you pay; only its anti-theft function is switched off. Cut it off once you are sure you are keeping the item.'),
      h2('Items that cannot be returned'),
      p('For hygiene reasons and because of the nature of the products, the following cannot be returned. They are still covered by the warranty if there is a manufacturing fault.'),
      ul([
        'Underwear, swimwear, socks and hosiery, bras and shapewear.',
        'Earrings, hair accessories and face masks.',
        'Items altered or resized at your request.',
        'Clearance items (50% off or more), free gifts and gift cards.',
      ]),
      h2('Exchange and refund methods'),
      table(['Method', 'How it works', 'When you receive it'], [
        ['Another size or colour', 'Same product code, free of charge. If your size or colour is out of stock in store, we order it from the warehouse (2–3 days) or you choose another option.', 'Immediately at the counter'],
        ['A different product', 'You pay or receive the difference. If the new item is cheaper, the difference goes back to the original payment method.', 'Immediately at the counter'],
        ['Cash refund', 'When you paid in cash.', 'Immediately at the counter'],
        ['Refund to card or e-wallet', 'To the original payment method (card, MoMo, ZaloPay, VNPay).', '5–7 working days, depending on the bank'],
        ['Refund to your MODA Wallet', 'You get an extra 5% on top of the refund, to spend within 12 months.', 'Instantly'],
        ['Cash-on-delivery orders', 'By bank transfer to the account you give us.', '3–5 working days after we receive the item'],
      ]),
      h2('Returning an item in store'),
      ol([
        'Bring the item and the receipt to the Customer Service desk, or give us your membership phone number or online order number.',
        'We scan the RFID tag to confirm where and when the item was bought.',
        'We check the item against the conditions above. This takes 2–3 minutes.',
        'You choose: another size or colour, a different product, or a refund.',
        'You get a return receipt on paper or by Zalo message, and any MODA Club points earned on the item are adjusted.',
      ]),
      h2('Returning an online order'),
      p('You can bring an online order to the store and return it free of charge as above, or send it back to us:'),
      ol([
        `Within the return window, ask for a return through ${ASSISTANT} or the hotline ${HOTLINE}. Give us your order number, the item and the reason.`,
        'Within 24 hours we send you a return code and packing instructions by message or email.',
        'Our partner courier collects the parcel from you. Return shipping is free when the mistake is ours (wrong item, missing item, faulty product). For a change of mind, 25,000₫ per order is deducted from the refund.',
        'We inspect the item within 1–2 working days of receiving it and tell you the outcome.',
        'We send the refund or the replacement as set out above. Replacements are delivered free of charge.',
      ]),
      note('<strong>Please note:</strong> each order can be exchanged at most twice. Items that do not meet the return conditions are sent back to you at your expense, or held in store for 30 days for you to collect.'),
      h2('Wrong or missing items in your parcel'),
      p(`Contact the hotline ${HOTLINE} or the Virtual Assistant within 48 hours of receiving the parcel. We send the correct item and cover the shipping both ways.`),
      h2('Lost receipt or cut-off RFID tag'),
      ul([
        '<strong>No receipt:</strong> if you are a MODA Club member, we find the purchase from your phone number. Without a receipt or membership, the RFID tag still shows the date of sale, so you can exchange the item for another size, colour or product, but not get a refund.',
        '<strong>RFID tag cut off:</strong> the item can no longer be returned for a change of mind or the wrong size, but the 90-day warranty against manufacturing faults still applies with the receipt or your membership phone number.',
      ]),
      h2('Gifts'),
      p('If you received a MODA Store item as a gift, you can exchange it for another size, colour or product within 30 days, with the gift receipt or the buyer’s phone number. Gifts cannot be refunded.')
    ),
  },
  {
    handle: 'privacy-policy',
    title: 'Privacy policy',
    template_suffix: 'policy',
    content: doc(
      updated('4 December 2026'),
      lead('This policy explains what personal data MODA Store collects on this website and in store, why we use it, who processes it, and the choices you have. It follows the Law on Personal Data Protection No. 91/2025/QH15 and Decree No. 356/2025/ND-CP.'),
      note(`<strong>A demonstration store.</strong> MODA Store is a university project, not a trading business (see ${link('legal-notice', 'Legal information')}). Please use made-up details when you create an account or place an order. The database may be reset at any time.`),
      h2('What we collect'),
      table(['When', 'What we collect'], [
        ['You create an account', 'Email address, password (stored only as a one-way hash, never in readable form), name, and any delivery addresses you save.'],
        ['You place an order', 'Name, email, phone number, delivery address (street, ward, district, city or province), your order note, the items, the payment method you chose and the order status.'],
        ['You contact us or sign up for emails', 'Your name, email, phone number and message; for the newsletter or a back-in-stock alert, just your email.'],
        ['You comment on a Journal article', 'Your name, email and comment.'],
        ['You use the MODA Virtual Assistant', 'Your messages, any photo you send for a visual search, and measurements you give for a size recommendation. If you are signed in, your conversations are saved to your account.'],
        ['You visit the store', 'Your phone number when you join MODA Club or ask us to look up a purchase. The RFID kiosk reads the tag of the item you are holding; it does not identify you.'],
      ]),
      h2('Cookies and storage in your browser'),
      p('We only use what the shop needs to work. There are no advertising or third-party tracking cookies.'),
      table(['Name', 'What it does', 'How long'], [
        ['<code>cart</code> (cookie)', 'Remembers your basket.', '14 days'],
        ['<code>customer_session</code> (cookie)', 'Keeps you signed in. Signed, and not readable by scripts on the page.', '30 days, or until you sign out'],
        ['<code>checkout_order</code> (cookie)', 'Lets you see the confirmation of the order you just placed.', '1 hour'],
        ['<code>theme:wishlist</code>, <code>theme:recently-viewed</code> (browser storage)', 'Your wishlist and recently viewed products, kept on your device only.', 'Until you clear them'],
        ['<code>theme:popup-dismissed</code>, <code>moda:assistant:ui</code> (browser storage)', 'Remembers that you closed the newsletter pop-up, and how you left the assistant window.', 'Until you clear them'],
      ]),
      h2('Why we use it'),
      ul([
        'To process and deliver orders, take payment, and handle returns, exchanges and warranty claims.',
        'To run your account: sign-in, saved addresses, order history and saved assistant conversations.',
        'To answer your messages and complaints.',
        'To send you news and offers, only if you sign up for them. You can ask us to stop at any time.',
        'To keep the website secure and prevent abuse, for example by limiting how many messages can be sent to the assistant.',
      ]),
      h2('Who processes it'),
      ul([
        '<strong>Supabase</strong> provides the database and file storage for the catalogue, accounts, orders and saved conversations.',
        '<strong>Our hosting provider</strong> serves this website.',
        '<strong>Delivery partners</strong> receive the name, phone number and address needed to deliver a parcel.',
        '<strong>The MODA assistant service</strong> answers chat messages and runs photo searches. Its vector database (Qdrant Cloud) holds catalogue data, not your personal data.',
      ]),
      p('We do not sell personal data or share it for advertising. Some of these providers may store data on servers outside Vietnam.'),
      h2('How long we keep it'),
      ul([
        'Account details: until you ask us to delete your account.',
        'Orders: for as long as accounting and tax rules require.',
        'Assistant conversations: until you delete them in the assistant.',
        'Messages and complaints: for as long as we need to resolve them and keep a record.',
      ]),
      p('Because this is a demonstration store, the database may also be reset at any time, which deletes accounts and orders.'),
      h2('Your rights'),
      p('Under the Law on Personal Data Protection you can:'),
      ul([
        'be told how your data is processed;',
        'give or withdraw your consent;',
        'see and correct your data (most of it directly in <a href="/account">My account</a>);',
        'ask us to delete your data or to restrict how it is used;',
        'object to its use for marketing;',
        'complain to us or to the competent authority.',
      ]),
      p(`To use any of these rights, email ${EMAIL} or ring ${HOTLINE}. We reply within 24 working hours, and we confirm a deletion request through the email address on the account before deleting anything.`),
      h2('How we keep it safe'),
      ul([
        'Passwords are stored only as salted scrypt hashes.',
        'Sign-in uses a signed session cookie that scripts on the page cannot read.',
        'Database keys stay on our server and are never sent to your browser.',
        'We will never ask for your password or a full card number by phone, email or chat.',
      ]),
      h2('Changes to this policy'),
      p('When this policy changes, we publish the new version here with a new date.')
    ),
  },
  {
    handle: 'terms-of-service',
    title: 'Terms of service',
    template_suffix: 'policy',
    content: doc(
      updated('4 December 2026'),
      lead('These terms apply when you use this website, create an account or place an order with MODA Store. By using the website you accept them.'),
      h2('A demonstration store'),
      p(`MODA Store was created for a university graduation project (see ${link('legal-notice', 'Legal information')}). Orders placed on this website are not delivered, no payment is collected, and placing an order does not create a contract of sale. The rest of these terms describe how the store is designed to work.`),
      h2('Your account'),
      ul([
        'Give accurate details and keep your password to yourself. You are responsible for what happens under your account.',
        'You can update your details in <a href="/account">My account</a>, and ask us to delete your account at any time.',
        'Accounts, baskets and orders may be deleted when the demonstration database is reset.',
      ]),
      h2('Products, prices and stock'),
      ul([
        'Prices are in Vietnamese dong (₫) and include VAT.',
        'Stock is shown by size and changes as items sell; an item is only reserved for you once your order is placed.',
        'Product photos are studio shots and are generally faithful on colour, but screens differ. Every product page gives the fabric so you know what you are buying.',
        'If a price or description is clearly wrong, we will tell you before the order goes ahead and you can cancel it.',
      ]),
      h2('Orders'),
      ul([
        'You receive an order confirmation as soon as the order is placed.',
        'Within 30 minutes of placing an order you can change or cancel it through the MODA Virtual Assistant or the hotline. Once it has left the store, use the returns process instead.',
        'We may cancel an order if the item turns out to be unavailable or the price was wrong; anything you have paid is refunded in full.',
      ]),
      h2('Delivery, payment, returns and warranty'),
      p(`These are covered by their own pages, which form part of these terms: ${link('shipping-policy', 'Shipping &amp; delivery')}, ${link('payment-policy', 'Payment methods')}, ${link('returns-policy', 'Returns &amp; exchanges')} and ${link('warranty-policy', 'Warranty')}.`),
      h2('Discount codes and vouchers'),
      ul([
        'One discount code per order, unless the offer says otherwise.',
        'Codes and vouchers cannot be exchanged for cash, and each offer may have its own end date and conditions.',
      ]),
      h2('The MODA Virtual Assistant'),
      ul([
        'Answers are generated automatically from our catalogue and the policy handbook. They can be wrong: where an answer and a policy page differ, the policy page applies.',
        'The assistant is for shopping and store questions. We limit how many messages can be sent, to keep it available for everyone.',
        'Do not send other people’s personal data or anything you would not want stored with your account.',
      ]),
      h2('Using the website'),
      p('Do not try to break, overload or get unauthorised access to the website, its accounts or its data, and do not use automated tools to copy the catalogue.'),
      h2('Content and trademarks'),
      p(`The website design, text and store policies belong to the MODA Store project. Product names, descriptions and photos come from third-party fashion datasets used for study, and their trademarks belong to their owners (see ${link('legal-notice', 'Legal information')}).`),
      h2('Liability'),
      p('The website is provided as it is. Prices, stock and size suggestions may contain mistakes. Nothing in these terms limits the rights you have as a consumer under Vietnamese law.'),
      h2('Governing law and disputes'),
      p(`These terms are governed by the laws of Vietnam. If something goes wrong, contact us first: ${link('complaints-policy', 'how we handle complaints')}.`),
      h2('Changes to these terms'),
      p('We publish any change here with a new date. Each order is governed by the terms and policies in force on the date it was placed.')
    ),
  },
  { handle: 'wishlist', title: 'Wishlist', template_suffix: 'wishlist', content: '' },

  // New pages go after the original six, so the existing pages keep their ids
  // (build-seed numbers pages in order) and a database upsert lines up.
  {
    handle: 'shipping-policy',
    title: 'Shipping & delivery',
    template_suffix: 'policy',
    content: doc(
      HANDBOOK,
      lead('We deliver to every province and city in Vietnam, and you can collect an online order from the store free of charge. Fees, delivery times and the free-delivery threshold depend on where the parcel is going.'),
      h2('Delivery fees and times'),
      table(['Area or method', 'Delivery time', 'Fee', 'Free on orders over'], [
        ['Inner-city Ho Chi Minh City', '1–2 working days', '20,000₫', '500,000₫'],
        ['Inner-city Hanoi, Da Nang and Can Tho', '2–3 working days', '30,000₫', '700,000₫'],
        ['Other provinces and cities', '3–5 working days', '35,000₫', '900,000₫'],
        ['2-hour express (Ho Chi Minh City, within 10 km of the store, ordered before 17:00)', '2 hours', '40,000₫', 'Not available'],
        ['Click &amp; Collect in store', 'Ready after 2 hours, held for 3 days', 'Free', '—'],
      ]),
      ul([
        `Silver and Gold ${link('moda-club', 'MODA Club')} members get free delivery within Ho Chi Minh City on orders of any value.`,
        'Around public holidays, Tet and major sale periods, delivery can take 1–2 days longer.',
      ]),
      h2('Click &amp; Collect'),
      p('Order online and choose to collect in store. Your order is ready at the Customer Service desk after 2 hours, and we hold it for 3 days. Show your collection code or give your phone number, and try things on before you leave: if trousers need taking up, the workroom can do it on the same visit.'),
      p('Orders not collected within 3 days are cancelled, and anything paid online is refunded.'),
      h2('Checking your parcel'),
      p('With cash on delivery, you may open the parcel and check the quantity, the styles and the sizes before you pay, without trying anything on. If something is wrong or damaged, refuse the parcel at no cost.'),
      h2('Tracking your order'),
      p(`Sign in and open <a href="/account">My account</a> to see your orders, or send your order number to ${ASSISTANT} for the live status.`),
      h2('Changing or cancelling an order'),
      p(`Within 30 minutes of placing an order, message the Virtual Assistant or ring ${HOTLINE} and we can change or cancel it. After that, contact us as soon as possible; once the order has left the store it cannot be changed, and you use the ${link('returns-policy', 'returns process')} instead.`),
      h2('Missed deliveries'),
      p(`The courier tries again. If delivery fails twice because we cannot reach you, the order is cancelled automatically and anything you paid in advance is refunded, as set out in ${link('returns-policy', 'Returns &amp; exchanges')}.`),
      h2('Wrong, missing or damaged items'),
      p(`Contact the hotline ${HOTLINE} or the Virtual Assistant within 48 hours of receiving the parcel. We send the correct item and cover the shipping both ways.`)
    ),
  },
  {
    handle: 'payment-policy',
    title: 'Payment methods',
    template_suffix: 'policy',
    content: doc(
      HANDBOOK,
      lead('All prices are in Vietnamese dong (₫) and include VAT.'),
      h2('Ways to pay'),
      table(['Method', 'Where'], [
        ['Cash on delivery (COD)', 'Online orders: pay the courier when the parcel arrives'],
        ['Bank transfer', 'Online orders and in store'],
        ['Cash', 'In store'],
        ['Domestic ATM cards; Visa, Mastercard and JCB', 'In store'],
        ['MoMo and ZaloPay e-wallets; VNPay-QR', 'In store'],
        ['0% instalments on partner banks’ credit cards, over 3 or 6 months', 'In store, on orders of 3,000,000₫ or more'],
        [`MODA Wallet points (${link('moda-club', 'MODA Club')})`, 'In store, for up to 50% of the order value; 1 point = 1,000₫'],
      ]),
      p('At checkout on this website you can choose cash on delivery or bank transfer.'),
      h2('Cash on delivery'),
      p('Choose cash on delivery at checkout and pay the courier in cash when the parcel arrives. You may open the parcel and check the quantity, the styles and the sizes before you pay, without trying anything on. If something is wrong or damaged, refuse the parcel at no cost.'),
      h2('Bank transfer'),
      p(`Choose bank transfer at checkout. Your order confirmation shows our account details and the payment reference to use: your order number. If anything is unclear, ask the Virtual Assistant or ring ${HOTLINE} before you transfer.`),
      h2('If a payment fails'),
      p(`When a transaction does not go through, you have not been charged. Try another payment method, or ring ${HOTLINE} to order over the phone.`),
      h2('VAT invoices'),
      p(`Give us your company details when you pay, or email them to ${EMAIL} on the day of purchase. The electronic VAT invoice is sent within 24 hours.`),
      h2('Refunds'),
      p(`Refunds go back to the way you paid: cash refunds at the counter straight away, cards and e-wallets in 5–7 working days, and cash-on-delivery orders by bank transfer within 3–5 working days of us receiving the item. Details are in ${link('returns-policy', 'Returns &amp; exchanges')}.`)
    ),
  },
  {
    handle: 'warranty-policy',
    title: 'Warranty',
    template_suffix: 'policy',
    content: doc(
      HANDBOOK,
      lead('Every item bought at MODA Store is covered for 90 days from the date of purchase against manufacturing faults. You do not need the price tag or the RFID tag: the receipt or your membership phone number is enough.'),
      h2('What the warranty covers'),
      ul([
        'Seams coming apart or unravelling; crooked or unusually puckered stitching.',
        'Zips, buttons, hooks or drawstrings that fail from the start, or within the warranty period under normal use.',
        'Unusual colour loss or bleeding after the first wash, when the care instructions were followed.',
        'Peeling prints and embroidery coming unstitched.',
        'Fabric faults: weaving streaks, holes, colour differences between panels of the same garment.',
      ]),
      h2('What it does not cover'),
      ul([
        'Tears, burns, holes and stains caused by wear.',
        `Shrinkage, distortion or pilling caused by washing or drying against the care instructions (see ${link('care-guide', 'Garment care')}).`,
        'The natural fading of denim and hand-dyed fabrics over time.',
        'Items repaired by you or by another repairer.',
        'Anything after the 90-day period, and clearance items sold with the fault disclosed.',
      ]),
      note(`<strong>Example:</strong> a jumper that shrank in a hot machine wash has care damage, not a manufacturing fault, so it is not covered. Wool should be hand washed in cold water and dried flat, or ${link('laundry', 'MODA Laundry')} can hand-wash it for 45,000₫.`),
      h2('How a faulty item is put right'),
      ol([
        'A free repair in our own workroom within 1–3 working days: restitching seams, replacing buttons or zips, and so on.',
        'If it cannot be repaired: a replacement of the same product code and size (subject to availability), or another item of equal value.',
        'If no replacement is available: a 100% refund to the original payment method.',
      ]),
      h2('How to make a claim'),
      p(`Bring the item to the Customer Service desk with the receipt or your membership phone number. If you cannot come in, send photos of the fault through ${ASSISTANT} and we come back to you within 24 working hours. Where a fabric or colour fault needs assessing, you get the outcome within 5 working days of us receiving the item.`),
      h2('After the warranty ends'),
      p(`Our workroom can still repair it, and items bought at MODA Store get 20% off ${link('alterations', 'alteration and repair prices')}.`)
    ),
  },
  {
    handle: 'complaints-policy',
    title: 'Complaints',
    template_suffix: 'policy',
    content: doc(
      HANDBOOK,
      lead('If something has gone wrong with an order, an item or a service, tell us. Every complaint gets a reply, and we tell you how long putting it right will take.'),
      h2('How to reach us'),
      table(['Channel', 'Where', 'Hours'], [
        ['Customer Service desk', 'In store (address on the <a href="/pages/contact">Contact</a> page)', '09:00 – 21:30 every day'],
        ['Hotline', HOTLINE, '08:30 – 21:00 every day'],
        ['Email', EMAIL, 'Any time'],
        ['MODA Virtual Assistant', 'The chat bubble on every page, and Zalo OA “MODA Store”', '24/7'],
      ]),
      h2('How we handle a complaint'),
      ul([
        'We reply within 24 working hours of receiving it, whichever channel you use.',
        'We resolve it within 7 working days at most.',
        'Where an item needs to be assessed for a fabric or colour fault, we tell you the outcome within 5 working days of receiving it.',
      ]),
      h2('What to have ready'),
      p('Your receipt or order number, any laundry or alteration docket, and photos of the item’s condition. It makes everything quicker to resolve.'),
      h2('Which policy applies'),
      p('Each purchase is governed by the version of the MODA Store policy handbook in force on the date of purchase. The current version is published on this website and available at the Customer Service desk.'),
      h2('If we cannot agree'),
      p('We aim to settle every complaint with you directly. If we cannot, you can turn to a consumer protection organisation or the competent state authority, or use mediation, arbitration or the courts, as provided by the Law on Protection of Consumer Rights No. 19/2023/QH15.')
    ),
  },
  {
    handle: 'size-guide',
    title: 'Size guide',
    template_suffix: 'policy',
    content: doc(
      HANDBOOK,
      lead('These are body measurements in centimetres, not garment measurements. Keep the tape close to the body without pulling it tight.'),
      ul([
        '<strong>Bust or chest:</strong> around the fullest part.',
        '<strong>Waist:</strong> around the narrowest part.',
        '<strong>Hips:</strong> around the fullest part of the seat.',
      ]),
      h2('Women’s sizes'),
      table(['Size', 'Bust (cm)', 'Waist (cm)', 'Hips (cm)', 'EU equivalent'], [
        ['XS', '78–82', '60–64', '86–90', '32–34'],
        ['S', '82–86', '64–68', '90–94', '36'],
        ['M', '86–90', '68–72', '94–98', '38'],
        ['L', '90–96', '72–78', '98–104', '40–42'],
        ['XL', '96–102', '78–84', '104–110', '44'],
        ['XXL', '102–108', '84–90', '110–116', '46'],
      ]),
      h2('Men’s sizes'),
      table(['Size', 'Chest (cm)', 'Waist (cm)', 'Hips (cm)', 'Height (cm)'], [
        ['XS', '84–88', '72–76', '86–90', '165–170'],
        ['S', '88–92', '76–80', '90–94', '168–174'],
        ['M', '92–96', '80–84', '94–98', '172–178'],
        ['L', '96–102', '84–90', '98–104', '176–182'],
        ['XL', '102–108', '90–96', '104–110', '180–186'],
        ['XXL', '108–114', '96–102', '110–116', '184–190'],
      ]),
      h2('Children’s sizes'),
      table(['Size', 'Height (cm)', 'Age (for reference)'], [
        ['XS', '92–104', '2–4 years'],
        ['S', '104–116', '4–6 years'],
        ['M', '116–128', '6–8 years'],
        ['L', '128–140', '8–10 years'],
        ['XL', '140–152', '10–12 years'],
        ['XXL', '152–164', '12–14 years'],
      ]),
      p('For children, height is the most reliable guide; the ages are only for reference.'),
      h2('Choosing a size by fit'),
      ul([
        'Between two sizes? Take the larger size in jackets and knitwear, and the smaller one in stretch fabrics such as jersey and T-shirt cotton.',
        'Oversized and relaxed fits are cut generously by design: take your usual size, or one size down for a closer fit.',
        'Slim and skinny fits sit close to the body: if your chest or waist is at the top of a size range, go one size up.',
        `Jeans: choose by waist and hips. Trousers bought here are ${link('alterations', 'taken up free')} within 30 days.`,
        'Not sure? Staff can check size-level stock at the counter in seconds, or give the Virtual Assistant your chest, waist and hip measurements for a recommendation.',
      ])
    ),
  },
  {
    handle: 'care-guide',
    title: 'Garment care',
    template_suffix: 'policy',
    content: doc(
      HANDBOOK,
      lead(`Caring for a garment properly keeps its shape and colour for longer, and it is also a condition of the ${link('warranty-policy', 'warranty')}. Always read the care label sewn into the garment first; the guidance below is general, by fabric.`),
      h2('Care by fabric'),
      ...[
        ['Cotton', 'Machine wash at 30–40°C, inside out, sorted by colour.', 'Tumble dry low, or air dry in the shade out of harsh sunlight.', 'Medium to high heat, while slightly damp.', 'May shrink 2–3% after the first wash.'],
        ['Jersey', 'Machine wash at 30°C on a gentle cycle, inside out.', 'Do not wring; dry flat or on a hanger.', 'Low heat, on the reverse.', 'Avoid bleach, and never iron directly over a print.'],
        ['Denim', 'Cold wash, inside out, and not too often (every 4–5 wears).', 'In the shade; no hot tumble drying.', 'Medium heat.', 'Wash separately for the first 2–3 washes, as the dye runs. Gradual fading is natural.'],
        ['Wool', 'Hand wash in cold water with wool detergent, or use the wool cycle.', 'Do not wring; dry flat, never hung.', 'Low-heat steam, with a damp cloth over the garment.', 'Never tumble dry. Fold to store, in a moth-repellent bag.'],
        ['Knitwear', 'Machine wash on a gentle cycle at 30°C, or hand wash.', 'Dry flat.', 'Low heat.', 'Stretches easily if hung while wet.'],
        ['Viscose', 'Hand wash, or a cold gentle machine cycle in a laundry bag.', 'Do not wring or twist; hang to dry in the shade.', 'Low heat, on the reverse, while slightly damp.', 'Weak when wet, creases easily and may shrink slightly.'],
        ['Sweatshirt fleece', 'Machine wash at 30°C, inside out.', 'Tumble dry low, or air dry.', 'Low heat, never over a print.', 'Go easy on fabric softener to keep the brushed inside soft.'],
        ['Woven polyester and blends', 'Machine wash at 30–40°C.', 'Hang to dry (it dries fast), or tumble dry low.', 'Low heat: polyester melts at high temperatures.', 'Fine fabrics and chiffon: laundry bag and gentle cycle.'],
        ['Linen', 'Machine wash at 30–40°C on a gentle cycle.', 'Hang while still slightly damp to reduce creasing.', 'High heat, while still damp.', 'Light creasing is a natural characteristic of the fabric.'],
        ['Synthetic leather (PU)', 'Do not machine wash; wipe with a damp cloth and mild soap.', 'Air dry somewhere ventilated, away from heat.', 'Do not iron.', 'Hang on a wide-shouldered hanger rather than leaving it folded.'],
        ['Embellished fabrics, lace and sequins', 'Hand wash, inside out, without rubbing.', 'Dry flat.', 'Do not iron directly.', 'Dry cleaning is the safer option.'],
      ].map(([fabric, wash, dry, iron, tip]) =>
        doc(h3(fabric), ul([`<strong>Wash:</strong> ${wash}`, `<strong>Dry:</strong> ${dry}`, `<strong>Iron:</strong> ${iron}`, `<strong>Good to know:</strong> ${tip}`]))
      ),
      h2('General tips'),
      ul([
        'Sort whites, light colours and dark colours before washing, and wash new items separately for the first 2–3 washes.',
        'Treat stains as soon as you can, with cold water. Never use hot water on blood or other protein stains.',
        'Fold wool and knitwear rather than hanging them. Use a wide-shouldered hanger for jackets and blazers.',
        'Store clothes somewhere dry and well ventilated, with moisture absorbers in the rainy season.',
      ]),
      h2('Rather we did it?'),
      p(`${link('laundry', 'MODA Laundry')} sorts every garment by fabric and colour, hand-washes knitwear and dries it flat. It takes clothes bought anywhere.`)
    ),
  },
  {
    handle: 'faq',
    title: 'Frequently asked questions',
    template_suffix: 'policy',
    content: doc(
      HANDBOOK,
      lead(`Quick answers to the questions we are asked most. Still stuck? Ask ${ASSISTANT}, ring ${HOTLINE} or email ${EMAIL}.`),
      h2('Orders'),
      faq('How do I place an order?', 'Choose a product, select your size and colour, add it to the basket and go to checkout. Enter your delivery details, choose cash on delivery or bank transfer, and place the order. You see the order confirmation straight away.'),
      faq('Can I change or cancel my order?', `Within 30 minutes of placing it, message the Virtual Assistant or ring ${HOTLINE} and we can change or cancel it. Once it has left the store it cannot be changed, so use the ${link('returns-policy', 'returns process')} instead.`),
      faq('How do I track my order?', 'Sign in and open <a href="/account">My account</a>, or send your order number to the Virtual Assistant for the live status.'),
      faq('Is the stock on the website live?', 'Yes, product pages show availability by size. Every item in the store has an RFID tag, so staff and the Virtual Assistant can check size-level stock in seconds. If your size is out of stock in store, it can usually come from the warehouse in 2–3 days.'),
      faq('Are the colours in the photos accurate?', 'Our photos are studio shots and are generally faithful on colour, but screens differ. Every product page gives the fabric. If colour matters, try it in store, or use the 30-day return window on full-price items.'),
      h2('Payment'),
      faq('Which payment methods do you accept?', `Online: cash on delivery or bank transfer. In store: cash, domestic ATM cards, Visa, Mastercard and JCB, MoMo, ZaloPay, VNPay-QR, bank transfer and MODA Wallet points. See ${link('payment-policy', 'Payment methods')}.`),
      faq('My payment failed. Have I been charged?', `No. When a transaction does not go through, you have not been charged. Try another payment method, or ring ${HOTLINE} to order over the phone.`),
      faq('Can I get a VAT invoice for my company?', `Yes. Give us your company details when you pay, or email them to ${EMAIL} on the day of purchase. The electronic invoice is sent within 24 hours.`),
      h2('Delivery'),
      faq('How much is delivery, and when is it free?', `Inner-city Ho Chi Minh City: 20,000₫, free over 500,000₫, 1–2 working days. Inner-city Hanoi, Da Nang and Can Tho: 30,000₫, free over 700,000₫, 2–3 working days. Other provinces and cities: 35,000₫, free over 900,000₫, 3–5 working days. See ${link('shipping-policy', 'Shipping &amp; delivery')}.`),
      faq('Can I get my order today?', 'In Ho Chi Minh City, within 10 km of the store, 2-hour express delivery costs 40,000₫ for orders placed before 17:00. Or choose Click &amp; Collect: free, and ready in store after 2 hours.'),
      faq('What happens if I miss the delivery?', 'The courier tries again. If delivery fails twice because we cannot reach you, the order is cancelled and anything you paid in advance is refunded.'),
      faq('My parcel has the wrong size or colour, or something is missing.', `Contact the hotline ${HOTLINE} or the Virtual Assistant within 48 hours of receiving it. We send the correct item and cover the shipping both ways.`),
      h2('Returns and exchanges'),
      faq('How long do I have to return or exchange something?', `Full-price items: 30 days for an exchange or refund (45 days for Gold members). Items under 50% off: 14 days, exchange only. Clearance at 50% off or more and free gifts: no exchange or return unless faulty. See ${link('returns-policy', 'Returns &amp; exchanges')}.`),
      faq('I tried it on at home and it does not suit me. Can I return it?', 'Yes, as long as it has only been tried on, has not been washed, has no odours or stains, still has its price tag and RFID tag, and you are within the return window.'),
      faq('I have lost my receipt. Can I still exchange it?', 'If you are a MODA Club member, staff find the purchase from your phone number. Without a receipt or membership, the RFID tag still shows the date of sale, so you can exchange the item, but not get a refund.'),
      faq('I cut off the RFID tag. Can I still return the item?', 'Not for a change of mind or the wrong size. The 90-day warranty against manufacturing faults still applies with the receipt or your membership phone number.'),
      faq('Can I return an online order to the store?', 'Yes. Bring the item and your order number to the Customer Service desk and we handle the return free of charge.'),
      faq('How long does a refund take?', 'Cash refunds and refunds to your MODA Wallet are immediate at the counter. Cards and e-wallets take 5–7 working days, depending on the bank. Cash-on-delivery orders are refunded by bank transfer within 3–5 working days of us receiving the item.'),
      h2('Warranty'),
      faq('What does the warranty cover?', `Manufacturing faults for 90 days from purchase: seams coming apart, faulty zips, buttons or hooks, unusual colour loss after the first wash, peeling prints and fabric faults. See ${link('warranty-policy', 'Warranty')}.`),
      faq('My jumper shrank in the wash. Is that covered?', 'No. Shrinkage from a hot machine wash or hot tumble drying is care damage, not a manufacturing fault. Wool should be hand washed in cold water and dried flat; MODA Laundry hand-washes knitwear for 45,000₫.'),
      h2('Sizes and alterations'),
      faq('How do I find my size?', `Use the ${link('size-guide', 'size guide')}, which gives body measurements, not garment measurements. Or give the Virtual Assistant your chest, waist and hip measurements and it will suggest a size.`),
      faq('Is there a charge for taking up trousers?', `It is free within 30 days on trousers bought at MODA Store; otherwise 30,000₫ a pair, ready the same day. See ${link('alterations', 'Alterations &amp; repairs')}.`),
      faq('Can I use MODA Laundry and the workroom for clothes I did not buy at MODA?', 'Yes, at the listed prices. The 20% discount is only for items bought at MODA Store, but MODA Club discounts still apply.'),
      h2('MODA Club and gifts'),
      faq('How do I join MODA Club, and does it cost anything?', `It is free. Sign up with your phone number at the counter, on the website or through the Virtual Assistant. See ${link('moda-club', 'MODA Club')}.`),
      faq('What are points worth, and do they expire?', '1 point = 1,000₫. Points are credited once payment is complete, expire 12 months after you earn them and cannot be exchanged for cash.'),
      faq('Someone gave me a MODA item as a gift. Can I exchange it?', 'Yes, for another size, colour or product within 30 days, with the gift receipt or the buyer’s phone number. Gifts cannot be refunded.'),
      faq('Can a gift card be returned or refunded?', 'No. For the balance or expiry date of a gift card, ask at the Customer Service desk or ring the hotline.'),
      h2('The store'),
      faq('What are your opening hours?', '09:00 – 21:30 every day, including public holidays. The store is closed from New Year’s Eve to the third day of Tet.'),
      faq('How do I make a complaint?', `Through any of our contact channels. We reply within 24 working hours and resolve it within 7 working days at most. See ${link('complaints-policy', 'Complaints')}.`),
      faq('Is MODA Store the official store of the brands it sells?', 'No. MODA Store is an independent retailer, and every service, warranty and repair commitment on this website is our own, not the manufacturer’s.')
    ),
  },
  {
    handle: 'moda-club',
    title: 'MODA Club',
    template_suffix: 'policy',
    content: doc(
      HANDBOOK,
      lead('Sign up with a phone number, no card needed. MODA Club is free to join at the counter, on the website or through the MODA Virtual Assistant. Your tier depends on what you have spent over the last 12 months, and it moves up as soon as you reach a threshold.'),
      h2('Tiers and benefits'),
      table(['Tier', 'Spend over 12 months', 'Points', 'Benefits'], [
        ['Member', 'Free sign-up', '1% of the order value', '50,000₫ birthday voucher; returns without a receipt (we look the purchase up by phone number); early notice of promotions.'],
        ['Silver', 'From 3,000,000₫', '3% of the order value', 'Member benefits; 10% off MODA Laundry; free delivery within Ho Chi Minh City; 100,000₫ birthday voucher.'],
        ['Gold', 'From 10,000,000₫', '5% of the order value', 'Silver benefits; 30% off MODA Laundry; free hemming, button replacement and waist taking-in; 45-day returns; 3-day early access to new collections; 200,000₫ birthday voucher.'],
      ]),
      p('The most useful benefit is not the points: members can return items without a receipt, just by giving their phone number.'),
      h2('Points and the MODA Wallet'),
      ul([
        '1 point = 1,000₫. Points are credited once payment is complete, and deducted proportionally when an item is refunded.',
        'Points can pay for up to 50% of an order. They cannot be exchanged for cash.',
        'Points expire 12 months after you earn them.',
        `A refund to your MODA Wallet gets an extra 5% on top (see ${link('returns-policy', 'Returns &amp; exchanges')}).`,
      ]),
      h2('How long a tier lasts'),
      ul([
        'A tier is valid for 12 months from the date you reach it.',
        'Tiers are reviewed every 1 January, based on the previous 12 months of spending.',
      ]),
      h2('Birthday voucher'),
      p('Your voucher arrives on the first day of your birthday month. In store, give your phone number at the till. The expiry date is shown in the birthday message.'),
      h2('Checking your points and tier'),
      p('Ask at the counter, check Zalo OA “MODA Store”, or ask the MODA Virtual Assistant.')
    ),
  },
  {
    handle: 'laundry',
    title: 'MODA Laundry',
    template_suffix: 'policy',
    content: doc(
      HANDBOOK,
      lead('Drop it off this morning, collect it tomorrow.'),
      p('MODA Laundry is a professional laundry service run from the store and open to everyone: your clothes do not have to have been bought here. Garments are sorted by fabric and colour, washed with skin-friendly detergents, pressed and packed before they come back to you.'),
      h2('Price list'),
      table(['Item', 'Wash and press', 'Dry clean', 'Notes'], [
        ['T-shirts, polo shirts, vest tops', '25,000₫', '—', ''],
        ['Shirts, blouses', '30,000₫', '45,000₫', ''],
        ['Jeans, trousers, shorts', '35,000₫', '55,000₫', ''],
        ['Skirts', '35,000₫', '55,000₫', ''],
        ['Everyday dresses', '45,000₫', '70,000₫', 'Evening and multi-layered dresses are quoted individually'],
        ['Jumpers, cardigans, knitwear', '45,000₫ (hand wash)', '65,000₫', 'Cold wash, dried flat'],
        ['Light jackets, blazers, windbreakers', '60,000₫', '85,000₫', ''],
        ['Heavy coats, padded jackets, overcoats', '90,000₫', '130,000₫', ''],
        ['Suits (jacket and trousers)', '110,000₫', '160,000₫', ''],
        ['Activewear, sleepwear', '25,000₫', '—', ''],
        ['Children’s clothing (all types)', '20,000₫', '35,000₫', 'Under 14 years'],
        ['Pressing only (no wash)', '15,000₫', '—', ''],
      ]),
      p('Prices are per item and include VAT; “—” means not available. Difficult stains (ink, grease, blood, red wine) are treated separately for 10,000–30,000₫ per stain, and we quote you before taking the item in.'),
      h2('Turnaround'),
      table(['Service', 'Ready in', 'Surcharge'], [
        ['Standard', '48 hours', 'None'],
        ['Express', '24 hours', '+30% of the wash price'],
        ['Same-day', '6 hours (dropped off before 10:00, back the same day)', '+80% of the wash price'],
        ['Dry cleaning', 'Add 24 hours to the service you chose', 'Dry-clean prices'],
      ]),
      h2('Collection and delivery'),
      ul([
        'Free collection and delivery within 3 km on orders of 150,000₫ or more. Outside that radius, or below that amount, 20,000₫ each way.',
        `Book by hotline (${HOTLINE}) or through the MODA Virtual Assistant before 12:00 for same-day collection; after 12:00 we collect the next morning.`,
        'The driver counts the items and notes their condition with you, then sends you a receipt by Zalo.',
      ]),
      h2('Discounts'),
      p('We apply the highest discount you qualify for; they do not add up:'),
      ul([
        'Items bought at MODA Store (found by receipt or membership phone number): 20% off the wash price.',
        `${link('moda-club', 'MODA Club')} Silver members: 10% off every item. Gold members: 30% off every item.`,
        'Orders of 10 items or more: a further 5% off the total. This one does add to the discounts above.',
      ]),
      h2('Before you hand garments over'),
      ul([
        'Empty every pocket. We are not responsible for items left behind.',
        'We do not accept real leather, real fur, items with embellishments that come away easily, or items heavily soiled with chemicals or engine oil. For old stains we cannot promise a perfect result, and we tell you so before taking the item in.',
        'If an item is damaged or lost through our fault, we pay up to 10 times its wash price, or the value on its MODA Store receipt, whichever is lower. Please raise any claim within 24 hours of collecting your order.',
        'Items left more than 30 days after the agreed date get two reminders from us; after 60 days the store may donate them to charity.',
      ])
    ),
  },
  {
    handle: 'alterations',
    title: 'Alterations & repairs',
    template_suffix: 'policy',
    content: doc(
      HANDBOOK,
      lead('Fitting or not fitting is two centimetres apart.'),
      p('Our workroom sits right behind the fitting rooms and takes in alterations and repairs for items bought at MODA Store and for garments from anywhere else. The tailor measures you in the fitting room. When you have trousers taken up, bring the shoes you usually wear with them.'),
      h2('Prices and turnaround'),
      table(['Service', 'Price', 'Ready in', 'Notes'], [
        ['Taking up trousers (jeans, tailored trousers, shorts)', '30,000₫', '1–2 hours, same day', 'Free on trousers bought at MODA Store within 30 days of purchase'],
        ['Taking up skirts and dresses', '40,000₫', '1 day', ''],
        ['Shortening sleeves on shirts / jackets', '40,000₫ / 70,000₫', '1–2 days', ''],
        ['Taking in the waist or hips of trousers and skirts', '50,000₫', '1–2 days', 'Up to 2 sizes'],
        ['Darting the waist or bust of dresses and tops', '60,000₫', '2–3 days', ''],
        ['Letting out the waist or hips', '60,000₫', '2–3 days', 'Only where there is enough seam allowance'],
        ['Replacing a zip on trousers / a jacket', '50,000₫ / 80,000₫', '1–2 days', 'New zip included'],
        ['Replacing buttons and hooks', '10,000₫ each', '30 minutes', 'Free on items bought at MODA Store'],
        ['Restitching a seam that has come apart', '20,000₫', '30 minutes', `Free within the ${link('warranty-policy', '90-day warranty')}`],
        ['Patching or darning a small hole (under 2 cm)', '25,000₫', '1 day', 'Depending on the fabric'],
      ]),
      h2('Discounts'),
      ul([
        'Items bought at MODA Store get 20% off these prices, on top of the services that are already free.',
        `Gold ${link('moda-club', 'MODA Club')} members get hemming, button replacement and waist taking-in free, with no time limit.`,
      ]),
      h2('Good to know'),
      ul([
        'Items altered at your request cannot be returned, so try things on properly before you decide. If our tailor gets it wrong, we redo the work free of charge or compensate you for the value of the item.',
        'Turnaround can be 1–2 days longer at weekends, on public holidays and in peak season (December and January).',
        'We hold altered items for up to 60 days from the agreed collection date.',
      ]),
      h2('Wear it longer'),
      p('A seam coming apart, a jammed zip, a lost button: those are the three most common reasons people stop wearing something that is otherwise perfectly good. All three can be fixed in anything from half an hour to two days, for 10,000₫ to 80,000₫. Set against buying a replacement, the arithmetic is not difficult.')
    ),
  },
  {
    handle: 'legal-notice',
    title: 'Legal information',
    template_suffix: 'policy',
    content: doc(
      updated('4 December 2026'),
      h2('The store'),
      facts([
        ['Store name', 'MODA Store'],
        ['Address', '123 Nguyen Trai St, District 1, Ho Chi Minh City'],
        ['Opening hours', '09:00 – 21:30 every day, including public holidays; closed from New Year’s Eve to the third day of Tet'],
        ['Hotline', `${HOTLINE} (08:30 – 21:00)`],
        ['Email', EMAIL],
      ]),
      h2('A fictional store'),
      p('MODA Store is not a registered business. It was created by a team of students at the Faculty of Computer Science and Engineering, Ho Chi Minh City University of Technology (HCMUT), for a graduation project on AI shopping assistants for fashion retail.'),
      ul([
        'It has no enterprise registration number or tax code.',
        'It does not sell anything: orders are not delivered and no payment is collected.',
        'The address, hotline, email and bank details shown on this website are placeholders.',
        'Because it does not trade, the website has not been notified to the Ministry of Industry and Trade.',
      ]),
      p('Please do not enter real personal details on this website.'),
      h2('Products and photos'),
      p('Product names, descriptions and photos in the catalogue come from fashion datasets used in the project’s research, including the YODY product catalogue and the H&amp;M Personalized Fashion Recommendations dataset published on Kaggle. They are used for study only. MODA Store is not affiliated with, sponsored or endorsed by YODY or H&amp;M, and all trademarks belong to their owners.'),
      h2('Store policies'),
      p(`The policy pages on this website follow the MODA Store policy and customer service handbook, version 1.0, effective from 1 October 2026. The MODA Virtual Assistant answers policy questions from the same handbook; where an answer and a policy page differ, the policy page applies.`),
      h2('Laws these pages follow'),
      ul([
        'Law on E-commerce No. 122/2025/QH15 (in force from 1 July 2026).',
        'Law on Protection of Consumer Rights No. 19/2023/QH15.',
        `Law on Personal Data Protection No. 91/2025/QH15 and Decree No. 356/2025/ND-CP (in force from 1 January 2026); see the ${link('privacy-policy', 'Privacy policy')}.`,
      ])
    ),
  },
];

export const blogs = [{ handle: 'news', title: 'Journal', comments_enabled: true }];

// Cover images are the live store's journal covers.
export const articles = [
  {
    blog: 'news',
    handle: 'autumn-winter-colour-trends',
    title: 'The colours defining autumn and winter',
    author: 'MODA Studio',
    image_url: article('chatgpt_image_aug_30__2026_at_01_05_26_am_200f533870164fe1b9ebed2097f94ad0'),
    tags: ['Trends', 'Colour'],
    published_at: '2026-09-24T02:00:00Z',
    excerpt: 'Camel, chocolate, cream and deep charcoal: this season’s palette is warm, earthy and easy to mix.',
    content:
      '<p>Camel, chocolate, cream and deep charcoal: this season’s palette is warm, earthy and easy to mix. Here is how to wear it without starting your wardrobe from scratch.</p>' +
      '<p><strong>Camel as the new neutral</strong></p><p>A pair of camel trousers or a camel coat works the way black used to: it goes with almost everything, but feels softer.</p>' +
      '<p><strong>Tone on tone</strong></p><p>Layer cream, beige and brown in one outfit. Different textures, like silk against wool, keep it from looking flat.</p>' +
      '<p><strong>One deep accent</strong></p><p>Anchor light colours with a single dark piece, such as a charcoal blazer or brown leather loafers.</p>',
  },
  {
    blog: 'news',
    handle: 'capsule-wardrobe-10-pieces',
    title: 'Capsule wardrobe: 10 pieces that never date',
    author: 'MODA Studio',
    image_url: article('chatgpt_image_aug_30__2026_at_01_08_19_am_b382e89f8a10417fa52cc095626b96ca'),
    tags: ['Styling', 'Minimalism'],
    published_at: '2026-09-17T02:00:00Z',
    excerpt: 'Fewer, better things: ten pieces that add up to more than thirty outfits a month.',
    content:
      '<p>Fewer, better things: ten pieces that add up to more than thirty outfits a month.</p>' +
      '<p><strong>The foundation</strong></p><p>Two basic tees, one silk shirt and one crew-neck sweater.</p>' +
      '<p><strong>The statement layers</strong></p><p>One blazer, one trench coat and one slip dress.</p>' +
      '<p><strong>The finishing touches</strong></p><p>One pair of tailored trousers, one midi skirt and one pair of leather shoes.</p>',
  },
  {
    blog: 'news',
    handle: 'caring-for-silk-and-wool',
    title: 'How to care for silk and wool',
    author: 'Lena Bao',
    image_url: article('chatgpt_image_aug_30__2026_at_01_09_30_am_407bbe27f9984e2280aa08614da719b0'),
    tags: ['Fabric care'],
    published_at: '2026-09-10T02:00:00Z',
    excerpt: 'Natural fibres reward a little attention. A few simple habits keep them looking new for years.',
    content:
      '<p>Natural fibres reward a little attention. A few simple habits keep them looking new for years.</p>' +
      '<p><strong>Wash less, air more</strong></p><p>Silk and wool rarely need washing after every wear. Hang them by an open window overnight instead.</p>' +
      '<p><strong>Cold water, gentle hands</strong></p><p>Hand wash in cold water with a mild detergent, then press out the water in a towel. Never wring.</p>' +
      '<p><strong>Store them flat</strong></p><p>Fold knitwear rather than hanging it, and keep silk away from direct sunlight.</p>',
  },
  {
    blog: 'news',
    handle: '5-ways-to-style-a-blazer',
    title: '5 ways to style a blazer for work and beyond',
    author: 'MODA Studio',
    image_url: article('chatgpt_image_aug_30__2026_at_01_10_40_am_ef1fa2dac8724470a38aaa0818168dbe'),
    tags: ['Styling', 'Workwear'],
    published_at: '2026-09-03T02:00:00Z',
    excerpt: 'A relaxed blazer can take you from the meeting room to a weekend brunch. The secret is what you wear under it.',
    content:
      '<p>A relaxed blazer can take you from the meeting room to a weekend brunch. The secret is what you wear under it.</p>' +
      '<p><strong>1. With a basic tee</strong></p><p>The safest formula: a white tee, straight-leg trousers and loafers.</p>' +
      '<p><strong>2. Over a slip dress</strong></p><p>A blazer over silk balances soft and sharp.</p>' +
      '<p><strong>3. With jeans</strong></p><p>Just right for a relaxed Friday at the office.</p>' +
      '<p><strong>4. As a suit</strong></p><p>Match it with trousers in the same fabric for meetings that matter.</p>' +
      '<p><strong>5. Belted</strong></p><p>Add a slim belt at the waist to turn a boxy blazer into a sharper silhouette.</p>',
  },
];
