# Preferans

Eine Anwendung des russischen Kartenspiels **Preferans**: ein menschlicher Spieler (Süd)
gegen zwei Computergegner (West und Ost). Gespielt wird mit dem französischen Blatt
mit 32 Karten (7 bis Ass in vier Farben).

## Starten

Kein Build-Schritt, keine Abhängigkeiten. Einfach `index.html` im Browser öffnen.

Alternativ ein kleiner lokaler Server:

```bash
npm start          # http://localhost:8080
```

Tests und Simulation:

```bash
npm test           # Regeltests (node --test)
npm run sim        # 100 Partien KI gegen KI
```

## Spielablauf

1. **Geben:** Jeder Spieler erhält 10 Karten, zwei Karten bleiben als Talon verdeckt.
2. **Reizen:** Beginnend links vom Geber wird gereizt. Reihenfolge:
   `6♠ < 6♣ < 6♦ < 6♥ < 6 o.T. < 7♠ < … < 8 o.T. < Misère < 9♠ < … < 10 o.T.`
   Wer das höchste Gebot hält, wird Alleinspieler. Passen alle, wird neu gegeben.
3. **Whist:** Die Gegner können whisten (abandonieren), um Stiche zu holen.
   Es whistet höchstens ein Gegner; whistet niemand, spielt der Alleinspieler
   „auf die grüne“.
4. **Talon:** Der Alleinspieler nimmt den Talon auf und legt zwei Karten ab.
   In der Misère bleibt der Talon offen beiseite liegen.
5. **Stichspiel:** 10 Stiche mit Farbzwang; ohne Farbe muss gestochen werden
   (in der Misère ohne Trumpf und ohne Stichzwang über die Farbe hinaus).
   In der Misère spielt der linke Nachbar des Alleinspielers aus.

## Wertung (vereinfacht)

| Fall | Buchung |
| --- | --- |
| Vertrag erfüllt | Pulka + 2 pro Stufe über 5 (6→2, 7→4, 8→6, 9→8, 10→10), Misère → 10 |
| Vertrag verfehlt | 2 pro fehlendem Stich in den eigenen Berg; Misère: 10 pro Stich |
| Whist-Norm erreicht (10 − Stufe) | 2 Whists pro genommenem Stich |
| Whist-Norm verfehlt | 2 pro fehlendem Stich in den eigenen Berg |
| „Auf die grüne“ / passender Gegner | Gegner erhalten nichts (Vereinfachung) |
| Alle passen | neu geben |
| Endstand | Punkte = Whists − 10 × Berg; Ziel: Pulka 10 |

Diese Wertung ist eine Vereinfachung des klassischen Systems (keine „Pulka auf
alle“, keine separaten Whist-Pulki, keine Amaros bei der Misère).

## Computergegner

Die KI (`js/ai.js`) arbeitet mit Heuristiken, deren Schwellen empirisch per
Simulation (`scripts/sim.js`) kalibriert wurden:

- **Reizen:** Geschätzte sichere Stiche pro Farbe; Misère nur bei „glatter“ Hand
  (keine überzähligen Karten ab 10, empirisch ca. 70–80 % Erfolgsquote).
- **Whist:** Konservativ – Whist nur bei Einschätzung nahe der Norm, da in dieser
  Wertung verfehlte Whists teuer (Berg) sind.
- **Misère-Spiel:** Anspiel der Karte mit den meisten höheren unerwarteten Karten,
  Abwerfen gefährlicher Karten, Verteidiger spielen der Misère aktiv Stiche zu.

## Projektstruktur

```
index.html          Einstieg (plain <script>-Tags, funktioniert auch über file://)
css/style.css       Gestaltung (Tisch, Karten, Panel, Dialoge)
js/core.js          Kartenblatt, Stichauswertung, zulässige Karten
js/bidding.js       Reizleiter inkl. Misère-Rang
js/scoring.js       Abrechnung
js/ai.js            Computergegner (Reizen, Whist, Ablegen, Kartenspiel)
js/game.js          Spielsteuerung (Zustandsmaschine mit awaiting)
js/ui.js            Darstellung und Eingabe
js/main.js          Verdrahtung Mensch/Computer
test/rules.test.js  Regeltests (node --test)
scripts/sim.js      KI-gegen-KI-Simulation zur Kalibrierung
```
