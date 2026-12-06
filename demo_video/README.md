# AI Retail Assistant (YODY) — Demo Video Script & Test Plan

> **Rendered film:** [`output/moda_demo.mp4`](output/moda_demo.mp4) (3:59, 1080p, English voice + subtitles): parts 0–7 from this revision of the plan, all nine Part 7 cases run live in the UI (captured again after #30, so every case is a `blend` search), then part 8, how the RFID self-scan kiosk reads a tag (the kiosk itself is shown on the real device). Source, rebuild steps and where the live run differs from this plan: [`video/`](video/README.md).

This folder contains the **end-to-end demo script**, **verified passing queries** from our evaluation suites, and **reference + target images** for every AI pipeline in the system.

### Dataset Overview (for Brief Introduction)
- **Storefront & Catalog:** **Moda** web fashion retail store built on the real-world **YODY** fashion dataset.
- **Scale:** **1,185 SKUs** (product styles/models) 
- **Demographics:** **483 Women's**, **474 Men's**, **214 Kids'**, and **11 Unisex** items (from the 1,182-SKU enriched catalog).

( a brief introduction about the moda web fashion retail store, using the Yody dataset in the beginning)

(when making video please make more script to explain a bit more about the processes of using UI application and put subtitles in it)

( before using any cases, please introduce about the sample ( texts, images) - you are gonna use in each cases. in the video, you need to show the sample text and images that you are gonna use in that case)

(In each part or section please have a script calling their pipline name)

## Folder Structure
```text
demo_video/
├── README.md                          # English demo plan & recording script
└── assets/
    ├── image_search/
    │   ├── query/                     # Original model photos (upload as query)
    │   │   ├── M1_002_query_AKM7011_DEN_01.jpg
    │   │   └── M1_007_query_BCSP25F020_SV012_01.jpg
    │   └── target_expected/           # Original studio photos (expected product match)
    │       ├── M1_002_target_AKM7011_GHD_01.jpg
    │       └── M1_007_target_BCSP25F020_SK002_01.jpg
    └── multimodal/
        ├── query/                     # Original query images (model/studio)
        │   ├── M1_ATN7020_DDO_01.jpg
        │   ├── M2_002_query_ACN6010_GXM_01.jpg
        │   ├── M2_005_query_CVN7166_DEN_01.jpg
        │   ├── M3_010_query_AKM7018_DEN_10.jpg
        │   ├── M4_014_query_AKM5037_XTH_01.jpg
        │   ├── M4_018_query_AKM7015_TIT_12.jpg
        │   └── DiffColor_query_AKM7018_DEN_10.jpg
        └── target_expected/           # Original studio target images (expected match)
            ├── M1_target_ATN7020_DEN_10.jpg
            ├── M2_002_target_ACN6002_TIT_03.jpg
            ├── M2_005_target_CVN7177_NAD_10.jpg
            ├── M3_010_target_AKM7019_DE1_01.jpg
            ├── M4_014_target_AKM7018_DEN_10.jpg
            ├── M4_018_target_AKK7002_DEN_10.jpg
            └── DiffColor_target_AKM7021_GHI_01.jpg
```

---

## Pre-Recording Checklist
1. **Qdrant** (Cloud or Local `localhost:6333` — `product_embeddings` collection with 3,478 vector points across 1,185 SKUs).
2. **Ollama Local** running `qwen3:1.7b` (`http://localhost:11434`).
3. **FastAPI Backend** running (`uvicorn backend.app.main:app`).
4. **Next.js Storefront** running (`apps/storefront`, open the AI Assistant chat panel).

---

## Demo Script by AI Pipeline

### Part 0: Account Sign-In & Persistent Chat History (Quick Intro, ~10s)
> **Goal:** Briefly show that signed-in customers get persistent chat history saved to their account (`/api/assistant/chats`), whereas guest chats only live in the current browser tab.

1. Sign in to a customer account on the storefront and open the **AI Assistant** chat panel.
2. Briefly show the saved **conversation history list** (reopen an older thread or switch between threads, and mention the option to delete history), then click **New Chat** to start the live AI pipeline demo.

---

### Part 1: Semantic Routing & Chitchat
> **Goal:** Show that the Semantic Router classifies user intent (`chitchat` / `policy` / `product` / `mixed`) instead of blindly triggering product search.
> *(Source: `evaluation/reports/routing_eval_20260930-090252.json`)*

| Case ID | Query to Type | Expected Behavior |
| :--- | :--- | :--- |
| `RC01` | `Hello! Can you help me?` | Routes to `chitchat`; replies naturally without triggering product retrieval |

---

### Part 2: RAG Policy / Knowledge Q&A
> **Goal:** Show hybrid knowledge retrieval (BM25 + Semantic Search + Reranker) over YODY store policies with grounded citations.
> *(Source: `evaluation/reports/knowledge_retrieval_20260922-090339.json` — Rank-1 passing topics)*

| Case ID | Query to Type | Expected Behavior |
| :--- | :--- | :--- |
| `Q01` | `How many days do I have to return or exchange full-price items?` | Routes to `policy`; retrieves Section `10` / `2.1` and answers with return window |
| `Q02` | `Can I get a refund on items discounted by 30%?` | Routes to `policy`; retrieves Section `10` / `2.1` |
| `Q03` | `Can I still return an item if I already cut off the RFID tag?` | Routes to `policy`; retrieves Section `10` / `2.2` |

---

### Part 3: Text Search + LLM Query Understanding & Structured Filters
> **Goal:** Show semantic text retrieval (`FashionSigLIP`) combined with LLM query parsing/translation and hard Qdrant payload filters (`gender`, `color`, `size`, `price`, `negative constraints`).
> *(Source: `data/evaluation/retrieval/group_a_yody_250.json`, `group_b_yody_180.json`, `group_c_yody_300.json`)*

| Capability | Case ID | Query to Type | What It Demonstrates |
| :--- | :--- | :--- | :--- |
| **Multi-Constraint Filter** | `C9_001` | `Find me a Black Men's polo shirt in size L under 350,000 VND` | Extracts `gender=Men`, `color=Black`, `size=L`, `price<=350000` + vector search |
| **Negative Constraint** | `C5_001` | `Men's polo shirt without stripes` | Handles pattern exclusion (`without stripes`) |
| **Occasion / Context** | `B1_001` | `What should I wear to a job interview?` | Understands shopping occasion and recommends formal shirts/trousers/blazers |
| **Occasion / Context** | `B1_001` | `What should I wear for the picnic` | Understands shopping occasion and recommends  |
( 2 case about occasion is kind the same so make it short & quite fast) - 2 cases works due to the implementation of multi query translation 

---

### Part 4: Clarification & Multi-Turn Conversation
> **Goal:** When a query is underspecified, the assistant asks a targeted clarification question instead of guessing, then carries context into the follow-up turn.
> *(Source: `data/evaluation/retrieval/group_d_yody_90.json`)*

| Turn | Case ID | Query to Type | Expected Behavior |
| :--- | :--- | :--- | :--- |
| **Turn 1** | `Clarify_01` | `I want to look better, recommend me something.`)* | Routes to `product` with 0 searchable slots (`product_type`, `occasion`, `color`, `budget`, `target_customer` all empty) → **triggers Clarification Gate** (`Clarification needed`) |
| **Turn 2** | *(Follow-up)* | `A dark-colored jacket for men under 500,000 VND` | Combines Turn 1 + Turn 2 context and returns matching men's jackets |

---

### Part 5: Mixed Intent (Product Search + Policy Q&A in One Turn)
> **Goal:** Show that the assistant can handle both product retrieval and store policy questions in a single message.
> *(Source: `evaluation/reports/routing_eval_20260930-090252.json`)*

| Case ID | Query to Type | Expected Behavior |
| :--- | :--- | :--- |
| `RM03` | `Do you have men's polo shirts, and how many days do I have to return full-price items?` | Routes to `mixed`: shows men's polo shirts AND answers return window for full-price items |

---

### Part 6: Image Search (Grounding DINO Crop + FashionSigLIP MaxSim)
> **Goal:** Upload a **full-outfit model photo** (no text) → Grounding DINO isolates the garment → FashionSigLIP MaxSim matches the exact studio SKU.
> *(Source: `evaluation/reports/pass_fail_analysis_160.json` — verified Top-1/Top-5 matches)*

| Case ID | Query Image (Upload) | Target Expected Image | Description |
| :--- | :--- | :--- | :--- |

| `M1_007` | `assets/image_search/query/M1_007_query_BCSP25F020_SV012_01.jpg` | `assets/image_search/target_expected/M1_007_target_BCSP25F020_SK002_01.jpg` | Model wearing dark blue sweatpants → retrieves `BCSP25F020` |

> **Demo Tip (Quick Walkthrough):** After the cards appear, click into the matched product card to open its **Product Detail Page** and briefly show the available **colors, styles, and variants** (keep this step quick, ~5 seconds).  

( cũng đề cập việc limitation dataset cho ảnh được ingest vào hệ thống vector database chỉ có các card màu khác với màu query của user - tuy nhiên khi nhấn vào thì vẫn tìm thấy màu sản phẩm đó )

---

### Part 7: Multimodal Search — Composed Image Retrieval (CIR). ( nhớ highlight vào sản phẩm target tìm được) ( làm đủ các cases trong part này nha - case nào note là ngắn thì làm ngắn thôi - và nhớ nói tên các cases ) _ (ưu tiên chạy UI và show kết quả chứ đừng tự gắn ảnh nha)
> **Goal:** Upload a reference photo + type a modification/preservation query → demonstrates Auto Router (`blend` vs `rrf`), LLM Dynamic $\alpha$ (`qwen3:1.7b`), and colorway-aware UI card selection (`MaxSim group_size=3`).
> *(Source: `evaluation/reports/pass_fail_analysis_160.json`)*

| Scenario | Case ID | Query Image (Upload) | Query Text to Type | Target Expected Image | Fusion Mode & How It Works | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **M1: Target Grounding** | `M1_ATN7020` | `assets/multimodal/query/M1_ATN7020_DDO_01.jpg` | `Find the red top the model is wearing.` | `assets/multimodal/target_expected/M1_target_ATN7020_DEN_10.jpg` | **`rrf`** — Không có từ khóa chỉnh sửa (`but`/`same`/`in <color>`) → chạy 2 nhánh độc lập (`image` + `text`) rồi gộp theo hạng RRF (`1 / (60 + rank)`). | Model wearing red top → retrieves `ATN7020` (short case) |
| **M2: Color Modification (`blend` wins)** | `M2_002` | `assets/multimodal/query/M2_002_query_ACN6010_GXM_01.jpg` | `Find a similar women's sun protection jacket but in blue color.` | `assets/multimodal/target_expected/M2_002_target_ACN6002_TIT_03.jpg` | **`blend` (LLM Dynamic $\alpha \approx 0.70\text{--}0.85$)** — Khớp `but` & `in blue` → Qwen (`qwen3:1.7b`) chọn $\alpha$ cao để giữ dáng áo gốc, trộn vector `normalize(α·v_img + (1-α)·v_txt)` để dịch sang màu xanh dương. | Grey jacket → Blue jacket |
| **M3: Attribute Preservation** | `M3_010` | `assets/multimodal/query/M3_010_query_AKM7018_DEN_10.jpg` | `Same black style and polyester fabric, but as a jacket.` | `assets/multimodal/target_expected/M3_010_target_AKM7019_DE1_01.jpg` | **`blend` (LLM Dynamic $\alpha \approx 0.50\text{--}0.70$)** — Khớp `same` & `but` → Qwen hạ $\alpha$ xuống mức trung bình để vừa giữ màu đen/chất liệu polyester từ ảnh, vừa ưu tiên đổi sang dáng `jacket`. | Black bomber → Black jacket |
| **M4: Multi-Constraint** | `M4_014` | `assets/multimodal/query/M4_014_query_AKM5037_XTH_01.jpg` | `Find a similar item but in black color, designed as a bomber jacket.` | `assets/multimodal/target_expected/M4_014_target_AKM7018_DEN_10.jpg` | 
| **M4: Multi-Constraint** | `M4_018` | `assets/multimodal/query/M4_018_query_AKM7015_TIT_12.jpg` | `Find a similar item but in black color, designed as a jacket, tailored for kids.` | `assets/multimodal/target_expected/M4_018_target_AKK7002_DEN_10.jpg` | 
| **UI Highlight: Different Color ( most common case)** | `DiffColor` | `assets/multimodal/query/DiffColor_query_AKM7018_DEN_10.jpg` | `Find me a similar product but in a different color` | `assets/multimodal/target_expected/DiffColor_target_AKM7021_GHI_01.jpg` |
| **Limitation: Fine-Grained Discrimination (Feedback Photo)** | `KCPJ25F038_f060` | `assets/multimodal/query/KCPJ25F038_f060.jpg` *(real customer feedback photo)* | `Find a similar black hooded puffer jacket for kids.` | `KCPJ25F038` *(retrieved `PHK5001` / similar puffer SKUs)* |
| **Limitation: Fine-Grained Discrimination (Look-Alike Polo)** | `M1_003` | `assets/multimodal/query/M1_003_query_APM7440.jpg` | `Find the black polo shirt the model is wearing.` |  | 
| **Limitation: Fine-Grained Discrimination (Sibling SKU)** | `M1_010` | `assets/multimodal/query/M1_010_query_BTN7006.jpg` | `Find the dark blue lounge set the model is wearing.` |  | 

> **Cơ chế Auto Router trong Part 7 (`mode="auto"` từ AI Assistant):** ( viết script đừng học thuật và detail quá đoạn này)
> - **Khi nào dùng `blend` (Query-side Vector Blending):** Khi câu query chứa từ khóa chỉnh sửa/giữ thuộc tính (`but`, `same`, `change`, `in <color>`, ...). Hệ thống gọi Qwen (`qwen3:1.7b`) chọn trọng số ảnh $\alpha \in [0, 1]$: $\alpha$ cao ($0.70\text{--}0.85$) cho đổi màu/chất liệu; $\alpha$ trung bình/thấp ($0.25\text{--}0.70$) cho đổi form/kiểu/danh mục, rồi tìm Qdrant bằng 1 vector trộn duy nhất: `normalize(α * v_image + (1 - α) * v_text)`.
> - **Khi nào dùng `rrf` (Reciprocal Rank Fusion):** Khi câu query là mô tả độc lập (như `M1_ATN7020`, `KCPJ25F038_f060`), không mang ý chỉnh sửa ảnh. Hệ thống tìm riêng nhánh ảnh và nhánh text trên Qdrant, sau đó cộng điểm theo thứ hạng `score(d) = Σ w_b / (60 + rank_b(d))` để tránh lệch thang điểm cosine giữa ảnh-ảnh (~0.8) và text-ảnh (~0.2).

> **Demo Note (Dataset & System Limitation):**
> - **Fine-grained discrimination:** YODY's catalog contains multiple puffer jacket SKUs across lines/genders (Cho chạy trên UI và xem nó trả về các sản phẩm gì) that share nearly identical black quilted patterns, hoods, and logos. As a result, visual retrieval still surfaces a very close puffer jacket (`PHK5001`), though it can miss the exact target SKU( tự lấy trên UI respone cards)).
> - **Non-ideal feedback image conditions:** Unlike clean studio catalog photos, customer feedback photos (`KCPJ25F038_f060.jpg`) have cluttered indoor backgrounds, uneven lighting, and partial occlusion (the child's hand and yellow hangtag in front of the chest), which introduces embedding noise and lowers exact-SKU recall. ( cũng phải đề cập ở trong clip script)






( until Mr Cuong have the demo for RFID, you will make cases about that)