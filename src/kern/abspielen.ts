import { jeVorgang, type Ereignis } from "./ereignis";
import type { Kalender } from "./kalender";

/** Ein Aufenthalt in einer Röhre: rein, Arbeit beginnt, raus. Alles in Arbeitszeit, damit Nächte nicht langweilen. */
export type Halt = { roehre: number; rein: number; ab: number; raus: number; reinUhr: number };
export type Film = { laeufe: Halt[][]; von: number; bis: number; /** Offene Vorgänge über die Zeit */ kurve: number[]; meiste: number };

const PUNKTE = 160;

export function dreheFilm(ereignisse: Ereignis[], schritte: string[], kalender: Kalender): Film {
  const nummer = new Map(schritte.map((s, i) => [s, i]));
  const laeufe: Halt[][] = [];
  const wechsel: [zeit: number, roehre: number, plus: number][] = [];
  let von = Infinity;
  let bis = -Infinity;
  for (const verlauf of jeVorgang(ereignisse).values()) {
    const lauf: Halt[] = [];
    let davor = verlauf[0]!.beginn;
    for (const e of verlauf) {
      const roehre = nummer.get(e.schritt);
      if (roehre !== undefined) {
        const halt = { roehre, rein: kalender.arbeitszeit(davor), ab: kalender.arbeitszeit(e.beginn), raus: kalender.arbeitszeit(e.ende), reinUhr: davor };
        lauf.push(halt);
        wechsel.push([halt.rein, roehre, 1], [halt.raus, roehre, -1]);
        von = Math.min(von, halt.rein);
        bis = Math.max(bis, halt.raus);
      }
      davor = Math.max(davor, e.ende);
    }
    if (lauf.length > 0) laeufe.push(lauf);
  }

  wechsel.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  const stand = schritte.map(() => 0);
  const kurve: number[] = [];
  let meiste = 0;
  let offen = 0;
  let i = 0;
  for (let p = 0; p <= PUNKTE; p++) {
    const zeit = von + ((bis - von) * p) / PUNKTE;
    for (; i < wechsel.length && wechsel[i]![0] <= zeit; i++) {
      const [, roehre, plus] = wechsel[i]!;
      stand[roehre]! += plus;
      offen += plus;
      meiste = Math.max(meiste, stand[roehre]!);
    }
    kurve.push(Math.max(0, offen));
  }
  return { laeufe, von, bis: Math.max(bis, von + 1), kurve, meiste };
}
