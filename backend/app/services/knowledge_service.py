"""Knowledge retrieval service (AI-20).

Flow (hybrid, the default):

    question -> e5 query embedding -> dense search  (Qdrant `text` vector) --+
             -> BM25 query terms   -> sparse search (Qdrant `bm25` vector) --+-> RRF -> Top-K

`mode="dense"` / `mode="sparse"` run a single branch. Both branches apply the same payload
filters inside Qdrant. A collection indexed before hybrid search has no sparse vector; the
service then answers in dense mode instead of failing (the response says `mode="dense"`).

Like `embedding_service.py` on the product side, the encoder is loaded lazily from a
dotted path so the API starts (and answers a clear 503) even when the model weights are
not on the machine.
"""
from __future__ import annotations

import importlib
import logging
from collections.abc import Sequence

from ai.rag.retrieval.hybrid_retriever import SEARCH_MODES, dense_weight_for, fuse_dense_sparse
from ai.rag.retrieval.sparse_retriever import BM25Encoder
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


def hit_to_result(
    hit: KnowledgeHit,
    *,
    score: float | None = None,
    dense_rank: int | None = None,
    dense_score: float | None = None,
    sparse_rank: int | None = None,
    sparse_score: float | None = None,
) -> KnowledgeChunkResult:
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
        score=round(hit.score if score is None else score, 4),
        char_count=int(payload.get("char_count", 0) or 0),
        dense_rank=dense_rank,
        dense_score=None if dense_score is None else round(dense_score, 4),
        sparse_rank=sparse_rank,
        sparse_score=None if sparse_score is None else round(sparse_score, 4),
    )


class KnowledgeSearchService:
    """Returns the Top-K knowledge chunks for a question (dense, BM25 or both fused)."""

    def __init__(
        self,
        repository: KnowledgeVectorRepository,
        embedder,
        settings: Settings | None = None,
    ) -> None:
        self._repo = repository
        self._embedder = embedder
        self._settings = settings or get_settings()
        self._bm25 = BM25Encoder.from_settings(self._settings)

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
        mode: str | None = None,
    ) -> KnowledgeSearchResponse:
        settings = self._settings
        top_k = top_k or settings.knowledge_search_default_top_k
        top_k = min(top_k, settings.knowledge_search_max_top_k)
        mode = mode or settings.knowledge_search_mode
        if mode not in SEARCH_MODES:
            raise ValueError(f"Unknown knowledge search mode {mode!r}; use one of {SEARCH_MODES}")

        knowledge_filter = KnowledgeFilter(
            doc_id=doc_id,
            doc_type=doc_type,
            section_id=section_id,
            content_types=tuple(content_types or ()),
        )
        qdrant_filter = None if knowledge_filter.is_empty() else knowledge_filter
        threshold = score_threshold
        if threshold is None and settings.knowledge_score_threshold > 0:
            threshold = settings.knowledge_score_threshold

        mode = self._resolve_mode(mode)
        # Encode first: a missing model is a 503 of its own, not a collection problem.
        vector = self._embedder.encode_query(query) if mode != "sparse" else None
        sparse = self._bm25.encode_query(query) if mode != "dense" else None
        # Hybrid takes a wider candidate pool from each branch so fusion has room to work.
        branch_k = max(top_k, settings.knowledge_hybrid_prefetch) if mode == "hybrid" else top_k

        try:
            dense_hits = (
                self._repo.search(
                    vector,
                    top_k=branch_k,
                    knowledge_filter=qdrant_filter,
                    score_threshold=threshold,
                )
                if vector is not None
                else []
            )
            sparse_hits = (
                self._repo.search_sparse(
                    sparse.indices,
                    sparse.values,
                    top_k=branch_k,
                    knowledge_filter=qdrant_filter,
                )
                if sparse is not None
                else []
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

        if mode == "dense":
            results = [
                hit_to_result(hit, dense_rank=rank, dense_score=hit.score)
                for rank, hit in enumerate(dense_hits, start=1)
            ]
        elif mode == "sparse":
            results = [
                hit_to_result(hit, sparse_rank=rank, sparse_score=hit.score)
                for rank, hit in enumerate(sparse_hits, start=1)
            ]
        else:
            fused = fuse_dense_sparse(
                dense_hits,
                sparse_hits,
                key=lambda hit: hit.chunk_id,
                score=lambda hit: hit.score,
                k=settings.knowledge_rrf_k,
                dense_weight=dense_weight_for(query, settings),
                sparse_weight=settings.knowledge_sparse_weight,
                limit=top_k,
            )
            results = [
                hit_to_result(
                    entry.item,
                    score=entry.score,
                    dense_rank=entry.dense_rank,
                    dense_score=entry.dense_score,
                    sparse_rank=entry.sparse_rank,
                    sparse_score=entry.sparse_score,
                )
                for entry in fused
            ]

        return KnowledgeSearchResponse(
            query=query,
            results=results,
            total=len(results),
            collection=settings.knowledge_collection_name,
            mode=mode,
        )

    def _resolve_mode(self, mode: str) -> str:
        """Downgrade to dense when the collection has no BM25 vector (legacy index)."""
        if mode == "dense" or self._repo.has_sparse_vector():
            return mode
        if mode == "sparse":
            raise CollectionNotReadyError(
                "Knowledge collection has no BM25 sparse vector",
                details={
                    "collection": self._settings.knowledge_collection_name,
                    "hint": "Run: python scripts/index_knowledge.py --recreate",
                },
            )
        logger.warning(
            "Collection %s has no '%s' sparse vector - hybrid search degraded to dense. "
            "Re-index with: python scripts/index_knowledge.py --recreate",
            self._settings.knowledge_collection_name,
            self._settings.knowledge_sparse_vector_name,
        )
        return "dense"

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
