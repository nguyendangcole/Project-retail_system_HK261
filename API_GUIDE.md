# 📖 HƯỚNG DẪN SỬ DỤNG VÀ TEST API RETAIL SYSTEM

Tài liệu này hướng dẫn chi tiết cách khởi chạy, nhập dữ liệu sản phẩm (Ingestion), tìm kiếm đa phương thức (Multimodal Vector Search) và tư vấn mua sắm với AI Assistant (Qwen LLM) thông qua giao diện **Swagger UI**, **cURL** hoặc **Postman**.

---

## 🚀 1. Khởi Chạy Hệ Thống

Trước khi test API, đảm bảo Docker containers đang chạy:

```bash
# Khởi động toàn bộ dịch vụ (Backend FastAPI + Qdrant Vector DB)
docker compose up -d

# Xem log Backend
docker compose logs -f backend
```

- **Swagger UI (FastAPI Docs):** [http://localhost:8000/docs](http://localhost:8000/docs)
- **Qdrant Dashboard:** [http://localhost:6333/dashboard](http://localhost:6333/dashboard)
- **API Base URL:** `http://localhost:8000/api/v1`

---

## 📥 2. API Nhập Sản Phẩm (Product Ingestion)

Endpoint này dùng để nhập từng sản phẩm vào cơ sở dữ liệu vector Qdrant.
Hệ thống sử dụng model **`Marqo/marqo-fashionSigLIP`** để:
- Mã hoá mô tả (`description`) thành vector `fashion_text` (768 chiều).
- Mã hoá file ảnh (`image`) thành vector `image` (768 chiều).
- Lưu trữ toàn bộ metadata sản phẩm (`payload` bao gồm cả `description` và `product_name` làm ngữ cảnh cho LLM) vào Qdrant.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/products/ingest`
- **Content-Type:** `multipart/form-data`

### Các tham số truyền vào:

| Tham số | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `image` | File (`.jpg`, `.png`, `.webp`) | **Có** | File hình ảnh thực tế của sản phẩm. |
| `description` | Text | Không | Mô tả thời trang để mã hoá text vector (nếu để trống, hệ thống tự lấy `description` trong JSON payload). |
| `payload` | Text (JSON String) | **Có** | Chuỗi JSON chứa đầy đủ các trường thông tin metadata sản phẩm. |
| `id` | Integer / UUID | Không | ID tuỳ chọn cho điểm vector trong Qdrant (mặc định tự sinh ngẫu nhiên theo article_id). |

---

### 📝 Cấu trúc chuẩn của JSON `payload`:

```json
{
  "sku": "SP02999",
  "article_id": "942506001",
  "product_name": "Honey PU dress",
  "product_type": "Dress",
  "category": "Full body",
  "gender": "Women",
  "color_family": "Black",
  "pattern": "Solid",
  "material": "Faux leather",
  "fit": null,
  "season": "All season",
  "description": "Short dress in imitation leather with a round neckline, concealed press-studs down the front, short, wide sleeves and a seam with a detachable tie belt under the bust. Unlined.",
  "image_path": "anh_san_pham/SP02999.jpg"
}
```

---

### 💻 Cách test trên Swagger UI:
1. Mở [http://localhost:8000/docs](http://localhost:8000/docs).
2. Tìm mục **`Products & Catalog Ingestion`** -> chọn `POST /api/v1/products/ingest`.
3. Bấm **"Try it out"**.
4. Chọn file ảnh ở ô **`image`**.
5. Nhập mô tả vào ô **`description`** hoặc dán JSON vào ô **`payload`**.
6. Bấm **"Execute"**.

---

## 🔍 3. API Tìm Kiếm Bằng Văn Bản (Text Search)

Hệ thống sử dụng cơ chế **Pure Multimodal Semantic Vector Search**: Câu truy vấn dạng tự nhiên của người dùng được mã hoá trực tiếp qua `FashionSigLIP` và so khớp Cosine Similarity với vector mô tả `fashion_text` của các sản phẩm trong Qdrant.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/search/text`
- **Content-Type:** `application/json`

### Request Body:
```json
{
  "query": "I am looking for a short black leather dress with a belt for women",
  "top_k": 5
}
```

### 💻 Cách test bằng cURL:
```bash
curl -X POST "http://localhost:8000/api/v1/search/text" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "I am looking for a short black leather dress with a belt for women",
    "top_k": 5
  }'
```

### Response mẫu (`200 OK`):
```json
{
  "query": "I am looking for a short black leather dress with a belt for women",
  "results": [
    {
      "product_id": "SP02999",
      "article_id": "942506001",
      "name": "Honey PU dress",
      "product_type": "Dress",
      "color": "Black",
      "target_group": "Women",
      "image_path": "anh_san_pham/SP02999.jpg",
      "score": 0.6302,
      "description": "Short dress in imitation leather with a round neckline, concealed press-studs down the front, short, wide sleeves and a seam with a detachable tie belt under the bust. Unlined."
    }
  ],
  "total": 1
}
```

---

## 🤖 4. API Tư Vấn Mua Sắm & Chat AI (End-to-End Chat Assistant)

Tích hợp luồng khép kín: Nhận câu hỏi tự nhiên $\rightarrow$ Tự động tìm Top-K sản phẩm bằng `FashionSigLIP` & `Qdrant` $\rightarrow$ Đưa ngữ cảnh sản phẩm vào `Qwen` để sinh câu trả lời tư vấn mua sắm grounded (không bịa đặt thông tin) và trả về kèm thẻ sản phẩm.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/chat`
- **Content-Type:** `application/json`

### Request Body:
```json
{
  "query": "I want a short black leather dress with a belt",
  "top_k": 3
}
```

### Response mẫu (`200 OK`):
```json
{
  "query": "I want a short black leather dress with a belt",
  "answer": "I found a matching option for your request. The Honey PU dress (SP02999) is a short dress in black faux leather featuring a round neckline and a detachable tie belt under the bust.",
  "products": [
    {
      "product_id": "SP02999",
      "name": "Honey PU dress",
      "product_type": "Dress",
      "color": "Black",
      "material": "Faux leather",
      "image_path": "anh_san_pham/SP02999.jpg",
      "score": 0.6302
    }
  ]
}
```

---

## 🧪 5. API Sinh Câu Trả Lời LLM Độc Lập (Standalone LLM Generation)

Dành cho việc test/debug prompt và năng lực sinh câu trả lời của Qwen độc lập mà không bắt buộc phải gọi database vector Qdrant.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/chat/generate`
- **Content-Type:** `application/json`

### Request Body:
```json
{
  "query": "I want a warm winter coat",
  "products": [
    {
      "sku": "SP00100",
      "name": "Puffer Winter Jacket",
      "product_type": "Jacket",
      "color": "Navy",
      "material": "Down & Polyester",
      "season": "Winter",
      "description": "Thick warm water-repellent winter jacket."
    }
  ]
}
```

---

## 🖼️ 6. API Tìm Kiếm Bằng Hình Ảnh (Image Search)

Cho phép người dùng tải lên 1 tấm ảnh trang phục bất kỳ để tìm các sản phẩm thời trang tương đồng về kiểu dáng, màu sắc, hoa văn trong database.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/search/image`
- **Content-Type:** `multipart/form-data`

---

## 🔬 7. API Kiểm Tra Vector AI (Diagnostics & Debug)

- **Vector Text:** `POST /api/v1/debug/embeddings/text`
- **Vector Ảnh:** `POST /api/v1/debug/embeddings/image`

---

## 🛠️ 8. Dữ Liệu Mẫu Để Test Nhanh

Trong thư mục gốc có sẵn file:
- `catalog_sample_10.csv`
