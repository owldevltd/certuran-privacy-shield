/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Ende-zu-Ende-Prüfstand: lädt dist-e2e/ in Chromium und prüft das Plugin gegen eine ChatGPT-Nachbildung.
 * Aufruf: npm run e2e   (CHROMIUM=/pfad optional)
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const hier = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(hier, '../dist-e2e');
const WWW = path.join(hier, 'www');
const ORIGIN = 'http://localhost:8765';
const server = http.createServer((q, r) => {
  const f = path.join(WWW, q.url === '/' || q.url.startsWith('/c/') ? 'index.html' : q.url.split('?')[0]);
  if (!f.startsWith(WWW) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' }).end(fs.readFileSync(f));
}).listen(8765);

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'cps-e2e-')), {
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: false, locale: 'de-DE', env: { ...process.env, LANGUAGE: 'de', LANG: 'de_DE.UTF-8' }, // Oberflächensprache des Browsers (chrome.i18n)
  args: ['--headless=new', '--no-sandbox', '--lang=de-DE', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
// Prüfbare Netzwerkfreiheit: jede Anfrage außerhalb von Prüfstand/Erweiterung wird notiert
const fremd = [];
const beobachte = (c) => c.on('request', (r) => { if (!/^(http:\/\/localhost:8765|chrome-extension:|data:|blob:)/.test(r.url())) fremd.push(r.url()); });
beobachte(ctx);
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');

const ergebnisse = [];
const pruefe = (name, ok, info = '') => { ergebnisse.push({ name, ok }); console.log(`${ok ? '✔' : '✘'} ${name}${info ? '  — ' + String(info).replace(/\n/g, '⏎').slice(0, 140) : ''}`); };
const editorText = (p) => p.evaluate(() => document.querySelector('#prompt-textarea').innerText);
const hinweis = (p) => p.evaluate(() => document.querySelector('cps-privacy-shield')?.shadowRoot?.querySelector('.hinweis:not([hidden])')?.textContent ?? '');
const banner = (p) => p.evaluate(() => document.querySelector('cps-privacy-shield')?.shadowRoot?.querySelector('.banner:not([hidden])')?.textContent ?? '');
const dialog = (p) => p.evaluate(() => document.querySelector('cps-privacy-shield')?.shadowRoot?.querySelector('.dialog')?.textContent ?? '');
const dialogKlick = (p, cls) => p.evaluate((c) => document.querySelector('cps-privacy-shield').shadowRoot.querySelector(`.dialog .${c}`).click(), cls);
async function neueSeite(pfad = '/') {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('   Seitenfehler:', e.message));
  await p.goto(ORIGIN + pfad);
  await p.waitForFunction(() => window.__pm && document.querySelector('cps-privacy-shield'));
  return p;
}
async function einfuegen(p, text) {
  await p.click('#prompt-textarea');
  await p.evaluate((t) => navigator.clipboard.writeText(t), text);
  await p.keyboard.press('Control+V');
  await p.waitForTimeout(900); // Erkennung im Service Worker (erster Aufruf lädt das Modell)
}
const anTab = (typ) => sw.evaluate(async (t) => { const [tab] = await chrome.tabs.query({ url: 'http://localhost:8765/*' }); return chrome.tabs.sendMessage(tab.id, { typ: t }); }, typ);

const TEXT = 'Hallo zusammen,\n\nanbei die Mail von Markus Weber (markus.weber@example.de, Tel. 0171 2345678). Herr Weber bittet um Rückruf, Markus ist ab Montag in Köln.';

// ------------------------------------------------------------------ 1. Einfügen + Rückweg + Kopieren
{
  const p = await neueSeite('/c/test-chat-1');
  await einfuegen(p, TEXT);
  const t = await editorText(p);
  pruefe('Einfügen: Platzhalter statt Klartext', /\[VORNAME_1\] \[NACHNAME_1\]/.test(t) && !/Markus|Weber|2345678|example/.test(t), t);
  pruefe('Einfügen: Absätze bleiben erhalten', (await p.evaluate(() => document.querySelectorAll('#prompt-textarea p').length)) >= 2);
  pruefe('Einfügen: Hinweis mit Anzahl', /\d+ (Stellen pseudonymisiert|items pseudonymised)/.test(await hinweis(p)), await hinweis(p));
  pruefe('Senden-Button aktiv', await p.isEnabled('#send'));
  await p.keyboard.press('Control+Z'); await p.waitForTimeout(100);
  pruefe('Strg+Z nimmt das Einfügen zurück', (await editorText(p)).trim() === '');
  await einfuegen(p, TEXT);
  await p.click('#send');
  await p.waitForFunction(() => window.__streamDone, null, { timeout: 15000 });
  await p.waitForTimeout(400);
  const antwort = await p.evaluate(() => document.querySelector('[data-message-author-role=assistant]').innerText);
  pruefe('Rückweg: Antwort mit Klarnamen (auch Genitiv/tolerante Formen)', antwort.includes('Lieber Markus,') && antwort.includes('Herr Weber') && antwort.includes('Webers Akte') && !/\[(VORNAME|NACHNAME)_/.test(antwort), antwort);
  const eigene = await p.evaluate(() => document.querySelector('[data-message-author-role=user]').innerText);
  pruefe('Rückweg: eigene Nachricht mit Klarnamen', eigene.includes('Markus Weber') && eigene.includes('0171 2345678'), eigene);
  await p.click('.copy'); await p.waitForTimeout(400);
  const ablage = await p.evaluate(() => navigator.clipboard.readText());
  pruefe('Kopieren-Button: Klarnamen in der Zwischenablage', ablage.includes('Lieber Markus,') && !ablage.includes('[VORNAME'), ablage);
  await p.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('[data-message-author-role=assistant] p:nth-child(2)')); getSelection().removeAllRanges(); getSelection().addRange(r); });
  await p.keyboard.press('Control+C'); await p.waitForTimeout(200);
  pruefe('Markieren + Strg+C: Klarnamen', (await p.evaluate(() => navigator.clipboard.readText())).includes('Markus'));

  // 2. Tresor übersteht Neuladen (Sitzungsspeicher): gleiche Person → gleiche Nummer
  await p.reload(); await p.waitForFunction(() => window.__pm && document.querySelector('cps-privacy-shield'));
  await einfuegen(p, 'Bitte Markus Weber und Anna Schulz einladen.');
  const t2 = await editorText(p);
  pruefe('Tresor übersteht Neuladen (gleiche Nummern)', t2.includes('[VORNAME_1] [NACHNAME_1]') && /\[VORNAME_2\]/.test(t2), t2);

  // 3. Warnbanner bei unbekannten Platzhaltern
  await p.evaluate(() => { const d = document.createElement('div'); d.setAttribute('data-message-author-role', 'assistant'); d.textContent = 'Liebe [VORNAME_9], danke!'; document.querySelector('#thread').append(d); });
  await p.waitForTimeout(1200);
  pruefe('Warnbanner bei fehlender Zuordnung', /Zuordnung fehlt|mapping is missing/.test(await banner(p)), await banner(p));
  await p.close();
}

// ------------------------------------------------------------------ 4. Text ohne Funde bleibt unverändert
{
  const p = await neueSeite('/c/test-chat-2');
  await einfuegen(p, 'Wie spät ist es eigentlich?');
  pruefe('Text ohne Funde unverändert, kein Hinweis', (await editorText(p)).trim() === 'Wie spät ist es eigentlich?' && !(await hinweis(p)));
  await p.close();
}

// ------------------------------------------------------------------ 5. Bilder/Dateien: Nachfrage
for (const [label, klick, erwartet] of [['Abbrechen', 'nein', 0], ['Trotzdem senden', 'ja', 1]]) {
  const p = await neueSeite('/c/test-chat-3');
  await p.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'screenshot.png', { type: 'image/png' }));
    document.querySelector('#prompt-textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await p.waitForTimeout(300);
  const d = await dialog(p);
  pruefe(`Bild einfügen → Nachfrage (${label})`, /Bild kann nicht geprüft werden|Image cannot be checked/.test(d), d);
  await dialogKlick(p, klick); await p.waitForTimeout(500);
  const n = await p.evaluate(() => window.__attached.length);
  pruefe(`Bild: ${label} → ${erwartet} Anhang`, n === erwartet, `${n} Anhänge`);
  await p.close();
}
{
  const p = await neueSeite('/c/test-chat-4');
  await p.evaluate(() => {
    const t = document.querySelector('#thread');
    const dt = new DataTransfer();
    dt.items.add(new File(['Vertrag von Markus Weber'], 'Vertrag_Weber.pdf', { type: 'application/pdf' }));
    for (const ty of ['dragenter', 'dragover', 'drop']) t.dispatchEvent(new DragEvent(ty, { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  // Seit M3: erst Extraktionsversuch (kaputtes PDF), dann Nachfrage
  await p.waitForFunction(() => document.querySelector('cps-privacy-shield').shadowRoot.querySelector('.dialog'), null, { timeout: 20000 }).catch(() => {});
  pruefe('Dokument ablegen (nicht lesbar) → Nachfrage, Overlay geschlossen', /Datei kann nicht geprüft werden|File cannot be checked/.test(await dialog(p)) && !(await p.evaluate(() => window.__overlay())), await dialog(p));
  await dialogKlick(p, 'ja'); await p.waitForTimeout(500);
  pruefe('Dokument: Trotzdem senden → genau 1 Anhang', (await p.evaluate(() => window.__attached.length)) === 1);
  await p.close();
}

// ------------------------------------------------------------------ 6. Rechtsklick/Tastenkürzel: Eingabefeld pseudonymisieren
{
  const p = await neueSeite('/c/test-chat-5');
  await p.click('#prompt-textarea');
  await p.keyboard.type('Termin mit Herrn Bergmann in Hamburg');
  await anTab('markierung'); await p.waitForTimeout(900);
  const t = await editorText(p);
  pruefe('Eingabefeld pseudonymisieren (ohne Markierung = ganzes Feld)', /\[NACHNAME_1\]/.test(t) && /\[ORT_1\]/.test(t) && !/Bergmann|Hamburg/.test(t), t);
  await p.close();
}

// ------------------------------------------------------------------ 7. Schutz aus → normales Einfügen
{
  const p = await neueSeite('/c/test-chat-6');
  await sw.evaluate(() => chrome.storage.local.set({ einstellungen: { aktiv: false, klarnamenAnzeigen: true, dateienNachfragen: true } }));
  await anTab('einstellungenGeaendert'); await p.waitForTimeout(200);
  await einfuegen(p, 'Markus Weber kommt morgen.');
  pruefe('Schutz aus → Einfügen unverändert', (await editorText(p)).includes('Markus Weber'));
  await sw.evaluate(() => chrome.storage.local.remove('einstellungen'));
  await p.screenshot({ path: path.join(hier, 'pruefstand.png') });
  await p.close();
}

// ------------------------------------------------------------------ 8. Chat-Umzug: vorläufig → /c/<id>
{
  const p = await neueSeite('/');
  await einfuegen(p, 'Gruß an Petra Lange.');
  await p.evaluate(() => history.pushState({}, '', '/c/local-abc')); await p.waitForTimeout(600);
  await p.evaluate(() => history.pushState({}, '', '/c/echte-id-7')); await p.waitForTimeout(800);
  const status = await anTab('status');
  pruefe('Chat-Umzug: Zuordnungen wandern mit zur endgültigen ID', status?.chat === 'localhost:8765:echte-id-7' && status?.zuordnungen >= 2, JSON.stringify(status));
  await p.close();
}

pruefe('Netzwerk: keine Anfrage an fremde Adressen', fremd.length === 0, fremd.slice(0, 5).join(' '));

// Erweiterung wird aktualisiert/neu geladen, während der Tab offen bleibt („Extension context invalidated“).
// Dass Neuladen der Seite den Schutz wiederherstellt, ist im echten Chrome geprüft: Playwright lädt eine per
// Kommandozeile geladene Erweiterung nach runtime.reload() nicht wieder. Darum steht dieser Block am Ende.
{
  const p = await neueSeite('/c/update-1');
  const fehler = []; p.on('pageerror', (e) => fehler.push(e.message));
  await sw.evaluate(() => setTimeout(() => chrome.runtime.reload(), 50)).catch(() => {});
  await p.waitForTimeout(1500);
  await einfuegen(p, 'Bitte Markus Weber zurückrufen.');
  const ed = await editorText(p);
  pruefe('Nach Update im alten Tab: kein ungeprüftes Einfügen (sicher geschlossen)', !ed.includes('Markus'), ed);
  pruefe('Nach Update im alten Tab: Hinweis „Seite neu laden“', /neu|reload/i.test(await hinweis(p)), await hinweis(p));
  await p.waitForTimeout(1200); // Takte (URL-Prüfung, Banner) laufen weiter
  pruefe('Nach Update im alten Tab: keine Fehler der Erweiterung', fehler.length === 0, fehler.join(' | '));
}
const fehl = ergebnisse.filter((e) => !e.ok);
console.log(`\n${ergebnisse.length - fehl.length}/${ergebnisse.length} Prüfungen bestanden`);
await ctx.close();
server.close();
process.exit(fehl.length ? 1 : 0);
