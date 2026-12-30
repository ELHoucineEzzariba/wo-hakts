-- Wo bleibt die Zeit? Ein Schritt mit hohem Anteil an der Wartezeit ist der Engpass.
WITH rang AS (
  SELECT *,
    ROW_NUMBER() OVER (PARTITION BY schritt ORDER BY warten) AS rang_warten,
    ROW_NUMBER() OVER (PARTITION BY schritt ORDER BY arbeit) AS rang_arbeit,
    COUNT(*)     OVER (PARTITION BY schritt)                 AS anzahl
  FROM ablauf
),
-- SQLite kennt keinen Median, deshalb der Mittelwert der ein oder zwei mittleren Zeilen
mitte AS (
  SELECT schritt,
    AVG(CASE WHEN rang_warten IN ((anzahl + 1) / 2, (anzahl + 2) / 2) THEN warten END) AS warten_median,
    AVG(CASE WHEN rang_arbeit IN ((anzahl + 1) / 2, (anzahl + 2) / 2) THEN arbeit END) AS arbeit_median
  FROM rang
  GROUP BY schritt
),
erste AS (
  SELECT vorgang, schritt, MIN(nr) AS nr FROM ablauf GROUP BY vorgang, schritt
),
reihenfolge AS (
  SELECT schritt, AVG(nr) AS platz FROM erste GROUP BY schritt
)
SELECT
  a.schritt,
  COUNT(*)                                                        AS anzahl,
  COUNT(DISTINCT a.person)                                        AS personen,
  SUM(a.warten)                                                   AS warten_summe,
  SUM(a.warten) * 1.0 / MAX(1, (SELECT SUM(warten) FROM ablauf))  AS anteil,
  m.warten_median,
  m.arbeit_median
FROM ablauf a
JOIN mitte m USING (schritt)
JOIN reihenfolge r USING (schritt)
GROUP BY a.schritt
ORDER BY r.platz, a.schritt;
