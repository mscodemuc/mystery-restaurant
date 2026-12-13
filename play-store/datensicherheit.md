# Antworten für das Formular „Datensicherheit“ (Play Console)

Stand: Spiel-Version 247 mit Online-Modus (Supabase + Spielserver auf Fly.io). Keine Werbung, keine Tracker, keine Analyse-Tools.
Wenn sich am Spiel etwas ändert (z. B. Werbung, echte Käufe, E-Mail), müssen diese Antworten angepasst werden.

## Allgemein
- Erhebt oder teilt die App Nutzerdaten? **Ja**
- Werden alle Daten bei der Übertragung verschlüsselt? **Ja** (alles läuft über https/wss)
- Können Nutzer das Löschen ihrer Daten beantragen? **Ja**
- Link zum Löschen: `https://mscodemuc.github.io/mystery-restaurant/konto-loeschen.html`
- Kontoerstellung: **„Meine App erlaubt Nutzern, ein Konto zu erstellen“** → Methode: **Andere** (automatisches Konto ohne E-Mail, mit Konto-Code)

## Welche Daten werden erhoben? (nichts davon wird an Dritte weitergegeben)

| Datentyp in Play Console | Was es im Spiel ist | Erhoben | Geteilt | Optional? | Zweck |
|---|---|---|---|---|---|
| Persönliche Daten → **Nutzer-IDs** | zufällige Konto-Nummer, selbst gewählter Spielername | Ja | Nein | Nein (Konto entsteht automatisch) | App-Funktionen, Kontoverwaltung |
| Nachrichten → **Sonstige In-App-Nachrichten** | Club-Chat | Ja | Nein | Ja (nur wer im Chat schreibt) | App-Funktionen |
| App-Aktivitäten → **Sonstige Nutzeraktionen** | Spielstand, Pokale, Club, Einladungen | Ja | Nein | Nein | App-Funktionen |

Nicht erhoben: Standort, Kontakte, Fotos, E-Mail, echter Name, Telefonnummer, Werbe-ID, Gerätekennungen, Zahlungsdaten.

Hinweis: Die IP-Adresse sehen GitHub, Supabase und Fly.io nur technisch beim Verbinden. Google zählt Daten, die nur kurz zur Übertragung verarbeitet werden, nicht als „erhoben“.

Wichtig: Diese Antworten müssen zur Datenschutzerklärung passen (`datenschutz.html`). Die Platzhalter dort (Name, Adresse, E-Mail) müssen vorher ausgefüllt sein.
