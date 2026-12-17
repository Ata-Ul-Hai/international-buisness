'use strict';
/* ============================================================================
 * ENGINE RULE TEST SUITE — International Business (Ekta edition)
 * Pure-engine tests with injected dice. Run: node tests/engine-rules.js
 * ==========================================================================*/
const E = require('../server/engine');
const C = E.C;
const BD = E.BD;

let pass = 0, fail = 0, section = '';
const S = (name) => { section = name; console.log(`\n— ${name} —`); };
const ok = (cond, label) => {
  if (cond) { pass++; console.log(`   ✓ ${label}`); }
  else { fail++; console.log(`   ✗ FAIL ${label}  [${section}]`); }
};
const eq = (a, b, label) => ok(a === b, `${label} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

function game2() { return E.createGame([{ name: 'A', colorIdx: 0 }, { name: 'B', colorIdx: 1 }]); }
function game3() { return E.createGame([{ name: 'A', colorIdx: 0 }, { name: 'B', colorIdx: 1 }, { name: 'C', colorIdx: 2 }]); }
function act(g, seat, action, dice) { return E.applyAction(g, seat, action, dice || [1, 2]); }
function settle(g, seat) { return act(g, seat, { type: 'roll' }); }
function forceTurn(g, seat) { g.turn = seat; g.turnPhase = g.players[seat].inJail ? 'jail' : 'preRoll'; g.dice = null; g.players[seat].doubles = 0; }
function resolveBuy(g, seat) {
  let guard = 10;
  while (g.turnPhase === 'buy' && guard-- > 0) {
    const t = BD.tiles[g.players[seat].pos];
    act(g, seat, g.players[seat].cash >= t.price ? { type: 'buy' } : { type: 'declineBuy' });
  }
  guard = 10;
  while (g.auction && guard-- > 0) {
    g.players.forEach((p, i) => {
      if (!p.bankrupt && !g.auction.passed.includes(i) && g.auction.highBidder !== i) act(g, i, { type: 'auctionPass' });
    });
  }
}
function cash(g, i) { return g.players[i].cash; }
function owner(g, i) { return g.props[i].owner; }
const diceFor = (total) => { const d1 = Math.max(1, total - 6), d2 = total - d1; return [d1, d2]; };

/* ════════════════ 1. SETUP & TURN ORDER ════════════════ */
S('setup & turn order');
{
  const g = game3();
  eq(g.players.length, 3, '3 players created');
  ok(g.players.every(p => p.cash === C.startingCash), `all start with $${C.startingCash}`);
  eq(g.players.every(p => p.hasPassport === true), true, 'everyone starts with a passport');
  eq(g.turn, 0, 'seat 0 starts');
  eq(g.turnPhase, 'preRoll', 'phase preRoll');

  // full cycle with non-double rolls
  settle(g, 0); // A rolls 1+2=3 → pos 3 WATERWAYS unowned → buy offer
  eq(g.turnPhase, 'buy', 'unowned land pauses at buy');
  act(g, 0, { type: 'declineBuy' });
  // auction: A passes, B passes, C passes → unsold
  act(g, 0, { type: 'auctionPass' });
  act(g, 1, { type: 'auctionPass' });
  act(g, 2, { type: 'auctionPass' });
  eq(g.turn, 1, 'turn advanced to seat 1 after unsold auction');
  eq(owner(g, 3), null, 'no bids → property stays unowned');
  settle(g, 1); act(g, 1, { type: 'declineBuy' });
  act(g, 0, { type: 'auctionPass' }); act(g, 1, { type: 'auctionPass' }); act(g, 2, { type: 'auctionPass' });
  eq(g.turn, 2, 'seat 2 next');
  settle(g, 2); act(g, 2, { type: 'declineBuy' });
  act(g, 0, { type: 'auctionPass' }); act(g, 1, { type: 'auctionPass' }); act(g, 2, { type: 'auctionPass' });
  eq(g.turn, 0, 'full cycle back to seat 0');

  // bankrupt player is skipped
  g.players[1].bankrupt = true;
  settle(g, 0); act(g, 0, { type: 'declineBuy' });
  act(g, 0, { type: 'auctionPass' }); act(g, 2, { type: 'auctionPass' });
  eq(g.turn, 2, 'bankrupt seat skipped in rotation');
}

/* ════════════════ 2. DOUBLES ════════════════ */
S('doubles: extra roll & three-doubles jail');
{
  const g = game2();
  g.players[0].pos = 1; // ENGLAND — roll 3 lands on UNO (4)
  settle(g, 0); // 1+2 = 3 → UNO odd → payOdd[3] = JAIL
  eq(g.players[0].pos, E.JAIL, 'UNO total 3 sends to jail');
  eq(cash(g, 0), C.startingCash, 'no money change');
  forceTurn(g, 0);
  eq(g.turnPhase, 'jail', 'jail phase on their next turn');

  const g2 = game2();
  g2.players[0].pos = 34;
  settle(g2, 0); // 1+2=3 non-double → lands ENGLAND unowned → buy
  resolveBuy(g2, 0);
  eq(g2.turn, 1, 'non-double ends turn');
  forceTurn(g2, 1);
  settle(g2, 1); resolveBuy(g2, 1);

  // doubles → extra roll (resolve any buy decisions between rolls)
  const g5 = game2();
  g5.players[0].pos = 30; // SAUDI ARABIA
  act(g5, 0, { type: 'roll' }, [4, 4]); // lands IRAQ (unowned) — buy pending
  eq(g5.players[0].doubles, 1, 'doubles counter = 1');
  eq(g5.turn, 0, 'same player keeps turn');
  eq(g5.players[0].pos, (30 + 8) % 36, 'moved 8 tiles');
  resolveBuy(g5, 0);
  act(g5, 0, { type: 'roll' }, [2, 2]); // pos 2 +4 → IRAQ? 2+4=6 → IRAN — resolveBuy again below
  eq(g5.players[0].doubles, 2, 'doubles counter = 2');
  eq(g5.turn, 0, 'still same player');
  resolveBuy(g5, 0);
  // third doubles → jail, no salary, no move
  const cashBefore = cash(g5, 0);
  act(g5, 0, { type: 'roll' }, [6, 6]);
  eq(g5.players[0].pos, E.JAIL, '3 consecutive doubles → JAIL');
  eq(g5.players[0].inJail, true, 'inJail flag');
  eq(cash(g5, 0), cashBefore, 'NO salary even when path would cross START');
  eq(g5.turn, 1, 'turn ends after jail send');
  eq(g5.players[0].doubles, 0, 'doubles counter reset');
  // two doubles then a NON-double does not jail
  const g6 = game2();
  g6.players[0].pos = 0;
  act(g6, 0, { type: 'roll' }, [6, 6]); // 0+12=12 ROADWAYS unowned → buy
  resolveBuy(g6, 0);
  act(g6, 0, { type: 'roll' }, [5, 5]); // doubles 2
  resolveBuy(g6, 0);
  eq(g6.players[0].doubles, 2, 'two doubles');
  const posBefore = g6.players[0].pos;
  act(g6, 0, { type: 'roll' }, [6, 5]); // 11, not a double
  ok(g6.players[0].pos !== E.JAIL, 'non-double 11 does not jail');
  resolveBuy(g6, 0);
  eq(g6.turn, 1, 'turn passes after non-double');
}

/* ════════════════ 3. START SALARY ════════════════ */
S('START salary');
{
  const g = game2();
  g.players[0].pos = 34; // MALAYSIA
  g.props[34].owner = 1; // owned → rent path (B owns, no monopoly)
  const c0 = cash(g, 0);
  settle(g, 0); // 1+2=3 → pass START → land IRAQ (2) unowned → buy
  eq(cash(g, 0), c0 + C.salaryPassStart, 'salary collected on pass START');
  eq(g.turnPhase, 'buy', 'landed on IRAQ (buy decision)');

  // landing exactly on START with [1,1] (double → extra roll)
  const g2 = game2();
  g2.players[0].pos = 34;
  const c1 = cash(g2, 0);
  act(g2, 0, { type: 'roll' }, [1, 1]);
  eq(g2.players[0].pos, 0, 'landed exactly on START');
  eq(cash(g2, 0), c1 + C.salaryPassStart, 'salary on landing START (single payment)');
  eq(g2.turn, 0, 'doubles (1,1) grant extra roll');
  eq(g2.turnPhase, 'preRoll', 'no tile to resolve on START');
}

/* ════════════════ 4. BUY vs AUCTION ════════════════ */
S('buy vs auction');
{
  const g = game2();
  g.players[0].pos = 1; // ENGLAND 2500
  settle(g, 0); // roll 1+2=3 → pos 4 UNO... oops. Set pos BEFORE roll such that 1+2 lands on property: pos 32 (CHINA) +3 = 35 SINGAPORE
  const g2 = game2();
  g2.players[0].pos = 32;
  settle(g2, 0); // → pos 35 SINGAPORE (3000)
  eq(g2.turnPhase, 'buy', 'buy offer for SINGAPORE');
  const c0 = cash(g2, 0);
  act(g2, 0, { type: 'buy' });
  eq(owner(g2, 35), 0, 'bought SINGAPORE');
  eq(cash(g2, 0), c0 - 3000, 'paid printed price');
  eq(g2.turn, 1, 'turn advances after buy');
  const r = act(g2, 0, { type: 'buy' });
  eq(r.ok, false, 'second buy rejected');

  // auction flow: winner pays
  const g3 = game2();
  forceTurn(g3, 1);
  g3.players[1].pos = 32;
  settle(g3, 1); // guest lands SINGAPORE... dice 1,2 → 32+3=35 ✓
  act(g3, 1, { type: 'declineBuy' });
  eq(g3.auction.tile, 35, 'auction started for declined tile');
  act(g3, 0, { type: 'auctionBid', amount: 100 });
  eq(g3.auction.highBidder, 0, 'A bids 100');
  const r2 = act(g3, 1, { type: 'auctionBid', amount: 150 });
  eq(r2.ok, false, 'bid below +100 increment rejected');
  act(g3, 1, { type: 'auctionBid', amount: 200 });
  eq(g3.auction.highBidder, 1, 'B bids 200');
  act(g3, 0, { type: 'auctionPass' });
  eq(g3.auction, null, 'auction closed when only winner remains');
  eq(owner(g3, 35), 1, 'B won the auction');
  eq(cash(g3, 1), C.startingCash - 200, 'paid winning bid');

  // unsold when everyone passes
  const g4 = game2();
  g4.players[0].pos = 32;
  settle(g4, 0);
  act(g4, 0, { type: 'declineBuy' });
  act(g4, 0, { type: 'auctionPass' });
  act(g4, 1, { type: 'auctionPass' });
  eq(owner(g4, 35), null, 'no bids → unowned');
  eq(g4.turn, 1, 'turn continues after unsold auction');

  // low cash → still enters buy phase so player can mortgage/raise cash or decline to auction
  const g5 = game2();
  g5.props[12].owner = 0; // AIRWAYS (mortgage = 5250)
  g5.players[0].cash = 100;
  forceTurn(g5, 0);
  g5.players[0].pos = 32;
  settle(g5, 0);
  eq(g5.turnPhase, 'buy', 'unaffordable → stays in buy phase (no auto-auction)');
  eq(g5.auction, null, 'no auto-auction triggered');
  ok(act(g5, 0, { type: 'mortgage', tile: 12 }).ok, 'can mortgage during buy phase on turn');
  ok(act(g5, 0, { type: 'buy' }).ok, 'can buy after raising cash via mortgage');
  eq(owner(g5, 35), 0, 'bought SINGAPORE after mortgaging');
  // bid above cash rejected
  const g6 = game2();
  forceTurn(g6, 0);
  g6.players[0].pos = 32;
  settle(g6, 0);
  act(g6, 0, { type: 'declineBuy' });
  g6.players[1].cash = 150;
  const r3 = act(g6, 1, { type: 'auctionBid', amount: 200 });
  eq(r3.ok, false, 'bid above cash rejected');
  act(g6, 1, { type: 'auctionBid', amount: 100 });
  act(g6, 0, { type: 'auctionPass' });
  eq(owner(g6, 35), 1, 'poor player can still win at affordable bid');

  // any solvent player (including non-turn bidder) can mortgage / sell houses during auction
  const g7 = game2();
  g7.props[1].owner = 0; g7.props[5].owner = 0; g7.props[11].owner = 0; // A has 3 Red
  g7.props[10].owner = 1; g7.props[15].owner = 1; g7.props[20].owner = 1; // B has 3 Yellow
  g7.props[10].houses = 1;
  g7.players[1].cash = 50;
  forceTurn(g7, 0);
  g7.players[0].pos = 32;
  settle(g7, 0);
  act(g7, 0, { type: 'declineBuy' });
  eq(g7.turnPhase, 'auction', 'in auction');
  ok(act(g7, 1, { type: 'sellHouse', tile: 10 }).ok, 'non-turn bidder can sell house during auction');
  ok(act(g7, 1, { type: 'mortgage', tile: 15 }).ok, 'non-turn bidder can mortgage during auction');
  ok(act(g7, 1, { type: 'auctionBid', amount: 3000 }).ok, 'non-turn bidder can bid with raised cash');
  eq(act(g7, 0, { type: 'buildHouse', tile: 1 }).ok, false, 'building blocked during auction even on active turn');
  eq(act(g7, 1, { type: 'unmortgage', tile: 15 }).ok, false, 'unmortgaging blocked during auction');
}

/* ════════════════ 5. RENT ════════════════ */
S('rent: site, monopoly-of-3 double, utility pair, tiers');
{
  const t = (i) => BD.tiles[i];
  // single site rent
  const g = game2();
  g.players[0].pos = 34; g.props[34].owner = 1;
  settle(g, 0); // A passes START, lands IRAQ? 34+3=37%36=1 ENGLAND — B owns? set:
  // simpler: B owns ENGLAND (1)
  const g2 = game2();
  g2.props[1].owner = 1;
  g2.players[0].pos = 32; // roll 3 → 35 SINGAPORE — not ENGLAND. Use pos 30 +3 = 33 RAILWAYS... let's do ENGLAND: from 30 roll [1,2]=3 → 33. Hmm.
  // land ENGLAND (1) from pos 30 (SAUDI) with roll 3: 30+3=33 RAILWAYS. From pos 28 (INDIA) roll 3 → 31 PETROLEUM. From 29 (CHANCE even) no.
  // Directly: pos 0 with roll 1: START+1 = ENGLAND — but roll 1 impossible with 2 dice. pos 35 roll 2 ([1,1] doubles!) → 35+2=1 ENGLAND ✓ (doubles → extra roll; fine)
  g2.players[0].pos = 35;
  const c0 = cash(g2, 0), c1 = cash(g2, 1);
  act(g2, 0, { type: 'roll' }, [1, 1]); // lands ENGLAND, pays 700, +1500 salary, extra roll pending
  eq(cash(g2, 0), c0 + 1500 - 700, 'site rent 700 paid (net of salary)');
  eq(cash(g2, 1), c1 + 700, 'owner received 700');
  eq(g2.turnPhase, 'preRoll', 'extra roll after doubles (rent resolved)');

  // monopoly-of-3 doubles unimproved rent
  const g3 = game2();
  [35, 32, 19].forEach(i => { g3.props[i].owner = 1; }); // B owns 3 blues incl. SINGAPORE
  forceTurn(g3, 0);
  g3.players[0].pos = 33; // RAILWAYS — +2 lands SINGAPORE (35)
  const b0 = cash(g3, 0);
  act(g3, 0, { type: 'roll' }, [1, 1]); // lands SINGAPORE (Blue) → 300×2, no START pass
  eq(cash(g3, 0), b0 - 600, '3-of-group doubles unimproved rent (600)');

  // 2-of-group → single rent
  const g4 = game2();
  [35, 19].forEach(i => { g4.props[i].owner = 1; }); // 2 blues incl. SINGAPORE
  forceTurn(g4, 0);
  g4.players[0].pos = 33;
  const c4 = cash(g4, 0);
  act(g4, 0, { type: 'roll' }, [1, 1]);
  eq(cash(g4, 0), c4 - 300, 'only 2 of group → normal rent');

  // utility pair
  const g5 = game2();
  g5.props[3].owner = 1; // WATERWAYS alone
  g5.players[0].pos = 0;
  // land on WATERWAYS(3): from 32 roll 3 → 35... from 0: roll 3 → 3 ✓
  const c5 = cash(g5, 0);
  act(g5, 0, { type: 'roll' }, [1, 2]);
  eq(cash(g5, 0), c5 - 1400, 'WATERWAYS base rent 1400');
  g5.props[7].owner = 1; // + SATELLITE → pair
  forceTurn(g5, 0);
  g5.players[0].pos = 0;
  const c5b = cash(g5, 0);
  act(g5, 0, { type: 'roll' }, [1, 2]);
  eq(cash(g5, 0), c5b - 2200, 'pair owned → paired rent 2200');

  // house tiers (force turn before each roll)
  const g6 = game2();
  g6.props[1].owner = 1;
  const rents = BD.tiles[1].rents;
  [1, 2, 3].forEach((h, k) => {
    forceTurn(g6, 0);
    g6.players[0].pos = 35;
    g6.props[1].houses = h;
    const cb = cash(g6, 0);
    act(g6, 0, { type: 'roll' }, [1, 1]);
    eq(cash(g6, 0), cb + 1500 - [rents.house1, rents.house2, rents.house3][k], `rent with ${h} house(s) = ${[rents.house1, rents.house2, rents.house3][k]}`);
  });
  forceTurn(g6, 0);
  g6.players[0].pos = 35;
  g6.props[1].hotel = true;
  const c6 = cash(g6, 0);
  act(g6, 0, { type: 'roll' }, [1, 1]);
  eq(cash(g6, 0), c6 + 1500 - rents.hotel, `hotel rent ${rents.hotel}`);

  // mortgaged → no rent; own property → no rent
  const g7 = game2();
  g7.props[1].owner = 1; g7.props[1].mortgaged = true;
  g7.players[0].pos = 35;
  const c7 = cash(g7, 0);
  act(g7, 0, { type: 'roll' }, [1, 1]);
  eq(cash(g7, 0), c7 + 1500, 'mortgaged property collects $0 (salary only)');
  const g8 = game2();
  g8.props[1].owner = 0; // A owns ENGLAND, lands on it themselves
  g8.players[0].pos = 35;
  const c8 = cash(g8, 0);
  act(g8, 0, { type: 'roll' }, [1, 1]);
  eq(cash(g8, 0), c8 + 1500, 'own property → no rent (salary only)');

  // rent debt when unaffordable (5100 > cash+salary)
  const g9 = game2();
  g9.props[1].owner = 1;
  g9.props[1].houses = 3;
  g9.players[0].cash = 100;
  g9.players[0].pos = 35;
  act(g9, 0, { type: 'roll' }, [1, 1]);
  eq(g9.debt && g9.debt.player, 0, 'unaffordable rent → debt resolution');
  eq(g9.debt.amount, rents.house3, 'debt amount = rent');
  eq(g9.debt.creditor, 1, 'creditor is owner');
}

/* ════════════════ 6. BUILDINGS ════════════════ */
S('houses & hotels: even-build, even-sell, bank supply');
{
  const g = game2();
  const RED = BD.colourGroups.Red; // ENGLAND1 FRANCE5 GERMANY11 SWITZ14 ITALY17
  RED.forEach(i => { g.props[i].owner = 0; });
  g.players[0].cash = 60000; // fund the full ladder
  const cost = BD.tiles[1].houseCost;
  const c0 = cash(g, 0);
  // build requires 3+ of colour group (2 rejected, 3 allowed)
  const gPre = game2();
  [RED[0], RED[1]].forEach(i => { gPre.props[i].owner = 0; });
  eq(act(gPre, 0, { type: 'buildHouse', tile: RED[0] }).ok, false, 'build rejected with only 2 of colour group');
  gPre.props[RED[2]].owner = 0;
  ok(act(gPre, 0, { type: 'buildHouse', tile: RED[0] }).ok, 'build allowed with 3 of colour group');

  // even build ladder: 1 house on EACH tile of the group first
  ok(act(g, 0, { type: 'buildHouse', tile: RED[1] }).ok, '1st house on FRANCE ok');
  eq(cash(g, 0), c0 - cost, 'house cost = property price');
  eq(act(g, 0, { type: 'buildHouse', tile: RED[1] }).ok, false, '2nd house on same tile before others → rejected (even-build)');
  RED.forEach(i => { if (i !== RED[1]) ok(act(g, 0, { type: 'buildHouse', tile: i }).ok, `1st house on ${BD.tiles[i].name} ok`); });
  RED.forEach(i => eq(g.props[i].houses, 1, `${BD.tiles[i].name} at 1 house`));
  // now 2nd houses allowed anywhere in group
  ok(act(g, 0, { type: 'buildHouse', tile: RED[1] }).ok, '2nd house on FRANCE now ok');
  eq(act(g, 0, { type: 'buildHouse', tile: RED[1] }).ok, false, '3rd house before others have 2 → rejected');
  RED.forEach(i => { if (i !== RED[1]) ok(act(g, 0, { type: 'buildHouse', tile: i }).ok, `2nd house on ${BD.tiles[i].name} ok`); });
  // all at 2 → 3rd houses allowed
  ok(act(g, 0, { type: 'buildHouse', tile: RED[0] }).ok, '3rd house on ENGLAND ok');
  RED.forEach(i => { if (i !== RED[0]) ok(act(g, 0, { type: 'buildHouse', tile: i }).ok, `3rd house on ${BD.tiles[i].name} ok`); });
  eq(g.props[RED[0]].houses, 3, 'ENGLAND at 3 houses');
  ok(act(g, 0, { type: 'buildHotel', tile: RED[0] }).ok, 'hotel on 3-house property ok');
  eq(g.props[RED[0]].hotel, true, 'hotel set');
  eq(g.bankHouses, C.buildings.bankHouses - 15 + 3, 'hotel returns 3 houses to bank supply');
  eq(g.bankHotels, C.buildings.bankHotels - 1, 'hotel piece consumed');
  const rentHotel = BD.tiles[RED[0]].rents.hotel;
  eq(E.calcRent(g, RED[0]), rentHotel, 'hotel rent tier');
  ok(act(g, 0, { type: 'buildHouse', tile: RED[0] }).ok === false, 'cannot build house on hotel');
  // sell hotel returns 2×price, requires 3 bank houses to re-place
  const cS = cash(g, 0);
  ok(act(g, 0, { type: 'sellHotel', tile: RED[0] }).ok, 'sell hotel ok');
  eq(cash(g, 0), cS + 2 * BD.tiles[RED[0]].price, 'hotel sells for 2×price');
  eq(g.props[RED[0]].hotel, false, 'hotel cleared');
  eq(g.props[RED[0]].houses, 3, '3 houses replaced from bank');
  // even-sell enforcement
  const g7 = game2();
  RED.forEach(i => { g7.props[i].owner = 0; });
  g7.props[RED[0]].houses = 2;
  g7.props[RED[1]].houses = 1;
  const rSell = act(g7, 0, { type: 'sellHouse', tile: RED[1] });
  eq(rSell.ok, false, 'even-sell: cannot sell below group max');
  ok(act(g7, 0, { type: 'sellHouse', tile: RED[0] }).ok, 'sell from the max side ok');

  // bank house exhaustion
  const g8 = game2();
  RED.forEach(i => { g8.props[i].owner = 0; });
  g8.bankHouses = 1;
  ok(act(g8, 0, { type: 'buildHouse', tile: RED[0] }).ok, 'last bank house usable');
  eq(act(g8, 0, { type: 'buildHouse', tile: RED[1] }).ok, false, 'bank out of houses → build rejected');

  // cannot build with mortgage in group
  const g9 = game2();
  RED.forEach(i => { g9.props[i].owner = 0; });
  g9.props[RED[2]].mortgaged = true;
  eq(act(g9, 0, { type: 'buildHouse', tile: RED[0] }).ok, false, 'mortgage in group blocks building');

  // utilities cannot be improved
  const g10 = game2();
  g10.props[3].owner = 0;
  eq(act(g10, 0, { type: 'buildHouse', tile: 3 }).ok, false, 'no houses on transport/utilities');
}

/* ════════════════ 7. MORTGAGE ════════════════ */
S('mortgage & unmortgage');
{
  const g = game2();
  g.props[1].owner = 0;
  const c0 = cash(g, 0);
  ok(act(g, 0, { type: 'mortgage', tile: 1 }).ok, 'mortgage ok');
  eq(cash(g, 0), c0 + BD.tiles[1].mortgage, 'mortgage pays half price');
  ok(g.props[1].mortgaged, 'mortgaged flag');
  // rent blocked while mortgaged
  eq(E.calcRent(g, 1), 0, 'mortgaged → rent 0');
  // unmortgage cost +10%
  const need = Math.ceil(BD.tiles[1].mortgage * 1.1);
  const c1 = cash(g, 0);
  ok(act(g, 0, { type: 'unmortgage', tile: 1 }).ok, 'unmortgage ok');
  eq(cash(g, 0), c1 - need, `unmortgage = value + 10% (${need})`);
  // mortgage blocked with buildings in group
  const g2 = game2();
  const RED = BD.colourGroups.Red;
  RED.forEach(i => { g2.props[i].owner = 0; });
  g2.props[RED[0]].houses = 1;
  eq(act(g2, 0, { type: 'mortgage', tile: RED[1] }).ok, false, 'buildings anywhere in group block mortgage');
  g2.props[RED[0]].houses = 0;
  ok(act(g2, 0, { type: 'mortgage', tile: RED[1] }).ok, 'after selling buildings mortgage ok');
  // cannot mortgage others' property
  const g3 = game2();
  g3.props[1].owner = 1;
  eq(act(g3, 0, { type: 'mortgage', tile: 1 }).ok, false, 'cannot mortgage someone else\'s property');
}

/* ════════════════ 8. JAIL ════════════════ */
S('jail: bail, escape doubles, 3-turn free release, credit exit, trapped corner');
{
  // landing on JAIL corner traps
  const g = game2();
  g.players[0].pos = 22; // ROADWAYS — roll 3 lands UNO (25)
  settle(g, 0); // 1+2=3 → UNO odd 3 → jail (direct send)
  eq(g.players[0].inJail, true, 'UNO 3 → jail');
  eq(g.turn, 1, 'turn passed after direct send');
  forceTurn(g, 0);
  eq(g.turnPhase, 'jail', 'jailed player gets jail phase on their turn');
  // bail
  const c0 = cash(g, 0);
  ok(act(g, 0, { type: 'payBail' }).ok, 'pay bail ok');
  eq(cash(g, 0), c0 - C.jail.bailFee, 'bail $500');
  eq(g.players[0].inJail, false, 'freed');
  eq(g.turnPhase, 'preRoll', 'may roll after bail');

  // escape by rolling any doubles → move (no extra roll)
  const g2 = game2();
  g2.players[0].inJail = true; g2.players[0].pos = E.JAIL;
  g2.turn = 0; g2.turnPhase = 'jail';
  act(g2, 0, { type: 'roll' }, [2, 2]);
  eq(g2.players[0].inJail, false, 'any doubles escapes');
  eq(g2.players[0].pos, (E.JAIL + 4) % 36, 'moved by the escape roll');
  eq(g2.players[0].doubles, 0, 'jail dice never grant extra roll');
  resolveBuy(g2, 0); // escape roll may land on a buyable tile
  eq(g2.turn, 1, 'turn ends after escape move');
  eq(g2.turnPhase, 'preRoll', 'phase moved on');

  // 3 failed turns (1 roll per turn) → freed with no $500 charge
  const g3 = game2();
  g3.players[0].inJail = true; g3.players[0].pos = E.JAIL;
  g3.turn = 0; g3.turnPhase = 'jail';
  const c3 = cash(g3, 0);
  act(g3, 0, { type: 'roll' }, [1, 2]);
  eq(g3.players[0].jailAttempts, 1, 'attempt 1');
  eq(g3.players[0].inJail, true, 'stays in jail after attempt 1');
  eq(g3.turn, 1, 'turn ends after failed attempt 1');
  forceTurn(g3, 0);
  act(g3, 0, { type: 'roll' }, [3, 4]);
  eq(g3.players[0].jailAttempts, 2, 'attempt 2');
  eq(g3.players[0].inJail, true, 'stays in jail after attempt 2');
  eq(g3.turn, 1, 'turn ends after failed attempt 2');
  forceTurn(g3, 0);
  act(g3, 0, { type: 'roll' }, [2, 5]);
  eq(cash(g3, 0), c3, '3rd failure → freed with no $500 charge');
  eq(g3.players[0].inJail, false, 'freed after 3rd failed turn');
  eq(g3.players[0].jailAttempts, 0, 'jail attempts reset');
  eq(g3.turn, 1, 'turn ends without moving');
  eq(g3.players[0].pos, E.JAIL, 'stays on jail square until next turn');

  // credit card exit
  const g4 = game2();
  g4.players[0].inJail = true; g4.players[0].pos = E.JAIL;
  g4.turn = 0; g4.turnPhase = 'jail';
  const c4 = cash(g4, 0);
  ok(act(g4, 0, { type: 'jailCreditExit' }).ok, 'credit exit ok');
  eq(cash(g4, 0), c4 + C.creditCard.limit - C.jail.creditCardExitFee, '+10,000 loan −3,000 fee');
  eq(g4.players[0].creditUsed, true, 'credit card consumed');
  eq(g4.players[0].installmentsLeft, 6, '6 installments due');
  eq(g4.players[0].inJail, false, 'freed via card');
  const g5 = game2();
  g5.players[0].inJail = true; g5.players[0].creditUsed = true; g5.turn = 0; g5.turnPhase = 'jail';
  eq(act(g5, 0, { type: 'jailCreditExit' }).ok, false, 'card exit rejected if card already used');

  // landing on JAIL by ordinary roll traps
  const g6 = game2();
  g6.players[0].pos = 25;
  settle(g6, 0); // 25+3=28 INDIA? 25+1+2=28 — INDIA not jail. Need to LAND on 27: pos 24 +3 → 27: roll 1,2 from pos 24 → HONGKONG owned? 24+3=27 ✓
  const g7 = game2();
  g7.players[0].pos = 24;
  settle(g7, 0); // → 27 JAIL
  eq(g7.players[0].inJail, true, 'landing ON jail corner by roll = IN JAIL (authentic Indian rule)');
  forceTurn(g7, 0);
  eq(g7.turnPhase, 'jail', 'jail phase on their next turn');
}

/* ════════════════ 9. UNO & CHANCE TABLES (every entry) ════════════════ */
S('UNO & CHANCE: all dice totals 2–12');
{
  // UNO: odd → payOdd; even → receiveEven
  const expect = {
    2: { kind: 'receive', amt: 2000 * 0 + 2000, label: 'income tax refund' },   // even → receiveEven 2 = Anniversary? No: receiveEven 2 = anniversary collect 500 each
  };
  const UNO = BD.unoEvents;
  const CH = BD.chanceEvents;
  // programmatic verification of table completeness + semantics
  for (const total of [2, 4, 6, 8, 10, 12]) ok(UNO.receiveEven[String(total)], `UNO even ${total} defined`);
  for (const total of [3, 5, 7, 9, 11]) ok(UNO.payOdd[String(total)], `UNO odd ${total} defined`);
  for (const total of [2, 4, 6, 8, 10, 12]) ok(CH.payEven[String(total)], `CHANCE even ${total} defined`);
  for (const total of [3, 5, 7, 9, 11]) ok(CH.receiveOdd[String(total)], `CHANCE odd ${total} defined`);

  const runUno = (total, setup) => {
    const g = game2();
    setup && setup(g);
    g.players[0].pos = 3; // 3 + total lands… choose pos so landing = UNO tile 4: pos = (4 - total + 36) % 36
    g.players[0].pos = (4 - total + 36) % 36;
    const c0 = cash(g, 0);
    act(g, 0, { type: 'roll' }, diceFor(total));
    return { g, c0 };
  };
  const SAL = C.salaryPassStart;
  const passesStart = (total) => (4 - total + 36) % 36 + total > 36;
  // UNO pay: total 5 → 2500
  {
    const { g, c0 } = runUno(5);
    eq(cash(g, 0), c0 - 2500 + (passesStart(5) ? SAL : 0), 'UNO 5: school/medical fees −2500');
  }
  // UNO 7 → passport surrender
  {
    const { g } = runUno(7);
    eq(g.players[0].hasPassport, false, 'UNO 7: passport surrendered');
    eq(g.players[0].passportRounds, 6, '6 rounds to auto-redeem');
  }
  // UNO 9 → repairs 50/house 100/hotel
  {
    const { g, c0 } = runUno(9, (gg) => {
      gg.props[1].owner = 0; gg.props[1].houses = 2;
      gg.props[5].owner = 0; gg.props[5].hotel = true;
    });
    eq(cash(g, 0), c0 - (2 * 50 + 100) + (passesStart(9) ? SAL : 0), 'UNO 9: repairs 2×50 + 1×100 = 200');
  }
  // UNO 11 → insurance 1500
  {
    const { g, c0 } = runUno(11);
    eq(cash(g, 0), c0 - 1500 + (passesStart(11) ? SAL : 0), 'UNO 11: insurance −1500');
  }
  // UNO 3 → jail
  {
    const { g } = runUno(3);
    eq(g.players[0].inJail, true, 'UNO 3: jail');
  }
  // UNO 2 → anniversary collect 500 each
  {
    const { g, c0 } = runUno(2);
    eq(cash(g, 0), c0 + 500, 'UNO 2: anniversary +500 from B');
    eq(cash(g, 1), C.startingCash - 500, 'B paid 500');
  }
  // UNO 4 → beauty contest +2500; 6 → refund 2000; 10 → interest 1500; 12 → stocks 3000
  for (const [total, amt] of [[4, 2500], [6, 2000], [10, 1500], [12, 3000]]) {
    const { g, c0 } = runUno(total);
    eq(cash(g, 0), c0 + amt + (passesStart(total) ? SAL : 0), `UNO ${total}: bank pays ${amt}`);
  }
  // UNO 8 → go to party house, collect 200 each
  {
    const { g, c0 } = runUno(8);
    eq(g.players[0].pos, E.PARTY, 'UNO 8: moved to PARTY HOUSE');
    eq(cash(g, 0), c0 + (passesStart(8) ? SAL : 0) + 200, 'UNO 8: salary en route + 200 from B');
    eq(cash(g, 1), C.startingCash - 200, 'B paid 200');
  }

  // CHANCE
  const runChance = (total, setup) => {
    const g = game2();
    setup && setup(g);
    g.players[0].pos = (16 - total + 36) % 36; // land on CHANCE tile 16
    const c0 = cash(g, 0);
    act(g, 0, { type: 'roll' }, diceFor(total));
    return { g, c0 };
  };
  for (const [total, amt] of [[2, 2000], [4, 1000], [6, 1500], [8, 3000], [12, 200]]) {
    const { g, c0 } = runChance(total);
    eq(cash(g, 0), c0 - amt, `CHANCE ${total}: pay ${amt}`);
  }
  {
    const { g } = runChance(10);
    eq(g.players[0].inJail, true, 'CHANCE 10: jail');
  }
  for (const [total, amt] of [[3, 2500], [5, 1000], [9, 2000], [11, 1500]]) {
    const { g, c0 } = runChance(total);
    eq(cash(g, 0), c0 + amt, `CHANCE ${total}: receive ${amt}`);
  }
  // CHANCE 7 → collect 100/site from each player (rent-like: needs passport)
  {
    const { g, c0 } = runChance(7, (gg) => { gg.props[1].owner = 0; gg.props[5].owner = 0; });
    eq(cash(g, 0), c0 + 200, 'CHANCE 7: 2 sites × 100 from B');
    eq(cash(g, 1), C.startingCash - 200, 'B paid 200');
    // passportless collector gets nothing
    const { g: g2, c0: c02 } = runChance(7, (gg) => { gg.props[1].owner = 0; gg.players[0].hasPassport = false; });
    eq(cash(g2, 0), c02, 'CHANCE 7 waived without passport (rent-nature)');
  }
  // card penalties can create debt
  {
    const { g } = runChance(8, (gg) => { gg.players[0].cash = 100; });
    eq(g.debt && g.debt.player, 0, 'CHANCE 8 with $100 → debt resolution');
  }
}

/* ════════════════ 10. DUTIES & CORNERS ════════════════ */
S('duties, party house, resort');
{
  // custom duty: 100/country max 1000
  const mk = (landTile, countries, cashv) => {
    const g = game2();
    for (let i = 1; i < 36; i++) if (BD.tiles[i].type === 'country' && countries > 0) { g.props[i].owner = 0; countries--; }
    if (cashv !== undefined) g.players[0].cash = cashv;
    // position A to land on tile 13 (CUSTOM DUTY) with dice 1,2 (total 3)
    g.players[0].pos = (13 - 3 + 36) % 36;
    return g;
  };
  let g = mk(13, 4);
  let c0 = cash(g, 0);
  settle(g, 0);
  eq(cash(g, 0), c0 - 400, 'custom duty 4 countries = 400');
  g = mk(13, 20);
  c0 = cash(g, 0);
  settle(g, 0);
  eq(cash(g, 0), c0 - 1000, 'custom duty capped at 1000');
  g = mk(13, 0);
  c0 = cash(g, 0);
  settle(g, 0);
  eq(cash(g, 0), c0, 'no countries → no duty');
  // travelling duty 50/country max 500
  g = mk(21, 6);
  g.players[0].pos = (21 - 3 + 36) % 36;
  c0 = cash(g, 0);
  settle(g, 0);
  eq(cash(g, 0), c0 - 300, 'travelling duty 6 × 50 = 300');
  g = mk(21, 20);
  g.players[0].pos = (21 - 3 + 36) % 36;
  c0 = cash(g, 0);
  settle(g, 0);
  eq(cash(g, 0), c0 - 500, 'travelling duty capped at 500');

  // party house: collect 200 each
  const g2 = game2();
  g2.players[0].pos = (18 - 3 + 36) % 36;
  c0 = cash(g2, 0);
  settle(g2, 0);
  eq(g2.players[0].pos, 18, 'landed party house');
  eq(cash(g2, 0), c0 + 200, 'party house +200 from B');
  eq(cash(g2, 1), C.startingCash - 200, 'B −200');
  // resort: pay 200 each
  const g3 = game2();
  g3.players[0].pos = (9 - 3 + 36) % 36;
  c0 = cash(g3, 0);
  settle(g3, 0);
  eq(g3.players[0].pos, 9, 'landed resort');
  eq(cash(g3, 0), c0 - 200, 'resort −200');
  eq(cash(g3, 1), C.startingCash + 200, 'B +200');
  // resort with poor collector → debt with distribution, then settle
  const g4 = game2();
  g4.players[0].pos = (9 - 3 + 36) % 36;
  g4.players[0].cash = 50;
  g4.props[1].owner = 0; // ENGLAND (mortgage 1250)
  const b4 = cash(g4, 1);
  settle(g4, 0);
  eq(g4.debt && g4.debt.player, 0, 'resort debt for poor player');
  eq(g4.debt.amount, 200, 'resort debt = 1 other × 200');
  eq(g4.debt.distribute.length, 1, 'distribution targets other player');
  ok(act(g4, 0, { type: 'mortgage', tile: 1 }).ok, 'mortgage to settle resort debt');
  eq(g4.debt, null, 'resort debt settled');
  eq(cash(g4, 1), b4 + 200, 'other player received $200 (no NaN)');

  // resort bankruptcy → bank pays $200 to other player
  const g4b = game2();
  g4b.players[0].pos = (9 - 3 + 36) % 36;
  g4b.players[0].cash = 50;
  const b4b = cash(g4b, 1);
  settle(g4b, 0);
  ok(act(g4b, 0, { type: 'declareBankruptcy' }).ok, 'resort bankruptcy ok');
  eq(cash(g4b, 1), b4b + 200, 'bank pays $200 resort share on bankruptcy');

  // poor PAYER at party house enters debt resolution (no shortfall waiver)
  const g5 = game2();
  g5.players[1].cash = 120;
  g5.props[1].owner = 1; // ENGLAND (mortgage 1250)
  g5.players[0].pos = (18 - 3 + 36) % 36;
  const c5 = cash(g5, 0);
  settle(g5, 0);
  eq(g5.turnPhase, 'debt', 'poor payer enters debt resolution on party house');
  eq(g5.debt && g5.debt.player, 1, 'debtor is payer');
  eq(g5.debt.amount, 200, 'debt is full $200');
  ok(act(g5, 1, { type: 'mortgage', tile: 1 }).ok, 'payer mortgages to settle party house debt');
  eq(g5.debt, null, 'party house debt settled');
  eq(cash(g5, 1), 120 + 1250 - 200, 'payer paid full $200 after mortgaging');
  eq(cash(g5, 0), c5 + 200, 'collector received full $200');

  // multi-payer debt queue on party house (3 players, 2 poor payers)
  const g6 = game3();
  g6.players[1].cash = 50;
  g6.players[2].cash = 50;
  g6.props[1].owner = 1;
  g6.props[5].owner = 2;
  g6.players[0].pos = (18 - 3 + 36) % 36;
  const c6 = cash(g6, 0);
  settle(g6, 0);
  eq(g6.debt && g6.debt.player, 1, 'first poor payer in debt');
  ok(act(g6, 1, { type: 'mortgage', tile: 1 }).ok, 'first payer settles');
  eq(g6.debt && g6.debt.player, 2, 'second poor payer queued into debt');
  ok(act(g6, 2, { type: 'mortgage', tile: 5 }).ok, 'second payer settles');
  eq(g6.debt, null, 'all queued debts settled');
  eq(cash(g6, 0), c6 + 400, 'collector received $200 from each player');
}

/* ════════════════ 11. PASSPORT ════════════════ */
S('passport mechanics');
{
  // rent waived while passportless
  const g = game2();
  g.props[1].owner = 1;
  g.players[1].hasPassport = false;
  g.players[0].pos = 35;
  const c0 = cash(g, 0);
  act(g, 0, { type: 'roll' }, [1, 1]);
  eq(cash(g, 0), c0 + C.salaryPassStart, 'passportless owner collects no rent (salary only)');
  // redeem fee
  const g2 = game2();
  g2.players[0].hasPassport = false;
  g2.players[0].passportRounds = 4;
  const c1 = cash(g2, 0);
  ok(act(g2, 0, { type: 'redeemPassport' }).ok, 'redeem passport ok');
  eq(cash(g2, 0), c1 - 5000, 'redeem costs 5000');
  eq(g2.players[0].hasPassport, true, 'passport restored');
  // auto-redeem after 6 START passes
  const g3 = game2();
  g3.players[0].hasPassport = false;
  g3.players[0].passportRounds = 6;
  g3.players[0].pos = 34;
  settle(g3, 0); // pass START → rounds 5
  eq(g3.players[0].passportRounds, 5, 'countdown on pass START');
  for (let k = 0; k < 5; k++) {
    g3.players[0].pos = 34;
    g3.turn = 0; g3.turnPhase = 'preRoll';
    settle(g3, 0);
    g3.turn = 0; // keep cycling A (test loop)
  }
  eq(g3.players[0].hasPassport, true, 'auto-redeemed after 6 passes');
}

/* ════════════════ 12. CREDIT CARD ════════════════ */
S('credit card loan & installments');
{
  const g = game2();
  const c0 = cash(g, 0);
  ok(act(g, 0, { type: 'takeCreditCard' }).ok, 'take credit card');
  eq(cash(g, 0), c0 + 10000, '+10,000');
  eq(g.players[0].installmentsLeft, 6, '6 installments');
  const r = act(g, 0, { type: 'takeCreditCard' });
  eq(r.ok, false, 'one per game');
  // installment on pass START
  g.players[0].pos = 34;
  settle(g, 0);
  const expected = c0 + 10000 + 1500 - 2000;
  eq(cash(g, 0), expected, 'salary + installment netted on pass START');
  eq(g.players[0].installmentsLeft, 5, '5 remaining');
  // missed installment → jail (no remaining steps)
  const g2 = game2();
  g2.players[0].installmentsLeft = 1;
  g2.players[0].cash = 400; // +1500 salary = 1900 < 2000 installment
  g2.players[0].pos = 34;
  settle(g2, 0);
  eq(g2.players[0].inJail, true, 'missed installment → direct jail');
  eq(g2.players[0].pos, E.JAIL, 'pawn at jail');
  ok(cash(g2, 0) >= 0, 'cash not negative');
}

/* ════════════════ 13. TRADES ════════════════ */
S('trades: multi-asset offer, accept/reject, validation');
{
  const g = game2();
  g.props[1].owner = 0; g.props[5].owner = 0;   // A: ENGLAND, FRANCE
  g.props[10].owner = 1; g.props[15].owner = 1; // B: CANADA, BRAZIL
  const r = act(g, 0, { type: 'trade', to: 1, give: { cash: 1000, tiles: [1] }, want: { cash: 0, tiles: [10, 15] } });
  eq(r.ok, true, 'multi-asset offer created');
  const id = r.offerId;
  const c0 = cash(g, 0), c1 = cash(g, 1);
  act(g, 1, { type: 'tradeAccept', id });
  eq(owner(g, 10), 0, 'B\'s CANADA → A');
  eq(owner(g, 15), 0, 'B\'s BRAZIL → A');
  eq(owner(g, 1), 1, 'A\'s ENGLAND → B');
  eq(cash(g, 0), c0 - 1000, 'A paid 1000');
  eq(cash(g, 1), c1 + 1000, 'B received 1000');

  // reject
  const g2 = game2();
  g2.props[1].owner = 0;
  const r2 = act(g2, 0, { type: 'trade', to: 1, give: { cash: 0, tiles: [1] }, want: { cash: 500, tiles: [] } });
  act(g2, 1, { type: 'tradeReject', id: r2.offerId });
  eq(g2.offers.find(o => o.id === r2.offerId).status, 'rejected', 'rejected status');
  eq(owner(g2, 1), 0, 'nothing transferred on reject');

  // validation errors
  const g3 = game2();
  g3.props[1].owner = 0; g3.props[1].houses = 1;
  eq(act(g3, 0, { type: 'trade', to: 1, give: { cash: 0, tiles: [1] }, want: { cash: 0, tiles: [] } }).ok, false, 'improved property not tradable');
  const g4 = game2();
  eq(act(g4, 0, { type: 'trade', to: 1, give: { cash: 0, tiles: [1] }, want: { cash: 0, tiles: [] } }).ok, false, 'cannot offer unowned property');
  const g5 = game2();
  g5.props[10].owner = 1;
  eq(act(g5, 0, { type: 'trade', to: 1, give: { cash: 0, tiles: [] }, want: { cash: 0, tiles: [10] } }).ok, true, 'wanting other\'s property valid');
  eq(act(g5, 0, { type: 'trade', to: 1, give: { cash: 999999, tiles: [] }, want: { cash: 0, tiles: [] } }).ok, false, 'offering more cash than owned rejected');
  eq(act(g5, 0, { type: 'trade', to: 0, give: { cash: 0, tiles: [] }, want: { cash: 0, tiles: [] } }).ok, false, 'self-trade rejected');
  // no trades during auction
  const g6 = game2();
  g6.players[0].pos = 32;
  settle(g6, 0);
  act(g6, 0, { type: 'declineBuy' });
  eq(act(g6, 0, { type: 'trade', to: 1, give: { cash: 0, tiles: [] }, want: { cash: 0, tiles: [] } }).ok, false, 'trades blocked during auction');
}

/* ════════════════ 14. DEBT & BANKRUPTCY & WIN ════════════════ */
S('debt resolution, bankruptcy to player/bank, victory');
{
  // debt recovery: mortgage then auto-settle.
  // A owns ENGLAND (mortgage source); lands on B's SINGAPORE with 3 houses (rent 3900).
  const g = game2();
  g.props[1].owner = 0;
  g.players[0].cash = 2700; // 2700 < 3900 → debt; +1250 mortgage → 3950 ≥ 3900 → settles
  g.players[0].pos = 32; // +3 lands SINGAPORE owned by B with 3 houses
  g.props[35].owner = 1;
  g.props[35].houses = 3;
  act(g, 0, { type: 'roll' }, [1, 2]); // lands SINGAPORE, rent 3900 debt (non-double)
  eq(g.debt.player, 0, 'in debt');
  eq(g.debt.amount, BD.tiles[35].rents.house3, 'debt = rent');
  ok(act(g, 0, { type: 'mortgage', tile: 1 }).ok, 'debtor mortgages to raise cash');
  eq(g.debt, null, 'debt auto-settled after raising cash');
  eq(g.turn, 1, 'turn resumed to B');

  // bankruptcy to a creditor: estate goes to bank, bank pays the rent owed
  const g2 = game2();
  const RED = BD.colourGroups.Red;
  RED.forEach(i => { g2.props[i].owner = 0; g2.props[i].mortgaged = i % 2 === 0; }); // A owns all red, half mortgaged
  g2.players[0].cash = 50;
  g2.players[0].pos = 33; // +2 lands SINGAPORE owned by B (hotel)
  g2.props[35].owner = 1;
  g2.props[35].hotel = true;
  act(g2, 0, { type: 'roll' }, [1, 1]); // rent 4900 debt
  const bBefore = cash(g2, 1);
  const owedRent = g2.debt.amount;
  eq(owedRent, BD.tiles[35].rents.hotel, 'debt is the hotel rent');
  act(g2, 0, { type: 'declareBankruptcy' });
  eq(g2.players[0].bankrupt, true, 'A bankrupt');
  eq(RED.every(i => owner(g2, i) === null), true, 'all titles returned to bank (not creditor)');
  eq(RED.every(i => g2.props[i].mortgaged === false), true, 'mortgages cleared on bank return');
  eq(cash(g2, 1), bBefore + owedRent, 'bank paid the rent to creditor');
  eq(g2.players[0].cash, 0, 'debtor cash forfeit to bank');
  eq(g2.phase, 'over', 'two-player game ends on bankruptcy (last solvent wins)');
  eq(g2.winner, 1, 'creditor wins');
  ok(g2.log.some(e => /bank pays/i.test(e.msg) && /4,900/.test(e.msg)), 'log explains bank paid rent');

  // bankruptcy to a player in a 3-player game: title auctioned, creditor only gets rent
  const g2b = game3();
  g2b.props[RED[0]].owner = 1;
  g2b.props[35].owner = 2;
  g2b.props[35].hotel = true;
  g2b.players[1].cash = 50;
  g2b.players[1].pos = 33;
  g2b.turn = 1;
  g2b.turnPhase = 'preRoll';
  const cBefore = cash(g2b, 2);
  act(g2b, 1, { type: 'roll' }, [1, 1]); // B owes C hotel rent
  eq(g2b.debt && g2b.debt.player, 1, 'B in debt to C');
  act(g2b, 1, { type: 'declareBankruptcy' });
  eq(g2b.players[1].bankrupt, true, 'B bankrupt');
  eq(owner(g2b, RED[0]), null, 'B title returned to bank, not C');
  eq(cash(g2b, 2), cBefore + BD.tiles[35].rents.hotel, 'bank paid B\'s rent to C');
  eq(g2b.phase, 'playing', '3-player game continues');
  eq(g2b.auction && g2b.auction.tile === RED[0], true, 'returned title immediately auctioned');

  // bankruptcy to BANK: unowned + auction queue (debt owed to the bank: CHANCE 8 = 3000)
  const g3 = game3(); // 3 players so the game does NOT end at this bankruptcy
  g3.props[1].owner = 1;
  g3.props[1].mortgaged = true;
  g3.players[1].cash = 0;
  g3.turn = 1;
  g3.turnPhase = 'preRoll';
  g3.players[1].pos = 8; // roll 8 → lands CHANCE (16), even → pay 3000
  act(g3, 1, { type: 'roll' }, [2, 6]);
  eq(g3.debt && g3.debt.player, 1, 'B in debt to the bank');
  eq(g3.debt.creditor, -1, 'creditor is the bank');
  act(g3, 1, { type: 'declareBankruptcy' });
  eq(g3.players[1].bankrupt, true, 'B bankrupt to bank');
  eq(owner(g3, 1), null, 'title returned to bank');
  eq(g3.props[1].mortgaged, false, 'mortgage cleared on bank return');
  eq(g3.auction && g3.auction.tile, 1, 'returned property auctioned immediately');
  act(g3, 0, { type: 'auctionBid', amount: 500 });
  act(g3, 2, { type: 'auctionPass' });
  eq(owner(g3, 1), 0, 'A bought returned property at auction');

  // win condition: last solvent player
  const g4 = game3();
  g4.players[1].bankrupt = true;
  g4.players[2].bankrupt = true;
  // trigger checkWin via bankruptcy declaration of last but one
  const g5 = game3();
  g5.players[1].bankrupt = true;
  g5.players[2].cash = 0;
  g5.players[2].pos = 35;
  g5.props[1].owner = 0;
  g5.props[1].houses = 3;
  g5.turn = 2;
  g5.turnPhase = 'preRoll';
  act(g5, 2, { type: 'roll' }, [1, 1]); // lands ENGLAND rent 5100 debt
  act(g5, 2, { type: 'declareBankruptcy' });
  eq(g5.phase, 'over', 'game over when one solvent remains');
  eq(g5.winner, 0, 'A declared winner');
}

/* ════════════════ 15. MISC SAFETY ════════════════ */
S('action safety');
{
  const g = game2();
  eq(act(g, 1, { type: 'roll' }).ok, false, 'out-of-turn roll rejected');
  eq(act(g, 0, { type: 'buy' }).ok, false, 'buy without offer rejected');
  eq(act(g, 0, { type: 'auctionBid', amount: 500 }).ok, false, 'bid without auction rejected');
  eq(act(g, 0, { type: 'payBail' }).ok, false, 'bail when not in jail rejected');
  eq(act(g, 0, { type: 'buildHouse', tile: 1 }).ok, false, 'build without ownership rejected');
  eq(act(g, 0, { type: 'unknownAction' }).ok, false, 'unknown action rejected');
  // after game over everything rejected
  const g2 = game3();
  g2.players[1].bankrupt = true;
  g2.players[2].bankrupt = true;
  g2.phase = 'over';
  eq(act(g2, 0, { type: 'roll' }).ok, false, 'no actions after game over');
  // netWorth math
  const g3 = game2();
  g3.props[1].owner = 0;
  g3.props[1].houses = 2;
  g3.players[0].installmentsLeft = 2;
  const w = E.netWorth(g3, 0);
  const want = C.startingCash + BD.tiles[1].price + 2 * (BD.tiles[1].price / 2) - 2 * 2000;
  eq(w, want, 'net worth = cash + price + houses(half) − installments');
}

console.log(`\n══════════════════════════════════`);
console.log(`ENGINE RULES: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
