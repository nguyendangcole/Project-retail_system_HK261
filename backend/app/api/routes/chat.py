"""Chat and LLM Answer Generation routes (AI Assistant).

Provides:
- POST /api/v1/chat: Routing + Multi-Query / RAG-Fusion retrieval + Qwen answer generation.
- POST /api/v1/chat/generate: Standalone LLM generation block for independent testing/custom contexts.
"""
from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, status

from ...schemas.chat import (
    ChatRequest,
    ChatResponse,
    LLMGenerateRequest,
    LLMGenerateResponse,
)
from ...schemas.search import ErrorResponse
from ...services.llm_service import LLMService
from ...services.rag_service import RAGChatService
from ..dependencies import get_llm_service, get_rag_chat_service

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
    summary="End-to-End Chat & Shopping Assistant (Routing + RAG-Fusion + Qwen)",
    description=(
        "Full retail assistant pipeline:\n"
        "1. **Routing + Multi-Query**: one Qwen call classifies the message "
        "(product | policy | mixed | chitchat) and rewrites it into several search queries "
        "(English for the catalog, Vietnamese for the handbook). Keyword rules take over "
        "when the LLM output is not valid JSON.\n"
        "2. **RAG-Fusion**: every query variant is searched - products via FashionSigLIP, "
        "policies via the knowledge base - and the ranked lists are fused with RRF.\n"
        "3. Qwen writes an answer grounded only on the retrieved products and policy "
        "excerpts, citing excerpts as [n] (`sources[n-1]`).\n"
        "4. Returns the answer, the plan (`plan`), product cards and policy sources."
    ),
)
def chat_with_assistant(
    request: ChatRequest,
    chat_service: RAGChatService = Depends(get_rag_chat_service),
) -> ChatResponse:
    return chat_service.chat(request.query, top_k=request.top_k)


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
