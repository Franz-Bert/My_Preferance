/*
 * Simulation: lässt drei Computergegner komplette Partien spielen.
 * Nutzung: node scripts/sim.js [Anzahl Partien]
 */
'use strict';

require('../js/core.js');
require('../js/bidding.js');
require('../js/scoring.js');
require('../js/ai.js');
require('../js/game.js');

const Core = globalThis.PreferansCore;
const Bidding = globalThis.PreferansBidding;
const AI = globalThis.PreferansAI;
const Game = globalThis.PreferansGame.Game;

function aiAction(game) {
  const a = game.awaiting;
  const p = a.player;
  switch (a.type) {
    case 'bid':
      return AI.chooseBid(game.hands[p], game.currentBid) || 'pass';
    case 'whist':
      return AI.chooseWhist(game.hands[p], game.contract);
    case 'discard':
      return AI.chooseDiscard(game.hands[p], game.contract);
    case 'card':
      return AI.chooseCard(game.aiContext(p));
    case 'continue':
      return 'continue';
    default:
      throw new Error('Unerwartete Aktion: ' + a.type);
  }
}

function playGame(poolTarget) {
  const game = new Game({ poolTarget });
  game.start();
  let guard = 0;
  while (!game.finished) {
    if (guard++ > 200000) throw new Error('Endlosschleife vermutet, Phase: ' + game.phase);
    game.act(aiAction(game));
  }
  return game;
}

const n = parseInt(process.argv[2] || '100', 10);
const stats = {
  games: 0,
  hands: 0,
  contracts: {},
  misere: 0,
  desna: 0,
  fulfilled: 0,
  misereMade: 0,
};

const origEndHand = Game.prototype.endHand;
Game.prototype.endHand = function () {
  origEndHand.call(this);
  stats.hands++;
  const c = this.contract;
  const key = c.kind === 'misere' ? 'Mis\u00e8re' : Bidding.bidLabel(c);
  stats.contracts[key] = (stats.contracts[key] || 0) + 1;
  if (c.kind === 'misere') {
    stats.misere++;
    if (this.tricksWon[this.declarer] === 0) stats.misereMade++;
  } else if (this.tricksWon[this.declarer] >= c.level) {
    stats.fulfilled++;
  }
  if (this.whister == null && c.kind !== 'misere') stats.desna++;
};

for (let i = 0; i < n; i++) {
  playGame(10);
  stats.games++;
}

console.log('Partien:', stats.games, ' H\u00e4nde:', stats.hands);
console.log('Erf\u00fcllte Vertr\u00e4ge:', stats.fulfilled, '/', stats.hands - stats.misere);
console.log('Misère gespielt/geschafft:', stats.misere, '/', stats.misereMade);
console.log('Auf die gr\u00fcne:', stats.desna);
console.log('Vertr\u00e4ge:', Object.entries(stats.contracts).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + '=' + v).join(' '));
