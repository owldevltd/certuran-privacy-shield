/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Ablage der Zuordnungen (nur im Service Worker).
 * - „flüchtig“: chrome.storage.session (Arbeitsspeicher, endet mit dem Browser).
 * - „gemerkt“: chrome.storage.local, AES-GCM-verschlüsselt, automatisch gelöscht nach N Tagen ohne Nutzung.
 *   Schlüssel ohne PIN: zufällig, nicht exportierbar, in der IndexedDB der Erweiterung (schützt die Datei auf der
 *   Platte, nicht vor jemandem im selben Browserprofil). Mit PIN: PBKDF2 (310.000 Runden) aus der PIN; entsperrt bis Browserende.
 * - Inkognito: immer flüchtig.
 */
import { neuerTresor, verschmelze, type Tresor } from '@certuran/privacy-shield-core';
import { ladeEinstellungen } from '../gemeinsam/einstellungen.js';
import { t } from '../gemeinsam/i18n.js';

export type Modus = 'fluechtig' | 'gemerkt';
export interface Ladeergebnis { tresor: Tresor; modus: Modus; gesperrt: boolean }

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u: ArrayBuffer | Uint8Array) => { const b = u instanceof Uint8Array ? u : new Uint8Array(u); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
interface Chiffrat { iv: string; daten: string }

// ------------------------------------------------------------------ Schlüssel
function idb(): Promise<IDBDatabase> {
  return new Promise((ok, fehler) => {
    const r = indexedDB.open('privacy-shield', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('schluessel');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fehler(r.error);
  });
}
async function geraeteSchluessel(): Promise<CryptoKey> {
  const db = await idb();
  const vorhanden = await new Promise<CryptoKey | undefined>((ok) => { const r = db.transaction('schluessel').objectStore('schluessel').get('geraet'); r.onsuccess = () => ok(r.result as CryptoKey | undefined); r.onerror = () => ok(undefined); });
  if (vorhanden) return vorhanden;
  const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await new Promise<void>((ok, f) => { const t = db.transaction('schluessel', 'readwrite'); t.objectStore('schluessel').put(k, 'geraet'); t.oncomplete = () => ok(); t.onerror = () => f(t.error); });
  return k;
}
async function ausPasswort(pw: string, salz: Uint8Array, exportierbar = false): Promise<CryptoKey> {
  const basis = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salz, iterations: 310_000, hash: 'SHA-256' }, basis, { name: 'AES-GCM', length: 256 }, exportierbar, ['encrypt', 'decrypt']);
}
async function verschluessle(k: CryptoKey, klar: string): Promise<Chiffrat> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64(iv), daten: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(klar))) };
}
async function entschluessle(k: CryptoKey, c: Chiffrat): Promise<string> {
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(c.iv) }, k, unb64(c.daten)));
}

/** Aktiver Schlüssel für „gemerkt“ — null, wenn eine PIN gesetzt und noch nicht eingegeben ist. */
async function aktiverSchluessel(): Promise<CryptoKey | null> {
  const { pin } = await chrome.storage.local.get('pin') as { pin?: { salz: string; pruef: Chiffrat } };
  if (!pin) return geraeteSchluessel();
  const { pinSchluessel } = await chrome.storage.session.get('pinSchluessel') as { pinSchluessel?: string };
  return pinSchluessel ? crypto.subtle.importKey('raw', unb64(pinSchluessel), 'AES-GCM', false, ['encrypt', 'decrypt']) : null;
}
export async function pinGesetzt(): Promise<boolean> { return !!(await chrome.storage.local.get('pin')).pin; }
export async function gesperrt(): Promise<boolean> { return (await aktiverSchluessel()) === null; }

// ------------------------------------------------------------------ Modus je Chat
export async function modusVon(chat: string, inkognito: boolean): Promise<Modus> {
  if (inkognito) return 'fluechtig';
  const e = await ladeEinstellungen();
  const r = await chrome.storage.local.get(`chatModus:${chat}`);
  return (r[`chatModus:${chat}`] as Modus | undefined) ?? (e.merken ? 'gemerkt' : 'fluechtig');
}

// ------------------------------------------------------------------ Laden / Speichern
const S = (chat: string) => `tresor:${chat}`;
const L = (chat: string) => `dauer:${chat}`;
interface Dauer extends Chiffrat { zeit: number }

export async function lade(chat: string, inkognito: boolean): Promise<Ladeergebnis> {
  const modus = await modusVon(chat, inkognito);
  const sitzung = ((await chrome.storage.session.get(S(chat)))[S(chat)] as Tresor | undefined) ?? neuerTresor();
  if (modus === 'fluechtig') return { tresor: sitzung, modus, gesperrt: false };
  const d = (await chrome.storage.local.get(L(chat)))[L(chat)] as Dauer | undefined;
  const k = await aktiverSchluessel();
  if (!d) return { tresor: sitzung, modus, gesperrt: k === null };
  if (!k) return { tresor: sitzung, modus, gesperrt: true };
  const gespeichert = JSON.parse(await entschluessle(k, d)) as Tresor;
  return { tresor: Object.keys(sitzung.werte).length ? verschmelze(gespeichert, sitzung) : gespeichert, modus, gesperrt: false };
}

export async function speichere(chat: string, t: Tresor, inkognito: boolean): Promise<void> {
  const modus = await modusVon(chat, inkognito);
  const k = modus === 'gemerkt' ? await aktiverSchluessel() : null;
  if (modus === 'gemerkt' && k) {
    await chrome.storage.local.set({ [L(chat)]: { ...(await verschluessle(k, JSON.stringify(t))), zeit: Date.now() } satisfies Dauer });
    await chrome.storage.session.remove(S(chat));
  } else {
    // flüchtig — oder gemerkt, aber gesperrt: bis zum Entsperren in der Sitzung halten
    await chrome.storage.session.set({ [S(chat)]: t });
  }
}

export async function loesche(chat: string): Promise<void> {
  await chrome.storage.session.remove(S(chat));
  await chrome.storage.local.remove(L(chat));
}

/** Modus eines Chats umstellen; der vorhandene Tresor zieht in den neuen Speicher um. */
export async function setzeModus(chat: string, modus: Modus, inkognito: boolean): Promise<void> {
  const { tresor } = await lade(chat, inkognito);
  await loesche(chat);
  await chrome.storage.local.set({ [`chatModus:${chat}`]: modus });
  await speichere(chat, tresor, inkognito);
}

// ------------------------------------------------------------------ PIN
async function alleDauer(): Promise<Record<string, Dauer>> {
  const alles = await chrome.storage.local.get(null);
  return Object.fromEntries(Object.entries(alles).filter(([k]) => k.startsWith('dauer:'))) as Record<string, Dauer>;
}
async function umschluesseln(von: CryptoKey, nach: CryptoKey): Promise<void> {
  for (const [k, d] of Object.entries(await alleDauer())) {
    await chrome.storage.local.set({ [k]: { ...(await verschluessle(nach, await entschluessle(von, d))), zeit: d.zeit } });
  }
}
async function cachePin(k: CryptoKey): Promise<void> {
  await chrome.storage.session.set({ pinSchluessel: b64(await crypto.subtle.exportKey('raw', k)) });
}

export async function pinSetzen(pin: string): Promise<void> {
  if (await pinGesetzt()) throw new Error(t('fehlerPinGesetzt'));
  const salz = crypto.getRandomValues(new Uint8Array(16));
  const neu = await ausPasswort(pin, salz, true);
  await umschluesseln(await geraeteSchluessel(), neu);
  await chrome.storage.local.set({ pin: { salz: b64(salz), pruef: await verschluessle(neu, 'privacy-shield') } });
  await cachePin(neu);
}
async function pinPruefen(pin: string): Promise<CryptoKey | null> {
  const { pin: p } = await chrome.storage.local.get('pin') as { pin?: { salz: string; pruef: Chiffrat } };
  if (!p) return null;
  const k = await ausPasswort(pin, unb64(p.salz), true);
  try { return (await entschluessle(k, p.pruef)) === 'privacy-shield' ? k : null; } catch { return null; }
}
export async function entsperren(pin: string): Promise<boolean> {
  const k = await pinPruefen(pin);
  if (!k) return false;
  await cachePin(k);
  // Was während der Sperre in der Sitzung gelandet ist, in den dauerhaften Speicher übernehmen
  const sitzung = await chrome.storage.session.get(null);
  for (const [key, t] of Object.entries(sitzung)) {
    if (!key.startsWith('tresor:')) continue;
    const chat = key.slice(7);
    if ((await modusVon(chat, false)) === 'gemerkt') { const { tresor } = await lade(chat, false); await speichere(chat, verschmelze(tresor, t as Tresor), false); }
  }
  return true;
}
export async function pinEntfernen(pin: string): Promise<boolean> {
  const k = await pinPruefen(pin);
  if (!k) return false;
  await umschluesseln(k, await geraeteSchluessel());
  await chrome.storage.local.remove('pin');
  await chrome.storage.session.remove('pinSchluessel');
  return true;
}
/** PIN vergessen: alle gemerkten Zuordnungen sind verloren (Absicht — sonst wäre die PIN wertlos). */
export async function pinZuruecksetzen(): Promise<void> {
  await chrome.storage.local.remove([...Object.keys(await alleDauer()), 'pin']);
  await chrome.storage.session.remove('pinSchluessel');
}

// ------------------------------------------------------------------ Aufbewahrung
export async function aufraeumen(): Promise<number> {
  const tage = (await ladeEinstellungen()).aufbewahrungTage;
  const grenze = Date.now() - tage * 86_400_000;
  const alt = Object.entries(await alleDauer()).filter(([, d]) => d.zeit < grenze).map(([k]) => k);
  if (alt.length) await chrome.storage.local.remove([...alt, ...alt.map((k) => `chatModus:${k.slice(6)}`)]);
  return alt.length;
}

// ------------------------------------------------------------------ Export / Import (Passwort optional)
export async function exportiere(chat: string, passwort: string | null, inkognito: boolean): Promise<string> {
  const { tresor } = await lade(chat, inkognito);
  // Ohne Passwort: lesbare Datei (bewusste Entscheidung des Nutzers, der Dialog weist darauf hin)
  if (!passwort) return JSON.stringify({ format: 'certuran-privacy-shield-export', version: 1, unverschluesselt: true, tresor }, null, 1);
  const salz = crypto.getRandomValues(new Uint8Array(16));
  const k = await ausPasswort(passwort, salz);
  return JSON.stringify({ format: 'certuran-privacy-shield-export', version: 1, salz: b64(salz), ...(await verschluessle(k, JSON.stringify(tresor))) });
}
/** Braucht die Datei ein Passwort? */
export function exportVerschluesselt(datei: string): boolean {
  try { return !(JSON.parse(datei) as { unverschluesselt?: boolean }).unverschluesselt; } catch { return true; }
}
export async function importiere(chat: string, datei: string, passwort: string | null, inkognito: boolean): Promise<number> {
  let d: { format: string; salz: string; unverschluesselt?: boolean; tresor?: Tresor } & Chiffrat;
  try { d = JSON.parse(datei); } catch { throw new Error(t('fehlerKeineExportdatei')); }
  if (d?.format !== 'certuran-privacy-shield-export') throw new Error(t('fehlerKeineExportdatei'));
  let fremd: Tresor;
  if (d.unverschluesselt) {
    if (!d.tresor?.werte || !d.tresor.schluessel || !d.tresor.zaehler) throw new Error(t('fehlerExportBeschaedigt'));
    fremd = d.tresor;
  } else {
    try { fremd = JSON.parse(await entschluessle(await ausPasswort(passwort ?? '', unb64(d.salz)), d)) as Tresor; } catch { throw new Error(t('fehlerPasswort')); }
  }
  const { tresor } = await lade(chat, inkognito);
  await speichere(chat, verschmelze(tresor, fremd), inkognito);
  return Object.keys(fremd.werte).length;
}
