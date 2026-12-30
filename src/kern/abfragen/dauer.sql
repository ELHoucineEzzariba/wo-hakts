-- Der mittlere Vorgang: Die Hälfte aller Vorgänge ist schneller, die Hälfte langsamer.
WITH dauer AS (
  SELECT MAX(ende) - MIN(beginn) AS dauer FROM ereignis GROUP BY vorgang
),
rang AS (
  SELECT dauer, ROW_NUMBER() OVER (ORDER BY dauer) AS rang, COUNT(*) OVER () AS anzahl FROM dauer
)
SELECT MAX(anzahl) AS vorgaenge, AVG(dauer) AS dauer_median
FROM rang
WHERE rang IN ((anzahl + 1) / 2, (anzahl + 2) / 2);
