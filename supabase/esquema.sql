-- Mapa Líquido: base de datos para la edición de Flavia y las reseñas del público.
-- Se corre una sola vez, con el usuario de Flavia ya creado en Authentication > Users.
-- Se puede volver a correr sin perder datos.

-- Quién puede editar. Nadie accede a esta tabla desde el sitio.
create table if not exists public.editoras (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.editoras enable row level security;
revoke all on public.editoras from anon, authenticated;

insert into public.editoras (user_id)
select id from auth.users where email = 'flavia@mapaliquido.example'
on conflict do nothing;

create or replace function public.es_editora() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.editoras where user_id = (select auth.uid())) $$;
revoke all on function public.es_editora() from public;
grant execute on function public.es_editora() to anon, authenticated;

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

-- Tiene que dar 1. Si da 0, falta crear el usuario de Flavia y volver a correr esto.
select count(*) as editoras from public.editoras;
