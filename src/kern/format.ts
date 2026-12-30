import { STUNDE, TAG } from "./ereignis";

const zahl = (wert: number, stellen: number) => wert.toLocaleString("de-DE", { maximumFractionDigits: stellen });

/** Dauer in der Einheit, in der man sie sagen würde. */
export function dauer(ms: number): string {
  if (ms < 60_000) return "0 Minuten";
  if (ms < STUNDE) return `${zahl(ms / 60_000, 0)} Minuten`;
  if (ms < TAG) return zahl(ms / STUNDE, 1) === "1" ? "1 Stunde" : `${zahl(ms / STUNDE, 1)} Stunden`;
  return zahl(ms / TAG, 1) === "1" ? "1 Tag" : `${zahl(ms / TAG, 1)} Tage`;
}

export const prozent = (anteil: number) => (anteil > 0 && anteil < 0.01 ? "unter 1 %" : `${zahl(anteil * 100, 0)} %`);
export const leute = (n: number) => (n === 1 ? "1 Person" : `${n} Personen`);

const TAGE = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
export const datum = (zeit: number) => TAGE.format(zeit);
