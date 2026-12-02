/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 */
import type { Nutzerlisten } from '@certuran/privacy-shield-core';
import { ladeEinstellungen, speichereEinstellungen, type Einstellungen } from '../gemeinsam/einstellungen.js';
import type { AnHintergrund, AnInhalt, PinStatus, ProtokollEintrag, StatusAntwort } from '../gemeinsam/nachrichten.js';
import { seiteFuer } from '../gemeinsam/seiten.js';
import { anzahlText, seiteUebersetzen, t } from '../gemeinsam/i18n.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const sende = <T>(m: AnHintergrund) => chrome.runtime.sendMessage(m) as Promise<T>;
const SCHALTER = ['aktiv', 'klarnamenAnzeigen', 'dateienNachfragen', 'merken', 'protokoll'] as const;
let status: StatusAntwort | undefined;
let tab: chrome.tabs.Tab | undefined;

async function aktiverTab(): Promise<chrome.tabs.Tab | undefined> {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return t?.url && seiteFuer(t.url) ? t : undefined;
}
const anTab = async <T>(m: AnInhalt): Promise<T | undefined> => { if (!tab?.id) return undefined; try { return await chrome.tabs.sendMessage(tab.id, m) as T; } catch { return undefined; } };
async function einstellungAendern(teil: Partial<Einstellungen>): Promise<void> {
  await speichereEinstellungen({ ...(await ladeEinstellungen()), ...teil });
  await anTab({ typ: 'einstellungenGeaendert' });
}

async function zeigeStatus(): Promise<void> {
  const pin = await sende<PinStatus>({ typ: 'pinStatus' });
  $('pinOhne').hidden = pin.gesetzt; $('pinMit').hidden = !pin.gesetzt; $('sperre').hidden = !pin.gesperrt;
  tab = await aktiverTab();
  status = tab ? await anTab<StatusAntwort>({ typ: 'status' }) : undefined;
  if (tab && !status) { $('chatInfo').textContent = t('popupNeuLaden'); return; }
  if (!tab) { $('chatInfo').textContent = t('popupChatOeffnen'); return; }
  if (!status) return;
  const modus = status.gesperrt ? t('popupModusGesperrt') : status.modus === 'gemerkt' ? t('popupModusGemerkt') : t('popupModusSitzung');
  $('chatInfo').textContent = `${status.zuordnungen ? anzahlText(status.zuordnungen, 'popupZuordnungEine', 'popupZuordnungViele') : t('popupNichts')} · ${modus}${status.vorlaeufig ? ` · ${t('popupNeuerChat')}` : ''}`;
  for (const id of ['markierung', 'importieren']) $<HTMLButtonElement>(id).disabled = false;
  for (const id of ['leeren', 'exportieren']) $<HTMLButtonElement>(id).disabled = !status.zuordnungen;
}


async function start(): Promise<void> {
  seiteUebersetzen();
  const e = await ladeEinstellungen();
  for (const k of SCHALTER) { const cb = $<HTMLInputElement>(k); cb.checked = e[k]; cb.onchange = () => void einstellungAendern({ [k]: cb.checked }); }
  const tage = $<HTMLInputElement>('aufbewahrungTage');
  tage.value = String(e.aufbewahrungTage);
  tage.onchange = () => { const n = Math.max(1, Math.min(365, Math.round(Number(tage.value) || 30))); tage.value = String(n); void einstellungAendern({ aufbewahrungTage: n }); };

  // Listen
  const l: Nutzerlisten = { immer: [], nie: [], ...((await chrome.storage.local.get('listen')).listen ?? {}) };
  $<HTMLTextAreaElement>('immer').value = l.immer.map((x) => x.begriff).join('\n');
  $<HTMLTextAreaElement>('nie').value = l.nie.join('\n');
  const listenSpeichern = async () => {
    const zeilen = (id: string) => [...new Set($<HTMLTextAreaElement>(id).value.split('\n').map((s) => s.trim()).filter(Boolean))];
    await chrome.storage.local.set({ listen: { immer: zeilen('immer').map((begriff) => ({ begriff, art: 'BEGRIFF' })), nie: zeilen('nie') } satisfies Nutzerlisten });
  };
  $('immer').onchange = () => void listenSpeichern(); $('nie').onchange = () => void listenSpeichern();
  // Team-Liste aus Datei ergänzen: TXT (eine Zeile = ein Begriff) oder CSV (erste Spalte)
  $('immerDatei').onclick = () => $('immerDateiEingabe').click();
  $<HTMLInputElement>('immerDateiEingabe').onchange = async (ev) => {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const neu = (await f.text()).split(/\r?\n/).map((z) => z.split(/[;,\t]/)[0]!.replace(/^"|"$/g, '').trim()).filter(Boolean);
    const ta = $<HTMLTextAreaElement>('immer');
    ta.value = [...new Set([...ta.value.split('\n').map((s) => s.trim()).filter(Boolean), ...neu])].join('\n');
    await listenSpeichern();
  };

  // Chat
  $('markierung').onclick = async () => { await anTab({ typ: 'markierung' }); window.close(); };
  $('ersetzen').onclick = async () => {
    const [aktiv] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (aktiv?.id !== undefined) await sende({ typ: 'platzhalterErsetzen', tabId: aktiv.id });
    window.close();
  };
  $('werkstatt').onclick = async () => { const w = await chrome.windows.getCurrent(); await chrome.sidePanel.open({ windowId: w.id! }); window.close(); };
  $('leeren').onclick = async () => {
    if (!confirm(t('popupLoeschenFrage'))) return;
    await anTab({ typ: 'tresorLeeren' }); await zeigeStatus();
  };
  $('exportieren').onclick = async () => {
    if (!status) return;
    const eingabe = prompt(t('popupExportPasswort'));
    if (eingabe === null) return; // abgebrochen
    let pw: string | null = null;
    if (eingabe) { if (eingabe.length < 6) { alert(t('popupMind6')); return; } pw = eingabe; }
    else if (!confirm(t('popupExportOhneFrage'))) return;
    const datei = await sende<string>({ typ: 'exportieren', chat: status.chat, passwort: pw });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([datei], { type: 'application/json' }));
    a.download = `privacy-shield-${new Date().toISOString().slice(0, 10)}.cpsx`;
    a.click();
  };
  $('importieren').onclick = () => $('importDatei').click();
  $<HTMLInputElement>('importDatei').onchange = async (ev) => {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f || !status) return;
    const datei = await f.text();
    let pw: string | null = null;
    if (!/"unverschluesselt":\s*true/.test(datei)) { pw = prompt(t('popupImportPasswort')); if (!pw) return; }
    const r = await sende<number | { fehler: string }>({ typ: 'importieren', chat: status.chat, datei, passwort: pw });
    alert(typeof r === 'number' ? t('popupImportOk', r) : r.fehler);
    await zeigeStatus();
  };

  // PIN
  $('pinSetzen').onclick = async () => {
    const pin = $<HTMLInputElement>('pinNeu').value;
    if (pin.length < 4) { alert(t('popupPinMind4')); return; }
    if (!confirm(t('popupPinSetzenFrage'))) return;
    await sende({ typ: 'pinSetzen', pin }); $<HTMLInputElement>('pinNeu').value = ''; await zeigeStatus();
  };
  $('entsperren').onclick = async () => {
    const ok = await sende<boolean>({ typ: 'pinEntsperren', pin: $<HTMLInputElement>('pinEingabe').value });
    $('sperreFehler').hidden = ok; if (ok) { $<HTMLInputElement>('pinEingabe').value = ''; await zeigeStatus(); }
  };
  $('pinEingabe').onkeydown = (ev) => { if (ev.key === 'Enter') $('entsperren').click(); };
  $('pinEntfernen').onclick = async () => {
    const ok = await sende<boolean>({ typ: 'pinEntfernen', pin: $<HTMLInputElement>('pinAlt').value });
    if (!ok) { alert(t('popupPinFalsch')); return; }
    $<HTMLInputElement>('pinAlt').value = ''; await zeigeStatus();
  };
  $('pinVergessen').onclick = async () => {
    if (!confirm(t('popupPinVergessenFrage'))) return;
    await sende({ typ: 'pinZuruecksetzen' }); await zeigeStatus();
  };
  // Protokoll (ohne Inhalte)
  const protokoll = async () => ((await chrome.storage.local.get('protokoll')).protokoll ?? []) as ProtokollEintrag[];
  const zeigeProtokoll = async () => { $('protokollAnzahl').textContent = t('popupProtokollAnzahl', (await protokoll()).length); };
  $('protokollExport').onclick = async () => {
    const feld = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const zeilen = [['zeitpunkt', 'seite', 'aktion', 'format', 'anzahl', 'arten', 'version'].join(';'),
      ...(await protokoll()).map((e) => [e.zeit, e.seite, e.aktion, e.format ?? '', String(e.anzahl), Object.entries(e.arten).map(([a, n]) => `${a}:${n}`).join('|'), e.version].map(feld).join(';'))];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`\ufeff${zeilen.join('\n')}\n`], { type: 'text/csv' }));
    a.download = `privacy-shield-protokoll-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };
  $('protokollLeeren').onclick = async () => { if (confirm(t('popupProtokollLeerenFrage'))) { await chrome.storage.local.remove('protokoll'); await zeigeProtokoll(); } };
  await zeigeProtokoll();
  await zeigeStatus();
}
void start();
