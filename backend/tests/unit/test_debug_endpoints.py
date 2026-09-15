"""Unit tests for FastAPI debug embedding endpoints."""
import io
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.main import app


@pytest.fixture
def client():
    return TestClient(app)


def test_debug_text_embedding_endpoint(client):
    response = client.post(
        "/api/v1/debug/embedding/text",
        json={"text": "elegant evening red dress"},
    )
    assert response.status_code == 200
    data = response.json()

    assert data["model"] == "Marqo/marqo-fashionSigLIP"
    assert data["dimension"] == 768
    assert data["vector_length"] == 768
    assert abs(data["l2_norm"] - 1.0) < 1e-4
    assert len(data["sample_vector_head"]) == 5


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
    )
    assert response.status_code == 200
    data = response.json()

    assert data["model"] == "Marqo/marqo-fashionSigLIP"
    assert data["dimension"] == 768
    assert data["vector_length"] == 768
    assert abs(data["l2_norm"] - 1.0) < 1e-4
    assert len(data["sample_vector_head"]) == 5
