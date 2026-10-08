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
        ├─ BM25   sparse term weights     ai/rag/retrieval/sparse_retriever.py
        │           tokenizer tiếng Việt (số, %, bigram, bỏ dấu)
        │
        ├─ AI-18  Qdrant collection       database/vector/collections.py
        │           knowledge_chunks · dense "text" 768-d Cosine + sparse "bm25" (IDF)
        │
        ├─ AI-19  indexing pipeline       ingestion/pipelines/rag_pipeline.py
        │           scripts/index_knowledge.py
        │
        ├─ AI-20  retrieval API           POST /api/v1/search/knowledge
        │           backend/app/services/knowledge_service.py
        │           hybrid = dense + BM25 → RRF   (ai/rag/retrieval/hybrid_retriever.py)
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

### Hybrid retrieval: dense + BM25

```
câu hỏi ─┬─ e5 "query: …"   → dense search  (vector "text")  ─┐
         └─ BM25 query terms → sparse search (vector "bm25")  ─┴─ RRF (k=10) → cross-encoder (optional) → Top-K
```

**Vì sao cần.** e5 hiểu diễn đạt khác nhau ("bao lâu tiền về thẻ" ≈ "thời gian hoàn
tiền") nhưng làm mờ **token chính xác**: số tiền, phần trăm, mã ("trả góp 0%",
"30.000 đ", "RFID"). Với câu Q20 "trả góp 0%", dense xếp mục 8.2 ở hạng 6, còn BM25 xếp
hạng 1. Ngoài ra khách hay **gõ không dấu**, và e5 đọc kiểu câu này rất kém.

**Lưu trữ.** BM25 là sparse vector `bm25` trong cùng collection, khai báo
`Modifier.IDF`: Qdrant tự tính IDF (`ln(1 + (N − n + 0.5)/(n + 0.5))`) và cập nhật khi
thêm/xoá chunk. Phía Python chỉ tính trọng số term
`tf·(k1+1) / (tf + k1·(1 − b + b·|d|/avgdl))`, với k1 = 1.2, b = 0.75 và `avgdl` = 103
**cố định**, để vector của một chunk không phụ thuộc vào tài liệu khác (re-index vẫn
idempotent). Filter payload áp dụng cho cả hai nhánh ngay trong Qdrant.

**Tokenizer tiếng Việt** (`sparse_retriever.py`):
- NFC, chữ thường; bỏ dấu phân cách hàng nghìn (`30.000` = `30000`), `2.1` giữ nguyên.
- `0%`, `30%` là một token.
- Thêm bigram âm tiết (`đổi_trả`), vì từ tiếng Việt phần lớn gồm 2 âm tiết.
- Bỏ dấu **bất đối xứng**: tài liệu được index cả `đổi` lẫn `doi`. Query có dấu chỉ khớp
  dạng có dấu (`đổi` ≠ `đội`); query không dấu khớp mọi dạng bỏ dấu về nó.

**Fusion.** RRF theo thứ hạng, vì cosine và BM25 khác thang đo. Hai lựa chọn được đo trên
bộ eval:
- `k = 10` thay vì 60 mặc định: với ~50 chunk, k = 60 phẳng đến mức hai thứ hạng trung
  bình thắng một hạng 1 rõ ràng.
- Câu hỏi **không dấu** hạ trọng số dense xuống 0.3
  (`KNOWLEDGE_UNACCENTED_DENSE_WEIGHT`). Không hạ về 0, để câu ASCII mà BM25 không khớp
  được (ví dụ tiếng Anh) vẫn có kết quả từ dense.

**Chế độ.** `mode` trong request: `hybrid` (mặc định, `KNOWLEDGE_SEARCH_MODE`), `dense`,
`sparse`. `sparse` không cần model embedding. Mỗi kết quả có `dense_rank/dense_score` và
`sparse_rank/sparse_score` để giải thích vì sao chunk lên top. Collection index trước khi
có hybrid không có vector `bm25`: API tự chạy dense (`mode: "dense"` trong response).
Pipeline index sẽ dừng và yêu cầu `python scripts/index_knowledge.py --recreate`.

**Kết quả** (22 câu, top-5, `multilingual-e5-base`, Qdrant thật = offline):

| Retrieval | Có dấu: hit@5 | Có dấu: MRR@5 | Không dấu: hit@5 | Không dấu: MRR@5 |
| --- | --- | --- | --- | --- |
| dense (cũ) | 0.955 | 0.909 | 0.591 | 0.511 |
| sparse (BM25) | 1.000 | 0.917 | 1.000 | 0.913 |
| **hybrid** | **1.000** | **0.977** | **1.000** | 0.818 |

Hybrid tốt nhất với câu có dấu. Với câu không dấu, BM25 đứng riêng vẫn nhỉnh hơn. Nếu
kênh chat chủ yếu nhận câu không dấu, có thể hạ tiếp `KNOWLEDGE_UNACCENTED_DENSE_WEIGHT`.

## 6. Đánh giá (AI-21)

`evaluation/rag/run_eval.py` với 22 câu hỏi tiếng Việt trong
`data/evaluation/rag/knowledge_questions.json`. Một chunk được tính là đúng khi
`section_id` của nó nằm trong `expected_sections` của câu hỏi.

- Chế độ **offline** (mặc định): chunk + embed trong bộ nhớ, xếp hạng cosine — không cần
  Docker, tiện để so sánh các tham số chunking.
- Chế độ **`--qdrant`**: gọi đúng service mà API dùng → đo cái endpoint thực sự trả về.
- Chỉ số: `hit_rate@k`, `recall@k`, `precision@k`, `mrr@k`, thứ hạng trung bình của hit
  đầu tiên; `--report` ghi JSON + Markdown vào `evaluation/reports/`.
- `--mode hybrid|dense|sparse` chọn cách retrieval; `--compare-modes` in bảng so sánh cả
  ba. Offline dùng cùng công thức BM25 + RRF với API, nên số liệu hai chế độ trùng nhau.
