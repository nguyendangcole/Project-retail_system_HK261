"""Bulk ingestion service for retail products and catalog images."""
from __future__ import annotations

import logging
import time
from typing import Any

from qdrant_client import QdrantClient

from backend.app.core.config import Settings, get_settings
from backend.app.schemas.product import BulkIngestionReport, IngestionTiming, IngestionWarning
from backend.app.services.embedding_service import EmbeddingService, build_embedding_service
from backend.app.utils.csv_parser import parse_products_csv
from backend.app.utils.file_extractor import extract_and_store_images
from backend.app.utils.text_builder import build_product_fashion_text
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client
from database.vector.schemas import ProductPayload, ProductVectorPoint

logger = logging.getLogger(__name__)


class IngestionService:
    """Orchestrates product extraction, CSV validation, embedding, and Qdrant upsertion."""

    def __init__(
        self,
        repository: ProductVectorRepository | None = None,
        embedding_service: EmbeddingService | None = None,
        settings: Settings | None = None,
        client: QdrantClient | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.client: QdrantClient = client or get_qdrant_client()
        self.repository = repository or ProductVectorRepository(self.client, settings=self.settings)
        self.embedding_service = embedding_service or build_embedding_service()

    async def ingest_catalog(
        self,
        products_csv_bytes: bytes,
        images_zip_bytes: bytes,
        batch_size: int = 32,
    ) -> BulkIngestionReport:
        """Run the end-to-end bulk ingestion pipeline.

        1. Unzip images to local storage and index by SKU.
        2. Parse and validate CSV product rows.
        3. Match SKU <-> Image and generate fashion texts.
        4. Batch compute text & image embeddings.
        5. Upsert points into Qdrant collection.
        6. Return detailed diagnostics and timing report.
        """
        start_total = time.perf_counter()
        warnings: list[IngestionWarning] = []

        # --- Phase 1: Extract & Validate ---
        t0 = time.perf_counter()
        image_map, zip_warnings = extract_and_store_images(
            images_zip_bytes,
            target_dir=self.settings.product_image_dir if hasattr(self.settings, "product_image_dir") else "storage/products",
        )
        for w in zip_warnings:
            warnings.append(IngestionWarning(sku=w.get("sku"), reason=w["reason"]))

        raw_products, csv_errors = parse_products_csv(products_csv_bytes)
        for err in csv_errors:
            warnings.append(IngestionWarning(sku=err.get("sku"), reason=f"Row {err.get('row')}: {err.get('reason')}"))

        # Match products with images
        valid_pairs: list[tuple[ProductPayload, str]] = []
        csv_skus = set()

        for product in raw_products:
            csv_skus.add(product.sku)
            image_path = image_map.get(product.sku)
            if not image_path:
                warnings.append(
                    IngestionWarning(
                        sku=product.sku,
                        reason=f"No matching image found in ZIP for SKU '{product.sku}'",
                    )
                )
                continue

            product.image_path = image_path
            valid_pairs.append((product, image_path))

        # Check for extraneous images without CSV entry
        for img_sku in image_map:
            if img_sku not in csv_skus:
                warnings.append(
                    IngestionWarning(
                        sku=img_sku,
                        reason=f"Image for SKU '{img_sku}' present in ZIP but missing in CSV",
                    )
                )

        t1 = time.perf_counter()
        extract_and_validate_time = t1 - t0

        # --- Phase 2: Embedding Generation ---
        t2 = time.perf_counter()
        points: list[ProductVectorPoint] = []

        # Ensure collection exists
        try:
            self.repository.create_collection(recreate=False)
        except Exception as e:
            logger.info(f"Collection check notice: {e}")

        for product, img_path in valid_pairs:
            try:
                # 1. Text embedding
                fashion_prompt = build_product_fashion_text(product.model_dump())
                text_vec = list(self.embedding_service.encode_text(fashion_prompt))

                # 2. Image embedding
                with open(img_path, "rb") as f:
                    img_bytes = f.read()
                img_vec = list(self.embedding_service.encode_image(img_bytes))

                # 3. Create Point
                point = ProductVectorPoint(
                    point_id=product.qdrant_point_id,
                    image_vector=img_vec,
                    text_vector=text_vec,
                    payload=product,
                )
                points.append(point)
            except Exception as exc:
                logger.error(f"Failed to generate embeddings for SKU {product.sku}: {exc}", exc_info=True)
                warnings.append(
                    IngestionWarning(
                        sku=product.sku,
                        reason=f"Embedding generation failed: {exc}",
                    )
                )

        t3 = time.perf_counter()
        embedding_time = t3 - t2

        # --- Phase 3: Qdrant Upsert ---
        t4 = time.perf_counter()
        upserted_count = 0
        if points:
            try:
                upserted_count = self.repository.upsert_products(points, batch_size=batch_size)
            except Exception as e:
                logger.error(f"Qdrant bulk upsert failed: {e}", exc_info=True)
                warnings.append(IngestionWarning(sku="QDRANT_BATCH", reason=f"Upsert failed: {e}"))

        t5 = time.perf_counter()
        upsert_time = t5 - t4
        total_time = t5 - start_total

        total_rows = len(raw_products)
        status_str = "completed" if (upserted_count == len(raw_products) and not warnings) else "partial"

        return BulkIngestionReport(
            status=status_str,
            total_csv_rows=total_rows,
            valid_products=len(valid_pairs),
            upserted_points=upserted_count,
            skipped_or_failed=total_rows - upserted_count,
            timing_seconds=IngestionTiming(
                extract_and_validate=round(extract_and_validate_time, 3),
                embedding_generation=round(embedding_time, 3),
                qdrant_upsert=round(upsert_time, 3),
                total_time=round(total_time, 3),
            ),
            warnings=warnings,
        )
