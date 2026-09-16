"""Unit tests for direct multimodal search (AI-16/AI-17)."""
from __future__ import annotations

import io
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.api import dependencies
from backend.app.main import app
from backend.app.services.embedding_service import UnavailableEmbeddingService
from database.vector.product_repository import ProductHit

DIM = 768


def _payload(sku: str, product_type: str, color_family: str, gender: str) -> dict:
    return {
        "sku": sku,
        "article_id": "0000000001",
        "product_type": product_type,
        "category": "Full body",
        "gender": gender,
        "color_family": color_family,
        "pattern": "Solid",
        "material": "Jersey",
        "fit": None,
        "season": "All season",
        "image_path": f"anh_san_pham/{sku}.jpg",
    }


class FakeEmbedder:
    def __init__(self) -> None:
        self.text_calls: list[str] = []
        self.image_calls: list[int] = []

    def encode_text(self, text: str):
        self.text_calls.append(text)
        return [0.1] * DIM

    def encode_image(self, image_bytes: bytes):
        self.image_calls.append(len(image_bytes))
        return [0.2] * DIM


class FakeRepository:
    def __init__(self, hits: list[ProductHit]) -> None:
        self._hits = hits
        self.calls: list[str] = []

    def search_text_vector(self, vector, *, top_k=10, product_filter=None):
        self.calls.append("text")
        assert len(vector) == DIM
        return list(self._hits)[:top_k]

    def search_image_vector(self, vector, *, top_k=10, product_filter=None):
        self.calls.append("image")
        assert len(vector) == DIM
        return list(self._hits)[:top_k]


@pytest.fixture
def hits() -> list[ProductHit]:
    return [
        ProductHit(1, 0.91, _payload("SP00001", "Dress", "Red", "Women")),
        ProductHit(2, 0.85, _payload("SP00002", "Dress", "Black", "Women")),
        ProductHit(3, 0.80, _payload("SP00003", "Shirt", "Blue", "Men")),
    ]


@pytest.fixture
def client(hits):
    embedder = FakeEmbedder()
    repo = FakeRepository(hits)
    app.dependency_overrides[dependencies.get_embedding_service] = lambda: embedder
    app.dependency_overrides[dependencies.get_product_repository] = lambda: repo
    test_client = TestClient(app)
    test_client.embedder = embedder  # type: ignore[attr-defined]
    test_client.repo = repo  # type: ignore[attr-defined]
    yield test_client
    app.dependency_overrides.clear()


def _png_bytes(size=(64, 64), fmt="PNG") -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, (200, 30, 30)).save(buf, format=fmt)
    return buf.getvalue()


# --- AI-16 Direct Text Search ---


def test_text_search_direct_returns_products(client):
    r = client.post(
        "/api/v1/search/text",
        json={"query": "I’m looking for a short black leather dress with a belt for women", "top_k": 5},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 3
    assert body["results"][0]["product_id"] == "SP00001"
    assert body["results"][0]["score"] == 0.91
    # Full exact query passed directly into Text Encoder
    assert client.embedder.text_calls == ["I’m looking for a short black leather dress with a belt for women"]


def test_text_search_respects_top_k(client):
    r = client.post("/api/v1/search/text", json={"query": "anything", "top_k": 2})
    assert r.json()["total"] == 2


# --- AI-19 validation ---


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"query": ""},
        {"query": "   "},
        {"query": "x" * 501},
        {"query": "dress", "top_k": 0},
        {"query": "dress", "top_k": 51},
        {"query": "dress", "top_k": "ten"},
    ],
)
def test_text_search_rejects_invalid_body(client, payload):
    r = client.post("/api/v1/search/text", json=payload)
    assert r.status_code == 422
    body = r.json()
    assert body["error"]["code"] == "validation_error"
    assert isinstance(body["error"]["details"], list) and body["error"]["details"]
    assert "field" in body["error"]["details"][0]


# --- AI-17 Direct Image Search ---


def test_image_search_returns_products(client):
    r = client.post(
        "/api/v1/search/image",
        files={"file": ("q.png", _png_bytes(), "image/png")},
        data={"top_k": "2"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["content_type"] == "image/png"
    assert body["filename"] == "q.png"
    assert body["total"] == 2
    assert client.repo.calls == ["image"]
    assert client.embedder.image_calls and client.embedder.image_calls[0] > 0


def test_image_search_rejects_wrong_content_type(client):
    r = client.post("/api/v1/search/image", files={"file": ("q.txt", b"hello", "text/plain")})
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "invalid_image"
    assert "allowed" in r.json()["error"]["details"]


def test_image_search_rejects_corrupt_image(client):
    r = client.post("/api/v1/search/image", files={"file": ("q.jpg", b"not-an-image", "image/jpeg")})
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "invalid_image"


def test_image_search_trusts_real_format_over_declared_type(client):
    r = client.post("/api/v1/search/image", files={"file": ("q.jpg", _png_bytes(), "image/jpeg")})
    assert r.status_code == 200
    assert r.json()["content_type"] == "image/png"


def test_image_search_rejects_oversized_image(client, monkeypatch):
    from backend.app.core import config

    settings = config.get_settings()
    monkeypatch.setattr(settings, "upload_max_image_bytes", 100)
    r = client.post("/api/v1/search/image", files={"file": ("q.png", _png_bytes(), "image/png")})
    assert r.status_code == 400
    assert r.json()["error"]["details"]["max_bytes"] == 100


def test_image_search_rejects_bad_top_k(client):
    r = client.post(
        "/api/v1/search/image",
        files={"file": ("q.png", _png_bytes(), "image/png")},
        data={"top_k": "0"},
    )
    assert r.status_code == 422


# --- Embedding service missing -> 503 ---


def test_returns_503_when_embedding_service_unavailable(client):
    app.dependency_overrides[dependencies.get_embedding_service] = (
        lambda: UnavailableEmbeddingService("model not installed")
    )
    r = client.post("/api/v1/search/text", json={"query": "red dress"})
    assert r.status_code == 503
    body = r.json()["error"]
    assert body["code"] == "service_unavailable"
    assert body["details"]["reason"] == "model not installed"


# --- AI-20 Swagger ---


def test_openapi_documents_endpoints_with_examples(client):
    spec = client.get("/openapi.json").json()
    for path in ("/api/v1/search/text", "/api/v1/search/image"):
        assert path in spec["paths"]
        assert "post" in spec["paths"][path]

    schemas = spec["components"]["schemas"]
    assert "examples" in schemas["TextSearchRequest"]
    assert "examples" in schemas["TextSearchResponse"]
    assert "examples" in schemas["ErrorResponse"]
    text_op = spec["paths"]["/api/v1/search/text"]["post"]
    assert "422" in text_op["responses"] and "503" in text_op["responses"]
    image_op = spec["paths"]["/api/v1/search/image"]["post"]
    assert "400" in image_op["responses"]
