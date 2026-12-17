# TEST RESULTS — International Business (Ekta edition)

All numbers below are from actual runs of the saved test suites.

| Suite | Command | Result |
|---|---|---|
| Engine rule suite (pure engine, injected dice) | `node tests/engine-rules.js` | **282 passed, 0 failed** |
| Protocol smoke (real WebSockets: lobby, bots, full turn cycle, rejoin, sync, rejection paths) | `node tests/smoke-protocol.js` | **16/16 checks passed** |
| Full-game integration (2 scripted players + watcher to GAME OVER) | `node tests/full-game.js` | **9/9 checks passed** — 26/26 properties bought, 15 houses/hotels built, 2 bankruptcies, game over in 69s, winner declared, one solvent player, zero server errors, no stalls |
| Browser self-play (Playwright, real UI clicks) | `python3 tests/selfplay.py` | Segment A **all passed** (lobby → start → dice/buy/auction clicks → trade accepted across clients → refresh-rejoin restoring exact seat → revisions identical, pawn positions identical, zero console/page errors); Segment B: **houses built in real play (5+ seen) ✓, mortgage overlays in real play (12 seen) ✓, hotel rent verified ($5,800 = SAUDI ARABIA hotel tier) ✓**, UNO card modal, jail forced-bail flow, passport rent-waiver all captured live |

## Bugs found & fixed during verification

1. **Buy-decision deadlock** — buying a property left `turnPhase='buy'`, which made `endTurn` defer forever; every purchase stalled the game. Fixed: decision phases clear before the turn resumes.
2. **Extra roll logic** — extra rolls were granted from the consecutive-doubles *counter* instead of whether the *last roll* was a double; a non-double after doubles wrongly re-rolled forever. Fixed: counter resets on non-doubles; extra roll only from the last roll.
3. **Double bail payment** — the 3rd failed jail escape paid the $500 forced bail twice (once in `payOrDebt`, once in the caller). Fixed.
4. **Jail-escape extra roll** — escaping jail with a 6+6 roll wrongly granted another roll. Fixed: jail dice never grant extra rolls.
5. **Board grid** — 36 tiles were laid out on a 9×9 grid, overlapping SINGAPORE onto START. Fixed to the correct 10×10 perimeter (9 tiles per side).
6. **Invisible dice pips** — `padding: 11%` on the die resolves against the *parent's* width, consuming the entire die (content box zero). Fixed with px-based padding.
7. **Cash floater text** — positive deltas floated as a bare "+" (operator precedence bug). Fixed to `+$1,500` / `−$2,000`.
8. **Turn banner desync** — banner only updated from turn events; now synced on every render ("▶ YOUR TURN — <name>").
9. **BoardData race** — state messages could arrive before `boardData.json` finished loading, crashing `renderPlayers`. Fixed: messages are queued until board data is ready.
10. **Trade-offer modal blocking auctions** — an incoming offer popped over the auction modal and blocked bidding. Fixed: offers during auctions show a button instead.
11. **Offer-list growth** — resolved trade offers accumulated in the state forever. Fixed: pruned.
12. **Scripted-player stalls (test harness)** — scripted players could miss broadcasts and freeze the game; added watchdog re-checks and retry-after-3s so tests are reliable. Test-harness `pkill` patterns were scoped per-port to stop runs cross-killing each other.

## Verification coverage notes

- Every UNO/CHANCE dice-table entry (2–12, both squares), both duty squares, both corners,
  all jail exits, passport surrender/auto-redeem/redeem-fee, credit-card loan/installments/
  missed-payment jail, rent tiers 0-3 houses + hotel, monopoly-of-3 doubling, utility pairs,
  even-build/even-sell, bank house exhaustion, mortgage/unmortgage (+10%), blocking rules,
  multi-asset trades + validation failures, debt auto-settle, bankruptcy (estate to bank,
  bank pays owed rent, titles returned + immediate auction) and the win
  condition are each covered by dedicated assertions in `tests/engine-rules.js`.
- The browser runs additionally verified: synchronized state across clients (identical
  revision numbers and pawn positions after every action), seat-exact reconnection after a
  page refresh, rejection of out-of-turn actions, and clean mobile (375px) layout with no
  horizontal overflow.

## UI redesign round (latest)

- Board centre: dice and the ROLL button moved into the right side panel; the title is
  centred; the two long rule tables are replaced by four compact tables arranged 2 × 2
  (UNO odd / UNO even above, CHANCE odd / CHANCE even below), each entry showing a
  number badge, a short label, and a colour-coded effect badge (green receive /
  red pay / amber special). The misleading "odd = pay" headline was removed: the engine
  already resolves every dice total from an explicit per-number entry, so the UI now
  displays each number's own effect.
- Deed cards: redesigned as a classic title deed (coloured band with "TITLE DEED" and the
  property name in serif capitals, prominent rent, thin-ruled rent tiers, house/hotel
  costs, dark mortgage band). Capital/currency text and the boilerplate sentence removed.
- Typography pass: em-dashes removed from all log/UI strings, player cards show
  "Net worth" only, manage-panel hint removed, long country names get an auto-fitted
  smaller face, deed amounts use serif numerals with tabular alignment.
- Re-verified after redesign: engine 282/282, SMOKE PASSED, FULL-GAME PASSED (9/9),
  browser self-play segment A all green (sync, trade, rejoin), mobile 375px has no
  horizontal overflow.
