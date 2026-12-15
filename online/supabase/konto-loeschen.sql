-- Mystery Restaurant: Spieler können ihr Konto selbst löschen (Pflicht für den Google Play Store).
-- Einmal im Supabase SQL-Editor ausführen.
-- Löscht den Spieler aus auth.users. Profil, Spielstand, Club-Platz und Einladungen gehen über
-- "on delete cascade" mit weg, Club-Nachrichten bleiben ohne Konto-Nummer stehen (on delete set null).
-- Vorher verlässt er seinen Club, damit ein anderer Gründer wird oder ein leerer Club verschwindet.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'nicht angemeldet'; end if;
  perform public.leave_club();
  delete from auth.users where id = u;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
