/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Schreibblöcke in Antworten (ChatGPTs E-Mail-Karte, Stand 12/2026): Die Antwort steht dort in einem Editor (ProseMirror,
 * contenteditable). Klarwerte dürfen NICHT in diesen Editor: ChatGPT liest Änderungen zurück, kann den Entwurf speichern oder
 * über „E-Mail verbinden“ versenden, dann gingen die Klarwerte an den Anbieter. Darum liegt ein Lesefenster über dem Editor:
 * eine Kopie mit Klarwerten, außerhalb des Editors und außerhalb dessen, was ChatGPT beim Kopieren ausliest. Wer in die Karte
 * klickt, bearbeitet den Editor mit den Platzhaltern, die ChatGPT kennt; das Lesefenster verschwindet so lange.
 * Kopieren liefert Klarwerte über rueckweg.ts (Strg+C) und seite.ts (Kopieren-Knopf).
 */
import { rehydriere, type Tresor } from '@certuran/privacy-shield-core';
import { ersetzeImBlock } from './dom-ersetzen.js';

const KARTE = '[data-testid="chatgpt-writing-block"], [data-oai-writing-block-surface]';
const EDITOR = KARTE.split(', ').map((k) => `${k} [contenteditable="true"]`).join(', ');
const TAG = 'cps-lesefenster';
// Knöpfe der Karte, die keinen Hinweis brauchen: Kopieren liefert schon Klarwerte
const KOPIEREN = /kopier|copy|copi/i;

const element = (n: Node | null): Element | null => (n?.nodeType === Node.ELEMENT_NODE ? n as Element : n?.parentElement ?? null);
export const editorVon = (n: Node | null): HTMLElement | null => element(n)?.closest<HTMLElement>(EDITOR) ?? null;
export const imLesefenster = (n: Node | null): boolean => !!element(n)?.closest(TAG);
export const editorenIn = (e: Element): HTMLElement[] => [...e.querySelectorAll<HTMLElement>(EDITOR)];

interface Fenster { el: HTMLElement; text: string; bereiche: Range[]; erzwungen: boolean }

export class Schreibbloecke {
  private readonly fenster = new Map<HTMLElement, Fenster>();
  private readonly geplant = new Set<HTMLElement>();
  private rahmen = 0;
  private readonly groesse = new ResizeObserver((es) => { for (const e of es) this.planen(e.target as HTMLElement); });

  constructor(
    private readonly tresor: () => Tresor,
    private readonly an: () => boolean,
    private readonly hervorhebung: () => Highlight | null,
    private readonly hinweis: () => void,
  ) {}

  start(): void {
    // Fokus wechselt: Lesefenster aus (bearbeiten) bzw. wieder an (lesen)
    for (const typ of ['focusin', 'focusout']) document.addEventListener(typ, (e) => { const ed = editorVon(e.target as Node); if (ed) this.planen(ed); }, true);
    // „In App öffnen“, „E-Mail verbinden“ usw. nehmen den Editortext mit, also die Platzhalter
    document.addEventListener('click', (e) => {
      const knopf = element(e.target as Node)?.closest('button, [role="button"], [role="menuitem"], a');
      const karte = knopf?.closest(KARTE);
      if (!knopf || !karte || KOPIEREN.test(`${knopf.getAttribute('aria-label') ?? ''} ${knopf.textContent ?? ''}`)) return;
      if (editorenIn(karte).some((ed) => rehydriere(ed.innerText, this.tresor()).anzahl > 0)) this.hinweis();
    }, true);
  }

  planen(ed: HTMLElement): void {
    this.geplant.add(ed);
    if (!this.rahmen) this.rahmen = requestAnimationFrame(() => {
      this.rahmen = 0;
      const liste = [...this.geplant]; this.geplant.clear();
      for (const e of liste) this.zeichne(e);
    });
  }

  /** Alle Karten der Seite neu (Tresor- oder Chatwechsel, Knopf „Platzhalter ersetzen“). Liefert neu angezeigte Klarwerte. */
  alle(erzwingen = false): number {
    for (const ed of this.fenster.keys()) if (!ed.isConnected) this.weg(ed);
    let n = 0;
    for (const ed of editorenIn(document.body)) n += this.zeichne(ed, erzwingen, true);
    return n;
  }

  private zeichne(ed: HTMLElement, erzwingen = false, neu = false): number {
    const alt = this.fenster.get(ed);
    const erzwungen = erzwingen || !!alt?.erzwungen;
    const zeigen = ed.isConnected && (this.an() || erzwungen) && !ed.contains(document.activeElement)
      && rehydriere(ed.innerText, this.tresor()).anzahl > 0;
    if (!zeigen) { this.weg(ed); return 0; }
    // Vorlage = der Block, den ChatGPT als Kopiertext markiert; das Fenster sitzt daneben, nicht darin
    const quelle = ed.closest<HTMLElement>('[data-markdown-copy-content]') ?? ed.parentElement ?? ed;
    const wirt = quelle.parentElement;
    if (!wirt) return 0;
    let f = alt;
    if (!f || !f.el.isConnected || f.el.parentElement !== wirt) {
      this.weg(ed);
      const el = document.createElement(TAG);
      el.setAttribute('aria-hidden', 'true');
      el.inert = true;
      f = { el, text: '', bereiche: [], erzwungen };
      wirt.append(el);
      this.fenster.set(ed, f);
      this.groesse.observe(ed);
    }
    f.erzwungen = erzwungen;
    this.lage(f.el, quelle);
    // Inhalt nur neu, wenn sich der Editor oder die Zuordnungen geändert haben
    const roh = ed.innerHTML;
    if (!neu && f.el.dataset.roh === roh) return 0;
    const kopie = quelle.cloneNode(true) as HTMLElement;
    kopie.removeAttribute('data-markdown-copy-content');
    for (const x of [kopie, ...kopie.querySelectorAll<HTMLElement>('*')]) {
      for (const a of ['contenteditable', 'role', 'tabindex', 'id', 'spellcheck', 'aria-label', 'aria-multiline']) x.removeAttribute(a);
    }
    Object.assign(kopie.style, { margin: '0', boxSizing: 'border-box', width: `${quelle.getBoundingClientRect().width}px` });
    const ersetzt = ersetzeImBlock(kopie, this.tresor(), () => false);
    for (const r of f.bereiche) this.hervorhebung()?.delete(r);
    f.el.replaceChildren(kopie);
    f.el.dataset.roh = roh;
    f.bereiche = ersetzt.map((e) => { const r = new Range(); r.setStart(e.knoten, e.start); r.setEnd(e.knoten, e.start + e.laenge); this.hervorhebung()?.add(r); return r; });
    const text = kopie.textContent ?? '';
    const n = text === f.text ? 0 : ersetzt.length;
    f.text = text;
    return n;
  }

  /** Fenster deckungsgleich über die Vorlage legen, mit deckendem Hintergrund */
  private lage(el: HTMLElement, quelle: HTMLElement): void {
    const op = (el.offsetParent as HTMLElement | null) ?? document.body;
    const a = quelle.getBoundingClientRect(), b = op.getBoundingClientRect();
    let grund = 'rgb(255, 255, 255)';
    for (let e: Element | null = quelle; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) { grund = c; break; }
    }
    Object.assign(el.style, {
      position: 'absolute', zIndex: '1', pointerEvents: 'none', overflow: 'hidden', display: 'block', margin: '0', background: grund,
      left: `${a.left - b.left - op.clientLeft + op.scrollLeft}px`, top: `${a.top - b.top - op.clientTop + op.scrollTop}px`,
      width: `${a.width}px`, height: `${a.height}px`,
    });
  }

  private weg(ed: HTMLElement): void {
    const f = this.fenster.get(ed);
    if (!f) return;
    for (const r of f.bereiche) this.hervorhebung()?.delete(r);
    f.el.remove();
    this.fenster.delete(ed);
    this.groesse.unobserve(ed);
  }
}
