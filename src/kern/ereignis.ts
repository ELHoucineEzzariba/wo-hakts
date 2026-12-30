/** Eine Zeile der Tabelle: Wer hat wann an welchem Vorgang was getan? Zeiten in Millisekunden. */
export type Ereignis = { vorgang: string; schritt: string; beginn: number; ende: number; person: string | null };

/** Eine ganze Tabelle. Ohne Endzeiten lässt sich Warten nicht von Arbeiten trennen. */
export type Protokoll = { ereignisse: Ereignis[]; hatEnde: boolean; hatPerson: boolean; uebersprungen: number };

export const STUNDE = 3_600_000;
export const TAG = 24 * STUNDE;

/** Verläufe je Vorgang, nach Beginn sortiert. */
export function jeVorgang(ereignisse: Ereignis[]): Map<string, Ereignis[]> {
  const verlaeufe = new Map<string, Ereignis[]>();
  for (const e of ereignisse) {
    const verlauf = verlaeufe.get(e.vorgang);
    if (verlauf) verlauf.push(e);
    else verlaeufe.set(e.vorgang, [e]);
  }
  for (const v of verlaeufe.values()) v.sort((a, b) => a.beginn - b.beginn || a.ende - b.ende);
  return verlaeufe;
}
