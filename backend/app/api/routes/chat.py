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
    summary="End-to-End Chat & Shopping Assistant (RAG-Fusion + Qwen)",
    description=(
        "Full retail assistant pipeline:\n"
        "1. Receives customer natural-language query.\n"
        "2. Routes and rewrites queries for product catalog and/or policy handbook.\n"
        "3. Retrieves relevant products/knowledge chunks from Qdrant.\n"
        "4. Prompts Qwen LLM to generate an objective, grounded answer.\n"
        "5. Returns the generated answer, plan, product cards, and policy citations."
    ),
)
def chat_with_assistant(
    request: ChatRequest,
    rag_service: RAGChatService = Depends(get_rag_chat_service),
) -> ChatResponse:
    return rag_service.chat(request.query, top_k=request.top_k)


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
