/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Nachrichten zwischen Content-Script, Service Worker, Offscreen-Dokument, Werkstatt und Popup.
 * Alles bleibt innerhalb der Erweiterung.
 */
import type { Hit, Tresor } from '@certuran/privacy-shield-core';

export type Modus = 'fluechtig' | 'gemerkt';

export type AnHintergrund =
  | { typ: 'finde'; text: string }
  | { typ: 'schriften' }
  | { typ: 'dokument'; name: string; mime: string; b64: string }
  | { typ: 'tresorLaden'; chat: string }
  | { typ: 'tresorSpeichern'; chat: string; tresor: Tresor }
  | { typ: 'tresorLoeschen'; chat: string }
  | { typ: 'modusSetzen'; chat: string; modus: Modus }
  | { typ: 'pinStatus' }
  | { typ: 'pinSetzen'; pin: string }
  | { typ: 'pinEntsperren'; pin: string }
  | { typ: 'pinEntfernen'; pin: string }
  | { typ: 'pinZuruecksetzen' }
  | { typ: 'exportieren'; chat: string; passwort: string | null }
  | { typ: 'importieren'; chat: string; datei: string; passwort: string | null }
  | { typ: 'chatAktiv'; chat: string }
  | { typ: 'platzhalterErsetzen'; tabId: number }
  | { typ: 'listeHinzufuegen'; liste: 'immer' | 'nie'; begriff: string }
  | { typ: 'werkstattOeffnen' }
  | { typ: 'protokoll'; eintrag: ProtokollMeldung };

/** Was das Content-Script meldet — nie Inhalte, nur Zahlen und Arten. */
export interface ProtokollMeldung { aktion: 'einfuegen' | 'markierung' | 'dokument' | 'werkstatt'; arten: Record<string, number>; format?: string }
/** Gespeicherter Eintrag (Service Worker ergänzt Zeitpunkt, Seite und Version). */
export interface ProtokollEintrag extends ProtokollMeldung { zeit: string; seite: string; version: string; anzahl: number }
export const MAX_PROTOKOLL = 5000;

/** An das Offscreen-Dokument (Extraktion mit pdf.js/mammoth außerhalb der Webseite) */
export interface AnOffscreen { ziel: 'offscreen'; typ: 'extrahiere'; name: string; mime: string; b64: string }

export type AnInhalt =
  | { typ: 'markierung' }
  | { typ: 'platzhalterErsetzen' }
  | { typ: 'status' }
  | { typ: 'tresorLeeren' }
  | { typ: 'tresorNeuLaden' }
  | { typ: 'einstellungenGeaendert' }
  | { typ: 'pseudonymisiere'; text: string; funde: Hit[] }
  | { typ: 'dokumentEinfuegen'; markdown: string; funde: Hit[]; format: string };

export interface FindeAntwort { funde: Hit[]; ms: number }
export interface DokumentAntwort { markdown?: string; funde?: Hit[]; ohneText?: boolean; format?: string; fehler?: string }
export interface StatusAntwort { chat: string; zuordnungen: number; vorlaeufig: boolean; modus: Modus; gesperrt: boolean }
export interface TresorAntwort { tresor: Tresor; modus: Modus; gesperrt: boolean }
export interface PinStatus { gesetzt: boolean; gesperrt: boolean }

export const b64 = (buf: ArrayBuffer) => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
