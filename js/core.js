/*
 * Preferans – Kernelemente: Kartenblatt, Stichauswertung, zulässige Karten.
 * Französisches Blatt mit 32 Karten (7 bis Ass in vier Farben).
 */
(function (global) {
  'use strict';

  const SUITS = ['S', 'H', 'D', 'C'];
  const SUIT_SYMBOLS = { S: '\u2660', H: '\u2665', D: '\u2666', C: '\u2663' };
  const SUIT_NAMES = { S: 'Pik', H: 'Herz', D: 'Karo', C: 'Kreuz' };
  const RED_SUITS = { H: true, D: true };
  const RANKS = ['7', '8', '9', '10', 'B', 'D', 'K', 'A'];
  const RANK_NAMES = { B: 'Bube', D: 'Dame', K: 'K\u00f6nig', A: 'Ass' };
  const TRICKS_PER_HAND = 10;

  function makeDeck() {
    const deck = [];
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        deck.push({ suit, rank, id: suit + rank });
      }
    }
    return deck;
  }

  function shuffle(cards, rng) {
    const rand = rng || Math.random;
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = cards[i];
      cards[i] = cards[j];
      cards[j] = tmp;
    }
    return cards;
  }

  function rankValue(card) {
    return RANKS.indexOf(card.rank);
  }

  function isRed(card) {
    return !!RED_SUITS[card.suit];
  }

  /* Hand sortieren: Farben in Anzeigereihenfolge, innerhalb absteigend. */
  function sortHand(hand) {
    const copy = hand.slice();
    copy.sort((a, b) => {
      const sa = SUITS.indexOf(a.suit);
      const sb = SUITS.indexOf(b.suit);
      if (sa !== sb) return sa - sb;
      return rankValue(b) - rankValue(a);
    });
    return copy;
  }

  /* a schlaegt b? led = angespielte Farbe, trump = Trumpffarbe oder null. */
  function stronger(a, b, led, trump) {
    const aTrump = trump && a.suit === trump;
    const bTrump = trump && b.suit === trump;
    if (aTrump && !bTrump) return true;
    if (bTrump && !aTrump) return false;
    if (a.suit === b.suit) return rankValue(a) > rankValue(b);
    return a.suit === led;
  }

  /* plays: [{player, card}] – player = Sitzindex 0..2, plays[0] hat angespielt. */
  function trickWinner(plays, trump) {
    let best = plays[0];
    for (let i = 1; i < plays.length; i++) {
      if (stronger(plays[i].card, best.card, plays[0].card.suit, trump)) {
        best = plays[i];
      }
    }
    return best.player;
  }

  /* Bedienpflicht: Farbe bekennen, sonst (bei Farbspiel) Trumpf geben, sonst frei. */
  function legalCards(hand, ledSuit, trump) {
    if (!ledSuit) return hand.slice();
    const follow = hand.filter((c) => c.suit === ledSuit);
    if (follow.length) return follow;
    if (trump) {
      const trumps = hand.filter((c) => c.suit === trump);
      if (trumps.length) return trumps;
    }
    return hand.slice();
  }

  function cardLabel(card) {
    return card.rank + SUIT_SYMBOLS[card.suit];
  }

  global.PreferansCore = {
    SUITS,
    SUIT_SYMBOLS,
    SUIT_NAMES,
    RED_SUITS,
    RANKS,
    RANK_NAMES,
    TRICKS_PER_HAND,
    makeDeck,
    shuffle,
    rankValue,
    isRed,
    sortHand,
    stronger,
    trickWinner,
    legalCards,
    cardLabel,
  };
})(typeof window !== 'undefined' ? window : globalThis);
