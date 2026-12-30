import { STUNDE, TAG, type Ereignis } from "./ereignis";

const MINUTE = 60_000;

/**
 * Rechnet zwischen Uhrzeit und Arbeitszeit um. In Arbeitszeit folgt auf Freitag 17 Uhr
 * direkt Montag 8 Uhr, so kann die Simulation ohne Nächte und Wochenenden rechnen.
 */
export class Kalender {
  private readonly woche: number[];

  /** tage: Wochentage mit Arbeit, 0 ist Sonntag. von und bis: Uhrzeit in Millisekunden. */
  constructor(readonly tage: number[], readonly von: number, readonly bis: number) {
    // Der 1.1.1970 war ein Donnerstag. Hier stehen die Arbeitstage eines Blocks ab Donnerstag
    this.woche = Array.from({ length: 7 }, (_, i) => i).filter((i) => tage.includes((i + 4) % 7));
  }

  /** Liest Arbeitstage und Arbeitszeit aus den Daten, einzelne Ausreißer zählen nicht. */
  static aus(ereignisse: Ereignis[]): Kalender {
    const zeiten = ereignisse.map((e) => e.beginn);
    const proTag = Array.from({ length: 7 }, (_, t) => zeiten.filter((z) => new Date(z).getUTCDay() === t).length);
    const tage = proTag.flatMap((n, t) => (n > zeiten.length * 0.02 ? [t] : []));
    const uhr = (werte: number[], anteil: number) => {
      const sortiert = werte.map((w) => w % TAG).sort((a, b) => a - b);
      return sortiert[Math.min(sortiert.length - 1, Math.floor(sortiert.length * anteil))]!;
    };
    const von = Math.floor(uhr(zeiten, 0.01) / STUNDE) * STUNDE;
    const bis = Math.ceil(uhr(ereignisse.map((e) => e.ende), 0.99) / STUNDE) * STUNDE;
    return bis - von >= STUNDE ? new Kalender(tage, von, bis) : new Kalender(tage, 0, TAG);
  }

  get proTag() { return this.bis - this.von; }

  /** Arbeitszeit seit 1970. Nachts und am Wochenende bleibt sie stehen. */
  arbeitszeit(zeit: number): number {
    const tag = Math.floor(zeit / TAG);
    const block = Math.floor(tag / 7);
    const imBlock = tag - block * 7;
    const davor = block * this.woche.length + this.woche.filter((t) => t < imBlock).length;
    const heute = this.woche.includes(imBlock) ? Math.min(Math.max(zeit - tag * TAG - this.von, 0), this.proTag) : 0;
    return davor * this.proTag + heute;
  }

  /** Zurück zur Uhrzeit. An der Grenze zweier Tage gilt der Feierabend, wenn etwas endet, sonst der Morgen. */
  uhrzeit(arbeit: number, istEnde = false): number {
    let tage = Math.floor(arbeit / this.proTag);
    let rest = arbeit - tage * this.proTag;
    if (istEnde && rest < MINUTE / 1000) { tage -= 1; rest = this.proTag; }
    const block = Math.floor(tage / this.woche.length);
    const tag = block * 7 + this.woche[tage - block * this.woche.length]!;
    return tag * TAG + this.von + rest;
  }
}
