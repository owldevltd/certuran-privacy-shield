/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Platzhalter im DOM durch Klarwerte ersetzen — blockweise über Textknotengrenzen hinweg.
 * Chat-Seiten zerlegen Antworten beim Streamen in viele Knoten („[“, „NACHNAME“, „_1“, „]“ je eigener Span oder
 * Markdown-Knoten). Darum wird der Text eines Blocks zusammengesetzt, dort gesucht und das Ergebnis auf die
 * beteiligten Knoten zurückverteilt — IN PLACE, ohne Knoten zu teilen (Zerteilen zerstört React-Streaming, Spike M0).
 * Je geändertem Knoten merken wir uns Original und eigenen Wert: Setzt die Seite den Knoten neu, gilt ihr Text als
 * neues Original; sonst rechnen wir mit dem Original weiter (idempotent, auch wenn Nachbarknoten sich ändern).
 */
import { fundstellen, type Tresor } from '@certuran/privacy-shield-core';

const BLOCK = new Set(['P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TD', 'TH', 'PRE', 'BLOCKQUOTE', 'DIV', 'DD', 'DT', 'SECTION', 'ARTICLE', 'FIGCAPTION', 'BODY', 'TABLE', 'UL', 'OL', 'MAIN']);
const zustand = new WeakMap<Text, { orig: string; gesetzt: string }>();

/** `neu`: in diesem Durchgang eingesetzt (nicht schon vorher angezeigt) */
export interface Ersetzung { knoten: Text; start: number; laenge: number; neu: boolean }

/** Nächster Block-Vorfahr (Grenze der Zusammensetzung). */
export function blockVon(n: Node): Element | null {
  let e: Element | null = n.nodeType === Node.ELEMENT_NODE ? n as Element : n.parentElement;
  while (e && !BLOCK.has(e.tagName)) e = e.parentElement;
  return e;
}

/** Text des Knotens, wie ihn die Seite gesetzt hat (eigene Ersetzung herausgerechnet). */
function original(t: Text): string {
  const z = zustand.get(t);
  if (!z) return t.data;
  if (t.data === z.gesetzt) return z.orig;
  zustand.delete(t); // die Seite hat den Knoten neu gesetzt
  return t.data;
}

/**
 * Einen Block bearbeiten. `ausgeschlossen` filtert Textknoten (Eingabefelder, eigene Oberfläche …).
 * Gibt die eingesetzten Klarwerte zurück (für Hervorhebung und Zählung).
 */
export function ersetzeImBlock(block: Element, tresor: Tresor, ausgeschlossen: (t: Text) => boolean): Ersetzung[] {
  const knoten: Text[] = [];
  const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const t = w.currentNode as Text; if (!ausgeschlossen(t)) knoten.push(t); }
  if (!knoten.length) return [];
  const teile = knoten.map(original);
  const ganz = teile.join('');
  if (ganz.length < 5 || !/[A-Za-z]{3,}[_ ]\d/.test(ganz)) {
    // nichts (mehr) zu ersetzen — ggf. frühere Ersetzungen zurücknehmen (z. B. nach „Zuordnungen löschen“)
    knoten.forEach((t, i) => { if (t.data !== teile[i]) { t.data = teile[i]!; zustand.delete(t); } });
    return [];
  }
  const stellen = fundstellen(ganz, tresor);
  const ergebnis: Ersetzung[] = [];
  let a = 0;
  knoten.forEach((t, i) => {
    const b = a + teile[i]!.length;
    let out = '', pos = a;
    const vorher = t.data, von = ergebnis.length;
    for (const s of stellen) {
      if (s.end <= a || s.start >= b) continue;
      if (s.start >= pos) out += ganz.slice(pos, s.start);
      if (s.start >= a) { ergebnis.push({ knoten: t, start: out.length, laenge: s.wert.length, neu: false }); out += s.wert; }
      pos = Math.min(s.end, b);
    }
    if (pos < b) out += ganz.slice(pos, b);
    if (vorher !== out) { t.data = out; for (let k = von; k < ergebnis.length; k++) ergebnis[k]!.neu = true; }
    if (out !== teile[i]) zustand.set(t, { orig: teile[i]!, gesetzt: out }); else zustand.delete(t);
    a = b;
  });
  return ergebnis;
}

/** Lohnt sich ein Blick auf diesen Textknoten? (billige Vorprüfung im Mutation-Observer) */
export function kandidat(t: Text): boolean {
  return /\S/.test(t.data) || zustand.has(t); // jedes Bruchstück („_1“, „]“) kann einen Platzhalter vervollständigen
}

/** Werte in Eingabefeldern ersetzen (nur außerhalb der Chat-Seiten, z. B. Betreff in Gmail). */
export function ersetzeInFeld(f: HTMLInputElement | HTMLTextAreaElement, tresor: Tresor): number {
  const stellen = fundstellen(f.value, tresor);
  if (!stellen.length) return 0;
  let out = '', pos = 0;
  for (const s of stellen) { out += f.value.slice(pos, s.start) + s.wert; pos = s.end; }
  out += f.value.slice(pos);
  // nativer Setter, damit Frameworks die Änderung über das input-Ereignis übernehmen
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f), 'value')?.set;
  if (setter) setter.call(f, out); else f.value = out;
  f.dispatchEvent(new Event('input', { bubbles: true }));
  f.dispatchEvent(new Event('change', { bubbles: true }));
  return stellen.length;
}
