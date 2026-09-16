"""Qdrant repository for product_embeddings (AI-14 / AI-15).

This is the only module that talks to Qdrant for product retrieval. Routes call
services, services call this repository - routes never touch Qdrant directly.
"""
from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from typing import Any

from qdrant_client import QdrantClient, models

from backend.app.core.config import Settings, get_settings
from database.vector.collections import create_product_collection
from database.vector.schemas import ProductVectorPoint


@dataclass(frozen=True)
class ProductFilter:
    """Structured constraints applied as a Qdrant payload filter.

    Every field maps to a keyword payload index defined in AI-04. A list value means
    "match any of these" (used for gender -> target_group expansion).
    """

    product_type: str | None = None
    color: str | None = None
    target_groups: Sequence[str] = field(default_factory=tuple)
    pattern: str | None = None

    def is_empty(self) -> bool:
        return not (self.product_type or self.color or self.target_groups or self.pattern)

    def to_qdrant(self) -> models.Filter | None:
        """Translate into a Qdrant Filter, or None when no constraint is set."""
        must: list[models.Condition] = []
        if self.product_type:
            must.append(
                models.FieldCondition(
                    key="product_type", match=models.MatchValue(value=self.product_type)
                )
            )
        if self.color:
            must.append(
                models.FieldCondition(
                    key="color_master", match=models.MatchValue(value=self.color)
                )
            )
        if self.pattern:
            must.append(
                models.FieldCondition(key="pattern", match=models.MatchValue(value=self.pattern))
            )
        if self.target_groups:
            must.append(
                models.FieldCondition(
                    key="target_group", match=models.MatchAny(any=list(self.target_groups))
                )
            )
        return models.Filter(must=must) if must else None


@dataclass(frozen=True)
class ProductHit:
    """One retrieval result: the Qdrant score plus the stored payload."""

    point_id: int
    score: float
    payload: dict[str, Any]


class ProductVectorRepository:
    """CRUD + similarity search over the product_embeddings collection."""

    def __init__(self, client: QdrantClient, settings: Settings | None = None) -> None:
        self._client = client
        self._settings = settings or get_settings()

    @property
    def collection_name(self) -> str:
        return self._settings.qdrant_collection_name

    # --- schema -----------------------------------------------------------------

    def create_collection(self, *, recreate: bool = False) -> bool:
        """Create the collection and payload indexes (delegates to AI-04)."""
        return create_product_collection(self._client, settings=self._settings, recreate=recreate)

    # --- write ------------------------------------------------------------------

    def upsert_products(self, points: Iterable[ProductVectorPoint], *, batch_size: int = 64) -> int:
        """Upsert product points in batches. Returns the number of points written."""
        settings = self._settings
        batch: list[models.PointStruct] = []
        written = 0

        def flush() -> None:
            nonlocal written
            if not batch:
                return
            self._client.upsert(collection_name=self.collection_name, points=batch, wait=True)
            written += len(batch)
            batch.clear()

        for point in points:
            batch.append(
                models.PointStruct(
                    id=point.point_id,
                    vector={
                        settings.qdrant_image_vector_name: point.image_vector,
                        settings.qdrant_text_vector_name: point.text_vector,
                    },
                    payload=point.payload.model_dump(),
                )
            )
            if len(batch) >= batch_size:
                flush()
        flush()
        return written

    def upsert_product(self, point: ProductVectorPoint) -> None:
        """Convenience wrapper for a single product."""
        self.upsert_products([point])

    # --- read -------------------------------------------------------------------

    def search_text_vector(
        self,
        vector: Sequence[float],
        *,
        top_k: int = 10,
        product_filter: ProductFilter | None = None,
    ) -> list[ProductHit]:
        """Nearest neighbours in the text_vector space (text -> product)."""
        return self._search(self._settings.qdrant_text_vector_name, vector, top_k, product_filter)

    def search_image_vector(
        self,
        vector: Sequence[float],
        *,
        top_k: int = 10,
        product_filter: ProductFilter | None = None,
    ) -> list[ProductHit]:
        """Nearest neighbours in the image_vector space (image -> product)."""
        return self._search(self._settings.qdrant_image_vector_name, vector, top_k, product_filter)

    def count(self) -> int:
        return self._client.count(collection_name=self.collection_name, exact=True).count

    def _search(
        self,
        vector_name: str,
        vector: Sequence[float],
        top_k: int,
        product_filter: ProductFilter | None,
    ) -> list[ProductHit]:
        expected = self._settings.embedding_dimension
        if len(vector) != expected:
            raise ValueError(
                f"Query vector has {len(vector)} dimensions, collection expects {expected}"
            )

        response = self._client.query_points(
            collection_name=self.collection_name,
            query=list(vector),
            using=vector_name,
            query_filter=product_filter.to_qdrant() if product_filter else None,
            limit=top_k,
            with_payload=True,
        )
        return [
            ProductHit(point_id=int(point.id), score=float(point.score), payload=point.payload or {})
            for point in response.points
        ]
