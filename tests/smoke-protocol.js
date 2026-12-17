'use strict';
/* Protocol smoke test: lobby flow, join, bots, start, full turn cycle with
 * auto-playing humans, reconnection, error handling. */
const { TestClient } = require('./ws-client');
const { makeAutoPlayer } = require('./auto-player');
const fs = require('fs');
const path = require('path');

const PORT = 8030;
let failures = 0;
const ok = (cond, label) => { console.log((cond ? '  ✓ ' : '  ✗ FAIL ') + label); if (!cond) failures++; };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function attachAuto(c) {
  // arm the auto-player the moment the welcome arrives (before it's needed)
  c.on('message', (m) => {
    if (m.type === 'welcome') { c._ap = makeAutoPlayer(c, null); c._ap.seat = m.you; }
  });
}

(async () => {
  const host = new TestClient();
  attachAuto(host);
  await host.connect(PORT);
  host.send({ type: 'hello', name: 'HostAna' });
  const w1 = await host.wait(m => m.type === 'welcome', 3000);
  ok(w1.state.phase === 'lobby', 'host created room, lobby state');
  const code = w1.state.roomCode;
  ok(/^[A-Z0-9]{4}$/.test(code), 'room code format: ' + code);

  // join without name-room → error
  const guest = new TestClient();
  attachAuto(guest);
  await guest.connect(PORT);
  guest.send({ type: 'hello', name: 'GuestBob', roomCode: code });
  const w2 = await guest.wait(m => m.type === 'welcome', 3000);
  ok(w2.state.seats.length === 2, 'guest joined, 2 seats');

  // add bots (host) — bots + auto-playing humans keep the game moving
  host.send({ type: 'addBot' });
  await host.wait(m => m.state && m.state.seats.length === 3, 3000);
  host.send({ type: 'addBot' });
  await host.wait(m => m.state && m.state.seats.length === 4, 3000);
  ok(host.lastState().seats.length === 4, 'bots added');

  // ready + start
  guest.send({ type: 'ready', value: true });
  host.send({ type: 'ready', value: true });
  await sleep(150);
  host.send({ type: 'start' });
  await host.wait(m => m.type === 'state' && m.state.phase === 'playing', 3000);
  await guest.wait(m => m.type === 'state' && m.state.phase === 'playing', 3000);
  ok(host.lastState().phase === 'playing', 'game started');
  ok(guest.lastState().phase === 'playing', 'guest sees playing state');
  const st0 = host.lastState();
  ok(st0.seats.length === 4 && st0.seats.every(s => s.cash === 30000), '4 players, $30,000 each');
  ok(st0.turn === 0, 'host starts on turn 0');

  // non-turn roll must be rejected
  guest.send({ type: 'action', action: { type: 'roll' } });
  const err = await guest.wait(m => m.type === 'error', 3000);
  ok(/roll/i.test(err.message), 'out-of-turn roll rejected: ' + err.message);

  // both humans now auto-play; detect a full round: every turn observed + seats moved
  const moved = new Set(), visitedTurns = new Set();
  let roundDone = false;
  for (let i = 0; i < 90 && !roundDone; i++) {
    await sleep(300);
    const s2 = host.lastState();
    if (!s2) continue;
    visitedTurns.add(s2.turn);
    s2.seats.forEach((x, idx) => { if (idx !== 0 && x.pos !== 0) moved.add(idx); });
    roundDone = moved.size >= 2 && visitedTurns.size >= 4;
  }
  ok(roundDone, `a full round completed (turns seen: ${[...visitedTurns].sort().join(',')}, moved seats: ${[...moved].join(',') || 'none'})`);

  const st = host.lastState();
  ok(st.seats.some(s => s.pos !== 0), 'pawns moved');
  ok(guest.lastState().revision >= st.revision - 3, 'guest in sync with host (revision ' + guest.lastState().revision + ' vs ' + st.revision + ')');

  // reconnection: guest reconnects with token
  const tok = w2.token;
  guest.close();
  await sleep(150);
  const guest2 = new TestClient();
  await guest2.connect(PORT);
  guest2.send({ type: 'hello', name: 'GuestBob', roomCode: code, token: tok });
  const w3 = await guest2.wait(m => m.type === 'welcome', 3000);
  ok(w3.you === w2.you, 'rejoin restored same seat');
  ok(w3.state.seats[w3.you].connected === true, 'seat marked connected');
  ok(w3.state.phase === 'playing', 'rejoin returned into running game');

  // invalid code
  const stranger = new TestClient();
  await stranger.connect(PORT);
  stranger.send({ type: 'hello', name: 'X', roomCode: 'ZZZZ' });
  const e2 = await stranger.wait(m => m.type === 'error', 3000);
  ok(/not found/i.test(e2.message), 'unknown room rejected');

  // close game: only host can close; everyone is notified and the room/save are removed
  const saveFile = path.join(__dirname, '..', 'data', 'saves', code + '.json');
  guest2.send({ type: 'closeGame' });
  const e3 = await guest2.wait(m => m.type === 'error', 3000);
  ok(/only the host/i.test(e3.message), 'non-host cannot close the game: ' + e3.message);
  host.send({ type: 'closeGame' });
  const closedHost = await host.wait(m => m.type === 'closed', 3000);
  const closedGuest = await guest2.wait(m => m.type === 'closed', 3000);
  ok(/closed/i.test(closedHost.message), 'host receives closed confirmation');
  ok(/closed/i.test(closedGuest.message), 'guest is notified the game closed');
  ok(!fs.existsSync(saveFile), 'saved game removed on close');
  const after = new TestClient();
  await after.connect(PORT);
  after.send({ type: 'hello', name: 'Late', roomCode: code });
  const e4 = await after.wait(m => m.type === 'error', 3000);
  ok(/not found/i.test(e4.message), 'closed room is no longer joinable');

  console.log(failures ? `\nSMOKE FAILED: ${failures}` : '\nSMOKE PASSED');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error('SMOKE ERROR:', e.message); process.exit(1); });
