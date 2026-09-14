"""Qdrant collection definition for the product multimodal index (AI-04)."""
from __future__ import annotations

from qdrant_client import QdrantClient, models

from backend.app.core.config import Settings, get_settings
from database.vector.schemas import KEYWORD_PAYLOAD_FIELDS


def product_vectors_config(settings: Settings | None = None) -> dict[str, models.VectorParams]:
    """Return the named-vector schema used by product_embeddings.

    Marqo/marqo-fashionSigLIP outputs 768-dimensional text and image embeddings.
    Both named vectors therefore share the same size and use cosine distance.
    """
    settings = settings or get_settings()
    return {
        settings.qdrant_image_vector_name: models.VectorParams(
            size=settings.embedding_dimension,
            distance=models.Distance.COSINE,
        ),
        settings.qdrant_text_vector_name: models.VectorParams(
            size=settings.embedding_dimension,
            distance=models.Distance.COSINE,
        ),
    }


def create_product_collection(
    client: QdrantClient,
    *,
    settings: Settings | None = None,
    recreate: bool = False,
) -> bool:
    """Create product_embeddings and its filterable payload indexes.

    Returns True when a collection was created, False when it already existed and
    recreate=False. This does not insert any products; indexing belongs to AI-09/AI-10.
    """
    settings = settings or get_settings()
    collection_name = settings.qdrant_collection_name

    exists = client.collection_exists(collection_name)
    if exists and not recreate:
        return False

    if exists and recreate:
        client.delete_collection(collection_name=collection_name)

    client.create_collection(
        collection_name=collection_name,
        vectors_config=product_vectors_config(settings),
    )

    for field_name in KEYWORD_PAYLOAD_FIELDS:
        client.create_payload_index(
            collection_name=collection_name,
            field_name=field_name,
            field_schema=models.PayloadSchemaType.KEYWORD,
        )

    return True
