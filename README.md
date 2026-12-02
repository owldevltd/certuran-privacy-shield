# Certuran Privacy Shield

Browser-Erweiterung für Chrome: pseudonymisiert Namen, Adressen, Kontodaten und Dokumente lokal im Browser, bevor sie in einem
KI-Chat landen. In den Antworten stehen wieder die Klarnamen. Unterstützt werden ChatGPT, Claude, Gemini, Microsoft Copilot,
Microsoft 365 Copilot, Le Chat von Mistral und Langdock.

Installieren Sie die Erweiterung bitte über den Chrome Web Store. Dieses Repository dient dazu, den Code einzusehen und
nachzuprüfen, dass das Store-Paket genau diesem Quellcode entspricht.

## Aufbau
- `core/`: Format-Erkennung (IBAN, E-Mail, Telefon, Steuer-ID …), Platzhalter und Rücktausch, eigene Listen
- `extension/`: die Chrome-Erweiterung (Manifest V3), Dokument-Extraktion, Oberfläche de/en, Prüfstände unter `e2e/`
- `SICHERHEIT.md`: was die Erweiterung zusagt und wie Sie es nachprüfen

Die Spracherkennung für Namen, Firmen und Orte (`sprache.js`, `modell/*.bin`) ist nicht öffentlich. Sie liegt im Store-Paket,
ihre Prüfsummen stehen in `PRUEFSUMMEN.txt` zum jeweiligen Release.

## Bauen und prüfen
```
cd core && npm ci && npm test
cd ../extension && npm ci && node build.mjs --paket
```
Ohne die Spracherkennung entsteht ein unvollständiges Paket. Die öffentlichen Dateien darin können Sie mit `PRUEFSUMMEN.txt`
vergleichen.

## Lizenz
Wahlweise PolyForm Internal Use 1.0.0 (Nutzung im eigenen Unternehmen) oder PolyForm Strict 1.0.0 (private Nutzung), siehe
`LICENSE`. Weitergabe und Veröffentlichung, auch geänderter Fassungen, sind nicht erlaubt. „Certuran“ ist eine Marke der
OwlDev Limited; die Lizenz räumt daran keine Rechte ein. Beiträge nehmen wir derzeit nicht an; Fehler und Hinweise
gern an die Support-Adresse im Store-Eintrag.

---

**English:** Chrome extension that pseudonymises personal data locally before it reaches an AI chat and shows the real names
again in replies. Install it from the Chrome Web Store; this repository lets you inspect the code and verify the store package
against `PRUEFSUMMEN.txt`. Licensed under your choice of PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0, see `LICENSE`.
No distribution, no trademark rights.
