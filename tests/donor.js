'use strict';
/* donor.js — cooperative test player: donates missing colour-group tiles to a
 * target seat via the real trade system, so the target can build houses. */
const { TestClient } = require('./ws-client');
const BD = require('../data/boardData.json');

const ROOM = (process.argv[2] || '').toUpperCase();
const TARGET = parseInt(process.argv[3] || '1', 10);
const DELAY = parseInt(process.argv[4] || '1200', 10);

if (!ROOM) { console.error('usage: node donor.js <ROOM> <targetSeat>'); process.exit(1); }

const c = new TestClient();
let seat = -1;
let lastOfferAt = 0;
let done = false;

function groupOf(i) { const t = BD.tiles[i]; return t.type === 'country' ? (BD.colourGroups[t.group] || []) : []; }

c.on('message', (msg) => {
  if (msg.type !== 'state') return;
  const s = msg.state;
  if (s.phase !== 'playing' || seat < 0 || done) return;
  const me = s.seats[seat];
  if (!me || me.bankrupt) return;

  // pass auctions / decline buys / roll (donor plays a minimal game)
  if (s.debt && s.debt.player === seat) {
    for (let i = 0; i < 36; i++) if (s.props[i].owner === seat && !s.props[i].mortgaged) return c.send({ type: 'action', action: { type: 'mortgage', tile: i } });
    return c.send({ type: 'action', action: { type: 'declareBankruptcy' } });
  }
  if (s.auction && s.auction.order.includes(seat) && !s.auction.passed.includes(seat) && s.auction.highBidder !== seat) {
    // bid for tiles that complement the target's colour groups
    const t = BD.tiles[s.auction.tile];
    const helps = t.type === 'country' && groupOf(s.auction.tile).some(i => s.props[i].owner === TARGET);
    const cap = helps ? Math.min(t.price, me.cash) : 0;
    const next = (s.auction.highBid || 0) + Math.max(100, Math.round((t.price || 1000) * 0.1));
    if (next <= cap) return c.send({ type: 'action', action: { type: 'auctionBid', amount: next } });
    return c.send({ type: 'action', action: { type: 'auctionPass' } });
  }
  const offer = (s.offers || []).find(o => o.status === 'pending' && o.to === seat);
  if (offer) return c.send({ type: 'action', action: { type: 'tradeReject', id: offer.id } });
  if (s.turn === seat && !s.debt) {
    if (s.turnPhase === 'buy') {
      const t = BD.tiles[me.pos];
      const targetHas = groupOf(me.pos).some(i => s.props[i].owner === TARGET);
      if (me.cash >= t.price && (targetHas || me.cash > 20000)) return c.send({ type: 'action', action: { type: 'buy' } });
      return c.send({ type: 'action', action: { type: 'declineBuy' } });
    }
    if (s.turnPhase === 'jail') return c.send({ type: 'action', action: { type: 'roll' } });
    if (s.turnPhase === 'preRoll') return c.send({ type: 'action', action: { type: 'roll' } });
  }

  // donation logic
  const now = Date.now();
  if (now - lastOfferAt < DELAY) return;
  const target = s.seats[TARGET];
  if (!target || target.bankrupt) return;
  for (const g of Object.keys(BD.colourGroups)) {
    const tiles = BD.colourGroups[g];
    const targetOwned = tiles.filter(i => s.props[i].owner === TARGET);
    const missing = tiles.filter(i => s.props[i].owner === seat);
    if (targetOwned.length >= 1 && targetOwned.length + missing.length === tiles.length && missing.length > 0) {
      // only offer unimproved tiles (they always are — donor never builds)
      lastOfferAt = now;
      done = true; // one donation is enough for the visual test
      console.log(`[donor] offering group ${g} tiles [${missing}] to seat ${TARGET}`);
      return c.send({
        type: 'action',
        action: { type: 'trade', to: TARGET, give: { cash: 0, tiles: missing }, want: { cash: 100, tiles: [] } },
      });
    }
  }
});

(async () => {
  await c.connect(parseInt(process.env.NSEAT_PORT || '8030', 10));
  c.send({ type: 'hello', name: 'DonorDevi', roomCode: ROOM });
  console.log('[donor] joining', ROOM);
})();
