# Online-Modus (in Arbeit)

Dieser Ordner gehört zum Online-Modus. Er lebt auf einem eigenen Branch, damit die
laufenden Änderungen am Spiel auf `main` nicht blockiert werden. `main` wird regelmäßig
hier hineingemischt.

Plan: https://claude.ai/artifact/UEMKsw6GeJdKsD3QJVKS4J

## Aufbau

- **Spiel im Browser** (`index.html`, GitHub Pages) bleibt wie heute.
- **Supabase**: Konto, Spielstand, Weltrangliste, Profile, Spielersuche, Clubs, Club-Chat,
  Einladungen, wer online ist.
- **Spielserver** (Colyseus auf Fly.io): rechnet die Matches, sucht Mitspieler,
  verhindert Schummeln. Leere Plätze werden mit Bots gefüllt, bis genug echte Spieler da sind.

## Stufen

1. Konto (automatisch, ohne E-Mail) und Spielstand online  ← als Nächstes
2. Echte Weltrangliste, Spielersuche, Profile
3. Echte Clubs, Club-Chat, Einladungen
4. Echte Matches auf dem Spielserver
5. Bots abschalten, sobald genug echte Spieler da sind

## Was fehlt noch

- Supabase-Projekt (Region Frankfurt) und Fly.io-Konto, angelegt von einem Erwachsenen.
- Danach: `supabase/schema.sql` im SQL-Editor von Supabase ausführen und
  „Anonymous Sign-Ins“ unter Authentication einschalten.

Der öffentliche Supabase-Schlüssel („anon key“) darf ins Spiel. Der geheime
„service_role“-Schlüssel gehört nie in dieses Repository.
