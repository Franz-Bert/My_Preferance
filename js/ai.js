/*
 * Computergegner: Einschätzung der Hand, Reizen, Whist-Entscheidung,
 * Ablegen nach dem Talon und Kartenspiel (Normalspiel und Misère).
 */
(function (global) {
  'use strict';

  const Core = global.PreferansCore;
  const Bidding = global.PreferansBidding;

  const SUIT_IDS = ['S', 'H', 'D', 'C'];

  function bySuit(hand) {
    const map = { S: [], H: [], D: [], C: [] };
    for (const c of hand) map[c.suit].push(c);
    for (const s of SUIT_IDS) map[s].sort((a, b) => Core.rankValue(b) - Core.rankValue(a));
    return map;
  }

  /* Geschätzte sichere Stiche in einer Farbe (Heuristik). */
  function suitStrength(cards) {
    const len = cards.length;
    if (!len) return 0;
    const has = (r) => cards.some((c) => c.rank === r);
    let v = 0;
    if (has('A')) v += 1;
    if (has('K')) v += len >= 2 ? 1 : 0.25;
    if (has('Q')) v += len >= 3 ? 0.75 : 0.25;
    if (has('B')) v += len >= 4 ? 0.5 : 0;
    if (len >= 5) v += 0.5;
    if (len >= 6) v += 0.5;
    return v;
  }

  function hasRank(cards, r) {
    return cards.some((c) => c.rank === r);
  }

  /* Geschätzte Stiche, wenn 'suit' Trumpf ist (plus Asse in Nebenfarben). */
  function estimateForSuit(map, suit) {
    let est = suitStrength(map[suit]);
    for (const s of SUIT_IDS) {
      if (s === suit) continue;
      const cs = map[s];
      if (hasRank(cs, 'A')) est += 0.8;
      else if (hasRank(cs, 'K') && cs.length >= 2) est += 0.4;
    }
    return est;
  }

  function estimateNoTrump(map) {
    let est = 0;
    for (const s of SUIT_IDS) est += suitStrength(map[s]);
    return est;
  }

  /* Risiko, auf Misère einen Stich zu nehmen. */
  function misereRisk(map) {
    let risk = 0;
    for (const s of SUIT_IDS) {
      const cs = map[s];
      const high = cs.filter((c) => Core.rankValue(c) >= 3).length; /* 10 und höher */
      risk += Math.max(0, high - (cs.length - 1));
    }
    return risk;
  }

  function chooseBid(hand, currentBid) {
    const map = bySuit(hand);

    let bestSuit = null;
    let bestEst = -1;
    for (const s of SUIT_IDS) {
      const est = estimateForSuit(map, s);
      if (est > bestEst) {
        bestEst = est;
        bestSuit = s;
      }
    }

    /*
     * Misère nur bei sehr glatter Hand: keine "überzähligen" hohen Karten
     * und höchstens vier Karten ab 10 (empirisch ca. 65% Erfolgsquote).
     */
    const honors = hand.filter((c) => Core.rankValue(c) >= 3).length;
    const misereOk =
      (!currentBid || Bidding.bidRank(currentBid) < Bidding.MISERE_RANK) &&
      misereRisk(map) === 0 &&
      honors <= 3 &&
      bestEst < 4.3;
    if (misereOk) return { kind: 'misere' };
    const ntEst = estimateNoTrump(map);

    /* Schwellen empirisch kalibriert (siehe scripts/sim.js): p(>=6) ca. 0,8 usw. */
    const consider = [];
    if (bestEst >= 3.4) consider.push({ denom: bestSuit, level: bestEst >= 4.8 ? 8 : bestEst >= 4.3 ? 7 : 6 });
    if (ntEst >= 5.2) consider.push({ denom: 'NT', level: ntEst >= 6.3 ? 8 : ntEst >= 5.9 ? 7 : 6 });

    const { bids } = Bidding.legalBids(currentBid);
    for (const cand of consider) {
      /* Nur das eigene Zielniveau reizen, nicht darüber hinaussteigen. */
      const fit = bids.find((b) => b.denom === cand.denom && b.level === cand.level);
      if (fit) return fit;
    }
    return null; /* passen */
  }

  function chooseWhist(hand, contract) {
    const map = bySuit(hand);
    const trump = Bidding.trumpOf(contract);
    let est = 0;

    if (trump) {
      const t = map[trump];
      if (hasRank(t, 'A')) est += 1;
      if (hasRank(t, 'K')) est += t.length >= 2 ? 0.9 : 0;
      if (hasRank(t, 'Q')) est += t.length >= 3 ? 0.6 : 0;
      if (t.length >= 3) est += 0.4;
    }
    for (const s of SUIT_IDS) {
      if (s === trump) continue;
      const cs = map[s];
      if (hasRank(cs, 'A')) est += 0.9;
      else if (hasRank(cs, 'K')) est += cs.length >= 2 ? 0.5 : 0;
      else if (hasRank(cs, 'Q') && cs.length >= 3) est += 0.25;
    }

    const norm = Bidding.isMisere(contract) ? 0 : 10 - contract.level;
    return est >= norm - 0.7 ? 'whist' : 'pass';
  }

  /* Zwei Karten nach Talonaufnahme ablegen. */
  function chooseDiscard(hand, contract) {
    if (contract.kind === 'misere') {
      /* Bei Mis\u00e8re die gef\u00e4hrlichsten (h\u00f6chsten) Karten abgeben. */
      return hand
        .slice()
        .sort((a, b) => Core.rankValue(b) - Core.rankValue(a))
        .slice(0, 2)
        .map((c) => c.id);
    }
    const map = bySuit(hand);
    const trump = Bidding.trumpOf(contract);
    const scored = hand.map((c) => {
      let v = Core.rankValue(c);
      const len = map[c.suit].length;
      if (trump && c.suit === trump) v += 60;
      else if (c.rank === 'A') v += 40;
      else if (c.rank === 'K' && len >= 2) v += 30;
      else if (c.rank === 'Q' && len >= 3) v += 15;
      if (len <= 2 && !(trump && c.suit === trump)) v += 3 - len; /* kurze Farben abwerfen */
      return { c, v };
    });
    scored.sort((a, b) => a.v - b.v);
    return [scored[0].c.id, scored[1].c.id];
  }

  /* ---------- Kartenspiel ---------- */

  /*
   * Sichtbarkeitsverfolgung: Menge der IDs, die noch bei den Gegnern liegen
   * könnten (alles außer gespielte Karten, eigener Hand und eigenen Abwürfen).
   */
  function unseenSet(playedIds, hand, extraSeenIds) {
    const unseen = {};
    for (const suit of SUIT_IDS) {
      for (const rank of Core.RANKS) unseen[suit + rank] = true;
    }
    for (const id of playedIds) delete unseen[id];
    for (const c of hand) delete unseen[c.id];
    if (extraSeenIds) for (const id of extraSeenIds) delete unseen[id];
    return unseen;
  }

  function higherUnseenInSuit(unseen, card) {
    for (let r = Core.rankValue(card) + 1; r < 8; r++) {
      if (unseen[card.suit + Core.RANKS[r]]) return true;
    }
    return false;
  }

  /* Würde diese Karte als Anspielkarte sicher gewinnen? */
  function isSureLead(card, unseen, trump) {
    if (higherUnseenInSuit(unseen, card)) return false;
    if (trump && card.suit !== trump) {
      for (const rank of Core.RANKS) {
        if (unseen[trump + rank]) return false; /* Gegner könnten stechen */
      }
    }
    return true;
  }

  function lowest(cards) {
    return cards.slice().sort((a, b) => Core.rankValue(a) - Core.rankValue(b))[0];
  }

  function highest(cards) {
    return cards.slice().sort((a, b) => Core.rankValue(b) - Core.rankValue(a))[0];
  }

  function longestSuitCard(hand, trump) {
    const map = bySuit(hand);
    let best = null;
    let bestLen = -1;
    for (const s of SUIT_IDS) {
      if (s === trump) continue;
      if (map[s].length > bestLen) {
        bestLen = map[s].length;
        best = map[s][map[s].length - 1]; /* niedrigste der Farbe */
      }
    }
    if (!best && trump) best = lowest(map[trump]);
    return best;
  }

  /* Spielauswahl. ctx: { hand, trick, playedIds, ownDiscards, contract,
     declarer, me, trickCounts } */
  function chooseCard(ctx) {
    const { hand, trick, playedIds, ownDiscards, contract, declarer, me } = ctx;
    const trump = Bidding.trumpOf(contract);
    const led = trick.length ? trick[0].card.suit : null;
    const legal = Core.legalCards(hand, led, trump);
    if (legal.length === 1) return legal[0].id;

    if (contract.kind === 'misere') {
      const unseen = unseenSet(playedIds, hand, null);
      return me === declarer
        ? misereDeclarerPlay(legal, trick, hand, unseen)
        : misereDefenderPlay(legal, trick, hand, declarer, unseen, ctx.history || []);
    }

    const unseen = unseenSet(playedIds, hand, me === declarer ? ownDiscards : null);
    const winning = trick.length ? trick.slice().sort((a, b) => {
      return Core.stronger(b.card, a.card, trick[0].card.suit, trump) ? 1 : -1;
    })[0] : null;

    if (!led) {
      /* Anspielkarte */
      const sure = legal.filter((c) => isSureLead(c, unseen, trump));
      const iAmDeclarer = me === declarer;
      const sureTrumps = trump ? sure.filter((c) => c.suit === trump) : [];
      const sureSide = sure.filter((c) => !trump || c.suit !== trump);
      if (iAmDeclarer && sureTrumps.length) return highest(sureTrumps).id;
      if (!iAmDeclarer && sureSide.length) return highest(sureSide).id;
      if (sure.length) return highest(sure).id;
      return longestSuitCard(hand, trump).id;
    }

    const winnerIdx = winning.player;
    const mySideWinning = (winnerIdx === declarer) === (me === declarer);
    if (mySideWinning) return lowest(legal).id;

    /* Gegner führt den Stich: versuchen, günstig zu übernehmen. */
    const winners = legal.filter((c) => Core.stronger(c, winning.card, led, trump));
    if (winners.length) {
      const winnersSorted = winners.slice().sort((a, b) => {
        const ca = Core.rankValue(a) + (trump && a.suit === trump && led !== trump ? 7 : 0);
        const cb = Core.rankValue(b) + (trump && b.suit === trump && led !== trump ? 7 : 0);
        return ca - cb;
      });
      return winnersSorted[0].id;
    }
    /* Nicht gewinnbar: billigsten Abwurf suchen (Trumpf schonen). */
    const discards = legal.slice().sort((a, b) => {
      const ca = Core.rankValue(a) + (trump && a.suit === trump ? 20 : 0);
      const cb = Core.rankValue(b) + (trump && b.suit === trump ? 20 : 0);
      return ca - cb;
    });
    return discards[0].id;
  }

  /* Bisher stärkste Karte der angespielten Farbe im Stich. */
  function bestLedCard(trick, led) {
    let best = trick[0].card;
    for (let i = 1; i < trick.length; i++) {
      const p = trick[i];
      if (p.card.suit === led && Core.stronger(p.card, best, led, null)) best = p.card;
    }
    return best;
  }

  /* Misère-Spieler: keinen Stich nehmen. */
  function misereDeclarerPlay(legal, trick, hand, unseen) {
    if (!trick.length) return misereDeclarerLead(legal, hand, unseen).id;
    const led = trick[0].card.suit;
    if (handHasSuit(hand, led)) {
      /* Farbe bekennen: unter der bisher stärksten Karte der Farbe bleiben. */
      const bestLed = bestLedCard(trick, led);
      const under = legal.filter((c) => !Core.stronger(c, bestLed, led, null));
      if (under.length) return highest(under).id;
      return highest(legal).id; /* Stich unausweichlich: gefährlichste Karte loswerden */
    }
    return highest(legal).id; /* frei: gefährlichste Karte abwerfen */
  }

  /* Anspiel: Karte, die von den Gegnern mit höchster Wahrscheinlichkeit übernommen wird. */
  function misereDeclarerLead(legal, hand, unseen) {
    let best = null;
    let bestScore = -Infinity;
    for (const c of legal) {
      let higher = 0;
      let remaining = 0;
      for (let r = 0; r < 8; r++) {
        if (unseen[c.suit + Core.RANKS[r]]) {
          remaining++;
          if (r > Core.rankValue(c)) higher++;
        }
      }
      let score;
      if (remaining === 0) {
        score = -1000 + Core.rankValue(c); /* alle Restkarten bei mir: Anspiel gewinnt sicher */
      } else {
        score = higher * 100 - Core.rankValue(c);
      }
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  /* Farben, in denen der Declarer nachweislich blank ist. */
  function declarerVoidSuits(history, declarer) {
    const voided = new Set();
    for (const t of history) {
      const dp = t.plays.find((p) => p.player === declarer);
      if (dp && dp.card.suit !== t.led) voided.add(t.led);
    }
    return voided;
  }

  /* Misère-Verteidiger: Stiche dem Misère-Spieler zuschieben. */
  function misereDefenderPlay(legal, trick, hand, declarer, unseen, history) {
    if (!trick.length) {
      const voided = declarerVoidSuits(history, declarer);
      const sorted = legal.slice().sort((a, b) => {
        const av = (voided.has(a.suit) ? 100 : 0) - Core.rankValue(a) - suitLen(hand, a.suit) * 2;
        const bv = (voided.has(b.suit) ? 100 : 0) - Core.rankValue(b) - suitLen(hand, b.suit) * 2;
        return av - bv;
      });
      return sorted[0].id;
    }
    const led = trick[0].card.suit;
    if (handHasSuit(hand, led)) {
      const bestLed = bestLedCard(trick, led);
      const under = legal.filter((c) => !Core.stronger(c, bestLed, led, null));
      const declarerPlay = trick.find((p) => p.player === declarer);
      if (declarerPlay && declarerPlay.card === bestLed) {
        /* Declarer führt aktuell: lieber selbst übernehmen als ihn gewinnen lassen. */
        const overtake = legal.filter((c) => Core.stronger(c, bestLed, led, null));
        if (overtake.length) return lowest(overtake).id;
        if (under.length) return highest(under).id;
        return lowest(legal).id;
      }
      /* Mitspieler führt: höchste Karte, die den Stich nicht gewinnt. */
      if (under.length) return highest(under).id;
      return lowest(legal).id;
    }
    return highest(legal).id; /* frei abwerfen, Stich bleibt beim Declarer */
  }

  function suitLen(hand, suit) {
    let n = 0;
    for (const c of hand) if (c.suit === suit) n++;
    return n;
  }

  function handHasSuit(hand, suit) {
    return suitLen(hand, suit) > 0;
  }

  global.PreferansAI = {
    SUIT_IDS,
    bySuit,
    suitStrength,
    estimateForSuit,
    estimateNoTrump,
    misereRisk,
    chooseBid,
    chooseWhist,
    chooseDiscard,
    unseenSet,
    chooseCard,
  };
})(typeof window !== 'undefined' ? window : globalThis);
