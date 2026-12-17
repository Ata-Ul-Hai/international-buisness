'use strict';
/* Debug: what happens at seat 3? */
const { TestClient } = require('./ws-client');
const { makeAutoPlayer } = require('./auto-player');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const host = new TestClient();
  host.on('message', (m) => { if (m.type === 'welcome') { host._ap = makeAutoPlayer(host, null); host._ap.seat = m.you; } });
  await host.connect(8030);
  host.send({ type: 'hello', name: 'T3Host' });
  await host.wait(m => m.type === 'welcome', 3000);
  host.send({ type: 'addBot' });
  await sleep(100);
  host.send({ type: 'addBot' });
  await sleep(100);
  host.send({ type: 'addBot' });
  await sleep(100);
  host.send({ type: 'start' });
  await host.wait(m => m.type === 'state' && m.state.phase === 'playing', 3000);
  for (let i = 0; i < 50; i++) {
    await sleep(500);
    const s = host.lastState();
    if (!s) continue;
    const seatsStr = s.seats.map(x => `${x.pos}${x.bankrupt ? '!' : ''}`).join(',');
    console.log(`turn=${s.turn} phase=${s.turnPhase} debt=${!!s.debt} auc=${!!s.auction} rev=${s.revision} seats=[${seatsStr}]`);
    if (s.phase === 'over') { console.log('GAME OVER'); break; }
  }
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
