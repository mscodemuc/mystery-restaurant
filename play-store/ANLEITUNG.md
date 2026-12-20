# Mystery Restaurant in den Google Play Store bringen

Das Spiel bleibt eine Webseite (GitHub Pages). Für den Play Store wird sie in eine kleine Android-Hülle gepackt,
eine **Trusted Web Activity (TWA)**. Die App öffnet dann einfach das Spiel im Vollbild, ohne Adressleiste.
Jede Änderung am Spiel ist sofort auch in der App, ohne neues Update im Play Store.

Paketname (nie mehr änderbar!): `io.github.mscodemuc.mysteryrestaurant`

## 1. Entwicklerkonto (muss ein Erwachsener machen)
- https://play.google.com/console → Konto anlegen, **25 $ einmalig**.
- Privatperson oder Organisation (z. B. Firma). Organisation braucht eine D-U-N-S-Nummer (kostenlos, kann Wochen dauern),
  dafür entfällt der Test mit 12 Personen (siehe Schritt 5).
- Google prüft den Ausweis. Name und (bei Organisationen) Adresse stehen später öffentlich im Store.

## 2. Vorher im Spiel klären
- Platzhalter in `datenschutz.html`, `impressum.html` und `konto-loeschen.html` ausfüllen (Name, Adresse, E-Mail).
- `online/supabase/konto-loeschen.sql` einmal im Supabase SQL-Editor ausführen (sonst geht „Konto löschen“ nicht).
- Echtgeld-Knöpfe („Oder für 5,99 €“, Pass 10 €, Angebote): In einer Play-App dürfen digitale Sachen nur über
  **Google Play Billing** verkauft werden. Bis das gebaut ist, die Euro-Knöpfe in der App ausblenden.
- Namen nah an anderen Spielen (z. B. „Showdown“, „Knockout“, „Superselten“) besser umbenennen, Google lehnt Nachahmer ab.

## 3. App-Paket bauen (am Computer, ca. 15 Minuten)
Am einfachsten mit **PWABuilder** (läuft im Browser, nichts installieren):
1. https://www.pwabuilder.com öffnen, `https://mscodemuc.github.io/mystery-restaurant/` eingeben.
2. „Package for stores“ → **Android** → „Generate“.
3. In den Optionen: Package ID `io.github.mscodemuc.mysteryrestaurant`, App name „Mystery Restaurant“,
   Display mode **Fullscreen**, Orientation **Landscape**, Signing key: **neu erstellen lassen**.
4. Die ZIP-Datei herunterladen. Darin: die `.aab`-Datei (für Play), der **Signaturschlüssel** (`.keystore`) und ein Textfile mit dem Passwort.
   → Schlüssel + Passwort gut aufheben (z. B. Passwort-Manager)! Ohne sie gibt es nie wieder ein Update.

(Alternativ mit dem Kommandozeilen-Werkzeug Bubblewrap: `npx @bubblewrap/cli init --manifest https://mscodemuc.github.io/mystery-restaurant/manifest.webmanifest`.)

## 4. Verknüpfung Webseite ↔ App (damit keine Adressleiste erscheint)
Android prüft eine Datei ganz oben auf der Domain: `https://mscodemuc.github.io/.well-known/assetlinks.json`.
Die liegt **nicht** in diesem Repository, weil das Spiel in einem Unterordner läuft. So geht es:
1. Auf GitHub ein neues, öffentliches Repository mit dem Namen **`mscodemuc.github.io`** anlegen.
2. Dort zwei Dateien hinlegen: `.nojekyll` (leer) und `.well-known/assetlinks.json` (Vorlage: `play-store/assetlinks.json`).
3. Settings → Pages → Branch `main` aktivieren.
4. Den SHA-256-Fingerabdruck eintragen: Play Console → App → **Testen und veröffentlichen → App-Integrität → App-Signatur**
   → „SHA-256-Zertifikat-Fingerabdruck“ des **App-Signaturschlüssels** kopieren. (PWABuilder liefert auch eine fertige
   assetlinks.json mit; Google signiert aber neu, darum den Fingerabdruck aus der Play Console zusätzlich eintragen.)

## 5. Testen mit 12 Personen, 14 Tage (nur bei privatem Konto)
Neue private Konten müssen erst einen **geschlossenen Test** machen: mindestens **12 Tester**, die **14 Tage am Stück**
dabei bleiben. Erst danach kann man „Zugriff auf Produktion beantragen“.
- Tester brauchen ein Android-Handy **mit Google Play** (viele neuere Huawei-Handys haben das nicht).
- Tester-E-Mail-Adressen in einer Liste eintragen, Link verschicken, Tester tippen „Tester werden“ und installieren.
- Wer zwischendurch austritt, startet seine 14 Tage neu.

## 6. Formulare in der Play Console
- **Datenschutzerklärung**: `https://mscodemuc.github.io/mystery-restaurant/datenschutz.html`
- **Datensicherheit**: Antworten stehen in `play-store/datensicherheit.md`.
- **Konto löschen**: `https://mscodemuc.github.io/mystery-restaurant/konto-loeschen.html`
- **Zielgruppe und Inhalte**: Wenn Kinder unter 13 dazugehören, gilt die **Familienrichtlinie** (siehe unten).
- **Inhaltsbewertung (IARC)**: Fragebogen ehrlich ausfüllen (Comic-Gewalt, Chat zwischen Spielern, Käufe im Spiel).
- **Werbung**: Nein. **App-Zugriff**: alles ohne Anmeldung erreichbar.
- **Store-Eintrag**: Texte in `play-store/store-eintrag.md`, Icon `icons/icon-512.png`, Vorstellungsgrafik 1024×500, Screenshots.

## Familienrichtlinie (falls Zielgruppe unter 13)
Google verlangt dann unter anderem:
- Vor dem Club-Chat ein Hinweis, im Internet vorsichtig zu sein.
- Eltern müssen den Chat ausschalten können (z. B. mit Eltern-PIN).
- Bei gemischter Zielgruppe (Kinder und Erwachsene): eine neutrale Altersabfrage beim Start.
- Keine Tricks, die zum Kaufen drängen („Nur für kurze Zeit!“ ist heikel). Spielgeld klar von Echtgeld trennen.

## Updates
Das Spiel selbst wird wie bisher über GitHub aktualisiert. Ein neues App-Paket braucht man nur, wenn sich
Name, Icon, Paket-Einstellungen oder die Android-Zielversion ändern (Google verlangt etwa einmal im Jahr eine neuere).

## Chat-Moderation (Pflicht wegen Club-Chat)
Google verlangt Melden, Blockieren und dass sich jemand um Meldungen kümmert.
- Einmal ausführen: `online/supabase/melden-blockieren.sql` im Supabase SQL-Editor.
- **Meldungen ansehen:** Supabase → Table Editor → `meldungen`. Dort stehen Text, Name, Grund und die `gemeldet`-Konto-Nummer.
  Erledigte Meldungen auf `erledigt = true` setzen. Am besten jeden Tag kurz reinschauen.
- **Nachricht löschen:** Table Editor → `club_messages` → Zeile mit der `nachricht_id` löschen (3 Meldungen löschen sie automatisch).
- **Spieler sperren:** Table Editor → `gesperrt` → neue Zeile, `user_id` = `gemeldet` aus der Meldung. Gesperrte können nicht mehr chatten, einladen oder Clubs gründen. Entsperren: Zeile löschen.
- Regeln für Spieler: `nutzungsregeln.html` (müssen vor dem ersten Chat bestätigt werden).
