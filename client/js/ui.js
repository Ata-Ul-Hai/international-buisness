/* ui.js — panels, always-visible property portfolio, auction deed view, activity log, modals */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const fmt$ = (n) => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-IN');
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ico = (name, cls) => `<img class="ico ${cls || ''}" src="/assets/icons/${name}.svg" alt="">`;

  const LOG_LABELS = {
    turn: 'TURN', buy: 'BUY', rent: 'RENT', auction: 'AUCTION', card: 'CARD',
    cash: 'CASH', jail: 'JAIL', trade: 'TRADE', debt: 'DEBT',
    mortgage: 'MORTGAGE', passport: 'PASSPORT', build: 'BUILD', bankrupt: 'OUT', over: 'FINAL',
  };

  const GROUP_COLORS = {
    Red: 'var(--group-red)', Green: 'var(--group-green)',
    Yellow: 'var(--group-yellow)', Blue: 'var(--group-blue)',
  };
  function bandColor(t) {
    return t && t.type === 'country' ? (GROUP_COLORS[t.group] || 'var(--grey)') : 'var(--grey)';
  }

  /* Full-detail property card used in trade pickers, summaries and offers. */
  function tradeCardHTML(state, i) {
    const t = window.BD.tiles[i];
    const s = state.props[i];
    const imgSrc = Board.tileImage(t);
    const isCountry = t.type === 'country';
    const band = bandColor(t);
    let details = '';
    if (isCountry) {
      details = `
        <div class="tc-rent"><span>Rent</span><b>${fmt$(t.rents.siteOnly)}</b></div>
        <div class="tc-rents">
          <span>1 house <b>${fmt$(t.rents.house1)}</b></span>
          <span>2 houses <b>${fmt$(t.rents.house2)}</b></span>
          <span>3 houses <b>${fmt$(t.rents.house3)}</b></span>
          <span>Hotel <b>${fmt$(t.rents.hotel)}</b></span>
        </div>
        <div class="tc-foot">
          <span>House <b>${fmt$(t.houseCost)}</b></span>
          <span>Hotel <b>${fmt$(t.hotelCost)}</b></span>
          <span>Mortgage <b>${fmt$(t.mortgage)}</b></span>
        </div>`;
    } else if (t.type === 'utility') {
      const partner = window.BD.tiles[t.pairedWith];
      details = `
        <div class="tc-rent"><span>Base rent</span><b>${fmt$(t.baseRent)}</b></div>
        <div class="tc-rents">
          <span>With ${esc(partner.name)} <b>${fmt$(t.pairedRent)}</b></span>
        </div>
        <div class="tc-foot">
          <span>Mortgage <b>${fmt$(t.mortgage)}</b></span>
        </div>`;
    }
    const stateBits = [];
    if (s && s.mortgaged) stateBits.push('Mortgaged');
    if (s && s.hotel) stateBits.push('Hotel');
    else if (s && s.houses) stateBits.push(`${s.houses} house${s.houses > 1 ? 's' : ''}`);
    return `<div class="tcard ${s && s.mortgaged ? 'is-mort' : ''}">
      <div class="tcard-band" style="background:${band}"></div>
      <div class="tcard-head">
        <img class="tcard-flag" src="${imgSrc}" alt="">
        <div class="tcard-title">
          <div class="tcard-name">${esc(t.name)}</div>
          <div class="tcard-sub">${isCountry ? esc(t.group) + ' group' : 'Transport & utility'} · <b>${fmt$(t.price)}</b>${stateBits.length ? ' · ' + esc(stateBits.join(', ')) : ''}</div>
        </div>
      </div>
      <div class="tcard-body">${details}</div>
    </div>`;
  }

  function buildDeedHTML(state, i) {
    const t = window.BD.tiles[i];
    const s = state.props[i];
    const band = bandColor(t);
    const imgSrc = Board.tileImage(t);
    const ownerName = s.owner === null ? 'Bank (unowned)' : esc(state.seats[s.owner].name);

    let body = '';
    if (t.type === 'country') {
      const ownedInGrp = s.owner !== null
        ? (window.BD.colourGroups[t.group] || []).filter(x => state.props[x].owner === s.owner).length
        : 0;
      const doubleNote = ownedInGrp >= 3 && s.houses === 0 && !s.hotel && !s.mortgaged
        ? ` <span class="rent-2x">(2× Set Bonus: ${fmt$(t.rents.siteOnly * 2)})</span>` : '';
      body = `
        <div class="deed-submeta">
          <span>${esc(t.capital || '')}</span>
          <span>${esc(t.currency || '')}</span>
        </div>
        <div class="deed-rent"><span>SITE RENT${doubleNote}</span><b>${fmt$(t.rents.siteOnly)}</b></div>
        <div class="deed-rows">
          <div class="dr"><span>With 1 House</span><b>${fmt$(t.rents.house1)}</b></div>
          <div class="dr"><span>With 2 Houses</span><b>${fmt$(t.rents.house2)}</b></div>
          <div class="dr"><span>With 3 Houses</span><b>${fmt$(t.rents.house3)}</b></div>
          <div class="dr"><span>With Hotel</span><b>${fmt$(t.rents.hotel)}</b></div>
        </div>
        <div class="deed-note"><span>House cost</span><b>${fmt$(t.houseCost)}</b><span class="sep"></span><span>Hotel cost</span><b>${fmt$(t.hotelCost)}</b></div>
        <div class="deed-mort">MORTGAGE <b>${fmt$(t.mortgage)}</b> · CLAIM <b>${fmt$(Math.ceil(t.mortgage * 1.1))}</b></div>`;
    } else if (t.type === 'utility') {
      const partner = window.BD.tiles[t.pairedWith];
      body = `
        <div class="deed-rent"><span>BASE RENT</span><b>${fmt$(t.baseRent)}</b></div>
        <div class="deed-rows">
          <div class="dr"><span>With ${esc(partner.name)}</span><b>${fmt$(t.pairedRent)}</b></div>
        </div>
        <div class="deed-mort">MORTGAGE <b>${fmt$(t.mortgage)}</b> · CLAIM <b>${fmt$(Math.ceil(t.mortgage * 1.1))}</b></div>`;
    } else {
      body = `<div class="deed-desc">${esc(t.description || '')}</div>`;
    }

    const ownable = t.type === 'country' || t.type === 'utility';
    const priceRow = ownable ? `<div class="deed-price">Printed Price <b>${fmt$(t.price)}</b></div>` : '';
    const stateLine = s.mortgaged
      ? `<div class="deed-owner warn">Owned by ${ownerName} · Mortgaged (no rent)</div>`
      : s.owner !== null
        ? `<div class="deed-owner">Owned by ${ownerName}${s.hotel ? ' · Hotel' : s.houses ? ` · ${s.houses} house${s.houses > 1 ? 's' : ''}` : ''}</div>`
        : `<div class="deed-owner">Unowned</div>`;

    return `
      <div class="deed-wrap"><div class="deed">
        <div class="deed-band" style="background:${band}" data-band="${t.group || ''}">
          <img class="deed-flag" src="${imgSrc}" alt="${esc(t.name)}">
          <div>
            <div class="deed-kicker">${t.type === 'country' ? esc(t.group) + ' Group' : t.type === 'utility' ? 'Transport & Utility' : 'Special Square'}</div>
            <div class="deed-name">${esc(t.name)}</div>
          </div>
        </div>
        <div class="deed-body">
          ${priceRow}
          ${body}
          ${stateLine}
        </div>
      </div></div>`;
  }

  const UI = window.UI = {
    fmt$, esc, ico,

    nameOf(state, i) { return i === -1 || i === undefined || !state.seats[i] ? 'the Bank' : state.seats[i].name; },

    toast(msg, isErr) {
      const t = document.createElement('div');
      t.className = 'toast' + (isErr ? ' err' : '');
      t.textContent = msg;
      $('toast-root').appendChild(t);
      setTimeout(() => t.remove(), 3200);
    },

    error(m) { UI.toast(m || 'Action rejected', true); },

    floater(text, cls, posPercent) {
      const f = document.createElement('div');
      f.className = 'floater ' + cls;
      f.textContent = text;
      const layer = $('float-layer');
      f.style.left = `min(max(${posPercent.x}%, 8%), 86%)`;
      f.style.top = `min(max(${posPercent.y}%, 8%), 86%)`;
      layer.appendChild(f);
      setTimeout(() => f.remove(), 1600);
    },

    flashCash(seat, delta) {
      document.querySelectorAll('.pcard').forEach(el => {
        if (+el.dataset.seat === seat) {
          el.style.transition = 'none';
          el.style.boxShadow = `0 0 0 2px ${delta >= 0 ? '#5ad17a' : '#ef6c5d'}`;
          setTimeout(() => { el.style.transition = 'box-shadow .6s'; el.style.boxShadow = ''; }, 80);
        }
      });
    },

    /* ═══════════ players & supply ═══════════ */
    renderPlayers(state) {
      const supply = $('bank-supply');
      if (supply) {
        supply.innerHTML = `${ico('house', 'xs')} ${state.bankHouses} · ${ico('hotel', 'xs')} ${state.bankHotels}`;
        supply.title = `Bank supply: ${state.bankHouses} houses, ${state.bankHotels} hotels`;
      }

      const wrap = $('players');
      const mine = App.you;
      const viewSeat = (App.viewSeat !== null && App.viewSeat !== undefined && App.viewSeat !== mine) ? App.viewSeat : null;
      wrap.innerHTML = state.seats.map((p, i) => {
        const col = window.BD.pawnColors[p.colorIdx].hex;
        const groups = UI.groupChips(state, i);
        const badges = [];
        if (state.host === i) badges.push(`<span class="sbadge" title="Room Host">${ico('crown', 'xs')}</span>`);
        if (p.isBot) badges.push(`<span class="sbadge" title="Bot">${ico('bot', 'xs')}</span>`);
        if (p.inJail) badges.push(`<span class="sbadge warn" title="In Jail">${ico('lock', 'xs')}</span>`);
        if (p.hasPassport === false) badges.push(`<span class="sbadge info" title="Passport surrendered (${p.passportRounds} passes left)">${ico('passport', 'xs')}${p.passportRounds}</span>`);
        if (p.creditUsed) badges.push(`<span class="sbadge gold" title="${p.installmentsLeft > 0 ? p.installmentsLeft + ' credit installments left' : 'Credit repaid'}">${ico('credit-card', 'xs')}${p.installmentsLeft > 0 ? p.installmentsLeft : ''}</span>`);
        if (p.bankrupt) badges.push(`<span class="sbadge warn" title="Bankrupt">${ico('skull', 'xs')} OUT</span>`);
        if (p.connected === false) badges.push(`<span class="sbadge warn" title="Disconnected">${ico('offline', 'xs')}</span>`);

        return `<div class="pcard selectable ${state.turn === i ? 'current' : ''} ${p.bankrupt ? 'bankrupt' : ''} ${i === mine ? 'me' : ''} ${viewSeat === i ? 'viewing' : ''}" data-seat="${i}" title="${i === mine ? 'Your player card' : 'Click to view ' + esc(p.name) + '’s cards'}">
          <div class="row1">
            <span class="dot" style="background:${col}"></span>
            <span class="nm" title="${esc(p.name)}">${esc(p.name)}</span>
            <span class="icons">${badges.join('')}</span>
            <span class="cash" id="cash-${i}">${fmt$(p.cash)}</span>
          </div>
          <div class="row2">
            <span class="nw">Net worth ${fmt$(p.netWorth)}</span>
            ${groups ? `<div class="sets">${groups}</div>` : ''}
          </div>
        </div>`;
      }).join('');
    },

    groupChips(state, seat) {
      return Object.entries(window.BD.colourGroups).map(([g, tiles]) => {
        const owned = tiles.filter(i => state.props[i].owner === seat).length;
        if (!owned) return '';
        const col = { Red: 'var(--group-red)', Green: 'var(--group-green)', Yellow: 'var(--group-yellow)', Blue: 'var(--group-blue)' }[g];
        const ready = owned >= 3;
        return `<span class="chip ${ready ? 'ready' : 'partial'}" style="background:${col}" title="${g}: ${owned}/${tiles.length}${ready ? ' (2x rent & building unlocked)' : ''}">${g.slice(0, 1)}${owned}/${tiles.length}${ready ? ' 2×' : ''}</span>`;
      }).join('');
    },

    /* ═══════════ activity log (id-keyed, glitch-free) ═══════════ */
    renderLog(state) {
      const log = $('log');
      const entries = state.log || [];
      const countEl = $('log-count');
      const mineOnly = App.logFilter === 'mine';
      const matches = (e) => {
        if (!mineOnly) return true;
        const by = e.by;
        if (Array.isArray(by)) return by.includes(App.you);
        return by === App.you;
      };
      document.querySelectorAll('#log-toggle .lt-btn').forEach(b => {
        const on = (b.dataset.logFilter === 'mine') === mineOnly;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      if (countEl) countEl.textContent = String(entries.filter(matches).length);

      const showEmpty = () => {
        log.innerHTML = `<div class="log-empty">${mineOnly ? 'No activity from you yet. Switch to “All logs” to see everything.' : 'No activity yet.'}</div>`;
      };
      if (!entries.length) {
        App.logSeenId = 0;
        showEmpty();
        return;
      }
      const latestId = entries[entries.length - 1].id || entries.length;
      if (App.logSeenId > latestId) {
        log.innerHTML = '';
        App.logSeenId = 0;
      }
      const seenId = App.logSeenId || 0;
      const frag = document.createDocumentFragment();
      let added = false;
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const eid = e.id || (i + 1);
        if (eid <= seenId) continue;
        App.logSeenId = eid;
        if (!matches(e)) continue;
        const row = document.createElement('div');
        row.className = 'l ' + (e.kind || '');
        const tag = LOG_LABELS[e.kind] || 'EVENT';
        const d = e.t ? new Date(e.t) : null;
        const ts = d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
        row.innerHTML = `<span class="ltag">${tag}</span><span class="lmsg">${esc(e.msg)}</span>${ts ? `<span class="lts">${ts}</span>` : ''}`;
        frag.appendChild(row);
        added = true;
      }
      if (added) {
        const empty = log.querySelector('.log-empty');
        if (empty) empty.remove();
        log.appendChild(frag);
        while (log.children.length > 250) log.firstChild.remove();
        log.scrollTop = log.scrollHeight;
      } else if (!log.querySelector('.l')) {
        showEmpty();
      }
    },

    /* ═══════════ centre card tables ═══════════ */
    fillTables() {
      const badge = (e) => {
        if (e.action === 'jail') return ['JAIL', 'sp'];
        if (e.action === 'passport') return ['PASSPORT', 'sp'];
        if (e.action === 'repairs') return ['PER BLDG', 'neg'];
        const sym = e.action === 'pay' ? '−' : '+';
        const amt = e.amount ? sym + '$' + e.amount.toLocaleString('en-IN') : '';
        const per = e.action === 'collectAll' || e.action === 'partyHouse' ? '/PL'
          : e.action === 'collectSites' ? '/SITE' : '';
        return [amt + per, e.action === 'pay' ? 'neg' : 'pos'];
      };
      const box = (id, obj) => {
        const el = document.querySelector(id + ' ol');
        if (!el) return;
        el.innerHTML = Object.entries(obj).sort((a, b) => a[0] - b[0]).map(([n, e]) => {
          const [txt, cls] = badge(e);
          return `<li><span class="n">${n}</span><span class="lb">${esc(e.short)}</span><span class="amt ${cls}">${txt}</span></li>`;
        }).join('');
      };
      box('#box-uno-odd', window.BD.unoEvents.payOdd);
      box('#box-uno-even', window.BD.unoEvents.receiveEven);
      box('#box-chance-odd', window.BD.chanceEvents.receiveOdd);
      box('#box-chance-even', window.BD.chanceEvents.payEven);
    },

    boardMsg(text) { $('board-msg').textContent = text || ''; },

    /* ═══════════ turn & action console ═══════════ */
    renderActions(state) {
      const wrap = $('my-actions');
      wrap.innerHTML = '';
      if (state.phase === 'over') {
        UI.boardMsg('Game over.');
        UI.hideDebtPanel();
        $('turn-banner').textContent = 'Game over';
        UI.renderMyProperties(state);
        return;
      }

      const cur = state.seats[state.turn];
      if (cur) {
        const mine = state.turn === App.you;
        $('turn-banner').textContent = mine ? `Your turn · ${cur.name}` : `${cur.name}'s turn`;
      }

      const me = App.you;
      const mySeat = state.seats[me];
      const isMine = state.turn === me && mySeat && !mySeat.bankrupt;
      const inDebt = state.debt && state.debt.player === me;
      const animBusy = !!(window.Anim && Anim.isBusy());

      const act = (label, cls, fn, on, iconName) => {
        const b = document.createElement('button');
        b.className = 'btn ' + (cls || '');
        b.innerHTML = `${iconName ? ico(iconName) : ''}<span>${esc(label)}</span>`;
        b.disabled = on === false;
        if (fn) b.addEventListener('click', fn);
        wrap.appendChild(b);
        return b;
      };

      if (inDebt) UI.showDebtPanel(state); else UI.hideDebtPanel();

      if (animBusy) {
        const holder = document.createElement('div');
        holder.className = 'wait-pill';
        holder.innerHTML = `${ico('clock', 'sm')} <span>Resolving turn…</span>`;
        wrap.appendChild(holder);
      } else if (isMine && state.turnPhase === 'preRoll') {
        act('Roll dice', 'roll', () => App.action({ type: 'roll' }), true, 'dice');
        if (mySeat.doubles > 0) UI.boardMsg('Doubles — roll again!');
        if (!mySeat.hasPassport && mySeat.cash >= 5000) {
          act('Redeem passport ($5,000)', 'small', () => App.action({ type: 'redeemPassport' }), true, 'passport');
        }
        if (!mySeat.creditUsed) {
          act('Credit card (+$10,000)', 'small', () => App.action({ type: 'takeCreditCard' }), true, 'credit-card');
        }
      } else if (isMine && state.turnPhase === 'jail') {
        UI.boardMsg(`In jail · escape attempt ${mySeat.jailAttempts} of 3`);
        act('Roll for 12', 'roll', () => App.action({ type: 'roll' }), true, 'dice');
        act('Pay bail $500', '', () => App.action({ type: 'payBail' }), mySeat.cash >= 500, 'unlock');
        if (!mySeat.creditUsed) act('Card exit $3,000', '', () => App.action({ type: 'jailCreditExit' }), mySeat.cash >= 3000, 'credit-card');
      } else if (isMine && state.turnPhase === 'buy') {
        const t = window.BD.tiles[mySeat.pos];
        const canAfford = mySeat.cash >= t.price;
        UI.boardMsg(canAfford
          ? `Buy ${t.name} for ${fmt$(t.price)} or send to auction?`
          : `${t.name} (${fmt$(t.price)}) — mortgage properties or use credit card to buy, or send to auction.`);
        act(`Buy for ${fmt$(t.price)}`, 'primary', () => App.action({ type: 'buy' }), canAfford, 'buy');
        act('Send to auction', '', () => App.action({ type: 'declineBuy' }), true, 'auction');
        if (!canAfford && !mySeat.creditUsed) {
          act('Credit card (+$10,000)', 'small full-span', () => App.action({ type: 'takeCreditCard' }), true, 'credit-card');
        }
      } else if (!inDebt) {
        const waiting = document.createElement('div');
        waiting.className = 'wait-pill';
        waiting.innerHTML = `${ico('clock', 'sm')} <span>Waiting for ${esc(cur ? cur.name : 'turn')}…</span>`;
        wrap.appendChild(waiting);
      }

      if (inDebt && !animBusy) {
        if (!mySeat.creditUsed) {
          act('Credit card (+$10,000)', 'small', () => App.action({ type: 'takeCreditCard' }), true, 'credit-card');
        }
        const bk = act('Declare bankruptcy', 'danger', () => App.action({ type: 'declareBankruptcy' }), true, 'skull');
        bk.id = 'db-bankrupt';
      }

      if (state.auction) UI.showAuction(state);
      else UI.closeModal('auction');

      const pending = (state.offers || []).find(o => o.status === 'pending' && o.to === me && !o.seen);
      if (pending && !state.auction) UI.showTradeOffer(state, pending);
      else if (pending) act('Trade offer waiting', 'small full-span', () => UI.showTradeOffer(state, pending), true, 'trade');

      UI.renderMyProperties(state);
    },

    /* ═══════════ always-visible property portfolio (mine or viewed player) ═══════════ */
    renderMyProperties(state) {
      const grid = $('my-props-grid');
      const countEl = $('my-prop-count');
      const metaEl = $('my-prop-meta');
      const titleEl = $('props-title');
      const viewBtn = $('btn-view-mine');
      const viewBanner = $('props-viewing');
      if (!grid) return;

      const me = App.you;
      const mySeat = state.seats[me];
      if (!mySeat || !state.props) {
        grid.innerHTML = '';
        if (countEl) countEl.textContent = '0';
        if (viewBanner) { viewBanner.classList.add('hidden'); viewBanner.innerHTML = ''; }
        if (viewBtn) viewBtn.classList.add('hidden');
        if (titleEl) titleEl.textContent = 'My Properties';
        return;
      }

      let viewSeat = (App.viewSeat !== null && App.viewSeat !== undefined) ? App.viewSeat : null;
      if (viewSeat !== null && (viewSeat === me || !state.seats[viewSeat])) {
        viewSeat = null;
        App.viewSeat = null;
      }
      const isOther = viewSeat !== null;
      const seatIdx = isOther ? viewSeat : me;
      const seat = state.seats[seatIdx];

      if (titleEl) titleEl.textContent = isOther ? `${seat.name}’s Properties` : 'My Properties';
      if (viewBtn) viewBtn.classList.toggle('hidden', !isOther);
      if (viewBanner) {
        if (isOther) {
          const col = window.BD.pawnColors[seat.colorIdx].hex;
          viewBanner.innerHTML = `<span class="dot" style="background:${col}"></span>
            <span class="pv-name">Viewing <b>${esc(seat.name)}</b></span>
            <span class="pv-meta">Cash ${fmt$(seat.cash)} · Net worth ${fmt$(seat.netWorth)}</span>
            <span class="mpill">Read-only</span>`;
          viewBanner.classList.remove('hidden');
        } else {
          viewBanner.classList.add('hidden');
          viewBanner.innerHTML = '';
        }
      }

      const groupRank = { Red: 0, Green: 1, Yellow: 2, Blue: 3 };
      const owned = state.props
        .map((s, i) => ({ s, i, t: window.BD.tiles[i] }))
        .filter(x => x.s.owner === seatIdx)
        .sort((a, b) => {
          const ga = a.t.type === 'country' ? groupRank[a.t.group] : 4;
          const gb = b.t.type === 'country' ? groupRank[b.t.group] : 4;
          return ga !== gb ? ga - gb : a.i - b.i;
        });

      if (countEl) countEl.textContent = String(owned.length);

      const mortCount = owned.filter(x => x.s.mortgaged).length;
      const readySets = Object.entries(window.BD.colourGroups)
        .filter(([, tiles]) => tiles.filter(idx => state.props[idx].owner === seatIdx).length >= 3).length;
      if (metaEl) {
        const parts = [];
        if (readySets > 0) parts.push(`<span class="mpill good">${readySets} set${readySets > 1 ? 's' : ''} (2× &amp; build)</span>`);
        if (mortCount > 0) parts.push(`<span class="mpill warn">${mortCount} mortgaged</span>`);
        metaEl.innerHTML = parts.join('');
      }

      if (!owned.length) {
        grid.innerHTML = isOther
          ? `<div class="props-empty">${esc(seat.name)} owns no properties yet.</div>`
          : `<div class="props-empty">No properties owned yet. Buy sites you land on or win auctions to manage them here anytime.</div>`;
        return;
      }

      const animBusy = !!(window.Anim && Anim.isBusy());
      const canManage = !isOther && !animBusy && state.phase === 'playing' && !mySeat.bankrupt &&
        (((state.turn === me && !state.debt && state.turnPhase !== 'auction')) || (state.debt && state.debt.player === me));
      const canRaiseCash = canManage || (!isOther && !animBusy && state.phase === 'playing' && !mySeat.bankrupt && state.turnPhase === 'auction');

      grid.innerHTML = owned.map(({ s, i, t }) => {
        const band = bandColor(t);
        const imgSrc = Board.tileImage(t);
        const grp = t.type === 'country' ? (window.BD.colourGroups[t.group] || [i]) : [i];
        const ownedInGrp = grp.filter(x => state.props[x].owner === seatIdx).length;
        const setUnlocked = t.type === 'country' && ownedInGrp >= 3;

        let rentNow = 0;
        if (!s.mortgaged) {
          if (t.type === 'utility') {
            rentNow = state.props[t.pairedWith].owner === seatIdx ? t.pairedRent : t.baseRent;
          } else if (s.hotel) {
            rentNow = t.rents.hotel;
          } else if (s.houses > 0) {
            rentNow = t.rents['house' + s.houses];
          } else {
            rentNow = setUnlocked ? t.rents.siteOnly * 2 : t.rents.siteOnly;
          }
        }

        const bldBadges = s.hotel
          ? `<span class="pbld hotel">${ico('hotel', 'xs')}</span>`
          : s.houses > 0
            ? `<span class="pbld">${ico('house', 'xs').repeat(s.houses)}</span>`
            : setUnlocked && !s.mortgaged
              ? `<span class="pset-tag">2×</span>`
              : '';

        const btns = [];
        if (!isOther) {
          const lockTip = canManage ? '' : 'Available on your turn';

          if (s.mortgaged) {
            const claimCost = Math.ceil(t.mortgage * 1.1);
            const okClaim = canManage && mySeat.cash >= claimCost;
            btns.push(`<button class="pbtn claim" data-act="unmortgage" data-tile="${i}" ${okClaim ? '' : 'disabled'} title="${lockTip || `Claim back for ${fmt$(claimCost)}`}">Claim ${fmt$(claimCost)}</button>`);
          } else {
            if (t.type === 'country' && setUnlocked) {
              if (!s.hotel && s.houses < 3) {
                const okBuild = canManage && E_canBuild(state, me, i);
                btns.push(`<button class="pbtn build" data-act="buildHouse" data-tile="${i}" ${okBuild ? '' : 'disabled'} title="${lockTip || `Build house (${fmt$(t.houseCost)})`}">+H ${fmt$(t.houseCost)}</button>`);
              } else if (!s.hotel && s.houses === 3) {
                const okHot = canManage && E_canHotel(state, me, i);
                btns.push(`<button class="pbtn build" data-act="buildHotel" data-tile="${i}" ${okHot ? '' : 'disabled'} title="${lockTip || `Upgrade to hotel (${fmt$(t.hotelCost)})`}">+Hotel</button>`);
              }
              if (s.hotel) {
                const okSH = canRaiseCash && E_canSellHotel(state, i);
                btns.push(`<button class="pbtn sell" data-act="sellHotel" data-tile="${i}" ${okSH ? '' : 'disabled'} title="${canRaiseCash ? `Sell hotel (+${fmt$(2 * t.price)})` : lockTip}">−Hotel</button>`);
              } else if (s.houses > 0) {
                const okSh = canRaiseCash && E_canSellHouse(state, i);
                btns.push(`<button class="pbtn sell" data-act="sellHouse" data-tile="${i}" ${okSh ? '' : 'disabled'} title="${canRaiseCash ? `Sell house (+${fmt$(t.price / 2)})` : lockTip}">−H</button>`);
              }
            }
            const okMort = canRaiseCash && E_canMortgage(state, i);
            btns.push(`<button class="pbtn mort" data-act="mortgage" data-tile="${i}" ${okMort ? '' : 'disabled'} title="${canRaiseCash ? `Mortgage for +${fmt$(t.mortgage)}` : lockTip}">Mort +${fmt$(t.mortgage)}</button>`);
          }
        }

        return `
          <div class="pitem ${s.mortgaged ? 'is-mort' : ''} ${setUnlocked ? 'is-set' : ''}">
            <div class="pitem-band" style="background:${band}"></div>
            <div class="pitem-main" data-deed="${i}" title="Inspect ${esc(t.name)} title deed">
              <img class="pitem-flag" src="${imgSrc}" alt="${esc(t.name)}">
              <div class="pitem-txt">
                <div class="pitem-name">${esc(t.name)}</div>
                <div class="pitem-sub">${s.mortgaged ? 'Mortgaged' : `Rent ${fmt$(rentNow)}`}</div>
              </div>
              <div class="pitem-badges">${bldBadges}</div>
            </div>
            ${btns.length ? `<div class="pitem-acts">${btns.join('')}</div>` : ''}
          </div>`;
      }).join('');

      grid.querySelectorAll('[data-deed]').forEach(el => {
        el.addEventListener('click', () => UI.openDeed(+el.dataset.deed));
      });
      grid.querySelectorAll('[data-act]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          App.action({ type: btn.dataset.act, tile: +btn.dataset.tile });
        });
      });
    },

    showDebtPanel(state) {
      const d = state.debt;
      const panel = $('debt-panel');
      panel.innerHTML = `<div class="debt-head">${ico('warning', 'sm')} <span>Owe ${fmt$(d.amount)} to ${esc(UI.nameOf(state, d.creditor))}</span></div>
        <div class="hint">Sell buildings, mortgage properties below, trade, or draw the credit card to settle.</div>
        <div class="hint">Bankruptcy sends your cash and properties to the bank${d.creditor >= 0 ? ` — the bank pays ${esc(UI.nameOf(state, d.creditor))} on your behalf` : ''}.</div>`;
      panel.classList.remove('hidden');
    },
    hideDebtPanel() { $('debt-panel').classList.add('hidden'); },

    /* ═══════════ modals ═══════════ */
    modal(id, html, dismissable = true, wide = false) {
      if (!UI._escBound) {
        UI._escBound = true;
        document.addEventListener('keydown', (e) => {
          if (e.key !== 'Escape') return;
          const ovs = document.querySelectorAll('#modal-root .overlay');
          const top = ovs[ovs.length - 1];
          if (top && top.id !== 'ov-auction') top.remove();
        });
      }
      const root = $('modal-root');
      let ov = document.getElementById('ov-' + id);
      if (!ov) {
        ov = document.createElement('div');
        ov.className = 'overlay';
        ov.id = 'ov-' + id;
        ov.innerHTML = `<div class="modal${wide ? ' wide' : ''}" id="m-${id}">${html}</div>`;
        if (dismissable) ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
        root.appendChild(ov);
      } else {
        ov.firstElementChild.className = 'modal' + (wide ? ' wide' : '');
        ov.firstElementChild.innerHTML = html;
      }
      ov.style.pointerEvents = 'auto';
      return ov.firstElementChild;
    },
    closeModal(id) { const ov = document.getElementById('ov-' + id); if (ov) ov.remove(); },

    openDeed(i) {
      const state = App.state;
      if (!state) return;
      const t = window.BD.tiles[i];
      const s = state.props[i];
      const me = App.you;
      const isMine = s.owner === me;
      const animBusy = !!(window.Anim && Anim.isBusy());
      const canManage = !animBusy && isMine && !state.seats[me].bankrupt &&
        ((state.turn === me && !state.debt && state.turnPhase !== 'auction') || (state.debt && state.debt.player === me));
      const canRaiseCash = canManage || (!animBusy && isMine && !state.seats[me].bankrupt && state.turnPhase === 'auction');

      const actions = [];
      if (canManage && t.type === 'country') {
        if (E_canBuild(state, me, i)) actions.push(`<button class="btn small primary" data-act="buildHouse">${ico('house', 'xs')} Build house (${fmt$(t.houseCost)})</button>`);
        if (E_canHotel(state, me, i)) actions.push(`<button class="btn small primary" data-act="buildHotel">${ico('hotel', 'xs')} Build hotel (${fmt$(t.hotelCost)})</button>`);
      }
      if (canRaiseCash && t.type === 'country') {
        if (E_canSellHouse(state, i)) actions.push(`<button class="btn small" data-act="sellHouse">${ico('house', 'xs')} Sell house (+${fmt$(t.price / 2)})</button>`);
        if (E_canSellHotel(state, i)) actions.push(`<button class="btn small" data-act="sellHotel">${ico('hotel', 'xs')} Sell hotel (+${fmt$(2 * t.price)})</button>`);
      }
      if (canRaiseCash) {
        if (E_canMortgage(state, i)) actions.push(`<button class="btn small" data-act="mortgage">${ico('mortgage', 'xs')} Mortgage (+${fmt$(t.mortgage)})</button>`);
      }
      if (canManage) {
        if (s.mortgaged && E_canUnmortgage(state, me, i)) actions.push(`<button class="btn small primary" data-act="unmortgage">${ico('check', 'xs')} Claim (−${fmt$(Math.ceil(t.mortgage * 1.1))})</button>`);
      }
      const turnNote = isMine && !canRaiseCash ? `<div class="hint" style="margin-top:.5em;text-align:center">Manage actions are available on your turn.</div>` : '';

      const m = UI.modal('deed', `
        ${buildDeedHTML(state, i)}
        ${actions.length ? `<div class="actions" style="justify-content:center">${actions.join('')}</div>` : turnNote}
      `, true);
      m.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
        App.action({ type: b.dataset.act, tile: i });
        UI.closeModal('deed');
      }));
    },

    showCard(ev) {
      return new Promise(resolve => {
        const kind = ev.kind === 'UNO' ? 'UNO' : 'CHANCE';
        const art = ev.kind === 'UNO' ? '/assets/tiles/uno.webp' : '/assets/tiles/chance.webp';
        const m = UI.modal('card', `
          <div class="card-flip-wrap"><div class="fancy-card ${ev.kind.toLowerCase()}">
            <div class="card-top">
              <img class="card-art" src="${art}" alt="${kind}">
              <div>
                <div class="kicker">${kind} · DICE TOTAL ${ev.total}</div>
                <div class="big">${ev.total}</div>
              </div>
            </div>
            <div class="txt">${esc(ev.text)}</div>
          </div></div>
          <div class="actions" style="justify-content:center"><button class="btn primary" id="card-ok">OK</button></div>
        `, true);
        m.querySelector('#card-ok').addEventListener('click', () => { UI.closeModal('card'); resolve(); });
        setTimeout(() => { UI.closeModal('card'); resolve(); }, 3200);
      });
    },

    showAuction(state) {
      const a = state.auction;
      if (!a) { UI.closeModal('auction'); return; }
      const me = App.you;
      const t = window.BD.tiles[a.tile];
      const parts = a.order.map(i => {
        const passed = a.passed.includes(i);
        const winning = a.highBidder === i;
        return `<span class="ap ${winning ? 'winning' : ''} ${passed ? 'out' : ''}">${esc(state.seats[i].name)}${winning ? ' (Lead)' : ''}</span>`;
      }).join('');
      const mine = !a.passed.includes(me) && a.order.includes(me) && !state.seats[me].bankrupt;
      const canBid = mine && (a.highBidder !== me);
      const minNext = (a.highBid || 0) + 100;
      const myCash = state.seats[me] ? state.seats[me].cash : 0;

      const m = UI.modal('auction', `
        <div class="auction-grid">
          <div class="auction-deed-col">
            ${buildDeedHTML(state, a.tile)}
          </div>
          <div class="auction-bid-col">
            <div class="auction-title">${ico('auction', 'sm')} <span>LIVE AUCTION · ${esc(t.name)}</span></div>
            <div class="auction-now">${a.highBid ? fmt$(a.highBid) : 'No bids yet'}</div>
            <div class="auction-high">${a.highBidder !== null && a.highBidder !== undefined ? 'Leading: ' + esc(state.seats[a.highBidder].name) : 'Opening minimum: $100'}</div>
            <div class="auction-parts">${parts}</div>
            <div class="auction-cash">Your cash: <b>${fmt$(myCash)}</b></div>
            ${canBid ? `<div class="bid-row">
              <button class="btn primary" data-bid="${minNext}" ${myCash < minNext ? 'disabled' : ''}>Bid ${fmt$(minNext)}</button>
              <button class="btn" data-bid="${minNext + 400}" ${myCash < minNext + 400 ? 'disabled' : ''}>+500 → ${fmt$(minNext + 400)}</button>
              <button class="btn" data-bid="${myCash}" ${myCash < minNext ? 'disabled' : ''}>All-in ${fmt$(myCash)}</button>
              <button class="btn" id="auc-pass">Pass</button>
            </div>
            <div class="bid-custom">
              <label for="auc-custom">Custom bid <span class="hint">min ${fmt$(minNext)} · any whole dollar amount</span></label>
              <div class="bid-custom-row">
                <span class="bid-cur">$</span>
                <input id="auc-custom" type="number" min="${minNext}" step="100" max="${myCash}" placeholder="${minNext}" inputmode="numeric" autocomplete="off" ${myCash < minNext ? 'disabled' : ''}>
                <button class="btn primary" id="auc-custom-go" ${myCash < minNext ? 'disabled' : ''}>Place bid</button>
              </div>
              <div class="bid-custom-hint" id="auc-custom-hint"></div>
            </div>` : `<div class="auction-status">${mine ? 'You hold the highest bid.' : 'You passed on this auction.'}</div>`}
          </div>
        </div>
      `, false, true);
      m.querySelectorAll('[data-bid]').forEach(b => b.addEventListener('click', () => App.action({ type: 'auctionBid', amount: +b.dataset.bid })));
      const pb = m.querySelector('#auc-pass');
      if (pb) pb.addEventListener('click', () => App.action({ type: 'auctionPass' }));
      const customInp = m.querySelector('#auc-custom');
      const customGo = m.querySelector('#auc-custom-go');
      const customHint = m.querySelector('#auc-custom-hint');
      if (customInp && customGo) {
        const tryCustomBid = () => {
          const raw = customInp.value.trim();
          const fail = (why) => {
            if (customHint) customHint.textContent = why;
            UI.error(why);
          };
          if (!raw) return fail('Enter a bid amount first.');
          if (!/^\d+$/.test(raw)) return fail('Enter a whole dollar amount (no decimals or symbols).');
          const amount = Number(raw);
          if (!Number.isSafeInteger(amount)) return fail('That bid amount is not valid.');
          if (amount < minNext) return fail(`Bid must be at least ${fmt$(minNext)}.`);
          if (amount > myCash) return fail(`You only have ${fmt$(myCash)} in cash.`);
          if (customHint) customHint.textContent = '';
          App.action({ type: 'auctionBid', amount });
        };
        customGo.addEventListener('click', tryCustomBid);
        customInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); tryCustomBid(); } });
        customInp.addEventListener('input', () => { if (customHint) customHint.textContent = ''; });
      }
    },

    showRenameModal() {
      const cur = (App.state && App.state.seats && App.state.seats[App.you] && App.state.seats[App.you].name)
        || localStorage.getItem('ib_name') || '';
      const m = UI.modal('rename', `
        <h3>${ico('edit', 'sm')} Change Display Name</h3>
        <label class="field-label">New name (max 18 characters)
          <input id="rn-input" maxlength="18" value="${esc(cur)}" autocomplete="off">
        </label>
        <div class="actions">
          <button class="btn primary" id="rn-save">Save name</button>
          <button class="btn" id="rn-cancel">Cancel</button>
        </div>
      `, true);
      const inp = m.querySelector('#rn-input');
      inp.focus(); inp.select();
      const save = () => {
        const next = inp.value.trim().slice(0, 18);
        if (!next) { UI.error('Enter a name.'); return; }
        localStorage.setItem('ib_name', next);
        const lobbyInp = $('name-input');
        if (lobbyInp) lobbyInp.value = next;
        Net.send({ type: 'rename', name: next });
        UI.closeModal('rename');
      };
      m.querySelector('#rn-save').addEventListener('click', save);
      m.querySelector('#rn-cancel').addEventListener('click', () => UI.closeModal('rename'));
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    },

    showTrade() {
      const state = App.state;
      const me = App.you;
      const others = state.seats.map((p, i) => ({ p, i })).filter(x => x.i !== me && !x.p.bankrupt);
      if (!others.length) { UI.toast('No one to trade with.'); return; }
      const myTiles = state.props.map((s, i) => ({ s, i })).filter(x => x.s.owner === me && x.s.houses === 0 && !x.s.hotel);
      const pickHTML = (i) => `<label class="trade-pick">
        <input type="checkbox" value="${i}">
        ${tradeCardHTML(state, i)}
      </label>`;
      const m = UI.modal('trade', `
        <h3>${ico('trade', 'sm')} Propose a trade</h3>
        <div class="trade-cash" style="margin-bottom:.5em">With
          <select id="tr-target">${others.map(x => `<option value="${x.i}">${esc(x.p.name)}</option>`).join('')}</select>
        </div>
        <div class="trade-cols">
          <div class="trade-col"><h4>You give</h4>
            <div class="trade-list" id="tr-give-tiles">${myTiles.map(x => pickHTML(x.i)).join('') || '<div class="hint">No unimproved properties.</div>'}</div>
            <div class="trade-cash">$ <input id="tr-give-cash" type="number" min="0" step="100" value="0"></div>
          </div>
          <div class="trade-col"><h4>You want</h4>
            <div class="trade-list" id="tr-want-tiles"></div>
            <div class="trade-cash">$ <input id="tr-want-cash" type="number" min="0" step="100" value="0"></div>
          </div>
        </div>
        <div class="trade-summary" id="tr-summary"></div>
        <div class="actions">
          <button class="btn primary" id="tr-send">Send offer</button>
          <button class="btn" id="tr-cancel">Cancel</button>
        </div>
      `, true, true);
      const refreshWant = () => {
        const target = +m.querySelector('#tr-target').value;
        const tiles = state.props.map((s, i) => ({ s, i })).filter(x => x.s.owner === target && x.s.houses === 0 && !x.s.hotel);
        m.querySelector('#tr-want-tiles').innerHTML = tiles.map(x => pickHTML(x.i)).join('') || '<div class="hint">They own no unimproved properties.</div>';
        UI.tradeSummary(state, m, me);
      };
      m.querySelector('#tr-target').addEventListener('change', refreshWant);
      m.querySelector('#tr-give-cash').addEventListener('input', () => UI.tradeSummary(state, m, me));
      m.querySelector('#tr-want-cash').addEventListener('input', () => UI.tradeSummary(state, m, me));
      m.addEventListener('change', () => UI.tradeSummary(state, m, me));
      m.querySelector('#tr-cancel').addEventListener('click', () => UI.closeModal('trade'));
      m.querySelector('#tr-send').addEventListener('click', () => {
        const to = +m.querySelector('#tr-target').value;
        const gv = [...m.querySelectorAll('#tr-give-tiles input:checked')].map(x => +x.value);
        const wv = [...m.querySelectorAll('#tr-want-tiles input:checked')].map(x => +x.value);
        App.action({
          type: 'trade', to,
          give: { cash: Math.max(0, +m.querySelector('#tr-give-cash').value | 0), tiles: gv },
          want: { cash: Math.max(0, +m.querySelector('#tr-want-cash').value | 0), tiles: wv },
        });
        UI.closeModal('trade');
      });
      refreshWant();
    },

    tradeSummary(state, m, me) {
      const to = +m.querySelector('#tr-target').value;
      const gv = [...m.querySelectorAll('#tr-give-tiles input:checked')].map(x => +x.value);
      const wv = [...m.querySelectorAll('#tr-want-tiles input:checked')].map(x => +x.value);
      const gc = Math.max(0, +m.querySelector('#tr-give-cash').value | 0);
      const wc = Math.max(0, +m.querySelector('#tr-want-cash').value | 0);
      const target = state.seats[to];
      const side = (title, tiles, cash, emptyText) => `
        <div class="ts-side">
          <div class="ts-title">${title}</div>
          <div class="ts-cards">
            ${tiles.length ? tiles.map(i => tradeCardHTML(state, i)).join('') : `<div class="ts-empty">${emptyText}</div>`}
          </div>
          ${cash > 0 ? `<div class="ts-cash">Cash <b>+ ${fmt$(cash)}</b></div>` : ''}
        </div>`;
      m.querySelector('#tr-summary').innerHTML = `
        <div class="ts-head">Trade with <b>${esc(target ? target.name : UI.nameOf(state, to))}</b></div>
        <div class="trade-summary-grid">
          ${side('You give', gv, gc, 'No cards selected')}
          ${side('You receive', wv, wc, 'No cards requested')}
        </div>`;
    },

    showTradeOffer(state, offer) {
      offer.seen = true;
      const from = state.seats[offer.from];
      const give = offer.give || { cash: 0, tiles: [] };
      const want = offer.want || { cash: 0, tiles: [] };
      const side = (title, tiles, cash, emptyText) => `
        <div class="offer-sec">
          <h4>${title}</h4>
          <div class="offer-cards">
            ${tiles.length ? tiles.map(i => tradeCardHTML(state, i)).join('') : `<div class="ts-empty">${emptyText}</div>`}
          </div>
          ${cash > 0 ? `<div class="ts-cash">Cash <b>+ ${fmt$(cash)}</b></div>` : ''}
        </div>`;
      const m = UI.modal('offer', `
        <h3>${ico('trade', 'sm')} Trade offer from ${esc(from.name)}</h3>
        <div class="offer-grid">
          ${side('You receive', give.tiles || [], give.cash || 0, 'No cards')}
          ${side('You give', want.tiles || [], want.cash || 0, 'No cards')}
        </div>
        <div class="actions">
          <button class="btn primary" id="of-accept">Accept</button>
          <button class="btn" id="of-counter">Counter</button>
          <button class="btn" id="of-reject">Reject</button>
        </div>
      `, true, true);
      m.querySelector('#of-accept').addEventListener('click', () => { App.action({ type: 'tradeAccept', id: offer.id }); UI.closeModal('offer'); });
      m.querySelector('#of-reject').addEventListener('click', () => { App.action({ type: 'tradeReject', id: offer.id }); UI.closeModal('offer'); });
      m.querySelector('#of-counter').addEventListener('click', () => { App.action({ type: 'tradeReject', id: offer.id }); UI.closeModal('offer'); UI.showTrade(); });
    },

    showGameOver(state, winner) {
      const all = state.seats.map((p, i) => ({ p, i, w: p.netWorth })).sort((a, b) => b.w - a.w);
      const isHost = state.host === App.you;
      const m = UI.modal('over', `
        <div class="over-modal">
          <img class="trophy-img" src="/assets/icons/trophy.svg" alt="Winner">
          <h3>${winner !== null && winner !== undefined ? esc(state.seats[winner].name) + ' WINS!' : 'Everyone is bankrupt!'}</h3>
          <table><tr><th>Player</th><th>Net worth</th></tr>
          ${all.map(x => `<tr><td><span class="dot" style="display:inline-block;width:.8em;height:.8em;border-radius:50%;background:${window.BD.pawnColors[x.p.colorIdx].hex}"></span> ${esc(x.p.name)}${x.p.bankrupt ? ' (Out)' : ''}</td><td>${fmt$(x.w)}</td></tr>`).join('')}
          </table>
          ${isHost
            ? `<div class="actions" style="justify-content:center"><button class="btn primary" id="ov-again">${ico('refresh', 'xs')} Play again</button><button class="btn danger" id="ov-close">${ico('close', 'xs')} Close game</button></div>`
            : '<div class="hint">Waiting for the host to restart…</div>'}
        </div>
      `, false);
      const again = m.querySelector('#ov-again');
      if (again) again.addEventListener('click', () => { Net.send({ type: 'restart' }); });
      const closeBtn = m.querySelector('#ov-close');
      if (closeBtn) closeBtn.addEventListener('click', () => UI.showCloseConfirm());
    },

    showCloseConfirm() {
      const m = UI.modal('close-confirm', `
        <h3>${ico('warning', 'sm')} Close game?</h3>
        <p>This ends the room for every player and deletes its saved game. Everyone will return to the lobby.</p>
        <div class="actions">
          <button class="btn" id="cc-cancel">Cancel</button>
          <button class="btn danger" id="cc-close">${ico('close', 'xs')} Close game</button>
        </div>
      `, true);
      m.querySelector('#cc-cancel').addEventListener('click', () => UI.closeModal('close-confirm'));
      m.querySelector('#cc-close').addEventListener('click', () => {
        UI.closeModal('close-confirm');
        Net.send({ type: 'closeGame' });
      });
    },

    showHelp() {
      UI.modal('help', `
        <h3>${ico('help', 'sm')} Rules quick reference (Ekta edition)</h3>
        <ul>
          <li>Roll 2 dice; move clockwise. <b>Pass START → +$1,500</b>.</li>
          <li><b>Doubles</b> → roll again. <b>3 doubles in a row → jail</b> (no salary).</li>
          <li><b>UNO / CHANCE</b>: match your dice total (2–12) on the centre tables; every entry lists its exact effect.</li>
          <li><b>JAIL</b>: landing on it by roll traps you. Bail $500, roll doubles to escape (3 turns, then freed with no fee), or $3,000 card exit.</li>
          <li>Unowned property: <b>buy</b> (you can mortgage/sell buildings or use credit card during your turn) or send to <b>auction</b> ($100 min bids).</li>
          <li>Own <b>3+ of a colour group</b> → unimproved rent <b>doubles</b> and unlocks <b>building houses &amp; hotels</b> evenly (up to 3 houses, then hotel). Bank has 32 houses / 12 hotels.</li>
          <li><b>Mortgage</b> anytime on your turn or in debt (+50% price); <b>Claim</b> it back for mortgage + 10%. No buildings may exist on your properties in that colour group.</li>
          <li><b>Passport</b>: UNO 7 surrenders it — no rent collection until redeemed ($5,000 or 6 START passes).</li>
          <li><b>Credit card</b>: once per game +$10,000; repay 6 × $2,000 per START pass; missed payment → jail.</li>
        </ul>
        <div class="actions"><button class="btn" id="hp-ok">Close</button></div>
      `, true);
      document.querySelector('#ov-help #hp-ok').addEventListener('click', () => UI.closeModal('help'));
    },
  };

  /* local validators mirroring updated engine rules (3+ of colour group unlocks building) */
  function ownedGroup(state, me, i) {
    const t = window.BD.tiles[i];
    const grp = t.type === 'country' ? (window.BD.colourGroups[t.group] || [i]) : [i];
    return grp.filter(x => state.props[x].owner === me);
  }
  function E_canBuild(state, me, i) {
    const t = window.BD.tiles[i], s = state.props[i];
    if (t.type !== 'country' || !s || s.owner !== me || s.mortgaged || s.hotel || s.houses >= 3) return false;
    const owned = ownedGroup(state, me, i);
    if (owned.length < 3 || !owned.every(x => !state.props[x].mortgaged)) return false;
    const cnt = (x) => state.props[x].hotel ? 4 : state.props[x].houses;
    if (cnt(i) !== Math.min(...owned.map(cnt))) return false;
    return state.bankHouses > 0 && state.seats[me].cash >= t.houseCost;
  }
  function E_canHotel(state, me, i) {
    const t = window.BD.tiles[i], s = state.props[i];
    if (t.type !== 'country' || !s || s.owner !== me || s.mortgaged || s.hotel || s.houses !== 3) return false;
    const owned = ownedGroup(state, me, i);
    if (owned.length < 3 || !owned.every(x => !state.props[x].mortgaged)) return false;
    const cnt = (x) => state.props[x].hotel ? 4 : state.props[x].houses;
    if (cnt(i) !== Math.min(...owned.map(cnt))) return false;
    return state.bankHotels > 0 && state.seats[me].cash >= t.hotelCost;
  }
  function E_canSellHouse(state, i) {
    const me = App.you, s = state.props[i], t = window.BD.tiles[i];
    if (t.type !== 'country' || !s || s.owner !== me || s.hotel || s.houses <= 0) return false;
    const owned = ownedGroup(state, me, i);
    const cnt = (x) => state.props[x].hotel ? 4 : state.props[x].houses;
    return cnt(i) === Math.max(...owned.map(cnt));
  }
  function E_canSellHotel(state, i) {
    const me = App.you, s = state.props[i], t = window.BD.tiles[i];
    return t.type === 'country' && s && s.owner === me && s.hotel && state.bankHouses >= 3;
  }
  function E_canMortgage(state, i) {
    const me = App.you, s = state.props[i];
    if (!s || s.owner !== me || s.mortgaged) return false;
    return !ownedGroup(state, me, i).some(x => state.props[x].houses > 0 || state.props[x].hotel);
  }
  function E_canUnmortgage(state, me, i) {
    const s = state.props[i], t = window.BD.tiles[i];
    if (!s || s.owner !== me || !s.mortgaged) return false;
    return state.seats[me].cash >= Math.ceil(t.mortgage * 1.1);
  }
  UI.canBuild = E_canBuild; UI.canHotel = E_canHotel;
  UI.canSellHouse = E_canSellHouse; UI.canSellHotel = E_canSellHotel;
  UI.canMortgage = E_canMortgage; UI.canUnmortgage = E_canUnmortgage;
})();
