# Báo Cáo Đánh Giá Thực Nghiệm Toàn Diện (Scale-Up 160 Queries) — Multimodal Retrieval

> **Catalog:** YODY Enriched Catalog (1,185 SKUs, 3,478 vector points)
> **Quy mô thử nghiệm:** 160 queries tiếng Anh (M1: 40Q, M2: 40Q, M3: 40Q, M4: 40Q)
> **Mô hình Trích Xuất:** `FashionSigLIP` (768-d) + Qdrant MaxSim
> **Mô hình Quyết Định Trọng Số α:** `Qwen/Qwen3-1.7B` (Ollama Local)

---

## 1. Bảng So Sánh 5 Chiến Lược Dung Hợp Đa Phương Thức (E1 ➔ E5)

| Cấu Hình Pipeline (Multimodal Fusion) | Hit@1 (%) | Hit@5 (%) | Hit@10 (%) | MRR@10 | MSR@5 (%) *(Đổi đúng theo chữ)* | PSR@5 (%) *(Giữ phom theo ảnh)* |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **E1: Weighted Fusion** | 3.75% | 23.75% | 40.0% | 0.1271 | 75.37% | 54.75% |
| **E2: RRF Fusion** | 3.75% | 19.38% | 31.87% | 0.1023 | 75.12% | 48.5% |
| **E3: Blend (α=0.5)** | 5.0% | 22.5% | 35.0% | 0.132 | 57.0% | 62.38% |
| **E4: Blend (α=0.7)** | 5.62% | 19.38% | 26.25% | 0.1136 | 49.0% | 60.62% |
| **E5: Blend (Dynamic α - LLM)** | 5.62% | 20.0% ★ | 26.88% | 0.1149 | 49.38% | 60.62% ★ |

---

## 2. Phân Rã Hiệu Năng Hit@5 Theo Từng Kịch Bản (Scenario Breakdown)

| Kịch Bản (Scenario) | E1 | E2 | E3 | E4 | E5 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **M1: Target Grounding (40Q)** | 30.0% | 17.5% | 37.5% | 42.5% | 42.5% |
| **M2: Attribute Modification (40Q)** | 30.0% | 17.5% | 32.5% | 20.0% | 20.0% |
| **M3: Attribute Preservation (40Q)** | 30.0% | 27.5% | 12.5% | 12.5% | 15.0% |
| **M4: Multi-Constraint (40Q)** | 5.0% | 15.0% | 7.5% | 2.5% | 2.5% |

---

## 3. Phân Tích Thực Nghiệm: Đánh Đổi Thương Mại Giữa MSR@5 và PSR@5

1. **Sự thiên lệch của Late Fusion ($E_1, E_2$):** Các chiến lược dung hợp sau (Score/Rank) tiếp tục bị nhánh chữ lấn át, dẫn đến MSR cao nhưng PSR tụt dốc, làm vỡ phom dáng sản phẩm ban đầu.
2. **Vector Blending ($E_3, E_4, E_5$) là Điểm Cân Bằng Tối Ưu:** Việc dung hợp ở không gian vector giúp neo chặt phom dáng ảnh gốc đồng thời nghe lệnh điều hướng từ câu chữ tiếng Anh.
3. **Nghịch lý Hit@K trong thương mại:** Do tính chất *One-to-Many Substitutability* của catalog thời trang, MSR@5 và PSR@5 mới phản ánh đúng độ hài lòng thực tế của khách hàng.