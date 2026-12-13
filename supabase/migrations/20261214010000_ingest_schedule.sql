-- Blizzard publica ahora hacia el minuto :06 (antes :20–:24). La ingesta corría a :35, ~30 min
-- después. Se dispara a :10 y se repite a :40 por si esa hora sale tarde; If-Modified-Since evita
-- procesar dos veces la misma hora.
select cron.schedule('trigger-ingest', '10,40 * * * *', $$select trigger_ingest();$$);
