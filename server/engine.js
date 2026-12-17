'use strict';
/* ============================================================================
 * INTERNATIONAL BUSINESS (Ekta edition) — server-authoritative game engine.
 * Pure state machine: no IO, no timers. Dice values are injected by the caller
 * (rooms roll real RNG; tests inject fixed dice) so the engine is deterministic.
 * All money values are integers. See GAME_SPEC.md for every rule value.
 * ==========================================================================*/
const BD = require('../data/boardData.json');
const C = BD.constants;
const TILES = BD.tiles;
const GROUPS = BD.colourGroups;
const N = 36;
const START = 0, RESORT = 9, PARTY = 18, JAIL = 27;

/* ------------------------------- helpers -------------------------------- */
const tile = (i) => TILES[i];
const isBuyable = (i) => tile(i).type === 'country' || tile(i).type === 'utility';
const groupTiles = (g) => GROUPS[g] || [];
const fmt = (n) => '$' + Math.abs(n).toLocaleString('en-IN');

function makeRng(seed) { // deterministic 32-bit LCG for testable shuffles (unused for dice)
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

function createGame(playerDefs) {
  // playerDefs: [{name, colorIdx, isBot}]
  const players = playerDefs.map((p, i) => ({
    seat: i, name: p.name, colorIdx: p.colorIdx, isBot: !!p.isBot,
    cash: C.startingCash, pos: START,
    inJail: false, jailAttempts: 0,
    hasPassport: C.passport.startWith, passportRounds: 0,
    creditUsed: false, installmentsLeft: 0,
    bankrupt: false, doubles: 0,
  }));
  return {
    phase: 'playing',
    revision: 0,
    turn: 0,
    turnPhase: 'preRoll', // preRoll | jail | buy | auction | debt | over
    players,
    props: TILES.map(() => ({ owner: null, houses: 0, hotel: false, mortgaged: false })),
    bankHouses: C.buildings.bankHouses,
    bankHotels: C.buildings.bankHotels,
    dice: null,
    doublesRun: 0,
    auction: null,
    auctionQueue: [],
    debt: null,
    debtQueue: [],
    offers: [],
    log: [],
    winner: null,
    moveCounter: 0,
    logSeq: 0,
  };
}

/* --------------------------- logging & events ---------------------------- */
function logEv(g, evs, kind, msg, who) {
  const entry = { id: ++g.logSeq, t: Date.now(), kind, msg };
  if (who !== undefined && who !== null) {
    const seats = (Array.isArray(who) ? who : [who]).filter(x => Number.isInteger(x) && x >= 0);
    if (seats.length) entry.by = seats.length === 1 ? seats[0] : Array.from(new Set(seats));
  }
  g.log.push(entry);
  if (g.log.length > 400) g.log.splice(0, g.log.length - 400);
  evs.push({ type: 'log', kind, msg });
}
const activeSeats = (g) => g.players.map((p, i) => (p.bankrupt ? -1 : i)).filter(i => i >= 0);
const nameOf = (g, i) => (i === -1 ? 'the Bank' : g.players[i].name);

/* --------------------------- cash & debt engine -------------------------- */
function cashDelta(g, evs, idx, delta, reason, byIdx) {
  const p = g.players[idx];
  p.cash += delta;
  evs.push({ type: 'cash', player: idx, delta, reason, by: byIdx === undefined ? null : byIdx });
}

/** Multi-payer collection (party house / anniversary / per-site rents):
 *  payers with insufficient cash route through debt resolution (spec §4). */
function collectFromEach(g, evs, collector, per, reason) {
  if (per <= 0) return 0;
  let total = 0;
  const debts = [];
  g.players.forEach((p, i) => {
    if (i === collector || p.bankrupt) return;
    if (p.cash >= per) {
      cashDelta(g, evs, i, -per, reason, collector);
      total += per;
    } else {
      debts.push({ player: i, amount: per, creditor: collector, distribute: [{ to: collector, amount: per }], after: 'endTurn' });
    }
  });
  if (total > 0) cashDelta(g, evs, collector, total, reason + ' (collected)', null);
  if (debts.length > 0) {
    const first = debts.shift();
    g.debtQueue.push(...debts);
    enterDebt(g, evs, first.player, first.amount, first.creditor, first.distribute, first.after);
  }
  return total;
}

/** Enter debt resolution. distribute: [{to, amount}] credited on settlement.
 *  after: 'endTurn' | 'freeAndEndTurn' — what to finish once settled. */
function enterDebt(g, evs, idx, amount, creditorIdx, distribute, after) {
  const p = g.players[idx];
  const remaining = amount - p.cash;
  if (remaining <= 0) return false; // caller pays directly instead
  g.debt = { player: idx, amount, creditor: creditorIdx, distribute, after };
  g.turnPhase = 'debt';
  logEv(g, evs, 'debt', `${p.name} owes ${fmt(amount)} to ${nameOf(g, creditorIdx)} and must raise cash (sell buildings, mortgage, trade, or take the credit card).`, [idx, creditorIdx, ...(distribute || []).map(x => x.to)]);
  return true;
}

/** Single-debtor payment: direct if affordable, else debt-resolution. */
function payOrDebt(g, evs, idx, amount, creditorIdx, reason, after, distribute) {
  const p = g.players[idx];
  if (p.cash >= amount) {
    cashDelta(g, evs, idx, -amount, reason, creditorIdx);
    if (creditorIdx >= 0) cashDelta(g, evs, creditorIdx, amount, reason + ' (received)', idx);
    (distribute || []).forEach(({ to, amount: shareAmt }) => cashDelta(g, evs, to, shareAmt, reason + ' (share)', idx));
    return false;
  }
  const dist = distribute || (creditorIdx >= 0 ? [{ to: creditorIdx, amount }] : []);
  return enterDebt(g, evs, idx, amount, creditorIdx, dist, after);
}

function settleDebt(g, evs) {
  const d = g.debt;
  if (!d) return;
  const p = g.players[d.player];
  cashDelta(g, evs, d.player, -d.amount, 'debt settled', d.creditor);
  d.distribute.forEach(({ to, amount }) => cashDelta(g, evs, to, amount, 'debt settlement received', d.player));
  g.debt = null;
  logEv(g, evs, 'debt', `${p.name} settled the debt of ${fmt(d.amount)}.`, [d.player, ...d.distribute.map(x => x.to)]);
  if (d.after === 'freeAndEndTurn' && p.inJail) {
    p.inJail = false; p.jailAttempts = 0;
    logEv(g, evs, 'jail', `${p.name} paid the forced bail and is free (turn ends).`, d.player);
  }
  nextDebtOrResume(g, evs);
}

function nextDebtOrResume(g, evs) {
  while (g.debtQueue.length) {
    const next = g.debtQueue.shift();
    if (!g.players[next.player].bankrupt) {
      enterDebt(g, evs, next.player, next.amount, next.creditor, next.distribute, next.after);
      return;
    }
  }
  nextAuctionOrResume(g, evs);
}

function netWorth(g, idx) {
  const p = g.players[idx];
  let w = p.cash;
  g.props.forEach((s, i) => {
    if (s.owner !== idx) return;
    const t = tile(i);
    w += s.mortgaged ? t.mortgage : t.price;
    if (!s.mortgaged) {
      if (t.type === 'country') w += s.houses * (t.price / 2) + (s.hotel ? t.price : 0);
    }
  });
  return w - p.installmentsLeft * C.creditCard.installment;
}

/* ------------------------------ movement --------------------------------- */
/** Move pawn step-by-step. Returns truncated final path. Emits salary events. */
function advance(g, evs, idx, steps) {
  const p = g.players[idx];
  const path = [p.pos];
  for (let s = 0; s < steps; s++) {
    p.pos = (p.pos + 1) % N;
    path.push(p.pos);
    if (p.pos === START) {
      cashDelta(g, evs, idx, C.salaryPassStart, 'START salary');
      logEv(g, evs, 'cash', `${p.name} collected ${fmt(C.salaryPassStart)} salary on START.`, idx);
      onPassStart(g, evs, idx); // may cancel the rest of the move (credit default → jail)
      if (p.inJail) break;
    }
  }
  evs.push({ type: 'move', player: idx, path });
  return path;
}

function onPassStart(g, evs, idx) {
  const p = g.players[idx];
  // Passport auto-redeem countdown
  if (!p.hasPassport && p.passportRounds > 0) {
    p.passportRounds--;
    if (p.passportRounds === 0) {
      p.hasPassport = true;
      logEv(g, evs, 'passport', `${p.name} completed ${C.passport.autoRedeemAfterStartPasses} rounds and got their PASSPORT back.`, idx);
      evs.push({ type: 'passport', player: idx, state: 'redeemed' });
    }
  }
  // Credit-card installment
  if (p.installmentsLeft > 0) {
    if (p.cash >= C.creditCard.installment) {
      cashDelta(g, evs, idx, -C.creditCard.installment, 'credit card installment');
      p.installmentsLeft--;
      logEv(g, evs, 'cash', `${p.name} paid ${fmt(C.creditCard.installment)} credit installment (${C.creditCard.installments - p.installmentsLeft}/${C.creditCard.installments}).`, idx);
    } else {
      sendToJail(g, evs, idx, 'missed credit-card installment (no salary)');
      logEv(g, evs, 'jail', `${p.name} could not pay the ${fmt(C.creditCard.installment)} installment and goes directly to JAIL.`, idx);
    }
  }
}

function sendToJail(g, evs, idx, reason) {
  const p = g.players[idx];
  p.pos = JAIL; p.inJail = true; p.jailAttempts = 0; p.doubles = 0;
  evs.push({ type: 'jail', player: idx, reason: reason || '' });
  logEv(g, evs, 'jail', `${p.name} is IN JAIL${reason ? ' (' + reason + ')' : ''}. Bail ${fmt(C.jail.bailFee)}, roll doubles, or credit-card exit ${fmt(C.jail.creditCardExitFee)}.`, idx);
}

/* ------------------------------- rent ------------------------------------ */
function calcRent(g, i) {
  const s = g.props[i], t = tile(i);
  if (s.mortgaged || s.owner === null) return 0;
  if (t.type === 'utility') {
    const partner = g.props[t.pairedWith];
    return partner && partner.owner === s.owner ? t.pairedRent : t.baseRent;
  }
  if (s.hotel) return t.rents.hotel;
  if (s.houses === 3) return t.rents.house3;
  if (s.houses === 2) return t.rents.house2;
  if (s.houses === 1) return t.rents.house1;
  // Unimproved: owning 3+ of the colour group doubles rent (authentic Indian rule)
  const owned = groupTiles(t.group).filter(x => g.props[x].owner === s.owner).length;
  if (owned >= C.monopoly.sitesNeededForDoubleRent) return t.rents.siteOnly * 2;
  return t.rents.siteOnly;
}

/* --------------------------- landing resolution --------------------------- */
function resolveLanding(g, evs, idx) {
  const p = g.players[idx];
  const i = p.pos, t = tile(i);
  logEv(g, evs, 'move', `${p.name} landed on ${t.name} (#${i}).`, idx);

  if (t.type === 'start' || t.type === 'resort' || t.type === 'partyhouse' ||
      t.type === 'customduty' || t.type === 'travellingduty' || t.type === 'jail' ||
      t.type === 'uno' || t.type === 'chance' || isBuyable(i)) {
    switch (t.type) {
      case 'resort': {
        const others = g.players.filter(q => !q.bankrupt).length - 1;
        const total = others * C.resort.payEach;
        if (total > 0) {
          logEv(g, evs, 'cash', `${p.name} pays ${fmt(C.resort.payEach)} to each other player at the RESORT (total ${fmt(total)}).`, activeSeats(g));
          const shares = g.players.map((q, j) => ({ to: j, amount: C.resort.payEach })).filter(x => x.to !== idx && !g.players[x.to].bankrupt);
          payOrDebt(g, evs, idx, total, -1, 'resort expenses', 'endTurn', shares);
        }
        return;
      }
      case 'partyhouse': {
        logEv(g, evs, 'cash', `PARTY HOUSE! ${p.name} collects ${fmt(C.partyHouse.collectFromEach)} from each player.`, activeSeats(g));
        collectFromEach(g, evs, idx, C.partyHouse.collectFromEach, 'party house');
        return;
      }
      case 'customduty':
      case 'travellingduty': {
        const rate = t.taxPerCountry, max = t.maxTax;
        const countries = g.players[idx] && g.props.filter((s, j) => s.owner === idx && tile(j).type === 'country').length;
        const amt = Math.min(countries * rate, max);
        logEv(g, evs, 'cash', `${t.name}: ${p.name} pays ${fmt(amt)} (${fmt(rate)} × ${countries} countries).`, idx);
        payOrDebt(g, evs, idx, amt, -1, t.name.toLowerCase(), 'endTurn');
        return;
      }
      case 'jail':
        sendToJail(g, evs, idx, 'arrived on the JAIL square by dice roll');
        return;
      case 'uno':
      case 'chance': {
        const total = g.dice ? g.dice.d1 + g.dice.d2 : 7;
        const table = t.type === 'uno'
          ? (total % 2 === 1 ? BD.unoEvents.payOdd : BD.unoEvents.receiveEven)
          : (total % 2 === 0 ? BD.chanceEvents.payEven : BD.chanceEvents.receiveOdd);
        const ev = table[String(total)];
        logEv(g, evs, 'card', `${t.name} #${total}: ${ev.text}`, idx);
        evs.push({ type: 'card', kind: t.type.toUpperCase(), total, text: ev.text, action: ev.action, amount: ev.amount || 0, player: idx });
        applyCardEvent(g, evs, idx, ev);
        return;
      }
      default: break; // start handled during movement
    }
  }

  if (isBuyable(i)) {
    const s = g.props[i];
    if (s.owner === null) {
      g.turnPhase = 'buy';
      evs.push({ type: 'buyOffer', player: idx, tile: i });
      if (p.cash >= t.price) {
        logEv(g, evs, 'buy', `${p.name} may buy ${t.name} for ${fmt(t.price)} or send it to auction.`, idx);
      } else {
        logEv(g, evs, 'buy', `${p.name} landed on ${t.name} (${fmt(t.price)}) — raise cash by mortgaging/trading or send to auction.`, idx);
      }
      return;
    }
    if (s.owner === idx) {
      logEv(g, evs, 'move', `${p.name} rests on their own ${t.name}.`, idx);
      return;
    }
    const owner = g.players[s.owner];
    if (s.mortgaged) {
      logEv(g, evs, 'rent', `${t.name} is mortgaged. No rent owed.`, [idx, s.owner]);
      return;
    }
    if (!owner.hasPassport) {
      logEv(g, evs, 'rent', `${owner.name} has no passport. Rent on ${t.name} is WAIVED.`, [idx, s.owner]);
      evs.push({ type: 'passport', player: s.owner, state: 'rentWaived' });
      return;
    }
    const rent = calcRent(g, i);
    logEv(g, evs, 'rent', `${p.name} pays ${fmt(rent)} rent to ${owner.name} for ${t.name}.`, [idx, s.owner]);
    payOrDebt(g, evs, idx, rent, s.owner, 'rent', 'endTurn');
    return;
  }
}

function applyCardEvent(g, evs, idx, ev) {
  const p = g.players[idx];
  switch (ev.action) {
    case 'receive':
      cashDelta(g, evs, idx, ev.amount, 'card reward');
      return;
    case 'pay':
      payOrDebt(g, evs, idx, ev.amount, -1, 'card penalty', 'endTurn');
      return;
    case 'collectAll':
      collectFromEach(g, evs, idx, ev.amount, 'anniversary');
      return;
    case 'collectSites': {
      if (!p.hasPassport) {
        logEv(g, evs, 'passport', `${p.name} has no passport. The per-site collection is waived.`, idx);
        evs.push({ type: 'passport', player: idx, state: 'rentWaived' });
        return;
      }
      const sites = g.props.filter((s, j) => s.owner === idx).length;
      collectFromEach(g, evs, idx, ev.amount * sites, 'per-site collection');
      return;
    }
    case 'partyHouse': {
      p.pos = PARTY;
      evs.push({ type: 'move', player: idx, path: [p.pos], jump: true });
      logEv(g, evs, 'cash', `${p.name} was sent to the PARTY HOUSE and collects ${fmt(C.partyHouse.collectFromEach)} from each player.`, activeSeats(g));
      collectFromEach(g, evs, idx, C.partyHouse.collectFromEach, 'party house');
      return;
    }
    case 'jail':
      sendToJail(g, evs, idx, 'UNO/CHANCE send (no salary)');
      return;
    case 'passport':
      p.hasPassport = false;
      p.passportRounds = C.passport.autoRedeemAfterStartPasses;
      evs.push({ type: 'passport', player: idx, state: 'surrendered' });
      logEv(g, evs, 'passport', `${p.name} SUBMITTED their passport. No rent collection until redeemed (${fmt(C.passport.redeemFee)} early or ${C.passport.autoRedeemAfterStartPasses} START passes).`, idx);
      return;
    case 'repairs': {
      let houses = 0, hotels = 0;
      g.props.forEach((s, j) => { if (s.owner === idx) { houses += s.houses; if (s.hotel) hotels++; } });
      const amt = houses * ev.houseCost + hotels * ev.hotelCost;
      logEv(g, evs, 'cash', `Repairs for ${p.name}: ${houses} houses + ${hotels} hotels = ${fmt(amt)}.`, idx);
      if (amt > 0) payOrDebt(g, evs, idx, amt, -1, 'repairs', 'endTurn');
      return;
    }
    default:
      break;
  }
}

/* ------------------------------ turn flow --------------------------------- */
function endTurn(g, evs) {
  if (g.phase !== 'playing') return;
  if (g.debt || g.debtQueue.length || g.auction || g.turnPhase === 'buy') return; // wait for resolution
  const p = g.players[g.turn];
  const lastWasDouble = !!(g.dice && g.dice.d1 === g.dice.d2);
  if (lastWasDouble && !p.inJail && !p.bankrupt) {
    // extra roll from doubles
    g.turnPhase = 'preRoll';
    evs.push({ type: 'turn', player: g.turn, extra: true });
    logEv(g, evs, 'turn', `${p.name} rolled doubles and rolls again!`, g.turn);
    return;
  }
  p.doubles = 0;
  let next = g.turn;
  for (let k = 1; k <= g.players.length; k++) {
    const cand = (g.turn + k) % g.players.length;
    if (!g.players[cand].bankrupt) { next = cand; break; }
  }
  g.turn = next;
  const np = g.players[next];
  g.dice = null;
  g.turnPhase = np.inJail ? 'jail' : 'preRoll';
  evs.push({ type: 'turn', player: next, extra: false });
  logEv(g, evs, 'turn', `${np.name}'s turn.`, next);
}

function rollDice(g, evs, idx, d1, d2) {
  const p = g.players[idx];
  const total = d1 + d2;
  g.dice = { d1, d2, total };
  const doubles = d1 === d2;
  evs.push({ type: 'dice', player: idx, d1, d2, total, doubles });

  if (g.turnPhase === 'jail') {
    const escaped = C.jail.escapeOnAnyDoubles ? doubles : total === C.jail.escapeRollTotal;
    if (escaped) {
      p.inJail = false; p.jailAttempts = 0;
      logEv(g, evs, 'jail', `${p.name} rolled doubles (${d1}+${d2}=${total}). ESCAPED JAIL and moves!`, idx);
      evs.push({ type: 'jailEscape', player: idx });
      advance(g, evs, idx, total);
      resolveLanding(g, evs, idx);
      g.dice = null; // jail dice never grant an extra roll (locked)
      endTurn(g, evs);
    } else {
      p.jailAttempts++;
      logEv(g, evs, 'jail', `${p.name} rolled ${d1}+${d2}=${total}. Escape failed (attempt ${p.jailAttempts} of ${C.jail.maxAttempts}).`, idx);
      if (p.jailAttempts >= C.jail.maxAttempts) {
        if (C.jail.forcedBailOnFinalFailure > 0) {
          logEv(g, evs, 'jail', `3rd failed attempt: ${p.name} MUST pay ${fmt(C.jail.forcedBailOnFinalFailure)} bail. Turn ends without moving.`, idx);
          if (!payOrDebt(g, evs, idx, C.jail.forcedBailOnFinalFailure, -1, 'forced jail bail', 'freeAndEndTurn')) {
            p.inJail = false; p.jailAttempts = 0;
            logEv(g, evs, 'jail', `${p.name} paid the forced bail and is free (turn ends).`, idx);
            evs.push({ type: 'jailEscape', player: idx });
            g.dice = null;
            endTurn(g, evs);
          }
        } else {
          p.inJail = false; p.jailAttempts = 0;
          logEv(g, evs, 'jail', `3rd failed attempt: ${p.name} is freed after ${C.jail.maxAttempts} turns with no bail fee (turn ends).`, idx);
          evs.push({ type: 'jailEscape', player: idx });
          g.dice = null;
          endTurn(g, evs);
        }
      } else {
        evs.push({ type: 'jailStay', player: idx, attempts: p.jailAttempts });
        g.dice = null;
        endTurn(g, evs);
      }
    }
    return;
  }

  // normal roll: consecutive doubles counted; a non-double resets the run
  if (doubles) p.doubles++; else p.doubles = 0;
  if (p.doubles >= 3) {
    logEv(g, evs, 'jail', `THREE doubles in a row! ${p.name} is sent directly to JAIL (no salary).`, idx);
    sendToJail(g, evs, idx, 'three consecutive doubles (no salary)');
    endTurn(g, evs);
    return;
  }
  advance(g, evs, idx, total);
  resolveLanding(g, evs, idx);
  endTurn(g, evs);
}

/* ------------------------------ buy & auction ----------------------------- */
function buyTile(g, evs, idx, i) {
  const p = g.players[idx], t = tile(i);
  if (p.cash < t.price || g.props[i].owner !== null) return false;
  cashDelta(g, evs, idx, -t.price, `bought ${t.name}`);
  g.props[i].owner = idx;
  evs.push({ type: 'deed', tile: i, player: idx });
  logEv(g, evs, 'buy', `${p.name} bought ${t.name} for ${fmt(t.price)}.`, idx);
  g.turnPhase = 'preRoll'; // decision resolved — endTurn's deferred-decision guard must not block
  endTurn(g, evs);
  return true;
}

function startAuction(g, evs, i) {
  const order = g.players.map((p, j) => j).filter(j => !g.players[j].bankrupt);
  g.auction = { tile: i, highBid: 0, highBidder: null, passed: [], order };
  g.turnPhase = 'auction';
  evs.push({ type: 'auction', phase: 'start', tile: i, order });
  logEv(g, evs, 'auction', `AUCTION of ${tile(i).name} (printed ${fmt(tile(i).price)}). Bids from ${fmt(C.auction.minBid)} in ${fmt(C.auction.minIncrement)} steps.`, order);
}

function auctionBid(g, evs, idx, amount) {
  const a = g.auction;
  if (!a || a.passed.includes(idx) || g.players[idx].bankrupt) return false;
  if (!Number.isInteger(amount) || amount < C.auction.minBid) return false;
  if (amount <= a.highBid && a.highBidder !== null) return false;
  if (a.highBidder === null && amount < C.auction.minBid) return false;
  if (amount > g.players[idx].cash) return false;
  const step = a.highBidder === null ? C.auction.minBid : C.auction.minIncrement;
  if (a.highBidder !== null && amount < a.highBid + step) return false;
  a.highBid = amount; a.highBidder = idx;
  evs.push({ type: 'auction', phase: 'bid', tile: a.tile, bidder: idx, amount });
  logEv(g, evs, 'auction', `${g.players[idx].name} bids ${fmt(amount)} for ${tile(a.tile).name}.`, idx);
  checkAuctionEnd(g, evs);
  return true;
}

function auctionPass(g, evs, idx) {
  const a = g.auction;
  if (!a || a.passed.includes(idx) || a.highBidder === idx) return false;
  a.passed.push(idx);
  evs.push({ type: 'auction', phase: 'pass', tile: a.tile, bidder: idx });
  logEv(g, evs, 'auction', `${g.players[idx].name} passes.`, idx);
  checkAuctionEnd(g, evs);
  return true;
}

function checkAuctionEnd(g, evs) {
  const a = g.auction;
  if (!a) return;
  const active = a.order.filter(j => !a.passed.includes(j));
  const done = (active.length === 1 && a.highBidder === active[0]) || active.length === 0;
  if (!done) return;
  const i = a.tile;
  if (a.highBidder !== null && a.highBid >= C.auction.minBid) {
    const w = g.players[a.highBidder];
    cashDelta(g, evs, a.highBidder, -a.highBid, `won auction of ${tile(i).name}`);
    g.props[i].owner = a.highBidder;
    evs.push({ type: 'auction', phase: 'sold', tile: i, bidder: a.highBidder, amount: a.highBid });
    evs.push({ type: 'deed', tile: i, player: a.highBidder });
    logEv(g, evs, 'auction', `${w.name} WON ${tile(i).name} at auction for ${fmt(a.highBid)}.`, a.order);
  } else {
    evs.push({ type: 'auction', phase: 'unsold', tile: i });
    logEv(g, evs, 'auction', `No bids. ${tile(i).name} stays with the bank.`, a.order);
  }
  g.auction = null;
  nextAuctionOrResume(g, evs);
}

function nextAuctionOrResume(g, evs) {
  if (g.phase !== 'playing') return;
  if (g.auctionQueue.length) {
    const next = g.auctionQueue.shift();
    logEv(g, evs, 'auction', `Next auction from the bank's returned properties…`, activeSeats(g));
    startAuction(g, evs, next);
    return;
  }
  endTurn(g, evs);
}

/* --------------------------- buildings & mortgage ------------------------- */
function countForEven(g, i) {
  const s = g.props[i];
  return s.hotel ? C.buildings.maxHouses + 1 : s.houses;
}
function groupOf(g, i) {
  const t = tile(i);
  return t.type === 'country' ? groupTiles(t.group) : [i];
}
function ownedGroupTiles(g, idx, i) {
  return groupOf(g, i).filter(x => g.props[x].owner === idx);
}
function canBuildHouse(g, idx, i) {
  const s = g.props[i], t = tile(i);
  if (t.type !== 'country' || s.owner !== idx || s.mortgaged || s.hotel || s.houses >= C.buildings.maxHouses) return false;
  const owned = ownedGroupTiles(g, idx, i);
  // 3+ of the same colour group unlocks building, with none mortgaged
  if (owned.length < C.monopoly.sitesNeededForDoubleRent) return false;
  if (!owned.every(x => !g.props[x].mortgaged)) return false;
  // even build across owned sites in the group
  const counts = owned.map(x => countForEven(g, x));
  if (countForEven(g, i) !== Math.min(...counts)) return false;
  return g.bankHouses > 0 && g.players[idx].cash >= t.houseCost;
}
function buildHouse(g, evs, idx, i) {
  if (!canBuildHouse(g, idx, i)) return false;
  const t = tile(i), s = g.props[i];
  cashDelta(g, evs, idx, -t.houseCost, `built house on ${t.name}`);
  s.houses++; g.bankHouses--;
  evs.push({ type: 'build', tile: i, what: 'house', count: s.houses });
  logEv(g, evs, 'build', `${g.players[idx].name} built house #${s.houses} on ${t.name} (−${fmt(t.houseCost)}). Bank houses left: ${g.bankHouses}.`, idx);
  return true;
}
function canBuildHotel(g, idx, i) {
  const s = g.props[i], t = tile(i);
  if (t.type !== 'country' || s.owner !== idx || s.mortgaged || s.hotel || s.houses !== C.buildings.maxHouses) return false;
  const owned = ownedGroupTiles(g, idx, i);
  if (owned.length < C.monopoly.sitesNeededForDoubleRent) return false;
  if (!owned.every(x => !g.props[x].mortgaged)) return false;
  const counts = owned.map(x => countForEven(g, x));
  if (countForEven(g, i) !== Math.min(...counts)) return false;
  return g.bankHotels > 0 && g.players[idx].cash >= t.hotelCost;
}
function buildHotel(g, evs, idx, i) {
  if (!canBuildHotel(g, idx, i)) return false;
  const t = tile(i), s = g.props[i];
  cashDelta(g, evs, idx, -t.hotelCost, `built hotel on ${t.name}`);
  s.hotel = true;
  g.bankHouses += C.buildings.maxHouses; // the 3 houses return to bank supply
  g.bankHotels--;
  evs.push({ type: 'build', tile: i, what: 'hotel' });
  logEv(g, evs, 'build', `${g.players[idx].name} erected a HOTEL on ${t.name} (−${fmt(t.hotelCost)}; 3 houses returned to bank).`, idx);
  return true;
}
function canSellHouse(g, idx, i) {
  const s = g.props[i];
  if (tile(i).type !== 'country' || s.owner !== idx || s.hotel || s.houses <= 0) return false;
  const owned = ownedGroupTiles(g, idx, i);
  const counts = owned.map(x => countForEven(g, x));
  return countForEven(g, i) === Math.max(...counts); // even sell
}
function sellHouse(g, evs, idx, i) {
  if (!canSellHouse(g, idx, i)) return false;
  const t = tile(i), s = g.props[i];
  s.houses--; g.bankHouses++;
  cashDelta(g, evs, idx, t.price / 2, `sold house on ${t.name}`);
  evs.push({ type: 'sell', tile: i, what: 'house', count: s.houses });
  logEv(g, evs, 'build', `${g.players[idx].name} sold a house on ${t.name} (+${fmt(t.price / 2)}).`, idx);
  return true;
}
function canSellHotel(g, idx, i) {
  const s = g.props[i];
  return tile(i).type === 'country' && s.owner === idx && s.hotel && g.bankHouses >= C.buildings.maxHouses;
}
function sellHotel(g, evs, idx, i) {
  if (!canSellHotel(g, idx, i)) return false;
  const t = tile(i), s = g.props[i];
  s.hotel = false;
  g.bankHotels++; g.bankHouses -= C.buildings.maxHouses;
  cashDelta(g, evs, idx, 2 * t.price, `sold hotel on ${t.name}`);
  evs.push({ type: 'sell', tile: i, what: 'hotel' });
  logEv(g, evs, 'build', `${g.players[idx].name} sold the hotel on ${t.name} (+${fmt(2 * t.price)}); 3 houses replaced from bank.`, idx);
  return true;
}
function canMortgage(g, idx, i) {
  const s = g.props[i];
  if (s.owner !== idx || s.mortgaged) return false;
  return !ownedGroupTiles(g, idx, i).some(x => g.props[x].houses > 0 || g.props[x].hotel);
}
function mortgageTile(g, evs, idx, i) {
  if (!canMortgage(g, idx, i)) return false;
  const t = tile(i);
  g.props[i].mortgaged = true;
  cashDelta(g, evs, idx, t.mortgage, `mortgaged ${t.name}`);
  evs.push({ type: 'mortgage', tile: i, set: true });
  logEv(g, evs, 'mortgage', `${g.players[idx].name} mortgaged ${t.name} (+${fmt(t.mortgage)}).`, idx);
  return true;
}
function canUnmortgage(g, idx, i) {
  const s = g.props[i];
  if (s.owner !== idx || !s.mortgaged) return false;
  return g.players[idx].cash >= Math.ceil(t_price(i).mortgage * (1 + C.mortgage.unmortgageInterest));
}
function t_price(i) { return tile(i); }
function unmortgageTile(g, evs, idx, i) {
  const t = tile(i), s = g.props[i];
  const cost = Math.ceil(t.mortgage * (1 + C.mortgage.unmortgageInterest));
  if (s.owner !== idx || !s.mortgaged || g.players[idx].cash < cost) return false;
  g.props[i].mortgaged = false;
  cashDelta(g, evs, idx, -cost, `unmortgaged ${t.name}`);
  evs.push({ type: 'mortgage', tile: i, set: false });
  logEv(g, evs, 'mortgage', `${g.players[idx].name} reclaimed the mortgage on ${t.name} (−${fmt(cost)} = value + 10%).`, idx);
  return true;
}

/* ------------------------- passport & credit card ------------------------- */
function redeemPassport(g, evs, idx) {
  const p = g.players[idx];
  if (p.hasPassport || p.cash < C.passport.redeemFee) return false;
  cashDelta(g, evs, idx, -C.passport.redeemFee, 'passport redemption');
  p.hasPassport = true; p.passportRounds = 0;
  evs.push({ type: 'passport', player: idx, state: 'redeemed' });
  logEv(g, evs, 'passport', `${p.name} redeemed their PASSPORT for ${fmt(C.passport.redeemFee)}.`, idx);
  return true;
}
function takeCreditCard(g, evs, idx) {
  const p = g.players[idx];
  if (p.creditUsed || p.bankrupt) return false;
  p.creditUsed = true;
  p.installmentsLeft = C.creditCard.installments;
  cashDelta(g, evs, idx, C.creditCard.limit, 'credit card loan');
  logEv(g, evs, 'cash', `${p.name} drew the ${fmt(C.creditCard.limit)} credit-card loan: ${C.creditCard.installments} × ${fmt(C.creditCard.installment)} due on each START pass.`, idx);
  return true;
}

/* --------------------------------- trades --------------------------------- */
function tilesUnimproved(g, tiles) {
  return tiles.every(i => {
    const s = g.props[i];
    if (!s || s.owner === null) return false;
    if (tile(i).type === 'country') return s.houses === 0 && !s.hotel;
    return true;
  });
}
function offerOwnedBy(g, tiles, idx) {
  return tiles.every(i => g.props[i] && g.props[i].owner === idx);
}
function describeTradeSide(side) {
  const parts = [];
  if (side.cash) parts.push(fmt(side.cash));
  (side.tiles || []).forEach(i => parts.push(tile(i).name));
  return parts.length ? parts.join(' + ') : 'nothing';
}
function createTrade(g, evs, from, to, give, want) {
  if (g.phase !== 'playing' || g.auction) return { ok: false, why: 'No trades while an auction is running.' };
  const fp = g.players[from], tp = g.players[to];
  if (!fp || !tp || fp.bankrupt || tp.bankrupt || from === to) return { ok: false, why: 'Invalid trade partners.' };
  if (g.debt && g.debt.player !== from && g.debt.player !== to) return { ok: false, why: 'Game is waiting for debt settlement.' };
  give = { cash: give.cash | 0, tiles: (give.tiles || []).slice().sort((a, b) => a - b) };
  want = { cash: want.cash | 0, tiles: (want.tiles || []).slice().sort((a, b) => a - b) };
  if (give.cash < 0 || want.cash < 0) return { ok: false, why: 'Negative cash.' };
  if (!tilesUnimproved(g, give.tiles) || !offerOwnedBy(g, give.tiles, from)) return { ok: false, why: 'You may only offer unimproved properties you own.' };
  if (!tilesUnimproved(g, want.tiles) || !offerOwnedBy(g, want.tiles, to)) return { ok: false, why: 'Requested properties must be unimproved and owned by the target.' };
  if (give.cash > fp.cash) return { ok: false, why: 'You cannot offer more cash than you have.' };
  if (want.cash > tp.cash) return { ok: false, why: 'Target cannot afford that cash.' };
  if (!give.cash && !give.tiles.length && !want.cash && !want.tiles.length) return { ok: false, why: 'Empty trade.' };
  const id = ++g.moveCounter + '-T';
  const offer = { id, from, to, give, want, status: 'pending' };
  g.offers.push(offer);
  evs.push({ type: 'tradeOffer', offer: { ...offer } });
  logEv(g, evs, 'trade', `${fp.name} proposed a trade to ${tp.name}: gives ${describeTradeSide(give)} for ${describeTradeSide(want)}.`, [from, to]);
  return { ok: true, id };
}
function acceptTrade(g, evs, idx, id) {
  const o = g.offers.find(x => x.id === id);
  if (!o || o.status !== 'pending' || idx !== o.to) return { ok: false, why: 'No such pending offer.' };
  // revalidate atomically
  if (!offerOwnedBy(g, o.give.tiles, o.from) || !offerOwnedBy(g, o.want.tiles, o.to) ||
      !tilesUnimproved(g, o.give.tiles) || !tilesUnimproved(g, o.want.tiles) ||
      g.players[o.from].cash < o.give.cash || g.players[o.to].cash < o.want.cash) {
    o.status = 'invalid';
    return { ok: false, why: 'Offer is no longer valid.' };
  }
  o.status = 'accepted';
  pruneOffers(g);
  cashDelta(g, evs, o.from, -o.give.cash, 'trade');
  cashDelta(g, evs, o.to, o.give.cash, 'trade');
  cashDelta(g, evs, o.to, -o.want.cash, 'trade');
  cashDelta(g, evs, o.from, o.want.cash, 'trade');
  o.give.tiles.forEach(i => { g.props[i].owner = o.to; evs.push({ type: 'deed', tile: i, player: o.to }); });
  o.want.tiles.forEach(i => { g.props[i].owner = o.from; evs.push({ type: 'deed', tile: i, player: o.from }); });
  logEv(g, evs, 'trade', `Trade accepted: ${g.players[o.from].name} gives ${describeTradeSide(o.give)} to ${g.players[o.to].name} for ${describeTradeSide(o.want)}.`, [o.from, o.to]);
  return { ok: true };
}
function rejectTrade(g, evs, idx, id) {
  const o = g.offers.find(x => x.id === id);
  if (!o || o.status !== 'pending') return false;
  o.status = idx === o.to ? 'rejected' : 'withdrawn';
  evs.push({ type: 'tradeRejected', id, by: idx, status: o.status });
  logEv(g, evs, 'trade', `Trade ${o.status} (${g.players[o.from].name} <-> ${g.players[o.to].name}).`, [o.from, o.to]);
  pruneOffers(g);
  return true;
}

function pruneOffers(g) {
  const pending = g.offers.filter(o => o.status === 'pending');
  const done = g.offers.filter(o => o.status !== 'pending').slice(-8);
  g.offers = pending.concat(done);
}

/* ------------------------------- bankruptcy ------------------------------- */
function liquidateBuildings(g, evs, idx) {
  // sell all hotels then houses (even-sell aware loop) — proceeds add to debtor cash
  let guard = 500;
  while (guard-- > 0) {
    const hotelIdx = g.props.findIndex((s, i) => s.owner === idx && s.hotel);
    if (hotelIdx >= 0) { if (!sellHotel(g, evs, idx, hotelIdx)) break; continue; }
    const houseIdx = g.props.findIndex((s, i) => canSellHouse(g, idx, i));
    if (houseIdx >= 0) { if (!sellHouse(g, evs, idx, houseIdx)) break; continue; }
    // even-sell may block: force-sell any remaining house even if uneven (bankruptcy exception)
    const anyHouse = g.props.findIndex((s, i) => s.owner === idx && s.houses > 0);
    if (anyHouse >= 0) {
      const t = tile(anyHouse), s = g.props[anyHouse];
      s.houses--; g.bankHouses++;
      cashDelta(g, evs, idx, t.price / 2, 'bankruptcy building sale');
      continue;
    }
    break;
  }
}

function declareBankruptcy(g, evs, idx) {
  const p = g.players[idx];
  if (p.bankrupt) return false;
  const d = g.debt && g.debt.player === idx ? g.debt : null;
  liquidateBuildings(g, evs, idx);
  p.bankrupt = true;
  p.inJail = false;

  const cash = p.cash;
  p.cash = 0;
  if (cash > 0) logEv(g, evs, 'bankrupt', `${p.name} is BANKRUPT — ${fmt(cash)} cash forfeit to the bank.`, idx);

  const returned = [];
  g.props.forEach((s, i) => {
    if (s.owner === idx) {
      s.owner = null;
      s.mortgaged = false;
      evs.push({ type: 'deed', tile: i, player: null });
      returned.push(i);
    }
  });

  // The bank pays any debt owed to other players (rent, resort shares) on the
  // bankrupt player's behalf — assets go to the bank, not to the creditor.
  const shares = (d && Array.isArray(d.distribute) && d.distribute.length)
    ? d.distribute
    : (d && d.creditor >= 0 ? [{ to: d.creditor, amount: d.amount }] : []);
  const paid = [];
  shares.forEach(({ to, amount }) => {
    if (!Number.isInteger(to) || to < 0 || to === idx || to >= g.players.length) return;
    if (!amount || amount <= 0 || g.players[to].bankrupt) return;
    cashDelta(g, evs, to, amount, 'bank pays bankrupt player\'s debt', idx);
    paid.push({ to, amount });
  });
  if (paid.length) {
    const parts = paid.map(x => `${fmt(x.amount)} to ${g.players[x.to].name}`);
    logEv(g, evs, 'bankrupt', `The bank pays ${parts.join(', ')} on ${p.name}'s behalf.`, [idx, ...paid.map(x => x.to)]);
  }

  if (returned.length) {
    logEv(g, evs, 'bankrupt', `${p.name} is BANKRUPT — ${returned.length} propert${returned.length === 1 ? 'y' : 'ies'} returned to the bank and will be auctioned.`, idx);
    g.auctionQueue.push(...returned);
  } else {
    logEv(g, evs, 'bankrupt', `${p.name} is BANKRUPT — all assets go to the bank.`, idx);
  }
  evs.push({ type: 'bankrupt', player: idx, to: -1 });
  g.debt = null;
  checkWin(g, evs);
  if (g.phase === 'playing') {
    g.turnPhase = 'preRoll';
    nextDebtOrResume(g, evs);
  }
  return true;
}

function checkWin(g, evs) {
  const alive = g.players.map((p, i) => ({ p, i })).filter(x => !x.p.bankrupt);
  if (alive.length <= 1) {
    g.phase = 'over';
    g.turnPhase = 'over';
    g.winner = alive.length ? alive[0].i : null;
    evs.push({ type: 'over', winner: g.winner });
    logEv(g, evs, 'over', `GAME OVER — ${g.winner !== null ? g.players[g.winner].name + ' WINS!' : 'everyone is bankrupt!'}`, g.players.map((p, i) => i));
  }
}

/* --------------------------- debt-resolution ops -------------------------- */
function debtRaiseCheck(g, evs) {
  const d = g.debt;
  if (d && g.players[d.player].cash >= d.amount) settleDebt(g, evs);
}

/* ------------------------------ action router ----------------------------- */
/** Apply a player action. Returns {ok, why?, events}. Dice injected for rolls. */
function applyAction(g, idx, action, dice) {
  const evs = [];
  const ok = (r) => ({ ok: true, events: evs, ...r });
  const fail = (why) => ({ ok: false, why, events: evs });
  if (g.phase === 'over') return fail('Game is over.');
  const p = g.players[idx];
  if (!p) return fail('No such player.');
  const isTurn = idx === g.turn && !p.bankrupt;
  const inDebt = g.debt && g.debt.player === idx;
  const inAuction = g.turnPhase === 'auction' && !p.bankrupt;
  const managing = (isTurn && !g.debt && g.turnPhase !== 'auction') || inDebt;
  const raisingCash = managing || inAuction;

  switch (action.type) {
    case 'roll': {
      if (!isTurn || (g.turnPhase !== 'preRoll' && g.turnPhase !== 'jail')) return fail('Not your roll.');
      rollDice(g, evs, idx, dice[0], dice[1]);
      break;
    }
    case 'buy': {
      if (!isTurn || g.turnPhase !== 'buy') return fail('No purchase available.');
      if (!buyTile(g, evs, idx, g.players[idx].pos)) return fail('Cannot buy (funds changed?).');
      break;
    }
    case 'declineBuy': {
      if (!isTurn || g.turnPhase !== 'buy') return fail('No purchase available.');
      logEv(g, evs, 'buy', `${p.name} declines to buy — AUCTION!`, idx);
      startAuction(g, evs, p.pos);
      break;
    }
    case 'auctionBid': {
      if (!g.auction) return fail('No auction running.');
      if (!auctionBid(g, evs, idx, action.amount | 0)) return fail('Bid rejected.');
      break;
    }
    case 'auctionPass': {
      if (!g.auction) return fail('No auction running.');
      if (!auctionPass(g, evs, idx)) return fail('Cannot pass (you hold the high bid).');
      break;
    }
    case 'buildHouse': if (!managing) return fail('Not allowed now.'); if (!buildHouse(g, evs, idx, action.tile)) return fail('Build not allowed (even-build rule, full group, funds, or bank supply).'); debtRaiseCheck(g, evs); break;
    case 'buildHotel': if (!managing) return fail('Not allowed now.'); if (!buildHotel(g, evs, idx, action.tile)) return fail('Hotel not allowed (needs 3 houses, full group, funds, bank supply).'); debtRaiseCheck(g, evs); break;
    case 'sellHouse': if (!raisingCash) return fail('Not allowed now.'); if (!sellHouse(g, evs, idx, action.tile)) return fail('Sell not allowed (even-sell rule).'); debtRaiseCheck(g, evs); break;
    case 'sellHotel': if (!raisingCash) return fail('Not allowed now.'); if (!sellHotel(g, evs, idx, action.tile)) return fail('No hotel to sell (or bank is out of houses).'); debtRaiseCheck(g, evs); break;
    case 'mortgage': if (!raisingCash) return fail('Not allowed now.'); if (!mortgageTile(g, evs, idx, action.tile)) return fail('Mortgage not allowed (buildings must be sold first).'); debtRaiseCheck(g, evs); break;
    case 'unmortgage': if (!managing) return fail('Not allowed now.'); if (!unmortgageTile(g, evs, idx, action.tile)) return fail('Unmortgage not allowed (needs value + 10%).'); debtRaiseCheck(g, evs); break;
    case 'redeemPassport': if (!managing) return fail('Not allowed now.'); if (!redeemPassport(g, evs, idx)) return fail('Cannot redeem passport (needs $5000).'); debtRaiseCheck(g, evs); break;
    case 'takeCreditCard': {
      const canAct = managing || (isTurn && g.turnPhase === 'buy');
      if (!canAct) return fail('Not allowed now.');
      if (!takeCreditCard(g, evs, idx)) return fail('Credit card already used.');
      debtRaiseCheck(g, evs);
      break;
    }
    case 'payBail': {
      if (!isTurn || g.turnPhase !== 'jail') return fail('Not in jail on your turn.');
      if (p.cash < C.jail.bailFee) return fail('Not enough cash for bail.');
      cashDelta(g, evs, idx, -C.jail.bailFee, 'jail bail');
      p.inJail = false; p.jailAttempts = 0;
      evs.push({ type: 'jailEscape', player: idx });
      logEv(g, evs, 'jail', `${p.name} paid ${fmt(C.jail.bailFee)} bail — free! Roll to move.`, idx);
      g.turnPhase = 'preRoll';
      break;
    }
    case 'jailCreditExit': {
      if (!isTurn || g.turnPhase !== 'jail') return fail('Not in jail on your turn.');
      if (p.creditUsed) return fail('Credit card already used.');
      if (p.cash < C.jail.creditCardExitFee) return fail(`Need ${fmt(C.jail.creditCardExitFee)} cash for the card exit.`);
      takeCreditCard(g, evs, idx);
      cashDelta(g, evs, idx, -C.jail.creditCardExitFee, 'jail credit-card exit');
      p.inJail = false; p.jailAttempts = 0;
      evs.push({ type: 'jailEscape', player: idx });
      logEv(g, evs, 'jail', `${p.name} used the credit-card facility (${fmt(C.jail.creditCardExitFee)}) — free! Roll to move.`, idx);
      g.turnPhase = 'preRoll';
      break;
    }
    case 'trade': {
      const r = createTrade(g, evs, idx, action.to, action.give, action.want);
      if (!r.ok) return fail(r.why);
      return ok({ offerId: r.id });
    }
    case 'tradeAccept': {
      const r = acceptTrade(g, evs, idx, action.id);
      if (!r.ok) return fail(r.why);
      debtRaiseCheck(g, evs); // accepting player may be the debtor
      break;
    }
    case 'tradeReject': {
      if (!rejectTrade(g, evs, idx, action.id)) return fail('No such offer.');
      break;
    }
    case 'declareBankruptcy': {
      if (!inDebt) return fail('You can only declare bankruptcy while a debt is unresolved.');
      declareBankruptcy(g, evs, idx);
      break;
    }
    default:
      return fail('Unknown action.');
  }
  return ok({});
}

module.exports = {
  BD, C, TILES, N, START, RESORT, PARTY, JAIL,
  createGame, applyAction, calcRent, netWorth,
  canBuildHouse, canBuildHotel, canSellHouse, canSellHotel, canMortgage, canUnmortgage,
  makeRng,
};
