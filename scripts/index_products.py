"""Index catalog products into Qdrant (glue between AI-09/10 and AI-14/15).

Reads catalog_final.csv, encodes each product's image + text with the configured
EmbeddingService (Person 1's encoder via EMBEDDING_SERVICE_IMPL) and upserts the
points through ProductVectorRepository.

Usage (from project root, Qdrant running):

    python scripts/index_products.py --csv data/raw/products/catalog_final.csv
    python scripts/index_products.py --csv catalog_final.csv --images-root . --limit 50

Person 1 may replace the encoder; this script does not need to change as long as the
class exposes encode_text(str) and encode_image(bytes).
"""
from __future__ import annotations

import argparse
import csv
import sys
from collections.abc import Iterator
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.exceptions import ServiceUnavailableError  # noqa: E402
from backend.app.services.embedding_service import build_embedding_service  # noqa: E402
from database.vector.product_repository import ProductVectorRepository  # noqa: E402
from database.vector.qdrant_client import get_qdrant_client  # noqa: E402
from database.vector.schemas import ProductPayload, ProductVectorPoint  # noqa: E402


def product_text(payload: ProductPayload) -> str:
    """Text representation fed to the text encoder (matches the "product representation"
    agreed in the week-3 plan: name + type + colour + description)."""
    parts = [
        payload.prod_name,
        payload.caption or payload.description,
        f"Category: {payload.product_type}.",
        f"Color: {payload.color}.",
        f"Target group: {payload.target_group}.",
    ]
    return " ".join(p for p in parts if p)


def iter_points(csv_path: Path, images_root: Path, embedder, limit: int | None) -> Iterator[ProductVectorPoint]:
    with csv_path.open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        for i, row in enumerate(reader):
            if limit is not None and i >= limit:
                break
            payload = ProductPayload.from_catalog_row(row)
            image_file = images_root / payload.image_path
            if not image_file.exists():
                print(f"[skip] {payload.sku}: image not found at {image_file}")
                continue
            yield ProductVectorPoint(
                point_id=payload.qdrant_point_id,
                image_vector=list(embedder.encode_image(image_file.read_bytes())),
                text_vector=list(embedder.encode_text(product_text(payload))),
                payload=payload,
            )


def main() -> None:
    parser = argparse.ArgumentParser(description="Embed and upsert catalog products into Qdrant.")
    parser.add_argument("--csv", type=Path, required=True, help="Path to catalog_final.csv")
    parser.add_argument(
        "--images-root",
        type=Path,
        default=PROJECT_ROOT,
        help="Directory that contains the anh_san_pham/ folder (default: project root)",
    )
    parser.add_argument("--limit", type=int, default=None, help="Only index the first N rows")
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--recreate", action="store_true", help="Drop and recreate the collection first")
    args = parser.parse_args()

    embedder = build_embedding_service()
    try:
        embedder.encode_text("warm-up")
    except ServiceUnavailableError as exc:
        sys.exit(f"Embedding service unavailable: {exc.details.get('reason')}")

    repo = ProductVectorRepository(get_qdrant_client())
    repo.create_collection(recreate=args.recreate)

    written = repo.upsert_products(
        iter_points(args.csv, args.images_root, embedder, args.limit), batch_size=args.batch_size
    )
    print(f"Indexed {written} products into {repo.collection_name} (total points: {repo.count()})")


if __name__ == "__main__":
    main()
