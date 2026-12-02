/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Service Worker: Erkennung (wird hier geladen — keine für Webseiten freigegebenen Dateien nötig),
 * Dokument-Extraktion über das Offscreen-Dokument, Ablage/Verschlüsselung der Zuordnungen, Nutzerlisten,
 * Rechtsklickmenü, Tastenkürzel, „Platzhalter ersetzen“ (auch außerhalb der Chats), Aufräumen, Update-Aufschub.
 */
import { t } from './gemeinsam/i18n.js';
import { Erkenner, leereListen, wendeListenAn, type Nutzerlisten } from '@certuran/privacy-shield-core';
import { ladeSpracherkennung } from '@certuran/privacy-shield-sprache';
import { MAX_PROTOKOLL, type AnHintergrund, type AnInhalt, type AnOffscreen, type DokumentAntwort, type FindeAntwort, type PinStatus, type ProtokollEintrag, type TresorAntwort } from './gemeinsam/nachrichten.js';
import { ladeEinstellungen } from './gemeinsam/einstellungen.js';
import * as P from './hintergrund/persistenz.js';
import { ALLE_MUSTER, seiteFuer } from './gemeinsam/seiten.js';

let erkenner: Promise<Erkenner> | null = null;
const ladeErkenner = () => (erkenner ??= (async () => {
  const [k, f] = await Promise.all(['modell/modell.bin', 'modell/form.bin'].map(async (p) => (await fetch(chrome.runtime.getURL(p))).arrayBuffer()));
  return new Erkenner(ladeSpracherkennung(k!, f!));
})());
const listen = async (): Promise<Nutzerlisten> => ({ ...leereListen(), ...((await chrome.storage.local.get('listen')).listen ?? {}) });
async function finde(text: string) {
  const [e, l] = await Promise.all([ladeErkenner(), listen()]);
  return wendeListenAn(text, e.finde(text), l);
}

// ------------------------------------------------------------------ Offscreen-Dokument (pdf.js, mammoth, postal-mime)
let offscreen: Promise<void> | null = null;
async function sichereOffscreen(): Promise<void> {
  const vorhanden = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] });
  if (vorhanden.length) return;
  offscreen ??= chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: [chrome.offscreen.Reason.WORKERS, chrome.offscreen.Reason.DOM_PARSER], justification: 'Dokumente (PDF, DOCX, E-Mail) lokal in Text umwandeln, um sie zu pseudonymisieren' }).finally(() => { offscreen = null; });
  await offscreen;
}

const base64 = (buf: ArrayBuffer) => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]!); return btoa(s); };
const inkognito = (s: chrome.runtime.MessageSender) => !!s.tab?.incognito;

async function behandle(m: AnHintergrund, s: chrome.runtime.MessageSender): Promise<unknown> {
  switch (m.typ) {
    case 'finde': { const t0 = performance.now(); return { funde: await finde(m.text), ms: performance.now() - t0 } satisfies FindeAntwort; }
    case 'schriften':
      return Object.fromEntries(await Promise.all(['SpaceGrotesk-400-latin', 'SpaceGrotesk-600-latin'].map(async (n) => [n, base64(await (await fetch(chrome.runtime.getURL(`fonts/${n}.woff2`))).arrayBuffer())])));
    case 'dokument': {
      await sichereOffscreen();
      const x = await chrome.runtime.sendMessage({ ziel: 'offscreen', typ: 'extrahiere', name: m.name, mime: m.mime, b64: m.b64 } satisfies AnOffscreen) as DokumentAntwort;
      if (!x?.markdown || x.ohneText) return x ?? { fehler: 'Extraktion fehlgeschlagen' };
      return { ...x, funde: await finde(x.markdown) } satisfies DokumentAntwort;
    }
    case 'tresorLaden': return await P.lade(m.chat, inkognito(s)) satisfies TresorAntwort;
    case 'tresorSpeichern': await P.speichere(m.chat, m.tresor, inkognito(s)); await merkeChat(m.chat, s); return true;
    case 'chatAktiv': await merkeChat(m.chat, s); return true;
    case 'platzhalterErsetzen': return platzhalterErsetzen(await chrome.tabs.get(m.tabId));
    case 'tresorLoeschen': await P.loesche(m.chat); return true;
    case 'modusSetzen': await P.setzeModus(m.chat, m.modus, inkognito(s)); return true;
    case 'pinStatus': return { gesetzt: await P.pinGesetzt(), gesperrt: await P.gesperrt() } satisfies PinStatus;
    case 'pinSetzen': await P.pinSetzen(m.pin); await anAlleTabs({ typ: 'tresorNeuLaden' }); return true;
    case 'pinEntsperren': { const ok = await P.entsperren(m.pin); if (ok) await anAlleTabs({ typ: 'tresorNeuLaden' }); return ok; }
    case 'pinEntfernen': return P.pinEntfernen(m.pin);
    case 'pinZuruecksetzen': await P.pinZuruecksetzen(); await anAlleTabs({ typ: 'tresorNeuLaden' }); return true;
    case 'exportieren': return P.exportiere(m.chat, m.passwort, false);
    case 'importieren': { const n = await P.importiere(m.chat, m.datei, m.passwort, false); await anAlleTabs({ typ: 'tresorNeuLaden' }); return n; }
    case 'listeHinzufuegen': {
      const l = await listen();
      const b = m.begriff.trim();
      if (b && m.liste === 'immer' && !l.immer.some((e) => e.begriff.toLowerCase() === b.toLowerCase())) l.immer.push({ begriff: b, art: 'BEGRIFF' });
      if (b && m.liste === 'nie' && !l.nie.some((e) => e.toLowerCase() === b.toLowerCase())) l.nie.push(b);
      await chrome.storage.local.set({ listen: l });
      return true;
    }
    case 'protokoll': {
      if (!(await ladeEinstellungen()).protokoll) return false;
      const e: ProtokollEintrag = {
        zeit: new Date().toISOString(),
        seite: s.tab?.url ? new URL(s.tab.url).host : (s.url?.startsWith('chrome-extension:') ? 'werkstatt' : ''),
        version: chrome.runtime.getManifest().version,
        aktion: m.eintrag.aktion, format: m.eintrag.format, arten: m.eintrag.arten,
        anzahl: Object.values(m.eintrag.arten).reduce((a, b) => a + b, 0),
      };
      const { protokoll = [] } = await chrome.storage.local.get('protokoll') as { protokoll?: ProtokollEintrag[] };
      protokoll.push(e);
      await chrome.storage.local.set({ protokoll: protokoll.slice(-MAX_PROTOKOLL) });
      return true;
    }
    case 'werkstattOeffnen': if (s.tab?.windowId !== undefined) await chrome.sidePanel.open({ windowId: s.tab.windowId }); return true;
  }
}

chrome.runtime.onMessage.addListener((m: AnHintergrund | AnOffscreen, s, antworte) => {
  if ((m as AnOffscreen).ziel === 'offscreen') return false; // für das Offscreen-Dokument bestimmt
  behandle(m as AnHintergrund, s).then(antworte, (e) => antworte({ fehler: String(e?.message ?? e) }));
  return true;
});

const CHATGPT = ALLE_MUSTER;
async function anAlleTabs(m: AnInhalt): Promise<void> {
  for (const t of await chrome.tabs.query({ url: CHATGPT })) if (t.id !== undefined) chrome.tabs.sendMessage(t.id, m).catch(() => {});
}
// ------------------------------------------------------------------ Platzhalter ersetzen (auch außerhalb der Chats)
/** Zuletzt genutzter Chat — Quelle der Zuordnungen auf fremden Seiten (z. B. Gmail nach „In Gmail öffnen“). */
async function merkeChat(chat: string, s: chrome.runtime.MessageSender): Promise<void> {
  await chrome.storage.session.set({ letzterChat: { chat, inkognito: inkognito(s) } });
}
async function platzhalterErsetzen(tab: chrome.tabs.Tab | undefined): Promise<number | { fehler: string }> {
  if (tab?.id === undefined) return 0;
  if (tab.url && seiteFuer(tab.url)) {
    try { return await chrome.tabs.sendMessage(tab.id, { typ: 'platzhalterErsetzen' } satisfies AnInhalt) as number; } catch { /* Seite ohne Content-Script (vor Installation geöffnet) → wie fremde Seite */ }
  }
  const { letzterChat } = await chrome.storage.session.get('letzterChat') as { letzterChat?: { chat: string; inkognito: boolean } };
  const werte = letzterChat ? (await P.lade(letzterChat.chat, letzterChat.inkognito)).tresor.werte : {};
  const quelle = letzterChat ? decodeURIComponent(letzterChat.chat).split(':')[0]!.replace(/^neu-.*/, '–') : '';
  const texte = { eins: t('ersetztEins'), viele: t('ersetztViele', '$1'), keine: t('ersetztKeine'), ohne: t('ersetztOhneZuordnungen'), quelle: t('ersetztQuelle', quelle) };
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['ersetzen.js'] });
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (w: Record<string, string>, x: typeof texte) => (globalThis as unknown as { cpsErsetzen: (w: Record<string, string>, x: unknown) => number }).cpsErsetzen(w, x),
      args: [werte, texte],
    });
    return (r?.result as number | undefined) ?? 0;
  } catch {
    // chrome://, Store-Seiten u. ä. — kein Zugriff möglich
    return { fehler: t('ersetzenNichtMoeglich') };
  }
}

const anTab = (tabId: number | undefined, m: AnInhalt) => { if (tabId !== undefined) chrome.tabs.sendMessage(tabId, m).catch(() => {}); };

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'cps-ersetzen', title: t('menuErsetzen'), contexts: ['page', 'selection', 'editable', 'link'] });
  chrome.contextMenus.create({ id: 'cps-markierung', title: t('menuMarkierung'), contexts: ['editable'], documentUrlPatterns: CHATGPT });
  chrome.contextMenus.create({ id: 'cps-immer', title: t('menuImmer'), contexts: ['selection'], documentUrlPatterns: CHATGPT });
  chrome.contextMenus.create({ id: 'cps-nie', title: t('menuNie'), contexts: ['selection'], documentUrlPatterns: CHATGPT });
  void ladeErkenner();
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'cps-markierung') anTab(tab?.id, { typ: 'markierung' });
  else if (info.menuItemId === 'cps-ersetzen') void platzhalterErsetzen(tab);
  else if ((info.menuItemId === 'cps-immer' || info.menuItemId === 'cps-nie') && info.selectionText) {
    void behandle({ typ: 'listeHinzufuegen', liste: info.menuItemId === 'cps-immer' ? 'immer' : 'nie', begriff: info.selectionText }, {});
  }
});
chrome.commands.onCommand.addListener((cmd, tab) => {
  if (cmd === 'pseudonymisieren') anTab(tab?.id, { typ: 'markierung' });
  else if (cmd === 'ersetzen') void platzhalterErsetzen(tab);
});

// Aufbewahrung: gemerkte Zuordnungen nach N Tagen ohne Nutzung löschen
chrome.alarms.create('aufraeumen', { periodInMinutes: 360, delayInMinutes: 1 });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'aufraeumen') void P.aufraeumen(); });
chrome.runtime.onStartup.addListener(() => void P.aufraeumen());
void P.aufraeumen(); // auch bei jedem Start des Service Workers (onStartup kommt nicht in jeder Konstellation an)

// Update erst beim nächsten Browserstart anwenden — ein Update mitten in der Sitzung würde flüchtige Zuordnungen löschen.
chrome.runtime.onUpdateAvailable.addListener(() => { /* bewusst nichts tun: Chrome wendet das Update beim Neustart an */ });
