"""FastAPI dependency providers.

Heavy objects (Qdrant client, embedding model, LLM) are created once per process and
cached. Tests override these with `app.dependency_overrides`.
"""
from __future__ import annotations

from functools import lru_cache

from fastapi import Depends

from database.vector.knowledge_repository import KnowledgeVectorRepository
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client

from ..services.embedding_service import EmbeddingService, build_embedding_service
from ..services.knowledge_service import KnowledgeSearchService, build_knowledge_embedder
from ..services.llm_service import LLMService, build_llm_service
from ..services.retrieval_service import SearchService


@lru_cache
def get_product_repository() -> ProductVectorRepository:
    return ProductVectorRepository(get_qdrant_client())


@lru_cache
def get_embedding_service() -> EmbeddingService:
    return build_embedding_service()


@lru_cache
def get_llm_service() -> LLMService:
    return build_llm_service()


def get_search_service(
    repository: ProductVectorRepository = Depends(get_product_repository),
    embedder: EmbeddingService = Depends(get_embedding_service),
) -> SearchService:
    return SearchService(repository, embedder)



@lru_cache
def get_knowledge_repository() -> KnowledgeVectorRepository:
    return KnowledgeVectorRepository(get_qdrant_client())


@lru_cache
def get_knowledge_embedder():
    """Text encoder used by the knowledge base (AI-17); separate from the product one."""
    return build_knowledge_embedder()


def get_knowledge_service(
    repository: KnowledgeVectorRepository = Depends(get_knowledge_repository),
    embedder=Depends(get_knowledge_embedder),
) -> KnowledgeSearchService:
    return KnowledgeSearchService(repository, embedder)
