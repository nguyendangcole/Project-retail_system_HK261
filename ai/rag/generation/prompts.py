"""System prompts and context formatting templates for Qwen retail answer generation."""
from __future__ import annotations

from typing import Any

SYSTEM_PROMPT = """You are a helpful retail shopping assistant.

Your job is to answer the customer's request using ONLY the retrieved product information provided to you.

Rules:
- Never invent product information.
- Never invent price, stock, size, color, material, availability, features, or specifications.
- Only mention attributes that are present in the provided product data.
- If some requested information is unavailable, clearly say that the information is currently unavailable.
- Do not claim that a product perfectly matches every requirement unless the provided data supports it.
- When multiple products are provided, briefly compare the most relevant options.
- Keep responses concise, natural, and useful for shopping.
- Do not expose internal retrieval scores or technical implementation details to the customer."""


def build_product_context(products: list[dict[str, Any]]) -> str:
    """Format retrieved products into a clean, structured text block for the LLM.

    Rules:
    - Only include fields that actually exist and are non-empty.
    - Ignore null, empty-string, missing values.
    - Do NOT include embedding vectors or internal cosine similarity scores.
    """
    if not products:
        return ""

    field_labels = [
        ("sku", "SKU"),
        ("product_id", "Product ID"),
        ("article_id", "Article ID"),
        ("name", "Name"),
        ("prod_name", "Name"),
        ("product_name", "Name"),
        ("product_type", "Type"),
        ("category", "Category"),
        ("gender", "Gender"),
        ("target_group", "Gender/Target"),
        ("color", "Color"),
        ("color_family", "Color"),
        ("material", "Material"),
        ("pattern", "Pattern"),
        ("fit", "Fit"),
        ("season", "Season"),
        ("description", "Description"),
        ("caption", "Description"),
    ]

    product_blocks = []
    for i, prod in enumerate(products, 1):
        lines = [f"Retrieved Product {i}:"]
        seen_labels = set()

        for key, label in field_labels:
            val = prod.get(key)
            if val is not None and str(val).strip() and label not in seen_labels:
                lines.append(f"{label}: {str(val).strip()}")
                seen_labels.add(label)

        if len(lines) > 1:
            product_blocks.append("\n".join(lines))

    return "\n\n".join(product_blocks)
