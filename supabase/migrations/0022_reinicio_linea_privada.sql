-- 0022: "Reiniciar demo" en la línea privada del presentador, sin fiscal.
-- La línea privada (0021) solo tiene conductor y estudiante, y reset_demo_today() exige fiscal.
-- Esta función deja que cualquier cuenta de una línea PRIVADA reinicie el día de SU línea
-- (mismo borrado que la 0019). Las cuentas de la demo pública no pueden usarla: su operador no es
-- privado. Se corre una sola vez en el SQL Editor, después de la 0021.
create or replace function reset_private_line_today() returns int
language plpgsql security definer set search_path = public as $$
declare
  op uuid := my_operator();
  n  int;
begin
  if op is null or not exists (select 1 from operators where id = op and private) then
    raise exception 'Solo una línea privada puede reiniciarse así' using errcode = '42501';
  end if;

  create temp table if not exists reset_ids (id uuid) on commit drop;
  delete from reset_ids where true;
  insert into reset_ids
  select t.id from trips t join routes r on r.id = t.route_id
  where r.operator_id = op and (t.scheduled_at at time zone 'America/Caracas')::date = (now() at time zone 'America/Caracas')::date;

  delete from payment_allocations where booking_id in (select b.id from bookings b where b.trip_id in (select id from reset_ids));
  delete from bookings       where trip_id in (select id from reset_ids);
  update escalations set trip_id = null where trip_id in (select id from reset_ids);
  delete from trip_events    where trip_id in (select id from reset_ids);
  delete from location_pings where trip_id in (select id from reset_ids);
  delete from stop_visits    where trip_id in (select id from reset_ids);
  delete from stop_waits     where trip_id in (select id from reset_ids);
  delete from trips          where id in (select id from reset_ids);
  get diagnostics n = row_count;

  update vehicles set available = false, available_at = now(), available_route_id = null, available_driver_id = null
  where operator_id = op;
  return n;
end $$;
revoke execute on function reset_private_line_today() from public, anon;
grant execute on function reset_private_line_today() to authenticated;
