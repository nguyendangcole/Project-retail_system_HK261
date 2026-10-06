"""Chat and LLM Answer Generation routes (AI Assistant).

Provides:
- POST /api/v1/chat: End-to-End automated multimodal product retrieval + Qwen answer generation.
- POST /api/v1/chat/knowledge: End-to-End Knowledge & Store Policy RAG QA (Task 2 Context Builder + Task 3 Multi-language Grounded Prompt).
- POST /api/v1/chat/generate: Standalone LLM generation block for independent testing/custom contexts.
"""
from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, Depends, status

from ...schemas.chat import (
    ChatProduct,
    ChatRequest,
    ChatResponse,
    KnowledgeChatRequest,
    KnowledgeChatResponse,
    LLMGenerateRequest,
    LLMGenerateResponse,
)
from ...schemas.search import ErrorResponse
from ...services.knowledge_service import KnowledgeSearchService
from ...services.llm_service import LLMService
from ...services.retrieval_service import SearchService
from ..dependencies import get_knowledge_service, get_llm_service, get_search_service

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/chat",
    tags=["AI Assistant & Chat"],
    responses={
        status.HTTP_422_UNPROCESSABLE_ENTITY: {"model": ErrorResponse, "description": "Validation error."},
        status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ErrorResponse, "description": "AI Service unavailable."},
    },
)


@router.post(
    "",
    response_model=ChatResponse,
    summary="End-to-End Chat & Shopping Assistant (Search + Qwen)",
    description=(
        "Full retail assistant pipeline for shopping & products:\n"
        "1. Receives customer natural-language query.\n"
        "2. Retrieves Top-K relevant products from Qdrant via FashionSigLIP.\n"
        "3. Builds a clean, grounded context block from retrieved products.\n"
        "4. Prompts Qwen LLM to generate an objective, helpful shopping answer.\n"
        "5. Returns both the generated answer and retrieved product cards."
    ),
)
def chat_with_assistant(
    request: ChatRequest,
    search_service: SearchService = Depends(get_search_service),
    llm_service: LLMService = Depends(get_llm_service),
) -> ChatResponse:
    # Step 1: Retrieve Top-K products from Qdrant
    search_output = search_service.search_text(request.query, top_k=request.top_k)

    # Step 2: Extract candidate product records for LLM context
    candidate_products: list[dict[str, Any]] = []
    chat_products: list[ChatProduct] = []

    for item in search_output.results:
        candidate_products.append({
            "sku": item.product_id,
            "name": item.name,
            "product_type": item.product_type,
            "color": item.color,
            "target_group": item.target_group,
            "description": item.description,
        })

        chat_products.append(
            ChatProduct(
                product_id=item.product_id,
                name=item.name,
                product_type=item.product_type,
                color=item.color,
                material=None,
                image_path=item.image_path,
                score=item.score,
            )
        )

    # Step 3: Generate grounded answer via Qwen
    answer = llm_service.generate_answer(request.query, candidate_products)

    return ChatResponse(
        query=request.query,
        answer=answer,
        products=chat_products,
    )


@router.post(
    "/knowledge",
    response_model=KnowledgeChatResponse,
    summary="End-to-End Knowledge & Policy RAG QA (Task 2 + Task 3)",
    description=(
        "Ask questions about store policies, guidelines, warranty, FAQs in Vietnamese or English.\n\n"
        "Pipeline:\n"
        "1. **Knowledge Retrieval**: Hybrid (Dense E5 + BM25) search on store policy handbook.\n"
        "2. **Context Builder (Task 2)**: Neighbor expansion (±1 chunks), exact deduplication, adjacent chunk merging, token budgeting, citation tagging [1], [2]...\n"
        "3. **Prompt Builder (Task 3)**: Dynamically formats multi-language system prompt enforcing strict grounding and mandatory [n] citation tags.\n"
        "4. **LLM Generation**: Qwen generates an answer citing [n] tags; Web UI can convert citations into clickable links."
    ),
)
def chat_with_knowledge(
    request: KnowledgeChatRequest,
    knowledge_service: KnowledgeSearchService = Depends(get_knowledge_service),
    llm_service: LLMService = Depends(get_llm_service),
) -> KnowledgeChatResponse:
    search_output = knowledge_service.search(
        request.query,
        top_k=request.top_k,
        doc_id=request.doc_id,
        doc_type=request.doc_type,
        section_id=request.section_id,
        score_threshold=request.score_threshold,
        mode=request.mode,
        include_context=True,
        max_context_tokens=request.max_context_tokens,
        expand_neighbors=request.expand_neighbors,
    )

    context_str = search_output.context or ""
    answer = llm_service.generate_knowledge_answer(
        request.query,
        context_str,
        citations=search_output.citations,
    )

    return KnowledgeChatResponse(
        query=request.query,
        answer=answer,
        citations=search_output.citations,
        context_used=search_output.context,
        chunks=search_output.results,
        total_chunks=len(search_output.results),
    )


@router.post(
    "/generate",
    response_model=LLMGenerateResponse,
    summary="Standalone LLM Response Generation (Prompt / LLM Testing)",
    description=(
        "Dedicated standalone endpoint for Qwen LLM generation.\n"
        "Pass any arbitrary query and product list directly to test the LLM reasoning & response "
        "independently of the vector database."
    ),
)
def generate_llm_response(
    request: LLMGenerateRequest,
    llm_service: LLMService = Depends(get_llm_service),
) -> LLMGenerateResponse:
    answer = llm_service.generate_answer(request.query, request.products)
    return LLMGenerateResponse(
        query=request.query,
        answer=answer,
    )
