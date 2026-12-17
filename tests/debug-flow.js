'use strict';
/* Debug: trace the auction + bot turn flow state-by-state */
const { TestClient } = require('./ws-client');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const host = new TestClient();
  await host.connect(8030);
  host.send({ type: 'hello', name: 'DbgA' });
  const w1 = await host.wait(m => m.type === 'welcome', 3000);
  const code = w1.state.roomCode;
  host.send({ type: 'addBot' });
  await sleep(120);
  host.send({ type: 'addBot' });
  await sleep(120);
  host.send({ type: 'start' });
  await host.wait(m => m.type === 'state' && m.state.phase === 'playing', 3000);

  host.send({ type: 'action', action: { type: 'roll' } });
  await host.wait(m => m.type === 'state' && (m.state.turnPhase === 'buy' || m.state.turnPhase === 'auction' || m.state.debt || m.state.turn !== 0), 4000);
  let st = host.lastState();
  console.log('after roll: phase=%s turn=%s', st.turnPhase, st.turn);
  if (st.turnPhase === 'buy') {
    host.send({ type: 'action', action: { type: 'declineBuy' } });
    await host.wait(m => m.type === 'state' && m.state.auction, 3000);
    st = host.lastState();
    console.log('auction started: tile=%s order=%j', st.auction.tile, st.auction.order);
    host.send({ type: 'action', action: { type: 'auctionPass' } });
  }
  for (let i = 0; i < 24; i++) {
    await sleep(400);
    st = host.lastState();
    console.log('t+%d.%ds: turn=%s phase=%s auction=%s debt=%s pos1=%s cash1=%s', (i * 0.4).toFixed(1), '',
      st.turn, st.turnPhase, st.auction ? JSON.stringify({ b: st.auction.highBid, w: st.auction.highBidder, p: st.auction.passed.length }) : 'no', !!st.debt, st.seats[1].pos, st.seats[1].cash);
    if (st.turn === 0 && st.turnPhase === 'preRoll') { console.log('TURN RETURNED TO HOST'); break; }
  }
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
