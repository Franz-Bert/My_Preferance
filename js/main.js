/*
 * Spielsteuerung im Browser: menschliche Eingaben sofort, Computergegner
 * mit kleiner Verzögerung, Dialoge für Stich- und Partieende.
 */
(function (global) {
  'use strict';

  const Game = global.PreferansGame.Game;
  const AI = global.PreferansAI;
  const UI = global.PreferansUI;
  const Bidding = global.PreferansBidding;

  const AI_DELAY = UI.AI_DELAY_DEFAULT;

  let game = null;
  let aiTimer = null;

  function el(id) {
    return document.getElementById(id);
  }

  function clearAiTimer() {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
  }

  function onAction(action) {
    if (!game.awaiting || game.awaiting.player !== 0) return;
    if (game.awaiting.type === 'discard') UI.resetDiscard();
    try {
      game.act(action);
    } catch (err) {
      el('table-note').textContent = 'Zug nicht möglich: ' + err.message;
      return;
    }
    update();
  }

  function aiMove() {
    const a = game.awaiting;
    if (!a || game.players[a.player].human) return;
    let action;
    switch (a.type) {
      case 'bid': action = AI.chooseBid(game.hands[a.player], game.currentBid) || 'pass'; break;
      case 'whist': action = AI.chooseWhist(game.hands[a.player], game.contract); break;
      case 'discard': action = AI.chooseDiscard(game.hands[a.player], game.contract); break;
      case 'card': action = AI.chooseCard(game.aiContext(a.player)); break;
      case 'continue': action = 'continue'; break;
      default: return;
    }
    try {
      game.act(action);
    } catch (err) {
      console.error(err);
      return;
    }
    update();
  }

  function update() {
    UI.render(game);
    UI.renderActions(game, onAction);

    if (game.phase === 'gameEnd') {
      clearAiTimer();
      UI.showGameEnd(game, newGame);
      return;
    }
    if (game.phase === 'handEnd' && game.awaiting && game.awaiting.type === 'continue') {
      UI.showHandResult(game, () => {
        game.act('continue');
        update();
      });
      return;
    }
    scheduleAi();
  }

  function scheduleAi() {
    clearAiTimer();
    const a = game.awaiting;
    if (!a || game.players[a.player].human) return;
    if (a.type === 'continue') {
      aiTimer = setTimeout(aiMove, 300);
    } else {
      aiTimer = setTimeout(aiMove, AI_DELAY);
    }
  }

  function newGame() {
    clearAiTimer();
    game = new Game({ poolTarget: 10 });
    game.start();
    update();
  }

  /* ---------- Ereignisse ---------- */

  el('hand-0').addEventListener('click', (ev) => {
    const cardEl = ev.target.closest('.card');
    if (!cardEl || !cardEl.dataset.cardId) return;
    if (!game.awaiting || game.awaiting.player !== 0) return;
    if (game.awaiting.type === 'discard') {
      UI.toggleDiscard(cardEl.dataset.cardId, game, () => {
        UI.render(game);
        UI.renderActions(game, onAction);
      });
    } else if (game.awaiting.type === 'card') {
      onAction(cardEl.dataset.cardId);
    }
  });

  el('help-btn').addEventListener('click', UI.showHelp);
  el('help-dialog-ok').addEventListener('click', () => el('help-dialog').close());

  newGame();
})(typeof window !== 'undefined' ? window : globalThis);
