"""Unit tests for the knowledge retrieval endpoint (AI-20).

Fakes stand in for the text encoder and Qdrant, so the suite runs without Docker and
without model weights.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.app.api import dependencies
from backend.app.main import app
from backend.app.services.knowledge_service import UnavailableTextEmbedder
from database.vector.knowledge_repository import KnowledgeFilter, KnowledgeHit

DIM = 768
PATH = "/api/v1/search/knowledge"


def _payload(chunk_id: str, section_id: str, content_type: str = "text") -> dict:
    return {
        "chunk_id": chunk_id,
        "doc_id": "moda-policy-v1",
        "doc_title": "So tay chinh sach MODA Store",
        "source": "so_tay_chinh_sach_cua_hang.pdf",
        "section_id": section_id,
        "section_title": "Thoi han doi tra",
        "heading_path": ["So tay chinh sach", "2. Chinh sach doi tra", f"{section_id} Thoi han doi tra"],
        "content_type": content_type,
        "content": "Hang nguyen gia: 30 ngay.",
        "char_count": 25,
    }


class FakeEmbedder:
    def __init__(self) -> None:
        self.queries: list[str] = []

    @property
    def dimension(self) -> int:
        return DIM

    def encode_query(self, text: str):
        self.queries.append(text)
        return [0.1] * DIM

    def encode_passages(self, texts):
        return [[0.1] * DIM for _ in texts]


class FakeRepository:
    def __init__(self, hits: list[KnowledgeHit]) -> None:
        self._hits = hits
        self.last_filter: KnowledgeFilter | None = None
        self.last_top_k: int | None = None
        self.last_threshold: float | None = None

    def search(self, vector, *, top_k=5, knowledge_filter=None, score_threshold=None):
        assert len(vector) == DIM
        self.last_filter = knowledge_filter
        self.last_top_k = top_k
        self.last_threshold = score_threshold
        return list(self._hits)[:top_k]


class ExplodingRepository:
    def search(self, *args, **kwargs):
        raise RuntimeError("Collection `knowledge_chunks` doesn't exist")


@pytest.fixture
def hits() -> list[KnowledgeHit]:
    return [
        KnowledgeHit(point_id="p1", score=0.912345, payload=_payload("moda-policy-v1::2.1#0", "2.1", "table")),
        KnowledgeHit(point_id="p2", score=0.834567, payload=_payload("moda-policy-v1::10#2", "10", "faq")),
    ]


@pytest.fixture
def client(hits):
    repository = FakeRepository(hits)
    embedder = FakeEmbedder()
    app.dependency_overrides[dependencies.get_knowledge_repository] = lambda: repository
    app.dependency_overrides[dependencies.get_knowledge_embedder] = lambda: embedder
    with TestClient(app) as test_client:
        test_client.repository = repository  # type: ignore[attr-defined]
        test_client.embedder = embedder  # type: ignore[attr-defined]
        yield test_client
    app.dependency_overrides.clear()


def test_returns_top_k_chunks_with_context(client):
    response = client.post(PATH, json={"query": "  Hang giam gia co duoc doi tra khong?  ", "top_k": 2})
    assert response.status_code == 200
    body = response.json()

    assert body["query"] == "Hang giam gia co duoc doi tra khong?"  # whitespace normalised
    assert body["total"] == 2
    assert body["collection"] == "knowledge_chunks"

    first = body["results"][0]
    assert first["chunk_id"] == "moda-policy-v1::2.1#0"
    assert first["section_id"] == "2.1"
    assert first["content_type"] == "table"
    assert first["score"] == 0.9123  # rounded to 4 decimals
    assert first["breadcrumb"].endswith("2.1 Thoi han doi tra")
    assert client.embedder.queries == ["Hang giam gia co duoc doi tra khong?"]


def test_filters_are_forwarded_to_qdrant(client):
    response = client.post(
        PATH,
        json={
            "query": "gia giat ao so mi",
            "top_k": 3,
            "doc_id": "moda-policy-v1",
            "section_id": "4.1",
            "content_types": ["table"],
            "score_threshold": 0.3,
        },
    )
    assert response.status_code == 200
    applied = client.repository.last_filter
    assert applied is not None
    assert applied.doc_id == "moda-policy-v1"
    assert applied.section_id == "4.1"
    assert tuple(applied.content_types) == ("table",)
    assert client.repository.last_top_k == 3
    assert client.repository.last_threshold == 0.3


def test_no_filter_is_sent_when_none_requested(client):
    client.post(PATH, json={"query": "chinh sach bao hanh"})
    assert client.repository.last_filter is None
    assert client.repository.last_top_k == 5  # KNOWLEDGE_SEARCH_DEFAULT_TOP_K


def test_ticket_alias_path_works(client):
    response = client.post("/api/v1/search_knowledge", json={"query": "bao hanh bao lau"})
    assert response.status_code == 200
    assert response.json()["total"] == 2


@pytest.mark.parametrize(
    "body",
    [
        {"query": ""},
        {"query": "   "},
        {"query": "hop le", "top_k": 0},
        {"query": "hop le", "top_k": 50},
        {"top_k": 3},
    ],
)
def test_invalid_requests_are_rejected(client, body):
    assert client.post(PATH, json=body).status_code == 422


def test_missing_collection_returns_503(hits):
    app.dependency_overrides[dependencies.get_knowledge_repository] = lambda: ExplodingRepository()
    app.dependency_overrides[dependencies.get_knowledge_embedder] = lambda: FakeEmbedder()
    with TestClient(app) as test_client:
        response = test_client.post(PATH, json={"query": "doi tra"})
    app.dependency_overrides.clear()

    assert response.status_code == 503
    error = response.json()["error"]
    assert error["code"] == "collection_not_ready"
    assert "index_knowledge" in error["details"]["hint"]


def test_missing_embedding_model_returns_503():
    app.dependency_overrides[dependencies.get_knowledge_repository] = lambda: FakeRepository([])
    app.dependency_overrides[dependencies.get_knowledge_embedder] = lambda: UnavailableTextEmbedder(
        "transformers not installed"
    )
    with TestClient(app) as test_client:
        response = test_client.post(PATH, json={"query": "doi tra"})
    app.dependency_overrides.clear()

    assert response.status_code == 503
    error = response.json()["error"]
    assert error["code"] == "service_unavailable"
    assert error["details"]["setting"] == "KNOWLEDGE_EMBEDDING_IMPL"


def test_endpoint_is_documented_in_swagger():
    schema = app.openapi()
    assert PATH in schema["paths"]
    operation = schema["paths"][PATH]["post"]
    assert operation["tags"] == ["Knowledge Base (RAG)"]
    assert "503" in operation["responses"]
    request_schema = schema["components"]["schemas"]["KnowledgeSearchRequest"]
    assert request_schema["examples"]
