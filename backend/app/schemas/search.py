"""Request/response models for the search and query-understanding endpoints.

Validation rules (AI-19) and Swagger examples (AI-20) live here so every endpoint
documents itself consistently.
"""
from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator

QueryText = Annotated[
    str,
    Field(
        min_length=1,
        max_length=500,
        description="Natural-language product query (1-500 characters).",
        examples=["red dress for women"],
    ),
]

TopK = Annotated[
    int,
    Field(
        ge=1,
        le=50,
        description="Number of products to return (1-50).",
        examples=[10],
    ),
]


class _QueryMixin(BaseModel):
    @field_validator("query", check_fields=False)
    @classmethod
    def _strip_and_require_text(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("query must contain at least one non-whitespace character")
        return value


# ---------------------------------------------------------------------------
# Query understanding (AI-18)
# ---------------------------------------------------------------------------


class QueryUnderstandRequest(_QueryMixin):
    query: QueryText

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {"query": "I need something red for women this summer"},
                {"query": "find me black Nike shoes for men"},
            ]
        }
    )


class InterpretedQuery(BaseModel):
    """Structured intent extracted from a free-text query.

    `semantic_query` is what gets embedded; the other fields become payload filters.
    A field is null when the query does not mention it.
    """

    semantic_query: str = Field(description="Cleaned text used for vector search.")
    category: str | None = Field(default=None, description="Product type, e.g. 'Dress'.")
    color: str | None = Field(default=None, description="Colour master, e.g. 'Red'.")
    gender: str | None = Field(default=None, description="'women' | 'men' | null.")
    brand: str | None = Field(default=None, description="Brand if mentioned (catalog has none).")
    source: str = Field(
        default="rule_based",
        description="Which parser produced this: 'llm' or 'rule_based'.",
    )

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "semantic_query": "summer dress",
                    "category": "Dress",
                    "color": "Red",
                    "gender": "women",
                    "brand": None,
                    "source": "rule_based",
                }
            ]
        }
    )


# ---------------------------------------------------------------------------
# Search results
# ---------------------------------------------------------------------------


class ProductResult(BaseModel):
    product_id: str = Field(description="Catalog SKU, e.g. 'SP00002'.")
    article_id: str
    name: str
    product_type: str
    color: str
    target_group: str
    image_path: str
    score: float = Field(description="Cosine similarity from Qdrant (higher is better).")
    description: str = ""

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "product_id": "SP00048",
                    "article_id": "0481148015",
                    "name": "Shania dress",
                    "product_type": "Dress",
                    "color": "Dark Pink",
                    "target_group": "Divided",
                    "image_path": "anh_san_pham/SP00048.jpg",
                    "score": 0.87,
                    "description": "Short, off-the-shoulder dress in a crinkled viscose weave.",
                }
            ]
        }
    )


class AppliedFilters(BaseModel):
    """Exactly which Qdrant payload filters were used (useful when debugging demos)."""

    product_type: str | None = None
    color_master: str | None = None
    target_group: list[str] = Field(default_factory=list)


class TextSearchRequest(_QueryMixin):
    query: QueryText
    top_k: TopK = 10
    use_filters: bool = Field(
        default=True,
        description="Apply structured filters (colour/category/gender) extracted from the query. "
        "Set false to run pure semantic search.",
    )

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {"query": "red dress for women", "top_k": 10, "use_filters": True},
                {"query": "blue shirt for men", "top_k": 5, "use_filters": False},
            ]
        }
    )


class TextSearchResponse(BaseModel):
    query: str
    interpreted_query: InterpretedQuery
    applied_filters: AppliedFilters
    results: list[ProductResult]
    total: int = Field(description="Number of results returned (<= top_k).")

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "query": "red dress for women",
                    "interpreted_query": {
                        "semantic_query": "dress",
                        "category": "Dress",
                        "color": "Red",
                        "gender": "women",
                        "brand": None,
                        "source": "rule_based",
                    },
                    "applied_filters": {
                        "product_type": "Dress",
                        "color_master": "Red",
                        "target_group": ["Ladieswear", "Divided"],
                    },
                    "results": [
                        {
                            "product_id": "SP00374",
                            "article_id": "0558622001",
                            "name": "Worthing dress",
                            "product_type": "Dress",
                            "color": "Red",
                            "target_group": "Ladieswear",
                            "image_path": "anh_san_pham/SP00374.jpg",
                            "score": 0.89,
                            "description": "Short V-neck dress in a cotton weave with short puff sleeves.",
                        }
                    ],
                    "total": 1,
                }
            ]
        }
    )


class ImageSearchResponse(BaseModel):
    filename: str
    content_type: str
    results: list[ProductResult]
    total: int

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "filename": "my_dress.jpg",
                    "content_type": "image/jpeg",
                    "results": [
                        {
                            "product_id": "SP00048",
                            "article_id": "0481148015",
                            "name": "Shania dress",
                            "product_type": "Dress",
                            "color": "Dark Pink",
                            "target_group": "Divided",
                            "image_path": "anh_san_pham/SP00048.jpg",
                            "score": 0.93,
                            "description": "",
                        }
                    ],
                    "total": 1,
                }
            ]
        }
    )


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: dict | list = Field(default_factory=dict)


class ErrorResponse(BaseModel):
    """Envelope returned by every non-2xx response."""

    error: ErrorDetail

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "error": {
                        "code": "invalid_image",
                        "message": "Unsupported content type 'text/plain'",
                        "details": {"allowed": ["image/jpeg", "image/png", "image/webp"]},
                    }
                }
            ]
        }
    )
