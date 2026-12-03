-- NavIA · 5 cuentas de estudiante extra para la línea privada del presentador (pedido de Ray, 2026-12-03).
-- Sirven para mostrar «3 esperando» (cada cuenta cuenta como un estudiante por salida).
-- Antes: crear en Supabase → Authentication → Users → Add user (con «Auto Confirm User»):
--   estudiante2@ejemplo.com, estudiante3@ejemplo.com, estudiante4@ejemplo.com,
--   estudiante5@ejemplo.com, estudiante6@ejemplo.com
-- Después: pegar este archivo en SQL Editor → Run. Se puede correr varias veces; si falta alguna
-- cuenta, deja listas las que existan y dice cuáles faltan.
do $$
declare
  priv uuid := (select id from operators where private order by name limit 1);
  n int;
  missing text;
begin
  if priv is null then
    raise exception 'No existe la línea privada: corre primero linea_privada_presentador.sql';
  end if;

  update profiles p set role = 'student', operator_id = priv, status = 'verified',
         full_name = 'Estudiante ' || substring(u.email from 'estudiante(\d)@')
  from auth.users u
  where u.id = p.id and u.email in ('estudiante2@ejemplo.com', 'estudiante3@ejemplo.com', 'estudiante4@ejemplo.com',
                                    'estudiante5@ejemplo.com', 'estudiante6@ejemplo.com');
  get diagnostics n = row_count;

  select string_agg(e, ', ') into missing
  from unnest(array['estudiante2@ejemplo.com', 'estudiante3@ejemplo.com', 'estudiante4@ejemplo.com',
                    'estudiante5@ejemplo.com', 'estudiante6@ejemplo.com']) e
  where not exists (select 1 from auth.users where email = e);

  raise notice 'Listas: % cuentas de estudiante en la línea privada.%', n,
    coalesce(' Faltan por crear en Authentication: ' || missing, '');
end $$;
