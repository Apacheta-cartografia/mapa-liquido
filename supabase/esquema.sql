-- Mapa Líquido: base de datos para la edición de Flavia y las reseñas del público.
-- Se corre una sola vez en el SQL Editor y se puede volver a correr sin perder datos.
-- Después, supabase/enlace-flavia.sql genera el enlace con el que ella elige su clave.

-- Quién puede editar. Nadie accede a esta tabla desde el sitio.
create table if not exists public.editoras (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.editoras enable row level security;
revoke all on public.editoras from anon, authenticated;

create or replace function public.es_editora() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.editoras where user_id = (select auth.uid())) $$;
revoke all on function public.es_editora() from public;
grant execute on function public.es_editora() to anon, authenticated;

-- Enlaces de un solo uso para que Flavia elija su clave. Solo se guarda el hash del código.
create table if not exists public.activaciones (
  codigo_hash text primary key,
  vence timestamptz not null
);
alter table public.activaciones enable row level security;
revoke all on public.activaciones from anon, authenticated;

-- Con un código válido, crea la usuaria de Flavia o le cambia la clave, y cierra sus otras sesiones.
create or replace function public.activar_editora(codigo text, clave text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  correo constant text := 'flavia@mapaliquido.example';
  usuaria uuid;
begin
  if clave is null or char_length(clave) < 10 or octet_length(clave) > 72 then
    raise exception 'La clave tiene que tener entre 10 y 72 caracteres' using errcode = 'P0001', hint = 'clave';
  end if;

  delete from public.activaciones
   where codigo_hash = encode(extensions.digest(codigo, 'sha256'), 'hex') and vence > now();
  if not found then
    raise exception 'El enlace venció o ya se usó' using errcode = 'P0001', hint = 'enlace';
  end if;

  select id into usuaria from auth.users where email = correo;
  if usuaria is null then
    usuaria := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', usuaria, 'authenticated', 'authenticated', correo,
      extensions.crypt(clave, extensions.gen_salt('bf', 10)), now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (usuaria::text, usuaria,
      jsonb_build_object('sub', usuaria::text, 'email', correo, 'email_verified', true),
      'email', now(), now(), now());
  else
    update auth.users
       set encrypted_password = extensions.crypt(clave, extensions.gen_salt('bf', 10)),
           email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()
     where id = usuaria;
    delete from auth.sessions where user_id = usuaria;
  end if;

  insert into public.editoras (user_id) values (usuaria) on conflict do nothing;
end $$;
revoke all on function public.activar_editora(text, text) from public;
grant execute on function public.activar_editora(text, text) to anon, authenticated;

-- Cambios de Flavia sobre data/bares.geojson: bares editados, nuevos o quitados.
create table if not exists public.bares (
  id text primary key check (char_length(id) between 1 and 200),
  feature jsonb not null check (coalesce(feature #>> '{properties,id}' = id, false)),
  quitado boolean not null default false,
  actualizado timestamptz not null default now()
);
alter table public.bares enable row level security;
revoke all on public.bares from anon, authenticated;
grant select on public.bares to anon, authenticated;
grant insert, update, delete on public.bares to authenticated;

drop policy if exists "leer bares" on public.bares;
create policy "leer bares" on public.bares for select to anon, authenticated using (true);
drop policy if exists "editar bares" on public.bares;
create policy "editar bares" on public.bares for all to authenticated
  using ((select public.es_editora())) with check ((select public.es_editora()));

-- Cambios de Flavia sobre data/zonas.json: zonas editadas, nuevas o quitadas.
create table if not exists public.zonas (
  id text primary key check (char_length(id) between 1 and 200),
  zona jsonb not null check (coalesce(zona ->> 'id' = id, false)),
  quitada boolean not null default false,
  creada timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
alter table public.zonas enable row level security;
revoke all on public.zonas from anon, authenticated;
grant select on public.zonas to anon, authenticated;
grant insert, update, delete on public.zonas to authenticated;

drop policy if exists "leer zonas" on public.zonas;
create policy "leer zonas" on public.zonas for select to anon, authenticated using (true);
drop policy if exists "editar zonas" on public.zonas;
create policy "editar zonas" on public.zonas for all to authenticated
  using ((select public.es_editora())) with check ((select public.es_editora()));

-- Reseñas del público. Entran siempre como pendientes.
create table if not exists public.resenas (
  id uuid primary key default gen_random_uuid(),
  bar_id text not null check (char_length(bar_id) between 1 and 200),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 60),
  texto text not null check (char_length(btrim(texto)) between 5 and 1000),
  aprobada boolean not null default false,
  creada timestamptz not null default now()
);
create index if not exists resenas_por_bar on public.resenas (bar_id, aprobada, creada desc);
alter table public.resenas enable row level security;
revoke all on public.resenas from anon, authenticated;
grant select on public.resenas to anon, authenticated;
grant insert (bar_id, nombre, texto) on public.resenas to anon, authenticated;
grant update (aprobada), delete on public.resenas to authenticated;

drop policy if exists "leer aprobadas" on public.resenas;
create policy "leer aprobadas" on public.resenas for select to anon, authenticated
  using (aprobada or (select public.es_editora()));
drop policy if exists "enviar reseña" on public.resenas;
create policy "enviar reseña" on public.resenas for insert to anon, authenticated with check (not aprobada);
drop policy if exists "aprobar reseña" on public.resenas;
create policy "aprobar reseña" on public.resenas for update to authenticated
  using ((select public.es_editora())) with check ((select public.es_editora()));
drop policy if exists "borrar reseña" on public.resenas;
create policy "borrar reseña" on public.resenas for delete to authenticated using ((select public.es_editora()));

-- Freno simple contra el spam: tope de reseñas sin revisar, por bar y en total.
create or replace function public.limitar_resenas() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.resenas where not aprobada) >= 300
     or (select count(*) from public.resenas where not aprobada and bar_id = new.bar_id) >= 30 then
    raise exception 'Hay demasiadas reseñas esperando revisión' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.limitar_resenas() from public;
drop trigger if exists limitar_resenas on public.resenas;
create trigger limitar_resenas before insert on public.resenas
  for each row execute function public.limitar_resenas();

-- Bares sugeridos por el público. Entran siempre pendientes y solo los lee Flavia.
-- El id lo genera el navegador de quien sugiere, que después consulta con él cómo sigue.
create table if not exists public.sugerencias (
  id uuid primary key,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  direccion text check (char_length(direccion) <= 160),
  instagram text check (char_length(instagram) <= 200),
  comentario text check (char_length(comentario) <= 500),
  lon double precision not null check (lon between -69.15 and -68.55),
  lat double precision not null check (lat between -33.2 and -32.7),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  creada timestamptz not null default now()
);
create index if not exists sugerencias_por_estado on public.sugerencias (estado, creada);
alter table public.sugerencias enable row level security;
revoke all on public.sugerencias from anon, authenticated;
grant insert (id, nombre, direccion, instagram, comentario, lon, lat) on public.sugerencias to anon, authenticated;
grant select, update (estado) on public.sugerencias to authenticated;

drop policy if exists "enviar sugerencia" on public.sugerencias;
create policy "enviar sugerencia" on public.sugerencias for insert to anon, authenticated with check (estado = 'pendiente');
drop policy if exists "leer sugerencias" on public.sugerencias;
create policy "leer sugerencias" on public.sugerencias for select to authenticated using ((select public.es_editora()));
drop policy if exists "resolver sugerencia" on public.sugerencias;
create policy "resolver sugerencia" on public.sugerencias for update to authenticated
  using ((select public.es_editora())) with check ((select public.es_editora()));

-- Quien sugirió conoce el id y puede saber el estado, sin ver nada de las demás.
create or replace function public.estado_sugerencias(ids uuid[]) returns table (id uuid, estado text)
language sql stable security definer set search_path = ''
as $$ select s.id, s.estado from public.sugerencias s where s.id = any (ids[1:50]) $$;
revoke all on function public.estado_sugerencias(uuid[]) from public;
grant execute on function public.estado_sugerencias(uuid[]) to anon, authenticated;

-- Freno simple contra el spam.
create or replace function public.limitar_sugerencias() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.sugerencias where estado = 'pendiente') >= 200 then
    raise exception 'Hay demasiadas sugerencias esperando revisión' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.limitar_sugerencias() from public, anon, authenticated;
drop trigger if exists limitar_sugerencias on public.sugerencias;
create trigger limitar_sugerencias before insert on public.sugerencias
  for each row execute function public.limitar_sugerencias();
