'use strict';
/* node-seat.js — scripted Node player for self-play verification.
 *   node tests/node-seat.js --host --greedy --name GreedyGupta --addbot --start
 *   node tests/node-seat.js --join CODE --name RiskyRavi --bankrupt
 * Policies run on timers like the server bots. Room code written to
 * /tmp/node_seat_room.txt when hosting. */
const { TestClient } = require('./ws-client');
const BD = require('../data/boardData.json');
const C = BD.constants;

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };

const MODE = flag('--host') ? 'host' : 'join';
const POLICY = flag('--greedy') ? 'greedy' : (flag('--bankrupt') ? 'bankrupt' : 'simple');
const NAME = opt('--name', 'NodeSeat');
const ROOM = opt('--room', opt('--join', ''));
const DELAY = parseInt(opt('--delay', '700'), 10);

const c = new TestClient();
let seat = -1;
let busyUntil = 0;
let lastState = null;
// watchdog: re-run the policy on the latest snapshot every 1.2s so a missed
// message or a rejection can never stall the game
setInterval(() => {
  if (lastState) { try { onState(lastState); } catch (e) { console.error(`[node-seat ${NAME}] watchdog error:`, e.message); } }
}, 1200);

let lastAction = null;
function act(a) {
  lastAction = a;
  if (process.env.SEAT_VERBOSE) console.log(`[node-seat ${NAME}] act:`, JSON.stringify(a));
  c.send({ type: 'action', action: a });
}

function groupOf(i) { const t = BD.tiles[i]; return t.type === 'country' ? (BD.colourGroups[t.group] || []) : []; }
function countForEven(s, i) { return s.props[i].hotel ? 4 : s.props[i].houses; }
function E_canMortgageLocal(s, i) {
  const st = s.props[i];
  if (!st || st.owner === null || st.mortgaged) return false;
  const grp = groupOf(i);
  return !grp.some(x => s.props[x].houses > 0 || s.props[x].hotel);
}

function onState(s) {
  if (s.phase !== 'playing' || seat < 0) return;
  const now = Date.now();
  if (now < busyUntil) {
    // a pending decision produces no further broadcasts — re-check when free
    const wait = Math.min(busyUntil - now + 50, 2000);
    setTimeout(() => { try { onState(s); } catch (e) { /* noop */ } }, wait);
    return;
  }
  const me = s.seats[seat];
  if (!me || me.bankrupt) return;
  const isMyTurn = s.turn === seat && !s.debt;

  if (s.debt && s.debt.player === seat) {
    busyUntil = now + DELAY;
    if (POLICY === 'greedy') {
      if (!me.creditUsed) return act({ type: 'takeCreditCard' });
      for (let i = 0; i < 36; i++) if (BD.tiles[i].type === 'country' && s.props[i].owner === seat && s.props[i].hotel) return act({ type: 'sellHotel', tile: i });
      for (let i = 0; i < 36; i++) if (BD.tiles[i].type === 'country' && s.props[i].owner === seat && s.props[i].houses > 0) return act({ type: 'sellHouse', tile: i });
      for (let i = 0; i < 36; i++) if (s.props[i].owner === seat && !s.props[i].mortgaged) return act({ type: 'mortgage', tile: i });
      return act({ type: 'declareBankruptcy' });
    }
    return act({ type: 'declareBankruptcy' }); // bankrupt policy
  }

  if (s.auction) {
    if (s.auction.order.includes(seat) && !s.auction.passed.includes(seat) && s.auction.highBidder !== seat) {
      busyUntil = now + DELAY;
      const t = BD.tiles[s.auction.tile];
      const cap = POLICY === 'greedy' ? Math.min(t.price, me.cash) : 0;
      const inc = Math.max(C.auction.minIncrement, Math.round((t.price || 1000) * 0.1));
      const next = (s.auction.highBid || 0) + inc;
      if (POLICY !== 'bankrupt' && next <= cap) return act({ type: 'auctionBid', amount: next });
      return act({ type: 'auctionPass' });
    }
    return;
  }

  const offer = (s.offers || []).find(o => o.status === 'pending' && o.to === seat);
  if (offer) {
    busyUntil = now + DELAY;
    const val = (t) => t.reduce((x, i) => x + BD.tiles[i].price, 0);
    if (POLICY === 'bankrupt') return act({ type: 'tradeAccept', id: offer.id });
    const gain = offer.want.cash + val(offer.want.tiles);
    const give = offer.give.cash + val(offer.give.tiles);
    return act(gain >= give ? { type: 'tradeAccept', id: offer.id } : { type: 'tradeReject', id: offer.id });
  }

  if (isMyTurn) {
    busyUntil = now + DELAY;
    if (s.turnPhase === 'buy') {
      const t = BD.tiles[me.pos];
      if (POLICY === 'bankrupt') return act({ type: 'declineBuy' });
      if (POLICY === 'greedy') {
        const own = groupOf(me.pos).filter(x => s.props[x].owner === seat).length;
        if (me.cash >= t.price) return act({ type: 'buy' });
        if (own > 0 && !me.creditUsed && me.cash + C.creditCard.limit >= t.price) {
          act({ type: 'takeCreditCard' });
          return act({ type: 'buy' });
        }
        return act({ type: 'declineBuy' });
      }
      if (me.cash >= t.price + 1000) return act({ type: 'buy' });
      return act({ type: 'declineBuy' });
    }
    if (s.turnPhase === 'jail') {
      if (POLICY === 'bankrupt') return act({ type: 'roll' });
      if (me.jailAttempts >= 2 && me.cash >= C.jail.bailFee) return act({ type: 'payBail' });
      return act({ type: 'roll' });
    }
    if (s.turnPhase === 'preRoll') {
      if (POLICY === 'greedy') {
        // build / unmortgage management attempts (invalid ones are rejected harmlessly)
        for (let i = 0; i < 36; i++) {
          const st = s.props[i];
          if (st.owner !== seat) continue;
          if (BD.tiles[i].type !== 'country') continue;
          if (st.hotel) continue;
          const grp = groupOf(i);
          const full = grp.every(x => s.props[x].owner === seat && !s.props[x].mortgaged);
          if (!full || s.props[i].mortgaged) continue;
          const counts = grp.map(x => countForEven(s, x));
          if (st.houses === 3 && Math.min(...counts) >= 3 && me.cash >= BD.tiles[i].hotelCost) return act({ type: 'buildHotel', tile: i });
          if (st.houses < 3 && countForEven(s, i) === Math.min(...counts) && me.cash >= BD.tiles[i].houseCost) return act({ type: 'buildHouse', tile: i });
        }
        // unmortgage when rich; raise cash when poor — credit card first, then mortgage
        // tiles OUTSIDE groups where we own 2+ (never block our own monopolies)
        for (let i = 0; i < 36; i++) {
          const st = s.props[i];
          if (st.owner === seat && st.mortgaged && me.cash > 20000) return act({ type: 'unmortgage', tile: i });
        }
        if (me.cash < 1500) {
          if (!me.creditUsed && me.cash >= 0) return act({ type: 'takeCreditCard' });
          for (let i = 0; i < 36; i++) {
            const st = s.props[i];
            if (st.owner === seat && !st.mortgaged && E_canMortgageLocal(s, i)) {
              const grp = groupOf(i);
              const ownInGroup = grp.filter(x => s.props[x].owner === seat).length;
              if (ownInGroup < 3) return act({ type: 'mortgage', tile: i });
            }
          }
          for (let i = 0; i < 36; i++) {
            const st = s.props[i];
            if (st.owner === seat && !st.mortgaged && E_canMortgageLocal(s, i)) return act({ type: 'mortgage', tile: i });
          }
        }
      }
      return act({ type: 'roll' });
    }
  }
}

c.on('message', (msg) => {
  if (msg.type === 'welcome') {
    seat = msg.you;
    console.log(`[node-seat] seat=${seat} room=${msg.roomCode} policy=${POLICY}`);
    if (MODE === 'host') {
      require('fs').writeFileSync('/tmp/node_seat_room.txt', msg.roomCode);
      const sd = parseInt(opt('--startdelay', '0'), 10);
      if (!flag('--nobot')) setTimeout(() => c.send({ type: 'addBot' }), 400 + sd);
      setTimeout(() => c.send({ type: 'start' }), 900 + sd);
    }
  } else if (msg.type === 'state') {
    try { onState(msg.state); } catch (e) { console.error(`[node-seat ${NAME}] onState error:`, e.message); }
    lastState = msg.state;
  } else if (msg.type === 'error') {
    console.log(`[node-seat ${NAME}] REJECTED: ${msg.message} — last action: ${JSON.stringify(lastAction)}`);
  }
});

(async () => {
  await c.connect(parseInt(process.env.NSEAT_PORT || '8030', 10));
  if (MODE === 'host') c.send({ type: 'hello', name: NAME });
  else {
    if (!ROOM) { console.error('no room'); process.exit(1); }
    c.send({ type: 'hello', name: NAME, roomCode: ROOM.toUpperCase() });
  }
})();
