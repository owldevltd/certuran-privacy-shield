/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * „Platzhalter ersetzen“ auf beliebigen Seiten (z. B. Gmail-Entwurf nach „In Gmail öffnen“).
 * Wird nur auf Klick des Nutzers eingespielt (activeTab, keine dauerhaften Rechte auf fremden Seiten).
 * Anders als im Chat werden hier auch Eingabefelder und editierbare Bereiche ersetzt — dort sollen die Klarnamen hin.
 */
import { neuerTresor } from '@certuran/privacy-shield-core';
import { blockVon, ersetzeImBlock, ersetzeInFeld, kandidat } from './inhalt/dom-ersetzen.js';

interface Texte { eins: string; viele: string; keine: string; ohne: string; quelle: string }

function meldung(text: string, zusatz: string): void {
  const host = document.createElement('cps-privacy-shield-meldung');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    div{position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:360px;background:#fff;color:#1d2433;border:1px solid #d6dde8;
      border-left:4px solid #1A4F8A;border-radius:8px;padding:10px 14px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.15)}
    b{display:block;color:#1A4F8A;font-size:12px;letter-spacing:.02em;margin-bottom:2px} small{display:block;color:#5b6577;margin-top:4px}</style>
    <div role="status"><b>Certuran Privacy Shield</b><span></span><small></small></div>`;
  root.querySelector('span')!.textContent = text;
  root.querySelector('small')!.textContent = zusatz;
  document.documentElement.append(host);
  setTimeout(() => host.remove(), 5000);
}

function ersetzeSeite(werte: Record<string, string>, texte: Texte): number {
  if (!Object.keys(werte).length) { meldung(texte.ohne, ''); return 0; }
  const tresor = { ...neuerTresor(), werte };
  const bloecke = new Set<Element>();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const aus = (t: Node) => !t.parentElement || t.parentElement.closest('script, style, noscript, cps-privacy-shield-meldung') !== null;
  while (w.nextNode()) { if (!kandidat(w.currentNode as Text) || aus(w.currentNode)) continue; const b = blockVon(w.currentNode); if (b) bloecke.add(b); }
  let n = 0;
  const editierbar = new Set<HTMLElement>();
  for (const b of bloecke) {
    for (const e of ersetzeImBlock(b, tresor, aus)) {
      if (!e.neu) continue;
      n++;
      const ed = e.knoten.parentElement?.closest<HTMLElement>('[contenteditable]:not([contenteditable="false"])');
      if (ed) editierbar.add(ed);
    }
  }
  // Editoren (Gmail, Outlook) die Änderung mitteilen, damit Entwurf/Speichern sie übernehmen
  for (const ed of editierbar) ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
  for (const f of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input:not([type]), input[type=text], input[type=search], input[type=email]')) n += ersetzeInFeld(f, tresor);
  meldung(n === 0 ? texte.keine : n === 1 ? texte.eins : texte.viele.replace('$1', String(n)), n ? texte.quelle : '');
  return n;
}

(globalThis as unknown as { cpsErsetzen: typeof ersetzeSeite }).cpsErsetzen = ersetzeSeite;
