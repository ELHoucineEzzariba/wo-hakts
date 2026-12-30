import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import bestellungen from "./beispiele/bestellungen.csv?raw";
import reklamationen from "./beispiele/reklamationen.csv?raw";
import { dreheFilm } from "./kern/abspielen";
import { werteAus } from "./kern/auswerten";
import { datenbank } from "./kern/datenbank";
import type { Protokoll } from "./kern/ereignis";
import { datum, dauer, leute, prozent } from "./kern/format";
import { Kalender } from "./kern/kalender";
import { simuliere } from "./kern/simulieren";
import { alsProtokoll, leseCsv, Lesefehler, ordneZu, vollstaendig, type Tabelle, type Zuordnung } from "./kern/tabelle";
import { Buehne, liegtLangeAb } from "./ui/Buehne";
import { Spalten } from "./ui/Spalten";
import { Schritte, Wege } from "./ui/Zahlen";
import type { SqlJsStatic } from "sql.js";

const BEISPIELE = [
  { name: "Bestellungen", csv: bestellungen },
  { name: "Reklamationen", csv: reklamationen },
];
const MAX_BYTES = 10_000_000;
const MAX_ROEHREN = 12;
const MAX_LEUTE = 9;
/** Weicht das Modell bei unveränderter Besetzung stärker ab, sind seine Vorhersagen nichts wert. */
const MAX_FEHLER = 0.25;

const ausCsv = (csv: string) => {
  const tabelle = leseCsv(csv);
  return alsProtokoll(tabelle, ordneZu(tabelle));
};

export function App() {
  const [sql, setSql] = useState<SqlJsStatic | null>(null);
  const [quelle, setQuelle] = useState<{ name: string; protokoll: Protokoll }>(() => ({ name: BEISPIELE[0]!.name, protokoll: ausCsv(bestellungen) }));
  const [offen, setOffen] = useState<{ name: string; tabelle: Tabelle; start: Zuordnung } | null>(null);
  const [meldung, setMeldung] = useState("");
  const [zieht, setZieht] = useState(false);
  const datei = useRef<HTMLInputElement>(null);

  useEffect(() => {
    datenbank.then(setSql, () => setMeldung("Die Datenbank konnte nicht geladen werden. Bitte lade die Seite neu"));
  }, []);

  function nimm(name: string, tabelle: Tabelle, zuordnung: Zuordnung) {
    try {
      setQuelle({ name, protokoll: alsProtokoll(tabelle, zuordnung) });
      setOffen(null);
      setMeldung("");
    } catch (e) {
      setMeldung(e instanceof Lesefehler ? e.message : "Die Tabelle konnte nicht gelesen werden");
    }
  }

  async function oeffne(f: File | undefined) {
    if (!f) return;
    if (/\.(xlsx?|numbers|ods)$/i.test(f.name)) return setMeldung("Bitte die Tabelle zuerst als CSV speichern, in Excel über „Speichern unter“");
    if (f.size > MAX_BYTES) return setMeldung("Die Datei ist größer als 10 MB");
    try {
      const bytes = await f.arrayBuffer();
      // Excel speichert CSV auf Deutsch oft noch in der alten Windows-Schreibweise
      let text: string;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1252").decode(bytes); }
      const tabelle = leseCsv(text);
      const start = ordneZu(tabelle);
      if (vollstaendig(start)) nimm(f.name, tabelle, start);
      else { setOffen({ name: f.name, tabelle, start }); setMeldung(""); }
    } catch (e) {
      setMeldung(e instanceof Lesefehler ? e.message : "Die Datei konnte nicht gelesen werden");
    }
  }

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setZieht(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setZieht(false); }}
      onDrop={(e) => { e.preventDefault(); setZieht(false); void oeffne(e.dataTransfer.files[0]); }}
    >
      <header className="leiste">
        <p className="marke">Wo hakt’s?</p>
        <div className="wahl" role="group" aria-label="Beispiel wählen">
          {BEISPIELE.map((b) => (
            <button key={b.name} type="button" aria-pressed={quelle.name === b.name}
              onClick={() => { setQuelle({ name: b.name, protokoll: ausCsv(b.csv) }); setOffen(null); setMeldung(""); }}>{b.name}</button>
          ))}
          {!BEISPIELE.some((b) => b.name === quelle.name) && <button type="button" aria-pressed="true">{quelle.name}</button>}
        </div>
        <button type="button" className="knopf" onClick={() => datei.current?.click()}>Eigene Tabelle öffnen</button>
        <input ref={datei} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { void oeffne(e.target.files?.[0]); e.target.value = ""; }} />
      </header>
      <p className="meldung" role="alert">{meldung}</p>
      {offen && <Spalten key={offen.name} tabelle={offen.tabelle} start={offen.start} onAbbruch={() => setOffen(null)} onFertig={(z) => nimm(offen.name, offen.tabelle, z)} />}
      {sql ? <Ablauf key={quelle.name + quelle.protokoll.ereignisse.length} sql={sql} protokoll={quelle.protokoll} /> : <main className="laedt"><h1>Wo hakt’s?</h1></main>}
      <Erklaerung />
      {zieht && <div className="ablage" aria-hidden="true">Loslassen zum Auswerten</div>}
    </div>
  );
}

function Ablauf({ sql, protokoll }: { sql: SqlJsStatic; protokoll: Protokoll }) {
  const { ereignisse } = protokoll;
  const ruhig = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const kalender = useMemo(() => Kalender.aus(ereignisse), [ereignisse]);
  const echt = useMemo(() => werteAus(sql, ereignisse), [sql, ereignisse]);
  const heute = useMemo(() => new Map(echt.schritte.map((s) => [s.name, Math.max(1, s.personen)])), [echt]);

  /** Erst muss das Modell den echten Ablauf nachspielen können, dann darf es vorhersagen. */
  const modell = useMemo(() => {
    if (!protokoll.hatEnde) return { geht: false as const, grund: "Zum Durchspielen braucht die Tabelle Beginn und Ende jedes Schritts" };
    if (!protokoll.hatPerson) return { geht: false as const, grund: "Zum Durchspielen muss in jeder Zeile stehen, wer den Schritt gemacht hat" };
    const nachgespielt = werteAus(sql, simuliere(ereignisse, kalender, heute));
    const fehler = echt.dauer > 0 ? Math.abs(nachgespielt.dauer / echt.dauer - 1) : 0;
    if (fehler > MAX_FEHLER) return { geht: false as const, grund: "Dieser Ablauf folgt anderen Regeln als mein Modell. Eine Vorhersage wäre geraten, deshalb gibt es hier keine" };
    return { geht: true as const, dauer: nachgespielt.dauer, fehler };
  }, [sql, protokoll, ereignisse, kalender, heute, echt]);

  const [besetzung, setBesetzung] = useState(heute);
  const geaendert = [...besetzung].filter(([s, n]) => n !== heute.get(s));
  const gespielt = useMemo(
    () => ([...besetzung].some(([s, n]) => n !== heute.get(s)) ? simuliere(ereignisse, kalender, besetzung) : ereignisse),
    [besetzung, heute, ereignisse, kalender]);
  const a = useMemo(() => (gespielt === ereignisse ? echt : werteAus(sql, gespielt)), [sql, gespielt, ereignisse, echt]);

  const namen = useMemo(() => {
    const wichtig = new Set([...echt.schritte].sort((x, y) => y.wartenSumme - x.wartenSumme || y.anzahl - x.anzahl).slice(0, MAX_ROEHREN).map((s) => s.name));
    return echt.schritte.filter((s) => wichtig.has(s.name)).map((s) => s.name);
  }, [echt]);
  const filmHeute = useMemo(() => dreheFilm(ereignisse, namen, kalender), [ereignisse, namen, kalender]);
  const film = useMemo(() => (gespielt === ereignisse ? filmHeute : dreheFilm(gespielt, namen, kalender)), [gespielt, ereignisse, filmHeute, namen, kalender]);
  const altAb = useMemo(() => liegtLangeAb((echt.engpass?.warten ?? 0) * 1.3), [echt]);

  // Wer keine Bewegung möchte, sieht gleich den vollsten Moment
  const vollster = filmHeute.von + (filmHeute.kurve.indexOf(Math.max(...filmHeute.kurve)) / (filmHeute.kurve.length - 1)) * (filmHeute.bis - filmHeute.von);
  // Der Film beginnt mittendrin, damit gleich etwas zu sehen ist
  const uhr = useRef({ zeit: ruhig ? vollster : filmHeute.von + (filmHeute.bis - filmHeute.von) * 0.3, laeuft: !ruhig });
  const [stand, setStand] = useState({ anzahl: namen.map(() => 0), zeit: uhr.current.zeit, laeuft: !ruhig });
  const onBild = useCallback((anzahl: number[], zeit: number) => {
    setStand((alt) => (alt.zeit === zeit && alt.laeuft === uhr.current.laeuft && alt.anzahl.join() === anzahl.join() ? alt : { anzahl, zeit, laeuft: uhr.current.laeuft }));
  }, []);

  const engpass = a.engpass && a.engpass.wartenSumme / a.vorgaenge > a.dauer * 0.1 ? a.engpass : null;
  const aendere = (schritt: string, plus: number) =>
    setBesetzung((b) => new Map(b).set(schritt, Math.min(MAX_LEUTE + heute.get(schritt)!, Math.max(1, b.get(schritt)! + plus))));
  const hoch = Math.max(...filmHeute.kurve, ...film.kurve, 1);

  return (
    <main>
      <section className="buehne" aria-labelledby="befund">
        <div className="befund">
          <h1 id="befund" aria-live="polite">
            {engpass ? <><span>{geaendert.length > 0 ? "Dann hakt es hier:" : "Hier hakt es:"}</span><span className="name">{engpass.name}</span></> : <><span>Hier hakt</span><span>nichts</span></>}
          </h1>
          <div className="satz">
            {geaendert.length > 0 && modell.geht ? (
              <>
                <p>Mit {geaendert.map(([s, n], i) => `${i > 0 ? " und " : ""}${n} statt ${leute(heute.get(s)!)} bei ${s}`).join("")} dauert ein Vorgang <strong>{dauer(a.dauer)} statt {dauer(modell.dauer)}</strong>.</p>
                <button type="button" className="textknopf" onClick={() => setBesetzung(heute)}>Zurück zu heute</button>
              </>
            ) : engpass ? (
              <p>{prozent(engpass.anteil)} der Wartezeit entstehen hier. Ein Vorgang liegt meist <strong>{dauer(engpass.warten)}</strong>{protokoll.hatEnde && <>, bearbeitet ist er in <strong>{dauer(engpass.arbeit)}</strong></>}.</p>
            ) : <p>Die Vorgänge laufen fast ohne Warten durch.</p>}
          </div>
        </div>

        <div className="rollbar flaeche">
          <div style={{ minWidth: namen.length * 60 }}>
            <Buehne film={film} roehren={namen.length} engpass={engpass ? namen.indexOf(engpass.name) : -1} kalender={kalender}
              ruhig={ruhig} platzFuer={Math.max(filmHeute.meiste, film.meiste)} altAb={altAb} uhr={uhr} onBild={onBild} />
            <ul className="roehren" style={{ gridTemplateColumns: `repeat(${namen.length}, minmax(0, 1fr))` }}>
              {namen.map((name, i) => (
                <li key={name} data-engpass={name === engpass?.name || undefined}>
                  <p className="schritt" lang="de">{name}</p>
                  <p className="anzahl" aria-hidden="true">{stand.anzahl[i] ?? 0}</p>
                  {modell.geht && (
                    <div className="leute" role="group" aria-label={`Leute bei ${name}`}>
                      <button type="button" aria-label="Eine Person weniger" disabled={besetzung.get(name) === 1} onClick={() => aendere(name, -1)}>−</button>
                      <span aria-live="polite" data-neu={besetzung.get(name) !== heute.get(name) || undefined}>{besetzung.get(name)}<small> {besetzung.get(name) === 1 ? "Person" : "Leute"}</small></span>
                      <button type="button" aria-label="Eine Person mehr" onClick={() => aendere(name, 1)}>+</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="zeitleiste">
          <button type="button" className="knopf" onClick={() => {
            const u = uhr.current;
            if (!u.laeuft && u.zeit >= film.bis) u.zeit = film.von;
            u.laeuft = !u.laeuft;
          }}>{stand.laeuft ? "Anhalten" : "Abspielen"}</button>
          <div className="regler">
            <svg viewBox={`0 0 ${film.kurve.length - 1} 100`} preserveAspectRatio="none" aria-hidden="true">
              <path d={`M0 100${film.kurve.map((k, i) => `L${i} ${100 - (k / hoch) * 96}`).join("")}L${film.kurve.length - 1} 100Z`} />
            </svg>
            <input type="range" min={film.von} max={film.bis} step="any" value={stand.zeit} aria-label="Zeitpunkt" aria-valuetext={datum(kalender.uhrzeit(stand.zeit))}
              onChange={(e) => { uhr.current.zeit = Number(e.target.value); }}
              onKeyDown={(e) => {
                const richtung = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
                if (!richtung) return;
                e.preventDefault();
                uhr.current.zeit = Math.min(film.bis, Math.max(film.von, uhr.current.zeit + richtung * kalender.proTag));
              }} />
          </div>
          <p className="datum">{datum(kalender.uhrzeit(stand.zeit))}</p>
        </div>
        <div className="legende">
          <p>Jede Murmel ist ein Vorgang <span className="verlauf" aria-hidden="true" /> Je länger er liegt, desto oranger wird er</p>
          <p>{modell.geht ? "Probier es aus: Gib einem Schritt eine Person mehr" : modell.grund}</p>
        </div>
        {protokoll.uebersprungen > 0 && <p className="legende">{protokoll.uebersprungen} Zeilen ohne lesbare Angaben wurden ausgelassen</p>}
      </section>

      <Schritte a={a} hatEnde={protokoll.hatEnde} />
      <Wege a={a} />
    </main>
  );
}

function Erklaerung() {
  return (
    <section className="erklaerung">
      <div className="innen">
        <h2>Wie das Durchspielen rechnet</h2>
        <div className="zwei">
          <p>Eingang, Weg und Arbeitsdauer jedes Vorgangs bleiben wie in der Tabelle. Neu berechnet wird nur das Warten: Wer zuerst kommt, ist zuerst dran. Vorher spielt das Modell den echten Ablauf nach. Liegt es dabei mehr als 25 Prozent daneben, macht es keine Vorhersage.</p>
          <p>Das Modell gibt jedem Schritt eigene Leute, auch wenn im Alltag jemand an zwei Stellen hilft. Urlaub, Eilfälle und Lieferzeiten kennt es nicht. Wartezeiten zählen Nächte und Wochenenden mit, denn so erlebt es auch der Kunde.</p>
        </div>
        <h2>So muss deine Tabelle aussehen</h2>
        <div className="zwei">
          <pre tabIndex={0}><code>{"Vorgang;Schritt;Beginn;Ende;Bearbeitet von\nB-0001;Freigabe;07.09.2026 11:23;07.09.2026 13:10;Frau Lenz\nB-0001;Bestellen;07.09.2026 13:10;07.09.2026 13:52;Deniz"}</code></pre>
          <p>Eine CSV-Datei mit einer Zeile je Arbeitsschritt. Pflicht sind Vorgang, Schritt und ein Zeitpunkt. Die Datei bleibt in deinem Browser, es gibt keinen Server. Beide Beispiele sind erfunden und stammen aus einem Python-Skript.</p>
        </div>
        <footer><p>Ein Projekt von El Houcine Ezzariba</p><nav aria-label="Rechtliches"><a href="https://ezzariba.com">ezzariba.com</a><a href="https://ezzariba.com/impressum">Impressum</a><a href="https://ezzariba.com/datenschutz">Datenschutz</a></nav></footer>
      </div>
    </section>
  );
}
