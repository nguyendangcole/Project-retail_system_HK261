#!/usr/bin/env node
/**
 * npm run test:rfid — checks public/nhr-reader.js against the official NHR
 * test vectors (scripts/testdata/nhr-frames.json, copied from
 * Nextwaves-Industries/nextwaves-sdk sdk/nhr/testdata/frames.json, MIT), plus
 * the batcher and the fake reader. No hardware, no server.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const sdk = require('../public/nhr-reader.js');
const vectors = JSON.parse(readFileSync(new URL('./testdata/nhr-frames.json', import.meta.url), 'utf8'));

let passed = 0;
const failures = [];
function check(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
}
const hex = (s) => Uint8Array.from((s.replace(/\s+/g, '').match(/../g) ?? []).map((b) => parseInt(b, 16)));
const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj[k]]));

for (const v of vectors.binary_live_tags) {
  check(`binary: ${v.name}`, () => {
    const got = sdk.decodeBinaryLiveTags(hex(v.hex));
    if (v.expect === null) return assert.equal(got, null);
    assert.equal(got.seq, v.expect.seq);
    assert.deepEqual(got.tags.map((t) => pick(t, ['epc', 'rssi', 'count', 'total'])), v.expect.tags);
    const frame = sdk.decodeFrame(hex(v.hex));
    assert.equal(frame.type, 'live_tags');
  });
}
for (const v of vectors.json_frames) {
  check(`json: ${v.name}`, () => {
    const frame = sdk.decodeFrame(new TextEncoder().encode(v.json));
    for (const [k, want] of Object.entries(v.expect)) assert.deepEqual(frame[k], want, k);
  });
}
for (const v of vectors.unknown) check(`unknown: ${v.name}`, () => assert.equal(sdk.decodeFrame(hex(v.hex)).type, 'unknown'));
for (const v of vectors.commands) {
  check(`command: ${v.name}`, () => assert.equal(new TextDecoder().decode(sdk.encodeCommand(v.command)), v.wire));
}
for (const v of vectors.power_clamp) check(`power ${v.in}`, () => assert.equal(sdk.clampPower(v.in), v.out));
for (const v of vectors.rssi) check(`rssi ${v.raw}`, () => assert.equal(sdk.rssiToDbm(v.raw), v.dbm));

check('batcher sums counts per EPC', () => {
  const out = [];
  const b = new sdk.TagBatcher((tags) => out.push(tags), 0);
  b.intervalMs = 1000; // hold, then flush by hand
  b.push([{ epc: 'AA', rssi: -50, count: 2, total: 2, antenna: 1 }]);
  b.push([{ epc: 'AA', rssi: -48, count: 3, total: 5, antenna: 1 }, { epc: 'BB', rssi: -60, count: 1, total: 1, antenna: 1 }]);
  b.flush();
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].map((t) => [t.epc, t.count, t.rssi]), [['AA', 5, -48], ['BB', 1, -60]]);
});

check('NhrReader reports Web Bluetooth missing in Node', () => assert.equal(sdk.NhrReader.isSupported(), typeof navigator !== 'undefined' && 'bluetooth' in navigator));

// The fake reader: near tags read strong, far ones weak and gone at low power.
const fake = new sdk.FakeReader({ power: 10, dropEveryMs: 0 });
await fake.connect();
const reads = [];
fake.on('tags', (tags) => reads.push(...tags));
fake.place('E2801170000002000000AAAA', 'near');
fake.place('E2801170000002000000BBBB', 'far');
await fake.startInventory();
await new Promise((r) => setTimeout(r, 1200));
await fake.stopInventory();
check('fake reader: near tag is strong', () => {
  const near = reads.filter((t) => t.epc.endsWith('AAAA'));
  assert.ok(near.length > 5, `only ${near.length} reads`);
  assert.ok(near.every((t) => t.rssi >= -52), `rssi ${near.map((t) => t.rssi)}`);
});
check('fake reader: far tag is weak', () => {
  const far = reads.filter((t) => t.epc.endsWith('BBBB'));
  assert.ok(far.length > 0 && far.every((t) => t.rssi <= -66));
});
await fake.setPower(0);
reads.length = 0;
await fake.startInventory();
await new Promise((r) => setTimeout(r, 600));
await fake.disconnect();
check('fake reader: at 0 dBm the far tag drops out', () => assert.equal(reads.filter((t) => t.epc.endsWith('BBBB')).length, 0));

/* ------------------------------------------------------------------ */
/* NRN desktop reader (public/nrn-reader.js) — official fixtures from   */
/* sdk/nation/testdata, copied to scripts/testdata/nrn (MIT)            */
/* ------------------------------------------------------------------ */
const nrn = require('../public/nrn-reader.js');
const NRN_DIR = new URL('./testdata/nrn/', import.meta.url);
const fixture = (name) => readFileSync(new URL(name, NRN_DIR), 'utf8').trim();
const crcVectors = JSON.parse(readFileSync(new URL('crc_vectors.json', NRN_DIR), 'utf8'));
const rssiVectors = JSON.parse(readFileSync(new URL('rssi_vectors.json', NRN_DIR), 'utf8'));

for (const [set, poly] of [['crc_poly_1021_init_0000', nrn.POLY_A], ['crc_poly_8005_init_0000', nrn.POLY_B]]) {
  for (const v of crcVectors[set]) check(`nrn crc ${poly.toString(16)} ${v.name}`, () => assert.equal(nrn.crc16(hex(v.input_hex), poly).toString(16).toUpperCase().padStart(4, '0'), v.expected_crc_hex));
}
for (const v of rssiVectors.vectors) check(`nrn rssi ${v.raw}`, () => assert.equal(nrn.rssiToDbm(v.raw), v.dbm));
for (const [suffix, poly] of [['crc1021', nrn.POLY_A], ['crc8005', nrn.POLY_B]]) {
  check(`nrn build query_info ${suffix}`, () => assert.equal(nrn.toHex(nrn.buildFrame(nrn.MID.QUERY_INFO, null, poly)), fixture(`query_info_request.${suffix}.hex`)));
  check(`nrn build stop ${suffix}`, () => assert.equal(nrn.toHex(nrn.buildFrame(nrn.MID.STOP_INVENTORY, null, poly)), fixture(`stop_inventory_request.${suffix}.hex`)));
  check(`nrn build read_epc ${suffix}`, () => assert.equal(nrn.toHex(nrn.buildFrame(nrn.MID.READ_EPC_TAG, hex('0000000101'), poly)), fixture(`read_epc_tag_request.${suffix}.hex`)));
  check(`nrn parse tag notification ${suffix}`, () => {
    const f = nrn.parseFrame(hex(fixture(`tag_notification.${suffix}.hex`)));
    assert.ok(f && f.notify && f.poly === poly);
    const tag = nrn.parseEpc(f.data);
    assert.equal(tag.epc, '3000112233445566');
    assert.equal(tag.pc, '3000');
    assert.equal(tag.antenna, 1);
    assert.equal(tag.rssi, -65);
    assert.equal(tag.frequency, 920.532);
  });
  check(`nrn parse query_info response ${suffix}`, () => {
    const f = nrn.parseFrame(hex(fixture(`query_info_response.${suffix}.hex`)));
    assert.equal(nrn.parseInfo(f.data).serial_number, 'NRN00001');
  });
}
check('nrn stream split: two frames, noise and a partial tail', () => {
  const a = hex(fixture('tag_notification.crc1021.hex'));
  const b = hex(fixture('error_notification.crc1021.hex'));
  const stream = Uint8Array.from([0x00, 0x5a, 0x13, ...a, ...b, ...a.slice(0, 7)]);
  const r = nrn.extractFrames(stream);
  assert.equal(r.frames.length, 2);
  assert.equal(r.rest.length, 7);
});
check('nrn tag without RSSI keeps rssi null (threshold must not drop it)', () => {
  const tag = nrn.parseEpc(hex('000C' + 'E28011700000020A1B2C3D4E' + '3000' + '01'));
  assert.equal(tag.epc, 'E28011700000020A1B2C3D4E');
  assert.equal(tag.rssi, null);
});
check('nrn bad CRC is rejected', () => {
  const a = hex(fixture('tag_notification.crc1021.hex'));
  a[a.length - 1] ^= 0xff;
  assert.equal(nrn.parseFrame(a), null);
});
check('nrn write payload (PC + EPC from word 1, match on word 2)', () => {
  const p = nrn.toHex(nrn.buildWritePayload('4D4F44410000002A00000001', { matchEpc: 'E28011700000020A1B2C3D4E' }));
  // mask 00000001 · area 01 · start 0001 · len 000E · PC 3000 · EPC · PID 01 len 0010 · area 01 start 0002 bits 60 · match EPC
  assert.equal(p, '00000001' + '01' + '0001' + '000E' + '3000' + '4D4F44410000002A00000001' + '01' + '0010' + '01' + '0002' + '60' + 'E28011700000020A1B2C3D4E');
});
check('nrn write payload refuses odd-length EPC', () => assert.throws(() => nrn.buildWritePayload('ABC')));

/* An emulated NRN reader on a fake Web Serial port: init, power, inventory, write, verify. */
{
  const mk = (category, mid, data, notify = false) => {
    const f = nrn.buildFrame((category << 8) | mid, Uint8Array.from(data));
    if (notify) {
      f[3] |= 0x10; // notify bit (bit 12 of the PCW)
      const crc = nrn.crc16(f.subarray(1, f.length - 2), nrn.POLY_A);
      f[f.length - 2] = crc >> 8;
      f[f.length - 1] = crc & 0xff;
    }
    return f;
  };
  let epcOnPad = 'E28011700000020A1B2C3D4E';
  let inventory = null;
  let toHost;
  const device = {
    readable: new ReadableStream({ start: (c) => { toHost = c; } }),
    writable: new WritableStream({
      write(chunk) {
        const f = nrn.parseFrame(chunk);
        if (!f) return;
        const key = ((f.category & 0x0f) << 8) | f.mid;
        if (key === 0x02ff) {
          clearInterval(inventory);
          inventory = null;
          toHost.enqueue(mk(0x02, 0xff, [0x00]));
        } else if (key === 0x0100) toHost.enqueue(hex(fixture('query_info_response.crc1021.hex')));
        else if (f.category === 0x10 && f.mid === 0x00) toHost.enqueue(mk(0x10, 0x00, [30, 0, 1]));
        else if (key === 0x0201) toHost.enqueue(mk(0x02, 0x01, [0x00]));
        else if (key === 0x0210) {
          toHost.enqueue(mk(0x02, 0x10, [0x00]));
          inventory = setInterval(() => {
            const e = hex(epcOnPad);
            toHost.enqueue(mk(0x02, 0x00, [0, e.length, ...e, 0x30, 0x00, 0x01, 0x01, 0xc8], true));
          }, 30);
        } else if (key === 0x0211) {
          // Data starts after mask(4) area(1) start(2) len(2): PC(2) + EPC.
          const len = (f.data[7] << 8) | f.data[8];
          epcOnPad = nrn.toHex(f.data.subarray(11, 9 + len));
          toHost.enqueue(mk(0x02, 0x11, [0x00]));
        }
      },
    }),
    open: async () => {},
    close: async () => {},
    getInfo: () => ({ usbVendorId: 0x10c4, usbProductId: 0xea60 }),
  };
  const serial = { getPorts: async () => [device], requestPort: async () => device, addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(globalThis.navigator, 'serial', { value: serial, configurable: true });

  const r = new nrn.NrnReader({ power: 12, batchIntervalMs: 50 });
  const seen = [];
  r.on('tags', (tags) => seen.push(...tags));
  try {
    const { deviceName } = await r.connect();
    check('nrn emulated: connects and reads the serial number', () => assert.match(deviceName, /NRN00001/));
    await r.startInventory();
    await new Promise((res) => setTimeout(res, 300));
    check('nrn emulated: reads the tag with RSSI', () => {
      assert.ok(seen.some((t) => t.epc === 'E28011700000020A1B2C3D4E'));
      assert.equal(seen[0].rssi, -45);
    });
    const res = await r.writeEpc('4D4F44410000002A00000001', { matchEpc: 'E28011700000020A1B2C3D4E' });
    check('nrn emulated: write succeeds', () => assert.equal(res.ok, true, res.message));
    seen.length = 0;
    await new Promise((res2) => setTimeout(res2, 300));
    check('nrn emulated: inventory resumes and sees the new EPC', () => assert.ok(seen.some((t) => t.epc === '4D4F44410000002A00000001')));
    await r.disconnect();
  } catch (err) {
    failures.push('nrn emulated: ' + err.message);
  }
}

if (failures.length) {
  console.error(`✗ ${failures.length} failed, ${passed} passed\n  ` + failures.join('\n  '));
  process.exit(1);
}
console.log(`✓ ${passed} RFID checks passed (NHR + NRN protocol vectors, emulated USB reader, batcher, fake reader)`);
