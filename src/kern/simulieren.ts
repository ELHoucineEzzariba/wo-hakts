import { jeVorgang, type Ereignis } from "./ereignis";
import type { Kalender } from "./kalender";

type Auftrag = { zeit: number; nr: number; vorgang: string; fertig?: { schritt: string; person: number } };

/** Kleine Halde, damit immer das nächste Ereignis zuerst kommt. */
class Halde {
  private inhalt: Auftrag[] = [];
  private vor = (a: Auftrag, b: Auftrag) => a.zeit < b.zeit || (a.zeit === b.zeit && a.nr < b.nr);
  rein(a: Auftrag) {
    const h = this.inhalt;
    h.push(a);
    for (let i = h.length - 1; i > 0;) {
      const oben = (i - 1) >> 1;
      if (!this.vor(h[i]!, h[oben]!)) break;
      [h[i], h[oben]] = [h[oben]!, h[i]!];
      i = oben;
    }
  }
  raus(): Auftrag | undefined {
    const h = this.inhalt;
    const erstes = h[0];
    const letztes = h.pop();
    if (h.length > 0 && letztes) {
      h[0] = letztes;
      for (let i = 0; ;) {
        let klein = i;
        for (const k of [2 * i + 1, 2 * i + 2]) if (k < h.length && this.vor(h[k]!, h[klein]!)) klein = k;
        if (klein === i) break;
        [h[i], h[klein]] = [h[klein]!, h[i]!];
        i = klein;
      }
    }
    return erstes;
  }
}

/**
 * Spielt dieselben Vorgänge noch einmal durch, aber mit einer anderen Zahl von Leuten je Schritt.
 * Eingang, Weg und Arbeitsdauer jedes Vorgangs bleiben wie in den Daten, nur das Warten ergibt
 * sich neu: Wer zuerst kommt, ist zuerst dran, und jeder Schritt hat seine eigenen Leute.
 */
export function simuliere(ereignisse: Ereignis[], kalender: Kalender, leute: Map<string, number>): Ereignis[] {
  const halde = new Halde();
  const wege = new Map<string, { schritt: string; dauer: number }[]>();
  const schlangen = new Map([...leute.keys()].map((s) => [s, [] as string[]]));
  const frei = new Map([...leute].map(([s, n]) => [s, Array.from({ length: n }, (_, i) => i + 1)]));
  const ergebnis: Ereignis[] = [];
  let nr = 0;

  for (const [vorgang, verlauf] of jeVorgang(ereignisse)) {
    wege.set(vorgang, verlauf.map((e) => ({ schritt: e.schritt, dauer: kalender.arbeitszeit(e.ende) - kalender.arbeitszeit(e.beginn) })));
    halde.rein({ zeit: kalender.arbeitszeit(verlauf[0]!.beginn), nr: nr++, vorgang });
  }

  const platz = new Map<string, number>();
  const beginne = (schritt: string, zeit: number) => {
    const schlange = schlangen.get(schritt)!;
    const bereit = frei.get(schritt)!;
    while (bereit.length > 0 && schlange.length > 0) {
      const vorgang = schlange.shift()!;
      const person = bereit.shift()!;
      const stelle = platz.get(vorgang) ?? 0;
      const { dauer } = wege.get(vorgang)![stelle]!;
      platz.set(vorgang, stelle + 1);
      const beginn = kalender.uhrzeit(zeit);
      ergebnis.push({
        vorgang, schritt, beginn, person: `${schritt} ${person}`,
        ende: dauer > 0 ? Math.max(beginn, kalender.uhrzeit(zeit + dauer, true)) : beginn,
      });
      halde.rein({ zeit: zeit + dauer, nr: nr++, vorgang, fertig: { schritt, person } });
    }
  };

  for (let a = halde.raus(); a; a = halde.raus()) {
    if (a.fertig) {
      frei.get(a.fertig.schritt)!.push(a.fertig.person);
      beginne(a.fertig.schritt, a.zeit);
    }
    const naechster = wege.get(a.vorgang)![platz.get(a.vorgang) ?? 0];
    if (naechster) {
      schlangen.get(naechster.schritt)!.push(a.vorgang);
      beginne(naechster.schritt, a.zeit);
    }
  }
  return ergebnis;
}
