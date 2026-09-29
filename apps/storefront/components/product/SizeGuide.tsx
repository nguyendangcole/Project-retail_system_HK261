import type { Product, Settings } from '@/lib/types';
import { isBlank } from '@/lib/liquid';

const DEFAULT_BOTTOMS =
  '<table><tr><th>Size</th><th>Waist (cm)</th><th>Hip (cm)</th></tr><tr><td>S</td><td>64–68</td><td>88–92</td></tr><tr><td>M</td><td>68–72</td><td>92–96</td></tr><tr><td>L</td><td>72–76</td><td>96–100</td></tr><tr><td>XL</td><td>76–82</td><td>100–106</td></tr></table>';
const DEFAULT_SHOES =
  '<table><tr><th>Size (EU)</th><th>Foot length (cm)</th></tr><tr><td>35</td><td>22.0–22.4</td></tr><tr><td>36</td><td>22.5–22.9</td></tr><tr><td>37</td><td>23.0–23.4</td></tr><tr><td>38</td><td>23.5–23.9</td></tr><tr><td>39</td><td>24.0–24.4</td></tr><tr><td>40</td><td>24.5–24.9</td></tr><tr><td>41</td><td>25.0–25.4</td></tr><tr><td>42</td><td>25.5–26.0</td></tr></table>';

/**
 * main-product.liquid size guide modal. The table is picked by tag
 * (size-guide-quan / -giay / -ao), then product type, then the general table;
 * a blank bottoms/shoes setting falls back to its built-in default.
 */
export default function SizeGuide({ product, settings }: { product: Product; settings: Settings }) {
  const tagStr = `,${product.tags.join(',').toLowerCase()},`;
  const type = (product.type || '').toLowerCase();
  const has = (...words: string[]) => words.some((w) => type.includes(w));

  let kind: 'tops' | 'bottoms' | 'shoes' = 'tops';
  if (tagStr.includes(',size-guide-quan,')) kind = 'bottoms';
  else if (tagStr.includes(',size-guide-giay,')) kind = 'shoes';
  else if (tagStr.includes(',size-guide-ao,')) kind = 'tops';
  // Product types may be Vietnamese (theme data) or English (demo data).
  else if (has('quần', 'quan', 'jean', 'chân váy', 'pants', 'trousers', 'shorts', 'skirt')) kind = 'bottoms';
  else if (has('giày', 'giay', 'dép', 'sandal', 'sneaker', 'boot', 'shoe', 'loafer', 'heel')) kind = 'shoes';

  let html = settings.pdp_size_guide_html;
  if (kind === 'bottoms') html = settings.pdp_size_guide_html_bottoms;
  if (kind === 'shoes') html = settings.pdp_size_guide_html_shoes;
  if (isBlank(html) && kind === 'bottoms') html = DEFAULT_BOTTOMS;
  if (isBlank(html) && kind === 'shoes') html = DEFAULT_SHOES;
  if (isBlank(html)) html = settings.pdp_size_guide_html;

  return (
    <div className="pdp-modal" data-size-guide="" hidden>
      <div className="pdp-modal__overlay" data-size-guide-close=""></div>
      <div className="pdp-modal__panel" role="dialog" aria-modal="true" aria-label="Size guide">
        <div className="pdp-modal__head">
          <strong>Size guide</strong>
          <button type="button" className="tap-target" data-size-guide-close="" aria-label="Close size guide">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="pdp-modal__body rte" dangerouslySetInnerHTML={{ __html: String(html ?? '') }} />
      </div>
    </div>
  );
}
