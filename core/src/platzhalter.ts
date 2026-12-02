/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Platzhalter: Funde → `[ART_n]` und zurück.
 * - Gleicher Wert bekommt im ganzen Chat denselben Platzhalter; Nummern laufen je Art.
 * - Vor- und Nachname getrennt; ein einzelner Buchstabe als Vorname wird `[INITIALE_n]`.
 * - Genitiv: „Webers“ → `[NACHNAME_1]s`, wenn „Weber“ im Chat schon bekannt ist oder im selben Text steht.
 * - Rückweg tolerant: `[VORNAME_1]`, `VORNAME_1`, `Vorname 1`, `[Vorname_1]` — nur Nummern, die es gibt.
 */
import type { Hit } from './types.js';

/** Zuordnungen eines Chats. Reine Daten (JSON-fähig), damit sie gespeichert werden können. */
export interface Tresor {
  /** `[ART_n]` → Klarwert */
  werte: Record<string, string>;
  /** `ART|Klarwert` → `[ART_n]` */
  schluessel: Record<string, string>;
  /** höchste vergebene Nummer je Art */
  zaehler: Record<string, number>;
  /** Nummern beginnen oberhalb dieses Werts (z. B. 900, solange gemerkte Zuordnungen gesperrt sind → keine Kollision) */
  start?: number;
}

export const neuerTresor = (): Tresor => ({ werte: {}, schluessel: {}, zaehler: {} });

const ARTEN = ['VORNAME', 'NACHNAME', 'INITIALE', 'BEGRIFF', 'FIRMA', 'STRASSE', 'ORT', 'ZUGANG', 'EMAIL', 'TEL', 'IBAN', 'KREDITKARTE', 'IP',
  'KVNR', 'AUSWEIS', 'USTID', 'STEUERNR', 'DATUM', 'KFZ', 'BIC', 'SVNR', 'REGISTER', 'AKTENZEICHEN'];
/** Toleranter Platzhalter-Finder (Groß/Klein egal, Klammern optional, `_` oder Leerzeichen). */
export const PLATZHALTER_TOLERANT = new RegExp(`\\[?\\b(${ARTEN.join('|')})[_ ](\\d+)\\b\\]?`, 'gi');
/** Strenge Form, wie wir sie schreiben. */
export const PLATZHALTER_STRENG = new RegExp(`\\[(${ARTEN.join('|')})_(\\d+)\\]`, 'g');

function platzhalterFuer(t: Tresor, art: string, wert: string): string {
  const k = `${art}|${wert}`;
  let p = t.schluessel[k];
  if (!p) {
    const n = Math.max(t.zaehler[art] ?? 0, t.start ?? 0) + 1;
    t.zaehler[art] = n;
    p = `[${art}_${n}]`;
    t.schluessel[k] = p;
    t.werte[p] = wert;
  }
  return p;
}

export interface Ergebnis { text: string; anzahl: number }

/** Ersetzt die Funde im Text durch Platzhalter und reichert den Tresor an. */
export function pseudonymisiere(text: string, funde: Hit[], t: Tresor): Ergebnis {
  const sortiert = [...funde].sort((a, b) => a.start - b.start);
  const nachnamenImText = new Set(sortiert.filter((h) => h.art === 'NACHNAME').map((h) => h.value));
  // Platzhalter in Lesereihenfolge vergeben, Ersetzen danach von hinten
  const ersatz = sortiert.map((h) => {
    let art: string = h.art, wert = h.value, rest = '';
    if (art === 'VORNAME' && /^\p{Lu}$/u.test(wert)) art = 'INITIALE';
    if (art === 'NACHNAME') {
      const m = /^(.{3,}?)(s|’s|'s)$/u.exec(wert);
      if (m && (t.schluessel[`NACHNAME|${m[1]}`] || nachnamenImText.has(m[1]!))) { wert = m[1]!; rest = m[2]!; }
    }
    return { h, p: platzhalterFuer(t, art, wert) + rest };
  });
  let out = text;
  for (const { h, p } of ersatz.reverse()) out = out.slice(0, h.start) + p + out.slice(h.end);
  return { text: out, anzahl: funde.length };
}

/** Ersetzt (tolerant geschriebene) Platzhalter durch Klarwerte. Unbekannte Nummern bleiben stehen. */
export function rehydriere(text: string, t: Tresor): Ergebnis {
  let anzahl = 0;
  const out = text.replace(PLATZHALTER_TOLERANT, (alles, art: string, n: string) => {
    const w = t.werte[`[${art.toUpperCase()}_${n}]`];
    if (w === undefined) return alles;
    anzahl++;
    return w;
  });
  return { text: out, anzahl };
}

/** Fundstellen tolerant geschriebener Platzhalter, die auflösbar sind (für den Rücktausch im DOM). */
export function fundstellen(text: string, t: Tresor): { start: number; end: number; wert: string }[] {
  const out: { start: number; end: number; wert: string }[] = [];
  for (const m of text.matchAll(PLATZHALTER_TOLERANT)) {
    const w = t.werte[`[${m[1]!.toUpperCase()}_${m[2]}]`];
    if (w !== undefined) out.push({ start: m.index!, end: m.index! + m[0].length, wert: w });
  }
  return out;
}

/** Strenge Platzhalter im Text, für die der Tresor keinen Wert hat (→ Warnbanner). */
export function unaufloesbar(text: string, t: Tresor): string[] {
  return [...new Set([...text.matchAll(PLATZHALTER_STRENG)].map((m) => m[0]).filter((p) => t.werte[p] === undefined))];
}

/** Zwei Tresore zusammenführen (Chat-Umzug: vorläufige ID → endgültige). `ziel` wird verändert. */
export function verschmelze(ziel: Tresor, quelle: Tresor): Tresor {
  for (const [k, p] of Object.entries(quelle.schluessel)) {
    if (ziel.schluessel[k]) continue;
    if (ziel.werte[p] === undefined) {
      ziel.schluessel[k] = p;
      ziel.werte[p] = quelle.werte[p]!;
      const m = /^\[(\w+)_(\d+)\]$/.exec(p)!;
      ziel.zaehler[m[1]!] = Math.max(ziel.zaehler[m[1]!] ?? 0, Number(m[2]));
    }
  }
  return ziel;
}
