# BÁO CÁO TỔNG KẾT THỰC NGHIỆM: TỪ INGESTION ĐẾN `E0`, `E1a (Generic)` & `E1b (Guided)` TRÊN BỘ DỮ LIỆU YODY (`ảnh model`)

Tài liệu này tổng hợp toàn bộ kết quả thực nghiệm đã chạy từ Bước 1 đến Bước 3 trên nhánh `nguyen-week9`.

---

## 1. Tổng kết Bước 1: Ingest Kho Dữ liệu YODY Studio vào Qdrant

| Hạng mục | Thông số / Kết quả |
| :--- | :--- |
| **Nguồn dữ liệu Catalog** | `/Users/nguyencolece/Downloads/ảnh tải/catalog_yody_enriched_en.csv` |
| **Nguồn ảnh Gallery (Index)** | `/Users/nguyencolece/Downloads/ảnh tải/ảnh studio/` |
| **Collection Qdrant** | `product_embeddings` *(đã xóa sạch collection cũ và tạo mới)* |
| **Số lượng sản phẩm (SKUs)** | **1,182 / 1,182 SKUs** *(Tops: 621, Bottoms: 288, Accessories: 189, Full body: 84)* |
| **Tổng số Vector Ảnh Studio đã lưu** | **3,473 points** *(trung bình 2.94 ảnh biến thể màu/góc chụp trên mỗi SKU)* |
| **Cơ chế Truy vấn Đa ảnh** | **Multi-View MaxSim** (`query_points_groups(group_by="sku", group_size=1)`) |
| **Thời gian Ingest** | `205.2 giây` (`59.1 ms / ảnh` trên Apple Silicon MPS) |
| **Script thực thi** | [`scripts/index_yody_dataset.py`](../../scripts/index_yody_dataset.py) |

---

## 2. Tổng kết Bước 2 & Bước 3: Bảng Đối chiếu Toàn diện `E0` vs `E1a` vs `E1b` (Trên Toàn bộ 7,295 `ảnh model`)

* **Tập truy vấn (Query Set — Happy Case):** Toàn bộ **7,295 ảnh** thuộc **815 SKUs** trong thư mục `ảnh model/`.
* **Ba kịch bản thí nghiệm:**
  1. **`E0` — Baseline (`Full Image → SigLIP`):** Đưa nguyên bức ảnh người mẫu vào FashionSigLIP, không qua bước phát hiện hay cắt vùng.
  2. **`E1a` — Detection Blind (`E1_generic: Grounding DINO Generic Prompt → Box Crop → SigLIP`):** Không biết khách đang tìm món đồ nào; dùng prompt chung và tự động chọn 1 hộp trang phục trung tâm lớn nhất để cắt.
  3. **`E1b` — Detection Guided (`E1_guided: Grounding DINO Category-Guided → Box Crop → SigLIP`):** Biết loại sản phẩm cần tìm (`Tops`, `Bottoms`, `Full body`, `Accessories` / `product_type`), dùng Grounding DINO khoanh đúng món đồ mục tiêu trên người mẫu rồi cắt rời đưa vào SigLIP.

### 2.1. Bảng Chỉ số Tổng hợp (Overall Metrics trên 7,295 ảnh)

| Chỉ số Đánh giá (Metric) | `E0` — Baseline (`Full Image`) | `E1a` — Detection Blind (`E1_generic`) | `E1b` — Detection Guided (`E1_guided`) | Chênh lệch `E1a` vs `E0` | Chênh lệch `E1b` vs `E0` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Tổng số ảnh truy vấn (Queries)** | 7,295 | 7,295 | 7,295 | — | — |
| **Số lượng SKUs** | 815 | 815 | 815 | — | — |
| **Số ảnh ĐÚNG ngay Top-1 (`CORRECT_TOP1`)** | **2,130** | **2,295** | **2,807** | `+165 ảnh` | **`+677 ảnh`** |
| **Số ảnh SAI ở Top-1 (`FAIL_TOP1`)** | 5,165 | 5,000 | 4,488 | `-165 ảnh` | **`-677 ảnh`** |
| **Số ảnh ĐÚNG trong Top-5 (`CORRECT_TOP5`)** | 3,868 | 3,984 | **4,678** | `+116 ảnh` | **`+810 ảnh`** |
| **Số ảnh SAI ngoài Top-5 (`FAIL_TOP5`)** | 3,427 | 3,311 | 2,617 | `-116 ảnh` | **`-810 ảnh`** |
| **Lỗi nhầm chéo loại đồ (`Cross-Type Confusion`)** | 2,002 | 2,003 | **1,142** | `+1 ảnh` | **`-860 ảnh (-43.0%)`** |
| **Micro Hit@1 (Top-1 Accuracy)** | **`29.20%`** | **`31.46%`** | **`38.48%`** | `+2.26%` | **`+9.28% (+31.8% rel)`** |
| **Micro Hit@3 (Recall@3)** | `45.21%` | `47.13%` | **`56.56%`** | `+1.92%` | **`+11.35% (+25.1% rel)`** |
| **Micro Hit@5 (Recall@5)** | `53.02%` | `54.61%` | **`64.13%`** | `+1.59%` | **`+11.11% (+21.0% rel)`** |
| **Macro Hit@1 (Balanced per SKU)** | `29.77%` | `32.48%` | **`40.18%`** | `+2.71%` | **`+10.41% (+35.0% rel)`** |
| **Macro Hit@5 (Balanced per SKU)** | `53.65%` | `55.34%` | **`65.13%`** | `+1.69%` | **`+11.48%`** |
| **MRR@5 (Mean Reciprocal Rank)** | `0.3797` | `0.4000` | **`0.4812`** | `+0.0203` | **`+0.1015 (+26.7% rel)`** |
| **nDCG@5** | `0.4171` | `0.4364` | **`0.5212`** | `+0.0193` | **`+0.1041 (+25.0% rel)`** |
| **Detection Coverage Rate (%)** | `100.0%` | **`100.0%`** | **`100.0%`** | `0% Fallback` | `0% Fallback` |
| **Tỷ lệ diện tích hộp giữ lại (`Box Area Ratio`)** | `100.0%` | `61.44%` | **`38.31%`** | Cắt bỏ `38.56%` nền | **Cắt bỏ `61.69%` nền & đồ phụ** |
| **Latency trung bình (`ms / ảnh`)** | **`48.70 ms`** | `285.94 ms` | `284.16 ms` | `+237.2 ms` | `+235.5 ms` |

---

## 3. Phân tích Chuyên sâu theo Nhóm Sản phẩm (Category Breakdown)

### 3.1. So sánh `Hit@1 (%)` và Số ảnh Đúng Top-1 theo từng Category

| Category | Số ảnh Query | `E0` Hit@1 *(Correct/Fail)* | `E1a (Blind)` Hit@1 *(Correct/Fail)* | `E1b (Guided)` Hit@1 *(Correct/Fail)* | Mức tăng `E1b` vs `E0` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Tops** *(Áo)* | 4,868 | `28.84%` *(1,404 / 3,464)* | `31.74%` *(1,545 / 3,323)* | **`39.73%` *(1,934 / 2,934)*** | **+10.89% *(+530 ảnh đúng)*** |
| **Bottoms** *(Quần / Váy)* | 1,788 | `26.12%` *(467 / 1,321)* | `26.12%` *(467 / 1,321)* | **`32.66%` *(584 / 1,204)*** | **+6.54% *(+117 ảnh đúng)*** |
| **Full body** *(Đầm / Bộ)* | 581 | `39.93%` *(232 / 349)* | `44.41%` *(258 / 323)* | **`44.92%` *(261 / 320)*** | **+4.99% *(+29 ảnh đúng)*** |
| **Accessories** *(Phụ kiện)* | 58 | `46.55%` *(27 / 31)* | `43.10%` *(25 / 33)* | **`48.28%` *(28 / 30)*** | **+1.73% *(+1 ảnh đúng)*** |

### 3.2. So sánh `Hit@5 (%)` và `MRR@5` theo từng Category

| Category | `E0` Hit@5 | `E1a (Blind)` Hit@5 | `E1b (Guided)` Hit@5 | `E0` MRR@5 | `E1a (Blind)` MRR@5 | `E1b (Guided)` MRR@5 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tops** *(4,868 ảnh)* | `52.44%` | `54.40%` | **`65.84%`** *(+13.40%)* | `0.3760` | `0.4020` | **`0.4956`** |
| **Bottoms** *(1,788 ảnh)* | `50.11%` | `50.95%` | **`58.45%`** *(+8.34%)* | `0.3443` | `0.3476` | **`0.4211`** |
| **Full body** *(581 ảnh)* | `63.17%` | `64.37%` | **`64.89%`** *(+1.72%)* | `0.4919` | `0.5224` | **`0.5280`** |
| **Accessories** *(58 ảnh)* | `89.66%` | `87.93%` | **`87.93%`** | `0.6557` | `0.6256` | **`0.6586`** |

---

## 4. Phân tích Dịch chuyển Trạng thái Từng Ảnh (`Transition Matrix`: `E0` $\rightarrow$ `E1`)

Khi đối chiếu từng bức ảnh một giữa `E0` và `E1` trên tổng số **7,295 ảnh**:

| Trạng thái dịch chuyển (`E0` $\rightarrow$ `E1`) | `E0` $\rightarrow$ `E1a (Generic - Blind)` | `E0` $\rightarrow$ `E1b (Category-Guided)` | Ý nghĩa |
| :--- | :---: | :---: | :--- |
| **`FAIL` $\rightarrow$ `CORRECT` *(Được cứu sống)*** | **409 ảnh** | **946 ảnh** | Những ảnh `E0` đoán sai ở Top-1 nhưng nhờ DINO cắt bỏ đồ thừa/nền nên đoán **ĐÚNG ngay Top-1**! |
| **`CORRECT` $\rightarrow$ `CORRECT` *(Giữ vững)*** | **1,886 ảnh** | **1,861 ảnh** | Những ảnh cả `E0` và `E1` đều đoán đúng ở Top-1. |
| **`CORRECT` $\rightarrow$ `FAIL` *(Bị tụt hạng)*** | 244 ảnh | 269 ảnh | Đa số rơi xuống Top-2 hoặc Top-3 do một số mẫu áo trơn khi cắt quá sát mất gợi ý tỷ lệ cơ thể. |
| **`FAIL` $\rightarrow$ `FAIL` *(Cả hai cùng sai Top-1)*** | 4,756 ảnh | 4,219 ảnh | Các SKU có kiểu dáng quá giống nhau hoặc khác màu chụp giữa Model và Studio. |
| **Tổng cộng tăng ròng (`Net Gain @ Top-1`)** | **`+165 ảnh` *(2,130 $\rightarrow$ 2,295)*** | **`+677 ảnh` *(2,130 $\rightarrow$ 2,807)*** | **Tăng trưởng ròng vượt trội ở `E1b`!** |

---

## 5. Bản đồ Toàn bộ Các File Output & CSV Đã Xuất

### 5.1. File Tổng hợp Ngang hàng 7,295 Ảnh (`E0` vs `E1a` vs `E1b` trên cùng 1 dòng)
* 📊 **[`yody_model_e0_vs_e1_side_by_side_all_7295.csv`](yody_model_e0_vs_e1_side_by_side_all_7295.csv)**: Mỗi dòng là 1 bức ảnh kèm kết quả `E0`, `E1a`, `E1b` cạnh nhau và cột `transition_E0_to_E1b` (`FAIL->CORRECT`, `CORRECT->CORRECT`...) để bạn lọc Excel cực dễ!

### 5.2. Thư mục Phân loại `Correct / Fail` của Từng Thí nghiệm

1. **Thư mục `E0 (Baseline)` — [`evaluation/reports/yody_model_e0_results/`](yody_model_e0_results/):**
   * [`e0_model_summary.md`](yody_model_e0_results/e0_model_summary.md) & [`e0_model_summary.json`](yody_model_e0_results/e0_model_summary.json)
   * [`e0_model_all.csv`](yody_model_e0_results/e0_model_all.csv) *(7,295 ảnh)*
   * [`e0_model_correct_top1.csv`](yody_model_e0_results/e0_model_correct_top1.csv) *(2,130 ảnh ĐÚNG Top-1)*
   * [`e0_model_failed_top1.csv`](yody_model_e0_results/e0_model_failed_top1.csv) *(5,165 ảnh SAI Top-1)*
   * [`e0_model_correct_top5.csv`](yody_model_e0_results/e0_model_correct_top5.csv) *(3,868 ảnh ĐÚNG Top-5)*
   * [`e0_model_failed_top5.csv`](yody_model_e0_results/e0_model_failed_top5.csv) *(3,427 ảnh SAI ngoài Top-5)*

2. **Thư mục `E1a (E1_generic - Blind)` — [`evaluation/reports/yody_model_e1_generic_full_results/`](yody_model_e1_generic_full_results/):**
   * [`e1_generic_model_summary.md`](yody_model_e1_generic_full_results/e1_generic_model_summary.md) & [`e1_generic_model_summary.json`](yody_model_e1_generic_full_results/e1_generic_model_summary.json)
   * [`e1_generic_model_all.csv`](yody_model_e1_generic_full_results/e1_generic_model_all.csv) *(7,295 ảnh)*
   * [`e1_generic_model_correct_top1.csv`](yody_model_e1_generic_full_results/e1_generic_model_correct_top1.csv) *(2,295 ảnh ĐÚNG Top-1)*
   * [`e1_generic_model_failed_top1.csv`](yody_model_e1_generic_full_results/e1_generic_model_failed_top1.csv) *(5,000 ảnh SAI Top-1)*
   * [`e1_generic_model_correct_top5.csv`](yody_model_e1_generic_full_results/e1_generic_model_correct_top5.csv) *(3,984 ảnh ĐÚNG Top-5)*
   * [`e1_generic_model_failed_top5.csv`](yody_model_e1_generic_full_results/e1_generic_model_failed_top5.csv) *(3,311 ảnh SAI ngoài Top-5)*

3. **Thư mục `E1b (E1_guided - Category-Guided)` — [`evaluation/reports/yody_model_e1_guided_full_results/`](yody_model_e1_guided_full_results/):**
   * [`e1_guided_model_summary.md`](yody_model_e1_guided_full_results/e1_guided_model_summary.md) & [`e1_guided_model_summary.json`](yody_model_e1_guided_full_results/e1_guided_model_summary.json)
   * [`e1_guided_model_all.csv`](yody_model_e1_guided_full_results/e1_guided_model_all.csv) *(7,295 ảnh)*
   * [`e1_guided_model_correct_top1.csv`](yody_model_e1_guided_full_results/e1_guided_model_correct_top1.csv) *(2,807 ảnh ĐÚNG Top-1)*
   * [`e1_guided_model_failed_top1.csv`](yody_model_e1_guided_full_results/e1_guided_model_failed_top1.csv) *(4,488 ảnh SAI Top-1)*
   * [`e1_guided_model_correct_top5.csv`](yody_model_e1_guided_full_results/e1_guided_model_correct_top5.csv) *(4,678 ảnh ĐÚNG Top-5)*
   * [`e1_guided_model_failed_top5.csv`](yody_model_e1_guided_full_results/e1_guided_model_failed_top5.csv) *(2,617 ảnh SAI ngoài Top-5)*

### 5.3. Bộ Kiểm tra Trực quan `Detection Sanity Check` (100 SKUs) & File Cache Box
* 📂 **[`evaluation/reports/dino_sanity_check_100_skus_model/`](dino_sanity_check_100_skus_model/)**: Chứa 100 ảnh ghép `[Ảnh gốc + Khung đỏ DINO] | [Ảnh DINO Crop]` trải đều 100 SKUs và file bảng chấm [`sanity_check_100_skus.csv`](dino_sanity_check_100_skus_model/sanity_check_100_skus.csv).
* 💾 **[`evaluation/reports/yody_dino_boxes_model.json`](yody_dino_boxes_model.json)**: Lưu toàn bộ tọa độ Bounding Box của 7,295 ảnh (sẵn sàng tái sử dụng ngay cho `E2 — SAM 2`).
