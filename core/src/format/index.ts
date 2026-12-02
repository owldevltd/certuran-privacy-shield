/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 */

import type { Hit } from '../types.js';
import { DETEKTOREN, type Detektor, type Span } from './detectors.js';

export { DETEKTOREN } from './detectors.js';
export type { Detektor, DetektorTyp } from './detectors.js';

/** Unsere eigenen Platzhalter (`[VORNAME_1]`). Sie sind Schutzzonen: Kein Detektor ersetzt in sie hinein. */
export const PLATZHALTER = /\[[A-ZÄÖÜ]+_\d+\]/g;

const ueberlappt = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end;

/**
 * Alle Format-Funde eines Textes, überlappungsfrei, nach Position sortiert.
 * Bei Überlappung gewinnt der Detektor, der in DETEKTOREN weiter vorn steht.
 */
export function scanFormate(text: string, detektoren: readonly Detektor[] = DETEKTOREN): Hit[] {
  // Ohne Ziffer, @ oder Großbuchstaben kann keiner der Detektoren treffen.
  if (!text || !/[0-9@]|\p{Lu}|\(at\)|\[at\]/u.test(text)) return [];

  const geschuetzt: Span[] = [...text.matchAll(PLATZHALTER)].map((m) => ({ start: m.index!, end: m.index! + m[0].length }));
  const angenommen: Hit[] = [];
  for (const d of detektoren) {
    for (const s of d.finde(text)) {
      if (geschuetzt.some((g) => ueberlappt(s, g)) || angenommen.some((a) => ueberlappt(s, a))) continue;
      angenommen.push({ art: d.art, start: s.start, end: s.end, value: text.slice(s.start, s.end) });
    }
  }
  return angenommen.sort((a, b) => a.start - b.start);
}
