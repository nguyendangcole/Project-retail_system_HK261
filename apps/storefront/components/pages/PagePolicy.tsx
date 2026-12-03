import type { Page } from '@/lib/types';
import { getLinklist, getSettings } from '@/lib/data/queries';

/**
 * templates/page.policy.liquid — long-form policy; theme.js builds the contents
 * list from the body's headings. Below the body, every page in the footer's
 * policy menu and the 'legal' menu, so the reader can move between policies
 * without scrolling down to the footer.
 */
export default async function PagePolicy({ page }: { page: Page }) {
  const settings = await getSettings();
  const menus = await Promise.all([getLinklist(settings.footer_menu_policy), getLinklist('legal')]);
  const here = `/pages/${page.handle}`;
  const seen = new Set<string>();
  const policies = menus.flatMap((m) => m?.links ?? []).filter((l) => !seen.has(l.url) && !!seen.add(l.url));

  return (
    <article className="policy page-container section-pad">
      <header className="policy__head">
        <h1 className="section-title">{page.title}</h1>
      </header>
      <div className="policy__layout">
        <nav className="policy__toc" data-policy-toc="" aria-label="On this page" hidden>
          <p className="policy__toc-title">Contents</p>
          <ul data-policy-toc-list=""></ul>
        </nav>
        {/* One grid cell for the body and the list below it, so the body stays in the wide column. */}
        <div className="policy__main">
          <div className="policy__body rte" data-policy-body="" dangerouslySetInnerHTML={{ __html: page.content }} />
          {policies.length > 1 ? (
            <nav className="policy__more" aria-label="Store policies">
              <p className="policy__more-title">Store policies</p>
              <ul>
                {policies.map((l) => (
                  <li key={l.url}>
                    <a href={l.url} aria-current={l.url === here ? 'page' : undefined}>
                      {l.title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      </div>
    </article>
  );
}
