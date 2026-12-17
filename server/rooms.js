'use strict';
/* Room registry: lobby lifecycle, seat/token reconnection, broadcasting,
 * bot scheduling and human decision timers. All game mutations funnel
 * through room.gameAction → engine.applyAction. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const E = require('./engine');
const bot = require('./bot');

const MAX_PLAYERS = 6;
const rooms = new Map();

/* ------------------------- saved-game persistence ------------------------- */
const SAVES_DIR = path.join(__dirname, '..', 'data', 'saves');

function ensureSavesDir() {
  try { fs.mkdirSync(SAVES_DIR, { recursive: true }); } catch (e) { /* ignore */ }
}
function savePathFor(code) {
  return path.join(SAVES_DIR, String(code).toUpperCase().replace(/[^A-Z0-9_-]/g, '') + '.json');
}
function deleteSave(code) {
  try { fs.unlinkSync(savePathFor(code)); } catch (e) { /* already absent */ }
}
function persistRoom(room) {
  if (!room || !room.game) return null;
  try {
    ensureSavesDir();
    const snapshot = {
      version: 1,
      savedAt: Date.now(),
      code: room.code,
      host: room.host,
      revision: room.revision,
      seats: room.seats.map(s => ({
        name: s.name, colorIdx: s.colorIdx, isBot: s.isBot, ready: s.ready, token: s.token, seat: s.seat,
      })),
      game: room.game,
    };
    const file = savePathFor(room.code);
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(snapshot));
    fs.renameSync(tmp, file);
    room.savedAt = snapshot.savedAt;
    return snapshot.savedAt;
  } catch (e) {
    console.error(`[room ${room.code}] save error:`, e.message);
    return null;
  }
}
function listSaves() {
  ensureSavesDir();
  const out = [];
  let files = [];
  try { files = fs.readdirSync(SAVES_DIR).filter(f => f.endsWith('.json')); } catch (e) { return out; }
  for (const f of files) {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(SAVES_DIR, f), 'utf8'));
      if (!s || !s.game || s.game.phase !== 'playing') continue;
      const seats = Array.isArray(s.seats) ? s.seats : [];
      const g = s.game;
      out.push({
        code: s.code || f.replace(/\.json$/, ''),
        savedAt: s.savedAt || 0,
        revision: s.revision || 0,
        playerCount: seats.length,
        humans: seats.filter(x => !x.isBot).map(x => x.name),
        turnName: g.players && g.players[g.turn] ? g.players[g.turn].name : '',
      });
    } catch (e) { /* skip corrupt save */ }
  }
  out.sort((a, b) => b.savedAt - a.savedAt);
  return out;
}
function loadRoomFromSave(code) {
  const key = String(code || '').toUpperCase();
  if (!key) return null;
  if (rooms.has(key)) return rooms.get(key);
  let saved = null;
  try {
    const file = savePathFor(key);
    if (!fs.existsSync(file)) return null;
    saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) { return null; }
  if (!saved || !saved.game || !Array.isArray(saved.seats)) return null;
  const room = buildRoom(key);
  room.host = typeof saved.host === 'number' ? saved.host : -1;
  room.revision = saved.revision || 0;
  room.seats = saved.seats.map((s, i) => ({
    name: s.name, colorIdx: s.colorIdx, isBot: !!s.isBot, ready: !!s.ready,
    token: s.token || null, connected: false, conn: null, seat: i,
  }));
  room.game = saved.game;
  room.lastEvents = [];
  room.savedAt = saved.savedAt || Date.now();
  room.needsResume = true;
  rooms.set(key, room);
  return room;
}

const rint = (lo, hi) => crypto.randomInt(lo, hi + 1); // [lo, hi] inclusive
function newRoomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let tries = 0; tries < 50; tries++) {
    let c = ''; for (let i = 0; i < 4; i++) c += A[rint(0, A.length - 1)];
    if (!rooms.has(c)) return c;
  }
  return 'R' + Date.now().toString(36).toUpperCase().slice(-3);
}

function createRoom() {
  return buildRoom(newRoomCode());
}

function buildRoom(code) {
  const room = {
    code,
    createdAt: Date.now(),
    seats: [],            // {name,colorIdx,isBot,ready,token,connected,conn,seat}
    host: -1,
    game: null,
    timers: new Set(),
    revision: 0,
    savedAt: 0,
    needsResume: false,
    closed: false,
    log(label, ...args) { if (process.env.GAME_VERBOSE) console.log(`[room ${code}]`, label, ...args); },
    schedule(fn, ms) {
      const t = setTimeout(() => {
        room.timers.delete(t);
        try { fn(); } catch (e) { console.error(`[room ${code}] timer error:`, e); }
      }, ms);
      room.timers.add(t);
      return t;
    },
    clearTimers() { room.timers.forEach(clearTimeout); room.timers.clear(); },

    publicState() {
      const g = room.game;
      if (!g) {
        return {
          phase: 'lobby', roomCode: room.code, host: room.host,
          seats: room.seats.map(s => ({ name: s.name, colorIdx: s.colorIdx, isBot: s.isBot, ready: s.ready, connected: s.connected, seat: s.seat })),
          maxPlayers: MAX_PLAYERS,
        };
      }
      const { players, ...rest } = g;
      return {
        ...rest,
        revision: room.revision, // authoritative transport revision (engine revision unused)
        roomCode: room.code, host: room.host,
        seats: players.map((p, i) => ({
          seat: i, name: p.name, colorIdx: p.colorIdx, isBot: p.isBot,
          connected: room.seats[i] ? room.seats[i].connected : false,
          cash: p.cash, pos: p.pos, inJail: p.inJail, jailAttempts: p.jailAttempts,
          hasPassport: p.hasPassport, passportRounds: p.passportRounds,
          creditUsed: p.creditUsed, installmentsLeft: p.installmentsLeft,
          bankrupt: p.bankrupt, doubles: p.doubles,
          netWorth: E.netWorth(g, i),
        })),
        lastEvents: room.lastEvents || [],
      };
    },

    broadcast(events) {
      if (room.closed) return;
      room.lastEvents = events || [];
      if (room.game) persistRoom(room);
      const payload = JSON.stringify({ type: 'state', state: room.publicState() });
      room.seats.forEach(s => { if (s.conn && s.connected) s.conn.send(payload); });
    },

    saveNow() {
      const savedAt = persistRoom(room);
      return savedAt ? { code: room.code, savedAt } : null;
    },

    resumePending() {
      if (!room.needsResume || !room.game) return;
      room.needsResume = false;
      if (room.game.phase !== 'playing') return;
      setTimeout(() => {
        if (room.game && room.game.phase === 'playing') room.afterStateChange([]);
      }, 60);
    },

    gameAction(seatIdx, action, fromBot = false) {
      const g = room.game;
      if (!g) return { ok: false, why: 'Game not running.' };
      const seat = room.seats[seatIdx];
      if (!seat) return { ok: false, why: 'No seat.' };
      if (!fromBot && !seat.connected) return { ok: false, why: 'Not connected.' };
      let dice = null;
      if (action.type === 'roll') dice = [rint(1, 6), rint(1, 6)];
      const res = E.applyAction(g, seatIdx, action, dice);
      if (res.ok) {
        room.revision++;
        room.broadcast(res.events);
        room.afterStateChange(res.events);
      } else {
        if (fromBot) room.log('bot action rejected:', JSON.stringify(action), '→', res.why);
        seat.conn && seat.conn.send(JSON.stringify({ type: 'error', message: res.why || 'Rejected.' }));
      }
      return res;
    },

    afterStateChange(events) {
      const g = room.game;
      if (!g) return;
      const kinds = new Set(events.map(e => e.type));
      if (kinds.has('over')) { room.clearTimers(); return; }
      // pending bot decisions
      if (g.debt && g.players[g.debt.player].isBot) room.schedule(() => bot.botDebtWork(room, g, g.debt.player), 800);
      if (!g.debt && !g.auction && (g.turnPhase === 'preRoll' || g.turnPhase === 'jail' || g.turnPhase === 'buy') && g.players[g.turn].isBot) {
        const moveSteps = events.reduce((m, e) => e.type === 'move' && e.path ? Math.max(m, e.path.length) : m, 0);
        const hasDice = events.some(e => e.type === 'dice');
        const delay = hasDice ? Math.max(1200, 950 + moveSteps * 240) : 500;
        room.log('sched botOnTurn turn=%d phase=%s delay=%d', g.turn, g.turnPhase, delay);
        room.schedule(() => bot.botOnTurn(room), delay);
      }
      if (g.auction) bot.botOnAuction(room);
      events.forEach(e => {
        if (e.type === 'tradeOffer') bot.botOnTradeOffer(room, e.offer);
      });
    },

    startGame() {
      if (room.seats.length < 2) return false;
      const defs = room.seats.map(s => ({ name: s.name, colorIdx: s.colorIdx, isBot: s.isBot }));
      room.game = E.createGame(defs);
      room.needsResume = false;
      room.clearTimers();
      room.broadcast([{ type: 'start', player: 0 }]);
      room.afterStateChange([{ type: 'start' }]);
      return true;
    },

    restartGame() {
      room.startGame(); // fresh state, same seats
    },

    closeRoom() {
      if (room.closed) return false;
      room.closed = true;
      room.clearTimers();
      deleteSave(room.code);
      rooms.delete(room.code);
      const payload = JSON.stringify({ type: 'closed', message: 'The host closed the game.' });
      const conns = [];
      room.seats.forEach(s => {
        if (s.conn && s.connected) {
          conns.push(s.conn);
          try { s.conn.send(payload); } catch (e) { /* ignore */ }
        }
        s.connected = false;
        s.conn = null;
      });
      setTimeout(() => conns.forEach(c => { try { c.close(4003); } catch (e) { /* ignore */ } }), 60);
      return true;
    },

    addBot() {
      if (room.game || room.seats.length >= MAX_PLAYERS) return false;
      const used = room.seats.map(s => s.colorIdx);
      const name = bot.BOT_NAMES[room.seats.filter(s => s.isBot).length % bot.BOT_NAMES.length];
      let colorIdx = 0; while (used.includes(colorIdx) && colorIdx < 6) colorIdx++;
      room.seats.push({ name, colorIdx, isBot: true, ready: true, token: null, connected: true, conn: null, seat: room.seats.length });
      room.broadcast([{ type: 'bot', action: 'add' }]);
      return true;
    },

    removeSeat(seatIdx) {
      if (room.game) return false;
      if (seatIdx < 0 || seatIdx >= room.seats.length) return false;
      const s = room.seats[seatIdx];
      if (s.conn) s.conn.close(4002);
      room.seats.splice(seatIdx, 1);
      room.seats.forEach((x, i) => { x.seat = i; });
      if (room.host === seatIdx) room.host = room.seats.findIndex(x => !x.isBot);
      else if (room.host > seatIdx) room.host--;
      room.broadcast([{ type: 'seat', action: 'removed' }]);
      return true;
    },

    join(conn, { name, token, resume }) {
      // Reconnect by token
      if (token) {
        const seat = room.seats.find(s => s.token === token);
        if (seat) {
          seat.conn = conn; seat.connected = true;
          conn.send(JSON.stringify({ type: 'welcome', you: seat.seat, token, roomCode: room.code, state: room.publicState() }));
          room.broadcast([{ type: 'rejoin', player: seat.seat }]);
          room.log('rejoin', seat.name);
          room.resumePending();
          return { ok: true, seat: seat.seat, token };
        }
        if (!resume) return { ok: false, why: 'Invalid session token.' };
      }
      if (room.game) {
        if (resume) {
          const clean = String(name || '').trim().toLowerCase();
          const seat = room.seats.find(s => !s.isBot && !s.connected && clean && s.name.toLowerCase() === clean);
          if (seat) {
            seat.conn = conn; seat.connected = true;
            conn.send(JSON.stringify({ type: 'welcome', you: seat.seat, token: seat.token, roomCode: room.code, state: room.publicState() }));
            room.broadcast([{ type: 'rejoin', player: seat.seat }]);
            room.log('resume-claim', seat.name);
            room.resumePending();
            return { ok: true, seat: seat.seat, token: seat.token };
          }
          return { ok: false, why: 'No saved seat matches that name. Use the same name you played with, or the same browser you saved from.' };
        }
        return { ok: false, why: 'Game already in progress — ask the host for the room after it ends.' };
      }
      if (room.seats.length >= MAX_PLAYERS) return { ok: false, why: 'Room is full (6 players).' };
      const used = room.seats.map(s => s.colorIdx);
      let colorIdx = 0; while (used.includes(colorIdx) && colorIdx < 6) colorIdx++;
      const tok = crypto.randomBytes(12).toString('hex');
      const seat = room.seats.length;
      room.seats.push({ name: (name || `Player ${seat + 1}`).slice(0, 18), colorIdx, isBot: false, ready: false, token: tok, connected: true, conn, seat });
      if (room.host === -1) room.host = seat;
      conn.send(JSON.stringify({ type: 'welcome', you: seat, token: tok, roomCode: room.code, state: room.publicState() }));
      room.broadcast([{ type: 'join', player: seat }]);
      return { ok: true, seat, token: tok };
    },

    disconnect(seatIdx) {
      if (room.closed) return;
      const s = room.seats[seatIdx];
      if (!s || s.isBot) return;
      s.connected = false; s.conn = null;
      room.broadcast([{ type: 'left', player: seatIdx }]);
      room.log('disconnected', s.name);
    },

    renameSeat(seatIdx, newName) {
      const s = room.seats[seatIdx];
      if (!s || s.isBot) return false;
      const clean = String(newName || '').trim().slice(0, 18);
      if (!clean) {
        if (s.conn) s.conn.send(JSON.stringify({ type: 'error', message: 'Name cannot be empty.' }));
        return false;
      }
      const oldName = s.name;
      if (oldName === clean) return true;
      s.name = clean;
      if (room.game && room.game.players[seatIdx]) {
        const g = room.game;
        g.players[seatIdx].name = clean;
        g.log.push({ id: ++g.logSeq, t: Date.now(), kind: 'turn', msg: `${oldName} changed their name to ${clean}.`, by: seatIdx });
        if (g.log.length > 400) g.log.splice(0, g.log.length - 400);
        room.revision++;
      }
      room.broadcast([{ type: 'rename', player: seatIdx, name: clean }]);
      room.log('rename', `${oldName} -> ${clean}`);
      return true;
    },
  };
  rooms.set(code, room);
  return room;
}

function getRoom(code) { return rooms.get((code || '').toUpperCase()); }

/** Periodic cleanup of abandoned empty rooms (>2h old, no humans connected). */
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const humans = room.seats.filter(s => !s.isBot);
    const anyConnected = humans.some(s => s.connected);
    if (!anyConnected && now - room.createdAt > 2 * 3600 * 1000) {
      room.clearTimers();
      rooms.delete(code);
    }
  }
}, 60 * 1000);

module.exports = { rooms, createRoom, getRoom, MAX_PLAYERS, listSaves, loadRoomFromSave, persistRoom };
