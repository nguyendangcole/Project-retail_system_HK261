"""Product search endpoints: AI-16 (text) and AI-17 (image)."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile

from ...core.config import get_settings
from ...schemas.search import ErrorResponse, ImageSearchResponse, TextSearchRequest, TextSearchResponse
from ...services.retrieval_service import SearchService
from ..dependencies import get_search_service

router = APIRouter(prefix="/search", tags=["Search"])

_ERROR_RESPONSES = {
    422: {"model": ErrorResponse, "description": "Validation error"},
    503: {
        "model": ErrorResponse,
        "description": "Embedding model or vector database unavailable",
    },
}


@router.post(
    "/text",
    response_model=TextSearchResponse,
    summary="Direct text-to-product semantic search",
    description=(
        "Search the catalog with direct natural-language query embedding.\n\n"
        "Pipeline: **User Query** → **FashionSigLIP Text Encoder** → **Query Embedding (768-d)** → "
        "**Qdrant Cosine Similarity (`fashion_text`)** → **Top-K Products**.\n\n"
        "Pure direct multimodal semantic search without filter extraction or query rewriting."
    ),
    responses=_ERROR_RESPONSES,
)
def search_text(
    body: TextSearchRequest,
    service: SearchService = Depends(get_search_service),
) -> TextSearchResponse:
    return service.search_text(body.query, top_k=body.top_k)


@router.post(
    "/image",
    response_model=ImageSearchResponse,
    summary="Image-to-product search",
    description=(
        "Upload a photo and get visually similar catalog products.\n\n"
        "Pipeline: upload → **validation** (JPEG/PNG/WebP, ≤ 5 MB, decodable) → "
        "**image embedding** → Qdrant `image_vector` search → top-K products.\n\n"
        "No LLM is involved in this sprint."
    ),
    responses={
        **_ERROR_RESPONSES,
        400: {"model": ErrorResponse, "description": "Invalid image"},
    },
)
async def search_image(
    file: Annotated[UploadFile, File(description="Query image (JPEG, PNG or WebP, max 5 MB).")],
    top_k: Annotated[int, Form(ge=1, le=50, description="Number of products to return (1-50).")] = 10,
    service: SearchService = Depends(get_search_service),
) -> ImageSearchResponse:
    settings = get_settings()
    # Read at most limit+1 bytes so an oversized upload never fills memory.
    data = await file.read(settings.upload_max_image_bytes + 1)
    return service.search_image(
        data,
        filename=file.filename or "upload",
        content_type=file.content_type,
        top_k=top_k,
    )
