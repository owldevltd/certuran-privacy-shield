/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Verbindung zum Service Worker. Wird die Erweiterung aktualisiert oder neu geladen, läuft das alte Content-Script in
 * offenen Tabs weiter, darf aber nicht mehr mit der Erweiterung sprechen („Extension context invalidated“).
 * Dann: keine Ausnahmen werfen, sondern sauber ablehnen; das Einfügen schließt in diesem Fall sicher (siehe einfuegen.ts).
 */
import type { AnHintergrund } from '../gemeinsam/nachrichten.js';

/** Besteht die Verbindung zur Erweiterung noch? */
export function lebt(): boolean {
  try { return !!chrome.runtime?.id; } catch { return false; }
}

/** Nachricht an den Service Worker; ohne Verbindung eine abgelehnte Promise statt einer Ausnahme. */
export function sende<T>(m: AnHintergrund): Promise<T> {
  if (!lebt()) return Promise.reject(new Error('cps:ohne-verbindung'));
  try { return chrome.runtime.sendMessage(m) as Promise<T>; } catch (e) { return Promise.reject(e); }
}
