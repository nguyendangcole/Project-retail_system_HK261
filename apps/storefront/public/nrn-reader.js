/*
 * Nextwaves NRN desktop readers (the near-field pad RD-W-CFN2-302501 and other
 * USB / RS-232 "Nation" protocol readers) over Web Serial, for /kiosk/reader.
 *
 * Written from the official Python SDK, nrn.py 1.0.0
 * (https://github.com/Nextwaves-Industries/nextwaves-sdk, sdk/nation/python,
 * commit 9f6c334, MIT License, Copyright (c) 2024-2026 Nextwaves Industries):
 * frame format, power, inventory, tag parsing and write_epc_tag. The SDK's own
 * Web Serial build is minified/obfuscated and has no write call, hence a port.
 *
 *   frame = 5A · PCW (4, big-endian) · [addr] · length (2) · data · CRC16 (2)
 *   PCW   = proto type 00 · version 01 · flags (bit 13 RS-485, bit 12 notify) · category · MID
 *   CRC   over PCW..data. The SDKs disagree (Python/TS 0x1021, Rust/Go/C++
 *         0x8005, both init 0); this driver accepts either and answers in the
 *         one the reader uses.
 *
 * Exposes window.NrnSdk = { NrnReader, buildFrame, parseFrame, extractFrames,
 * crc16, parseEpc, ... } (also loadable from Node for scripts/test-rfid.mjs).
 * NrnReader has the same events as NhrReader (public/nhr-reader.js): tags,
 * connection, scanState, plus writeEpc(). Needs Chrome or Edge on a computer,
 * a secure context (http://localhost) and a click to pick the port.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NrnSdk = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var HEADER = 0x5a;
  var POLY_A = 0x1021; // Python / TypeScript SDK
  var POLY_B = 0x8005; // Rust / Go / C++ SDK
  var BAUD = 115200;

  var MID = {
    QUERY_INFO: 0x0100,
    QUERY_RFID_ABILITY: 0x1000,
    CONFIGURE_READER_POWER: 0x0201,
    QUERY_READER_POWER: 0x0202,
    READ_EPC_TAG: 0x0210,
    WRITE_EPC_TAG: 0x0211,
    STOP_INVENTORY: 0x02ff,
  };
  var READ_END_MIDS = [0x01, 0x21, 0x31];
  var WRITE_RESULTS = {
    0x00: 'Ghi thành công',
    0x01: 'Lỗi tham số ăng-ten',
    0x02: 'Không khớp thẻ cần ghi',
    0x03: 'Lỗi tham số ghi',
    0x04: 'Lỗi CRC',
    0x05: 'Không đủ công suất — đặt thẻ sát mặt máy hơn',
    0x06: 'Tràn vùng nhớ EPC',
    0x07: 'Vùng nhớ đã bị khoá',
    0x08: 'Sai mật khẩu truy cập',
    0x09: 'Lỗi thẻ khác',
    0x0a: 'Mất thẻ trong lúc ghi — giữ yên thẻ',
    0x0b: 'Lỗi gửi của đầu đọc',
  };
  var READER_ERRORS = { 0x01: 'Lệnh không hỗ trợ', 0x02: 'Lỗi CRC hoặc chế độ', 0x03: 'Lỗi tham số', 0x04: 'Đầu đọc đang bận', 0x05: 'Trạng thái không hợp lệ' };

  /* ------------------------------------------------------------------ */
  /* Frames                                                              */
  /* ------------------------------------------------------------------ */
  function crc16(bytes, poly) {
    var crc = 0;
    for (var i = 0; i < bytes.length; i++) {
      crc ^= bytes[i] << 8;
      for (var b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ poly) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc;
  }

  function u16(n) { return [(n >> 8) & 0xff, n & 0xff]; }
  function u32(n) { return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]; }
  function hexToBytes(hex) {
    hex = String(hex).replace(/\s+/g, '');
    var out = new Uint8Array(hex.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }
  function toHex(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += ('0' + bytes[i].toString(16)).slice(-2);
    return s.toUpperCase();
  }

  /** buildFrame(0x0210, payload) — category = mid >> 8, MID = mid & 0xFF. */
  function buildFrame(mid, payload, poly, rs485) {
    payload = payload || new Uint8Array(0);
    var category = (mid >> 8) & 0xff;
    var code = mid & 0xff;
    var pcw = (0x00 << 24) | (0x01 << 16) | (rs485 ? 1 << 13 : 0) | (category << 8) | code;
    var body = [].concat(u32(pcw), rs485 ? [0] : [], u16(payload.length), Array.prototype.slice.call(payload));
    var crc = crc16(body, poly || POLY_A);
    return Uint8Array.from([HEADER].concat(body, u16(crc)));
  }

  /** → { pcw, category, mid, notify, data, poly } or null (bad header / length / CRC). */
  function parseFrame(raw, rs485) {
    if (raw.length < 9 || raw[0] !== HEADER) return null;
    var pcw = ((raw[1] << 24) >>> 0) + (raw[2] << 16) + (raw[3] << 8) + raw[4];
    var off = 5 + (rs485 ? 1 : 0);
    var len = (raw[off] << 8) | raw[off + 1];
    off += 2;
    if (off + len + 2 > raw.length) return null;
    var body = raw.subarray(1, off + len);
    var got = (raw[off + len] << 8) | raw[off + len + 1];
    var poly = crc16(body, POLY_A) === got ? POLY_A : crc16(body, POLY_B) === got ? POLY_B : 0;
    if (!poly) return null;
    return {
      pcw: pcw,
      category: (pcw >> 8) & 0xff,
      mid: pcw & 0xff,
      notify: !!((pcw >> 12) & 1),
      data: raw.slice(off, off + len),
      poly: poly,
    };
  }

  /** Split a byte stream into whole valid frames. → { frames: [Uint8Array], rest: Uint8Array } */
  function extractFrames(buf, rs485) {
    var frames = [];
    var i = 0;
    var addr = rs485 ? 1 : 0;
    while (i < buf.length) {
      if (buf[i] !== HEADER) { i++; continue; }
      if (i + 9 + addr > buf.length) break;
      var len = (buf[i + 5 + addr] << 8) | buf[i + 6 + addr];
      var full = 1 + 4 + addr + 2 + len + 2;
      if (len > 1024) { i++; continue; } // not a frame start
      if (i + full > buf.length) break;
      var frame = buf.slice(i, i + full);
      if (parseFrame(frame, rs485)) {
        frames.push(frame);
        i += full;
      } else {
        i++; // a 0x5A inside data, or noise: resync on the next header
      }
    }
    return { frames: frames, rest: buf.slice(i) };
  }

  function rssiToDbm(raw) { return -100 + Math.round((raw * 70) / 255); }

  /** Tag upload payload: EPC length (2) · EPC · PC (2) · antenna (1) · optional PIDs. */
  function parseEpc(data) {
    if (data.length < 5) return null;
    var epcLen = (data[0] << 8) | data[1];
    if (epcLen < 2 || epcLen > 62 || epcLen % 2 || 2 + epcLen + 3 > data.length) return null;
    var tag = { epc: toHex(data.subarray(2, 2 + epcLen)), pc: toHex(data.subarray(2 + epcLen, 4 + epcLen)), antenna: data[4 + epcLen], rssi: null, count: 1, total: 0 };
    var c = 5 + epcLen;
    while (c < data.length) {
      var pid = data[c++];
      if (pid === 0x01) { if (c >= data.length) break; tag.rssi = rssiToDbm(data[c++]); }
      else if (pid === 0x02) { c += 1; }
      else if (pid === 0x03) { if (c + 1 >= data.length) break; var tl = (data[c] << 8) | data[c + 1]; c += 2; tag.tid = toHex(data.subarray(c, c + tl)); c += tl; }
      else if (pid === 0x04 || pid === 0x05) { if (c + 1 >= data.length) break; c += 2 + ((data[c] << 8) | data[c + 1]); }
      else if (pid === 0x06) { c += 1; }
      else if (pid === 0x07) { c += 8; }
      else if (pid === 0x08) { if (c + 3 >= data.length) break; tag.frequency = (((data[c] << 24) >>> 0) + (data[c + 1] << 16) + (data[c + 2] << 8) + data[c + 3]) / 1000; c += 4; }
      else if (pid === 0x09) { c += 1; }
      else break; // unknown PID: its length is unknown, stop here
    }
    // rssi stays null when the reader sends none: the signal threshold then can't apply.
    return tag;
  }

  /** WRITE_EPC_TAG payload (nrn.py write_epc_tag), writing PC + EPC from word 1 so the length can change. */
  function buildWritePayload(newEpcHex, opts) {
    opts = opts || {};
    var epc = String(newEpcHex).trim().toUpperCase();
    if (!/^(?:[0-9A-F]{4}){1,31}$/.test(epc)) throw new Error('EPC phải là số hex, bội của 4 ký tự (vd. 24 ký tự cho EPC-96).');
    var words = epc.length / 4;
    var pc = (words << 11) & 0xffff; // PC word: EPC length in words in the top 5 bits
    var data = [].concat(u16(pc), Array.prototype.slice.call(hexToBytes(epc)));
    var antenna = opts.antenna || 1;
    var out = [].concat(u32((1 << (antenna - 1)) >>> 0), [0x01], u16(1), u16(data.length), data);
    if (opts.matchEpc) {
      // Only write the tag whose EPC (from word 2) is matchEpc.
      var m = hexToBytes(opts.matchEpc);
      var content = [0x01].concat(u16(2), [m.length * 8 & 0xff], Array.prototype.slice.call(m));
      out = out.concat([0x01], u16(content.length), content);
    }
    if (opts.accessPassword != null) out = out.concat([0x02, 0x00, 0x04], u32(opts.accessPassword >>> 0));
    return Uint8Array.from(out);
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                              */
  /* ------------------------------------------------------------------ */
  function Emitter() { this.listeners = {}; }
  Emitter.prototype.on = function (event, fn) {
    var set = this.listeners[event] || (this.listeners[event] = []);
    set.push(fn);
    return function () { var i = set.indexOf(fn); if (i >= 0) set.splice(i, 1); };
  };
  Emitter.prototype.emit = function (event, payload) {
    (this.listeners[event] || []).slice().forEach(function (fn) { try { fn(payload); } catch (e) {} });
  };
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ------------------------------------------------------------------ */
  /* Web Serial driver                                                   */
  /* ------------------------------------------------------------------ */
  /**
   * new NrnReader({ power = 20, batchIntervalMs = 100, log })
   * connect() · disconnect() · startInventory({ power }) · stopInventory() · setPower(dbm)
   * writeEpc(newEpc, { matchEpc, antenna }) → { ok, code, message }
   * Events: tags [{ epc, rssi, count, antenna, pc }], connection, scanState, frame.
   */
  function NrnReader(options) {
    Emitter.call(this);
    options = options || {};
    var self = this;
    this.opts = { batchIntervalMs: options.batchIntervalMs == null ? 100 : options.batchIntervalMs, log: options.log || function () {} };
    this.power = Math.max(0, Math.min(33, Math.round(options.power == null ? 20 : options.power)));
    this.port = null;
    this.reader = null;
    this.writer = null;
    this.poly = POLY_A;
    this.buf = new Uint8Array(0);
    this.waiters = [];
    this.queue = Promise.resolve();
    this.running = false;
    this.wantRunning = false;
    this.antennas = 1;
    this.info = {};
    this.name = '';
    this.pending = new Map();
    this.flushTimer = null;
    this.onSerialDisconnect = function (e) { if (self.port && e.target === self.port) self.lost('Đã rút cáp USB của đầu đọc.'); };
  }
  NrnReader.prototype = Object.create(Emitter.prototype);
  NrnReader.prototype.constructor = NrnReader;
  NrnReader.kind = 'nrn';
  NrnReader.canWrite = true;
  NrnReader.isSupported = function () { return typeof navigator !== 'undefined' && 'serial' in navigator; };
  Object.defineProperty(NrnReader.prototype, 'connected', { get: function () { return !!this.writer; } });
  Object.defineProperty(NrnReader.prototype, 'inventoryRunning', { get: function () { return this.running; } });
  Object.defineProperty(NrnReader.prototype, 'deviceName', { get: function () { return this.writer ? this.name : undefined; } });

  NrnReader.prototype.connect = async function () {
    if (!NrnReader.isSupported()) throw new Error('Trình duyệt này không có Web Serial (dùng Chrome hoặc Edge trên máy tính).');
    var log = this.opts.log;
    var ports = [];
    try { ports = await navigator.serial.getPorts(); } catch (e) {}
    // A port this page was allowed before reconnects without the chooser.
    var port = ports.length === 1 ? ports[0] : await navigator.serial.requestPort();
    await port.open({ baudRate: BAUD, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none', bufferSize: 4096 });
    this.port = port;
    this.writer = port.writable.getWriter();
    navigator.serial.addEventListener('disconnect', this.onSerialDisconnect);
    this.readLoop();
    var usb = port.getInfo ? port.getInfo() : {};
    log('Đã mở cổng USB' + (usb.usbVendorId ? ' (VID ' + usb.usbVendorId.toString(16) + ', PID ' + (usb.usbProductId || 0).toString(16) + ')' : '') + ' @ ' + BAUD);

    // Idle first (it may still be reading from last time), in whichever CRC it speaks.
    var ok = await this.stopQuiet(POLY_A);
    if (!ok) ok = await this.stopQuiet(POLY_B);
    if (!ok) {
      await this.disconnect(true);
      throw new Error('Đầu đọc không trả lời. Kiểm tra đã cắm nguồn 12 V, đúng cổng, và không có phần mềm khác đang mở đầu đọc.');
    }
    log('Đầu đọc trả lời (CRC 0x' + this.poly.toString(16) + ').');
    try {
      var infoFrame = await this.command(MID.QUERY_INFO, null, 0x01, 0x00, 800);
      this.info = parseInfo(infoFrame.data);
    } catch (e) { log('Không đọc được thông tin đầu đọc: ' + e.message); }
    try {
      var ab = await this.command(MID.QUERY_RFID_ABILITY, null, 0x10, 0x00, 800);
      if (ab.data.length >= 3) {
        this.info.max_power = ab.data[0];
        this.info.min_power = ab.data[1];
        this.antennas = Math.max(1, Math.min(4, ab.data[2]));
      }
    } catch (e) { log('Không đọc được khả năng đầu đọc: ' + e.message); }
    this.name = 'NRN ' + (this.info.serial_number || '') + (this.antennas > 1 ? ' · ' + this.antennas + ' ăng-ten' : '');
    log('Đầu đọc: ' + JSON.stringify(this.info) + ', ăng-ten: ' + this.antennas);
    await this.setPower(this.power).catch(function (e) { log('Không đặt được công suất: ' + e.message); });
    this.emit('connection', { connected: true, deviceName: this.name });
    return { deviceName: this.name };
  };

  NrnReader.prototype.readLoop = async function () {
    var port = this.port;
    while (port && port.readable && this.port === port) {
      try {
        this.reader = port.readable.getReader();
        for (;;) {
          var r = await this.reader.read();
          if (r.done) break;
          if (r.value && r.value.length) this.onBytes(r.value);
        }
      } catch (e) {
        if (this.port === port) this.opts.log('Lỗi đọc cổng USB: ' + e.message);
        if (e && e.name === 'NetworkError') break; // unplugged
      } finally {
        try { this.reader && this.reader.releaseLock(); } catch (e) {}
        this.reader = null;
      }
      if (this.port !== port) return;
      await sleep(50);
    }
  };

  NrnReader.prototype.onBytes = function (chunk) {
    var merged = new Uint8Array(this.buf.length + chunk.length);
    merged.set(this.buf);
    merged.set(chunk, this.buf.length);
    var r = extractFrames(merged);
    this.buf = r.rest.length > 8192 ? new Uint8Array(0) : r.rest;
    for (var i = 0; i < r.frames.length; i++) this.onFrame(parseFrame(r.frames[i]));
  };

  NrnReader.prototype.onFrame = function (f) {
    if (!f) return;
    this.poly = f.poly;
    this.emit('frame', f);
    var cat = f.category & 0x0f;
    // Tag upload (notification, RFID category).
    if (cat === 0x02 && (f.mid === 0x00 || (f.notify && f.mid === 0x10))) {
      var tag = parseEpc(f.data);
      if (tag) return this.pushTag(tag);
    }
    // Inventory ended (stop command, or the reader's own reasons).
    if (f.notify && cat === 0x02 && READ_END_MIDS.indexOf(f.mid) >= 0) {
      var reason = f.data[0];
      var was = this.running;
      this.running = false;
      if (was) this.emit('scanState', { running: false, origin: reason === 1 ? 'host' : 'device' });
      this.resolveWaiter(0x02, 0xff, f); // also counts as "stopped"
      return;
    }
    // 0x10/0x00 is both the "RFID ability" answer and the reader's error notification (same PCW).
    if (f.category === 0x10 && f.mid === 0x00 && !this.resolveWaiter(0x10, 0x00, f)) {
      var msg = READER_ERRORS[f.data[0]] || 'mã 0x' + (f.data[0] || 0).toString(16);
      this.opts.log('Đầu đọc báo lỗi: ' + msg);
      // The command waiting (one at a time) failed.
      var w = this.waiters.shift();
      if (w) {
        clearTimeout(w.timer);
        w.reject(new Error('Đầu đọc báo lỗi: ' + msg));
      }
      return;
    }
    this.resolveWaiter(f.category, f.mid, f);
  };

  /* Responses are matched on (category without flag bits, MID); category 0x10 is matched as is. */
  NrnReader.prototype.resolveWaiter = function (category, mid, f) {
    var key = category === 0x10 ? 0x10 : category & 0x0f;
    for (var i = 0; i < this.waiters.length; i++) {
      var w = this.waiters[i];
      if ((w.category === 0x10 ? 0x10 : w.category & 0x0f) === key && w.mid === mid) {
        this.waiters.splice(i, 1);
        clearTimeout(w.timer);
        w.resolve(f);
        return true;
      }
    }
    return false;
  };

  NrnReader.prototype.pushTag = function (tag) {
    var self = this;
    var prev = this.pending.get(tag.epc);
    if (prev) {
      prev.count += 1;
      if (tag.rssi != null) prev.rssi = prev.rssi == null ? tag.rssi : Math.max(prev.rssi, tag.rssi);
      prev.antenna = tag.antenna;
    }
    else this.pending.set(tag.epc, tag);
    if (!this.flushTimer) this.flushTimer = setTimeout(function () { self.flushTags(); }, this.opts.batchIntervalMs);
  };

  /**
   * Hand the reads gathered so far to the 'tags' listeners now. In a hidden tab
   * Chrome holds the batch timer back to once a second, so a page that relays
   * the reads (kiosk-reader.js) calls this from a steady tick of its own.
   */
  NrnReader.prototype.flushTags = function () {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    if (!this.pending.size) return;
    var batch = Array.from(this.pending.values());
    this.pending.clear();
    this.emit('tags', batch);
  };

  NrnReader.prototype.write = async function (bytes) {
    if (!this.writer) throw new Error('Đầu đọc chưa kết nối');
    await this.writer.write(bytes);
  };

  /** Send a command and wait for the response with (category, mid). Serialized. */
  NrnReader.prototype.command = function (mid, payload, category, respMid, timeout) {
    var self = this;
    var run = function () {
      return new Promise(function (resolve, reject) {
        var w = { category: category, mid: respMid, resolve: resolve, reject: reject };
        w.timer = setTimeout(function () {
          var i = self.waiters.indexOf(w);
          if (i >= 0) self.waiters.splice(i, 1);
          reject(new Error('Hết thời gian chờ phản hồi (lệnh 0x' + mid.toString(16) + ')'));
        }, timeout || 1000);
        self.waiters.push(w);
        self.write(buildFrame(mid, payload, self.poly)).catch(function (e) {
          clearTimeout(w.timer);
          reject(e);
        });
      });
    };
    var p = this.queue.catch(function () {}).then(run);
    this.queue = p.catch(function () {});
    return p;
  };

  NrnReader.prototype.stopQuiet = async function (poly) {
    this.poly = poly;
    try {
      await this.command(MID.STOP_INVENTORY, null, 0x02, 0xff, 700);
      return true;
    } catch (e) {
      return false;
    }
  };

  NrnReader.prototype.setPower = async function (dbm) {
    var max = this.info.max_power || 33;
    this.power = Math.max(this.info.min_power || 0, Math.min(max, Math.round(dbm)));
    if (!this.writer) return;
    var resume = this.running;
    if (resume) await this.stopInventory(true);
    var payload = [];
    for (var a = 1; a <= this.antennas; a++) payload.push(a, this.power);
    payload.push(0xff, 0x00); // not persisted: the reader keeps its own setting after power-off
    var f = await this.command(MID.CONFIGURE_READER_POWER, Uint8Array.from(payload), 0x02, 0x01, 1000);
    if (f.data[0] !== 0x00) throw new Error('Đầu đọc từ chối công suất ' + this.power + ' dBm (mã ' + f.data[0] + ')');
    this.opts.log('Công suất → ' + this.power + ' dBm');
    if (resume) await this.startInventory();
  };

  NrnReader.prototype.startInventory = async function (opts) {
    if (opts && opts.power !== undefined && opts.power !== this.power) await this.setPower(opts.power);
    var mask = (1 << this.antennas) - 1;
    var f = await this.command(MID.READ_EPC_TAG, Uint8Array.from(u32(mask).concat([0x01])), 0x02, 0x10, 1000);
    if (f.data.length && f.data[0] !== 0x00) throw new Error('Đầu đọc không bắt đầu đọc được (mã ' + f.data[0] + ')');
    this.running = true;
    this.emit('scanState', { running: true, origin: 'host' });
  };

  NrnReader.prototype.stopInventory = async function (quiet) {
    try {
      await this.command(MID.STOP_INVENTORY, null, 0x02, 0xff, 1200);
    } finally {
      var was = this.running;
      this.running = false;
      if (was && !quiet) this.emit('scanState', { running: false, origin: 'host' });
    }
  };

  /**
   * Write `newEpc` to the one tag on the pad (matched by its current EPC when
   * given). Inventory is stopped for the write and restarted after.
   */
  NrnReader.prototype.writeEpc = async function (newEpc, opts) {
    opts = opts || {};
    var resume = this.running;
    if (resume) await this.stopInventory(true);
    await sleep(150);
    var result;
    try {
      var f = await this.command(MID.WRITE_EPC_TAG, buildWritePayload(newEpc, opts), 0x02, 0x11, 3000);
      var code = f.data[0];
      result = { ok: code === 0x00, code: code, message: WRITE_RESULTS[code] || 'Lỗi không rõ (mã ' + code + ')' };
    } catch (e) {
      result = { ok: false, code: -1, message: e.message };
    }
    this.opts.log('Ghi EPC ' + newEpc + (opts.matchEpc ? ' lên thẻ ' + opts.matchEpc : '') + ': ' + result.message);
    if (resume) await this.startInventory().catch(function () {});
    return result;
  };

  NrnReader.prototype.disconnect = async function (silent) {
    var port = this.port;
    if (this.writer && this.running) await this.stopInventory(true).catch(function () {});
    this.port = null;
    try { if (this.reader) await this.reader.cancel(); } catch (e) {}
    try { if (this.writer) { this.writer.releaseLock(); } } catch (e) {}
    this.writer = null;
    this.running = false;
    try { if (port) await port.close(); } catch (e) {}
    try { navigator.serial.removeEventListener('disconnect', this.onSerialDisconnect); } catch (e) {}
    this.waiters.splice(0).forEach(function (w) { clearTimeout(w.timer); });
    if (!silent) this.emit('connection', { connected: false });
  };

  NrnReader.prototype.lost = function (why) {
    this.port = null;
    this.writer = null;
    this.running = false;
    this.emit('connection', { connected: false, error: why });
  };

  function parseInfo(data) {
    var out = {};
    try {
      var o = 0;
      var snLen = data[o + 1];
      out.serial_number = String.fromCharCode.apply(null, data.subarray(o + 2, o + 2 + snLen)).trim();
      o += 2 + snLen;
      if (o + 4 <= data.length) { out.power_on_time_sec = ((data[o] << 24) >>> 0) + (data[o + 1] << 16) + (data[o + 2] << 8) + data[o + 3]; o += 4; }
      if (o + 2 <= data.length) { var bl = data[o + 1]; out.baseband = String.fromCharCode.apply(null, data.subarray(o + 2, o + 2 + bl)).trim(); o += 2 + bl; }
      while (o + 2 <= data.length) {
        var tag = data[o], len = data[o + 1], v = data.subarray(o + 2, o + 2 + len);
        o += 2 + len;
        if (tag === 0x01 && len === 4) out.app_version = 'V' + v[0] + '.' + v[1] + '.' + v[2] + '.' + v[3];
        else if (tag === 0x02) out.os_version = String.fromCharCode.apply(null, v).trim();
      }
    } catch (e) {}
    return out;
  }

  return {
    MID: MID,
    POLY_A: POLY_A,
    POLY_B: POLY_B,
    crc16: crc16,
    buildFrame: buildFrame,
    parseFrame: parseFrame,
    extractFrames: extractFrames,
    parseEpc: parseEpc,
    parseInfo: parseInfo,
    buildWritePayload: buildWritePayload,
    rssiToDbm: rssiToDbm,
    hexToBytes: hexToBytes,
    toHex: toHex,
    NrnReader: NrnReader,
  };
});
