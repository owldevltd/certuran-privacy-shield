/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Spracherkennung: nicht-öffentliche Komponente, im Paket als vorgebaute Datei `sprache.js` (+ `modell/*.bin`) enthalten.
 */
declare module '@certuran/privacy-shield-sprache' {
  import type { Spracherkennung } from '@certuran/privacy-shield-core';
  export function ladeSpracherkennung(a: ArrayBuffer, b: ArrayBuffer): Spracherkennung;
}
