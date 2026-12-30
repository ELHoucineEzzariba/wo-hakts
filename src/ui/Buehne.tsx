import { useEffect, useRef } from "react";
import type { Film } from "../kern/abspielen";
import { STUNDE } from "../kern/ereignis";
import type { Kalender } from "../kern/kalender";

type Murmel = { halt: number; spalte: number; x: number; y: number; tempo: number; flug: number; vonX: number; vonY: number; da: boolean };
type Props = {
  film: Film; roehren: number; engpass: number; kalender: Kalender; ruhig: boolean;
  /** So viele Murmeln müssen in eine Röhre passen, auch wenn sich der Ablauf ändert. */
  platzFuer: number;
  /** Nach so vielen Millisekunden Liegen ist eine Murmel ganz orange. */
  altAb: number;
  uhr: React.RefObject<{ zeit: number; laeuft: boolean }>;
  onBild: (anzahl: number[], zeit: number) => void;
};

const FILMDAUER = 80; // Sekunden für den ganzen Zeitraum
const FLUGDAUER = 0.6;
const FARBEN = [[13, 84, 104], [255, 197, 49], [255, 83, 36]] as const;

function farbe(alter: number): string {
  const a = Math.min(Math.max(alter, 0), 1) * 2;
  const i = Math.min(Math.floor(a), 1);
  const mische = (k: 0 | 1 | 2) => Math.round(FARBEN[i]![k] + (FARBEN[i + 1]![k] - FARBEN[i]![k]) * (a - i));
  return `rgb(${mische(0)} ${mische(1)} ${mische(2)})`;
}

/**
 * Wählt die Murmelgröße so, dass die vollste Röhre gerade noch reicht. Die Spalten stehen
 * versetzt, dadurch passen sie enger zusammen als nebeneinander.
 */
function passe(breite: number, hoehe: number, anzahl: number) {
  for (let r = 17; ; r -= 0.5) {
    const spalten = Math.max(1, Math.floor((breite - 2 * r) / (r * Math.sqrt(3))) + 1);
    const jeSpalte = Math.floor((hoehe - r) / (2 * r));
    if (spalten * jeSpalte >= anzahl || r <= 2.5) return { r, spalten, buendel: Math.max(1, Math.ceil(anzahl / (spalten * jeSpalte))) };
  }
}

export function Buehne({ film, roehren, engpass, kalender, ruhig, platzFuer, altAb, uhr, onBild }: Props) {
  const leinwand = useRef<HTMLCanvasElement>(null);
  const murmeln = useRef<Murmel[]>([]);
  const melde = useRef(onBild);
  useEffect(() => { melde.current = onBild; });

  useEffect(() => {
    const canvas = leinwand.current!;
    const stift = canvas.getContext("2d")!;
    let breite = 0;
    let hoehe = 0;
    let bild = 0;
    let letzte = performance.now();
    let gemeldet = 0;
    const sieht = new ResizeObserver(([e]) => {
      breite = e!.contentRect.width;
      hoehe = e!.contentRect.height;
      const dichte = Math.min(devicePixelRatio, 2);
      canvas.width = breite * dichte;
      canvas.height = hoehe * dichte;
      stift.setTransform(dichte, 0, 0, dichte, 0, 0);
      if (ruhig) zeichne(performance.now());
    });
    if (murmeln.current.length !== film.laeufe.length) {
      murmeln.current = film.laeufe.map(() => ({ halt: -1, spalte: -1, x: 0, y: 0, tempo: 0, flug: 1, vonX: 0, vonY: 0, da: false }));
    }

    function zeichne(jetzt: number) {
      if (breite < roehren * 10) return; // noch nicht ausgemessen
      const dt = Math.min((jetzt - letzte) / 1000, 0.05);
      letzte = jetzt;
      const u = uhr.current;
      if (u.laeuft) {
        u.zeit += (dt / FILMDAUER) * (film.bis - film.von);
        if (u.zeit >= film.bis) { u.zeit = film.bis; u.laeuft = false; }
      }
      const zeit = Math.min(Math.max(u.zeit, film.von), film.bis);
      const echt = kalender.uhrzeit(zeit);

      const feld = breite / roehren;
      const rohr = Math.min(feld * 0.72, 148);
      const oben = 76;
      const boden = hoehe - 6;
      const { r, spalten, buendel } = passe(rohr - 6, boden - oben - 10, platzFuer);
      const links = (i: number) => feld * (i + 0.5) - rohr / 2;

      // Wer liegt gerade wo? Die Ältesten liegen unten
      const inhalt: number[][] = Array.from({ length: roehren }, () => []);
      film.laeufe.forEach((lauf, n) => {
        const m = murmeln.current[n]!;
        let halt = lauf.findIndex((h) => zeit < h.raus && zeit >= h.rein);
        if (halt < 0) halt = zeit >= lauf.at(-1)!.raus ? lauf.length : zeit < lauf[0]!.rein ? -1 : Math.max(0, m.halt);
        if (halt !== m.halt) {
          const war = m.da;
          m.vonX = war ? m.x : halt >= lauf.length ? breite + 20 : -20;
          m.vonY = war ? m.y : oben;
          m.flug = ruhig ? 1 : 0;
          m.da = war || (halt >= 0 && halt < lauf.length);
          m.halt = halt;
          m.spalte = -1;
          m.tempo = 0;
        }
        const h = lauf[halt];
        if (h) inhalt[h.roehre]!.push(n);
      });
      const anzahl = inhalt.map((i) => i.length);

      stift.clearRect(0, 0, breite, hoehe);
      for (let i = 0; i < roehren; i++) {
        stift.beginPath();
        stift.moveTo(links(i), oben);
        stift.lineTo(links(i), boden - 20);
        stift.arcTo(links(i), boden, links(i) + 20, boden, 20);
        stift.arcTo(links(i) + rohr, boden, links(i) + rohr, boden - 20, 20);
        stift.lineTo(links(i) + rohr, oben);
        stift.fillStyle = "rgb(255 255 255 / 0.5)";
        stift.fill();
        stift.lineWidth = i === engpass ? 5 : 2;
        stift.strokeStyle = "#0b2b36";
        stift.stroke();
      }

      // Jede Murmel behält ihre Spalte und fällt nur nach unten nach
      const ziele = new Map<number, [number, number]>();
      inhalt.forEach((liste, i) => {
        const rein = (n: number) => film.laeufe[n]![murmeln.current[n]!.halt]!.rein;
        const gezeigt = liste.filter((n) => n % buendel === 0).sort((a, b) => rein(a) - rein(b) || a - b);
        const hoch = Array.from({ length: spalten }, () => 0);
        for (const n of gezeigt) {
          const m = murmeln.current[n]!;
          if (m.spalte >= 0 && m.spalte < spalten) hoch[m.spalte]!++;
        }
        for (const n of gezeigt) {
          const m = murmeln.current[n]!;
          if (m.spalte >= 0 && m.spalte < spalten) continue;
          m.spalte = hoch.indexOf(Math.min(...hoch));
          hoch[m.spalte]!++;
        }
        const rand = (rohr - 2 * r - (spalten - 1) * r * Math.sqrt(3)) / 2 + r;
        const lage = Array.from({ length: spalten }, () => 0);
        for (const n of gezeigt) {
          const { spalte } = murmeln.current[n]!;
          ziele.set(n, [links(i) + rand + spalte * r * Math.sqrt(3), boden - 5 - r - lage[spalte]!++ * 2 * r - (spalte % 2) * r]);
        }
      });

      film.laeufe.forEach((lauf, n) => {
        const m = murmeln.current[n]!;
        if (!m.da) return;
        const ziel = ziele.get(n);
        const drin = m.halt >= 0 && m.halt < lauf.length;
        if (drin && !ziel) return; // liegt im Bündel einer anderen Murmel
        const [zx, zy] = ziel ?? [m.halt < 0 ? -30 : breite + 30, oben];
        if (m.flug < 1) {
          m.flug = Math.min(1, m.flug + dt / FLUGDAUER);
          const f = m.flug;
          // Erst hoch über den Rand, dann hinüber, dann hinunter. Sonst ginge es quer durchs Glas
          const quer = Math.min(Math.max((f - 0.25) / 0.45, 0), 1);
          const rand = oben - r - 6;
          m.x = m.vonX + (zx - m.vonX) * quer * quer * (3 - 2 * quer);
          m.y = f < 0.25 ? m.vonY + (rand - m.vonY) * (1 - (1 - f / 0.25) ** 2)
            : f < 0.7 ? rand - Math.sin(quer * Math.PI) * (rand - r - 4)
            : rand + (zy - rand) * ((f - 0.7) / 0.3) ** 2;
          if (f >= 1 && !drin) { m.da = false; return; }
        } else if (ruhig) { [m.x, m.y] = [zx, zy]; if (!drin) { m.da = false; return; } }
        else {
          m.x += (zx - m.x) * Math.min(1, dt * 14);
          if (m.y < zy) { m.tempo += 1900 * dt; m.y = Math.min(zy, m.y + m.tempo * dt); }
          else { m.tempo = 0; m.y += (zy - m.y) * Math.min(1, dt * 14); }
        }
        const h = drin ? lauf[m.halt]! : null;
        const wartet = h && h.ab > zeit;
        stift.beginPath();
        stift.arc(m.x, m.y, r - 0.6, 0, 7);
        stift.fillStyle = farbe(h ? (echt - h.reinUhr) / altAb : 0);
        stift.fill();
        if (h && !wartet) { // wird gerade bearbeitet
          stift.lineWidth = Math.max(1.5, r * 0.28);
          stift.strokeStyle = "#0b2b36";
          stift.stroke();
        }
        stift.beginPath();
        stift.arc(m.x - r * 0.32, m.y - r * 0.34, r * 0.2, 0, 7);
        stift.fillStyle = "rgb(255 255 255 / 0.75)";
        stift.fill();
      });

      if (jetzt - gemeldet > 90 || ruhig) { gemeldet = jetzt; melde.current(anzahl, zeit); }
    }

    const schleife = (jetzt: number) => {
      zeichne(jetzt);
      bild = requestAnimationFrame(schleife);
    };
    sieht.observe(canvas);
    bild = requestAnimationFrame(schleife);
    return () => { cancelAnimationFrame(bild); sieht.disconnect(); };
  }, [film, roehren, engpass, kalender, ruhig, platzFuer, altAb, uhr]);

  return <canvas ref={leinwand} className="leinwand" role="img"
    aria-label={`${roehren} Röhren, eine je Schritt. Jede Murmel ist ein Vorgang, volle Röhren sind ein Stau.`} />;
}

export const liegtLangeAb = (warten90: number) => Math.max(warten90, STUNDE);
