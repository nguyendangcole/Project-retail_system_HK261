# MODA — Fashion Retail AI System

> **Trợ lý AI đa phương thức & Kiosk tự quét RFID cho cửa hàng bán lẻ thời trang**

Hệ thống kết hợp **tìm kiếm đa phương thức (Text / Image / Image + Text)**, **RAG hỏi đáp chính sách cửa hàng**, **nhận diện sản phẩm từ ảnh** và **Kiosk RFID tự quét tại cửa hàng** trên nền tảng **MODA Storefront (Next.js)** và **FastAPI Backend**.

---

## 1. Video Demo Hệ Thống

- **Clip demo tổng quan hệ thống:** [Xem video trên Google Drive](https://drive.google.com/file/d/1BM6opLgyo2e-zRJ4NIym4MoXUCcbhf6t/view)

---

## 2. Thành phần chính

| Thành phần | Thư mục / Công nghệ | Chức năng chính |
| :--- | :--- | :--- |
| **Storefront & Trợ lý AI** | [`apps/storefront/`](apps/storefront/) (Next.js 15, Node.js ≥ 18.18) | Website bán hàng MODA, khung chat trợ lý AI (tìm kiếm bằng chữ/ảnh, tư vấn size, chính sách). |
| **Kiosk RFID tại cửa hàng** | [`apps/storefront/app/kiosk/`](apps/storefront/app/kiosk/) | Màn hình `/kiosk` cho khách tự đặt sản phẩm lên khay đọc thẻ UHF RFID và hỏi trợ lý AI; `/kiosk/reader` để kết nối đầu đọc thật (USB Web Serial / Bluetooth) hoặc chạy giả lập. |
| **Backend API** | [`backend/`](backend/) (FastAPI, Python) | Cung cấp REST API cho tìm kiếm (`text`, `image`, `multimodal`, `knowledge`), chat RAG, gợi ý sản phẩm và health check. |
| **AI & Retrieval** | [`ai/`](ai/) (`Marqo/marqo-fashionSigLIP`, Grounding DINO, Qwen3-1.7B, `BAAI/bge-reranker-v2-m3`) | Trích xuất embedding đa phương thức, crop đối tượng thời trang, định tuyến truy vấn, trộn vector `blend` với `alpha` tự động và sinh câu trả lời RAG. |
| **Vector DB & Cache** | Qdrant & Redis ([`database/`](database/), [`docker-compose.yml`](docker-compose.yml)) | Qdrant lưu vector `product_embeddings` và `knowledge_chunks`; Redis lưu lịch sử hội thoại theo phiên. |

---

## 3. Hướng dẫn chạy nhanh

### Cách 1: Chỉ xem nhanh giao diện Storefront & Kiosk RFID (không cần Backend/DB)

Storefront có sẵn dữ liệu demo đi kèm để chạy thử ngay giao diện web và chế độ giả lập Kiosk:

```bash
cd apps/storefront
npm install
cp .env.example .env.local
npm run dev
```

Sau khi chạy, mở trình duyệt:
- **Website Storefront:** `http://localhost:3000`
- **Kiosk RFID (có nút *Giả lập quét*):** `http://localhost:3000/kiosk` (thêm `?log=1` để xem nhật ký lọc nhiễu đầu đọc)
- **Trang kết nối & gán thẻ đầu đọc:** `http://localhost:3000/kiosk/reader`

> Chi tiết thêm xem tại [apps/storefront/README.md](apps/storefront/README.md) và [docs/demo/rfid_anti_misread_demo.vi.md](docs/demo/rfid_anti_misread_demo.vi.md).

---

### Cách 2: Chạy đầy đủ Backend AI + Storefront

#### Bước 1 — Cấu hình biến môi trường
Tạo file `.env` ở thư mục gốc từ file mẫu (để kết nối Qdrant Cloud / local và Supabase nếu dùng):

```bash
cp .env.example .env
```

#### Bước 2 — Khởi động Backend (FastAPI + Redis + Qdrant)
Chạy bằng Docker Compose:

```bash
docker compose up -d
```

Hoặc chạy Backend trực tiếp bằng Python (sau khi cài `requirements.txt`):

```bash
make setup
make run
```

Các đường dẫn kiểm tra Backend:
- **Swagger UI:** `http://localhost:8000/docs`
- **ReDoc:** `http://localhost:8000/redoc`
- **Health Check:** `http://localhost:8000/health`
- **Qdrant Dashboard (nếu chạy local):** `http://localhost:6333/dashboard`

#### Bước 3 — Khởi động Storefront
Trong `apps/storefront/.env.local`, trỏ URL backend về `http://localhost:8000` (theo hướng dẫn trong [TEAMMATE_SETUP_GUIDE.md](TEAMMATE_SETUP_GUIDE.md)), sau đó chạy:

```bash
cd apps/storefront
npm install
npm run dev
```

---

## 4. Cấu trúc thư mục

```text
.
├── apps/
│   ├── storefront/          # Website MODA, AI Assistant & Kiosk RFID (/kiosk, /kiosk/reader)
│   ├── web-ui/              # Giao diện web UI
│   └── admin-ui/            # Giao diện quản trị
├── backend/                 # FastAPI server (routes, schemas, services, middleware, tests)
├── ai/                      # Module AI (rag, multimodal, vision, recommendation, common)
├── database/                # Kết nối & schema cho Relational DB, Qdrant (vector) và Redis (cache)
├── ingestion/               # Pipeline nạp dữ liệu catalog, hình ảnh và tài liệu policy
├── evaluation/              # Script benchmark và báo cáo đánh giá (RAG, multimodal, generation)
├── experiments/             # Thử nghiệm mô hình (LLM, CLIP/Fashion-CLIP, RAG, vision)
├── scripts/                 # Script tiện ích (tải model, khởi tạo Qdrant, index dữ liệu, dev)
├── docs/                    # Kiến trúc hệ thống, đặc tả API, hướng dẫn RFID và sơ đồ (.drawio)
├── data/                    # Dữ liệu thô, dữ liệu đã xử lý, knowledge base & tập đánh giá
├── configs/                 # File cấu hình YAML
├── infra/                   # Dockerfile, Nginx và cấu hình triển khai
├── tests/                   # Bộ test tổng thể (Pytest)
├── docker-compose.yml       # Khởi chạy Redis, Qdrant và FastAPI Backend
├── Makefile                 # Lệnh tắt setup, run, test, init/index Qdrant
├── TEAMMATE_SETUP_GUIDE.md  # Hướng dẫn setup .env (Qdrant Cloud + Supabase) cho thành viên nhóm
├── RUN_GUIDE.md             # Hướng dẫn chạy Backend AI, Swagger UI và Qdrant
└── API_GUIDE.md             # Hướng dẫn sử dụng API
```

---

## 5. Tài liệu tham khảo trong repo

- **Setup môi trường nhóm (Qdrant Cloud, Supabase, Backend + Frontend):** [TEAMMATE_SETUP_GUIDE.md](TEAMMATE_SETUP_GUIDE.md)
- **Hướng dẫn chạy Backend & API:** [RUN_GUIDE.md](RUN_GUIDE.md) · [API_GUIDE.md](API_GUIDE.md) · [docs/api/api_spec.md](docs/api/api_spec.md)
- **Kiến trúc & hướng dẫn Kiosk RFID:**
  - [docs/architecture/rfid_self_scan_kiosk.vi.md](docs/architecture/rfid_self_scan_kiosk.vi.md)
  - [docs/architecture/rfid_reader_setup.vi.md](docs/architecture/rfid_reader_setup.vi.md)
  - [docs/demo/rfid_anti_misread_demo.vi.md](docs/demo/rfid_anti_misread_demo.vi.md)
- **Báo cáo đánh giá mô hình & retrieval:** [evaluation/reports/](evaluation/reports/)
