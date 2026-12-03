# Kết nối đầu đọc RFID thật — hướng dẫn chạy thử

Áp dụng cho hai thiết bị Nextwaves:

- **Máy để bàn trường gần** (RD-W-CFN2-302501): làm khay của kiosk và để ghi thẻ.
- **Máy cầm tay NHR-10**: dùng để đọc.

Phần mềm hoàn toàn của đồ án, **không dùng web hay app Sense Inventory**. Đặc tả tổng thể: [rfid_self_scan_kiosk.vi.md](rfid_self_scan_kiosk.vi.md).

```
Thẻ UHF ─► Máy để bàn ──USB-C──┐
                                ├─► MacBook · Chrome · /kiosk/reader ──► máy chủ (npm run dev) ──► iPad · Safari · /kiosk?relay=default
Thẻ UHF ─► Máy cầm tay ─Bluetooth┘       (kết nối, hiệu chỉnh, gán / ghi thẻ)      (lưu thẻ, chuyển tiếp)      (màn hình khách)
```

Safari trên iPad không kết nối được USB hay Bluetooth từ trang web. Vì vậy **MacBook giữ đầu đọc**, còn iPad chỉ hiển thị, nhận dữ liệu từ MacBook qua Wi-Fi.

## 1. Hai máy làm gì

| | Máy để bàn (USB) | Máy cầm tay (Bluetooth) |
| --- | --- | --- |
| Đọc | Gần, tối đa ~50 cm, chỉ thẻ đặt trên mặt máy | Xa tới 6 m, cả kệ hàng |
| **Ghi thẻ** | **Có** (nút “Ghi mã mới vào thẻ & gán”) | Không: giao thức công khai chưa có lệnh ghi |
| Dùng cho | Khay kiosk, trạm ghi thẻ | Kiểm kê, demo đọc nhiều thẻ |
| Trình duyệt | Chrome / Edge trên máy tính (Web Serial) | Chrome / Edge trên máy tính (Web Bluetooth) |

Trên một trang `/kiosk/reader` chỉ kết nối **một** máy mỗi lúc. Muốn dùng máy khác thì bấm *Ngắt kết nối* trước.

## 2. Tối nay, khi chưa có máy (khoảng 15 phút)

1. Trên MacBook, trong thư mục `apps/storefront`:
   ```bash
   npm install          # không có thư viện mới, chỉ để chắc chắn
   npm run test:rfid    # phải thấy: ✓ 81 RFID checks passed
   npm run dev
   ```
2. Mở **Google Chrome** vào `http://localhost:3000/kiosk/reader`. Phải dùng `localhost`, không dùng địa chỉ IP, vì trình duyệt chỉ cho phép USB và Bluetooth trên `localhost` hoặc `https`.
3. Bấm **Dùng đầu đọc giả lập**, rồi *+ Thẻ mới trên khay* và *+ Thẻ ở xa (nhiễu)*. Bảng “Thẻ đang đọc được” sẽ có 2 dòng, dòng thẻ ở xa bị mờ.
4. Thử ghi thẻ:
   - Tìm `SP00119`, chọn sản phẩm, chọn size M.
   - Ô xanh báo “Sẵn sàng ghi thẻ…”.
   - Bấm **Ghi mã mới vào thẻ & gán**. Thông báo phải là “Đã ghi và gán 4D4F4441…”.
5. Thử iPad:
   - iPad và MacBook **cùng một Wi-Fi**.
   - Trên iPad, mở Camera quét mã QR ở ô *Gửi sang màn hình kiosk* (hoặc gõ địa chỉ `http://192.168.x.x:3000/kiosk?relay=default` hiện dưới mã QR).
   - Góc trên iPad phải hiện **“Đầu đọc sẵn sàng · NHR-10 (giả lập)”**, và sản phẩm vừa ghi hiện trên màn hình.
6. Dọn thẻ thử: trong “Thẻ đã gán”, tick thẻ đó, bấm **Bỏ gán**.

Nếu iPad không mở được trang: xem mục 8, dòng “iPad không vào được”.

## 3. Ngày mai: máy để bàn (USB)

**Trước khi cắm:**

- Đóng **mọi** chương trình khác có thể đang mở đầu đọc: tab web Sense Inventory, phần mềm demo của Nextwaves. Mỗi cổng USB chỉ một chương trình giữ được.
- Dùng **đúng adapter 12 V** đi kèm máy (giắc 5.5 × 2.1 mm). Không đặt máy trực tiếp trên bàn kim loại lớn.

**Kết nối:**

1. Cắm nguồn 12 V. Cắm cáp USB-C **thẳng vào MacBook**, tránh hub nếu được.
2. Kiểm tra macOS đã nhận cổng. Trong Terminal:
   ```bash
   ls /dev/cu.*
   ```
   Phải có một dòng mới so với lúc chưa cắm, ví dụ `cu.usbserial-…`, `cu.SLAB_USBtoUART`, `cu.wchusbserial…`.
   - Không có dòng mới thì cần driver USB-serial. Driver chính thức nằm trong kho SDK của Nextwaves: `driver/Mac OSX VCP Driver.zip` (CP210x của Silicon Labs) tại https://github.com/Nextwaves-Industries/nextwaves-sdk/tree/main/driver.
   - Sau khi cài, vào **System Settings → Privacy & Security** bấm *Allow* cho phần mở rộng, rồi rút ra cắm lại cáp.
   - Có thể xem tên chip bằng `system_profiler SPUSBDataType`.
3. Trong `/kiosk/reader`, bấm **Kết nối máy để bàn (USB)** và chọn cổng của đầu đọc (thường tên “CP210x…”, “USB Serial”, “usbserial”).
4. Nhật ký phải hiện **“Đầu đọc trả lời (CRC 0x…)”** và dòng thông tin đầu đọc (số serial, số ăng-ten). Trạng thái chuyển sang *Đang đọc thẻ*.

**Hiệu chỉnh** (mục 6), rồi **kiểm tra thẻ trắng**:

- Đặt khoảng 5 thẻ trắng lên mặt máy. **Phải thấy 5 dòng.**
- Chỉ thấy 1 dòng nghĩa là các thẻ trùng mã nhà máy. Khi đó **bắt buộc ghi mã mới** cho từng thẻ (bên dưới).

**Ghi thẻ, mỗi lần một thẻ:**

1. Chọn sản phẩm và size ở khung *Gán thẻ với sản phẩm*, trạng thái *Đang bán tại cửa hàng*.
2. Đặt **đúng 1 thẻ** lên mặt máy, các thẻ khác để xa hơn 1 m. Ô xanh báo “Sẵn sàng ghi thẻ …”.
3. Bấm **Ghi mã mới vào thẻ & gán** và giữ yên thẻ khoảng 2 giây. Phần mềm sẽ:
   - lấy mã mới `4D4F4441 · id size · số thứ tự`,
   - ghi vào thẻ,
   - đọc lại để xác nhận,
   - lưu vào hệ thống của đồ án.
4. Dán nhãn giấy (tên, size) lên thẻ vừa ghi cho dễ phân biệt, rồi lấy thẻ ra và làm thẻ tiếp theo.

Nếu báo lỗi: đọc dòng lỗi trong nhật ký (mục 8).

**Gán mà không ghi** (thẻ đã có mã riêng): tick các thẻ trong bảng (hoặc bấm *Chọn các thẻ chưa gán*), chọn sản phẩm và size, rồi bấm **Gán N thẻ**.

## 4. Ngày mai: máy cầm tay (Bluetooth)

1. **Ngắt máy cầm tay khỏi app Sense Inventory** trên điện thoại (thoát app hoặc tắt Bluetooth điện thoại). Mỗi lúc chỉ một thiết bị điều khiển được máy.
2. macOS: **System Settings → Privacy & Security → Bluetooth**, bật cho **Google Chrome**. **Không** ghép nối (pair) máy trong cài đặt Bluetooth của macOS, vì tài liệu Nextwaves ghi việc ghép nối thất bại với máy này. Chrome tự kết nối.
3. Bật máy cầm tay, rồi bấm **Kết nối máy cầm tay (Bluetooth)** và chọn thiết bị tên **NHR-…** hoặc **Nextwaves**.
4. Để *Đọc liên tục* bật thì không cần bóp cò.
5. Máy **tự ngắt Bluetooth khoảng 44 giây một lần** và tự nối lại sau 1–3 giây. Đây là hành vi của firmware, không phải lỗi; kiosk giữ nguyên sản phẩm trong lúc đó.
6. Muốn dùng máy cầm tay làm khay: hạ công suất xuống 5–10 dBm và đặt máy cố định hướng vào khay. Máy để bàn vẫn hợp làm khay hơn.

## 5. Màn hình kiosk

- **iPad**: Safari, quét mã QR trên `/kiosk/reader`.
  - *Chia sẻ → Thêm vào MH chính* để chạy toàn màn hình.
  - Khoá iPad vào ứng dụng bằng *Truy cập được hướng dẫn* (Guided Access, trong Cài đặt → Trợ năng).
- **Ngay trên MacBook**: bấm *Mở kiosk ↗* (mở `/kiosk?relay=default` ở tab mới). Giữ tab `/kiosk/reader` mở, vì tab đó đang giữ đầu đọc. Tab đó để ở nền vẫn chuyển tiếp đủ nhanh (nó đếm giờ bằng `public/kiosk-tick-worker.js`, không bị Chrome làm chậm như tab ẩn).
- Góc trên kiosk cho biết tình trạng:

  | Dòng hiện | Nghĩa |
  | --- | --- |
  | *Đầu đọc sẵn sàng · tên máy* | Bình thường |
  | *Chờ máy tính có đầu đọc* | Tab `/kiosk/reader` chưa mở, hoặc đang tắt *Chuyển tiếp* |
  | *Đang kết nối lại…* | Mạng hoặc đầu đọc vừa chập chờn |
- Nhiều kiosk dùng chung một MacBook: đặt *Kênh* khác nhau (ví dụ `quay-1`), và mở `/kiosk?relay=quay-1` tương ứng.

## 6. Hiệu chỉnh khay (5 phút, làm ngay sau khi kết nối)

1. Đặt 1 thẻ đã gán **trên khay**, và 1 thẻ khác cách khoảng **0,5–1 m** (giống hàng treo gần kiosk).
2. Kéo **Công suất phát** từ thấp lên: bắt đầu khoảng 10 dBm với máy để bàn, 8 dBm với máy cầm tay. Dừng khi thẻ trên khay đọc ổn định, cột *Lượt đọc* tăng đều.
3. Kéo **Ngưỡng tín hiệu tối thiểu** tới khi thanh tín hiệu của thẻ trên khay **xanh**, còn thẻ ở xa **xám** (vạch cam là vị trí ngưỡng).
4. Hai giá trị này được lưu lại và gửi sang kiosk; kiosk bỏ qua mọi thẻ yếu hơn ngưỡng.
5. Kiểm tra lại: nhấc thẻ khỏi khay thì sau khoảng 2 giây dòng đó mờ đi; đặt lại thì kiosk hiện sản phẩm trong khoảng 1 giây.

## 7. Máy Windows của công ty

- Chrome hoặc Edge trên Windows có Web Serial và Web Bluetooth, **nhưng** công ty có thể chặn bằng chính sách. Xem tại `edge://policy` hoặc `chrome://policy`, và Bluetooth có thể bị IT tắt.
- Driver USB của máy để bàn cần quyền quản trị. Thường Windows tự cài qua Windows Update; **không** tự cài driver nếu không được IT cho phép.
- Không cài được Node/npm thì **dùng máy Windows làm màn hình kiosk**: mở địa chỉ `http://192.168.x.x:3000/kiosk?relay=default` (từ mã QR) bằng Edge, nhấn F11 để toàn màn hình. Không cần cài gì.
- Cách chắc chắn nhất cho ngày mai: **MacBook giữ đầu đọc và chạy máy chủ; iPad hoặc máy Windows chỉ hiển thị.**

## 8. Xử lý sự cố

| Hiện tượng | Cách xử lý |
| --- | --- |
| Nút *Kết nối…* bị mờ | Đang dùng Safari/Firefox, hoặc mở bằng địa chỉ IP. Dùng Chrome tại `http://localhost:3000/kiosk/reader`. |
| Hộp chọn cổng USB trống | macOS chưa nhận đầu đọc: kiểm tra cáp, nguồn 12 V, `ls /dev/cu.*`, driver (mục 3). |
| “Đầu đọc không trả lời” | Chưa cắm nguồn 12 V; hoặc chương trình khác đang giữ cổng (đóng tab Sense Inventory, rút ra cắm lại); hoặc chọn nhầm cổng. |
| Hộp chọn Bluetooth không thấy NHR | Máy cầm tay chưa bật, hoặc đang nối với điện thoại; Chrome chưa được quyền Bluetooth (mục 4). |
| Đọc được cả hàng ở xa | Hạ công suất, nâng ngưỡng (mục 6); kê khay xa giá treo. |
| Ghi thẻ: “Không khớp thẻ cần ghi” | Phần mềm tự thử lại không lọc nếu chỉ có 1 thẻ. Nếu vẫn lỗi: nhấc ra, đặt lại thẻ rồi ghi lại. |
| Ghi thẻ: “Không đủ công suất” / “Mất thẻ” | Đặt thẻ sát mặt máy, giữ yên; tăng công suất 2–3 dBm khi ghi. |
| Ghi thẻ: “Vùng nhớ đã bị khoá” / “Sai mật khẩu” | Thẻ đã bị khoá bởi hệ thống khác; dùng thẻ trắng khác. |
| Ghi xong nhưng “chưa đọc lại được mã mới” | Nhấc thẻ, đặt lại; nếu bảng hiện mã `4D4F4441…` thì tick thẻ đó và bấm *Gán*. |
| iPad không vào được trang | Kiểm tra cùng Wi-Fi. Khi macOS hỏi “Allow incoming connections” cho `node` thì bấm *Allow*. Wi-Fi công ty/khách thường chặn thiết bị nói chuyện với nhau: phát hotspot từ điện thoại và cho cả MacBook lẫn iPad vào đó. |
| Kiosk báo *Chờ máy tính có đầu đọc* | Tab `/kiosk/reader` phải đang mở với ô *Chuyển tiếp* được tick, và cùng *Kênh* với địa chỉ kiosk. |
| Đặt đồ lên khay mà kiosk không hiện gì, dù đầu đọc *sẵn sàng* | Tải lại tab `/kiosk/reader` (bản cũ bị Chrome làm chậm khi ở nền) rồi kết nối lại đầu đọc. Mở kiosk với `?log=1` để xem từng lần đọc được *Nhận* hay *Bỏ qua*. |
| Đồ vẫn nằm trên khay mà kiosk tự về màn hình chờ (thường khi vừa hỏi trợ lý), vài giây sau lại hiện | Tải lại tab `/kiosk/reader`. Máy chủ đôi khi bận: ~2 giây khi nạp lại danh mục sản phẩm (mỗi phút một lần), 3–13 giây khi `npm run dev` compile một route. Tab bản mới vẫn gửi tín hiệu đều đặn khi không đọc được thẻ, nên kiosk hiểu là dữ liệu đang bị chậm trên đường truyền, không phải đồ đã bị nhấc ra, và chờ tối đa 20 giây. |
| Chạy `npm run dev`: kiosk đứng ở màn hình chờ, dòng đầu đọc không đổi nữa, góc trên có dòng chữ `<nextjs-portal …>` | Lỗi do bản cũ của `components/StaticBody.tsx`: mỗi lần Next compile, nó ghi lại HTML của trang. Lấy code mới rồi tải lại cả tab kiosk lẫn tab `/kiosk/reader` (kết nối lại đầu đọc). |

Khi cần hỗ trợ: bấm **Sao chép** ở ô *Nhật ký* rồi dán lại cho người hỗ trợ.

## 9. Dữ liệu thẻ nằm ở đâu

- Mặc định: `apps/storefront/.data/rfid-tags.json` trên MacBook (không đưa lên git). Nút **Tải danh sách thẻ (CSV)** xuất ra Excel để đưa vào báo cáo.
- Muốn lưu trong cơ sở dữ liệu: chạy lại `apps/storefront/supabase/schema.sql` (đã có bảng `rfid_tags`) trong Supabase SQL Editor. Phần mềm tự dùng bảng này khi nó tồn tại. Thẻ đã gán trong file không tự chuyển sang; xuất CSV trước để giữ lại.
- Khi đã gán ít nhất 1 thẻ, “Size tại cửa hàng” trên kiosk **đếm từ thẻ thật**. Sản phẩm chưa có thẻ nào sẽ hiện hết hàng tại cửa hàng; đặt `KIOSK_STOCK=catalog` trong `.env.local` nếu muốn quay lại số tồn kho của catalogue.
- Mã EPC đồ án ghi vào thẻ: `4D4F4441` (chữ “MODA”) · id biến thể (8 hex) · số thứ tự (8 hex), 96 bit. Đây là quy ước riêng của đồ án, không phải SGTIN-96 của GS1, vì catalogue chưa có mã vạch GTIN.

## 10. Những điểm chưa thử trên máy thật

Mã được viết theo SDK chính thức của Nextwaves (giấy phép MIT), và đã kiểm thử bằng dữ liệu mẫu đi kèm SDK, đầu đọc USB giả lập và Chrome thật. **Chưa chạy với phần cứng.** Ngày mai cần để ý các điểm sau:

- Máy để bàn dùng giao thức NRN: tài liệu hướng dẫn dùng `nrn-sdk` cho máy này, nhưng không ghi thẳng tên model. Phần mềm tự dò 2 kiểu CRC mà các SDK đang dùng khác nhau.
- Lệnh ghi thẻ có bộ lọc khớp thẻ. Nếu đầu đọc không nhận bộ lọc, phần mềm tự ghi lại không lọc, khi chỉ có 1 thẻ trên mặt máy.
- Số ăng-ten và dải công suất được đọc từ máy khi kết nối (xem nhật ký).
- Dải tần: giấy hợp quy tại Việt Nam của cả hai máy là khoảng 919–922 MHz, hẹp hơn dải ghi trên trang sản phẩm. Không đổi dải tần của máy.
