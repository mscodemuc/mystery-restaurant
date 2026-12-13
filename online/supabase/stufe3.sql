-- Mystery Restaurant: Stufe 3 (echte Clubs, Club-Chat, Club-Einladungen)
-- Im SQL-Editor des Supabase-Projekts ausführen (nach schema.sql und stufe2.sql).
-- Regeln (Michi): jeder kann einen Club gründen, beitreten, verlassen, einladen, chatten;
-- höchstens 10 Spieler; der Gründer steht oben. Man ist in höchstens einem Club.

create table if not exists public.clubs (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 22),
  emoji       text not null default '⭐' check (char_length(emoji) <= 8),
  owner       uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.club_members (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  club_id    uuid not null references public.clubs (id) on delete cascade,
  joined_at  timestamptz not null default now()
);
create index if not exists club_members_club_idx on public.club_members (club_id);

create table if not exists public.club_messages (
  id          bigint generated always as identity primary key,
  club_id     uuid not null references public.clubs (id) on delete cascade,
  user_id     uuid references public.profiles (id) on delete set null,
  name        text not null check (char_length(name) between 1 and 16),
  body        text not null default '' check (char_length(body) <= 140),
  sticker     text check (sticker is null or char_length(sticker) <= 30),
  created_at  timestamptz not null default now()
);
create index if not exists club_messages_club_idx on public.club_messages (club_id, id desc);

create table if not exists public.invites (
  id          bigint generated always as identity primary key,
  club_id     uuid not null references public.clubs (id) on delete cascade,
  from_user   uuid not null references public.profiles (id) on delete cascade,
  from_name   text not null,
  to_user     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (club_id, to_user)
);

-- Freigaben für die Data API (Tabellen werden nicht automatisch freigegeben)
grant select on public.clubs, public.club_members to authenticated;
grant select, insert on public.club_messages to authenticated;
grant usage on sequence public.club_messages_id_seq to authenticated;
grant select, delete on public.invites to authenticated;
grant all on public.clubs, public.club_members, public.club_messages, public.invites to service_role;

alter table public.clubs         enable row level security;
alter table public.club_members  enable row level security;
alter table public.club_messages enable row level security;
alter table public.invites       enable row level security;

drop policy if exists "clubs lesen" on public.clubs;
create policy "clubs lesen" on public.clubs for select to authenticated using (true);
drop policy if exists "mitglieder lesen" on public.club_members;
create policy "mitglieder lesen" on public.club_members for select to authenticated using (true);

-- Chat: nur der eigene Club, schreiben nur als man selbst
drop policy if exists "chat lesen" on public.club_messages;
create policy "chat lesen" on public.club_messages for select to authenticated
  using (club_id = (select m.club_id from public.club_members m where m.user_id = auth.uid()));
drop policy if exists "chat schreiben" on public.club_messages;
create policy "chat schreiben" on public.club_messages for insert to authenticated
  with check (user_id = auth.uid() and club_id = (select m.club_id from public.club_members m where m.user_id = auth.uid()));

-- Einladungen: sehen kann man nur eigene (gesendet oder bekommen), löschen nur bekommene
drop policy if exists "einladungen lesen" on public.invites;
create policy "einladungen lesen" on public.invites for select to authenticated
  using (to_user = auth.uid() or from_user = auth.uid());
drop policy if exists "einladung ablehnen" on public.invites;
create policy "einladung ablehnen" on public.invites for delete to authenticated using (to_user = auth.uid());

-- Club verlassen: leerer Club wird gelöscht, sonst wird der älteste Spieler neuer Gründer
create or replace function public.leave_club() returns void
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  delete from club_members where user_id = auth.uid() returning club_id into c;
  if c is null then return; end if;
  if not exists (select 1 from club_members where club_id = c) then
    delete from clubs where id = c;
  elsif not exists (select 1 from club_members m where m.club_id = c and m.user_id = (select owner from clubs where id = c)) then
    update clubs set owner = (select user_id from club_members where club_id = c order by joined_at limit 1) where id = c;
  end if;
end $$;

create or replace function public.join_club(p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'nicht angemeldet'; end if;
  perform 1 from clubs where id = p_club for update;
  if not found then raise exception 'club_weg'; end if;
  if exists (select 1 from club_members where user_id = auth.uid() and club_id = p_club) then return; end if;
  if (select count(*) from club_members where club_id = p_club) >= 10 then raise exception 'club_voll'; end if;
  perform public.leave_club();
  insert into club_members (user_id, club_id) values (auth.uid(), p_club);
  delete from invites where to_user = auth.uid() and club_id = p_club;
end $$;

create or replace function public.create_club(p_name text, p_emoji text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if auth.uid() is null then raise exception 'nicht angemeldet'; end if;
  perform public.leave_club();
  insert into clubs (name, emoji, owner) values (trim(p_name), coalesce(nullif(p_emoji, ''), '⭐'), auth.uid()) returning id into c;
  insert into club_members (user_id, club_id) values (auth.uid(), c);
  return c;
end $$;

-- Einladen dürfen alle Mitglieder des Clubs
create or replace function public.invite_to_club(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid; n text;
begin
  select club_id into c from club_members where user_id = auth.uid();
  if c is null then raise exception 'kein_club'; end if;
  if exists (select 1 from club_members where user_id = p_user and club_id = c) then raise exception 'schon_drin'; end if;
  if (select count(*) from club_members where club_id = c) >= 10 then raise exception 'club_voll'; end if;
  select coalesce(name, 'Ein Spieler') into n from profiles where id = auth.uid();
  insert into invites (club_id, from_user, from_name, to_user) values (c, auth.uid(), n, p_user)
    on conflict (club_id, to_user) do update set created_at = now(), from_user = excluded.from_user, from_name = excluded.from_name;
end $$;

revoke all on function public.leave_club(), public.join_club(uuid), public.create_club(text, text), public.invite_to_club(uuid) from public, anon;
grant execute on function public.leave_club(), public.join_club(uuid), public.create_club(text, text), public.invite_to_club(uuid) to authenticated;
