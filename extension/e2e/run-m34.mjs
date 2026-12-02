/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Prüfstand M3 (Dokumente, Werkstatt) und M4 (Merken, PIN, Aufbewahrung, Export/Import, Listen, Abzeichen).
 * Nutzt ein festes Browserprofil, um echte Neustarts zu prüfen. Aufruf: node build.mjs --e2e && node e2e/run-m34.mjs
 */
import { chromium } from 'playwright-core';
import JSZip from 'jszip';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const hier = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(hier, '../dist-e2e');
const WWW = path.join(hier, 'www');
const ORIGIN = 'http://localhost:8765';
const PROFIL = fs.mkdtempSync(path.join(os.tmpdir(), 'cps-m34-'));
const server = http.createServer((q, r) => {
  const f = path.join(WWW, q.url === '/' || q.url.startsWith('/c/') ? 'index.html' : q.url.split('?')[0]);
  if (!f.startsWith(WWW) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' }).end(fs.readFileSync(f));
}).listen(8765);

// Prüfbare Netzwerkfreiheit: jede Anfrage außerhalb von Prüfstand/Erweiterung wird notiert
const fremd = [];
const beobachte = (c) => c.on('request', (r) => { if (!/^(http:\/\/localhost:8765|chrome-extension:|data:|blob:)/.test(r.url())) fremd.push(r.url()); });
let ctx, sw;
async function starte() {
  ctx = await chromium.launchPersistentContext(PROFIL, {
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: false, locale: 'de-DE', env: { ...process.env, LANGUAGE: 'de', LANG: 'de_DE.UTF-8' }, // Oberflächensprache des Browsers (chrome.i18n)
    args: ['--headless=new', '--no-sandbox', '--lang=de-DE', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  beobachte(ctx);
}
const neustart = async () => { await ctx.close(); await starte(); };

const ergebnisse = [];
const pruefe = (name, ok, info = '') => { ergebnisse.push({ name, ok }); console.log(`${ok ? '✔' : '✘'} ${name}${info ? '  — ' + String(info).replace(/\n/g, '⏎').slice(0, 150) : ''}`); };
const schatten = (p, sel) => p.evaluate((s) => document.querySelector('cps-privacy-shield')?.shadowRoot?.querySelector(s)?.textContent ?? '', sel);
const dialogKlick = (p, cls) => p.evaluate((c) => document.querySelector('cps-privacy-shield').shadowRoot.querySelector(`.dialog .${c}`).click(), cls);
const editorText = (p) => p.evaluate(() => document.querySelector('#prompt-textarea').innerText);
const anTab = (m) => sw.evaluate(async (msg) => { const [tab] = await chrome.tabs.query({ url: 'http://localhost:8765/*' }); return chrome.tabs.sendMessage(tab.id, msg); }, m);
const anSw = (m) => sw.evaluate((msg) => new Promise((ok) => chrome.runtime.sendMessage(msg, ok)), m).catch(async () =>
  // Nachrichten an den eigenen SW gehen nicht aus dem SW selbst → über eine Erweiterungsseite senden
  (await erweiterungsSeite()).evaluate((msg) => chrome.runtime.sendMessage(msg), m));
let extSeite;
async function erweiterungsSeite() {
  if (extSeite && !extSeite.isClosed()) return extSeite;
  const id = new URL(sw.url()).host;
  extSeite = await ctx.newPage(); await extSeite.goto(`chrome-extension://${id}/popup.html`);
  return extSeite;
}
const sende = async (m) => (await erweiterungsSeite()).evaluate((msg) => chrome.runtime.sendMessage(msg), m);
async function seite(pfad) {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('   Seitenfehler:', e.message));
  await p.goto(ORIGIN + pfad);
  await p.waitForFunction(() => window.__pm && document.querySelector('cps-privacy-shield'));
  await p.waitForTimeout(300);
  return p;
}
async function dateiEinfuegen(p, name, mime, bytes) {
  await p.evaluate(({ name, mime, b }) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], name, { type: mime }));
    document.querySelector('#prompt-textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, { name, mime, b: Buffer.from(bytes).toString('base64') });
}
const anhaenge = (p) => p.evaluate(() => window.__attached);
async function warteAnhang(p, n = 1, ms = 15000) { await p.waitForFunction((k) => window.__attached.length >= k, n, { timeout: ms }).catch(() => {}); return anhaenge(p); }
async function einfuegenText(p, text) {
  await p.click('#prompt-textarea');
  await p.evaluate((t) => navigator.clipboard.writeText(t), text);
  await p.keyboard.press('Control+V');
  await p.waitForTimeout(900);
}

// ------------------------------------------------------------------ Testdokumente
const TD = path.resolve(hier, '../../../spikes/m0/testdaten');
async function docx(text) {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const absaetze = text.split('\n').map((t) => `<w:p><w:r><w:t xml:space="preserve">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r></w:p>`).join('');
  z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${absaetze}</w:body></w:document>`);
  return z.generateAsync({ type: 'uint8array' });
}

await starte();

// ------------------------------------------------------------------ M3: Dokumente beim Einfügen
{
  const p = await seite('/c/dok-1');
  await dateiEinfuegen(p, 'Notiz_Markus_Weber.txt', 'text/plain', Buffer.from('Gespräch mit Markus Weber am Montag in Köln.\nRückruf an Anna Schulz unter 0171 2345678.'));
  const a = await warteAnhang(p);
  pruefe('TXT → dokument_1.md, Name ohne PII', a.length === 1 && a[0].name === 'dokument_1.md', a.map((x) => x.name).join(','));
  pruefe('TXT: Inhalt pseudonymisiert', !!a[0] && /\[VORNAME_1\] \[NACHNAME_1\]/.test(a[0].text) && !/Markus|Weber|Schulz|2345678|Köln/.test(a[0].text), a[0]?.text);
  pruefe('TXT: Hinweis nennt Ergebnis', /dokument_1\.md/.test(await schatten(p, '.hinweis:not([hidden])')), await schatten(p, '.hinweis:not([hidden])'));
  await p.close();
}
{
  const p = await seite('/c/dok-2');
  await dateiEinfuegen(p, 'Rueckfrage_Anna_Weber.eml', 'message/rfc822', fs.readFileSync(path.join(TD, 'Rueckfrage_Anna_Weber.eml')));
  const a = await warteAnhang(p);
  const t = a[0]?.text ?? '';
  pruefe('EML: Kopfzeilen als Liste, getrennt (M0-Befund behoben)', /- \*\*Von:\*\*/.test(t) && /- \*\*An:\*\*/.test(t) && /- \*\*Betreff:\*\*/.test(t), t);
  pruefe('EML: Namen/Adressen/Telefon/Datum pseudonymisiert', !/Anna|Weber|Schulz|anna\.weber|2345678|2026/.test(t) && /\*\*Datum:\*\* \[DATUM_1\]/.test(t), t);
  await p.close();
}
{
  const p = await seite('/c/dok-3');
  await dateiEinfuegen(p, 'Kuendigung_Anna_Weber.pdf', 'application/pdf', fs.readFileSync(path.join(TD, 'Kuendigung_Anna_Weber.pdf')));
  const a = await warteAnhang(p, 1, 30000);
  const t = a[0]?.text ?? '';
  pruefe('PDF: Text extrahiert und pseudonymisiert', a[0]?.name === 'dokument_1.md' && /Kündigung des Mietvertrags/.test(t) && /\[IBAN_1\]/.test(t) && !/Anna|Weber|DE89|Musterstraße|anna\.weber/.test(t), t);
  await p.close();
}
{
  const p = await seite('/c/dok-4');
  await dateiEinfuegen(p, 'Angebot.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', await docx('Angebot für Frau Petra Lange\nAnsprechpartner: Thomas Brinkmann, Krause Bau GmbH\nLieferadresse: Lindenstraße 4, 50667 Köln'));
  const a = await warteAnhang(p, 1, 20000);
  const t = a[0]?.text ?? '';
  pruefe('DOCX: Absätze erhalten, pseudonymisiert', a[0]?.name === 'dokument_1.md' && /Angebot für Frau \[NACHNAME_1\]|Angebot für Frau \[VORNAME_1\] \[NACHNAME_1\]/.test(t) && !/Petra|Lange|Brinkmann|Lindenstraße|50667/.test(t), t);
  await p.close();
}
{
  // Scan-PDF ohne Textebene: Seite aus einem Bild drucken
  const hilf = await ctx.newPage();
  await hilf.setContent('<p style="font:40px Arial">Rechnung an Markus Weber</p>');
  const png = await hilf.screenshot();
  await hilf.setContent(`<img src="data:image/png;base64,${png.toString('base64')}">`);
  const scan = await hilf.pdf({ format: 'A4' });
  await hilf.close();
  const p = await seite('/c/dok-5');
  await dateiEinfuegen(p, 'scan.pdf', 'application/pdf', scan);
  await p.waitForFunction(() => document.querySelector('cps-privacy-shield').shadowRoot.querySelector('.dialog'), null, { timeout: 20000 }).catch(() => {});
  pruefe('Scan-PDF ohne Textebene → Nachfrage', /kann nicht pseudonymisiert werden|cannot be pseudonymised/.test(await schatten(p, '.dialog')), await schatten(p, '.dialog'));
  await dialogKlick(p, 'nein'); await p.waitForTimeout(300);
  pruefe('Scan-PDF abgebrochen → kein Anhang', (await anhaenge(p)).length === 0);
  await p.close();
}

// ------------------------------------------------------------------ M3: Dokument-Werkstatt
{
  const p = await seite('/c/werk-1');
  const id = new URL(sw.url()).host;
  const w = await ctx.newPage();
  await w.goto(`chrome-extension://${id}/werkstatt.html`);
  await w.setInputFiles('#datei', path.join(TD, 'Kuendigung_Anna_Weber.pdf'));
  await w.waitForSelector('#ergebnis:not([hidden])', { timeout: 30000 });
  const marken = await w.locator('mark').count();
  pruefe('Werkstatt: PDF gelesen, Funde markiert', marken >= 5, `${marken} Markierungen · ${await w.textContent('#zaehler')}`);
  await w.locator('mark').first().click();
  pruefe('Werkstatt: Klick wählt Fund ab', new RegExp(`^${marken - 1} (von|of) ${marken}`).test(await w.textContent('#zaehler')), await w.textContent('#zaehler'));
  await w.evaluate(() => { const v = document.getElementById('vorschau'); const t = [...v.childNodes].find((n) => n.nodeType === 3 && n.textContent.includes('Kaution')); const i = t.textContent.indexOf('Kaution'); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 7); getSelection().removeAllRanges(); getSelection().addRange(r); });
  await w.click('#zusatz');
  pruefe('Werkstatt: Markierung zusätzlich maskieren', (await w.locator('mark').count()) === marken + 1);
  // „In Chat einfügen“ (Nachricht wie aus der Werkstatt; im Test ist die Werkstatt selbst der aktive Tab)
  const payload = await w.evaluate(() => null);
  void payload;
  await anTab({ typ: 'dokumentEinfuegen', markdown: 'Vertrag für Petra Lange, Köln.', funde: [{ art: 'VORNAME', start: 12, end: 17, value: 'Petra' }, { art: 'NACHNAME', start: 18, end: 23, value: 'Lange' }, { art: 'ORT', start: 25, end: 29, value: 'Köln' }], format: 'text' });
  const a = await warteAnhang(p);
  pruefe('Werkstatt → Chat: Datei mit Chat-Platzhaltern', a[0]?.text === 'Vertrag für [VORNAME_1] [NACHNAME_1], [ORT_1].', a[0]?.text);
  await w.close(); await p.close();
}

// ------------------------------------------------------------------ M4: Listen
{
  await sende({ typ: 'listeHinzufuegen', liste: 'immer', begriff: 'Falkenauge' });
  await sende({ typ: 'listeHinzufuegen', liste: 'nie', begriff: 'Köln' });
  const p = await seite('/c/listen-1');
  await einfuegenText(p, 'Projekt Falkenauge startet mit Markus Weber in Köln.');
  const t = await editorText(p);
  pruefe('Liste „immer“ maskiert eigenen Begriff', t.includes('[BEGRIFF_1]') && !t.includes('Falkenauge'), t);
  pruefe('Liste „nie“ lässt Begriff stehen', t.includes('Köln'), t);
  await (await erweiterungsSeite()).evaluate(() => chrome.storage.local.remove('listen'));
  await p.close();
}

// ------------------------------------------------------------------ M4: Merken über Neustart
{
  await (await erweiterungsSeite()).evaluate(() => chrome.storage.local.set({ einstellungen: { aktiv: true, klarnamenAnzeigen: true, dateienNachfragen: true, merken: true, aufbewahrungTage: 30 } }));
  const p = await seite('/c/merk-1');
  pruefe('Abzeichen zeigt „gemerkt“', /gemerkt|saved/.test(await schatten(p, '.abzeichen:not([hidden])')), await schatten(p, '.abzeichen'));
  await einfuegenText(p, 'Bitte Markus Weber zurückrufen.');
  await p.waitForTimeout(500);
  const lokal = await (await erweiterungsSeite()).evaluate(() => chrome.storage.local.get(null));
  pruefe('Gemerkt: verschlüsselt im Speicher (kein Klartext)', !!lokal['dauer:localhost:8765:merk-1'] && !JSON.stringify(lokal).includes('Markus'), Object.keys(lokal).join(','));
  await p.close();
  await neustart();
  const p2 = await seite('/c/merk-1');
  await p2.evaluate(() => { const d = document.createElement('div'); d.setAttribute('data-message-author-role', 'assistant'); d.textContent = 'Lieber [VORNAME_1] [NACHNAME_1], danke!'; document.querySelector('#thread').append(d); });
  await p2.waitForTimeout(800);
  const txt = await p2.evaluate(() => document.querySelector('[data-message-author-role=assistant]').innerText);
  pruefe('Nach Browser-Neustart: Klarnamen wieder da', txt.includes('Lieber Markus Weber'), txt);
  pruefe('Nach Neustart: kein Warnbanner', !(await schatten(p2, '.banner:not([hidden])')));
  await p2.close();

  // Abzeichen-Klick: Chat auf „flüchtig“ → Eintrag aus dem dauerhaften Speicher entfernt
  const p3 = await seite('/c/merk-1');
  await p3.evaluate(() => document.querySelector('cps-privacy-shield').shadowRoot.querySelector('.abzeichen').click());
  await p3.waitForTimeout(800);
  const lokal2 = await (await erweiterungsSeite()).evaluate(() => chrome.storage.local.get(null));
  pruefe('Abzeichen-Klick → flüchtig, dauerhafter Eintrag gelöscht', !lokal2['dauer:localhost:8765:merk-1'] && /flüchtig|temporary/.test(await schatten(p3, '.abzeichen')), await schatten(p3, '.abzeichen'));
  await p3.close();
}

// ------------------------------------------------------------------ M4: Export / Import
{
  const p = await seite('/c/export-1');
  await einfuegenText(p, 'Termin mit Petra Lange.');
  await p.waitForTimeout(400);
  const datei = await sende({ typ: 'exportieren', chat: 'localhost:8765:export-1', passwort: 'geheim123' });
  pruefe('Export: Datei verschlüsselt (kein Klartext)', typeof datei === 'string' && !datei.includes('Petra') && datei.includes('certuran-privacy-shield-export'));
  await anTab({ typ: 'tresorLeeren' });
  const falsch = await sende({ typ: 'importieren', chat: 'localhost:8765:export-1', datei, passwort: 'falsch' });
  pruefe('Import mit falschem Passwort abgelehnt', /Passwort ist falsch|password is wrong/.test(falsch?.fehler), JSON.stringify(falsch));
  const n = await sende({ typ: 'importieren', chat: 'localhost:8765:export-1', datei, passwort: 'geheim123' });
  await p.waitForTimeout(500);
  const st = await anTab({ typ: 'status' });
  pruefe('Import: Zuordnungen wieder da', n === 2 && st.zuordnungen === 2, `${n} / ${JSON.stringify(st)}`);
  // Ohne Passwort (Nutzer will keins): lesbare Datei, Import ohne Passwortabfrage
  const offen = await sende({ typ: 'exportieren', chat: 'localhost:8765:export-1', passwort: null });
  pruefe('Export ohne Passwort: lesbare Datei', typeof offen === 'string' && offen.includes('"unverschluesselt": true') && offen.includes('Petra'));
  await anTab({ typ: 'tresorLeeren' });
  const n2 = await sende({ typ: 'importieren', chat: 'localhost:8765:export-1', datei: offen, passwort: null });
  await p.waitForTimeout(500);
  pruefe('Import ohne Passwort: Zuordnungen wieder da', n2 === 2 && (await anTab({ typ: 'status' })).zuordnungen === 2, JSON.stringify(n2));
  await p.close();
}

// ------------------------------------------------------------------ M4: PIN
{
  const p = await seite('/c/pin-1');
  await einfuegenText(p, 'Gruß an Anna Schulz.');
  await p.waitForTimeout(400);
  await sende({ typ: 'pinSetzen', pin: '4711' });
  await p.close();
  await neustart();
  const st0 = await sende({ typ: 'pinStatus' });
  pruefe('PIN: nach Neustart gesperrt', st0.gesetzt && st0.gesperrt, JSON.stringify(st0));
  const p2 = await seite('/c/pin-1');
  await p2.waitForTimeout(800);
  pruefe('PIN: Sperr-Banner und Abzeichen „gesperrt“', /PIN geschützt|protected by your PIN/.test(await schatten(p2, '.banner:not([hidden])')) && /gesperrt|locked/.test(await schatten(p2, '.abzeichen')));
  await einfuegenText(p2, 'Und Peter Krause.');
  const t = await editorText(p2);
  pruefe('PIN gesperrt: neue Nummern ab 901 (keine Kollision)', /\[VORNAME_901\] \[NACHNAME_901\]/.test(t), t);
  await p2.waitForTimeout(400);
  pruefe('PIN: falsche PIN abgelehnt', (await sende({ typ: 'pinEntsperren', pin: '0000' })) === false);
  pruefe('PIN: richtige PIN entsperrt', (await sende({ typ: 'pinEntsperren', pin: '4711' })) === true);
  await p2.waitForTimeout(800);
  await p2.evaluate(() => { const d = document.createElement('div'); d.setAttribute('data-message-author-role', 'assistant'); d.textContent = 'An [VORNAME_1] [NACHNAME_1] und [VORNAME_901] [NACHNAME_901].'; document.querySelector('#thread').append(d); });
  await p2.waitForTimeout(800);
  const txt = await p2.evaluate(() => [...document.querySelectorAll('[data-message-author-role=assistant]')].pop().innerText);
  pruefe('Nach Entsperren: alte und neue Zuordnungen beide auflösbar', txt === 'An Anna Schulz und Peter Krause.', txt);
  pruefe('Nach Entsperren: Sperr-Banner weg', !/PIN geschützt|protected by your PIN/.test(await schatten(p2, '.banner:not([hidden])')));
  await p2.close();
  pruefe('PIN entfernen nur mit richtiger PIN', (await sende({ typ: 'pinEntfernen', pin: 'x' })) === false && (await sende({ typ: 'pinEntfernen', pin: '4711' })) === true);
}

// ------------------------------------------------------------------ M4: Aufbewahrung
{
  await (await erweiterungsSeite()).evaluate(async () => {
    const alles = await chrome.storage.local.get(null);
    for (const [k, v] of Object.entries(alles)) if (k.startsWith('dauer:')) await chrome.storage.local.set({ [k]: { ...v, zeit: Date.now() - 40 * 86400000 } });
  });
  const vorher = Object.keys(await (await erweiterungsSeite()).evaluate(() => chrome.storage.local.get(null))).filter((k) => k.startsWith('dauer:')).length;
  await neustart(); // onStartup → aufräumen
  await new Promise((r) => setTimeout(r, 1500));
  const nachher = Object.keys(await (await erweiterungsSeite()).evaluate(() => chrome.storage.local.get(null))).filter((k) => k.startsWith('dauer:')).length;
  pruefe('Aufbewahrung: nach 30 Tagen ohne Nutzung gelöscht', vorher > 0 && nachher === 0, `${vorher} → ${nachher}`);
}

// Protokoll ohne Inhalte
{
  const prot = (await (await erweiterungsSeite()).evaluate(() => chrome.storage.local.get('protokoll'))).protokoll ?? [];
  const roh = JSON.stringify(prot);
  const dok = prot.find((e) => e.aktion === 'dokument' && e.format === 'pdf');
  pruefe('Protokoll: Einträge mit Zeit, Seite, Aktion, Arten', prot.length >= 5 && !!dok && dok.seite === 'localhost:8765' && dok.arten.IBAN === 1 && typeof dok.zeit === 'string', JSON.stringify(dok));
  pruefe('Protokoll: keine Inhalte (keine Namen, Nummern, Dateinamen)', !/Markus|Weber|Anna|Schulz|2345678|DE89|Kuendigung|\.pdf|\.eml|@/.test(roh), roh.slice(0, 160));
}
// CSP: Erweiterungsseiten dürfen keine fremden Adressen ansprechen
{
  const r = await (await erweiterungsSeite()).evaluate(() => fetch('https://example.com/').then(() => 'erlaubt', (e) => `blockiert: ${e.message}`));
  pruefe('CSP: fetch nach außen aus Erweiterungsseite blockiert', r.startsWith('blockiert'), r);
}
// Neue Kennungen Ende-zu-Ende
{
  const p = await seite('/c/kenn-1');
  await einfuegenText(p, 'SV-Nr. 15 070649 C 103, HRB 98765, Az. 2 O 123/24.');
  const t = await editorText(p);
  pruefe('SV-Nr., Register, Aktenzeichen werden ersetzt', /\[SVNR_1\]/.test(t) && /\[REGISTER_1\]/.test(t) && /\[AKTENZEICHEN_1\]/.test(t), t);
  await p.close();
}
pruefe('Netzwerk: keine Anfrage an fremde Adressen', fremd.length === 0, fremd.slice(0, 5).join(' '));
await ctx.close();
// Sprachdateien vollständig und mit gleichen Einsetzungen ($1 …) — die deutsche Oberfläche selbst kann dieses Chromium nicht zeigen (nur en-US-Sprachpaket)
{
  const de = JSON.parse(fs.readFileSync(path.join(EXT, '_locales/de/messages.json'), 'utf8')), en = JSON.parse(fs.readFileSync(path.join(EXT, '_locales/en/messages.json'), 'utf8'));
  const platz = (s) => (s.match(/\$\d/g) ?? []).sort().join();
  const kaputt = Object.keys(de).filter((k) => !en[k] || !de[k].message || !en[k].message || platz(de[k].message) !== platz(en[k].message));
  pruefe('Sprachdateien de/en vollständig und konsistent', kaputt.length === 0 && Object.keys(de).length === Object.keys(en).length, kaputt.join(','));
}
// Englische Oberfläche
{
  const ctxEn = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'cps-en-')), { executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: false, locale: 'en-US', env: { ...process.env, LANGUAGE: 'en', LANG: 'en_US.UTF-8' }, args: ['--headless=new', '--no-sandbox', '--lang=en-US', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  const sw2 = ctxEn.serviceWorkers()[0] ?? await ctxEn.waitForEvent('serviceworker');
  const pe = await ctxEn.newPage(); await pe.goto(`chrome-extension://${new URL(sw2.url()).host}/popup.html`);
  const txt = await pe.evaluate(() => document.body.innerText);
  pruefe('Englische Oberfläche bei englischem Browser', /Protect when pasting/.test(txt) && /Save mappings/.test(txt) && !/Schutz beim Einfügen/.test(txt), txt.slice(0, 120));
  await ctxEn.close();
}
const fehl = ergebnisse.filter((e) => !e.ok);
console.log(`\n${ergebnisse.length - fehl.length}/${ergebnisse.length} Prüfungen bestanden`);
server.close();
process.exit(fehl.length ? 1 : 0);
