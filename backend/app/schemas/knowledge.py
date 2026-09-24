"""Request/response models for the knowledge retrieval endpoint (AI-20)."""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

KnowledgeQuery = Annotated[
    str,
    Field(
        min_length=1,
        max_length=500,
        description="Cau hoi cua khach hang ve chinh sach / dich vu (1-500 ky tu).",
        examples=["Toi da cat the RFID roi co doi tra duoc khong?"],
    ),
]

KnowledgeSearchMode = Literal["hybrid", "dense", "sparse"]

KnowledgeTopK = Annotated[
    int,
    Field(ge=1, le=20, description="So doan van ban tra ve (1-20).", examples=[5]),
]


class KnowledgeSearchRequest(BaseModel):
    """Query plus optional payload filters over the knowledge base."""

    query: KnowledgeQuery
    top_k: KnowledgeTopK = 5
    doc_id: str | None = Field(
        default=None, description="Restrict to one document, e.g. 'moda-policy-v1'."
    )
    doc_type: str | None = Field(default=None, description="policy | faq | guide ...")
    section_id: str | None = Field(default=None, description="Restrict to one section, e.g. '4.1'.")
    content_types: list[str] = Field(
        default_factory=list, description="Restrict to chunk kinds: text | table | list | faq."
    )
    score_threshold: float | None = Field(
        default=None,
        ge=-1.0,
        le=1.0,
        description="Drop dense hits below this cosine score (applies to the dense branch).",
    )
    mode: KnowledgeSearchMode | None = Field(
        default=None,
        description=(
            "hybrid = e5 dense + BM25, fused by RRF (default, KNOWLEDGE_SEARCH_MODE); "
            "dense = e5 only; sparse = BM25 only."
        ),
    )

    @field_validator("query")
    @classmethod
    def _normalise_query(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("query must contain at least one non-whitespace character")
        return value

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {"query": "Hàng giảm giá có được đổi trả không?", "top_k": 5},
                {"query": "Giặt áo sơ mi giá bao nhiêu?", "top_k": 3, "content_types": ["table"]},
                {"query": "Tôi cao 1m75 nặng 70kg thì mặc size nào?", "top_k": 5, "doc_id": "moda-policy-v1"},
                {"query": "Cửa hàng có hỗ trợ trả góp 0% không?", "top_k": 5, "mode": "sparse"},
            ]
        }
    )


class KnowledgeChunkResult(BaseModel):
    """One retrieved chunk, with enough context to cite it in an answer."""

    chunk_id: str
    doc_id: str
    doc_title: str = ""
    source: str = ""
    section_id: str = ""
    section_title: str = ""
    breadcrumb: str = Field(default="", description="Heading path of the chunk.")
    content_type: str = "text"
    content: str
    score: float = Field(
        description=(
            "Ranking score (higher is better): cosine similarity in dense mode, BM25 in "
            "sparse mode, Reciprocal Rank Fusion score in hybrid mode."
        )
    )
    char_count: int = 0
    dense_rank: int | None = Field(default=None, description="Rank in the dense branch (hybrid).")
    dense_score: float | None = Field(default=None, description="Cosine similarity, if retrieved.")
    sparse_rank: int | None = Field(default=None, description="Rank in the BM25 branch (hybrid).")
    sparse_score: float | None = Field(default=None, description="BM25 score, if retrieved.")

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "chunk_id": "moda-policy-v1::2.1#0",
                    "doc_id": "moda-policy-v1",
                    "doc_title": "Sổ tay chính sách & dịch vụ khách hàng MODA Store",
                    "source": "so_tay_chinh_sach_cua_hang.pdf",
                    "section_id": "2.1",
                    "section_title": "Thời hạn đổi trả",
                    "breadcrumb": "Sổ tay chính sách > 2. Chính sách đổi trả và hoàn tiền > 2.1 Thời hạn đổi trả",
                    "content_type": "table",
                    "content": "| Hàng nguyên giá | 30 ngày | Đổi size / màu, đổi sản phẩm khác hoặc hoàn tiền |",
                    "score": 0.0325,
                    "char_count": 732,
                    "dense_rank": 1,
                    "dense_score": 0.86,
                    "sparse_rank": 2,
                    "sparse_score": 14.2,
                }
            ]
        }
    )


class KnowledgeSearchResponse(BaseModel):
    query: str
    results: list[KnowledgeChunkResult]
    total: int = Field(description="Number of chunks returned (<= top_k).")
    collection: str = Field(default="", description="Qdrant collection that was searched.")
    mode: KnowledgeSearchMode = Field(
        default="dense",
        description="Retrieval mode actually used (hybrid falls back to dense on a legacy index).",
    )

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "query": "Hàng giảm giá có được đổi trả không?",
                    "results": [
                        {
                            "chunk_id": "moda-policy-v1::10#2",
                            "doc_id": "moda-policy-v1",
                            "doc_title": "Sổ tay chính sách & dịch vụ khách hàng MODA Store",
                            "source": "so_tay_chinh_sach_cua_hang.pdf",
                            "section_id": "10",
                            "section_title": "Câu hỏi thường gặp",
                            "breadcrumb": "Sổ tay chính sách > 10. Câu hỏi thường gặp",
                            "content_type": "faq",
                            "content": "**3. Hàng giảm giá có được đổi trả không?** Hàng giảm dưới 50% được đổi (không hoàn tiền) trong 14 ngày.",
                            "score": 0.0328,
                            "char_count": 171,
                            "dense_rank": 1,
                            "dense_score": 0.91,
                            "sparse_rank": 1,
                            "sparse_score": 18.7,
                        }
                    ],
                    "total": 1,
                    "collection": "knowledge_chunks",
                    "mode": "hybrid",
                }
            ]
        }
    )
