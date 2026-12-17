'use strict';
/* Minimal RFC6455 WebSocket server on top of node:http — zero dependencies.
 * Supports: handshake, masked client frames, fragmentation, ping/pong, close.
 * Text frames only (JSON payloads). */
const crypto = require('crypto');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const OP = { CONT: 0x0, TEXT: 0x1, BIN: 0x2, CLOSE: 0x8, PING: 0x9, PONG: 0xA };

function acceptKey(key) {
  return crypto.createHash('sha1').update(key + GUID).digest('base64');
}

/** Encode one server->client frame (unmasked). */
function encodeFrame(opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | opcode; // FIN set
  return Buffer.concat([header, payload]);
}

class WSConnection {
  constructor(socket) {
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.fragments = [];
    this.fragOpcode = 0;
    this.alive = true;
    this.onmessage = null;
    this.onclose = null;
    this.pingTimer = setInterval(() => this.ping(), 25000);
    socket.on('data', (d) => this._onData(d));
    socket.on('close', () => this._closed());
    socket.on('error', () => this._closed());
  }

  _closed() {
    if (!this.alive) return;
    this.alive = false;
    clearInterval(this.pingTimer);
    if (this.onclose) this.onclose();
  }

  _onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    while (true) {
      const frame = this._readFrame();
      if (!frame) break;
      this._handleFrame(frame);
      if (!this.alive) break;
    }
  }

  _readFrame() {
    const b = this.buf;
    if (b.length < 2) return null;
    const fin = (b[0] & 0x80) !== 0;
    const opcode = b[0] & 0x0f;
    const masked = (b[1] & 0x80) !== 0;
    let len = b[1] & 0x7f;
    let off = 2;
    if (len === 126) {
      if (b.length < 4) return null;
      len = b.readUInt16BE(2);
      off = 4;
    } else if (len === 127) {
      if (b.length < 10) return null;
      len = Number(b.readBigUInt64BE(2));
      off = 10;
    }
    let mask = null;
    if (masked) {
      if (b.length < off + 4) return null;
      mask = b.subarray(off, off + 4);
      off += 4;
    }
    if (b.length < off + len) return null;
    let payload = b.subarray(off, off + len);
    if (mask) {
      payload = Buffer.from(payload); // unshare before mutating
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
    }
    this.buf = b.subarray(off + len);
    return { fin, opcode, payload };
  }

  _handleFrame({ fin, opcode, payload }) {
    switch (opcode) {
      case OP.TEXT:
      case OP.CONT: {
        if (!fin) {
          this.fragments.push(payload);
          if (opcode === OP.TEXT) this.fragOpcode = OP.TEXT;
          return;
        }
        let full = payload;
        if (this.fragments.length) {
          this.fragments.push(payload);
          full = Buffer.concat(this.fragments);
          this.fragments = [];
        }
        if (this.onmessage) this.onmessage(full.toString('utf8'));
        return;
      }
      case OP.PING:
        this.socket.write(encodeFrame(OP.PONG, payload));
        return;
      case OP.PONG:
        return; // keepalive answered
      case OP.CLOSE:
        try { this.socket.write(encodeFrame(OP.CLOSE, payload)); } catch (e) { /* already gone */ }
        this.socket.end();
        this._closed();
        return;
      default:
        return;
    }
  }

  ping() {
    if (this.alive && !this.socket.destroyed) {
      try { this.socket.write(encodeFrame(OP.PING, Buffer.alloc(0))); } catch (e) { /* ignore */ }
    }
  }

  send(str) {
    if (!this.alive) return;
    try { this.socket.write(encodeFrame(OP.TEXT, Buffer.from(str, 'utf8'))); } catch (e) { /* ignore */ }
  }

  close(code = 1000) {
    if (!this.alive) return;
    const b = Buffer.alloc(2);
    b.writeUInt16BE(code, 0);
    try { this.socket.write(encodeFrame(OP.CLOSE, b)); } catch (e) { /* ignore */ }
    this.socket.end();
    this._closed();
  }
}

/** Attach WebSocket upgrade handling to an http.Server. */
function attachWS(httpServer, path, onConnection) {
  httpServer.on('upgrade', (req, socket, head) => {
    const url = (req.url || '').split('?')[0];
    if (url !== path) { socket.destroy(); return; }
    const key = req.headers['sec-websocket-key'];
    if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') { socket.destroy(); return; }
    const headers = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey(key)}`,
      '\r\n',
    ].join('\r\n');
    socket.write(headers);
    socket.setNoDelay(true);
    const conn = new WSConnection(socket);
    if (head && head.length) conn._onData(head); // buffered early frames
    onConnection(conn, req);
  });
}

module.exports = { attachWS, WSConnection };
