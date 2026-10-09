"""FastAPI dependency providers.

Heavy objects (Qdrant client, embedding model, LLM) are created once per process and
cached. Tests override these with `app.dependency_overrides`.
"""
from __future__ import annotations

from functools import lru_cache

from fastapi import Depends

<<<<<<< Updated upstream
=======
from ai.rag.core.query_router import (
    HybridQueryPlanner,
    LLMQueryPlanner,
    QueryPlanner,
    RuleBasedRouter,
)
from ai.rag.core.semantic_router import SemanticRouter, load_route_exemplars
from ai.rag.retrieval.reranker import build_reranker
<<<<<<< Updated upstream
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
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


@lru_cache
def get_knowledge_reranker():
    """Optional cross-encoder, loaded once only when KNOWLEDGE_RERANKER_ENABLED is true."""
    return build_reranker()


def get_knowledge_service(
    repository: KnowledgeVectorRepository = Depends(get_knowledge_repository),
    embedder=Depends(get_knowledge_embedder),
    reranker=Depends(get_knowledge_reranker),
) -> KnowledgeSearchService:
<<<<<<< Updated upstream
<<<<<<< Updated upstream
    return KnowledgeSearchService(repository, embedder)
=======
=======
>>>>>>> Stashed changes
    return KnowledgeSearchService(repository, embedder, reranker=reranker)


@lru_cache
def get_semantic_router() -> SemanticRouter:
    """Built once per process: the example embeddings are computed on first use."""
    settings = get_settings()
    path = Path(settings.rag_route_exemplars_path)
    return SemanticRouter(
        get_knowledge_embedder(),
        load_route_exemplars(path if path.is_absolute() else PROJECT_ROOT / path),
        top_k=settings.rag_semantic_top_k,
        margin=settings.rag_semantic_margin,
    )


def get_query_planner(llm: LLMService = Depends(get_llm_service)) -> QueryPlanner:
    """Query planner for /chat, chosen by RAG_QUERY_PLANNER (hybrid, llm, semantic, rules)."""
    settings = get_settings()
    if settings.rag_query_planner == "rules":
        return RuleBasedRouter()
    if settings.rag_query_planner == "semantic":
        return get_semantic_router()
    if settings.rag_query_planner == "hybrid":
        return HybridQueryPlanner(
            get_semantic_router(),
            llm,
            num_queries=settings.rag_multi_query_count,
            max_new_tokens=settings.rag_planner_max_new_tokens,
        )
    if settings.rag_query_planner != "llm":
        raise ValueError(
            f"Unknown RAG_QUERY_PLANNER {settings.rag_query_planner!r}; "
            "use 'hybrid', 'llm', 'semantic' or 'rules'"
        )
    return LLMQueryPlanner(
        llm,
        num_queries=settings.rag_multi_query_count,
        max_new_tokens=settings.rag_planner_max_new_tokens,
    )


def get_rag_chat_service(
    planner: QueryPlanner = Depends(get_query_planner),
    search_service: SearchService = Depends(get_search_service),
    knowledge_service: KnowledgeSearchService = Depends(get_knowledge_service),
    llm: LLMService = Depends(get_llm_service),
) -> RAGChatService:
    return RAGChatService(planner, search_service, knowledge_service, llm)
>>>>>>> Stashed changes
