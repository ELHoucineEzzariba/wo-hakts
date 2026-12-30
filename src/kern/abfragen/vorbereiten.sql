-- Jede Zeile bekommt dazu, wie lange der Vorgang vor diesem Schritt lag.
-- LAG holt das Ende der vorherigen Zeile desselben Vorgangs.
CREATE VIEW ablauf AS
SELECT
  vorgang, schritt, person, beginn, ende,
  ROW_NUMBER() OVER verlauf AS nr,
  LAG(schritt) OVER verlauf AS davor,
  ende - beginn AS arbeit,
  -- Überlappen sich zwei Schritte, wurde nicht gewartet
  MAX(0, beginn - COALESCE(LAG(ende) OVER verlauf, beginn)) AS warten
FROM ereignis
WINDOW verlauf AS (PARTITION BY vorgang ORDER BY beginn, ende);
