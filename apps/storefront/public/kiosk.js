/*
 * MODA in-store kiosk — runs the screen rendered by app/kiosk/page.tsx.
 * Spec: docs/architecture/rfid_self_scan_kiosk.md (§ 4 reading tags, § 7 screens).
 *
 * Tags reach setTray() from these sources (§ 4.2), all the same to the rest:
 *   relay   reads from the Nextwaves NHR reader connected to another computer's
 *           /kiosk/reader page, over Server-Sent Events (/kiosk?relay=<channel>;
 *           the way to use an iPad, whose Safari has no Web Bluetooth)
 *   nhr     the NHR reader connected to this browser over Web Bluetooth
 *           (public/nhr-reader.js; Chrome/Edge, Bluefy) — "Connect reader" button
 *   bridge  a local process streams reads with RSSI over a WebSocket
 *           (/kiosk?bridge=1 → ws://127.0.0.1:8765, or ?bridge=ws://host:port)
 *   hid     a reader in keyboard mode "types" the EPC and Enter
 *   sim     the simulator sheet (KIOSK_SIMULATOR, on by default)
 * relay, nhr, bridge and the simulator stream raw reads with RSSI through one
 * filter (feed / settle): on the tray after DWELL_HITS reads over DWELL_MS
 * above RSSI_MIN, lifted after LIFT_MS, so stock hanging nearby and an item
 * swept past the tray change nothing. A lifted piece leaves the screen at
 * once and an empty tray goes back to the start (liftOff). The reader log
 * (simulator sheet, or ?log=1) shows each decision.
 * Docs: docs/architecture/rfid_reader_setup.vi.md, docs/demo/rfid_anti_misread_demo.vi.md
 *
 * The chat is the shop's assistant in kiosk mode (public/assistant.js,
 * window.modaAssistant): every message carries the products on the tray.
 *
 * Plain JavaScript like assistant.js: React never hydrates the page. Server
 * text is only ever set with textContent; the QR code is an SVG drawn by our
 * own server.
 */
(function () {
  'use strict';

  var app = document.querySelector('[data-kiosk-app]');
  if (!app || app.dataset.initialized) return;
  app.dataset.initialized = 'true';

  var CFG = window.MODA_KIOSK || {};
  var STR = CFG.strings || {};
  var DEFAULT_LANG = CFG.lang || 'vi';
  var IDLE_MS = CFG.idleMs || 90000;
  var WARN_MS = CFG.warnMs || 10000;

  /* Reader tuning (spec § 4.3) — calibrate on site (/kiosk/reader). */
  var PARAMS = (function () { try { return new URLSearchParams(window.location.search); } catch (e) { return { get: function () { return null; } }; } })();
  function stored(key) { try { return window.localStorage.getItem(key); } catch (e) { return null; } }
  function numParam(v, min, max) { var n = Number(v); return v != null && v !== '' && isFinite(n) ? Math.max(min, Math.min(max, n)) : null; }
  var HID_GAP_MS = 35;      // a reader types faster than this between keys
  var HID_BATCH_MS = 700;   // reads this close together are one tray
  // Weaker reads are stock hanging nearby. ?rssi=-60, the value saved on /kiosk/reader, or the relay's.
  var RSSI_MIN = numParam(PARAMS.get('rssi'), -100, -20) || numParam(stored('moda:rfid:rssi'), -100, -20) || -55;
  var DWELL_MS = 500;       // a tag must stay on the tray this long …
  var DWELL_HITS = 3;       // … and be read this often: a swipe across the tray is not a scan
  var GAP_MS = 600;         // a pause longer than this starts the count again
  var LIFT_MS = 1500;       // not read for this long → lifted (it leaves the screen)
  var PACE_GAPS = 2.5;      // reads arriving in bursts (a relay, Wi-Fi): wait this many bursts for both
  var HOLD_MS = 6000;       // the reader is reconnecting (the NHR drops its link every ~44 s): don't lift meanwhile
  var QUIET_MS = 20000;     // the relay silent altogether (the server busy: `next dev` compiling takes 3–13 s): wait at most this long
  var NHR_POWER = numParam(PARAMS.get('power'), 0, 30);
  if (NHR_POWER == null) NHR_POWER = numParam(stored('moda:rfid:power'), 0, 30);
  if (NHR_POWER == null) NHR_POWER = 10;
  var MAX_ON_TRAY = 4;
  var EPC_RE = /^(?:[0-9A-F]{4}){2,16}$/; // any Gen2 EPC, 8–64 hex characters (EPC-96: 24)
  var TOKEN_KEY = 'moda:kiosk:token';

  function q(sel, scope) { return (scope || app).querySelector(sel); }
  function qa(sel, scope) { return Array.prototype.slice.call((scope || app).querySelectorAll(sel)); }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(cls, text, attrs) {
    var b = el('button', cls, text);
    b.type = 'button';
    Object.keys(attrs || {}).forEach(function (k) { b.setAttribute(k, attrs[k]); });
    return b;
  }
  function img(src, alt) {
    var i = el('img');
    if (src) i.src = src;
    i.alt = alt || '';
    i.decoding = 'async';
    return i;
  }
  function unique(list) {
    var out = [];
    list.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    return out;
  }
  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) < 0) return false;
    return true;
  }
  function newSession() {
    var a = new Uint8Array(8);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  /* ------------------------------------------------------------------ */
  /* Copy                                                                */
  /* ------------------------------------------------------------------ */
  var lang = DEFAULT_LANG;
  function t(key, vars) {
    var s = (STR[lang] && STR[lang][key]) || (STR.en && STR.en[key]) || key;
    return vars ? s.replace(/\{(\w+)\}/g, function (_, k) { return vars[k] != null ? vars[k] : ''; }) : s;
  }

  /* ------------------------------------------------------------------ */
  /* Server                                                              */
  /* ------------------------------------------------------------------ */
  var token = (function () {
    try {
      var fromUrl = new URLSearchParams(window.location.search).get('token');
      if (fromUrl) window.localStorage.setItem(TOKEN_KEY, fromUrl);
      return window.localStorage.getItem(TOKEN_KEY) || '';
    } catch (e) { return ''; }
  })();

  function api(path, body) {
    var headers = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Kiosk ' + token;
    return fetch(path, { method: body ? 'POST' : 'GET', headers: headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw Object.assign(new Error((data.error && data.error.message) || 'HTTP ' + res.status), { status: res.status });
          return data;
        });
      });
  }

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */
  var session = newSession();
  var tray = [];            // EPCs on the tray
  var trayLive = false;     // the source reports lifting (sim, bridge) and something is on the tray
  var items = [];           // /api/kiosk/scan items for the tray
  var current = null;       // { kind: 'scan', index } | { kind: 'browse', product }
  var selectedSize = null;  // variant id
  var imageIndex = 0;
  var dirty = false;        // something on screen worth clearing when the shopper leaves
  var scanSeq = 0;
  var scanOpen = 0;         // scanSeq of the /api/kiosk/scan call on its way, 0 when none
  var lastNoted = null;
  var lastActivity = Date.now();

  var stage = q('[data-kiosk-stage]');
  var productView = q('[data-kiosk-view="product"]');
  var readingView = q('[data-kiosk-view="reading"]');
  var toastNode = q('[data-kiosk-toast]');
  var scrim = q('[data-kiosk-scrim]');
  var assistantRoot = document.querySelector('[data-assistant]');

  function assistant() { return window.modaAssistant || null; }

  function show(view) {
    app.setAttribute('data-state', view);
    qa('[data-kiosk-view]').forEach(function (v) {
      var name = v.getAttribute('data-kiosk-view');
      if (name !== 'reading') v.hidden = name !== view;
    });
    stage.scrollTop = 0;
  }

  var readingTimer = null;
  function reading(on) {
    window.clearTimeout(readingTimer);
    if (on) readingTimer = window.setTimeout(function () { readingView.hidden = false; }, 300);
    else readingView.hidden = true;
  }

  var toastTimer = null;
  function toast(text) {
    toastNode.textContent = text;
    toastNode.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastNode.hidden = true; }, 3800);
  }

  /* ------------------------------------------------------------------ */
  /* Tray → products                                                     */
  /* ------------------------------------------------------------------ */
  var trayAt = 0; // last time anything was on the tray
  var manyShown = 0;
  function setTray(epcs, source) {
    epcs = unique(epcs.map(function (e) { return String(e).trim().toUpperCase(); }).filter(function (e) { return EPC_RE.test(e); }));
    if (epcs.length > MAX_ON_TRAY) {
      if (Date.now() - manyShown > 5000) { toast(t('tray.many')); manyShown = Date.now(); }
      epcs = epcs.slice(0, MAX_ON_TRAY);
    }
    var lastAt = trayAt;
    if (epcs.length) trayAt = Date.now();
    trayLive = source !== 'hid' && epcs.length > 0;
    if (sameSet(epcs, tray)) {
      // A keyboard reader can't report lifting: the same piece read again after a pause was put back,
      // so bring it back if the shopper was browsing something else. (RSSI sources report the lift.)
      if (source === 'hid' && epcs.length && items.length && trayAt - lastAt > LIFT_MS && (!current || current.kind !== 'scan')) {
        touch();
        showScanned(0);
      }
      return;
    }
    // Only a change counts as activity: a reader repeating the same set must not hold off the idle reset.
    touch();
    var before = tray;
    tray = epcs;
    var added = epcs.filter(function (e) { return before.indexOf(e) < 0; });
    if (!added.length) return liftOff();
    scan(epcs, added[added.length - 1]);
  }

  /*
   * Something left the tray: the screen follows it at once. A lifted piece is
   * dropped from the screen (the next one on the tray takes its place) and an
   * empty tray goes back to the start; the chat and the language stay until
   * the idle reset. Another product the shopper tapped stays while something
   * is still on the tray. A keyboard (HID) reader can't report lifting: it
   * only gets here when a new read is a smaller set.
   */
  function liftOff() {
    if (!tray.length) {
      scanSeq++;
      reading(false);
      items = [];
      current = null;
      selectedSize = null;
      imageIndex = 0;
      dirty = false;
      if (openName === 'qr') closeSheets(true);
      showUnknown(null);
      show('idle');
      renderLog();
      updateChat();
      return;
    }
    // A scan of the old tray is still on its way, or the screen shows an unknown tag: ask again.
    if ((scanOpen && scanOpen === scanSeq) || !current) return scan(tray.slice(), null);
    var focus = current.kind === 'scan' && items[current.index] ? items[current.index].epc : null;
    items = items.filter(function (it) { return tray.indexOf(it.epc) >= 0; });
    if (!items.length) return scan(tray.slice(), null);
    renderLog();
    if (current.kind === 'browse') return render(true);
    var index = 0;
    items.forEach(function (it, i) { if (it.epc === focus) index = i; });
    if (items[index].epc === focus) {
      current.index = index;
      return render(true);
    }
    showScanned(index);
  }

  function scan(epcs, focusEpc, quiet) {
    var seq = ++scanSeq;
    scanOpen = seq;
    if (!quiet) reading(true);
    return api('/api/kiosk/scan', { session_id: session, lang: lang, epcs: epcs.map(function (e) { return { epc: e }; }) })
      .then(function (data) {
        if (seq !== scanSeq) return;
        items = data.items || [];
        renderLog(); // names for the tags it shows
        if (!items.length) {
          current = null;
          showUnknown((data.unknown || [])[0]);
          show('unknown');
          updateChat();
          return;
        }
        var index = 0;
        items.forEach(function (it, i) { if (it.epc === focusEpc) index = i; });
        showScanned(index, quiet);
      })
      .catch(function (err) {
        if (seq !== scanSeq) return;
        toast(err && err.status === 400 ? t('unknown.title') : t('error.network'));
      })
      .then(function () {
        if (scanOpen === seq) scanOpen = 0;
        if (seq === scanSeq) reading(false);
      });
  }

  /* A tag we don't know: with the simulator on, offer to assign it (setting up real tags). */
  var assignBox = q('[data-kiosk-assign]');
  var unknownEpc = null;
  function showUnknown(epc) {
    unknownEpc = epc || null;
    if (!assignBox) return;
    assignBox.hidden = !unknownEpc;
    q('[data-kiosk-unknown-epc]').textContent = unknownEpc ? t('assign.epc', { epc: unknownEpc }) : '';
  }

  function showScanned(index, keepView) {
    current = { kind: 'scan', index: index };
    var it = items[index];
    if (!keepView) {
      selectedSize = it ? it.held.variant_id : null;
      imageIndex = 0;
    }
    dirty = true;
    render(keepView);
  }

  function productUrl(handle, colour) {
    return '/api/kiosk/product/' + encodeURIComponent(handle) + '?lang=' + lang + (colour ? '&colour=' + encodeURIComponent(colour) : '');
  }

  /* A product tapped on screen; `colour`: one of its colours (p.colours). */
  function browse(handle, colour) {
    if (!handle) return;
    touch();
    var seq = ++scanSeq;
    reading(true);
    api(productUrl(handle, colour))
      .then(function (data) {
        if (seq !== scanSeq) return;
        current = { kind: 'browse', product: data.product };
        selectedSize = null;
        imageIndex = 0;
        dirty = true;
        setChat(false);
        render();
      })
      .catch(function () { if (seq === scanSeq) toast(t('error.network')); })
      .then(function () { if (seq === scanSeq) reading(false); });
  }

  /* What is on screen: { product, held, status, browse }. */
  function view() {
    if (!current) return null;
    if (current.kind === 'browse') return { product: current.product, held: null, status: null, browse: true };
    var it = items[current.index];
    return it ? { product: it.product, held: it.held, status: it.status, browse: false } : null;
  }

  /* Re-fetch what is on screen in the new language. */
  function refresh() {
    if (!current) return;
    if (current.kind === 'browse') {
      var keep = { size: selectedSize, image: imageIndex };
      api(productUrl(current.product.handle, current.product.colour)).then(function (data) {
        current = { kind: 'browse', product: data.product };
        selectedSize = keep.size;
        imageIndex = keep.image;
        render(true);
      }).catch(function () {});
    } else if (items.length) {
      var focus = items[current.index] && items[current.index].epc;
      scan(items.map(function (i) { return i.epc; }), focus, true);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Product screen (spec § 7.2)                                         */
  /* ------------------------------------------------------------------ */
  function stockState(n) { return n <= 0 ? 'out' : n === 1 ? 'low' : 'ok'; }

  function render(keepScroll) {
    var v = view();
    if (!v) return;
    var p = v.product;
    var top = stage.scrollTop;
    productView.textContent = '';

    // Tray strip: several items on the tray, or a way back from browsing.
    if (items.length > 1 || (v.browse && items.length)) {
      var strip = el('div', 'kiosk-tray-strip');
      strip.appendChild(el('span', 'kiosk-tray-strip__label', t('tray.count', { n: items.length })));
      items.forEach(function (it, i) {
        var b = button('kiosk-tray-item', null, { 'data-tray-index': String(i), 'aria-pressed': String(!v.browse && current.index === i) });
        b.appendChild(img(it.product.images[0], ''));
        b.appendChild(el('span', null, it.product.title.length > 22 ? it.product.title.slice(0, 21) + '…' : it.product.title));
        if (it.held.size) b.appendChild(el('strong', null, '· ' + it.held.size));
        strip.appendChild(b);
      });
      productView.appendChild(strip);
    }

    // Photo | info. Their own grid, so the sticky photo stops where the info ends
    // instead of riding over "wear it with" below.
    var body = el('div', 'kiosk-product__main');
    var media = el('div', 'kiosk-media');
    var main = el('div', 'kiosk-media__main');
    var images = p.images.length ? p.images : [null];
    if (imageIndex >= images.length) imageIndex = 0;
    if (images[imageIndex]) main.appendChild(img(images[imageIndex], p.title));
    var badge;
    if (v.browse) badge = el('span', 'kiosk-badge kiosk-badge--browse', t('tray.browsing'));
    else if (v.status === 'sold') badge = el('span', 'kiosk-badge kiosk-badge--sold', t('product.holding') + (v.held.size ? ' · ' + v.held.size : ''));
    else badge = el('span', 'kiosk-badge', t('product.holding') + (v.held.size ? ' · ' + v.held.size : ''));
    main.appendChild(badge);
    media.appendChild(main);
    if (images.length > 1) {
      var thumbs = el('div', 'kiosk-media__thumbs');
      images.forEach(function (src, i) {
        var b = button(null, null, { 'data-thumb': String(i), 'aria-pressed': String(i === imageIndex), 'aria-label': p.title + ' ' + (i + 1) });
        b.appendChild(img(src, ''));
        thumbs.appendChild(b);
      });
      media.appendChild(thumbs);
    }
    body.appendChild(media);

    // Info
    var info = el('div', 'kiosk-info');
    var head = el('div');
    head.appendChild(el('p', 'kiosk-info__kicker', [p.type_label, p.vendor].filter(Boolean).join(' · ')));
    head.appendChild(el('h1', 'kiosk-info__title', p.title));
    var price = el('div', 'kiosk-price');
    price.appendChild(el('span', 'kiosk-price__now' + (p.compare_at_price ? ' is-sale' : ''), p.price));
    if (p.compare_at_price) price.appendChild(el('span', 'kiosk-price__was', p.compare_at_price));
    head.appendChild(price);
    info.appendChild(head);

    if (!v.browse && v.held) {
      var holding = el('p', 'kiosk-holding');
      holding.appendChild(el('span', null, t('product.holding') + ':'));
      holding.appendChild(el('strong', null, [v.held.colour, v.held.size].filter(Boolean).join(' · ')));
      info.appendChild(holding);
    }
    if (v.status === 'sold') info.appendChild(el('p', 'kiosk-note', t('product.sold')));

    // Colours: this one, the product's other colours, and the same style as other products
    var otherColours = (p.colours || []).filter(function (c) { return c.name !== p.colour; });
    if (p.colour || otherColours.length || p.siblings.length) {
      var colours = el('div');
      colours.appendChild(el('p', 'kiosk-label', otherColours.length || p.siblings.length ? t('product.otherColours') : t('product.colour')));
      var sw = el('div', 'kiosk-swatches');
      var own = button('kiosk-swatch', null, { 'aria-current': 'true' });
      var dot = el('span', 'kiosk-swatch__dot');
      dot.style.background = p.swatch || '#ddd';
      own.appendChild(dot);
      own.appendChild(el('span', null, p.colour || ''));
      sw.appendChild(own);
      otherColours.forEach(function (c) {
        var b = button('kiosk-swatch', null, { 'data-browse': p.handle, 'data-colour': c.name });
        var d = el('span', 'kiosk-swatch__dot');
        d.style.background = c.swatch || '#ddd';
        b.appendChild(d);
        b.appendChild(el('span', null, c.name));
        sw.appendChild(b);
      });
      p.siblings.forEach(function (s) {
        var b = button('kiosk-swatch', null, { 'data-browse': s.handle });
        var d = el('span', 'kiosk-swatch__dot');
        d.style.background = s.swatch || '#ddd';
        b.appendChild(d);
        b.appendChild(el('span', null, s.colour || s.title));
        sw.appendChild(b);
      });
      colours.appendChild(sw);
      info.appendChild(colours);
    }

    // Sizes in this store
    var sizes = el('div');
    sizes.appendChild(el('p', 'kiosk-label', t('product.sizesHere')));
    var grid = el('div', 'kiosk-sizes');
    var picked = null;
    p.sizes.forEach(function (s) {
      var state = stockState(s.count);
      var b = button('kiosk-size', null, { 'data-size': String(s.variant_id), 'data-stock': state, 'aria-pressed': String(selectedSize === s.variant_id) });
      b.appendChild(el('span', 'kiosk-size__name', s.size));
      b.appendChild(el('span', 'kiosk-size__stock', state === 'out' ? t('product.soldOut') : state === 'low' ? t('product.lastOne') : t('product.left', { n: s.count })));
      if (v.held && v.held.variant_id === s.variant_id) {
        var mark = el('span', 'kiosk-size__held');
        mark.setAttribute('aria-hidden', 'true');
        b.appendChild(mark);
      }
      if (selectedSize === s.variant_id) picked = s;
      grid.appendChild(b);
    });
    sizes.appendChild(grid);
    if (picked) {
      var st = stockState(picked.count);
      var hint = el('p', 'kiosk-hint', st === 'out' ? t('product.sizeOutHint', { size: picked.size }) : st === 'low' ? t('product.sizeLastHint', { size: picked.size }) : t('product.sizeOkHint', { size: picked.size, n: picked.count }));
      hint.setAttribute('data-stock', st);
      sizes.appendChild(hint);
    }
    sizes.appendChild(el('p', 'kiosk-online', t('product.online') + ': ' + (p.online ? t('product.onlineYes') : t('product.onlineNo'))));
    info.appendChild(sizes);

    // Fabric & details
    if (p.details.length || p.summary || p.care) {
      var det = el('details', 'kiosk-details');
      det.appendChild(el('summary', null, t('product.details')));
      if (p.details.length) {
        var dl = el('dl');
        p.details.forEach(function (d) {
          dl.appendChild(el('dt', null, d.label));
          dl.appendChild(el('dd', null, d.value));
        });
        det.appendChild(dl);
      }
      if (p.care) det.appendChild(el('p', null, p.care));
      if (p.summary) det.appendChild(el('p', null, p.summary));
      info.appendChild(det);
    }
    body.appendChild(info);
    productView.appendChild(body);

    // Wear it with
    if (p.pairs.length) {
      var pairs = el('section', 'kiosk-pairs');
      pairs.appendChild(el('p', 'kiosk-label', t('product.pairs')));
      var list = el('ul', 'kiosk-pairs__list');
      p.pairs.forEach(function (c) {
        var li = el('li');
        var b = button('kiosk-mini', null, { 'data-browse': c.handle });
        var pic = el('span', 'kiosk-mini__img');
        if (c.image) pic.appendChild(img(c.image, ''));
        b.appendChild(pic);
        b.appendChild(el('span', 'kiosk-mini__title', c.title));
        b.appendChild(el('span', 'kiosk-mini__price', c.price));
        li.appendChild(b);
        list.appendChild(li);
      });
      pairs.appendChild(list);
      productView.appendChild(pairs);
    }

    // Actions
    var bar = el('div', 'kiosk-bar');
    bar.appendChild(button('kiosk-btn kiosk-btn--primary', t('action.size'), { 'data-action': 'size' }));
    if (picked) bar.appendChild(button('kiosk-btn kiosk-btn--outline', t('action.fetch', { size: picked.size }), { 'data-action': 'fetch' }));
    else bar.appendChild(button('kiosk-btn kiosk-btn--outline', t('action.staff'), { 'data-action': 'staff' }));
    bar.appendChild(button('kiosk-btn kiosk-btn--quiet', t('action.qr'), { 'data-action': 'qr' }));
    productView.appendChild(bar);

    show('product');
    if (keepScroll) stage.scrollTop = top;
    updateChat();
  }

  stage.addEventListener('click', function (e) {
    var target = e.target.closest('button, [data-browse]');
    if (!target) return;
    touch();
    var v = view();
    if (target.hasAttribute('data-browse')) {
      var handle = target.getAttribute('data-browse');
      var colour = target.getAttribute('data-colour');
      // The colour of a piece on the tray: back to that piece, not a browse.
      for (var i = 0; colour && i < items.length; i++) {
        if (items[i].product.handle === handle && items[i].held.colour === colour) return showScanned(i);
      }
      return browse(handle, colour);
    }
    if (target.hasAttribute('data-tray-index')) return showScanned(Number(target.getAttribute('data-tray-index')));
    if (target.hasAttribute('data-thumb')) {
      imageIndex = Number(target.getAttribute('data-thumb'));
      return render(true);
    }
    if (target.hasAttribute('data-size')) {
      var id = Number(target.getAttribute('data-size'));
      selectedSize = selectedSize === id ? null : id;
      return render(true);
    }
    if (target.hasAttribute('data-kiosk-retry')) {
      tray = [];
      return show('idle');
    }
    if (target.hasAttribute('data-kiosk-open-chat')) return openChat(true);
    if (target.hasAttribute('data-kiosk-assign-open')) return openSimSheet(unknownEpc);
    var action = target.getAttribute('data-action');
    if (!v || !action) return;
    if (action === 'size') {
      openChat(false);
      if (assistant()) assistant().startTool('size', { product: v.product.handle });
    } else if (action === 'fetch') {
      var s = v.product.sizes.filter(function (x) { return x.variant_id === selectedSize; })[0];
      sendStaff('size', s ? s.size : null);
    } else if (action === 'staff') {
      openSheet('staff');
    } else if (action === 'qr') {
      openQr(v.product.qr);
    }
  });

  /* ------------------------------------------------------------------ */
  /* Chat: context, prompts, sheet on portrait screens                   */
  /* ------------------------------------------------------------------ */
  var prompts = el('div', 'kiosk-prompts');
  prompts.setAttribute('aria-label', 'Suggestions');
  (function mountPrompts() {
    var composer = assistantRoot && assistantRoot.querySelector('.assistant__composer');
    if (composer) composer.insertBefore(prompts, composer.firstChild);
  })();

  function renderPrompts() {
    prompts.textContent = '';
    var v = view();
    var list = v
      ? [['size', t('prompt.size'), true], ['ask', t('prompt.pair')], ['ask', t('prompt.stock')]]
          .concat(v.product.siblings.length ? [['ask', t('prompt.colours')]] : [])
          .concat([['ask', t('prompt.material')], ['ask', t('prompt.returns')]])
      : [['ask', t('prompt.idle1')], ['ask', t('prompt.idle2')], ['ask', t('prompt.idle3')]];
    list.forEach(function (item) {
      var b = button('kiosk-prompt' + (item[2] ? ' kiosk-prompt--tool' : ''), item[1], { 'data-kiosk-prompt': item[0] });
      prompts.appendChild(b);
    });
  }

  prompts.addEventListener('click', function (e) {
    var b = e.target.closest('[data-kiosk-prompt]');
    if (!b || !assistant()) return;
    touch();
    dirty = true;
    openChat(false);
    var v = view();
    if (b.getAttribute('data-kiosk-prompt') === 'size') assistant().startTool('size', v ? { product: v.product.handle } : {});
    else assistant().ask(b.textContent);
  });

  function updateChat() {
    var a = assistant();
    renderPrompts();
    if (!a || !a.setKiosk) return;
    var v = view();
    a.setKiosk({
      scanned: unique(items.map(function (i) { return i.product.handle; })),
      viewing: v ? v.product.handle : null,
      lang: lang,
    });
    // Mark the switch in a conversation that has started, so "this" stays clear.
    if (v && v.product.handle !== lastNoted && a.lastQuestion()) a.addNote(t('chat.viewing', { title: v.product.title }));
    lastNoted = v ? v.product.handle : null;
  }

  function chatCopy() {
    var a = assistant();
    if (a && a.setLabels) {
      a.setLabels({
        online: t('chat.status'), thinking: t('chat.thinking'), offline: t('reader.offline'),
        view: t('chat.show'), similar: t('chat.similar'), soldOut: t('chat.soldOut'), edit: t('chat.edit'), retry: t('chat.retry'),
        seeAll: t('chat.seeAll'), showMore: t('chat.showMore'),
        tools: { size: t('action.size') }
      });
    }
    if (!assistantRoot) return;
    var set = function (sel, text) { var n = assistantRoot.querySelector(sel); if (n) n.textContent = text; };
    set('#AssistantTitle', t('chat.title'));
    set('[data-assistant-welcome]', t('chat.welcome'));
    set('[data-assistant-disclaimer]', t('chat.disclaimer'));
    set('[data-assistant-jump-text]', t('chat.newMessages'));
    var input = assistantRoot.querySelector('[data-assistant-input]');
    if (input) input.placeholder = t('chat.placeholder');
    var panel = assistantRoot.querySelector('[data-assistant-panel]');
    if (panel) panel.setAttribute('lang', lang);
  }

  var portrait = window.matchMedia('(orientation: portrait), (max-width: 980px)');
  var chatToggle = q('[data-kiosk-chat-toggle]');
  function setChat(open) {
    app.setAttribute('data-chat', open ? 'open' : 'closed');
    if (chatToggle) chatToggle.setAttribute('aria-expanded', String(open));
  }
  function openChat(focus) {
    if (portrait.matches) setChat(true);
    var input = assistantRoot && assistantRoot.querySelector('[data-assistant-input]');
    if (focus && input) input.focus();
  }
  if (chatToggle) chatToggle.addEventListener('click', function () { setChat(app.getAttribute('data-chat') !== 'open'); });
  if (assistantRoot) {
    assistantRoot.addEventListener('focusin', function (e) { if (e.target.matches('[data-assistant-input]')) openChat(false); });
    assistantRoot.addEventListener('submit', function () { dirty = true; });
    // Links in the chat (public/assistant.js, kiosk mode): products open here, other pages as a QR code.
    assistantRoot.addEventListener('kiosk:product', function (e) {
      var m = String(e.detail && e.detail.url || '').match(/^\/products\/([^/?#]+)/);
      if (m) browse(decodeURIComponent(m[1]));
    });
    assistantRoot.addEventListener('kiosk:link', function (e) {
      api('/api/kiosk/qr?path=' + encodeURIComponent(e.detail && e.detail.url || '/')).then(openQr).catch(function () { toast(t('error.network')); });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Language                                                            */
  /* ------------------------------------------------------------------ */
  function setLang(next, refetch) {
    if (!STR[next]) return;
    var changed = next !== lang;
    lang = next;
    app.setAttribute('lang', lang);
    qa('[data-k]').forEach(function (n) { n.textContent = t(n.getAttribute('data-k')); });
    qa('[data-k-placeholder]').forEach(function (n) { n.placeholder = t(n.getAttribute('data-k-placeholder')); });
    qa('[data-k-label]').forEach(function (n) { n.setAttribute('aria-label', t(n.getAttribute('data-k-label'))); });
    qa('[data-kiosk-lang]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-kiosk-lang') === lang)); });
    setReader(readerStatus);
    chatCopy();
    renderPrompts();
    renderSimMode();
    renderLog();
    if (unknownEpc) showUnknown(unknownEpc);
    if (changed && refetch) refresh();
    else updateChat();
  }
  qa('[data-kiosk-lang]').forEach(function (b) {
    b.addEventListener('click', function () { touch(); setLang(b.getAttribute('data-kiosk-lang'), true); });
  });

  /* ------------------------------------------------------------------ */
  /* Sheets: staff, QR, idle warning, simulator                          */
  /* ------------------------------------------------------------------ */
  var openName = null;
  var opener = null;
  function openSheet(name) {
    closeSheets(true);
    var sheet = q('[data-kiosk-sheet="' + name + '"]');
    if (!sheet) return;
    opener = document.activeElement;
    openName = name;
    scrim.hidden = false;
    sheet.hidden = false;
    var first = sheet.querySelector('button:not([data-kiosk-close]), input');
    if (first && name !== 'sim') first.focus({ preventScroll: true });
  }
  function closeSheets(silent) {
    qa('[data-kiosk-sheet]').forEach(function (s) { s.hidden = true; });
    scrim.hidden = true;
    if (openName === 'timeout') window.clearInterval(countdownTimer);
    openName = null;
    if (!silent && opener && opener.focus) opener.focus({ preventScroll: true });
  }
  qa('[data-kiosk-close]').forEach(function (b) { b.addEventListener('click', function () { closeSheets(); }); });
  scrim.addEventListener('click', function () {
    if (openName === 'timeout') stay();
    else closeSheets();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && openName) {
      if (openName === 'timeout') stay();
      else closeSheets();
    }
  });

  qa('[data-kiosk-staff]').forEach(function (b) { b.addEventListener('click', function () { touch(); openSheet('staff'); }); });
  qa('[data-kiosk-reason]').forEach(function (b) {
    b.addEventListener('click', function () {
      var v = view();
      var s = v && selectedSize ? v.product.sizes.filter(function (x) { return x.variant_id === selectedSize; })[0] : null;
      sendStaff(b.getAttribute('data-kiosk-reason'), s ? s.size : null);
    });
  });

  var staffBusy = false;
  function sendStaff(reason, size) {
    if (staffBusy) return;
    staffBusy = true;
    touch();
    var v = view();
    api('/api/kiosk/staff', { session_id: session, lang: lang, reason: reason, handle: v ? v.product.handle : undefined, size: size || undefined })
      .then(function (data) { closeSheets(); toast(data.reply || t('staff.sent')); })
      .catch(function () { closeSheets(); toast(t('staff.failed')); })
      .then(function () { staffBusy = false; });
  }

  function openQr(data) {
    if (!data || !data.svg) return;
    q('[data-kiosk-qr]').innerHTML = data.svg; // drawn by our own server (qrcode)
    q('[data-kiosk-qr-url]').textContent = data.url;
    openSheet('qr');
  }

  /* ------------------------------------------------------------------ */
  /* Leaving: the idle reset (spec § 7.1)                                */
  /* ------------------------------------------------------------------ */
  var countdownTimer = null;
  function touch() { lastActivity = Date.now(); }
  ['pointerdown', 'keydown', 'input', 'wheel'].forEach(function (type) {
    document.addEventListener(type, function () { if (openName !== 'timeout') touch(); }, { capture: true, passive: true });
  });

  function hasSomething() {
    var a = assistant();
    return dirty || !!(a && a.lastQuestion && a.lastQuestion()) || lang !== DEFAULT_LANG;
  }

  window.setInterval(function () {
    if (openName === 'timeout' || trayLive || !hasSomething()) return;
    if (Date.now() - lastActivity >= IDLE_MS) warn();
  }, 1000);

  function warn() {
    openSheet('timeout');
    var left = Math.round(WARN_MS / 1000);
    var lead = q('[data-kiosk-timeout-lead]');
    var count = q('[data-kiosk-countdown]');
    function tick() {
      lead.textContent = t('timeout.lead', { n: left });
      count.textContent = String(left);
      if (left-- <= 0) {
        window.clearInterval(countdownTimer);
        resetAll();
      }
    }
    tick();
    countdownTimer = window.setInterval(tick, 1000);
  }
  function stay() {
    window.clearInterval(countdownTimer);
    closeSheets();
    touch();
  }
  q('[data-kiosk-stay]').addEventListener('click', stay);

  function resetAll() {
    window.clearInterval(countdownTimer);
    closeSheets(true);
    scanSeq++;
    reading(false);
    var a = assistant();
    if (a && a.reset) a.reset();
    tray = [];
    trayLive = false;
    items = [];
    current = null;
    selectedSize = null;
    dirty = false;
    lastNoted = null;
    session = newSession();
    simPlaced = [];
    simNearby = [];
    simSync();
    forgetReads();
    logEntries = [];
    renderLog();
    renderSim();
    setChat(false);
    setLang(DEFAULT_LANG, false);
    show('idle');
    touch();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  qa('[data-kiosk-home]').forEach(function (b) { b.addEventListener('click', resetAll); });

  /* ------------------------------------------------------------------ */
  /* Reader status                                                       */
  /* ------------------------------------------------------------------ */
  var readerNode = q('[data-kiosk-reader]');
  var readerText = q('[data-kiosk-reader-text]');
  var readerStatus = CFG.simulator ? 'sim' : 'ready';
  /* ready · sim · off (paused) · offline · connect (not connected yet) · wait (reconnecting) · none (relay: no reader page) */
  var READER_TEXT = { ready: 'reader.ready', sim: 'reader.sim', off: 'reader.off', offline: 'reader.offline', connect: 'reader.connect', wait: 'reader.reconnecting', none: 'reader.none' };
  var readerName = '';
  function setReader(status, name) {
    readerStatus = status;
    if (name !== undefined) readerName = name || '';
    var shown = navigator.onLine === false ? 'offline' : status;
    readerNode.setAttribute('data-status', shown);
    readerText.textContent = t(READER_TEXT[shown]) + (shown === 'ready' && readerName ? ' · ' + readerName : '');
  }
  window.addEventListener('online', function () { setReader(readerStatus); });
  window.addEventListener('offline', function () { setReader(readerStatus); });

  /* ------------------------------------------------------------------ */
  /* Source 1 — HID: a reader typing the EPC and Enter                   */
  /* ------------------------------------------------------------------ */
  var hidBuf = '';
  var hidFast = 0;
  var hidLast = 0;
  var hidBatch = [];
  var hidBatchAt = 0;
  var hidTimer = null;

  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var now = performance.now();
    var gap = now - hidLast;
    hidLast = now;
    if (e.key === 'Enter') {
      var code = hidBuf.toUpperCase();
      var burst = hidFast >= code.length - 2;
      hidBuf = '';
      hidFast = 0;
      if (EPC_RE.test(code) && burst) {
        // A reader, not a person: keep the code out of the chat box and don't send it.
        e.preventDefault();
        e.stopPropagation();
        stripTyped(e.target, code);
        hidRead(code);
      }
      return;
    }
    if (e.key && e.key.length === 1 && /[0-9a-f]/i.test(e.key)) {
      if (gap > HID_GAP_MS) { hidBuf = ''; hidFast = 0; } else hidFast++;
      hidBuf = (hidBuf + e.key).slice(-64);
    } else if (e.key !== 'Shift') {
      hidBuf = '';
      hidFast = 0;
    }
  }, true);

  function stripTyped(target, code) {
    if (!target || !('value' in target)) return;
    var value = String(target.value);
    if (value.toUpperCase().slice(-code.length) === code) {
      target.value = value.slice(0, -code.length);
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function hidRead(epc) {
    var now = Date.now();
    if (now - hidBatchAt > HID_BATCH_MS) hidBatch = [];
    hidBatchAt = now;
    if (hidBatch.indexOf(epc) < 0) hidBatch.push(epc);
    window.clearTimeout(hidTimer);
    hidTimer = window.setTimeout(function () { setTray(hidBatch.slice(), 'hid'); }, 150);
  }

  /* ------------------------------------------------------------------ */
  /* Reader log: what the reader saw and what the kiosk did with it      */
  /* ------------------------------------------------------------------ */
  // For demonstrations — opened from the simulator sheet, or with ?log=1 on a
  // real reader — to show that a swipe or stock hanging nearby changes nothing.
  var logPanel = q('[data-kiosk-log]');
  var logList = q('[data-kiosk-log-list]');
  var logRule = q('[data-kiosk-log-rule]');
  var logEntries = [];
  var LOG_MAX = 4;          // keeps the panel off most of the product photo

  function logRead(kind, epc, extra) {
    logEntries.unshift(Object.assign({ kind: kind, epc: epc }, extra || {}));
    if (logEntries.length > LOG_MAX) logEntries.length = LOG_MAX;
    renderLog();
  }

  function seconds(ms) {
    var s = (Math.max(ms, 100) / 1000).toFixed(1);
    return lang === 'vi' ? s.replace('.', ',') : s;
  }

  function labelOf(epc) {
    var sim = simIndex && simIndex[epc];
    if (sim) return sim.title + ' · ' + (sim.sold ? t('sim.sold') : sim.size);
    for (var i = 0; i < items.length; i++) {
      if (items[i].epc === epc) return items[i].product.title + (items[i].held.size ? ' · ' + items[i].held.size : '');
    }
    return t('log.tag', { id: epc.slice(-6) });
  }

  function renderLog() {
    if (!logPanel || logPanel.hidden) return;
    logRule.textContent = t('log.rule', { s: seconds(DWELL_MS), rssi: RSSI_MIN });
    logList.textContent = '';
    if (!logEntries.length) logList.appendChild(el('li', 'kiosk-log__empty', t('log.empty')));
    logEntries.forEach(function (e) {
      var li = el('li', 'kiosk-log__item');
      li.setAttribute('data-kind', e.kind);
      li.appendChild(el('span', 'kiosk-log__verdict', t('log.' + e.kind)));
      li.appendChild(el('span', 'kiosk-log__what', labelOf(e.epc)));
      li.appendChild(el('span', 'kiosk-log__why', t('log.' + e.kind + '.why', { s: e.ms != null ? seconds(e.ms) : '', rssi: e.rssi })));
      logList.appendChild(li);
    });
  }

  function showLog(on) {
    if (!logPanel) return;
    logPanel.hidden = !on;
    qa('[data-kiosk-log-toggle]').forEach(function (b) { if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', String(on)); });
    renderLog();
  }
  qa('[data-kiosk-log-toggle]').forEach(function (b) {
    b.addEventListener('click', function () { showLog(logPanel.hidden); });
  });
  if (PARAMS.get('log') === '1') showLog(true);

  /* ------------------------------------------------------------------ */
  /* Reads with signal strength → the tray (spec § 4.3)                  */
  /* ------------------------------------------------------------------ */
  // The relay, the NHR reader, the bridge and the simulator stream raw reads
  // into feed(). A tag counts as on the tray only when it is read strongly and
  // keeps being read for DWELL_MS: stock hanging nearby is weak, and an item
  // swept past the tray is strong but brief. settle() hands the tray to
  // setTray() only when it changes, so a shopper browsing another product is
  // not pulled back every tick and the idle reset still runs. While the reader
  // reconnects (holdTray), missing reads are neither a lift nor a swipe.
  var seen = {};      // epc → { first, last, hits, on, weakAt } (ms)
  var onTray = [];    // the set last handed to setTray()
  var settleTimer = null;
  var feedSource = 'reader';
  var holdUntil = 0;
  // How often reads arrive (moving average): ~0.15 s from a reader, but a relay
  // whose reader tab is throttled, or a busy Wi-Fi, delivers them in bursts up
  // to a second or two apart. The gap and lift times stretch to a few bursts,
  // so a piece lying still is neither a run of swipes nor lifted between them.
  var feedAt = 0;
  var feedEvery = 0;
  function gapMs() { return Math.max(GAP_MS, feedEvery * PACE_GAPS); }
  function liftMs() { return Math.max(LIFT_MS, feedEvery * PACE_GAPS); }
  // A relay whose reader page also sends while it reads nothing (an empty batch
  // every few hundred ms, marked beats: kiosk-reader.js) makes silence mean
  // something: the reads are held up on the way, not lifted. The server stops
  // for a moment (reloading the catalogue blocks it ~2 s, `next dev` compiling
  // a route longer), so does Wi-Fi. settle() waits such a silence out, up to
  // QUIET_MS; a reader that is gone while the server runs is reported sooner
  // (status 'none' after ~9 s, see streamStatus).
  var beatAt = 0;     // the relay's last batch marked beats; 0 when its reader isn't reading

  function feed(tags, source) {
    if (!Array.isArray(tags)) return;
    if (source) feedSource = source;
    startReader();
    var now = Date.now();
    var since = now - feedAt;
    if (feedAt && since < 3000) feedEvery = feedEvery ? feedEvery * 0.8 + since * 0.2 : since;
    feedAt = now;
    var gap = gapMs();
    tags.forEach(function (tag) {
      var epc = String((tag && tag.epc) || '').toUpperCase();
      if (!EPC_RE.test(epc)) return;
      var s = seen[epc] || (seen[epc] = { first: 0, last: 0, hits: 0, on: false, weakAt: 0 });
      if (typeof tag.rssi === 'number' && tag.rssi < RSSI_MIN) {
        if (!s.on && now - s.weakAt > 3000) logRead('weak', epc, { rssi: Math.round(tag.rssi) });
        s.weakAt = now;
        return;
      }
      if (now - s.last > gap) { s.first = now; s.hits = 0; }
      // Batched reads (the NHR SDK coalesces ~100 ms) count as several hits.
      s.hits += Math.max(1, Math.min(3, Number(tag.count) || 1));
      s.last = now;
    });
  }

  function settle() {
    var now = Date.now();
    var gap = gapMs();
    var lift = liftMs();
    var quiet = now - beatAt;
    var holding = now < holdUntil || (beatAt > 0 && quiet > gap && quiet < QUIET_MS);
    var on = [];
    Object.keys(seen).forEach(function (epc) {
      var s = seen[epc];
      if (!s.on && s.hits >= DWELL_HITS && s.last - s.first >= DWELL_MS) {
        s.on = true;
        logRead('placed', epc, { ms: s.last - s.first });
      } else if (holding) {
        // no reads because the reader is down: wait
      } else if (!s.on && s.hits && now - s.last > gap) {
        logRead('swipe', epc, { ms: s.last - s.first });
        s.hits = 0;
      } else if (s.on && now - s.last > lift) {
        s.on = false;
        s.hits = 0;
        logRead('lifted', epc);
      }
      if (s.on) on.push(epc);
      else if (!holding && now - Math.max(s.last, s.weakAt) > lift * 5) delete seen[epc];
    });
    if (sameSet(on, onTray)) return;
    onTray = on;
    setTray(on.slice(), feedSource);
  }

  function startReader() {
    if (!settleTimer) settleTimer = window.setInterval(settle, 250);
  }
  function forgetReads() {
    seen = {};
    onTray = [];
    feedAt = 0;
    feedEvery = 0;
  }

  /* The reader is down for a moment (link drop, relay reconnecting): don't take it as a lift. */
  function holdTray(ms) { holdUntil = Math.max(holdUntil, Date.now() + ms); }

  /* A batch from the relay (see beatAt). Back after a silence, the pieces still there get a moment to be read again. */
  function relayBatch(data) {
    if (data.beats !== true) return;
    var now = Date.now();
    if (beatAt && now - beatAt > gapMs()) holdTray(liftMs());
    beatAt = now;
  }

  /* A status message from the bridge or the relay. */
  function streamStatus(data) {
    if (typeof data.rssi_min === 'number' && !PARAMS.get('rssi')) RSSI_MIN = data.rssi_min;
    // A reader that isn't reading sends no batches: its silence says nothing.
    if (data.reader !== 'connected') beatAt = 0;
    if (data.reader === 'connected') {
      setReader('ready', data.name || data.model);
      holdTray(1500);
    } else if (data.reader === 'reconnecting') {
      setReader('wait');
      holdTray(HOLD_MS);
    } else if (data.reader === 'none') {
      setReader('none');
    } else {
      setReader('off');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Source 2 — relay: /kiosk?relay=<channel> (lib/kiosk-relay.ts)       */
  /* ------------------------------------------------------------------ */
  var relayChannel = (function () {
    var v = PARAMS.get('relay');
    if (v == null) return null;
    v = String(v).trim().toLowerCase();
    return /^[a-z0-9-]{1,40}$/.test(v) && v !== '1' ? v : 'default';
  })();
  (function relay() {
    if (!relayChannel) return;
    if (!window.EventSource) return setReader('off');
    setReader('none');
    var url = '/api/kiosk/reader/stream?channel=' + encodeURIComponent(relayChannel) + (token ? '&token=' + encodeURIComponent(token) : '');
    var es = new EventSource(url);
    es.onmessage = function (msg) {
      var data;
      try { data = JSON.parse(msg.data); } catch (e) { return; }
      if (data.type === 'tags') {
        relayBatch(data);
        feed(data.tags, 'relay');
      } else if (data.type === 'status') streamStatus(data);
    };
    // EventSource reconnects by itself (retry: 2000).
    es.onerror = function () {
      holdTray(HOLD_MS);
      setReader('wait');
    };
  })();

  /* ------------------------------------------------------------------ */
  /* Source 3 — bridge: a local process over a WebSocket (spec § 6.3)   */
  /* ------------------------------------------------------------------ */
  (function bridge() {
    var param = PARAMS.get('bridge');
    if (!param || !window.WebSocket) return;
    var url = /^wss?:\/\//.test(param) ? param : 'ws://127.0.0.1:8765';
    function connect() {
      var ws;
      try { ws = new WebSocket(url); } catch (e) { return window.setTimeout(connect, 3000); }
      ws.onopen = function () { setReader('ready'); ws.send(JSON.stringify({ type: 'start' })); };
      ws.onclose = function () { setReader('off'); window.setTimeout(connect, 3000); };
      ws.onmessage = function (msg) {
        var data;
        try { data = JSON.parse(msg.data); } catch (e) { return; }
        if (data.type === 'status') streamStatus(data);
        else if (data.type === 'tags') feed(data.tags, 'bridge');
      };
    }
    startReader();
    connect();
  })();

  /* Source 4 — nhr: the Nextwaves NHR reader on this browser (public/nhr-reader.js) */
  (function nhr() {
    var btn = q('[data-kiosk-reader-connect]');
    var Sdk = window.NhrSdk;
    if (!btn || relayChannel || PARAMS.get('bridge') || !Sdk) return;
    var fake = PARAMS.get('fake') === '1';
    if (!fake && !Sdk.NhrReader.isSupported()) return; // Safari: use ?relay= with /kiosk/reader on a computer
    var reader = fake ? new Sdk.FakeReader({ power: NHR_POWER }) : new Sdk.NhrReader({ power: NHR_POWER, batchIntervalMs: 100 });
    var NAME_KEY = 'moda:rfid:device';
    btn.hidden = false;
    setReader('connect');

    reader.on('tags', function (tags) { feed(tags, 'nhr'); });
    reader.on('connection', function (c) {
      if (c.connected) {
        setReader('ready', c.deviceName);
        holdTray(1500);
        btn.hidden = true;
      } else if (c.reconnecting) {
        setReader('wait');
        holdTray(HOLD_MS);
      } else {
        setReader('connect');
        btn.hidden = false;
        if (c.error) toast(t('reader.lost'));
      }
    });
    // The trigger stops the reader's scan on release; the kiosk reads all the time.
    reader.on('scanState', function (s) {
      if (!s.running && s.origin === 'device' && reader.connected) window.setTimeout(function () { reader.startInventory().catch(function () {}); }, 300);
    });

    btn.addEventListener('click', function () {
      touch();
      btn.disabled = true;
      setReader('wait');
      reader.connect({ preferredDeviceName: stored(NAME_KEY) || undefined })
        .then(function (r) {
          try { window.localStorage.setItem(NAME_KEY, r.deviceName); } catch (e) {}
          return reader.startInventory({ power: NHR_POWER });
        })
        .catch(function (err) {
          setReader('connect');
          // Closing the chooser is not an error worth a toast.
          if (!/cancel/i.test(String((err && err.name) || '') + String((err && err.message) || ''))) toast(t('reader.failed'));
        })
        .then(function () { btn.disabled = false; });
    });
    if (fake) {
      // ?fake=1: no hardware — the simulator's pieces go in front of this reader (simSync).
      window.modaFakeReader = reader;
    }
  })();

  /* ------------------------------------------------------------------ */
  /* Source 3 — simulator                                                */
  /* ------------------------------------------------------------------ */
  // It plays a reader: pieces on the tray are read strongly ~8 times a second,
  // pieces on a rail near the kiosk weakly, and a swipe is four strong reads in
  // 0.3 s. All of it goes through feed(), like a real reader.
  var simPlaced = [];   // on the tray
  var simNearby = [];   // on a rail about 1 m away
  var simMode = 'place';
  var simData = null;
  var simIndex = {};    // epc → { title, size, sold }, for the reader log
  var simList = q('[data-kiosk-sim-list]');
  var simSearch = q('[data-kiosk-sim-search]');

  function jitter(base, spread) { return base + Math.round((Math.random() * 2 - 1) * spread); }

  if (CFG.simulator) {
    startReader();
    var simTick = 0;
    window.setInterval(function () {
      simTick++;
      if (fakeReader()) return; // ?fake=1: the fake reader reads them (simSync)
      var reads = simPlaced.map(function (epc) { return { epc: epc, rssi: jitter(-41, 4) }; });
      if (simTick % 2 === 0) reads = reads.concat(simNearby.map(function (epc) { return { epc: epc, rssi: jitter(-70, 3) }; }));
      if (reads.length) feed(reads, 'sim');
    }, 120);
  }

  function simSwipe(epc) {
    [0, 100, 200, 300].forEach(function (at) {
      window.setTimeout(function () { feed([{ epc: epc, rssi: jitter(-45, 3) }], 'sim'); }, at);
    });
  }

  function indexSim() {
    simIndex = {};
    simData.forEach(function (p) {
      p.sizes.forEach(function (s) {
        if (s.epc) simIndex[s.epc] = { title: p.title, size: s.size };
        if (s.sold) simIndex[s.sold] = { title: p.title, size: s.size, sold: true };
      });
    });
  }

  function renderSimMode() {
    qa('[data-kiosk-sim-mode]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-kiosk-sim-mode') === simMode)); });
    var lead = q('[data-kiosk-sim-lead]');
    if (lead) lead.textContent = assignEpc ? t('assign.lead', { id: assignEpc.slice(-6) }) : t(simMode === 'place' ? 'sim.lead' : 'sim.lead.' + simMode);
    // Assigning a tag: only the product list (and its search) is needed.
    qa('.kiosk-sim__modes, [data-kiosk-sim-epc], [data-kiosk-sim-unknown], [data-kiosk-sim-clear]').forEach(function (n) { n.hidden = !!assignEpc; });
  }
  qa('[data-kiosk-sim-mode]').forEach(function (b) {
    b.addEventListener('click', function () {
      simMode = b.getAttribute('data-kiosk-sim-mode');
      renderSimMode();
    });
  });

  function renderSim() {
    if (!simList || !simData) return;
    var term = simSearch ? simSearch.value.trim().toLowerCase() : '';
    simList.textContent = '';
    simData.filter(function (p) {
      return !term || p.title.toLowerCase().indexOf(term) >= 0 || p.sku.toLowerCase().indexOf(term) >= 0;
    }).forEach(function (p) {
      var li = el('li', 'kiosk-sim__item');
      li.appendChild(img(p.image, ''));
      var body = el('div', 'kiosk-sim__body');
      body.appendChild(el('span', 'kiosk-sim__title', p.title));
      body.appendChild(el('span', 'kiosk-sim__sku', p.sku));
      var sizes = el('div', 'kiosk-sim__sizes');
      p.sizes.forEach(function (s) {
        if (assignEpc) return sizes.appendChild(button(null, s.size, { 'data-sim-sku': s.sku || '' }));
        var b = button(null, s.size, simAttrs(s.epc));
        if (!s.epc) b.disabled = true;
        sizes.appendChild(b);
      });
      var first = p.sizes[0];
      if (first && !assignEpc) sizes.appendChild(button('is-sold', t('sim.sold'), simAttrs(first.sold)));
      body.appendChild(sizes);
      li.appendChild(body);
      simList.appendChild(li);
    });
  }

  /* ?fake=1 with the fake NHR reader connected: the simulator's pieces go in front of it instead (public/nhr-reader.js). */
  function fakeReader() {
    var f = window.modaFakeReader;
    return f && f.connected ? f : null;
  }
  function simSync() {
    var fake = fakeReader();
    if (!fake) return;
    fake.clear();
    simPlaced.forEach(function (e) { fake.place(e, 'near'); });
    simNearby.forEach(function (e) { fake.place(e, 'far'); });
  }

  function simAttrs(epc) {
    return {
      'data-sim-epc': epc || '',
      'aria-pressed': String(!!epc && simPlaced.indexOf(epc) >= 0),
      'data-sim-nearby': String(!!epc && simNearby.indexOf(epc) >= 0),
    };
  }

  /* One tap, by mode: place / lift, swipe past once, hang nearby / take away. */
  function simAct(epc) {
    epc = String(epc || '').trim().toUpperCase();
    if (!EPC_RE.test(epc)) return;
    var placed = simPlaced.indexOf(epc);
    var nearby = simNearby.indexOf(epc);
    var close = true;
    if (simMode === 'swipe') {
      simSwipe(epc);
    } else if (simMode === 'nearby') {
      if (placed >= 0) simPlaced.splice(placed, 1);
      if (nearby >= 0) { simNearby.splice(nearby, 1); close = false; }
      else simNearby.push(epc);
    } else {
      if (nearby >= 0) simNearby.splice(nearby, 1);
      if (placed >= 0) { simPlaced.splice(placed, 1); close = false; }
      else simPlaced.push(epc);
    }
    simSync();
    renderSim();
    if (close) closeSheets(true); // so the screen and the reader log are in view
  }

  /* The sheet, normally or to assign an unknown tag (assign = its EPC). */
  var assignEpc = null;
  var simOpen = q('[data-kiosk-sim-open]');
  function openSimSheet(assign) {
    if (!simOpen) return;
    assignEpc = assign || null;
    openSheet('sim');
    renderSimMode();
    if (simData) return renderSim();
    api('/api/kiosk/simulator').then(function (data) { simData = data.products || []; indexSim(); renderSim(); }).catch(function () { toast(t('error.network')); });
  }

  var assigning = false;
  function assignTo(b) {
    var sku = b.getAttribute('data-sim-sku');
    if (!sku || !assignEpc || assigning) return;
    assigning = true;
    var epc = assignEpc;
    var row = b.closest('.kiosk-sim__item');
    var name = (row ? row.querySelector('.kiosk-sim__title').textContent : sku) + ' · ' + b.textContent;
    api('/api/kiosk/tags', { epc: epc, sku: sku })
      .then(function () {
        assignEpc = null;
        closeSheets(true);
        toast(t('assign.done', { item: name }));
        if (tray.indexOf(epc) >= 0) scan(tray.slice(), epc); // still on the tray: show it now
      })
      .catch(function () { toast(t('assign.failed')); })
      .then(function () { assigning = false; });
  }

  if (simOpen) {
    simOpen.addEventListener('click', function () { openSimSheet(null); });
    simList.addEventListener('click', function (e) {
      var a = e.target.closest('[data-sim-sku]');
      if (a && assignEpc) return assignTo(a);
      var b = e.target.closest('[data-sim-epc]');
      if (b && !b.disabled) simAct(b.getAttribute('data-sim-epc'));
    });
    simSearch.addEventListener('input', renderSim);
    q('[data-kiosk-sim-epc]').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = e.target.querySelector('input');
      simAct(input.value);
      input.value = '';
    });
    q('[data-kiosk-sim-clear]').addEventListener('click', function () {
      simPlaced = [];
      simNearby = [];
      simSync();
      renderSim();
      closeSheets(true);
    });
    q('[data-kiosk-sim-unknown]').addEventListener('click', function () {
      var hex = 'E2';
      for (var i = 0; i < 22; i++) hex += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
      simPlaced = [hex];
      simNearby = [];
      simSync();
      renderSim();
      closeSheets(true);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Start — after assistant.js, so window.modaAssistant is there        */
  /* ------------------------------------------------------------------ */
  function start() {
    setReader(readerStatus);
    chatCopy();
    renderPrompts();
    updateChat();
  }
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
