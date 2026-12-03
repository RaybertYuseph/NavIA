-- 0024: dirección de las rutas en «Estoy aquí» (pedido de Ray, 2026-12-03).
-- Ida (hacia la USM): el estudiante marca la parada donde lo recogen; la USM, que es el destino,
-- ya no se puede marcar. Regreso (desde la USM): todos abordan en la USM (primera parada de la
-- ruta) y eligen «Me bajo en…»; el conductor ve cuántos se bajan en cada parada en
-- trips.dropping ({stop_id: n}), igual que trips.waiting para los que esperan.
-- Se corre una sola vez en el SQL Editor, después de la 0023.

alter table stop_waits add column if not exists dropoff_stop_id uuid references stops(id) on delete set null;
alter table trips add column if not exists dropping jsonb not null default '{}'::jsonb;

-- Mismo conteo de espera que la 0005, más el de bajadas por parada.
create or replace function refresh_trip_waiting(p_trip_id uuid) returns void
language sql security definer set search_path = public as $$
  update trips set
    waiting = coalesce((
      select jsonb_object_agg(stop_id, n) from (
        select stop_id, count(*) as n from stop_waits
        where trip_id = p_trip_id and picked_at is null group by stop_id
      ) c), '{}'::jsonb),
    dropping = coalesce((
      select jsonb_object_agg(dropoff_stop_id, n) from (
        select dropoff_stop_id, count(*) as n from stop_waits
        where trip_id = p_trip_id and dropoff_stop_id is not null group by dropoff_stop_id
      ) d), '{}'::jsonb)
  where id = p_trip_id;
$$;
revoke execute on function refresh_trip_waiting(uuid) from public, anon, authenticated;

-- La versión de 4 argumentos se reemplaza (con las dos, la API no sabría cuál llamar).
drop function if exists set_my_wait(uuid, uuid, double precision, double precision);

create or replace function set_my_wait(
  p_trip_id uuid,
  p_stop_id uuid,
  p_lat double precision default null,
  p_lng double precision default null,
  p_dropoff_stop_id uuid default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  stop_lat double precision;
  stop_lng double precision;
  range_m  int;
  dir      text;
  stop_seq int;
  first_seq int;
  last_seq int;
  drop_id  uuid;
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

  select s.lat, s.lng, o.wait_range_m, r.direction, s.seq,
         (select min(x.seq) from stops x where x.route_id = r.id), (select max(x.seq) from stops x where x.route_id = r.id)
    into stop_lat, stop_lng, range_m, dir, stop_seq, first_seq, last_seq
  from trips t join stops s on s.route_id = t.route_id and s.id = p_stop_id
  join routes r on r.id = t.route_id join operators o on o.id = r.operator_id
  where t.id = p_trip_id and t.status in ('scheduled', 'en_camino', 'en_parada')
    and (t.scheduled_at at time zone 'America/Caracas')::date = (now() at time zone 'America/Caracas')::date;
  if not found or exists (select 1 from stop_visits v where v.trip_id = p_trip_id and v.stop_id = p_stop_id) then
    raise exception 'Esa parada no está disponible en esta salida' using errcode = '22023';
  end if;

  -- Ida: se aborda en cualquier parada menos la última (la universidad es el destino).
  -- Regreso: todos abordan en la universidad (la primera parada) y eligen dónde se bajan.
  if dir = 'regreso' then
    if stop_seq <> first_seq then
      raise exception 'De regreso se aborda en la universidad' using errcode = '22023', hint = 'solo_universidad';
    end if;
    select x.id into drop_id from stops x
    join trips t on t.route_id = x.route_id and t.id = p_trip_id
    where x.id = p_dropoff_stop_id and x.seq > first_seq;
    if drop_id is null then
      raise exception 'Elige la parada donde te bajas' using errcode = '22023', hint = 'sin_bajada';
    end if;
  elsif stop_seq = last_seq then
    raise exception 'La universidad es el destino: marca la parada donde te recogen' using errcode = '22023', hint = 'es_destino';
  end if;

  if p_lat is null or p_lng is null then
    raise exception 'Hace falta tu ubicación para marcar la parada' using errcode = '22023', hint = 'sin_ubicacion';
  end if;
  if distance_m(p_lat, p_lng, stop_lat, stop_lng) > range_m then
    raise exception 'Debes estar a menos de % de tu parada para marcarla',
      case when range_m % 1000 = 0 then (range_m / 1000) || ' km' else range_m || ' m' end
      using errcode = '22023', hint = 'fuera_de_rango';
  end if;

  insert into stop_waits (trip_id, student_id, stop_id, dropoff_stop_id) values (p_trip_id, auth.uid(), p_stop_id, drop_id)
  on conflict (trip_id, student_id) do update
    set stop_id = excluded.stop_id, dropoff_stop_id = excluded.dropoff_stop_id, created_at = now(), picked_at = null;
end $$;

revoke execute on function set_my_wait(uuid, uuid, double precision, double precision, uuid) from public, anon;
grant execute on function set_my_wait(uuid, uuid, double precision, double precision, uuid) to authenticated;
