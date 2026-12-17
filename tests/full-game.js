'use strict';
/* full-game.js — integration test: a complete game driven by two greedy Node
 * players must reach GAME OVER without stalls. A watcher seat joins before the
 * start and samples the authoritative state.
 *   node tests/full-game.js
 */
const { TestClient } = require('./ws-client');
const { makeAutoPlayer } = require('./auto-player');
const { exec, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ROOT = path.resolve(__dirname, '..');

execSync("pkill -f 'node server/index.js --port 8030' || true", { shell: '/bin/bash' });
exec(`cd "${ROOT}" && node server/index.js --port 8030 > /tmp/server_fg.log 2>&1 &`);
exec(`cd "${ROOT}" && node tests/node-seat.js --host --greedy --nobot --name 'GreedyHost' --delay 160 --startdelay 3000 > /tmp/fg_host.log 2>&1 &`);

const failures = [];
const check = (c, l) => { console.log((c ? '  ✓ ' : '  ✗ FAIL ') + l); if (!c) failures.push(l); };

(async () => {
  await sleep(1300);
  const code = fs.readFileSync('/tmp/node_seat_room.txt', 'utf8').trim();
  console.log('room:', code);
  exec(`cd "${ROOT}" && node tests/node-seat.js --join ${code} --name 'RiskyRival' --bankrupt --delay 160 > /tmp/fg_rival.log 2>&1 &`);

  const watcher = new TestClient();
  watcher.on('message', (m) => {
    if (m.type === 'welcome') { watcher._ap = makeAutoPlayer(watcher, null); watcher._ap.seat = m.you; }
    if (m.type === 'state' && m.state.phase === 'playing') started = true;
  });
  await watcher.connect(8030);
  watcher.send({ type: 'hello', name: 'Watcher', roomCode: code });
  await watcher.wait(m => m.type === 'welcome', 4000);
  let started = false;

  const t0 = Date.now();
  let lastRev = -1, lastRevAt = Date.now(), over = null, maxBankrupt = 0, maxOwned = 0, maxHouses = 0;
  const DURATION_CAP = 12 * 60 * 1000, STALL_CAP = 60 * 1000;

  while (Date.now() - t0 < DURATION_CAP) {
    await sleep(1500);
    const s = watcher.lastState();
    if (!started || !s || !s.props) continue;
    if (s.revision === lastRev) {
      if (Date.now() - lastRevAt > STALL_CAP && s.phase === 'playing') {
        console.log(`STALL: rev frozen at ${s.revision} for >45s. turn=${s.turn} tp=${s.turnPhase} debt=${!!s.debt} auction=${!!s.auction} offers=${(s.offers || []).filter(o => o.status === 'pending').length}`);
        break;
      }
    } else { lastRev = s.revision; lastRevAt = Date.now(); }
    maxBankrupt = Math.max(maxBankrupt, s.seats.filter(x => x.bankrupt).length);
    maxOwned = Math.max(maxOwned, s.props.filter(p => p.owner !== null).length);
    maxHouses = Math.max(maxHouses, s.props.filter(p => p.houses > 0 || p.hotel).length);
    if (s.phase === 'over') { over = s; break; }
    if (Math.floor((Date.now() - t0) / 15000) !== Math.floor((Date.now() - t0 - 1500) / 15000)) {
      console.log(`t=${Math.round((Date.now() - t0) / 1000)}s rev=${s.revision} turn=${s.turn} owned=${s.props.filter(p => p.owner !== null).length} houses=${maxHouses} bankrupt=${s.seats.filter(x => x.bankrupt).length} cash=[${s.seats.map(x => x.cash)}]`);
    }
  }

  const dur = Math.round((Date.now() - t0) / 1000);
  check(started, 'game started');
  check(maxOwned >= 10, `players acquired properties (max owned ${maxOwned}/26)`);
  check(maxHouses >= 1, `houses/hotels were built during the game (max ${maxHouses})`);
  check(maxBankrupt >= 1, `a bankruptcy occurred (bankrupt seats seen: ${maxBankrupt})`);
  check(over !== null, `game reached GAME OVER in ${dur}s (monopolist vs bankrupt-policy players)`);
  check(maxHouses >= 1 || over !== null, `hotels/houses or completed game (houses max ${maxHouses})`);
  if (over) {
    const alive = over.seats.filter(x => !x.bankrupt);
    check(over.winner !== null && over.winner !== undefined, `winner declared: ${over.winner !== null ? over.seats[over.winner].name : 'none'}`);
    check(alive.length === 1, 'exactly one solvent player remains');
  }
  const srv = fs.readFileSync('/tmp/server_fg.log', 'utf8');
  check(!/handler error|timer error/.test(srv), 'no server-side errors during the full game');

  console.log(failures.length ? `\nFULL-GAME FAILED: ${failures.join(' | ')}` : '\nFULL-GAME PASSED');
  process.exit(failures.length ? 1 : 0);
})().catch(e => { console.error('ERROR', e); process.exit(1); });
