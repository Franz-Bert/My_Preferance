/*
 * Darstellung und Eingabe: rendert den Spielzustand in das DOM und
 * erzeugt die Aktionsknöpfe passend zu game.awaiting.
 */
(function (global) {
  'use strict';

  const Core = global.PreferansCore;
  const Bidding = global.PreferansBidding;

  const AI_DELAY_DEFAULT = 700;

  function cardEl(card, opts) {
    opts = opts || {};
    const el = document.createElement('div');
    const red = Core.isRed(card);
    el.className = 'card ' + (red ? 'red' : 'black');
    const corner = document.createElement('div');
    corner.className = 'corner';
    corner.textContent = card.rank === '10' ? '10' : card.rank;
    const sym = document.createElement('span');
    sym.className = 'suit-sym';
    sym.textContent = Core.SUIT_SYMBOLS[card.suit];
    corner.appendChild(sym);
    const pip = document.createElement('div');
    pip.className = 'pip';
    pip.textContent = Core.SUIT_SYMBOLS[card.suit];
    el.appendChild(corner);
    el.appendChild(pip);
    if (opts.title) el.title = opts.title;
    return el;
  }

  function el(id) {
    return document.getElementById(id);
  }

  /* ---------- Render ---------- */

  function render(game) {
    el('hand-no').textContent = 'Runde ' + game.handNo;
    el('contract-info').textContent = game.contract
      ? 'Vertrag: ' + Bidding.bidLongLabel(game.contract)
      : game.phase === 'trading' ? 'Reizen' : '';

    for (let seat = 0; seat < 3; seat++) {
      renderSeat(game, seat);
    }
    renderTrick(game);
    renderTalon(game);
    renderScores(game);
    renderLog(game);
    renderNote(game);
  }

  function renderSeat(game, seat) {
    const player = game.players[seat];
    el('label-' + seat).textContent =
      player.name + (seat === 0 ? ' (Sie)' : '') + (seat === game.dealer ? ' · Geber' : '');

    const handEl = el('hand-' + seat);
    handEl.textContent = '';

    if (seat === 0 && !['handEnd', 'gameEnd', 'idle'].includes(game.phase)) {
      const legalIds = currentLegalIds(game);
      for (const card of game.hands[0]) {
        const c = cardEl(card);
        const isLegal = legalIds.has(card.id);
        if (game.awaiting && game.awaiting.player === 0 &&
            ['card', 'discard'].includes(game.awaiting.type) && isLegal) {
          c.classList.add('legal');
          c.dataset.cardId = card.id;
        } else {
          c.classList.add('disabled');
        }
        if (selectedDiscard.has(card.id)) c.classList.add('selected');
        handEl.appendChild(c);
      }
    } else {
      const n = game.hands[seat].length;
      if (['handEnd', 'gameEnd'].includes(game.phase)) {
        for (const card of game.hands[seat]) handEl.appendChild(cardEl(card));
      } else {
        for (let i = 0; i < n; i++) {
          const back = document.createElement('div');
          back.className = 'card-back';
          handEl.appendChild(back);
        }
      }
    }

    el('seat-' + seat).classList.toggle(
      'active',
      !!game.awaiting && game.awaiting.player === seat && !['handEnd', 'gameEnd'].includes(game.phase)
    );

    const meta = [];
    if (game.declarer === seat) meta.push('Alleinspieler');
    if (game.whister === seat) meta.push('Whist');
    if (game.phase === 'play' || game.phase === 'handEnd' || game.phase === 'gameEnd') {
      meta.push(game.tricksWon[seat] + ' Stiche');
    }
    el('meta-' + seat).textContent = meta.join(' · ');
  }

  function renderTrick(game) {
    const area = el('trick-area');
    for (const seat of [0, 1, 2]) {
      const slot = el('trick-' + seat);
      slot.textContent = '';
      const entry = (game.trick || []).find((p) => p.player === seat);
      if (entry) slot.appendChild(cardEl(entry.card));
    }
  }

  function renderTalon(game) {
    const slot = el('trick-talon');
    slot.textContent = '';
    if (game.phase === 'trading' || game.phase === 'whist') {
      for (let i = 0; i < 2; i++) {
        const back = document.createElement('div');
        back.className = 'card-back';
        slot.appendChild(back);
      }
      return;
    }
    if (game.talonRevealed && game.takenTalonIds && game.takenTalonIds.length === 2) {
      for (const id of game.takenTalonIds) {
        slot.appendChild(cardEl({ suit: id[0], rank: id.slice(1), id }));
      }
    }
  }

  function renderScores(game) {
    const tbody = el('score-table').querySelector('tbody');
    tbody.textContent = '';
    const final = game.final;
    game.players.forEach((p, i) => {
      const s = game.scores[i];
      let whists = 0;
      for (const k in s.whists) whists += s.whists[k];
      const tr = document.createElement('tr');
      const net = final ? ' → ' + final[i].net : '';
      tr.innerHTML =
        '<td>' + p.name + '</td><td>' + s.pool + '</td><td>' + s.hill +
        '</td><td>' + whists + net + '</td>';
      tbody.appendChild(tr);
    });
  }

  function renderLog(game) {
    const ul = el('log');
    ul.textContent = '';
    for (const entry of game.log.slice(0, 60)) {
      const li = document.createElement('li');
      li.textContent = entry.text;
      ul.appendChild(li);
    }
  }

  function renderNote(game) {
    let note = '';
    if (game.awaiting) {
      const p = game.awaiting.player;
      const name = game.players[p] ? game.players[p].name : '';
      switch (game.awaiting.type) {
        case 'bid': note = name + ' reizt …'; break;
        case 'whist': note = name + ' entscheidet über Whist …'; break;
        case 'discard': note = p === 0 ? 'Zwei Karten ablegen' : name + ' legt ab …'; break;
        case 'card': note = p === 0 ? 'Sie sind am Zug' : name + ' spielt …'; break;
        default: note = '';
      }
    }
    el('table-note').textContent = note;
  }

  function currentLegalIds(game) {
    if (!game.awaiting || game.awaiting.player !== 0) return new Set();
    if (game.awaiting.type === 'discard') return new Set(game.hands[0].map((c) => c.id));
    if (game.awaiting.type !== 'card') return new Set();
    const led = game.trick.length ? game.trick[0].card.suit : null;
    const trump = Bidding.trumpOf(game.contract);
    return new Set(Core.legalCards(game.hands[0], led, trump).map((c) => c.id));
  }

  /* ---------- Aktionen ---------- */

  function clearActions() {
    el('action-area').textContent = '';
  }

  function button(label, onClick, cls) {
    const b = document.createElement('button');
    b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener('click', onClick);
    return b;
  }

  /*
   * Baut die Knöpfe für die erwartete Aktion. onAction(action) wird mit der
   * Spielaktion aufgerufen (Gebot, 'pass', 'whist', Karten-ID, …).
   */
  function renderActions(game, onAction) {
    clearActions();
    const area = el('action-area');
    if (!game.awaiting || game.awaiting.player !== 0) return;

    switch (game.awaiting.type) {
      case 'bid': {
        area.appendChild(button('Passen', () => onAction('pass'), 'secondary'));
        const { bids, misereAllowed } = Bidding.legalBids(game.currentBid);
        if (misereAllowed) {
          area.appendChild(button('Misère', () => onAction({ kind: 'misere' }), 'bid-btn'));
        }
        for (const bid of bids.slice(0, 25)) {
          area.appendChild(
            button(Bidding.bidLabel(bid), () => onAction(bid), 'bid-btn')
          );
        }
        break;
      }
      case 'whist': {
        area.appendChild(button('Whist', () => onAction('whist')));
        area.appendChild(button('Passen', () => onAction('pass'), 'secondary'));
        break;
      }
      case 'discard': {
        const info = document.createElement('span');
        info.textContent = selectedDiscard.size + '/2 gewählt';
        info.style.alignSelf = 'center';
        area.appendChild(info);
        area.appendChild(button('Ablegen', () => {
          if (selectedDiscard.size === 2) onAction(Array.from(selectedDiscard));
        }, selectedDiscard.size === 2 ? '' : 'secondary'));
        break;
      }
      case 'card': break; /* Klick auf Handkarten */
      case 'continue':
        area.appendChild(button('Weiter', () => onAction('continue')));
        break;
      case 'newGame':
        area.appendChild(button('Neues Spiel', () => onAction('newGame')));
        break;
      default: break;
    }
  }

  /* ---------- Auswahl fürs Ablegen ---------- */

  const selectedDiscard = new Set();

  function toggleDiscard(cardId, game, onRender) {
    if (selectedDiscard.has(cardId)) {
      selectedDiscard.delete(cardId);
    } else if (selectedDiscard.size < 2) {
      selectedDiscard.add(cardId);
    }
    onRender();
  }

  function resetDiscard() {
    selectedDiscard.clear();
  }

  /* ---------- Dialoge ---------- */

  function showHandResult(game, onContinue) {
    const dlg = el('hand-dialog');
    const title = el('hand-dialog-title');
    const body = el('hand-dialog-body');
    const r = game.handResult;
    if (r) {
      title.textContent =
        Bidding.bidLongLabel(r.contract) + ' – ' +
        (r.contract.kind === 'misere'
          ? (game.tricksWon[r.declarer] === 0 ? 'gespielt!' : 'gescheitert')
          : (game.tricksWon[r.declarer] >= r.contract.level ? 'erfüllt' : 'verfehlt'));
      let html = '<table class="result-table"><tr><th>Spieler</th><th>Stiche</th></tr>';
      game.players.forEach((p, i) => {
        html += '<tr><td>' + p.name + '</td><td>' + game.tricksWon[i] + '</td></tr>';
      });
      html += '</table>';
      for (const ev of r.events) html += '<p>' + ev.text + '</p>';
      body.innerHTML = html;
    }
    const ok = el('hand-dialog-ok');
    const handler = () => {
      ok.removeEventListener('click', handler);
      dlg.close();
      onContinue();
    };
    ok.addEventListener('click', handler);
    dlg.showModal();
  }

  function showGameEnd(game, onNewGame) {
    const dlg = el('game-dialog');
    const body = el('game-dialog-body');
    const winner = game.final.reduce(
      (best, f, i) => (f.net > game.final[best].net ? i : best), 0
    );
    let html = '<p>Gewinner: <strong>' + game.players[winner].name + '</strong></p>';
    html += '<table class="result-table"><tr><th>Spieler</th><th>Whists</th><th>Berg</th><th>Punkte</th></tr>';
    game.players.forEach((p, i) => {
      const s = game.scores[i];
      let whists = 0;
      for (const k in s.whists) whists += s.whists[k];
      html += '<tr><td>' + p.name + '</td><td>' + whists + '</td><td>' + s.hill +
        '</td><td>' + game.final[i].net + '</td></tr>';
    });
    html += '</table>';
    body.innerHTML = html;
    const ok = el('game-dialog-ok');
    const handler = () => {
      ok.removeEventListener('click', handler);
      dlg.close();
      onNewGame();
    };
    ok.addEventListener('click', handler);
    dlg.showModal();
  }

  function showHelp() {
    el('help-dialog').showModal();
  }

  global.PreferansUI = {
    AI_DELAY_DEFAULT,
    render,
    renderActions,
    cardEl,
    toggleDiscard,
    resetDiscard,
    selectedDiscard,
    showHandResult,
    showGameEnd,
    showHelp,
    clearActions,
  };
})(typeof window !== 'undefined' ? window : globalThis);
