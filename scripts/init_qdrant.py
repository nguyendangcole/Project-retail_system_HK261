"""Create the product_embeddings collection for AI-04."""

from pathlib import Path
import argparse
import sys

# Allow running:
# python scripts/init_qdrant.py
# from project root.
PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.config import get_settings
from database.vector.collections import create_product_collection
from database.vector.qdrant_client import get_qdrant_client


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Initialize the Qdrant product schema."
    )

    parser.add_argument(
        "--recreate",
        action="store_true",
        help=(
            "Delete and recreate product_embeddings. "
            "WARNING: removes existing points."
        ),
    )

    args = parser.parse_args()

    settings = get_settings()
    client = get_qdrant_client()

    created = create_product_collection(
        client,
        settings=settings,
        recreate=args.recreate,
    )

    if created:
        print(
            f"Created collection: "
            f"{settings.qdrant_collection_name}"
        )
    else:
        print(
            f"Collection already exists: "
            f"{settings.qdrant_collection_name} "
            "(nothing changed)"
        )

    print(
        "Named vectors: "
        f"{settings.qdrant_image_vector_name}="
        f"{settings.embedding_dimension}, "
        f"{settings.qdrant_text_vector_name}="
        f"{settings.embedding_dimension}"
    )

    print("Distance: Cosine")


if __name__ == "__main__":
    main()