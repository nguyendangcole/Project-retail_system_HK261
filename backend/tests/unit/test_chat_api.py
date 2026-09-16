"""Unit tests for the Chat & LLM Answer Generation endpoints."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.app.api.dependencies import get_llm_service, get_search_service
from backend.app.main import app
from backend.app.schemas.search import ProductResult, TextSearchResponse
from ai.rag.generation.prompts import build_product_context


class DummySearchService:
    def __init__(self, items: list[ProductResult] | None = None) -> None:
        self.items = items or []

    def search_text(self, query: str, *, top_k: int) -> TextSearchResponse:
        return TextSearchResponse(
            query=query,
            results=self.items[:top_k],
            total=len(self.items[:top_k]),
        )


class DummyLLMService:
    def generate_answer(self, query: str, products: list[dict]) -> str:
        if not products:
            return "I couldn't find a matching product in the current catalog."
        return f"Grounded recommendation for '{query}' with {len(products)} products."


@pytest.fixture(autouse=True)
def override_llm_service() -> None:
    app.dependency_overrides[get_llm_service] = lambda: DummyLLMService()
    yield
    app.dependency_overrides.clear()


@pytest.fixture
def sample_products() -> list[ProductResult]:
    return [
        ProductResult(
            product_id="SP02999",
            article_id="942506001",
            name="Honey PU dress",
            product_type="Dress",
            color="Black",
            target_group="Women",
            image_path="anh_san_pham/SP02999.jpg",
            score=0.63,
            description="Short faux leather dress with a tie belt.",
        ),
        ProductResult(
            product_id="SP00001",
            article_id="189616001",
            name="Tina leggings",
            product_type="Leggings/Tights",
            color="Black",
            target_group="Women",
            image_path="anh_san_pham/SP00001.jpg",
            score=0.52,
            description="Soft jersey leggings.",
        ),
    ]


def test_chat_endpoint_success(sample_products: list[ProductResult]) -> None:
    app.dependency_overrides[get_search_service] = lambda: DummySearchService(sample_products)

    client = TestClient(app)
    response = client.post(
        "/api/v1/chat",
        json={"query": "short black leather dress", "top_k": 2},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["query"] == "short black leather dress"
    assert "Grounded recommendation" in data["answer"]
    assert len(data["products"]) == 2
    assert data["products"][0]["product_id"] == "SP02999"
    assert data["products"][0]["color"] == "Black"


def test_chat_endpoint_empty_results() -> None:
    app.dependency_overrides[get_search_service] = lambda: DummySearchService([])

    client = TestClient(app)
    response = client.post(
        "/api/v1/chat",
        json={"query": "non-existent exotic item", "top_k": 5},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["query"] == "non-existent exotic item"
    assert "couldn't find a matching product" in data["answer"].lower()
    assert data["products"] == []


def test_chat_endpoint_validation_errors() -> None:
    client = TestClient(app)

    # Empty query
    res = client.post("/api/v1/chat", json={"query": "   ", "top_k": 5})
    assert res.status_code == 422

    # Invalid top_k (< 1)
    res = client.post("/api/v1/chat", json={"query": "dress", "top_k": 0})
    assert res.status_code == 422

    # Invalid top_k (> 50)
    res = client.post("/api/v1/chat", json={"query": "dress", "top_k": 100})
    assert res.status_code == 422


def test_standalone_llm_generate_endpoint() -> None:
    client = TestClient(app)
    response = client.post(
        "/api/v1/chat/generate",
        json={
            "query": "winter coat",
            "products": [
                {
                    "sku": "SP00100",
                    "name": "Puffer Jacket",
                    "product_type": "Jacket",
                    "color": "Navy",
                }
            ],
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["query"] == "winter coat"
    assert "Grounded recommendation" in data["answer"]


def test_build_product_context_filters_empty_fields() -> None:
    products = [
        {
            "sku": "SP001",
            "name": "Test Item",
            "color": None,  # Should be ignored
            "material": "",  # Should be ignored
            "pattern": "Solid",
            "vector": [0.1, 0.2],  # Not in whitelist, ignored
            "score": 0.99,  # Should be ignored
        }
    ]

    context = build_product_context(products)
    assert "SKU: SP001" in context
    assert "Name: Test Item" in context
    assert "Pattern: Solid" in context
    assert "Color:" not in context
    assert "Material:" not in context
    assert "vector" not in context
    assert "score" not in context
