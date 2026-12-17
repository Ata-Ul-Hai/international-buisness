# INTERNATIONAL BUSINESS — 2D LAN Multiplayer Board Game

A production-grade, **server-authoritative** web implementation of the classic Indian
**International Business** board game (Ekta world-map edition — 36 tiles, corners
START / RESORT / PARTY HOUSE / JAIL, UNO & CHANCE dice tables, passports, credit cards).

2–6 players on the same Wi-Fi/LAN join from any browser (laptop / tablet / phone) —
**zero installation, zero npm dependencies** (pure Node.js + native WebSocket).

---

## Requirements

- **Node.js 18 or newer** to run the server. No `npm install` is needed.
- Any modern browser for players.
- Optional: Python 3 + Playwright for the browser self-play tests.

## ▶ Quick start (host a game)

```bash
# from the repository root
npm start                       # same as: node server/index.js (port 8030)
# or: node server/index.js --port 9000
```

The console prints the URLs to share:

```
On this machine:  http://localhost:8030
On the LAN:       http://192.168.x.x:8030
```

**Everyone on the same Wi-Fi opens the LAN URL in any browser.**

1. Host: enter a name → **Host a new room** → a 4-letter room code appears.
2. Guests: open the LAN URL → enter name + room code → **Join room**
   (or use the invite link `http://<LAN-IP>:8030/?room=CODE`).
3. Optional **🤖 Add test bot** (host) to fill seats.
4. **Ready → Start**. Refreshing a tab rejoins the same seat automatically (session token).

Full rules reference: [`GAME_SPEC.md`](GAME_SPEC.md) — every price, rent tier and rule
value, with sources and explicitly adopted tie-breakers. Machine-readable board data:
[`data/boardData.json`](data/boardData.json).

## Rules quick reference (Ekta edition)

- 36 tiles · pass START → **$1,500** · doubles roll again · **3 doubles → jail** (no salary)
- **UNO/CHANCE**: read your **dice total (2–12)** from the tables printed in the board centre — no card decks. UNO odd=pays/even=receives; CHANCE reversed.
- **JAIL**: landing on it by roll *traps you* (authentic Indian rule). Bail **$500**, escape by rolling **12** (3 attempts, then forced bail), or **$3,000** credit-card exit.
- Own **3 of a colour group** → unimproved rent **doubles**; own all 5 → build evenly (max 3 houses → hotel; cost = property price; bank has 32 houses / 12 hotels).
- **Mortgage** = half price back, no rent while mortgaged, lift for value **+10%**; buildings block mortgaging.
- **Passport**: everyone starts with one — UNO total 7 surrenders it (no rent collection) until redeemed ($5,000 or 6 START passes).
- **Credit card**: one **$10,000** loan per game; repay **6 × $2,000** on each START pass; missed payment → jail.
- **CUSTOM DUTY** $100/country (max $1,000) · **TRAVELLING DUTY** $50/country (max $500) · **RESORT** pay each player $200 · **PARTY HOUSE** collect $200 each.
- Unowned property: buy it or it goes to a **live auction** ($100 min bids).
- Cannot pay? Debt-resolution state: sell buildings (half price), mortgage, trade, take the credit card — or **declare bankruptcy**. Last solvent player wins.

## Architecture

```
international-business/
├── server/            zero-dependency Node.js
│   ├── index.js       HTTP static server + WS upgrade + LAN IP detection
│   ├── ws.js          minimal RFC6455 WebSocket server (handshake/frames/ping)
│   ├── rooms.js       lobby, seats, tokens, reconnection, timers, broadcasting
│   ├── engine.js      PURE deterministic game engine (all rules; dice injected)
│   └── bot.js         test-bot policy (buy/build/bid/liquidate)
├── client/            no build step: index.html + style.css + js modules
│   └── js/            net.js (reconnect) board.js anim.js ui.js sfx.js main.js
├── data/boardData.json  canonical board/rule data (validated)
├── GAME_SPEC.md       canonical rulebook & research sources
└── tests/             engine suite, protocol smoke, browser self-play
```

**Server-authoritative:** every roll, payment, rent calculation, trade and auction is
validated and applied by `server/engine.js`; clients only render state snapshots +
event streams (with revision numbers for sync checks). Clients can never cheat or desync.

**Animations:** dice tumble & settle, tile-by-tile pawn hops with bounce
(Web Animations API, GPU transforms, multi-pawn slot offsets), card flip for UNO/CHANCE,
floating ±cash deltas, house/hotel pop-in, turn highlight, mortgage overlays,
WebAudio sound effects (toggleable).

## Tests

```bash
npm test                        # 282 assertions — every rule & edge case (must be 100%)
# with the server running on port 8030:
npm run test:smoke              # lobby/bots/rejoin/sync over real WebSockets
# optional, needs Python 3 + Playwright:
python3 tests/selfplay.py       # full browser self-playthrough
```

The engine suite covers: turn order & limits, doubles/3-doubles jail, START salary,
buy vs auction, monopoly-of-3 rent doubling, utility pairs, rent tiers, even-build /
even-sell, bank supply, mortgage/unmortgage, trades & validation, every UNO/CHANCE
table entry, duties, corners, jail mechanics, passport, credit card, debt resolution,
bankruptcy (estate to the bank, bank pays rent owed, titles auctioned), and the win condition.

## Research sources

- Physical board photographs of the Ekta International Business board (tile order,
  prices, corner names, printed UNO/CHANCE tables read via vision model)
- A faithful open-source implementation of the same edition (cross-verified tile-by-tile)
- boardgames.in editorial pages (Ekta International Business; generic Indian Business)
- BoardGameGeek #99304
- Where the Indian print rulebook is silent, official Monopoly tie-breakers were
  adopted explicitly — every such decision is listed in `GAME_SPEC.md §12`.

## Saved games and privacy

Saving a game writes a snapshot to `data/saves/<ROOM>.json` on the host machine.
Snapshots include seat session tokens, so the whole `data/saves/` directory (except
`.gitkeep`) is git-ignored and should never be published. Delete old snapshots you
no longer need.

## Contributing

Contributions are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for setup,
testing and rule-change guidelines.

## License

Released under the [MIT License](LICENSE).
