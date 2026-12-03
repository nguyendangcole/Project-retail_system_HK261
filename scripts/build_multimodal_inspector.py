#!/usr/bin/env python3
"""Generate an interactive HTML visual inspector for multimodal benchmarks (160 & Pilot 40).

Shows Reference Query Image + Text Query side-by-side with Target SKU(s) + Target Images
and catalog metadata so mismatches or missing SKUs can be spotted immediately.
"""
from __future__ import annotations

import csv
import html
import json
import os
import unicodedata
from pathlib import Path
from urllib.parse import quote

PROJECT_ROOT = Path(__file__).resolve().parents[1]
STUDIO_DIR = Path(unicodedata.normalize("NFD", "/Users/nguyencolece/Downloads/ảnh tải/ảnh studio"))
CATALOG_CSV = Path(unicodedata.normalize("NFD", "/Users/nguyencolece/Downloads/ảnh tải/catalog_yody_enriched_en.csv"))
BM_160_JSON = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "multimodal_benchmark_yody_160.json"
BM_PILOT_JSON = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "multimodal_pilot_yody_40.json"
PASS_FAIL_JSON = PROJECT_ROOT / "evaluation" / "reports" / "pass_fail_analysis_160.json"
OUT_HTML = PROJECT_ROOT / "evaluation" / "reports" / "multimodal_inspector.html"


def to_file_url(path: Path) -> str:
    return "file://" + quote(str(path.resolve()))


def find_studio_images(sku: str, limit: int = 3) -> list[Path]:
    sku_dir = STUDIO_DIR / sku
    if not sku_dir.is_dir():
        return []
    files = sorted(
        f for f in sku_dir.iterdir()
        if f.is_file() and f.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
    )
    return files[:limit]


def load_catalog() -> dict[str, dict[str, str]]:
    catalog: dict[str, dict[str, str]] = {}
    if not CATALOG_CSV.exists():
        return catalog
    with open(CATALOG_CSV, "r", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            sku = (row.get("sku") or row.get("product_id") or "").strip()
            if sku and sku not in catalog:
                catalog[sku] = row
    return catalog


def load_pass_fail() -> dict[tuple[str, str], str]:
    status_map: dict[tuple[str, str], str] = {}
    if not PASS_FAIL_JSON.exists():
        return status_map
    with open(PASS_FAIL_JSON, "r", encoding="utf-8") as f:
        pf = json.load(f)
    for group in ("both_pass", "late_fusion_wins", "blend_wins", "both_fail"):
        for item in pf.get(group, []):
            status_map[(item["query_id"], item.get("text_query", ""))] = group
    return status_map


def build_cards(
    benchmark_name: str,
    queries: list[dict],
    catalog: dict[str, dict[str, str]],
    status_map: dict[str, str],
) -> str:
    cards: list[str] = []
    for q in queries:
        qid = q["query_id"]
        scenario = q["scenario"]
        ref_sku = q.get("reference_sku", "")
        ref_rel = q["reference_image_path"]
        ref_abs = PROJECT_ROOT / ref_rel
        text_query = q["text_query"]
        target_skus = q.get("target_skus", [])
        req_changes = json.dumps(q.get("required_changes", {}), ensure_ascii=False)
        status = status_map.get((qid, text_query), "not_run") if benchmark_name == "full_160" else "pilot"

        ref_meta = catalog.get(ref_sku, {})
        ref_color = ref_meta.get("color_family") or ref_meta.get("color") or "N/A"
        ref_name = ref_meta.get("product_name") or ref_meta.get("name") or ""

        target_blocks: list[str] = []
        any_missing = False
        for tsku in target_skus:
            t_imgs = find_studio_images(tsku, limit=3)
            t_meta = catalog.get(tsku, {})
            t_color = t_meta.get("color_family") or t_meta.get("color") or "N/A"
            t_name = t_meta.get("product_name") or t_meta.get("name") or ""
            if not t_imgs:
                any_missing = True
                imgs_html = '<div class="missing-badge">MISSING IN STUDIO_DIR</div>'
            else:
                imgs_html = "".join(
                    f'<img src="{to_file_url(p)}" alt="{html.escape(tsku)}" title="{html.escape(p.name)}" loading="lazy" />'
                    for p in t_imgs
                )
            target_blocks.append(
                f'<div class="target-sku-box">'
                f'  <div class="meta-line"><strong>Target SKU:</strong> <code>{html.escape(tsku)}</code> '
                f'  | <strong>Catalog color:</strong> {html.escape(str(t_color))}</div>'
                f'  <div class="meta-sub">{html.escape(str(t_name))}</div>'
                f'  <div class="thumb-row">{imgs_html}</div>'
                f'</div>'
            )

        ref_img_html = (
            f'<img class="ref-img" src="{to_file_url(ref_abs)}" alt="{html.escape(qid)}" loading="lazy" />'
            if ref_abs.exists()
            else '<div class="missing-badge">MISSING REF IMAGE</div>'
        )

        cards.append(
            f'<div class="card" id="card-{html.escape(qid)}" data-qid="{html.escape(qid)}" data-bm="{benchmark_name}" data-sc="{html.escape(scenario)}" '
            f'data-status="{html.escape(status)}" data-missing="{"1" if any_missing else "0"}" data-review="unreviewed">'
            f'  <div class="card-header">'
            f'    <span class="qid">{html.escape(qid)}</span>'
            f'    <span class="badge sc">{html.escape(scenario)}</span>'
            f'    <span class="badge st-{html.escape(status)}">{html.escape(status)}</span>'
            f'    {"<span class=\"badge missing\">MISSING TARGET</span>" if any_missing else ""}'
            f'    <div class="review-actions">'
            f'      <button type="button" class="btn-approve" onclick="setReview(\'{html.escape(qid)}\', \'approved\')">✓ Hợp lý</button>'
            f'      <button type="button" class="btn-reject" onclick="setReview(\'{html.escape(qid)}\', \'rejected\')">✗ Không hợp lý</button>'
            f'      <button type="button" class="btn-clear" onclick="setReview(\'{html.escape(qid)}\', \'unreviewed\')">↺</button>'
            f'    </div>'
            f'  </div>'
            f'  <div class="query-text">"{html.escape(text_query)}"</div>'
            f'  <div class="req-changes"><strong>Required changes:</strong> <code>{html.escape(req_changes)}</code></div>'
            f'  <div class="grid">'
            f'    <div class="col">'
            f'      <div class="meta-line"><strong>Ref SKU:</strong> <code>{html.escape(ref_sku)}</code> '
            f'      | <strong>Catalog color:</strong> {html.escape(str(ref_color))}</div>'
            f'      <div class="meta-sub">{html.escape(str(ref_name))}</div>'
            f'      <div class="meta-sub"><code>{html.escape(ref_rel)}</code></div>'
            f'      {ref_img_html}'
            f'    </div>'
            f'    <div class="col">{"".join(target_blocks)}</div>'
            f'  </div>'
            f'</div>'
        )
    return "\n".join(cards)


def main() -> None:
    catalog = load_catalog()
    status_map = load_pass_fail()

    with open(BM_160_JSON, "r", encoding="utf-8") as f:
        bm_160 = json.load(f)["queries"]
    with open(BM_PILOT_JSON, "r", encoding="utf-8") as f:
        bm_pilot = json.load(f)["queries"]

    cards_html = build_cards("full_160", bm_160, catalog, status_map) + "\n" + build_cards("pilot_40", bm_pilot, catalog, status_map)

    page = f"""<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Multimodal Benchmark Visual Inspector</title>
<style>
  body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 20px; background: #f6f7f9; color: #1f2937; }}
  .toolbar {{ position: sticky; top: 0; background: #fff; padding: 12px 16px; border-radius: 10px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); display: flex; flex-wrap: wrap; gap: 12px; align-items: center; z-index: 10; margin-bottom: 18px; }}
  select, input {{ padding: 6px 10px; border: 1px solid #d1d5db; border-radius: 6px; font-size: 14px; }}
  .count {{ margin-left: auto; font-weight: 600; }}
  .card {{ background: #fff; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; box-shadow: 0 1px 4px rgba(0,0,0,0.06); border: 2px solid transparent; transition: border-color 0.15s; }}
  .card[data-review="approved"] {{ border-color: #10b981; background: #f0fdf4; }}
  .card[data-review="rejected"] {{ border-color: #ef4444; background: #fef2f2; }}
  .card-header {{ display: flex; gap: 8px; align-items: center; margin-bottom: 8px; flex-wrap: wrap; }}
  .review-actions {{ margin-left: auto; display: flex; gap: 6px; }}
  .review-actions button, .toolbar button {{ cursor: pointer; padding: 5px 10px; border-radius: 6px; border: 1px solid #d1d5db; background: #fff; font-size: 13px; font-weight: 600; }}
  .btn-approve:hover, .card[data-review="approved"] .btn-approve {{ background: #10b981; color: #fff; border-color: #10b981; }}
  .btn-reject:hover, .card[data-review="rejected"] .btn-reject {{ background: #ef4444; color: #fff; border-color: #ef4444; }}
  .btn-export {{ background: #2563eb !important; color: #fff !important; border-color: #2563eb !important; }}
  .qid {{ font-weight: 700; font-size: 15px; }}
  .badge {{ font-size: 12px; padding: 2px 8px; border-radius: 999px; background: #e5e7eb; }}
  .badge.st-both_pass, .badge.st-late_fusion_wins, .badge.st-blend_wins {{ background: #d1fae5; color: #065f46; }}
  .badge.st-both_fail {{ background: #fee2e2; color: #991b1b; }}
  .badge.missing, .missing-badge {{ background: #dc2626; color: #fff; padding: 4px 8px; border-radius: 6px; font-size: 12px; font-weight: 700; display: inline-block; }}
  .query-text {{ font-size: 15px; font-weight: 600; margin-bottom: 4px; color: #111827; }}
  .req-changes {{ font-size: 13px; color: #4b5563; margin-bottom: 10px; }}
  .grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }}
  .col {{ border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px; background: #fafafa; }}
  .meta-line {{ font-size: 13px; margin-bottom: 4px; }}
  .meta-sub {{ font-size: 12px; color: #6b7280; margin-bottom: 6px; word-break: break-all; }}
  .ref-img {{ max-width: 100%; max-height: 260px; border-radius: 6px; object-fit: contain; background: #fff; border: 1px solid #e5e7eb; }}
  .thumb-row {{ display: flex; gap: 8px; flex-wrap: wrap; }}
  .thumb-row img {{ height: 180px; border-radius: 6px; object-fit: contain; background: #fff; border: 1px solid #e5e7eb; }}
  .target-sku-box {{ margin-bottom: 10px; }}
</style>
</head>
<body>
  <div class="toolbar">
    <label>Bộ:
      <select id="bmFilter">
        <option value="full_160" selected>Full 160 (Clean)</option>
        <option value="pilot_40">Pilot 40 (Legacy)</option>
        <option value="all">Tất cả (200)</option>
      </select>
    </label>
    <label>Scenario:
      <select id="scFilter">
        <option value="all">Tất cả</option>
        <option value="M1_target_grounding">M1_target_grounding</option>
        <option value="M2_attribute_modification">M2_attribute_modification</option>
        <option value="M3_attribute_preservation">M3_attribute_preservation</option>
        <option value="M4_multi_constraint_composition">M4_multi_constraint_composition</option>
      </select>
    </label>
    <label>Trạng thái:
      <select id="stFilter">
        <option value="all">Tất cả</option>
        <option value="pass">Chỉ Pass (160)</option>
        <option value="both_fail">Chỉ Fail (160)</option>
        <option value="missing">Target bị thiếu ảnh/SKU</option>
      </select>
    </label>
    <label>Duyệt:
      <select id="rvFilter">
        <option value="all">Tất cả</option>
        <option value="unreviewed">Chưa check</option>
        <option value="approved">✓ Hợp lý</option>
        <option value="rejected">✗ Không hợp lý</option>
      </select>
    </label>
    <input id="searchBox" type="text" placeholder="Tìm query_id, SKU, từ khóa..." />
    <button type="button" class="btn-export" onclick="exportApproved()">Export JSON đã duyệt</button>
    <span class="count" id="countLabel"></span>
  </div>
  <div id="cards">{cards_html}</div>
<script>
  const STORAGE_KEY = 'multimodal_inspector_reviews_v1';
  const bm = document.getElementById('bmFilter');
  const sc = document.getElementById('scFilter');
  const st = document.getElementById('stFilter');
  const rv = document.getElementById('rvFilter');
  const q = document.getElementById('searchBox');
  const cards = Array.from(document.querySelectorAll('.card'));
  const countLabel = document.getElementById('countLabel');

  let reviews = {{}};
  try {{ reviews = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{{}}'); }} catch (e) {{}}

  for (const c of cards) {{
    const qid = c.dataset.qid;
    if (reviews[qid]) c.dataset.review = reviews[qid];
  }}

  function setReview(qid, val) {{
    if (val === 'unreviewed') delete reviews[qid];
    else reviews[qid] = val;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reviews));
    const card = document.getElementById('card-' + qid);
    if (card) card.dataset.review = val;
    apply();
  }}

  function exportApproved() {{
    const approvedIds = Object.entries(reviews).filter(([, v]) => v === 'approved').map(([k]) => k);
    const rejectedIds = Object.entries(reviews).filter(([, v]) => v === 'rejected').map(([k]) => k);
    const payload = {{
      exported_at: new Date().toISOString(),
      approved_count: approvedIds.length,
      rejected_count: rejectedIds.length,
      approved_query_ids: approvedIds,
      rejected_query_ids: rejectedIds
    }};
    const blob = new Blob([JSON.stringify(payload, null, 2)], {{ type: 'application/json' }});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'multimodal_review_selection.json';
    a.click();
  }}

  function apply() {{
    const bmv = bm.value, scv = sc.value, stv = st.value, rvv = rv.value, qv = q.value.toLowerCase();
    let shown = 0, appCount = 0, rejCount = 0;
    for (const c of cards) {{
      const matchBm = (bmv === 'all' || c.dataset.bm === bmv);
      if (matchBm) {{
        if (c.dataset.review === 'approved') appCount++;
        else if (c.dataset.review === 'rejected') rejCount++;
      }}
      let ok = matchBm && (scv === 'all' || c.dataset.sc === scv);
      if (ok && stv !== 'all') {{
        if (stv === 'pass') ok = ['both_pass','late_fusion_wins','blend_wins'].includes(c.dataset.status);
        else if (stv === 'both_fail') ok = c.dataset.status === 'both_fail';
        else if (stv === 'missing') ok = c.dataset.missing === '1';
      }}
      if (ok && rvv !== 'all') ok = c.dataset.review === rvv;
      if (ok && qv) ok = c.textContent.toLowerCase().includes(qv);
      c.style.display = ok ? '' : 'none';
      if (ok) shown++;
    }}
    countLabel.textContent = `Hiển thị: ${{shown}} | ✓ ${{appCount}} | ✗ ${{rejCount}}`;
  }}
  [bm, sc, st, rv].forEach(el => el.addEventListener('change', apply));
  q.addEventListener('input', apply);
  apply();
</script>
</body>
</html>"""

    OUT_HTML.write_text(page, encoding="utf-8")
    print(f"Generated {OUT_HTML}")


if __name__ == "__main__":
    main()

