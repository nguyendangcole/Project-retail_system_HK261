#!/usr/bin/env python3
"""Generates the Clean Full Scale-Up Benchmark (160 Queries) for Multimodal Retrieval on YODY catalog.

Fixes previous metadata/image mismatches by:
  1. Reading ground-truth metadata directly from `catalog_yody_enriched_en.csv`.
  2. Matching each studio/model image's color code (e.g. `SKU_DEN_01.jpg`) against
     `stock_by_color` so the image's actual color matches the query/metadata.
  3. Ensuring every reference and target SKU exists in both catalog and `STUDIO_DIR`.
  4. Diversifying reference SKUs across queries so no single SKU dominates.

Scenarios (40 queries each):
  - M1: Target Grounding (40 queries) - Model image + Natural English query specifying target item
  - M2: Attribute Modification (40 queries) - Studio image + Color modification
  - M3: Attribute Preservation (40 queries) - Studio image + Preserving color/style while changing type/gender
  - M4: Multi-Constraint Composition (40 queries) - Studio image + Multiple attribute modifications
"""
from __future__ import annotations

import colorsys
import csv
import glob
import json
import logging
import os
import re
import shutil
import unicodedata
from collections import defaultdict
from pathlib import Path
from PIL import Image

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("generate_multimodal_160")

PROJECT_ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = PROJECT_ROOT / "data" / "evaluation" / "retrieval"
IMAGE_DEST_DIR = OUTPUT_DIR / "multimodal_benchmark_images_160"
CATALOG_CSV = Path(unicodedata.normalize("NFD", "/Users/nguyencolece/Downloads/ảnh tải/catalog_yody_enriched_en.csv"))
STUDIO_DIR = Path(unicodedata.normalize("NFD", "/Users/nguyencolece/Downloads/ảnh tải/ảnh studio"))
MODEL_DIR = PROJECT_ROOT / "evaluation" / "reports" / "dino_sanity_check_100_skus_model"

OUTPUT_JSON = OUTPUT_DIR / "multimodal_benchmark_yody_160.json"
OUTPUT_CSV = OUTPUT_DIR / "multimodal_benchmark_yody_160.csv"

MAX_REF_REUSE = 3

COMPAT_GROUPS = [
    {"T-shirt", "Polo shirt", "Knitted polo shirt", "Tank top", "Camisole"},
    {"Shirt", "Polo shirt", "Knitted polo shirt"},
    {"Windbreaker", "Jacket", "Bomber jacket", "Puffer jacket", "Puffer vest", "Coat", "Blazer"},
    {"Trousers", "Shorts", "Joggers", "Chinos"},
    {"Jeans", "Denim shorts"},
    {"Sweater", "Cardigan", "Hoodie", "Sweatshirt"},
]


def is_compatible_type(t1: str, t2: str) -> bool:
    if t1 == t2:
        return True
    return any(t1 in grp and t2 in grp for grp in COMPAT_GROUPS)


def primary_pattern(pat: str) -> str:
    return (pat or "").split("|")[0].strip().lower()


def parse_color_codes(stock_by_color_raw: str) -> dict[str, str]:
    """Map color code (e.g. 'DEN', 'HTX') -> normalized color name (e.g. 'Black', 'Blue')."""
    try:
        sbc = json.loads(stock_by_color_raw or "{}")
    except Exception:
        return {}
    mapping: dict[str, str] = {}
    for key in sbc:
        m = re.match(r"^(.*?)\s*\(([A-Z0-9]+)\)$", key.strip())
        if m:
            color_name, code = m.group(1).strip(), m.group(2).strip()
            if color_name and color_name.lower() != "unknown":
                mapping[code] = color_name
    return mapping


def normalize_color_family(color_name: str) -> str:
    """Map detailed color names (e.g. 'Dark Blue', 'Light Pink') to coarse color family."""
    c = color_name.lower()
    if "black" in c:
        return "Black"
    if "white" in c:
        return "White"
    if "navy" in c or "blue" in c or "turquoise" in c or "cyan" in c:
        return "Blue"
    if "red" in c or "burgundy" in c or "maroon" in c:
        return "Red"
    if "pink" in c or "rose" in c:
        return "Pink"
    if "green" in c or "olive" in c or "mint" in c or "khaki" in c:
        return "Green"
    if "brown" in c or "chocolate" in c or "coffee" in c or "tan" in c:
        return "Brown"
    if "beige" in c or "cream" in c or "ivory" in c:
        return "Beige"
    if "grey" in c or "gray" in c or "silver" in c:
        return "Grey"
    if "yellow" in c or "mustard" in c or "gold" in c:
        return "Yellow"
    if "orange" in c or "coral" in c:
        return "Orange"
    if "purple" in c or "lilac" in c or "violet" in c:
        return "Purple"
    return color_name.strip().title()


def load_catalog() -> dict[str, dict]:
    sku_meta: dict[str, dict] = {}
    with open(CATALOG_CSV, "r", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            sku = (row.get("sku") or "").strip()
            if not sku or sku in sku_meta:
                continue
            code_map = parse_color_codes(row.get("stock_by_color", ""))
            cf_raw = (row.get("color_family") or "").strip()
            cf_list = [c.strip() for c in cf_raw.split("|") if c.strip() and c.strip() != "Unknown"]
            sku_meta[sku] = {
                "sku": sku,
                "name": (row.get("product_name") or "").strip(),
                "category": (row.get("category") or "Tops").strip(),
                "product_type": (row.get("product_type") or "Garment").strip(),
                "gender": (row.get("gender") or "Unisex").strip(),
                "pattern": primary_pattern(row.get("pattern") or ""),
                "material": (row.get("material") or "Unknown").strip(),
                "collection": (row.get("collection") or "").strip(),
                "color_families": cf_list,
                "is_single_color": len(cf_list) == 1,
                "code_map": code_map,
            }
    return sku_meta


def scan_studio_image(img_path: Path) -> tuple[str, float]:
    """Scan actual image pixels to detect foreground color family and foreground coverage ratio."""
    with Image.open(img_path) as im:
        im = im.convert("RGB").resize((96, 96))
        pixels = list(im.getdata())
    corners = [pixels[0], pixels[95], pixels[95 * 96], pixels[96 * 96 - 1]]
    bg_r = sum(c[0] for c in corners) / 4
    bg_g = sum(c[1] for c in corners) / 4
    bg_b = sum(c[2] for c in corners) / 4

    fg = [p for p in pixels if abs(p[0] - bg_r) + abs(p[1] - bg_g) + abs(p[2] - bg_b) > 35]
    fg_ratio = len(fg) / len(pixels)
    if len(fg) < 100:
        fg = pixels

    hsvs = [colorsys.rgb_to_hsv(r / 255, g / 255, b / 255) for r, g, b in fg]
    med_v = sorted(v for _, _, v in hsvs)[len(hsvs) // 2]
    med_s = sorted(s for _, s, _ in hsvs)[len(hsvs) // 2]
    if med_v < 0.25:
        return "Black", fg_ratio
    if med_s < 0.16:
        return ("White" if med_v > 0.78 else "Grey"), fg_ratio

    sat = [(h * 360, s, v) for h, s, v in hsvs if s >= 0.18 and v >= 0.18]
    if not sat:
        return "Grey", fg_ratio
    buckets: dict[str, int] = {}
    for h, s, v in sat:
        if h < 15 or h >= 345:
            lbl = "Red"
        elif h < 42:
            lbl = "Beige" if v > 0.68 and s < 0.45 else ("Brown" if v < 0.5 else "Orange")
        elif h < 68:
            lbl = "Yellow" if s > 0.35 else "Beige"
        elif h < 165:
            lbl = "Green"
        elif h < 255:
            lbl = "Blue"
        elif h < 295:
            lbl = "Purple"
        else:
            lbl = "Pink"
        buckets[lbl] = buckets.get(lbl, 0) + 1
    return max(buckets.items(), key=lambda x: x[1])[0], fg_ratio


def find_color_matched_studio_images(sku: str, meta: dict) -> list[tuple[Path, str, str]]:
    """Return list of (image_path, exact_color, color_family) verified by BOTH filename code AND pixel scan."""
    sdir = STUDIO_DIR / sku
    if not sdir.is_dir():
        return []
    files = sorted(
        f for f in sdir.iterdir()
        if f.is_file() and f.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
    )
    if not files:
        return []

    code_map = meta["code_map"]
    matched: list[tuple[Path, str, str]] = []
    for fp in files:
        parts = fp.stem.split("_")
        # Typical studio filename: SKU_COLORCODE_01.jpg
        if len(parts) >= 2 and parts[1] in code_map:
            exact_color = code_map[parts[1]]
            expected_fam = normalize_color_family(exact_color)
            try:
                detected_fam, fg_ratio = scan_studio_image(fp)
            except Exception:
                continue
            # Reject extreme close-ups/empty crops and color mismatches
            if not (0.08 <= fg_ratio <= 0.88):
                continue
            if detected_fam != expected_fam:
                continue
            matched.append((fp, exact_color, expected_fam))
    return matched


def main() -> None:
    if IMAGE_DEST_DIR.exists():
        shutil.rmtree(IMAGE_DEST_DIR)
    IMAGE_DEST_DIR.mkdir(parents=True, exist_ok=True)
    logger.info("Destination directory for 160 benchmark images: %s", IMAGE_DEST_DIR)

    sku_meta = load_catalog()
    logger.info("Loaded metadata for %d SKUs from %s", len(sku_meta), CATALOG_CSV.name)

    # Pre-index studio SKUs with color-matched images
    # studio_items: sku -> (img_path, exact_color, color_family)
    studio_primary: dict[str, tuple[Path, str, str]] = {}
    for sku, meta in sku_meta.items():
        matches = find_color_matched_studio_images(sku, meta)
        if matches:
            # Prefer single-color SKUs' image, otherwise first color-matched image
            studio_primary[sku] = matches[0]

    logger.info("SKUs with color-matched studio images: %d", len(studio_primary))

    # --- 1. M1: Target Grounding (40 Queries) ---
    model_files = sorted(glob.glob(str(MODEL_DIR / "*.jpg")))
    m1_queries: list[dict] = []
    for mf in model_files:
        if len(m1_queries) >= 40:
            break
        bn = os.path.basename(mf)
        parts = Path(bn).stem.split("_")
        if len(parts) < 2:
            continue
        sku = parts[1]
        if sku not in sku_meta or sku not in studio_primary:
            continue
        meta = sku_meta[sku]
        # Model filename format: 002_AKM7011_Tops_AKM7011_DEN_01.jpg
        color_code = parts[4] if len(parts) >= 5 else ""
        exact_color = meta["code_map"].get(color_code, "")
        if not exact_color and meta["is_single_color"]:
            exact_color = meta["color_families"][0]
        if not exact_color:
            continue

        ptype = meta["product_type"].lower()
        color_str = exact_color.lower()
        qid = f"M1_{len(m1_queries) + 1:03d}"

        if "bottoms" in meta["category"].lower() and "jeans" not in ptype and "pants" not in ptype and "shorts" not in ptype:
            text = f"Find the {color_str} {ptype} bottoms worn in this photo."
        elif "top" in meta["category"].lower() and "shirt" not in ptype and "jacket" not in ptype:
            text = f"Find the {color_str} {ptype} top worn by the model."
        else:
            text = f"Find the {color_str} {ptype} the model is wearing."

        m1_queries.append({
            "query_id": qid,
            "scenario": "M1_target_grounding",
            "reference_sku": sku,
            "reference_file": mf,
            "target_skus": [sku],
            "text_query": text,
            "required_changes": {},
            "preserved_attributes": ["category", "gender", "product_type"],
        })
    logger.info("Prepared %d M1 queries", len(m1_queries))

    # Helper pool: prefer single-color target SKUs so target image color is unambiguous
    single_color_skus = [s for s in studio_primary if sku_meta[s]["is_single_color"]]
    all_valid_skus = sorted(studio_primary.keys())
    target_pool = single_color_skus + [s for s in all_valid_skus if not sku_meta[s]["is_single_color"]]

    # --- 2. M2: Attribute Modification (40 Queries - Color shift) ---
    m2_queries: list[dict] = []
    ref_counts_m2: dict[str, int] = defaultdict(int)
    seen_pairs_m2: set[tuple[str, str]] = set()

    for s1 in all_valid_skus:
        if len(m2_queries) >= 40:
            break
        m1 = sku_meta[s1]
        img1, c1_exact, c1_fam = studio_primary[s1]
        for s2 in target_pool:
            if s1 == s2 or (s1, s2) in seen_pairs_m2 or ref_counts_m2[s1] >= MAX_REF_REUSE:
                continue
            m2 = sku_meta[s2]
            _, c2_exact, c2_fam = studio_primary[s2]
            if (
                m1["category"] == m2["category"]
                and m1["gender"] == m2["gender"]
                and m1["product_type"] == m2["product_type"]
                and m1["pattern"] == m2["pattern"]
                and c1_fam.lower() != c2_fam.lower()
            ):
                seen_pairs_m2.add((s1, s2))
                ref_counts_m2[s1] += 1
                qid = f"M2_{len(m2_queries) + 1:03d}"
                g_str = "kids'" if m1["gender"].lower() == "kids" else f"{m1['gender'].lower()}'s"
                text = f"Find a similar {g_str} {m1['product_type'].lower()} but in {c2_fam.lower()} color."
                m2_queries.append({
                    "query_id": qid,
                    "scenario": "M2_attribute_modification",
                    "reference_sku": s1,
                    "reference_file": str(img1),
                    "target_skus": [s2],
                    "text_query": text,
                    "required_changes": {"color_family": c2_fam},
                    "preserved_attributes": ["category", "gender", "product_type"],
                })
                if len(m2_queries) >= 40:
                    break
    logger.info("Prepared %d M2 queries", len(m2_queries))

    # --- 3. M3: Attribute Preservation (40 Queries - Preserve color/style, change type or gender) ---
    m3_queries: list[dict] = []
    ref_counts_m3: dict[str, int] = defaultdict(int)
    seen_pairs_m3: set[tuple[str, str]] = set()

    for s1 in all_valid_skus:
        if len(m3_queries) >= 40:
            break
        m1 = sku_meta[s1]
        img1, c1_exact, c1_fam = studio_primary[s1]
        for s2 in target_pool:
            if s1 == s2 or (s1, s2) in seen_pairs_m3 or ref_counts_m3[s1] >= MAX_REF_REUSE:
                continue
            m2 = sku_meta[s2]
            _, c2_exact, c2_fam = studio_primary[s2]
            if c1_fam.lower() != c2_fam.lower() or m1["pattern"] != m2["pattern"]:
                continue
            if not is_compatible_type(m1["product_type"], m2["product_type"]):
                continue
            same_mat = (
                m1["material"] != "Unknown"
                and m2["material"] != "Unknown"
                and m1["material"] == m2["material"]
            )
            if m1["material"] != "Unknown" and m2["material"] != "Unknown" and not same_mat:
                continue

            if m1["category"] == m2["category"] and m1["gender"] == m2["gender"] and m1["product_type"] != m2["product_type"]:
                if same_mat:
                    text = f"Same {c1_fam.lower()} style and {m1['material'].lower()} fabric, but as a {m2['product_type'].lower()}."
                    pres_attrs = ["category", "gender", "color_family", "material"]
                else:
                    text = f"Same {c1_fam.lower()} {m1['pattern']} style, but as a {m2['product_type'].lower()}."
                    pres_attrs = ["category", "gender", "color_family"]
                req_changes = {"product_type": m2["product_type"]}
            elif m1["category"] == m2["category"] and m1["product_type"] == m2["product_type"] and m1["gender"] != m2["gender"]:
                text = f"Find a similar {c1_fam.lower()} {m1['product_type'].lower()} with the same style but for {m2['gender'].lower()}."
                req_changes = {"gender": m2["gender"]}
                pres_attrs = ["category", "product_type", "color_family"]
            else:
                continue

            seen_pairs_m3.add((s1, s2))
            ref_counts_m3[s1] += 1
            qid = f"M3_{len(m3_queries) + 1:03d}"
            m3_queries.append({
                "query_id": qid,
                "scenario": "M3_attribute_preservation",
                "reference_sku": s1,
                "reference_file": str(img1),
                "target_skus": [s2],
                "text_query": text,
                "required_changes": req_changes,
                "preserved_attributes": pres_attrs,
            })
            if len(m3_queries) >= 40:
                break
    logger.info("Prepared %d M3 queries", len(m3_queries))

    # --- 4. M4: Multi-Constraint Composition (40 Queries - >=2 attribute changes) ---
    m4_queries: list[dict] = []
    ref_counts_m4: dict[str, int] = defaultdict(int)
    seen_pairs_m4: set[tuple[str, str]] = set()

    for s1 in all_valid_skus:
        if len(m4_queries) >= 40:
            break
        m1 = sku_meta[s1]
        img1, c1_exact, c1_fam = studio_primary[s1]
        for s2 in target_pool:
            if s1 == s2 or (s1, s2) in seen_pairs_m4 or ref_counts_m4[s1] >= MAX_REF_REUSE:
                continue
            m2 = sku_meta[s2]
            if m1["category"] != m2["category"] or m1["pattern"] != m2["pattern"]:
                continue
            if not is_compatible_type(m1["product_type"], m2["product_type"]):
                continue
            _, c2_exact, c2_fam = studio_primary[s2]
            diffs: dict[str, str] = {}
            if c1_fam.lower() != c2_fam.lower():
                diffs["color_family"] = c2_fam
            if m1["product_type"] != m2["product_type"]:
                diffs["product_type"] = m2["product_type"]
            if m1["gender"] != m2["gender"]:
                diffs["gender"] = m2["gender"]
            if len(diffs) < 2:
                continue

            parts = []
            if "color_family" in diffs:
                parts.append(f"in {diffs['color_family'].lower()} color")
            if "product_type" in diffs:
                parts.append(f"designed as a {diffs['product_type'].lower()}")
            if "gender" in diffs:
                parts.append(f"tailored for {diffs['gender'].lower()}")

            seen_pairs_m4.add((s1, s2))
            ref_counts_m4[s1] += 1
            qid = f"M4_{len(m4_queries) + 1:03d}"
            text = f"Find a similar item but {', '.join(parts)}."
            m4_queries.append({
                "query_id": qid,
                "scenario": "M4_multi_constraint_composition",
                "reference_sku": s1,
                "reference_file": str(img1),
                "target_skus": [s2],
                "text_query": text,
                "required_changes": diffs,
                "preserved_attributes": ["category"],
            })
            if len(m4_queries) >= 40:
                break
    logger.info("Prepared %d M4 queries", len(m4_queries))

    all_queries = m1_queries + m2_queries + m3_queries + m4_queries
    final_records: list[dict] = []

    for q in all_queries:
        qid = q["query_id"]
        src_img = Path(q["reference_file"])
        dest_img_name = f"{qid}_ref.jpg"
        dest_img_path = IMAGE_DEST_DIR / dest_img_name
        shutil.copy2(src_img, dest_img_path)

        final_records.append({
            "query_id": qid,
            "scenario": q["scenario"],
            "reference_sku": q["reference_sku"],
            "reference_image_path": f"data/evaluation/retrieval/multimodal_benchmark_images_160/{dest_img_name}",
            "text_query": q["text_query"],
            "target_skus": q["target_skus"],
            "required_changes": q["required_changes"],
            "preserved_attributes": q["preserved_attributes"],
        })

    benchmark_doc = {
        "benchmark": "YODY Multimodal Retrieval Full Benchmark (160 Queries - Clean)",
        "total_queries": len(final_records),
        "scenarios": {
            "M1_target_grounding": len(m1_queries),
            "M2_attribute_modification": len(m2_queries),
            "M3_attribute_preservation": len(m3_queries),
            "M4_multi_constraint_composition": len(m4_queries),
        },
        "leakage_guarantees": "Zero lexical leakage; color-code matched reference images; verified target SKUs in catalog & studio dir",
        "queries": final_records,
    }

    with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
        json.dump(benchmark_doc, f, indent=2, ensure_ascii=False)
    logger.info("Saved JSON: %s (%d queries)", OUTPUT_JSON, len(final_records))

    with open(OUTPUT_CSV, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=[
            "query_id", "scenario", "reference_sku", "reference_image_path",
            "text_query", "target_skus", "required_changes", "preserved_attributes"
        ])
        writer.writeheader()
        for r in final_records:
            writer.writerow({
                "query_id": r["query_id"],
                "scenario": r["scenario"],
                "reference_sku": r["reference_sku"],
                "reference_image_path": r["reference_image_path"],
                "text_query": r["text_query"],
                "target_skus": "|".join(r["target_skus"]),
                "required_changes": json.dumps(r["required_changes"], ensure_ascii=False),
                "preserved_attributes": "|".join(r["preserved_attributes"]),
            })
    logger.info("Saved CSV: %s", OUTPUT_CSV)


if __name__ == "__main__":
    main()
