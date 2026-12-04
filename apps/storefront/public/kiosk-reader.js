/*
 * /kiosk/reader — runs the page in app/kiosk/reader/page.tsx.
 *
 *   desktop pad (public/nrn-reader.js, Web Serial), NHR handheld
 *   (public/nhr-reader.js, Web Bluetooth) or the fake reader
 *     → live tag table (EPC, RSSI, reads)            GET  /api/kiosk/tags?epcs=…
 *     → register selected tags as a product/size     POST /api/kiosk/tags
 *     → write a new EPC onto a blank tag (pad only)  POST /api/kiosk/tags { action: 'next-epc' }
 *     → relay reads to kiosk screens                 POST /api/kiosk/reader/events
 *       (an iPad opens /kiosk?relay=<channel>, see   GET  /api/kiosk/reader/info)
 *
 * Settings are remembered in localStorage (moda:rfid:*), and /kiosk on this
 * same computer reads the power and threshold from there.
 * Guide: docs/architecture/rfid_reader_setup.vi.md
 */
(function () {
  'use strict';

  var app = document.querySelector('[data-reader-app]');
  if (!app || app.dataset.initialized) return;
  app.dataset.initialized = 'true';
  var Sdk = window.NhrSdk;

  function q(sel) { return app.querySelector(sel); }
  function qa(sel) { return Array.prototype.slice.call(app.querySelectorAll(sel)); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function store(key, value) {
    try {
      if (value === undefined) return window.localStorage.getItem(key);
      window.localStorage.setItem(key, String(value));
    } catch (e) { return null; }
  }
  function fmtDbm(n) { return n == null ? 'không có RSSI' : (n < 0 ? '−' + Math.abs(n) : String(n)) + ' dBm'; }
  /* A reader that sends no RSSI (null): the threshold can't judge it, so it counts as strong. */
  function weak(rssi) { return rssi != null && rssi < rssiMin; }
  function maxRssi(a, b) { return a == null ? b : b == null ? a : Math.max(a, b); }
  function ago(ms) {
    var s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    return s < 2 ? 'vừa xong' : s < 60 ? s + ' giây trước' : Math.round(s / 60) + ' phút trước';
  }
  function shortEpc(epc) { return epc.length > 16 ? epc.slice(0, 8) + '…' + epc.slice(-8) : epc; }

  /* ------------------------------------------------------------------ */
  /* Log, toast, server                                                  */
  /* ------------------------------------------------------------------ */
  var logNode = q('[data-rdr-log]');
  var logLines = [];
  function log(msg) {
    var d = new Date();
    var line = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2) + '  ' + msg;
    logLines.push(line);
    if (logLines.length > 300) logLines.shift();
    logNode.textContent = logLines.join('\n');
    logNode.scrollTop = logNode.scrollHeight;
  }
  q('[data-rdr-copy-log]').addEventListener('click', function () {
    var text = logLines.join('\n');
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('Đã sao chép nhật ký.'); }, function () {});
  });

  var toastNode = q('[data-rdr-toast]');
  var toastTimer = null;
  function toast(text) {
    toastNode.textContent = text;
    toastNode.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastNode.hidden = true; }, 4200);
  }

  var token = (function () {
    try {
      var fromUrl = new URLSearchParams(window.location.search).get('token');
      if (fromUrl) window.localStorage.setItem('moda:kiosk:token', fromUrl);
      return window.localStorage.getItem('moda:kiosk:token') || '';
    } catch (e) { return ''; }
  })();

  function api(path, body) {
    var headers = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Kiosk ' + token;
    return fetch(path, { method: body ? 'POST' : 'GET', headers: headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new Error((data.error && data.error.message) || 'HTTP ' + res.status);
          return data;
        });
      });
  }

  /* ------------------------------------------------------------------ */
  /* What this browser can do                                            */
  /* ------------------------------------------------------------------ */
  var alertNode = q('[data-rdr-alert]');
  function alertBox(title, html) {
    alertNode.textContent = '';
    alertNode.appendChild(el('strong', null, title));
    var p = el('span');
    p.innerHTML = html; // fixed copy below, no user data
    alertNode.appendChild(p);
    alertNode.hidden = false;
  }
  var Nrn = window.NrnSdk;
  var bluetooth = !!(Sdk && Sdk.NhrReader.isSupported());
  var serial = !!(Nrn && Nrn.NrnReader.isSupported());
  if (!Sdk || !Nrn) {
    alertBox('Không tải được driver đầu đọc (public/nhr-reader.js, public/nrn-reader.js).', ' Tải lại trang.');
  } else if (!window.isSecureContext) {
    alertBox(
      'Trang này đang mở qua địa chỉ mạng nên trình duyệt chặn USB và Bluetooth.',
      ' Mở bằng <code>http://localhost:3000/kiosk/reader</code> trên chính máy đang chạy <code>npm run dev</code>. Các thiết bị khác (iPad) chỉ cần mở trang kiosk.'
    );
    bluetooth = serial = false;
  } else if (!bluetooth && !serial) {
    alertBox(
      'Trình duyệt này không kết nối được đầu đọc (Safari, Firefox).',
      ' Mở trang này bằng <b>Google Chrome</b> hoặc <b>Microsoft Edge</b> trên MacBook / máy Windows. Vẫn có thể bấm “Dùng đầu đọc giả lập” để thử.'
    );
  }

  /* ------------------------------------------------------------------ */
  /* Settings                                                            */
  /* ------------------------------------------------------------------ */
  var powerInput = q('[data-rdr-power]');
  var rssiInput = q('[data-rdr-rssi]');
  var continuousInput = q('[data-rdr-continuous]');
  var relayInput = q('[data-rdr-relay]');
  var channelInput = q('[data-rdr-channel]');
  var hideWeakInput = q('[data-rdr-hide-weak]');

  function numStored(key, min, max, fallback) {
    var n = Number(store(key));
    return store(key) != null && isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  }
  var power = numStored('moda:rfid:power', 0, 30, 10);
  var rssiMin = numStored('moda:rfid:rssi', -90, -30, -55);
  powerInput.value = String(power);
  rssiInput.value = String(rssiMin);
  if (store('moda:rfid:continuous') === '0') continuousInput.checked = false;
  if (store('moda:rfid:relay') === '0') relayInput.checked = false;
  channelInput.value = store('moda:rfid:channel') || 'default';

  function channel() {
    var v = channelInput.value.trim().toLowerCase();
    return /^[a-z0-9-]{1,40}$/.test(v) && v !== '1' ? v : 'default';
  }

  function showSettings() {
    q('[data-rdr-power-out]').textContent = power + ' dBm';
    q('[data-rdr-rssi-out]').textContent = fmtDbm(rssiMin);
    q('[data-rdr-open-kiosk]').href = '/kiosk?relay=' + encodeURIComponent(channel()) + (token ? '&token=' + encodeURIComponent(token) : '');
  }
  showSettings();

  var powerTimer = null;
  powerInput.addEventListener('input', function () {
    power = Number(powerInput.value);
    store('moda:rfid:power', power);
    showSettings();
    window.clearTimeout(powerTimer);
    powerTimer = window.setTimeout(function () {
      if (reader && reader.connected) reader.setPower(power).then(function () { log('Công suất → ' + power + ' dBm'); }, function (e) { log('Không đặt được công suất: ' + e); });
      sendStatus();
    }, 250);
  });
  rssiInput.addEventListener('input', function () {
    rssiMin = Number(rssiInput.value);
    store('moda:rfid:rssi', rssiMin);
    showSettings();
    scheduleRender();
    sendStatus();
  });
  continuousInput.addEventListener('change', function () { store('moda:rfid:continuous', continuousInput.checked ? '1' : '0'); });
  relayInput.addEventListener('change', function () {
    store('moda:rfid:relay', relayInput.checked ? '1' : '0');
    if (!relayInput.checked) postStatus('disconnected');
    else sendStatus();
  });
  channelInput.addEventListener('change', function () {
    channelInput.value = channel();
    store('moda:rfid:channel', channel());
    showSettings();
    loadInfo(true);
    sendStatus();
  });
  hideWeakInput.addEventListener('change', scheduleRender);

  /* ------------------------------------------------------------------ */
  /* The reader                                                          */
  /* ------------------------------------------------------------------ */
  var reader = null;
  var readerState = 'disconnected'; // connected | reconnecting | disconnected
  var connectBtn = q('[data-rdr-connect]');
  var usbBtn = q('[data-rdr-connect-usb]');
  var writeBox = q('[data-rdr-write-box]');
  var disconnectBtn = q('[data-rdr-disconnect]');
  var fakeBtn = q('[data-rdr-fake]');
  var scanBtn = q('[data-rdr-scan]');
  var fakePanel = q('[data-rdr-fake-panel]');
  var pill = q('[data-rdr-pill]');
  var pillText = q('[data-rdr-pill-text]');

  if (!bluetooth) {
    connectBtn.disabled = true;
    connectBtn.title = 'Trình duyệt này không có Web Bluetooth';
  }
  if (!serial) {
    usbBtn.disabled = true;
    usbBtn.title = 'Trình duyệt này không có Web Serial';
  }

  function setPill(state, text) {
    pill.setAttribute('data-state', state);
    pillText.textContent = text;
  }

  function showReader() {
    var on = !!(reader && reader.connected);
    var scanning = on && reader.inventoryRunning;
    connectBtn.hidden = on || readerState === 'reconnecting';
    usbBtn.hidden = on || readerState === 'reconnecting';
    fakeBtn.hidden = on || readerState === 'reconnecting';
    writeBox.hidden = !(on && typeof reader.writeEpc === 'function');
    disconnectBtn.hidden = !reader || (!on && readerState !== 'reconnecting');
    scanBtn.disabled = !on;
    scanBtn.textContent = scanning ? 'Dừng đọc' : 'Bắt đầu đọc';
    scanBtn.className = 'rdr-btn ' + (scanning ? '' : 'rdr-btn--primary');
    q('[data-rdr-device]').textContent = reader && (reader.deviceName || readerName) ? reader.deviceName || readerName : '—';
    q('[data-rdr-scanstate]').textContent = !on ? '—' : scanning ? 'Đang đọc' : 'Đã dừng';
    fakePanel.hidden = !(reader && reader.constructor === Sdk.FakeReader && on);
    if (readerState === 'reconnecting') setPill('wait', 'Đang kết nối lại…');
    else if (scanning) setPill('scan', 'Đang đọc thẻ');
    else if (on) setPill('on', 'Đã kết nối');
    else setPill('off', 'Chưa kết nối');
    if (typeof renderSelection === 'function' && assignBtn) renderSelection();
  }
  var readerName = '';

  function wire(r) {
    r.on('tags', onTags);
    r.on('connection', function (c) {
      if (c.connected) {
        readerState = 'connected';
        readerName = c.deviceName || readerName;
        log('Đã kết nối: ' + (c.deviceName || 'NHR'));
      } else if (c.reconnecting) {
        readerState = 'reconnecting';
        log('Đầu đọc ngắt Bluetooth (bình thường ~44 giây/lần), đang tự kết nối lại…');
      } else {
        readerState = 'disconnected';
        log(c.error ? 'Mất kết nối: ' + c.error : 'Đã ngắt kết nối.');
        if (c.error) toast('Mất kết nối đầu đọc. Bấm “Kết nối đầu đọc” để nối lại.');
      }
      showReader();
      sendStatus();
    });
    r.on('scanState', function (s) {
      log((s.running ? 'Bắt đầu đọc' : 'Dừng đọc') + (s.origin === 'device' ? ' (cò bóp trên máy)' : ''));
      // The trigger stops the scan on release; in continuous mode keep reading.
      if (!s.running && s.origin === 'device' && continuousInput.checked && r.connected) {
        window.setTimeout(function () { if (r.connected && !r.inventoryRunning) r.startInventory().catch(function () {}); }, 300);
      }
      showReader();
    });
    r.on('frame', function (f) {
      if (f.type === 'other') log('Khung ' + (f.cmd || '?') + ': ' + JSON.stringify(f.raw).slice(0, 160));
      else if (f.type === 'scan_state' && !f.ok) log('Đầu đọc báo lỗi: ' + JSON.stringify(f.raw));
    });
  }

  function start(r, opts) {
    reader = r;
    wire(r);
    readerState = 'reconnecting';
    showReader();
    setPill('wait', 'Đang kết nối…');
    return r.connect(opts)
      .then(function (res) {
        if (res && res.deviceName && r.constructor === Sdk.NhrReader) store('moda:rfid:device', res.deviceName);
        readerState = 'connected';
        showReader();
        if (continuousInput.checked) return r.startInventory({ power: power });
      })
      .then(showReader)
      .catch(function (err) {
        readerState = 'disconnected';
        var msg = String((err && err.message) || err);
        if (/cancel|chooser/i.test(String(err && err.name) + msg)) log('Đã đóng hộp chọn thiết bị.');
        else {
          log('Không kết nối được: ' + msg);
          toast('Không kết nối được đầu đọc: ' + msg);
        }
        reader = null;
        showReader();
      });
  }

  connectBtn.addEventListener('click', function () {
    if (!bluetooth) return;
    log('Mở hộp chọn thiết bị Bluetooth (tìm tên bắt đầu bằng “NHR-” hoặc “Nextwaves”)…');
    start(new Sdk.NhrReader({ power: power, batchIntervalMs: 100, log: function (m) { if (!/^tx /.test(m)) log(m); } }), {
      preferredDeviceName: store('moda:rfid:device') || undefined,
    });
  });
  usbBtn.addEventListener('click', function () {
    if (!serial) return;
    log('Mở hộp chọn cổng USB (chọn cổng của đầu đọc, thường là “CP210x…”, “USB Serial” hoặc “usbserial”)…');
    start(new Nrn.NrnReader({ power: power, batchIntervalMs: 100, log: log }));
  });
  fakeBtn.addEventListener('click', function () {
    log('Dùng đầu đọc giả lập (không cần máy thật; ghi thẻ được như máy để bàn).');
    start(new Sdk.FakeReader({ power: power, log: log }));
  });
  disconnectBtn.addEventListener('click', function () {
    if (!reader) return;
    var r = reader;
    r.disconnect().then(function () {
      reader = null;
      readerState = 'disconnected';
      showReader();
      sendStatus();
    });
  });
  scanBtn.addEventListener('click', function () {
    if (!reader || !reader.connected) return;
    (reader.inventoryRunning ? reader.stopInventory() : reader.startInventory({ power: power }))
      .catch(function (e) { toast('Lỗi: ' + e.message); })
      .then(showReader);
  });
  window.addEventListener('pagehide', function () {
    if (reader && reader.connected) reader.disconnect();
    postStatus('disconnected', true);
  });

  /* Fake reader controls */
  function randomEpc() {
    var hex = 'E28069150000';
    for (var i = 0; i < 12; i++) hex += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
    return hex;
  }
  qa('[data-rdr-fake-add]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (!reader || !reader.place) return;
      var kind = b.getAttribute('data-rdr-fake-add');
      if (kind === 'known') {
        var pick = registered.filter(function (t) { return reader.present().indexOf(t.epc) < 0; })[0];
        if (!pick) return toast('Chưa có thẻ nào đã gán (hoặc đã đặt hết lên).');
        reader.place(pick.epc, 'near');
      } else {
        reader.place(randomEpc(), kind);
      }
    });
  });
  q('[data-rdr-fake-clear]').addEventListener('click', function () { if (reader && reader.clear) reader.clear(); });

  /* ------------------------------------------------------------------ */
  /* Live tags                                                           */
  /* ------------------------------------------------------------------ */
  var live = new Map(); // epc → { epc, rssi, peak, reads, first, last }
  var noRssiLogged = false;
  var info = new Map(); // epc → TagInfo from the server
  var selected = new Set();
  var rate = [];        // [ms, count]

  function onTags(tags) {
    var now = Date.now();
    tags.forEach(function (t) {
      var row = live.get(t.epc);
      if (!row) {
        row = { epc: t.epc, rssi: t.rssi, peak: t.rssi, reads: 0, first: now, last: now };
        live.set(t.epc, row);
        if (!info.has(t.epc)) lookup(t.epc);
        log('Thẻ mới: ' + t.epc + ' (' + fmtDbm(t.rssi) + ')');
      }
      row.rssi = t.rssi;
      row.antenna = t.antenna || 1;
      row.peak = maxRssi(row.peak, t.rssi);
      if (t.rssi == null && !noRssiLogged) {
        noRssiLogged = true;
        log('Lưu ý: đầu đọc không gửi cường độ tín hiệu (RSSI), nên ngưỡng tín hiệu không áp dụng. Dùng công suất phát để giới hạn vùng đọc.');
      }
      row.reads += t.count || 1;
      row.last = now;
      rate.push([now, t.count || 1]);
    });
    relayTags(tags);
    scheduleRender();
  }

  var pending = new Set();
  var lookupTimer = null;
  function lookup(epc) {
    pending.add(epc);
    window.clearTimeout(lookupTimer);
    lookupTimer = window.setTimeout(flushLookup, 300);
  }
  function flushLookup() {
    var list = Array.from(pending).slice(0, 100);
    list.forEach(function (e) { pending.delete(e); });
    if (!list.length) return;
    api('/api/kiosk/tags?epcs=' + list.join(','))
      .then(function (data) {
        (data.tags || []).forEach(function (t) { info.set(t.epc, t); });
        showStore(data);
        scheduleRender();
      })
      .catch(function (e) { log('Không tra được thẻ: ' + e.message); })
      .then(function () { if (pending.size) flushLookup(); });
  }

  var renderQueued = false;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    window.requestAnimationFrame(function () {
      renderQueued = false;
      renderLive();
      renderSelection();
    });
  }
  window.setInterval(function () {
    var now = Date.now();
    rate = rate.filter(function (r) { return now - r[0] < 1000; });
    q('[data-rdr-rate]').textContent = String(rate.reduce(function (s, r) { return s + r[1]; }, 0));
    if (live.size) scheduleRender(); // refresh "seconds ago"
  }, 1000);

  function productCell(i) {
    var cell = el('div', 'rdr-prod');
    if (!i) {
      cell.appendChild(el('span', 'rdr-muted', 'Đang tra…'));
      return cell;
    }
    if (i.source === 'none') {
      cell.appendChild(el('span', 'rdr-tag rdr-tag--new', 'Chưa gán'));
      return cell;
    }
    if (i.product) {
      var im = el('img');
      im.alt = '';
      if (i.product.image) im.src = i.product.image;
      cell.appendChild(im);
    }
    var text = el('div');
    text.appendChild(el('span', null, i.product ? i.product.title : 'Sản phẩm không còn trong catalogue'));
    var bits = [i.variant && i.variant.size, i.variant && i.variant.sku].filter(Boolean).join(' · ');
    if (bits) text.appendChild(el('small', null, bits));
    cell.appendChild(text);
    if (i.source === 'demo') cell.appendChild(el('span', 'rdr-tag rdr-tag--demo', 'Thẻ demo'));
    else cell.appendChild(statusTag(i.status));
    return cell;
  }
  var STATUS_TEXT = { in_store: 'Đang bán', sold: 'Đã bán', returned: 'Khách trả', transfer: 'Đang chuyển', void: 'Vô hiệu' };
  function statusTag(s) { return el('span', 'rdr-tag rdr-tag--' + (s || 'void'), STATUS_TEXT[s] || s || '—'); }

  function signalCell(row) {
    var wrap = el('div', 'rdr-signal');
    var bar = el('span', 'rdr-signal__bar');
    var fill = el('span');
    var pct = function (dbm) { return Math.max(0, Math.min(100, ((dbm + 90) / 60) * 100)); };
    fill.style.width = (row.rssi == null ? 0 : pct(row.rssi)) + '%';
    if (weak(row.rssi)) bar.setAttribute('data-weak', '');
    var mark = el('i');
    mark.style.left = pct(rssiMin) + '%';
    bar.appendChild(fill);
    bar.appendChild(mark);
    wrap.appendChild(bar);
    wrap.appendChild(el('b', null, fmtDbm(row.rssi)));
    return wrap;
  }

  var liveBody = q('[data-rdr-live]');
  function renderLive() {
    var now = Date.now();
    var rows = Array.from(live.values()).filter(function (r) { return !(hideWeakInput.checked && weak(r.peak)); });
    q('[data-rdr-live-count]').textContent = String(rows.length);
    q('[data-rdr-live-empty]').hidden = rows.length > 0;
    liveBody.textContent = '';
    rows.forEach(function (r) {
      var tr = el('tr');
      tr.setAttribute('data-epc', r.epc);
      if (selected.has(r.epc)) tr.className = 'is-selected';
      if (weak(r.rssi)) tr.className += ' is-weak';
      if (now - r.last > 2500) tr.className += ' is-gone';
      var c0 = el('td');
      var box = el('input');
      box.type = 'checkbox';
      box.checked = selected.has(r.epc);
      box.setAttribute('aria-label', 'Chọn ' + r.epc);
      c0.appendChild(box);
      tr.appendChild(c0);
      var c1 = el('td', 'rdr-epc', shortEpc(r.epc));
      c1.title = r.epc;
      tr.appendChild(c1);
      var c2 = el('td');
      c2.appendChild(signalCell(r));
      tr.appendChild(c2);
      tr.appendChild(el('td', 'rdr-num', String(r.reads)));
      tr.appendChild(el('td', 'rdr-muted', ago(r.last)));
      var c5 = el('td');
      c5.appendChild(productCell(info.get(r.epc)));
      tr.appendChild(c5);
      liveBody.appendChild(tr);
    });
  }

  function toggle(epc, on) {
    if (on === undefined) on = !selected.has(epc);
    if (on) selected.add(epc);
    else selected.delete(epc);
  }
  function rowClick(e) {
    var tr = e.target.closest('tr[data-epc]');
    if (!tr) return;
    var epc = tr.getAttribute('data-epc');
    toggle(epc, e.target.matches('input[type="checkbox"]') ? e.target.checked : undefined);
    scheduleRender();
    renderRegistered();
  }
  liveBody.addEventListener('click', rowClick);
  q('[data-rdr-all-live]').addEventListener('change', function (e) {
    live.forEach(function (r) { toggle(r.epc, e.target.checked); });
    scheduleRender();
    renderRegistered();
  });
  q('[data-rdr-select-new]').addEventListener('click', function () {
    var now = Date.now();
    var n = 0;
    selected.clear();
    live.forEach(function (r) {
      var i = info.get(r.epc);
      if (now - r.last < 3000 && !weak(r.peak) && (!i || i.source !== 'real')) {
        selected.add(r.epc);
        n++;
      }
    });
    toast(n ? 'Đã chọn ' + n + ' thẻ chưa gán đang đọc được.' : 'Không có thẻ chưa gán nào đủ mạnh trong 3 giây qua.');
    scheduleRender();
    renderRegistered();
  });
  q('[data-rdr-clear-live]').addEventListener('click', function () {
    live.clear();
    scheduleRender();
  });

  /* ------------------------------------------------------------------ */
  /* Register tags                                                       */
  /* ------------------------------------------------------------------ */
  var products = [];
  var chosenProduct = null;
  var chosenVariant = null;
  var productList = q('[data-rdr-products]');
  var searchInput = q('[data-rdr-search]');
  var statusSelect = q('[data-rdr-status-select]');
  var assignBtn = q('[data-rdr-do-assign]');
  var statusBtn = q('[data-rdr-do-status]');
  var removeBtn = q('[data-rdr-do-remove]');

  function loadCatalog() {
    return api('/api/kiosk/tags/catalog')
      .then(function (data) {
        products = data.products || [];
        if (chosenProduct) chosenProduct = products.filter(function (p) { return p.handle === chosenProduct.handle; })[0] || null;
        renderProducts();
        renderPick();
      })
      .catch(function (e) { log('Không tải được danh sách sản phẩm: ' + e.message); });
  }

  function renderProducts() {
    var term = searchInput.value.trim().toLowerCase();
    productList.textContent = '';
    products
      .filter(function (p) {
        if (!term) return true;
        return (p.title + ' ' + p.sku + ' ' + p.variants.map(function (v) { return v.sku || ''; }).join(' ')).toLowerCase().indexOf(term) >= 0;
      })
      .slice(0, 80)
      .forEach(function (p) {
        var li = el('li');
        var b = el('button');
        b.type = 'button';
        b.setAttribute('data-handle', p.handle);
        b.setAttribute('aria-pressed', String(!!chosenProduct && chosenProduct.handle === p.handle));
        var im = el('img');
        im.alt = '';
        if (p.image) im.src = p.image;
        b.appendChild(im);
        var t = el('span');
        t.appendChild(el('span', null, p.title));
        t.appendChild(el('small', null, [p.sku, p.colour].filter(Boolean).join(' · ')));
        b.appendChild(t);
        li.appendChild(b);
        productList.appendChild(li);
      });
    if (!productList.firstChild) productList.appendChild(el('li', 'rdr-empty', products.length ? 'Không có sản phẩm khớp.' : 'Đang tải…'));
  }
  searchInput.addEventListener('input', renderProducts);
  productList.addEventListener('click', function (e) {
    var b = e.target.closest('[data-handle]');
    if (!b) return;
    chosenProduct = products.filter(function (p) { return p.handle === b.getAttribute('data-handle'); })[0] || null;
    chosenVariant = chosenProduct && chosenProduct.variants.length === 1 ? chosenProduct.variants[0] : null;
    renderProducts();
    renderPick();
  });

  function renderPick() {
    var picked = q('[data-rdr-picked]');
    var sizes = q('[data-rdr-sizes]');
    sizes.textContent = '';
    if (!chosenProduct) {
      picked.textContent = 'Chọn một sản phẩm, rồi chọn size.';
    } else {
      picked.textContent = chosenProduct.title + (chosenVariant ? ' · ' + chosenVariant.size + (chosenVariant.sku ? ' (' + chosenVariant.sku + ')' : '') : ' — chọn size:');
      chosenProduct.variants.forEach(function (v) {
        var b = el('button', 'rdr-size');
        b.type = 'button';
        b.setAttribute('data-variant', String(v.id));
        b.setAttribute('aria-pressed', String(!!chosenVariant && chosenVariant.id === v.id));
        b.appendChild(el('strong', null, v.size));
        b.appendChild(el('small', null, 'tại CH: ' + v.here));
        sizes.appendChild(b);
      });
    }
    renderSelection();
  }
  q('[data-rdr-sizes]').addEventListener('click', function (e) {
    var b = e.target.closest('[data-variant]');
    if (!b || !chosenProduct) return;
    var id = Number(b.getAttribute('data-variant'));
    chosenVariant = chosenProduct.variants.filter(function (v) { return v.id === id; })[0] || null;
    renderPick();
  });

  function renderSelection() {
    var n = selected.size;
    q('[data-rdr-selected]').textContent = n + ' thẻ đã chọn';
    var realSelected = Array.from(selected).filter(function (e) { var i = info.get(e); return i && i.source === 'real'; }).length;
    assignBtn.disabled = !n || !chosenVariant;
    assignBtn.textContent = n ? 'Gán ' + n + ' thẻ' + (chosenVariant ? ' → ' + chosenVariant.size : '') : 'Gán thẻ đã chọn';
    statusBtn.disabled = !realSelected;
    removeBtn.disabled = !realSelected;
    // Say what is missing instead of a silent disabled button.
    var hint = q('[data-rdr-assign-hint]');
    var connected = !!(reader && reader.connected);
    var text = '';
    if (!n && !connected) text = 'Chưa có thẻ nào để gán: kết nối đầu đọc (hoặc bấm “Dùng đầu đọc giả lập”), đặt thẻ lên máy, rồi tick thẻ trong bảng “Thẻ đang đọc được”.';
    else if (!n) text = 'Tick các thẻ cần gán trong bảng “Thẻ đang đọc được” (hoặc bấm “Chọn các thẻ chưa gán”).';
    else if (!chosenVariant) text = chosenProduct ? 'Chọn size cho ' + chosenProduct.title + '.' : 'Chọn sản phẩm và size cho ' + n + ' thẻ đã chọn.';
    hint.textContent = text;
    hint.hidden = !text;
  }

  function act(body, done) {
    var epcs = Array.from(selected);
    body.epcs = epcs;
    [assignBtn, statusBtn, removeBtn].forEach(function (b) { b.disabled = true; });
    return api('/api/kiosk/tags', body)
      .then(function (data) {
        toast(done(data.changed));
        log(done(data.changed) + ' [' + epcs.map(shortEpc).join(', ') + ']');
        epcs.forEach(function (e) { info.delete(e); lookup(e); });
        selected.clear();
        return Promise.all([loadRegistered(), loadCatalog()]);
      })
      .catch(function (e) { toast('Lỗi: ' + e.message); log('Lỗi: ' + e.message); })
      .then(function () { scheduleRender(); renderRegistered(); });
  }

  assignBtn.addEventListener('click', function () {
    if (!chosenVariant || !selected.size) return;
    var other = Array.from(selected).filter(function (e) {
      var i = info.get(e);
      return i && i.source === 'real' && i.variant && i.variant.id !== chosenVariant.id;
    });
    if (other.length && !window.confirm(other.length + ' thẻ đã được gán cho sản phẩm khác. Gán lại sang ' + chosenProduct.title + ' · ' + chosenVariant.size + '?')) return;
    var label = chosenProduct.title + ' · ' + chosenVariant.size;
    act({ action: 'assign', variant_id: chosenVariant.id, status: statusSelect.value }, function (n) { return 'Đã gán ' + n + ' thẻ → ' + label; });
  });
  statusBtn.addEventListener('click', function () {
    var s = statusSelect.value;
    act({ action: 'status', status: s }, function (n) { return 'Đã đổi ' + n + ' thẻ sang “' + STATUS_TEXT[s] + '”'; });
  });
  removeBtn.addEventListener('click', function () {
    if (!window.confirm('Bỏ gán ' + selected.size + ' thẻ đã chọn? Kiosk sẽ không còn nhận ra các thẻ này.')) return;
    act({ action: 'remove' }, function (n) { return 'Đã bỏ gán ' + n + ' thẻ'; });
  });

  /* ------------------------------------------------------------------ */
  /* Write a new EPC onto a blank tag (desktop pad; the fake reader too) */
  /* ------------------------------------------------------------------ */
  var writeBtn = q('[data-rdr-do-write]');
  var writeStatus = q('[data-rdr-write-status]');
  var writing = false;

  /** Tags on the pad right now: read in the last 1.5 s above the threshold. */
  function onPad() {
    var now = Date.now();
    return Array.from(live.values()).filter(function (r) { return now - r.last < 1500 && !weak(r.rssi); });
  }

  function showWrite() {
    if (writeBox.hidden || writing) return;
    var pad = onPad();
    var state = 'warn';
    var text;
    if (!pad.length) text = 'Chưa thấy thẻ nào trên mặt máy (trên ngưỡng ' + fmtDbm(rssiMin) + ').';
    else if (pad.length > 1) text = 'Đang thấy ' + pad.length + ' thẻ — chỉ để lại đúng 1 thẻ cần ghi.';
    else if (!chosenVariant) text = 'Thẻ ' + shortEpc(pad[0].epc) + ' sẵn sàng — chọn sản phẩm và size.';
    else {
      state = 'ready';
      text = 'Sẵn sàng ghi thẻ ' + shortEpc(pad[0].epc) + ' → ' + chosenProduct.title + ' · ' + chosenVariant.size;
    }
    writeBox.setAttribute('data-state', state);
    writeStatus.textContent = text;
    writeBtn.disabled = state !== 'ready';
  }
  window.setInterval(showWrite, 400);

  function waitForEpc(epc, since, ms) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function poll() {
        var r = live.get(epc);
        if (r && r.last > since) return resolve(true);
        if (Date.now() - t0 > ms) return resolve(false);
        window.setTimeout(poll, 100);
      })();
    });
  }

  writeBtn.addEventListener('click', function () {
    var pad = onPad();
    if (!reader || !reader.writeEpc || !chosenVariant || pad.length !== 1 || writing) return showWrite();
    var target = pad[0];
    var old = info.get(target.epc);
    if (old && old.source === 'real' && !window.confirm('Thẻ này đã được gán cho “' + (old.product ? old.product.title + ' · ' + (old.variant && old.variant.size) : 'một sản phẩm') + '”. Ghi mã mới và gán lại?')) return;
    var product = chosenProduct;
    var variant = chosenVariant;
    var status = statusSelect.value;
    writing = true;
    writeBtn.disabled = true;
    writeBox.setAttribute('data-state', 'warn');
    writeStatus.textContent = 'Đang ghi… giữ yên thẻ trên mặt máy.';
    var newEpc;
    var started = Date.now();
    var wasRunning = reader.inventoryRunning;
    api('/api/kiosk/tags', { action: 'next-epc', variant_id: variant.id })
      .then(function (data) {
        newEpc = data.epc;
        log('Ghi ' + newEpc + ' lên thẻ ' + target.epc + ' (' + product.title + ' · ' + variant.size + ')…');
        return reader.writeEpc(newEpc, { matchEpc: target.epc, antenna: target.antenna || 1 });
      })
      .then(function (res) {
        if (!res.ok && res.code === 0x02 && onPad().length <= 1) {
          // Some firmware reject the match filter; with one tag on the pad it is safe without it.
          log('Đầu đọc không nhận bộ lọc khớp thẻ; ghi lại không lọc (chỉ có 1 thẻ trên mặt máy).');
          return reader.writeEpc(newEpc, { antenna: target.antenna || 1 });
        }
        return res;
      })
      .then(function (res) {
        if (!res.ok) throw new Error(res.message);
        if (!wasRunning && !reader.inventoryRunning) return reader.startInventory({ power: power });
      })
      .then(function () {
        writeStatus.textContent = 'Đã ghi. Đang đọc lại để xác nhận…';
        return waitForEpc(newEpc, started, 3000);
      })
      .then(function (seen) {
        if (!seen) throw new Error('Đầu đọc báo đã ghi nhưng chưa đọc lại được mã mới ' + newEpc + '. Nhấc thẻ lên, đặt lại và kiểm tra bảng “Thẻ đang đọc được”.');
        return api('/api/kiosk/tags', { action: 'assign', epcs: [newEpc], variant_id: variant.id, status: status });
      })
      .then(function () {
        // The old EPC no longer exists on any tag.
        if (old && old.source === 'real') return api('/api/kiosk/tags', { action: 'remove', epcs: [target.epc] }).catch(function () {});
      })
      .then(function () {
        live.delete(target.epc);
        info.delete(newEpc);
        lookup(newEpc);
        var msg = 'Đã ghi và gán ' + newEpc + ' → ' + product.title + ' · ' + variant.size;
        toast(msg);
        log(msg);
        return Promise.all([loadRegistered(), loadCatalog()]);
      })
      .catch(function (e) {
        toast('Ghi thẻ không thành công: ' + e.message);
        log('Ghi thẻ không thành công: ' + e.message);
      })
      .then(function () {
        writing = false;
        scheduleRender();
        showWrite();
      });
  });

  /* Registered tags */
  var registered = [];
  var regBody = q('[data-rdr-registered]');
  var regFilter = q('[data-rdr-reg-filter]');
  function loadRegistered() {
    return api('/api/kiosk/tags')
      .then(function (data) {
        registered = data.tags || [];
        registered.forEach(function (t) { info.set(t.epc, t); });
        showStore(data);
        renderRegistered();
        scheduleRender();
      })
      .catch(function (e) { log('Không tải được thẻ đã gán: ' + e.message); });
  }
  function showStore(data) {
    if (data.storage) q('[data-rdr-storage]').textContent = data.storage === 'database' ? 'Cơ sở dữ liệu (bảng rfid_tags)' : 'Tệp .data/rfid-tags.json';
    if (typeof data.registered === 'number') q('[data-rdr-count]').textContent = String(data.registered) + (data.orphans ? ' (' + data.orphans + ' không còn sản phẩm)' : '');
    if (data.stock) q('[data-rdr-stock]').textContent = data.stock === 'tags' ? 'Đếm từ thẻ đã gán' : 'Theo catalogue (chưa gán thẻ nào)';
  }
  function renderRegistered() {
    var term = regFilter.value.trim().toLowerCase();
    var rows = registered.filter(function (t) {
      if (!term) return true;
      return [t.epc, t.product && t.product.title, t.variant && t.variant.sku].join(' ').toLowerCase().indexOf(term) >= 0;
    });
    q('[data-rdr-reg-count]').textContent = String(registered.length);
    q('[data-rdr-reg-empty]').hidden = rows.length > 0;
    regBody.textContent = '';
    rows.forEach(function (t) {
      var tr = el('tr');
      tr.setAttribute('data-epc', t.epc);
      if (selected.has(t.epc)) tr.className = 'is-selected';
      var c0 = el('td');
      var box = el('input');
      box.type = 'checkbox';
      box.checked = selected.has(t.epc);
      box.setAttribute('aria-label', 'Chọn ' + t.epc);
      c0.appendChild(box);
      tr.appendChild(c0);
      var c1 = el('td', 'rdr-epc', shortEpc(t.epc));
      c1.title = t.epc;
      tr.appendChild(c1);
      var c2 = el('td');
      var p = productCell(Object.assign({}, t, { status: null, source: 'demo-hidden' }));
      c2.appendChild(p);
      tr.appendChild(c2);
      var c3 = el('td');
      c3.appendChild(statusTag(t.status));
      tr.appendChild(c3);
      tr.appendChild(el('td', 'rdr-muted', t.updated_at ? new Date(t.updated_at).toLocaleString('vi-VN') : '—'));
      regBody.appendChild(tr);
    });
    // productCell adds a status chip for real tags; the status has its own column here.
    qa('[data-rdr-registered] .rdr-prod .rdr-tag').forEach(function (n) { n.remove(); });
  }
  regBody.addEventListener('click', rowClick);
  regFilter.addEventListener('input', renderRegistered);

  q('[data-rdr-export]').addEventListener('click', function () {
    var esc = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [['epc', 'sku', 'product', 'size', 'colour', 'status', 'updated_at'].join(',')];
    registered.forEach(function (t) {
      lines.push([t.epc, t.variant && t.variant.sku, t.product && t.product.title, t.variant && t.variant.size, t.variant && t.variant.colour, t.status, t.updated_at].map(esc).join(','));
    });
    var blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'rfid-tags-' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    window.setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  /* ------------------------------------------------------------------ */
  /* Relay to kiosk screens (lib/kiosk-relay.ts)                         */
  /* ------------------------------------------------------------------ */
  // The kiosk counts a piece as placed only while its reads keep arriving
  // (kiosk.js feed/settle), so they go out every RELAY_MS, driven by a tick
  // that keeps time when this tab is hidden behind the kiosk (startTick).
  // While the reader reads nothing, an empty batch still goes out every
  // BEAT_MS (each batch says so: beats). Then a kiosk that hears nothing at
  // all knows the reads are held up on the way (the server busy for a moment,
  // Wi-Fi), not that a piece was lifted (kiosk.js relayBatch).
  var RELAY_MS = 150;
  var BEAT_MS = 300;
  var STATUS_MS = 3000;
  var outbox = new Map();
  var outBusy = false;
  var outAt = 0;
  var statusAt = 0;
  var relayFailed = false;

  function relayTags(tags) {
    if (!relayInput.checked) return;
    tags.forEach(function (t) {
      if (weak(t.rssi)) return; // the kiosk would drop it anyway
      var prev = outbox.get(t.epc);
      outbox.set(t.epc, { epc: t.epc, rssi: prev ? maxRssi(prev.rssi, t.rssi) : t.rssi, count: (prev ? prev.count : 0) + (t.count || 1) });
    });
    flushRelay();
  }
  function flushRelay() {
    if (outBusy || !relayInput.checked || Date.now() - outAt < (outbox.size ? RELAY_MS : BEAT_MS)) return;
    if (!outbox.size && !(reader && reader.connected && reader.inventoryRunning)) return;
    var tags = Array.from(outbox.values());
    outbox.clear();
    outBusy = true;
    outAt = Date.now();
    api('/api/kiosk/reader/events', { channel: channel(), tags: tags, beats: true })
      .then(function () {
        if (relayFailed) log('Chuyển tiếp hoạt động lại.');
        relayFailed = false;
      })
      .catch(function (e) {
        if (!relayFailed) log('Không chuyển tiếp được tới máy chủ: ' + e.message);
        relayFailed = true;
      })
      .then(function () {
        outBusy = false;
        flushRelay();
      });
  }

  function postStatus(state, beacon) {
    statusAt = Date.now();
    var body = { channel: channel(), status: { reader: state, name: reader ? reader.deviceName || readerName || null : null, power: power, rssi_min: rssiMin } };
    if (beacon && navigator.sendBeacon && !token) {
      navigator.sendBeacon('/api/kiosk/reader/events', new Blob([JSON.stringify(body)], { type: 'application/json' }));
      return;
    }
    api('/api/kiosk/reader/events', body).catch(function () {});
  }
  function sendStatus() {
    if (!relayInput.checked) return;
    postStatus(reader && reader.connected ? 'connected' : readerState === 'reconnecting' ? 'reconnecting' : 'disconnected');
  }

  /* Every 100 ms, also in a background tab: the reader's batch, the relay, the status. */
  function tick() {
    if (reader && reader.flushTags) reader.flushTags();
    flushRelay();
    if (Date.now() - statusAt >= STATUS_MS) sendStatus();
  }
  (function startTick() {
    var fallback = function () { window.setInterval(tick, 100); };
    var worker;
    try {
      worker = new Worker('/kiosk-tick-worker.js');
    } catch (e) {
      return fallback();
    }
    worker.onmessage = tick;
    worker.onerror = function () {
      worker.terminate();
      log('Không chạy được bộ đếm nền; chuyển tiếp có thể chậm khi tab này bị ẩn.');
      fallback();
    };
    worker.postMessage({ ms: 100 });
  })();

  /* Addresses for the iPad, and who is listening */
  var urlsKey = '';
  function loadInfo(force) {
    api('/api/kiosk/reader/info?channel=' + encodeURIComponent(channel()) + (token ? '&token=' + encodeURIComponent(token) : ''))
      .then(function (data) {
        var viewers = data.status ? data.status.viewers : 0;
        q('[data-rdr-viewers]').textContent = viewers
          ? viewers + ' màn hình kiosk đang nhận trên kênh “' + data.channel + '”.'
          : 'Chưa có màn hình kiosk nào đang nhận trên kênh “' + data.channel + '”.';
        var key = (data.urls || []).map(function (u) { return u.url; }).join('|');
        if (!force && key === urlsKey) return;
        urlsKey = key;
        var box = q('[data-rdr-urls]');
        box.textContent = '';
        if (!data.urls || !data.urls.length) {
          box.appendChild(el('p', 'rdr-muted', 'Máy này chưa có địa chỉ mạng (chưa vào Wi-Fi?). Kiosk trên chính máy này: ' + data.here));
          return;
        }
        data.urls.slice(0, 3).forEach(function (u) {
          var row = el('div', 'rdr-url');
          var qr = el('div', 'rdr-url__qr');
          qr.innerHTML = u.svg; // drawn by our own server (qrcode)
          row.appendChild(qr);
          var text = el('div');
          var a = el('a', null, u.url);
          a.href = u.url;
          a.target = '_blank';
          a.rel = 'noopener';
          text.appendChild(a);
          text.appendChild(el('small', null, 'Mạng: ' + u.name));
          row.appendChild(text);
          box.appendChild(row);
        });
      })
      .catch(function (e) { q('[data-rdr-urls]').textContent = 'Không lấy được địa chỉ: ' + e.message; });
  }
  window.setInterval(loadInfo, 5000);

  /* ------------------------------------------------------------------ */
  /* Start                                                               */
  /* ------------------------------------------------------------------ */
  showReader();
  renderLive();
  renderProducts();
  loadCatalog();
  loadRegistered();
  loadInfo(true);
  log(
    serial || bluetooth
      ? 'Sẵn sàng. Máy để bàn: cắm nguồn 12 V + cáp USB-C, bấm “Kết nối máy để bàn (USB)”. Máy cầm tay: bật máy, bấm “Kết nối máy cầm tay (Bluetooth)”.'
      : 'Trình duyệt này không kết nối được đầu đọc; có thể dùng đầu đọc giả lập.'
  );
})();
