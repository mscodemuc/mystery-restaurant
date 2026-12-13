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

1. Konto (automatisch, ohne E-Mail) und Spielstand online  ← gebaut (`online/online.js`)
2. Echte Weltrangliste, Spielersuche, Profile  ← gebaut (braucht `supabase/stufe2.sql`)
3. Echte Clubs, Club-Chat, Einladungen  ← gebaut (braucht `supabase/stufe3.sql`)
4. Echte Matches auf dem Spielserver  ← in Arbeit (`server/`, läuft auf https://mystery-restaurant-spiel.fly.dev/health)
5. Bots abschalten, sobald genug echte Spieler da sind

## Einrichtung (erledigt am 11.12.2026)

- Supabase-Projekt angelegt, `supabase/schema.sql` ausgeführt, „Anonymous Sign-Ins“ an.
- Fly.io kommt erst in Stufe 4.

## Wie Stufe 1 funktioniert

- `online/online.js` wird nach dem Spiel geladen. Das Spiel gibt dafür nur `window.MR = { Save, toast, totalTrophies }` heraus.
- Beim Start bekommt jeder automatisch ein Konto. Jedes `Save.save()` wird nach 4 Sekunden hochgeladen.
- Ist der Online-Stand neuer als der auf dem Gerät (anderes Gerät, Spiel neu installiert), wird er übernommen.
- Namen sind einmalig (ohne Groß/Klein-Unterschied).
- Konto-Code (Profil → „🔑 Konto-Code“, z. B. KOCH-5W4V-W7K6-QZKW): damit meldet man sich auf einem anderen Gerät an.
  Intern: E-Mail = erste 6 Zeichen @spieler.mystery-restaurant.app, Passwort = alle 12 Zeichen.
  Dafür ist in Supabase „Confirm email“ aus, es werden nie Mails verschickt.
- Ohne Internet läuft alles wie vorher, das Wolken-Zeichen ☁️ hinter der Versionsnummer fehlt dann.
- Beim Mergen nach `main` die Version in `sw.js` und im Spiel erhöhen.

Der öffentliche Supabase-Schlüssel („anon key“) darf ins Spiel. Der geheime
„service_role“-Schlüssel gehört nie in dieses Repository.

## Spielserver (Stufe 4)

- `server/core.js` lädt die Spiel-Logik direkt aus `index.html` (Abschnitte 1–2 und 4) und ersetzt Grafik, Musik und Menü durch Platzhalter.
  Die Abschnitts-Überschriften `/* ===… N) …` in `index.html` müssen deshalb bleiben.
- `server/index.js`: `/health` und WebSocket `/ws` (Anmeldung mit Supabase-Token, Partys bis 3 Spieler).
- Hochladen: GitHub Actions `.github/workflows/fly-deploy.yml` mit dem Secret `FLY_API_TOKEN`, App `mystery-restaurant-spiel` in Frankfurt.
