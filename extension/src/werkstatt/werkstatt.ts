/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Dokument-Werkstatt (Seitenleiste): Datei → Markdown → Funde zeigen, an-/abwählen, ergänzen → in den Chat oder herunterladen.
 * Die Platzhalter vergibt das Content-Script des offenen Chats (gleiche Nummern wie im Chat, Rückweg funktioniert).
 */
import { neuerTresor, pseudonymisiere, type Hit } from '@certuran/privacy-shield-core';
import { extrahiere } from '../extraktion/extraktion.js';
import { MAX_BYTES, pruefbar } from '../gemeinsam/formate.js';
import type { AnHintergrund, AnInhalt, FindeAntwort } from '../gemeinsam/nachrichten.js';
import { ALLE_MUSTER } from '../gemeinsam/seiten.js';
import { seiteUebersetzen, t } from '../gemeinsam/i18n.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const artName = (a: string) => { const x = t(`art${a}`); return x === `art${a}` ? a : x; };
seiteUebersetzen();
let text = '';
let funde: (Hit & { an: boolean })[] = [];
let dateiname = '';

async function chatTab(): Promise<chrome.tabs.Tab | undefined> {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true, url: ALLE_MUSTER });
  return t;
}
const meldung = (s: string) => { $('meldung').textContent = s; };

async function laden(f: File): Promise<void> {
  $('ergebnis').hidden = true;
  if (!pruefbar(f.name, f.type)) { meldung(t('werkFormatNein', f.name)); return; }
  if (f.size > MAX_BYTES) { meldung(t('werkZuGross', f.name)); return; }
  meldung(t('werkLese', f.name));
  const x = await extrahiere(f.name, f.type, await f.arrayBuffer()).catch((e) => { meldung(t('werkFehler', String(e?.message ?? e))); return null; });
  if (!x) return;
  if (x.ohneText) { meldung(t('werkOhneText', f.name)); return; }
  text = x.markdown; dateiname = f.name;
  const r = await chrome.runtime.sendMessage({ typ: 'finde', text } satisfies AnHintergrund) as FindeAntwort;
  funde = r.funde.map((h) => ({ ...h, an: true }));
  meldung(t('werkGelesen', f.name));
  zeige();
}

function zeige(): void {
  const v = $('vorschau');
  v.replaceChildren();
  let pos = 0;
  funde.sort((a, b) => a.start - b.start).forEach((h, i) => {
    v.append(text.slice(pos, h.start));
    const m = document.createElement('mark');
    m.textContent = text.slice(h.start, h.end);
    m.className = h.an ? '' : 'aus';
    m.tabIndex = 0;
    m.title = `${artName(h.art)} — ${h.an ? t('werkKlickAb') : t('werkKlickAn')}`;
    const art = document.createElement('span'); art.className = 'art'; art.textContent = artName(h.art);
    m.append(art);
    const umschalten = () => { funde[i]!.an = !funde[i]!.an; zeige(); };
    m.onclick = umschalten;
    m.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); umschalten(); } };
    v.append(m);
    pos = h.end;
  });
  v.append(text.slice(pos));
  const an = funde.filter((h) => h.an).length;
  $('zaehler').textContent = t('werkZaehler', an, funde.length);
  $('ergebnis').hidden = false;
}

/** Text-Offset eines Punktes in der Vorschau (Markierungs-Beschriftungen zählen nicht mit). */
function offset(knoten: Node, versatz: number): number {
  let n = 0;
  const w = document.createTreeWalker($('vorschau'), NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode;
    if (t.parentElement?.classList.contains('art')) continue;
    if (t === knoten) return n + versatz;
    n += t.textContent?.length ?? 0;
  }
  return n;
}

$('zusatz').onclick = () => {
  const s = getSelection();
  if (!s || s.isCollapsed || !$('vorschau').contains(s.anchorNode)) { meldung(t('werkErstMarkieren')); return; }
  let a = offset(s.anchorNode!, s.anchorOffset), b = offset(s.focusNode!, s.focusOffset);
  if (a > b) [a, b] = [b, a];
  if (a === b) return;
  funde = funde.filter((h) => !(h.start < b && a < h.end));
  funde.push({ art: 'BEGRIFF' as Hit['art'], start: a, end: b, value: text.slice(a, b), an: true });
  zeige();
};

$('einfuegen').onclick = async () => {
  const tab = await chatTab();
  if (!tab?.id) { meldung(t('werkKeinChat')); return; }
  await chrome.tabs.sendMessage(tab.id, { typ: 'dokumentEinfuegen', markdown: text, funde: funde.filter((h) => h.an), format: '' } satisfies AnInhalt);
  meldung(t('werkEingefuegt'));
};
$('herunterladen').onclick = async () => {
  const tab = await chatTab();
  const aktive = funde.filter((h) => h.an);
  let ergebnis: string | undefined;
  if (tab?.id) ergebnis = await chrome.tabs.sendMessage(tab.id, { typ: 'pseudonymisiere', text, funde: aktive } satisfies AnInhalt).catch(() => undefined);
  if (!ergebnis) { ergebnis = pseudonymisiere(text, aktive, neuerTresor()).text; meldung(t('werkOhneChat')); }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ergebnis], { type: 'text/markdown' }));
  a.download = 'dokument-pseudonymisiert.md';
  a.click();
};

const ablage = $('ablage');
$<HTMLInputElement>('datei').onchange = (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void laden(f); };
ablage.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('datei').click(); } };
for (const t of ['dragenter', 'dragover']) ablage.addEventListener(t, (e) => { e.preventDefault(); ablage.classList.add('ueber'); });
ablage.addEventListener('dragleave', () => ablage.classList.remove('ueber'));
ablage.addEventListener('drop', (e) => { e.preventDefault(); ablage.classList.remove('ueber'); const f = (e as DragEvent).dataTransfer?.files[0]; if (f) void laden(f); });
void dateiname;
