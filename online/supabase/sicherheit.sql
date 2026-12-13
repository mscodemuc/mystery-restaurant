-- Mystery Restaurant: Sicherheits-Update (nach stufe3.sql im SQL-Editor ausführen)
-- 1. Im Club-Chat steht immer der echte Spielername (niemand kann sich als jemand anderes ausgeben).
-- 2. Höchstens 5 Chat-Nachrichten in 10 Sekunden pro Spieler (gegen Spam).

create or replace function public.club_message_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select coalesce(nullif(name, ''), 'Spieler') into new.name from profiles where id = auth.uid();
  if new.name is null then new.name := 'Spieler'; end if;
  if (select count(*) from club_messages where user_id = auth.uid() and created_at > now() - interval '10 seconds') >= 5 then
    raise exception 'zu_schnell';
  end if;
  new.created_at := now();
  return new;
end $$;

drop trigger if exists club_message_check on public.club_messages;
create trigger club_message_check before insert on public.club_messages
  for each row execute function public.club_message_check();
