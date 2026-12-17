# GAME_SPEC — Indian "International Business" (Ekta edition)
## Canonical, unambiguous rulebook for the LAN multiplayer 2D implementation

**Locked edition:** *INTERNATIONAL BUSINESS* by Ekta Products Pvt. Ltd. (Delhi, India) — the world-map edition: players are international businessmen buying countries and transport businesses with dollars (`$`). Contents per box: 1 folding board (36 perimeter squares), 26 property cards, 4 passports, 4 credit cards, 24 houses, 6 pawns, 2 dice, dollar notes, rulebook.

This spec merges (a) the authentic Ekta rules/data recovered from research, and (b) standard official Monopoly tie-breaker rules, adopted **explicitly** wherever the Indian print rulebook is silent (Section 12). Every number below is final — zero placeholders.

---

## 1. Research sources used to lock this spec

1. **Physical board photographs (2 independent photos, one 1500×1500)** of the Ekta International Business board, read via vision model in quadrant crops: corner names, tile order, tile prices, and the complete printed UNO/CHANCE dice tables were transcribed and cross-checked between the two photos.
2. **A faithful open-source implementation** of the same Ekta edition (36-tile world board, `STARTING_CASH 25000`, credit-card 6×2000, passport 6-round redemption, jail-escape total 12, monopoly-of-3 doubling), whose tile list was verified tile-by-tile against the photographs (13/13 exactly-legible tile prices match; full 36-tile sequence matches in both traversal directions).
3. **boardgames.in** editorial pages for *EKTA International Business* and generic Indian *Business* (Ratna's / Toysbox / Chanak): confirms corners Start / Party House / Resort / Jail, UNO squares replacing Community Chest, Chance+UNO resolved from lists printed in the centre of the board (no card decks), 26 property cards, 4 passports, 4 credit cards, 24 houses, doubles-then-jail as a common Indian rule, Toysbox "pay each at Club / collect each at Rest House" analogue, and the recommendation that anything the Indian rulesheet omits falls back to official Monopoly rules.
4. BoardGameGeek entry #99304 (Ekta, 2009, 2–6 players) for publication facts.

Unreadable or undocumented items were resolved by the normalizations in Section 12 — each is listed explicitly there.

---

## 2. Currency, money and starting cash

| Item | Value |
|---|---|
| Currency symbol | `$` (dollar notes; the theme is international trade) |
| Starting cash | **$30,000** per player |
| Starting note breakdown | 2 × $5,000, 6 × $2,000, 5 × $1,000, 5 × $500 (≈ $25,000; the engine tracks a single integer balance, breakdown is only cosmetic) |
| Bank supply | unlimited cash, **32 houses, 12 hotels** (Section 8) |
| Pass-START salary | **$1,500** — collected on *passing or landing* on START |
| Credit facility | one **$10,000 credit card loan** per player per game (Section 10) |

---

## 3. Board layout — 36 squares, clockwise

Corners sit at indices **0 (START), 9 (RESORT), 18 (PARTY HOUSE), 27 (JAIL)**. Nine squares per side. Movement is clockwise (increasing index, wrapping 35→0).

| # | Name | Type | Group | Price | Site rent | 1 House | 2 Houses | 3 Houses | Hotel | House cost | Mortgage |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | START | corner | — | salary +$1,500 | | | | | | | |
| 1 | ENGLAND 🇬🇧 | country | Red | 2,500 | 700 | 1,700 | 3,400 | 5,100 | 6,100 | 2,500 | 1,250 |
| 2 | IRAQ 🇮🇶 | country | Green | 5,000 | 500 | 1,500 | 3,000 | 4,500 | 5,500 | 5,000 | 2,500 |
| 3 | WATERWAYS 🚢 | utility | Transport | 9,500 | 1,400 | — pair with SATELLITE → 2,200 — | | | | | 4,750 |
| 4 | UNO 🇺🇳 | UNO table | — | dice table | | | | | | | |
| 5 | FRANCE 🇫🇷 | country | Red | 2,500 | 300 | 1,300 | 2,600 | 3,900 | 4,900 | 2,500 | 1,250 |
| 6 | IRAN 🇮🇷 | country | Green | 2,500 | 300 | 1,300 | 2,600 | 3,900 | 4,900 | 2,500 | 1,250 |
| 7 | SATELLITE 🛰️ | utility | Transport | 2,000 | 500 | — pair with WATERWAYS → 1,000 — | | | | | 1,000 |
| 8 | EGYPT 🇪🇬 | country | Green | 3,200 | 300 | 1,300 | 2,600 | 3,900 | 4,900 | 3,200 | 1,600 |
| 9 | RESORT 🏖️ | corner | — | pay $200 to each other player | | | | | | | |
| 10 | CANADA 🇨🇦 | country | Yellow | 4,000 | 400 | 1,400 | 2,800 | 4,200 | 5,200 | 4,000 | 2,000 |
| 11 | GERMANY 🇩🇪 | country | Red | 3,500 | 400 | 1,400 | 2,800 | 4,200 | 5,200 | 3,500 | 1,750 |
| 12 | AIRWAYS ✈️ | utility | Transport | 10,500 | 1,500 | — pair with PETROLEUM → 2,500 — | | | | | 5,250 |
| 13 | CUSTOM DUTY 🛃 | duty | — | $100 × countries owned, max $1,000 | | | | | | | |
| 14 | SWITZERLAND 🇨🇭 | country | Red | 3,500 | 700 | 1,700 | 3,400 | 5,100 | 6,100 | 3,500 | 1,750 |
| 15 | BRAZIL 🇧🇷 | country | Yellow | 2,500 | 300 | 1,300 | 2,600 | 3,900 | 4,900 | 2,500 | 1,250 |
| 16 | CHANCE ❓ | chance table | — | dice table | | | | | | | |
| 17 | ITALY 🇮🇹 | country | Red | 3,500 | 200 | 1,200 | 2,400 | 3,600 | 4,600 | 3,500 | 1,750 |
| 18 | PARTY HOUSE 🎉 | corner | — | collect $200 from each other player | | | | | | | |
| 19 | JAPAN 🇯🇵 | country | Blue | 2,500 | 250 | 1,250 | 2,500 | 3,750 | 4,750 | 2,500 | 1,250 |
| 20 | USA 🇺🇸 | country | Yellow | 8,500 | 1,000 | 2,000 | 4,000 | 6,000 | 7,000 | 8,500 | 4,250 |
| 21 | TRAVELLING DUTY 🚌 | duty | — | $50 × countries owned, max $500 | | | | | | | |
| 22 | ROADWAYS 🚍 | utility | Transport | 3,500 | 800 | — pair with RAILWAYS → 1,500 — | | | | | 1,750 |
| 23 | MEXICO 🇲🇽 | country | Yellow | 4,000 | 900 | 1,800 | 3,600 | 5,400 | 6,400 | 4,000 | 2,000 |
| 24 | HONGKONG 🇭🇰 | country | Blue | 2,000 | 200 | 1,200 | 2,400 | 3,600 | 4,600 | 2,000 | 1,000 |
| 25 | UNO 🇺🇳 | UNO table | — | dice table | | | | | | | |
| 26 | AUSTRALIA 🇦🇺 | country | Yellow | 3,300 | 400 | 1,400 | 2,800 | 4,200 | 5,200 | 3,300 | 1,650 |
| 27 | JAIL 🔒 | corner | — | landing here by roll = **IN JAIL** (Section 6) | | | | | | | |
| 28 | INDIA 🇮🇳 | country | Blue | 4,500 | 550 | 1,550 | 3,100 | 4,650 | 5,650 | 4,500 | 2,250 |
| 29 | CHANCE ❓ | chance table | — | dice table | | | | | | | |
| 30 | SAUDI ARABIA 🇸🇦 | country | Green | 5,500 | 600 | 1,600 | 3,200 | 4,800 | 5,800 | 5,500 | 2,750 |
| 31 | PETROLEUM ⛽ | utility | Transport | 5,500 | 500 | — pair with AIRWAYS → 1,000 — | | | | | 2,750 |
| 32 | CHINA 🇨🇳 | country | Blue | 4,500 | 450 | 1,450 | 2,900 | 4,350 | 5,350 | 4,500 | 2,250 |
| 33 | RAILWAYS 🚆 | utility | Transport | 9,500 | 1,500 | — pair with ROADWAYS → 2,500 — | | | | | 4,750 |
| 34 | MALAYSIA 🇲🇾 | country | Green | 1,500 | 200 | 1,200 | 2,400 | 3,600 | 4,600 | 1,500 | 750 |
| 35 | SINGAPORE 🇸🇬 | country | Blue | 3,000 | 300 | 1,300 | 2,600 | 3,900 | 4,900 | 3,000 | 1,500 |

**Colour groups (4 groups × 5 countries):**
- **Red** 🟥: ENGLAND, FRANCE, GERMANY, SWITZERLAND, ITALY
- **Green** 🟩: IRAQ, IRAN, EGYPT, SAUDI ARABIA, MALAYSIA
- **Yellow** 🟨: CANADA, BRAZIL, USA, MEXICO, AUSTRALIA
- **Blue** 🟦: JAPAN, HONGKONG, INDIA, CHINA, SINGAPORE

**Transport/utility pairs (3 pairs × 2):** WATERWAYS↔SATELLITE, AIRWAYS↔PETROLEUM, ROADWAYS↔RAILWAYS. Rent = printed base rent; if the owner also owns the paired business, rent = printed paired rent. No houses can be built on utilities.

Deed-card header line on every country card: `CAPITAL` and `CURRENCY` (e.g. FRANCE — PARIS — EURO); capitals are stored in `boardData.json` and shown in the deed inspector.

---

## 4. UNO and CHANCE — printed dice-sum tables (no card decks)

Authentic Ekta mechanic: **there are no card decks.** When a player lands on a UNO or CHANCE square, they read the effect for the **same dice total that moved them** (2–12) from the lists printed in the centre of the board. UNO *odd* totals are penalties, *even* totals rewards; CHANCE is the mirror (*even* penalties, *odd* rewards).

**UNO — pay list (odd totals):**
| Total | Effect |
|---|---|
| 3 | Go directly to JAIL (no salary) |
| 5 | School and Medical Fees — pay $2,500 to bank |
| 7 | **Submit your Passport** — rent collection suspended (Section 9) |
| 9 | General Repair: pay $50 per house and $100 per hotel you own |
| 11 | Pay Insurance premium $1,500 to bank |

**UNO — receive list (even totals):**
| Total | Effect |
|---|---|
| 2 | Anniversary — collect $500 from each other player |
| 4 | 1st prize in Beauty contest — receive $2,500 from bank |
| 6 | Income tax refund — receive $2,000 from bank |
| 8 | Go to PARTY HOUSE and collect $200 from each player |
| 10 | Receive interest on shares $1,500 from bank |
| 12 | Sale of stocks — collect $3,000 from bank |

**CHANCE — pay list (even totals):**
| Total | Effect |
|---|---|
| 2 | Loss in share market — pay $2,000 to bank |
| 4 | Fine for accident due to wrong driving — pay $1,000 to bank |
| 6 | House repair — pay $1,500 to bank |
| 8 | Loss due to fire in godown — pay $3,000 to bank |
| 10 | Go directly to JAIL (no salary) |
| 12 | Repair of your car — pay $200 to bank |

**CHANCE — receive list (odd totals):**
| Total | Effect |
|---|---|
| 3 | Lottery prize — receive $2,500 from bank |
| 5 | Crossword prize — receive $1,000 from bank |
| 7 | Collect rent from each other player: $100 for every site you own |
| 9 | Jackpot — receive $2,000 from bank |
| 11 | Prize for best performance in export — receive $1,500 from bank |

Movement effects: only #8 of UNO moves a pawn (to PARTY HOUSE, then its collect-$200 effect triggers; no salary — it is not a pass of START). "Go to Jail" effects move the pawn directly to JAIL **without** salary and end the turn. Collect-from-each / pay-bank amounts that would push a payer below zero route through the debt-resolution state (Section 11).

---

## 5. Dice, doubles and turn order

1. Roll **2d6** with a fair RNG (server-side, cryptographically seeded).
2. **Doubles grant one extra roll** of the same turn (standard Indian rule, confirmed across sets).
3. **Three consecutive doubles** → the player is sent **directly to JAIL, collects no salary**, and their turn ends immediately (the third roll does not move the pawn).
4. A player who lands on JAIL *because of the third double* does not resolve the JAIL square a second time.
5. Passing or landing on START pays $1,500 **per pass**. Landing on START via a normal roll therefore pays $1,500 once (double salary is NOT played in the locked edition).
6. Turn ends after the landing resolution completes and no extra roll is owed; play passes clockwise to the next solvent player.

**Being sent directly to JAIL (any cause) never pays salary.** Direct-send causes: UNO total 3, CHANCE total 10, third consecutive double, landing on the JAIL corner by roll, failed credit-card installment (Section 10).

---

## 6. JAIL (authentic Indian treatment — no "just visiting")

In the Ekta edition the JAIL corner **traps** a player who arrives on it by an ordinary dice roll (unlike Monopoly's "just visiting"). The engine distinguishes:

- **Visiting never happens by roll** — arriving on JAIL by dice = **IN JAIL**.
- **Sent directly** (UNO 3 / CHANCE 10 / third double / installment default) = IN JAIL.

While in jail a player still **collects rent, builds, mortgages, trades and votes in auctions** normally.

**Ways out** (player's choice each jail turn, before rolling):
1. **Pay bail $500** to the bank → free; then roll and move normally this turn.
2. **Use the credit-card facility $3,000** → free; roll and move normally this turn (needs the credit card to still be unused).
3. **Roll for escape (house rule):** one roll attempt per turn. If the roll is **any doubles**, the player walks free **and moves** by that roll (salary if it passes START, no extra roll). Otherwise the attempt is recorded and the turn ends.
4. After the **3rd failed escape attempt** (3 turns in jail without doubles), the player is **freed with no $500 bail charge** and their turn ends **without moving** (they start moving normally on their next turn).
5. A player may stay in jail at most 3 turns (unless they pay bail or use the credit-card exit earlier).
6. A **Get-Out-of-Jail free card does not exist** in the Ekta edition (no card decks) — this mechanic is intentionally absent.

---

## 7. Buying, auctions and rent

### 7.1 Purchase
Landing on an **unowned** country/utility: the player may **buy at printed price** or **decline → auction**. Buying is only possible when the player's cash ≥ price (the credit card may be taken first if unused — Section 10).

### 7.2 Auction (adopted tie-breaker, Section 12.1)
When the landing player declines (or cannot afford) the purchase, the property goes to a **live auction among all solvent players including the landing player**:
- Opening bid: $100 minimum; bids rise in **$100 increments** (or larger multiples).
- The landing player may bid; the bank never bids.
- Highest bidder pays immediately and takes the title; if **no one bids**, the property stays unowned.
- Turn resumes (rent resolution is skipped; the landing player's turn continues to end normally).
- Properties returned to the bank by **bankruptcy-to-bank** are also auctioned (immediately, before play continues).

### 7.3 Rent
Rent is charged when a player lands on an owned, **unmortgaged** property owned by someone else:
- **Country:** rent tier by buildings: site → 1/2/3 houses → hotel (exact table in Section 3).
- **Unimproved set bonus (authentic Indian rule):** if the owner owns **at least 3 of the 5 countries of that colour group** (i.e., the complete set is 3+; a group of 5 needs only 3 to activate), unimproved site rent is **doubled**. Improved (house/hotel) sites never double.
- **Utility/transport:** base rent, or the printed **paired rent** if the same owner also holds the paired business.
- **Mortgaged property:** rent $0.
- **Owner without a passport** (surrendered, Section 9): rent $0 on all their properties.
- Rent is paid bank→owner instantly when cash is sufficient; otherwise debt resolution (Section 11).

Landing on your **own** property: nothing (but you may build there).

---

## 8. Houses and hotels (max 3 houses, then hotel)

- Houses are buildable only on **countries**, only when the owner owns **all 5 countries of the colour group**, and only while **no property in the group is mortgaged**.
- **Even-build rule:** the house count on any two buildable properties of the group may differ by at most 1 (can't build house #2 on one until all have #1). Hotel = the 4th improvement: a property with **3 houses** may upgrade to a **hotel** (single hotel piece replaces the houses).
- **Bank supply:** 32 houses, 12 hotels total. When the bank has no houses left, building waits until one is returned (selling). Hotels likewise (a returned hotel re-enters supply).
- Cost: **Cost of House = Cost of Hotel = the property's printed price** (authentic Ekta deed structure).
- **Even-sell rule:** buildings sell back to the bank at **half cost**: each house sold returns **price/2**; selling a hotel (downgrading to 3 houses, or to zero during bankruptcy settlement) returns **4 × price/2** for the hotel piece. The same even constraint applies in reverse (can't sell one property below the group's current minimum).
- Selling buildings is allowed any time on your turn and during debt resolution, even to unrelated buyers-of-rent (standard).
- Houses/hotels are never traded or mortgaged separately; they must be sold to the bank first (Section 11/12.3).

---

## 9. Passport mechanic (unique to Ekta International Business)

- Every player **starts with a PASSPORT**. It grants the right to **collect rent** on owned properties.
- Landing on UNO with dice total **7** → **Submit your Passport**: the passport goes to the bank and the player **cannot collect rent** until it is redeemed.
- **Redemption:** automatically **after passing START 6 times** (6 rounds), or **early by paying $5,000** to the bank (any time on your turn).
- While passportless the player collects nothing from rent, UNO #7 (receive) is unaffected — the suspension applies **only to rent collection** (including UNO #7's per-site collection, which is rent in nature: locked as **suspended** too).
- Passports cannot be traded or mortgaged.

---

## 10. Credit card mechanic (unique to Ekta International Business)

- Once per game, a player may **draw the $10,000 credit-card loan** from the World Bank: cash +$10,000 immediately.
- Repayment: **$2,000 installment on each subsequent pass of START**, 6 installments total (total repay $12,000).
- **Missed installment** (cash < $2,000 at a START pass): the player is **sent directly to JAIL** (no salary) and the installment remains due.
- The credit card can also be used **once while in jail** to buy freedom for **$3,000** (Section 6.2) — this consumes the one-time loan (cash +$10,000, installments begin) as well.
- On bankruptcy, **unpaid installments count as debt owed to the bank** ($2,000 × installments left) and are settled before properties transfer.

---

## 11. Debt resolution, bankruptcy and victory

### 11.1 Debt resolution state
If a required payment (rent, tax, duty, fee, installment, bail, repairs, auction purchase) exceeds cash, the player enters **DEBT RESOLUTION**: the UI shows the exact creditor and amount, and the player may, **in any order and as many steps as needed**:
1. **Sell houses/hotels** back to the bank (half price, even-sell rule);
2. **Mortgage properties** (Section 8 — buildings must be sold from the group first);
3. **Propose trades** to other players (accepting players may give cash/properties);
4. **Take the credit card** (if unused) to raise cash. (Passport redemption for $5,000 is optional and never forced — it only restores rent collection, so it is never part of debt settlement.)
5. **Declare bankruptcy** when they choose or when no legal action can raise the full amount.

While in debt resolution the game clock stops for others (all other actions locked except accepting the debtor's trades).

### 11.2 Bankruptcy (estate goes to the bank)
On bankruptcy, the debtor's estate goes to the **bank** — never to another player:
- Buildings: debtor **must sell all buildings to the bank first** (half price proceeds go to debtor's cash before forfeiture; even-sell exception applies) — locked per §12.3.
- Cash: all remaining cash is forfeited to the bank.
- Titles: all property titles return to the bank (mortgages cleared, buildings already sold), and **each returned property goes to a live auction** in board order before play continues.
- Debts owed to other players (rent, resort shares): the **bank pays those amounts directly to the players** on the debtor's behalf. The creditor does not receive the debtor's cash or property titles.
- The debtor's passport/credit state is discarded; unpaid credit installments vanish with the bank as creditor.

### 11.3 Bankruptcy owed to the bank
When the debt is owed to the bank itself (tax, duty, fees, card penalty, bail), all cash is forfeited and all titles return to the bank and are auctioned as in §11.2; no payment is made to other players.

### 11.4 Elimination & victory
- A bankrupt player is removed: pawns leave the board, seats show BANKRUPT, and their turn is skipped.
- **The last solvent player wins.** If the host set a turn/time limit and it expires, the **richest by net worth** wins (net worth = cash + unmortgaged titles at price + mortgaged titles at mortgage value + buildings at half cost − unpaid credit installments).
- The game-over screen lists: winner, final net-worth ranking, all players' portfolios and full game log.

---

## 12. Explicitly adopted tie-breakers (where Ekta's booklet is unavailable)

The Ekta print booklet is not online; boardgames.in explicitly recommends official Monopoly rules as fallback. Locked decisions:

1. **Auction procedure** — adopted from official Monopoly: open to all solvent players, $100 min / increments, no bank bidding, unsold if no bids. (Ekta sets in the wild commonly skip auctions; the task mandates full auction flow.)
2. **Doubles rules** — extra roll on doubles, 3 consecutive doubles → jail without salary: adopted from standard Indian Business play (confirmed by boardgames.in as a common rule across Indian sets) and official Monopoly.
3. **Buildings and mortgage interaction** — must sell buildings before mortgaging a group; even-build/even-sell; bank supply 32/12: adopted from official Monopoly (Ekta's 24 pegs don't support hotel upgrades cleanly).
4. **Bankruptcy estate-to-bank, bank-paid debts, buildings-sold-first, bank-return auctions** — house rule: the estate never transfers to the creditor; all cash/titles go to the bank, the bank pays any rent or other debt owed to players on the debtor's behalf, and returned properties are auctioned.
5. **Trading** — properties trade **unimproved only** (buildings sold first), trades are atomic and validated server-side; accepted tie-breaker from Monopoly to keep the mandated trade modal sound.
6. **Unmortgage fee** — mortgage value **+ 10% interest** (Monopoly standard; Ekta card text unreadable).
7. **Landing on JAIL corner = jailed** — authentic Ekta rule (quoted in the implementation source from the Ekta rulebook: "A player goes to jail when your pawn arrives on it by throwing dice"). *Not* the Monopoly visiting rule.
8. **Jail escape (house rule)** — one roll attempt per turn; rolling **any doubles** frees the player and moves them by that roll (no extra roll). After **3 failed turns**, the player is freed with **no $500 bail charge** and their turn ends without moving.
9. **UNO #7 (collect $100/site) counts as rent** — suspended while passportless. All other UNO/CHANCE effects work regardless of passport.
10. **Normalized deed numbers** — the implementation source contained 8 internal inconsistencies (e.g. SWITZERLAND mortgage 3,300; ITALY house cost 2,000 with price 3,500). Locked normalization, matching the readable physical cards (FRANCE/IRAN mortgage $1,250 = price/2): **mortgage = price/2 exactly; cost of house = cost of hotel = price**; all affected values listed in `boardData.json → meta.normalizations`.
11. **Starting cash $30,000** — scaled to match official Monopoly's starting-cash-to-board-value ratio (~26.5%: Monopoly's $1,500 vs $5,660 total property value; 26.5% of this board's $112,500 total property value is ~$29,800, rounded to $30,000).
12. **Auction decline by player who cannot afford** — auto-auction (no forced sale).
13. **Infinite bank cash**; the bank never goes bankrupt.

---

## 13. Player experience requirements (Phase 2 acceptance criteria)

- 2–6 players, LAN browser join, server-authoritative state, reconnection restores exact seat/state.
- Lobby shows host LAN IP/URL + 4-character room code, ready states, host start, "Add Test Bot" toggle.
- Client visuals: responsive square board, colour bands, prices, ownership badges, house/hotel markers, mortgage overlays; player HUD (cash, net worth, sets); deed inspector; live log.
- Animations: dice tumble, tile-by-tile pawn hops with bounce + multi-pawn offsets, card/deed flip, floating ±cash deltas, house/hotel pop, turn highlight, toggleable SFX.
- All actions validated server-side; clients render state diffs; zero desync (full-state echo + revision number).

*End of spec — every value above is locked; implementation must not deviate.*
