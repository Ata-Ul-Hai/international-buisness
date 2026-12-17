'use strict';
/* auto-player.js — minimal policy that drives a TestClient through the game
 * like a human clicking the UI: rolls, declines buys (→ auction), passes
 * auctions, escapes jail, settles debts (or bankrupts), responds to trades. */

function makeAutoPlayer(client, seatRef, opts = {}) {
  const state = { seat: -1, enabled: true, lastActionRev: -1, lastActAt: 0, last: null };
  setInterval(() => { if (state.last && state.enabled) react(state.last, state); }, 1500);
  client.on('message', (msg) => {
    if (msg.type !== 'state' || !state.enabled) return;
    const s = msg.state;
    state.last = msg;
    if (s.phase !== 'playing') return;
    const seat = state.seat;
    if (seat < 0) return;
    const me = s.seats[seat];
    if (!me || me.bankrupt) return;
    react(msg, state);
  });
  function react(msg, state) {
    const s = msg.state;
    if (s.phase !== 'playing' || state.seat < 0) return;
    if (msg.state.revision === state.lastActionRev && Date.now() - state.lastActAt < 3000) return; // wait for the action to land, retry after 3s if rejected
    const seat = state.seat;
    const me = s.seats[seat];
    if (!me || me.bankrupt) return;
    const isMyTurn = s.turn === seat && !s.debt;
    const act = (a) => { state.lastActionRev = msg.state.revision; state.lastActAt = Date.now(); client.send({ type: 'action', action: a }); };

    // debt resolution for me
    if (s.debt && s.debt.player === seat) {
      if (opts.debtPolicy === 'bankrupt') return act({ type: 'declareBankruptcy' });
      // try liquidation-lite: take credit, then bankrupt
      if (!me.creditUsed) return act({ type: 'takeCreditCard' });
      return act({ type: 'declareBankruptcy' });
    }

    if (isMyTurn) {
      switch (s.turnPhase) {
        case 'preRoll': return act({ type: 'roll' });
        case 'jail':
          if (me.jailAttempts >= 2 && me.cash >= 500) return act({ type: 'payBail' });
          return act({ type: 'roll' });
        case 'buy':
          return act(opts.buyPolicy === 'always' ? { type: 'buy' } : { type: 'declineBuy' });
        default: break;
      }
    }

    // auctions: pass unless holding high bid
    if (s.auction && s.auction.order.includes(seat) && !s.auction.passed.includes(seat) && s.auction.highBidder !== seat) {
      return act({ type: 'auctionPass' });
    }

    // trade offers: accept any
    const offer = (s.offers || []).find(o => o.status === 'pending' && o.to === seat);
    if (offer) return act({ type: 'tradeAccept', id: offer.id });
  }
  return state;
}

module.exports = { makeAutoPlayer };
