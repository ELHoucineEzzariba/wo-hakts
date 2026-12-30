-- Welche Wege nehmen die Vorgänge wirklich, und wie lange dauert jeder?
WITH kette AS (
  SELECT vorgang,
    -- char(31) trennt sicher, das Zeichen kommt in keinem Namen vor
    GROUP_CONCAT(schritt, char(31)) OVER (PARTITION BY vorgang ORDER BY nr) AS weg,
    nr,
    MAX(nr) OVER (PARTITION BY vorgang) AS letzte
  FROM ablauf
),
dauer AS (
  SELECT vorgang, MAX(ende) - MIN(beginn) AS dauer FROM ereignis GROUP BY vorgang
)
SELECT weg, COUNT(*) AS anzahl, AVG(dauer) AS dauer
FROM kette JOIN dauer USING (vorgang)
WHERE nr = letzte
GROUP BY weg
ORDER BY anzahl DESC, dauer;
