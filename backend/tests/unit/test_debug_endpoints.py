"""Unit tests for FastAPI debug embedding endpoints."""
import io
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.api.routes import debug as debug_route
from backend.app.main import app


@pytest.fixture
def client(monkeypatch):
    class StubEmbeddingService:
        model_name = "Marqo/marqo-fashionSigLIP"
        dimension = 768
        device = "cpu"

        @staticmethod
        def encode_text(text: str) -> list[float]:
            if not text.strip():
                raise ValueError("Text must not be empty")
            return [1.0] + [0.0] * 767

        @staticmethod
        def encode_image(_: bytes) -> list[float]:
            return [1.0] + [0.0] * 767

    monkeypatch.setattr(debug_route, "get_embedding_service", lambda: StubEmbeddingService())
    monkeypatch.setattr(
        debug_route,
        "_sync_with_qdrant",
        lambda **_: debug_route.QdrantSyncInfo(
            connected=False,
            collection_name="product_embeddings",
            total_points_in_collection=0,
            status_message="Qdrant skipped in unit test.",
        ),
    )
    return TestClient(app)


def test_debug_text_embedding_endpoint(client):
    response = client.post(
        "/api/v1/debug/embedding/text",
        json={"text": "elegant evening red dress", "upsert_to_qdrant": False},
    )
    assert response.status_code == 200
    data = response.json()

    assert data["model"] == "Marqo/marqo-fashionSigLIP"
    assert data["dimension"] == 768
    assert data["vector_length"] == 768
    assert abs(data["l2_norm"] - 1.0) < 1e-4
    assert len(data["sample_vector_head"]) == 5
    assert "qdrant" in data
    assert data["qdrant"]["collection_name"] == "product_embeddings"


def test_debug_text_embedding_empty_text(client):
    response = client.post(
        "/api/v1/debug/embedding/text",
        json={"text": "   "},
    )
    assert response.status_code == 400


def test_debug_image_embedding_endpoint(client):
    img = Image.new("RGB", (64, 64), color=(255, 0, 0))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    buf.seek(0)

    response = client.post(
        "/api/v1/debug/embedding/image",
        files={"file": ("red_square.jpg", buf, "image/jpeg")},
        data={"upsert_to_qdrant": "false"},
    )
    assert response.status_code == 200
    data = response.json()

    assert data["model"] == "Marqo/marqo-fashionSigLIP"
    assert data["dimension"] == 768
    assert data["vector_length"] == 768
    assert abs(data["l2_norm"] - 1.0) < 1e-4
    assert len(data["sample_vector_head"]) == 5
    assert "qdrant" in data

