/*
 * MODA shopping assistant — runs the chat rendered by components/ContactBubble.tsx
 * and talks to POST /api/assistant. Spec: docs/ASSISTANT-UX.md, and
 * docs/ASSISTANT-WORKSPACE.md for the /assistant page (page mode), tool cards
 * and the style profile.
 *
 * Tools (size finder, colour match, order tracking …) are messages with
 * role 'tool' whose cards are drawn by public/assistant-tools.js, through the
 * small API published at the end of this file (window.modaAssistant).
 *
 * Plain JavaScript like public/theme.js: React never hydrates the page body
 * (components/StaticBody), and every navigation is a full page load, so the
 * conversation lives in sessionStorage and the layout choice (docked, expanded)
 * in localStorage. A signed-in customer's chats are also saved to their account
 * and listed under "Your chats" (section "Saved chats" below;
 * docs/ASSISTANT-WORKSPACE.md § 11).
 *
 * Safety: server text is only ever set with textContent, and only same-site
 * paths become links. Photos are re-encoded in the browser (≤ 1280 px JPEG),
 * which also drops EXIF data such as GPS location before upload.
 */
(function () {
  'use strict';

  var activeGlobalCleanup = null;
  /*
   * A request outlives the chat that sent it when the page's body is rebuilt (React re-renders
   * StaticBody from its saved markup: in development every server-file change refreshes the page
   * this way). The observer at the end boots a new chat on the new root, but the reply still comes
   * back to the old one, whose DOM is gone: it was saved, so it showed only after a reload. So the
   * chat on the root in the page now is `live`, and `pending` is the request in flight, whichever
   * chat sent it: a detached chat hands its reply to `live`, which shows "thinking" until then.
   */
  var live = null;
  var pending = null;
  var boundRoots = typeof WeakSet === 'function' ? new WeakSet() : null;
  var boundForms = typeof WeakSet === 'function' ? new WeakSet() : null;

  function isRootBound(n) {
    return boundRoots ? boundRoots.has(n) : !!n.__assistantInit;
  }
  function markRootBound(n) {
    if (boundRoots) boundRoots.add(n);
    else n.__assistantInit = true;
  }
  function isFormBound(f) {
    return boundForms ? boundForms.has(f) : !!f.__assistantBound;
  }
  function markFormBound(f) {
    if (boundForms) boundForms.add(f);
    else f.__assistantBound = true;
  }

  function bootAssistant(root) {
    if (!root) return;
    var boundForm = root.querySelector('[data-assistant-form]');
    if (isRootBound(root) && (!boundForm || isFormBound(boundForm))) return;
    markRootBound(root);
    if (boundForm) markFormBound(boundForm);

    if (activeGlobalCleanup) {
      try { activeGlobalCleanup(); } catch (e) {}
      activeGlobalCleanup = null;
    }
    var globalListeners = [];
    function onGlobal(target, type, fn) {
      target.addEventListener(type, fn);
      globalListeners.push(function () { target.removeEventListener(type, fn); });
    }
    activeGlobalCleanup = function () {
      for (var i = 0; i < globalListeners.length; i++) globalListeners[i]();
      globalListeners = [];
    };

  var STORE_KEY = 'moda:assistant';
  var UI_KEY = 'moda:assistant:ui';
  var PROFILE_KEY = 'moda:profile';
  var TOOLS = ['colour', 'size', 'order', 'request', 'contact'];
  var MAX_KEPT = 40;
  var HISTORY_SENT = 6;
  var MAX_CHARS = 500;
  var MAX_UPLOAD = 10 * 1024 * 1024;
  var MAX_EDGE = 1280;
  var TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var NAME = root.getAttribute('data-assistant-name') || 'Assistant';
  /* The /assistant page: the chat is part of the page, always open. */
  var embedded = root.hasAttribute('data-embedded');
  /*
   * The in-store kiosk (/kiosk, public/kiosk.js; docs/architecture/rfid_self_scan_kiosk.md § 7.3):
   * no style profile, only the tools that make sense on a shared screen, product links open on the
   * kiosk instead of leaving it, and every message carries the products on the tray (setKiosk).
   */
  var kiosk = root.hasAttribute('data-kiosk');
  var KIOSK_TOOLS = ['size'];
  var kioskCtx = null;
  /* The kiosk's token (saved by kiosk.js from /kiosk?token=): without it the server ignores the tray context. */
  function kioskAuth() {
    if (!kiosk) return null;
    try { var t = window.localStorage.getItem('moda:kiosk:token'); return t ? 'Kiosk ' + t : null; } catch (e) { return null; }
  }
  /* Copy kiosk.js can translate (setLabels). */
  var labels = {
    online: 'Online · replies instantly', thinking: 'Thinking…', offline: 'Offline — check your connection',
    view: 'View', similar: 'Similar', soldOut: 'Sold out', edit: 'Edit', retry: 'Retry',
    seeAll: 'See all {n}', showMore: 'Show {n} more', tools: {}
  };

  function q(sel) { return root.querySelector(sel); }
  var html = document.documentElement;
  var toggle = q('[data-assistant-toggle]');
  var panel = q('[data-assistant-panel]');
  var body = q('[data-assistant-body]');
  var log = q('[data-assistant-log]');
  var chips = q('[data-assistant-chips]');
  var form = q('[data-assistant-form]');
  var input = q('[data-assistant-input]');
  var send = q('[data-assistant-send]');
  var fileInput = q('[data-assistant-file]');
  var attachBtn = q('[data-assistant-attach]');
  var tray = q('[data-assistant-tray]');
  var hint = q('[data-assistant-hint]');
  var drop = q('[data-assistant-drop]');
  var dropText = q('[data-assistant-drop-text]');
  var jump = q('[data-assistant-jump]');
  var announcer = q('[data-assistant-announce]');
  var statusText = q('[data-assistant-status-text]');
  var unread = q('[data-assistant-unread]');
  var expandBtn = q('[data-assistant-expand]');
  var dockBtn = q('[data-assistant-dock]');
  var composer = q('.assistant__composer');

  var mqSheet = window.matchMedia('(max-width: 639.98px)');
  var mqWide = window.matchMedia('(min-width: 1024px)');
  var mqDock = window.matchMedia('(min-width: 1280px)');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ------------------------------------------------------------------ */
  /* Storage                                                             */
  /* ------------------------------------------------------------------ */
  function readJSON(store, key, fallback) {
    try {
      var v = JSON.parse(window[store].getItem(key));
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function writeJSON(store, key, value) {
    try { window[store].setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  var history = readJSON('sessionStorage', STORE_KEY, []);
  if (!Array.isArray(history)) history = [];
  var sessionId = readJSON('sessionStorage', STORE_KEY + ':session', null);
  if (typeof sessionId !== 'string') sessionId = null;
  var ui = readJSON('localStorage', UI_KEY, {});
  if (!ui || typeof ui !== 'object') ui = {};
  /* Saved chats (signed-in customers, docs/ASSISTANT-WORKSPACE.md § 11): this tab's chat's id on the
     server, the account it was saved to (an opaque tag), the changes made and the last one saved. */
  var stored = readJSON('sessionStorage', STORE_KEY + ':sync', null) || {};
  var chatSync = {
    id: typeof stored.id === 'string' ? stored.id : null,
    owner: typeof stored.owner === 'string' ? stored.owner : null,
    rev: Number(stored.rev) || 0,
    done: Number(stored.done) || 0
  };
  function saveSync() { writeJSON('sessionStorage', STORE_KEY + ':sync', chatSync); }

  /* Every change to the conversation: kept in this tab, and saved to the account shortly after. */
  function save() {
    keep();
    changed();
  }
  function keep() {
    // Drop the oldest messages first; a failed write (quota) retries without photo thumbnails.
    var kept = history.slice(-MAX_KEPT);
    try {
      window.sessionStorage.setItem(STORE_KEY, JSON.stringify(kept));
    } catch (e) {
      writeJSON('sessionStorage', STORE_KEY, kept.map(function (m) {
        if (!m.image) return m;
        var c = Object.assign({}, m);
        c.image = { name: m.image.name, thumb: null };
        return c;
      }));
    }
  }
  function saveUi() { writeJSON('localStorage', UI_KEY, { docked: !!ui.docked, expanded: !!ui.expanded }); }

  /* The style profile (season, sizes, fit), sent with every message; measurements stay on the device. */
  function profileForServer() {
    if (kiosk) return null;
    var p = readJSON('localStorage', PROFILE_KEY, null);
    if (!p || typeof p !== 'object') return null;
    var out = { season: p.season || null, sizes: p.sizes || {}, fit: p.fit || null };
    return out.season || out.fit || Object.keys(out.sizes).length ? out : null;
  }

  var seq = 0;
  function uid() { return Date.now().toString(36) + (seq++).toString(36); }

  /* Photos sent this page view, by message id, so Edit and Retry can resend them. */
  var sentPhotos = {};

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */
  var busy = false;
  var xhr = null;
  var pendingTimer = null;
  var typingRow = null;
  var opener = null;
  var attachment = null;   // { id, file, blob, name, size, thumb, url, color, state, error }
  var editing = null;      // { removed: [...messages], attachment }
  var inerted = [];
  var lastQuickAdd = null;
  /* Tool cards by message id, kept across re-renders so a half-filled form or a running camera survives. */
  var toolRenderers = {};
  var toolNodes = {};
  /* Rich parts of a reply (palette, order status …), drawn by assistant-tools.js: m.blocks = [{ type, data }]. */
  var blockRenderers = {};

  /* ------------------------------------------------------------------ */
  /* DOM helpers                                                         */
  /* ------------------------------------------------------------------ */
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function svg(paths, size) {
    var s = size || 14;
    var wrap = document.createElement('span');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.style.display = 'inline-flex';
    wrap.innerHTML = '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
    return wrap;
  }
  var ICON_COPY = '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>';
  var ICON_RETRY = '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>';
  var ICON_EDIT = '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>';
  var ICON_ALERT = '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>';
  var ICON_TRASH = '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13M9 7V4h6v3"/>';

  function safeUrl(url) {
    return typeof url === 'string' && url.charAt(0) === '/' && url.charAt(1) !== '/' && url.charAt(1) !== '\\' ? url : null;
  }
  function safeImage(src) {
    if (typeof src !== 'string') return null;
    if (/^data:image\/(jpeg|png|webp);base64,/.test(src)) return src;
    if (/^https:\/\//.test(src) || safeUrl(src)) return src;
    return null;
  }
  function formatBytes(n) {
    return n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1).replace(/\.0$/, '') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  }
  function announce(text) {
    announcer.textContent = '';
    window.setTimeout(function () { announcer.textContent = text; }, 60);
  }
  function setHint(text, isError) {
    var next = text || '';
    if (hint.textContent !== next) hint.textContent = next;
    hint.classList.toggle('is-error', !!isError);
  }

  /* ------------------------------------------------------------------ */
  /* Scrolling                                                           */
  /* ------------------------------------------------------------------ */
  function nearBottom() { return log.scrollHeight - log.scrollTop - log.clientHeight < 80; }
  function scrollDown(force) {
    if (force || nearBottom()) {
      log.scrollTop = log.scrollHeight;
      jump.hidden = true;
    } else {
      jump.style.bottom = composer.offsetHeight + 12 + 'px';
      jump.hidden = false;
    }
  }
  log.addEventListener('scroll', function () { if (nearBottom()) jump.hidden = true; });
  jump.addEventListener('click', function () {
    log.scrollTo({ top: log.scrollHeight, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    jump.hidden = true;
    input.focus({ preventScroll: true });
  });

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */
  function avatar() {
    var a = el('span', 'assistant-msg__avatar');
    a.setAttribute('aria-hidden', 'true');
    a.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 2.5 14.2 9 21 11.5l-6.8 2.5L12 20.5 9.8 14 3 11.5 9.8 9 12 2.5Z"/></svg>';
    return a;
  }

  function actionButton(label, icon, onClick) {
    var b = el('button', 'assistant-msg__action');
    b.type = 'button';
    b.appendChild(svg(icon));
    b.appendChild(el('span', null, label));
    b.addEventListener('click', onClick);
    return b;
  }

  function card(p) {
    var url = safeUrl(p.url);
    if (!url) return null;
    var item = el('li', 'assistant-card');
    var media = el('a', 'assistant-card__media');
    media.href = url;
    media.tabIndex = -1;
    media.setAttribute('aria-hidden', 'true');
    var src = safeImage(p.image);
    if (src) {
      var img = el('img');
      img.src = src;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);
    }
    item.appendChild(media);

    var cardBody = el('div', 'assistant-card__body');
    if (p.vendor) cardBody.appendChild(el('span', 'assistant-card__vendor', p.vendor));
    var title = el('a', 'assistant-card__title', p.title);
    title.href = url;
    cardBody.appendChild(title);
    if (p.note) cardBody.appendChild(el('span', 'assistant-card__note', p.note));
    var prices = el('div', 'assistant-card__prices');
    prices.appendChild(el('span', 'assistant-card__price' + (p.compare_at_price ? ' is-sale' : ''), p.price));
    if (p.compare_at_price) {
      var was = el('s', 'assistant-card__compare', p.compare_at_price);
      was.setAttribute('aria-label', 'was ' + p.compare_at_price);
      prices.appendChild(was);
    }
    cardBody.appendChild(prices);

    var actions = el('div', 'assistant-card__actions');
    var action;
    if (kiosk) {
      // No cart on the kiosk: the card opens the product on the kiosk screen.
      action = el('a', 'assistant-card__action', p.available === false ? labels.soldOut : labels.view);
      action.href = url;
      action.setAttribute('aria-label', labels.view + ' ' + p.title);
    } else if (p.available === false) {
      action = el('button', 'assistant-card__action', 'Sold out');
      action.type = 'button';
      action.disabled = true;
    } else if (p.variant_id) {
      // theme.js handles [data-quick-add]: adds, then opens the cart drawer.
      action = el('button', 'assistant-card__action', 'Add to cart');
      action.type = 'button';
      action.setAttribute('data-quick-add', String(p.variant_id));
      action.setAttribute('aria-label', 'Add ' + p.title + ' to cart');
    } else {
      action = el('a', 'assistant-card__action', 'Choose options');
      action.href = url;
      action.setAttribute('aria-label', 'Choose options for ' + p.title);
    }
    actions.appendChild(action);
    var similar = el('button', 'assistant-card__similar', labels.similar);
    similar.type = 'button';
    similar.setAttribute('data-assistant-similar', url);
    similar.setAttribute('data-title', p.title);
    similar.setAttribute('aria-label', 'Find pieces similar to ' + p.title);
    actions.appendChild(similar);
    cardBody.appendChild(actions);
    item.appendChild(cardBody);
    return item;
  }

  var TOOL_LABELS = { colour: 'Find my colours', size: 'Find my size', order: 'Track my order', request: 'Start a return', contact: 'Message our team' };

  function isLastUser(m) {
    for (var i = history.length - 1; i >= 0; i--) if (history[i].role === 'user') return history[i] === m;
    return false;
  }
  /* The latest reply, ignoring tool cards and notes after it. */
  function isLastBot(m) {
    for (var i = history.length - 1; i >= 0; i--) {
      if (history[i].role === 'user') return false;
      if (history[i].role === 'bot') return history[i] === m;
    }
    return false;
  }

  function toolMessage(m) {
    if (m.done) {
      var note = el('p', 'assistant-system', m.summary || 'Done');
      note.setAttribute('data-id', m.id);
      return note;
    }
    var entry = toolNodes[m.id];
    if (!entry) {
      var render = toolRenderers[m.tool];
      var node = el('div', 'assistant-tool');
      node.setAttribute('role', 'group');
      node.setAttribute('data-tool', m.tool);
      entry = { node: node, destroy: null, pause: null };
      if (render) {
        var made = render(m, node, api);
        entry.destroy = made && made.destroy ? made.destroy : null;
        entry.pause = made && made.pause ? made.pause : null;
      } else {
        node.appendChild(el('p', 'assistant-tool__error', 'This tool isn’t available right now. Please reload the page.'));
      }
      toolNodes[m.id] = entry;
    }
    entry.node.setAttribute('data-id', m.id);
    return entry.node;
  }
  /* The chat went out of view (closed, or the tab hidden): tools release the camera. */
  function pauseTools() {
    Object.keys(toolNodes).forEach(function (id) {
      var entry = toolNodes[id];
      if (entry.pause) { try { entry.pause(); } catch (e) {} }
    });
  }
  onGlobal(document, 'visibilitychange', function () { if (document.hidden) pauseTools(); });

  function dropToolNode(id) {
    var entry = toolNodes[id];
    if (!entry) return;
    delete toolNodes[id];
    if (entry.destroy) { try { entry.destroy(); } catch (e) {} }
  }

  function appendInline(parent, str) {
    var re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    var last = 0;
    var match;
    while ((match = re.exec(str)) !== null) {
      if (match.index > last) parent.appendChild(document.createTextNode(str.slice(last, match.index)));
      var token = match[0];
      if (token.indexOf('**') === 0) {
        var strong = document.createElement('strong');
        strong.textContent = token.slice(2, -2);
        parent.appendChild(strong);
      } else {
        var code = document.createElement('code');
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      }
      last = re.lastIndex;
    }
    if (last < str.length) parent.appendChild(document.createTextNode(str.slice(last)));
  }

  function renderFormattedText(container, text) {
    container.textContent = '';
    var lines = String(text || '').split(/\r?\n/);
    var list = null;
    function flushList() {
      if (list) {
        container.appendChild(list);
        list = null;
      }
    }
    lines.forEach(function (raw) {
      var line = raw.trim();
      if (!line) {
        flushList();
        return;
      }
      var bullet = line.match(/^[-*•]\s+(.*)$/);
      var ordered = !bullet ? line.match(/^(\d+)\.\s+(.*)$/) : null;
      if (bullet || ordered) {
        if (!list) {
          list = document.createElement(bullet ? 'ul' : 'ol');
          list.style.margin = '6px 0';
          list.style.paddingLeft = '18px';
        }
        var li = document.createElement('li');
        li.style.margin = '3px 0';
        appendInline(li, bullet ? bullet[1] : ordered[2]);
        list.appendChild(li);
        return;
      }
      flushList();
      var heading = line.match(/^#{1,4}\s+(.*)$/);
      var p = document.createElement('p');
      p.style.margin = '4px 0';
      if (heading) {
        var strong = document.createElement('strong');
        appendInline(strong, heading[1]);
        p.appendChild(strong);
      } else {
        appendInline(p, line);
      }
      container.appendChild(p);
    });
    flushList();
    if (!container.childNodes.length && text) container.textContent = text;
  }

  function message(m) {
    if (m.role === 'tool') return toolMessage(m);
    if (m.role === 'system') {
      var sys = el('p', 'assistant-system', m.text);
      sys.setAttribute('data-id', m.id);
      return sys;
    }
    var row = el('div', 'assistant-msg assistant-msg--' + (m.role === 'user' ? 'user' : 'bot'));
    row.setAttribute('data-id', m.id);
    if (m.role !== 'user') row.appendChild(avatar());
    var content = el('div', 'assistant-msg__content');
    /* A reply with cards comes in three parts: text, cards, then links, chips and actions. They
       read top to bottom as before, except on the wide /assistant page, which puts the cards to
       the right of the rest (docs/ASSISTANT-WORKSPACE.md § 3.2). */
    var main = content, aside = content, foot = content;
    var withCards = m.role !== 'user' && m.products && m.products.length;
    if (withCards) {
      row.classList.add('assistant-msg--cards');
      main = el('div', 'assistant-msg__main');
      aside = el('div', 'assistant-msg__aside');
      foot = el('div', 'assistant-msg__foot');
      content.appendChild(main);
      content.appendChild(aside);
    }

    if (m.image) {
      var thumb = safeImage(m.image.thumb);
      if (thumb) {
        var photo = el('img', 'assistant-msg__photo');
        photo.src = thumb;
        photo.alt = 'Your photo: ' + (m.image.name || 'photo');
        main.appendChild(photo);
      } else {
        main.appendChild(el('span', 'assistant-system', 'Photo: ' + (m.image.name || 'photo')));
      }
    }
    if (m.text || m.role !== 'user') {
      var bubble = el('div', 'assistant-msg__bubble' + (m.error ? ' is-error' : ''));
      if (m.error) bubble.appendChild(svg(ICON_ALERT, 16));
      if (m.role === 'user') bubble.appendChild(el('span', null, m.text));
      else {
        var bodySpan = el('span', null, '');
        renderFormattedText(bodySpan, m.text);
        bubble.appendChild(bodySpan);
      }
      main.appendChild(bubble);
    }

    (m.blocks || []).forEach(function (b) {
      var render = b && blockRenderers[b.type];
      if (!render) return;
      try {
        var node = render(b.data || {}, m, api);
        if (node) main.appendChild(node);
      } catch (e) {}
    });

    if (m.products && m.products.length) {
      var list = el('ul', 'assistant-cards');
      list.setAttribute('aria-label', 'Suggested products');
      m.products.forEach(function (p) {
        var c = card(p);
        if (c) list.appendChild(c);
      });
      aside.appendChild(list);
      if (m.more) {
        var all = m.products.length + m.more.products.length >= m.more.total;
        var reveal = el('div', 'assistant-links');
        var revealBtn = el('button', 'assistant-link', (all ? labels.seeAll : labels.showMore)
          .replace('{n}', String(all ? m.more.total : m.more.products.length)));
        revealBtn.type = 'button';
        revealBtn.addEventListener('click', function () { revealMore(m); });
        reveal.appendChild(revealBtn);
        aside.appendChild(reveal);
      }
    }
    if ((m.links && m.links.length) || m.error) {
      var links = el('div', 'assistant-links');
      (m.links || []).forEach(function (l) {
        var url = safeUrl(l.url);
        if (!url) return;
        var a = el('a', 'assistant-link', l.label);
        a.href = url;
        links.appendChild(a);
      });
      if (m.error && m.retryable !== false) {
        var retry = el('button', 'assistant-link', 'Try again');
        retry.type = 'button';
        retry.addEventListener('click', function () { retryFrom(m); });
        links.appendChild(retry);
      }
      foot.appendChild(links);
    }
    if (m.role === 'bot' && !m.error && isLastBot(m) && m.followups && m.followups.length) {
      var fu = el('div', 'assistant-followups');
      fu.setAttribute('aria-label', 'Follow-up suggestions');
      m.followups.forEach(function (f) {
        var chip = el('button', 'assistant__chip', f);
        chip.type = 'button';
        chip.setAttribute('data-assistant-prompt', f);
        fu.appendChild(chip);
      });
      foot.appendChild(fu);
    }
    if (m.role === 'bot' && !m.error && isLastBot(m) && m.tools && m.tools.length) {
      var offers = el('div', 'assistant-followups');
      offers.setAttribute('aria-label', 'Tools');
      m.tools.forEach(function (t) {
        if (TOOLS.indexOf(t) < 0 || (kiosk && KIOSK_TOOLS.indexOf(t) < 0)) return;
        var chip = el('button', 'assistant__chip assistant__chip--tool', labels.tools[t] || TOOL_LABELS[t]);
        chip.type = 'button';
        chip.setAttribute('data-assistant-tool', t);
        offers.appendChild(chip);
      });
      foot.appendChild(offers);
    }

    var tools = el('div', 'assistant-msg__actions');
    if (m.role === 'user' && isLastUser(m)) {
      tools.appendChild(actionButton(labels.edit, ICON_EDIT, function () { startEdit(m); }));
    }
    if (m.role === 'bot' && !m.error) {
      // Nothing to copy to on a shared kiosk.
      var copy = kiosk ? null : actionButton('Copy', ICON_COPY, function () {
        var label = copy.lastChild;
        var done = function (ok) {
          label.textContent = ok ? 'Copied' : 'Copy failed';
          window.setTimeout(function () { label.textContent = 'Copy'; }, 2000);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(m.text).then(function () { done(true); }, function () { done(false); });
        } else done(false);
      });
      if (copy) tools.appendChild(copy);
      if (isLastBot(m) && !m.fromTool) tools.appendChild(actionButton(labels.retry, ICON_RETRY, function () { retryFrom(m); }));
    }
    if (tools.childNodes.length) foot.appendChild(tools);
    if (foot !== content && foot.childNodes.length) content.appendChild(foot);

    row.appendChild(content);
    return row;
  }

  function renderHistory() {
    Object.keys(toolNodes).forEach(function (id) {
      if (!history.some(function (m) { return m.id === id && !m.done; })) dropToolNode(id);
    });
    log.querySelectorAll('[data-id]').forEach(function (n) { n.parentNode.removeChild(n); });
    if (typingRow && typingRow.parentNode) typingRow.parentNode.removeChild(typingRow);
    history.forEach(function (m) { log.appendChild(message(m)); });
    if (typingRow) log.appendChild(typingRow);
    chips.hidden = history.length > 0;
    scrollDown(true);
    syncWorkspace();
  }

  /* The /assistant page's side columns (docs/ASSISTANT-WORKSPACE.md § 3.2): each new reply with
     product cards tucks them away so the conversation gets the full width; the header's Tools
     button brings them back until the next one. A new chat brings back the three columns. */
  var workspace = embedded && !kiosk && root.closest ? root.closest('.assistant-page') : null;
  var sidesBtn = q('[data-assistant-sides]');
  var sidesOpen = false;
  var workspaceSynced = false;
  function syncWorkspace() {
    if (!workspace) return;
    // No slide on the first layout (a reload with cards in the conversation).
    if (workspaceSynced) workspace.classList.add('is-animated');
    workspaceSynced = true;
    var cards = history.some(function (m) { return m.role === 'bot' && m.products && m.products.length; });
    var wide = cards && !sidesOpen;
    workspace.classList.toggle('has-cards', cards);
    if (sidesBtn) {
      sidesBtn.setAttribute('aria-expanded', String(!wide));
      sidesBtn.title = wide ? 'Show tools and profile' : 'Hide tools and profile';
    }
    if (wide === workspace.classList.contains('is-wide')) return;
    var pinned = nearBottom();
    if (wide && mqWide.matches) {
      // Focus never stays on a button that is being hidden.
      var hiding = workspace.querySelectorAll('.assistant-page__side, .assistant-page__aside');
      Array.prototype.forEach.call(hiding, function (n) {
        if (n.contains(document.activeElement)) input.focus({ preventScroll: true });
      });
    }
    workspace.classList.toggle('is-wide', wide);
    // The conversation reflows while the columns move: stay with the newest message.
    if (pinned) window.setTimeout(function () { scrollDown(true); }, reduceMotion.matches ? 0 : 320);
  }
  if (workspace && sidesBtn) {
    sidesBtn.addEventListener('click', function () {
      sidesOpen = workspace.classList.contains('is-wide');
      syncWorkspace();
    });
  }

  /* Re-render only what changes when a message is added: the previous reply loses
     its follow-ups and Retry, the previous user message loses Edit. */
  function append(m) {
    history.push(m);
    save();
    if (m.products && m.products.length) sidesOpen = false;
    var top = log.scrollTop;
    var follow = m.role === 'user' || nearBottom();
    log.querySelectorAll('[data-id]').forEach(function (n) { n.parentNode.removeChild(n); });
    history.forEach(function (h) { log.appendChild(message(h)); });
    if (typingRow) log.appendChild(typingRow);
    chips.hidden = true;
    if (follow) scrollDown(true);
    else {
      log.scrollTop = top;
      scrollDown(false);
    }
    syncWorkspace();
  }

  function showTyping() {
    typingRow = el('div', 'assistant-msg assistant-msg--bot assistant-msg--typing');
    typingRow.appendChild(avatar());
    var bubble = el('div', 'assistant-msg__bubble');
    bubble.setAttribute('role', 'img');
    bubble.setAttribute('aria-label', 'Assistant is typing');
    for (var i = 0; i < 3; i++) bubble.appendChild(el('span', 'assistant-dot'));
    typingRow.appendChild(bubble);
    var near = nearBottom();
    log.appendChild(typingRow);
    if (near) scrollDown(true);
  }
  function hideTyping() {
    window.clearTimeout(pendingTimer);
    if (typingRow && typingRow.parentNode) typingRow.parentNode.removeChild(typingRow);
    typingRow = null;
  }

  /* The bubble a streamed reply grows in, until the finished reply takes its place. */
  function streamBubble() {
    var row = el('div', 'assistant-msg assistant-msg--bot');
    row.appendChild(avatar());
    var content = el('div', 'assistant-msg__content');
    var bubble = el('div', 'assistant-msg__bubble');
    var span = el('span', null, '');
    bubble.appendChild(span);
    content.appendChild(bubble);
    row.appendChild(content);
    return { row: row, span: span };
  }

  /* This chat as the others see it (`live`, `pending` at the top): it shows a request that a chat
     on a replaced root sent, from "thinking" to the reply. */
  var adopting = false;
  var adoptedStream = null;
  var self = {
    connected: function () { return root.isConnected; },
    wait: function () {
      if (adopting) return;
      adopting = true;
      setBusy(true);
      pendingTimer = window.setTimeout(showTyping, 150);
    },
    delta: function (text) {
      if (!adopting) return;
      hideTyping();
      if (!adoptedStream) {
        adoptedStream = streamBubble();
        chips.hidden = true;
        log.appendChild(adoptedStream.row);
      }
      renderFormattedText(adoptedStream.span, text);
      scrollDown(true);
    },
    reply: function (data) {
      if (!release()) return;
      addReply(data);
      markUnread();
    },
    fail: function (text, retryable) {
      if (!release()) return;
      append({ id: uid(), role: 'bot', error: true, text: text, retryable: retryable !== false });
      announce('Assistant: ' + text);
      markUnread();
    }
  };
  live = self;
  /* Ends the adopted request's "thinking"; false when there is none (a new chat dropped it). */
  function release() {
    if (!adopting) return false;
    adopting = false;
    if (adoptedStream && adoptedStream.row.parentNode) adoptedStream.row.parentNode.removeChild(adoptedStream.row);
    adoptedStream = null;
    hideTyping();
    setBusy(false);
    if (!mqSheet.matches && isOpen()) input.focus({ preventScroll: true });
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Status, send button, hint                                           */
  /* ------------------------------------------------------------------ */
  function setStatus() {
    var offline = navigator.onLine === false;
    root.classList.toggle('is-offline', offline);
    statusText.textContent = offline ? labels.offline : busy ? labels.thinking : labels.online;
  }
  onGlobal(window, 'online', function () { setStatus(); sync(); });
  onGlobal(window, 'offline', function () { setStatus(); sync(); });

  function sync() {
    var len = input.value.length;
    var hasText = input.value.trim().length > 0;
    var photoReady = attachment && attachment.state === 'ready';
    var photoBlocked = attachment && attachment.state === 'processing';
    var over = len > MAX_CHARS;
    var offline = navigator.onLine === false;
    var can = !busy && !over && !offline && !photoBlocked && (hasText || photoReady);
    send.disabled = !can;
    send.setAttribute('aria-disabled', String(!can));

    if (over) setHint(len + ' / ' + MAX_CHARS + ' characters — shorten your message to send it', true);
    else if (offline) setHint('You’re offline. Messages will send when you reconnect.', true);
    else if (photoBlocked) setHint('Preparing your photo…');
    else if (editing) setHint('Editing your last message — Esc to cancel');
    else if (len > MAX_CHARS - 50) setHint(len + ' / ' + MAX_CHARS);
    else setHint('');
  }

  function setBusy(state) {
    busy = state;
    root.classList.toggle('is-busy', state);
    log.setAttribute('aria-busy', String(state));
    setStatus();
    sync();
  }

  /* ------------------------------------------------------------------ */
  /* Conversation                                                        */
  /* ------------------------------------------------------------------ */
  function historyPayload() {
    var out = [];
    for (var i = history.length - 1; i >= 0 && out.length < HISTORY_SENT; i--) {
      var m = history[i];
      if ((m.role !== 'user' && m.role !== 'bot') || m.error) continue;
      out.unshift({ role: m.role, text: String(m.text || '').slice(0, MAX_CHARS), turn: m.turn || null });
    }
    return out;
  }

  /*
   * ask(text, opts)
   *   opts.photo   { blob, name, thumb, color }  — photo search
   *   opts.similar product URL                   — "Similar" on a card
   *   opts.again   true                          — retry: the user message is already in history
   */
  function ask(text, opts) {
    opts = opts || {};
    text = String(text || '').trim();
    if (busy || (!text && !opts.photo && !opts.similar)) return;
    if (text.length > MAX_CHARS) return;

    var payloadHistory = historyPayload();
    var mine;
    if (!opts.again) {
      mine = { id: uid(), role: 'user', text: text };
      if (opts.photo) {
        mine.image = { name: opts.photo.name, thumb: opts.photo.thumb };
        sentPhotos[mine.id] = opts.photo;
      }
      if (opts.similar) mine.similar = opts.similar;
      append(mine);
    }
    editing = null;
    setBusy(true);
    pendingTimer = window.setTimeout(showTyping, 150);
    var token = { owner: self, abort: null };
    pending = token;

    /* This chat's root was replaced while the request was out: the chat now in the page shows the outcome. */
    function handedOff() { return !root.isConnected && live !== self && live.connected(); }
    function finish() {
      if (pending === token) pending = null;
      xhr = null;
      hideTyping();
      setBusy(false);
      if (!mqSheet.matches && isOpen()) input.focus({ preventScroll: true });
    }
    function fail(textMsg, retryable) {
      if (attachment && attachment.state === 'uploading') clearAttachment(true);
      if (handedOff()) {
        finish();
        live.fail(textMsg, retryable);
        return;
      }
      append({ id: uid(), role: 'bot', error: true, text: textMsg, retryable: retryable !== false });
      announce('Assistant: ' + textMsg);
      finish();
      markUnread();
    }
    function answered(data) {
      if (handedOff()) {
        finish();
        live.reply(data);
        return;
      }
      try {
        addReply(data);
      } finally {
        finish();
        markUnread();
      }
    }

    if (!opts.photo && !opts.similar && typeof window.fetch === 'function' && typeof window.ReadableStream === 'function') {
      var controller = typeof window.AbortController === 'function' ? new window.AbortController() : null;
      xhr = controller ? { abort: function () { controller.abort(); } } : null;
      token.abort = xhr && xhr.abort;

      var streamRow = null;
      var streamSpan = null;
      var streamText = '';
      var removeStreamRow = function () {
        if (streamRow && streamRow.parentNode) streamRow.parentNode.removeChild(streamRow);
        streamRow = null;
        streamSpan = null;
      };

      window.fetch('/api/assistant?stream=1', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json', 'Accept': 'text/event-stream' }, kioskAuth() ? { Authorization: kioskAuth() } : {}),
        body: JSON.stringify({ message: text, history: payloadHistory, session_id: sessionId || undefined, profile: profileForServer() || undefined, kiosk: kiosk && kioskCtx ? kioskCtx : undefined }),
        signal: controller ? controller.signal : undefined
      }).then(function (res) {
        var ct = res.headers.get('content-type') || '';
        if (!res.ok) {
          return res.json().catch(function () { return {}; }).then(function (d) {
            var err = d && d.error ? d.error : {};
            if (res.status === 429) return fail('Too many messages — try again in a moment.', true);
            fail(err.message || 'Sorry — I couldn’t reach the assistant just now.', true);
          });
        }
        if (ct.indexOf('text/event-stream') < 0 || !res.body) {
          return res.json().then(function (data) {
            if (data && typeof data.reply === 'string') {
              answered(data);
            } else {
              fail('Sorry — I couldn’t reach the assistant just now.', true);
            }
          });
        }

        var reader = res.body.getReader();
        var decoder = new TextDecoder();
        var buf = '';
        var handledDone = false;

        function onBlock(block) {
          var evt = 'message';
          var dataLines = [];
          block.split('\n').forEach(function (raw) {
            var line = raw.replace(/\r$/, '');
            if (line.indexOf('event:') === 0) evt = line.slice(6).trim();
            else if (line.indexOf('data:') === 0) dataLines.push(line.slice(5).trim());
          });
          if (!dataLines.length) return;
          var payload = null;
          try { payload = JSON.parse(dataLines.join('\n')); } catch (e) { return; }
          if (evt === 'delta' && payload && typeof payload.text === 'string') {
            streamText += payload.text;
            if (handedOff()) {
              live.delta(streamText);
              return;
            }
            hideTyping();
            if (!streamRow) {
              var made = streamBubble();
              streamRow = made.row;
              streamSpan = made.span;
              chips.hidden = true;
              log.appendChild(streamRow);
            }
            renderFormattedText(streamSpan, streamText);
            scrollDown(true);
          } else if (evt === 'done' && payload && typeof payload.reply === 'string') {
            handledDone = true;
            removeStreamRow();
            answered(payload);
          }
        }

        function pump() {
          return reader.read().then(function (step) {
            if (step.done) {
              if (buf.trim()) onBlock(buf);
              if (!handledDone) {
                removeStreamRow();
                if (streamText) answered({ reply: streamText, products: [], links: [], followups: [], tools: [] });
                else fail('Sorry — I couldn’t reach the assistant just now.', true);
              }
              return;
            }
            buf += decoder.decode(step.value, { stream: true });
            var parts = buf.split('\n\n');
            buf = parts.pop();
            parts.forEach(function (p) { if (p.trim()) onBlock(p); });
            return pump();
          });
        }
        return pump();
      }).catch(function (err) {
        removeStreamRow();
        if (err && err.name === 'AbortError') {
          // Dropped by a new chat in the chat that replaced this one: there is nothing here to undo.
          if (!root.isConnected) {
            finish();
            return;
          }
          if (mine) {
            history = history.filter(function (h) { return h !== mine; });
            save();
            input.value = mine.text;
            grow();
          }
          renderHistory();
          finish();
          announce('Message cancelled');
          return;
        }
        fail(navigator.onLine === false ? 'You’re offline. Check your connection and try again.' : 'Sorry — I couldn’t reach the assistant just now.', true);
      });
      return;
    }

    var req = new XMLHttpRequest();
    xhr = req;
    token.abort = function () { req.abort(); };
    req.open('POST', '/api/assistant');
    if (kioskAuth()) req.setRequestHeader('Authorization', kioskAuth());
    req.responseType = 'text';
    req.timeout = 60000;
    var bodyData;
    if (opts.photo) {
      bodyData = new FormData();
      bodyData.append('message', text);
      bodyData.append('image', opts.photo.blob, opts.photo.name);
      if (opts.photo.color) bodyData.append('image_color', opts.photo.color);
      bodyData.append('history', JSON.stringify(payloadHistory));
      if (sessionId) bodyData.append('session_id', sessionId);
      if (profileForServer()) bodyData.append('profile', JSON.stringify(profileForServer()));
      if (attachment && attachment.state === 'uploading') {
        req.upload.onprogress = function (e) {
          if (e.lengthComputable && attachment) setChip('uploading', 'Uploading ' + Math.round((e.loaded / e.total) * 100) + ' %');
        };
        req.upload.onload = function () { clearAttachment(true); };
      }
    } else {
      req.setRequestHeader('Content-Type', 'application/json');
      bodyData = JSON.stringify({ message: text, history: payloadHistory, session_id: sessionId || undefined, similar: opts.similar || undefined, profile: profileForServer() || undefined, kiosk: kiosk && kioskCtx ? kioskCtx : undefined });
    }

    req.onload = function () {
      var data = null;
      try { data = JSON.parse(req.responseText); } catch (e) {}
      if (req.status === 200 && data && typeof data.reply === 'string') {
        if (attachment && attachment.state === 'uploading') clearAttachment(true);
        answered(data);
        return;
      }
      var err = data && data.error ? data.error : {};
      if (req.status === 429) return fail('Too many messages — try again in a moment.', true);
      if (err.code === 'invalid_image' || req.status === 413) {
        // The photo is the problem: show it on the chip and let the shopper pick another.
        if (mine && sentPhotos[mine.id]) restorePhoto(sentPhotos[mine.id], 'error', err.message || 'The photo couldn’t be read. Try another one.');
        return fail(err.message || 'The photo couldn’t be read. Try another one.', false);
      }
      fail('Sorry — I couldn’t reach the assistant just now.', true);
    };
    req.onerror = req.ontimeout = function () {
      fail(navigator.onLine === false ? 'You’re offline. Check your connection and try again.' : 'Sorry — I couldn’t reach the assistant just now.', true);
    };
    req.onabort = function () {
      if (!root.isConnected) {
        finish();
        return;
      }
      // Cancelled while uploading: take the message back into the composer.
      if (mine) {
        history = history.filter(function (h) { return h !== mine; });
        save();
        input.value = mine.text;
        grow();
        if (sentPhotos[mine.id]) restorePhoto(sentPhotos[mine.id], 'ready');
      }
      renderHistory();
      finish();
      announce('Message cancelled');
    };
    req.send(bodyData);
  }

  /* A reply from /api/assistant (or a tool that answers with products) into the conversation. */
  function addReply(data, fromTool) {
    if (typeof data.session_id === 'string' && data.session_id) {
      sessionId = data.session_id;
      try { window.sessionStorage.setItem(STORE_KEY + ':session', JSON.stringify(sessionId)); } catch (e) {}
    }
    if (data.notice) append({ id: uid(), role: 'system', text: String(data.notice) });
    var reply = {
      id: uid(),
      role: 'bot',
      text: String(data.reply || ''),
      products: Array.isArray(data.products) ? data.products : [],
      links: Array.isArray(data.links) ? data.links : [],
      sources: Array.isArray(data.sources) ? data.sources : [],
      followups: Array.isArray(data.followups) ? data.followups.slice(0, 4) : [],
      tools: Array.isArray(data.tools) ? data.tools.slice(0, 3) : [],
      blocks: Array.isArray(data.blocks) ? data.blocks : [],
      turn: data.turn || null,
      more: moreOf(data.more)
    };
    // A tool's answer has no question of its own to resend.
    if (fromTool) reply.fromTool = true;
    append(reply);
    var n = reply.products.length;
    announce('Assistant: ' + reply.text + (n ? ' ' + n + (n === 1 ? ' product' : ' products') + ' listed.' : ''));
    markUnread();
    return reply;
  }

  /* The cards a reply holds back behind "See all N" / "Show N more" (AssistantMore in lib/assistant.ts). */
  function moreOf(d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.products) || !d.products.length) return null;
    return {
      products: d.products,
      total: typeof d.total === 'number' && d.total > 0 ? d.total : d.products.length,
      turn: d.turn && typeof d.turn === 'object' ? d.turn : null,
      followups: Array.isArray(d.followups) ? d.followups.slice(0, 4) : []
    };
  }

  /* "See all N" / "Show N more": the held-back cards join the reply's list in place, and the reply's
     turn and follow-ups become the ones for every card now shown ("show more" then skips them all). */
  function revealMore(m) {
    var more = m.more;
    if (!more) return;
    var first = m.products.length;
    m.products = m.products.concat(more.products);
    if (more.turn) m.turn = more.turn;
    m.followups = more.followups;
    m.more = null;
    save();
    var old = log.querySelector('[data-id="' + m.id + '"]');
    if (!old) return;
    var row = message(m);
    old.parentNode.replaceChild(row, old);
    // The button is gone: focus moves to the first new card, scrolled into view inside the log.
    var added = row.querySelectorAll('.assistant-card')[first];
    if (added) {
      var title = added.querySelector('.assistant-card__title');
      if (title) title.focus({ preventScroll: true });
      var box = log.getBoundingClientRect();
      var at = added.getBoundingClientRect();
      if (at.bottom > box.bottom) log.scrollTop += Math.max(0, Math.min(at.top - box.top - 12, at.bottom - box.bottom + 12));
    }
    var n = more.products.length;
    announce(n + (n === 1 ? ' more product' : ' more products') + ' listed.');
  }

  /* ------------------------------------------------------------------ */
  /* Saved chats (docs/ASSISTANT-WORKSPACE.md § 11)                      */
  /* ------------------------------------------------------------------ */
  /*
   * Signed in, the conversation is saved to the customer's account a moment after every change
   * (PUT /api/assistant/chats/<id>, the whole chat each time) and "Your chats" lists, opens and
   * deletes the saved ones. A guest's chat stays in this tab only, as before; signing in saves it.
   * Never on the kiosk. The chat id is made here, so a save that is repeated (a closed page, a
   * retry) can never make a second copy.
   */
  var chatsOn = !kiosk && typeof window.fetch === 'function' && typeof window.Promise === 'function';
  var CHATS_API = '/api/assistant/chats';
  var SAVE_DELAY = 700;
  /* null: not asked yet · true: signed in · false: a guest (or no saved chats here at all). */
  var account = chatsOn ? null : false;
  var accountCheck = null;
  var pastChats = [];
  var pastState = 'idle';   // idle | loading | error
  var pastMsg = '';
  var saveTimer = null;
  /* Saves and deletes go out one at a time, in order: an older save never lands after a newer one,
     or after a delete. A save still waiting is replaced by a newer save of the same chat. */
  var jobs = [];
  var jobRunning = false;

  var past = q('[data-assistant-past]');
  var pastBody = q('[data-assistant-past-body]');
  var pastBtn = q('[data-assistant-past-btn]');
  var pastClose = q('[data-assistant-past-close]');
  if (!chatsOn) {
    if (pastBtn) pastBtn.hidden = true;
    past = null;
  }

  function newChatId() {
    try {
      if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID().replace(/-/g, '');
      if (window.crypto && window.crypto.getRandomValues) {
        var bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        return Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      }
    } catch (e) {}
    return (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 32);
  }

  /* The conversation as it is saved: no failed replies, no tool card still open, no photos. */
  function savable() {
    var out = history.filter(function (m) {
      if (m.error) return false;
      if (m.role === 'tool') return !!m.done;
      return m.role === 'user' || m.role === 'bot' || m.role === 'system';
    }).slice(-MAX_KEPT).map(function (m) {
      var c = Object.assign({}, m);
      if (c.image) c.image = { name: c.image.name, thumb: null };
      delete c.context;
      return c;
    });
    return out.some(function (m) { return m.role !== 'system'; }) ? out : [];
  }

  function changed() {
    if (!chatsOn) return;
    chatSync.rev++;
    saveSync();
    queueSave();
  }
  function queueSave() {
    if (account !== true) return;
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, SAVE_DELAY);
  }
  /* Saves this chat now, unless there is nothing new to save; resolves with the server's answer or null. */
  function saveNow() {
    window.clearTimeout(saveTimer);
    saveTimer = null;
    // While a message is being edited the conversation is cut short: it is saved once sent or cancelled.
    if (account !== true || editing || chatSync.done >= chatSync.rev) return null;
    var items = savable();
    if (!items.length) return null;
    if (!chatSync.id) {
      chatSync.id = newChatId();
      saveSync();
    }
    return enqueue({ type: 'put', id: chatSync.id, rev: chatSync.rev, body: JSON.stringify({ messages: items }) });
  }

  function enqueue(job) {
    jobs = jobs.filter(function (j) {
      var drop = j.type === 'put' && (job.type === 'clear' || j.id === job.id);
      if (drop) j.resolve(null);
      return !drop;
    });
    var done = new Promise(function (resolve) { job.resolve = resolve; });
    jobs.push(job);
    runJobs();
    return done;
  }
  function runJobs() {
    if (jobRunning || !jobs.length) return;
    var job = jobs.shift();
    jobRunning = true;
    var init = { method: job.type === 'put' ? 'PUT' : 'DELETE', credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (job.type === 'put') {
      init.headers['Content-Type'] = 'application/json';
      init.body = job.body;
    }
    window.fetch(CHATS_API + (job.type === 'clear' ? '' : '/' + encodeURIComponent(job.id)), init).then(function (res) {
      // Signed out meanwhile (the session ran out): the chat stays on screen, unsaved.
      if (res.status === 401) { signedOut(); return null; }
      if (res.status === 409 && job.type === 'put' && job.id === chatSync.id) {
        // The id is another customer's (vanishingly rare): this chat takes a new one.
        chatSync.id = newChatId();
        saveSync();
        queueSave();
        return null;
      }
      if (res.status === 204) return {};
      return res.ok ? res.json().catch(function () { return {}; }) : null;
    }).then(function (data) {
      if (data && job.type === 'put' && data.chat) {
        if (job.id === chatSync.id && job.rev > chatSync.done) {
          chatSync.done = job.rev;
          saveSync();
        }
        notePast(data.chat);
      }
      job.resolve(data);
    }, function () {
      job.resolve(null);
    }).then(function () {
      jobRunning = false;
      runJobs();
    });
  }

  /* A page left before its last change was saved: send it on the way out. If this doesn't make it,
     the next page in this tab saves it (the change is still counted as unsaved). */
  onGlobal(window, 'pagehide', function () {
    if (account !== true || editing || chatSync.done >= chatSync.rev) return;
    var items = savable();
    if (!items.length) return;
    if (!chatSync.id) {
      chatSync.id = newChatId();
      saveSync();
    }
    var bodyText = JSON.stringify({ messages: items });
    if (bodyText.length > 60000) return; // over what a closing page may send
    try {
      window.fetch(CHATS_API + '/' + encodeURIComponent(chatSync.id), {
        method: 'PUT', credentials: 'same-origin', keepalive: true,
        headers: { 'Content-Type': 'application/json' }, body: bodyText
      }).catch(function () {});
    } catch (e) {}
  });
  onGlobal(window, 'online', function () { if (account === true) queueSave(); });

  function signedOut() {
    account = false;
    window.clearTimeout(saveTimer);
    jobs.forEach(function (j) { j.resolve(null); });
    jobs = [];
    pastChats = [];
    renderPast();
  }

  /*
   * Asks the server who is signed in, with the list of saved chats. Signed out since this tab's chat
   * was saved to an account, or signed in as someone else: that chat leaves the tab (a shared
   * computer must not show it to the next person). Still signed in: anything unsaved is saved now,
   * including a chat started before signing in.
   */
  function loadPast() {
    if (!chatsOn) return null;
    if (accountCheck) return accountCheck;
    pastState = 'loading';
    renderPast();
    accountCheck = window.fetch(CHATS_API, { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (res) {
      if (res.status === 401) return { signedOut: true };
      if (!res.ok) throw new Error('chats ' + res.status);
      return res.json();
    }).then(function (data) {
      accountCheck = null;
      pastState = 'idle';
      if (!data || data.signedOut) {
        var hadOwner = !!chatSync.owner;
        chatSync.owner = null;
        chatSync.id = null;
        saveSync();
        signedOut();
        if (hadOwner) resetChat({ quiet: true });
        return;
      }
      var owner = typeof data.owner === 'string' ? data.owner : null;
      if (chatSync.owner && chatSync.owner !== owner) {
        chatSync.id = null;
        saveSync();
        resetChat({ quiet: true });
      }
      chatSync.owner = owner;
      saveSync();
      account = true;
      pastChats = Array.isArray(data.chats) ? data.chats : [];
      renderPast();
      saveNow();
    }).catch(function () {
      accountCheck = null;
      pastState = 'idle';
      if (account === true) pastMsg = 'Your chats couldn’t be refreshed just now.';
      else pastState = 'error';
      renderPast();
    });
    return accountCheck;
  }

  /* A chat that was just saved moves to the top of the list. */
  function notePast(summary) {
    if (!summary || typeof summary.id !== 'string') return;
    pastChats = [summary].concat(pastChats.filter(function (c) { return c.id !== summary.id; }));
    renderPast();
  }

  /* "Your chats": a layer over the conversation, opened from the header. */
  function pastOpen() { return !!past && !past.hidden; }
  function setBehind(on) {
    [log, composer, jump].forEach(function (n) {
      if (!n) return;
      n.inert = on;
      if (on) n.setAttribute('inert', '');
      else n.removeAttribute('inert');
    });
  }
  function showPastList() {
    if (!past) return;
    open({ focus: false });
    past.hidden = false;
    if (pastBtn) pastBtn.setAttribute('aria-expanded', 'true');
    setBehind(true);
    pastMsg = '';
    renderPast();
    loadPast(); // another device may have added chats
    window.setTimeout(function () { if (pastClose) pastClose.focus({ preventScroll: true }); }, 30);
  }
  function hidePastList(restoreFocus) {
    if (!pastOpen()) return;
    opening = null; // back to the chat on screen: a chat still loading is not swapped in
    past.hidden = true;
    if (pastBtn) pastBtn.setAttribute('aria-expanded', 'false');
    setBehind(false);
    if (restoreFocus && pastBtn) pastBtn.focus({ preventScroll: true });
  }
  if (pastBtn && past) pastBtn.addEventListener('click', function () { pastOpen() ? hidePastList(true) : showPastList(); });
  if (pastClose && past) pastClose.addEventListener('click', function () { hidePastList(true); });

  function whenLabel(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    var time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return 'Today ' + time;
    var yesterday = new Date(now.getTime());
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday ' + time;
    return d.toLocaleDateString('en-GB', d.getFullYear() === now.getFullYear()
      ? { day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function pastItem(c) {
    var current = c.id === chatSync.id;
    var li = el('li', 'assistant__past-item' + (current ? ' is-current' : ''));
    var openBtn = el('button', 'assistant__past-open');
    openBtn.type = 'button';
    if (current) openBtn.setAttribute('aria-current', 'true');
    openBtn.appendChild(el('span', 'assistant__past-name', c.title || 'Chat'));
    var n = Number(c.message_count) || 0;
    var meta = [whenLabel(c.updated_at), n + (n === 1 ? ' message' : ' messages')];
    if (current) meta.push('Open now');
    openBtn.appendChild(el('small', 'assistant__past-meta', meta.filter(Boolean).join(' · ')));
    openBtn.addEventListener('click', function () { openSavedChat(c.id); });
    var del = el('button', 'assistant__past-delete');
    del.type = 'button';
    del.appendChild(svg(ICON_TRASH, 16));
    del.setAttribute('aria-label', 'Delete chat: ' + (c.title || 'Chat'));
    del.title = 'Delete';
    del.addEventListener('click', function () { deleteSavedChat(c); });
    li.appendChild(openBtn);
    li.appendChild(del);
    return li;
  }

  function renderPast() {
    if (!pastOpen() || !pastBody) return;
    pastBody.textContent = '';
    if (pastMsg) {
      var msg = el('p', 'assistant__past-msg', pastMsg);
      msg.setAttribute('role', 'status');
      pastBody.appendChild(msg);
    }
    if (account === false) {
      pastBody.appendChild(el('p', 'assistant__past-note', 'Sign in to keep your chats and pick them up again on any device.'));
      var links = el('div', 'assistant-links');
      var signIn = el('a', 'assistant-link assistant-link--strong', 'Sign in');
      signIn.href = '/account/login?checkout_url=' + encodeURIComponent(window.location.pathname + window.location.search);
      var register = el('a', 'assistant-link', 'Create an account');
      register.href = '/account/register';
      links.appendChild(signIn);
      links.appendChild(register);
      pastBody.appendChild(links);
      pastBody.appendChild(el('p', 'assistant__past-fine', 'Without an account, this chat is kept in this browser tab only and is gone when you close it.'));
      return;
    }
    if (account === null) {
      if (pastState === 'error') {
        pastBody.appendChild(el('p', 'assistant__past-note', 'Your chats couldn’t be loaded.'));
        var retry = el('button', 'assistant-link', 'Try again');
        retry.type = 'button';
        retry.addEventListener('click', function () { loadPast(); });
        pastBody.appendChild(retry);
      } else {
        pastBody.appendChild(el('p', 'assistant__past-note', 'Loading your chats…'));
      }
      return;
    }
    var start = el('button', 'assistant-link assistant-link--strong', 'Start a new chat');
    start.type = 'button';
    start.addEventListener('click', function () { newChat(); });
    var actions = el('div', 'assistant__past-actions');
    actions.appendChild(start);
    pastBody.appendChild(actions);
    if (!pastChats.length) {
      pastBody.appendChild(el('p', 'assistant__past-note', pastState === 'loading' ? 'Loading your chats…' : 'No saved chats yet. While you’re signed in, every chat is saved here.'));
    } else {
      var list = el('ul', 'assistant__past-list');
      list.setAttribute('aria-label', 'Saved chats');
      pastChats.forEach(function (c) { list.appendChild(pastItem(c)); });
      pastBody.appendChild(list);
    }
    var foot = el('div', 'assistant__past-foot');
    foot.appendChild(el('p', 'assistant__past-fine', 'Chats are saved to your account for 180 days. Photos you send are never saved.'));
    if (pastChats.length) {
      var clear = el('button', 'assistant__past-clear', 'Delete all chats');
      clear.type = 'button';
      clear.addEventListener('click', deleteAllSavedChats);
      foot.appendChild(clear);
    }
    pastBody.appendChild(foot);
  }
  function pastNote(text) {
    pastMsg = text;
    renderPast();
  }

  /* The chat being opened: a slow answer is dropped once the shopper has moved on (another chat,
     a new chat, a new message), so it never replaces what they did meanwhile. */
  var opening = null;
  function openSavedChat(id) {
    if (id === chatSync.id) { hidePastList(true); return; }
    if (busy) { pastNote('Wait for the reply to finish, then open another chat.'); return; }
    if (editing) cancelEdit();
    saveNow(); // the chat on screen first
    var want = { id: id, rev: chatSync.rev };
    opening = want;
    pastNote('Opening…');
    window.fetch(CHATS_API + '/' + encodeURIComponent(id), { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (res) {
      if (opening !== want || chatSync.rev !== want.rev) return null;
      if (res.status === 401) { signedOut(); return null; }
      if (res.status === 404) {
        pastChats = pastChats.filter(function (c) { return c.id !== id; });
        pastNote('That chat no longer exists.');
        return null;
      }
      if (!res.ok) throw new Error('chat ' + res.status);
      return res.json();
    }).then(function (data) {
      if (opening !== want || chatSync.rev !== want.rev) return;
      opening = null;
      if (!data || !data.chat || !Array.isArray(data.chat.messages)) return;
      if (busy) { pastNote('Wait for the reply to finish, then open another chat.'); return; }
      showChat(data.chat);
    }).catch(function () {
      if (opening !== want) return;
      opening = null;
      pastNote('That chat couldn’t be opened. Please try again.');
    });
  }

  /* A saved chat takes the place of the one on screen, which is already saved. */
  function showChat(chat) {
    window.clearTimeout(saveTimer);
    history = chat.messages.filter(function (m) { return m && typeof m === 'object'; });
    history.forEach(function (m) { if (!m.id) m.id = uid(); });
    // The server's short-term memory belongs to the old chat; the next message carries this one's history.
    sessionId = null;
    try { window.sessionStorage.removeItem(STORE_KEY + ':session'); } catch (e) {}
    sentPhotos = {};
    editing = null;
    Object.keys(toolNodes).forEach(dropToolNode);
    clearAttachment(true);
    chatSync.id = chat.id;
    chatSync.rev++;
    chatSync.done = chatSync.rev;
    saveSync();
    keep();
    pastMsg = '';
    hidePastList(false);
    renderHistory();
    chips.hidden = history.length > 0;
    input.focus({ preventScroll: true });
    announce('Opened ' + (chat.title || 'your chat'));
  }

  function deleteSavedChat(c) {
    if (!window.confirm('Delete “' + (c.title || 'this chat') + '”? This can’t be undone.')) return;
    pastChats = pastChats.filter(function (x) { return x.id !== c.id; });
    if (c.id === chatSync.id) {
      // Nothing may save it again: it leaves the screen too.
      window.clearTimeout(saveTimer);
      chatSync.id = null;
      saveSync();
      resetChat({ quiet: true });
    }
    pastMsg = '';
    renderPast();
    enqueue({ type: 'delete', id: c.id }).then(function (r) {
      if (r) return announce('Chat deleted');
      pastNote('That chat couldn’t be deleted. Please try again.');
      loadPast();
    });
  }

  function deleteAllSavedChats() {
    if (!window.confirm('Delete all your saved chats? This can’t be undone.')) return;
    window.clearTimeout(saveTimer);
    chatSync.id = null;
    saveSync();
    pastChats = [];
    resetChat({ quiet: true });
    pastMsg = '';
    renderPast();
    enqueue({ type: 'clear' }).then(function (r) {
      if (r) return announce('All chats deleted');
      pastNote('Your chats couldn’t be deleted. Please try again.');
      loadPast();
    });
  }

  /* New chat (header, "Your chats"). Signed in, the current chat stays in Your chats, so nothing is
     lost and nothing is asked; a guest's chat is gone for good, so a longer one asks first. */
  function newChat() {
    if (account === true) saveNow();
    else {
      var real = history.filter(function (m) { return m.role !== 'system'; });
      if (real.length > 2 && !kiosk && !window.confirm('Start a new chat? This conversation will be cleared.')) return;
    }
    hidePastList(false);
    resetChat();
    input.focus();
  }

  /* ------------------------------------------------------------------ */
  /* Tools (cards drawn by public/assistant-tools.js)                    */
  /* ------------------------------------------------------------------ */
  function openTool() {
    for (var i = history.length - 1; i >= 0; i--) if (history[i].role === 'tool' && !history[i].done) return history[i];
    return null;
  }
  /* Starts a tool card at the end of the conversation; one open card at a time. */
  function startTool(name, context) {
    if (TOOLS.indexOf(name) < 0 || (kiosk && KIOSK_TOOLS.indexOf(name) < 0)) return;
    // On the kiosk the size finder is for the product on screen.
    if (kiosk && name === 'size' && kioskCtx && kioskCtx.viewing && !(context && context.product)) {
      context = Object.assign({}, context, { product: kioskCtx.viewing });
    }
    open({ focus: false });
    var current = openTool();
    if (current) removeTool(current.id, true);
    var m = { id: uid(), role: 'tool', tool: name, context: context || {}, done: false, summary: null };
    append(m);
    scrollDown(true);
    var node = toolNodes[m.id] && toolNodes[m.id].node;
    if (node) {
      window.setTimeout(function () {
        var first = node.querySelector('input:not([type="hidden"]):not([disabled]), select, textarea, button:not([data-tool-close])');
        if (first) first.focus({ preventScroll: true });
        node.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      }, 80);
    }
    return m;
  }
  function finishTool(id, summary) {
    var m = history.filter(function (h) { return h.id === id; })[0];
    if (!m) return;
    m.done = true;
    m.summary = summary || null;
    m.context = {};
    dropToolNode(id);
    save();
    renderHistory();
  }
  function removeTool(id, silent) {
    var before = history.length;
    history = history.filter(function (h) { return h.id !== id; });
    if (history.length === before) return;
    dropToolNode(id);
    save();
    renderHistory();
    if (!history.length) chips.hidden = false;
    if (!silent) {
      announce('Tool closed');
      input.focus({ preventScroll: true });
    }
  }

  /* Retry: resend the user message before a reply, dropping that reply. */
  function retryFrom(reply) {
    if (busy) return;
    var idx = history.indexOf(reply);
    if (idx < 0) return;
    var j = idx - 1;
    while (j >= 0 && history[j].role !== 'user') j--;
    if (j < 0) return;
    var user = history[j];
    history = history.slice(0, j + 1);
    save();
    renderHistory();
    var photo = sentPhotos[user.id];
    if (user.image && !photo) {
      // The photo itself is gone after a page load; only its thumbnail was kept.
      append({ id: uid(), role: 'bot', error: true, retryable: false, text: 'Please attach the photo again to search with it.' });
      return;
    }
    ask(user.text, { again: true, photo: photo, similar: user.similar });
  }

  /* ↑ / Edit: take the last user message back into the composer. */
  function startEdit(m) {
    if (busy || !m) return;
    var idx = history.indexOf(m);
    if (idx < 0) return;
    editing = { removed: history.slice(idx), attachment: attachment };
    history = history.slice(0, idx);
    save();
    renderHistory();
    if (!history.length) chips.hidden = true;
    input.value = m.text || '';
    grow();
    if (sentPhotos[m.id]) restorePhoto(sentPhotos[m.id], 'ready');
    input.focus();
    var end = input.value.length;
    input.setSelectionRange(end, end);
    sync();
  }
  function cancelEdit() {
    if (!editing) return false;
    history = history.concat(editing.removed);
    save();
    input.value = '';
    clearAttachment(true);
    if (editing.attachment) { attachment = editing.attachment; renderChip(); }
    editing = null;
    grow();
    renderHistory();
    setHint('');
    return true;
  }

  function submit() {
    if (send.disabled) return;
    var text = input.value;
    var photo = null;
    if (attachment && attachment.state === 'ready') {
      photo = { blob: attachment.blob, name: attachment.name, thumb: attachment.thumb, color: attachment.color };
      setChip('uploading', 'Uploading 0 %');
    }
    input.value = '';
    grow();
    ask(text, { photo: photo });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    submit();
  });

  input.addEventListener('keydown', function (e) {
    var composing = e.isComposing || e.keyCode === 229; // Vietnamese Telex and other IMEs
    if (e.key === 'Enter' && !e.shiftKey && !composing) {
      e.preventDefault();
      submit();
    } else if (e.key === 'ArrowUp' && !composing && !input.value && !attachment) {
      for (var i = history.length - 1; i >= 0; i--) {
        if (history[i].role === 'user') {
          e.preventDefault();
          startEdit(history[i]);
          break;
        }
      }
    }
  });

  function grow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 144) + 'px';
    sync();
  }
  input.addEventListener('input', grow);
  input.addEventListener('focus', sync);
  input.addEventListener('change', grow);
  root.addEventListener('assistant:sync', sync);

  log.addEventListener('click', function (e) {
    if (kiosk) {
      // Links never leave the kiosk: products open on its screen, other pages as a QR code (kiosk.js).
      var link = e.target.closest('a[href]');
      if (link) {
        e.preventDefault();
        var href = link.getAttribute('href');
        root.dispatchEvent(new CustomEvent(/^\/products\//.test(href) ? 'kiosk:product' : 'kiosk:link', { bubbles: true, detail: { url: href } }));
        return;
      }
    }
    var prompt = e.target.closest('[data-assistant-prompt]');
    if (prompt) {
      ask(prompt.getAttribute('data-assistant-prompt'));
      return;
    }
    var similar = e.target.closest('[data-assistant-similar]');
    if (similar) {
      ask('More like “' + similar.getAttribute('data-title') + '”', { similar: similar.getAttribute('data-assistant-similar') });
      return;
    }
    var add = e.target.closest('[data-quick-add]');
    if (add) lastQuickAdd = add;
  });

  // "Added ✓" on the card that was added (theme.js opens the cart drawer after adding).
  onGlobal(document, 'cart:open', function () {
    if (lastQuickAdd) {
      var b = lastQuickAdd;
      lastQuickAdd = null;
      var label = b.textContent;
      b.textContent = 'Added ✓';
      window.setTimeout(function () { b.textContent = label; }, 2000);
    }
    // The cart drawer covers the screen on phones; let it take over.
    if (mqSheet.matches) close();
  });

  q('[data-assistant-reset]').addEventListener('click', newChat);

  /* opts.quiet: no "New chat started" (the chat left because of a delete or a sign-out). */
  function resetChat(opts) {
    opts = opts || {};
    if (busy && xhr) xhr.abort();
    if (pending && pending.owner !== self) {
      var dropped = pending;
      pending = null;
      if (dropped.abort) dropped.abort();
      release();
    }
    history = [];
    sessionId = null;
    try { window.sessionStorage.removeItem(STORE_KEY + ':session'); } catch (e) {}
    sentPhotos = {};
    editing = null;
    Object.keys(toolNodes).forEach(dropToolNode);
    // A new chat gets a new id on its first save; the old one stays in Your chats.
    window.clearTimeout(saveTimer);
    opening = null;
    if (chatSync.id) {
      chatSync.id = null;
      saveSync();
    }
    sidesOpen = false;
    save();
    clearAttachment(true);
    renderHistory();
    chips.hidden = false;
    input.value = '';
    grow();
    root.dispatchEvent(new CustomEvent('assistant:reset'));
    if (!opts.quiet) announce('New chat started');
  }

  /* ------------------------------------------------------------------ */
  /* Photos: pick, drop, paste → validate → downscale → chip             */
  /* ------------------------------------------------------------------ */
  function validate(file) {
    if (!file) return 'No photo found';
    if (TYPES.indexOf(file.type) < 0) return 'Only JPEG, PNG or WebP photos';
    if (file.size > MAX_UPLOAD) return 'Too large (' + formatBytes(file.size) + ', max 10 MB)';
    return null;
  }

  var PALETTE = [
    ['black', 25, 25, 25], ['white', 245, 245, 242], ['gray', 128, 128, 128], ['cream', 238, 228, 205],
    ['beige', 214, 196, 166], ['brown', 115, 75, 50], ['red', 190, 35, 45], ['burgundy', 110, 25, 40],
    ['pink', 236, 150, 175], ['orange', 235, 125, 45], ['yellow', 235, 205, 70], ['green', 60, 135, 75],
    ['olive', 110, 110, 55], ['blue', 60, 105, 200], ['navy', 30, 40, 80], ['purple', 115, 70, 150]
  ];
  /* The photo's main colour: the average of pixels that are not near-white background. */
  function mainColour(ctx, w, h) {
    try {
      var d = ctx.getImageData(Math.floor(w * 0.2), Math.floor(h * 0.15), Math.max(1, Math.floor(w * 0.6)), Math.max(1, Math.floor(h * 0.7))).data;
      var r = 0, g = 0, b = 0, n = 0, light = 0, total = 0;
      for (var i = 0; i < d.length; i += 16) {
        total++;
        if (d[i] > 232 && d[i + 1] > 232 && d[i + 2] > 232) { light++; continue; }
        r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
      }
      if (!n || light / total > 0.9) return 'white';
      r /= n; g /= n; b /= n;
      var best = null, bestD = Infinity;
      PALETTE.forEach(function (c) {
        var dist = (r - c[1]) * (r - c[1]) * 0.3 + (g - c[2]) * (g - c[2]) * 0.59 + (b - c[3]) * (b - c[3]) * 0.11;
        if (dist < bestD) { bestD = dist; best = c[0]; }
      });
      return best;
    } catch (e) { return null; }
  }

  function decode(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(file); });
    }
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }

  function process(file) {
    return decode(file).then(function (bitmap) {
      var w = bitmap.width, h = bitmap.height;
      var scale = Math.min(1, MAX_EDGE / Math.max(w, h));
      var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
      var canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      var ctx = canvas.getContext('2d');
      if (!ctx) return Promise.reject(new Error('canvas'));
      ctx.fillStyle = '#fff'; // transparent PNGs become white, not black, as JPEG
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(bitmap, 0, 0, cw, ch);
      var color = mainColour(ctx, cw, ch);

      var t = document.createElement('canvas');
      var ts = 96 / Math.max(cw, ch);
      t.width = Math.max(1, Math.round(cw * ts));
      t.height = Math.max(1, Math.round(ch * ts));
      var tctx = t.getContext('2d');
      if (tctx) tctx.drawImage(canvas, 0, 0, t.width, t.height);
      var thumb = t.toDataURL('image/jpeg', 0.7);
      if (bitmap.close) bitmap.close();

      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) {
          blob ? resolve({ blob: blob, thumb: thumb, color: color }) : reject(new Error('encode'));
        }, 'image/jpeg', 0.85);
      });
    });
  }

  function jpegName(name) { return String(name || 'photo').replace(/\.[a-z0-9]+$/i, '') + '.jpg'; }

  function attach(file) {
    if (busy) return;
    var replacing = !!attachment;
    clearAttachment(true);
    var error = validate(file);
    var a = attachment = {
      id: uid(),
      file: file,
      name: (file && file.name) || 'pasted-photo.png',
      size: file ? file.size : 0,
      url: null,
      state: error ? 'error' : 'processing',
      error: error
    };
    try { if (file && !error) a.url = URL.createObjectURL(file); } catch (e) {}
    renderChip();
    if (error) {
      announce(error);
      return;
    }
    if (replacing) announce('Replaced the previous photo');
    process(file).then(function (out) {
      if (attachment !== a) return;
      if (a.url) {
        try { URL.revokeObjectURL(a.url); } catch (e) {}
        a.url = null;
      }
      a.blob = out.blob;
      a.thumb = out.thumb;
      a.color = out.color;
      a.name = jpegName(a.name);
      a.size = out.blob.size;
      a.state = 'ready';
      renderChip();
      announce('Photo ready to send');
      input.focus({ preventScroll: true });
    }, function () {
      if (attachment !== a) return;
      a.state = 'error';
      a.error = 'This photo couldn’t be opened — try a JPEG or PNG';
      renderChip();
      announce(a.error);
    });
  }

  /* Put a sent photo back on the chip (edit, cancel, invalid photo). */
  function restorePhoto(photo, state, error) {
    clearAttachment(true);
    attachment = {
      id: uid(),
      blob: photo.blob,
      name: photo.name,
      size: photo.blob ? photo.blob.size : 0,
      thumb: photo.thumb,
      color: photo.color,
      url: null,
      state: state,
      error: error || null
    };
    renderChip();
  }

  function renderChip() {
    tray.textContent = '';
    if (!attachment) {
      tray.hidden = true;
      sync();
      return;
    }
    var a = attachment;
    var chip = el('div', 'assistant-chip');
    chip.setAttribute('data-state', a.state);
    var thumb = el('div', 'assistant-chip__thumb');
    var src = a.url || a.thumb;
    if (src) {
      var img = el('img');
      img.src = src;
      img.alt = '';
      thumb.appendChild(img);
    }
    chip.appendChild(thumb);
    var text = el('div', 'assistant-chip__text');
    text.appendChild(el('p', 'assistant-chip__name', a.name));
    var meta = el('p', 'assistant-chip__meta', chipMeta(a));
    meta.setAttribute('data-chip-meta', '');
    text.appendChild(meta);
    chip.appendChild(text);

    var remove = el('button', 'assistant-chip__remove');
    remove.type = 'button';
    if (a.state === 'uploading') {
      remove.textContent = 'Cancel';
      remove.setAttribute('aria-label', 'Cancel sending ' + a.name);
      remove.addEventListener('click', function () { if (xhr) xhr.abort(); });
    } else {
      remove.appendChild(svg('<path d="M6 18 18 6M6 6l12 12"/>', 18));
      remove.setAttribute('aria-label', 'Remove ' + a.name);
      remove.addEventListener('click', function () {
        clearAttachment(true);
        announce('Photo removed');
        input.focus();
      });
    }
    chip.appendChild(remove);
    tray.appendChild(chip);
    tray.hidden = false;
    sync();
  }
  function chipMeta(a) {
    if (a.state === 'processing') return 'Preparing…';
    if (a.state === 'error') return a.error;
    if (a.state === 'uploading') return 'Uploading 0 %';
    return formatBytes(a.size) + ' · Ready';
  }
  function setChip(state, metaText) {
    if (!attachment) return;
    if (attachment.state !== state) {
      attachment.state = state;
      renderChip();
    }
    var meta = tray.querySelector('[data-chip-meta]');
    if (meta && metaText) meta.textContent = metaText;
  }
  function clearAttachment(silent) {
    if (attachment && attachment.url) { try { URL.revokeObjectURL(attachment.url); } catch (e) {} }
    attachment = null;
    tray.textContent = '';
    tray.hidden = true;
    fileInput.value = '';
    if (!silent) announce('Photo removed');
    sync();
  }

  attachBtn.addEventListener('click', function () {
    if (busy) return;
    fileInput.click();
  });
  fileInput.addEventListener('change', function () {
    if (fileInput.files && fileInput.files[0]) attach(fileInput.files[0]);
    fileInput.value = '';
  });

  input.addEventListener('paste', function (e) {
    var files = e.clipboardData && e.clipboardData.files;
    var image = null;
    for (var i = 0; files && i < files.length; i++) if (/^image\//.test(files[i].type)) { image = files[i]; break; }
    if (!image) return;
    // Keep pasted text (e.g. from a document) and attach the image as well.
    var text = e.clipboardData.getData('text/plain');
    if (!text) e.preventDefault();
    attach(image);
  });

  /* Drag and drop: a counter, so moving over child elements doesn't flicker. */
  var dragDepth = 0;
  function hasFiles(e) {
    var types = e.dataTransfer && e.dataTransfer.types;
    if (!types) return false;
    for (var i = 0; i < types.length; i++) if (types[i] === 'Files') return true;
    return false;
  }
  function dragType(e) {
    var items = e.dataTransfer && e.dataTransfer.items;
    return items && items.length && items[0].type ? items[0].type : null;
  }
  function hideDrop() {
    dragDepth = 0;
    drop.hidden = true;
    drop.classList.remove('is-invalid');
  }
  body.addEventListener('dragenter', function (e) {
    if (!hasFiles(e) || busy) return;
    e.preventDefault();
    dragDepth++;
    var type = dragType(e);
    var invalid = type && TYPES.indexOf(type) < 0;
    drop.classList.toggle('is-invalid', !!invalid);
    dropText.textContent = invalid ? 'Only JPEG, PNG or WebP photos' : 'Drop a photo to find similar styles';
    drop.hidden = false;
  });
  body.addEventListener('dragover', function (e) {
    if (!hasFiles(e) || drop.hidden) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = drop.classList.contains('is-invalid') ? 'none' : 'copy';
  });
  body.addEventListener('dragleave', function (e) {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) hideDrop();
  });
  body.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    var file = e.dataTransfer.files && e.dataTransfer.files[0];
    hideDrop();
    if (file) attach(file);
  });

  /* ------------------------------------------------------------------ */
  /* Modes: panel · expanded · docked · sheet                            */
  /* ------------------------------------------------------------------ */
  function mode() {
    if (embedded) return 'page';
    if (mqSheet.matches) return 'sheet';
    if (ui.docked && mqDock.matches) return 'docked';
    if (ui.expanded && mqWide.matches) return 'expanded';
    return 'panel';
  }
  function isOpen() { return root.classList.contains('is-open'); }

  function applyMode() {
    var m = mode();
    var prev = root.getAttribute('data-mode');
    root.setAttribute('data-mode', m);
    html.classList.toggle('assistant-docked', m === 'docked');

    if (m === 'page') {
      panel.setAttribute('role', 'region');
      panel.removeAttribute('aria-modal');
      panel.removeAttribute('aria-hidden');
      root.classList.add('is-open', 'is-seen');
      return;
    }
    if (m === 'docked') {
      panel.setAttribute('role', 'complementary');
      panel.removeAttribute('aria-modal');
      panel.setAttribute('aria-label', NAME);
      panel.removeAttribute('aria-labelledby');
      root.classList.add('is-open');
      panel.setAttribute('aria-hidden', 'false');
    } else {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', m === 'sheet' ? 'true' : 'false');
      panel.setAttribute('aria-labelledby', 'AssistantTitle');
      panel.removeAttribute('aria-label');
      if (prev === 'docked' && m !== 'docked') {
        // Undocked, or the window got narrow: fall back to a closed panel.
        root.classList.remove('is-open');
        panel.setAttribute('aria-hidden', 'true');
      }
    }
    if (toggle) toggle.setAttribute('aria-expanded', String(isOpen()));
    if (!expandBtn || !dockBtn) return setModal(isOpen() && m === 'sheet');
    expandBtn.setAttribute('aria-pressed', String(m === 'expanded'));
    expandBtn.setAttribute('aria-label', m === 'expanded' ? 'Collapse chat' : 'Expand chat');
    expandBtn.title = m === 'expanded' ? 'Collapse' : 'Expand';
    dockBtn.setAttribute('aria-pressed', String(m === 'docked'));
    dockBtn.setAttribute('aria-label', m === 'docked' ? 'Undock chat' : 'Dock chat to the side');
    dockBtn.title = m === 'docked' ? 'Undock' : 'Dock to the side';
    setModal(isOpen() && m === 'sheet');
  }

  /* Sheet mode is modal: the rest of the page is inert and scroll is locked. */
  function setModal(on) {
    inerted.forEach(function (n) { n.inert = false; n.removeAttribute('inert'); });
    inerted = [];
    html.classList.toggle('no-scroll', on);
    if (!on) return;
    for (var node = root; node && node !== document.body; node = node.parentElement) {
      var parent = node.parentElement;
      if (!parent) break;
      for (var i = 0; i < parent.children.length; i++) {
        var sib = parent.children[i];
        if (sib === node || sib.tagName === 'SCRIPT' || sib.inert) continue;
        sib.inert = true;
        sib.setAttribute('inert', '');
        inerted.push(sib);
      }
    }
  }

  function open(opts) {
    opts = opts || {};
    if (!isOpen()) {
      opener = document.activeElement;
      root.classList.add('is-open', 'is-seen');
      panel.setAttribute('aria-hidden', 'false');
      if (toggle) toggle.setAttribute('aria-expanded', 'true');
      renderHistory();
      clearUnread();
      setModal(mode() === 'sheet');
      if (account === null) loadPast();
    }
    if (opts.focus !== false) window.setTimeout(function () { input.focus({ preventScroll: true }); }, 60);
  }
  function close() {
    if (!isOpen() || mode() === 'docked' || mode() === 'page') return;
    root.classList.remove('is-open');
    panel.setAttribute('aria-hidden', 'true');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    setModal(false);
    pauseTools();
    var back = opener && opener.focus && document.contains(opener) && !panel.contains(opener) ? opener : toggle;
    if (back) back.focus({ preventScroll: true });
  }

  if (toggle) toggle.addEventListener('click', function () { isOpen() ? close() : open(); });
  var closeBtn = q('[data-assistant-close]');
  if (closeBtn) closeBtn.addEventListener('click', function () {
    if (mode() === 'docked') {
      ui.docked = false;
      saveUi();
      applyMode();
      if (toggle) toggle.focus();
      return;
    }
    close();
  });
  if (expandBtn) expandBtn.addEventListener('click', function () {
    ui.expanded = !ui.expanded;
    saveUi();
    applyMode();
    scrollDown(true);
  });
  if (dockBtn) dockBtn.addEventListener('click', function () {
    var docking = mode() !== 'docked';
    ui.docked = docking;
    saveUi();
    if (!docking) {
      // Undock into an open panel, so the conversation stays in view.
      root.setAttribute('data-mode', 'panel');
      applyMode();
      open();
    } else {
      applyMode();
      input.focus({ preventScroll: true });
    }
    scrollDown(true);
    announce(docking ? 'Chat docked to the side' : 'Chat undocked');
  });

  [mqSheet, mqWide, mqDock].forEach(function (mq) {
    var onChange = function () { applyMode(); };
    mq.addEventListener ? mq.addEventListener('change', onChange) : mq.addListener(onChange);
  });

  /* Unread: a reply arrived while the panel was closed. */
  function markUnread() {
    if (isOpen() || !toggle) return;
    unread.hidden = false;
    toggle.setAttribute('aria-label', 'Chat with the ' + NAME + ', 1 new reply');
  }
  function clearUnread() {
    if (!toggle) return;
    unread.hidden = true;
    toggle.setAttribute('aria-label', 'Chat with the ' + NAME);
  }

  /* ------------------------------------------------------------------ */
  /* Keyboard                                                            */
  /* ------------------------------------------------------------------ */
  function isTextField(node) {
    if (!node || node === input) return false;
    var tag = node.tagName;
    return tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable ||
      (tag === 'INPUT' && !/^(button|submit|reset|checkbox|radio|range|color|file|image)$/i.test(node.type));
  }

  onGlobal(document, 'keydown', function (e) {
    // Ctrl/⌘ + K: open the assistant and focus the composer, from anywhere.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
      if (isTextField(document.activeElement)) return;
      e.preventDefault();
      open();
      input.focus({ preventScroll: true });
      return;
    }
    if (e.key === 'Escape') {
      if (!drop.hidden) { hideDrop(); return; }
      if (!panel.contains(document.activeElement) && !(isOpen() && mode() === 'sheet')) return;
      if (pastOpen()) { e.preventDefault(); hidePastList(true); return; }
      if (editing) { e.preventDefault(); cancelEdit(); return; }
      var card = document.activeElement && document.activeElement.closest && document.activeElement.closest('.assistant-tool');
      if (card && card.getAttribute('data-id')) { e.preventDefault(); removeTool(card.getAttribute('data-id')); return; }
      if (isOpen() && mode() !== 'docked') { e.preventDefault(); close(); }
      return;
    }
    // Focus trap in the modal sheet.
    if (e.key === 'Tab' && isOpen() && mode() === 'sheet') {
      var focusables = Array.prototype.filter.call(
        panel.querySelectorAll('a[href], button:not([disabled]), textarea, input:not([type="file"]), [tabindex]:not([tabindex="-1"])'),
        function (n) { return n.offsetParent !== null && !n.closest('[inert]'); }
      );
      if (!focusables.length) return;
      var first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    }
  });

  /* ------------------------------------------------------------------ */
  /* Entry points anywhere on the page: tool buttons (product page "Find  */
  /* my size", the /assistant sidebar, chips), questions, photo search    */
  /* ------------------------------------------------------------------ */
  onGlobal(document, 'click', function (e) {
    var t = e.target.closest && e.target.closest('[data-assistant-tool], [data-assistant-ask], [data-assistant-photo]');
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-assistant-tool')) {
      // Context for the tool: data-product (a product handle) and any data-ctx-<key> attributes.
      var context = {};
      if (t.getAttribute('data-product')) context.product = t.getAttribute('data-product');
      Array.prototype.forEach.call(t.attributes, function (a) {
        if (a.name.indexOf('data-ctx-') === 0) context[a.name.slice(9)] = a.value;
      });
      startTool(t.getAttribute('data-assistant-tool'), context);
    } else if (t.hasAttribute('data-assistant-ask')) {
      open();
      ask(t.getAttribute('data-assistant-ask'));
    } else {
      open({ focus: false });
      fileInput.click();
    }
  });

  /* ------------------------------------------------------------------ */
  /* API for public/assistant-tools.js                                   */
  /* ------------------------------------------------------------------ */
  var api = {
    root: root,
    embedded: embedded,
    profileKey: PROFILE_KEY,
    /* registerTool(name, render): render(message, node, api) fills node and may return { destroy }. */
    registerTool: function (name, render) { toolRenderers[name] = render; },
    /* registerBlock(type, render): render(data, message, api) returns a node for a reply's block. */
    registerBlock: function (type, render) { blockRenderers[type] = render; },
    /* Re-draw the conversation, e.g. when a block depends on the page (a size that can be selected). */
    refresh: function () { renderHistory(); },
    startTool: startTool,
    finishTool: finishTool,
    removeTool: removeTool,
    /* Adds a reply shaped like /api/assistant's (text, products, links, followups, tools, notice). */
    addReply: function (data) { return addReply(data, true); },
    /* A one-line note in the conversation. */
    addNote: function (text) { append({ id: uid(), role: 'system', text: String(text) }); },
    ask: function (text) { open(); ask(text); },
    announce: announce,
    open: open,
    mode: mode,
    /* The last few messages as plain text, for "Message our team". */
    transcript: function (limit) {
      return history
        .filter(function (m) { return (m.role === 'user' || m.role === 'bot') && !m.error; })
        .slice(-(limit || 10))
        .map(function (m) {
          var line = (m.role === 'user' ? 'Customer: ' : 'Assistant: ') + (m.text || (m.image ? '[photo]' : ''));
          if (m.products && m.products.length) line += ' [' + m.products.map(function (p) { return p.title; }).join('; ') + ']';
          return line;
        })
        .join('\n');
    },
    kiosk: kiosk,
    /* Kiosk: { scanned: [handles], viewing: handle | null, lang }, sent with every message. */
    setKiosk: function (ctx) { kioskCtx = ctx || null; },
    /* Kiosk: translated copy (see `labels`); re-draws the conversation. */
    setLabels: function (next) {
      Object.keys(next || {}).forEach(function (k) { labels[k] = next[k]; });
      setStatus();
      renderHistory();
    },
    /* Clears the conversation without asking (the kiosk's idle reset). */
    reset: resetChat,
    lastQuestion: function () {
      for (var i = history.length - 1; i >= 0; i--) if (history[i].role === 'user' && history[i].text) return history[i].text;
      return '';
    }
  };
  window.modaAssistant = api;

  /* ------------------------------------------------------------------ */
  /* Start — after every deferred script, so assistant-tools.js has      */
  /* registered its tools before the first render                        */
  /* ------------------------------------------------------------------ */
  var started = false;
  function start() {
    if (started) return;
    started = true;
    history.forEach(function (m) { if (!m.id) m.id = uid(); });
    applyMode();
    if (mode() === 'docked' || mode() === 'page') renderHistory();
    if (history.length) {
      chips.hidden = true;
      root.classList.add('is-seen');
    }
    setStatus();
    grow();
    // Who is signed in is asked only when it matters: the chat is in view, or this tab holds a chat
    // (to save it, or to drop it after a sign-out). A visitor who never opens the chat costs nothing.
    if (embedded || mode() === 'docked' || chatSync.owner || history.length) loadPast();
    if (pending && pending.owner !== self && !pending.owner.connected()) self.wait();
    // /assistant?tool=size (links in emails, QR codes) starts the tool once per tab, so a reload
    // doesn't start it again. (Next's router puts the URL back, so the parameter can't simply be removed.)
    var tool = null;
    try { tool = new URLSearchParams(window.location.search).get('tool'); } catch (e) {}
    if (tool && TOOLS.indexOf(tool) >= 0) {
      var mark = window.location.pathname + window.location.search;
      if (readJSON('sessionStorage', STORE_KEY + ':tool-link', null) !== mark) {
        writeJSON('sessionStorage', STORE_KEY + ':tool-link', mark);
        startTool(tool, {});
      }
    }
  }
    if (document.readyState === 'complete') start();
    else if (document.readyState === 'interactive') window.setTimeout(start, 0);
    else {
      document.addEventListener('DOMContentLoaded', start);
      window.addEventListener('load', start);
    }
  }

  function scanAndBoot() {
    var nodes = document.querySelectorAll('[data-assistant]');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var f = n.querySelector('[data-assistant-form]');
      if (!isRootBound(n) || (f && !isFormBound(f))) {
        bootAssistant(n);
      }
    }
  }

  function hasAssistantNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.hasAttribute('data-assistant') || node.hasAttribute('data-assistant-form')) return true;
    return !!(node.querySelector && node.querySelector('[data-assistant], [data-assistant-form]'));
  }

  scanAndBoot();
  if (document.readyState !== 'complete') {
    window.addEventListener('load', scanAndBoot);
    document.addEventListener('DOMContentLoaded', scanAndBoot);
  }
  if (typeof MutationObserver === 'function' && document.documentElement) {
    new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          if (hasAssistantNode(added[j])) {
            scanAndBoot();
            return;
          }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
})();
