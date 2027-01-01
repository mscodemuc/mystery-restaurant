# Produkte für die Play Console

In der Play Console unter *Monetarisieren > Produkte > In-App-Produkte* (Einmalkäufe) jedes Produkt mit **genau dieser Produkt-ID** anlegen und aktivieren. Die IDs kann man später nicht mehr ändern.
Der Preis kommt immer aus der Play Console; die Preise unten sind die, die im Spiel auf den Knöpfen stehen.

26 Produkte:

| Produkt-ID | Name | Preis |
|---|---|---|
| `skin_pizzabrot` | Skin Pizzabrot | 5,99 € |
| `skin_kaesepizza` | Skin Käsepizza | 5,99 € |
| `skin_mechapowi` | Skin Mecha Powi | 6,99 € |
| `skin_agent` | Skin Geheimagent Pommes | 7,50 € |
| `skin_blaubeer` | Skin Blaubeeren Pommes | 6,00 € |
| `skin_obstsalat` | Skin Obstsalat Salabam | 2,99 € |
| `skin_psycho` | Skin Psycho Donut | 3,99 € |
| `skin_bayern` | Skin Bayerisches Steak | 5,99 € |
| `skin_mecha` | Skin Mecha Toasty | 6,99 € |
| `skin_physik` | Skin Physiklehrer Dr. Broth | 4,99 € |
| `skin_weise` | Skin Weiser Rey | 6,99 € |
| `skin_oni` | Skin Oni Sushi | 9,99 € |
| `skin_stardefti` | Skin Stargefilden-Defti | 8,99 € |
| `skin_cyber` | Skin Cyber-Rey | 8,99 € |
| `char_mystery` | Charakter Mystery-Muffin | 20,00 € |
| `angebot_char_mystery` | Angebot Charakter mystery | 20,00 € |
| `angebot_char_terrine` | Angebot Charakter terrine | 17,00 € |
| `angebot_char_powi` | Angebot Charakter powi | 15,00 € |
| `angebot_skin_onimonster` | Nur kurz: Oni Monster Rey | 15,99 € |
| `angebot_skin_oni` | Nur kurz: Oni Sushi | 5,99 € |
| `angebot_skin_onipaolini` | Nur kurz: Oni Paolini | 4,99 € |
| `angebot_skin_onipowi` | Nur kurz: Oni Powi | 4,99 € |
| `angebot_skin_mutant` | Nur kurz: Mutierender Burger | 4,99 € |
| `gewuerze_500` | Großer Gewürzsack (500 Gewürze) | 10,00 € |
| `pass_s2` | Mystery Pass Season 2 (Suppi Edition, gibt Suppi) | 10,00 € |
| `passplus_s2` | Mystery Pass Plus Season 2 (Suppi + Skin Wütender Medium + 10.000 Münzen + 500 Gewürze) | 14,99 € |

## Einschalten (nach der Freischaltung im Play Store)

1. Alle Produkte oben in der Play Console anlegen und aktivieren (Händlerkonto/Zahlungsprofil muss verknüpft sein).
2. Beim Bauen der App (Bubblewrap) in `twa-manifest.json` `"features": { "playBilling": { "enabled": true } }` setzen, neu bauen, hochladen. Bei PWABuilder die Option für Google Play Billing anhaken.
3. In `billing/billing.js` den Schalter `BEZAHLEN_AN` auf `true` stellen und Version/Service Worker erhöhen.
4. Testen mit einem Lizenztester-Konto (Play Console > Einstellungen > Lizenztests): dort werden Käufe nicht echt abgebucht.

Hinweise: Alle Produkte sind „verbrauchbar“. Das Spiel merkt sich im Spielstand, was gekauft ist (online über den Konto-Code gesichert). Jede Pass-Season braucht neue IDs (`pass_s2`, `passplus_s2`), dafür in `billing.js` `PASS_SEASON` ändern.
