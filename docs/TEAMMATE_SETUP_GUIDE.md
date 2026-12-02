# Hướng dẫn Setup `.env` (Qdrant Cloud + Supabase) & Chạy Backend / Frontend

Tài liệu này giúp các thành viên trong nhóm cấu hình nhanh biến môi trường để kết nối tới **Qdrant Cloud** (đã có sẵn dữ liệu `product_embeddings` và `knowledge_chunks`), **Supabase** (dữ liệu sản phẩm, giá, tồn kho), và chạy cả **Backend + Frontend** trên máy cá nhân.

> **Lưu ý bảo mật:** Tuyệt đối **không** commit file `.env` hoặc `apps/storefront/.env.local` lên GitHub. Các key bí mật (`QDRANT_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) hãy xin trực tiếp từ bạn cùng nhóm qua kênh chat riêng.

---

## 1. Cập nhật code mới nhất

```bash
git checkout main
git pull origin main
```

---

## 2. Setup `.env` ở thư mục gốc (cho Backend & AI)

Tạo file `.env` từ file mẫu:

```bash
cp .env.example .env
```

Mở file `.env` và bổ sung/cập nhật các biến sau:

```dotenv
# =========================
# Qdrant Cloud (đã có sẵn 2 collections: product_embeddings & knowledge_chunks)
# =========================
QDRANT_CLOUD_URL=<DÁN_QDRANT_CLOUD_URL_VÀO_ĐÂY>
QDRANT_API_KEY=<DÁN_QDRANT_API_KEY_VÀO_ĐÂY>

# =========================
# Supabase (Live price, availability, stock by size)
# =========================
SUPABASE_URL=<DÁN_SUPABASE_URL_VÀO_ĐÂY>
SUPABASE_SERVICE_ROLE_KEY=<DÁN_SUPABASE_SERVICE_ROLE_KEY_VÀO_ĐÂY>
```

> **Mẹo:** Vì Qdrant Cloud đã index sẵn **1.182 SKU / 3.473 ảnh studio** (`product_embeddings`) và **510 chunks tài liệu policy** (`knowledge_chunks`), bạn **không cần** phải tải dataset YODY về hay chạy lại script index!

### Kiểm tra nhanh kết nối Qdrant Cloud
```bash
python -c "from database.vector.qdrant_client import get_qdrant_client; c = get_qdrant_client(); print([(col.name, c.count(col.name, exact=True).count) for col in c.get_collections().collections])"
```
Nếu hiện ra `product_embeddings` và `knowledge_chunks` là đã kết nối thành công.

---

## 3. Chạy Backend (FastAPI + Redis)

### Cách A: Chạy bằng Docker Compose (khuyên dùng)
```bash
docker compose up -d
```
- Backend API chạy tại: `http://localhost:8000` (Swagger docs: `http://localhost:8000/docs`).
- Nếu gặp lỗi `Bind for 0.0.0.0:6379 failed: port is already allocated`, nghĩa là máy bạn đang có sẵn Redis khác chiếm cổng `6379` — hãy tắt Redis cũ (ví dụ `brew services stop redis` hoặc `docker stop <tên_container_redis_cũ>`) rồi chạy lại `docker compose up -d`.

### Cách B: Chạy Backend trực tiếp bằng Python (khi debug)
```bash
docker compose up -d redis
uvicorn backend.app.main:app --reload --port 8000
```

*(Nếu dùng tính năng sinh câu trả lời bằng Ollama trên máy local, nhớ đảm bảo Ollama đang chạy và đã pull model cấu hình trong `.env`, mặc định `qwen3:1.7b`.)*

---

## 4. Setup `apps/storefront/.env.local` & Chạy Frontend (Next.js)

### 4.1. Tạo file `.env.local` cho Frontend
```bash
cp apps/storefront/.env.example apps/storefront/.env.local
```

Mở `apps/storefront/.env.local` và điền các giá trị sau:

```dotenv
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# Supabase (lấy từ Project Settings -> API)
SUPABASE_URL=<DÁN_SUPABASE_URL_VÀO_ĐÂY>
SUPABASE_SERVICE_ROLE_KEY=<DÁN_SUPABASE_SERVICE_ROLE_KEY_VÀO_ĐÂY>

# Secret ký session cookie (có thể tạo ngẫu nhiên bằng: openssl rand -base64 32)
AUTH_SECRET=<CHUỖI_BÍ_MẬT_BẤT_KỲ>

# Trỏ Assistant chat bubble về FastAPI Backend
AI_BACKEND_URL=http://localhost:8000
AI_BACKEND_TIMEOUT_MS=25000

# Kiosk mode (tùy chọn cho dev)
KIOSK_ENABLED=1
KIOSK_SIMULATOR=1
```

### 4.2. Cài đặt package & chạy Frontend
Yêu cầu **Node.js >= 18.18**:

```bash
cd apps/storefront
npm install
npm run dev
```

Mở trình duyệt tại: **http://localhost:3000**

---

## 5. Một số lưu ý khi sử dụng
1. **Qdrant Cloud Free Tier tự ngủ (suspend):** Nếu vài ngày/tuần không có request nào, cluster có thể tự ngủ. Trước khi demo/test, chỉ cần mở dashboard Qdrant Cloud hoặc chạy 1 request kiểm tra là cluster tự thức dậy.
2. **Thứ tự bật hệ thống:** Bật Backend (`http://localhost:8000`) trước, sau đó bật Frontend (`http://localhost:3000`) để khung chat AI Assistant kết nối được ngay.

