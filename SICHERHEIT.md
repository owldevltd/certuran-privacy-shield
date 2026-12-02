# Certuran Privacy Shield: Sicherheit und Nachprüfbarkeit

## Was das Plugin zusagt
- **Die Erkennung läuft lokal in Ihrem Browser.** Texte, Dokumente und Zuordnungen bleiben auf Ihrem Gerät. Privacy Shield sendet sie weder an Certuran noch an Dritte.
- **Pseudonymisierung, keine Anonymisierung.** Die Erkennung ist eine Hilfe und keine Garantie. Vor dem Senden können Sie jede Ersetzung prüfen.

## So prüfen Sie das nach
1. **Rechte im Manifest** (`manifest.json`): nur `storage`, `contextMenus`, `clipboardWrite`, `offscreen`, `sidePanel`, `alarms`,
   `activeTab` und `scripting`. Die letzten beiden braucht nur „Platzhalter ersetzen“ auf anderen Seiten, etwa in einem
   E-Mail-Entwurf. Zugriff gibt es dort erst nach Ihrem Klick oder Tastenkürzel und nur auf den aktuellen Tab.
   Dauerhaften Zugriff hat Privacy Shield ausschließlich auf die unterstützten KI-Chats. Kein `<all_urls>`, kein `tabs`, keine Server-Adressen.
2. **Content Security Policy** der Erweiterungsseiten: `connect-src 'self'`. Damit kann die Erweiterung technisch keine fremde Adresse ansprechen.
3. **Nichts wird nachgeladen:** Spracherkennung (`sprache.js`, `modell/*.bin`), Schriften und Bibliotheken liegen im Paket.
4. **Reproduzierbarer Build:** Aus diesem Quellcode entstehen mit `npm ci && node build.mjs` alle Dateien bitgleich.
   `PRUEFSUMMEN.txt` zum jeweiligen Release enthält die SHA-256 jeder Datei und des Pakets. Die Spracherkennung
   (`sprache.js`, `modell/*.bin`) ist eine nicht öffentliche Komponente. Sie ist im Paket enthalten, und ihre Prüfsummen stehen
   ebenfalls in `PRUEFSUMMEN.txt`. Sie läuft im Service Worker der Erweiterung und unterliegt denselben Einschränkungen
   (Rechte, CSP). Auch sie kann keine Daten versenden.
5. **Prüfstand:** `npm run e2e` protokolliert während aller Tests jede Netzwerkanfrage und schlägt fehl, sobald eine fremde Adresse
   angefragt wird. Außerdem prüft er, dass die Erweiterung einen `fetch` nach außen blockiert.

## Wo Daten liegen
| Was | Wo | Wie lange |
|---|---|---|
| Zuordnungen „nur diese Sitzung“ | Arbeitsspeicher der Erweiterung (`storage.session`) | bis Sie den Browser schließen |
| Zuordnungen „gemerkt“ | `storage.local`, verschlüsselt mit AES-GCM (Schlüssel im Gerät oder aus Ihrer PIN, PBKDF2 mit 310.000 Runden) | bis zur eingestellten Frist ohne Nutzung (Standard: 30 Tage) |
| Eigene Listen, Einstellungen | `storage.local` | bis Sie sie löschen |
| Protokoll für Datenschutzbeauftragte (abschaltbar) | `storage.local`, ohne Inhalte: Zeitpunkt, Seite, Aktion, Anzahl und Art | höchstens 5.000 Einträge |
| Exportdatei (nur auf Ihren Wunsch) | dort, wo Sie sie speichern; mit Passwort verschlüsselt oder, wenn Sie keines vergeben, lesbar | in Ihrer Hand |

Skripte von ChatGPT und anderen Seiten haben keinen Zugriff auf diese Speicher. **Grenze:** Nach dem Rücktausch stehen die Klarnamen
in der Anzeige der Chat-Seite. Privacy Shield sendet sie nicht, Skripte dieser Seite könnten sie aber lesen. Sie können das im
Plugin-Fenster abschalten („Klarnamen in Antworten anzeigen“).

## Drittkomponenten
Siehe `THIRD-PARTY-NOTICES.txt` im Paket: pdf.js (Apache-2.0), mammoth (BSD-2-Clause), postal-mime (MIT-0) und deren Abhängigkeiten,
Schriften unter SIL OFL 1.1.
