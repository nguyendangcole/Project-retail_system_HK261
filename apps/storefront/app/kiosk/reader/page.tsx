import type { Metadata, Viewport } from 'next';
import { redirect } from 'next/navigation';
import './reader.css';
import { kioskEnabled } from '@/lib/kiosk';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'MODA · Đầu đọc RFID',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#FFFFFF' };

/**
 * /kiosk/reader — the shop's own control page for the Nextwaves readers, in
 * Chrome or Edge on the computer next to the tray: the near-field desktop pad
 * over USB (Web Serial, public/nrn-reader.js — reads and writes tags) and the
 * NHR handheld over Bluetooth (public/nhr-reader.js — reads):
 *
 *   connect the reader · set its power and the signal threshold · watch every
 *   tag it reads · register a tag as a product/size (lib/rfid-tags.ts) · relay
 *   the reads to kiosk screens on other devices (/kiosk?relay=…, e.g. an iPad).
 *
 * Staff only, Vietnamese only. Driven by public/kiosk-reader.js with
 * public/nhr-reader.js. Setup guide: docs/architecture/rfid_reader_setup.vi.md.
 */
export default function ReaderPage() {
  if (!kioskEnabled()) redirect('/');
  return (
    <main id="MainContent" className="rdr" data-reader-app="">
      <header className="rdr-top">
        <div className="rdr-brand">
          <strong>MODA</strong>
          <span>Đầu đọc RFID</span>
        </div>
        <span className="rdr-pill" data-rdr-pill="" data-state="off" role="status">
          <span className="rdr-pill__dot" aria-hidden="true" />
          <span data-rdr-pill-text="">Chưa kết nối</span>
        </span>
        <div className="rdr-top__actions">
          <button type="button" className="rdr-btn rdr-btn--primary" data-rdr-connect-usb="" title="Đầu đọc trường gần để bàn, cáp USB-C (Web Serial)">
            Kết nối máy để bàn (USB)
          </button>
          <button type="button" className="rdr-btn rdr-btn--primary" data-rdr-connect="" title="Đầu đọc cầm tay NHR-10 (Web Bluetooth)">
            Kết nối máy cầm tay (Bluetooth)
          </button>
          <button type="button" className="rdr-btn" data-rdr-disconnect="" hidden>
            Ngắt kết nối
          </button>
          <button type="button" className="rdr-btn rdr-btn--quiet" data-rdr-fake="">
            Dùng đầu đọc giả lập
          </button>
          <a className="rdr-btn rdr-btn--quiet" href="/kiosk?relay=default" target="_blank" rel="noopener" data-rdr-open-kiosk="">
            Mở kiosk ↗
          </a>
        </div>
      </header>

      <div className="rdr-alert" data-rdr-alert="" hidden />

      <div className="rdr-grid">
        <aside className="rdr-side">
          <section className="rdr-card">
            <h2>Đầu đọc</h2>
            <dl className="rdr-facts">
              <dt>Thiết bị</dt>
              <dd data-rdr-device="">—</dd>
              <dt>Quét</dt>
              <dd data-rdr-scanstate="">—</dd>
              <dt>Lượt đọc / giây</dt>
              <dd data-rdr-rate="">0</dd>
            </dl>
            <div className="rdr-row">
              <button type="button" className="rdr-btn rdr-btn--primary" data-rdr-scan="" disabled>
                Bắt đầu đọc
              </button>
              <label className="rdr-check">
                <input type="checkbox" data-rdr-continuous="" defaultChecked />
                Đọc liên tục (không cần bóp cò)
              </label>
            </div>
            <label className="rdr-range">
              <span>
                Công suất phát <output data-rdr-power-out="">10 dBm</output>
              </span>
              <input type="range" min={0} max={30} step={1} defaultValue={10} data-rdr-power="" />
              <small>Thấp = chỉ đọc thẻ sát đầu đọc. Bắt đầu ở 8–12 dBm cho khay kiosk.</small>
            </label>
            <label className="rdr-range">
              <span>
                Ngưỡng tín hiệu tối thiểu <output data-rdr-rssi-out="">−55 dBm</output>
              </span>
              <input type="range" min={-90} max={-30} step={1} defaultValue={-55} data-rdr-rssi="" />
              <small>Kiosk bỏ qua thẻ yếu hơn mức này (hàng treo gần đó). Đặt thẻ trên khay và một thẻ ở xa, kéo tới khi chỉ thẻ trên khay còn sáng.</small>
            </label>
            <div className="rdr-fake" data-rdr-fake-panel="" hidden>
              <p>Đầu đọc giả lập — thử toàn bộ quy trình khi chưa có máy:</p>
              <div className="rdr-row rdr-row--wrap">
                <button type="button" className="rdr-btn rdr-btn--small" data-rdr-fake-add="near">
                  + Thẻ mới trên khay
                </button>
                <button type="button" className="rdr-btn rdr-btn--small" data-rdr-fake-add="far">
                  + Thẻ ở xa (nhiễu)
                </button>
                <button type="button" className="rdr-btn rdr-btn--small" data-rdr-fake-add="known">
                  + Một thẻ đã gán
                </button>
                <button type="button" className="rdr-btn rdr-btn--small rdr-btn--quiet" data-rdr-fake-clear="">
                  Lấy hết ra
                </button>
              </div>
            </div>
          </section>

          <section className="rdr-card">
            <h2>Gửi sang màn hình kiosk</h2>
            <label className="rdr-check">
              <input type="checkbox" data-rdr-relay="" defaultChecked />
              Chuyển tiếp lượt đọc tới kiosk
            </label>
            <label className="rdr-field">
              <span>Kênh</span>
              <input type="text" className="rdr-input" data-rdr-channel="" defaultValue="default" autoComplete="off" spellCheck={false} />
            </label>
            <p className="rdr-muted" data-rdr-viewers="">Chưa có màn hình kiosk nào đang nhận.</p>
            <p className="rdr-muted">Trên iPad (cùng Wi-Fi), mở Safari và quét mã hoặc gõ địa chỉ:</p>
            <div className="rdr-urls" data-rdr-urls="">
              <p className="rdr-muted">Đang lấy địa chỉ mạng…</p>
            </div>
          </section>

          <section className="rdr-card">
            <h2>Dữ liệu thẻ</h2>
            <dl className="rdr-facts">
              <dt>Lưu ở</dt>
              <dd data-rdr-storage="">—</dd>
              <dt>Thẻ đã gán</dt>
              <dd data-rdr-count="">—</dd>
              <dt>Tồn kho tại cửa hàng</dt>
              <dd data-rdr-stock="">—</dd>
            </dl>
            <button type="button" className="rdr-btn rdr-btn--small" data-rdr-export="">
              Tải danh sách thẻ (CSV)
            </button>
          </section>

          <section className="rdr-card">
            <div className="rdr-card__head">
              <h2>Nhật ký</h2>
              <button type="button" className="rdr-btn rdr-btn--small rdr-btn--quiet" data-rdr-copy-log="">
                Sao chép
              </button>
            </div>
            <pre className="rdr-log" data-rdr-log="" />
          </section>
        </aside>

        <section className="rdr-main">
          <section className="rdr-card">
            <div className="rdr-card__head">
              <h2>
                Thẻ đang đọc được <span className="rdr-badge" data-rdr-live-count="">0</span>
              </h2>
              <div className="rdr-row rdr-row--wrap">
                <label className="rdr-check">
                  <input type="checkbox" data-rdr-hide-weak="" />
                  Ẩn thẻ dưới ngưỡng
                </label>
                <button type="button" className="rdr-btn rdr-btn--small" data-rdr-select-new="">
                  Chọn các thẻ chưa gán
                </button>
                <button type="button" className="rdr-btn rdr-btn--small rdr-btn--quiet" data-rdr-clear-live="">
                  Xoá danh sách
                </button>
              </div>
            </div>
            <div className="rdr-table-wrap">
              <table className="rdr-table">
                <thead>
                  <tr>
                    <th className="rdr-col-check">
                      <input type="checkbox" data-rdr-all-live="" aria-label="Chọn tất cả" />
                    </th>
                    <th>EPC</th>
                    <th>Tín hiệu</th>
                    <th className="rdr-num">Lượt đọc</th>
                    <th>Lần cuối</th>
                    <th>Sản phẩm</th>
                  </tr>
                </thead>
                <tbody data-rdr-live="" />
              </table>
              <p className="rdr-empty" data-rdr-live-empty="">
                Chưa đọc được thẻ nào. Kết nối đầu đọc rồi đưa thẻ lại gần.
              </p>
            </div>
          </section>

          <section className="rdr-card rdr-assign">
            <div className="rdr-card__head">
              <h2>Gán thẻ với sản phẩm</h2>
              <span className="rdr-badge rdr-badge--accent" data-rdr-selected="">0 thẻ đã chọn</span>
            </div>
            <div className="rdr-assign__grid">
              <div>
                <input type="search" className="rdr-input" placeholder="Tìm sản phẩm theo tên hoặc SKU" data-rdr-search="" autoComplete="off" />
                <ul className="rdr-products" data-rdr-products="" />
              </div>
              <div className="rdr-assign__pick">
                <p className="rdr-muted" data-rdr-picked="">Chọn một sản phẩm, rồi chọn size.</p>
                <div className="rdr-sizes" data-rdr-sizes="" />
                <label className="rdr-field">
                  <span>Trạng thái</span>
                  <select className="rdr-input" data-rdr-status-select="" defaultValue="in_store">
                    <option value="in_store">Đang bán tại cửa hàng</option>
                    <option value="sold">Đã bán</option>
                    <option value="void">Vô hiệu (kiosk bỏ qua)</option>
                  </select>
                </label>
                <div className="rdr-write" data-rdr-write-box="" hidden>
                  <p>
                    <strong>Ghi thẻ trắng</strong> (máy để bàn): đặt <b>đúng 1 thẻ</b> lên mặt máy, chọn sản phẩm và size, rồi bấm ghi. Phần mềm tạo mã EPC mới
                    (<code>4D4F4441…</code>), ghi vào thẻ, đọc lại để xác nhận, rồi gán vào sản phẩm.
                  </p>
                  <p className="rdr-muted" data-rdr-write-status="">Đang chờ thẻ trên mặt máy…</p>
                  <button type="button" className="rdr-btn rdr-btn--primary" data-rdr-do-write="" disabled>
                    Ghi mã mới vào thẻ &amp; gán
                  </button>
                </div>
                <p className="rdr-hint" data-rdr-assign-hint="" hidden />
                <div className="rdr-row rdr-row--wrap">
                  <button type="button" className="rdr-btn rdr-btn--primary" data-rdr-do-assign="" disabled>
                    Gán thẻ đã chọn
                  </button>
                  <button type="button" className="rdr-btn" data-rdr-do-status="" disabled>
                    Chỉ đổi trạng thái
                  </button>
                  <button type="button" className="rdr-btn rdr-btn--danger" data-rdr-do-remove="" disabled>
                    Bỏ gán
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section className="rdr-card">
            <div className="rdr-card__head">
              <h2>
                Thẻ đã gán <span className="rdr-badge" data-rdr-reg-count="">0</span>
              </h2>
              <input type="search" className="rdr-input rdr-input--small" placeholder="Lọc theo EPC, tên, SKU" data-rdr-reg-filter="" autoComplete="off" />
            </div>
            <div className="rdr-table-wrap">
              <table className="rdr-table">
                <thead>
                  <tr>
                    <th className="rdr-col-check" />
                    <th>EPC</th>
                    <th>Sản phẩm</th>
                    <th>Trạng thái</th>
                    <th>Cập nhật</th>
                  </tr>
                </thead>
                <tbody data-rdr-registered="" />
              </table>
              <p className="rdr-empty" data-rdr-reg-empty="">
                Chưa gán thẻ nào.
              </p>
            </div>
          </section>
        </section>
      </div>

      <div className="rdr-toast" data-rdr-toast="" role="status" hidden />
      <script src="/nhr-reader.js" defer />
      <script src="/nrn-reader.js" defer />
      <script src="/kiosk-reader.js" defer />
    </main>
  );
}
