# 📖 HƯỚNG DẪN CHẠY HỆ THỐNG (RETAIL SYSTEM AI)

Tài liệu hướng dẫn khởi chạy nhanh hệ thống **Fashion Retail AI Assistant** bao gồm **FastAPI Backend**, **Swagger UI**, và **Qdrant Vector Database**.

---

## 🎯 1. Mục Đích & Thành Phần Hệ Thống

| Thành phần | Công nghệ | Mục đích |
| :--- | :--- | :--- |
| **Backend API** | FastAPI (Python) | Cung cấp RESTful API phục vụ tìm kiếm, gợi ý sản phẩm, RAG và quản lý nghiệp vụ. |
| **Swagger UI** | OpenAPI / Swagger | Giao diện trực quan để xem tài liệu API và test trực tiếp các endpoint. |
| **Vector Database** | Qdrant | Lưu trữ và tìm kiếm vector đặc trưng đa phương thức (Multimodal Embeddings: Hình ảnh & Văn bản sản phẩm). |
| **Qdrant Dashboard** | Web UI Qdrant | Giao diện trực quan kiểm tra collections, vector points và payload. |

---

## 🚀 2. Cách Chạy Nhanh Bằng Docker (Khuyên Dùng)

Chỉ với **1 lệnh duy nhất**, toàn bộ hệ thống gồm Backend và Qdrant sẽ tự động được khởi chạy.

### Bước 1: Khởi động hệ thống
Mở terminal tại thư mục gốc của dự án và chạy:
```bash
docker compose up -d
```
*(Nếu là lần đầu chạy hoặc vừa sửa code/Dockerfile, thêm cờ `--build`: `docker compose up --build -d`)*

### Bước 2: Kiểm tra trạng thái containers
```bash
docker compose ps
```

### Bước 3: Xem log theo thời gian thực (Real-time logs)
```bash
docker compose logs -f
```

### Bước 4: Dừng hệ thống khi không sử dụng
```bash
docker compose down
```

---

## 🌐 3. Các Đường Dẫn Truy Cập Quan Trọng

Sau khi khởi động hệ thống, mở trình duyệt để truy cập:

| Trang / Giao diện | Địa chỉ URL | Chức năng |
| :--- | :--- | :--- |
| **Swagger UI** | [http://localhost:8000/docs](http://localhost:8000/docs) | Xem danh sách API, schema và thử nghiệm request |
| **ReDoc** | [http://localhost:8000/redoc](http://localhost:8000/redoc) | Xem tài liệu API dạng ReDoc |
| **Health Check API** | [http://localhost:8000/health](http://localhost:8000/health) | Kiểm tra nhanh trạng thái server (`{"status":"ok"}`) |
| **Qdrant Dashboard** | [http://localhost:6333/dashboard](http://localhost:6333/dashboard) | Giao diện quản lý Vector Collections của Qdrant |

---

## 🛠️ 4. Các Script Tiện Ích Đã Thiết Lập Sẵn

### 🔹 Khởi tạo Collection trên Qdrant:
Tự động tạo collection `product_embeddings` với 2 named vectors (`image_vector`, `text_vector` - 768 chiều, Cosine distance) và các bộ lọc (filter indexes):
```bash
python scripts/init_qdrant.py
```

### 🔹 Kiểm tra kết nối Qdrant:
Kiểm tra xem Qdrant có đang phản hồi và liệt kê các collection hiện có:
```bash
python scripts/check_qdrant.py
```

### 🔹 Index sản phẩm vào Qdrant (cần embedding model của Person 1):
```bash
python scripts/index_products.py --csv <đường dẫn catalog_final.csv> --images-root <thư mục chứa anh_san_pham/>
```

### 🔹 Chạy Unit Tests:
Chạy toàn bộ bài test (Health, Qdrant schema, và 3 endpoint search/query với fake model — không cần Docker):
```bash
pytest
```

---

## 🔎 6. Các API Tìm Kiếm (AI-16 → AI-18)

| Endpoint | Mô tả | Trạng thái |
| :--- | :--- | :--- |
| `POST /api/v1/query/understand` | Tách query thành `semantic_query / category / color / gender` | Chạy ngay (rule-based; tự chuyển sang LLM khi Person 1 cắm vào) |
| `POST /api/v1/search/text` | Text → hiểu query → filter + embedding → Qdrant `text_vector` | Cần embedding model + đã index |
| `POST /api/v1/search/image` | Upload ảnh (JPEG/PNG/WebP ≤ 5MB) → embedding → Qdrant `image_vector` | Cần embedding model + đã index |

Ví dụ:
```bash
curl -X POST http://localhost:8000/api/v1/query/understand -H "content-type: application/json" -d '{"query":"red dress for women"}'
curl -X POST http://localhost:8000/api/v1/search/text -H "content-type: application/json" -d '{"query":"red dress for women","top_k":5}'
curl -X POST http://localhost:8000/api/v1/search/image -F "file=@anh_san_pham/SP00048.jpg" -F "top_k=5"
```

Mọi lỗi đều trả về cùng một khuôn dạng `{"error": {"code", "message", "details"}}`.
Chi tiết schema, mã lỗi và cách Person 1 cắm model: xem `AI14-AI22-SETUP.md` và `docs/api/api_spec.md`.

---

## 💻 5. Cách Chạy Thủ Công Trên Máy (Local Development - Không dùng Docker cho Backend)

Nếu bạn muốn dev/chỉnh sửa code backend trực tiếp trên máy mà không cần rebuild container:

1. **Bật riêng Qdrant qua Docker:**
   ```bash
   docker compose up -d qdrant
   ```

2. **Cài đặt thư viện Python:**
   ```bash
   pip install -r requirements.txt
   ```

3. **Chạy Backend với tính năng Auto-Reload:**
   ```bash
   ./scripts/run_dev.sh
   # Hoặc chạy lệnh: python -m uvicorn backend.app.main:app --reload --host 0.0.0.0 --port 8000
   ```
