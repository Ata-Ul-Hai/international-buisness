/* anim.js — 60fps animation pipeline driven by server events.
 * Pawns hop tile-by-tile, dice tumble, cards flip, cash deltas float.
 * Locks turn controls on the client until animations finish so players wait cleanly. */
(function () {
  'use strict';
  const HOP_MS = 240;
  let queue = Promise.resolve();
  let animatingPawns = new Set();
  const pendingPawns = new Map();
  let activeBatches = 0;

  function isPawnAnimating(seat) {
    return animatingPawns.has(seat) || (pendingPawns.get(seat) || 0) > 0;
  }

  function isBusy() {
    return activeBatches > 0;
  }

  function play(events, state) {
    const touched = new Set();
    for (const ev of events || []) {
      if ((ev.type === 'move' || ev.type === 'jail') && ev.player !== undefined && ev.player !== null) {
        touched.add(ev.player);
      }
    }
    touched.forEach(seat => pendingPawns.set(seat, (pendingPawns.get(seat) || 0) + 1));
    activeBatches++;

    queue = queue.then(async () => {
      try {
        await run(events, state);
      } finally {
        touched.forEach(seat => {
          const left = (pendingPawns.get(seat) || 0) - 1;
          if (left > 0) pendingPawns.set(seat, left);
          else pendingPawns.delete(seat);
        });
        activeBatches = Math.max(0, activeBatches - 1);
        const latest = (window.App && window.App.state) || state;
        Board.render(latest);
        if (window.UI && latest && latest.phase === 'playing') UI.renderActions(latest);
      }
    }).catch(e => console.error('anim', e));
    return queue;
  }

  async function run(events, state) {
    for (const ev of events || []) {
      switch (ev.type) {
        case 'dice': await Anim.dice(ev); break;
        case 'move': await Anim.move(ev, state); break;
        case 'card': await Anim.card(ev); break;
        case 'cash': Anim.cash(ev); break;
        case 'build': Anim.build(ev); break;
        case 'sell': Anim.build(ev); break;
        case 'jail': Anim.jail(ev, state); break;
        case 'jailEscape': SFX.gain(); UI.toast(`${UI.nameOf(state, ev.player)} is free from jail`); break;
        case 'turn': Anim.turn(ev, state); break;
        case 'auction': if (ev.phase === 'bid' || ev.phase === 'sold') SFX.auction(); break;
        case 'tradeOffer': case 'deed': SFX.trade(); break;
        case 'over': Anim.over(ev, state); break;
        case 'start': SFX.turn(); break;
        default: break;
      }
      Board.render(state);
    }
  }

  const Anim = window.Anim = {
    play,
    animatingPawns,
    isPawnAnimating,
    isBusy,

    async dice(ev) {
      SFX.dice();
      const d1 = document.getElementById('die-1'), d2 = document.getElementById('die-2');
      d1.classList.add('tumble'); d2.classList.add('tumble');
      const start = performance.now();
      while (performance.now() - start < 620) {
        Board.setDie(d1, 1 + Math.floor(Math.random() * 6));
        Board.setDie(d2, 1 + Math.floor(Math.random() * 6));
        await new Promise(r => setTimeout(r, 90));
      }
      d1.classList.remove('tumble'); d2.classList.remove('tumble');
      Board.setDie(d1, ev.d1); Board.setDie(d2, ev.d2);
      await new Promise(r => setTimeout(r, 260));
    },

    async move(ev, state) {
      const pawn = Board.pawnEls[ev.player];
      if (!pawn || !ev.path || ev.path.length < 2) return;
      animatingPawns.add(ev.player);
      const slot = Board.slotOf(state, ev.player);
      try {
        if (ev.jump) {
          const to = Board.tilePos(ev.path[ev.path.length - 1], slot);
          Board.movePawnTo(ev.player, to, 480);
          SFX.step();
          await new Promise(r => setTimeout(r, 500));
        } else {
          for (const step of ev.path.slice(1)) {
            const to = Board.tilePos(step, slot);
            Board.hopPawnTo(ev.player, to);
            SFX.step();
            await new Promise(r => setTimeout(r, HOP_MS));
          }
        }
      } finally { animatingPawns.delete(ev.player); }
    },

    async card(ev) {
      SFX.card();
      await UI.showCard(ev);
    },

    cash(ev) {
      if (!ev.delta) return;
      const pos = Board.pawnPosPercent(ev.player);
      const sign = ev.delta >= 0 ? '+' : '−';
      UI.floater(`${sign}$${Math.abs(ev.delta).toLocaleString('en-IN')}`, ev.delta >= 0 ? 'plus' : 'minus', pos);
      if (ev.delta >= 0) SFX.gain(); else SFX.loss();
      UI.flashCash(ev.player, ev.delta);
    },

    build(ev) {
      SFX.build();
      const t = window.BD && window.BD.tiles[ev.tile];
      const pos = Board.pawnPosPercent((window.App && window.App.state && window.App.state.turn) || 0);
      const label = ev.what === 'hotel' ? `HOTEL · ${t ? t.name : ''}` : `HOUSE +${ev.count || ''}`;
      UI.floater(label.trim(), 'plus', pos);
    },

    jail(ev, state) {
      SFX.jail();
      UI.toast(`${UI.nameOf(state, ev.player)} went to jail${ev.reason ? ' (' + ev.reason + ')' : ''}`);
    },

    turn(ev, state) {
      SFX.turn();
      const p = state.seats[ev.player];
      if (!p) return;
      const banner = document.getElementById('turn-banner');
      if (banner) banner.textContent = ev.extra ? `${p.name} rolls again!` : `${p.name}'s turn`;
      const bmsg = document.getElementById('board-msg');
      if (bmsg && (!state.turnPhase || state.turnPhase === 'preRoll')) bmsg.textContent = '';
    },

    over(ev, state) {
      SFX.win();
      UI.showGameOver(state, ev.winner);
    },
  };
})();
