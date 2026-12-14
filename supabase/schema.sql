-- Hondana 本棚 — database cloud su Supabase.
-- Da eseguire UNA volta: Supabase → SQL Editor → New query → incolla tutto → Run.
-- Si può rieseguire senza danni.

-- Serie: una riga per serie, il contenuto è il JSON della serie com'è nell'app.
create table if not exists public.series (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null,
  data       jsonb       not null default '{}'::jsonb,
  deleted    boolean     not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists series_user_updated on public.series (user_id, updated_at);

-- Impostazioni condivise tra i dispositivi (valuta, prezzi predefiniti).
create table if not exists public.user_settings (
  user_id    uuid        primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- L'ora di modifica la decide sempre il server: è quella che usano i dispositivi per sapere cosa scaricare.
create or replace function public.hondana_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists series_touch on public.series;
create trigger series_touch before insert or update on public.series
  for each row execute function public.hondana_touch();

drop trigger if exists user_settings_touch on public.user_settings;
create trigger user_settings_touch before insert or update on public.user_settings
  for each row execute function public.hondana_touch();

-- Ognuno vede e modifica solo i propri dati.
alter table public.series enable row level security;
alter table public.user_settings enable row level security;

drop policy if exists "series: solo le mie" on public.series;
create policy "series: solo le mie" on public.series
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "settings: solo le mie" on public.user_settings;
create policy "settings: solo le mie" on public.user_settings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Aggiornamenti in tempo reale: l'altro dispositivo vede subito le modifiche.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'series'
  ) then
    alter publication supabase_realtime add table public.series;
  end if;
end $$;

-- Copertine: cartella privata, ogni utente ha la sua sottocartella <id utente>/.
insert into storage.buckets (id, name, public)
values ('covers', 'covers', false)
on conflict (id) do nothing;

drop policy if exists "covers: leggo le mie" on storage.objects;
create policy "covers: leggo le mie" on storage.objects
  for select to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "covers: carico le mie" on storage.objects;
create policy "covers: carico le mie" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "covers: aggiorno le mie" on storage.objects;
create policy "covers: aggiorno le mie" on storage.objects
  for update to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "covers: cancello le mie" on storage.objects;
create policy "covers: cancello le mie" on storage.objects
  for delete to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
