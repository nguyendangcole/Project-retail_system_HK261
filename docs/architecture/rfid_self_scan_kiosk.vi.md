# MODA — Kiosk tự quét RFID và trợ lý AI tại cửa hàng

Đặc tả cho phần mở rộng sang RFID. Khách tự đặt sản phẩm lên đầu đọc, màn hình (màn cảm ứng hoặc tablet) hiển thị thông tin sản phẩm, và trợ lý AI của nhóm được nhúng ngay trên màn hình đó để tư vấn.

Bản tiếng Anh: [rfid_self_scan_kiosk.md](rfid_self_scan_kiosk.md).

Tài liệu dựa trên các phần đã có:

| Phần đã có | Ở đâu | Dùng lại cho kiosk |
| --- | --- | --- |
| Catalogue theo SKU (`products`, `variants.sku`, `variants.barcode`, `inventory_quantity`) | `apps/storefront/supabase/schema.sql` | Tra sản phẩm từ thẻ RFID |
| Trợ lý ở chế độ trang (`ContactBubble` + `embedded`, `mode() = 'page'`) | `apps/storefront/docs/ASSISTANT-WORKSPACE.vi.md` § 3.3 | Khung chat nhúng trên kiosk |
| Công cụ *Tìm size*, *Nhắn cho nhân viên* | `POST /api/assistant/tools/<tool>` | Nút trên màn hình sản phẩm |
| Chat AI (retrieval + Qwen), tìm bằng ảnh | Backend FastAPI `POST /api/v1/chat`, `POST /api/v1/search/image` | Trả lời tư vấn |
| Knowledge RAG chính sách cửa hàng | Backend `POST /api/v1/search/knowledge`, `data/knowledge/so_tay_chinh_sach_moda_store.md` (nhánh `main`) | Trả lời câu hỏi đổi trả, bảo hành, thẻ RFID |

Sổ tay chính sách (§ 1.1) đã quy ước: **mỗi sản phẩm gắn một thẻ RFID trên tem mác, lưu SKU, size và mã định danh riêng của từng chiếc**. Thẻ được vô hiệu hoá chống trộm khi thanh toán nhưng vẫn giữ trên sản phẩm. Tài liệu này giữ nguyên các quy ước đó.

---

## 1. Mục tiêu và phạm vi

### 1.1 Vì sao cần làm

| Vấn đề tại cửa hàng | Kiosk giải quyết |
| --- | --- |
| Khách phải tìm nhân viên để hỏi "còn size M không?", "có màu khác không?" | Quét là thấy tồn kho theo size và màu ngay tại cửa hàng |
| Tem mác chỉ có giá, không có chất liệu, cách giặt, gợi ý phối đồ | Màn hình hiển thị đầy đủ thông tin như trên website |
| Trợ lý AI hiện chỉ có trên website, khách ở cửa hàng không dùng | Cùng trợ lý đó, đã biết sẵn khách đang cầm sản phẩm nào |
| Giờ cao điểm thiếu nhân viên tư vấn | Khách tự phục vụ; chỉ gọi nhân viên khi cần |

### 1.2 Trong phạm vi

- Khách tự quét một hoặc vài sản phẩm, xem thông tin, tồn kho, size và màu khác.
- Trợ lý AI nhúng, có ngữ cảnh sản phẩm vừa quét.
- Gọi nhân viên từ kiosk.
- Mã QR để mở sản phẩm trên điện thoại của khách (tiếp tục xem / mua online).
- Chế độ giả lập để phát triển và demo khi chưa có phần cứng.

### 1.3 Ngoài phạm vi (giai đoạn này)

- **Tự thanh toán** (self-checkout): cần thanh toán, tắt chống trộm (EAS), chống gian lận.
- **Ghi / mã hoá thẻ**: kiosk chỉ *đọc*, không bao giờ ghi hay "kill" thẻ.
- Ứng dụng kiểm kho cho nhân viên, gương thông minh trong phòng thử (xem § 11).

---

## 2. Các quyết định

| Câu hỏi | Quyết định | Lý do |
| --- | --- | --- |
| Loại RFID | **UHF RFID, chuẩn EPC Gen2 (ISO 18000-63)**, dải tần được phép tại Việt Nam (920–923 MHz; cần xác nhận với nhà cung cấp reader) | Chuẩn của ngành bán lẻ thời trang; thẻ rẻ, đọc nhiều thẻ cùng lúc, khớp với mô tả trong sổ tay (thanh toán cả giỏ, kiểm kho nhanh). NFC/HF chỉ đọc được từng thẻ ở khoảng cách vài cm và không dùng được cho kiểm kho. |
| Đầu đọc cho kiosk | **Đầu đọc để bàn tầm ngắn** (dạng khay/pad, công suất thấp), đặt trong khay có che chắn | UHF đọc xa vài mét; kiosk phải chỉ đọc món khách đang đặt lên, không đọc hàng treo xung quanh (§ 4.3). |
| Màn hình | **Ứng dụng web chạy toàn màn hình**, một mã nguồn cho cả màn cảm ứng (PC/mini-PC) và tablet | Dùng lại storefront và trợ lý sẵn có; đổi phần cứng không phải viết lại. |
| Nối reader với trang web | **Ba chế độ, cùng một định dạng sự kiện** (§ 4.2): bàn phím giả lập (HID), cầu nối cục bộ (WebSocket), giả lập | HID chạy ngay không cần driver; cầu nối cho phép lọc theo cường độ tín hiệu; giả lập để làm khi chưa có máy. |
| Thẻ → sản phẩm | **Bảng `rfid_tags`** ánh xạ từng EPC tới một biến thể (`variant_id`), kèm trạng thái của chiếc đó | Sổ tay yêu cầu nhận diện *từng chiếc* (ngày bán, đổi trả). Giải mã SGTIN-96 → GTIN → `variants.barcode` chỉ là phương án dự phòng. |
| Tồn kho tại cửa hàng | **Đếm thẻ** có `status = 'in_store'` theo biến thể và cửa hàng | Đây là lợi ích chính của RFID: tồn kho theo từng chiếc, không phải số nhập tay. `inventory_quantity` vẫn là tồn kho online. |
| Trợ lý trên kiosk | **Cùng trợ lý và cùng API** `POST /api/assistant`, thêm trường `scanned` (§ 6.2) | Không phải duy trì hai chatbot; mọi cải tiến của trợ lý web đều có trên kiosk. |
| Phiên của khách | **Không đăng nhập, không lưu gì**. Hết 90 giây không thao tác thì xoá cuộc trò chuyện và về màn hình chờ | Kiosk dùng chung; khách sau không được thấy cuộc trò chuyện của khách trước. |
| Ngôn ngữ | **Tiếng Việt mặc định, có nút chuyển sang tiếng Anh** | Khách tại cửa hàng chủ yếu là người Việt; storefront hiện bằng tiếng Anh (`GLOSSARY.md`) nên cần bổ sung bản dịch cho phần kiosk. |
| Cách xây dựng | Giống storefront: **markup render phía máy chủ + JavaScript thuần** (`public/kiosk.js`), không React phía client | Theo quy ước trong `PORTING.md` và trợ lý v2/v3. |

---

## 3. Kiến trúc tổng thể

```
  ┌───────────── Tại cửa hàng ─────────────┐        ┌─────────── Máy chủ ───────────┐
  │                                        │        │                               │
  │  Thẻ UHF trên tem mác                  │        │  Storefront (Next.js)         │
  │        │ sóng 920–923 MHz              │        │   /kiosk           (trang)    │
  │        ▼                               │        │   /api/kiosk/scan  (tra thẻ)  │
  │  Đầu đọc để bàn (khay che chắn)        │        │   /api/kiosk/staff (gọi NV)   │
  │        │ USB (HID) │ USB/BT (SDK)      │ HTTPS  │   /api/assistant   (chat)     │
  │        ▼           ▼                   │◀──────▶│        │                      │
  │  Trình duyệt kiosk ◀─ WebSocket ─ Cầu  │        │        ▼                      │
  │  (toàn màn hình)      localhost   nối  │        │  PostgreSQL (Supabase)        │
  │   ├ màn hình sản phẩm             RFID │        │   products, variants,         │
  │   └ trợ lý nhúng                       │        │   rfid_tags, kiosks,          │
  │                                        │        │   kiosk_scans                 │
  └────────────────────────────────────────┘        │        │                      │
                                                    │        ▼                      │
                                                    │  AI backend (FastAPI)         │
                                                    │   /api/v1/chat                │
                                                    │   /api/v1/search/knowledge    │
                                                    └───────────────────────────────┘
```

Luồng một lần quét:

```
Khách đặt áo lên khay
  → reader đọc EPC (vài lần/giây)
  → kiosk.js lọc nhiễu, coi là đã đặt lên sau ~0,5 giây (§ 4.3)
  → POST /api/kiosk/scan { epcs }
  → máy chủ: rfid_tags → variant → product + tồn kho tại cửa hàng
  → màn hình sản phẩm hiển thị (mục tiêu < 1 s từ lúc đặt lên)
  → trợ lý nhận `scanned` trong mỗi tin nhắn tiếp theo
Khách lấy áo ra: màn hình giữ nguyên, cho tới khi quét món khác hoặc hết thời gian chờ.
```

---

## 4. Phần cứng và cách đọc thẻ

### 4.1 Các cấu hình

| Cấu hình | Thiết bị | Ưu điểm | Nhược điểm | Dùng cho |
| --- | --- | --- | --- | --- |
| **A. Màn cảm ứng + reader USB** | Màn cảm ứng 21–32" + mini-PC (hoặc màn All-in-One), reader UHF để bàn cắm USB | Ổn định, màn lớn dễ đọc, đặt cố định | Chi phí cao nhất, cần chỗ đặt và nguồn điện | Kiosk chính trên sàn |
| **B. Tablet + reader Bluetooth/USB-OTG** | Tablet Android 10–11", reader UHF cầm tay hoặc dạng đế (sled) | Rẻ, linh hoạt, có thể đặt gần phòng thử | Màn nhỏ; iPad không hỗ trợ Web Serial/HID nên cần ứng dụng cầu nối | Góc phụ, phòng thử, demo |
| **C. Reader mạng + ăng-ten** | Reader cố định (Ethernet, giao thức LLRP hoặc REST của hãng) + ăng-ten tầm gần trong kiosk | Một reader cho nhiều kiosk; quản lý tập trung | Phức tạp, đắt; cần máy chủ chuyển sự kiện tới đúng kiosk | Khi mở rộng nhiều cửa hàng |

**Khuyến nghị cho đồ án:** bắt đầu với **A dùng reader USB chế độ HID** (hoặc laptop thay cho mini-PC). Cấu hình B dùng chung mã nguồn nên có thể thêm sau.

Yêu cầu khi chọn reader:

- Hỗ trợ EPC Gen2, dải tần được phép tại Việt Nam.
- Điều chỉnh được công suất phát (để giới hạn tầm đọc còn khoảng 10–30 cm).
- Có chế độ bàn phím giả lập (HID) **và** SDK/cổng serial trả về RSSI (cường độ tín hiệu).
- Đọc được ít nhất vài chục thẻ/giây (khách có thể đặt nhiều món).

### 4.2 Ba chế độ nhận dữ liệu, một định dạng sự kiện

Mọi chế độ đều đưa về cùng một sự kiện trong `kiosk.js`:

```js
{ type: 'tags', source: 'hid' | 'bridge' | 'sim', tags: [{ epc: 'E280...', rssi: -48, antenna: 1, seen: 1729651200123 }] }
```

| Chế độ | Cách hoạt động | Ghi chú |
| --- | --- | --- |
| `hid` | Reader "gõ" EPC dạng hex rồi Enter, như một bàn phím. `kiosk.js` nghe phím ở cấp tài liệu, gom các ký tự đến nhanh (< 30 ms/ký tự) thành một mã, kiểm tra định dạng (24 ký tự hex với EPC-96) | Không cần driver. Không có RSSI, nên chỉ dùng được khi khay che chắn tốt. Ô nhập của chat không được nhận các ký tự này. |
| `bridge` | Một tiến trình nhỏ trên máy kiosk (Python hoặc Node) đọc reader qua SDK/serial, phát sự kiện qua `ws://127.0.0.1:8765` | Có RSSI, ăng-ten, bật/tắt đọc; hỗ trợ được tablet Android và reader Bluetooth. Chỉ nghe trên localhost. |
| `sim` | Bảng giả lập (chỉ khi `KIOSK_SIMULATOR=1`) liệt kê các SKU trong catalogue; bấm để "đặt" hoặc "lấy ra" một chiếc | Dùng khi phát triển, kiểm thử tự động và demo không có phần cứng. |

Trên trình duyệt Chromium còn có Web Serial/WebHID để đọc reader trực tiếp không cần cầu nối; chỉ xem là tuỳ chọn vì không chạy trên Safari/iPad và cần người dùng cấp quyền.

### 4.3 Chỉ đọc món khách đặt lên

UHF có thể đọc thẻ cách vài mét, nên kiosk dễ "thấy" hàng treo gần đó. Các lớp chống nhiễu, theo thứ tự:

1. **Vật lý:** khay hoặc hộc có lót kim loại ở đáy và vách, ăng-ten hướng lên; công suất phát thấp nhất mà vẫn đọc ổn định thẻ trong khay.
2. **Cường độ tín hiệu:** lần đọc yếu hơn ngưỡng `KIOSK_RSSI_MIN` (khởi điểm −55 dBm, hiệu chỉnh tại chỗ) là hàng treo gần đó và bị bỏ qua.
3. **Nằm yên (chống quẹt nhầm):** một EPC chỉ được coi là "có mặt" khi được đọc liên tục ≥ 500 ms, ít nhất 3 lần, không ngắt quãng quá 600 ms. Món đồ lướt ngang qua khay được đọc mạnh nhưng chỉ trong tích tắc, nên không làm đổi màn hình.
4. **Rời đi:** EPC được coi là "đã lấy ra" khi không đọc lại trong 2 giây; nhấc lên rồi đặt lại trong khoảng đó thì màn hình giữ nguyên.
5. **Nhiều thẻ:** nếu có > 1 EPC ổn định, hiển thị tất cả (tối đa 4) dưới dạng thẻ chọn; nếu > 4, hiển thị "Vui lòng đặt tối đa 4 sản phẩm".
6. **Loại trừ:** EPC có trạng thái không phải hàng bán (thẻ của móc treo, thẻ thử nghiệm) bị bỏ qua.

Các ngưỡng nằm trong một khối hằng số đầu `public/kiosk.js` và trong `.env` của cầu nối, để hiệu chỉnh khi lắp đặt. Quy tắc 2–4 áp dụng cho mọi nguồn gửi lần đọc liên tục (relay từ `/kiosk/reader`, máy cầm tay NHR qua Web Bluetooth, cầu nối, và bộ giả lập — có thể giả lập cả quẹt ngang qua và hàng treo gần); trong lúc đầu đọc đang kết nối lại, việc không có lần đọc không bị coi là lấy ra hay quẹt ngang; đầu đọc chế độ bàn phím (HID) không báo cường độ tín hiệu lẫn lúc lấy ra, nên chỉ dựa vào lớp 1. Nhật ký đầu đọc (`/kiosk?log=1`, hoặc trong bảng giả lập) hiển thị từng quyết định để demo.

### 4.4 Mã hoá thẻ (EPC)

- **Khuyến nghị:** SGTIN-96 (GS1): EPC = mã doanh nghiệp + mã mặt hàng (tương ứng một biến thể: mẫu + màu + size) + số serial riêng của từng chiếc. Đây là cách thẻ "lưu SKU, size và mã định danh riêng" như sổ tay mô tả.
- Máy chủ **không phụ thuộc** vào cách mã hoá: tra `rfid_tags.epc` trước. Chỉ khi không thấy, và EPC là SGTIN-96 hợp lệ, mới giải mã ra GTIN rồi so với `variants.barcode`.
- Dữ liệu thử nghiệm: script `seed:rfid` sinh EPC giả (vài chiếc cho mỗi biến thể của 50 SKU MODA) và in danh sách để dán hoặc mã hoá lên thẻ thật khi có máy ghi.

---

## 5. Dữ liệu

### 5.1 Bảng mới

```sql
create table if not exists stores (
  id     text primary key,                -- 'hcm-q1'
  name   text not null
);

create table if not exists rfid_tags (
  epc         text primary key,           -- hex, chữ hoa
  variant_id  bigint not null references variants(id) on delete cascade,
  store_id    text references stores(id),
  status      text not null default 'in_store'
              check (status in ('in_store', 'sold', 'returned', 'transfer', 'void')),
  encoded_at  timestamptz not null default now(),
  sold_at     timestamptz,
  order_id    bigint references orders(id)
);
create index if not exists rfid_tags_variant_idx on rfid_tags (variant_id, store_id, status);

create table if not exists kiosks (
  id          text primary key,           -- 'hcm-q1-floor-1'
  store_id    text not null references stores(id),
  name        text not null,
  token_hash  text not null,              -- băm của KIOSK_TOKEN
  active      boolean not null default true
);

create table if not exists kiosk_scans (
  id          bigserial primary key,
  kiosk_id    text not null references kiosks(id),
  session_id  text not null,              -- ngẫu nhiên, đổi sau mỗi lần về màn hình chờ
  epc         text,
  variant_id  bigint,
  scanned_at  timestamptz not null default now()
);
```

RLS bật trên mọi bảng, không có policy công khai, giống các bảng hiện có; chỉ máy chủ (service role) đọc ghi.

### 5.2 Quy tắc

- **Tồn kho tại cửa hàng** của một biến thể = số `rfid_tags` có `status = 'in_store'` và `store_id` của kiosk.
- **Tồn kho online** vẫn là `variants.inventory_quantity`; màn hình kiosk hiển thị hai con số riêng.
- Thẻ có `status = 'sold'` (khách mang đồ đã mua tới quét) vẫn hiển thị thông tin sản phẩm, **không bao giờ** hiển thị `sold_at`, `order_id` hay thông tin khách. Các trường này chỉ dành cho quầy dịch vụ (quy trình đổi trả, sổ tay § 2).
- `kiosk_scans` không chứa dữ liệu cá nhân; chỉ dùng để thống kê (§ 9).

---

## 6. API

### 6.1 Storefront

Mọi endpoint kiosk yêu cầu header `Authorization: Kiosk <KIOSK_TOKEN>`; máy chủ tra `kiosks.token_hash` để biết kiosk và cửa hàng. Thiếu hoặc sai token → `401`. Giới hạn tần suất theo kiosk (dùng lại `lib/rate-limit.ts`).

| Endpoint | Request | Response (200) |
| --- | --- | --- |
| `POST /api/kiosk/scan` | `{ session_id, epcs: [{ epc, rssi? }] }` (tối đa 20) | `{ items: [{ epc, status, product: AssistantCard, variant: { id, sku, size, colour }, stock_here: [{ size, colour, count }], stock_online: boolean, related: AssistantCard[] }], unknown: string[] }` |
| `GET /api/kiosk/product/<handle>` | — | Như một phần tử `items` nhưng không có `epc`; dùng khi khách chọn màu/size khác trên màn hình |
| `POST /api/kiosk/staff` | `{ session_id, sku?, reason: 'size' \| 'fitting_room' \| 'question' \| 'other', note? }` | `{ ok: true, reply }`. Ghi vào `contact_messages` (loại `kiosk`) để không phải dựng hệ thống mới; giai đoạn sau đẩy thông báo realtime tới máy nhân viên |

`AssistantCard` là kiểu thẻ sản phẩm sẵn có của trợ lý (`toCard` trong `lib/assistant.ts`), nên màn hình kiosk và khung chat hiển thị sản phẩm giống nhau.

### 6.2 Trợ lý: thêm ngữ cảnh sản phẩm đã quét

`POST /api/assistant` nhận thêm trường không bắt buộc:

```json
{ "message": "Áo này mặc với quần gì?",
  "history": [],
  "scanned": [{ "sku": "SP00140-M", "handle": "linen-blazer" }],
  "channel": "kiosk" }
```

- Máy chủ chỉ chấp nhận `scanned` khi request có token kiosk hợp lệ (website không gửi trường này).
- `scanned` giải quyết các đại từ "cái này", "áo này", "món thứ hai"; khi gọi AI backend, câu hỏi được viết lại kèm tên sản phẩm (cùng cách v2 viết lại câu hỏi tiếp nối) và gửi `product_ids` trong ngữ cảnh.
- `channel: 'kiosk'` cho phép trợ lý trả lời theo bối cảnh cửa hàng: "còn 2 chiếc size M tại cửa hàng", "phòng thử ở cuối dãy B", gợi ý *Gọi nhân viên* thay vì *Thêm vào giỏ*.
- Câu hỏi chính sách (đổi trả, bảo hành, "tôi cắt thẻ RFID rồi có đổi được không?") đi tới knowledge RAG `POST /api/v1/search/knowledge` khi có AI backend; nếu không có thì trợ lý dựng sẵn trả lời từ cài đặt cửa hàng như hiện nay.

### 6.3 Cầu nối RFID (localhost)

| Kênh | Nội dung |
| --- | --- |
| `ws://127.0.0.1:8765` → trang | `{ type: 'tags', tags: [...] }` (§ 4.2), `{ type: 'status', reader: 'connected' \| 'disconnected', model, power_dbm }` |
| Trang → cầu nối | `{ type: 'start' }`, `{ type: 'stop' }` (dừng đọc khi ở màn hình cài đặt) |

Cầu nối **không** có lệnh ghi, khoá hay kill thẻ. Mật khẩu truy cập của reader được đặt để kiosk không thể ghi.

---

## 7. Màn hình

### 7.1 Các trạng thái

| Trạng thái | Nội dung | Chuyển sang |
| --- | --- | --- |
| **Chờ** | Hình động chỉ vào khay: "Đặt sản phẩm lên khay để xem thông tin". Nút *Hỏi trợ lý* (chat không cần quét), *Gọi nhân viên*, VI/EN | Quét được thẻ → *Sản phẩm*; chạm *Hỏi trợ lý* → *Trò chuyện* |
| **Đang đọc** | Vòng xoay nhỏ trên khay ảo (chỉ khi > 300 ms) | Kết quả → *Sản phẩm*; không nhận ra → *Không nhận ra* |
| **Sản phẩm** | Một sản phẩm (§ 7.2), hoặc 2–4 sản phẩm dạng thẻ để chọn / so sánh | Quét món khác → cập nhật; hết thời gian chờ → *Chờ* |
| **Không nhận ra** | "Chưa nhận ra sản phẩm này. Thử đặt lại tem mác sát khay, hoặc gọi nhân viên." | Quét lại / gọi nhân viên |
| **Mất kết nối** | Reader ngắt: "Đầu đọc đang tạm dừng — bạn vẫn có thể hỏi trợ lý". Mất mạng: chỉ hiển thị màn hình chờ kèm thông báo | Kết nối lại → trạng thái trước |

**Hết thời gian chờ:** sau 90 giây không chạm và không có thẻ trên khay, hiện hộp "Bạn còn ở đây không?" trong 10 giây, rồi xoá cuộc trò chuyện, xoá `sessionStorage`, tạo `session_id` mới và về màn hình *Chờ*.

### 7.2 Màn hình sản phẩm

```
Màn ngang ≥ 1280 px (kiosk)
┌───────────────────────────────────────────┬─────────────────────────────┐
│ [ảnh lớn, vuốt để xem ảnh khác]           │  Trợ lý MODA       [VI|EN]  │
│                                           │ ─────────────────────────── │
│ Áo blazer linen                           │  Bạn đang xem: Áo blazer    │
│ 1.290.000₫  (giá gốc 1.590.000₫)          │  linen · Be · M             │
│ Màu:  ● Be  ○ Đen  ○ Xanh rêu             │                             │
│ Size tại cửa hàng:                        │  [Áo này phối với gì?]      │
│   S ✓ 3   M ✓ 1   L ✕   XL ✓ 2           │  [Tôi mặc size nào?]        │
│   (Online: còn hàng)                      │  [Có màu khác không?]       │
│ Chất liệu · Cách giặt   (mở rộng)         │  [Chính sách đổi trả]       │
│                                           │                             │
│ PHỐI CÙNG  [thẻ] [thẻ] [thẻ]              │                             │
│                                           │                             │
│ [📏 Tìm size] [🙋 Gọi nhân viên] [▣ QR]  │ [🎤] [Hỏi trợ lý…]     [➤] │
└───────────────────────────────────────────┴─────────────────────────────┘
          ~ 60 %                                      ~ 40 %

Tablet dọc (< 900 px): sản phẩm ở trên; trợ lý là một tấm kéo lên từ đáy
(thu gọn chỉ còn ô nhập + chip gợi ý).
```

- **Size tại cửa hàng** lấy từ `stock_here`; "Chỉ còn 1" khi đếm = 1. Chạm vào size/màu đang hết: "Size L đã hết tại cửa hàng. Đặt online, hoặc nhờ nhân viên kiểm tra kho" (sổ tay FAQ 11: chuyển từ kho 2–3 ngày).
- **Phối cùng**: từ recommendation của backend nếu có, nếu không thì cùng bộ sưu tập.
- **Mã QR** mở `/products/<handle>?variant=<id>&utm_source=kiosk` trên điện thoại khách. Không có "Thêm vào giỏ" trên kiosk vì không thanh toán tại đây.
- **Tìm size** mở công cụ *Tìm size* sẵn có trong khung chat, gắn với sản phẩm đang xem.
- **Gọi nhân viên** hỏi nhanh lý do (4 nút), gửi `POST /api/kiosk/staff`, hiện "Nhân viên sẽ tới trong giây lát".

### 7.3 Trợ lý nhúng

- Dùng lại `ContactBubble` ở chế độ trang (`embedded`), thêm `data-kiosk` để `assistant.js`:
  - không dùng `localStorage` (hồ sơ phong cách tắt trên kiosk), không nhớ bố cục;
  - gửi `scanned` và `channel` trong mỗi tin nhắn;
  - ẩn *Tìm bằng ảnh* và *Tông màu* bằng camera (không chụp khách trên thiết bị dùng chung);
  - ẩn *Tra cứu đơn hàng* (cần email/số đơn, không nên nhập trên máy công cộng) và đề nghị dùng QR mở trên điện thoại.
- Khi quét món mới, khung chat chèn một dòng ghi chú hệ thống "Đang xem: …" thay vì xoá lịch sử, để khách có thể hỏi "so với cái lúc nãy thì sao?".
- Chip gợi ý thay đổi theo sản phẩm: có size hết → "Còn size L ở đâu?"; đang giảm giá → "Giảm giá tới khi nào?".

### 7.4 Cảm ứng và tiếp cận

- Vùng chạm tối thiểu 48 × 48 px, khoảng cách giữa nút ≥ 8 px; chữ thân ≥ 18 px trên màn kiosk.
- Bàn phím ảo phải gõ được tiếng Việt: tablet dùng bàn phím hệ điều hành; PC kiosk cần bàn phím ảo hỗ trợ Telex/VNI (hoặc dùng Android/ChromeOS). Nhập bằng giọng nói (🎤) là tuỳ chọn ở giai đoạn sau.
- Không dùng thao tác cần hai ngón hoặc giữ lâu cho chức năng chính; mọi chức năng đều có nút.
- Tương phản đạt WCAG AA; vùng thao tác chính nằm trong nửa dưới màn hình đứng để người thấp và người ngồi xe lăn với tới.
- Trình duyệt chạy chế độ kiosk (Chrome `--kiosk`, Android "screen pinning"/ứng dụng quản lý thiết bị), chặn thanh địa chỉ, chuột phải, tải tệp.

---

## 8. Bảo mật và quyền riêng tư

| Rủi ro | Biện pháp |
| --- | --- |
| Ai đó gọi API kiosk từ ngoài | Token theo từng kiosk, lưu dạng băm; có thể thu hồi (`active = false`); giới hạn tần suất |
| Khách sau thấy cuộc trò chuyện của khách trước | Xoá phiên khi hết thời gian chờ; không `localStorage`; không đăng nhập trên kiosk |
| Lộ lịch sử mua hàng qua thẻ đã bán | API kiosk không bao giờ trả `sold_at`, `order_id`, thông tin khách |
| Thẻ RFID theo dõi khách sau khi rời cửa hàng | EPC chỉ là mã sản phẩm + serial, không gắn với khách trên kiosk; sổ tay đã hướng dẫn khách có thể cắt thẻ khi chắc chắn giữ sản phẩm |
| Kiosk ghi đè / phá thẻ | Cầu nối không có lệnh ghi; mật khẩu truy cập reader; reader HID chỉ đọc |
| Ảnh khuôn mặt trên thiết bị công cộng | Tắt các công cụ dùng camera trên kiosk |

---

## 9. Đánh giá

| Chỉ số | Cách đo | Mục tiêu khởi điểm |
| --- | --- | --- |
| Độ chính xác đọc | Trong buổi thử: số lần màn hình hiện đúng món đặt lên / tổng số lần đặt (đặt trong khay, có hàng treo cách 0,5–1 m) | ≥ 98 %, không có lần đọc nhầm hàng xung quanh |
| Thời gian hiển thị | Từ lúc thẻ ổn định tới lúc màn hình vẽ xong (log trong `kiosk.js`) | p95 < 1 s |
| Mức sử dụng | Số phiên, số lần quét, số tin nhắn chat mỗi phiên (`kiosk_scans` + log trợ lý) | — |
| Tỷ lệ tự phục vụ | Phiên có chat nhưng không *Gọi nhân viên* | — |
| Chuyển đổi | Số lượt quét QR (`utm_source=kiosk`) và đơn online từ đó | — |
| Dễ dùng | Bảng SUS sau khi 5–10 người thử làm 3 nhiệm vụ: tìm size còn hàng, hỏi phối đồ, hỏi chính sách đổi trả | SUS ≥ 70 |
| Chất lượng trả lời | Bộ 30 câu hỏi có ngữ cảnh sản phẩm ("áo này giặt máy được không?") bổ sung vào bộ đánh giá RAG hiện có | Đúng ≥ 85 % |

---

## 10. Kế hoạch triển khai

| Giai đoạn | Phạm vi | Cần phần cứng? |
| --- | --- | --- |
| R0 | Bảng `stores`, `rfid_tags`, `kiosks`, `kiosk_scans`; script `seed:rfid`; `POST /api/kiosk/scan`, `GET /api/kiosk/product/<handle>`; trang `/kiosk` với chế độ giả lập | Không |
| R1 | Màn hình sản phẩm đầy đủ (§ 7.2), các trạng thái và hết thời gian chờ; VI/EN | Không |
| R2 | Trợ lý nhúng với `scanned` + `channel`; chip theo sản phẩm; câu hỏi chính sách qua knowledge RAG; *Gọi nhân viên* | Không |
| R3 | Reader USB chế độ HID; hiệu chỉnh khay, công suất, ngưỡng; đo độ chính xác đọc | Reader để bàn + thẻ |
| R4 | Cầu nối RFID (WebSocket, RSSI); cấu hình tablet + reader Bluetooth | Reader có SDK |
| R5 | Buổi thử với người dùng, đo các chỉ số § 9, chỉnh sửa | Bộ kiosk hoàn chỉnh |

R0–R2 làm được ngay trên máy phát triển, nên không bị chặn bởi việc mua phần cứng.

**Trạng thái (23/10/2026):** giao diện R1–R2 đã chạy được trong storefront tại `/kiosk`, tối ưu cho iPad Air 11" (xem `apps/storefront/README.md`, mục *In-store kiosk*). Phần R0 dùng tạm bộ thẻ demo sinh từ catalogue (`lib/kiosk.ts`) thay cho bảng `rfid_tags`. Chế độ `hid` đã có sẵn, nên R3 chỉ cần ghép một reader ở chế độ bàn phím. Mã token kiosk (`KIOSK_TOKEN`) là tuỳ chọn.

**Cập nhật (06/11/2026), chuẩn bị R3 với phần cứng Nextwaves:**

- Trang `/kiosk/reader` (Chrome trên máy tính) kết nối máy để bàn trường gần qua USB (đọc và **ghi** thẻ) và máy cầm tay NHR-10 qua Bluetooth. Trang dùng để hiệu chỉnh, gán thẻ hoặc ghi mã mới, rồi chuyển tiếp lượt đọc tới kiosk trên iPad (`/kiosk?relay=…`, SSE).
- Bảng `rfid_tags` (hoặc `.data/rfid-tags.json`) thay cho thẻ demo khi đã gán thẻ.
- Không dùng phần mềm Sense Inventory của nhà cung cấp.
- Hướng dẫn chạy thử: [rfid_reader_setup.vi.md](rfid_reader_setup.vi.md).

---

## 11. Hướng mở rộng sau này

- **Gương / màn hình phòng thử:** reader trong phòng thử nhận ra món khách mang vào; khách bấm "Lấy size khác" để nhân viên mang tới.
- **Ứng dụng kiểm kho cho nhân viên:** reader cầm tay quét cả kệ, cập nhật `rfid_tags.status` và `store_id`.
- **Tự thanh toán:** quét cả giỏ, thanh toán (VNPay-QR), chuyển thẻ sang `sold` và tắt EAS.
- **Gợi ý theo hành vi tại cửa hàng:** món hay được quét cùng nhau → gợi ý phối đồ (dữ liệu từ `kiosk_scans`).

---

## 12. Câu hỏi cần nhóm chốt

1. Ngân sách và mẫu reader cụ thể (cấu hình A hay B cho buổi demo)?
2. Mã hoá thẻ: SGTIN-96 với mã GS1 thật, hay EPC tự quy ước cho đồ án?
3. Kiosk đặt ở đâu: giữa sàn, gần phòng thử hay cả hai? (ảnh hưởng tới nút *Gọi nhân viên* và câu trả lời của trợ lý)
4. Có hiển thị tồn kho ở cửa hàng khác không (cần `store_id` cho mọi thẻ)?
5. Câu hỏi chính sách trên kiosk: luôn dùng knowledge RAG, hay giữ trợ lý dựng sẵn như website?
6. Kiosk dùng chung storefront (route `/kiosk`) hay tách thành ứng dụng riêng trong `apps/`? Tài liệu này giả định dùng chung để tận dụng trợ lý và catalogue.
