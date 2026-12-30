"""Erzeugt die Beispieltabellen und rechnet ihre Kennzahlen unabhängig vom SQL nach.

Jeder Schritt hat eine Warteschlange und eine feste Zahl von Leuten. Gearbeitet wird
montags bis freitags von 8 bis 17 Uhr. Alle Namen und Vorgänge sind erfunden.
Aufruf: python3 daten/erzeuge.py
"""

import csv
import heapq
import json
import random
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from statistics import median

ZIEL = Path(__file__).parent.parent / "src" / "beispiele"
STUNDEN_AM_TAG = 9

BESTELLUNGEN = {
    "datei": "bestellungen.csv",
    "kennung": "B-{:04d}",
    "start": datetime(2026, 9, 7),
    "anzahl": 250,
    "abstand": 2.05,  # Arbeitsstunden zwischen zwei neuen Vorgängen
    "saat": 11,
    # Schritt: (mittlere Dauer in Stunden, Leute)
    "schritte": {
        "Bedarf melden": (0.6, ["Aylin", "Jonas"]),
        "Angebot einholen": (3.4, ["Mara", "Deniz", "Paul"]),
        "Freigabe": (2.25, ["Frau Lenz"]),
        "Bestellen": (0.8, ["Mara", "Deniz"]),
        "Rechnung prüfen": (3.95, ["Karim", "Sofie"]),
        "Bezahlen": (0.4, ["Karim"]),
    },
    "weg": ["Bedarf melden", "Angebot einholen", "Freigabe", "Bestellen", "Rechnung prüfen", "Bezahlen"],
    # Nach diesem Schritt geht es mit einer Wahrscheinlichkeit noch einmal zurück
    "zurueck": {"Freigabe": ("Angebot einholen", 0.1), "Rechnung prüfen": ("Rechnung prüfen", 0.04)},
    "auslassen": {},
    "deutsch": True,
}

REKLAMATIONEN = {
    "datei": "reklamationen.csv",
    "kennung": "R{:03d}",
    "start": datetime(2026, 10, 5),
    "anzahl": 210,
    "abstand": 1.7,
    "saat": 4,
    "schritte": {
        "Aufnehmen": (0.5, ["Lea", "Tom"]),
        "Ware prüfen": (3.7, ["Ivan", "Nele"]),
        "Kunden fragen": (0.7, ["Lea"]),
        "Entscheiden": (0.9, ["Herr Adler"]),
        "Gutschrift": (0.6, ["Sofie"]),
    },
    "weg": ["Aufnehmen", "Ware prüfen", "Kunden fragen", "Entscheiden", "Gutschrift"],
    "zurueck": {"Kunden fragen": ("Ware prüfen", 0.15)},
    "auslassen": {"Kunden fragen": 0.6, "Gutschrift": 0.25},
    "deutsch": False,
}


def zeitpunkt(start: datetime, stunden: float, ist_ende: bool) -> datetime:
    """Rechnet Arbeitsstunden seit dem Start in Datum und Uhrzeit um."""
    tage, rest = divmod(stunden, STUNDEN_AM_TAG)
    if ist_ende and rest < 1e-9 and tage > 0:
        tage, rest = tage - 1, STUNDEN_AM_TAG
    wochen, tag = divmod(int(tage), 5)
    return start + timedelta(days=wochen * 7 + tag, hours=8 + rest)


def wege(plan: dict, zufall: random.Random) -> list[str]:
    weg, i = [], 0
    while i < len(plan["weg"]):
        schritt = plan["weg"][i]
        i += 1
        if zufall.random() < plan["auslassen"].get(schritt, 0):
            continue
        weg.append(schritt)
        ziel, chance = plan["zurueck"].get(schritt, (None, 0))
        if ziel and zufall.random() < chance:
            i = plan["weg"].index(ziel)
    return weg


def simuliere(plan: dict) -> list[dict]:
    zufall = random.Random(plan["saat"])
    frei = {s: list(leute) for s, (_, leute) in plan["schritte"].items()}
    schlange = defaultdict(list)
    ereignisse, zeilen, uhr = [], [], 0.0
    for nr in range(plan["anzahl"]):
        uhr += zufall.expovariate(1 / plan["abstand"])
        heapq.heappush(ereignisse, (uhr, nr, "ankunft", nr, None, None))
    wege_je_vorgang = {nr: wege(plan, zufall) for nr in range(plan["anzahl"])}
    laufend = plan["anzahl"]

    def beginne(schritt: str, jetzt: float) -> None:
        nonlocal laufend
        while frei[schritt] and schlange[schritt]:
            vorgang = schlange[schritt].pop(0)
            person = frei[schritt].pop(0)
            mittel = plan["schritte"][schritt][0]
            dauer = max(1 / 12, zufall.gammavariate(4, mittel / 4))
            beginn = round(jetzt * 60) / 60
            ende = round((jetzt + dauer) * 60) / 60
            zeilen.append({"vorgang": vorgang, "schritt": schritt, "beginn": beginn, "ende": ende, "person": person})
            laufend += 1
            heapq.heappush(ereignisse, (ende, laufend, "fertig", vorgang, schritt, person))

    def stelle_an(vorgang: int, jetzt: float) -> None:
        if wege_je_vorgang[vorgang]:
            schritt = wege_je_vorgang[vorgang].pop(0)
            schlange[schritt].append(vorgang)
            beginne(schritt, jetzt)

    while ereignisse:
        jetzt, _, art, vorgang, schritt, person = heapq.heappop(ereignisse)
        if art == "fertig":
            frei[schritt].append(person)
            beginne(schritt, jetzt)
        stelle_an(vorgang, jetzt)
    return zeilen


def schreibe(plan: dict, zeilen: list[dict]) -> dict:
    fertig = []
    for z in sorted(zeilen, key=lambda z: (z["beginn"], z["vorgang"])):
        fertig.append({
            "vorgang": plan["kennung"].format(z["vorgang"] + 1),
            "schritt": z["schritt"],
            "beginn": zeitpunkt(plan["start"], z["beginn"], False),
            "ende": zeitpunkt(plan["start"], z["ende"], True),
            "person": z["person"],
        })
    with open(ZIEL / plan["datei"], "w", newline="", encoding="utf-8") as datei:
        if plan["deutsch"]:
            ausgabe, muster = csv.writer(datei, delimiter=";", lineterminator="\n"), "%d.%m.%Y %H:%M"
            ausgabe.writerow(["Vorgang", "Schritt", "Beginn", "Ende", "Bearbeitet von"])
        else:
            ausgabe, muster = csv.writer(datei, lineterminator="\n"), "%Y-%m-%d %H:%M"
            ausgabe.writerow(["case_id", "activity", "start", "end", "user"])
        for z in fertig:
            ausgabe.writerow([z["vorgang"], z["schritt"], z["beginn"].strftime(muster), z["ende"].strftime(muster), z["person"]])
    return kennzahlen(fertig)


def kennzahlen(zeilen: list[dict]) -> dict:
    """Dieselben Zahlen wie die SQL-Abfragen, nur auf anderem Weg. Die Tests vergleichen beide."""
    je_vorgang = defaultdict(list)
    for z in zeilen:
        je_vorgang[z["vorgang"]].append(z)
    warten, arbeit, dauern = defaultdict(list), defaultdict(list), []
    varianten = defaultdict(int)
    for verlauf in je_vorgang.values():
        dauern.append((verlauf[-1]["ende"] - verlauf[0]["beginn"]).total_seconds() / 3600)
        varianten[" > ".join(z["schritt"] for z in verlauf)] += 1
        for davor, z in zip([None, *verlauf], verlauf):
            wartet = (z["beginn"] - davor["ende"]).total_seconds() / 3600 if davor else 0
            warten[z["schritt"]].append(wartet)
            arbeit[z["schritt"]].append((z["ende"] - z["beginn"]).total_seconds() / 3600)
    gesamt = sum(sum(w) for w in warten.values())
    return {
        "vorgaenge": len(je_vorgang),
        "dauerMedian": round(median(dauern), 4),
        "varianten": len(varianten),
        "haeufigste": max(varianten.values()),
        "schritte": {
            s: {
                "anzahl": len(w),
                "wartenMedian": round(median(w), 4),
                "arbeitMedian": round(median(arbeit[s]), 4),
                "anteil": round(sum(w) / gesamt, 6),
            }
            for s, w in warten.items()
        },
    }


if __name__ == "__main__":
    ZIEL.mkdir(parents=True, exist_ok=True)
    erwartet = {plan["datei"]: schreibe(plan, simuliere(plan)) for plan in (BESTELLUNGEN, REKLAMATIONEN)}
    (ZIEL / "erwartet.json").write_text(json.dumps(erwartet, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for datei, k in erwartet.items():
        print(datei, k["vorgaenge"], "Vorgänge, Median", round(k["dauerMedian"] / 24, 1), "Tage")
        for name, s in k["schritte"].items():
            print(f"  {name:18} wartet {s['wartenMedian'] / 24:5.1f} Tage, Anteil {s['anteil']:.0%}")
