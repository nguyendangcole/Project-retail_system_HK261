"""FastAPI dependency providers.

Heavy objects (Qdrant client, embedding model, LLM) are created once per process and
cached. Tests override these with `app.dependency_overrides`.
"""
from __future__ import annotations

from functools import lru_cache

from fastapi import Depends

from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client

from ..services.embedding_service import EmbeddingService, build_embedding_service
from ..services.query_understanding_service import (
    QueryUnderstandingService,
    build_query_understanding_service,
)
from ..services.retrieval_service import SearchService


@lru_cache
def get_product_repository() -> ProductVectorRepository:
    return ProductVectorRepository(get_qdrant_client())


@lru_cache
def get_embedding_service() -> EmbeddingService:
    return build_embedding_service()


@lru_cache
def get_query_understanding_service() -> QueryUnderstandingService:
    return build_query_understanding_service()


def get_search_service(
    repository: ProductVectorRepository = Depends(get_product_repository),
    embedder: EmbeddingService = Depends(get_embedding_service),
    query_understanding: QueryUnderstandingService = Depends(get_query_understanding_service),
) -> SearchService:
    return SearchService(repository, embedder, query_understanding)
