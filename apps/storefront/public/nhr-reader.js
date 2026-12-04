/*
 * Nextwaves NHR handheld UHF reader (NHR-10 and later NHR-* revisions) over
 * Bluetooth LE, for the kiosk pages (public/kiosk.js, public/kiosk-reader.js).
 *
 * A plain-JavaScript port of the official web SDK, @nextwaves/nhr-sdk 0.1.0
 * (https://github.com/Nextwaves-Industries/nextwaves-sdk, sdk/nhr/web/src,
 * commit 9f6c334, MIT License, Copyright (c) 2024-2026 Nextwaves Industries).
 * Wire protocol: sdk/nhr/COMMANDS.md in that repository. The package is not
 * on npm, and the pages here are plain scripts, so it lives here.
 *
 * Exposes window.NhrSdk = { NhrReader, FakeReader, decodeFrame, encodeCommand,
 * rssiToDbm, Commands, TagBatcher, ... }; also loadable from Node for tests
 * (scripts/test-rfid.mjs).
 *
 * Web Bluetooth needs Chrome or Edge (macOS, Windows, Android) or Bluefy on
 * iOS, a secure context (https:// or http://localhost) and a click to open
 * the device chooser. Safari has no Web Bluetooth.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NhrSdk = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Protocol (sdk/nhr/web/src/protocol.ts)                              */
  /* ------------------------------------------------------------------ */
  var NHR_SERVICE_UUID = '000000ff-0000-1000-8000-00805f9b34fb';
  var NHR_COMMAND_CHAR_UUID = '0000ff01-0000-1000-8000-00805f9b34fb';
  var NHR_NAME_PREFIXES = ['NHR-', 'Nextwaves'];
  /** Minimum gap between command writes; the firmware queue is shallow. */
  var COMMAND_WRITE_GAP_MS = 85;
  var MIN_POWER_DBM = 0;
  var MAX_POWER_DBM = 30;

  function clampPower(dbm) {
    return Math.max(MIN_POWER_DBM, Math.min(MAX_POWER_DBM, Math.round(Number(dbm) || 0)));
  }

  var Commands = {
    startInventory: function () { return { cmd: 'S' }; },
    stopInventory: function () { return { cmd: 'X' }; },
    startBatch: function () { return { cmd: 'SB' }; },
    stopBatch: function () { return { cmd: 'XB' }; },
    setPower: function (dbm) { return { cmd: 'SP', val: clampPower(dbm) }; },
  };

  function encodeCommand(command) {
    return new TextEncoder().encode(JSON.stringify(command));
  }

  /** Raw 0..255 reader RSSI to dBm; negative input is already dBm. */
  function rssiToDbm(raw) {
    if (raw < 0) return Math.max(-100, Math.min(-30, Math.round(raw)));
    var r = Math.max(0, Math.min(255, raw));
    return -100 + Math.round((r * 70) / 255);
  }

  var JSON_FRAME_START = 0x7b;
  var MAGIC_0 = 0x4e;
  var MAGIC_1 = 0x48;
  var OK_WORDS = { ok: 1, started: 1, stopped: 1, saved: 1, done: 1, idle: 1 };

  function toBytes(input) {
    if (input instanceof Uint8Array) return input;
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }

  /**
   * Decode one notification from the command characteristic. Never throws.
   * → { type: 'live_tags', tags, seq? } | { type: 'scan_state', running, batch, ok, raw }
   *   | { type: 'other', cmd, raw } | { type: 'unknown', bytes }
   */
  function decodeFrame(input) {
    var bytes = toBytes(input);
    if (bytes.length >= 2 && bytes[0] === MAGIC_0 && bytes[1] === MAGIC_1) {
      var parsed = decodeBinaryLiveTags(bytes);
      return parsed ? { type: 'live_tags', tags: parsed.tags, seq: parsed.seq } : { type: 'unknown', bytes: bytes };
    }
    if (bytes.length > 0 && bytes[0] === JSON_FRAME_START) {
      return decodeJsonFrame(bytes) || { type: 'unknown', bytes: bytes };
    }
    return { type: 'unknown', bytes: bytes };
  }

  function decodeBinaryLiveTags(bytes) {
    if (bytes.length < 9 || bytes[0] !== MAGIC_0 || bytes[1] !== MAGIC_1) return null;
    if (bytes[2] !== 1 || bytes[3] !== 1) return null;
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var seq = view.getUint32(4, true);
    var itemCount = bytes[8];
    var tags = [];
    var offset = 9;
    for (var i = 0; i < itemCount; i++) {
      if (offset >= bytes.length) return null;
      var epcLen = bytes[offset];
      offset += 1;
      if (epcLen === 0 || offset + epcLen + 1 + 2 + 4 > bytes.length) return null;
      var epc = toHex(bytes.subarray(offset, offset + epcLen));
      offset += epcLen;
      var rssi = rssiToDbm(bytes[offset]);
      offset += 1;
      var count = view.getUint16(offset, true);
      offset += 2;
      var total = view.getUint32(offset, true);
      offset += 4;
      tags.push({ epc: epc, rssi: rssi, count: count, total: total, antenna: 1 });
    }
    return { tags: tags, seq: seq };
  }

  function decodeJsonFrame(bytes) {
    var obj;
    try {
      obj = JSON.parse(new TextDecoder('utf-8').decode(bytes));
    } catch (e) {
      return null;
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    var cmd = typeof obj.cmd === 'string' ? obj.cmd : undefined;
    if (cmd === 'S' || cmd === 'SB' || cmd === 'X' || cmd === 'XB') {
      return { type: 'scan_state', running: cmd === 'S' || cmd === 'SB', batch: cmd.slice(-1) === 'B', ok: isSuccessfulAck(obj), raw: obj };
    }
    if (cmd === 'live_tags') return { type: 'live_tags', tags: jsonLiveTags(obj) };
    return { type: 'other', cmd: cmd, raw: obj };
  }

  function jsonLiveTags(raw) {
    var tags = [];
    if (Array.isArray(raw.d)) {
      raw.d.forEach(function (item) {
        if (!Array.isArray(item) || typeof item[0] !== 'string' || !item[0]) return;
        tags.push({
          epc: item[0].toUpperCase(),
          rssi: rssiToDbm(num(item[1], -100)),
          count: num(item[2], 1),
          total: num(item[3], 0),
          antenna: 1,
        });
      });
    } else if (Array.isArray(raw.tags)) {
      raw.tags.forEach(function (t) {
        if (!t || typeof t !== 'object' || typeof t.e !== 'string' || !t.e) return;
        tags.push({ epc: t.e.toUpperCase(), rssi: rssiToDbm(num(t.r, -100)), count: 1, total: 0, antenna: num(t.a, 1) });
      });
    }
    return tags;
  }

  /** Ack success rule shared with the NHR reference app (COMMANDS.md §3.1). */
  function isSuccessfulAck(raw) {
    if (raw.err !== undefined && raw.err !== null && raw.err !== 0) return false;
    var v = raw.status != null ? raw.status : raw.state != null ? raw.state : raw.val != null ? raw.val : '';
    var word = String(v).trim().toLowerCase();
    return word === '' || OK_WORDS.hasOwnProperty(word);
  }

  function num(v, fallback) {
    return typeof v === 'number' && isFinite(v) ? v : fallback;
  }

  function toHex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += ('0' + bytes[i].toString(16)).slice(-2);
    return out.toUpperCase();
  }

  /** Coalesces reads per EPC and delivers them at most once per `intervalMs`, summing `count`. */
  function TagBatcher(deliver, intervalMs) {
    this.deliver = deliver;
    this.intervalMs = intervalMs == null ? 100 : intervalMs;
    this.pending = new Map();
    this.timer = null;
  }
  TagBatcher.prototype.push = function (tags) {
    var self = this;
    tags.forEach(function (tag) {
      var prev = self.pending.get(tag.epc);
      self.pending.set(tag.epc, prev ? Object.assign({}, tag, { count: prev.count + tag.count }) : tag);
    });
    if (this.intervalMs <= 0) return this.flush();
    if (this.timer === null && this.pending.size > 0) this.timer = setTimeout(function () { self.flush(); }, this.intervalMs);
  };
  TagBatcher.prototype.flush = function () {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pending.size === 0) return;
    var batch = Array.from(this.pending.values());
    this.pending.clear();
    this.deliver(batch);
  };
  TagBatcher.prototype.clear = function () {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.pending.clear();
  };

  /* ------------------------------------------------------------------ */
  /* Events (shared by NhrReader and FakeReader)                         */
  /* ------------------------------------------------------------------ */
  function Emitter() { this.listeners = {}; }
  /** on('tags' | 'scanState' | 'trigger' | 'connection' | 'frame', fn) → unsubscribe */
  Emitter.prototype.on = function (event, fn) {
    var set = this.listeners[event] || (this.listeners[event] = []);
    set.push(fn);
    return function () {
      var i = set.indexOf(fn);
      if (i >= 0) set.splice(i, 1);
    };
  };
  Emitter.prototype.emit = function (event, payload) {
    var self = this;
    (this.listeners[event] || []).slice().forEach(function (fn) {
      try {
        fn(payload);
      } catch (err) {
        if (self.opts && self.opts.log) self.opts.log('listener for ' + event + ' threw: ' + String(err));
      }
    });
  };

  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  /* ------------------------------------------------------------------ */
  /* Web Bluetooth driver (sdk/nhr/web/src/reader.ts)                    */
  /* ------------------------------------------------------------------ */
  var HOST_ACK_WINDOW_MS = 1500;
  var RECONNECT_DELAYS_MS = [250, 600, 1200, 2400];

  /**
   * new NhrReader({ batchIntervalMs = 100, autoReconnect = true, power = 30, log })
   * Events: tags [{ epc, rssi (dBm), count, total, antenna }], scanState { running, batch, origin },
   * trigger { pressed }, connection { connected, deviceName?, reconnecting?, error? }, frame.
   */
  function NhrReader(options) {
    Emitter.call(this);
    options = options || {};
    var self = this;
    this.opts = {
      batchIntervalMs: options.batchIntervalMs == null ? 100 : options.batchIntervalMs,
      autoReconnect: options.autoReconnect !== false,
      power: clampPower(options.power == null ? 30 : options.power),
      log: options.log,
    };
    this.power = this.opts.power;
    this.device = null;
    this.char = null;
    this.running = false;
    this.deliberate = false;
    this.generation = 0;
    this.writeQueue = Promise.resolve();
    this.lastWriteAt = 0;
    this.lastHostControl = null;
    this.batcher = new TagBatcher(function (tags) { self.emit('tags', tags); }, this.opts.batchIntervalMs);
    this.onNotify = function (ev) {
      var value = ev.target.value;
      if (value) self.handleFrame(decodeFrame(value));
    };
    this.onGattDisconnected = function () { self.handleDrop(); };
  }
  NhrReader.prototype = Object.create(Emitter.prototype);
  NhrReader.prototype.constructor = NhrReader;
  NhrReader.kind = 'nhr';

  NhrReader.isSupported = function () {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  };

  Object.defineProperty(NhrReader.prototype, 'connected', { get: function () { return this.char !== null; } });
  Object.defineProperty(NhrReader.prototype, 'inventoryRunning', { get: function () { return this.running; } });
  Object.defineProperty(NhrReader.prototype, 'deviceName', { get: function () { return this.device ? this.device.name : undefined; } });

  /**
   * Pair and connect. Must run from a user gesture when the chooser opens.
   * `preferredDeviceName` reconnects silently to an already-permitted reader
   * when the browser exposes `bluetooth.getDevices()`.
   */
  NhrReader.prototype.connect = async function (opts) {
    opts = opts || {};
    if (!NhrReader.isSupported()) throw new Error('Web Bluetooth is not supported in this browser');
    var nav = navigator;
    await this.teardown();
    this.deliberate = false;

    var device;
    var preferred = (opts.preferredDeviceName || '').trim();
    if (preferred && nav.bluetooth.getDevices) {
      try {
        device = (await nav.bluetooth.getDevices()).filter(function (d) { return d.name === preferred; })[0];
      } catch (e) {
        // Permissions Policy may block getDevices(); fall back to the chooser.
      }
    }
    if (!device) device = await this.choose(nav);

    this.device = device;
    device.addEventListener('gattserverdisconnected', this.onGattDisconnected);
    await this.attach(++this.generation);
    var deviceName = device.name || 'NHR';
    this.emit('connection', { connected: true, deviceName: deviceName });
    return { deviceName: deviceName };
  };

  NhrReader.prototype.disconnect = async function () {
    this.deliberate = true;
    if (this.running) await this.stopInventory().catch(function () {});
    await this.teardown();
    this.emit('connection', { connected: false });
  };

  NhrReader.prototype.startInventory = async function (opts) {
    opts = opts || {};
    if (opts.power !== undefined) await this.setPower(opts.power);
    this.lastHostControl = { running: true, at: Date.now() };
    this.batcher.clear();
    // Set before the write: the first tags can land before it resolves.
    this.running = true;
    try {
      await this.send(Commands.startInventory());
    } catch (err) {
      this.running = false;
      throw err;
    }
  };

  NhrReader.prototype.stopInventory = async function () {
    this.lastHostControl = { running: false, at: Date.now() };
    try {
      await this.send(Commands.stopInventory());
    } finally {
      this.running = false;
      this.batcher.flush();
    }
  };

  /** Deliver the batched reads now (a relaying page calls it on its own tick: see NrnReader.flushTags). */
  NhrReader.prototype.flushTags = function () {
    this.batcher.flush();
  };

  NhrReader.prototype.setPower = async function (dbm) {
    this.power = clampPower(dbm);
    if (this.char) await this.send(Commands.setPower(this.power));
  };

  /** Send any command object, throttled to the firmware's write gap. */
  NhrReader.prototype.send = function (command) {
    var self = this;
    var payload = encodeCommand(command);
    var run = async function () {
      var char = self.char;
      if (!char) throw new Error('NHR reader is not connected');
      var wait = COMMAND_WRITE_GAP_MS - (Date.now() - self.lastWriteAt);
      if (wait > 0) await sleep(wait);
      if (char.properties && char.properties.writeWithoutResponse && char.writeValueWithoutResponse) await char.writeValueWithoutResponse(payload);
      else await char.writeValue(payload);
      self.lastWriteAt = Date.now();
      if (self.opts.log) self.opts.log('tx ' + JSON.stringify(command));
    };
    this.writeQueue = this.writeQueue.catch(function () {}).then(run);
    return this.writeQueue;
  };

  NhrReader.prototype.choose = async function (nav) {
    var optionalServices = [NHR_SERVICE_UUID];
    try {
      return await nav.bluetooth.requestDevice({
        filters: NHR_NAME_PREFIXES.map(function (namePrefix) { return { namePrefix: namePrefix }; }),
        optionalServices: optionalServices,
      });
    } catch (err) {
      // iOS/Bluefy sometimes rejects filter syntax; retry with all devices.
      if (/payload|parse|requestdevice/i.test(String((err && err.message) || err))) {
        return nav.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: optionalServices });
      }
      throw err;
    }
  };

  NhrReader.prototype.attach = async function (gen) {
    var self = this;
    var gatt = this.device && this.device.gatt;
    if (!gatt) throw new Error('Selected device has no GATT server');
    var server = await gatt.connect();
    var service = await server.getPrimaryService(NHR_SERVICE_UUID);
    var char = await service.getCharacteristic(NHR_COMMAND_CHAR_UUID);
    if (gen !== this.generation) throw new Error('Connection superseded');
    await char.startNotifications();
    char.addEventListener('characteristicvaluechanged', this.onNotify);
    this.char = char;
    this.lastWriteAt = 0;
    await this.send(Commands.setPower(this.power)).catch(function (e) {
      if (self.opts.log) self.opts.log('power replay failed: ' + String(e));
    });
  };

  NhrReader.prototype.handleFrame = function (frame) {
    this.emit('frame', frame);
    if (frame.type === 'live_tags') {
      if (this.running) this.batcher.push(frame.tags);
      return;
    }
    if (frame.type !== 'scan_state' || !frame.ok) return;
    var host = this.lastHostControl;
    var fromHost = host !== null && host.running === frame.running && Date.now() - host.at < HOST_ACK_WINDOW_MS;
    if (fromHost) this.lastHostControl = null;
    this.running = frame.running;
    if (!frame.running) this.batcher.flush();
    var origin = fromHost ? 'host' : 'device';
    this.emit('scanState', { running: frame.running, batch: frame.batch, origin: origin });
    if (origin === 'device') this.emit('trigger', { pressed: frame.running });
  };

  NhrReader.prototype.handleDrop = function () {
    // Already down (e.g. a failed reconnect attempt): the running loop owns it.
    if (!this.char) return;
    var wasRunning = this.running;
    this.detachChar();
    this.running = false;
    this.batcher.clear();
    if (this.deliberate || !this.opts.autoReconnect || !this.device) {
      this.emit('connection', { connected: false, error: 'Bluetooth reader disconnected' });
      return;
    }
    if (this.opts.log) this.opts.log('link dropped; reconnecting');
    this.emit('connection', { connected: false, reconnecting: true });
    this.reconnect(++this.generation, wasRunning);
  };

  NhrReader.prototype.reconnect = async function (gen, resume) {
    for (var i = 0; i < RECONNECT_DELAYS_MS.length; i++) {
      await sleep(RECONNECT_DELAYS_MS[i]);
      if (gen !== this.generation || this.deliberate) return;
      try {
        await this.attach(gen);
        this.emit('connection', { connected: true, deviceName: this.deviceName });
        if (resume) await this.startInventory();
        return;
      } catch (err) {
        if (this.opts.log) this.opts.log('reconnect failed: ' + String(err));
      }
    }
    if (gen === this.generation) this.emit('connection', { connected: false, error: 'Reader disconnected; reconnect failed' });
  };

  NhrReader.prototype.detachChar = function () {
    if (this.char) this.char.removeEventListener('characteristicvaluechanged', this.onNotify);
    this.char = null;
    this.writeQueue = Promise.resolve();
  };

  NhrReader.prototype.teardown = async function () {
    this.generation++;
    var char = this.char;
    this.detachChar();
    if (char) await char.stopNotifications().catch(function () {});
    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.onGattDisconnected);
      if (this.device.gatt && this.device.gatt.connected) this.device.gatt.disconnect();
    }
    this.device = null;
    this.running = false;
    this.lastHostControl = null;
    this.batcher.clear();
  };

  /* ------------------------------------------------------------------ */
  /* FakeReader — same interface, no hardware (not part of the SDK)      */
  /* ------------------------------------------------------------------ */
  /**
   * A reader that "sees" the tags you place on it, with an RSSI that falls
   * with distance and rises with transmit power, and drops the link every
   * `dropEveryMs` like the real firmware (~44 s). For trying the pages before
   * the hardware arrives.
   *   fake.place(epc, 'near' | 'far'), fake.lift(epc), fake.clear(), fake.present()
   */
  function FakeReader(options) {
    Emitter.call(this);
    options = options || {};
    this.opts = { log: options.log, dropEveryMs: options.dropEveryMs == null ? 44000 : options.dropEveryMs };
    this.power = clampPower(options.power == null ? 30 : options.power);
    this.char = null;
    this.running = false;
    this.tags = {}; // epc → 'near' | 'far'
    this.timer = null;
    this.dropTimer = null;
    this.total = {};
  }
  FakeReader.prototype = Object.create(Emitter.prototype);
  FakeReader.prototype.constructor = FakeReader;
  FakeReader.kind = 'fake';
  FakeReader.isSupported = function () { return true; };
  Object.defineProperty(FakeReader.prototype, 'connected', { get: function () { return this.char !== null; } });
  Object.defineProperty(FakeReader.prototype, 'inventoryRunning', { get: function () { return this.running; } });
  Object.defineProperty(FakeReader.prototype, 'deviceName', { get: function () { return this.char ? 'NHR-10 (giả lập)' : undefined; } });

  FakeReader.prototype.connect = async function () {
    await sleep(300);
    this.char = {};
    this.scheduleDrop();
    this.emit('connection', { connected: true, deviceName: this.deviceName });
    return { deviceName: this.deviceName };
  };
  FakeReader.prototype.disconnect = async function () {
    this.stopLoop();
    clearTimeout(this.dropTimer);
    this.char = null;
    this.running = false;
    this.emit('connection', { connected: false });
  };
  FakeReader.prototype.scheduleDrop = function () {
    var self = this;
    clearTimeout(this.dropTimer);
    if (!this.opts.dropEveryMs) return;
    this.dropTimer = setTimeout(function () {
      if (!self.char) return;
      var resume = self.running;
      self.stopLoop();
      self.running = false;
      self.char = null;
      self.emit('connection', { connected: false, reconnecting: true });
      setTimeout(function () {
        self.char = {};
        self.emit('connection', { connected: true, deviceName: self.deviceName });
        if (resume) self.startInventory();
        self.scheduleDrop();
      }, 1100);
    }, this.opts.dropEveryMs);
  };
  FakeReader.prototype.startInventory = async function (opts) {
    if (opts && opts.power !== undefined) await this.setPower(opts.power);
    if (!this.char) throw new Error('NHR reader is not connected');
    var self = this;
    this.running = true;
    this.emit('scanState', { running: true, batch: false, origin: 'host' });
    this.stopLoop();
    this.timer = setInterval(function () { self.tick(); }, 100);
  };
  FakeReader.prototype.stopInventory = async function () {
    this.stopLoop();
    this.running = false;
    this.emit('scanState', { running: false, batch: false, origin: 'host' });
  };
  FakeReader.prototype.stopLoop = function () {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  };
  FakeReader.prototype.setPower = async function (dbm) { this.power = clampPower(dbm); };
  FakeReader.prototype.send = async function () {};
  /** Like the desktop pad's write (public/nrn-reader.js): the matching near tag gets the new EPC. */
  FakeReader.prototype.writeEpc = async function (newEpc, opts) {
    opts = opts || {};
    await sleep(400);
    var near = Object.keys(this.tags).filter(function (e) { return this.tags[e] === 'near'; }, this);
    var target = opts.matchEpc ? (near.indexOf(String(opts.matchEpc).toUpperCase()) >= 0 ? String(opts.matchEpc).toUpperCase() : null) : near.length === 1 ? near[0] : null;
    if (!target) return { ok: false, code: 0x02, message: 'Không khớp thẻ cần ghi' };
    delete this.tags[target];
    this.tags[String(newEpc).toUpperCase()] = 'near';
    if (this.opts.log) this.opts.log('(giả lập) Ghi EPC ' + newEpc + ' lên thẻ ' + target);
    return { ok: true, code: 0, message: 'Ghi thành công' };
  };
  FakeReader.prototype.place = function (epc, where) { this.tags[String(epc).toUpperCase()] = where === 'far' ? 'far' : 'near'; };
  FakeReader.prototype.lift = function (epc) { delete this.tags[String(epc).toUpperCase()]; };
  FakeReader.prototype.clear = function () { this.tags = {}; };
  FakeReader.prototype.present = function () { return Object.keys(this.tags); };
  FakeReader.prototype.tick = function () {
    var self = this;
    var out = [];
    Object.keys(this.tags).forEach(function (epc) {
      // ~ −46 dBm on the tray and −74 dBm a metre away at 10 dBm; +1.5 dB per dBm of power.
      var base = self.tags[epc] === 'far' ? -74 : -46;
      var rssi = Math.round(base + (self.power - 10) * 1.5 + (Math.random() * 6 - 3));
      if (rssi < -84 || Math.random() < 0.15) return; // below the reader's sensitivity, or a missed read
      self.total[epc] = (self.total[epc] || 0) + 1;
      out.push({ epc: epc, rssi: Math.max(-100, Math.min(-30, rssi)), count: 1, total: self.total[epc], antenna: 1 });
    });
    if (out.length) this.emit('tags', out);
  };

  return {
    NHR_SERVICE_UUID: NHR_SERVICE_UUID,
    NHR_COMMAND_CHAR_UUID: NHR_COMMAND_CHAR_UUID,
    NHR_NAME_PREFIXES: NHR_NAME_PREFIXES,
    COMMAND_WRITE_GAP_MS: COMMAND_WRITE_GAP_MS,
    MIN_POWER_DBM: MIN_POWER_DBM,
    MAX_POWER_DBM: MAX_POWER_DBM,
    Commands: Commands,
    clampPower: clampPower,
    encodeCommand: encodeCommand,
    rssiToDbm: rssiToDbm,
    decodeFrame: decodeFrame,
    decodeBinaryLiveTags: decodeBinaryLiveTags,
    isSuccessfulAck: isSuccessfulAck,
    TagBatcher: TagBatcher,
    NhrReader: NhrReader,
    FakeReader: FakeReader,
  };
});
