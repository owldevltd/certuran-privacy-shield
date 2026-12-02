/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Nutzerlisten: „immer maskieren“ (eigene Begriffe: Projektnamen, Kunden, Orte …) und „nie maskieren“
 * (wiederkehrende Fehltreffer, z. B. der eigene Firmenname, wenn gewünscht). Ganzes Wort, Groß/Klein egal.
 */
import type { Art, Hit } from './types.js';

export interface ImmerEintrag { begriff: string; art: Art | 'BEGRIFF' }
export interface Nutzerlisten { immer: ImmerEintrag[]; nie: string[] }
export const leereListen = (): Nutzerlisten => ({ immer: [], nie: [] });

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wort = (b: string) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(b.trim())}(?![\\p{L}\\p{N}])`, 'giu');

/** Wendet die Listen auf Funde an: „nie“ entfernt Funde, „immer“ ergänzt (und gewinnt bei Überlappung). */
export function wendeListenAn(text: string, funde: Hit[], l: Nutzerlisten): Hit[] {
  const nie = new Set(l.nie.map((b) => b.trim().toLowerCase()).filter(Boolean));
  let out = funde.filter((h) => !nie.has(h.value.toLowerCase()));
  const extra: Hit[] = [];
  for (const e of l.immer) {
    if (!e.begriff.trim()) continue;
    for (const m of text.matchAll(wort(e.begriff))) extra.push({ art: e.art as Art, start: m.index!, end: m.index! + m[0].length, value: m[0] });
  }
  if (!extra.length) return out;
  out = out.filter((h) => !extra.some((x) => h.start < x.end && x.start < h.end));
  const ohneDoppel = extra.filter((x, i) => !extra.some((y, j) => j < i && x.start < y.end && y.start < x.end));
  return [...out, ...ohneDoppel].sort((a, b) => a.start - b.start);
}
