'use strict';
/* Test-bot policy: runs as timed server-side actions through engine.applyAction.
 * Decisions are deliberately simple and safe (never stalls the game). */
const E = require('./engine');
const C = E.C;
const TILES = E.TILES;

const BOT_NAMES = ['Bot Ravi', 'Bot Priya', 'Bot Arjun', 'Bot Neha', 'Bot Kabir', 'Bot Anaya'];

function ownedTiles(g, idx) { const r = []; g.props.forEach((s, i) => { if (s.owner === idx) r.push(i); }); return r; }
function groupOwnedCount(g, idx, group) { return E.BD.colourGroups[group].filter(i => g.props[i].owner === idx).length; }

function botValueOf(g, idx, tileIdx) {
  const t = TILES[tileIdx];
  let v = t.price;
  if (t.type === 'country') {
    const have = groupOwnedCount(g, idx, t.group);
    if (have === 4) v *= 2.2;        // completes colour set
    else if (have >= 2) v *= 1.5;    // monopoly-of-3 rent doubling closer
    if (have === 0 && t.price <= 2000) v *= 1.1; // cheap early buys
  } else if (t.type === 'utility') {
    const partner = g.props[t.pairedWith];
    if (partner.owner === idx) v *= 1.8;
  }
  return v;
}

/** Build management for bots. */
function botManage(room, g, idx) {
  const act = (action) => room.gameAction(idx, action, true);
  let did = false;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < E.N; i++) {
      if (E.canBuildHotel(g, idx, i) && g.players[idx].cash > TILES[i].hotelCost + 3000) { act({ type: 'buildHotel', tile: i }); did = true; }
      else if (E.canBuildHouse(g, idx, i) && g.players[idx].cash > TILES[i].houseCost + 3000) { act({ type: 'buildHouse', tile: i }); did = true; }
      else if (g.props[i].owner === idx && g.props[i].mortgaged && g.players[idx].cash > 20000) { act({ type: 'unmortgage', tile: i }); did = true; }
    }
  }
  if (!g.players[idx].hasPassport && g.players[idx].cash > 22000) { act({ type: 'redeemPassport' }); did = true; }
  return did;
}

function botDebtWork(room, g, idx) {
  const d = g.debt;
  if (!d || d.player !== idx) return;
  const act = (action) => room.gameAction(idx, action, true);
  const p = g.players[idx];
  // 1. take credit card if unused (raises 10000 instantly)
  if (!p.creditUsed) { act({ type: 'takeCreditCard' }); return; }
  // 2. sell hotels then houses
  for (let i = 0; i < E.N; i++) if (E.canSellHotel(g, idx, i)) { act({ type: 'sellHotel', tile: i }); return; }
  for (let i = 0; i < E.N; i++) if (E.canSellHouse(g, idx, i)) { act({ type: 'sellHouse', tile: i }); return; }
  // 3. mortgage unmortgaged (cheapest first)
  const mort = ownedTiles(g, idx).filter(i => E.canMortgage(g, idx, i)).sort((a, b) => TILES[a].price - TILES[b].price);
  if (mort.length) { act({ type: 'mortgage', tile: mort[0] }); return; }
  // 4. nothing left — declare bankruptcy
  act({ type: 'declareBankruptcy' });
}

function botJail(room, g, idx) {
  const p = g.players[idx];
  if (p.cash >= C.jail.bailFee * 8) return room.gameAction(idx, { type: 'payBail' }, true);
  if (p.jailAttempts >= 2 && p.cash >= C.jail.bailFee) return room.gameAction(idx, { type: 'payBail' }, true);
  room.gameAction(idx, { type: 'roll' }, true);
}

function botOnTurn(room) {
  const g = room.game;
  if (!g || g.phase !== 'playing') return;
  const idx = g.turn;
  const p = g.players[idx];
  if (!p || !p.isBot || p.bankrupt) return;
  if (g.debt) return botDebtWork(room, g, idx);

  if (g.turnPhase === 'jail') return room.schedule(() => botJail(room, g, idx), 900);
  if (g.turnPhase === 'buy') {
    const t = TILES[p.pos];
    const value = botValueOf(g, idx, p.pos);
    if (p.cash >= t.price + 800 && value >= t.price) return room.gameAction(idx, { type: 'buy' }, true);
    return room.gameAction(idx, { type: 'declineBuy' }, true);
  }
  if (g.turnPhase === 'preRoll') {
    room.schedule(() => { botManage(room, g, idx); room.schedule(() => room.gameAction(idx, { type: 'roll' }, true), 600); }, 700);
  }
}

function botOnAuction(room) {
  const g = room.game;
  const a = g && g.auction;
  if (!a) return;
  const p = g.players[g.turn];
  g.players.forEach((q, idx) => {
    if (!q.isBot || q.bankrupt || a.passed.includes(idx)) return;
    if (a.highBidder === idx) return; // currently winning
    room.schedule(() => {
      const ga = room.game && room.game.auction;
      if (!ga || ga !== g.auction) return;
      const t = TILES[ga.tile];
      const value = botValueOf(room.game, idx, ga.tile);
      const cap = Math.min(Math.floor(value * 0.65), g.players[idx].cash);
      // scale the increment to the property value so auctions resolve in seconds
      const inc = Math.max(C.auction.minIncrement, Math.round((t.price || 1000) * 0.1));
      const nextBid = (ga.highBid || 0) + inc;
      if (nextBid <= cap) room.gameAction(idx, { type: 'auctionBid', amount: nextBid }, true);
      else room.gameAction(idx, { type: 'auctionPass' }, true);
    }, 500 + Math.random() * 300);
  });
}

function botOnTradeOffer(room, offer) {
  const g = room.game;
  if (!g) return;
  const target = g.players[offer.to];
  if (!target || !target.isBot) return;
  room.schedule(() => {
    const ga = room.game;
    const o = ga.offers.find(x => x.id === offer.id && x.status === 'pending');
    if (!o) return;
    const value = (tiles) => tiles.reduce((s, i) => s + TILES[i].price, 0);
    const gain = o.want.cash + value(o.want.tiles);   // what bot receives
    const give = o.give.cash + value(o.give.tiles);   // what bot pays
    if (gain >= give * 1.15) room.gameAction(offer.to, { type: 'tradeAccept', id: o.id }, true);
    else room.gameAction(offer.to, { type: 'tradeReject', id: o.id }, true);
  }, 1400);
}

module.exports = { BOT_NAMES, botOnTurn, botOnAuction, botOnTradeOffer, botDebtWork };
