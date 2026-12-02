"""End-to-end chat: planning -> Gate 2 Step-back -> grounded Qwen answer.

    message -> QueryPlanner         route + query variants (ai/rag/core/query_router.py)
            -> product branch       search_text(q) per English variant  --RRF--> top_k products
            -> policy branch        knowledge.search(q) per variant      --RRF--> top chunks
            -> Gate 2 (weak?)       one Step-back query, then RRF with old rankings
            -> LLM                  answer grounded on both; policy excerpts cited as [n]

A branch runs only when the route asks for it, so a policy question never pulls random
products into the prompt and a product question never pays for a handbook search.
"""
from __future__ import annotations

import logging
import re
import time
from collections import Counter
from dataclasses import dataclass, replace
from uuid import uuid4
from collections.abc import Sequence
from typing import Any

from ai.multimodal.retrieval.multimodal_search import reciprocal_rank_fusion
from ai.rag.core.query_router import CHITCHAT, PRODUCT, QueryPlan, QueryPlanner, parse_json_object
from ai.rag.generation.prompts import (
    CHITCHAT_SYSTEM_PROMPT,
    build_clarification_messages,
    build_step_back_messages,
    is_vietnamese,
)
from ai.rag.memory.conversation_memory import ConversationMemory

from ..core.config import Settings, get_settings
from ..schemas.chat import ChatClarification, ChatPlan, ChatProduct, ChatResponse, ChatSource
from ..schemas.knowledge import KnowledgeChunkResult
from ..schemas.search import ProductResult
from .catalog_enrichment import enrich_products_with_supabase, extract_price_ceiling_vnd
from .knowledge_service import KnowledgeSearchService
from .llm_service import LLMService
from .retrieval_service import SearchService

logger = logging.getLogger(__name__)

SMALLTALK_FALLBACK = (
    "Xin chào! Mình là trợ lý mua sắm của MODA Store. Bạn cần tìm sản phẩm, hay muốn hỏi về "
    "đổi trả, giao hàng, bảo hành và chọn size?"
)

_STEP_BACK_MAX_QUERY_CHARS = 200
_CLARIFICATION_MAX_SLOTS = 12
_CLARIFICATION_MAX_MISSING = 3
_CLARIFICATION_MAX_QUESTION_CHARS = 500


@dataclass(frozen=True)
class RetrievalQuality:
    """The Gate 2 quality assessment for one retrieval branch."""

    needs_step_back: bool
    reason: str


@dataclass(frozen=True)
class RetrievalAttempt:
    """Final results plus reusable per-query rankings from the first retrieval pass."""

    results: list[Any]
    ranked: dict[str, list[Any]]
    quality: RetrievalQuality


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

    def _prepare_chat(
        self,
        query: str,
        *,
        top_k: int,
        session_id: str | None = None,
    ) -> dict[str, Any]:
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
            return {
                "started": started,
                "planned": planned,
                "retrieved": planned,
                "active_session_id": active_session_id,
                "contextual_query": contextual_query,
                "plan": plan,
                "chitchat_answer": answer,
                "clarification": None,
                "products": [],
                "chunks": [],
            }

        if plan.searches_products and not plan.focus_sku:
            explicit_sku = _extract_single_sku(query)
            if explicit_sku:
                plan = replace(plan, focus_sku=explicit_sku)

        focused_product: ProductResult | None = None
        if plan.searches_products and plan.focus_sku:
            find_fn = getattr(self._search, "find_by_product_id", None)
            if callable(find_fn):
                try:
                    focused_product = find_fn(plan.focus_sku)
                except Exception as exc:
                    logger.warning("Focused SKU lookup failed for %s: %s", plan.focus_sku, exc)
            if focused_product is not None:
                plan = replace(plan, planner=f"{plan.planner}+focus_sku")
            else:
                # Unknown SKU: clear focus_sku so normal retrieval handles the turn.
                plan = replace(plan, focus_sku=None)

        clarification = None if focused_product is not None else self._clarification_for(contextual_query, plan)
        if clarification is not None:
            clarification_plan = replace(
                plan,
                product_queries=(),
                policy_queries=(),
                planner=f"{plan.planner}+clarification_gate",
            )
            logger.info("Clarification Gate triggered: %s", clarification.missing_constraints)
            return {
                "started": started,
                "planned": planned,
                "retrieved": planned,
                "active_session_id": active_session_id,
                "contextual_query": contextual_query,
                "plan": clarification_plan,
                "chitchat_answer": None,
                "clarification": clarification,
                "products": [],
                "chunks": [],
            }

        product_attempt = (
            None
            if focused_product is not None or not plan.searches_products
            else self._search_products(plan.product_queries, top_k)
        )
        policy_attempt = (
            self._search_policy(query, plan.policy_queries) if plan.searches_policy else None
        )

        if self._settings.rag_step_back_enabled:
            product_weak = bool(product_attempt and product_attempt.quality.needs_step_back)
            policy_weak = bool(policy_attempt and policy_attempt.quality.needs_step_back)
            if product_weak or policy_weak:
                logger.info(
                    "Gate 2 Step-back: product=%s(%s) policy=%s(%s)",
                    product_weak,
                    product_attempt.quality.reason if product_attempt else "not_searched",
                    policy_weak,
                    policy_attempt.quality.reason if policy_attempt else "not_searched",
                )
                step_product, step_policy = self._generate_step_back_queries(
                    contextual_query,
                    plan,
                    products_needed=product_weak,
                    policy_needed=policy_weak,
                )
                if step_product and product_attempt is not None:
                    product_attempt = self._search_products(
                        (*plan.product_queries, *step_product),
                        top_k,
                        existing_ranked=product_attempt.ranked,
                    )
                if step_policy and policy_attempt is not None:
                    policy_attempt = self._search_policy(
                        query,
                        (*plan.policy_queries, *step_policy),
                        existing_ranked=policy_attempt.ranked,
                    )
                if step_product or step_policy:
                    plan = replace(
                        plan,
                        step_back_product_queries=step_product,
                        step_back_policy_queries=step_policy,
                        planner=f"{plan.planner}+step_back_gate2",
                    )

        products = [focused_product] if focused_product is not None else (
            product_attempt.results if product_attempt is not None else []
        )
        if focused_product is None and products:
            named = _match_product_by_name(query, products)
            if named is not None:
                products = [named]
                plan = replace(
                    plan,
                    focus_sku=named.product_id,
                    planner=f"{plan.planner}+focus_name",
                )
        chunks = policy_attempt.results if policy_attempt is not None else []
        enrichment = enrich_products_with_supabase(products, self._settings) if products else {}
        ceiling_vnd = extract_price_ceiling_vnd(contextual_query)
        if ceiling_vnd is not None and enrichment:
            under_ceiling = [
                p for p in products
                if (enrichment.get(p.product_id.upper(), {}).get("min_price_vnd") or 0) <= ceiling_vnd
                and enrichment.get(p.product_id.upper(), {}).get("min_price_vnd") is not None
            ]
            if under_ceiling:
                products = under_ceiling

        retrieved = time.perf_counter()
        return {
            "started": started,
            "planned": planned,
            "retrieved": retrieved,
            "active_session_id": active_session_id,
            "contextual_query": contextual_query,
            "plan": plan,
            "chitchat_answer": None,
            "clarification": None,
            "products": products,
            "enrichment": enrichment,
            "chunks": chunks,
        }

    def chat(
        self,
        query: str,
        *,
        top_k: int,
        session_id: str | None = None,
    ) -> ChatResponse:
        prep = self._prepare_chat(query, top_k=top_k, session_id=session_id)
        active_session_id = prep["active_session_id"]
        plan = prep["plan"]

        if prep["chitchat_answer"] is not None:
            answer = prep["chitchat_answer"]
            self._record_memory(
            active_session_id,
            query,
            answer,
            product_skus=[p.product_id for p in products],
        )
            return ChatResponse(
                query=query,
                session_id=active_session_id,
                answer=answer,
                plan=_plan_info(plan),
            )

        if prep["clarification"] is not None:
            clarification = prep["clarification"]
            self._record_memory(active_session_id, query, clarification.question)
            return ChatResponse(
                query=query,
                session_id=active_session_id,
                answer=clarification.question,
                plan=_plan_info(plan),
                clarification=clarification,
            )

        products = prep["products"]
        chunks = prep["chunks"]
        answer = self._llm.generate_answer(
            prep["contextual_query"],
            self._answer_products(prep),
            [_chunk_context(c) for c in chunks],
        )
        logger.info(
            "chat route=%s planner=%s queries=%d+%d step_back=%d+%d plan=%.1fs retrieve=%.1fs answer=%.1fs",
            plan.route,
            plan.planner,
            len(plan.product_queries),
            len(plan.policy_queries),
            len(plan.step_back_product_queries),
            len(plan.step_back_policy_queries),
            prep["planned"] - prep["started"],
            prep["retrieved"] - prep["planned"],
            time.perf_counter() - prep["retrieved"],
        )

        response = ChatResponse(
            query=query,
            session_id=active_session_id,
            answer=answer,
            plan=_plan_info(plan),
            products=[_product_card(p) for p in products],
            sources=[_source(c) for c in chunks],
        )
        self._record_memory(
            active_session_id,
            query,
            answer,
            product_skus=[p.product_id for p in products],
        )
        return response

    def chat_stream(
        self,
        query: str,
        *,
        top_k: int,
        session_id: str | None = None,
    ):
        """Yield SSE-ready event dicts: meta, delta (text tokens), and done (ChatResponse)."""
        prep = self._prepare_chat(query, top_k=top_k, session_id=session_id)
        active_session_id = prep["active_session_id"]
        plan = prep["plan"]

        if prep["chitchat_answer"] is not None:
            answer = prep["chitchat_answer"]
            self._record_memory(
            active_session_id,
            query,
            answer,
            product_skus=[p.product_id for p in products],
        )
            resp = ChatResponse(
                query=query,
                session_id=active_session_id,
                answer=answer,
                plan=_plan_info(plan),
            )
            yield {"event": "delta", "data": {"text": answer}}
            yield {"event": "done", "data": resp.model_dump()}
            return

        if prep["clarification"] is not None:
            clarification = prep["clarification"]
            self._record_memory(active_session_id, query, clarification.question)
            resp = ChatResponse(
                query=query,
                session_id=active_session_id,
                answer=clarification.question,
                plan=_plan_info(plan),
                clarification=clarification,
            )
            yield {"event": "delta", "data": {"text": clarification.question}}
            yield {"event": "done", "data": resp.model_dump()}
            return

        products = prep["products"]
        chunks = prep["chunks"]
        answer_products = self._answer_products(prep)
        product_cards = [_product_card(p) for p in products]
        sources = [_source(c) for c in chunks]
        plan_info = _plan_info(plan)

        yield {
            "event": "meta",
            "data": {
                "session_id": active_session_id,
                "plan": plan_info.model_dump(),
                "products": [c.model_dump() for c in product_cards],
                "sources": [s.model_dump() for s in sources],
            },
        }

        stream_fn = getattr(self._llm, "stream_answer", None)
        if callable(stream_fn):
            token_iter = stream_fn(
                prep["contextual_query"],
                answer_products,
                [_chunk_context(c) for c in chunks],
            )
        else:
            token_iter = iter(
                [
                    self._llm.generate_answer(
                        prep["contextual_query"],
                        answer_products,
                        [_chunk_context(c) for c in chunks],
                    )
                ]
            )

        parts: list[str] = []
        for piece in token_iter:
            if piece:
                parts.append(piece)
                yield {"event": "delta", "data": {"text": piece}}

        full_answer = "".join(parts).strip()
        self._record_memory(
            active_session_id,
            query,
            full_answer,
            product_skus=[p.product_id for p in products],
        )
        resp = ChatResponse(
            query=query,
            session_id=active_session_id,
            answer=full_answer,
            plan=plan_info,
            products=product_cards,
            sources=sources,
        )
        yield {"event": "done", "data": resp.model_dump()}

    def _answer_products(self, prep: dict[str, Any]) -> list[dict[str, Any]]:
        """The top products the LLM writes about; the response still lists every one as a card."""
        enrichment = prep.get("enrichment", {})
        top = prep["products"][: max(1, self._settings.rag_answer_max_products)]
        return [_product_context(p, enrichment.get(p.product_id.upper())) for p in top]

    def clear_session(self, session_id: str) -> bool:
        """Forget short-term context for one customer conversation."""
        return self._memory.clear(session_id) if self._memory is not None else False

    def _record_memory(
        self,
        session_id: str | None,
        query: str,
        answer: str,
        *,
        product_skus: Sequence[str] = (),
    ) -> None:
        if self._memory is not None and session_id is not None:
            self._memory.record(session_id, query, answer, product_skus=product_skus)

    # --- RAG-Fusion ---------------------------------------------------------------

    def _search_products(
        self,
        queries: Sequence[str],
        top_k: int,
        *,
        existing_ranked: dict[str, list[Any]] | None = None,
    ) -> RetrievalAttempt:
        prefetch = max(top_k, self._settings.rag_fusion_prefetch)
        ranked = dict(existing_ranked or {})
        for query in queries:
            if query not in ranked:
                ranked[query] = self._search.search_text(query, top_k=prefetch).results
        ranked = {query: ranked[query] for query in queries}
        if len(queries) == 1:
            results = ranked[queries[0]][:top_k]
        else:
            fused = reciprocal_rank_fusion(
                ranked,
                key=lambda r: r.product_id,
                score=lambda r: r.score,
                k=self._settings.rag_fusion_rrf_k,
                limit=top_k,
            )
            results = [item.payload.model_copy(update={"score": round(item.score, 6)}) for item in fused]
        return RetrievalAttempt(
            results=results,
            ranked=ranked,
            quality=_assess_retrieval_quality(
                ranked,
                results,
                key=lambda result: result.product_id,
                requested_top_k=top_k,
                settings=self._settings,
            ),
        )

    def _search_policy(
        self,
        original_query: str,
        queries: Sequence[str],
        *,
        existing_ranked: dict[str, list[Any]] | None = None,
    ) -> RetrievalAttempt:
        top_k = self._settings.rag_knowledge_top_k
        prefetch = max(top_k, self._settings.rag_fusion_prefetch)
        # Query rewrites are candidate generators. Rerank only once after their RRF
        # output is assembled, using the customer's original wording as the authority.
        ranked = dict(existing_ranked or {})
        for query in queries:
            if query not in ranked:
                ranked[query] = self._knowledge.search(query, top_k=prefetch, rerank=False).results
        ranked = {query: ranked[query] for query in queries}
        fusion_limit = (
            max(top_k, self._settings.knowledge_reranker_prefetch)
            if self._knowledge.reranking_enabled
            else top_k
        )
        if len(queries) == 1:
            candidates = ranked[queries[0]][:fusion_limit]
        else:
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
        results = self._knowledge.rerank_results(original_query, candidates, top_k=top_k)
        return RetrievalAttempt(
            results=results,
            ranked=ranked,
            quality=_assess_retrieval_quality(
                ranked,
                candidates,
                key=lambda result: result.chunk_id,
                requested_top_k=top_k,
                settings=self._settings,
            ),
        )

    def _generate_step_back_queries(
        self,
        query: str,
        plan: QueryPlan,
        *,
        products_needed: bool,
        policy_needed: bool,
    ) -> tuple[tuple[str, ...], tuple[str, ...]]:
        """Generate one broad query per weak branch; LLM errors keep the first pass."""
        try:
            raw = self._llm.complete(
                build_step_back_messages(query, route=plan.route),
                max_new_tokens=self._settings.rag_step_back_max_new_tokens,
                temperature=0.0,
            )
        except Exception as exc:
            logger.warning("Step-back generation failed; retaining initial retrieval: %s", exc)
            return (), ()
        data = parse_json_object(raw) if raw else None
        if data is None:
            if raw:
                logger.warning("Step-back returned invalid JSON: %r", raw[:200])
            return (), ()
        product = (
            _clean_step_back_query(data.get("product_query"), plan.product_queries)
            if products_needed
            else ()
        )
        policy = (
            _clean_step_back_query(data.get("policy_query"), plan.policy_queries)
            if policy_needed
            else ()
        )
        return product, policy

    def _clarification_for(
        self, query: str, plan: QueryPlan
    ) -> ChatClarification | None:
        """Ask Qwen for structured shopping slots; malformed output fails open.

        There is deliberately no word list or mandatory-slot regex here. Qwen decides
        from the customer's meaning whether the product request is specific enough.
        If its response is unavailable or invalid, normal retrieval continues rather
        than silently blocking a customer on an arbitrary fallback rule.
        """
        if not self._settings.rag_clarification_enabled or plan.route != PRODUCT:
            return None
        try:
            raw = self._llm.complete(
                build_clarification_messages(query),
                max_new_tokens=self._settings.rag_clarification_max_new_tokens,
                temperature=0.0,
            )
        except Exception as exc:
            logger.warning("Clarification slot extraction failed; continuing retrieval: %s", exc)
            return None

        data = parse_json_object(raw) if raw else None
        if not isinstance(data, dict):
            if raw:
                logger.warning("Clarification slot extraction returned invalid JSON: %r", raw[:200])
            return None
        if data.get("needs_clarification") is not True:
            return None

        known_slots = _clean_known_slots(data.get("known_slots"))
        searchable_slots = {
            "product_type",
            "occasion",
            "style",
            "material",
            "colour",
            "color",
            "fit",
            "budget",
            "target_customer",
        }
        if any(k in searchable_slots for k in known_slots):
            return None

        question = _clean_clarification_question(data.get("question"))
        if not question:
            logger.warning("Clarification slot extraction omitted a usable follow-up question")
            return None
        return ChatClarification(
            reason="missing_product_constraints",
            known_slots=known_slots,
            missing_constraints=_clean_missing_constraints(data.get("missing_slots")),
            question=question,
        )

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


def _clean_known_slots(value: Any) -> dict[str, str]:
    """Keep bounded, non-empty slot values returned by the LLM."""
    if not isinstance(value, dict):
        return {}
    slots: dict[str, str] = {}
    for key, slot_value in value.items():
        if len(slots) >= _CLARIFICATION_MAX_SLOTS or not isinstance(key, str):
            break
        cleaned_key = "_".join(key.lower().split())[:64]
        cleaned_value = " ".join(slot_value.split())[:160] if isinstance(slot_value, str) else ""
        if cleaned_key and cleaned_value:
            slots[cleaned_key] = cleaned_value
    return slots


def _clean_missing_constraints(value: Any) -> list[str]:
    """Keep a short, display-safe list of LLM-requested details."""
    if not isinstance(value, list):
        return []
    missing: list[str] = []
    for item in value:
        if len(missing) >= _CLARIFICATION_MAX_MISSING or not isinstance(item, str):
            break
        cleaned = " ".join(item.split())[:120]
        if cleaned and cleaned not in missing:
            missing.append(cleaned)
    return missing


def _clean_clarification_question(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    return " ".join(value.split())[:_CLARIFICATION_MAX_QUESTION_CHARS]


def _assess_retrieval_quality(
    ranked: dict[str, list[Any]],
    candidates: Sequence[Any],
    *,
    key: Any,
    requested_top_k: int,
    settings: Settings,
) -> RetrievalQuality:
    """Apply the Week 9 Gate 2 criteria to the initial retrieval rankings.

    A vector score is not stable across the product (SigLIP) and policy (hybrid)
    branches.  Agreement of identifiers in each variant's top-N is therefore the
    portable confidence signal. With three variants, the default requires the same
    SKU/chunk in all three top-3 lists before deciding retrieval is reliable.
    """
    minimum_results = min(max(1, settings.rag_step_back_min_results), max(1, requested_top_k))
    if len(candidates) < minimum_results:
        return RetrievalQuality(True, "too_few_results")
    if len(ranked) < 2:
        return RetrievalQuality(False, "single_variant_has_enough_results")

    top_n = max(1, settings.rag_step_back_top_n)
    counts: Counter[str] = Counter(
        str(key(item))
        for results in ranked.values()
        for item in results[:top_n]
    )
    required_agreement = min(max(1, settings.rag_step_back_min_agreement), len(ranked))
    if not counts or max(counts.values()) < required_agreement:
        return RetrievalQuality(True, "query_variants_do_not_agree")
    return RetrievalQuality(False, "query_variants_agree")


def _clean_step_back_query(value: Any, existing: Sequence[str]) -> tuple[str, ...]:
    """Accept only one novel, bounded Step-back query from the LLM."""
    if not isinstance(value, str):
        return ()
    query = " ".join(value.split())
    if not query or len(query) > _STEP_BACK_MAX_QUERY_CHARS:
        return ()
    if query.casefold() in {item.casefold() for item in existing}:
        return ()
    return (query,)


_SKU_RE = re.compile(r"\b(?:[A-Z]{3,6}\d{2,}[A-Z0-9]*|[A-Z]{2,6}\d{3,}[A-Z0-9]*)\b")


def _extract_single_sku(query: str) -> str | None:
    """Return the SKU when the customer's message names exactly one product code."""
    matches = list(dict.fromkeys(_SKU_RE.findall((query or "").upper())))
    return matches[0] if len(matches) == 1 else None


def _match_product_by_name(query: str, products: Sequence[ProductResult]) -> ProductResult | None:
    """Return the top-ranked product when the customer's message includes its full name."""
    norm_query = " ".join((query or "").lower().split())
    if not norm_query:
        return None
    for item in products[:4]:
        norm_name = " ".join((item.name or "").lower().split())
        if len(norm_name.split()) >= 3 and norm_name in norm_query:
            return item
    return None


def _plan_info(plan: QueryPlan) -> ChatPlan:
    return ChatPlan(
        route=plan.route,
        planner=plan.planner,
        product_queries=list(plan.product_queries),
        policy_queries=list(plan.policy_queries),
        step_back_product_queries=list(plan.step_back_product_queries),
        step_back_policy_queries=list(plan.step_back_policy_queries),
        focus_sku=plan.focus_sku,
    )


def _product_context(item: ProductResult, live: dict[str, Any] | None = None) -> dict[str, Any]:
    """Only non-sensitive metadata goes into the prompt (no scores, no vectors)."""
    ctx: dict[str, Any] = {
        "sku": item.product_id,
        "name": item.name,
        "product_type": item.product_type,
        "color": item.color,
        "target_group": item.target_group,
        "description": item.description,
    }
    if live:
        if live.get("price"):
            ctx["price"] = live["price"]
        if live.get("availability"):
            ctx["availability"] = live["availability"]
        if live.get("available_sizes"):
            ctx["available_sizes"] = live["available_sizes"]
    return ctx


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
