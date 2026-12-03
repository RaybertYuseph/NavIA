-- 0023: distancia para marcar «Estoy aquí» configurable por línea (pedido de Ray, 2026-12-03).
-- Hasta ahora set_my_wait exigía 50 m fijos. En la demostración el público no está en la parada,
-- así que la demo usa 1 km. Cada operador tiene su radio en operators.wait_range_m (50 m por
-- defecto, que es lo que debe usar el piloto real). Mismo cuerpo que la 0020 salvo el radio.
-- Se corre una sola vez en el SQL Editor; para la demo, después:
--   update operators set wait_range_m = 1000;
alter table operators add column if not exists wait_range_m int not null default 50
  check (wait_range_m between 10 and 5000);

create or replace function set_my_wait(
  p_trip_id uuid,
  p_stop_id uuid,
  p_lat double precision default null,
  p_lng double precision default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  stop_lat double precision;
  stop_lng double precision;
  range_m  int;
begin
  if my_role() is distinct from 'student' then
    raise exception 'Solo los estudiantes marcan su parada' using errcode = '42501';
  end if;

  if p_stop_id is null then
    delete from stop_waits where trip_id = p_trip_id and student_id = auth.uid() and picked_at is null;
    return;
  end if;

  if (select status from profiles where id = auth.uid()) is distinct from 'verified' then
    raise exception 'Tu registro está pendiente: el fiscal de la línea debe aprobarlo' using errcode = '42501', hint = 'pendiente';
  end if;

  select s.lat, s.lng, o.wait_range_m into stop_lat, stop_lng, range_m
  from trips t join stops s on s.route_id = t.route_id and s.id = p_stop_id
  join routes r on r.id = t.route_id join operators o on o.id = r.operator_id
  where t.id = p_trip_id and t.status in ('scheduled', 'en_camino', 'en_parada')
    and (t.scheduled_at at time zone 'America/Caracas')::date = (now() at time zone 'America/Caracas')::date;
  if not found or exists (select 1 from stop_visits v where v.trip_id = p_trip_id and v.stop_id = p_stop_id) then
    raise exception 'Esa parada no está disponible en esta salida' using errcode = '22023';
  end if;

  if p_lat is null or p_lng is null then
    raise exception 'Hace falta tu ubicación para marcar la parada' using errcode = '22023', hint = 'sin_ubicacion';
  end if;
  if distance_m(p_lat, p_lng, stop_lat, stop_lng) > range_m then
    raise exception 'Debes estar a menos de % de tu parada para marcarla',
      case when range_m % 1000 = 0 then (range_m / 1000) || ' km' else range_m || ' m' end
      using errcode = '22023', hint = 'fuera_de_rango';
  end if;

  insert into stop_waits (trip_id, student_id, stop_id) values (p_trip_id, auth.uid(), p_stop_id)
  on conflict (trip_id, student_id) do update set stop_id = excluded.stop_id, created_at = now(), picked_at = null;
end $$;

revoke execute on function set_my_wait(uuid, uuid, double precision, double precision) from public, anon;
grant execute on function set_my_wait(uuid, uuid, double precision, double precision) to authenticated;
