-- Línea privada del presentador (correr DESPUÉS de 0021_linea_privada.sql, una sola vez).
-- Copia la línea de la demo pública (rutas, paradas y unidades) a una línea privada y le asigna
-- las 3 cuentas del presentador. Antes de correrlo, crea esas 3 cuentas en Supabase:
-- Authentication > Users > Add user > Create new user, con "Auto Confirm User" marcado:
--   presenta.fiscal@example.com, presenta.conductor@example.com, presenta.estudiante@example.com
-- (la contraseña la eliges tú y NO es la de la demo pública).
do $$
declare
  pub   uuid := (select operator_id from profiles p join auth.users u on u.id = p.id where u.email = 'fiscal@navia.test');
  priv  uuid;
  r     record;
  nr    uuid;
  v     record;
  k     int := 0;
begin
  if pub is null then raise exception 'No encuentro la línea de la demo pública (fiscal@navia.test)'; end if;
  if exists (select 1 from operators where private) then raise exception 'La línea privada ya existe: no hace falta correr esto otra vez'; end if;
  if (select count(*) from auth.users where email in ('presenta.fiscal@example.com', 'presenta.conductor@example.com', 'presenta.estudiante@example.com')) <> 3 then
    raise exception 'Faltan cuentas: crea las 3 cuentas presenta.*@example.com en Authentication > Users';
  end if;

  insert into operators (name, private) values ('Línea de presentación', true) returning id into priv;

  for r in select * from routes where operator_id = pub loop
    insert into routes (operator_id, university_id, name, direction, fare_usd, active, corridor, coming_soon)
    values (priv, r.university_id, r.name, r.direction, r.fare_usd, r.active, r.corridor, r.coming_soon)
    returning id into nr;
    insert into stops (route_id, seq, name, lat, lng, geofence_m)
    select nr, seq, name, lat, lng, geofence_m from stops where route_id = r.id;
  end loop;

  -- Mismas fotos, placas propias (la placa es única en toda la base).
  for v in select * from vehicles where operator_id = pub and active order by plate loop
    k := k + 1;
    insert into vehicles (operator_id, plate, capacity, photo_url, in_service)
    values (priv, 'PR' || lpad(k::text, 3, '0') || 'NV', v.capacity, v.photo_url, true);
  end loop;

  update profiles p set role = 'coordinator', operator_id = priv, status = 'verified', full_name = 'Fiscal Presentación'
  from auth.users u where u.id = p.id and u.email = 'presenta.fiscal@example.com';
  update profiles p set role = 'driver', operator_id = priv, status = 'verified', full_name = 'Conductor Presentación'
  from auth.users u where u.id = p.id and u.email = 'presenta.conductor@example.com';
  update profiles p set role = 'student', operator_id = priv, status = 'verified', full_name = 'Estudiante Presentación'
  from auth.users u where u.id = p.id and u.email = 'presenta.estudiante@example.com';
end $$;
