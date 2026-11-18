# Kế Hoạch Đánh Giá Thực Nghiệm Multimodal Retrieval (Image + Text)

> **Mục tiêu nghiên cứu:** Đánh giá năng lực của hệ thống tìm kiếm thời trang đa phương thức khi người dùng kết hợp đồng thời **Hình ảnh tham chiếu (Reference Image)** và **Văn bản yêu cầu (Text Query)** trên catalog thời trang YODY (**1.185 SKUs**, 3.478 vector points).
> **Phương pháp luận cốt lõi:** **Target-First Benchmark Construction** — Xây dựng cặp truy vấn từ các sản phẩm có thật trong catalog để đảm bảo 100% ground truth khả thi và kiểm chứng được.
> **Trục so sánh thực nghiệm:** Đối đầu 7 cấu hình pipeline từ đơn phương thức ($E_0$ Image-only, $E_1$ Text-only), dung hợp điểm/thứ hạng ($E_2$ Weighted, $E_3$ RRF), đến dung hợp vector nhúng ($E_4, E_5$ Fixed $\alpha$, $E_6$ LLM Dynamic $\alpha$).
> **Lộ trình quy mô:** **Giai đoạn 1 (Pilot 40 queries)** để kiểm chứng pipeline $\rightarrow$ **Giai đoạn 2 (Scale-up 120–160 queries)** để phục vụ báo cáo và luận văn.

---

## 1. Thiết Kế 4 Nhóm Kịch Bản Thử Nghiệm (Scenarios Taxonomy)

Thay vì thử nghiệm ngẫu nhiên, benchmark được cấu trúc thành 4 kịch bản thực tế của thương mại điện tử thời trang:

```mermaid
flowchart TD
    MultimodalInput["User Query: Reference Image + Text"] --> Router{"Phân loại Kịch bản Multimodal"}
    
    Router -->|"M1: Target Grounding<br/>(Ảnh model nhiều đồ + 'áo khoác')"| M1_Pipe["Pipeline DINO Guided Crop<br/>+ FashionSigLIP Image Vector"]
    Router -->|"M2: Attribute Modification<br/>(Ảnh polo đỏ + 'nhưng màu xanh')"| M2_Pipe["Vector Blending (v_img + v_txt)<br/>Qwen Dynamic α = 0.70 - 0.85"]
    Router -->|"M3: Attribute Preservation<br/>(Ảnh áo hoa + 'giữ hoa, đổi tay ngắn')"| M3_Pipe["Vector Blending (v_img + v_txt)<br/>Qwen Dynamic α = 0.50 - 0.70"]
    Router -->|"M4: Multi-Constraint<br/>(Ảnh đầm + 'màu đen, dáng suông, không xẻ tà')"| M4_Pipe["Hybrid: Vector Blending + Payload Filter<br/>Qwen Dynamic α = 0.35 - 0.50"]
```

### 1.1. Bảng đặc tả 4 Kịch bản

| Kịch Bản | Tên Kịch Bản | Input (Image + Text) | Năng Lực Cần Đánh Giá | Cơ Chế Hệ Thống Kích Hoạt |
| :---: | :--- | :--- | :--- | :--- |
| **M1** | **Target Grounding** | Ảnh người mẫu mặc nguyên set đồ + Text chỉ định món đồ (*"Find the black trousers"*, *"Lấy chiếc áo khoác ngoài"*). | Khả năng định vị, bóc tách chính xác vật phẩm mục tiêu từ ảnh phức tạp nhiều đồ. | Grounding DINO Guided Detection $\rightarrow$ Crop vật phẩm $\rightarrow$ SigLIP Image Search. |
| **M2** | **Attribute Modification** | Ảnh 1 sản phẩm studio + Text đổi 1 thuộc tính (*"Same polo shirt but in navy blue"*, *"Áo sơ mi này nhưng màu trắng"*). | Khả năng dịch chuyển thuộc tính đơn lẻ trong không gian vector mà không làm biến dạng kiểu dáng. | Vector Blending: $\mathbf{v}_{\text{blend}} = \text{norm}(\alpha \mathbf{v}_{\text{img}} + (1-\alpha) \mathbf{v}_{\text{txt}})$, $\alpha$ cao ($0.75 - 0.85$). |
| **M3** | **Attribute Preservation** | Ảnh sản phẩm + Text giữ thuộc tính A và đổi thuộc tính B (*"Keep the floral pattern, change to short sleeve"*). | Khả năng cân bằng: không bị mất họa tiết/chất liệu gốc khi điều chỉnh phom dáng/độ dài. | Vector Blending: $\alpha$ trung bình ($0.50 - 0.70$) do LLM phân tích. |
| **M4** | **Multi-Constraint Composition** | Ảnh sản phẩm + Text kết hợp 2–3 thay đổi (*"Make it black, oversized fit and without collar"*). | Khả năng dung hợp đa điều kiện phức tạp giữa thị giác và ngôn ngữ. | Vector Blending kết hợp Qdrant Payload Filter cho các điều kiện cứng. |

---

## 2. Phương Pháp Luận Target-First & Cấu Trúc Dữ Liệu Testcase

### 2.1. Quy trình 4 bước tạo Ground Truth Target-First

```mermaid
sequenceDiagram
    participant Catalog as YODY Catalog (1,185 SKUs)
    participant Generator as Script Target-First
    participant Benchmark as Benchmark JSON & Images
    
    Generator->>Catalog: 1. Quét tìm 2 sản phẩm có thật (SKU_ref, SKU_target) cùng dòng
    Catalog-->>Generator: Trả về cặp sản phẩm: SKU_ref (Polo đỏ) & SKU_target (Polo xanh)
    Generator->>Generator: 2. Tính hiệu thuộc tính (Δ Attributes: color_family thay đổi từ Red -> Navy)
    Generator->>Generator: 3. Sinh câu truy vấn tự nhiên: "Find a similar polo shirt but in navy blue"
    Generator->>Benchmark: 4. Lưu testcase hoàn chỉnh (Ảnh ref, Text, Target SKUs, Ground Truth)
```

### 2.2. Cấu trúc một Testcase Chuẩn (Data Schema)

```json
{
  "query_id": "M2_015",
  "scenario": "M2_attribute_modification",
  "modification_type": "color",
  "reference_sku": "APM3451_RED",
  "reference_image_path": "downloads/anh_studio/APM3451/APM3451_RED_01.jpg",
  "text_query": "Same polo shirt but in navy blue",
  "target_skus": ["APM3451_NAVY", "APM3452_NAVY"],
  "required_changes": {
    "color_family": "Navy Blue"
  },
  "preserved_attributes": {
    "category": "Tops",
    "product_type": "Polo shirt",
    "gender": "Men",
    "material": "Pique cotton"
  }
}
```

---

## 3. Quy Chuẩn 5 Nguyên Tắc Vàng Chống Rò Rỉ Dữ Liệu (Zero-Data-Leakage Protocols)

> [!CAUTION]
> **Data Leakage trong Multimodal Retrieval sẽ làm sai lệch toàn bộ kết quả khoa học.** Nếu hệ thống "vô tình" biết trước sản phẩm đích hoặc được mớm metadata, mọi chỉ số Hit@K hay Satisfaction Rate đều trở nên vô giá trị. Toàn bộ quá trình tạo testcase và chạy thực nghiệm bắt buộc phải tuân thủ nghiêm ngặt **5 nguyên tắc độc lập** sau:

```mermaid
flowchart LR
    subgraph Benchmark_GroundTruth ["Ground Truth Độc Lập"]
        GT_SKU["Target SKUs: ['APM3451_NAVY']"]
        GT_Meta["Ground Truth Metadata"]
    end
    
    subgraph Isolated_Search_Input ["Input Hoàn Toàn Bị Cô Lập"]
        RawImg["Raw Image Bytes (SKU_ref)"]
        UserTxt["User Query Text (e.g. 'same but navy blue')"]
    end
    
    subgraph System_BlackBox ["Black-Box Search Pipeline (E0 - E6)"]
        DINO["Grounding DINO (Chỉ đọc User Text)"]
        SigLIP["FashionSigLIP Encoders"]
        Fusion["Vector Blending / RRF"]
        Qdrant["Qdrant Gallery Search"]
    end

    RawImg --> System_BlackBox
    UserTxt --> System_BlackBox
    
    GT_SKU -.->|"⛔ CẤM RÒ RỈ VÀO INPUT"| System_BlackBox
    GT_Meta -.->|"⛔ CẤM TRUYỀN VÀO DINO"| DINO
```

### Nguyên Tắc 1: Input Isolation (Cô lập tuyệt đối đầu vào của Retrieval Runner)
* Pipeline tìm kiếm (`search_multimodal`) chỉ được nhận duy nhất 2 tham số thực tế:
  * `image_bytes`: Luồng byte ảnh tham chiếu gốc.
  * `query`: Chuỗi văn bản người dùng gõ vào.
* **CẤM:** Tuyệt đối không truyền `target_skus`, `target_article_id`, nhãn danh mục ngầm, hay bất kỳ trường metadata nào từ file ground truth vào bất kỳ hàm tìm kiếm nào.

### Nguyên Tắc 2: Disjoint Product Entity ($SKU_{\text{ref}} \neq SKU_{\text{target}}$)
* Trong các kịch bản đổi thuộc tính (M2, M3, M4), ảnh Reference và sản phẩm Target **bắt buộc phải là hai thực thể khác biệt**:
  $$\text{SKU}_{\text{ref}} \cap \text{Target\_SKUs} = \emptyset$$
* Tuyệt đối không lấy ảnh của chính $SKU_{\text{target}}$ làm reference rồi yêu cầu đổi sang chính nó (Self-Target Leakage).

### Nguyên Tắc 3: Lexical Anti-Leakage (Cấm rò rỉ mã định danh trong câu Text)
* Câu text truy vấn do người dùng nhập (hoặc được sinh tự động) tuyệt đối không chứa:
  * Mã SKU (ví dụ: cấm dùng *"find APM3451_NAVY"* hay *"áo mã 3451"*).
  * Mã `article_id` hay tên tệp ảnh nội bộ của hệ thống.
  * Tên sản phẩm độc nhất mà chỉ có duy nhất SKU đích sở hữu.
* Câu text **chỉ chứa ngôn ngữ tự nhiên thuần túy** của khách hàng đi mua sắm (ví dụ: *"same polo shirt but in navy blue"*, *"make it black and oversized"*).

### Nguyên Tắc 4: Blind Grounding DINO (DINO chạy hoàn toàn "mù" metadata ở kịch bản M1)
* Trong kịch bản M1 (Target Grounding), mô hình Grounding DINO chỉ được phân tích dựa trên câu text của user (ví dụ: user nói *"find the black trousers"* $\rightarrow$ DINO nhận prompt là `"black trousers"`).
* **CẤM:** Không được lấy trường `category` hay `product_type` có sẵn trong database của ảnh model để "mớm" ngầm cho DINO dưới dạng Category-Guided Oracle. DINO phải phát hiện vật phẩm từ zero context dựa trên đúng câu nói của khách.

### Nguyên Tắc 5: Evaluator Independence (Bộ đánh giá độc lập hoàn toàn)
* Runner thực thi tìm kiếm chỉ ghi nhận kết quả thô: `retrieved_skus = [sku_1, sku_2, ..., sku_10]`.
* Bộ đánh giá (Evaluator) là một module độc lập riêng biệt, chỉ đọc danh sách `retrieved_skus` và đối chiếu với tập `target_skus` trong file ground truth để tính toán Hit@K và MRR@10. Quá trình tính toán không thể can thiệp hay thay đổi kết quả tìm kiếm.

---

## 4. Giải Pháp Đưa Hình Ảnh Minh Họa Vào Báo Cáo (Markdown & LaTeX)

### 4.1. Đối với Báo Cáo Markdown (`.md`)
Markdown hỗ trợ hiển thị ảnh cục bộ và bảng so sánh trực quan theo 2 cách:

1. **Nhúng trực tiếp đường dẫn file cục bộ (Clickable & Renderable):**
   ```markdown
   | Reference Image (Ảnh Gốc) | Text Modification | Target Product (Kết Quả Kỳ Vọng) |
   | :---: | :---: | :---: |
   | ![Ref](file:///path/to/red_polo.jpg) | *"Same polo shirt but in navy blue"* | ![Target](file:///path/to/navy_polo.jpg) |
   | `APM3451_RED` (Áo polo đỏ) | Đổi sang màu xanh navy | `APM3451_NAVY` (Áo polo xanh navy) |
   ```
2. **Sử dụng bảng ảnh tổng hợp (Composite Grid Image):**
   * Dùng thư viện Python (`PIL`/`matplotlib`) tự động ghép 3 ảnh thành 1 tấm duy nhất: `[Ảnh Reference] + [Mũi tên & Text] = [Ảnh Retrieved Top-1]`.
   * Nhúng ảnh ghép này vào Markdown: `![M2 Case Study](evaluation/reports/images/case_study_m2_01.png)`.

### 4.2. Đối với Báo Cáo LaTeX (`.tex`)
Trong bài báo khoa học hoặc báo cáo tốt nghiệp, ảnh được trình bày bằng môi trường `figure` và `subfigure` chuẩn học thuật:

```latex
\begin{figure}[htbp]
  \centering
  \begin{subfigure}[b]{0.28\textwidth}
    \includegraphics[width=\textwidth]{images/ref_apm3451_red.jpg}
    \caption{Reference Image ($SKU_{\text{ref}}$)}
  \end{subfigure}
  \quad
  \begin{subfigure}[b]{0.35\textwidth}
    \centering
    \vspace{1.5cm}
    \textbf{Text Modification:}\\
    \textit{``Same polo shirt but in navy blue''}
    \vspace{1.5cm}
  \end{subfigure}
  \quad
  \begin{subfigure}[b]{0.28\textwidth}
    \includegraphics[width=\textwidth]{images/target_apm3451_navy.jpg}
    \caption{Retrieved Top-1 ($E_6$ Agent)}
  \end{subfigure}
  \caption{Qualitative example of Composed Image Retrieval (Scenario M2: Color Modification).}
  \label{fig:cir_example_m2}
\end{figure}
```

---

## 5. Hệ Thống Chỉ Số Đánh Giá Cốt Lõi (Evaluation Metrics)

Theo tinh thần tối giản, tập trung vào hiệu quả truy xuất và độ chính xác của việc biến đổi, hệ thống sẽ đo lường các metrics thiết yếu sau:

1. **Hit Rate@K ($K \in \{1, 5, 10\}$):**
   * Tỷ lệ phần trăm các câu truy vấn mà trong Top-$K$ sản phẩm trả về có chứa ít nhất một sản phẩm hợp lệ trong `target_skus`.
2. **Mean Reciprocal Rank (MRR@10):**
   $$\text{MRR@10} = \frac{1}{|Q|} \sum_{i=1}^{|Q|} \frac{1}{\text{rank}_i}$$
   (Đo lường vị trí xuất hiện của sản phẩm đích đầu tiên trong danh sách).
3. **Modification Satisfaction Rate@5 (MSR@5):**
   * Tỷ lệ các sản phẩm trong Top-5 thỏa mãn chính xác thuộc tính cần đổi (ví dụ: thực sự là màu xanh navy).
4. **Preservation Satisfaction Rate@5 (PSR@5):**
   * Tỷ lệ các sản phẩm trong Top-5 giữ đúng các thuộc tính không được đổi (ví dụ: vẫn là áo polo nam, không bị nhảy sang áo phông hay đồ nữ).

*(Đã lược bỏ Dominance Error và P50 Latency để bảng số liệu gọn gàng, tập trung hoàn toàn vào chất lượng truy xuất).*

---

## 6. Ma Trận 7 Thí Nghiệm Đối Đầu ($E_0 \rightarrow E_6$)

Cả 7 cấu hình đều được đánh giá trên cùng một tập benchmark và cùng kho dữ liệu Qdrant MaxSim:

| Mã Thí Nghiệm | Tên Cấu Hình Pipeline | Vector Đầu Vào / Cách Thức Truy Vấn | Mục Tiêu Khoa Học & Đối Sánh |
| :---: | :--- | :--- | :--- |
| **$E_0$** | **Image-Only Baseline** | $\mathbf{v}_{\text{query}} = \mathbf{v}_{\text{img}}$ | Baseline thị giác thuần túy: Chứng minh nếu bỏ qua text thì không thể thực hiện đổi thuộc tính. |
| **$E_1$** | **Text-Only Baseline** | $\mathbf{v}_{\text{query}} = \mathbf{v}_{\text{txt}}$ | Baseline ngôn ngữ: Chứng minh câu text dạng bổ khuyết (*"Same shirt but blue"*) bị thiếu ngữ cảnh ảnh sẽ thất bại. |
| **$E_2$** | **Weighted Score Fusion** | $\text{score}(d) = w_1 \cdot \hat{s}_{\text{img}} + w_2 \cdot \hat{s}_{\text{txt}}$ | Dung hợp ở mức điểm số tương đồng (Score-level) sau khi chuẩn hóa Min-Max. |
| **$E_3$** | **RRF Fusion** | $\text{score}(d) = \sum \frac{1}{60 + \text{rank}_b(d)}$ | Dung hợp ở mức thứ hạng (Rank-level): Khắc phục khoảng cách Modality Gap của CLIP/SigLIP. |
| **$E_4$** | **Vector Blend ($\alpha = 0.5$)** | $\text{norm}(0.5 \mathbf{v}_{\text{img}} + 0.5 \mathbf{v}_{\text{txt}})$ | Dung hợp vector không gian nhúng với trọng số cố định cân bằng 50/50. |
| **$E_5$** | **Vector Blend ($\alpha = 0.7$)** | $\text{norm}(0.7 \mathbf{v}_{\text{img}} + 0.3 \mathbf{v}_{\text{txt}})$ | Dung hợp vector cố định thiên về ảnh gốc (70% ảnh, 30% chữ). |
| **$E_6$** | **Vector Blend (Dynamic $\alpha$)** | $\text{norm}(\alpha \mathbf{v}_{\text{img}} + (1-\alpha) \mathbf{v}_{\text{txt}})$ | **Mô hình đề xuất cốt lõi:** Trọng số $\alpha$ được **LLM Qwen tự động quyết định** dựa trên ngữ nghĩa của câu lệnh chỉnh sửa. |

---

## 7. Lộ Trình Triển Khai 2 Giai Đoạn (Two-Stage Roadmap)

### Giai đoạn 1: Pilot Benchmark (40 Queries — 10 queries/scenario)
* **Mục tiêu:** 
  1. Thẩm định tự động danh mục catalog YODY (Feasibility Audit).
  2. Kiểm tra tính thông suốt của toàn bộ 7 pipeline $E_0 \rightarrow E_6$.
  3. Kiểm tra chất lượng của các cặp Target-First và câu prompt tiếng Anh tuân thủ Zero-Leakage.
* **Quy mô:** 40 queries (10 M1, 10 M2, 10 M3, 10 M4).

### Giai đoạn 2: Mở Rộng Toàn Diện (Scale-up 120–160 Queries)
* Sau khi Pilot thành công và xác nhận các cặp sản phẩm khả thi, mở rộng quy mô lên:
  * **M1 (Target Grounding):** 30–40 queries (trên tập ảnh Model/Feedback).
  * **M2 (Attribute Modification):** 40–50 queries (Color, Pattern, Sleeve).
  * **M3 (Attribute Preservation):** 25–35 queries (Giữ form/chất liệu, đổi chi tiết).
  * **M4 (Multi-Constraint):** 25–35 queries (Đa thuộc tính kết hợp).
* **Tổng quy mô chính thức:** **120 – 160 queries**.
* **Đầu ra hoàn chỉnh:**
  * File Benchmark JSON & CSV.
  * Báo cáo Markdown chi tiết kèm bảng ảnh case study.
  * Báo cáo LaTeX chuẩn Paper (bảng số liệu booktabs, công thức toán học, figure subfigures).
  * Render ảnh bảng kết quả PNG sắc nét.
