-- Rutas de regreso (supabase/rutas_regreso.sql): vuelta con paradas invertidas, idempotente.

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FALLO: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;

reset role;
insert into routes (id, operator_id, university_id, name, direction, fare_usd, corridor)
values ('00000000-0000-0000-0000-000000000050', '00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000001',
        'Guatire → Guarenas → USM (6:00)', 'ida', 1.50, null);
insert into stops (route_id, seq, name, lat, lng) values
  ('00000000-0000-0000-0000-000000000050', 1, 'Guatire', 10.47, -66.54),
  ('00000000-0000-0000-0000-000000000050', 2, 'Guarenas', 10.47, -66.61),
  ('00000000-0000-0000-0000-000000000050', 3, 'USM', 10.50, -66.84);

\ir ../rutas_regreso.sql
\ir ../rutas_regreso.sql

select pg_temp.assert((select count(*) = 1 from routes where name = 'USM → Guarenas → Guatire'), 'crea la vuelta con el nombre invertido y sin la hora, una sola vez');
select pg_temp.assert((select direction = 'regreso' and fare_usd = 1.50 and corridor = 'Guatire → Guarenas → USM' and not coming_soon
  from routes where name = 'USM → Guarenas → Guatire'), 'la vuelta va de regreso con la misma tarifa y el corredor de la ida');
select pg_temp.assert((select corridor = 'Guatire → Guarenas → USM' from routes where id = '00000000-0000-0000-0000-000000000050'),
  'la ida sin corredor toma uno y lo comparte con su vuelta');
select pg_temp.assert((select string_agg(s.name, ',' order by s.seq) = 'USM,Guarenas,Guatire'
  from stops s join routes r on r.id = s.route_id where r.name = 'USM → Guarenas → Guatire'), 'las paradas van en orden inverso');
select pg_temp.assert((select count(*) = 0 from routes where coming_soon and direction = 'regreso'), 'las rutas "Próximamente" no reciben vuelta');

-- ───── Dirección en «Estoy aquí» (0024) ─────
-- Ida: no se marca la USM (es el destino). Regreso: se aborda en la USM y se elige dónde bajarse.
reset role;
create temp table dir as
select (select id from routes where id = '00000000-0000-0000-0000-000000000050') as ida_route,
       (select id from routes where name = 'USM → Guarenas → Guatire') as back_route;
insert into trips (route_id, scheduled_at, status, vehicle_id, driver_id)
select ida_route, now() + interval '2 hours 7 seconds', 'scheduled', '00000000-0000-0000-0000-000000000020', '00000000-0000-0000-0000-0000000000d1' from dir;
insert into trips (route_id, scheduled_at, status, vehicle_id, driver_id)
select back_route, now() + interval '2 hours 11 seconds', 'scheduled', '00000000-0000-0000-0000-000000000020', '00000000-0000-0000-0000-0000000000d1' from dir;
create temp table dt as
select (select t.id from trips t, dir where t.route_id = dir.ida_route order by t.scheduled_at desc limit 1) as ida_trip,
       (select t.id from trips t, dir where t.route_id = dir.back_route order by t.scheduled_at desc limit 1) as back_trip,
       (select s.id from stops s, dir where s.route_id = dir.ida_route and s.name = 'USM') as ida_usm,
       (select s.id from stops s, dir where s.route_id = dir.back_route and s.name = 'USM') as back_usm,
       (select s.id from stops s, dir where s.route_id = dir.back_route and s.name = 'Guarenas') as back_guarenas,
       (select s.id from stops s, dir where s.route_id = dir.back_route and s.name = 'Guatire') as back_guatire;
grant select on dt to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);

do $$ begin
  perform set_my_wait(ida_trip, ida_usm, 10.50, -66.84) from dt;
  raise exception 'FALLO: en la ida se marcó la USM';
exception when invalid_parameter_value then raise notice 'ok: en la ida la USM (destino) no se marca';
end $$;
do $$ begin
  perform set_my_wait(back_trip, back_guarenas, 10.47, -66.61, (select back_guatire from dt)) from dt;
  raise exception 'FALLO: en el regreso se abordó fuera de la USM';
exception when invalid_parameter_value then raise notice 'ok: en el regreso solo se aborda en la USM';
end $$;
do $$ begin
  perform set_my_wait(back_trip, back_usm, 10.50, -66.84) from dt;
  raise exception 'FALLO: en el regreso se marcó sin parada de bajada';
exception when invalid_parameter_value then raise notice 'ok: en el regreso hace falta la parada de bajada';
end $$;
do $$ begin
  perform set_my_wait(back_trip, back_usm, 10.50, -66.84, back_usm) from dt;
  raise exception 'FALLO: se eligió la USM como bajada del regreso';
exception when invalid_parameter_value then raise notice 'ok: la bajada no puede ser la USM';
end $$;
select set_my_wait(back_trip, back_usm, 10.50, -66.84, back_guatire) from dt;
select pg_temp.assert((select waiting = jsonb_build_object((select back_usm from dt), 1)
                          and dropping = jsonb_build_object((select back_guatire from dt), 1)
  from trips where id = (select back_trip from dt)), 'en el regreso espera en la USM y cuenta la bajada en Guatire');
select set_my_wait(back_trip, null) from dt;
select pg_temp.assert((select waiting = '{}'::jsonb and dropping = '{}'::jsonb from trips where id = (select back_trip from dt)),
  'al quitar la espera se limpian la espera y la bajada');
reset role;
