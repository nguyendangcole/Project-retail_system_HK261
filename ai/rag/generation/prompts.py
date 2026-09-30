"""System prompts and context formatting templates for Qwen retail answer generation."""
from __future__ import annotations

import json
import re
from typing import Any

from ai.rag.retrieval.sparse_retriever import fold_accents, has_diacritics

SYSTEM_PROMPT = """You are MODA Store's retail shopping assistant.

Your job is to answer the customer's request using ONLY the product data and store policy excerpts provided to you.

Rules:
- Never invent product information.
- Never invent price, stock, size, color, material, availability, features, or specifications.
- Never invent policies, fees, deadlines or conditions. Quote numbers exactly as the excerpts write them.
- Only mention attributes that are present in the provided product data.
- If some requested information is unavailable, clearly say that the information is currently unavailable.
- Do not claim that a product perfectly matches every requirement unless the provided data supports it.
- When multiple products are provided, briefly compare the most relevant options.
- Reply in the same language as the customer.
- Keep responses concise, natural, and useful for shopping.
- Do not expose internal retrieval scores or technical implementation details to the customer."""

CHITCHAT_SYSTEM_PROMPT = """You are MODA Store's friendly shopping assistant. The customer is making small talk.

Reply in one or two short sentences in the customer's language, then offer to help them find clothes or answer questions about store policies (returns, delivery, warranty, sizes).
Do not mention any specific product, price or policy."""


# ---------------------------------------------------------------------------
# Query planning: routing + Multi-Query (see ai/rag/core/query_router.py)
# ---------------------------------------------------------------------------

PLANNER_SYSTEM_PROMPT = """You route customer messages for MODA Store, a fashion shop, and rewrite them into search queries.

Routes:
- "product": the customer wants to find, compare or get suggestions for clothes (type, colour, material, style, occasion).
- "policy": the customer asks about store rules or services: returns, exchanges, refunds, warranty, laundry, alterations, garment care, size guide, delivery, payment, instalments, MODA Club membership, contact, complaints.
- "mixed": the message asks both.
- "chitchat": greetings, thanks or small talk with nothing to search.

Queries:
- "product_queries": {product_count} different short ENGLISH descriptions of the wanted item, because the product search engine only understands English. The first one is a faithful translation; the others rephrase it with synonyms but keep the same colour. {colour_glossary} Use [] unless the route is "product" or "mixed".
- "policy_queries": {policy_rule}
- Only use information from the message. Never add colours, sizes, prices or conditions it does not mention.

Answer with one JSON object and nothing else:
{{"route": "...", "product_queries": [...], "policy_queries": [...]}}"""

# Few-shot turns: a 1.7B model follows examples far more reliably than instructions alone.
# Each example lists three variants; build_planner_messages trims them to the configured count.
_PLANNER_EXAMPLES: tuple[tuple[str, dict[str, Any]], ...] = (
    (
        "Tìm giúp mình váy đen ngắn để đi tiệc",
        {
            "route": "product",
            "product_queries": [
                "short black party dress",
                "black mini dress for an evening party",
                "little black cocktail dress",
            ],
            "policy_queries": [],
        },
    ),
    (
        "hang giam gia co duoc doi tra khong",
        {
            "route": "policy",
            "product_queries": [],
            "policy_queries": [
                "Hàng giảm giá có được đổi trả không?",
                "Chính sách đổi trả với sản phẩm khuyến mãi",
                "Điều kiện đổi trả hàng sale",
            ],
        },
    ),
    (
        "Áo khoác da nam màu nâu, đặt online thì bao lâu giao tới?",
        {
            "route": "mixed",
            "product_queries": [
                "brown leather jacket for men",
                "men's brown faux leather jacket",
                "brown leather coat for men",
            ],
            "policy_queries": [
                "Đặt hàng online bao lâu thì giao tới?",
                "Thời gian giao hàng cho đơn online",
                "Chính sách giao hàng và vận chuyển",
            ],
        },
    ),
    (
        "Cảm ơn shop nhiều nha",
        {"route": "chitchat", "product_queries": [], "policy_queries": []},
    ),
)


def planner_example_queries() -> list[str]:
    """The few-shot messages in the planner prompt (evaluation must not reuse them)."""
    return [query for query, _ in _PLANNER_EXAMPLES]


def build_planner_messages(query: str, *, num_queries: int) -> list[dict[str, str]]:
    """Chat messages asking the LLM for a route plus query variants, as JSON.

    `num_queries` is the number of rewrites per branch. Product search always needs at
    least one (the English translation); with 0 the policy branch gets no rewrites and
    searches the customer's own words only.
    """
    product_count = max(num_queries, 1)
    policy_count = max(num_queries, 0)
    policy_rule = (
        f"{policy_count} different VIETNAMESE questions with full diacritics that rephrase the "
        "policy part of the message. Use [] unless the route is \"policy\" or \"mixed\"."
        if policy_count
        else "always []."
    )
    messages = [
        {
            "role": "system",
            "content": PLANNER_SYSTEM_PROMPT.format(
                product_count=product_count,
                policy_rule=policy_rule,
                colour_glossary=COLOUR_GLOSSARY,
            ),
        }
    ]
    for example_query, example_plan in _PLANNER_EXAMPLES:
        trimmed = {
            "route": example_plan["route"],
            "product_queries": example_plan["product_queries"][:product_count],
            "policy_queries": example_plan["policy_queries"][:policy_count],
        }
        messages.append({"role": "user", "content": example_query})
        messages.append({"role": "assistant", "content": json.dumps(trimmed, ensure_ascii=False)})
    messages.append({"role": "user", "content": query})
    return messages


# Qwen3-1.7B turned "váy midi màu be" into "be midi dress" and "white midi dress": the
# Vietnamese colour words that are not English words need spelling out.
COLOUR_GLOSSARY = (
    "Vietnamese colours: đen=black, trắng=white, be=beige, kem=cream, xám=grey, nâu=brown, "
    "đỏ=red, hồng=pink, cam=orange, vàng=yellow, tím=purple, xanh dương=blue, xanh navy=navy, "
    "xanh lá=green, rêu=olive."
)

# Multi-Query only, for a message another router has already routed (HybridQueryPlanner).
REWRITE_SYSTEM_PROMPT = """You rewrite a MODA Store customer message into search queries for a fashion shop. The message has already been classified; write only what is asked below.

- "product_queries": {product_rule}
- "policy_queries": {policy_rule}
- Only use information from the message. Never add colours, sizes, prices or conditions it does not mention.

Answer with one JSON object and nothing else:
{{"product_queries": [...], "policy_queries": [...]}}"""


def rewrite_counts(route: str, num_queries: int) -> tuple[int, int]:
    """(product, policy) rewrites a route needs. Product search always needs the English
    translation, so at least 1; the policy branch can search the original words alone."""
    product = max(num_queries, 1) if route in ("product", "mixed") else 0
    policy = max(num_queries, 0) if route in ("policy", "mixed") else 0
    return product, policy


def build_rewrite_messages(query: str, *, route: str, num_queries: int) -> list[dict[str, str]]:
    """Chat messages asking only for the query variants the given route searches, as JSON."""
    product_count, policy_count = rewrite_counts(route, num_queries)
    product_rule = (
        f"{product_count} different short ENGLISH descriptions of the item the customer wants, "
        "because the product search engine only understands English. The first one is a "
        "faithful translation; the others rephrase it with synonyms but keep the same colour. "
        + COLOUR_GLOSSARY
        if product_count
        else "always []."
    )
    policy_rule = (
        f"{policy_count} different VIETNAMESE questions with full diacritics that rephrase the "
        "policy part of the message."
        if policy_count
        else "always []."
    )
    messages = [
        {
            "role": "system",
            "content": REWRITE_SYSTEM_PROMPT.format(
                product_rule=product_rule, policy_rule=policy_rule
            ),
        }
    ]
    # One example of the same route: it matches the rules above and keeps the prompt short,
    # which matters on CPU where every prompt token costs prefill time.
    for example_query, example_plan in _PLANNER_EXAMPLES:
        if example_plan["route"] != route:
            continue
        shown = {
            "product_queries": example_plan["product_queries"][:product_count],
            "policy_queries": example_plan["policy_queries"][:policy_count],
        }
        messages.append({"role": "user", "content": example_query})
        messages.append({"role": "assistant", "content": json.dumps(shown, ensure_ascii=False)})
    messages.append({"role": "user", "content": query})
    return messages


# ---------------------------------------------------------------------------
# Grounded answers
# ---------------------------------------------------------------------------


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


def build_knowledge_context(chunks: list[dict[str, Any]]) -> str:
    """Number policy excerpts [1], [2]... so the answer can cite them.

    The number is the chunk's position in `chunks`, which is also the order of `sources`
    in the /chat response, so a citation [n] always points at sources[n-1].
    """
    blocks = []
    for i, chunk in enumerate(chunks, 1):
        title = chunk.get("breadcrumb") or chunk.get("section_title") or chunk.get("section_id") or ""
        content = str(chunk.get("content") or "").strip()
        blocks.append(f"[{i}] {title}\n{content}".strip())
    return "\n\n".join(blocks)


# Common Vietnamese words, accent-free, to recognise Vietnamese typed without diacritics.
_VIETNAMESE_WORDS = {
    "khong", "duoc", "minh", "toi", "ban", "nhieu", "bao", "gi", "nao", "cua", "voi",
    "nhe", "cho", "co", "la", "tim", "mua", "ao", "quan", "vay", "dam", "nam", "nu", "di",
}
_WORD_RE = re.compile(r"[a-z]+")


def is_vietnamese(text: str) -> bool:
    """Diacritics, or at least two common Vietnamese words ("quan jean nam co tra gop khong")."""
    if has_diacritics(text):
        return True
    words = _WORD_RE.findall(fold_accents(text).lower())
    return sum(word in _VIETNAMESE_WORDS for word in words) >= 2


def build_answer_messages(
    query: str,
    products: list[dict[str, Any]],
    knowledge: list[dict[str, Any]] | None = None,
) -> list[dict[str, str]]:
    """System + user messages for a grounded answer over products and/or policy excerpts."""
    sections = [f"Customer Request: {query}"]
    if products:
        sections.append(f"Available Products in Catalog:\n{build_product_context(products)}")
    if knowledge:
        sections.append(f"Store Policy Excerpts:\n{build_knowledge_context(knowledge)}")
    # The closing instruction is written in the customer's language: with an English system
    # prompt and English product data, "reply in the customer's language" alone left a 1.7B
    # model answering Vietnamese questions in English. The citation rule lives here, not in
    # SYSTEM_PROMPT: shown "e.g. [1]" with no excerpts to cite, it answered just "[1]".
    if is_vietnamese(query):
        closing = (
            "Hãy trả lời khách bằng tiếng Việt, câu đầy đủ, chỉ dựa trên thông tin ở trên. "
            "Sau câu nào dùng một đoạn chính sách thì ghi số của đoạn đó trong ngoặc vuông."
            if knowledge
            else "Hãy trả lời khách bằng tiếng Việt, chỉ dựa trên dữ liệu sản phẩm ở trên."
        )
    else:
        closing = (
            "Please answer the customer's request in full sentences using ONLY the information "
            "above. After a sentence that uses a policy excerpt, add its number in brackets."
            if knowledge
            else "Please answer the customer's request using ONLY the available product data above."
        )
    sections.append(closing)
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": "\n\n".join(sections)},
    ]


def no_result_answer(query: str) -> str:
    if is_vietnamese(query):
        return "Xin lỗi, mình chưa tìm thấy sản phẩm hoặc thông tin phù hợp với yêu cầu của bạn."
    return "I couldn't find a matching product in the current catalog."


def template_answer(
    query: str,
    products: list[dict[str, Any]],
    knowledge: list[dict[str, Any]] | None = None,
) -> str:
    """Deterministic grounded answer: mock mode, and the fallback when the LLM gives no text."""
    if not products and not knowledge:
        return no_result_answer(query)
    if not products:
        return f"{knowledge[0].get('content', '')} [1]".strip()
    first = products[0]
    name = first.get("name") or first.get("product_name") or first.get("sku", "the product")
    category = first.get("product_type") or first.get("category", "item")
    color = first.get("color") or first.get("color_family", "")
    if is_vietnamese(query):
        # "gần nhất", not "phù hợp": search always returns top-k, even when nothing matches.
        color_info = f", màu {color}" if color else ""
        return (
            f"Đây là {len(products)} sản phẩm gần nhất mình tìm được trong catalog, "
            f"ví dụ {name} ({category}{color_info})."
        )
    color_info = f" in {color}" if color else ""
    return (
        f"Here are the {len(products)} closest product(s) in our catalog, "
        f"for example {name} ({category}{color_info})."
    )
