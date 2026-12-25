/**
 * Minimal zero-dependency RFC 6455 WebSocket server for localhost browser relays.
 * Supports masked client frames (7/16/64-bit lengths), continuation frames,
 * text messages, RFC 6455 ping/pong keepalive, and clean close handshakes.
 */
import crypto from "node:crypto";
import { EventEmitter } from "node:events";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

function encodeFrame(opcode, payloadBuf = Buffer.alloc(0)) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

export class LocalWebSocket extends EventEmitter {
  constructor(socket, { maxPayload = 16 * 1024 * 1024 } = {}) {
    super();
    this.socket = socket;
    this.maxPayload = maxPayload;
    this.readyState = 1; // OPEN
    this._buf = Buffer.alloc(0);
    this._fragOpcode = null;
    this._fragChunks = [];
    this._fragBytes = 0;

    socket.on("data", (chunk) => this._onData(chunk));
    socket.on("close", () => this._finishClose());
    socket.on("error", () => this._finishClose());
  }

  _finishClose() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit("close");
  }

  _fail(code = 1002) {
    try {
      const b = Buffer.alloc(2);
      b.writeUInt16BE(code, 0);
      this.socket.write(encodeFrame(0x8, b));
    } catch {}
    this.terminate();
  }

  _onData(chunk) {
    this._buf = this._buf.length ? Buffer.concat([this._buf, chunk]) : chunk;
    while (this._buf.length >= 2) {
      const b0 = this._buf[0];
      const b1 = this._buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (!masked) {
        this._fail(1002);
        return;
      }
      if (payloadLen === 126) {
        if (this._buf.length < offset + 2) return;
        payloadLen = this._buf.readUInt16BE(offset);
        offset += 2;
      } else if (payloadLen === 127) {
        if (this._buf.length < offset + 8) return;
        const big = this._buf.readBigUInt64BE(offset);
        if (big > BigInt(this.maxPayload)) {
          this._fail(1009);
          return;
        }
        payloadLen = Number(big);
        offset += 8;
      }
      if (payloadLen > this.maxPayload) {
        this._fail(1009);
        return;
      }
      if (this._buf.length < offset + 4 + payloadLen) return;

      const mask = this._buf.subarray(offset, offset + 4);
      offset += 4;
      const payload = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = this._buf[offset + i] ^ mask[i & 3];
      }
      this._buf = this._buf.subarray(offset + payloadLen);

      if (opcode === 0x8) {
        try {
          this.socket.write(encodeFrame(0x8, payload.subarray(0, 2)));
        } catch {}
        this.terminate();
        return;
      }
      if (opcode === 0x9) {
        try {
          this.socket.write(encodeFrame(0xa, payload));
        } catch {}
        this.emit("ping", payload);
        continue;
      }
      if (opcode === 0xa) {
        this.emit("pong", payload);
        continue;
      }
      if (opcode === 0x1 || opcode === 0x2) {
        if (fin) {
          this.emit("message", payload);
        } else {
          this._fragOpcode = opcode;
          this._fragChunks = [payload];
          this._fragBytes = payload.length;
        }
      } else if (opcode === 0x0 && this._fragOpcode !== null) {
        this._fragBytes += payload.length;
        if (this._fragBytes > this.maxPayload) {
          this._fail(1009);
          return;
        }
        this._fragChunks.push(payload);
        if (fin) {
          const merged = Buffer.concat(this._fragChunks);
          this._fragOpcode = null;
          this._fragChunks = [];
          this._fragBytes = 0;
          this.emit("message", merged);
        }
      }
    }
  }

  send(data, cb) {
    if (this.readyState !== 1) {
      const err = new Error("WebSocket is not open");
      if (cb) cb(err);
      return;
    }
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), "utf8");
    this.socket.write(encodeFrame(0x1, buf), cb);
  }

  ping(data = "") {
    if (this.readyState !== 1) return;
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), "utf8");
    this.socket.write(encodeFrame(0x9, buf));
  }

  close() {
    if (this.readyState === 3) return;
    try {
      this.socket.write(encodeFrame(0x8));
    } catch {}
    this.terminate();
  }

  terminate() {
    try {
      this.socket.destroy();
    } catch {}
    this._finishClose();
  }
}

export function upgradeWebSocket(req, socket, head, options = {}) {
  const key = req.headers["sec-websocket-key"];
  if (!key || typeof key !== "string") {
    socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
    socket.destroy();
    return null;
  }
  const accept = crypto
    .createHash("sha1")
    .update(key.trim() + WS_GUID)
    .digest("base64");
  socket.write(
    [
      "HTTP/1.1 101 Switching Protocols",
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Accept: ${accept}`,
      "",
      "",
    ].join("\r\n"),
  );
  const ws = new LocalWebSocket(socket, options);
  if (head && head.length > 0) ws._onData(head);
  return ws;
}
