import { ABFRAGEN, type Auswertung } from "../kern/auswerten";
import { dauer, prozent } from "../kern/format";

function Sql({ titel, text }: { titel: string; text: string }) {
  return (
    <details className="sql">
      <summary>{titel}</summary>
      <pre tabIndex={0}><code>{text.trim()}</code></pre>
    </details>
  );
}

/** Warten und Arbeiten je Schritt im selben Maßstab. Dass man die Arbeit kaum sieht, ist die Aussage. */
export function Schritte({ a, hatEnde }: { a: Auswertung; hatEnde: boolean }) {
  const warten = a.schritte.reduce((n, s) => n + s.wartenSumme, 0);
  const arbeit = a.schritte.reduce((n, s) => n + s.arbeit * s.anzahl, 0);
  const laengste = Math.max(...a.schritte.map((s) => s.wartenSumme / s.anzahl + s.arbeit), 1);
  return (
    <section className="innen" aria-labelledby="warten-titel">
      <h2 id="warten-titel">{warten > arbeit ? "Liegen dauert länger als arbeiten" : "Hier wird mehr gearbeitet als gewartet"}</h2>
      <div className="rollbar" tabIndex={0} role="group" aria-label="Tabelle der Schritte">
        <table>
          <thead><tr><th scope="col">Schritt</th><th scope="col">Mal</th><th scope="col" className="breit">Liegt im Schnitt</th><th scope="col">{hatEnde && "Arbeit"}</th></tr></thead>
          <tbody>
            {a.schritte.map((s) => {
              const schnitt = s.wartenSumme / s.anzahl;
              return (
                <tr key={s.name}>
                  <th scope="row">{s.name}</th>
                  <td>{s.anzahl.toLocaleString("de-DE")}</td>
                  <td className="breit">
                    <span className="balken" aria-hidden="true">
                      <i style={{ width: `${(schnitt / laengste) * 58}%` }} data-stark={s === a.engpass || undefined} />
                      <b style={{ width: `${(s.arbeit / laengste) * 58}%` }} />
                      <span>{dauer(schnitt)}</span>
                    </span>
                    <span className="nurton">{dauer(schnitt)}</span>
                  </td>
                  <td>{hatEnde && dauer(s.arbeit)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Sql titel="Die SQL-Abfrage dahinter" text={`${ABFRAGEN.vorbereiten}\n\n${ABFRAGEN.schritte}`} />
    </section>
  );
}

const SICHTBAR = 6;

export function Wege({ a }: { a: Auswertung }) {
  const rest = a.wege.slice(SICHTBAR);
  return (
    <section className="innen" aria-labelledby="wege-titel">
      <h2 id="wege-titel">{a.wege.length === 1 ? "Alle nehmen denselben Weg" : `${a.wege.length} Wege zum selben Ziel`}</h2>
      <ol className="wege">
        {a.wege.slice(0, SICHTBAR).map((w) => {
          const gesehen = new Set<string>();
          return (
            <li key={w.schritte.join()}>
              <p className="anteil">{prozent(w.anzahl / a.vorgaenge)}</p>
              <p className="weg">
                {w.schritte.map((s, i) => {
                  const nochmal = gesehen.has(s);
                  gesehen.add(s);
                  return <span key={i}>{nochmal ? <mark>{s} noch einmal</mark> : s}{i < w.schritte.length - 1 && <span aria-hidden="true"> → </span>}</span>;
                })}
              </p>
              <p className="wegdauer">{dauer(w.dauer)}</p>
            </li>
          );
        })}
      </ol>
      {rest.length > 0 && <p className="leise">Dazu {rest.length === 1 ? "ein seltenerer Weg" : `${rest.length} seltenere Wege`} mit zusammen {rest.reduce((n, w) => n + w.anzahl, 0)} Vorgängen</p>}
      <Sql titel="Die SQL-Abfrage dahinter" text={ABFRAGEN.wege} />
    </section>
  );
}
