/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 */
import { TEXTE } from './texte.js';

/** Text in Browsersprache (de/en); Rückfall auf Deutsch aus dem Quelltext, falls chrome.i18n nicht verfügbar ist. */
export function t(schluessel: keyof typeof TEXTE | string, ...werte: (string | number)[]): string {
  const s = werte.map(String);
  const aus = typeof chrome !== 'undefined' && chrome.i18n?.getMessage ? chrome.i18n.getMessage(schluessel, s) : '';
  if (aus) return aus;
  return (TEXTE[schluessel]?.[0] ?? schluessel).replace(/\$(\d)/g, (_, n) => s[Number(n) - 1] ?? '');
}
export const anzahlText = (n: number, eins: string, viele: string) => (n === 1 ? t(eins) : t(viele, n));

/** Statische Seiten: data-i18n (Text), data-i18n-placeholder, data-i18n-title, data-i18n-aria */
export function seiteUebersetzen(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n!);
  for (const el of root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria!));
  document.documentElement.lang = chrome.i18n?.getUILanguage?.().startsWith('de') ? 'de' : 'en';
}
