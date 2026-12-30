import { useState } from "react";
import { vollstaendig, type Feld, type Tabelle, type Zuordnung } from "../kern/tabelle";

const FRAGEN: [Feld, string, boolean][] = [
  ["vorgang", "Nummer des Vorgangs", true], ["schritt", "Name des Schritts", true], ["beginn", "Beginn oder Zeitpunkt", true],
  ["ende", "Ende", false], ["person", "Bearbeitet von", false],
];

/** Fragt nach, wenn die Überschriften nicht verraten, was in welcher Spalte steht. */
export function Spalten({ tabelle, start, onFertig, onAbbruch }: {
  tabelle: Tabelle; start: Zuordnung; onFertig: (z: Zuordnung) => void; onAbbruch: () => void;
}) {
  const [wahl, setWahl] = useState(start);
  return (
    <form className="spalten" onSubmit={(e) => { e.preventDefault(); if (vollstaendig(wahl)) onFertig(wahl); }}>
      <h2>Was steht in welcher Spalte?</h2>
      <div>
        {FRAGEN.map(([feld, frage, pflicht]) => (
          <label key={feld}>
            <span>{frage}{!pflicht && ", falls vorhanden"}</span>
            <select value={wahl[feld]} onChange={(e) => setWahl({ ...wahl, [feld]: Number(e.target.value) })}>
              <option value={-1}>{pflicht ? "Bitte wählen" : "Gibt es nicht"}</option>
              {tabelle.kopf.map((k, i) => <option key={i} value={i}>{k || `Spalte ${i + 1}`}{tabelle.zeilen[0]?.[i] ? `, z. B. ${tabelle.zeilen[0][i]!.slice(0, 24)}` : ""}</option>)}
            </select>
          </label>
        ))}
      </div>
      <button type="submit" className="knopf" disabled={!vollstaendig(wahl)}>Auswerten</button>
      <button type="button" className="textknopf" onClick={onAbbruch}>Abbrechen</button>
    </form>
  );
}
