/*
 * Spielsteuerung: Geben, Reizen, Whist, Talon, Stichspiel, Abrechnung.
 * Die Engine wartet nach jedem Schritt auf eine Aktion (awaiting) – entweder
 * vom Menschen (UI) oder vom Treiber für Computergegner.
 */
(function (global) {
  'use strict';

  const Core = global.PreferansCore;
  const Bidding = global.PreferansBidding;
  const Scoring = global.PreferansScoring;
  const AI = global.PreferansAI;

  function nextSeat(i) {
    return (i + 1) % 3;
  }

  class Game {
    constructor(opts) {
      opts = opts || {};
      this.players = [
        { name: 'S\u00fcd', human: true },
        { name: 'West', human: false },
        { name: 'Ost', human: false },
      ];
      this.poolTarget = opts.poolTarget || 10;
      this.scores = [Scoring.emptyScore(), Scoring.emptyScore(), Scoring.emptyScore()];
      this.log = [];
      this.handNo = 0;
      this.dealer = 2; /* erste Hand: Sitz 0 (Süd) gibt */
      this.finished = false;
      this.phase = 'idle';
      this.awaiting = null;
      this._resetHandState();
    }

    _resetHandState() {
      this.hands = [[], [], []];
      this.talon = [];
      this.takenTalonIds = [];
      this.trick = [];
      this.history = [];
      this.lastTrick = null;
      this.playedIds = [];
      this.tricksWon = [0, 0, 0];
      this.contract = null;
      this.declarer = null;
      this.whister = null;
      this.ownDiscards = null;
      this.talonRevealed = false;
      this.currentBid = null;
      this.lastBidder = null;
      this.passed = [false, false, false];
      this.consecutivePasses = 0;
      this.bidMade = false;
      this.whistDecided = {};
      this.leader = null;
      this.handResult = null;
      this.final = null;
    }

    addLog(text) {
      this.log.unshift({ handNo: this.handNo, text });
      if (this.log.length > 300) this.log.pop();
    }

    start() {
      this.newHand();
    }

    newHand() {
      this.handNo++;
      this.dealer = nextSeat(this.dealer);
      const deck = Core.shuffle(Core.makeDeck());
      this._resetHandState();
      this.hands = [
        Core.sortHand(deck.slice(0, 10)),
        Core.sortHand(deck.slice(10, 20)),
        Core.sortHand(deck.slice(20, 30)),
      ];
      this.talon = deck.slice(30);
      this.phase = 'trading';
      this.turn = nextSeat(this.dealer);
      this.addLog('Runde ' + this.handNo + ' \u2013 Geber: ' + this.players[this.dealer].name);
      this.awaiting = { type: 'bid', player: this.turn };
    }

    act(action) {
      if (!this.awaiting) throw new Error('Keine Aktion erwartet (Phase: ' + this.phase + ')');
      const type = this.awaiting.type;
      if (type === 'bid') this.doBid(action);
      else if (type === 'whist') this.doWhist(action);
      else if (type === 'discard') this.doDiscard(action);
      else if (type === 'card') this.doCard(action);
      else if (type === 'continue') this.doContinue();
      else throw new Error('Unbekannter Aktionstyp: ' + type);
    }

    /* ---------- Reizen ---------- */

    doBid(action) {
      const p = this.awaiting.player;
      if (action === 'pass') {
        this.passed[p] = true;
        this.consecutivePasses++;
        this.addLog(this.players[p].name + ' passt');
      } else {
        const { bids, misereAllowed } = Bidding.legalBids(this.currentBid);
        const ok = Bidding.isMisere(action)
          ? misereAllowed
          : bids.some(
              (b) =>
                b.kind === 'tricks' &&
                b.level === action.level &&
                b.denom === action.denom
            );
        if (!ok) throw new Error('Unzulässiges Gebot');
        this.currentBid = action;
        this.lastBidder = p;
        this.bidMade = true;
        this.consecutivePasses = 0;
        this.addLog(this.players[p].name + ' sagt ' + Bidding.bidLabel(action));
      }
      this.advanceTrading();
    }

    advanceTrading() {
      if (!this.bidMade && this.passed.every((x) => x)) {
        this.addLog('Alle passen \u2013 neu geben');
        this.newHand();
        return;
      }
      const othersPassed = this.passed.filter((x, i) => i !== this.lastBidder && x).length;
      if (this.bidMade && othersPassed >= 2) {
        this.finishTrading();
        return;
      }
      let t = nextSeat(this.awaiting.player);
      while (this.passed[t]) t = nextSeat(t);
      this.turn = t;
      this.awaiting = { type: 'bid', player: t };
    }

    finishTrading() {
      this.declarer = this.lastBidder;
      this.contract = this.currentBid;
      if (Bidding.isMisere(this.contract)) {
        this.addLog(this.players[this.declarer].name + ' spielt Mis\u00e8re');
        this.whister = null;
        this.phase = 'play';
        this.leader = nextSeat(this.declarer);
        this.awaiting = { type: 'card', player: this.leader };
        return;
      }
      this.addLog(this.players[this.declarer].name + ' spielt ' + Bidding.bidLabel(this.contract));
      this.phase = 'whist';
      this.whistDecided = {};
      const first = nextSeat(this.declarer);
      this.awaiting = { type: 'whist', player: first };
    }

    /* ---------- Whist ---------- */

    doWhist(action) {
      const p = this.awaiting.player;
      if (action !== 'whist' && action !== 'pass') throw new Error('Ung\u00fcltige Whist-Aktion');
      this.whistDecided[p] = action;
      if (action === 'whist') {
        this.whister = p;
        this.addLog(this.players[p].name + ' whistet');
        this.startTalonPhase();
        return;
      }
      this.addLog(this.players[p].name + ' passt (kein Whist)');
      const other = 3 - this.declarer - p;
      if (this.whistDecided[other] === undefined) {
        this.awaiting = { type: 'whist', player: other };
        return;
      }
      this.addLog('Niemand whistet \u2013 Spiel auf die gr\u00fcne');
      this.startTalonPhase();
    }

    /* ---------- Talon ---------- */

    startTalonPhase() {
      const d = this.declarer;
      this.hands[d] = Core.sortHand(this.hands[d].concat(this.talon));
      this.takenTalonIds = this.talon.map((c) => c.id);
      this.talon = [];
      if (!this.whister) {
        this.talonRevealed = true;
        const labels = this.takenTalonIds.map((id) => Core.cardLabel({ suit: id[0], rank: id.slice(1) }));
        this.addLog('Talon offen: ' + labels.join(', '));
      }
      if (this.players[d].human) {
        this.phase = 'discard';
        this.awaiting = { type: 'discard', player: d };
      } else {
        this.applyDiscard(d, AI.chooseDiscard(this.hands[d], this.contract));
      }
    }

    doDiscard(cardIds) {
      const p = this.awaiting.player;
      if (!Array.isArray(cardIds) || cardIds.length !== 2) {
        throw new Error('Genau zwei Karten ablegen');
      }
      this.applyDiscard(p, cardIds);
    }

    applyDiscard(p, cardIds) {
      const hand = this.hands[p];
      const removed = [];
      for (const id of cardIds) {
        const i = hand.findIndex((c) => c.id === id);
        if (i < 0) throw new Error('Karte nicht auf der Hand: ' + id);
        removed.push(hand.splice(i, 1)[0]);
      }
      if (hand.length !== Core.TRICKS_PER_HAND) {
        throw new Error('Handgr\u00f6\u00dfe nach Ablegen falsch');
      }
      this.ownDiscards = removed.map((c) => c.id);
      this.discardedCards = removed;
      this.phase = 'play';
      this.leader = p;
      this.addLog(this.players[p].name + ' legt zwei Karten ab');
      this.awaiting = { type: 'card', player: p };
    }

    /* ---------- Stichspiel ---------- */

    doCard(cardId) {
      const p = this.awaiting.player;
      const hand = this.hands[p];
      const i = hand.findIndex((c) => c.id === cardId);
      if (i < 0) throw new Error('Karte nicht auf der Hand: ' + cardId);
      const led = this.trick.length ? this.trick[0].card.suit : null;
      const trump = Bidding.trumpOf(this.contract);
      const legal = Core.legalCards(hand, led, trump);
      if (!legal.some((c) => c.id === cardId)) {
        throw new Error('Karte ist nicht zul\u00e4ssig: ' + cardId);
      }
      const card = hand.splice(i, 1)[0];
      this.trick.push({ player: p, card });
      this.playedIds.push(card.id);

      if (this.trick.length < 3) {
        this.awaiting = { type: 'card', player: nextSeat(p) };
        return;
      }

      const winner = Core.trickWinner(this.trick, trump);
      this.tricksWon[winner]++;
      this.history.push({ led: this.trick[0].card.suit, plays: this.trick.slice(), winner });
      this.lastTrick = { plays: this.trick.slice(), winner };
      this.addLog(
        'Stich an ' + this.players[winner].name +
        '  (' + this.trick.map((x) => Core.cardLabel(x.card)).join(' ') + ')'
      );
      this.trick = [];

      if (this.playedIds.length === 3 * Core.TRICKS_PER_HAND) {
        this.endHand();
        return;
      }
      this.leader = winner;
      this.awaiting = { type: 'card', player: winner };
    }

    /* Kontext für die KI-Auswahl eines Spielers. */
    aiContext(p) {
      return {
        hand: this.hands[p],
        trick: this.trick,
        playedIds: this.playedIds,
        ownDiscards: p === this.declarer ? this.ownDiscards : null,
        contract: this.contract,
        declarer: this.declarer,
        me: p,
        history: this.history,
      };
    }

    /* ---------- Abrechnung ---------- */

    endHand() {
      this.handResult = {
        contract: this.contract,
        declarer: this.declarer,
        whister: this.whister,
        tricks: this.tricksWon.slice(),
        events: [],
      };
      const events = Scoring.scoreHand({
        contract: this.contract,
        declarer: this.declarer,
        whister: this.whister,
        tricks: this.tricksWon,
        scores: this.scores,
      });
      this.handResult.events = events;
      for (const ev of events) this.addLog(ev.text);

      if (this.scores.every((s) => s.pool >= this.poolTarget)) {
        this.phase = 'gameEnd';
        this.finished = true;
        this.final = Scoring.finalResults(this.scores);
      } else {
        this.phase = 'handEnd';
      }
      this.awaiting = { type: 'continue', player: 0 };
    }

    doContinue() {
      if (this.phase === 'gameEnd') {
        this.awaiting = { type: 'newGame', player: 0 };
        return;
      }
      this.newHand();
    }
  }

  global.PreferansGame = { Game, nextSeat };
})(typeof window !== 'undefined' ? window : globalThis);
