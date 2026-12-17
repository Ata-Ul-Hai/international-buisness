'use strict';
/* INTERNATIONAL BUSINESS — LAN game server (zero dependencies).
 *   node server/index.js [--port 8030]
 * Serves the 2D client from ../client and speaks JSON over WebSocket at /ws. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { attachWS } = require('./ws');
const { createRoom, getRoom, loadRoomFromSave, listSaves } = require('./rooms');

const PORT = parseInt(process.env.PORT || (process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : 8030), 10);
const CLIENT_DIR = path.join(__dirname, '..', 'client');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/netinfo') {
    const ips = lanIPs();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ port: PORT, ips, urls: ips.map(ip => `http://${ip}:${PORT}`) }));
    return;
  }
  if (url.pathname === '/saves') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ saves: listSaves() }));
    return;
  }
  if (url.pathname === '/boardData.json') {
    fs.readFile(path.join(__dirname, '..', 'data', 'boardData.json'), (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
    return;
  }
  let file = url.pathname === '/' ? '/index.html' : url.pathname;
  file = file.replace(/\\/g, '/');
  const resolved = path.normalize(path.join(CLIENT_DIR, file));
  if (!resolved.startsWith(CLIENT_DIR)) { res.writeHead(403); res.end(); return; }
  fs.readFile(resolved, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(resolved)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

function lanIPs() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const it of ifs[name] || []) {
      if (it.family === 'IPv4' && !it.internal) out.push(it.address);
    }
  }
  return out.length ? out : ['127.0.0.1'];
}

attachWS(server, '/ws', (conn) => {
  let bound = null; // {room, seat}
  conn.onmessage = (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    try { handleMessage(msg); } catch (e) {
      console.error('handler error:', e);
      conn.send(JSON.stringify({ type: 'error', message: 'Server error processing that action.' }));
    }
  };
  conn.onclose = () => { if (bound) bound.room.disconnect(bound.seat); };

  function handleMessage(msg) {
    switch (msg.type) {
      case 'hello': {
        const room = msg.roomCode ? (getRoom(msg.roomCode) || loadRoomFromSave(msg.roomCode)) : null;
        if (msg.roomCode && !room) {
          conn.send(JSON.stringify({ type: 'error', message: `Room ${msg.roomCode} not found. Check the code.` }));
          return;
        }
        const target = room || createRoom();
        const r = target.join(conn, { name: msg.name, token: msg.token, resume: !!msg.resume });
        if (r.ok) bound = { room: target, seat: r.seat };
        else conn.send(JSON.stringify({ type: 'error', message: r.why || 'Could not join that room.' }));
        return;
      }
      case 'saveGame': {
        if (!bound) return;
        if (!bound.room.game || bound.room.game.phase !== 'playing') { conn.send(JSON.stringify({ type: 'error', message: 'No active game to save.' })); return; }
        const saved = bound.room.saveNow();
        if (!saved) { conn.send(JSON.stringify({ type: 'error', message: 'Could not save the game.' })); return; }
        conn.send(JSON.stringify({ type: 'saved', code: saved.code, savedAt: saved.savedAt }));
        return;
      }
      case 'ready': {
        if (!bound) return;
        const s = bound.room.seats[bound.seat];
        if (s && !bound.room.game) { s.ready = !!msg.value; bound.room.broadcast([{ type: 'ready', player: bound.seat, value: !!msg.value }]); }
        return;
      }
      case 'start': {
        if (!bound) return;
        if (bound.seat !== bound.room.host) { conn.send(JSON.stringify({ type: 'error', message: 'Only the host can start.' })); return; }
        if (!bound.room.startGame()) conn.send(JSON.stringify({ type: 'error', message: 'Need at least 2 players.' }));
        return;
      }
      case 'restart': {
        if (!bound) return;
        if (bound.seat !== bound.room.host) { conn.send(JSON.stringify({ type: 'error', message: 'Only the host can restart.' })); return; }
        const g = bound.room.game;
        if (g && g.phase === 'over') bound.room.restartGame();
        return;
      }
      case 'closeGame': {
        if (!bound) return;
        if (bound.seat !== bound.room.host) { conn.send(JSON.stringify({ type: 'error', message: 'Only the host can close the game.' })); return; }
        bound.room.closeRoom();
        bound = null;
        return;
      }
      case 'addBot': {
        if (!bound) return;
        if (bound.seat !== bound.room.host) { conn.send(JSON.stringify({ type: 'error', message: 'Only the host can add bots.' })); return; }
        if (!bound.room.addBot() && bound.room.seats.length >= 6) conn.send(JSON.stringify({ type: 'error', message: 'Room is full.' }));
        return;
      }
      case 'removeSeat': {
        if (!bound) return;
        if (bound.seat !== bound.room.host || bound.room.game) return;
        bound.room.removeSeat(msg.seat | 0);
        return;
      }
      case 'rename': {
        if (!bound) return;
        bound.room.renameSeat(bound.seat, msg.name);
        return;
      }
      case 'action': {
        if (!bound) return;
        bound.room.gameAction(bound.seat, msg.action || {});
        return;
      }
      default:
        conn.send(JSON.stringify({ type: 'error', message: 'Unknown message type.' }));
    }
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = lanIPs();
  console.log('════════════════════════════════════════════════════════');
  console.log('  INTERNATIONAL BUSINESS — LAN server running');
  console.log(`  On this machine:  http://localhost:${PORT}`);
  ips.forEach(ip => console.log(`  On the LAN:       http://${ip}:${PORT}`));
  console.log('  Players on the same Wi-Fi open the LAN URL in any browser.');
  console.log('════════════════════════════════════════════════════════');
});
