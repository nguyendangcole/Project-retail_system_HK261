"""Knowledge retrieval evaluation (AI-21).

Runs the test questions in ``data/evaluation/rag/knowledge_questions.json`` against the
knowledge index and reports Hit-rate@k, Recall@k, Precision@k and MRR@k. A retrieved chunk
counts as relevant when its ``section_id`` is one of the question's ``expected_sections``.

Two modes:

* **offline (default)** - chunks the documents in memory, embeds them and ranks by cosine
  similarity. No Docker, no Qdrant; ideal for tuning the chunking strategy, because you can
  re-run with different ``--max-chars`` / ``--overlap`` and compare the numbers.
* **``--qdrant``** - queries the live ``knowledge_chunks`` collection through the same
  repository the API uses, so it measures what the endpoint actually returns.

Examples
--------
    python evaluation/rag/run_eval.py --mock                       # no model needed
    python evaluation/rag/run_eval.py --top-k 5 --report
    python evaluation/rag/run_eval.py --qdrant --top-k 5
    python evaluation/rag/run_eval.py --max-chars 600 --overlap 80 # tune the chunking
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from ai.rag.retrieval.hybrid_retriever import SEARCH_MODES  # noqa: E402
from backend.app.core.config import Settings, get_settings  # noqa: E402
from database.vector.knowledge_schemas import KnowledgeChunkPayload  # noqa: E402
from ingestion.documents.chunk_documents import ChunkingConfig  # noqa: E402
from ingestion.pipelines.rag_pipeline import build_chunks  # noqa: E402

DEFAULT_QUESTIONS = PROJECT_ROOT / "data" / "evaluation" / "rag" / "knowledge_questions.json"
DEFAULT_REPORT_DIR = PROJECT_ROOT / "evaluation" / "reports"


@dataclass
class RetrievedChunk:
    chunk_id: str
    section_id: str
    section_title: str
    score: float
    content: str


@dataclass
class QuestionResult:
    question_id: str
    question: str
    expected_sections: list[str]
    retrieved: list[RetrievedChunk]

    @property
    def relevant_ranks(self) -> list[int]:
        return [
            rank
            for rank, chunk in enumerate(self.retrieved, start=1)
            if chunk.section_id in self.expected_sections
        ]

    @property
    def hit(self) -> bool:
        return bool(self.relevant_ranks)

    @property
    def first_relevant_rank(self) -> int | None:
        ranks = self.relevant_ranks
        return ranks[0] if ranks else None

    @property
    def reciprocal_rank(self) -> float:
        rank = self.first_relevant_rank
        return 1.0 / rank if rank else 0.0

    @property
    def precision(self) -> float:
        return len(self.relevant_ranks) / len(self.retrieved) if self.retrieved else 0.0

    @property
    def recall(self) -> float:
        """Share of the expected sections that appear anywhere in the top-k."""
        if not self.expected_sections:
            return 0.0
        found = {c.section_id for c in self.retrieved} & set(self.expected_sections)
        return len(found) / len(self.expected_sections)


# ---------------------------------------------------------------------------
# Retrieval backends
# ---------------------------------------------------------------------------


def _cosine(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))  # both vectors are L2-normalised


class OfflineRetriever:
    """In-memory dense / BM25 / hybrid ranking over freshly chunked documents.

    Mirrors the API: the BM25 index uses the same encoder + IDF formula as the Qdrant sparse
    vector, and hybrid uses the same RRF fusion and candidate pool as the service.
    """

    def __init__(
        self,
        chunks: list[KnowledgeChunkPayload],
        embedder,
        settings: Settings,
        *,
        mode: str = "hybrid",
        batch_size: int = 16,
    ) -> None:
        from ai.rag.retrieval.sparse_retriever import BM25Encoder, BM25Index

        self.chunks = chunks
        self.embedder = embedder
        self.settings = settings
        self.mode = mode
        self.vectors: list[list[float]] = []
        if embedder is not None:
            for start in range(0, len(chunks), batch_size):
                batch = chunks[start : start + batch_size]
                self.vectors.extend(embedder.encode_passages([c.embedding_text for c in batch]))
        self.bm25 = BM25Index(
            [c.embedding_text for c in chunks], BM25Encoder.from_settings(settings)
        )

    def _dense(self, query: str, top_k: int) -> list[tuple[int, float]]:
        query_vector = self.embedder.encode_query(query)
        scored = sorted(
            ((i, _cosine(query_vector, vector)) for i, vector in enumerate(self.vectors)),
            key=lambda pair: pair[1],
            reverse=True,
        )
        return scored[:top_k]

    def search(self, query: str, top_k: int) -> list[RetrievedChunk]:
        from ai.rag.retrieval.hybrid_retriever import dense_weight_for, fuse_dense_sparse

        if self.mode == "dense":
            ranked = self._dense(query, top_k)
        elif self.mode == "sparse":
            ranked = self.bm25.search(query, top_k)
        else:
            pool = max(top_k, self.settings.knowledge_hybrid_prefetch)
            fused = fuse_dense_sparse(
                self._dense(query, pool),
                self.bm25.search(query, pool),
                key=lambda pair: str(pair[0]),
                score=lambda pair: pair[1],
                k=self.settings.knowledge_rrf_k,
                dense_weight=dense_weight_for(query, self.settings),
                sparse_weight=self.settings.knowledge_sparse_weight,
                limit=top_k,
            )
            ranked = [(hit.item[0], hit.score) for hit in fused]
        return [
            RetrievedChunk(
                chunk_id=self.chunks[i].chunk_id,
                section_id=self.chunks[i].section_id,
                section_title=self.chunks[i].section_title,
                score=round(score, 4),
                content=self.chunks[i].content,
            )
            for i, score in ranked
        ]


class QdrantRetriever:
    """Queries the live knowledge_chunks collection through the API's own service."""

    def __init__(self, settings: Settings, *, mode: str = "hybrid") -> None:
        self.mode = mode
        from backend.app.services.knowledge_service import (
            KnowledgeSearchService,
            build_knowledge_embedder,
        )
        from database.vector.knowledge_repository import KnowledgeVectorRepository
        from database.vector.qdrant_client import get_qdrant_client

        self.service = KnowledgeSearchService(
            KnowledgeVectorRepository(get_qdrant_client(), settings),
            build_knowledge_embedder(settings),
            settings,
        )

    def search(self, query: str, top_k: int) -> list[RetrievedChunk]:
        response = self.service.search(query, top_k=top_k, mode=self.mode)
        return [
            RetrievedChunk(
                chunk_id=r.chunk_id,
                section_id=r.section_id,
                section_title=r.section_title,
                score=r.score,
                content=r.content,
            )
            for r in response.results
        ]


# ---------------------------------------------------------------------------
# Evaluation
# ---------------------------------------------------------------------------


def evaluate(retriever, questions: list[dict], top_k: int) -> list[QuestionResult]:
    results: list[QuestionResult] = []
    for item in questions:
        retrieved = retriever.search(item["question"], top_k)
        results.append(
            QuestionResult(
                question_id=item.get("id", ""),
                question=item["question"],
                expected_sections=list(item.get("expected_sections", [])),
                retrieved=retrieved,
            )
        )
    return results


def summarize(results: list[QuestionResult], top_k: int) -> dict[str, float | int]:
    if not results:
        return {}
    ranks = [r.first_relevant_rank for r in results if r.first_relevant_rank]
    return {
        "questions": len(results),
        "top_k": top_k,
        f"hit_rate@{top_k}": round(sum(r.hit for r in results) / len(results), 4),
        f"recall@{top_k}": round(statistics.fmean(r.recall for r in results), 4),
        f"precision@{top_k}": round(statistics.fmean(r.precision for r in results), 4),
        f"mrr@{top_k}": round(statistics.fmean(r.reciprocal_rank for r in results), 4),
        "mean_rank_first_hit": round(statistics.fmean(ranks), 2) if ranks else None,
        "misses": sum(1 for r in results if not r.hit),
    }


def to_markdown(summary: dict, results: list[QuestionResult], context: dict) -> str:
    lines = [
        "# Knowledge retrieval evaluation (AI-21)",
        "",
        f"- Run at: {context['run_at']}",
        f"- Mode: {context['mode']}",
        f"- Retrieval: {context['retrieval']}",
        f"- Embedding model: {context['model']}",
        f"- Chunking: max_chars={context['max_chars']}, min_chars={context['min_chars']}, "
        f"overlap={context['overlap']} -> {context['chunks']} chunks",
        "",
        "## Summary",
        "",
        "| Metric | Value |",
        "| --- | --- |",
    ]
    lines += [f"| {key} | {value} |" for key, value in summary.items()]
    lines += [
        "",
        "## Per question",
        "",
        "| ID | Question | Expected | Top-1 section | Rank of first hit | Recall | Score |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for r in results:
        top1 = r.retrieved[0] if r.retrieved else None
        lines.append(
            f"| {r.question_id} | {r.question} | {', '.join(r.expected_sections)} | "
            f"{top1.section_id if top1 else '-'} | {r.first_relevant_rank or 'MISS'} | "
            f"{r.recall:.2f} | {top1.score if top1 else '-'} |"
        )

    misses = [r for r in results if not r.hit]
    if misses:
        lines += ["", "## Misses", ""]
        for r in misses:
            got = ", ".join(f"{c.section_id}({c.score})" for c in r.retrieved)
            lines.append(f"- **{r.question_id}** {r.question} -> expected {r.expected_sections}, got {got}")
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate knowledge retrieval quality.")
    parser.add_argument("--questions", default=str(DEFAULT_QUESTIONS))
    parser.add_argument("--source", default=None, help="Documents to chunk in offline mode.")
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--qdrant", action="store_true", help="Evaluate the live collection.")
    parser.add_argument("--mock", action="store_true", help="Use the offline hashing embedder.")
    parser.add_argument("--max-chars", type=int, default=None)
    parser.add_argument("--min-chars", type=int, default=None)
    parser.add_argument("--overlap", type=int, default=None)
    parser.add_argument("--report", action="store_true", help="Write JSON + Markdown to evaluation/reports/.")
    parser.add_argument("--show", type=int, default=0, help="Print the top-N chunks of each question.")
    parser.add_argument(
        "--mode", choices=SEARCH_MODES, default=None,
        help="Retrieval: hybrid (dense + BM25), dense or sparse. Default: KNOWLEDGE_SEARCH_MODE.",
    )
    parser.add_argument(
        "--compare-modes", action="store_true",
        help="Print hybrid / dense / sparse side by side before the detailed run.",
    )
    args = parser.parse_args()

    settings = get_settings()
    if args.mock:
        settings = settings.model_copy(update={"knowledge_embedding_mock_mode": True})

    payload = json.loads(Path(args.questions).read_text(encoding="utf-8"))
    questions = payload["questions"]

    config = ChunkingConfig(
        max_chars=args.max_chars or settings.knowledge_chunk_max_chars,
        min_chars=args.min_chars or settings.knowledge_chunk_min_chars,
        overlap_chars=settings.knowledge_chunk_overlap_chars if args.overlap is None else args.overlap,
    )

    retrieval = args.mode or settings.knowledge_search_mode
    # BM25 alone needs no embedding model: skip loading it (offline) for sparse-only runs.
    needs_embedder = args.compare_modes or retrieval != "sparse"

    if args.qdrant:
        retriever = QdrantRetriever(settings, mode=retrieval)
        chunk_count = 0
        mode = f"qdrant:{settings.knowledge_collection_name}"
    else:
        from ai.rag.embeddings.text_embedder import build_text_embedder

        source = args.source or settings.knowledge_docs_dir
        _, chunks = build_chunks(source, settings=settings, config=config)
        embedder = build_text_embedder(settings) if needs_embedder else None
        retriever = OfflineRetriever(chunks, embedder, settings, mode=retrieval)
        chunk_count = len(chunks)
        mode = f"offline:{source}"

    if args.compare_modes:
        print(f"| retrieval | hit_rate@{args.top_k} | recall@{args.top_k} | mrr@{args.top_k} | misses |")
        print("| --- | --- | --- | --- | --- |")
        for candidate in SEARCH_MODES:
            retriever.mode = candidate
            summary = summarize(evaluate(retriever, questions, args.top_k), args.top_k)
            print(
                f"| {candidate} | {summary[f'hit_rate@{args.top_k}']} | "
                f"{summary[f'recall@{args.top_k}']} | {summary[f'mrr@{args.top_k}']} | "
                f"{summary['misses']} |"
            )
        retriever.mode = retrieval
        print()

    results = evaluate(retriever, questions, args.top_k)
    summary = summarize(results, args.top_k)

    context = {
        "run_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "mode": mode,
        "retrieval": retrieval,
        "model": "hashing-mock" if settings.knowledge_embedding_mock_mode else settings.knowledge_embedding_model,
        "max_chars": config.max_chars,
        "min_chars": config.min_chars,
        "overlap": config.overlap_chars,
        "chunks": chunk_count,
    }

    print(json.dumps({"context": context, "summary": summary}, ensure_ascii=False, indent=2))
    for result in results:
        flag = "OK " if result.hit else "MISS"
        top1 = result.retrieved[0].section_id if result.retrieved else "-"
        print(
            f"{flag} {result.question_id} rank={result.first_relevant_rank or '-'} "
            f"top1={top1} expected={result.expected_sections} :: {result.question}"
        )
        for chunk in result.retrieved[: args.show]:
            preview = chunk.content.replace("\n", " ")[:110]
            print(f"      [{chunk.section_id:>4}] {chunk.score:.4f} {preview}")

    if args.report:
        DEFAULT_REPORT_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
        json_path = DEFAULT_REPORT_DIR / f"knowledge_retrieval_{stamp}.json"
        md_path = DEFAULT_REPORT_DIR / f"knowledge_retrieval_{stamp}.md"
        json_path.write_text(
            json.dumps(
                {
                    "context": context,
                    "summary": summary,
                    "results": [
                        {
                            "id": r.question_id,
                            "question": r.question,
                            "expected_sections": r.expected_sections,
                            "first_relevant_rank": r.first_relevant_rank,
                            "recall": round(r.recall, 4),
                            "precision": round(r.precision, 4),
                            "retrieved": [
                                {
                                    "chunk_id": c.chunk_id,
                                    "section_id": c.section_id,
                                    "score": c.score,
                                }
                                for c in r.retrieved
                            ],
                        }
                        for r in results
                    ],
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        md_path.write_text(to_markdown(summary, results, context), encoding="utf-8")
        print(f"\nreports written:\n  {json_path}\n  {md_path}")


if __name__ == "__main__":
    main()
