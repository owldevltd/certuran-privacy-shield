/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Einfügen, Ablegen und „Markierung pseudonymisieren“ im Eingabefeld.
 * Regeln (Spike M0 gegen ChatGPT):
 * - Ersatz-Ereignisse immer an den Editor richten.
 * - Selbst erzeugte Ereignisse/Dateien markieren — ChatGPT leitet Einfügungen außerhalb des Editors weiter.
 * - Nach einem abgefangenen Drop jedem dragenter-Ziel ein dragleave senden, sonst bleibt das Drop-Overlay stehen.
 * - Genau ein Übergabeweg (paste), keine Ersatzkette.
 */
import { anzahlText, t } from '../gemeinsam/i18n.js';
import { pseudonymisiere, type Hit } from '@certuran/privacy-shield-core';
import { MAX_BYTES, pruefbar } from '../gemeinsam/formate.js';
const FORMAT_NAME: Record<string, string> = { text: t('formatText'), eml: t('formatEml'), pdf: t('formatPdf'), docx: t('formatDocx') };
import { b64, type AnHintergrund, type DokumentAntwort, type FindeAntwort, type ProtokollMeldung } from '../gemeinsam/nachrichten.js';
import type { Einstellungen } from '../gemeinsam/einstellungen.js';
import type { TresorVerwaltung } from './tresor.js';
import { lebt, sende } from './laufzeit.js';
import type { Oberflaeche } from './ui.js';

export class Einfuegen {
  private readonly eigeneEreignisse = new WeakSet<Event>();
  private readonly eigeneDateien = new WeakSet<File>();
  private readonly eigeneSignaturen = new Set<string>();
  private readonly dragZiele = new Set<EventTarget>();

  constructor(private readonly tv: TresorVerwaltung, private readonly ui: Oberflaeche, private readonly einst: () => Einstellungen) {}

  start(): void {
    addEventListener('paste', (e) => this.beimEinfuegen(e), true);
    addEventListener('dragenter', (e) => { if (!this.eigeneEreignisse.has(e)) this.dragZiele.add(e.target!); }, true);
    addEventListener('drop', (e) => this.beimAblegen(e), true);
  }

  // ------------------------------------------------------------------ Hilfen
  private editorVon(n: EventTarget | null): HTMLElement | null {
    const el = n instanceof Element ? n : n instanceof Node ? n.parentElement : null;
    const host = this.ui.host as HTMLElement | undefined; // existiert erst nach DOMContentLoaded
    if (!el || (host && (el === host || host.contains(el)))) return null;
    return el.closest<HTMLElement>('[contenteditable="true"], textarea');
  }
  /** Editor für Ablegen/Markierung: fokussiertes Eingabefeld, sonst das sichtbare Chat-Eingabefeld. */
  private editor(): HTMLElement | null {
    const sichtbar = (e: Element) => e.getClientRects().length > 0;
    return this.editorVon(document.activeElement)
      ?? [...document.querySelectorAll<HTMLElement>('#prompt-textarea, [contenteditable="true"][role="textbox"], [contenteditable="true"]')].find(sichtbar)
      ?? null;
  }
  private markiere(f: File): File { this.eigeneDateien.add(f); this.eigeneSignaturen.add(`${f.name}|${f.size}|${f.lastModified}`); return f; }
  private istEigene(f: File): boolean { return this.eigeneDateien.has(f) || this.eigeneSignaturen.has(`${f.name}|${f.size}|${f.lastModified}`); }

  /** Text bzw. Dateien als paste-Ereignis an den Editor geben (ersetzt eine vorhandene Markierung). */
  private uebergeben(ziel: HTMLElement, daten: { text?: string; dateien?: File[] }): void {
    if (ziel instanceof HTMLTextAreaElement && daten.text !== undefined && !daten.dateien?.length) {
      // Echte Textfelder ignorieren synthetische paste-Ereignisse → direkt einsetzen
      ziel.focus();
      ziel.setRangeText(daten.text, ziel.selectionStart, ziel.selectionEnd, 'end');
      ziel.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: daten.text }));
      return;
    }
    const dt = new DataTransfer();
    if (daten.text !== undefined) dt.setData('text/plain', daten.text);
    for (const f of daten.dateien ?? []) dt.items.add(this.markiere(f));
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true, composed: true });
    this.eigeneEreignisse.add(ev);
    ziel.focus();
    ziel.dispatchEvent(ev);
  }

  private async finde(text: string): Promise<Hit[]> {
    const r = await sende<FindeAntwort>({ typ: 'finde', text } satisfies AnHintergrund);
    return r.funde;
  }

  /** Text pseudonymisieren und einfügen; Hinweis mit Rückgängig/Original. */
  /** Protokoll ohne Inhalte: nur Aktion, Format und Anzahl je Art. */
  private protokolliere(aktion: ProtokollMeldung['aktion'], funde: Hit[], format?: string): void {
    if (!funde.length) return;
    const arten: Record<string, number> = {};
    for (const h of funde) { const a = h.art === 'VORNAME' && /^\p{Lu}$/u.test(h.value) ? 'INITIALE' : h.art; arten[a] = (arten[a] ?? 0) + 1; }
    void sende({ typ: 'protokoll', eintrag: { aktion, arten, format } } satisfies AnHintergrund).catch(() => {});
  }

  private async textEinfuegen(ziel: HTMLElement, text: string, bereich?: Range): Promise<void> {
    let funde: Hit[];
    // Sicher schließen: ohne Erkennung wird nichts ungeprüft eingefügt
    try { funde = await this.finde(text); } catch { this.ohneVerbindung(); return; }
    if (bereich) {
      // Die Markierung kann während der (asynchronen) Erkennung verloren gehen → wiederherstellen, Editor einen Takt geben
      ziel.focus();
      getSelection()?.removeAllRanges(); getSelection()?.addRange(bereich);
      await new Promise((r) => setTimeout(r, 30));
    }
    if (!funde.length) { this.uebergeben(ziel, { text }); return; }
    const r = pseudonymisiere(text, funde, this.tv.tresor);
    this.tv.geaendert();
    this.uebergeben(ziel, { text: r.text });
    this.protokolliere(bereich ? 'markierung' : 'einfuegen', funde);
    this.ui.hinweis(anzahlText(r.anzahl, 'stellenEine', 'stellenViele'), [
      [t('rueckgaengig'), () => this.rueckgaengig(ziel)],
      [t('originalEinfuegen'), () => { this.rueckgaengig(ziel); this.uebergeben(ziel, { text }); }],
    ]);
  }

  private rueckgaengig(ziel: HTMLElement): void {
    ziel.focus();
    // ProseMirror/ChatGPT reagieren auf Strg/Cmd+Z; execCommand als Rückfall für Textfelder.
    const mac = /Mac/.test(navigator.platform);
    const ok = ziel.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: !mac, metaKey: mac, bubbles: true, cancelable: true }));
    if (ok) document.execCommand('undo');
  }

  /** Erweiterung wurde aktualisiert oder neu geladen: dieser Tab ist ohne Schutz, bis er neu geladen wird. */
  private ohneVerbindung(): void {
    this.ui.hinweis(t('ohneVerbindung'), [], 15000);
  }

  // ------------------------------------------------------------------ Einfügen
  private beimEinfuegen(e: ClipboardEvent): void {
    if (this.eigeneEreignisse.has(e) || !this.einst().aktiv || !e.clipboardData) return;
    // Ziel ist das Eingabefeld, in das tatsächlich eingefügt wird (Startseite und Chat haben teils verschiedene Editoren)
    const ziel = this.editorVon(e.composedPath()[0] ?? e.target);
    if (!ziel) return;
    if (!lebt()) { e.preventDefault(); e.stopImmediatePropagation(); this.ohneVerbindung(); return; } // sicher schließen
    const dateien = [...e.clipboardData.files];
    if (dateien.length) {
      if (dateien.every((f) => this.istEigene(f))) return; // von ChatGPT weitergeleitete eigene Übergabe
      e.preventDefault(); e.stopImmediatePropagation();
      void this.dateienBehandeln(ziel, dateien);
      return;
    }
    const text = e.clipboardData.getData('text/plain');
    if (!text.trim()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    void this.textEinfuegen(ziel, text);
  }

  // ------------------------------------------------------------------ Ablegen
  private beimAblegen(e: DragEvent): void {
    if (this.eigeneEreignisse.has(e) || !this.einst().aktiv || !e.dataTransfer || (this.ui.host as HTMLElement | undefined)?.contains(e.target as Node)) return;
    const dateien = [...e.dataTransfer.files];
    const text = e.dataTransfer.getData('text/plain');
    if (!dateien.length && !text) return;
    if (dateien.length && dateien.every((f) => this.istEigene(f))) return;
    const ziel = this.editor();
    if (!ziel) return;
    e.preventDefault(); e.stopImmediatePropagation();
    this.dropOverlaySchliessen(dateien);
    if (!lebt()) { this.ohneVerbindung(); return; } // sicher schließen
    if (dateien.length) void this.dateienBehandeln(ziel, dateien); else void this.textEinfuegen(ziel, text);
  }

  private dropOverlaySchliessen(dateien: File[]): void {
    for (const z of [...this.dragZiele, document.body]) {
      const dt = new DataTransfer();
      dateien.forEach((f) => dt.items.add(f));
      const ev = new DragEvent('dragleave', { dataTransfer: dt, bubbles: true, cancelable: true, composed: true, relatedTarget: null });
      this.eigeneEreignisse.add(ev);
      if (!(z instanceof Node) || z.isConnected) z.dispatchEvent(ev);
    }
    const ende = new DragEvent('dragend', { bubbles: true, composed: true });
    this.eigeneEreignisse.add(ende);
    document.dispatchEvent(ende);
    this.dragZiele.clear();
  }

  // ------------------------------------------------------------------ Dateien
  /** Dokument-Markdown pseudonymisieren → neue Datei `dokument_n.md` (Originalname kann selbst personenbezogen sein). */
  dokumentDatei(markdown: string, funde: Hit[], aktion: 'dokument' | 'werkstatt' = 'dokument', format?: string): { datei: File; anzahl: number } {
    const r = pseudonymisiere(markdown, funde, this.tv.tresor);
    this.protokolliere(aktion, funde, format);
    const n = (this.tv.tresor.zaehler.DOKUMENT ?? 0) + 1;
    this.tv.tresor.zaehler.DOKUMENT = n;
    this.tv.geaendert();
    return { datei: new File([r.text], `dokument_${n}.md`, { type: 'text/markdown', lastModified: Date.now() }), anzahl: r.anzahl };
  }

  async dokumentEinfuegen(markdown: string, funde: Hit[]): Promise<void> {
    const ziel = this.editor();
    if (!ziel) { this.ui.hinweis(t('keinEingabefeld')); return; }
    const { datei, anzahl } = this.dokumentDatei(markdown, funde, 'werkstatt');
    this.uebergeben(ziel, { dateien: [datei] });
    this.ui.hinweis(t('dokumentEingefuegt', datei.name, anzahlText(anzahl, 'stellenEine', 'stellenViele')));
  }

  private async dateienBehandeln(ziel: HTMLElement, dateien: File[]): Promise<void> {
    const raus: File[] = [], ungeprueft: File[] = [], berichte: string[] = [];
    for (const f of dateien) {
      if (f.type.startsWith('image/') || !pruefbar(f.name, f.type) || f.size > MAX_BYTES) { ungeprueft.push(f); continue; }
      this.ui.hinweis(t('dateiWirdGeprueft', f.name), [], 20000);
      let r: DokumentAntwort;
      try { r = await sende<DokumentAntwort>({ typ: 'dokument', name: f.name, mime: f.type, b64: b64(await f.arrayBuffer()) } satisfies AnHintergrund); } catch { this.ohneVerbindung(); return; }
      if (!r?.markdown || r.ohneText || r.fehler) { ungeprueft.push(f); continue; }
      const { datei, anzahl } = this.dokumentDatei(r.markdown, r.funde ?? [], 'dokument', r.format);
      raus.push(datei);
      berichte.push(t('dateiErgebnis', f.name, datei.name, FORMAT_NAME[r.format ?? ''] ?? r.format ?? '', t('dateiStellen', anzahl)));
    }
    if (ungeprueft.length) {
      const bilder = ungeprueft.every((f) => f.type.startsWith('image/'));
      const ok = !this.einst().dateienNachfragen || await this.ui.frage(
        bilder ? t('bildTitel') : t('dateiTitel'),
        bilder ? t('bildText') : t('dateiText', ungeprueft.map((f) => f.name).join(', ')),
        t('trotzdemSenden'), t('abbrechen'),
      );
      if (ok) raus.push(...ungeprueft);
    }
    if (!raus.length) { if (berichte.length) this.ui.hinweis(t('abgebrochen')); return; }
    this.uebergeben(ziel, { dateien: raus });
    if (berichte.length) this.ui.hinweis(berichte.join(' · '), [], 10000);
  }

  // ------------------------------------------------------------------ Markierung (Rechtsklick / Tastenkürzel)
  async markierungPseudonymisieren(): Promise<void> {
    const ziel = this.editor();
    if (!ziel) { this.ui.hinweis(t('keinEingabefeld')); return; }
    ziel.focus();
    if (ziel instanceof HTMLTextAreaElement) {
      if (ziel.selectionStart === ziel.selectionEnd) ziel.select();
      const text = ziel.value.slice(ziel.selectionStart, ziel.selectionEnd);
      if (text.trim()) await this.textEinfuegen(ziel, text);
      return;
    }
    let text = String(getSelection() ?? '');
    let bereich = getSelection()?.rangeCount ? getSelection()!.getRangeAt(0).cloneRange() : undefined;
    if (!text.trim() || !ziel.contains(getSelection()?.anchorNode ?? null)) {
      // Keine Markierung im Eingabefeld → ganzes Feld
      bereich = document.createRange(); bereich.selectNodeContents(ziel);
      getSelection()?.removeAllRanges(); getSelection()?.addRange(bereich);
      text = ziel.innerText;
    }
    if (!text.trim()) return;
    await this.textEinfuegen(ziel, text, bereich);
  }
}
