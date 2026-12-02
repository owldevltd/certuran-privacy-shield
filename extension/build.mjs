/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Build:
 *   node build.mjs           → dist/
 *   node build.mjs --e2e     → dist-e2e/ (zusätzlich localhost:8765 für den Prüfstand, offene Shadow-Roots)
 *   node build.mjs --paket   → dist/ + paket/privacy-shield-<version>.zip + paket/PRUEFSUMMEN.txt (reproduzierbar)
 *
 * Die Spracherkennung (`sprache.js`, `modell/*.bin`) ist nicht öffentlich. Sie wird aus PRIVACY_SHIELD_SPRACHE
 * (Verzeichnis) gebaut bzw. kopiert. Fehlt sie, entsteht alles Übrige — zum Nachprüfen der öffentlichen Dateien
 * gegen PRUEFSUMMEN.txt; ein so gebautes Paket ist ohne die Komponente nicht lauffähig.
 */
import { build } from 'esbuild';
import JSZip from 'jszip';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const E2E = process.argv.includes('--e2e');
const PAKET = process.argv.includes('--paket');
const OUT = E2E ? 'dist-e2e' : 'dist';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const definiert = { __E2E__: String(E2E) };
// Pfad zur nicht öffentlichen Komponente: Umgebungsvariable oder lokale, nicht versionierte Datei .sprache-pfad
const SPRACHE = path.resolve(process.env.PRIVACY_SHIELD_SPRACHE ?? (existsSync('.sprache-pfad') ? readFileSync('.sprache-pfad', 'utf8').trim() : 'fehlt'));
const MIT_SPRACHE = existsSync(path.join(SPRACHE, 'src/index.ts'));
// Import der Komponente bleibt im Service Worker ein Verweis auf die mitgelieferte Datei ./sprache.js
const spracheExtern = { name: 'sprache', setup(b) { b.onResolve({ filter: /^@certuran\/privacy-shield-sprache$/ }, () => ({ path: './sprache.js', external: true })); } };

/** TypeScript-Modul aus dem Quellcode laden (eine Wahrheit für Build und Laufzeit). */
async function ladeTs(datei) {
  const r = await build({ entryPoints: [datei], bundle: true, write: false, format: 'esm', define: definiert, logLevel: 'silent' });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`);
}
const { ALLE_MUSTER } = await ladeTs('src/gemeinsam/seiten.ts');
const { TEXTE } = await ladeTs('src/gemeinsam/texte.ts');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// ------------------------------------------------------------------ Code
const gemein = { bundle: true, target: 'chrome120', alias: { '@certuran/privacy-shield-core': '../core/src/index.ts' }, define: definiert, legalComments: 'none', minify: !E2E, sourcemap: E2E ? 'inline' : false, logLevel: 'warning' };
// In die Webseite: nur das Nötigste, jeweils eine Datei
await build({ ...gemein, entryPoints: { inhalt: 'src/inhalt/index.ts', seite: 'src/seite.ts', popup: 'src/popup/popup.ts', ersetzen: 'src/ersetzen.ts' }, format: 'iife', outdir: OUT });
await build({ ...gemein, entryPoints: { hintergrund: 'src/hintergrund.ts' }, format: 'esm', outdir: OUT, plugins: [spracheExtern] });
if (MIT_SPRACHE) await build({ ...gemein, entryPoints: { sprache: path.join(SPRACHE, 'src/index.ts') }, format: 'esm', outdir: OUT, sourcemap: false });
else console.warn('Hinweis: Spracherkennung nicht gefunden (PRIVACY_SHIELD_SPRACHE) — sprache.js und modell/ fehlen im Ergebnis.');
// Erweiterungsseiten mit Dokument-Bibliotheken: gemeinsamer Block (pdf.js/mammoth/postal-mime nur einmal im Paket)
await build({ ...gemein, entryPoints: { offscreen: 'src/offscreen/offscreen.ts', werkstatt: 'src/werkstatt/werkstatt.ts' }, format: 'esm', splitting: true, chunkNames: 'gemeinsam-[hash]', outdir: OUT });

// ------------------------------------------------------------------ Sprachen
for (const [sprache, i] of [['de', 0], ['en', 1]]) {
  mkdirSync(`${OUT}/_locales/${sprache}`, { recursive: true });
  const msgs = Object.fromEntries(Object.entries(TEXTE).map(([k, v]) => [k, { message: v[i] }]));
  writeFileSync(`${OUT}/_locales/${sprache}/messages.json`, JSON.stringify(msgs, null, 1));
}

// ------------------------------------------------------------------ Manifest
const manifest = {
  manifest_version: 3,
  name: '__MSG_name__',
  short_name: 'Privacy Shield',
  version: pkg.version,
  description: '__MSG_beschreibung__',
  default_locale: 'de',
  minimum_chrome_version: '120',
  // activeTab + scripting: „Platzhalter ersetzen“ auf beliebigen Seiten nur nach Klick/Kürzel, ohne dauerhafte Rechte dort
  permissions: ['storage', 'contextMenus', 'clipboardWrite', 'offscreen', 'sidePanel', 'alarms', 'activeTab', 'scripting'],
  host_permissions: E2E ? [...ALLE_MUSTER, 'http://127.0.0.1:8765/*'] : ALLE_MUSTER, // Prüfstand: „fremde Seite“ ohne Klick-Freigabe
  background: { service_worker: 'hintergrund.js', type: 'module' },
  content_scripts: [
    { matches: ALLE_MUSTER, js: ['seite.js'], world: 'MAIN', run_at: 'document_start' },
    { matches: ALLE_MUSTER, js: ['inhalt.js'], run_at: 'document_start' },
  ],
  // Prüfbare Netzwerkfreiheit: Erweiterungsseiten dürfen nur eigene Dateien laden und keine fremden Adressen ansprechen.
  content_security_policy: { extension_pages: "default-src 'self'; script-src 'self'; object-src 'none'; connect-src 'self'; img-src 'self' blob: data:; font-src 'self'; worker-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'" },
  side_panel: { default_path: 'werkstatt.html' },
  action: { default_title: '__MSG_name__', default_popup: 'popup.html', default_icon: { 16: 'icons/icon16.png', 32: 'icons/icon32.png', 48: 'icons/icon48.png', 128: 'icons/icon128.png' } },
  icons: { 16: 'icons/icon16.png', 32: 'icons/icon32.png', 48: 'icons/icon48.png', 128: 'icons/icon128.png' },
  commands: {
    pseudonymisieren: { suggested_key: { default: 'Alt+Shift+P' }, description: '__MSG_kuerzelBeschreibung__' },
    ersetzen: { suggested_key: { default: 'Alt+Shift+K' }, description: '__MSG_kuerzelErsetzen__' },
  },
};
writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 2));

// ------------------------------------------------------------------ Statische Dateien
cpSync('src/popup/popup.html', `${OUT}/popup.html`);
cpSync('src/popup/popup.css', `${OUT}/popup.css`);
for (const f of ['offscreen/offscreen.html', 'werkstatt/werkstatt.html', 'werkstatt/werkstatt.css']) cpSync(`src/${f}`, `${OUT}/${f.split('/')[1]}`);
cpSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', `${OUT}/pdf.worker.min.mjs`);
mkdirSync(`${OUT}/icons`); for (const s of [16, 32, 48, 128]) cpSync(`statisch/icons/icon${s}.png`, `${OUT}/icons/icon${s}.png`);
cpSync('statisch/fonts', `${OUT}/fonts`, { recursive: true });
if (MIT_SPRACHE) { mkdirSync(`${OUT}/modell`); for (const f of ['modell.bin', 'form.bin']) cpSync(path.join(SPRACHE, 'modell', f), `${OUT}/modell/${f}`); }

// ------------------------------------------------------------------ Lizenzhinweise Dritter (alle gebündelten Pakete, rekursiv)
const req = createRequire(import.meta.url);
const gesehen = new Map();
function sammle(name, von) {
  let pj; try { pj = req.resolve(`${name}/package.json`, { paths: [von] }); } catch { return; }
  if (gesehen.has(pj)) return;
  const j = JSON.parse(readFileSync(pj, 'utf8'));
  const dir = path.dirname(pj);
  const lizDatei = readdirSync(dir).find((f) => /^(licen[sc]e|copying)(\.|$)/i.test(f));
  gesehen.set(pj, { name: j.name, version: j.version, lizenz: j.license ?? '', text: lizDatei ? readFileSync(path.join(dir, lizDatei), 'utf8').trim() : '' });
  for (const d of Object.keys(j.dependencies ?? {})) sammle(d, dir);
}
for (const p of ['pdfjs-dist', 'mammoth', 'postal-mime']) sammle(p, process.cwd());
const hinweise = [
  'Certuran Privacy Shield: Hinweise zu Drittkomponenten / Third-party notices', '',
  ...[...gesehen.values()].sort((a, b) => a.name.localeCompare(b.name)).flatMap((p) => [`==== ${p.name} ${p.version} (${p.lizenz}) ====`, p.text || '(Lizenztext siehe Paket)', '']),
  '==== Space Grotesk, JetBrains Mono (SIL Open Font License 1.1) ====', readFileSync('statisch/fonts/OFL-spacegrotesk.txt', 'utf8').trim(), '', readFileSync('statisch/fonts/OFL-jetbrainsmono.txt', 'utf8').trim(), '',
];
writeFileSync(`${OUT}/THIRD-PARTY-NOTICES.txt`, hinweise.join('\n'));
cpSync('../LICENSE', `${OUT}/LICENSE`);
cpSync('../SICHERHEIT.md', `${OUT}/SICHERHEIT.md`);

// ------------------------------------------------------------------ Paket (reproduzierbar) + Prüfsummen
if (PAKET) {
  const dateien = [];
  const lauf = (d) => { for (const f of readdirSync(d).sort()) { const p = path.join(d, f); statSync(p).isDirectory() ? lauf(p) : dateien.push(p); } };
  lauf(OUT);
  const zip = new JSZip();
  const fest = new Date('2026-01-01T00:00:00Z'); // feste Zeitstempel → bitgleiches ZIP bei gleichem Quellcode
  for (const p of dateien) zip.file(path.relative(OUT, p).split(path.sep).join('/'), readFileSync(p), { date: fest, createFolders: false });
  const daten = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 }, platform: 'UNIX' });
  mkdirSync('paket', { recursive: true });
  const name = `privacy-shield-${pkg.version}.zip`;
  writeFileSync(`paket/${name}`, daten);
  const sha = (b) => createHash('sha256').update(b).digest('hex');
  const zeilen = [`${sha(daten)}  ${name}`, '', ...dateien.map((p) => `${sha(readFileSync(p))}  ${path.relative(OUT, p).split(path.sep).join('/')}`)];
  writeFileSync('paket/PRUEFSUMMEN.txt', `${zeilen.join('\n')}\n`);
  console.log(`paket/${name}  sha256 ${sha(daten)}`);
}
console.log(`${OUT}/ gebaut (Version ${pkg.version}${E2E ? ', Test-Build' : ''})`);
