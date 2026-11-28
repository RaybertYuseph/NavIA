-- "Estoy en la parada" solo para estudiantes aprobados (0020).

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FALLO: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000f9', 'pendiente@gmail.com', '{"full_name": "Pendiente"}');
select pg_temp.assert((select status = 'pending' from profiles where id = '00000000-0000-0000-0000-0000000000f9'),
  'la cuenta nueva queda pendiente');

-- Una salida propia de hoy (las de las otras pruebas ya pueden estar cerradas).
insert into trips (id, route_id, scheduled_at, status, driver_id, vehicle_id) values
  ('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-000000000030',
   date_trunc('minute', now()) + interval '7 minutes', 'scheduled',
   '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000020');
create temp table ctx9 as
select '00000000-0000-0000-0000-0000000009a1'::uuid as trip, s.id as stop, s.lat, s.lng
from stops s where s.route_id = '00000000-0000-0000-0000-000000000030' and s.seq = 2;
grant select on ctx9 to authenticated;
select pg_temp.assert((select count(*) = 1 from ctx9), 'hay una salida abierta para probar');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f9', false);
do $$ begin
  perform set_my_wait(trip, stop, lat, lng) from ctx9;
  raise exception 'FALLO: un estudiante pendiente marcó su parada';
exception when insufficient_privilege then raise notice 'ok: un estudiante pendiente no marca su parada';
end $$;
reset role;

update profiles set status = 'rejected' where id = '00000000-0000-0000-0000-0000000000f9';
set role authenticated;
do $$ begin
  perform set_my_wait(trip, stop, lat, lng) from ctx9;
  raise exception 'FALLO: un estudiante rechazado marcó su parada';
exception when insufficient_privilege then raise notice 'ok: un estudiante rechazado no marca su parada';
end $$;
reset role;

update profiles set status = 'verified' where id = '00000000-0000-0000-0000-0000000000f9';
set role authenticated;
select set_my_wait(trip, stop, lat, lng) from ctx9;
select set_my_wait(trip, null) from ctx9;
reset role;
select pg_temp.assert(not exists (select 1 from stop_waits where student_id = '00000000-0000-0000-0000-0000000000f9' and picked_at is null),
  'ya aprobado marca su parada y puede quitarla');
