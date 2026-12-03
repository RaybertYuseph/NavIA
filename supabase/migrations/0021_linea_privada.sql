-- 0021: línea privada para el presentador.
-- En la feria muchos visitantes usan a la vez la demo pública (mismas cuentas, mismo día de datos)
-- y podían mover la demo en vivo del presentador. Una línea marcada como privada no aparece en las
-- pantallas de quien no es de esa línea (la app filtra por operador; ver src/lib/lineScope.ts).
-- Es una separación de pantallas, no de seguridad. Se corre una sola vez en el SQL Editor.
alter table operators add column if not exists private boolean not null default false;
