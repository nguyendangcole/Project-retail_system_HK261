# Báo Cáo Thực Nghiệm Tầng 1: So Sánh 3 Mô Hình Multimodal Encoder

> **Gallery:** 1182 SKUs (1 ảnh studio chính / SKU từ YODY Catalog)
> **Task 1 (Image-to-Product):** 300 ảnh người mẫu mặc (1 ảnh / SKU, seed=42)
> **Task 2 (Text-to-Product):** 250 câu truy vấn thuộc tính/chất liệu (Group A YODY)
> **Thiết bị thực thi:** `mps` (chạy in-memory, không ảnh hưởng Qdrant)

---

## 1. Bảng So Sánh Hiệu Năng Tổng Hợp (Image-to-Product & Text-to-Product)

### 1.1. Image-to-Product (Ảnh model → Ảnh studio)

| Mô hình Encoder | Dim | Hit@1 | Hit@5 | Hit@10 | MRR@10 | Latency (ms/ảnh) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **OpenAI CLIP (ViT-B/32)** (`openai/clip-vit-base-patch32`) | 512 | 9.00% | 20.67% | 28.00% | 14.36% | 29.45 ms |
| **Google SigLIP (ViT-B/16)** (`google/siglip-base-patch16-224`) | 768 | 36.33% | 55.67% | 69.00% | 44.94% | 43.63 ms |
| **Marqo FashionSigLIP (Proposed)** (`Marqo/marqo-fashionSigLIP`) | 768 | 39.33% | 61.33% | 73.33% | 49.63% | 51.16 ms |

### 1.2. Text-to-Product (Truy vấn văn bản Group A → Ảnh studio)

| Mô hình Encoder | Dim | Hit@1 | Hit@5 | Hit@10 | MRR@10 | Recall@10 | Latency (ms/query) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **OpenAI CLIP (ViT-B/32)** (`openai/clip-vit-base-patch32`) | 512 | 3.60% | 9.20% | 12.80% | 5.86% | 1.06% | 0.99 ms |
| **Google SigLIP (ViT-B/16)** (`google/siglip-base-patch16-224`) | 768 | 56.00% | 88.80% | 96.00% | 69.87% | 28.24% | 5.16 ms |
| **Marqo FashionSigLIP (Proposed)** (`Marqo/marqo-fashionSigLIP`) | 768 | 62.00% | 91.20% | 97.60% | 74.86% | 30.37% | 6.73 ms |

---

## 2. Phân Tích Chi Tiết Theo Kịch Bản Text-to-Product (Group A)

| Kịch bản (Scenario) | Số queries | CLIP Hit@10 | Google SigLIP Hit@10 | FashionSigLIP Hit@10 | CLIP MRR@10 | SigLIP MRR@10 | FashionSigLIP MRR@10 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `S1_category` | 50 | 14.00% | 100.00% | **100.00%** | 3.78% | 73.82% | **82.90%** |
| `S2_attribute` | 50 | 20.00% | 92.00% | **94.00%** | 11.35% | 63.68% | **64.05%** |
| `S3_multi_attribute` | 50 | 14.00% | 98.00% | **100.00%** | 7.39% | 66.50% | **69.58%** |
| `S4_color` | 50 | 6.00% | 100.00% | **100.00%** | 2.65% | 86.33% | **92.67%** |
| `S5_material` | 50 | 10.00% | 90.00% | **94.00%** | 4.12% | 58.99% | **65.10%** |
