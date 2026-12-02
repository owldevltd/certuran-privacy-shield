/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Oberfläche auf der Seite (Shadow DOM): Hinweis-Leiste, Nachfrage-Dialog, Warnbanner.
 * Farben/Schrift nach dem Certuran-Design (Akzent #1A4F8A, Space Grotesk), hell/dunkel nach ChatGPT-Theme.
 */
import { sende } from './laufzeit.js';
import { t } from '../gemeinsam/i18n.js';
import type { AnHintergrund } from '../gemeinsam/nachrichten.js';

declare const __E2E__: boolean;

const STIL = `
:host { all: initial; }
[hidden] { display: none !important; }
.ebene { position: fixed; z-index: 2147483646; font: 14px/1.45 "CPS Space Grotesk", "Space Grotesk", system-ui, sans-serif; color: var(--text); }
.hell  { --flaeche: #ffffff; --flaeche2: #f6f7f9; --text: #111820; --leise: #66707c; --linie: #dce0e6; --akzent: #1A4F8A; --akzent-text: #ffffff; --warn: #a06a10; --warn-flaeche: #fff7e8; }
.dunkel{ --flaeche: #1a2027; --flaeche2: #20272f; --text: #eef2f6; --leise: #96a0ab; --linie: #2b333c; --akzent: #5b93d6; --akzent-text: #0d1217; --warn: #e0a64a; --warn-flaeche: #2a2214; }
.marke { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: var(--akzent); }
.marke svg { width: 16px; height: 16px; }
button { font: inherit; border-radius: 8px; padding: 6px 12px; cursor: pointer; border: 1px solid var(--linie); background: var(--flaeche2); color: var(--text); }
button.haupt { background: var(--akzent); border-color: var(--akzent); color: var(--akzent-text); font-weight: 600; }
button.text { border: 0; background: transparent; color: var(--akzent); padding: 4px 6px; font-weight: 600; }
button:focus-visible { outline: 2px solid var(--akzent); outline-offset: 2px; }
.hinweis { left: 50%; bottom: 96px; transform: translateX(-50%); width: max-content; display: flex; align-items: center; gap: 10px; padding: 8px 10px 8px 14px;
  background: var(--flaeche); border: 1px solid var(--linie); border-radius: 12px; box-shadow: 0 8px 28px rgba(0,0,0,.18); max-width: min(640px, calc(100vw - 32px)); }
.hinweis .txt { color: var(--text); }
.schleier { inset: 0; background: rgba(0,0,0,.35); display: grid; place-items: center; }
.dialog { background: var(--flaeche); border: 1px solid var(--linie); border-radius: 14px; box-shadow: 0 16px 48px rgba(0,0,0,.3); padding: 18px 20px; width: min(440px, calc(100vw - 32px)); }
.dialog h2 { font-size: 16px; margin: 8px 0 6px; }
.dialog p { margin: 0 0 14px; color: var(--leise); }
.dialog .knoepfe { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
.banner { top: 64px; left: 50%; transform: translateX(-50%); width: max-content; display: flex; gap: 10px; align-items: center; padding: 10px 12px 10px 14px;
  background: var(--warn-flaeche); color: var(--text); border: 1px solid var(--warn); border-radius: 12px; max-width: min(720px, calc(100vw - 32px)); box-shadow: 0 8px 28px rgba(0,0,0,.15); }
.banner b { color: var(--warn); }
.abzeichen { right: 16px; bottom: 16px; display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 8px; border-radius: 999px;
  background: var(--flaeche); border: 1px solid var(--linie); color: var(--leise); font-size: 12px; cursor: pointer; box-shadow: 0 2px 10px rgba(0,0,0,.08); }
.abzeichen svg { width: 14px; height: 14px; color: var(--akzent); }
.abzeichen.gemerkt { color: var(--text); border-color: var(--akzent); }
.abzeichen.gesperrt { color: var(--warn); border-color: var(--warn); }
`;
const LOGO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5 4 5.5v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10v-6z"/><polyline points="7 12.5 9.5 12.5 11 9 13 16 14.5 12.5 17 12.5"/></svg>';

export class Oberflaeche {
  private root!: ShadowRoot;
  private hinweisEl!: HTMLElement;
  private bannerEl!: HTMLElement;
  private hinweisTimer = 0;
  private bannerWeg = new Set<string>();
  private abzeichenEl!: HTMLButtonElement;

  /** Unser Host-Element (für Ausschlüsse beim Einfügen/Rückweg). */
  host!: HTMLElement;

  start(): void {
    this.host = document.createElement('cps-privacy-shield');
    this.root = this.host.attachShadow({ mode: __E2E__ ? 'open' : 'closed' }); // offen nur im Test-Build (Prüfstand liest die Oberfläche)
    this.root.innerHTML = `<style>${STIL}</style>
      <div class="ebene hinweis" role="status" aria-live="polite" hidden></div>
      <div class="ebene banner" role="alert" hidden></div>
      <button class="ebene abzeichen" type="button" hidden></button>`;
    this.hinweisEl = this.root.querySelector('.hinweis')!;
    this.bannerEl = this.root.querySelector('.banner')!;
    this.abzeichenEl = this.root.querySelector('.abzeichen')!;
    document.documentElement.append(this.host);
    this.thema();
    new MutationObserver(() => this.thema()).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.thema());
    void this.schriften();
  }

  private thema(): void {
    const html = document.documentElement;
    const dunkel = html.classList.contains('dark') || (!html.classList.contains('light') && matchMedia('(prefers-color-scheme: dark)').matches);
    for (const el of this.root.querySelectorAll<HTMLElement>('.ebene')) { el.classList.toggle('dunkel', dunkel); el.classList.toggle('hell', !dunkel); }
  }

  /** Schriften kommen aus dem Service Worker (keine für Webseiten freigegebenen Dateien nötig). */
  private async schriften(): Promise<void> {
    try {
      const s = await sende<Record<string, string>>({ typ: 'schriften' } satisfies AnHintergrund);
      const bin = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
      const faces = [new FontFace('CPS Space Grotesk', bin(s['SpaceGrotesk-400-latin']!), { weight: '400' }), new FontFace('CPS Space Grotesk', bin(s['SpaceGrotesk-600-latin']!), { weight: '600' })];
      for (const f of faces) { await f.load(); document.fonts.add(f); }
    } catch { /* Systemschrift genügt */ }
  }

  hinweis(text: string, aktionen: [string, () => void][] = [], dauer = 8000): void {
    const el = this.hinweisEl;
    el.replaceChildren();
    const marke = document.createElement('span'); marke.className = 'marke'; marke.innerHTML = LOGO;
    const txt = document.createElement('span'); txt.className = 'txt'; txt.textContent = text;
    el.append(marke, txt);
    for (const [label, fn] of aktionen) {
      const b = document.createElement('button'); b.className = 'text'; b.textContent = label;
      b.onclick = () => { el.hidden = true; fn(); };
      el.append(b);
    }
    el.hidden = false;
    clearTimeout(this.hinweisTimer);
    this.hinweisTimer = setTimeout(() => { el.hidden = true; }, dauer) as unknown as number;
  }

  /** Nachfrage; liefert true bei „Trotzdem senden“. */
  frage(titel: string, text: string, ja: string, nein = t('abbrechen')): Promise<boolean> {
    return new Promise((fertig) => {
      const schleier = document.createElement('div');
      schleier.className = `ebene schleier ${this.hinweisEl.classList.contains('dunkel') ? 'dunkel' : 'hell'}`;
      schleier.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="t"><span class="marke">${LOGO} Privacy Shield</span>
        <h2 id="t"></h2><p></p><div class="knoepfe"><button class="nein"></button><button class="haupt ja"></button></div></div>`;
      schleier.querySelector('h2')!.textContent = titel;
      schleier.querySelector('p')!.textContent = text;
      const bJa = schleier.querySelector<HTMLButtonElement>('.ja')!, bNein = schleier.querySelector<HTMLButtonElement>('.nein')!;
      bJa.textContent = ja; bNein.textContent = nein;
      const ende = (w: boolean) => { schleier.remove(); fertig(w); };
      bJa.onclick = () => ende(true);
      bNein.onclick = () => ende(false);
      schleier.addEventListener('keydown', (e) => { if (e.key === 'Escape') ende(false); });
      this.root.append(schleier);
      bNein.focus();
    });
  }

  /** Warnbanner (je Chat einmal wegklickbar). */
  banner(chat: string, text: string | null): void {
    if (!text || this.bannerWeg.has(chat)) { this.bannerEl.hidden = true; return; }
    this.bannerEl.replaceChildren();
    const marke = document.createElement('span'); marke.className = 'marke'; marke.innerHTML = LOGO;
    const s = document.createElement('span'); const fett = document.createElement('b'); fett.textContent = `${t('zuordnungFehlt')} `; s.append(fett, text);
    const b = document.createElement('button'); b.className = 'text'; b.textContent = t('ausblenden');
    b.onclick = () => { this.bannerWeg.add(chat); this.bannerEl.hidden = true; };
    this.bannerEl.append(marke, s, b);
    this.bannerEl.hidden = false;
  }

  /** Abzeichen unten rechts: Modus des Chats; Klick schaltet um. */
  abzeichen(sichtbar: boolean, modus: 'fluechtig' | 'gemerkt', gesperrt: boolean, klick: () => void): void {
    const el = this.abzeichenEl;
    el.hidden = !sichtbar;
    if (!sichtbar) return;
    const text = gesperrt ? t('abzeichenGesperrt') : modus === 'gemerkt' ? t('abzeichenGemerkt') : t('abzeichenFluechtig');
    el.className = `ebene abzeichen ${gesperrt ? 'gesperrt' : modus} ${this.hinweisEl.classList.contains('dunkel') ? 'dunkel' : 'hell'}`;
    el.innerHTML = LOGO;
    el.append(text);
    el.title = gesperrt ? t('abzeichenTitelGesperrt') : modus === 'gemerkt' ? t('abzeichenTitelGemerkt') : t('abzeichenTitelFluechtig');
    el.onclick = klick;
  }
}
