"""ZIP extraction and product image storage manager."""
from __future__ import annotations

import io
import logging
import os
import shutil
import tempfile
import zipfile
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def extract_and_store_images(
    zip_content: bytes,
    target_dir: str | Path = "storage/products",
) -> tuple[dict[str, str], list[dict[str, Any]]]:
    """Extract product images from ZIP bytes and store them in target_dir.

    Image filenames should ideally match <SKU>.<ext> or <SKU>_<index>.<ext>.

    Returns:
        tuple of (image_map, warnings)
        where image_map is {sku: saved_file_path_str}
        and warnings is a list of issues found during extraction.
    """
    target_path = Path(target_dir)
    target_path.mkdir(parents=True, exist_ok=True)

    image_map: dict[str, str] = {}
    warnings: list[dict[str, Any]] = []

    try:
        zip_file = zipfile.ZipFile(io.BytesIO(zip_content))
    except Exception as e:
        return {}, [{"sku": "ZIP_ERROR", "reason": f"Invalid or corrupted ZIP archive: {e}"}]

    with tempfile.TemporaryDirectory() as temp_dir:
        temp_path = Path(temp_dir)
        try:
            zip_file.extractall(temp_path)
        except Exception as e:
            return {}, [{"sku": "ZIP_ERROR", "reason": f"Failed to extract ZIP contents: {e}"}]

        # Traverse extracted files
        for root, _, files in os.walk(temp_path):
            for filename in sorted(files):
                # Ignore macOS hidden files like .DS_Store or __MACOSX
                if filename.startswith(".") or "__MACOSX" in root:
                    continue

                file_ext = Path(filename).suffix.lower()
                if file_ext not in ALLOWED_IMAGE_EXTENSIONS:
                    warnings.append({
                        "file": filename,
                        "reason": f"Skipped unsupported file format '{file_ext}'",
                    })
                    continue

                # Parse SKU from filename (e.g. SP001.jpg, SP001_1.jpg, 0942506001.jpg)
                stem = Path(filename).stem
                sku = stem.split("_")[0].strip()

                if not sku:
                    warnings.append({
                        "file": filename,
                        "reason": "Could not determine SKU from image filename",
                    })
                    continue

                # Source temp file
                src_file = Path(root) / filename

                # Destination file in permanent storage
                dest_filename = f"{sku}{file_ext}"
                dest_file = target_path / dest_filename

                try:
                    shutil.copy2(src_file, dest_file)
                    # Use standard forward slashes for cross-platform image path
                    saved_path = dest_file.as_posix()
                    # If duplicate images for the same SKU exist, take the first one or keep mapped
                    if sku not in image_map:
                        image_map[sku] = saved_path
                except Exception as e:
                    logger.error(f"Failed to copy image {filename} to {dest_file}: {e}")
                    warnings.append({
                        "file": filename,
                        "sku": sku,
                        "reason": f"Failed to save image: {e}",
                    })

    return image_map, warnings
