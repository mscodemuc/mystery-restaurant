-- Mystery Restaurant: Stufe 1 (Konto + Spielstand online)
-- Im SQL-Editor des Supabase-Projekts ausführen.

-- Ein Profil pro Spieler. Der Name ist einmalig (ohne Groß/Klein-Unterschied).
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text check (name is null or char_length(name) between 1 and 16),
  avatar      text not null default 'paolini',
  trophies    integer not null default 0 check (trophies >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists profiles_name_unique on public.profiles (lower(name));

-- Der Spielstand als JSON (wie Save.data im Spiel, ohne Club-Chat und Kommentare).
create table if not exists public.saves (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  data        jsonb not null,
  version     integer not null default 1,
  updated_at  timestamptz not null default now()
);

-- Neue Tabellen sind bei Supabase nicht mehr automatisch über die Data API erreichbar
-- (Änderung 2026). Deshalb hier ausdrücklich freigeben. Spieler mit automatischem
-- Konto (Anonymous Sign-In) haben die Rolle "authenticated", nicht "anon".
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.saves to authenticated;
grant all on public.profiles, public.saves to service_role;

alter table public.profiles enable row level security;
alter table public.saves    enable row level security;

-- Profile darf jeder angemeldete Spieler sehen (für Rangliste und Spielersuche),
-- ändern nur sein eigenes.
drop policy if exists "profiles lesen" on public.profiles;
create policy "profiles lesen" on public.profiles
  for select to authenticated using (true);
drop policy if exists "eigenes profil anlegen" on public.profiles;
create policy "eigenes profil anlegen" on public.profiles
  for insert to authenticated with check (id = auth.uid());
drop policy if exists "eigenes profil aendern" on public.profiles;
create policy "eigenes profil aendern" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Den Spielstand sieht und ändert nur der Spieler selbst.
drop policy if exists "eigener spielstand" on public.saves;
create policy "eigener spielstand" on public.saves
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Pokale dürfen Spieler später nicht selbst setzen: Ab Stufe 4 schreibt sie der Spielserver.
-- Bis dahin zählen sie wie heute im Spiel.
