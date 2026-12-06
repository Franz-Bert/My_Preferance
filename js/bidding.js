/*
 * Reizleiter des Preferans (klassisch, russische Konvention):
 * 6♠ < 6♣ < 6♦ < 6♥ < 6 o.T. < 7♠ < ... < 8 o.T. < Misère < 9♠ < ... < 10 o.T.
 */
(function (global) {
  'use strict';

  const Core = global.PreferansCore;

  const DENOMS = ['S', 'C', 'D', 'H', 'NT'];
  /* Gebotsrang = (Stufe − 6) × 5 + Farbenindex; Misère (14,5) liegt zwischen 8 o.T. (14) und 9♠ (15). */
  const MISERE_RANK = 14.5;

  function bidRank(bid) {
    if (bid.kind === 'misere') return MISERE_RANK;
    return (bid.level - 6) * 5 + DENOMS.indexOf(bid.denom);
  }

  function bidLabel(bid) {
    if (bid.kind === 'misere') return 'Mis\u00e8re';
    if (bid.denom === 'NT') return bid.level + ' o.T.';
    return bid.level + Core.SUIT_SYMBOLS[bid.denom];
  }

  function bidLongLabel(bid) {
    if (bid.kind === 'misere') return 'Mis\u00e8re';
    if (bid.denom === 'NT') return bid.level + ' ohne Trumpf';
    return bid.level + ' in ' + Core.SUIT_NAMES[bid.denom];
  }

  /* Alle zulässigen Gebote oberhalb des bisher höchsten (inkl. Misère, wenn erlaubt). */
  function legalBids(currentBid) {
    const minRank = currentBid ? bidRank(currentBid) : -1;
    const bids = [];
    for (let level = 6; level <= 10; level++) {
      for (const denom of DENOMS) {
        const bid = { kind: 'tricks', level, denom };
        if (bidRank(bid) > minRank) bids.push(bid);
      }
    }
    const misereAllowed = !currentBid || bidRank(currentBid) < MISERE_RANK;
    return { bids, misereAllowed };
  }

  function trumpOf(bid) {
    if (!bid || bid.kind !== 'tricks' || bid.denom === 'NT') return null;
    return bid.denom;
  }

  function isMisere(bid) {
    return !!bid && bid.kind === 'misere';
  }

  global.PreferansBidding = {
    DENOMS,
    MISERE_RANK,
    bidRank,
    bidLabel,
    bidLongLabel,
    legalBids,
    trumpOf,
    isMisere,
  };
})(typeof window !== 'undefined' ? window : globalThis);
