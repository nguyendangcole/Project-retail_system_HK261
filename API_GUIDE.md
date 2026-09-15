# 📖 HƯỚNG DẪN SỬ DỤNG VÀ TEST API RETAIL SYSTEM

Tài liệu này hướng dẫn chi tiết cách khởi chạy, nhập dữ liệu sản phẩm (Ingestion) và thực hiện tìm kiếm đa phương thức (Multimodal Vector Search) thông qua giao diện **Swagger UI**, **cURL** hoặc **Postman**.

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
- Lưu trữ 11 trường thông tin metadata (`payload`) vào Qdrant.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/products/ingest`
- **Content-Type:** `multipart/form-data`

### Các tham số truyền vào:

| Tham số | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `image` | File (`.jpg`, `.png`, `.webp`) | **Có** | File hình ảnh thực tế của sản phẩm. |
| `description` | Text | **Có** | Đoạn văn bản mô tả thời trang chi tiết (dùng để tạo text embedding). |
| `payload` | Text (JSON String) | **Có** | Chuỗi JSON chứa 11 trường thông tin metadata sản phẩm. |
| `id` | Integer / UUID | Không | ID tuỳ chọn cho điểm vector trong Qdrant (mặc định tự sinh ngẫu nhiên). |

---

### 📝 Cấu trúc chuẩn của JSON `payload` (11 trường):

```json
{
  "sku": "SP00001",
  "article_id": "189616001",
  "product_type": "Leggings/Tights",
  "category": "Bottoms",
  "gender": "Women",
  "color_family": "Black",
  "pattern": "Solid",
  "material": "Jersey",
  "fit": "Skinny fit",
  "season": "All season",
  "image_path": "anh_san_pham/SP00001.jpg"
}
```

> 💡 **Lưu ý:** Trường `description` được nhập ở ô riêng bên ngoài và được mã hoá thành vector ngữ nghĩa `fashion_text`, không cần lặp lại trong `payload` để tối ưu dung lượng lưu trữ.

---

### 💻 Cách test trên Swagger UI:
1. Mở [http://localhost:8000/docs](http://localhost:8000/docs).
2. Tìm mục **`Products & Catalog Ingestion`** -> chọn `POST /api/v1/products/ingest`.
3. Bấm **"Try it out"**.
4. Chọn file ảnh ở ô **`image`**.
5. Nhập mô tả vào ô **`description`** (Ví dụ: `Tina leggings in soft jersey with an elasticated waist.`).
6. Dán đoạn JSON metadata vào ô **`payload`**.
7. Bấm **"Execute"**.

### 💻 Cách test bằng cURL:
```bash
curl -X POST "http://localhost:8000/api/v1/products/ingest" \
  -F "image=@/path/to/your/image.jpg;type=image/jpeg" \
  -F "description=Tina leggings in soft jersey with an elasticated waist." \
  -F 'payload={"sku":"SP00001","article_id":"189616001","product_type":"Leggings/Tights","category":"Bottoms","gender":"Women","color_family":"Black","pattern":"Solid","material":"Jersey","fit":"Skinny fit","season":"All season","image_path":"anh_san_pham/SP00001.jpg"}'
```

### Response mẫu thành công (`200 OK`):
```json
{
  "success": true,
  "point_id": 1,
  "sku": "SP00001",
  "vectors_encoded": [
    "fashion_text",
    "image"
  ],
  "message": "Product SP00001 successfully ingested into Qdrant collection 'product_embeddings'"
}
```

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
      "name": "",
      "product_type": "Dress",
      "color": "Black",
      "target_group": "Women",
      "image_path": "anh_san_pham/SP02999.jpg",
      "score": 0.6302,
      "description": ""
    },
    {
      "product_id": "SP00001",
      "article_id": "189616001",
      "name": "",
      "product_type": "Leggings/Tights",
      "color": "Black",
      "target_group": "Women",
      "image_path": "anh_san_pham/SP00001.jpg",
      "score": 0.5158,
      "description": ""
    }
  ],
  "total": 2
}
```

---

## 🖼️ 4. API Tìm Kiếm Bằng Hình Ảnh (Image Search)

Cho phép người dùng tải lên 1 tấm ảnh trang phục bất kỳ để tìm các sản phẩm thời trang tương đồng về kiểu dáng, màu sắc, hoa văn trong database.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/search/image`
- **Content-Type:** `multipart/form-data`

### Các tham số:
- `image` (File, bắt buộc): Ảnh cần tìm kiếm.
- `top_k` (Query Param / Form, mặc định là `10`): Số lượng kết quả trả về.

### 💻 Cách test bằng cURL:
```bash
curl -X POST "http://localhost:8000/api/v1/search/image?top_k=5" \
  -F "image=@/path/to/query_image.jpg;type=image/jpeg"
```

### Response mẫu (`200 OK`):
```json
{
  "results": [
    {
      "product_id": "SP00001",
      "article_id": "189616001",
      "product_type": "Leggings/Tights",
      "color": "Black",
      "target_group": "Women",
      "image_path": "anh_san_pham/SP00001.jpg",
      "score": 0.8921
    }
  ],
  "total": 1
}
```

---

## 🔬 5. API Kiểm Tra Vector AI (Diagnostics & Debug)

Dành cho nhà phát triển kiểm tra vector embedding 768 chiều trả về từ model:

### 1. Vector Text:
- **Endpoint:** `POST /api/v1/debug/embeddings/text`
- **Body:** `{"text": "black dress with a belt"}`

### 2. Vector Ảnh:
- **Endpoint:** `POST /api/v1/debug/embeddings/image`
- **Form-data:** `image=@sample.jpg`

---

## 🛠️ 6. Dữ Liệu Mẫu Để Test Nhanh

Trong thư mục gốc của dự án có sẵn file CSV mẫu chứa 10 sản phẩm để tham khảo dữ liệu:
- `catalog_sample_10.csv`

---

## ⚠️ 7. Các Mã Lỗi Thường Gặp (Troubleshooting)

| Mã lỗi | Nguyên nhân | Cách khắc phục |
| :--- | :--- | :--- |
| `400 Bad Request` | Định dạng file ảnh không đúng (chỉ nhận JPG, PNG, WEBP) hoặc file rỗng / bị lỗi. | Kiểm tra lại định dạng ảnh thực tế. |
| `422 Unprocessable Entity` | Chuỗi `payload` không phải là định dạng JSON hợp lệ hoặc thiếu trường bắt buộc. | Kiểm tra cú pháp dấu ngoặc kép `"`, dấu phẩy `,` của JSON payload. |
| `503 Service Unavailable` | Qdrant chưa sẵn sàng hoặc model embedding chưa tải xong. | Kiểm tra trạng thái container bằng `docker compose ps`. |
