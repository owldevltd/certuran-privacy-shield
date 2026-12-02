/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 */
import { describe, expect, it } from 'vitest';
import { fundstellen, neuerTresor, pseudonymisiere, rehydriere, unaufloesbar, verschmelze, type Hit } from '../src/index.js';

const hit = (text: string, value: string, art: Hit['art'], ab = 0): Hit => { const start = text.indexOf(value, ab); return { art, start, end: start + value.length, value }; };

describe('Platzhalter', () => {
  it('Vor-/Nachname getrennt, gleicher Wert → gleicher Platzhalter', () => {
    const t = neuerTresor();
    const text = 'Markus Weber schreibt. Herr Weber bittet, dass Markus anruft.';
    const r = pseudonymisiere(text, [hit(text, 'Markus', 'VORNAME'), hit(text, 'Weber', 'NACHNAME'), hit(text, 'Weber', 'NACHNAME', 20), hit(text, 'Markus', 'VORNAME', 30)], t);
    expect(r.text).toBe('[VORNAME_1] [NACHNAME_1] schreibt. Herr [NACHNAME_1] bittet, dass [VORNAME_1] anruft.');
  });
  it('Initial und Genitiv', () => {
    const t = neuerTresor();
    const text = 'M. Weber und Webers Akte, außerdem Hans.';
    const r = pseudonymisiere(text, [hit(text, 'M', 'VORNAME'), hit(text, 'Weber', 'NACHNAME'), hit(text, 'Webers', 'NACHNAME'), hit(text, 'Hans', 'VORNAME')], t);
    expect(r.text).toBe('[INITIALE_1]. [NACHNAME_1] und [NACHNAME_1]s Akte, außerdem [VORNAME_1].');
  });
  it('Genitiv nur, wenn der Stamm bekannt ist (Namen auf -s bleiben ganz)', () => {
    const t = neuerTresor();
    const text = 'Herr Klaus kommt.';
    expect(pseudonymisiere(text, [hit(text, 'Klaus', 'NACHNAME')], t).text).toBe('Herr [NACHNAME_1] kommt.');
    expect(t.werte['[NACHNAME_1]']).toBe('Klaus');
  });
  it('Nummern laufen über mehrere Einfügungen im selben Chat weiter', () => {
    const t = neuerTresor();
    const a = 'Anna kommt.', b = 'Peter und Anna.';
    pseudonymisiere(a, [hit(a, 'Anna', 'VORNAME')], t);
    expect(pseudonymisiere(b, [hit(b, 'Peter', 'VORNAME'), hit(b, 'Anna', 'VORNAME')], t).text).toBe('[VORNAME_2] und [VORNAME_1].');
  });
  it('Rückweg tolerant, unbekannte Nummern bleiben', () => {
    const t = neuerTresor();
    const text = 'Anna Weber';
    pseudonymisiere(text, [hit(text, 'Anna', 'VORNAME'), hit(text, 'Weber', 'NACHNAME')], t);
    expect(rehydriere('Liebe [VORNAME_1], Vorname 1, NACHNAME_1, [nachname_1], [VORNAME_9].', t).text)
      .toBe('Liebe Anna, Anna, Weber, Weber, [VORNAME_9].');
    expect(fundstellen('Hallo VORNAME_1!', t)).toEqual([{ start: 6, end: 15, wert: 'Anna' }]);
    expect(unaufloesbar('[VORNAME_1] und [ORT_3]', t)).toEqual(['[ORT_3]']);
  });
  it('Tresore verschmelzen (Chat-Umzug)', () => {
    const a = neuerTresor(), b = neuerTresor();
    const x = 'Anna', y = 'Köln';
    pseudonymisiere(x, [hit(x, 'Anna', 'VORNAME')], a);
    pseudonymisiere(y, [hit(y, 'Köln', 'ORT')], b);
    verschmelze(a, b);
    expect(rehydriere('[VORNAME_1] in [ORT_1]', a).text).toBe('Anna in Köln');
  });
});
