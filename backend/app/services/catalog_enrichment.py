"""Live catalog enrichment from Supabase (price, availability, and in-stock sizes)."""
from __future__ import annotations

import logging
import re
from typing import Any

import httpx

from ..core.config import Settings
from ..schemas.search import ProductResult

logger = logging.getLogger(__name__)

_SIZE_VALUE_RE = re.compile(r"^(?:xxs|xs|s|m|l|xl|xxl|xxxl|\d{2})$", re.IGNORECASE)
_PRICE_CEILING_RE = re.compile(
    r"(?:under|below|less\s+than|max(?:imum)?|up\s+to|<|dưới|tối\s*đa|không\s*quá)\s*"
    r"([\d.,]+)\s*(k|m|million|tr|trieu|triệu|vnd|₫|d|đ|dong|đồng)?\b",
    re.IGNORECASE,
)


def extract_price_ceiling_vnd(query: str) -> int | None:
    """Parse a price ceiling such as 'under 500k' or 'dưới 1.5tr' into VND."""
    match = _PRICE_CEILING_RE.search(query or "")
    if not match:
        return None
    raw_num = re.sub(r"[.,](?=\d{3}\b)", "", match.group(1)).replace(",", ".")
    try:
        value = float(raw_num)
    except ValueError:
        return None
    if value <= 0:
        return None
    unit = (match.group(2) or "").lower()
    if unit == "k":
        value *= 1_000
    elif unit in {"m", "million", "tr", "trieu", "triệu"}:
        value *= 1_000_000
    elif value < 10_000:
        value *= 1_000
    return int(round(value))


def _format_vnd(amount: int) -> str:
    return f"{amount:,}₫"


def _is_variant_available(row: dict[str, Any]) -> bool:
    if row.get("inventory_management") is None:
        return True
    if row.get("inventory_policy") == "continue":
        return True
    return int(row.get("inventory_quantity") or 0) > 0


def _size_from_variant(row: dict[str, Any]) -> str | None:
    product_meta = row.get("products") or {}
    options = product_meta.get("options") if isinstance(product_meta, dict) else None
    if isinstance(options, list):
        for idx, name in enumerate(options[:3], start=1):
            if any(k in str(name).lower() for k in ("size", "kích", "cỡ")):
                val = str(row.get(f"option{idx}") or "").strip()
                if val:
                    return val.upper()
    for key in ("option2", "option1", "option3"):
        val = str(row.get(key) or "").strip()
        if val and _SIZE_VALUE_RE.match(val):
            return val.upper()
    return None


def enrich_products_with_supabase(
    products: list[ProductResult],
    settings: Settings,
) -> dict[str, dict[str, Any]]:
    """Fetch live price, availability, and in-stock sizes from Supabase for retrieved SKUs."""
    base_url = (settings.supabase_url or "").strip().rstrip("/")
    service_key = (settings.supabase_service_role_key or "").strip()
    if not base_url or not service_key or not products:
        return {}

    skus = [p.product_id.strip().upper() for p in products if p.product_id and p.product_id.strip()]
    if not skus:
        return {}

    # Match both exact SKU and variant SKUs like MAPO25A371-S.
    or_clauses = ",".join(f"sku.eq.{s},sku.like.{s}-*" for s in skus)
    url = f"{base_url}/rest/v1/variants"
    params = {
        "select": "sku,price,compare_at_price,inventory_quantity,inventory_management,inventory_policy,option1,option2,option3,products(published,options)",
        "or": f"({or_clauses})",
    }
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
    }

    try:
        resp = httpx.get(url, params=params, headers=headers, timeout=5.0)
        resp.raise_for_status()
        rows = resp.json()
    except Exception as exc:
        logger.warning("Supabase catalog enrichment failed (continuing without live prices): %s", exc)
        return {}

    if not isinstance(rows, list):
        return {}

    grouped: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        raw_sku = str(row.get("sku") or "").strip().upper()
        if not raw_sku:
            continue
        base_sku = raw_sku.split("-", 1)[0]
        grouped.setdefault(base_sku, []).append(row)

    enriched: dict[str, dict[str, Any]] = {}
    for base_sku, variant_rows in grouped.items():
        published_rows = [
            r for r in variant_rows
            if not isinstance(r.get("products"), dict) or r["products"].get("published", True)
        ]
        if not published_rows:
            enriched[base_sku] = {"availability": "Unavailable"}
            continue

        prices = [int(r.get("price") or 0) for r in published_rows if int(r.get("price") or 0) > 0]
        avail_rows = [r for r in published_rows if _is_variant_available(r)]
        sizes: list[str] = []
        for r in avail_rows:
            s = _size_from_variant(r)
            if s and s not in sizes:
                sizes.append(s)

        price_str: str | None = None
        min_price_vnd: int | None = None
        if prices:
            low, high = min(prices), max(prices)
            min_price_vnd = low
            price_str = _format_vnd(low) if low == high else f"{_format_vnd(low)} - {_format_vnd(high)}"

        enriched[base_sku] = {
            "price": price_str,
            "min_price_vnd": min_price_vnd,
            "availability": "In stock" if avail_rows else "Out of stock",
            "available_sizes": ", ".join(sizes) if sizes else None,
        }

    return enriched

