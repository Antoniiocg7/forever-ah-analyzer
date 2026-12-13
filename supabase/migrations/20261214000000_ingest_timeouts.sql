-- Timeouts de la ingesta (auditoría 13-12-2026): ~11% de las horas se perdían con
-- "canceling statement due to statement timeout".
--  * refresh_recent_sales hacía una subconsulta por objeto (4,6 s de media, 8 s de máximo, justo el
--    límite de la API). Ahora suma todo de una vez con un GROUP BY.
--  * item_prices_hourly solo tenía índice por (item_id, snapshot_id): todo lo que filtra por snapshot
--    (las ventas de 24 h, el resumen diario, deshacer un snapshot, la limpieza) recorría la tabla.

create index if not exists item_prices_hourly_snapshot_idx on item_prices_hourly (snapshot_id);

create or replace function refresh_recent_sales(p_house int) returns void
language sql
set search_path = public
as $$
  with snaps as (
    select id, gap_minutes from snapshots
    where house_id = p_house and gap_minutes is not null and fetched_at > now() - interval '24 hours'
  ),
  cov as (select coalesce(sum(gap_minutes), 0) as minutes from snaps),
  sums as (
    select p.item_id, sum(p.est_sold) as sold
    from item_prices_hourly p
    where p.snapshot_id in (select id from snaps)
    group by p.item_id
  ),
  target as (
    select l.item_id, coalesce(s.sold, 0) as sold
    from item_prices_latest l
    left join sums s on s.item_id = l.item_id
    where l.house_id = p_house
  )
  update item_prices_latest l
     set sold_hours = round(cov.minutes / 60.0)::int,
         sold_24h = case when cov.minutes >= 60 then round(t.sold * 1440.0 / cov.minutes)::int end
    from target t, cov
   where l.house_id = p_house and l.item_id = t.item_id;
$$;
revoke execute on function refresh_recent_sales(int) from public, anon, authenticated;
grant execute on function refresh_recent_sales(int) to service_role;
