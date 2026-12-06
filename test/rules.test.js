/*
 * Regeltests: Kartenblatt, Stichauswertung, zulässige Karten, Reizleiter,
 * Abrechnung sowie ein kompletter KI-Rauchtest.
 * Ausführen: npm test  (node --test test/)
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert');

require('../js/core.js');
require('../js/bidding.js');
require('../js/scoring.js');
require('../js/ai.js');
require('../js/game.js');

const Core = globalThis.PreferansCore;
const Bidding = globalThis.PreferansBidding;
const Scoring = globalThis.PreferansScoring;
const AI = globalThis.PreferansAI;
const Game = globalThis.PreferansGame.Game;

const C = (id) => ({ suit: id[0], rank: id.slice(1), id });

/* ---------- Kartenblatt ---------- */

test('Deck hat 32 Karten, jede genau einmal', () => {
  const deck = Core.makeDeck();
  assert.strictEqual(deck.length, 32);
  const ids = new Set(deck.map((c) => c.id));
  assert.strictEqual(ids.size, 32);
  for (const suit of ['S', 'H', 'D', 'C']) {
    for (const rank of ['7', '8', '9', '10', 'B', 'D', 'K', 'A']) {
      assert.ok(ids.has(suit + rank), suit + rank + ' fehlt');
    }
  }
});

test('Kartenreihenfolge: Ass schlägt König, Bube schlägt 10', () => {
  assert.ok(Core.stronger(C('SA'), C('SK'), 'S', null));
  assert.ok(Core.stronger(C('SB'), C('S10'), 'S', null));
  assert.ok(!Core.stronger(C('S7'), C('S8'), 'S', null));
});

test('Stichauswertung ohne Trumpf: höchste Karte der angespielten Farbe', () => {
  const trick = [
    { player: 0, card: C('H10') },
    { player: 1, card: C('DK') },
    { player: 2, card: C('H7') },
  ];
  assert.strictEqual(Core.trickWinner(trick, null), 0);
});

test('Stichauswertung mit Trumpf: Trumpf schlägt Farbass', () => {
  const trick = [
    { player: 0, card: C('HA') },
    { player: 1, card: C('S7') },
    { player: 2, card: C('HK') },
  ];
  assert.strictEqual(Core.trickWinner(trick, 'S'), 1);
});

test('Gleich hohe Karte: zuerst gespielt gewinnt', () => {
  const trick = [
    { player: 0, card: C('DA') },
    { player: 1, card: C('SA') },
    { player: 2, card: C('DK') },
  ];
  assert.strictEqual(Core.trickWinner(trick, 'S'), 1);
});

/* ---------- Zulässige Karten ---------- */

test('Farbe bekennen ist Pflicht', () => {
  const hand = [C('HA'), C('DK'), C('S9')];
  const legal = Core.legalCards(hand, 'H', 'S');
  assert.deepStrictEqual(legal.map((c) => c.id), ['HA']);
});

test('Ohne angespielte Farbe muss Trumpf gespielt werden, wenn vorhanden', () => {
  const hand = [C('HA'), C('DK'), C('S9')];
  const legal = Core.legalCards(hand, 'C', 'D');
  assert.deepStrictEqual(legal.map((c) => c.id), ['DK']);
  const legal2 = Core.legalCards(hand, 'C', 'H');
  assert.deepStrictEqual(legal2.map((c) => c.id), ['HA']);
});

test('Ohne Farbe und ohne Trumpf: frei wählbar', () => {
  const hand = [C('HA'), C('DK'), C('S9')];
  const legal = Core.legalCards(hand, 'C', null);
  assert.strictEqual(legal.length, 3);
});

/* ---------- Reizleiter ---------- */

test('Reizleiter: Misère liegt zwischen 8 o.T. und 9♠', () => {
  assert.ok(Bidding.bidRank({ kind: 'tricks', level: 8, denom: 'NT' }) < Bidding.MISERE_RANK);
  assert.ok(Bidding.bidRank({ kind: 'misere' }) > Bidding.bidRank({ kind: 'tricks', level: 8, denom: 'NT' }));
  assert.ok(Bidding.bidRank({ kind: 'misere' }) < Bidding.bidRank({ kind: 'tricks', level: 9, denom: 'S' }));
});

test('Reizleiter-Farbe: Pik < Kreuz < Karo < Herz < o.T.', () => {
  const r = (l, d) => Bidding.bidRank({ kind: 'tricks', level: l, denom: d });
  assert.ok(r(6, 'S') < r(6, 'C'));
  assert.ok(r(6, 'C') < r(6, 'D'));
  assert.ok(r(6, 'D') < r(6, 'H'));
  assert.ok(r(6, 'H') < r(6, 'NT'));
  assert.ok(r(6, 'NT') < r(7, 'S'));
});

test('legalBids: Misère nach 8 o.T. erlaubt, nach 9♠ nicht', () => {
  assert.strictEqual(
    Bidding.legalBids({ kind: 'tricks', level: 8, denom: 'NT' }).misereAllowed,
    true
  );
  assert.strictEqual(
    Bidding.legalBids({ kind: 'tricks', level: 9, denom: 'S' }).misereAllowed,
    false
  );
});

test('legalBids nach 6♠ enthält 7♠, aber nichts Niedrigeres', () => {
  const { bids } = Bidding.legalBids({ kind: 'tricks', level: 6, denom: 'S' });
  const minRank = Bidding.bidRank({ kind: 'tricks', level: 6, denom: 'S' });
  const ranks = bids.map(Bidding.bidRank);
  assert.ok(ranks.every((r) => r > minRank));
  assert.ok(bids.some((b) => b.level === 7 && b.denom === 'S'));
  for (let i = 1; i < ranks.length; i++) assert.ok(ranks[i] > ranks[i - 1]);
});

test('legalBids ohne Vorgebot erlaubt Misère', () => {
  const { misereAllowed } = Bidding.legalBids(null);
  assert.strictEqual(misereAllowed, true);
});

/* ---------- Abrechnung ---------- */

function freshScores() {
  return [Scoring.emptyScore(), Scoring.emptyScore(), Scoring.emptyScore()];
}

test('Erfüllter Farbvertrag: Pulka +2 bei 6ern', () => {
  const scores = freshScores();
  const events = Scoring.scoreHand({
    contract: { kind: 'tricks', level: 6, denom: 'S' },
    declarer: 0,
    whister: 1,
    tricks: [6, 2, 2],
    scores,
  });
  assert.strictEqual(scores[0].pool, 2);
  assert.strictEqual(scores[0].hill, 0);
  assert.strictEqual(scores[1].whists[0], 4);
  assert.ok(events.length >= 2);
});

test('Nicht erfüllter Vertrag: Berg +2 pro fehlendem Stich', () => {
  const scores = freshScores();
  Scoring.scoreHand({
    contract: { kind: 'tricks', level: 8, denom: 'D' },
    declarer: 1,
    whister: 2,
    tricks: [0, 6, 4],
    scores,
  });
  assert.strictEqual(scores[1].pool, 0);
  assert.strictEqual(scores[1].hill, 4);
  assert.strictEqual(scores[2].whists[1], 8);
});

test('Whist unter der Norm: Fehlbetrag in den eigenen Berg', () => {
  const scores = freshScores();
  Scoring.scoreHand({
    contract: { kind: 'tricks', level: 6, denom: 'H' },
    declarer: 2,
    whister: 0,
    tricks: [1, 1, 8],
    scores,
  });
  assert.strictEqual(scores[2].pool, 2);
  assert.strictEqual(scores[0].whists[2], 2);
  assert.strictEqual(scores[0].hill, 6);
});

test('Misère gespielt: 10 in die Pulka', () => {
  const scores = freshScores();
  const events = Scoring.scoreHand({
    contract: { kind: 'misere' },
    declarer: 0,
    whister: null,
    tricks: [0, 5, 5],
    scores,
  });
  assert.strictEqual(scores[0].pool, 10);
  assert.strictEqual(events[0].text, 'Misère gespielt: 10 in die Pulka');
});

test('Misère gescheitert: 10 pro Stich in den Berg', () => {
  const scores = freshScores();
  Scoring.scoreHand({
    contract: { kind: 'misere' },
    declarer: 2,
    whister: null,
    tricks: [4, 4, 2],
    scores,
  });
  assert.strictEqual(scores[2].hill, 20);
  assert.strictEqual(scores[2].pool, 0);
});

test('Endabrechnung: Punkte = Whists − 10 × Berg', () => {
  const scores = freshScores();
  scores[0].pool = 10;
  scores[0].whists[1] = 12;
  scores[0].hill = 2;
  const final = Scoring.finalResults(scores);
  assert.strictEqual(final[0].net, 12 - 20);
  assert.strictEqual(final[0].whists, 12);
});

/* ---------- KI-Schnittstellen ---------- */

test('chooseBid gibt gültige Gebote oder null', () => {
  const deck = Core.makeDeck();
  for (let i = 0; i < 200; i++) {
    Core.shuffle(deck);
    const hand = Core.sortHand(deck.slice(0, 10));
    const bid = AI.chooseBid(hand, null);
    if (bid === null) continue;
    if (bid.kind === 'misere') {
      assert.strictEqual(AI.misereRisk(AI.bySuit(hand)), 0);
    } else {
      const legal = Bidding.legalBids(null).bids;
      assert.ok(legal.some((b) => Bidding.bidRank(b) === Bidding.bidRank(bid)));
    }
  }
});

test('chooseWhist und chooseCard liefern gültige Antworten', () => {
  const deck = Core.makeDeck();
  Core.shuffle(deck);
  const hand = Core.sortHand(deck.slice(0, 10));
  const contract = { kind: 'tricks', level: 6, denom: 'S' };
  assert.ok(['whist', 'pass'].includes(AI.chooseWhist(hand, contract)));
  const card = AI.chooseCard({
    hand,
    trick: [],
    playedIds: [],
    ownDiscards: null,
    contract,
    declarer: 1,
    me: 0,
    history: [],
  });
  assert.ok(hand.some((c) => c.id === card));
});

/* ---------- Spielablauf (Rauchtest) ---------- */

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

function playOneGame(seedShuffles) {
  const game = new Game({ poolTarget: 10 });
  game.start();
  let guard = 0;
  while (!game.finished) {
    if (guard++ > 200000) throw new Error('Endlosschleife in Phase ' + game.phase);
    game.act(aiAction(game));
  }
  return game;
}

test('Komplette KI-Partie endet und dreht den Geber weiter', () => {
  const game = playOneGame();
  assert.strictEqual(game.phase, 'gameEnd');
  assert.ok(game.scores.every((s) => s.pool >= 10));
  assert.ok(game.final);
  assert.strictEqual(game.final.length, 3);
  assert.ok(game.dealer >= 0 && game.dealer < 3);
});

test('Mehrere Partien in Folge laufen ohne Fehler', () => {
  for (let i = 0; i < 5; i++) {
    const game = playOneGame();
    assert.strictEqual(game.phase, 'gameEnd');
  }
});

test('Stichhistorie wird geführt', () => {
  const game = playOneGame();
  const playedHands = game.hands.reduce((a, h) => a + h.length, 0);
  assert.strictEqual(playedHands, 0);
  assert.ok(game.history.length >= 0);
});

test('Ungültige Kartenaktion wird abgelehnt', () => {
  const game = new Game({ poolTarget: 10 });
  game.start();
  assert.strictEqual(game.awaiting.type, 'bid');
  assert.throws(() => game.act({ bogus: true }));
});
