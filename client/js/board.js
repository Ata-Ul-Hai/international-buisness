/* board.js — board construction, tile grid mapping, owner name tags, pawn motion */
(function () {
  'use strict';
  const SLOT_OFFSETS = [ // percent offsets inside a tile for up to 6 pawns
    [32, 34], [64, 34], [32, 64], [64, 64], [48, 48], [16, 48],
  ];

  const COUNTRY_FLAGS = {
    ENGLAND: 'gb', IRAQ: 'iq', FRANCE: 'fr', IRAN: 'ir', EGYPT: 'eg',
    CANADA: 'ca', GERMANY: 'de', SWITZERLAND: 'ch', BRAZIL: 'br', ITALY: 'it',
    JAPAN: 'jp', USA: 'us', MEXICO: 'mx', HONGKONG: 'hk', AUSTRALIA: 'au',
    INDIA: 'in', 'SAUDI ARABIA': 'sa', CHINA: 'cn', MALAYSIA: 'my', SINGAPORE: 'sg',
  };

  const UTILITY_TILES = {
    WATERWAYS: '/assets/tiles/waterways.webp',
    SATELLITE: '/assets/tiles/satellite.webp',
    AIRWAYS: '/assets/tiles/airways.svg',
    ROADWAYS: '/assets/tiles/roadways.svg',
    PETROLEUM: '/assets/tiles/petroleum.webp',
    RAILWAYS: '/assets/tiles/railways.webp',
  };

  const SPECIAL_TILES = {
    start: '/assets/tiles/start.webp',
    resort: '/assets/tiles/resort.webp',
    partyhouse: '/assets/tiles/partyhouse.webp',
    jail: '/assets/tiles/jail.webp',
    uno: '/assets/tiles/uno.webp',
    chance: '/assets/tiles/chance.webp',
    customduty: '/assets/tiles/customduty.webp',
    travellingduty: '/assets/tiles/travellingduty.webp',
  };

  function tileImage(t) {
    if (!t) return '/assets/icons/globe.svg';
    if (t.type === 'country') {
      const code = COUNTRY_FLAGS[t.name];
      return code ? `/assets/flags/${code}.svg` : '/assets/icons/globe.svg';
    }
    if (t.type === 'utility') return UTILITY_TILES[t.name] || '/assets/icons/globe.svg';
    return SPECIAL_TILES[t.type] || '/assets/icons/globe.svg';
  }

  function contrastInk(hex) {
    const h = String(hex || '#1e88e5').replace('#', '');
    if (h.length !== 6) return '#ffffff';
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.62 ? '#0f1d2e' : '#ffffff';
  }

  function escHtml(s) {
    return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function grid(i) { // -> {row, col} in the 10x10 perimeter grid, clockwise from top-left
    if (i <= 8) return { row: 0, col: i };
    if (i <= 17) return { row: i - 9, col: 9 };
    if (i <= 26) return { row: 9, col: 9 - (i - 18) };
    return { row: 9 - (i - 27), col: 0 };
  }

  const pawnEls = [];
  let lastLanded = -1;
  let boardSize = 0;

  function measure() {
    const b = document.getElementById('board');
    if (b && b.clientWidth > 0) boardSize = b.clientWidth;
  }

  const Board = window.Board = {
    pawnEls,
    lastLanded,
    tileImage,
    contrastInk,

    build(boardData) {
      measure();
      const tilesEl = document.getElementById('tiles');
      tilesEl.innerHTML = '';
      boardData.tiles.forEach((t, i) => {
        const el = document.createElement('div');
        el.className = 'tile' + (t.type === 'country' || t.type === 'utility' ? '' : ' corner');
        el.dataset.tile = i;
        el.dataset.type = t.type;
        const g = grid(i);
        el.style.gridRow = g.row + 1;
        el.style.gridColumn = g.col + 1;
        const imgSrc = tileImage(t);
        let inner = '';
        if (t.type === 'country' || t.type === 'utility') {
          const bandColor = t.type === 'country'
            ? { Red: 'var(--group-red)', Green: 'var(--group-green)', Yellow: 'var(--group-yellow)', Blue: 'var(--group-blue)' }[t.group]
            : 'var(--grey)';
          inner += `<div class="band" style="background:${bandColor}"></div>`;
          inner += `<div class="tile-media ${t.type === 'country' ? 'flag' : 'art'}"><img src="${imgSrc}" alt="${escHtml(t.name)}" loading="eager"></div>`;
          inner += `<div class="tname${t.name.length > 10 ? ' lg' : ''}">${escHtml(t.name)}</div>`;
          inner += `<div class="tprice">$${t.price.toLocaleString('en-IN')}</div>`;
          inner += `<div class="owner-tag" style="display:none"></div>`;
        } else {
          inner += `<div class="tname${t.name.length > 10 ? ' lg' : ''}">${escHtml(t.name)}</div>`;
          inner += `<div class="corner-art"><img src="${imgSrc}" alt="${escHtml(t.name)}" loading="eager"></div>`;
          if (t.type === 'start') inner += `<div class="tprice">+$${t.actionValue.toLocaleString('en-IN')}</div>`;
        }
        inner += `<div class="houses-row"></div>`;
        el.innerHTML = inner;
        el.addEventListener('click', () => UI.openDeed(i));
        tilesEl.appendChild(el);
      });
      const layer = document.getElementById('pawn-layer');
      layer.innerHTML = '';
      pawnEls.length = 0;
      for (let s = 0; s < 6; s++) {
        const p = document.createElement('div');
        p.className = 'pawn';
        p.innerHTML = `<div class="body"></div>`;
        p.style.display = 'none';
        layer.appendChild(p);
        pawnEls.push(p);
      }
      lastLanded = -1;
    },

    setPawnsFor(state) {
      state.seats.forEach((s, i) => {
        const el = pawnEls[i];
        if (!el) return;
        if (s.bankrupt) { el.style.display = 'none'; return; }
        el.style.display = '';
        const body = el.querySelector('.body');
        body.textContent = s.name.slice(0, 1).toUpperCase();
        body.style.background = window.BD.pawnColors[s.colorIdx].hex;
        el.classList.toggle('current', state.turn === i && state.phase === 'playing');
      });
    },

    slotOf(state, seat) {
      const pos = state.seats[seat].pos;
      const mates = state.seats.filter(x => !x.bankrupt && x.pos === pos).map(x => x.seat);
      if (mates.length <= 1) return [50, 50];
      return SLOT_OFFSETS[Math.max(0, mates.indexOf(seat)) % SLOT_OFFSETS.length];
    },

    tilePos(i, offset) { // -> px coordinates within #board
      if (!boardSize) measure();
      const g = grid(i);
      const [ox, oy] = offset || [50, 50];
      const s = boardSize || 600;
      return { x: s * (g.col + ox / 100) / 10, y: s * (g.row + oy / 100) / 10 };
    },

    pawnPosPercent(seat) {
      const state = App.state;
      if (!state || !state.seats || !state.seats[seat]) return { x: 50, y: 50 };
      const p = Board.tilePos(state.seats[seat].pos, Board.slotOf(state, seat));
      return { x: p.x / (boardSize || 600) * 100, y: p.y / (boardSize || 600) * 100 };
    },

    placePawnInstant(seat, pct) {
      const el = pawnEls[seat];
      if (!el) return;
      el.style.transition = 'none';
      el.style.transform = `translate(${pct.x}px, ${pct.y}px)`;
      void el.offsetWidth;
      el.style.transition = '';
    },

    hopPawnTo(seat, pct) {
      const el = pawnEls[seat];
      if (!el) return;
      el.style.transform = `translate(${pct.x}px, ${pct.y}px)`;
      el.style.transition = 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)';
      const body = el.querySelector('.body');
      if (body) body.animate(
        [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-45%) scale(1.12)', offset: 0.5 }, { transform: 'translateY(0) scale(1)' }],
        { duration: 240, easing: 'ease-out' });
    },

    movePawnTo(seat, pct, ms) {
      const el = pawnEls[seat];
      if (!el) return;
      el.style.transform = `translate(${pct.x}px, ${pct.y}px)`;
      el.style.transition = `transform ${ms}ms cubic-bezier(.5,0,.3,1)`;
    },

    setDie(dieEl, n) {
      const map = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
      if (dieEl.querySelectorAll('.pip').length !== 9) {
        dieEl.innerHTML = '';
        for (let i = 0; i < 9; i++) { const s = document.createElement('span'); s.className = 'pip'; dieEl.appendChild(s); }
      }
      const cells = map[n] || [4];
      dieEl.querySelectorAll('.pip').forEach((p, i) => { p.style.visibility = cells.includes(i) ? 'visible' : 'hidden'; });
    },

    render(state) {
      if (!state || !window.BD || !state.props) return;
      measure();
      window.BD.tiles.forEach((t, i) => {
        const el = document.querySelector(`.tile[data-tile="${i}"]`);
        if (!el) return;
        const s = state.props[i];
        const tag = el.querySelector('.owner-tag');
        if (tag) {
          if (s && s.owner !== null && state.seats[s.owner]) {
            const owner = state.seats[s.owner];
            const hex = window.BD.pawnColors[owner.colorIdx].hex;
            tag.style.display = '';
            tag.style.background = hex;
            tag.style.color = contrastInk(hex);
            tag.textContent = owner.name;
            tag.title = `Owned by ${owner.name}`;
            el.classList.add('owned');
          } else {
            tag.style.display = 'none';
            tag.textContent = '';
            el.classList.remove('owned');
          }
        }
        const hr = el.querySelector('.houses-row');
        if (hr && s) {
          const want = s.hotel
            ? `<img class="bld-ico hotel" src="/assets/icons/hotel.svg" alt="Hotel" title="Hotel">`
            : `<img class="bld-ico house" src="/assets/icons/house.svg" alt="House" title="House">`.repeat(s.houses);
          if (hr.innerHTML !== want) hr.innerHTML = want;
        }
        el.classList.toggle('mortgaged', !!(s && s.mortgaged));
        el.classList.toggle('active-land', i === lastLanded);
      });
      Board.setPawnsFor(state);
      state.seats.forEach((s, i) => {
        if (s && !s.bankrupt && !(window.Anim && Anim.isPawnAnimating(i))) {
          Board.movePawnTo(i, Board.tilePos(s.pos, Board.slotOf(state, i)), 120);
        }
      });
    },

    setLastLanded(i) { lastLanded = i; },
    relayout() {
      measure();
      const state = App.state;
      if (state && state.seats) state.seats.forEach((s, i) => {
        if (!s.bankrupt && !(window.Anim && Anim.isPawnAnimating(i))) {
          Board.placePawnInstant(i, Board.tilePos(s.pos, Board.slotOf(state, i)));
        }
      });
    },
  };

  window.addEventListener('resize', () => Board.relayout());
})();
