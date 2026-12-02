"""Grounded answer logic shared by every LLM backend (transformers, Ollama).

Kept free of torch / transformers so a backend that only talks HTTP does not import them.
"""
from __future__ import annotations

import logging
import re
from collections.abc import Callable, Iterable, Iterator
from typing import Any

from .prompts import build_answer_messages, no_result_answer, template_answer

logger = logging.getLogger("retail_system.ai.rag.generation")

_CITATION_RE = re.compile(r"\[\d+\]")
THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL)

# A sentence ends at . ! ? … before a space or the end of the text, or a line ends.
_END_RE = re.compile(r"[.!?…](?=\s|$)|\n")
# The line so far is only a number: "3." starts a numbered list item, it ends nothing.
_LIST_NUMBER_RE = re.compile(r"\s*\d{1,2}")


def has_words(text: str) -> bool:
    """True when something other than citations, punctuation and spaces is left."""
    return any(ch.isalpha() for ch in _CITATION_RE.sub("", text or ""))


def _sentence_ends(text: str) -> Iterator[int]:
    """Offsets just after each finished sentence or line in `text`."""
    for match in _END_RE.finditer(text):
        if match.group() != "\n":
            line = text[text.rfind("\n", 0, match.start()) + 1 : match.start()]
            if _LIST_NUMBER_RE.fullmatch(line):
                continue
        yield match.end()


def finished_part(text: str) -> str:
    """What to keep of an answer the token limit cut off: up to its last finished sentence.

    With no finished sentence at all, the text is kept with an ellipsis rather than dropped.
    """
    end = max(_sentence_ends(text), default=0)
    if end:
        return text[:end].rstrip()
    return f"{text.rstrip()}…" if text.strip() else ""


def stream_finished_sentences(chunks: Iterable[tuple[str, str | None]]) -> Iterator[str]:
    """Stream an answer sentence by sentence, dropping the tail the token limit cut off.

    `chunks` are (text, done_reason) pairs as the LLM streams them; done_reason is "length"
    on the last chunk when the model ran out of tokens. Text is held back only until its
    sentence or line ends, so the shopper never sees a reply stop mid-word.
    """
    pending = ""
    sent = False
    for text, done_reason in chunks:
        pending += text
        if done_reason == "length":
            if not sent or any(True for _ in _sentence_ends(pending)):
                tail = finished_part(pending)
                if tail:
                    yield tail
            logger.info("LLM answer hit its token limit; kept the finished sentences.")
            return
        end = max(_sentence_ends(pending), default=0)
        if end:
            yield pending[:end]
            pending, sent = pending[end:], True
    if pending:
        yield pending


def grounded_answer(
    complete: Callable[[list[dict[str, str]]], str],
    query: str,
    products: list[dict[str, Any]],
    knowledge: list[dict[str, Any]] | None = None,
) -> str:
    """Ask the LLM for an answer grounded on `products` / `knowledge`, with fallbacks."""
    if not products and not knowledge:
        return no_result_answer(query)
    answer = complete(build_answer_messages(query, products, knowledge))
    if not has_words(answer):
        # Small models sometimes return only a citation ("[1]") or nothing at all.
        logger.warning("LLM answer has no text (%r); using the template answer.", answer)
        return template_answer(query, products, knowledge)
    return answer
