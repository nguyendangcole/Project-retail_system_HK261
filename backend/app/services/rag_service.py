"""End-to-end chat: query planning -> RAG-Fusion retrieval -> grounded Qwen answer.

    message -> QueryPlanner         route + query variants (ai/rag/core/query_router.py)
            -> product branch       search_text(q) per English variant  --RRF--> top_k products
            -> policy branch        knowledge.search(q) per variant      --RRF--> top chunks
            -> LLM                  answer grounded on both; policy excerpts cited as [n]

A branch runs only when the route asks for it, so a policy question never pulls random
products into the prompt and a product question never pays for a handbook search.
"""
from __future__ import annotations

import logging
import time
from uuid import uuid4
from collections.abc import Sequence
from typing import Any

from ai.multimodal.retrieval.multimodal_search import reciprocal_rank_fusion
from ai.rag.core.query_router import CHITCHAT, QueryPlan, QueryPlanner
from ai.rag.generation.prompts import CHITCHAT_SYSTEM_PROMPT, is_vietnamese
from ai.rag.memory.conversation_memory import ConversationMemory

from ..core.config import Settings, get_settings
from ..schemas.chat import ChatPlan, ChatProduct, ChatResponse, ChatSource
from ..schemas.knowledge import KnowledgeChunkResult
from ..schemas.search import ProductResult
from .knowledge_service import KnowledgeSearchService
from .llm_service import LLMService
from .retrieval_service import SearchService

logger = logging.getLogger(__name__)

SMALLTALK_FALLBACK = (
    "Xin chào! Mình là trợ lý mua sắm của MODA Store. Bạn cần tìm sản phẩm, hay muốn hỏi về "
    "đổi trả, giao hàng, bảo hành và chọn size?"
)


class RAGChatService:
    def __init__(
        self,
        planner: QueryPlanner,
        search_service: SearchService,
        knowledge_service: KnowledgeSearchService,
        llm: LLMService,
        settings: Settings | None = None,
        memory: ConversationMemory | None = None,
    ) -> None:
        self._planner = planner
        self._search = search_service
        self._knowledge = knowledge_service
        self._llm = llm
        self._settings = settings or get_settings()
        self._memory = memory

    def chat(self, query: str, *, top_k: int, session_id: str | None = None) -> ChatResponse:
        started = time.perf_counter()
        active_session_id = session_id or str(uuid4()) if self._memory else None
        contextual_query = (
            self._memory.contextualize(active_session_id, query)
            if self._memory is not None and active_session_id is not None
            else query
        )
        plan = self._planner.plan(contextual_query)
        planned = time.perf_counter()

        if plan.route == CHITCHAT:
            answer = self._smalltalk(query)
            self._record_memory(active_session_id, query, answer)
            return ChatResponse(
                query=query,
                session_id=active_session_id,
                answer=answer,
                plan=_plan_info(plan),
            )

        products = self._search_products(plan.product_queries, top_k) if plan.searches_products else []
        chunks = (
            self._search_policy(query, plan.policy_queries) if plan.searches_policy else []
        )
        retrieved = time.perf_counter()

        answer = self._llm.generate_answer(
            contextual_query,
            [_product_context(p) for p in products],
            [_chunk_context(c) for c in chunks],
        )
        logger.info(
            "chat route=%s planner=%s queries=%d+%d plan=%.1fs retrieve=%.1fs answer=%.1fs",
            plan.route,
            plan.planner,
            len(plan.product_queries),
            len(plan.policy_queries),
            planned - started,
            retrieved - planned,
            time.perf_counter() - retrieved,
        )

        response = ChatResponse(
            query=query,
            session_id=active_session_id,
            answer=answer,
            plan=_plan_info(plan),
            products=[_product_card(p) for p in products],
            sources=[_source(c) for c in chunks],
        )
        self._record_memory(active_session_id, query, answer)
        return response

    def clear_session(self, session_id: str) -> bool:
        """Forget short-term context for one customer conversation."""
        return self._memory.clear(session_id) if self._memory is not None else False

    def _record_memory(self, session_id: str | None, query: str, answer: str) -> None:
        if self._memory is not None and session_id is not None:
            self._memory.record(session_id, query, answer)

    # --- RAG-Fusion ---------------------------------------------------------------

    def _search_products(self, queries: Sequence[str], top_k: int) -> list[ProductResult]:
        if len(queries) == 1:
            return self._search.search_text(queries[0], top_k=top_k).results

        prefetch = max(top_k, self._settings.rag_fusion_prefetch)
        ranked = {q: self._search.search_text(q, top_k=prefetch).results for q in queries}
        fused = reciprocal_rank_fusion(
            ranked,
            key=lambda r: r.product_id,
            score=lambda r: r.score,
            k=self._settings.rag_fusion_rrf_k,
            limit=top_k,
        )
        return [item.payload.model_copy(update={"score": round(item.score, 6)}) for item in fused]

    def _search_policy(
        self, original_query: str, queries: Sequence[str]
    ) -> list[KnowledgeChunkResult]:
        top_k = self._settings.rag_knowledge_top_k
        if len(queries) == 1:
            return self._knowledge.search(queries[0], top_k=top_k).results

        prefetch = max(top_k, self._settings.rag_fusion_prefetch)
        # Query rewrites are candidate generators. Rerank only once after their RRF
        # output is assembled, using the customer's original wording as the authority.
        ranked = {
            q: self._knowledge.search(q, top_k=prefetch, rerank=False).results for q in queries
        }
        fusion_limit = (
            max(top_k, self._settings.knowledge_reranker_prefetch)
            if self._knowledge.reranking_enabled
            else top_k
        )
        fused = reciprocal_rank_fusion(
            ranked,
            key=lambda c: c.chunk_id,
            score=lambda c: c.score,
            k=self._settings.rag_fusion_rrf_k,
            limit=fusion_limit,
        )
        candidates = [
            item.payload.model_copy(update={"score": round(item.score, 6)}) for item in fused
        ]
        return self._knowledge.rerank_results(original_query, candidates, top_k=top_k)

    def _smalltalk(self, query: str) -> str:
        system = CHITCHAT_SYSTEM_PROMPT + ("\nReply in Vietnamese." if is_vietnamese(query) else "")
        reply = self._llm.complete(
            [
                {"role": "system", "content": system},
                {"role": "user", "content": query},
            ],
            max_new_tokens=96,
        )
        return reply or SMALLTALK_FALLBACK


def _plan_info(plan: QueryPlan) -> ChatPlan:
    return ChatPlan(
        route=plan.route,
        planner=plan.planner,
        product_queries=list(plan.product_queries),
        policy_queries=list(plan.policy_queries),
    )


def _product_context(item: ProductResult) -> dict[str, Any]:
    """Only non-sensitive metadata goes into the prompt (no scores, no vectors)."""
    return {
        "sku": item.product_id,
        "name": item.name,
        "product_type": item.product_type,
        "color": item.color,
        "target_group": item.target_group,
        "description": item.description,
    }


def _product_card(item: ProductResult) -> ChatProduct:
    return ChatProduct(
        product_id=item.product_id,
        name=item.name,
        product_type=item.product_type,
        color=item.color,
        material=None,
        image_path=item.image_path,
        score=item.score,
    )


def _chunk_context(chunk: KnowledgeChunkResult) -> dict[str, Any]:
    return {
        "section_id": chunk.section_id,
        "breadcrumb": chunk.breadcrumb,
        "content": chunk.content,
    }


def _source(chunk: KnowledgeChunkResult) -> ChatSource:
    return ChatSource(
        chunk_id=chunk.chunk_id,
        section_id=chunk.section_id,
        breadcrumb=chunk.breadcrumb,
        content=chunk.content,
        score=chunk.score,
        retrieval_score=chunk.retrieval_score,
        rerank_score=chunk.rerank_score,
    )
