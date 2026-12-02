/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Prüfstand Rückweg: Platzhalter, die die Seite auf mehrere Knoten verteilt (Token-Spans, Schreibmaschine,
 * Markdown-Klammern, Re-Render), und „Platzhalter ersetzen“ auf einer fremden Seite (E-Mail-Entwurf).
 * Aufruf: node build.mjs --e2e && node e2e/run-rueckweg.mjs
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
const server = http.createServer((q, r) => {
  const f = path.join(WWW, q.url.split('?')[0]);
  if (!f.startsWith(WWW) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(fs.readFileSync(f));
}).listen(8765);

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'cps-rw-')), {
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: false, locale: 'de-DE', env: { ...process.env, LANGUAGE: 'de', LANG: 'de_DE.UTF-8' },
  args: ['--headless=new', '--no-sandbox', '--lang=de-DE', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
const ergebnisse = [];
const pruefe = (name, ok, info = '') => { ergebnisse.push({ name, ok }); console.log(`${ok ? '✔' : '✘'} ${name}${info ? '  — ' + String(info).replace(/\n/g, '⏎').slice(0, 160) : ''}`); };
const ext = await ctx.newPage(); await ext.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`);
const sende = (m) => ext.evaluate((msg) => chrome.runtime.sendMessage(msg), m);

try {
  // ---------------------------------------------------------------- Chat-Seite mit zerlegten Antworten
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('   Seitenfehler:', e.message));
  await p.goto('http://localhost:8765/zerlegt.html');
  await p.waitForFunction(() => document.querySelector('cps-privacy-shield'));
  await p.bringToFront();
  const text = 'Markus Weber, markus.weber@example.de, 0171 2345678';
  const funde = [['VORNAME', 'Markus'], ['NACHNAME', 'Weber'], ['EMAIL', 'markus.weber@example.de'], ['TEL', '0171 2345678']].map(([art, v]) => ({ art, value: v, start: text.indexOf(v), end: text.indexOf(v) + v.length }));
  const ps = await sw.evaluate(async (m) => { const [tab] = await chrome.tabs.query({ url: 'http://localhost:8765/zerlegt.html' }); return chrome.tabs.sendMessage(tab.id, m); }, { typ: 'pseudonymisiere', text, funde });
  pruefe('Tresor angelegt', ps === '[VORNAME_1] [NACHNAME_1], [EMAIL_1], [TEL_1]', ps);

  const ANTWORT = 'Sehr geehrter Herr [NACHNAME_1], Herr [NACHNAME_1] ([EMAIL_1]) bittet [VORNAME_1] um Rückruf unter [TEL_1].';
  const SOLL = 'Sehr geehrter Herr Weber, Herr Weber (markus.weber@example.de) bittet Markus um Rückruf unter 0171 2345678.';
  await p.evaluate((t) => window.__tokens(t, 'a1'), ANTWORT);
  await p.waitForTimeout(100);
  pruefe('Token-Spans (Claude-Muster): alle Platzhalter ersetzt', await p.textContent('#a1') === SOLL, await p.textContent('#a1'));
  // Während des Streamens nie ein vollständiger Platzhalter sichtbar? Stichprobe über Schreibmaschine mit Beobachter der Seite
  await p.evaluate(() => { window.__gesehen = []; new MutationObserver(() => { const t = document.getElementById('a2')?.textContent ?? ''; if (/\[(NACHNAME|VORNAME|EMAIL|TEL)_\d\]/.test(t)) window.__gesehen.push(t); }).observe(document.getElementById('thread'), { subtree: true, characterData: true, childList: true }); });
  await p.evaluate((t) => window.__schreibmaschine(t, 'a2'), ANTWORT);
  await p.waitForTimeout(100);
  pruefe('Schreibmaschine (ein Knoten, Zeichen für Zeichen): ersetzt', await p.textContent('#a2') === SOLL, await p.textContent('#a2'));
  await p.evaluate(() => window.__markdown('a3'));
  await p.waitForTimeout(50);
  pruefe('Markdown-Klammern als eigene Knoten: ersetzt', await p.textContent('#a3') === 'Antwort an Herrn Weber:', await p.textContent('#a3'));
  await p.evaluate(() => window.__neuSetzen('a1'));
  await p.waitForTimeout(50);
  pruefe('Re-Render setzt Originaltext zurück → wieder ersetzt', await p.textContent('#a1') === SOLL, await p.textContent('#a1'));
  const markiert = await p.evaluate(() => CSS.highlights.get('cps-klarwert')?.size ?? 0);
  pruefe('Klarwerte hervorgehoben', markiert >= 10, markiert);
  // Klarnamen-Anzeige aus → Knopf „Platzhalter ersetzen“ erzwingt
  await p.evaluate(() => { const p = document.createElement('p'); p.id = 'a4'; p.textContent = 'Gruß an [VORNAME_1]'; document.getElementById('thread').append(p); });
  await p.waitForTimeout(50);
  pruefe('neu eingefügter Absatz ersetzt', await p.textContent('#a4') === 'Gruß an Markus', await p.textContent('#a4'));
  const tabZ = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'http://localhost:8765/zerlegt.html' }))[0].id);
  const nChat = await sende({ typ: 'platzhalterErsetzen', tabId: tabZ });
  pruefe('„Platzhalter ersetzen“ auf der Chat-Seite antwortet (alles schon ersetzt → 0)', nChat === 0, nChat);

  // ---------------------------------------------------------------- Fremde Seite (Gmail-Muster)
  const f = await ctx.newPage();
  await f.goto('http://127.0.0.1:8765/fremd.html');
  const tabF = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'http://127.0.0.1:8765/*' }))[0].id);
  const n = await sende({ typ: 'platzhalterErsetzen', tabId: tabF });
  const werte = await f.evaluate(() => ({ an: document.getElementById('an').value, betreff: document.getElementById('betreff').value, text: document.getElementById('text').innerText, sonst: document.getElementById('sonst').textContent, eingaben: window.__eingaben, meldung: !!document.querySelector('cps-privacy-shield-meldung') }));
  pruefe('fremde Seite: Anzahl (2 Felder + 3 im Entwurf)', n === 5, n);
  pruefe('fremde Seite: Empfänger + Betreff (Eingabefelder)', werte.an === 'markus.weber@example.de' && werte.betreff === 'Rückrufwunsch von Herrn Weber', JSON.stringify(werte));
  pruefe('fremde Seite: Entwurfstext (editierbar) ersetzt + input-Ereignis', werte.text.includes('Herr Weber hat um einen Rückruf gebeten. Markus erreicht man unter 0171 2345678.') && werte.eingaben >= 1, werte.text);
  pruefe('fremde Seite: unbekannter Platzhalter bleibt', werte.sonst === 'Unbekannt: [ORT_7]');
  pruefe('fremde Seite: Meldung angezeigt', werte.meldung);
  const n2 = await sende({ typ: 'platzhalterErsetzen', tabId: tabF });
  pruefe('fremde Seite: zweiter Klick ändert nichts', n2 === 0, n2);
  // Ohne Zuordnungen (Tresor gelöscht)
  await sw.evaluate(async () => { const [tab] = await chrome.tabs.query({ url: 'http://localhost:8765/zerlegt.html' }); await chrome.tabs.sendMessage(tab.id, { typ: 'tresorLeeren' }); });
  await f.reload();
  const n3 = await sende({ typ: 'platzhalterErsetzen', tabId: tabF });
  pruefe('fremde Seite ohne Zuordnungen: nichts ersetzt', n3 === 0 && (await f.inputValue('#betreff')).includes('[NACHNAME_1]'), n3);
  pruefe('Chat nach „Zuordnungen löschen“: Platzhalter wieder sichtbar', (await p.textContent('#a3')) === 'Antwort an Herrn [NACHNAME_1]:', await p.textContent('#a3'));
} finally {
  const ok = ergebnisse.filter((e) => e.ok).length;
  console.log(`\n${ok}/${ergebnisse.length} bestanden`);
  await ctx.close(); server.close();
  process.exitCode = ok === ergebnisse.length ? 0 : 1;
}
