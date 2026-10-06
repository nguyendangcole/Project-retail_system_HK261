"""System prompts and context formatting templates for Qwen retail answer generation."""
from __future__ import annotations

import re
from typing import Any

from ai.rag.retrieval.sparse_retriever import fold_accents, has_diacritics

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


KNOWLEDGE_SYSTEM_PROMPT_VI = (
    "Bạn là trợ lý tư vấn khách hàng của MODA Store. "
    "Nhiệm vụ của bạn là trả lời câu hỏi của khách hàng bằng tiếng Việt một cách trực tiếp, ngắn gọn và chính xác chỉ dựa vào tài liệu chính sách được cung cấp. "
    "Ghi số trích dẫn [1], [2]... sau mỗi câu thông tin. "
    "Nếu tài liệu không có thông tin, hãy nói rõ sổ tay chính sách chưa có thông tin này. "
    "Tuyệt đối không lặp lại câu hỏi hay chép lại tài liệu."
)

KNOWLEDGE_SYSTEM_PROMPT_EN = (
    "You are MODA Store's customer service assistant. "
    "Answer customer questions accurately, directly and concisely in English using ONLY the provided store policy excerpts. "
    "Cite source numbers [1], [2]... immediately after each factual sentence. "
    "If the excerpts do not contain the answer, politely state that this information is not in the policy handbook."
)

KNOWLEDGE_SYSTEM_PROMPT = KNOWLEDGE_SYSTEM_PROMPT_EN


# Common Vietnamese words (accent-free) for detecting unaccented Vietnamese input
_VIETNAMESE_WORDS = {
    "khong", "duoc", "minh", "toi", "ban", "nhieu", "bao", "gi", "nao", "cua", "voi",
    "nhe", "cho", "co", "la", "tim", "mua", "ao", "quan", "vay", "dam", "nam", "nu", "di",
    "hang", "giam", "gia", "doi", "tra", "phi", "ship", "chinh", "sach", "bao", "hanh",
}
_WORD_RE = re.compile(r"[a-z]+")


def is_vietnamese(text: str) -> bool:
    """Detect whether query is written in Vietnamese (with or without diacritics)."""
    if has_diacritics(text):
        return True
    words = _WORD_RE.findall(fold_accents(text).lower())
    return sum(word in _VIETNAMESE_WORDS for word in words) >= 2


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


def build_knowledge_qa_messages(query: str, context_text: str) -> list[dict[str, str]]:
    """Format system and user messages for Knowledge / Policy Question Answering (Task 3)."""
    vietnamese = is_vietnamese(query)

    if vietnamese:
        system_content = (
            "Bạn là trợ lý tư vấn của MODA Store. "
            "Hãy trả lời câu hỏi của khách hàng bằng tiếng Việt một cách trực tiếp, ngắn gọn và chính xác dựa trên tài liệu được cung cấp. "
            "Nếu tài liệu không có thông tin, hãy thông báo lịch sự rằng sổ tay chính sách chưa có thông tin này."
        )
        if context_text and context_text.strip():
            user_content = f"Tài liệu chính sách:\n{context_text.strip()}\n\nKhách hàng hỏi: {query}\nTrợ lý trả lời:"
        else:
            user_content = f"Khách hàng hỏi: {query}\n(Hiện không tìm thấy tài liệu chính sách liên quan)\nTrợ lý trả lời:"
    else:
        system_content = (
            "You are MODA Store's customer service assistant. "
            "Answer customer questions accurately, directly and concisely in English using ONLY the provided store policy excerpts. "
            "If the excerpts do not contain the answer, politely state that this information is not in the policy handbook."
        )
        if context_text and context_text.strip():
            user_content = f"Store Policy Excerpts:\n{context_text.strip()}\n\nCustomer Question: {query}\nAssistant:"
        else:
            user_content = f"Customer Question: {query}\n(No relevant policy excerpts found)\nAssistant:"

    return [
        {"role": "system", "content": system_content},
        {"role": "user", "content": user_content},
    ]


def template_knowledge_answer(
    query: str,
    context_text: str | None = None,
    citations: list[Any] | None = None,
) -> str:
    """Deterministic grounded response for mock mode and testing."""
    vietnamese = is_vietnamese(query)
    if not context_text or not context_text.strip() or not citations:
        if vietnamese:
            return "Rất tiếc, hiện tại không tìm thấy thông tin phù hợp trong sổ tay chính sách của cửa hàng."
        return "I could not find information regarding this in our store policy handbook."

    # First citation snippet summary
    first = citations[0]
    breadcrumb = getattr(first, "breadcrumb", "") or getattr(first, "section_title", "")
    content = getattr(first, "content", "") or getattr(first, "merged_content", "")

    # Take first sentence or first 120 chars
    first_sentence = content.split(".")[0].strip() if content else ""
    if not first_sentence:
        first_sentence = content[:120].strip()

    if vietnamese:
        bc_str = f" theo {breadcrumb}" if breadcrumb else ""
        return f"Dựa trên quy định của cửa hàng{bc_str}: {first_sentence} [1]."
    bc_str = f" according to {breadcrumb}" if breadcrumb else ""
    return f"Based on our store policy{bc_str}: {first_sentence} [1]."
