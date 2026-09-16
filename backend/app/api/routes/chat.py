"""Chat and LLM Answer Generation routes (AI Assistant).

Provides:
- POST /api/v1/chat: End-to-End automated multimodal retrieval + Qwen answer generation.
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
    LLMGenerateRequest,
    LLMGenerateResponse,
)
from ...schemas.search import ErrorResponse
from ...services.llm_service import LLMService
from ...services.retrieval_service import SearchService
from ..dependencies import get_llm_service, get_search_service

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
        "Full retail assistant pipeline:\n"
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
        # Context dict for Qwen (only non-sensitive metadata)
        candidate_products.append({
            "sku": item.product_id,
            "name": item.name,
            "product_type": item.product_type,
            "color": item.color,
            "target_group": item.target_group,
            "description": item.description,
        })

        # Product card for API response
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
