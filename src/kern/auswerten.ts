import type { Database, SqlJsStatic } from "sql.js";
import dauerSql from "./abfragen/dauer.sql?raw";
import schritteSql from "./abfragen/schritte.sql?raw";
import vorbereiten from "./abfragen/vorbereiten.sql?raw";
import wegeSql from "./abfragen/wege.sql?raw";
import type { Ereignis } from "./ereignis";

export type Schritt = {
  name: string; anzahl: number; personen: number; wartenSumme: number; anteil: number; warten: number; arbeit: number;
};
export type Weg = { schritte: string[]; anzahl: number; dauer: number };
export type Auswertung = { vorgaenge: number; dauer: number; schritte: Schritt[]; wege: Weg[]; engpass: Schritt | null };

/** Die Abfragen, so wie sie laufen. Die Oberfläche zeigt sie zum Nachlesen. */
export const ABFRAGEN = { vorbereiten, schritte: schritteSql, wege: wegeSql, dauer: dauerSql };

function frage(db: Database, sql: string): Record<string, number | string>[] {
  const [ergebnis] = db.exec(sql);
  return (ergebnis?.values ?? []).map((zeile) =>
    Object.fromEntries(ergebnis!.columns.map((spalte, i) => [spalte, zeile[i] as number | string])));
}

/** Legt die Tabelle in eine SQLite-Datenbank im Arbeitsspeicher und wertet sie dort aus. */
export function werteAus(sql: SqlJsStatic, ereignisse: Ereignis[]): Auswertung {
  const db = new sql.Database();
  try {
    db.run("CREATE TABLE ereignis (vorgang TEXT, schritt TEXT, beginn INTEGER, ende INTEGER, person TEXT)");
    db.run("BEGIN");
    const zeile = db.prepare("INSERT INTO ereignis VALUES (?, ?, ?, ?, ?)");
    for (const e of ereignisse) zeile.run([e.vorgang, e.schritt, e.beginn, e.ende, e.person]);
    zeile.free();
    db.run("COMMIT");
    db.run(vorbereiten);

    const schritte = frage(db, schritteSql).map((s): Schritt => ({
      name: String(s.schritt), anzahl: Number(s.anzahl), personen: Number(s.personen), wartenSumme: Number(s.warten_summe),
      anteil: Number(s.anteil), warten: Number(s.warten_median), arbeit: Number(s.arbeit_median),
    }));
    const [dauer] = frage(db, dauerSql);
    const schlimmster = [...schritte].sort((a, b) => b.wartenSumme - a.wartenSumme)[0];
    return {
      vorgaenge: Number(dauer?.vorgaenge ?? 0),
      dauer: Number(dauer?.dauer_median ?? 0),
      schritte,
      wege: frage(db, wegeSql).map((w) => ({ schritte: String(w.weg).split("\u001f"), anzahl: Number(w.anzahl), dauer: Number(w.dauer) })),
      engpass: schlimmster && schlimmster.wartenSumme > 0 ? schlimmster : null,
    };
  } finally {
    db.close();
  }
}
