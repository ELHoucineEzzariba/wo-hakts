# Wo hakt’s?

Zeigt aus einer Tabelle mit Zeitstempeln, wo Vorgänge in einem Ablauf liegen bleiben. Jeder Vorgang ist eine Murmel, jeder Schritt eine Röhre. Danach lässt sich durchspielen, was eine Person mehr ändern würde. Alles läuft im Browser, es wird nichts hochgeladen.

**Live:** [wo-hakts.pages.dev](https://wo-hakts.pages.dev)

## Mein Teil

Ich habe das Thema aus mehreren Vorschlägen ausgewählt und das Ergebnis geprüft. Entwurf und Code entstanden mit Claude, das steht auch im Verlauf.

## Starten

```bash
npm install
npm run dev
npm test
npm run daten   # erzeugt die Beispiele neu, braucht nur Python 3
```

## Aufbau

| Ort | Aufgabe |
| --- | --- |
| `daten/erzeuge.py` | Simuliert die Beispieltabellen und rechnet ihre Kennzahlen zum Vergleich nach |
| `src/kern/tabelle.ts` | Liest CSV, erkennt Spalten und Datumsformate |
| `src/kern/abfragen/*.sql` | Die Auswertung: Wartezeit je Schritt, Wege, mittlere Dauer |
| `src/kern/auswerten.ts` | Führt die Abfragen in SQLite im Browser aus |
| `src/kern/kalender.ts` | Rechnet zwischen Uhrzeit und Arbeitszeit um |
| `src/kern/simulieren.ts` | Spielt den Ablauf mit anderer Besetzung durch |
| `src/ui/Buehne.tsx` | Röhren und Murmeln auf einer Zeichenfläche |

## Entscheidungen

- **SQL statt Schleifen.** Die Wartezeit ist ein `LAG` über den Verlauf eines Vorgangs. Die Oberfläche zeigt genau die Abfragen, die auch laufen.
- **Zwei Wege, ein Ergebnis.** Python rechnet dieselben Kennzahlen unabhängig vom SQL aus, die Tests vergleichen beide.
- **Erst nachspielen, dann vorhersagen.** Das Modell muss den echten Ablauf auf 25 Prozent genau treffen. Sonst macht es keine Vorhersage und sagt das auch.
- **Der Engpass wandert.** Nach jeder Änderung wird neu gesucht. Bei den Bestellungen hilft eine zweite Person bei der Freigabe, danach staut es sich bei der Rechnungsprüfung.
- **Zeiten sind UTC.** So erfindet die Zeitumstellung keine Stunde.

## Grenzen

Das Modell gibt jedem Schritt eigene Leute und arbeitet nach Reihenfolge des Eingangs. Eilfälle, Urlaub und Lieferzeiten kennt es nicht. Gezeigt werden höchstens zwölf Schritte, gelesen werden nur CSV-Dateien. Die Beispieldaten sind erfunden und stammen aus demselben Regelwerk wie das Modell, deshalb trifft es sie besonders gut. Echte Daten sind unordentlicher.
