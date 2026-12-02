/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Öffentliche Schnittstelle des Erkennungskerns.
 */
import { scanFormate } from './format/index.js';
import type { Hit } from './types.js';

export * from './platzhalter.js';
export * from './listen.js';
export { scanFormate } from './format/index.js';
export type { Art, FormatArt, Hit, SprachArt } from './types.js';

/**
 * Spracherkennung (Namen, Firmen, Straßen, Orte, Zugangsdaten aus dem Kontext). Wird als eigenständige Komponente
 * mit dem Plugin ausgeliefert; ihre Funde überschneiden sich nie mit den übergebenen Format-Funden.
 */
export interface Spracherkennung {
  finde(text: string, formate: Hit[]): Hit[];
}

export class Erkenner {
  constructor(private readonly sprache?: Spracherkennung) {}

  /** Alle Funde (Formate + Spracherkennung), überlappungsfrei, nach Position sortiert. */
  finde(text: string): Hit[] {
    const formate = scanFormate(text);
    return [...formate, ...(this.sprache?.finde(text, formate) ?? [])].sort((a, b) => a.start - b.start);
  }
}
