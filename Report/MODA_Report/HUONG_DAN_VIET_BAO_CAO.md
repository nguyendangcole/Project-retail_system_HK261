# Hướng dẫn viết báo cáo — MODA

> Tài liệu nội bộ của nhóm, đi kèm **`main.pdf`** (71 trang, bản build ngày 18/11/2026).  
> **tr.** = số trang in ở chân trang của báo cáo; **PDF** = số trang hiển thị trong trình xem PDF (Preview, Acrobat…).  
> Mọi số mục, số hình/bảng và số trang dưới đây được lấy tự động từ bản build này. Khi nội dung thay đổi, số trang sẽ dịch đi — số mục và số hình/bảng vẫn giữ nguyên nếu không thêm/bớt mục.

## Mục lục
1. [Thông tin chung](#1-thông-tin-chung)
2. [Việc cần chốt trước khi viết](#2-việc-cần-chốt-trước-khi-viết)
3. [Bảng phân công — đối chiếu toàn báo cáo](#3-bảng-phân-công--đối-chiếu-toàn-báo-cáo)
4. [Hướng dẫn chi tiết theo từng mục](#4-hướng-dẫn-chi-tiết-theo-từng-mục)
5. [Danh sách hình cần chuẩn bị](#5-danh-sách-hình-cần-chuẩn-bị)
6. [Danh sách bảng và số liệu cần điền](#6-danh-sách-bảng-và-số-liệu-cần-điền)
7. [Việc cần làm theo từng người](#7-việc-cần-làm-theo-từng-người)
8. [Quy ước làm việc, biên dịch và nộp](#8-quy-ước-làm-việc-biên-dịch-và-nộp)

## 1. Thông tin chung

| Sinh viên | Họ tên | Tên gọi trong tài liệu | Tài khoản git | Mảng chính (đề xuất theo lịch sử commit) |
|---|---|---|---|---|
| Student 1 | Nguyễn Quốc Cường | Cường | `Cuongnguyen` | Storefront, trợ lý trên web, kiosk RFID; các phần chung (Abstract, Chương 1, 5, 6) |
| Student 2 | Đặng Duy Nguyên | Nguyên | `nguyendangcole` | Encoder đa phương thức, truy hồi sản phẩm, thực nghiệm ảnh & văn bản |
| Student 3 | Nguyễn Hoàng Phát | Phát | `ken125678` *(cần xác nhận)* | Backend FastAPI, Qdrant, RAG sổ tay, routing |

Trạng thái các phần trong báo cáo:
- **Đã viết sẵn — cần duyệt**: phần chung của cả đồ án (Abstract, Acknowledgment, Member Contributions, toàn bộ Chương 1, các mục Summary 2.8, 3.7, bản nháp 6.1, 6.2, 7.1). Người phụ trách đọc lại, sửa cho đúng thực tế.
- **Có khung ý chính — cần viết**: các mục kỹ thuật. Mỗi gạch đầu dòng tiếng Anh trong PDF là một ý → triển khai thành một đoạn văn, giữ thứ tự.
- **Ô nét đứt màu xám** trong PDF: hình chưa có (mô tả ở [mục 5](#5-danh-sách-hình-cần-chuẩn-bị)). **Ô “…”**: số liệu chưa điền (xem [mục 6](#6-danh-sách-bảng-và-số-liệu-cần-điền)).

## 2. Việc cần chốt trước khi viết

- [ ] Tên đề tài chính thức (đang tạm: *Multimodal AI Assistant System for Fashion Retail Stores*).
- [ ] Loại đồ án và học kỳ (đang tạm: *Specialized Project, Semester 261, Academic Year 2026–2027, December 2026*).
- [ ] MSSV của 3 thành viên; tên hội đồng, chủ tịch, thư ký (trang bìa).
- [ ] Phát xác nhận tài khoản git `ken125678`; cả nhóm xác nhận phân công ở [mục 3](#3-bảng-phân-công--đối-chiếu-toàn-báo-cáo).
- [ ] Cả nhóm duyệt các phần đã viết sẵn (Abstract, Chương 1, 6, 7).

Tất cả thông tin đề tài và thành viên chỉ sửa **một chỗ**: khối *Project and team information* trong `main.tex`.

## 3. Bảng phân công — đối chiếu toàn báo cáo

| Mục | Tiêu đề trong báo cáo | tr. | PDF | Phụ trách | Hỗ trợ | Độ dài | Trạng thái | Hạn |
|---|---|---|---|---|---|---|---|---|
| — | Trang bìa | 1 | 1 | Cường | — | — | Đã có — điền MSSV, hội đồng | ../12 |
| — | Instructor’s Signature | i | 2 | — | — | — | Giữ nguyên template | ../12 |
| — | Declaration of Authenticity | ii | 3 | — | — | — | Đã có | ../12 |
| — | Member Contributions | iii–v | 4–6 | Cường (gộp) | — | — | Đã viết — mỗi người duyệt phần mình | ../12 |
| — | Acknowledgment | vi | 7 | Cường | — | — | Đã viết sẵn — cần duyệt | ../12 |
| — | Abstract | vii–viii | 8–9 | Cường | — | — | Đã viết sẵn — cần duyệt | ../12 |
| — | Table of Glossary | ix–x | 10–11 | Cả nhóm | — | — | Tự sinh | ../12 |
| — | Contents, List of Tables, List of Figures | xi–xvi | 12–17 | — | — | — | Tự sinh | ../12 |
| **1** | **Introduction** | **1** | **18** | | | | | |
| 1.1 | Motivation | 1 | 18 | Cường | Nguyên, Phát | 1.5–2 trang | Đã viết sẵn — cần duyệt | ../12 |
| 1.2 | Goals | 2 | 19 | Cường | Nguyên, Phát | 1 trang | Đã viết sẵn — cần duyệt | ../12 |
| 1.3 | Scope | 4 | 21 | Cường | Nguyên, Phát | 1–1.5 trang | Đã viết sẵn — cần duyệt | ../12 |
| 1.4 | Project Structure | 5 | 22 | Cường | — | 0.5 trang | Đã viết sẵn — cần duyệt | ../12 |
| 1.5 | Summary | 6 | 23 | Cường | — | 0.3 trang | Đã viết sẵn — cần duyệt | ../12 |
| **2** | **Theoretical Background** | **7** | **24** | | | | | |
| 2.1 | Multimodal Representation Learning | 7 | 24 | Nguyên | — | 2–3 trang | Có khung ý chính — cần viết | ../12 |
| 2.2 | Vector Search and Hybrid Retrieval | 8 | 25 | Phát | Nguyên (mục 2.2.6 MaxSim) | 2.5–3 trang | Có khung ý chính — cần viết | ../12 |
| 2.3 | Open-Vocabulary Detection and Segmentation | 10 | 27 | Nguyên | — | 1.5–2 trang | Có khung ý chính — cần viết | ../12 |
| 2.4 | Large Language Models and Retrieval-Augmented Generation | 11 | 28 | Phát | Nguyên (mục 2.4.4) | 2.5–3 trang | Có khung ý chính — cần viết | ../12 |
| 2.5 | RFID Technology in Retail | 12 | 29 | Cường | — | 2 trang | Có khung ý chính — cần viết | ../12 |
| 2.6 | Technology | 14 | 31 | Phát | Cả nhóm (mỗi người điền dòng của mình) | 1–1.5 trang | Có khung ý chính — cần viết | ../12 |
| 2.7 | Related Work | 15 | 32 | Cường (2.7.1), Nguyên (2.7.2), Phát (2.7.3) | — | 2.5–3 trang | Có khung ý chính — cần viết | ../12 |
| 2.8 | Summary | 15 | 32 | Phát | — | 0.5 trang | Đã viết sẵn — cần duyệt | ../12 |
| **3** | **System Design and Implementation** | **17** | **34** | | | | | |
| 3.1 | Overall Architecture | 17 | 34 | Phát | Cả nhóm | 2 trang | Có khung ý chính — cần viết | ../12 |
| 3.2 | Module 1: Data Ingestion and Catalogue | 19 | 36 | Phát | Nguyên (multi-view, YODY/Sobie) | 3 trang | Có khung ý chính — cần viết | ../12 |
| 3.3 | Module 2: Multimodal Product Retrieval | 21 | 38 | Nguyên | Phát (API, filter) | 4–5 trang | Có khung ý chính — cần viết | ../12 |
| 3.4 | Module 3: Conversational Assistant | 23 | 40 | Phát | Nguyên (sinh câu trả lời, Qwen) | 3–4 trang | Có khung ý chính — cần viết | ../12 |
| 3.5 | Module 4: Storefront and Assistant Workspace | 24 | 41 | Cường | — | 3 trang | Có khung ý chính — cần viết | ../12 |
| 3.6 | Module 5: RFID Self-Scan Kiosk | 26 | 43 | Cường | — | 3–4 trang | Có khung ý chính — cần viết | ../12 |
| 3.7 | Summary | 28 | 45 | Phát | — | 0.5 trang | Đã viết sẵn — cần duyệt | ../12 |
| **4** | **Experiment and Evaluation** | **30** | **47** | | | | | |
| 4.1 | Dataset | 31 | 48 | Nguyên | Phát (mục 4.1.3) | 2.5–3 trang | Có khung ý chính — cần viết | ../12 |
| 4.2 | Evaluation Metrics | 33 | 50 | Nguyên | Phát (mục 4.2.2), Cường (metric kiosk) | 2 trang | Có khung ý chính — cần viết | ../12 |
| 4.3 | Experimental Results | 34 | 51 | Nguyên, Phát, Cường | — | 10–14 trang | Có khung ý chính — cần viết | ../12 |
| 4.3.1 | Image Retrieval | 34 | 51 | Nguyên | — | 3–4 trang | Có khung ý chính — cần viết | ../12 |
| 4.3.2 | Text Retrieval | 35 | 52 | Nguyên | — | 4–5 trang | Có khung ý chính — cần viết | ../12 |
| 4.3.3 | Conversational Assistant | 36 | 53 | Phát | — | 2–3 trang | Có khung ý chính — cần viết | ../12 |
| 4.3.4 | System Performance and Application Testing | 37 | 54 | Cường | Phát | 1.5–2 trang | Có khung ý chính — cần viết | ../12 |
| 4.4 | Summary | 37 | 54 | Nguyên | — | 0.5 trang | Có khung ý chính — cần viết | ../12 |
| **5** | **Application** | **38** | **55** | | | | | |
| 5.1 | Application Overview | 39 | 56 | Cường | Phát (triển khai backend) | 1 trang | Có khung ý chính — cần viết | ../12 |
| 5.2 | Online Storefront and Chat Assistant | 40 | 57 | Cường | — | 2–3 trang | Có khung ý chính — cần viết | ../12 |
| 5.3 | Assistant Workspace | 41 | 58 | Cường | — | 1.5–2 trang | Có khung ý chính — cần viết | ../12 |
| 5.4 | In-Store RFID Kiosk | 42 | 59 | Cường | — | 2–3 trang | Có khung ý chính — cần viết | ../12 |
| 5.5 | System Demonstration | 43 | 60 | Cường | Cả nhóm (mỗi người kiểm tra kịch bản liên quan module mình) | 2–3 trang | Có khung ý chính — cần viết | ../12 |
| **6** | **Conclusion** | **45** | **62** | | | | | |
| 6.1 | Summary | 45 | 62 | Cường | Cả nhóm | 1.5–2 trang | Đã viết nháp — cần điền kết quả | ../12 |
| 6.2 | Limitations | 46 | 63 | Cả nhóm (mỗi người module mình) | Phát gộp | 1 trang | Đã viết nháp — cần duyệt | ../12 |
| **7** | **Plan For Phase 2** | **47** | **64** | | | | | |
| 7.1 | Plan For Phase 2 | 47 | 64 | Cả nhóm | Phát gộp | 2–3 trang | Đã viết nháp — cần cả nhóm quyết định | ../12 |
| — | References | 49–51 | 66–68 | Cả nhóm | — | — | Tự sinh | ../12 |
| — | Appendix A — API Endpoint Reference | 52–53 | 69–70 | Phát (AI service), Cường (storefront) | — | — | Đã điền từ mã nguồn — cần kiểm tra | ../12 |
| — | Appendix B — Weekly Work Log | 54 | 71 | Cả nhóm | — | — | Có khung — cần điền | ../12 |

Cột **Hạn** để nhóm tự điền. Phân công là đề xuất theo phần việc mỗi người đã làm trong repo — cả nhóm chốt lại.

## 4. Hướng dẫn chi tiết theo từng mục

### Phần đầu báo cáo

#### Trang bìa — tr. 1 · PDF 1
- **File:** `sections/cover-page.tex`  
- **Phụ trách:** Cường · **Trạng thái:** Đã có — điền MSSV, hội đồng
- Thông tin lấy từ khối *Project and team information* trong `main.tex` — chỉ sửa ở đó.
- [ ] Điền MSSV 3 thành viên (`\StudentOneID`…).
- [ ] Điền hội đồng (COUNCIL, CHAIRPERSON, SECRETARY).
- [ ] Xác nhận tên đề tài, loại đồ án (Specialized/Capstone), học kỳ 261, tháng nộp.

#### Instructor’s Signature — tr. i · PDF 2
- **File:** `sections/ins-signature.tex`  
- **Phụ trách:** — · **Trạng thái:** Giữ nguyên template

#### Declaration of Authenticity — tr. ii · PDF 3
- **File:** `sections/decl-of-authen.tex`  
- **Phụ trách:** — · **Trạng thái:** Đã có

#### Member Contributions — tr. iii–v · PDF 4–6
- **File:** `sections/member-contributions.tex`  
- **Phụ trách:** Cường (gộp) · **Trạng thái:** Đã viết — mỗi người duyệt phần mình
- Viết theo mẫu báo cáo tham khảo: bảng thành viên → đóng góp chung → đóng góp từng người → chữ ký.
- Gạch đầu dòng là đề xuất dựa trên lịch sử commit; mỗi người sửa phần mình (3–5 ý, động từ quá khứ, có kết quả đo được nếu có).
- [ ] Phát xác nhận tài khoản git `ken125678` là của Phát.

#### Acknowledgment — tr. vi · PDF 7
- **File:** `sections/ack.tex`  
- **Phụ trách:** Cường · **Trạng thái:** Đã viết sẵn — cần duyệt
- Đã viết (giữ lời văn template + cảm ơn cộng đồng mã nguồn mở).
- [ ] Nếu có: thêm lời cảm ơn đơn vị/cửa hàng cung cấp dữ liệu sản phẩm và thiết bị đọc RFID.

#### Abstract — tr. vii–viii · PDF 8–9
- **File:** `sections/abstract.tex`  
- **Phụ trách:** Cường · **Trạng thái:** Đã viết sẵn — cần duyệt
- Đã viết 4 đoạn: bối cảnh → hệ thống → kết quả → định hướng.
- Hai số liệu lấy từ `evaluation/reports/YODY_TEXT_GROUP_A_REPORT.md` (Hit@10 = 96.0%, ~35 ms) và `YODY_TEXT_GROUP_C_REPORT.md` (CSR@10 41.1% → 88.4%).
- [ ] Khi Chương 4 xong: kiểm tra 2 số liệu khớp bảng 4.5/4.6; có thể thay câu cuối đoạn 3 bằng 1 số liệu ảnh khách chụp hoặc routing.

#### Table of Glossary — tr. ix–x · PDF 10–11
- **File:** `sections/table-of-glossary.tex`  
- **Phụ trách:** Cả nhóm · **Trạng thái:** Tự sinh
- Chỉ mục được dùng bằng `\gls{...}` mới hiện ra. Thêm từ viết tắt mới theo mẫu trong file.

#### Contents, List of Tables, List of Figures — tr. xi–xvi · PDF 12–17
- **File:** `sections/contents.tex`  
- **Phụ trách:** — · **Trạng thái:** Tự sinh
- Tự cập nhật khi biên dịch; không sửa tay.

### Chương 1 — Introduction (tr. 1 · PDF 18)

#### 1.1 Motivation — tr. 1 · PDF 18
- **File:** `sections/1.Introduction/1.1.Motivation.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** Nguyên, Phát · **Độ dài:** 1.5–2 trang · **Trạng thái:** Đã viết sẵn — cần duyệt
- **Viết gì:**
  - Đã viết đủ: bối cảnh → 5 thách thức (in đậm như template) → cơ hội công nghệ → câu dẫn vào mục tiêu.
  - Duyệt giọng văn; có thể thêm 1–2 số liệu thị trường bán lẻ thời trang Việt Nam (bắt buộc kèm nguồn trong `sections/ref.bib`).
- **Tư liệu trong repo:** `README.md`; `docs/architecture/rfid_self_scan_kiosk.md` (mục 1.1 *Why*)

#### 1.2 Goals — tr. 2 · PDF 19
- **File:** `sections/1.Introduction/1.2.Goals.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** Nguyên, Phát · **Độ dài:** 1 trang · **Trạng thái:** Đã viết sẵn — cần duyệt
- **Viết gì:**
  - Đã viết 5 mục tiêu theo dạng `enumerate` của template.
  - Nếu hội đồng yêu cầu mục tiêu đo được: thêm chỉ tiêu cụ thể vào mục tiêu 2–3 (ví dụ Hit@10, CSR@10, routing accuracy) và đối chiếu với Chương 4.
- **Cần làm / xác nhận:**
  - [ ] Cả nhóm xác nhận câu cuối: Specialized Project hoàn thành mục tiêu 1–3, mục tiêu 4–5 ở mức prototype + đánh giá offline; Capstone kiểm thử với người dùng thật.

#### 1.3 Scope — tr. 4 · PDF 21
- **File:** `sections/1.Introduction/1.3.Scope.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** Nguyên, Phát · **Độ dài:** 1–1.5 trang · **Trạng thái:** Đã viết sẵn — cần duyệt
- **Các tiểu mục trong PDF:** 1.3.1 Inclusions (tr. 4); 1.3.2 Exclusions (tr. 4); 1.3.3 Project Timeline (tr. 5)
- **Viết gì:**
  - Đã viết Inclusions / Exclusions / Project Timeline.
  - Phần loại trừ của kiosk lấy từ `docs/architecture/rfid_self_scan_kiosk.md` mục 1.3.
- **Cần làm / xác nhận:**
  - [ ] Nguyên xác nhận: dự án có fine-tune mô hình nào không (câu “builds on pretrained models” vẫn đúng nếu có fine-tune, nhưng nên ghi rõ ở Chương 3).
  - [ ] Cả nhóm xác nhận mô tả giai đoạn Capstone khớp với Chương 7.

#### 1.4 Project Structure — tr. 5 · PDF 22
- **File:** `sections/1.Introduction/1.4.Thesis-structure.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** — · **Độ dài:** 0.5 trang · **Trạng thái:** Đã viết sẵn — cần duyệt
- **Viết gì:**
  - Đã viết mô tả 7 chương. Chỉ cần sửa nếu thay đổi cấu trúc chương.

#### 1.5 Summary — tr. 6 · PDF 23
- **File:** `sections/1.Introduction/1.5.Conclusion.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** — · **Độ dài:** 0.3 trang · **Trạng thái:** Đã viết sẵn — cần duyệt
- **Viết gì:**
  - Đã viết đoạn tóm tắt chương.

### Chương 2 — Theoretical Background (tr. 7 · PDF 24)

#### 2.1 Multimodal Representation Learning — tr. 7 · PDF 24
- **File:** `sections/2.Theory/2.1.Multimodal Representation Learning.tex`  
- **Phụ trách:** Nguyên · **Hỗ trợ:** — · **Độ dài:** 2–3 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 2.1.1 Contrastive Vision–Language Pre-training (tr. 7); 2.1.2 Sigmoid Loss for Language–Image Pre-training (tr. 7); 2.1.3 Fashion-Specific Encoders (tr. 8)
- **Viết gì:**
  - Triển khai mỗi gạch đầu dòng thành 1 đoạn: dual-encoder & học tương phản (CLIP) → loss sigmoid (SigLIP) → mô hình chuyên thời trang (FashionCLIP, Marqo-FashionSigLIP 768 chiều).
  - Giải thích đủ ký hiệu trong 2 công thức loss đã có sẵn.
  - Nhấn mạnh vì sao truy vấn văn bản phải so với **vector ảnh** (đúng chiều mô hình được huấn luyện).
- **Tư liệu trong repo:** `docs/architecture/multimodal_retrieval.md` mục 1.1
- **Hình / bảng của mục:**
  - Hình 2.1 — *Dual-encoder vision–language model* (tr. 8 · PDF 25)
- **Cần làm / xác nhận:**
  - [ ] Thêm 1–2 câu so sánh SigLIP với CLIP (gạch đầu dòng *Why it matters*).

#### 2.2 Vector Search and Hybrid Retrieval — tr. 8 · PDF 25
- **File:** `sections/2.Theory/2.2.Vector Search and Hybrid Retrieval.tex`  
- **Phụ trách:** Phát · **Hỗ trợ:** Nguyên (mục 2.2.6 MaxSim) · **Độ dài:** 2.5–3 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 2.2.1 Dense Retrieval (tr. 8); 2.2.2 Approximate Nearest Neighbour Search (tr. 9); 2.2.3 Vector Databases (tr. 9); 2.2.4 Sparse Retrieval with BM25 (tr. 9); 2.2.5 Rank Fusion (tr. 9); 2.2.6 Multi-View Product Representation (tr. 10)
- **Viết gì:**
  - Chỉ trình bày lý thuyết (cách hệ thống dùng để ở Chương 3). Mỗi tiểu mục: định nghĩa → công thức → ưu/nhược điểm.
  - Có thể thêm hình minh hoạ RRF giống Figure 2.4 của báo cáo mẫu (hai danh sách xếp hạng hợp nhất thành một).
- **Tư liệu trong repo:** `docs/architecture/multimodal_retrieval.md`; `docs/architecture/rag_pipeline.md`; `docs/plans/multiview_maxsim_plan.md`
- **Cần làm / xác nhận:**
  - [ ] Phát: viết rõ cách Qdrant lưu dense + sparse vector trong cùng collection (mục 2.2.3).
  - [ ] Nguyên: so sánh MaxSim với ảnh đại diện / mean-pooling (mục 2.2.6).

#### 2.3 Open-Vocabulary Detection and Segmentation — tr. 10 · PDF 27
- **File:** `sections/2.Theory/2.3.Detection and Segmentation.tex`  
- **Phụ trách:** Nguyên · **Hỗ trợ:** — · **Độ dài:** 1.5–2 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 2.3.1 Consumer-to-Shop Retrieval (tr. 10); 2.3.2 Grounding DINO (tr. 10); 2.3.3 Segment Anything Model 2 (tr. 10)
- **Viết gì:**
  - Giải thích khoảng cách miền giữa ảnh studio và ảnh người mẫu / ảnh khách chụp (consumer-to-shop).
  - Giới thiệu Grounding DINO (phát hiện theo câu lệnh văn bản) và SAM 2 (phân vùng theo prompt hộp). Chỉ lý thuyết; cách áp dụng E1a/E1b/E2b để ở mục 3.3.
- **Tư liệu trong repo:** `docs/plans/yody_detection_segmentation_retrieval_plan.md`
- **Hình / bảng của mục:**
  - Hình 2.2 — *From a query photo to a garment crop and mask* (tr. 11 · PDF 28)

#### 2.4 Large Language Models and Retrieval-Augmented Generation — tr. 11 · PDF 28
- **File:** `sections/2.Theory/2.4.LLM and RAG.tex`  
- **Phụ trách:** Phát · **Hỗ trợ:** Nguyên (mục 2.4.4) · **Độ dài:** 2.5–3 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 2.4.1 Large Language Models (tr. 11); 2.4.2 Retrieval-Augmented Generation (tr. 11); 2.4.3 Text Embeddings for Vietnamese (tr. 12); 2.4.4 Query Understanding and Reformulation (tr. 12)
- **Viết gì:**
  - Lý thuyết LLM và RAG ở mức đủ để hiểu Chương 3.
  - Mục 2.4.4 (routing, multi-query, step-back, câu hỏi làm rõ) là nền tảng của thực nghiệm nhóm B và D — Nguyên viết.
- **Tư liệu trong repo:** `docs/architecture/rag_pipeline.md`; `docs/architecture/context_builder_summary.md`; `docs/plans/text_retrieval_group_b_plan.md`; `docs/plans/text_retrieval_group_d_plan.md` (nhánh `nguyen-week11`)
- **Cần làm / xác nhận:**
  - [ ] Ghi đúng kích thước model Qwen2.5 đang dùng và cách chạy (Ollama — xem `ai/rag/generation/ollama_client.py`).

#### 2.5 RFID Technology in Retail — tr. 12 · PDF 29
- **File:** `sections/2.Theory/2.5.RFID Technology.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** — · **Độ dài:** 2 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 2.5.1 UHF RFID and the EPC Gen2 Standard (tr. 12); 2.5.2 Tag Data Encoding (tr. 13); 2.5.3 Readers and Host Interfaces (tr. 13); 2.5.4 RFID in Fashion Retail (tr. 13)
- **Viết gì:**
  - Lý thuyết đủ để hiểu mục 3.6: tag thụ động UHF, chuẩn EPC Gen2, bộ nhớ tag, mã hoá EPC (SGTIN-96), loại đầu đọc và cách kết nối, kiểm soát vùng đọc.
- **Tư liệu trong repo:** `docs/architecture/rfid_self_scan_kiosk.md` (mục 2, 4); `docs/architecture/rfid_reader_setup.vi.md`
- **Hình / bảng của mục:**
  - Hình 2.3 — *Components of a UHF RFID system* (tr. 13 · PDF 30)
- **Cần làm / xác nhận:**
  - [ ] Xác nhận dải tần UHF tại Việt Nam (920–923 MHz) với nhà cung cấp đầu đọc.
  - [ ] Mục 2.5.4: thêm ví dụ thương mại có nguồn (thêm vào `ref.bib`).

#### 2.6 Technology — tr. 14 · PDF 31
- **File:** `sections/2.Theory/2.6.Technology.tex`  
- **Phụ trách:** Phát · **Hỗ trợ:** Cả nhóm (mỗi người điền dòng của mình) · **Độ dài:** 1–1.5 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - Điền cột *Version* trong bảng (xem `requirements.txt`, `pyproject.toml`, `apps/storefront/package.json`: Next.js 15, React 19, Tailwind CSS 3).
  - Sau bảng viết 1 đoạn giải thích lựa chọn FastAPI, Qdrant, Next.js (lý do chi tiết để ở Chương 3).
- **Hình / bảng của mục:**
  - Bảng 2.1 — *Technology stack by architectural layer* (tr. 14 · PDF 31)

#### 2.7 Related Work — tr. 15 · PDF 32
- **File:** `sections/2.Theory/2.7.Related Work.tex`  
- **Phụ trách:** Cường (2.7.1), Nguyên (2.7.2), Phát (2.7.3) · **Hỗ trợ:** — · **Độ dài:** 2.5–3 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 2.7.1 Commercial Solutions (tr. 15); 2.7.2 Academic Research (tr. 15); 2.7.3 Research Gap (tr. 15)
- **Viết gì:**
  - Văn phong như `Retail_system___CE_project/sections/related_work.tex`: mỗi hệ thống/hướng nghiên cứu 1 đoạn mở đầu bằng tên in đậm, nêu *họ làm gì* và *còn thiếu gì so với đề tài*.
  - Có thể thêm bảng so sánh (hệ thống × tính năng). Kết thúc bằng Research Gap dẫn vào thiết kế.
- **Cần làm / xác nhận:**
  - [ ] Cường — mục 2.7.1: tìm nguồn trích dẫn cho Amazon, Shopee/Lazada, Zalando, Uniqlo, Decathlon và chatbot của nhà bán lẻ Việt Nam; thêm vào `ref.bib`.

#### 2.8 Summary — tr. 15 · PDF 32
- **File:** `sections/2.Theory/2.8.Summary.tex`  
- **Phụ trách:** Phát · **Hỗ trợ:** — · **Độ dài:** 0.5 trang · **Trạng thái:** Đã viết sẵn — cần duyệt
- **Viết gì:**
  - Đã viết đoạn tóm tắt chương; chỉnh nếu nội dung 2.1–2.7 thay đổi.

### Chương 3 — System Design and Implementation (tr. 17 · PDF 34)

#### 3.1 Overall Architecture — tr. 17 · PDF 34
- **File:** `sections/3.System Design and Implementation/3.1.Overall Architecture.tex`  
- **Phụ trách:** Phát · **Hỗ trợ:** Cả nhóm · **Độ dài:** 2 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - Vẽ hình kiến trúc tổng thể (draw.io) rồi triển khai 4 gạch đầu dòng thành đoạn văn.
  - Lưu ý hệ thống có **hai** máy chủ: dịch vụ AI (FastAPI) và máy chủ storefront (Next.js API routes, gọi sang FastAPI, có trợ lý dự phòng khi AI backend lỗi).
  - Bảng module đã có sẵn.
- **Hình / bảng của mục:**
  - Hình 3.1 — *System design* (tr. 17 · PDF 34)
  - Bảng 3.1 — *Modules of the system* (tr. 18 · PDF 35)

#### 3.2 Module 1: Data Ingestion and Catalogue — tr. 19 · PDF 36
- **File:** `sections/3.System Design and Implementation/3.2.Module 1 Data Ingestion.tex`  
- **Phụ trách:** Phát · **Hỗ trợ:** Nguyên (multi-view, YODY/Sobie) · **Độ dài:** 3 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 3.2.1 Module Design (tr. 19); 3.2.2 Catalogue Normalisation (tr. 19); 3.2.3 Product Vector Index (tr. 19); 3.2.4 Knowledge Base Ingestion (tr. 20); 3.2.5 Storefront Catalogue (tr. 20); 3.2.6 Strengths and Limitations (tr. 20)
- **Viết gì:**
  - Mỗi tiểu mục: đầu vào → xử lý → đầu ra. Chỉ mô tả *cách xây*; thống kê dữ liệu để ở mục 4.1.
- **Tư liệu trong repo:** `AI04-SETUP.md` (schema Qdrant, ánh xạ payload); `docs/architecture/rag_pipeline.md` (chunking); `scripts/index_products.py`, `scripts/index_yody_dataset.py`; `apps/storefront/supabase/schema.sql`
- **Hình / bảng của mục:**
  - Hình 3.2 — *Data ingestion pipeline* (tr. 19 · PDF 36)
  - Bảng 3.2 — *Qdrant payload schema of the product collection* (tr. 20 · PDF 37)
- **Cần làm / xác nhận:**
  - [ ] Ghi rõ cách tạo caption / thuộc tính tiếng Anh cho catalogue (Phát/Nguyên).
  - [ ] Điền các dòng còn trống của bảng payload (tên trường giá, các trường lọc khác).
  - [ ] Viết mục Strengths and Limitations.

#### 3.3 Module 2: Multimodal Product Retrieval — tr. 21 · PDF 38
- **File:** `sections/3.System Design and Implementation/3.3.Module 2 Multimodal Retrieval.tex`  
- **Phụ trách:** Nguyên · **Hỗ trợ:** Phát (API, filter) · **Độ dài:** 4–5 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 3.3.1 Module Design (tr. 21); 3.3.2 Query Image Preprocessing (tr. 21); 3.3.3 Query Understanding and Constraint-Aware Search (tr. 22); 3.3.4 LLM-Assisted Query Planning (tr. 22); 3.3.5 Strengths and Limitations (tr. 22)
- **Viết gì:**
  - Module trọng tâm — viết kỹ nhất. Thứ tự: thiết kế chung → chiến lược so khớp & hợp nhất → tiền xử lý ảnh (E0/E1a/E1b/E2b) → hiểu truy vấn & ràng buộc → lập kế hoạch truy vấn bằng LLM → điểm mạnh/hạn chế.
  - Tên biến thể (E0, E1a, …) phải **trùng** với bảng kết quả ở mục 4.3. Mô tả cơ chế; con số để ở Chương 4.
- **Tư liệu trong repo:** `docs/architecture/multimodal_retrieval.md`; `docs/plans/yody_detection_segmentation_retrieval_plan.md`; `docs/plans/text_retrieval_group_b_plan.md`, `..._group_c_plan.md`, `..._group_d_plan.md`; `docs/retrieval-flow-clarification-gate.drawio`
- **Hình / bảng của mục:**
  - Hình 3.3 — *Multimodal retrieval flow* (tr. 21 · PDF 38)
  - Hình 3.4 — *Query image preprocessing variants* (tr. 22 · PDF 39)
- **Cần làm / xác nhận:**
  - [ ] Giải thích lý do chọn chế độ fusion mặc định *blend*.
  - [ ] Viết mục Strengths and Limitations.

#### 3.4 Module 3: Conversational Assistant — tr. 23 · PDF 40
- **File:** `sections/3.System Design and Implementation/3.4.Module 3 Conversational Assistant.tex`  
- **Phụ trách:** Phát · **Hỗ trợ:** Nguyên (sinh câu trả lời, Qwen) · **Độ dài:** 3–4 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 3.4.1 Module Design (tr. 23); 3.4.2 Query Routing (tr. 23); 3.4.3 Knowledge Retrieval (tr. 23); 3.4.4 Context Building and Answer Generation (tr. 23); 3.4.5 Strengths and Limitations (tr. 24)
- **Viết gì:**
  - Mô tả một lượt chat từ đầu đến cuối bằng sơ đồ tuần tự, rồi đi vào từng bước.
  - Nêu rõ cơ chế chống bịa: chỉ trả lời từ ngữ cảnh, sản phẩm phải có SKU thật, câu hỏi chính sách trả lời từ sổ tay.
- **Tư liệu trong repo:** `backend/app/api/routes/chat.py`; `backend/app/services/knowledge_service.py`; `ai/rag/core/semantic_router.py`; `ai/rag/generation/prompts.py`; `docs/architecture/rag_pipeline.md`; `docs/slides/week5_rag_chat_flow.pptx`
- **Hình / bảng của mục:**
  - Hình 3.5 — *Chat request flow* (tr. 23 · PDF 40)
- **Cần làm / xác nhận:**
  - [ ] Trích một prompt rút gọn vào mục 3.4.4.
  - [ ] Viết mục Strengths and Limitations.

#### 3.5 Module 4: Storefront and Assistant Workspace — tr. 24 · PDF 41
- **File:** `sections/3.System Design and Implementation/3.5.Module 4 Storefront.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** — · **Độ dài:** 3 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 3.5.1 Module Design (tr. 24); 3.5.2 Storefront (tr. 24); 3.5.3 Chat Assistant Integration (tr. 24); 3.5.4 Assistant Workspace and Tools (tr. 25); 3.5.5 Strengths and Limitations (tr. 25)
- **Viết gì:**
  - Tập trung vào thiết kế và cách tích hợp (ảnh chụp màn hình để ở Chương 5).
  - Làm rõ: storefront gọi AI backend thế nào và tự xử lý ra sao khi backend chậm/lỗi; ghép sản phẩm theo SKU; công cụ workspace và quyền riêng tư (selfie xử lý trong trình duyệt).
- **Tư liệu trong repo:** `apps/storefront/README.md`; `apps/storefront/docs/ASSISTANT-UX.md`; `apps/storefront/docs/ASSISTANT-WORKSPACE.md`; `apps/storefront/lib/assistant.ts`, `lib/assistant-tools.ts`
- **Hình / bảng của mục:**
  - Hình 3.6 — *Storefront and assistant integration* (tr. 24 · PDF 41)
- **Cần làm / xác nhận:**
  - [ ] Viết mục Strengths and Limitations.

#### 3.6 Module 5: RFID Self-Scan Kiosk — tr. 26 · PDF 43
- **File:** `sections/3.System Design and Implementation/3.6.Module 5 RFID Kiosk.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** — · **Độ dài:** 3–4 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 3.6.1 Requirements and Design Decisions (tr. 26); 3.6.2 Reader Integration (tr. 26); 3.6.3 Tag Registry and In-Store Stock (tr. 27); 3.6.4 Kiosk Application Flow (tr. 27); 3.6.5 Security and Privacy (tr. 28); 3.6.6 Strengths and Limitations (tr. 28)
- **Viết gì:**
  - Bảng quyết định thiết kế đã có (rút gọn từ mục 2 của spec). Tiếp theo: tích hợp đầu đọc → đăng ký tag & tồn kho tại cửa hàng → luồng màn hình → bảo mật, quyền riêng tư.
- **Tư liệu trong repo:** `docs/architecture/rfid_self_scan_kiosk.md`; `docs/architecture/rfid_reader_setup.vi.md`; `apps/storefront/lib/kiosk.ts`, `lib/kiosk-relay.ts`, `lib/rfid-tags.ts`
- **Hình / bảng của mục:**
  - Hình 3.7 — *Kiosk hardware and software architecture* (tr. 27 · PDF 44)
  - Hình 3.8 — *Kiosk screen states* (tr. 28 · PDF 45)
  - Bảng 3.3 — *Design decisions of the RFID kiosk* (tr. 26 · PDF 43)
- **Cần làm / xác nhận:**
  - [ ] Mô tả cách chống đọc lặp / lọc tag (debouncing).
  - [ ] Strengths and Limitations: ví dụ Safari trên iPad không có Web Serial/Bluetooth nên cần máy tính relay.

#### 3.7 Summary — tr. 28 · PDF 45
- **File:** `sections/3.System Design and Implementation/3.7.Summary.tex`  
- **Phụ trách:** Phát · **Hỗ trợ:** — · **Độ dài:** 0.5 trang · **Trạng thái:** Đã viết sẵn — cần duyệt
- **Viết gì:**
  - Đã viết đoạn tóm tắt 5 module; chỉnh lại khi 3.1–3.6 hoàn thành.

### Chương 4 — Experiment and Evaluation (tr. 30 · PDF 47)

#### 4.1 Dataset — tr. 31 · PDF 48
- **File:** `sections/4.Experiments and Evaluation/4.1.Dataset.tex`  
- **Phụ trách:** Nguyên · **Hỗ trợ:** Phát (mục 4.1.3) · **Độ dài:** 2.5–3 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 4.1.1 Product Catalogues and Image Sets (tr. 31); 4.1.2 Text Query Benchmarks (tr. 32); 4.1.3 Knowledge Base and Assistant Question Sets (tr. 32)
- **Viết gì:**
  - Số liệu trong Bảng 4.1 và 4.2 đã điền sẵn từ kế hoạch/báo cáo trong repo — **đối chiếu lại** trước khi giữ.
  - Bổ sung: nguồn gốc và quyền sử dụng ảnh của từng bộ dữ liệu; quy trình tạo truy vấn (LLM sinh + người duyệt); cách gán nhãn mức độ liên quan (ESCI: 2/1/0); 1–2 ví dụ truy vấn mỗi nhóm.
- **Tư liệu trong repo:** `docs/plans/yody_detection_segmentation_retrieval_plan.md`; `docs/plans/multiview_maxsim_plan.md`; `docs/plans/text_retrieval_group_*_plan.md`; `evaluation/validation/README.md`; `data/knowledge/`
- **Hình / bảng của mục:**
  - Bảng 4.1 — *Product catalogues and image sets* (tr. 31 · PDF 48)
  - Bảng 4.2 — *Text retrieval benchmark query sets* (tr. 32 · PDF 49)
- **Cần làm / xác nhận:**
  - [ ] Điền số SKU/ảnh của MODA test catalogue và số ảnh Sobie (Bảng 4.1).
  - [ ] Điền kịch bản của nhóm D (nhánh `nguyen-week11`, Bảng 4.2).
  - [ ] Phát: số chunk của sổ tay, số câu hỏi kiến thức (script routing nhắc tới 22 câu hỏi sổ tay) và số câu của tập routing (mục 4.1.3).

#### 4.2 Evaluation Metrics — tr. 33 · PDF 50
- **File:** `sections/4.Experiments and Evaluation/4.2.Evaluation Metrics.tex`  
- **Phụ trách:** Nguyên · **Hỗ trợ:** Phát (mục 4.2.2), Cường (metric kiosk) · **Độ dài:** 2 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 4.2.1 Retrieval Metrics (tr. 33); 4.2.2 Assistant Metrics (tr. 33); 4.2.3 System Metrics (tr. 34)
- **Viết gì:**
  - Kiểu trình bày của template: tên metric in đậm → ý nghĩa → công thức → giải thích ký hiệu → ví dụ đọc kết quả.
  - Nêu cả **micro (theo truy vấn)** và **macro (theo sản phẩm)** cho Recall@K vì tập truy vấn ảnh mất cân bằng — xem `.agents/rules/retrieval_evaluation.md`.
- **Cần làm / xác nhận:**
  - [ ] Viết công thức CSR@K và No-Match Accuracy.
  - [ ] Phát: chốt cách chấm chất lượng câu trả lời (chấm tay hay LLM-judge).
  - [ ] Cường: định nghĩa metric của kiosk (thời gian từ lúc đọc tag đến khi hiện sản phẩm).

#### 4.3 Experimental Results — tr. 34 · PDF 51
- **File:** `sections/4.Experiments and Evaluation/4.3.Results.tex`  
- **Phụ trách:** Nguyên, Phát, Cường · **Hỗ trợ:** — · **Độ dài:** 10–14 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - Mỗi thực nghiệm theo cùng khuôn: **câu hỏi nghiên cứu → thiết lập → bảng kết quả → phân tích (ví dụ lỗi) → kết luận 1 câu**.
  - Số liệu lấy từ `evaluation/reports/` (nhánh `main` và `nguyen-week11`); ghi commit/ngày chạy vào chú thích bảng. Ô “…” là chỗ cần điền.

##### 4.3.1 Image Retrieval — tr. 34 · PDF 51
- **File:** `sections/4.Experiments and Evaluation/4.3.Results.tex`  
- **Phụ trách:** Nguyên · **Hỗ trợ:** — · **Độ dài:** 3–4 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - Trả lời RQ1–RQ4 của kế hoạch YODY: lợi ích của bỏ nền; ảnh sạch vs. ảnh khách chụp; phát hiện chung vs. theo danh mục; độ chính xác vs. độ trễ/bộ nhớ.
  - Phân tích lỗi kèm ảnh ví dụ (thành công và thất bại).
- **Tư liệu trong repo:** `evaluation/reports/YODY_MODEL_E0_E1_E2_SUMMARY.md`; `evaluation/reports/YODY_FEEDBACK_E0_E1_SUMMARY.md`; `evaluation/reports/YODY_ERROR_AND_SUCCESS_ANALYSIS.md`; `evaluation/multimodal/eval_maxsim_vs_single.py` (Sobie)
- **Hình / bảng của mục:**
  - Bảng 4.3 — *Single-view versus multi-view product representation* (tr. 34 · PDF 51)
  - Bảng 4.4 — *Effect of query-image preprocessing on image retrieval* (tr. 34 · PDF 51)

##### 4.3.2 Text Retrieval — tr. 35 · PDF 52
- **File:** `sections/4.Experiments and Evaluation/4.3.Results.tex`  
- **Phụ trách:** Nguyên · **Hỗ trợ:** — · **Độ dài:** 4–5 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - Bảng tổng nhóm A + bảng so sánh E0/E1 cho nhóm B, C, D; thêm bảng chi tiết theo kịch bản cho từng nhóm (hoặc đưa vào phụ lục).
  - Nêu các truy vấn khó nhất, loại lỗi, và threats to validity (catalogue bias, truy vấn do LLM sinh).
- **Tư liệu trong repo:** `evaluation/reports/YODY_TEXT_GROUP_A_REPORT.md`, `..._B_REPORT.md`, `..._C_REPORT.md` (nhánh `main`); `evaluation/reports/YODY_TEXT_GROUP_D_REPORT.md` và `evaluation/reports/latex/` (nhánh `nguyen-week11`)
- **Hình / bảng của mục:**
  - Bảng 4.5 — *Group A text retrieval results* (tr. 35 · PDF 52)
  - Bảng 4.6 — *Text retrieval: baseline versus proposed methods* (tr. 35 · PDF 52)
- **Cần làm / xác nhận:**
  - [ ] Đảm bảo số liệu nhóm A và C khớp với Abstract và mục 6.1 (Hit@10 = 96.0%; CSR@10 41.1% → 88.4%).

##### 4.3.3 Conversational Assistant — tr. 36 · PDF 53
- **File:** `sections/4.Experiments and Evaluation/4.3.Results.tex`  
- **Phụ trách:** Phát · **Hỗ trợ:** — · **Độ dài:** 2–3 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - So sánh 3 cách truy hồi kiến thức (dense / BM25 / hybrid) và 3 router (rules / semantic / LLM).
  - Kết quả trên tiếng Việt không dấu; nhầm lẫn giữa route policy và mixed; ví dụ câu trả lời đúng và sai.
- **Tư liệu trong repo:** `evaluation/rag/run_eval.py`; `evaluation/rag/run_routing_eval.py` (chạy với `--report`, `--unaccented`)
- **Hình / bảng của mục:**
  - Bảng 4.7 — *Knowledge-base retrieval results* (tr. 36 · PDF 53)
  - Bảng 4.8 — *Query routing results* (tr. 36 · PDF 53)

##### 4.3.4 System Performance and Application Testing — tr. 37 · PDF 54
- **File:** `sections/4.Experiments and Evaluation/4.3.Results.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** Phát · **Độ dài:** 1.5–2 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - Đo độ trễ đầu-cuối cho từng thao tác trong bảng; kiểm thử tự động (pytest backend, `npm run test:rfid`); checklist kiểm thử kiosk trên iPad 11 inch (ngang/dọc, simulator, đầu đọc thật, tag đã bán / tag lạ, tự reset sau 90 s).
- **Hình / bảng của mục:**
  - Bảng 4.9 — *End-to-end latency* (tr. 37 · PDF 54)
- **Cần làm / xác nhận:**
  - [ ] Ghi rõ cấu hình máy đo (CPU/GPU, RAM) dưới bảng độ trễ.

#### 4.4 Summary — tr. 37 · PDF 54
- **File:** `sections/4.Experiments and Evaluation/4.4.Summary.tex`  
- **Phụ trách:** Nguyên · **Hỗ trợ:** — · **Độ dài:** 0.5 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - 3–5 kết luận rút ra từ thực nghiệm, mỗi kết luận kèm số liệu chính và tham chiếu bảng (`Table~\ref{...}`); kết thúc bằng điểm yếu còn lại → mục 6.2.

### Chương 5 — Application (tr. 38 · PDF 55)

#### 5.1 Application Overview — tr. 39 · PDF 56
- **File:** `sections/5.Application/5.1.Application Overview.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** Phát (triển khai backend) · **Độ dài:** 1 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - Bảng điểm chạm đã có. Viết cách chạy toàn hệ thống: Docker Compose cho Qdrant + backend, `npm run dev` cho storefront, các biến môi trường nối hai bên (`AI_BACKEND_URL`, `AI_BACKEND_TIMEOUT_MS`, `KIOSK_*`).
- **Tư liệu trong repo:** `RUN_GUIDE.md`; `apps/storefront/README.md`
- **Hình / bảng của mục:**
  - Bảng 5.1 — *User touchpoints of the application* (tr. 39 · PDF 56)

#### 5.2 Online Storefront and Chat Assistant — tr. 40 · PDF 57
- **File:** `sections/5.Application/5.2.Storefront and Chat Assistant.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** — · **Độ dài:** 2–3 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - Mỗi ảnh chụp màn hình kèm một đoạn: người dùng thấy gì, bấm gì, phía sau hệ thống làm gì (tham chiếu mục 3.4, 3.5).
  - Chụp ở chế độ sáng, dữ liệu demo sạch, cùng kích thước cửa sổ. Có thể ghép ảnh bằng `subfigure` như Hình 6.3 của báo cáo mẫu.
- **Hình / bảng của mục:**
  - Hình 5.1 — *MODA storefront* (tr. 40 · PDF 57)
  - Hình 5.2 — *Chat assistant layouts* (tr. 40 · PDF 57)
  - Hình 5.3 — *Photo search in the chat* (tr. 41 · PDF 58)

#### 5.3 Assistant Workspace — tr. 41 · PDF 58
- **File:** `sections/5.Application/5.3.Assistant Workspace.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** — · **Độ dài:** 1.5–2 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - Trang `/assistant`: công cụ bên trái, chat ở giữa, hồ sơ phong cách bên phải. Mỗi công cụ 2–3 câu mô tả.
  - Nhắc lại điểm quyền riêng tư: ảnh selfie xử lý trong trình duyệt, không tải lên máy chủ.
- **Hình / bảng của mục:**
  - Hình 5.4 — *Assistant workspace* (tr. 41 · PDF 58)
  - Hình 5.5 — *Assistant tools* (tr. 42 · PDF 59)

#### 5.4 In-Store RFID Kiosk — tr. 42 · PDF 59
- **File:** `sections/5.Application/5.4.RFID Kiosk.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** — · **Độ dài:** 2–3 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Viết gì:**
  - Ảnh thiết lập phần cứng thật, các màn hình kiosk (ngang và dọc), trang điều khiển đầu đọc của nhân viên; mỗi ảnh một đoạn mô tả.
- **Tư liệu trong repo:** `docs/architecture/rfid_reader_setup.vi.md`
- **Hình / bảng của mục:**
  - Hình 5.6 — *Kiosk hardware setup* (tr. 42 · PDF 59)
  - Hình 5.7 — *Kiosk screens* (tr. 43 · PDF 60)
  - Hình 5.8 — *Reader control page for staff* (tr. 43 · PDF 60)

#### 5.5 System Demonstration — tr. 43 · PDF 60
- **File:** `sections/5.Application/5.5.System Demonstration.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** Cả nhóm (mỗi người kiểm tra kịch bản liên quan module mình) · **Độ dài:** 2–3 trang · **Trạng thái:** Có khung ý chính — cần viết
- **Các tiểu mục trong PDF:** 5.5.1 Scenario 1: Finding a Product Online (tr. 43); 5.5.2 Scenario 2: Searching with a Customer Photo (tr. 44); 5.5.3 Scenario 3: Self-Service in the Store (tr. 44)
- **Viết gì:**
  - Chạy thật 3 kịch bản, viết lại thành đoạn văn liền mạch như mục 6.6 của báo cáo mẫu: người dùng làm gì → hệ thống xử lý gì (module, endpoint) → kết quả; dùng câu truy vấn tiếng Việt thật và ghi độ trễ đo được; có thể kèm ảnh từng bước.

### Chương 6 — Conclusion (tr. 45 · PDF 62)

#### 6.1 Summary — tr. 45 · PDF 62
- **File:** `sections/6.Conclusion/6.1.Summary.tex`  
- **Phụ trách:** Cường · **Hỗ trợ:** Cả nhóm · **Độ dài:** 1.5–2 trang · **Trạng thái:** Đã viết nháp — cần điền kết quả
- **Viết gì:**
  - Đã viết tóm tắt chương 2–5 (dùng 2 số liệu nhóm A và C).
  - Sau khi Chương 4 xong: thay “…” trong câu kết quả bằng kết quả ảnh và trợ lý; điền cột *Status* của bảng (Met / Partially met / Not yet) — phải trung thực, khớp số liệu Chương 4.
- **Hình / bảng của mục:**
  - Bảng 6.1 — *Evaluation of project objectives* (tr. 46 · PDF 63)

#### 6.2 Limitations — tr. 46 · PDF 63
- **File:** `sections/6.Conclusion/6.2.System Limitations.tex`  
- **Phụ trách:** Cả nhóm (mỗi người module mình) · **Hỗ trợ:** Phát gộp · **Độ dài:** 1 trang · **Trạng thái:** Đã viết nháp — cần duyệt
- **Viết gì:**
  - Đã viết 5 hạn chế. Mỗi người kiểm tra gạch đầu dòng thuộc module mình: biểu hiện (có số liệu nếu được) → nguyên nhân; hướng khắc phục để ở 7.1.
  - Câu về độ trễ LLM dựa trên báo cáo nhóm B (P50 ~35 ms → ~915 ms) — Nguyên xác nhận.

### Chương 7 — Plan For Phase 2 (tr. 47 · PDF 64)

#### 7.1 Plan For Phase 2 — tr. 47 · PDF 64
- **File:** `sections/7.Planning for Phase 2/7.1.Plan For Phase 2.tex`  
- **Phụ trách:** Cả nhóm · **Hỗ trợ:** Phát gộp · **Độ dài:** 2–3 trang · **Trạng thái:** Đã viết nháp — cần cả nhóm quyết định
- **Các tiểu mục trong PDF:** 7.1.1 Technical Improvements (tr. 47); 7.1.2 Evaluation Plan (tr. 47); 7.1.3 Skill Acquisition (tr. 48); 7.1.4 Timeline (tr. 48)
- **Viết gì:**
  - Các hướng cải tiến hiện là **đề xuất** suy ra từ mục 6.2 — cả nhóm cần chốt; mỗi hướng nên có tiêu chí đo được.
  - Vẽ Gantt 15 tuần (thay ô giữ chỗ) và điền bảng phân công Phase 2.
- **Hình / bảng của mục:**
  - Hình 7.1 — *Phase 2 timeline* (tr. 48 · PDF 65)

### Phần cuối báo cáo

#### References — tr. 49–51 · PDF 66–68
- **File:** `sections/ref.bib`  
- **Phụ trách:** Cả nhóm · **Trạng thái:** Tự sinh
- `\nocite{*}` in **mọi** mục trong `ref.bib` — xoá mục không dùng, thêm mục mới khi trích dẫn.

#### Appendix A — API Endpoint Reference — tr. 52–53 · PDF 69–70
- **File:** `sections/Appendix/A.API Reference.tex`  
- **Phụ trách:** Phát (AI service), Cường (storefront) · **Trạng thái:** Đã điền từ mã nguồn — cần kiểm tra
- Endpoint lấy từ nhánh `main` (AI service) và `feature/rfid-kiosk` (storefront).
- [ ] Kiểm tra lại sau khi gộp nhánh; điền chức năng của `/chat/knowledge` và `/chat/generate`.

#### Appendix B — Weekly Work Log — tr. 54 · PDF 71
- **File:** `sections/Appendix/B.Work Log.tex`  
- **Phụ trách:** Cả nhóm · **Trạng thái:** Có khung — cần điền
- Mỗi tuần 1–3 dòng ngắn, lấy từ các nhánh theo tuần (`nguyen-week3`…`nguyen-week11`, `Phat-week4`…`Phat-week9`, `feature/*`) và lịch sử commit.
- [ ] Điền tuần 4–7, 10, 12–15 và cột *In charge*.

## 5. Danh sách hình cần chuẩn bị

Tất cả hình hiện là ô giữ chỗ. Khi có ảnh: lưu vào thư mục gợi ý, rồi thay dòng `\figholder…` bằng đoạn mã ở [mục 8](#8-quy-ước-làm-việc-biên-dịch-và-nộp).

| Hình | tr. | PDF | Caption | Nội dung cần vẽ / chụp | Người làm | Lưu ảnh vào |
|---|---|---|---|---|---|---|
| 2.1 | 8 | 25 | Dual-encoder vision–language model | Sơ đồ dual-encoder: ảnh sản phẩm → image encoder, câu truy vấn → text encoder, cùng chiếu vào không gian 768 chiều; minh hoạ cosine similarity. | Nguyên | `images/2.Theory/` |
| 2.2 | 11 | 28 | From a query photo to a garment crop and mask | 1 ảnh khách chụp: (a) ảnh gốc, (b) hộp Grounding DINO, (c) mặt nạ SAM 2 trên nền xám. Lấy từ `evaluation/reports/dino_sanity_check_100_skus_model/`. | Nguyên | `images/2.Theory/` |
| 2.3 | 13 | 30 | Components of a UHF RFID system | Tag UHF (chip + antenna) ↔ đầu đọc → máy tính/trình duyệt → ứng dụng; ghi chú vùng đọc và ngưỡng RSSI. | Cường | `images/2.Theory/` |
| 3.1 | 17 | 34 | System design | Kiến trúc 3 tầng: presentation (storefront, /assistant, kiosk, trang đầu đọc) → application (Next.js API routes ↔ FastAPI: /search, /chat, /search/knowledge, /query/understand; FashionSigLIP, e5, Qwen) → data (Qdrant product_embeddings + knowledge_chunks, PostgreSQL products/variants/rfid_tags, kho ảnh); đầu đọc UHF. | Phát | `images/3.SystemDesign/` |
| 3.2 | 19 | 36 | Data ingestion pipeline | Catalogue CSV + ảnh → chuẩn hoá/kiểm tra → caption tiếng Anh → FashionSigLIP → Qdrant `product_embeddings`; song song: sổ tay → làm sạch → chunk → e5 + BM25 → `knowledge_chunks`. | Phát | `images/3.SystemDesign/` |
| 3.3 | 21 | 38 | Multimodal retrieval flow | Truy vấn text/ảnh → hiểu truy vấn, tiền xử lý ảnh → FashionSigLIP → Qdrant (filter + group by sku) → hợp nhất → top-K; ghi rõ 3 endpoint /search/text, /search/image, /search/multimodal. | Nguyên | `images/3.SystemDesign/` |
| 3.4 | 22 | 39 | Query image preprocessing variants | 1 ảnh người mẫu qua 4 biến thể E0, E1a, E1b, E2b đặt cạnh nhau, ghi tỉ lệ diện tích giữ lại. | Nguyên | `images/3.SystemDesign/` |
| 3.5 | 23 | 40 | Chat request flow | Sơ đồ tuần tự: tin nhắn → router (product/policy/mixed/chitchat) → truy hồi sản phẩm và/hoặc kiến thức → context builder → Qwen → câu trả lời + SKU → storefront ghép thẻ sản phẩm. | Phát | `images/3.SystemDesign/` |
| 3.6 | 24 | 41 | Storefront and assistant integration | Trình duyệt (chat bubble, /assistant) → POST /api/assistant → nhánh 1: AI backend (/api/v1/chat, /api/v1/search/image) → ghép thẻ theo SKU; nhánh 2: trợ lý dựng sẵn khi timeout/lỗi; câu hỏi cửa hàng → cấu hình cửa hàng. | Cường | `images/3.SystemDesign/` |
| 3.7 | 27 | 44 | Kiosk hardware and software architecture | Đầu đọc (USB/BLE) → máy tính cạnh khay (/kiosk/reader) → POST /api/kiosk/reader/events → relay SSE → iPad /kiosk?relay=… → POST /api/kiosk/scan → màn hình sản phẩm + chat. | Cường | `images/3.SystemDesign/` |
| 3.8 | 28 | 45 | Kiosk screen states | Sơ đồ trạng thái: Idle → Scan → Product / Sold tag / Unknown tag → Chat, Call staff, QR → (90 s không thao tác) → “Are you still there?” → Idle. | Cường | `images/3.SystemDesign/` |
| 5.1 | 40 | 57 | MODA storefront | Ảnh chụp trang chủ / trang danh mục storefront MODA. | Cường | `images/5.Application/` |
| 5.2 | 40 | 57 | Chat assistant layouts | (a) khung chat nổi, (b) chế độ Dock khi duyệt sản phẩm, (c) toàn màn hình trên điện thoại. | Cường | `images/5.Application/` |
| 5.3 | 41 | 58 | Photo search in the chat | Dán ảnh vào khung chat → các sản phẩm tương tự từ catalogue. | Cường | `images/5.Application/` |
| 5.4 | 41 | 58 | Assistant workspace | Toàn cảnh trang /assistant: công cụ, chat, hồ sơ phong cách. | Cường | `images/5.Application/` |
| 5.5 | 42 | 59 | Assistant tools | Lưới 2×2: Find my size, Colour match, Track my order, Talk to a person. | Cường | `images/5.Application/` |
| 5.6 | 42 | 59 | Kiosk hardware setup | Ảnh chụp thật: khay đọc Nextwaves nối máy tính, iPad 11 inch chạy /kiosk, (tuỳ chọn) đầu đọc cầm tay NHR-10. | Cường | `images/5.Application/` |
| 5.7 | 43 | 60 | Kiosk screens | (a) màn hình chờ, (b) sản phẩm sau khi quét + chat, (c) bố cục dọc, (d) tag đã bán / tag lạ. | Cường | `images/5.Application/` |
| 5.8 | 43 | 60 | Reader control page for staff | Trang /kiosk/reader: kết nối đầu đọc, chỉnh công suất/ngưỡng RSSI, danh sách tag, đăng ký tag, mã QR mở kiosk trên iPad. | Cường | `images/5.Application/` |
| 7.1 | 48 | 65 | Phase 2 timeline | Gantt 15 tuần của Phase 2: hạng mục theo module, người phụ trách, mốc giữa kỳ và bảo vệ. | Cả nhóm | `images/` |

## 6. Danh sách bảng và số liệu cần điền

| Bảng | tr. | PDF | Caption | Trạng thái | Nguồn số liệu | Người điền |
|---|---|---|---|---|---|---|
| 2.1 | 14 | 31 | Technology stack by architectural layer | Có khung — điền cột Version | `requirements.txt`, `pyproject.toml`, `apps/storefront/package.json` | Phát |
| 3.1 | 18 | 35 | Modules of the system | Đã đủ | — | Phát |
| 3.2 | 20 | 37 | Qdrant payload schema of the product collection | Một phần — điền dòng còn trống | `AI04-SETUP.md`, `scripts/index_yody_dataset.py` | Phát |
| 3.3 | 26 | 43 | Design decisions of the RFID kiosk | Đã đủ — duyệt | `docs/architecture/rfid_self_scan_kiosk.md` mục 2 | Cường |
| 4.1 | 31 | 48 | Product catalogues and image sets | Điền sẵn một phần — đối chiếu | kế hoạch YODY, kế hoạch multi-view (Sobie) | Nguyên |
| 4.2 | 32 | 49 | Text retrieval benchmark query sets | Điền sẵn — đối chiếu, thêm kịch bản nhóm D | `docs/plans/text_retrieval_group_*_plan.md` | Nguyên |
| 4.3 | 34 | 51 | Single-view versus multi-view product representation | Trống | `evaluation/multimodal/eval_maxsim_vs_single.py` | Nguyên |
| 4.4 | 34 | 51 | Effect of query-image preprocessing on image retrieval | Trống | `YODY_MODEL_E0_E1_E2_SUMMARY.md`, `YODY_FEEDBACK_E0_E1_SUMMARY.md` | Nguyên |
| 4.5 | 35 | 52 | Group A text retrieval results | Trống | `YODY_TEXT_GROUP_A_REPORT.md` | Nguyên |
| 4.6 | 35 | 52 | Text retrieval: baseline versus proposed methods | Trống | `YODY_TEXT_GROUP_B/C_REPORT.md` (main), `YODY_TEXT_GROUP_D_REPORT.md` (nguyen-week11) | Nguyên |
| 4.7 | 36 | 53 | Knowledge-base retrieval results | Trống | `evaluation/rag/run_eval.py` | Phát |
| 4.8 | 36 | 53 | Query routing results | Trống | `evaluation/rag/run_routing_eval.py --report` | Phát |
| 4.9 | 37 | 54 | End-to-end latency | Trống | đo trên máy demo (ghi cấu hình) | Cường |
| 5.1 | 39 | 56 | User touchpoints of the application | Đã đủ — duyệt | — | Cường |
| 6.1 | 46 | 63 | Evaluation of project objectives | Điền cột Status sau Chương 4 | Chương 4 | Cường |
| A.1 | 53 | 70 | AI service (FastAPI) endpoints | Đã điền — kiểm tra | `backend/app/api/routes/*.py` (main) | Phát |
| A.2 | 53 | 70 | Storefront (Next.js) server endpoints | Đã điền — kiểm tra | `apps/storefront/app/api/**` (feature/rfid-kiosk) | Cường |

Ngoài ra còn 2 bảng không có số: bảng *Work / In charge / Weeks* ở mục 7.1.4 và bảng nhật ký ở Appendix B — cả nhóm điền.

## 7. Việc cần làm theo từng người

### Cường
- [ ] Trang bìa (tr. 1): Điền MSSV 3 thành viên (`\StudentOneID`…).
- [ ] Trang bìa (tr. 1): Điền hội đồng (COUNCIL, CHAIRPERSON, SECRETARY).
- [ ] Trang bìa (tr. 1): Xác nhận tên đề tài, loại đồ án (Specialized/Capstone), học kỳ 261, tháng nộp.
- [ ] Acknowledgment (tr. vi): Nếu có: thêm lời cảm ơn đơn vị/cửa hàng cung cấp dữ liệu sản phẩm và thiết bị đọc RFID.
- [ ] Abstract (tr. vii–viii): Khi Chương 4 xong: kiểm tra 2 số liệu khớp bảng 4.5/4.6; có thể thay câu cuối đoạn 3 bằng 1 số liệu ảnh khách chụp hoặc routing.
- [ ] Appendix A — API Endpoint Reference (tr. 52–53): Kiểm tra lại sau khi gộp nhánh; điền chức năng của `/chat/knowledge` và `/chat/generate`.
- [ ] 2.5 (tr. 12): Xác nhận dải tần UHF tại Việt Nam (920–923 MHz) với nhà cung cấp đầu đọc.
- [ ] 2.5 (tr. 12): Mục 2.5.4: thêm ví dụ thương mại có nguồn (thêm vào `ref.bib`).
- [ ] 2.5 (tr. 12): Viết mục *RFID Technology in Retail*.
- [ ] 2.7 (tr. 15): Cường — mục 2.7.1: tìm nguồn trích dẫn cho Amazon, Shopee/Lazada, Zalando, Uniqlo, Decathlon và chatbot của nhà bán lẻ Việt Nam; thêm vào `ref.bib`.
- [ ] 2.7 (tr. 15): Viết mục *Related Work*.
- [ ] 3.5 (tr. 24): Viết mục Strengths and Limitations.
- [ ] 3.5 (tr. 24): Viết mục *Module 4: Storefront and Assistant Workspace*.
- [ ] 3.6 (tr. 26): Mô tả cách chống đọc lặp / lọc tag (debouncing).
- [ ] 3.6 (tr. 26): Strengths and Limitations: ví dụ Safari trên iPad không có Web Serial/Bluetooth nên cần máy tính relay.
- [ ] 3.6 (tr. 26): Viết mục *Module 5: RFID Self-Scan Kiosk*.
- [ ] 4.2 (tr. 33): Cường: định nghĩa metric của kiosk (thời gian từ lúc đọc tag đến khi hiện sản phẩm).
- [ ] 4.3.4 (tr. 37): Ghi rõ cấu hình máy đo (CPU/GPU, RAM) dưới bảng độ trễ.
- [ ] 4.3.4 (tr. 37): Viết mục *System Performance and Application Testing*.
- [ ] 5.1 (tr. 39): Viết mục *Application Overview*.
- [ ] 5.2 (tr. 40): Viết mục *Online Storefront and Chat Assistant*.
- [ ] 5.3 (tr. 41): Viết mục *Assistant Workspace*.
- [ ] 5.4 (tr. 42): Viết mục *In-Store RFID Kiosk*.
- [ ] 5.5 (tr. 43): Viết mục *System Demonstration*.
- [ ] Hình 2.3 (tr. 13): vẽ/chụp *Components of a UHF RFID system*.
- [ ] Hình 3.6 (tr. 24): vẽ/chụp *Storefront and assistant integration*.
- [ ] Hình 3.7 (tr. 27): vẽ/chụp *Kiosk hardware and software architecture*.
- [ ] Hình 3.8 (tr. 28): vẽ/chụp *Kiosk screen states*.
- [ ] Hình 5.1 (tr. 40): vẽ/chụp *MODA storefront*.
- [ ] Hình 5.2 (tr. 40): vẽ/chụp *Chat assistant layouts*.
- [ ] Hình 5.3 (tr. 41): vẽ/chụp *Photo search in the chat*.
- [ ] Hình 5.4 (tr. 41): vẽ/chụp *Assistant workspace*.
- [ ] Hình 5.5 (tr. 42): vẽ/chụp *Assistant tools*.
- [ ] Hình 5.6 (tr. 42): vẽ/chụp *Kiosk hardware setup*.
- [ ] Hình 5.7 (tr. 43): vẽ/chụp *Kiosk screens*.
- [ ] Hình 5.8 (tr. 43): vẽ/chụp *Reader control page for staff*.

### Nguyên
- [ ] 1.3 (tr. 4): Nguyên xác nhận: dự án có fine-tune mô hình nào không (câu “builds on pretrained models” vẫn đúng nếu có fine-tune, nhưng nên ghi rõ ở Chương 3).
- [ ] 2.1 (tr. 7): Thêm 1–2 câu so sánh SigLIP với CLIP (gạch đầu dòng *Why it matters*).
- [ ] 2.1 (tr. 7): Viết mục *Multimodal Representation Learning*.
- [ ] 2.2 (tr. 8): Nguyên: so sánh MaxSim với ảnh đại diện / mean-pooling (mục 2.2.6).
- [ ] 2.3 (tr. 10): Viết mục *Open-Vocabulary Detection and Segmentation*.
- [ ] 2.7 (tr. 15): Viết mục *Related Work*.
- [ ] 3.2 (tr. 19): Ghi rõ cách tạo caption / thuộc tính tiếng Anh cho catalogue (Phát/Nguyên).
- [ ] 3.3 (tr. 21): Giải thích lý do chọn chế độ fusion mặc định *blend*.
- [ ] 3.3 (tr. 21): Viết mục Strengths and Limitations.
- [ ] 3.3 (tr. 21): Viết mục *Module 2: Multimodal Product Retrieval*.
- [ ] 4.1 (tr. 31): Điền số SKU/ảnh của MODA test catalogue và số ảnh Sobie (Bảng 4.1).
- [ ] 4.1 (tr. 31): Điền kịch bản của nhóm D (nhánh `nguyen-week11`, Bảng 4.2).
- [ ] 4.1 (tr. 31): Viết mục *Dataset*.
- [ ] 4.2 (tr. 33): Viết công thức CSR@K và No-Match Accuracy.
- [ ] 4.2 (tr. 33): Viết mục *Evaluation Metrics*.
- [ ] 4.3.1 (tr. 34): Viết mục *Image Retrieval*.
- [ ] 4.3.2 (tr. 35): Đảm bảo số liệu nhóm A và C khớp với Abstract và mục 6.1 (Hit@10 = 96.0%; CSR@10 41.1% → 88.4%).
- [ ] 4.3.2 (tr. 35): Viết mục *Text Retrieval*.
- [ ] 4.4 (tr. 37): Viết mục *Summary*.
- [ ] Hình 2.1 (tr. 8): vẽ/chụp *Dual-encoder vision–language model*.
- [ ] Hình 2.2 (tr. 11): vẽ/chụp *From a query photo to a garment crop and mask*.
- [ ] Hình 3.3 (tr. 21): vẽ/chụp *Multimodal retrieval flow*.
- [ ] Hình 3.4 (tr. 22): vẽ/chụp *Query image preprocessing variants*.

### Phát
- [ ] Member Contributions (tr. iii–v): Phát xác nhận tài khoản git `ken125678` là của Phát.
- [ ] Appendix A — API Endpoint Reference (tr. 52–53): Kiểm tra lại sau khi gộp nhánh; điền chức năng của `/chat/knowledge` và `/chat/generate`.
- [ ] 2.2 (tr. 8): Phát: viết rõ cách Qdrant lưu dense + sparse vector trong cùng collection (mục 2.2.3).
- [ ] 2.2 (tr. 8): Viết mục *Vector Search and Hybrid Retrieval*.
- [ ] 2.4 (tr. 11): Ghi đúng kích thước model Qwen2.5 đang dùng và cách chạy (Ollama — xem `ai/rag/generation/ollama_client.py`).
- [ ] 2.4 (tr. 11): Viết mục *Large Language Models and Retrieval-Augmented Generation*.
- [ ] 2.6 (tr. 14): Viết mục *Technology*.
- [ ] 2.7 (tr. 15): Viết mục *Related Work*.
- [ ] 3.1 (tr. 17): Viết mục *Overall Architecture*.
- [ ] 3.2 (tr. 19): Ghi rõ cách tạo caption / thuộc tính tiếng Anh cho catalogue (Phát/Nguyên).
- [ ] 3.2 (tr. 19): Điền các dòng còn trống của bảng payload (tên trường giá, các trường lọc khác).
- [ ] 3.2 (tr. 19): Viết mục Strengths and Limitations.
- [ ] 3.2 (tr. 19): Viết mục *Module 1: Data Ingestion and Catalogue*.
- [ ] 3.4 (tr. 23): Trích một prompt rút gọn vào mục 3.4.4.
- [ ] 3.4 (tr. 23): Viết mục Strengths and Limitations.
- [ ] 3.4 (tr. 23): Viết mục *Module 3: Conversational Assistant*.
- [ ] 4.1 (tr. 31): Phát: số chunk của sổ tay, số câu hỏi kiến thức (script routing nhắc tới 22 câu hỏi sổ tay) và số câu của tập routing (mục 4.1.3).
- [ ] 4.2 (tr. 33): Phát: chốt cách chấm chất lượng câu trả lời (chấm tay hay LLM-judge).
- [ ] 4.3.3 (tr. 36): Viết mục *Conversational Assistant*.
- [ ] Hình 3.1 (tr. 17): vẽ/chụp *System design*.
- [ ] Hình 3.2 (tr. 19): vẽ/chụp *Data ingestion pipeline*.
- [ ] Hình 3.5 (tr. 23): vẽ/chụp *Chat request flow*.

### Cả nhóm
- [ ] Appendix B — Weekly Work Log (tr. 54): Điền tuần 4–7, 10, 12–15 và cột *In charge*.
- [ ] 1.2 (tr. 2): Cả nhóm xác nhận câu cuối: Specialized Project hoàn thành mục tiêu 1–3, mục tiêu 4–5 ở mức prototype + đánh giá offline; Capstone kiểm thử với người dùng thật.
- [ ] 1.3 (tr. 4): Cả nhóm xác nhận mô tả giai đoạn Capstone khớp với Chương 7.
- [ ] Hình 7.1 (tr. 48): vẽ/chụp *Phase 2 timeline*.

## 8. Quy ước làm việc, biên dịch và nộp

**Cấu trúc thư mục**
```
MODA_Report/
├── main.tex                 # khung báo cáo + khối thông tin đề tài/thành viên
├── build.sh                 # biên dịch ra main.pdf
├── HUONG_DAN_VIET_BAO_CAO.md  # tài liệu này
├── images/<chương>/         # ảnh của từng chương
└── sections/
    ├── <chương>/<mục>.tex   # mỗi mục một file — ai phụ trách mục nào chỉ sửa file đó
    ├── placeholders.tex     # ô giữ chỗ hình + ký hiệu \tbd (…)
    ├── ref.bib              # tài liệu tham khảo
    └── table-of-glossary.tex
```

**Thay ô giữ chỗ bằng hình thật** — ví dụ cho Hình 3.1:
```latex
% trước
\figholder[7cm]{System design}{fig:system-design}{Presentation tier ...}
% sau
\begin{figure}[H]
    \centering
    \includegraphics[width=1.0\textwidth]{images/3.SystemDesign/system-design.png}
    \caption{System design}
    \label{fig:system-design}
\end{figure}
```
Giữ nguyên `\label{...}` để các tham chiếu `\ref{...}` trong bài không bị hỏng. Điền số liệu: thay `\tbd` trong bảng bằng giá trị thật.

**Quy ước viết**
- Văn phong tiếng Anh học thuật, như template; từ viết tắt lần đầu dùng `\gls{...}` (ví dụ `\gls{RAG}`), thêm mục mới vào `sections/table-of-glossary.tex` nếu chưa có.
- Trích dẫn bằng `\cite{key}`; thêm tài liệu vào `sections/ref.bib`. Vì báo cáo dùng `\nocite{*}`, mọi mục trong `ref.bib` đều được in — xoá mục không dùng.
- Tham chiếu hình/bảng bằng `Figure~\ref{fig:...}`, `Table~\ref{tab:...}`; không gõ số cứng.

**Biên dịch**
- Trên máy: `./build.sh` (XeLaTeX → Biber → makeglossaries → XeLaTeX ×2).
- Trên Overleaf: Menu → *Compiler: XeLaTeX*.

**Trước khi nộp**
- [ ] Không còn ô nét đứt (hình giữ chỗ) và không còn “…” trong bảng và trong bài.
- [ ] `sections/placeholders.tex` có thể bỏ khi không còn dùng `\figholder`/`\tbd` (xoá dòng `\input{sections/placeholders}` trong `main.tex`).
- [ ] Số liệu ở Abstract, mục 6.1 và Chương 4 khớp nhau.
- [ ] Không còn cảnh báo `undefined references` khi biên dịch.

