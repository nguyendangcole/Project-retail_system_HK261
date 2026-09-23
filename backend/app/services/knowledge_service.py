"""Knowledge retrieval service (AI-20).

Flow: question -> multilingual text encoder (AI-17) -> Qdrant `knowledge_chunks`
(AI-18) -> Top-K chunks with their section breadcrumb.

Like `embedding_service.py` on the product side, the encoder is loaded lazily from a
dotted path so the API starts (and answers a clear 503) even when the model weights are
not on the machine.
"""
from __future__ import annotations

import importlib
import logging
from collections.abc import Sequence

from database.vector.knowledge_repository import (
    KnowledgeFilter,
    KnowledgeHit,
    KnowledgeVectorRepository,
)

from ..core.config import Settings, get_settings
from ..core.exceptions import CollectionNotReadyError, ServiceUnavailableError
from ..schemas.knowledge import KnowledgeChunkResult, KnowledgeSearchResponse

logger = logging.getLogger(__name__)


class UnavailableTextEmbedder:
    """Fallback that turns a missing text encoder into a clean 503."""

    def __init__(self, reason: str) -> None:
        self.reason = reason

    @property
    def dimension(self) -> int:
        return get_settings().knowledge_embedding_dimension

    def _fail(self) -> None:
        raise ServiceUnavailableError(
            "Knowledge embedding model is not available",
            details={"reason": self.reason, "setting": "KNOWLEDGE_EMBEDDING_IMPL"},
        )

    def encode_query(self, text: str) -> list[float]:  # noqa: ARG002
        self._fail()
        return []

    def encode_passages(self, texts: Sequence[str]) -> list[list[float]]:  # noqa: ARG002
        self._fail()
        return []


def build_knowledge_embedder(settings: Settings | None = None):
    """Instantiate the configured knowledge text embedder, or the unavailable fallback."""
    settings = settings or get_settings()

    if settings.knowledge_embedding_mock_mode:
        from ai.rag.embeddings.text_embedder import HashingTextEmbedder

        logger.warning("KNOWLEDGE_EMBEDDING_MOCK_MODE=true - retrieval quality is lexical only.")
        return HashingTextEmbedder(settings=settings)

    dotted = settings.knowledge_embedding_impl
    if not dotted:
        return UnavailableTextEmbedder("KNOWLEDGE_EMBEDDING_IMPL is empty")

    module_path, _, class_name = dotted.partition(":")
    if not module_path or not class_name:
        return UnavailableTextEmbedder(f"Expected 'module.path:ClassName', got {dotted!r}")

    try:
        module = importlib.import_module(module_path)
        cls = getattr(module, class_name)
        embedder = cls(settings=settings)
    except Exception as exc:  # ImportError, missing weights, no network...
        logger.warning("Knowledge embedder %s not loaded: %s", dotted, exc)
        return UnavailableTextEmbedder(f"{dotted}: {exc}")

    logger.info("Knowledge embedder loaded: %s", dotted)
    return embedder


def hit_to_result(hit: KnowledgeHit) -> KnowledgeChunkResult:
    payload = hit.payload
    heading_path = payload.get("heading_path") or []
    if isinstance(heading_path, str):
        heading_path = [heading_path]
    return KnowledgeChunkResult(
        chunk_id=str(payload.get("chunk_id", hit.point_id)),
        doc_id=str(payload.get("doc_id", "")),
        doc_title=str(payload.get("doc_title", "")),
        source=str(payload.get("source", "")),
        section_id=str(payload.get("section_id", "")),
        section_title=str(payload.get("section_title", "")),
        breadcrumb=" > ".join(str(part) for part in heading_path if part),
        content_type=str(payload.get("content_type", "text")),
        content=str(payload.get("content", "")),
        score=round(hit.score, 4),
        char_count=int(payload.get("char_count", 0) or 0),
    )


class KnowledgeSearchService:
    """Embeds the question and returns the Top-K knowledge chunks."""

    def __init__(
        self,
        repository: KnowledgeVectorRepository,
        embedder,
        settings: Settings | None = None,
    ) -> None:
        self._repo = repository
        self._embedder = embedder
        self._settings = settings or get_settings()

    def search(
        self,
        query: str,
        *,
        top_k: int | None = None,
        doc_id: str | None = None,
        doc_type: str | None = None,
        section_id: str | None = None,
        content_types: Sequence[str] = (),
        score_threshold: float | None = None,
    ) -> KnowledgeSearchResponse:
        settings = self._settings
        top_k = top_k or settings.knowledge_search_default_top_k
        top_k = min(top_k, settings.knowledge_search_max_top_k)

        vector = self._embedder.encode_query(query)

        knowledge_filter = KnowledgeFilter(
            doc_id=doc_id,
            doc_type=doc_type,
            section_id=section_id,
            content_types=tuple(content_types or ()),
        )
        threshold = score_threshold
        if threshold is None and settings.knowledge_score_threshold > 0:
            threshold = settings.knowledge_score_threshold

        try:
            hits = self._repo.search(
                vector,
                top_k=top_k,
                knowledge_filter=None if knowledge_filter.is_empty() else knowledge_filter,
                score_threshold=threshold,
            )
        except ValueError:
            raise
        except Exception as exc:  # collection missing, Qdrant down...
            logger.warning("Knowledge search failed: %s", exc)
            raise CollectionNotReadyError(
                "Knowledge collection is not searchable",
                details={
                    "collection": settings.knowledge_collection_name,
                    "reason": str(exc),
                    "hint": "Run: python scripts/index_knowledge.py",
                },
            ) from exc

        return KnowledgeSearchResponse(
            query=query,
            results=[hit_to_result(hit) for hit in hits],
            total=len(hits),
            collection=settings.knowledge_collection_name,
        )

    def build_context(self, hits: Sequence[KnowledgeChunkResult], *, max_chars: int = 3000) -> str:
        """Concatenate retrieved chunks into a grounded context block for the LLM.

        Each chunk keeps its breadcrumb so the model can cite the section it used.
        """
        parts: list[str] = []
        used = 0
        for hit in hits:
            block = f"[{hit.section_id or hit.chunk_id}] {hit.breadcrumb}\n{hit.content}"
            if used + len(block) > max_chars:
                break
            parts.append(block)
            used += len(block)
        return "\n\n---\n\n".join(parts)
