-- Mystery Restaurant: Melden, Blockieren und Sperren im Club-Chat (Pflicht für den Google Play Store).
-- Einmal im Supabase SQL-Editor ausführen (nach stufe3.sql und sicherheit.sql). Man kann es gefahrlos nochmal ausführen.
--
-- Was es macht:
-- 1. Tabelle "blockiert": wen ein Spieler blockiert hat. Dessen Nachrichten sieht er nicht mehr,
--    dessen Einladungen bekommt er nicht mehr.
-- 2. Tabelle "meldungen": gemeldete Nachrichten mit einer Kopie des Textes. Nur du siehst sie
--    (Supabase → Table Editor → meldungen).
--    Melden 3 verschiedene Spieler dieselbe Nachricht, wird sie automatisch gelöscht.
-- 3. Tabelle "gesperrt": wer hier drinsteht, kann nicht mehr chatten, einladen oder Clubs gründen.
--    Sperren: im Table Editor bei "gesperrt" eine Zeile mit der user_id einfügen (die steht in der Meldung).

-- ---------- 1. Blockieren ----------
create table if not exists public.blockiert (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blocked    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked),
  check (user_id <> blocked)
);
alter table public.blockiert enable row level security;
grant select, insert, delete on public.blockiert to authenticated;
drop policy if exists "eigene blockierte lesen" on public.blockiert;
create policy "eigene blockierte lesen" on public.blockiert for select to authenticated using (user_id = auth.uid());
drop policy if exists "blockieren" on public.blockiert;
create policy "blockieren" on public.blockiert for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "entblocken" on public.blockiert;
create policy "entblocken" on public.blockiert for delete to authenticated using (user_id = auth.uid());

-- Einladungen von blockierten Spielern sieht man nicht
drop policy if exists "einladungen lesen" on public.invites;
create policy "einladungen lesen" on public.invites for select to authenticated
  using ((to_user = auth.uid() and not exists (select 1 from public.blockiert b where b.user_id = auth.uid() and b.blocked = invites.from_user))
         or from_user = auth.uid());

-- ---------- 2. Melden ----------
create table if not exists public.meldungen (
  id           bigint generated always as identity primary key,
  von          uuid default auth.uid() references public.profiles (id) on delete set null,
  gemeldet     uuid references public.profiles (id) on delete set null,
  gemeldet_name text,
  nachricht_id bigint,
  club_id      uuid,
  text         text,
  grund        text check (char_length(grund) <= 40),
  erledigt     boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (von, nachricht_id)
);
alter table public.meldungen enable row level security;
-- Keine Policies: Spieler können Meldungen weder lesen noch direkt schreiben, nur über report_message().

create or replace function public.report_message(p_msg bigint, p_grund text) returns void
language plpgsql security definer set search_path = public as $$
declare m club_messages; n int;
begin
  if auth.uid() is null then raise exception 'nicht angemeldet'; end if;
  select * into m from club_messages where id = p_msg;
  if m.id is null then return; end if; -- schon gelöscht
  if m.club_id is distinct from (select club_id from club_members where user_id = auth.uid()) then raise exception 'nicht_im_club'; end if;
  if m.user_id = auth.uid() then raise exception 'eigene_nachricht'; end if;
  insert into meldungen (von, gemeldet, gemeldet_name, nachricht_id, club_id, text, grund)
    values (auth.uid(), m.user_id, m.name, m.id, m.club_id, coalesce(nullif(m.body, ''), '[Sticker ' || coalesce(m.sticker, '') || ']'), left(coalesce(p_grund, ''), 40))
    on conflict (von, nachricht_id) do nothing;
  select count(distinct von) into n from meldungen where nachricht_id = p_msg;
  if n >= 3 then delete from club_messages where id = p_msg; end if;
end $$;
revoke all on function public.report_message(bigint, text) from public, anon;
grant execute on function public.report_message(bigint, text) to authenticated;

-- ---------- 3. Sperren ----------
create table if not exists public.gesperrt (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  grund      text,
  created_at timestamptz not null default now()
);
alter table public.gesperrt enable row level security;
grant select on public.gesperrt to authenticated;
drop policy if exists "eigene sperre lesen" on public.gesperrt;
create policy "eigene sperre lesen" on public.gesperrt for select to authenticated using (user_id = auth.uid());

create or replace function public.ist_gesperrt() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from gesperrt where user_id = auth.uid());
$$;

-- Chat-Prüfung aus sicherheit.sql, jetzt zusätzlich mit Sperre
create or replace function public.club_message_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from gesperrt where user_id = auth.uid()) then raise exception 'gesperrt'; end if;
  select coalesce(nullif(name, ''), 'Spieler') into new.name from profiles where id = auth.uid();
  if new.name is null then new.name := 'Spieler'; end if;
  if (select count(*) from club_messages where user_id = auth.uid() and created_at > now() - interval '10 seconds') >= 5 then
    raise exception 'zu_schnell';
  end if;
  new.created_at := now();
  return new;
end $$;

-- Gesperrte Spieler können keine Clubs gründen und niemanden einladen
create or replace function public.gesperrt_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from gesperrt where user_id = auth.uid()) then raise exception 'gesperrt'; end if;
  return new;
end $$;
drop trigger if exists gesperrt_check on public.clubs;
create trigger gesperrt_check before insert on public.clubs for each row execute function public.gesperrt_check();
drop trigger if exists gesperrt_check on public.invites;
create trigger gesperrt_check before insert on public.invites for each row execute function public.gesperrt_check();

grant all on public.blockiert, public.meldungen, public.gesperrt to service_role;
