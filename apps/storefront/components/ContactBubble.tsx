import { getSettings, getShop } from '@/lib/data/queries';
import { isBlank } from '@/lib/liquid';
import { dflt, telDigits } from './chrome/liquid';

/**
 * The floating chat bubble, bottom-left: the MODA shopping assistant.
 *
 * Started life as snippets/contact-bubble.liquid (a Zalo / Messenger / hotline
 * menu); the bubble now opens a chat panel that talks to POST /api/assistant
 * (lib/assistant.ts — the team's AI backend when configured, the store's
 * built-in assistant otherwise). The human channels stay in the panel footer.
 *
 * Like every other interactive part of this storefront it is plain HTML plus
 * an inline script (React never hydrates the body — see components/StaticBody).
 * The conversation is kept in sessionStorage, so it survives page loads within
 * the visit. Server replies are rendered with textContent only, and only
 * same-site links are ever turned into anchors.
 */

const SUGGESTIONS = ['Outfit for the office', 'A dress for a party', 'Sneakers under 1.5m', 'Shipping & returns'];

const SCRIPT = String.raw`
  (function () {
    'use strict';
    var root = document.querySelector('[data-assistant]');
    if (!root || root.dataset.initialized) return;
    root.dataset.initialized = 'true';

    var STORE_KEY = 'moda:assistant';
    var MAX_KEPT = 40;
    var toggle = root.querySelector('[data-assistant-toggle]');
    var panel = root.querySelector('[data-assistant-panel]');
    var log = root.querySelector('[data-assistant-log]');
    var chips = root.querySelector('[data-assistant-chips]');
    var form = root.querySelector('[data-assistant-form]');
    var input = root.querySelector('[data-assistant-input]');
    var send = root.querySelector('[data-assistant-send]');
    var busy = false;
    var opener = null;
    var smallScreen = window.matchMedia('(max-width: 640px)');

    /* ---- history ---------------------------------------------------- */
    function load() {
      try {
        var v = JSON.parse(window.sessionStorage.getItem(STORE_KEY));
        return Array.isArray(v) ? v : [];
      } catch (e) { return []; }
    }
    function save(messages) {
      try { window.sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-MAX_KEPT))); } catch (e) {}
    }
    var history = load();

    /* ---- rendering -------------------------------------------------- */
    function el(tag, cls, text) {
      var node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text != null) node.textContent = text;
      return node;
    }
    function safeUrl(url) {
      return typeof url === 'string' && url.charAt(0) === '/' && url.charAt(1) !== '/' ? url : null;
    }
    function scrollDown() {
      log.scrollTop = log.scrollHeight;
    }

    function card(p) {
      var url = safeUrl(p.url);
      if (!url) return null;
      var item = el('li', 'assistant-card');
      var media = el('a', 'assistant-card__media');
      media.href = url;
      media.tabIndex = -1;
      media.setAttribute('aria-hidden', 'true');
      if (p.image) {
        var img = el('img');
        img.src = p.image;
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        media.appendChild(img);
      }
      item.appendChild(media);

      var body = el('div', 'assistant-card__body');
      if (p.vendor) body.appendChild(el('span', 'assistant-card__vendor', p.vendor));
      var title = el('a', 'assistant-card__title', p.title);
      title.href = url;
      body.appendChild(title);
      var prices = el('div', 'assistant-card__prices');
      prices.appendChild(el('span', 'assistant-card__price' + (p.compare_at_price ? ' is-sale' : ''), p.price));
      if (p.compare_at_price) prices.appendChild(el('s', 'assistant-card__compare', p.compare_at_price));
      body.appendChild(prices);

      var action;
      if (p.variant_id) {
        // theme.js handles [data-quick-add]: adds, then opens the cart drawer.
        action = el('button', 'assistant-card__action', 'Add to cart');
        action.type = 'button';
        action.setAttribute('data-quick-add', String(p.variant_id));
        action.setAttribute('aria-label', 'Add ' + p.title + ' to cart');
      } else {
        action = el('a', 'assistant-card__action', p.available === false ? 'Sold out' : 'Choose options');
        action.href = url;
      }
      body.appendChild(action);
      item.appendChild(body);
      return item;
    }

    function message(m) {
      var row = el('div', 'assistant-msg assistant-msg--' + (m.role === 'user' ? 'user' : 'bot'));
      if (m.role !== 'user') row.appendChild(avatar());
      var content = el('div', 'assistant-msg__content');
      var bubble = el('div', 'assistant-msg__bubble' + (m.error ? ' is-error' : ''), m.text);
      content.appendChild(bubble);

      if (m.products && m.products.length) {
        var list = el('ul', 'assistant-cards');
        list.setAttribute('aria-label', 'Suggested products');
        m.products.forEach(function (p) {
          var c = card(p);
          if (c) list.appendChild(c);
        });
        content.appendChild(list);
      }
      if ((m.links && m.links.length) || m.retry) {
        var links = el('div', 'assistant-links');
        (m.links || []).forEach(function (l) {
          var url = safeUrl(l.url);
          if (!url) return;
          var a = el('a', 'assistant-link', l.label);
          a.href = url;
          links.appendChild(a);
        });
        if (m.retry) {
          var retry = el('button', 'assistant-link', 'Try again');
          retry.type = 'button';
          retry.addEventListener('click', function () {
            history = history.filter(function (h) { return h !== m; });
            save(history);
            row.parentNode.removeChild(row);
            ask(m.retry, true);
          });
          links.appendChild(retry);
        }
        content.appendChild(links);
      }
      row.appendChild(content);
      return row;
    }

    function avatar() {
      var a = el('span', 'assistant-msg__avatar');
      a.setAttribute('aria-hidden', 'true');
      a.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 2.5 14.2 9 21 11.5l-6.8 2.5L12 20.5 9.8 14 3 11.5 9.8 9 12 2.5Z"/></svg>';
      return a;
    }

    function typing() {
      var row = el('div', 'assistant-msg assistant-msg--bot assistant-msg--typing');
      row.appendChild(avatar());
      var bubble = el('div', 'assistant-msg__bubble');
      bubble.setAttribute('aria-label', 'Assistant is typing');
      for (var i = 0; i < 3; i++) bubble.appendChild(el('span', 'assistant-dot'));
      row.appendChild(bubble);
      return row;
    }

    function renderHistory() {
      log.querySelectorAll('.assistant-msg:not([data-welcome])').forEach(function (n) { n.parentNode.removeChild(n); });
      history.forEach(function (m) { log.appendChild(message(m)); });
      chips.hidden = history.length > 0;
      scrollDown();
    }

    /* ---- conversation ----------------------------------------------- */
    function setBusy(state) {
      busy = state;
      root.classList.toggle('is-busy', state);
      syncSend();
    }
    function syncSend() {
      send.disabled = busy || !input.value.trim();
    }

    function ask(text, isRetry) {
      text = String(text || '').trim();
      if (!text || busy) return;
      if (!isRetry) {
        var mine = { role: 'user', text: text };
        history.push(mine);
        save(history);
        log.appendChild(message(mine));
      }
      chips.hidden = true;
      var dots = typing();
      log.appendChild(dots);
      scrollDown();
      setBusy(true);

      fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text })
      })
        .then(function (res) {
          return res.json().then(function (data) {
            if (!res.ok) throw new Error(data && data.error ? data.error : 'Request failed');
            return data;
          });
        })
        .then(function (data) {
          var reply = { role: 'bot', text: data.reply || '', products: data.products || [], links: data.links || [] };
          history.push(reply);
          save(history);
          dots.parentNode.removeChild(dots);
          log.appendChild(message(reply));
        })
        .catch(function () {
          dots.parentNode.removeChild(dots);
          var failed = { role: 'bot', error: true, text: 'Sorry — I couldn’t reach the assistant just now.', retry: text };
          history.push(failed);
          log.appendChild(message(failed));
        })
        .then(function () {
          setBusy(false);
          scrollDown();
          if (!smallScreen.matches) input.focus();
        });
    }

    /* ---- open / close ----------------------------------------------- */
    function isOpen() { return root.classList.contains('is-open'); }
    function open() {
      if (isOpen()) return;
      opener = document.activeElement;
      root.classList.add('is-open');
      panel.setAttribute('aria-hidden', 'false');
      toggle.setAttribute('aria-expanded', 'true');
      if (smallScreen.matches) document.documentElement.classList.add('no-scroll');
      renderHistory();
      window.setTimeout(function () { input.focus({ preventScroll: true }); }, 60);
    }
    function close() {
      if (!isOpen()) return;
      root.classList.remove('is-open');
      panel.setAttribute('aria-hidden', 'true');
      toggle.setAttribute('aria-expanded', 'false');
      document.documentElement.classList.remove('no-scroll');
      (opener && opener.focus ? opener : toggle).focus({ preventScroll: true });
    }

    toggle.addEventListener('click', function () { isOpen() ? close() : open(); });
    root.querySelectorAll('[data-assistant-close]').forEach(function (b) { b.addEventListener('click', close); });
    root.querySelector('[data-assistant-reset]').addEventListener('click', function () {
      history = [];
      save(history);
      renderHistory();
      input.focus();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) close();
    });
    // The cart drawer covers the screen on phones; let it take over.
    document.addEventListener('cart:open', function () { if (smallScreen.matches) close(); });

    chips.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-assistant-prompt]');
      if (chip) ask(chip.getAttribute('data-assistant-prompt'));
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = input.value;
      input.value = '';
      grow();
      ask(text);
    });
    input.addEventListener('keydown', function (e) {
      // Enter sends; Shift+Enter is a new line; never interrupt an IME composition (Vietnamese Telex, etc.).
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        if (!send.disabled) form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
      }
    });
    function grow() {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 120) + 'px';
      syncSend();
    }
    input.addEventListener('input', grow);

    syncSend();
    if (history.length) chips.hidden = true;
  })();
`;

export default async function ContactBubble() {
  const [settings, shop] = await Promise.all([getSettings(), getShop()]);
  if (settings.cb_enable === false) return null;

  const hotline = dflt(settings.cb_hotline, settings.footer_hotline) as string | null | undefined;
  const zalo = settings.cb_zalo as string | null | undefined;
  const messenger = settings.cb_messenger as string | null | undefined;
  const zaloHref = zalo && zalo.includes('zalo.me') ? zalo : `https://zalo.me/${telDigits(zalo ?? '')}`;
  const hasChannels = !isBlank(zalo) || !isBlank(messenger) || !isBlank(hotline);

  return (
    <>
      <div className="contact-fab assistant" data-assistant="" data-contact-fab="">
        <section className="assistant__panel" id="AssistantPanel" data-assistant-panel="" role="dialog" aria-modal="false" aria-labelledby="AssistantTitle" aria-hidden="true">
          <header className="assistant__head">
            <span className="assistant__avatar" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                <path d="M12 2.5 14.2 9 21 11.5l-6.8 2.5L12 20.5 9.8 14 3 11.5 9.8 9 12 2.5Z" />
              </svg>
            </span>
            <div className="assistant__heading">
              <h2 className="assistant__title" id="AssistantTitle">
                {shop.name} Assistant
              </h2>
              <p className="assistant__status">
                <span className="assistant__status-dot" aria-hidden="true" />
                Online · replies instantly
              </p>
            </div>
            <button type="button" className="assistant__icon-btn" data-assistant-reset="" aria-label="Start a new chat" title="New chat">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>
            <button type="button" className="assistant__icon-btn" data-assistant-close="" aria-label="Close chat" title="Close">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>
          </header>

          <div className="assistant__log" data-assistant-log="" role="log" aria-live="polite" aria-relevant="additions">
            <div className="assistant-msg assistant-msg--bot" data-welcome="">
              <span className="assistant-msg__avatar" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                  <path d="M12 2.5 14.2 9 21 11.5l-6.8 2.5L12 20.5 9.8 14 3 11.5 9.8 9 12 2.5Z" />
                </svg>
              </span>
              <div className="assistant-msg__content">
                <div className="assistant-msg__bubble">
                  Hi! I’m your {shop.name} shopping assistant. Tell me what you’re looking for — an occasion, a colour or a budget — and I’ll find pieces for you. I can also help with sizing, shipping and returns.
                </div>
              </div>
            </div>
            <div className="assistant__chips" data-assistant-chips="">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="assistant__chip" data-assistant-prompt={s}>
                  {s}
                </button>
              ))}
            </div>
          </div>

          <form className="assistant__form" data-assistant-form="" noValidate>
            <label className="visually-hidden" htmlFor="AssistantInput">
              Message
            </label>
            <textarea
              id="AssistantInput"
              className="assistant__input"
              data-assistant-input=""
              rows={1}
              maxLength={500}
              placeholder="Ask about styles, sizes or orders…"
              autoComplete="off"
              enterKeyHint="send"
            />
            <button type="submit" className="assistant__send" data-assistant-send="" aria-label="Send message" disabled>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </form>

          <footer className="assistant__foot">
            {hasChannels ? (
              <div className="assistant__channels">
                <span>Prefer a person?</span>
                {!isBlank(zalo) ? (
                  <a className="assistant__channel" href={zaloHref} target="_blank" rel="noopener nofollow">
                    Zalo
                  </a>
                ) : null}
                {!isBlank(messenger) ? (
                  <a className="assistant__channel" href={messenger as string} target="_blank" rel="noopener nofollow">
                    Messenger
                  </a>
                ) : null}
                {!isBlank(hotline) ? (
                  <a className="assistant__channel" href={`tel:${telDigits(hotline as string)}`}>
                    Call {hotline}
                  </a>
                ) : null}
              </div>
            ) : null}
            <p className="assistant__disclaimer">Automated assistant — answers can be imperfect; product pages have the final details.</p>
          </footer>
        </section>

        <button
          type="button"
          className="contact-fab__toggle"
          data-assistant-toggle=""
          aria-expanded="false"
          aria-controls="AssistantPanel"
          aria-label={`Chat with the ${shop.name} assistant`}
        >
          <svg className="contact-fab__icon-chat" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 8.5-8.5 8.38 8.38 0 0 1 8.5 8.5Z" />
          </svg>
          <svg className="contact-fab__icon-close" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
