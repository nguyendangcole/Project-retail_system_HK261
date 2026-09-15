"""Search orchestration for AI-16 (/search/text) and AI-17 (/search/image).

Flow (text):  query -> QueryUnderstanding -> filters + EmbeddingService.encode_text
              -> ProductVectorRepository.search_text_vector -> ProductResult[]
Flow (image): bytes -> validate -> EmbeddingService.encode_image
              -> ProductVectorRepository.search_image_vector -> ProductResult[]
"""
from __future__ import annotations

import io
import logging

from PIL import Image, UnidentifiedImageError

from database.vector.product_repository import ProductFilter, ProductHit, ProductVectorRepository

from ..core.config import Settings, get_settings
from ..core.exceptions import InvalidImageError
from ..schemas.search import (
    AppliedFilters,
    ImageSearchResponse,
    InterpretedQuery,
    ProductResult,
    TextSearchResponse,
)
from .embedding_service import EmbeddingService
from .query_understanding_service import QueryUnderstandingService, intent_to_filter

logger = logging.getLogger(__name__)


def hit_to_result(hit: ProductHit) -> ProductResult:
    p = hit.payload
    return ProductResult(
        product_id=str(p.get("sku", hit.point_id)),
        article_id=str(p.get("article_id", "")),
        name=str(p.get("product_name") or p.get("prod_name") or ""),
        product_type=str(p.get("product_type", "")),
        color=str(p.get("color") or p.get("color_family", "")),
        target_group=str(p.get("gender") or p.get("target_group", "")),
        image_path=str(p.get("image_path", "")),
        score=round(hit.score, 4),
        description=str(p.get("description") or p.get("caption", "")),
    )


def validate_image(
    data: bytes, content_type: str | None, *, settings: Settings | None = None
) -> tuple[str, int, int]:
    """Check size, declared type and that the bytes decode as an image (AI-19).

    Returns (normalised_content_type, width, height). Raises InvalidImageError.
    """
    settings = settings or get_settings()
    allowed = settings.upload_allowed_image_types

    if not data:
        raise InvalidImageError("Uploaded file is empty")
    if len(data) > settings.upload_max_image_bytes:
        raise InvalidImageError(
            "Image exceeds the maximum allowed size",
            details={"max_bytes": settings.upload_max_image_bytes, "received_bytes": len(data)},
        )
    if content_type not in allowed:
        raise InvalidImageError(
            f"Unsupported content type {content_type!r}", details={"allowed": list(allowed)}
        )

    try:
        with Image.open(io.BytesIO(data)) as img:
            img.verify()  # cheap corruption check without full decode
        with Image.open(io.BytesIO(data)) as img:
            width, height = img.size
            fmt = (img.format or "").lower()
    except (UnidentifiedImageError, OSError) as exc:
        raise InvalidImageError("File is not a valid image", details={"reason": str(exc)}) from exc

    detected = {"jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp"}.get(fmt)
    if detected is None:
        raise InvalidImageError(
            f"Unsupported image format {fmt or 'unknown'!r}", details={"allowed": list(allowed)}
        )
    if width < 16 or height < 16:
        raise InvalidImageError(
            "Image is too small", details={"min_side": 16, "width": width, "height": height}
        )
    return detected, width, height


class SearchService:
    def __init__(
        self,
        repository: ProductVectorRepository,
        embedder: EmbeddingService,
        settings: Settings | None = None,
    ) -> None:
        self._repo = repository
        self._embedder = embedder
        self._settings = settings or get_settings()

    # --- Pure Direct Semantic Search ---

    def search_text(self, query: str, *, top_k: int) -> TextSearchResponse:
        """Direct text-to-vector semantic retrieval.

        Pipeline:
            User query -> FashionSigLIP Text Encoder -> 768-d embedding -> Qdrant Cosine search -> Top-K
        """
        vector = self._embedder.encode_text(query)
        hits = self._repo.search_text_vector(vector, top_k=top_k, product_filter=None)

        return TextSearchResponse(
            query=query,
            results=[hit_to_result(h) for h in hits],
            total=len(hits),
        )

    # --- AI-17 -------------------------------------------------------------------

    def search_image(
        self, data: bytes, *, filename: str, content_type: str | None, top_k: int
    ) -> ImageSearchResponse:
        normalised_type, _, _ = validate_image(data, content_type, settings=self._settings)
        vector = self._embedder.encode_image(data)
        hits = self._repo.search_image_vector(vector, top_k=top_k)
        return ImageSearchResponse(
            filename=filename,
            content_type=normalised_type,
            results=[hit_to_result(h) for h in hits],
            total=len(hits),
        )
