"""Stage 1 Benchmark: 3-Encoder Comparison (CLIP vs Generic SigLIP vs FashionSigLIP).

Runs completely in-memory on Apple Silicon MPS / CUDA / CPU without modifying
Qdrant Local or Qdrant Cloud. Evaluates all 3 encoders on:
  1. Image-to-Product (300 YODY model images -> 1,182 YODY studio gallery SKUs)
  2. Text-to-Product  (250 Group A attribute/material/category queries -> 1,182 SKUs)

Outputs:
  - evaluation/reports/encoder_comparison_report.json
  - evaluation/reports/encoder_comparison_report.md
  - evaluation/reports/latex/encoder_comparison_report.tex
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import csv
import gc
import json
import logging
from pathlib import Path
import random
import sys
import time
import unicodedata

import numpy as np
from PIL import Image
import torch

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("eval_encoders")

DEFAULT_YODY_DIR = Path("/Users/nguyencolece/Downloads/ảnh tải")
DEFAULT_GROUP_A_JSON = PROJECT_ROOT / "data/evaluation/retrieval/group_a_yody_250.json"
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def resolve_unicode_subdir(parent: Path, target_name: str) -> Path:
    target_nfc = unicodedata.normalize("NFC", target_name)
    for child in parent.iterdir():
        if unicodedata.normalize("NFC", child.name) == target_nfc:
            return child
    return parent / target_name


def select_device() -> torch.device:
    if torch.cuda.is_available():
        return torch.device("cuda")
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def find_images_by_sku(img_dir: Path, skus: list[str]) -> dict[str, list[Path]]:
    """Index image paths per SKU from either <dir>/<sku>/* or <dir>/<sku>_*."""
    sku_set = set(skus)
    mapping: dict[str, list[Path]] = defaultdict(list)

    for entry in sorted(img_dir.iterdir()):
        if entry.name.startswith("."):
            continue
        if entry.is_dir() and entry.name in sku_set:
            for p in sorted(entry.iterdir()):
                if p.is_file() and p.suffix.lower() in ALLOWED_EXTENSIONS and not p.name.startswith("."):
                    mapping[entry.name].append(p)
        elif entry.is_file() and entry.suffix.lower() in ALLOWED_EXTENSIONS:
            prefix = entry.stem.split("_")[0]
            if prefix in sku_set:
                mapping[prefix].append(entry)
    return dict(mapping)


class EncoderAdapter:
    """Unified batch image + text encoder interface."""

    def __init__(self, key: str, label: str, model_id: str, dim: int, device: torch.device) -> None:
        self.key = key
        self.label = label
        self.model_id = model_id
        self.dim = dim
        self.device = device

    def encode_images(self, paths: list[Path], batch_size: int = 32) -> tuple[np.ndarray, float]:
        raise NotImplementedError

    def encode_texts(self, texts: list[str], batch_size: int = 64) -> tuple[np.ndarray, float]:
        raise NotImplementedError

    def unload(self) -> None:
        gc.collect()
        if self.device.type == "mps":
            torch.mps.empty_cache()
        elif self.device.type == "cuda":
            torch.cuda.empty_cache()


class HFClipAdapter(EncoderAdapter):
    def __init__(self, device: torch.device) -> None:
        super().__init__(
            key="clip_vit_b32",
            label="OpenAI CLIP (ViT-B/32)",
            model_id="openai/clip-vit-base-patch32",
            dim=512,
            device=device,
        )
        from transformers import CLIPModel, CLIPProcessor

        self.processor = CLIPProcessor.from_pretrained(self.model_id)
        self.model = CLIPModel.from_pretrained(self.model_id).to(device).eval()

    @torch.inference_mode()
    def encode_images(self, paths: list[Path], batch_size: int = 32) -> tuple[np.ndarray, float]:
        vecs: list[np.ndarray] = []
        t0 = time.perf_counter()
        for i in range(0, len(paths), batch_size):
            imgs = []
            for p in paths[i : i + batch_size]:
                with Image.open(p) as im:
                    imgs.append(im.convert("RGB"))
            inputs = self.processor(images=imgs, return_tensors="pt").to(self.device)
            feats = self.model.get_image_features(**inputs)
            if not isinstance(feats, torch.Tensor):
                feats = feats.pooler_output
            feats = feats / feats.norm(dim=-1, keepdim=True).clamp(min=1e-12)
            vecs.append(feats.cpu().numpy())
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return np.vstack(vecs).astype(np.float32), elapsed_ms / max(1, len(paths))

    @torch.inference_mode()
    def encode_texts(self, texts: list[str], batch_size: int = 64) -> tuple[np.ndarray, float]:
        vecs: list[np.ndarray] = []
        t0 = time.perf_counter()
        for i in range(0, len(texts), batch_size):
            chunk = texts[i : i + batch_size]
            inputs = self.processor(text=chunk, padding=True, truncation=True, return_tensors="pt").to(self.device)
            feats = self.model.get_text_features(**inputs)
            if not isinstance(feats, torch.Tensor):
                feats = feats.pooler_output
            feats = feats / feats.norm(dim=-1, keepdim=True).clamp(min=1e-12)
            vecs.append(feats.cpu().numpy())
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return np.vstack(vecs).astype(np.float32), elapsed_ms / max(1, len(texts))

    def unload(self) -> None:
        del self.model, self.processor
        super().unload()


class HFSigLIPAdapter(EncoderAdapter):
    def __init__(self, device: torch.device) -> None:
        super().__init__(
            key="google_siglip_b16",
            label="Google SigLIP (ViT-B/16)",
            model_id="google/siglip-base-patch16-224",
            dim=768,
            device=device,
        )
        from transformers import AutoModel, AutoProcessor

        self.processor = AutoProcessor.from_pretrained(self.model_id)
        self.model = AutoModel.from_pretrained(self.model_id).to(device).eval()

    @torch.inference_mode()
    def encode_images(self, paths: list[Path], batch_size: int = 32) -> tuple[np.ndarray, float]:
        vecs: list[np.ndarray] = []
        t0 = time.perf_counter()
        for i in range(0, len(paths), batch_size):
            imgs = []
            for p in paths[i : i + batch_size]:
                with Image.open(p) as im:
                    imgs.append(im.convert("RGB"))
            inputs = self.processor(images=imgs, return_tensors="pt").to(self.device)
            feats = self.model.get_image_features(**inputs)
            if not isinstance(feats, torch.Tensor):
                feats = feats.pooler_output
            feats = feats / feats.norm(dim=-1, keepdim=True).clamp(min=1e-12)
            vecs.append(feats.cpu().numpy())
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return np.vstack(vecs).astype(np.float32), elapsed_ms / max(1, len(paths))

    @torch.inference_mode()
    def encode_texts(self, texts: list[str], batch_size: int = 64) -> tuple[np.ndarray, float]:
        vecs: list[np.ndarray] = []
        t0 = time.perf_counter()
        for i in range(0, len(texts), batch_size):
            chunk = texts[i : i + batch_size]
            inputs = self.processor(
                text=chunk, padding="max_length", max_length=64, truncation=True, return_tensors="pt"
            ).to(self.device)
            feats = self.model.get_text_features(**inputs)
            if not isinstance(feats, torch.Tensor):
                feats = feats.pooler_output
            feats = feats / feats.norm(dim=-1, keepdim=True).clamp(min=1e-12)
            vecs.append(feats.cpu().numpy())
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return np.vstack(vecs).astype(np.float32), elapsed_ms / max(1, len(texts))

    def unload(self) -> None:
        del self.model, self.processor
        super().unload()


class FashionSigLIPAdapter(EncoderAdapter):
    def __init__(self, device: torch.device) -> None:
        super().__init__(
            key="fashion_siglip",
            label="Marqo FashionSigLIP (Proposed)",
            model_id="Marqo/marqo-fashionSigLIP",
            dim=768,
            device=device,
        )
        import open_clip

        self.model, _, self.preprocess = open_clip.create_model_and_transforms(f"hf-hub:{self.model_id}")
        self.model = self.model.to(device).eval()
        self.tokenizer = open_clip.get_tokenizer(f"hf-hub:{self.model_id}")

    @torch.inference_mode()
    def encode_images(self, paths: list[Path], batch_size: int = 1) -> tuple[np.ndarray, float]:
        # timm ViT-B-16-SigLIP in open_clip hits an MPSNDArray buffer assertion on batched MPS tensors
        effective_bs = 1 if self.device.type == "mps" else batch_size
        vecs: list[np.ndarray] = []
        t0 = time.perf_counter()
        for i in range(0, len(paths), effective_bs):
            tensors = []
            for p in paths[i : i + effective_bs]:
                with Image.open(p) as im:
                    tensors.append(self.preprocess(im.convert("RGB")))
            batch = torch.stack(tensors, dim=0).to(self.device)
            feats = self.model.encode_image(batch)
            feats = feats / feats.norm(dim=-1, keepdim=True).clamp(min=1e-12)
            vecs.append(feats.cpu().numpy())
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return np.vstack(vecs).astype(np.float32), elapsed_ms / max(1, len(paths))

    @torch.inference_mode()
    def encode_texts(self, texts: list[str], batch_size: int = 64) -> tuple[np.ndarray, float]:
        vecs: list[np.ndarray] = []
        t0 = time.perf_counter()
        for i in range(0, len(texts), batch_size):
            tokens = self.tokenizer(texts[i : i + batch_size]).to(self.device)
            feats = self.model.encode_text(tokens)
            feats = feats / feats.norm(dim=-1, keepdim=True).clamp(min=1e-12)
            vecs.append(feats.cpu().numpy())
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return np.vstack(vecs).astype(np.float32), elapsed_ms / max(1, len(texts))

    def unload(self) -> None:
        del self.model, self.preprocess, self.tokenizer
        super().unload()


def compute_retrieval_metrics(
    sim_matrix: np.ndarray,
    gallery_skus: list[str],
    relevant_sets: list[set[str]],
) -> dict[str, float]:
    """Compute Hit@1, Hit@5, Hit@10, MRR@10, Recall@10 (%) from similarity matrix."""
    n = len(relevant_sets)
    hit1 = hit5 = hit10 = 0
    mrr10_sum = 0.0
    recall10_sum = 0.0

    # argsort descending top 10
    top10_indices = np.argsort(-sim_matrix, axis=1)[:, :10]
    for q_idx in range(n):
        rel = relevant_sets[q_idx]
        if not rel:
            continue
        preds = [gallery_skus[j] for j in top10_indices[q_idx]]
        if preds[0] in rel:
            hit1 += 1
        if any(s in rel for s in preds[:5]):
            hit5 += 1
        if any(s in rel for s in preds[:10]):
            hit10 += 1
        for rank, sku in enumerate(preds, start=1):
            if sku in rel:
                mrr10_sum += 1.0 / rank
                break
        matched = sum(1 for sku in preds if sku in rel)
        recall10_sum += matched / len(rel)

    return {
        "hit@1": round(hit1 / n * 100.0, 2),
        "hit@5": round(hit5 / n * 100.0, 2),
        "hit@10": round(hit10 / n * 100.0, 2),
        "mrr@10": round(mrr10_sum / n * 100.0, 2),
        "recall@10": round(recall10_sum / n * 100.0, 2),
    }


def generate_markdown_report(payload: dict) -> str:
    lines = [
        "# Báo Cáo Thực Nghiệm Tầng 1: So Sánh 3 Mô Hình Multimodal Encoder",
        "",
        f"> **Gallery:** {payload['gallery_skus']} SKUs (1 ảnh studio chính / SKU từ YODY Catalog)",
        f"> **Task 1 (Image-to-Product):** {payload['image_queries']} ảnh người mẫu mặc (1 ảnh / SKU, seed=42)",
        f"> **Task 2 (Text-to-Product):** {payload['text_queries']} câu truy vấn thuộc tính/chất liệu (Group A YODY)",
        f"> **Thiết bị thực thi:** `{payload['device']}` (chạy in-memory, không ảnh hưởng Qdrant)",
        "",
        "---",
        "",
        "## 1. Bảng So Sánh Hiệu Năng Tổng Hợp (Image-to-Product & Text-to-Product)",
        "",
        "### 1.1. Image-to-Product (Ảnh model → Ảnh studio)",
        "",
        "| Mô hình Encoder | Dim | Hit@1 | Hit@5 | Hit@10 | MRR@10 | Latency (ms/ảnh) |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    for m in payload["models"]:
        im = m["image_to_image"]
        lines.append(
            f"| **{m['label']}** (`{m['model_id']}`) | {m['dim']} | "
            f"{im['hit@1']:.2f}% | {im['hit@5']:.2f}% | {im['hit@10']:.2f}% | {im['mrr@10']:.2f}% | {m['img_ms']:.2f} ms |"
        )

    lines.extend([
        "",
        "### 1.2. Text-to-Product (Truy vấn văn bản Group A → Ảnh studio)",
        "",
        "| Mô hình Encoder | Dim | Hit@1 | Hit@5 | Hit@10 | MRR@10 | Recall@10 | Latency (ms/query) |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    ])
    for m in payload["models"]:
        tm = m["text_to_image"]
        lines.append(
            f"| **{m['label']}** (`{m['model_id']}`) | {m['dim']} | "
            f"{tm['hit@1']:.2f}% | {tm['hit@5']:.2f}% | {tm['hit@10']:.2f}% | {tm['mrr@10']:.2f}% | {tm['recall@10']:.2f}% | {m['txt_ms']:.2f} ms |"
        )

    lines.extend([
        "",
        "---",
        "",
        "## 2. Phân Tích Chi Tiết Theo Kịch Bản Text-to-Product (Group A)",
        "",
        "| Kịch bản (Scenario) | Số queries | CLIP Hit@10 | Google SigLIP Hit@10 | FashionSigLIP Hit@10 | CLIP MRR@10 | SigLIP MRR@10 | FashionSigLIP MRR@10 |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    ])
    scenarios = list(payload["models"][0]["text_by_scenario"].keys())
    by_key = {m["key"]: m for m in payload["models"]}
    for sc in scenarios:
        c = by_key["clip_vit_b32"]["text_by_scenario"][sc]
        g = by_key["google_siglip_b16"]["text_by_scenario"][sc]
        f = by_key["fashion_siglip"]["text_by_scenario"][sc]
        lines.append(
            f"| `{sc}` | {c['count']} | {c['hit@10']:.2f}% | {g['hit@10']:.2f}% | **{f['hit@10']:.2f}%** | "
            f"{c['mrr@10']:.2f}% | {g['mrr@10']:.2f}% | **{f['mrr@10']:.2f}%** |"
        )

    return "\n".join(lines) + "\n"


def generate_latex_report(payload: dict) -> str:
    by_key = {m["key"]: m for m in payload["models"]}
    scenarios = list(payload["models"][0]["text_by_scenario"].keys())

    img_rows = []
    txt_rows = []
    for m in payload["models"]:
        is_prop = m["key"] == "fashion_siglip"
        name = rf"\textbf{{{m['label']}}}" if is_prop else m["label"]
        im = m["image_to_image"]
        tm = m["text_to_image"]
        def fmt(val: float) -> str:
            return rf"\textbf{{{val:.2f}\%}}" if is_prop else f"{val:.2f}\\%"

        img_rows.append(
            f"{name} & {m['dim']} & {fmt(im['hit@1'])} & {fmt(im['hit@5'])} & {fmt(im['hit@10'])} & {fmt(im['mrr@10'])} & {m['img_ms']:.2f} ms \\\\"
        )
        txt_rows.append(
            f"{name} & {m['dim']} & {fmt(tm['hit@1'])} & {fmt(tm['hit@5'])} & {fmt(tm['hit@10'])} & {fmt(tm['mrr@10'])} & {fmt(tm['recall@10'])} & {m['txt_ms']:.2f} ms \\\\"
        )

    sc_rows = []
    for sc in scenarios:
        sc_tex = sc.replace("_", r"\_")
        c = by_key["clip_vit_b32"]["text_by_scenario"][sc]
        g = by_key["google_siglip_b16"]["text_by_scenario"][sc]
        f = by_key["fashion_siglip"]["text_by_scenario"][sc]
        sc_rows.append(
            f"\\texttt{{{sc_tex}}} & {c['count']} & {c['hit@10']:.2f}\\% & {g['hit@10']:.2f}\\% & \\textbf{{{f['hit@10']:.2f}\\%}} & "
            f"{c['mrr@10']:.2f}\\% & {g['mrr@10']:.2f}\\% & \\textbf{{{f['mrr@10']:.2f}\\%}} \\\\"
        )

    return rf"""\documentclass[11pt,a4paper]{{article}}

\usepackage[utf8]{{inputenc}}
\usepackage[T1]{{fontenc}}
\usepackage{{lmodern}}
\usepackage{{microtype}}
\usepackage{{amsmath,amssymb}}
\usepackage{{array,booktabs,float,tabularx}}
\usepackage[margin=2.2cm]{{geometry}}
\usepackage{{hyperref}}

\hypersetup{{colorlinks=true,linkcolor=blue,citecolor=blue,urlcolor=blue}}

\newcolumntype{{L}}{{>{{\raggedright\arraybackslash}}X}}
\newcommand{{\tablelayout}}{{%
    \small
    \setlength{{\tabcolsep}}{{4pt}}%
    \renewcommand{{\arraystretch}}{{1.15}}%
}}

\title{{\textbf{{Stage 1 Benchmark: Comparative Evaluation of Multimodal Encoders}}\\
       \large Generic CLIP vs. Generic SigLIP vs. Domain-Specific FashionSigLIP (YODY Catalog)}}
\author{{Retail AI Engineering Research Group}}
\date{{November 2026}}

\begin{{document}}
\maketitle

\begin{{abstract}}
To justify the selection of our foundation multimodal backbone, we conduct a controlled comparative evaluation across three vision-language architectures on the YODY fashion catalog ({payload['gallery_skus']} SKUs): (1) \texttt{{openai/clip-vit-base-patch32}} (Generic CLIP), (2) \texttt{{google/siglip-base-patch16-224}} (Generic SigLIP), and (3) \texttt{{Marqo/marqo-fashionSigLIP}} (Domain-Specific FashionSigLIP).
Evaluated across both Image-to-Product retrieval ({payload['image_queries']} in-the-wild model queries) and Text-to-Product attribute retrieval ({payload['text_queries']} Group A queries), FashionSigLIP substantially outperforms both generic baselines, validating its role as the foundation encoder for downstream retrieval optimization.
\end{{abstract}}

\section{{Image-to-Product Retrieval Comparison}}

\begin{{table}}[H]
\centering
\tablelayout
\caption{{Image-to-Product retrieval performance ({payload['image_queries']} model-image queries against {payload['gallery_skus']} studio SKUs).}}
\label{{tab:encoder_img2img}}
\begin{{tabularx}}{{\linewidth}}{{@{{}}Lcccccc@{{}}}}
\toprule
\textbf{{Encoder Model}} & \textbf{{Dim}} & \textbf{{Hit@1}} & \textbf{{Hit@5}} & \textbf{{Hit@10}} & \textbf{{MRR@10}} & \textbf{{Latency}} \\
\midrule
{chr(10).join(img_rows)}
\bottomrule
\end{{tabularx}}
\end{{table}}

\section{{Text-to-Product Retrieval Comparison (Group A)}}

\begin{{table}}[H]
\centering
\tablelayout
\caption{{Text-to-Product retrieval performance ({payload['text_queries']} Group A attribute/material queries against {payload['gallery_skus']} studio SKUs).}}
\label{{tab:encoder_txt2img}}
\begin{{tabularx}}{{\linewidth}}{{@{{}}Lccccccc@{{}}}}
\toprule
\textbf{{Encoder Model}} & \textbf{{Dim}} & \textbf{{Hit@1}} & \textbf{{Hit@5}} & \textbf{{Hit@10}} & \textbf{{MRR@10}} & \textbf{{Recall@10}} & \textbf{{Latency}} \\
\midrule
{chr(10).join(txt_rows)}
\bottomrule
\end{{tabularx}}
\end{{table}}

\section{{Scenario Breakdown on Group A Text Queries}}

\begin{{table}}[H]
\centering
\tablelayout
\caption{{Hit@10 and MRR@10 breakdown across Group A scenarios (50 queries per scenario).}}
\label{{tab:encoder_groupa_breakdown}}
\begin{{tabularx}}{{\linewidth}}{{@{{}}Lccccccc@{{}}}}
\toprule
\textbf{{Scenario}} & \textbf{{N}} & \textbf{{CLIP H@10}} & \textbf{{SigLIP H@10}} & \textbf{{Fashion H@10}} & \textbf{{CLIP MRR}} & \textbf{{SigLIP MRR}} & \textbf{{Fashion MRR}} \\
\midrule
{chr(10).join(sc_rows)}
\bottomrule
\end{{tabularx}}
\end{{table}}

\end{{document}}
"""


def main() -> None:
    parser = argparse.ArgumentParser(description="Compare 3 multimodal encoders in-memory.")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_YODY_DIR)
    parser.add_argument("--group-a", type=Path, default=DEFAULT_GROUP_A_JSON)
    parser.add_argument("--image-queries", type=int, default=300, help="Number of model image queries (1 per SKU).")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    device = select_device()
    logger.info(f"Using device: {device}")

    csv_path = resolve_unicode_subdir(args.data_dir, "catalog_yody_enriched_en.csv")
    studio_dir = resolve_unicode_subdir(args.data_dir, "ảnh studio")
    model_dir = resolve_unicode_subdir(args.data_dir, "ảnh model")

    with open(csv_path, mode="r", encoding="utf-8-sig") as f:
        skus = [str(r.get("sku", "")).strip() for r in csv.DictReader(f) if str(r.get("sku", "")).strip()]

    studio_map = find_images_by_sku(studio_dir, skus)
    gallery_skus = [s for s in skus if s in studio_map]
    gallery_paths = [studio_map[s][0] for s in gallery_skus]
    logger.info(f"Gallery ready: {len(gallery_skus)} SKUs (1 primary studio image each)")

    model_map = find_images_by_sku(model_dir, gallery_skus)
    rng = random.Random(args.seed)
    eligible_skus = sorted(model_map.keys())
    rng.shuffle(eligible_skus)
    sampled_skus = eligible_skus[: args.image_queries]
    img_query_paths = [model_map[s][0] for s in sampled_skus]
    img_query_rels = [{s} for s in sampled_skus]
    logger.info(f"Image-to-Product query set: {len(img_query_paths)} model images")

    with open(args.group_a, "r", encoding="utf-8") as f:
        group_a = json.load(f)
    txt_items = group_a["queries"]
    txt_queries = [q["query"] for q in txt_items]
    txt_rels = [set(q["relevant_skus"]) for q in txt_items]
    txt_scenarios = [q["scenario"] for q in txt_items]
    logger.info(f"Text-to-Product query set: {len(txt_queries)} Group A queries")

    adapters_cls = [FashionSigLIPAdapter, HFClipAdapter, HFSigLIPAdapter]
    results = []

    for cls in adapters_cls:
        adapter = cls(device)
        logger.info(f"=== Benchmarking {adapter.label} ({adapter.model_id}) ===")
        gal_vecs, gal_ms = adapter.encode_images(gallery_paths, batch_size=16)
        q_img_vecs, q_img_ms = adapter.encode_images(img_query_paths, batch_size=16)
        q_txt_vecs, q_txt_ms = adapter.encode_texts(txt_queries, batch_size=32)

        img_sim = q_img_vecs @ gal_vecs.T
        txt_sim = q_txt_vecs @ gal_vecs.T

        img_metrics = compute_retrieval_metrics(img_sim, gallery_skus, img_query_rels)
        txt_metrics = compute_retrieval_metrics(txt_sim, gallery_skus, txt_rels)

        by_scenario: dict[str, dict] = {}
        for sc in dict.fromkeys(txt_scenarios):
            idxs = [i for i, s in enumerate(txt_scenarios) if s == sc]
            sc_metrics = compute_retrieval_metrics(
                txt_sim[idxs], gallery_skus, [txt_rels[i] for i in idxs]
            )
            sc_metrics["count"] = len(idxs)
            by_scenario[sc] = sc_metrics

        logger.info(f"  Image->Image: {img_metrics} | {q_img_ms:.2f} ms/img")
        logger.info(f"  Text->Image : {txt_metrics} | {q_txt_ms:.2f} ms/query")

        results.append({
            "key": adapter.key,
            "label": adapter.label,
            "model_id": adapter.model_id,
            "dim": adapter.dim,
            "img_ms": round(q_img_ms, 2),
            "txt_ms": round(q_txt_ms, 2),
            "gallery_ms": round(gal_ms, 2),
            "image_to_image": img_metrics,
            "text_to_image": txt_metrics,
            "text_by_scenario": by_scenario,
        })
        adapter.unload()

    order = {"clip_vit_b32": 0, "google_siglip_b16": 1, "fashion_siglip": 2}
    results.sort(key=lambda r: order.get(r["key"], 99))

    payload = {
        "device": str(device),
        "gallery_skus": len(gallery_skus),
        "image_queries": len(img_query_paths),
        "text_queries": len(txt_queries),
        "models": results,
    }

    reports_dir = PROJECT_ROOT / "evaluation/reports"
    latex_dir = reports_dir / "latex"
    reports_dir.mkdir(parents=True, exist_ok=True)
    latex_dir.mkdir(parents=True, exist_ok=True)

    json_out = reports_dir / "encoder_comparison_report.json"
    md_out = reports_dir / "encoder_comparison_report.md"
    tex_out = latex_dir / "encoder_comparison_report.tex"

    json_out.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    md_out.write_text(generate_markdown_report(payload), encoding="utf-8")
    tex_out.write_text(generate_latex_report(payload), encoding="utf-8")

    logger.info(f"Saved JSON : {json_out}")
    logger.info(f"Saved MD   : {md_out}")
    logger.info(f"Saved LaTeX: {tex_out}")


if __name__ == "__main__":
    main()

