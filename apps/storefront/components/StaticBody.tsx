'use client';

import type { ReactNode } from 'react';

/**
 * <body> that React never hydrates.
 *
 * Like the Haravan theme, the storefront is server-rendered HTML driven by
 * theme.js and the snippets' inline scripts — no client React at all. Those
 * scripts change the page before React hydrates (wishlist badge, rails, tabs,
 * filter chips …); any such change is a hydration mismatch, on which React
 * throws the server DOM away and re-renders it, detaching every node the
 * scripts had wired up.
 *
 * On the client this renders dangerouslySetInnerHTML, which React treats as
 * "keep the server markup": it hydrates <body> itself and never looks at its
 * children. The value is the body's current HTML rather than '' so that, if
 * hydration ever fails for another reason and React falls back to rendering
 * the body from scratch, the page keeps its content instead of going blank.
 * Pages are full reloads (plain <a> links), so the client never has to render
 * the content itself.
 *
 * The prop is one object for the life of the page: React compares it by
 * identity, and a new { __html } on a re-render writes the body's HTML again.
 * `next dev` re-renders the layout of every open page whenever it compiles
 * (the first chat message after a minute, any edit), so a fresh object each
 * time swapped the scripts' nodes for copies of the first markup: the kiosk
 * froze on its start screen with the piece still on the tray.
 */
let serverMarkup: { __html: string } | null = null;

export default function StaticBody({ className, children }: { className?: string; children: ReactNode }) {
  if (typeof window === 'undefined') {
    return (
      <body className={className} suppressHydrationWarning>
        {children}
      </body>
    );
  }
  // Captured once, before React has had a chance to touch the body.
  serverMarkup ??= { __html: document.body.innerHTML };
  return <body className={className} suppressHydrationWarning dangerouslySetInnerHTML={serverMarkup} />;
}
