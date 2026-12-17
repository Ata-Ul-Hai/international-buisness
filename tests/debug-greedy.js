'use strict';
/* debug-greedy: run a node-only greedy game and sample state every 5 s */
const { TestClient } = require('./ws-client');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const host = new TestClient();
  host.on('message', (m) => {
    if (m.type === 'welcome') {
      console.log('host seat', m.you, 'room', m.roomCode);
      setTimeout(() => host.send({ type: 'addBot' }), 300);
      setTimeout(() => host.send({ type: 'start' }), 700);
    }
  });
  // reuse the greedy policy from node-seat by spawning it in-process? simplest: spawn node-seat as the host
  const { exec } = require('child_process');
  const path = require('path');
  const ROOT = path.resolve(__dirname, '..');
  exec(`cd "${ROOT}" && node tests/node-seat.js --host --greedy --name G --delay 350 --startdelay 8000 > /tmp/greedy_dbg.log 2>&1 &`);
  await sleep(1500);
  // join as a fast observer-player (simple policy: roll & decline)
  const obs = new TestClient();
  const code = require('fs').readFileSync('/tmp/node_seat_room.txt', 'utf8').trim();
  obs.on('message', (m) => {
    if (m.type !== 'state') return;
    const s = m.state;
    if (s.phase !== 'playing') return;
    const me = s.seats[1];
    if (!me || me.bankrupt) return;
    const isMy = s.turn === 1 && !s.debt;
    if (s.debt && s.debt.player === 1) return obs.send({ type: 'action', action: { type: 'declareBankruptcy' } });
    if (s.auction && s.auction.order.includes(1) && !s.auction.passed.includes(1) && s.auction.highBidder !== 1)
      return obs.send({ type: 'action', action: { type: 'auctionPass' } });
    if (isMy) {
      if (s.turnPhase === 'buy') return obs.send({ type: 'action', action: { type: 'declineBuy' } });
      if (s.turnPhase === 'jail') return obs.send({ type: 'action', action: { type: 'roll' } });
      if (s.turnPhase === 'preRoll') return obs.send({ type: 'action', action: { type: 'roll' } });
    }
  });
  await obs.connect(8030);
  obs.send({ type: 'hello', name: 'Obs', roomCode: code });
  for (let i = 0; i < 22; i++) {
    await sleep(5000);
    const s = obs.lastState();
    if (!s || !s.props) continue;
    const owned = s.props.filter(p => p.owner !== null).length;
    const bySeat = [0, 1, 2].map(k => s.props.filter(p => p.owner === k).length);
    console.log(`t=${(i + 1) * 5}s rev=${s.revision} phase=${s.phase} turn=${s.turn} tp=${s.turnPhase} owned=${owned} bySeat=${bySeat} houses=${s.props.filter(p => p.houses > 0 || p.hotel).length} cash=${s.seats.map(x => x.cash)} pos=${s.seats.map(x => x.pos)}`);
    if (s.phase === 'over') { console.log('OVER'); break; }
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
