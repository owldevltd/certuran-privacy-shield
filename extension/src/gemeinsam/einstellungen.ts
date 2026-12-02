/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Einstellungen (chrome.storage.local). Enthalten keine personenbezogenen Daten.
 */
export interface Einstellungen {
  /** Schutz beim Einfügen/Ablegen aktiv */
  aktiv: boolean;
  /** Klarwerte in ChatGPTs Antworten und eigenen Nachrichten anzeigen */
  klarnamenAnzeigen: boolean;
  /** Vor dem Senden ungeprüfter Dateien (Bilder, Scans, unbekannte Formate) nachfragen */
  dateienNachfragen: boolean;
  /** Zuordnungen standardmäßig merken (verschlüsselt, automatische Löschung) statt nur für die Sitzung */
  merken: boolean;
  /** Gemerkte Zuordnungen nach so vielen Tagen ohne Nutzung löschen */
  aufbewahrungTage: number;
  /** Protokoll ohne Inhalte führen (Zeitpunkt, Seite, Aktion, Anzahl und Arten der Ersetzungen) — Nachweis für Datenschutzbeauftragte */
  protokoll: boolean;
}

export const STANDARD: Einstellungen = { aktiv: true, klarnamenAnzeigen: true, dateienNachfragen: true, merken: false, aufbewahrungTage: 30, protokoll: true };

export async function ladeEinstellungen(): Promise<Einstellungen> {
  const r = await chrome.storage.local.get('einstellungen');
  return { ...STANDARD, ...(r.einstellungen ?? {}) };
}

export async function speichereEinstellungen(e: Einstellungen): Promise<void> {
  await chrome.storage.local.set({ einstellungen: e });
}
