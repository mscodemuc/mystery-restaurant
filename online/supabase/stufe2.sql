-- Mystery Restaurant: Stufe 2 (Weltrangliste, Spielersuche, Profile)
-- Im SQL-Editor des Supabase-Projekts ausführen (nach schema.sql).

-- Was andere im Profil-Fenster sehen: Meisterkoch-Zahl und Lieblingscharakter
alter table public.profiles add column if not exists mk  integer not null default 0 check (mk between 0 and 999);
alter table public.profiles add column if not exists fav text check (fav is null or char_length(fav) <= 40);

-- Schnell nach Pokalen sortieren
create index if not exists profiles_trophies_idx on public.profiles (trophies desc);
