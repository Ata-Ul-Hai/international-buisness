'use strict';
/* Debug: what state does the guest actually receive after start? */
const { TestClient } = require('./ws-client');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const host = new TestClient();
  await host.connect(8030);
  host.send({ type: 'hello', name: 'DbgHost' });
  const w1 = await host.wait(m => m.type === 'welcome', 3000);
  const code = w1.state.roomCode;
  const guest = new TestClient();
  await guest.connect(8030);
  guest.send({ type: 'hello', name: 'DbgGuest', roomCode: code });
  await guest.wait(m => m.type === 'welcome', 3000);
  host.send({ type: 'addBot' });
  await sleep(150);
  host.send({ type: 'start' });
  await sleep(400);
  console.log('guest messages after start:', guest.messages.map(m => m.type).join(','));
  const ls = guest.lastState();
  console.log('guest last state phase:', ls && ls.phase, '| seats:', ls && ls.seats.length);
  console.log('host last state phase:', host.lastState() && host.lastState().phase);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
