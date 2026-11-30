"""Grounded answer logic shared by every LLM backend (transformers, Ollama).

Kept free of torch / transformers so a backend that only talks HTTP does not import them.
"""
from __future__ import annotations

import logging
import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from .prompts import (
    build_answer_messages,
    build_knowledge_context,
    build_knowledge_qa_messages,
    no_result_answer,
    template_answer,
    template_knowledge_answer,
)

logger = logging.getLogger("retail_system.ai.rag.generation")

_CITATION_RE = re.compile(r"\[\d+\]")
_CITATION_ID_RE = re.compile(r"\[(\d+)\]")
_NUMBER_RE = re.compile(r"(?<!\w)\d+(?:[.,]\d+)?(?!\w)")
THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL)
_REFUSAL_RE = re.compile(
    r"\b(unavailable|not available|not in (?:the )?(?:policy |provided )?(?:data|handbook)|"
    r"could(?:n't| not) find|unable to find|cannot determine|no information|"
    r"không có thông tin|chưa có thông tin|không tìm thấy)\b",
    re.IGNORECASE,
)


def has_words(text: str) -> bool:
    """True when something other than citations, punctuation and spaces is left."""
    return any(ch.isalpha() for ch in _CITATION_RE.sub("", text or ""))


def grounded_answer(
    complete: Callable[[list[dict[str, str]]], str],
    query: str,
    products: list[dict[str, Any]],
    knowledge: list[dict[str, Any]] | None = None,
) -> str:
    """Ask the LLM for an answer grounded on `products` / `knowledge`, with fallbacks."""
    if not products and not knowledge:
        return no_result_answer(query)
    messages = build_answer_messages(query, products, knowledge)
    answer = complete(messages)
    if not has_words(answer):
        # Small models sometimes return only a citation ("[1]") or nothing at all.
        logger.warning("LLM answer has no text (%r); using the template answer.", answer)
        return template_answer(query, products, knowledge)
    if knowledge:
        citations = [
            {"citation_id": index, "content": item.get("content", "")}
            for index, item in enumerate(knowledge, start=1)
        ]
        # Product facts and policy facts can coexist in /chat. Citation IDs are
        # mandatory for policy context, but numeric validation applies only to the
        # policy-only path because catalog prices are not policy evidence.
        if validate_knowledge_answer(answer, citations, validate_numbers=False).valid:
            return answer
        retry = complete(messages)
        if validate_knowledge_answer(retry, citations, validate_numbers=False).valid:
            return retry
        logger.warning("Mixed answer failed citation validation; using cited policy fallback")
        return template_knowledge_answer(query, build_knowledge_context(knowledge), citations)
    return answer


def cited_knowledge_answer(
    complete: Callable[[list[dict[str, str]]], str],
    query: str,
    context_text: str,
    citations: list[Any] | None,
) -> str:
    """Refuse without evidence; otherwise validate the generated answer and citations."""
    if not context_text.strip() or not citations:
        logger.info("Knowledge refusal gate: no citable evidence was retrieved")
        return template_knowledge_answer(query, context_text, citations)

    answer = complete(build_knowledge_qa_messages(query, context_text, require_citations=True))
    if validate_knowledge_answer(answer, citations).valid:
        return answer
    retry = complete(build_knowledge_qa_messages(query, context_text, require_citations=True))
    if validate_knowledge_answer(retry, citations).valid:
        return retry
    logger.warning("Knowledge answer failed citation/evidence validation; using grounded fallback")
    return template_knowledge_answer(query, context_text, citations)


@dataclass(frozen=True)
class AnswerValidation:
    """Deterministic validation result for a knowledge-grounded LLM response."""

    valid: bool
    reason: str


def validate_knowledge_answer(
    answer: str,
    citations: list[Any] | None,
    *,
    validate_numbers: bool = True,
) -> AnswerValidation:
    """Validate citation IDs and numeric claims against exactly the cited evidence.

    This is source-agnostic: it uses no handbook section, membership tier, or
    business-policy threshold. A refusal is valid only via the no-evidence gate.
    """
    text = (answer or "").strip()
    if not has_words(text):
        return AnswerValidation(False, "empty_answer")
    if _REFUSAL_RE.search(text):
        return AnswerValidation(False, "refusal_despite_evidence")

    allowed = {
        _citation_id(citation)
        for citation in (citations or [])
    }
    used = {int(value) for value in _CITATION_ID_RE.findall(text)}
    if not used:
        return AnswerValidation(False, "missing_citation")
    if not allowed or not used.issubset(allowed):
        return AnswerValidation(False, "invalid_citation")

    if validate_numbers:
        cited_text = "\n".join(
            _citation_content(citation)
            for citation in (citations or [])
            if _citation_id(citation) in used
        ).casefold()
        answer_without_tags = _CITATION_RE.sub("", text)
        unsupported_numbers = set(_NUMBER_RE.findall(answer_without_tags)) - set(
            _NUMBER_RE.findall(cited_text)
        )
        if unsupported_numbers:
            return AnswerValidation(False, "unsupported_numeric_claim")
    return AnswerValidation(True, "grounded")


def _citation_id(citation: Any) -> int:
    return int(
        getattr(citation, "citation_id", citation.get("citation_id", 0) if isinstance(citation, dict) else 0)
    )


def _citation_content(citation: Any) -> str:
    if isinstance(citation, dict):
        return str(citation.get("merged_content") or citation.get("content") or "")
    return str(getattr(citation, "merged_content", None) or getattr(citation, "content", "") or "")
