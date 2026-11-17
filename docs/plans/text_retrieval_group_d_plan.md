# Kế Hoạch Đánh Giá Text Retrieval — Group D: Ambiguous & Subjective Search (Clarification Gate + Step-Back)

> **Mục tiêu nghiên cứu:** Đánh giá năng lực của hệ thống AI bán lẻ thời trang trong việc xử lý các truy vấn mơ hồ, thiếu thông tin (Underspecified) hoặc mang tính cảm tính, chủ quan (Subjective) thông qua hai cơ chế thông minh: **Clarification Gate (Cổng làm rõ ý định)** và **Step-Back Query Generation (Khái quát hóa có bảo toàn ràng buộc)**.
> **Tập dữ liệu kiểm thử (Catalog YODY):** `catalog_yody_enriched_en.csv` (**1.182 SKUs** thời trang thực tế).
> **Quy mô đề xuất:** **90 queries** (chia đều trên 3 kịch bản: D1 Underspecified, D2 Subjective / Step-Back, D3 Well-Specified Control).
> **Trục so sánh thực nghiệm:** So sánh đối đầu giữa **$E_0$ (Blind Retrieval Baseline — Cưỡng ép tìm kiếm trực tiếp)** và **$E_1$ (Proposed: Clarification Gate + Step-Back Reasoning)**.

---

## 1. Cơ Sở Lý Luận & Vị Trí Của Group D Trong Hệ Thống Toàn Diện

### 1.1. So sánh 4 nhóm truy vấn (Group A $\rightarrow$ B $\rightarrow$ C $\rightarrow$ D)

```mermaid
flowchart TD
    UserQuery["User Natural Language Query"] --> ClarificationGate{"Clarification Gate<br/>(Qwen Slot Extraction)"}
    
    ClarificationGate -->|"D1: Quá mơ hồ / Thiếu slot<br/>(needs_clarification = True)"| StopRetrieval["🛑 DỪNG TÌM KIẾM<br/>Hỏi câu hỏi làm rõ (Clarification Question)"]
    ClarificationGate -->|"D2: Chủ quan / Cảm tính<br/>(needs_clarification = False)"| StepBack["🔄 Kích hoạt Step-Back Query<br/>Khái quát hóa bối cảnh -> RRF Fusion"]
    ClarificationGate -->|"D3: Đầy đủ / Rõ ràng<br/>(needs_clarification = False)"| Router["Phân luồng Retrieval"]

    Router -->|"Group A: Trực tiếp<br/>(Áo polo nam đen)"| SigLIP["FashionSigLIP Text Tower"]
    Router -->|"Group B: Ngữ cảnh<br/>(Đồ đi phỏng vấn)"| MultiQuery["Catalog-Grounded Multi-Query + RRF"]
    Router -->|"Group C: Ràng buộc logic<br/>(Polo dưới 300k size XL)"| Filter["Dynamic Payload Filter + SigLIP"]
```

* **Group A (Direct Search):** Tên sản phẩm, màu sắc, phom dáng trực quan rõ ràng $\rightarrow$ FashionSigLIP xử lý xuất sắc.
* **Group B (Semantic & Contextual Search):** Hoàn cảnh sử dụng (Occasion), Gu thẩm mỹ (Style), Cảm giác vải (Sensory) $\rightarrow$ LLM Multi-Query + RAG-Fusion.
* **Group C (Complex Constraint Search):** Ràng buộc số học (giá trần, giá sàn), kích cỡ tồn kho, phủ định họa tiết $\rightarrow$ Dynamic Payload Filter trên Qdrant.
* **Group D (Ambiguous & Subjective Search):**
  * **Tại sao cần Group D?** Trong thực tế, khách hàng thường xuyên nhập những câu cực kỳ mơ hồ: *"Tư vấn đồ cho mình"*, *"Shop có đồ nào đẹp không"*, *"Tìm cho tôi đồ đi làm thanh lịch"*.
  * Nếu hệ thống tìm kiếm thông thường cố gắng "đoán mò" (Blind Retrieval), nó sẽ trả về những sản phẩm ngẫu nhiên, gây thất vọng cho khách hàng.
  * **Hệ thống AI thông minh phải biết dừng lại để hỏi (Clarification Gate)** hoặc **biết tự lùi một bước để nhìn rộng hơn (Step-Back Query)** trước khi truy xuất.

---

## 2. Thiết Kế 3 Kịch Bản Thử Nghiệm Group D (90 Queries)

Benchmark gồm **90 queries**, chia đều thành 3 kịch bản cốt lõi:

```mermaid
pie title Phân Bổ 90 Queries Group D Benchmark
    "D1: Underspecified (Cần hỏi lại)" : 30
    "D2: Subjective / Step-Back (Cảm tính)" : 30
    "D3: Well-Specified Control (Đối chứng)" : 30
```

### 2.1. Kịch bản D1 — Underspecified / Open-Ended (30 Queries)
* **Đặc điểm:** Câu truy vấn thiếu các thông tin cốt lõi (không rõ giới tính, không rõ loại trang phục, hoặc câu nói chuyện phiếm).
* **Mục tiêu hệ thống:** **Clarification Gate PHẢI kích hoạt** (`needs_clarification: True`), dừng truy xuất, chỉ ra các slot bị thiếu (`missing_slots`) và sinh câu hỏi lịch sự (`question`).
* **Ví dụ mẫu:**
  * *"I need some nice clothes to wear."* $\rightarrow$ Thiếu: `target_customer` (Nam/Nữ), `product_type`, `occasion`.
  * *"Tư vấn giúp mình đồ đi tiệc với."* $\rightarrow$ Thiếu: `target_customer`, `style`.
  * *"Shop có mẫu nào đang hot trend không?"* $\rightarrow$ Thiếu: `target_customer`, `category`.
* **Ground Truth:**
  * `expected_needs_clarification: True`
  * `expected_missing_slots: ["target_customer", "product_type"]` (ít nhất 1 slot cốt lõi).

### 2.2. Kịch bản D2 — Subjective / Ambiguous Search (30 Queries)
* **Đặc điểm:** Người dùng đã có định hướng sản phẩm nhưng đi kèm các tính từ mang tính cảm tính chủ quan hoặc ngữ cảnh đa nghĩa (ví dụ: *"đẹp"*, *"thanh lịch"*, *"nhẹ nhàng"*, *"thoải mái"*).
* **Mục tiêu hệ thống:** **KHÔNG được hỏi phiền khách** (`needs_clarification: False`), nhưng **PHẢI kích hoạt Step-Back Query** để khái quát hóa ý định và mở rộng không gian tìm kiếm an toàn qua RRF fusion.
* **Ví dụ mẫu:**
  * *"Nice and comfortable top for everyday office work"* $\rightarrow$ Step-back: *"smart casual work top"*.
  * *"Đồ đi dã ngoại cuối tuần mặc nhẹ nhàng"* $\rightarrow$ Step-back: *"casual outdoor clothing"*.
  * *"Quần mặc thoải mái cho mùa hè"* $\rightarrow$ Step-back: *"breathable summer bottoms"*.
* **Ground Truth:**
  * `expected_needs_clarification: False`
  * `expected_step_back_active: True`
  * Ràng buộc bảo toàn: Giới tính và loại sản phẩm (nếu có) phải được giữ nguyên trong Step-back query.

### 2.3. Kịch bản D3 — Well-Specified Control Baseline (30 Queries)
* **Đặc điểm:** Câu truy vấn đã đầy đủ chi tiết cụ thể (Negative Control).
* **Mục tiêu hệ thống:** **Clarification Gate KHÔNG ĐƯỢC CHẶN** (`needs_clarification: False`) và đi thẳng vào Direct Retrieval không trễ nải.
* **Ví dụ mẫu:**
  * *"Men's black cotton polo shirt"*
  * *"Women's high-waisted wide-leg jeans"*
  * *"Áo gió nam chống nước có mũ màu đen"*
* **Ground Truth:**
  * `expected_needs_clarification: False`
  * `expected_step_back_active: False`

---

## 3. Thiết Lập Thí Nghiệm Đối Đầu ($E_0$ vs $E_1$)

| Tiêu chí | $E_0$: Blind Retrieval Baseline | $E_1$: Proposed Interactive Agent (Gate + Step-Back) |
| :--- | :--- | :--- |
| **Cơ chế xử lý D1 (Mơ hồ)** | Bỏ qua kiểm tra, cố tình encode vector SigLIP để tìm bừa | **Clarification Gate kích hoạt**: Dừng tìm kiếm, trả về câu hỏi làm rõ thân thiện |
| **Cơ chế xử lý D2 (Chủ quan)** | Chỉ tìm 1 câu vector đơn lập, dễ bị kẹt vào các từ cảm tính phi visual | **Step-Back Query Generation**: Khái quát hóa ý định + Multi-Query RRF Fusion |
| **Cơ chế xử lý D3 (Cụ thể)** | Đi thẳng vào tìm kiếm | Đi thẳng vào tìm kiếm (Zero-friction path) |
| **Trải nghiệm khách hàng** | Dễ bị "rác" kết quả, ảo giác, thiếu tương tác | Tương tác thông minh, đúng tâm lý mua sắm, gợi ý chuẩn xác |

---

## 4. Hệ Thống Chỉ Số Đánh Giá (Evaluation Metrics)

Khác với Group B và C, Group D tập trung vào **Năng Lực Ra Quyết Định Đối Thoại (Conversational Decision Quality)**:

### 4.1. Chỉ số Phân loại của Clarification Gate (Binary Decision Metrics)
* **True Positive (TP):** Query mơ hồ (D1) $\rightarrow$ Gate kích hoạt hỏi lại (Chính xác).
* **True Negative (TN):** Query cụ thể (D2, D3) $\rightarrow$ Gate KHÔNG hỏi, cho đi tiếp (Chính xác).
* **False Positive (FP - Over-asking Penalty):** Query đã rõ ràng mà Gate vẫn chặn lại hỏi phiền khách (Lỗi phá vỡ trải nghiệm).
* **False Negative (FN - Under-asking / Hallucination):** Query quá mơ hồ mà Gate vẫn cố tìm bừa (Lỗi đoán mò).
* **Công thức tính:**
  $$\text{Gate Accuracy} = \frac{\text{TP} + \text{TN}}{\text{TP} + \text{TN} + \text{FP} + \text{FN}} \times 100\%$$
  $$\text{Gate Precision} = \frac{\text{TP}}{\text{TP} + \text{FP}}, \quad \text{Gate Recall} = \frac{\text{TP}}{\text{TP} + \text{FN}}, \quad \text{Gate F1} = 2 \cdot \frac{P \cdot R}{P + R}$$

### 4.2. Chỉ số Trích xuất Slot (Slot Extraction Quality)
* **Slot Precision & Recall:** Tỷ lệ trích xuất đúng các trường đã có trong câu (`product_type`, `target_customer`, `color`, `occasion`...).
* **Missing Slot Relevance:** Đánh giá xem slot bị báo thiếu có thực sự là yếu tố then chốt cần thiết để tìm đồ hay không.

### 4.3. Chỉ số Bảo toàn Ràng buộc Step-Back (Constraint Preservation Rate)
* Đo tỷ lệ Step-back query do Qwen sinh ra **bảo toàn 100% các ràng buộc đã có** (ví dụ: câu gốc nói đồ nam thì Step-back không được tự ý biến thành đồ nữ).

### 4.4. Đo Lường Độ Trễ (Latency P50 / P95)
* Đo thời gian phản hồi giữa Direct Path (~35 ms) so với qua bước Clarification Gate (~250 - 800 ms với Qwen-1.7B).

---

## 5. Lộ Trình Triển Khai (Roadmap)

1. **Giai đoạn 1: Sinh bộ Benchmark 90 Queries** (`scripts/generate_yody_group_d_benchmark.py`):
   * Tạo file `data/evaluation/retrieval/group_d_yody_90.json` và `.csv`.
   * Gán nhãn Ground Truth rõ ràng cho từng query: `expected_needs_clarification`, `expected_missing_slots`, `expected_step_back`.
2. **Giai đoạn 2: Viết Runner Thử Nghiệm Đối Đầu** (`evaluation/multimodal/eval_text_group_d.py`):
   * Tích hợp gọi trực tiếp `_clarification_for()` và `build_step_back_messages()` từ `backend/app/services/rag_service.py` trên nền Qwen Ollama.
   * Chạy song song cả hai luồng $E_0$ (Blind) và $E_1$ (Proposed).
3. **Giai đoạn 3: Báo Cáo & Trực Quan Hóa (Reports & LaTeX)**:
   * Xuất ma trận nhầm lẫn (Confusion Matrix: TP, TN, FP, FN).
   * Tạo báo cáo Markdown `evaluation/reports/YODY_TEXT_GROUP_D_REPORT.md` và bảng LaTeX chuẩn paper `evaluation/reports/latex/yody_text_group_d_report.tex`.
   * Render ảnh preview bảng số liệu để đưa vào slide / bài báo.
