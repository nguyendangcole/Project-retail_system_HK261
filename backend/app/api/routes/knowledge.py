"""Knowledge retrieval endpoint (AI-20).

`POST /api/v1/search/knowledge` - semantic search over the store's policy / FAQ documents.
`POST /api/v1/search_knowledge` is kept as an alias for the ticket's original path.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends

from ...schemas.knowledge import KnowledgeSearchRequest, KnowledgeSearchResponse
from ...schemas.search import ErrorResponse
from ...services.knowledge_service import KnowledgeSearchService
from ..dependencies import get_knowledge_service

router = APIRouter(tags=["Knowledge Base (RAG)"])

_ERROR_RESPONSES = {
    422: {"model": ErrorResponse, "description": "Validation error"},
    503: {
        "model": ErrorResponse,
        "description": "Text embedding model or knowledge_chunks collection unavailable",
    },
}

_DESCRIPTION = (
    "Retrieve the passages of the store handbook that answer a customer question.\n\n"
    "Pipeline (`mode=hybrid`, default): **question** → **e5 query embedding** "
    "(`intfloat/multilingual-e5-base`) → dense search, and **question** → **BM25 terms** → "
    "sparse search, both over `knowledge_chunks` → **Reciprocal Rank Fusion** → **Top-K chunks**. "
    "BM25 catches exact tokens the embedding blurs (`trả góp 0%`, `30.000 đ`) and accepts "
    "questions typed without diacritics. `mode=dense` / `mode=sparse` run one branch; each "
    "result reports its rank in both branches (`dense_rank`, `sparse_rank`).\n\n"
    "Each chunk carries its heading breadcrumb (`section_id`, `breadcrumb`), so the answer layer "
    "can ground and cite the policy it used. Optional payload filters: `doc_id`, `doc_type`, "
    "`section_id`, `content_types` (`text` | `table` | `list` | `faq`)."
)


@router.post(
    "/search/knowledge",
    response_model=KnowledgeSearchResponse,
    summary="Hybrid (dense + BM25) search over store policy / FAQ documents",
    description=_DESCRIPTION,
    responses=_ERROR_RESPONSES,
)
def search_knowledge(
    body: KnowledgeSearchRequest,
    service: KnowledgeSearchService = Depends(get_knowledge_service),
) -> KnowledgeSearchResponse:
    return service.search(
        body.query,
        top_k=body.top_k,
        doc_id=body.doc_id,
        doc_type=body.doc_type,
        section_id=body.section_id,
        content_types=body.content_types,
        score_threshold=body.score_threshold,
        mode=body.mode,
    )


@router.post(
    "/search_knowledge",
    response_model=KnowledgeSearchResponse,
    summary="Alias of /search/knowledge (AI-20 ticket path)",
    include_in_schema=False,
    responses=_ERROR_RESPONSES,
)
def search_knowledge_alias(
    body: KnowledgeSearchRequest,
    service: KnowledgeSearchService = Depends(get_knowledge_service),
) -> KnowledgeSearchResponse:
    return search_knowledge(body, service)
