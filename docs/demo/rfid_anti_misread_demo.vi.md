# Kịch bản demo: kiosk RFID chống quẹt nhầm

Mục đích: cho hội đồng thấy kiosk chỉ phản ứng với món khách **đặt lên khay**, không phản ứng với món ai đó vô tình quẹt ngang qua hay hàng treo gần kiosk. Đây là phần mở rộng của use case *Scan RFID Tag* trong sơ đồ use case tổng quát (UC-02 trong báo cáo).

Đặc tả kỹ thuật: [rfid_self_scan_kiosk.vi.md](../architecture/rfid_self_scan_kiosk.vi.md) § 4.3.

---

## 1. Use case

| | |
| --- | --- |
| **Use case** | UC-03: Chỉ nhận món được đặt lên khay (chống quẹt nhầm) |
| **Tác nhân** | Khách đang dùng kiosk; người đi ngang qua kiosk |
| **Bối cảnh** | Kiosk đặt giữa sàn, cạnh giá treo đồ. Một khách đang xem chiếc áo khoác trên khay và hỏi trợ lý thì một người khác cầm chiếc quần đi ngang, vô tình quẹt qua khay. |
| **Mục tiêu** | Màn hình chỉ đổi khi khách thật sự đặt món đồ xuống khay. Người đi ngang và hàng treo gần không làm gián đoạn khách đang dùng. |
| **Điều kiện trước** | Kiosk đang hiển thị chiếc áo khoác khách đã đặt lên khay. Trên giá cách kiosk khoảng 1 m có hàng đang treo. |
| **Kích hoạt** | Một món đồ khác lọt vào vùng đọc của kiosk mà không được đặt xuống khay. |
| **Luồng chính** | 1. Khách đặt áo khoác lên khay; khoảng một giây sau, màn hình hiện áo khoác.<br>2. Khách hỏi trợ lý "áo này phối với gì?" và đang đọc câu trả lời.<br>3. Người khác cầm chiếc quần đi ngang; chiếc quần lướt qua khay trong chưa tới nửa giây.<br>4. Kiosk nhận ra chiếc quần chỉ lướt qua nên bỏ qua: màn hình vẫn là áo khoác, cuộc trò chuyện không bị ngắt.<br>5. Hàng trên giá gần đó cũng không hiện lên màn hình, vì kiosk nhận ra chúng ở xa khay. |
| **Luồng thay thế** | 3a. Khách nhấc áo khoác lên xem rồi đặt lại ngay: màn hình giữ nguyên, không nhấp nháy.<br>3b. Khách muốn so sánh nên đặt chiếc quần xuống khay: khoảng một giây sau, màn hình chuyển sang chiếc quần; áo khoác vẫn có trong danh sách trên khay và cuộc trò chuyện được giữ. |
| **Ngoại lệ** | • Khách đặt món đồ rồi nhấc lên ngay: kiosk coi như quẹt nhầm và không hiện gì; khách đặt lại và để yên một chút.<br>• Khách lấy món đồ khỏi khay: khoảng 1,5 giây sau, món đó biến khỏi màn hình. Còn món khác trên khay thì màn hình chuyển sang món đó; khay trống thì kiosk về màn hình chờ (cuộc trò chuyện vẫn giữ tới khi hết phiên). |
| **Kết quả** | Màn hình chỉ thay đổi theo món khách chủ động đặt lên khay; khách không bị gián đoạn bởi người đi ngang hay hàng xung quanh. |

---

## 2. Kịch bản demo (khoảng 3 phút, không cần đầu đọc)

**Chuẩn bị**

1. Trong `apps/storefront`: `npm run dev`, mở `http://localhost:3000/kiosk` ở màn hình ngang (laptop hoặc iPad).
2. Bấm **Giả lập quét** → bật **Nhật ký đầu đọc**. Bảng "Đầu đọc thấy gì" hiện ở góc trái dưới và ở đó suốt buổi demo.
3. Chọn trước ba món bất kỳ trong danh sách: **A** (món khách đang xem), **B** (món bị quẹt nhầm), **C** (món treo gần kiosk).

Ở mỗi bước, chọn cách đưa sản phẩm tới đầu đọc ở hàng nút trên cùng của bảng giả lập (*Đặt lên khay* / *Quẹt ngang qua* / *Treo gần kiosk*), rồi chạm vào một size.

| Bước | Người demo làm | Hội đồng thấy trên màn hình | Nhật ký đầu đọc |
| --- | --- | --- | --- |
| 1 | *Đặt lên khay* → chạm size của **A** | Khoảng 1 giây sau hiện A | **Đã nhận** · A · nằm yên trên khay 0,6 giây |
| 2 | Hỏi trợ lý: "Món này phối với gì?" | Trợ lý trả lời về A | — |
| 3 | *Quẹt ngang qua* → chạm **B** | Vẫn là A; cuộc trò chuyện không bị ngắt | **Bỏ qua** · B · chỉ lướt qua khay 0,3 giây |
| 4 | *Treo gần kiosk* → chạm **C** | Vẫn là A | **Bỏ qua** · C · tín hiệu yếu (khoảng −70 dBm): hàng ở xa khay |
| 5 | *Đặt lên khay* → chạm **A** (nhấc lên), rồi chạm **A** lần nữa trong vòng 1 giây (đặt lại) | Không nhấp nháy, vẫn là A | Không có dòng "Đã lấy ra" |
| 6 | Vẫn *Đặt lên khay* → chạm **B** | Chuyển sang B; dải "Trên khay: 2 sản phẩm"; khung chat thêm dòng "Đang xem: B" | **Đã nhận** · B |
| 7 | Chạm **A** (lấy ra) | Vẫn là B; dải "Trên khay" biến mất vì chỉ còn B | Sau khoảng 1,5 giây: **Đã lấy ra** · A |
| 8 | Chạm **B** (lấy ra), đóng bảng giả lập | Khay trống: khoảng 1,5 giây sau về màn hình chờ | **Đã lấy ra** · B |

**Câu chốt khi trình bày:** bước 3 và 4 là hai kiểu đọc nhầm hay gặp ở cửa hàng. Kiosk bỏ qua cả hai, nhưng vẫn nhận ngay món được đặt thật ở bước 6.

Muốn làm lại từ đầu: bấm **Về đầu** (xoá màn hình, cuộc trò chuyện và nhật ký).

---

## 3. Quy tắc lọc (để trả lời câu hỏi của hội đồng)

| Quy tắc | Giá trị | Chống được |
| --- | --- | --- |
| Lớp vật lý | Khay lót kim loại, công suất phát thấp | Phần lớn hàng ở xa không được đọc ngay từ đầu |
| Cường độ tín hiệu | Mạnh hơn −55 dBm (hiệu chỉnh tại chỗ) | Hàng treo trên giá gần kiosk |
| Nằm yên trên khay | Đọc liên tục ≥ 0,5 giây, ít nhất 3 lần, không ngắt quãng quá 0,6 giây | Món quẹt ngang qua khay |
| Lấy ra | Không đọc được trong 1,5 giây (đọc theo từng đợt thì 2,5 đợt) | Màn hình nhấp nháy khi khách nhấc lên đặt lại |

- **Vì sao cần điều kiện "nằm yên"?** Quy tắc trước đây (2 lần đọc trong 500 ms) không chặn được quẹt nhầm: một món quẹt sát khay trong 0,3 giây vẫn bị đọc vài lần với tín hiệu mạnh, nên vẫn qua được quy tắc đó. Chỉ có thời gian mới phân biệt được "đặt xuống" với "lướt qua".
- **Có làm kiosk chậm đi không?** Thêm khoảng nửa giây. Trên bộ giả lập, từ lúc đặt tới lúc hiện sản phẩm mất khoảng 0,8 giây, vẫn dưới mục tiêu 1 giây (đặc tả § 9).
- Các ngưỡng nằm ở đầu tệp `apps/storefront/public/kiosk.js`, để chỉnh khi lắp đặt.

---

## 4. Demo với đầu đọc thật

- **Đầu đọc gửi kèm cường độ tín hiệu, qua cầu nối cục bộ:** mở `/kiosk?bridge=1&log=1`. Cùng bộ lọc và cùng bảng nhật ký như bộ giả lập. Nên đo lại ngưỡng −55 dBm ngay tại phòng demo.
- **Đầu đọc chế độ bàn phím (HID):** loại này không báo cường độ tín hiệu và không báo lúc món đồ được lấy ra, nên bộ lọc trên không áp dụng; chống quẹt nhầm chỉ dựa vào khay che chắn và công suất thấp. Với loại đầu đọc này, phần chống quẹt nhầm nên demo bằng bộ giả lập.
