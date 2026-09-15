"""Debug endpoints for development and sanity-checking AI models."""
from __future__ import annotations

import math
from typing import Any
from fastapi import APIRouter, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field

from ai.multimodal.encoders import get_embedding_service

router = APIRouter(prefix="/debug", tags=["Debug / AI Diagnostics"])


class TextEmbeddingDebugRequest(BaseModel):
    text: str = Field(..., min_length=1, description="Text description to encode (e.g. 'black oversized t-shirt')")


class EmbeddingDebugResponse(BaseModel):
    model: str
    dimension: int
    device: str
    l2_norm: float
    vector_length: int
    sample_vector_head: list[float] = Field(description="First 5 values of the embedding for verification")


@router.post(
    "/embedding/text",
    response_model=EmbeddingDebugResponse,
    summary="Encode text and return embedding diagnostics",
)
def debug_text_embedding(payload: TextEmbeddingDebugRequest) -> EmbeddingDebugResponse:
    try:
        service = get_embedding_service()
        vector = service.encode_text(payload.text)
        norm = math.sqrt(sum(x * x for x in vector))

        return EmbeddingDebugResponse(
            model=service.model_name,
            dimension=service.dimension,
            device=str(service.device),
            l2_norm=round(norm, 6),
            vector_length=len(vector),
            sample_vector_head=[round(x, 6) for x in vector[:5]],
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Embedding error: {e}")


@router.post(
    "/embedding/image",
    response_model=EmbeddingDebugResponse,
    summary="Upload image and return embedding diagnostics",
)
async def debug_image_embedding(file: UploadFile = File(...)) -> EmbeddingDebugResponse:
    try:
        service = get_embedding_service()
        contents = await file.read()
        if not contents:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

        vector = service.encode_image(contents)
        norm = math.sqrt(sum(x * x for x in vector))

        return EmbeddingDebugResponse(
            model=service.model_name,
            dimension=service.dimension,
            device=str(service.device),
            l2_norm=round(norm, 6),
            vector_length=len(vector),
            sample_vector_head=[round(x, 6) for x in vector[:5]],
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Image embedding error: {e}")
