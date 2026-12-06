/*
 * Abrechnung (vereinfachte klassische Regeln, dokumentiert in README und Hilfe):
 *  - Pulkawerte: 6→2, 7→4, 8→6, 9→8, 10→10, Misère→10.
 *  - Declarer erfüllt: Wert in die eigene Pulka; erfüllt nicht: 2 pro fehlender
 *    Stich in den eigenen Berg (Misère gescheitert: 10 pro genommenem Stich).
 *  - Whist: Norm = 10 − Vertragshöhe; 2 Whiste pro genommenem Stich gegen den
 *    Declarer, jeder fehlende Stich unter der Norm: 2 in den eigenen Berg.
 *  - Passender Gegner und "auf die grüne" (ohne Whist) gespielte Partien: Gegner
 *    erhalten nichts (Vereinfachung).
 *  - Endabrechnung: Punkte = Whists − 10 × Berg.
 */
(function (global) {
  'use strict';

  const Bidding = global.PreferansBidding;

  function poolValue(contract) {
    if (contract.kind === 'misere') return 10;
    return 2 * contract.level - 10;
  }

  function whistNorm(contract) {
    if (contract.kind === 'misere') return 0;
    return 10 - contract.level;
  }

  function emptyScore() {
    return { pool: 0, hill: 0, whists: {} };
  }

  /*
   * Ergebnis einer Partie verbuchen.
   * ctx: { contract, declarer, whister|null, tricks:[pro Spieler] , scores:[3] }
   * Rückgabe: Liste von Ereignissen für das Protokoll.
   */
  function scoreHand(ctx) {
    const { contract, declarer, whister, tricks, scores } = ctx;
    const events = [];
    const declarerTricks = tricks[declarer];

    if (contract.kind === 'misere') {
      if (declarerTricks === 0) {
        scores[declarer].pool += 10;
        events.push({ text: 'Mis\u00e8re gespielt: 10 in die Pulka', player: declarer });
      } else {
        const pen = 10 * declarerTricks;
        scores[declarer].hill += pen;
        events.push({ text: 'Mis\u00e8re gescheitert (' + declarerTricks + ' Stiche): ' + pen + ' in den Berg', player: declarer });
      }
      return events;
    }

    const level = contract.level;
    const value = poolValue(contract);
    const norm = whistNorm(contract);

    if (declarerTricks >= level) {
      scores[declarer].pool += value;
      events.push({ text: 'Vertrag erf\u00fcllt (' + declarerTricks + ' Stiche): ' + value + ' in die Pulka', player: declarer });
    } else {
      const pen = 2 * (level - declarerTricks);
      scores[declarer].hill += pen;
      events.push({ text: 'Vertrag nicht erf\u00fcllt (' + declarerTricks + ' von ' + level + '): ' + pen + ' in den Berg', player: declarer });
    }

    if (whister != null) {
      const wTricks = 10 - declarerTricks - (tricks[3 - declarer - whister] || 0);
      scores[whister].whists[declarer] = (scores[whister].whists[declarer] || 0) + 2 * wTricks;
      events.push({ text: 'Whist: ' + 2 * wTricks + ' Whiste auf ' + declarer, player: whister });
      if (wTricks < norm) {
        const pen = 2 * (norm - wTricks);
        scores[whister].hill += pen;
        events.push({ text: 'Whist-Norm nicht erreicht (' + wTricks + ' von ' + norm + '): ' + pen + ' in den Berg', player: whister });
      }
    }

    return events;
  }

  /* Endabrechnung, wenn alle Pulkas gefüllt sind. */
  function finalResults(scores) {
    return scores.map((s) => {
      let whists = 0;
      for (const k in s.whists) whists += s.whists[k];
      return { whists, net: whists - 10 * s.hill };
    });
  }

  global.PreferansScoring = {
    poolValue,
    whistNorm,
    emptyScore,
    scoreHand,
    finalResults,
  };
})(typeof window !== 'undefined' ? window : globalThis);
