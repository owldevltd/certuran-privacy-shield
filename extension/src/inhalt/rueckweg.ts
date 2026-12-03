/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Rückweg: Platzhalter in der Anzeige des Chats durch Klarwerte ersetzen, beim Kopieren ebenso; Warnbanner.
 * Ersetzt wird blockweise IN PLACE (dom-ersetzen.ts) — auch wenn die Seite einen Platzhalter auf mehrere Knoten verteilt.
 * Hervorhebung über die CSS Custom Highlight API (verändert den DOM nicht).
 * Hinweis: Die Klarwerte stehen damit im DOM der Seite. Sie werden nicht gesendet, Seitenskripte könnten sie lesen.
 * Editoren in Antworten (ChatGPTs E-Mail-Karte) bleiben unberührt, dort zeigt schreibblock.ts ein Lesefenster.
 */
import { anzahlText, t } from '../gemeinsam/i18n.js';
import { rehydriere, unaufloesbar } from '@certuran/privacy-shield-core';
import { blockVon, ersetzeImBlock, kandidat } from './dom-ersetzen.js';
import { editorenIn, editorVon, imLesefenster, Schreibbloecke } from './schreibblock.js';
import type { Einstellungen } from '../gemeinsam/einstellungen.js';
import type { TresorVerwaltung } from './tresor.js';
import type { Oberflaeche } from './ui.js';

const HIGHLIGHT = 'cps-klarwert';

export class Rueckweg {
  private readonly bereiche = new Map<Text, Range[]>();
  private hervorhebung: Highlight | null = null;
  private bannerGeplant = 0;
  private readonly karten: Schreibbloecke;

  constructor(private readonly tv: TresorVerwaltung, private readonly ui: Oberflaeche, private readonly einst: () => Einstellungen) {
    this.karten = new Schreibbloecke(() => this.tv.tresor, () => this.einst().klarnamenAnzeigen, () => this.hervorhebung,
      () => this.ui.hinweis(t('karteHinweis'), [], 12000));
  }

  start(): void {
    const st = document.createElement('style');
    st.textContent = `::highlight(${HIGHLIGHT}) { background-color: rgba(26, 79, 138, .14); text-decoration: underline dotted rgba(26, 79, 138, .8); }`;
    (document.head ?? document.documentElement).append(st);
    if ('highlights' in CSS && typeof Highlight !== 'undefined') { this.hervorhebung = new Highlight(); CSS.highlights.set(HIGHLIGHT, this.hervorhebung); }
    // Läuft als Microtask vor dem nächsten Zeichnen → kein Aufblitzen der Platzhalter, auch beim Zeichen-für-Zeichen-Streaming
    new MutationObserver((muts) => {
      if (this.einst().klarnamenAnzeigen) {
        const bloecke = new Set<Element>();
        const merke = (n: Node) => { const b = blockVon(n); if (b) bloecke.add(b); };
        for (const m of muts) {
          if (imLesefenster(m.target)) continue;
          // Änderung in einem Antwort-Editor: dessen Lesefenster nachziehen
          const ed = editorVon(m.target);
          if (ed) this.karten.planen(ed);
          if (m.type === 'characterData') { if (kandidat(m.target as Text)) merke(m.target); }
          else for (const n of m.addedNodes) {
            if (n.nodeType === Node.TEXT_NODE) { if (kandidat(n as Text)) merke(n); }
            else if (n.nodeType === Node.ELEMENT_NODE && n !== this.ui.host && (n as Element).textContent?.trim()) {
              for (const e of editorenIn(n as Element)) this.karten.planen(e);
              // eingefügter Teilbaum: sein Block und alle Blöcke darin
              merke(n);
              (n as Element).querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, td, th, pre, blockquote, dd, dt, figcaption').forEach((x) => bloecke.add(x));
            }
          }
        }
        for (const b of bloecke) if (b.isConnected) this.block(b);
      }
      this.bannerPlanen();
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    addEventListener('copy', (e) => this.beimKopieren(e), true);
    // ChatGPTs Kopieren-Button schreibt über navigator.clipboard im Seitenkontext; unser Seiten-Haken meldet den Text.
    // detail ist ein JSON-String: Objekte aus dem Seitenkontext sind in der isolierten Welt nicht lesbar.
    addEventListener('cps:kopiert', (e) => { try { void this.nachKopieren(JSON.parse(String((e as CustomEvent).detail))); } catch { /* fremdes Ereignis */ } });
    this.karten.start();
    this.alles();
  }

  /** Ganze Seite neu durchgehen (nach Tresor- oder Chatwechsel, Knopf „Platzhalter ersetzen“). Liefert die Anzahl. */
  alles(erzwingen = false): number {
    let n = 0;
    if ((erzwingen || this.einst().klarnamenAnzeigen) && document.body) {
      for (const t of this.bereiche.keys()) if (!t.isConnected) this.setzeBereiche(t, []);
      const bloecke = new Set<Element>();
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { if (!kandidat(w.currentNode as Text) || this.ausgeschlossen(w.currentNode)) continue; const b = blockVon(w.currentNode); if (b) bloecke.add(b); }
      for (const b of bloecke) n += this.block(b);
    }
    // ohne Klarnamen-Anzeige und ohne Knopfdruck räumt das die Lesefenster weg
    n += this.karten.alle(erzwingen);
    this.bannerPlanen();
    return n;
  }

  private ausgeschlossen = (n: Node): boolean => {
    const p = n.parentElement;
    return !p || p.closest('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"], textarea, input, script, style, noscript') !== null || this.ui.host.contains(p) || imLesefenster(p);
  };

  private block(b: Element): number {
    if (b === this.ui.host || this.ui.host.contains(b)) return 0;
    // Nur die unmittelbar zum Block gehörenden Knoten neu hervorheben: vorher alte Bereiche der Knoten entfernen
    const ersetzt = ersetzeImBlock(b, this.tv.tresor, this.ausgeschlossen);
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    const jeKnoten = new Map<Text, Range[]>();
    while (w.nextNode()) if (this.bereiche.has(w.currentNode as Text)) jeKnoten.set(w.currentNode as Text, []);
    for (const e of ersetzt) {
      const r = new Range(); r.setStart(e.knoten, e.start); r.setEnd(e.knoten, e.start + e.laenge);
      (jeKnoten.get(e.knoten) ?? jeKnoten.set(e.knoten, []).get(e.knoten)!).push(r);
    }
    for (const [t, rs] of jeKnoten) this.setzeBereiche(t, rs);
    return ersetzt.filter((e) => e.neu).length;
  }

  private setzeBereiche(t: Text, rs: Range[]): void {
    for (const r of this.bereiche.get(t) ?? []) this.hervorhebung?.delete(r);
    if (rs.length) { this.bereiche.set(t, rs); for (const r of rs) this.hervorhebung?.add(r); } else this.bereiche.delete(t);
  }

  private beimKopieren(e: ClipboardEvent): void {
    const sel = String(getSelection() ?? '');
    if (!sel || !e.clipboardData) return;
    const r = rehydriere(sel, this.tv.tresor);
    if (!r.anzahl) return;
    e.clipboardData.setData('text/plain', r.text);
    e.preventDefault();
  }

  private async nachKopieren(d: { text: string; html?: string }): Promise<void> {
    const r = rehydriere(d.text, this.tv.tresor);
    if (!r.anzahl) return;
    try {
      const teile: Record<string, Blob> = { 'text/plain': new Blob([r.text], { type: 'text/plain' }) };
      if (d.html) teile['text/html'] = new Blob([rehydriere(d.html, this.tv.tresor).text], { type: 'text/html' });
      await navigator.clipboard.write([new ClipboardItem(teile)]);
    } catch {
      try { await navigator.clipboard.writeText(r.text); } catch { this.ui.hinweis(t('kopierenFehler')); }
    }
  }

  private bannerPlanen(): void {
    clearTimeout(this.bannerGeplant);
    this.bannerGeplant = setTimeout(() => {
      // seitenunabhängig: sichtbarer Text der Seite (Klarwerte sind dort schon eingesetzt, übrig bleiben nur unbekannte Platzhalter)
      const text = document.body?.innerText ?? '';
      const fehlt = unaufloesbar(text, this.tv.tresor);
      if (this.tv.gesperrt) { this.ui.banner(`${this.tv.chat}:sperre`, t('bannerGesperrt')); return; }
      this.ui.banner(this.tv.chat, fehlt.length
        ? anzahlText(fehlt.length, 'bannerFehltEins', 'bannerFehltViele')
        : null);
    }, 600) as unknown as number;
  }
}
