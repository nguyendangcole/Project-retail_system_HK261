"""Unit tests for product ingestion API."""
import io
import json
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.api.routes import products as products_route
from backend.app.main import app


@pytest.fixture
def client(monkeypatch):
    class StubEmbeddingService:
        @staticmethod
        def encode_image(_: bytes) -> list[float]:
            return [0.1] * 768

        @staticmethod
        def encode_text(_: str) -> list[float]:
            return [0.2] * 768

    class StubQdrantClient:
        def upsert(self, **_: object) -> None:
            return None

    monkeypatch.setattr(products_route, "get_embedding_service", lambda: StubEmbeddingService())
    monkeypatch.setattr(products_route, "get_qdrant_client", lambda: StubQdrantClient())
    monkeypatch.setattr(products_route, "create_product_collection", lambda *_args, **_kwargs: None)
    return TestClient(app)


def test_product_ingest_endpoint(client):
    img = Image.new("RGB", (64, 64), color=(0, 128, 255))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    buf.seek(0)

    payload_json = json.dumps({
        "sku": "SP00001",
        "article_id": "189616001",
        "product_type": "Leggings/Tights",
        "category": "Bottoms",
        "gender": "Women",
        "color_family": "Black",
        "pattern": "Solid",
        "material": "Jersey",
        "fit": None,
        "season": "All season",
        "image_path": "anh_san_pham/SP00001.jpg",
    })

    response = client.post(
        "/api/v1/products/ingest",
        files={"image": ("test_leggings.jpg", buf, "image/jpeg")},
        data={
            "description": "Tina leggings in soft jersey with an elasticated waist.",
            "payload": payload_json,
            "id": 1,
        },
    )

    assert response.status_code == 201
    data = response.json()

    assert data["id"] == 1
    assert "vector" in data
    assert "image" in data["vector"]
    assert "fashion_text" in data["vector"]
    assert len(data["vector"]["image"]) == 768
    assert len(data["vector"]["fashion_text"]) == 768

    payload = data["payload"]
    expected_payload = {
        "sku": "SP00001",
        "article_id": "189616001",
        "product_name": None,
        "product_type": "Leggings/Tights",
        "category": "Bottoms",
        "gender": "Women",
        "color_family": "Black",
        "pattern": "Solid",
        "material": "Jersey",
        "fit": None,
        "season": "All season",
        "description": "Tina leggings in soft jersey with an elasticated waist.",
        "image_path": "anh_san_pham/SP00001.jpg",
        "view_id": None,
        "is_primary": True,
    }
    assert payload == expected_payload
