import initSqlJs, { type SqlJsStatic } from "sql.js";
import { beforeAll, describe, expect, it } from "vitest";
import bestellungen from "../beispiele/bestellungen.csv?raw";
import erwartet from "../beispiele/erwartet.json";
import reklamationen from "../beispiele/reklamationen.csv?raw";
import { werteAus } from "./auswerten";
import { STUNDE, TAG, type Ereignis } from "./ereignis";
import { Kalender } from "./kalender";
import { simuliere } from "./simulieren";
import { alsProtokoll, leseCsv, Lesefehler, leseZeit, ordneZu } from "./tabelle";

let sql: SqlJsStatic;
beforeAll(async () => { sql = await initSqlJs(); });

const lese = (csv: string) => { const t = leseCsv(csv); return alsProtokoll(t, ordneZu(t)); };
const zeit = (text: string) => leseZeit(text)!;
const ereignis = (vorgang: string, schritt: string, beginn: string, ende: string): Ereignis =>
  ({ vorgang, schritt, beginn: zeit(beginn), ende: zeit(ende), person: "A" });

describe("Tabelle lesen", () => {
  it("versteht Trenner, Anführungszeichen und Umbrüche", () => {
    expect(leseCsv('\ufeffa;b;c\r\n"x;1";"sagt ""ja""";"zwei\nZeilen"\r\n\r\n').zeilen).toEqual([["x;1", 'sagt "ja"', "zwei\nZeilen"]]);
    expect(leseCsv("a,b,c\n1,2,3").zeilen).toEqual([["1", "2", "3"]]);
    expect(leseCsv("a\tb\tc\n1\t2\t3").kopf).toEqual(["a", "b", "c"]);
  });
  it.each([
    ["24.12.2026 13:05", Date.UTC(2026, 11, 24, 13, 5)], ["2026-12-24T13:05:09", Date.UTC(2026, 11, 24, 13, 5, 9)],
    ["4.1.2026", Date.UTC(2026, 0, 4)], ["31.02.2026", null], ["12:30", null], ["", null],
  ])("liest die Zeit %s", (text, soll) => expect(leseZeit(text)).toBe(soll));
  it.each([
    [["Vorgang", "Schritt", "Beginn", "Ende", "Bearbeitet von"], [0, 1, 2, 3, 4]],
    [["user", "end", "start", "activity", "case_id"], [4, 3, 2, 1, 0]],
  ])("erkennt die Spalten %s", (kopf, soll) => {
    const zeile = kopf.map((k) => (/beginn|ende|start|end/i.test(k) ? "01.01.2026 10:00" : "x"));
    const z = ordneZu({ kopf, zeilen: [zeile] });
    expect([z.vorgang, z.schritt, z.beginn, z.ende, z.person]).toEqual(soll);
  });
  it("kommt mit einer einzigen Zeitspalte aus", () => {
    const p = lese("Ticket,Status,Abschluss\n1,Neu,2026-01-05\n1,Fertig,2026-01-07\n2,Neu,kaputt");
    expect(p).toMatchObject({ hatEnde: false, hatPerson: false, uebersprungen: 1 });
    expect(p.ereignisse).toHaveLength(2);
  });
  it.each([["", "drei Spalten"], ["a;b\n1;2", "drei Spalten"], ["Vorgang;Schritt;Beginn\n1;A;01.01.2026\n2;A;01.01.2026", "nur einmal"], ["Vorgang;Schritt;Beginn\n1;A;gestern", "lesbares Datum"]])(
    "erklärt, was fehlt (%#)", (csv, grund) => {
      expect(() => alsProtokoll(leseCsv(csv), { vorgang: 0, schritt: 1, beginn: 2, ende: -1, person: -1 })).toThrow(grund);
      expect(() => alsProtokoll(leseCsv(csv), { vorgang: 0, schritt: 1, beginn: 2, ende: -1, person: -1 })).toThrow(Lesefehler);
    });
});

describe("Auswerten mit SQL", () => {
  it.each([["bestellungen.csv", bestellungen], ["reklamationen.csv", reklamationen]] as const)(
    "%s: SQL und Python kommen auf dieselben Zahlen", (name, csv) => {
      const soll = erwartet[name];
      const ist = werteAus(sql, lese(csv).ereignisse);
      expect(ist.vorgaenge).toBe(soll.vorgaenge);
      expect(ist.dauer / STUNDE).toBeCloseTo(soll.dauerMedian, 3);
      expect(ist.wege).toHaveLength(soll.varianten);
      expect(ist.wege[0]!.anzahl).toBe(soll.haeufigste);
      expect(ist.schritte).toHaveLength(Object.keys(soll.schritte).length);
      for (const s of ist.schritte) {
        const e = (soll.schritte as Record<string, { anzahl: number; wartenMedian: number; arbeitMedian: number; anteil: number }>)[s.name]!;
        expect(s.anzahl).toBe(e.anzahl);
        expect(s.warten / STUNDE).toBeCloseTo(e.wartenMedian, 3);
        expect(s.arbeit / STUNDE).toBeCloseTo(e.arbeitMedian, 3);
        expect(s.anteil).toBeCloseTo(e.anteil, 5);
      }
    });
  it("findet den Engpass und die richtige Reihenfolge", () => {
    const a = werteAus(sql, lese(bestellungen).ereignisse);
    expect(a.engpass?.name).toBe("Freigabe");
    expect(a.schritte.map((s) => s.name)).toEqual(["Bedarf melden", "Angebot einholen", "Freigabe", "Bestellen", "Rechnung prüfen", "Bezahlen"]);
  });
  it("zählt Überlappung nicht als negatives Warten", () => {
    const a = werteAus(sql, [ereignis("1", "A", "2026-01-05 08:00", "2026-01-05 12:00"), ereignis("1", "B", "2026-01-05 10:00", "2026-01-05 11:00")]);
    expect(a.engpass).toBeNull();
    expect(a.schritte.map((s) => s.warten)).toEqual([0, 0]);
  });
});

describe("Kalender", () => {
  const k = new Kalender([1, 2, 3, 4, 5], 8 * STUNDE, 17 * STUNDE);
  it("überspringt Nacht und Wochenende", () => {
    // Freitag 16 Uhr bis Montag 9 Uhr sind zwei Arbeitsstunden
    expect(k.arbeitszeit(zeit("2026-12-14 09:00")) - k.arbeitszeit(zeit("2026-12-11 16:00"))).toBe(2 * STUNDE);
    expect(k.arbeitszeit(zeit("2026-12-12 12:00"))).toBe(k.arbeitszeit(zeit("2026-12-11 17:00")));
  });
  it("findet zurück zur Uhrzeit", () => {
    for (const t of ["2026-12-11 08:00", "2026-12-14 16:59", "2026-12-16 11:30"]) expect(k.uhrzeit(k.arbeitszeit(zeit(t)))).toBe(zeit(t));
    expect(k.uhrzeit(k.arbeitszeit(zeit("2026-12-11 17:00")), true)).toBe(zeit("2026-12-11 17:00"));
    expect(k.uhrzeit(k.arbeitszeit(zeit("2026-12-11 17:00")))).toBe(zeit("2026-12-14 08:00"));
  });
  it("liest die Arbeitszeit aus den Daten", () => {
    const aus = Kalender.aus(lese(bestellungen).ereignisse);
    expect([aus.tage, aus.von / STUNDE, aus.bis / STUNDE]).toEqual([[1, 2, 3, 4, 5], 8, 17]);
    expect(Kalender.aus([ereignis("1", "A", "2026-01-05", "2026-01-05")]).proTag).toBe(TAG);
  });
});

describe("Simulation", () => {
  const { ereignisse } = lese(bestellungen);
  const kalender = Kalender.aus(ereignisse);
  const heute = () => new Map(werteAus(sql, ereignisse).schritte.map((s) => [s.name, s.personen]));

  it.each([bestellungen, reklamationen])("trifft mit den echten Leuten die echte Dauer auf 5 Prozent genau (%#)", (csv) => {
    const echt = lese(csv).ereignisse;
    const vorher = werteAus(sql, echt);
    const nachher = werteAus(sql, simuliere(echt, Kalender.aus(echt), new Map(vorher.schritte.map((s) => [s.name, s.personen]))));
    expect(Math.abs(nachher.dauer / vorher.dauer - 1)).toBeLessThan(0.05);
  });
  it("verliert keinen Schritt und ändert keine Wege", () => {
    const neu = simuliere(ereignisse, kalender, heute());
    expect(neu).toHaveLength(ereignisse.length);
    expect(werteAus(sql, neu).wege.map((w) => [w.schritte, w.anzahl]).sort()).toEqual(werteAus(sql, ereignisse).wege.map((w) => [w.schritte, w.anzahl]).sort());
  });
  it("lässt nie mehr Leute gleichzeitig arbeiten, als da sind", () => {
    const neu = simuliere(ereignisse, kalender, heute()).filter((e) => e.schritt === "Freigabe").sort((a, b) => a.beginn - b.beginn);
    neu.slice(1).forEach((e, i) => expect(e.beginn).toBeGreaterThanOrEqual(neu[i]!.ende));
  });
  it("verschiebt den Engpass, wenn die Freigabe eine Person mehr bekommt", () => {
    const vorher = werteAus(sql, simuliere(ereignisse, kalender, heute()));
    const nachher = werteAus(sql, simuliere(ereignisse, kalender, heute().set("Freigabe", 2)));
    expect(nachher.dauer).toBeLessThan(vorher.dauer * 0.8);
    expect(nachher.engpass?.name).toBe("Rechnung prüfen");
  });
});
