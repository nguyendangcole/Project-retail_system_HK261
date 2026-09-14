"""Product/Qdrant schema contract for AI-04.

The project CSV uses H&M-style column names. Qdrant stores normalized payload keys
so retrieval/filter code does not depend on raw CSV naming conventions.
"""
from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ProductPayload(BaseModel):
    """Metadata stored in the Qdrant payload for one catalog product."""

    model_config = ConfigDict(extra="forbid")

    # Stable identifiers
    sku: str
    article_id: str
    product_code: str

    # Human-readable/search metadata
    prod_name: str
    product_type: str
    product_group: str
    garment_group: str
    pattern: str
    color: str
    color_master: str
    department: str
    index_name: str
    target_group: str
    section: str

    # Text/image data useful for API responses and debugging
    caption: str = ""
    description: str = ""
    image_path: str

    @classmethod
    def from_catalog_row(cls, row: Mapping[str, Any]) -> "ProductPayload":
        """Map one row from catalog_final.csv into the normalized payload schema."""
        return cls(
            sku=str(row["sku"]),
            article_id=str(row["article_id"]),
            product_code=str(row["product_code"]),
            prod_name=str(row["prod_name"]),
            product_type=str(row["product_type_name"]),
            product_group=str(row["product_group_name"]),
            garment_group=str(row["garment_group_name"]),
            pattern=str(row["graphical_appearance_name"]),
            color=str(row["colour_group_name"]),
            color_master=str(row["perceived_colour_master_name"]),
            department=str(row["department_name"]),
            index_name=str(row["index_name"]),
            target_group=str(row["index_group_name"]),
            section=str(row["section_name"]),
            caption=str(row.get("caption_en", "") or ""),
            description=str(row.get("detail_desc", "") or ""),
            image_path=str(row["duong_dan_anh"]),
        )

    @property
    def qdrant_point_id(self) -> int:
        """Use numeric article_id as a deterministic Qdrant point id.

        The original article_id string is still kept in the payload, so leading zeroes
        are not lost from business metadata.
        """
        return int(self.article_id)


class ProductVectorPoint(BaseModel):
    """In-memory contract used by the future indexing/upsert pipeline."""

    point_id: int
    image_vector: list[float] = Field(min_length=1)
    text_vector: list[float] = Field(min_length=1)
    payload: ProductPayload


# Fields worth indexing as Qdrant keyword payload indexes because they will be used
# for exact lookup or structured filters. Long text fields are intentionally omitted.
KEYWORD_PAYLOAD_FIELDS: tuple[str, ...] = (
    "sku",
    "article_id",
    "product_code",
    "product_type",
    "product_group",
    "garment_group",
    "pattern",
    "color",
    "color_master",
    "target_group",
    "section",
)
