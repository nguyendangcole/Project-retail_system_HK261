import { getSettings } from '@/lib/data/queries';
import { isBlank } from '@/lib/liquid';
import { dflt, telDigits } from './chrome/liquid';

const SCRIPT = `
  (function () {
    'use strict';
    var fab = document.querySelector('[data-contact-fab]');
    if (!fab || fab.dataset.initialized) return;
    fab.dataset.initialized = 'true';
    var toggle = fab.querySelector('[data-contact-toggle]');
    function setOpen(open) {
      fab.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    }
    toggle.addEventListener('click', function () {
      setOpen(!fab.classList.contains('is-open'));
    });
    document.addEventListener('click', function (event) {
      if (!fab.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && fab.classList.contains('is-open')) {
        setOpen(false);
        toggle.focus();
      }
    });
  })();
`;

/**
 * snippets/contact-bubble.liquid — floating Zalo / Messenger / hotline bubble,
 * pinned bottom-left. The hotline falls back to the footer's number; nothing
 * renders when no channel is set.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default async function ContactBubble(_props: {}) {
  const settings = await getSettings();
  if (settings.cb_enable === false) return null;
  const hotline = dflt(settings.cb_hotline, settings.footer_hotline) as string | null | undefined;
  const zalo = settings.cb_zalo as string | null | undefined;
  if (isBlank(zalo) && isBlank(settings.cb_messenger) && isBlank(hotline)) return null;
  const zaloHref = zalo && zalo.includes('zalo.me') ? zalo : `https://zalo.me/${telDigits(zalo ?? '')}`;

  return (
    <>
      <div className="contact-fab" data-contact-fab="">
        <div className="contact-fab__menu" id="ContactFabMenu">
          {!isBlank(zalo) ? (
            <a className="contact-fab__item contact-fab__item--zalo" href={zaloHref} target="_blank" rel="noopener nofollow">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7.5 8.4h6.6l-4.8 6.4h5.4" />
                <circle cx="17.2" cy="14.4" r="0.9" fill="currentColor" stroke="none" />
              </svg>
              <span>Chat Zalo</span>
            </a>
          ) : null}
          {!isBlank(settings.cb_messenger) ? (
            <a className="contact-fab__item contact-fab__item--messenger" href={settings.cb_messenger} target="_blank" rel="noopener nofollow">
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2C6.5 2 2 6.14 2 11.25c0 2.88 1.42 5.45 3.63 7.15V22l3.33-1.83c.95.26 1.96.41 3.04.41 5.5 0 10-4.14 10-9.25S17.5 2 12 2Zm1.1 12.44-2.55-2.72-4.98 2.72 5.48-5.82 2.61 2.72 4.92-2.72-5.48 5.82Z" />
              </svg>
              <span>Messenger</span>
            </a>
          ) : null}
          {!isBlank(hotline) ? (
            <a className="contact-fab__item contact-fab__item--phone" href={`tel:${telDigits(hotline as string)}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.4 19.4 0 0 1-6-6 19.8 19.8 0 0 1-3-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.7a2 2 0 0 1-.4 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.5 2.7.6a2 2 0 0 1 1.9 2.2Z" />
              </svg>
              <span>{hotline}</span>
            </a>
          ) : null}
        </div>
        <button type="button" className="contact-fab__toggle" data-contact-toggle="" aria-expanded="false" aria-controls="ContactFabMenu" aria-label="Liên hệ với chúng tôi">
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
