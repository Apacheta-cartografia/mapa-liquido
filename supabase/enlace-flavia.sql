-- Genera un enlace de un solo uso, válido por 14 días, para que Flavia elija su clave.
-- Sirve la primera vez y también si se la olvida. El enlace no se guarda en el repo.
with nuevo as (
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') as codigo
), guardado as (
  insert into public.activaciones (codigo_hash, vence)
  select encode(extensions.digest(codigo, 'sha256'), 'hex'), now() + interval '14 days' from nuevo
)
select 'https://apacheta-cartografia.github.io/mapa-liquido/#activar=' || codigo as enlace from nuevo;
