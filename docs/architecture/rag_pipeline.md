# RAG Pipeline Architecture — Knowledge Base (AI-14 → AI-21)

Tài liệu này mô tả pipeline RAG trên **tài liệu văn bản** (sổ tay chính sách, bảng giá
dịch vụ, FAQ) — song song và độc lập với pipeline multimodal trên **catalog sản phẩm**.

```
data/knowledge/*.md|txt|pdf
        │
        ├─ AI-15  load + clean            ingestion/documents/load_documents.py
        │           NFC, bỏ header/footer, nối dòng gãy, chuẩn hoá bullet
        │
        ├─ AI-16  structure-aware chunk   ingestion/documents/chunk_documents.py
        │           heading → block → pack ≤ 900 ký tự + overlap + breadcrumb
        │
        ├─ AI-17  text embedding          ai/rag/embeddings/text_embedder.py
        │           multilingual-e5-base, mean pooling, L2 normalize
        │
        ├─ AI-18  Qdrant collection       database/vector/collections.py
        │           knowledge_chunks · vector "text" 768-d Cosine
        │
        ├─ AI-19  indexing pipeline       ingestion/pipelines/rag_pipeline.py
        │           scripts/index_knowledge.py
        │
        ├─ AI-20  retrieval API           POST /api/v1/search/knowledge
        │           backend/app/services/knowledge_service.py
        │
        └─ AI-21  evaluation              evaluation/rag/run_eval.py
                    hit_rate@k · recall@k · precision@k · MRR@k
```

---

## 1. Vì sao không dùng fixed-size chunking?

Sổ tay MODA **không phải văn xuôi liên tục**: 11 mục đánh số, các tiểu mục (2.1, 4.2,
7.3…), 11 bảng giá/size và 14 câu FAQ. Cắt cửa sổ cố định 500 ký tự trên tài liệu này gây
ba lỗi rất cụ thể:

| Vấn đề | Hậu quả khi retrieve |
| --- | --- |
| Cắt giữa bảng, mất dòng tiêu đề | Chunk chỉ còn `\| Áo sơ mi \| 30.000 \| 45.000 \|` — mô hình không biết 30.000 là giặt ướt hay giặt khô |
| Trộn cuối mục 3 (bảo hành) với đầu mục 4 (giặt ủi) | Vector nằm giữa hai chủ đề, không gần truy vấn nào |
| Mất ngữ cảnh mục cha | Chunk “45.000 (giặt tay)” không biết mình thuộc *bảng giá giặt ủi* |

Vì vậy chiến lược được chọn là **structure-aware section chunking with breadcrumb
enrichment** — chunk theo cấu trúc tài liệu, không theo độ dài cố định.

## 2. Chiến lược áp dụng (AI-16)

1. **Tách theo heading.** Markdown `#`/`##`/`###`, hoặc heading đánh số dạng
   `4.1 Bảng giá` khi nguồn là PDF/TXT. Mỗi tiểu mục là một đơn vị nghĩa — phần lớn câu
   hỏi khách hàng được trả lời trọn vẹn bởi đúng một tiểu mục.
2. **Tách section thành block**: đoạn văn / bảng markdown / danh sách / mục FAQ.
   Không bao giờ cắt *bên trong* một dòng bảng hay một gạch đầu dòng.
3. **Gộp block đến ngưỡng `max_chars` (900).** Mục ngắn → 1 chunk. Mục dài → cắt tại ranh
   giới block → câu/dòng/item, kèm **overlap 120 ký tự** tính theo *đơn vị nguyên vẹn*
   (câu, dòng bảng, item) nên chunk không bao giờ bắt đầu giữa câu.
4. **Lặp lại dòng tiêu đề bảng** trong mọi mảnh của một bảng bị cắt.
5. **FAQ giữ nguyên tử**: một câu hỏi + câu trả lời = một chunk (kể cả khi ngắn hơn
   `min_chars`), vì đó chính là mức granularity mà khách hàng đặt câu hỏi.
6. **Gắn breadcrumb vào text đem đi embed**:
   `Sổ tay… > 4. Dịch vụ giặt ủi > 4.1 Bảng giá` + nội dung chunk.
   Đây là phần “giữ section context” của ticket: một dòng giá đứng riêng vẫn embed đúng
   ngữ cảnh “giá giặt ủi”. Breadcrumb **không** nằm trong `content`, nên tầng sinh câu trả
   lời vẫn nhận văn bản sạch và có thể trích dẫn `section_id`.
7. **Gộp chunk vụn** (< `min_chars` = 200) vào chunk liền kề trong cùng section.

### Vì sao 900 / 200 / 120?

- Tiếng Việt với tokenizer đa ngữ ≈ **3 ký tự / token** → 900 ký tự ≈ **300 token**, an
  toàn trong cửa sổ 512 token của các model e5, không bị truncate.
- 5 chunk × 900 ký tự ≈ 4.500 ký tự ngữ cảnh — vừa với prompt của Qwen mà vẫn còn chỗ cho
  lịch sử hội thoại.
- Overlap 120 ký tự ≈ **13%**, đủ để một câu nằm trên đường cắt xuất hiện ở cả hai chunk,
  nhưng không thổi phồng số điểm trong Qdrant.
- Cả ba tham số đọc từ `KNOWLEDGE_CHUNK_*`; `evaluation/rag/run_eval.py --max-chars …
  --overlap …` cho phép đo lại chất lượng khi đổi tham số.

### Kết quả trên sổ tay MODA

| Chỉ số | Giá trị |
| --- | --- |
| Ký tự sau khi làm sạch | 23.599 |
| Số section nhận diện được | 33 |
| Số chunk | 55 |
| Kích thước chunk (min / trung bình / max) | 147 / 412 / 925 ký tự |
| Token ước lượng trung bình | ~137 |
| Phân bố loại chunk | 17 bảng · 15 danh sách · 14 FAQ · 9 văn bản |

Kiểm tra nhanh: `make knowledge-preview` hoặc
`python scripts/index_knowledge.py --dry-run --preview 5`.

## 3. Schema (AI-14)

`database/vector/knowledge_schemas.py` — `KnowledgeChunkPayload`:

| Nhóm | Trường |
| --- | --- |
| Định danh | `chunk_id` (`<doc_id>::<section_id>#<index>`), `doc_id`, `doc_title`, `source`, `doc_type`, `language`, `version`, `effective_date` |
| Cấu trúc | `section_id`, `section_title`, `heading_path[]`, `heading_level`, `content_type` (`text`/`table`/`list`/`faq`) |
| Nội dung | `content`, `chunk_index`, `position`, `char_count`, `token_estimate` |
| Liên kết | `prev_chunk_id`, `next_chunk_id` — mở rộng ngữ cảnh mà không cần search lần hai |
| Nguồn gốc | `ingested_at` |

Point id trong Qdrant = `uuid5(chunk_id)` → **index lại tài liệu không đổi sẽ ghi đè đúng
những point cũ**, không sinh trùng lặp.

## 4. Embedding (AI-17)

Knowledge base dùng **text encoder riêng**, không dùng FashionSigLIP: SigLIP được huấn
luyện để khớp ảnh thời trang với caption tiếng Anh ngắn, còn ở đây là văn bản tiếng Việt
dài và bảng biểu.

- Mặc định: `intfloat/multilingual-e5-base` — 768-d (đồng bộ với collection sản phẩm),
  cửa sổ 512 token, mạnh với tiếng Việt.
- E5 là model bất đối xứng: passage thêm tiền tố `passage: `, query thêm `query: ` —
  xử lý sẵn trong `KnowledgeTextEmbedder`.
- Mean pooling theo attention mask + chuẩn hoá L2 → dùng Cosine trong Qdrant.
- `KNOWLEDGE_EMBEDDING_MOCK_MODE=true` bật `HashingTextEmbedder` (hashing trick, không
  cần tải model) để chạy pipeline/CI/demo trên máy không có torch. **Chỉ có tín hiệu từ
  vựng, không phải ngữ nghĩa** — không dùng để đánh giá chất lượng thật.

## 5. Collection & retrieval (AI-18, AI-20)

- Collection `knowledge_chunks`, named vector `text` (768-d, Cosine), payload index
  keyword: `chunk_id`, `doc_id`, `doc_type`, `language`, `section_id`, `content_type`,
  `version`.
- `POST /api/v1/search/knowledge` (alias `/api/v1/search_knowledge`):
  câu hỏi → encode query → Qdrant top-K → danh sách chunk kèm `breadcrumb`, `section_id`,
  `score`. Lọc tuỳ chọn theo `doc_id`, `doc_type`, `section_id`, `content_types`.
- Model chưa sẵn sàng → `503 service_unavailable`; collection chưa index →
  `503 collection_not_ready` kèm gợi ý chạy `scripts/index_knowledge.py`.
- `KnowledgeSearchService.build_context()` ghép các chunk thành context block có trích dẫn
  section — điểm nối sang tầng sinh câu trả lời (Qwen) ở tuần sau.

## 6. Đánh giá (AI-21)

`evaluation/rag/run_eval.py` với 22 câu hỏi tiếng Việt trong
`data/evaluation/rag/knowledge_questions.json`. Một chunk được tính là đúng khi
`section_id` của nó nằm trong `expected_sections` của câu hỏi.

- Chế độ **offline** (mặc định): chunk + embed trong bộ nhớ, xếp hạng cosine — không cần
  Docker, tiện để so sánh các tham số chunking.
- Chế độ **`--qdrant`**: gọi đúng service mà API dùng → đo cái endpoint thực sự trả về.
- Chỉ số: `hit_rate@k`, `recall@k`, `precision@k`, `mrr@k`, thứ hạng trung bình của hit
  đầu tiên; `--report` ghi JSON + Markdown vào `evaluation/reports/`.
