# Kế hoạch Đánh giá & So sánh Multimodal Model (Cấu trúc 2 Tầng Tinh Gọn)

Tài liệu này chốt lại **câu chuyện thực nghiệm 2 tầng** để giải thích mạch lạc từ lý do chọn mô hình nền tảng (Backbone) đến hiệu quả của các thuật toán tìm kiếm (Retrieval) trong đồ án.

---

## Tổng quan Kiến trúc 2 Tầng

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ TẦNG 1: CHỌN MÔ HÌNH ENCODER (Encoder Selection)                        │
│  So sánh: OpenAI CLIP (ViT-B/32) vs Google SigLIP vs Marqo FashionSigLIP│
│  👉 Mục tiêu: Chứng minh FashionSigLIP hiểu chi tiết thời trang tốt nhất│
│  📌 Trạng thái: [ ] CẦN CHẠY SCRIPT BENCHMARK                           │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ Chọn Marqo/marqo-fashionSigLIP
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ TẦNG 2: ĐÁNH GIÁ NĂNG LỰC TÌM KIẾM (2 Bài toán Đại diện)               │
│                                                                         │
│  1. Tìm bằng Ảnh (Image-to-Product): E0 vs E1a vs E1b (Grounding DINO)  │
│  2. Tìm bằng Chữ (Text-to-Product — Group B): E0 vs E1 (Multi-Query RRF)│
│  📌 Trạng thái: [x] ĐÃ CÓ ĐẦY ĐỦ SỐ LIỆU & BÁO CÁO                      │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Tầng 1: So sánh & Chọn Encoder (CẦN LÀM)

### 1.1. Câu hỏi nghiên cứu
> *"Để hệ thống hiểu đúng cả ảnh sản phẩm lẫn mô tả/thuật ngữ thời trang (chất liệu, phom dáng, cổ áo, phong cách), nên chọn mô hình embedding nào làm nền tảng?"*

### 1.2. Bộ 3 mô hình đối chứng

| STT | Model ID (HuggingFace / OpenCLIP) | Nhóm kiến trúc | Vai trò trong thực nghiệm | Kỳ vọng |
| :---: | :--- | :--- | :--- | :--- |
| 1 | `openai/clip-vit-base-patch32` | Generic CLIP | Baseline phổ thông đại diện cho VLM đa mục đích | Thấp nhất, hay nhầm chi tiết vải/phom |
| 2 | `google/siglip-base-patch16-224` | Generic SigLIP | Kiểm chứng kiến trúc Sigmoid Loss khi **chưa** fine-tune miền thời trang | Tốt hơn CLIP nhưng vẫn yếu ở thuật ngữ thời trang |
| 3 | `Marqo/marqo-fashionSigLIP` | Domain-Specific Fashion SigLIP | **Mô hình đề xuất (Backbone của hệ thống)** | Vượt trội nhất ở cả Image→Image và Text→Image |

### 1.3. Kịch bản thực nghiệm Tầng 1 (Đề xuất chạy nhanh & công bằng)
Thay vì phải re-index lại toàn bộ Qdrant cho cả 3 model, có thể chạy **in-memory cosine similarity benchmark** (hoặc index tạm trên một tập mẫu cố định):

1. **Tập Catalog (Gallery):** 1.182 SKU YODY (mỗi SKU lấy ảnh studio đại diện hoặc toàn bộ 3.473 ảnh studio).
2. **Tập Truy vấn (Query Set) — 2 bài test nhỏ:**
   - **Image-to-Image:** Lấy mẫu (ví dụ 200–500 ảnh model YODY hoặc toàn bộ tập pilot) truy vấn vào gallery studio.
   - **Text-to-Image:** Lấy một tập query mô tả thuộc tính/ngữ cảnh (ví dụ Group A / Group B trong `data/evaluation/retrieval/`) truy vấn vào gallery studio.
3. **Chỉ số đo (Metrics):**
   - `Hit@1`, `Hit@5`, `Hit@10`
   - `MRR@10` (Mean Reciprocal Rank)
   - `Avg Encoding Latency (ms/item)`
4. **Output cần tạo:**
   - Script benchmark: `evaluation/multimodal/eval_encoder_comparison.py`
   - Báo cáo Markdown thống kê số liệu: `evaluation/reports/encoder_comparison_report.md` (kèm dữ liệu thô `evaluation/reports/encoder_comparison_report.json`)
   - Báo cáo LaTeX chèn thẳng vào khóa luận/đồ án: `evaluation/reports/latex/encoder_comparison_report.tex` (đồng bộ format bảng với `evaluation/reports/latex/yody_text_group_b_report.tex`)

### 1.4. Ước tính thời gian chạy (Apple Silicon MPS)
- **Tải model lần đầu:** `Marqo/marqo-fashionSigLIP` đã có sẵn cache trên máy; `openai/clip-vit-base-patch32` (~600 MB) và `google/siglip-base-patch16-224` (~800 MB) mất khoảng **1–3 phút** tải từ HuggingFace.
- **Thời gian encode & chấm điểm (in-memory, không qua Qdrant):**
  - Nếu lấy **1 ảnh studio chính / SKU** (1.182 ảnh gallery) + tập query mẫu (~200 ảnh model + 180 câu text): khoảng **1–1.5 phút / model** → tổng **~4–6 phút** cho cả 3 model.
  - Nếu lấy **toàn bộ 3.473 ảnh studio** (full multi-view gallery): khoảng **2–3 phút / model** → tổng **~7–10 phút** cho cả 3 model.

---

## Tầng 2: Đánh giá Năng lực Tìm kiếm trên Backbone Đã Chọn (ĐÃ CÓ SỐ LIỆU)

Để bài báo cáo/thuyết trình gọn và dễ theo dõi, Tầng 2 chỉ cần giữ **2 đại diện tiêu biểu nhất** (1 cho Ảnh, 1 cho Chữ):

### 2.1. Đại diện 1: Tìm bằng Ảnh (`Image-to-Product`)
- **Báo cáo chi tiết:** `evaluation/reports/yody_model_e0_vs_e1_comparison.md`
- **Quy mô:** 1.182 SKU (3.473 ảnh studio trong Qdrant, Multi-View MaxSim `group_by="sku"`), truy vấn bằng **7.295 ảnh model** (815 SKUs).
- **So sánh:** `E0` (Full Image) vs `E1a` (Detection Blind — Grounding DINO) vs `E1b` (Category-Guided Grounding DINO).
- **Số liệu nổi bật đã có:**
  - `Micro Hit@1`: `29.20%` (`E0`) → `31.46%` (`E1a`) → **`38.48%` (`E1b`, +9.28%)**
  - `Micro Hit@5`: `53.02%` (`E0`) → `54.61%` (`E1a`) → **`64.13%` (`E1b`, +11.11%)**
  - `MRR@5`: `0.3797` (`E0`) → **`0.4812` (`E1b`)**
  - Lỗi nhầm chéo loại đồ (`Cross-Type Confusion` Áo ↔ Quần): giảm **43.0%** (từ 2.002 ảnh xuống 1.142 ảnh).

### 2.2. Đại diện 2: Tìm bằng Chữ theo Ngữ cảnh (`Text-to-Product` — Group B)
- **Báo cáo chi tiết:** `evaluation/reports/YODY_TEXT_GROUP_B_REPORT.md` (và bản LaTeX `evaluation/reports/latex/yody_text_group_b_report.tex`).
- **Quy mô:** 180 queries chia đều 3 kịch bản (`B1_occasion`, `B2_style`, `B3_sensory`) + **45 queries thẩm định bởi con người** (558 cặp Query–SKU).
- **So sánh:** `E0` (Dense SigLIP thuần) vs `E1` (Multi-Query + RRF Fusion).
- **Số liệu nổi bật đã có:**
  - Trên 180 queries (Weak Labels): `nDCG@10` tăng `26.7%` → **`28.5%`**, `Hit@5` tăng `66.1%` → **`71.7%`**, `Hit@10` tăng `82.8%` → **`85.0%`**.
  - Trên 45 queries (Human Gold Standard): `nDCG@10` tăng `81.2%` → **`84.3%`**, `Hit@10` đạt **`100.0%`** (`E1` không bỏ sót query nào), `Precision@10` đạt **`90.2%`**.

---

## Checklist việc cần làm tiếp

- [x] **Bước 1:** Viết script benchmark Tầng 1 (`evaluation/multimodal/eval_encoder_comparison.py`) so sánh `openai/clip-vit-base-patch32` vs `google/siglip-base-patch16-224` vs `Marqo/marqo-fashionSigLIP` (in-memory, không ảnh hưởng Qdrant Cloud đang chạy).
- [x] **Bước 2:** Chạy script, xuất file JSON (`evaluation/reports/encoder_comparison_report.json`), báo cáo thống kê Markdown (`evaluation/reports/encoder_comparison_report.md`) và báo cáo LaTeX (`evaluation/reports/latex/encoder_comparison_report.tex`).
- [x] **Bước 3:** Tầng 2 (`Image-to-Product` + `Text Group B`) đã hoàn chỉnh và có sẵn báo cáo (kèm LaTeX cho Group B).

### Kết quả Tầng 1 đã đo được (Tóm tắt nhanh)
- **Image-to-Product (300 ảnh model → 1.182 studio SKUs):**
  - OpenAI CLIP (`ViT-B/32`): Hit@1 `9.00%` | Hit@5 `20.67%` | Hit@10 `28.00%` | MRR@10 `14.36%`
  - Google SigLIP (`ViT-B/16`): Hit@1 `36.33%` | Hit@5 `55.67%` | Hit@10 `69.00%` | MRR@10 `44.94%`
  - **Marqo FashionSigLIP (Proposed):** Hit@1 **`39.33%`** | Hit@5 **`61.33%`** | Hit@10 **`73.33%`** | MRR@10 **`49.63%`**
- **Text-to-Product (250 câu Group A → 1.182 studio SKUs):**
  - OpenAI CLIP (`ViT-B/32`): Hit@1 `3.60%` | Hit@10 `12.80%` | MRR@10 `5.86%`
  - Google SigLIP (`ViT-B/16`): Hit@1 `56.00%` | Hit@10 `96.00%` | MRR@10 `69.87%`
  - **Marqo FashionSigLIP (Proposed):** Hit@1 **`62.00%`** | Hit@10 **`97.60%`** | MRR@10 **`74.86%`**
