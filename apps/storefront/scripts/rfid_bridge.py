"""RFID bridge for the in-store kiosk (spec: docs/architecture/rfid_self_scan_kiosk.md, sections 4.2 and 6.3).

Reads a UHF reader on a serial port and streams what it reads, with signal
strength, to the kiosk page over a WebSocket on localhost:

    python scripts/rfid_bridge.py                 # finds the reader (CP210x USB-UART) by itself
    python scripts/rfid_bridge.py --port COM5 --protocol a0 --baud 115200

then open http://localhost:3000/kiosk?bridge=1 (add &log=1 for the reader log).

Messages to the page:  {"type": "status", "reader": "connected" | "disconnected", "model": ...}
                       {"type": "tags", "tags": [{"epc", "rssi", "antenna", "seen"}]}
From the page:         {"type": "start"} / {"type": "stop"}

Read-only by design: it sends only "who are you" and inventory commands, never
a command that writes, locks or kills a tag, and never changes reader settings.
Standard library + pyserial (pure Python), so nothing native has to load.
"""
import argparse
import asyncio
import base64
import hashlib
import json
import struct
import sys
import threading
import time

import serial
import serial.tools.list_ports

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def hexs(b):
    return " ".join(f"{x:02X}" for x in b)


# --------------------------------------------------------------------------
# Reader protocols: each knows how to ask "who are you", how to run one
# inventory round and how to cut tag reads out of the reply bytes.
# --------------------------------------------------------------------------

class A0:
    """R2000-family serial protocol: A0 len addr cmd data check (two's complement sum)."""

    name = "a0"

    @staticmethod
    def frame(cmd, data=b"", addr=0x01):
        body = bytes([0xA0, len(data) + 3, addr, cmd]) + data
        return body + bytes([(-sum(body)) & 0xFF])

    def hello(self):
        return self.frame(0x72, addr=0xFF)  # get firmware version

    def inventory(self):
        return self.frame(0x89, b"\x01")  # real-time inventory, 1 round

    def parse(self, buf):
        """→ (tags, info, rest)."""
        tags, info = [], None
        while True:
            i = buf.find(b"\xA0")
            if i < 0:
                return tags, info, b""
            buf = buf[i:]
            if len(buf) < 2:
                return tags, info, buf
            n = buf[1]
            if len(buf) < n + 2:
                return tags, info, buf
            f, buf = buf[: n + 2], buf[n + 2 :]
            if (sum(f[:-1]) + f[-1]) & 0xFF:
                buf = f[1:] + buf  # bad checksum: resync after this A0
                continue
            cmd, data = f[3], f[4:-1]
            if cmd == 0x72 and len(data) >= 2:
                info = f"firmware {data[0]}.{data[1]}"
            elif cmd == 0x89 and len(data) >= 5 and n not in (0x04, 0x0A):
                # FreqAnt, PC(2), EPC(n), RSSI
                epc, rssi = data[3:-1], data[-1]
                tags.append({"epc": epc.hex().upper(), "rssi": (rssi & 0x7F) - 129, "antenna": (data[0] & 0x03) + 1, "raw_rssi": rssi})


class BB:
    """Magic RF style (M100 / R200 modules): BB type cmd lenH lenL data checksum 7E."""

    name = "bb"

    @staticmethod
    def frame(cmd, data=b""):
        body = bytes([0x00, cmd, len(data) >> 8, len(data) & 0xFF]) + data
        return b"\xBB" + body + bytes([sum(body) & 0xFF]) + b"\x7E"

    def hello(self):
        return self.frame(0x03, b"\x00")  # hardware version

    def inventory(self):
        return self.frame(0x22)  # single poll

    def parse(self, buf):
        tags, info = [], None
        while True:
            i = buf.find(b"\xBB")
            if i < 0:
                return tags, info, b""
            buf = buf[i:]
            if len(buf) < 7:
                return tags, info, buf
            n = (buf[3] << 8) | buf[4]
            if len(buf) < n + 7:
                return tags, info, buf
            f, buf = buf[: n + 7], buf[n + 7 :]
            if f[-1] != 0x7E or (sum(f[1:-2]) & 0xFF) != f[-2]:
                buf = f[1:] + buf
                continue
            kind, cmd, data = f[1], f[2], f[5:-2]
            if cmd == 0x03 and kind == 0x01:
                info = "hardware " + data[1:].decode("ascii", "replace")
            elif cmd == 0x22 and kind == 0x02 and len(data) >= 5:
                rssi = struct.unpack("b", data[:1])[0]  # signed dBm
                tags.append({"epc": data[3:-2].hex().upper(), "rssi": rssi, "antenna": 1, "raw_rssi": data[0]})


class CF:
    """UHFReader18/288 style: len addr cmd data CRC-16/MCRF4XX (LSB first). Reports no RSSI."""

    name = "cf"

    @staticmethod
    def crc(data):
        c = 0xFFFF
        for b in data:
            c ^= b
            for _ in range(8):
                c = (c >> 1) ^ 0x8408 if c & 1 else c >> 1
        return c

    def frame(self, cmd, data=b"", addr=0xFF):
        body = bytes([len(data) + 4, addr, cmd]) + data
        c = self.crc(body)
        return body + bytes([c & 0xFF, c >> 8])

    def hello(self):
        return self.frame(0x21)  # reader information

    def inventory(self):
        return self.frame(0x01)  # EPC C1G2 inventory

    def parse(self, buf):
        tags, info = [], None
        while len(buf) >= 5:
            n = buf[0]
            if n < 4:
                buf = buf[1:]
                continue
            if len(buf) < n + 1:
                break
            f = buf[: n + 1]
            if self.crc(f[:-2]) != (f[-2] | (f[-1] << 8)):
                buf = buf[1:]
                continue
            buf = buf[n + 1 :]
            cmd, status, data = f[2], f[3], f[4:-2]
            if cmd == 0x21 and status == 0 and len(data) >= 2:
                info = f"version {data[0]}.{data[1]}"
            elif cmd == 0x01 and status in (0x01, 0x02, 0x03, 0x04) and data:
                count, j = data[0], 1
                for _ in range(count):
                    if j >= len(data):
                        break
                    ln = data[j]
                    tags.append({"epc": data[j + 1 : j + 1 + ln].hex().upper(), "rssi": None, "antenna": 1})
                    j += 1 + ln
        return tags, info, buf


PROTOCOLS = {"a0": A0, "bb": BB, "cf": CF}
BAUDS = [115200, 57600, 38400, 9600]


def find_port():
    ports = list(serial.tools.list_ports.comports())
    for p in ports:  # CP210x USB-UART first (the Nextwaves desktop reader)
        if p.vid == 0x10C4:
            return p.device
    return ports[0].device if len(ports) == 1 else None


def detect(port, protocol=None, baud=None):
    """Try protocol × baud until the reader answers 'who are you' (or an inventory)."""
    for b in [baud] if baud else BAUDS:
        for key in [protocol] if protocol else list(PROTOCOLS):
            proto = PROTOCOLS[key]()
            try:
                s = serial.Serial(port, b, timeout=0.05)
            except serial.SerialException as e:
                sys.exit(f"Cannot open {port}: {e}")
            try:
                for probe in (proto.hello(), proto.inventory()):
                    s.reset_input_buffer()
                    s.write(probe)
                    got, t = b"", time.time()
                    while time.time() - t < 0.5:
                        got += s.read(512)
                    tags, info, _ = proto.parse(got)
                    if info or tags:
                        return key, b, info or "answered an inventory"
            finally:
                s.close()
    return None


# --------------------------------------------------------------------------
# Minimal WebSocket server (RFC 6455): text frames, ping, close.
# --------------------------------------------------------------------------

class Hub:
    def __init__(self):
        self.clients = set()
        self.running = True
        self.status = {"type": "status", "reader": "disconnected"}

    async def handle(self, reader, writer):
        try:
            head = await reader.readuntil(b"\r\n\r\n")
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError):
            writer.close()
            return
        key = None
        for line in head.decode("latin-1").split("\r\n"):
            if line.lower().startswith("sec-websocket-key:"):
                key = line.split(":", 1)[1].strip()
        if not key:
            writer.write(b"HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\n\r\n")
            writer.close()
            return
        accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode()).digest()).decode()
        writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                      f"Sec-WebSocket-Accept: {accept}\r\n\r\n").encode())
        self.clients.add(writer)
        print("kiosk page connected")
        self.send(writer, self.status)
        try:
            while True:
                op, payload = await self.read_frame(reader)
                if op == 8:
                    break
                if op == 9:
                    writer.write(bytes([0x8A, len(payload)]) + payload)
                elif op == 1:
                    try:
                        msg = json.loads(payload.decode("utf-8"))
                    except ValueError:
                        continue
                    if msg.get("type") in ("start", "stop"):
                        self.running = msg["type"] == "start"
        except (asyncio.IncompleteReadError, ConnectionError):
            pass
        finally:
            self.clients.discard(writer)
            writer.close()
            print("kiosk page disconnected")

    @staticmethod
    async def read_frame(reader):
        b1, b2 = await reader.readexactly(2)
        n = b2 & 0x7F
        if n == 126:
            n = struct.unpack(">H", await reader.readexactly(2))[0]
        elif n == 127:
            n = struct.unpack(">Q", await reader.readexactly(8))[0]
        mask = await reader.readexactly(4) if b2 & 0x80 else b"\0\0\0\0"
        data = await reader.readexactly(n)
        return b1 & 0x0F, bytes(x ^ mask[i % 4] for i, x in enumerate(data))

    @staticmethod
    def send(writer, obj):
        data = json.dumps(obj).encode("utf-8")
        n = len(data)
        head = bytes([0x81, n]) if n < 126 else bytes([0x81, 126]) + struct.pack(">H", n) if n < 65536 else bytes([0x81, 127]) + struct.pack(">Q", n)
        try:
            writer.write(head + data)
        except ConnectionError:
            pass

    def broadcast(self, obj):
        if obj.get("type") == "status":
            self.status = obj
        for w in list(self.clients):
            self.send(w, obj)


# --------------------------------------------------------------------------
# Inventory loop (thread) → hub (asyncio)
# --------------------------------------------------------------------------

def inventory_loop(port, key, baud, model, hub, loop, quiet):
    proto = PROTOCOLS[key]()
    say = lambda obj: loop.call_soon_threadsafe(hub.broadcast, obj)
    while True:
        try:
            s = serial.Serial(port, baud, timeout=0.02)
        except serial.SerialException as e:
            say({"type": "status", "reader": "disconnected"})
            print(f"reader not available ({e}); retrying...")
            time.sleep(2)
            continue
        say({"type": "status", "reader": "connected", "model": model})
        print(f"reading {port} @ {baud} ({key}, {model})")
        buf, last_print = b"", 0
        try:
            while True:
                if not hub.running:
                    time.sleep(0.1)
                    continue
                s.write(proto.inventory())
                t = time.time()
                while time.time() - t < 0.12:
                    buf += s.read(1024)
                tags, _, buf = proto.parse(buf)
                if not tags:
                    continue
                now = int(time.time() * 1000)
                seen = {}
                for tag in tags:
                    if tag["epc"] and (tag["epc"] not in seen or (tag["rssi"] or -999) > (seen[tag["epc"]]["rssi"] or -999)):
                        seen[tag["epc"]] = {"epc": tag["epc"], "rssi": tag["rssi"], "antenna": tag["antenna"], "seen": now}
                say({"type": "tags", "tags": list(seen.values())})
                if not quiet and time.time() - last_print > 0.5:
                    last_print = time.time()
                    print("  " + "   ".join(f"{t['epc']} {t['rssi'] if t['rssi'] is not None else '?'} dBm" for t in seen.values()))
        except serial.SerialException as e:
            print(f"reader lost ({e})")
            say({"type": "status", "reader": "disconnected"})
            s.close()
            time.sleep(1)


async def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--port", help="serial port, e.g. COM5 (default: the CP210x reader)")
    ap.add_argument("--protocol", choices=sorted(PROTOCOLS), help="reader protocol (default: detect)")
    ap.add_argument("--baud", type=int, help="baud rate (default: detect)")
    ap.add_argument("--host", default="127.0.0.1", help="WebSocket address (default: localhost only)")
    ap.add_argument("--ws-port", type=int, default=8765)
    ap.add_argument("--quiet", action="store_true", help="don't print reads")
    args = ap.parse_args()

    port = args.port or find_port()
    if not port:
        sys.exit("No reader found. Is the CP210x driver installed? Pass --port COMx.")
    print(f"looking for the reader on {port}...")
    found = detect(port, args.protocol, args.baud)
    if not found:
        sys.exit(f"The reader on {port} did not answer in any known protocol ({', '.join(PROTOCOLS)}).")
    key, baud, model = found
    print(f"found: protocol {key}, {baud} baud, {model}")

    hub = Hub()
    loop = asyncio.get_running_loop()
    threading.Thread(target=inventory_loop, args=(port, key, baud, model, hub, loop, args.quiet), daemon=True).start()
    server = await asyncio.start_server(hub.handle, args.host, args.ws_port)
    print(f"bridge on ws://{args.host}:{args.ws_port}  ->  open /kiosk?bridge=1&log=1")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
