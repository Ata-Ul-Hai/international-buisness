/* main.js — bootstrap: board data, lobby flow, message handling, state render */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  window.App = {
    state: null,
    you: -1,
    token: localStorage.getItem('ib_token') || null,
    room: null,
    logSeenId: 0,
    logFilter: localStorage.getItem('ib_log_filter') === 'mine' ? 'mine' : 'all',
    viewSeat: null,

    action(a) {
      if (!Net.send({ type: 'action', action: a })) UI.toast('Not connected — reconnecting…', true);
    },
  };

  /* ---------- board data (gate all state handling on it) ---------- */
  let pendingMsgs = [];
  fetch('/boardData.json').then(r => r.json()).then(bd => {
    window.BD = bd;
    Board.build(bd);
    Board.setDie($('die-1'), 1); Board.setDie($('die-2'), 1);
    UI.fillTables();
    const pend = pendingMsgs.splice(0);
    pend.forEach(m => handleGameMessage(m));
  });

  function handleGameMessage(msg) {
    switch (msg.type) {
      case 'welcome': {
        App.you = msg.you;
        App.token = msg.token;
        App.room = msg.roomCode;
        localStorage.setItem('ib_token', msg.token);
        localStorage.setItem('ib_room', msg.roomCode);
        applyState(msg.state);
        showGameScreens();
        break;
      }
      case 'state': {
        applyState(msg.state);
        break;
      }
      case 'error': {
        UI.error(msg.message);
        break;
      }
      case 'saved': {
        UI.toast(`Game saved · Room ${msg.code}`);
        refreshSaves();
        break;
      }
      case 'closed': {
        App.token = null;
        App.room = null;
        App.you = -1;
        App.state = null;
        App.viewSeat = null;
        localStorage.removeItem('ib_token');
        localStorage.removeItem('ib_room');
        Net.disconnect();
        document.querySelectorAll('#modal-root .overlay').forEach(el => el.remove());
        $('game').classList.add('hidden');
        $('lobby').classList.remove('hidden');
        $('lobby-room').classList.add('hidden');
        $('lobby-form').classList.remove('hidden');
        $('code-input').value = '';
        UI.toast(msg.message || 'The host closed the game.', true);
        refreshSaves();
        break;
      }
      default: break;
    }
  }

  /* ---------- network messages ---------- */
  Net.on('message', (msg) => {
    if (!window.BD) { pendingMsgs.push(msg); return; }
    handleGameMessage(msg);
  });

  Net.on('close', () => {
    if (App.token) UI.toast('Connection lost — reconnecting…', true);
  });

  function applyState(state) {
    const prev = App.state;
    App.state = state;
    if ((!prev || prev.phase === 'lobby') && state.phase !== 'lobby') enterGame(state);
    if (prev && prev.phase === 'over' && state.phase === 'playing') {
      UI.closeModal('over');
      App.logSeenId = 0;
      $('log').innerHTML = '';
      enterGame(state);
    }
    if (state.phase === 'lobby') App.viewSeat = null;

    const events = state.lastEvents || [];
    if (events.length) {
      for (const ev of events) {
        if (ev.type === 'move' && ev.path && ev.path.length) Board.setLastLanded(ev.path[ev.path.length - 1]);
      }
      Anim.play(events, state);
      state.lastEvents = [];
    }

    if (state.phase === 'lobby') renderLobby(state); else renderGame(state);

    if (!events.length) {
      Board.render(state);
      state.seats.forEach((s, i) => {
        if (!s.bankrupt) Board.placePawnInstant(i, Board.tilePos(s.pos, Board.slotOf(state, i)));
      });
    }
  }

  function showGameScreens() {
    $('lobby').classList.add('hidden');
    $('game').classList.remove('hidden');
    Board.relayout();
  }

  /* ---------- lobby render ---------- */
  function renderLobby(state) {
    $('game').classList.add('hidden');
    $('lobby').classList.remove('hidden');
    $('lobby-form').classList.add('hidden');
    $('lobby-room').classList.remove('hidden');
    $('room-code').textContent = state.roomCode;
    $('game-room-code').textContent = state.roomCode;
    const isHost = state.host === App.you;
    document.querySelectorAll('.host-only').forEach(el => el.style.display = isHost ? '' : 'none');
    const share = `${location.origin}/?room=${state.roomCode}`;
    $('share-url').textContent = share;
    $('seats').innerHTML = state.seats.map((s, i) => `
      <div class="seat ${s.connected === false ? 'off' : ''} ${i === App.you ? 'me' : ''}">
        <span class="dot" style="background:${window.BD.pawnColors[s.colorIdx].hex}"></span>
        <span class="nm">${UI.esc(s.name)}</span>
        <span class="tags">
          ${s.isBot ? UI.ico('bot', 'xs') : ''}
          ${state.host === i ? UI.ico('crown', 'xs') : ''}
          ${UI.ico(s.ready ? 'check' : 'clock', 'xs')}
          ${isHost && i !== App.you && !s.isBot ? `<button class="btn small icon-btn" data-kick="${i}" title="Remove player">${UI.ico('close', 'xs')}</button>` : ''}
        </span>
      </div>`).join('');
    $('seats').querySelectorAll('[data-kick]').forEach(b => b.addEventListener('click', () => Net.send({ type: 'removeSeat', seat: +b.dataset.kick })));
    const meReady = !!(state.seats[App.you] && state.seats[App.you].ready);
    $('btn-ready').innerHTML = meReady ? `${UI.ico('check', 'xs')} Ready (undo)` : `${UI.ico('check', 'xs')} Ready`;
    $('btn-start').disabled = state.seats.length < 2;
  }

  function enterGame(state) {
    showGameScreens();
    App.viewSeat = null;
    Board.build(window.BD);
    UI.fillTables();
    $('log').innerHTML = '';
    App.logSeenId = 0;
    $('game-room-code').textContent = state.roomCode;
    Board.setDie($('die-1'), 1); Board.setDie($('die-2'), 1);
    Board.relayout();
    state.seats.forEach((s, i) => {
      if (!s.bankrupt) Board.placePawnInstant(i, Board.tilePos(s.pos, Board.slotOf(state, i)));
    });
  }

  function renderGame(state) {
    const isHost = state.host === App.you;
    document.querySelectorAll('.host-only').forEach(el => el.style.display = isHost ? '' : 'none');
    const me = state.seats[App.you];
    if (me) {
      $('my-name-label').textContent = me.name;
      $('my-name-dot').style.background = window.BD.pawnColors[me.colorIdx].hex;
    }
    UI.renderPlayers(state);
    UI.renderActions(state);
    UI.renderLog(state);
    Board.render(state);
  }

  /* ---------- buttons & controls ---------- */
  $('btn-create').addEventListener('click', () => {
    localStorage.setItem('ib_name', $('name-input').value.trim());
    App.token = null; localStorage.removeItem('ib_token');
    Net.connect({ name: $('name-input').value.trim() || 'Host' });
  });
  $('btn-join').addEventListener('click', () => {
    const code = $('code-input').value.trim().toUpperCase();
    if (!code) { UI.error('Enter the 4-letter room code.'); return; }
    localStorage.setItem('ib_name', $('name-input').value.trim());
    App.token = null; localStorage.removeItem('ib_token');
    Net.connect({ name: $('name-input').value.trim() || 'Player', roomCode: code });
  });
  $('name-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-create').click(); });
  $('code-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join').click(); });

  $('btn-ready').addEventListener('click', () => {
    const cur = App.state && App.state.seats[App.you];
    Net.send({ type: 'ready', value: !(cur && cur.ready) });
  });
  $('btn-add-bot').addEventListener('click', () => Net.send({ type: 'addBot' }));
  $('btn-start').addEventListener('click', () => Net.send({ type: 'start' }));
  $('btn-copy-link').addEventListener('click', async () => {
    const url = `${location.origin}/?room=${App.room}`;
    try { await navigator.clipboard.writeText(url); UI.toast('Invite link copied: ' + url); }
    catch (e) { UI.toast('Invite link: ' + url); }
  });

  function updateSoundIcon() {
    $('sound-ico').src = window.SFX.enabled ? '/assets/icons/sound-on.svg' : '/assets/icons/sound-off.svg';
  }
  $('btn-sound').addEventListener('click', () => { window.SFX.toggle(); updateSoundIcon(); });
  updateSoundIcon();

  $('btn-trade').addEventListener('click', () => { if (App.state && App.state.phase === 'playing') UI.showTrade(); });
  $('btn-save').addEventListener('click', () => {
    if (!App.state || App.state.phase !== 'playing') { UI.error('No active game to save.'); return; }
    if (!Net.send({ type: 'saveGame' })) UI.error('Not connected — cannot save right now.');
  });
  $('btn-close-game').addEventListener('click', () => UI.showCloseConfirm());
  $('btn-help').addEventListener('click', () => UI.showHelp());
  $('btn-rename').addEventListener('click', () => UI.showRenameModal());
  $('btn-lobby-rename').addEventListener('click', () => UI.showRenameModal());

  /* ---------- log filter (all logs / my logs) ---------- */
  $('log-toggle').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-log-filter]');
    if (!btn) return;
    const next = btn.dataset.logFilter === 'mine' ? 'mine' : 'all';
    if (App.logFilter === next) return;
    App.logFilter = next;
    localStorage.setItem('ib_log_filter', next);
    App.logSeenId = 0;
    $('log').innerHTML = '';
    if (App.state) UI.renderLog(App.state);
  });

  /* ---------- view another player's property cards ---------- */
  $('players').addEventListener('click', (e) => {
    const card = e.target.closest('.pcard');
    if (!card) return;
    const seat = +card.dataset.seat;
    if (!App.state || !App.state.seats || !App.state.seats[seat]) return;
    if (seat === App.you) App.viewSeat = null;
    else App.viewSeat = App.viewSeat === seat ? null : seat;
    UI.renderPlayers(App.state);
    UI.renderMyProperties(App.state);
    if (App.viewSeat !== null && window.matchMedia('(max-width: 1080px)').matches) setMobileTab('props');
  });
  $('btn-view-mine').addEventListener('click', () => {
    App.viewSeat = null;
    if (App.state) { UI.renderPlayers(App.state); UI.renderMyProperties(App.state); }
  });

  function setMobileTab(tab) {
    document.querySelectorAll('#mobile-tabs .mtab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $('game-layout').dataset.mobileTab = tab;
    if (tab === 'board') requestAnimationFrame(() => Board.relayout());
  }

  // Mobile/narrow tab switching inside non-scrollable 100dvh frame
  document.querySelectorAll('#mobile-tabs .mtab').forEach(btn => {
    btn.addEventListener('click', () => setMobileTab(btn.dataset.tab));
  });

  /* ---------- saved games (resume from lobby) ---------- */
  let savesCache = [];
  function fmtSavedAt(ts) {
    if (!ts) return 'just now';
    try {
      const d = new Date(ts);
      return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }
  function renderSaves() {
    const wrap = $('saved-games-wrap');
    const list = $('saved-games');
    if (!wrap || !list) return;
    if (!savesCache.length) {
      wrap.classList.add('hidden');
      list.innerHTML = '';
      return;
    }
    wrap.classList.remove('hidden');
    list.innerHTML = savesCache.map(s => {
      const humans = (s.humans || []).filter(Boolean);
      return `<div class="save-item">
        <div class="save-main">
          <div class="save-code">Room <b>${UI.esc(s.code)}</b></div>
          <div class="save-meta">${UI.esc(humans.join(', ') || `${s.playerCount} players`)} · ${s.playerCount} player${s.playerCount === 1 ? '' : 's'}${s.turnName ? ` · ${UI.esc(s.turnName)}’s turn` : ''}</div>
          <div class="save-when">Saved ${UI.esc(fmtSavedAt(s.savedAt))}</div>
        </div>
        <button class="btn small primary" data-resume="${UI.esc(s.code)}">Resume</button>
      </div>`;
    }).join('');
    list.querySelectorAll('[data-resume]').forEach(b => b.addEventListener('click', () => resumeSave(b.dataset.resume)));
  }
  async function refreshSaves() {
    try {
      const res = await fetch('/saves', { cache: 'no-store' });
      if (!res.ok) throw new Error('bad status');
      const data = await res.json();
      savesCache = Array.isArray(data.saves) ? data.saves : [];
    } catch (e) {
      savesCache = [];
    }
    renderSaves();
  }
  function resumeSave(code) {
    const clean = String(code || '').toUpperCase();
    if (!clean) return;
    const name = ($('name-input').value.trim() || localStorage.getItem('ib_name') || '').slice(0, 18);
    const sameRoom = (localStorage.getItem('ib_room') || '').toUpperCase() === clean;
    const token = sameRoom ? (localStorage.getItem('ib_token') || App.token || null) : null;
    if (!token && !name) {
      UI.error('Enter the same display name you played with, then press Resume.');
      $('name-input').focus();
      return;
    }
    if (name) {
      localStorage.setItem('ib_name', name);
      $('name-input').value = name;
    }
    App.token = token;
    if (!token) localStorage.removeItem('ib_token');
    Net.connect({ name: name || 'Player', roomCode: clean, resume: true, token });
  }

  /* ---------- auto rejoin (refresh support) ---------- */
  const savedName = localStorage.getItem('ib_name');
  const savedRoom = new URLSearchParams(location.search).get('room') || localStorage.getItem('ib_room');
  if (savedName) $('name-input').value = savedName;
  if (savedRoom) $('code-input').value = savedRoom;

  function autoJoin() {
    if (!window.BD) { setTimeout(autoJoin, 150); return; }
    if (App.token && savedRoom) {
      Net.connect({ name: savedName || 'Player', roomCode: savedRoom.toUpperCase(), token: App.token, resume: true });
    } else if (savedRoom && location.search.includes('room=')) {
      $('code-input').value = savedRoom;
      $('name-input').focus();
    }
  }
  refreshSaves();
  autoJoin();
})();
