import type { Ereignis, Protokoll } from "./ereignis";

export class Lesefehler extends Error {}

export type Feld = "vorgang" | "schritt" | "beginn" | "ende" | "person";
export type Zuordnung = Record<Feld, number>;
export type Tabelle = { kopf: string[]; zeilen: string[][] };

const MAX_ZEILEN = 100_000;

/** Liest CSV mit Komma, Semikolon oder Tab, auch mit Anführungszeichen und Umbrüchen im Feld. */
export function leseCsv(text: string): Tabelle {
  const roh = text.replace(/^\ufeff/, "");
  const erste = roh.slice(0, roh.search(/\r?\n|$/));
  const trenner = [";", "\t", ","].sort((a, b) => erste.split(b).length - erste.split(a).length)[0]!;
  const zeilen: string[][] = [];
  let zeile: string[] = [];
  let feld = "";
  let zitat = false;
  const feldZu = () => { zeile.push(feld.trim()); feld = ""; };
  const zeileZu = () => { feldZu(); if (zeile.some(Boolean)) zeilen.push(zeile); zeile = []; };
  for (let i = 0; i < roh.length; i++) {
    const z = roh[i]!;
    if (zitat) {
      if (z !== '"') feld += z;
      else if (roh[i + 1] === '"') { feld += '"'; i++; }
      else zitat = false;
    } else if (z === '"' && !feld.trim()) { zitat = true; feld = ""; }
    else if (z === trenner) feldZu();
    else if (z === "\n") zeileZu();
    else if (z !== "\r") feld += z;
  }
  zeileZu();
  const [kopf, ...rest] = zeilen;
  if (!kopf || kopf.length < 3 || rest.length === 0) {
    throw new Lesefehler("Das ist keine Tabelle mit mindestens drei Spalten: Vorgang, Schritt und Zeitpunkt");
  }
  if (rest.length > MAX_ZEILEN) throw new Lesefehler("Die Tabelle hat mehr als 100.000 Zeilen");
  return { kopf, zeilen: rest };
}

/**
 * Deutsche (24.12.2026 13:05) und internationale (2026-12-24T13:05) Schreibweise.
 * Alles wird als UTC behandelt, damit die Zeitumstellung keine Stunde erfindet.
 */
export function leseZeit(text: string): number | null {
  const uhr = String.raw`(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,]\d+)?)?)?`;
  const de = new RegExp(String.raw`^(\d{1,2})\.(\d{1,2})\.(\d{4})${uhr}`).exec(text);
  const iso = new RegExp(String.raw`^(\d{4})-(\d{2})-(\d{2})${uhr}`).exec(text);
  const [, a, b, c, h = "0", m = "0", s = "0"] = de ?? iso ?? [];
  if (!a) return null;
  const [jahr, monat, tag] = (de ? [c, b, a] : [a, b, c]).map(Number) as [number, number, number];
  const zeit = Date.UTC(jahr, monat - 1, tag, Number(h), Number(m), Number(s));
  // 31.02. würde sonst still zum 3. März
  return new Date(zeit).getUTCDate() === tag && Number(h) < 24 && Number(m) < 60 ? zeit : null;
}

const NAMEN: Record<Feld, RegExp> = {
  vorgang: /^(vorgang|fall|case|ticket|auftrag|bestellung|id\b)|(vorgangs?|auftrags?|ticket|case|fall)[\s_-]?(nr|nummer|id)/i,
  schritt: /schritt|aktivit|activity|status|aufgabe|task|event|t[äa]tigkeit/i,
  beginn: /beginn|start|von\b|zeitpunkt|zeitstempel|timestamp|datum|date|time/i,
  ende: /ende|\bend\b|end[\s_-]?(time|date)|complete|abschluss|fertig|bis\b/i,
  person: /bearbeit|person|mitarbeit|user|resource|ressource|name|team/i,
};

/** Rät die Spalten aus ihren Überschriften und bei Zeiten auch aus dem Inhalt. -1 heißt: nicht gefunden. */
export function ordneZu({ kopf, zeilen }: Tabelle): Zuordnung {
  const vergeben = new Set<number>();
  const probe = zeilen.slice(0, 50);
  const istZeit = kopf.map((_, i) => probe.filter((z) => leseZeit(z[i] ?? "") !== null).length > probe.length * 0.6);
  const suche = (feld: Feld, zeit: boolean) => {
    const passt = (i: number) => !vergeben.has(i) && istZeit[i] === zeit;
    let i = kopf.findIndex((k, n) => passt(n) && NAMEN[feld].test(k));
    if (i < 0 && feld === "beginn") i = kopf.findIndex((_, n) => passt(n));
    if (i >= 0) vergeben.add(i);
    return i;
  };
  // Die Reihenfolge zählt: "Ende" zuerst, sonst nähme "Beginn" jede Zeitspalte
  const ende = suche("ende", true);
  const beginn = suche("beginn", true);
  // Nur eine Zeitspalte: Dann ist sie der Zeitpunkt, egal wie sie heißt
  const eine = beginn < 0;
  const schritt = suche("schritt", false);
  const vorgang = suche("vorgang", false);
  return { vorgang, schritt, beginn: eine ? ende : beginn, ende: eine ? -1 : ende, person: suche("person", false) };
}

export const vollstaendig = (z: Zuordnung) => z.vorgang >= 0 && z.schritt >= 0 && z.beginn >= 0;

export function alsProtokoll({ zeilen }: Tabelle, z: Zuordnung): Protokoll {
  const ereignisse: Ereignis[] = [];
  for (const zeile of zeilen) {
    const vorgang = zeile[z.vorgang];
    const schritt = zeile[z.schritt];
    const beginn = leseZeit(zeile[z.beginn] ?? "");
    const ende = z.ende >= 0 ? leseZeit(zeile[z.ende] ?? "") : beginn;
    if (!vorgang || !schritt || beginn === null || ende === null || ende < beginn) continue;
    ereignisse.push({ vorgang, schritt, beginn, ende, person: (z.person >= 0 && zeile[z.person]) || null });
  }
  if (ereignisse.length === 0) throw new Lesefehler("In keiner Zeile stehen Vorgang, Schritt und ein lesbares Datum zusammen");
  if (new Set(ereignisse.map((e) => e.vorgang)).size === ereignisse.length) {
    throw new Lesefehler("Jeder Vorgang kommt nur einmal vor. Für einen Ablauf braucht es mehrere Schritte je Vorgang");
  }
  return {
    ereignisse,
    hatEnde: z.ende >= 0,
    hatPerson: ereignisse.every((e) => e.person !== null),
    uebersprungen: zeilen.length - ereignisse.length,
  };
}
