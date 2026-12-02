/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 */
import { describe, expect, it } from 'vitest';
import { neuerTresor, pseudonymisiere, wendeListenAn, type Hit } from '../src/index.js';

describe('Nutzerlisten', () => {
  const text = 'Projekt Falkenauge startet bei der Certuran GmbH, Kunde Falkenauge-Nord nicht.';
  const s = text.indexOf('Certuran GmbH');
  const funde: Hit[] = [{ art: 'FIRMA', start: s, end: s + 13, value: 'Certuran GmbH' }];
  it('„immer“ ergänzt ganze Wörter, Groß/Klein egal', () => {
    const r = wendeListenAn(text, funde, { immer: [{ begriff: 'falkenauge', art: 'BEGRIFF' }], nie: [] });
    expect(r.map((h) => h.value)).toEqual(['Falkenauge', 'Certuran GmbH', 'Falkenauge']);
    expect(pseudonymisiere(text, r, neuerTresor()).text).toBe('Projekt [BEGRIFF_1] startet bei der [FIRMA_1], Kunde [BEGRIFF_1]-Nord nicht.');
  });
  it('„nie“ entfernt Funde', () => {
    expect(wendeListenAn(text, funde, { immer: [], nie: ['certuran gmbh'] })).toEqual([]);
  });
  it('„immer“ gewinnt bei Überlappung', () => {
    const r = wendeListenAn(text, funde, { immer: [{ begriff: 'Certuran', art: 'FIRMA' }], nie: [] });
    expect(r.map((h) => `${h.art}:${h.value}`)).toEqual(['FIRMA:Certuran']);
  });
});
