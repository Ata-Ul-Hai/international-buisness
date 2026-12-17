'use strict';
/* Minimal Node WebSocket CLIENT (masked frames) for integration testing. */
const http = require('http');
const crypto = require('crypto');

class TestClient {
  constructor() { this.handlers = []; this.messages = []; this.open = false; }
  connect(port, path = '/ws') {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      const req = http.request({
        host: '127.0.0.1', port, path,
        headers: {
          Connection: 'Upgrade', Upgrade: 'websocket',
          'Sec-WebSocket-Key': key, 'Sec-WebSocket-Version': 13,
        },
      });
      req.on('upgrade', (res, socket) => {
        this.socket = socket;
        this.open = true;
        this.buf = Buffer.alloc(0);
        socket.on('data', (d) => this._data(d));
        socket.on('close', () => { this.open = false; });
        resolve(this);
      });
      req.on('error', reject);
      req.end();
    });
  }
  _data(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    while (true) {
      const b = this.buf;
      if (b.length < 2) return;
      let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
      if (b.length < off + len) return;
      const payload = b.subarray(off, off + len).toString('utf8');
      this.buf = b.subarray(off + len);
      let msg = null;
      try { msg = JSON.parse(payload); } catch (e) { /* non-JSON (pong etc.) */ }
      if (msg) { this.messages.push(msg); this.handlers.forEach(h => h(msg)); }
    }
  }
  send(obj) {
    const payload = Buffer.from(JSON.stringify(obj));
    const mask = crypto.randomBytes(4);
    let header;
    if (payload.length < 126) { header = Buffer.alloc(2); header[1] = 0x80 | payload.length; }
    else { header = Buffer.alloc(4); header[1] = 0x80 | 126; header.writeUInt16BE(payload.length, 2); }
    header[0] = 0x81; // FIN + TEXT
    const masked = Buffer.from(payload);
    for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i % 4];
    this.socket.write(Buffer.concat([header, mask, masked]));
  }
  sendRaw(text) {
    const payload = Buffer.from(text);
    const mask = crypto.randomBytes(4);
    let header;
    if (payload.length < 126) { header = Buffer.alloc(2); header[1] = 0x80 | payload.length; }
    else { header = Buffer.alloc(4); header[1] = 0x80 | 126; header.writeUInt16BE(payload.length, 2); }
    header[0] = 0x81;
    const masked = Buffer.from(payload);
    for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i % 4];
    this.socket.write(Buffer.concat([header, mask, masked]));
  }
  wait(pred, timeoutMs = 4000) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout waiting for message')), timeoutMs);
      const h = (msg) => { if (pred(msg)) { clearTimeout(t); this.handlers = this.handlers.filter(x => x !== h); resolve(msg); } };
      this.handlers.push(h);
    });
  }
  on(ev, fn) {
    if (ev === 'message') this.handlers.push(fn);
    if (ev === 'close') this.socket && this.socket.on('close', fn);
  }
  lastState() {
    for (let i = this.messages.length - 1; i >= 0; i--) if (this.messages[i].type === 'state') return this.messages[i].state;
    return null;
  }
  close() { try { this.socket.end(); } catch (e) { /* noop */ } }
}

module.exports = { TestClient };
