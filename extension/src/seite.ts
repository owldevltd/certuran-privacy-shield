/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Seitenkontext (MAIN world) — bewusst winzig und OHNE Zugriff auf Zuordnungen:
 * meldet, was ChatGPTs Kopieren-Button in die Zwischenablage schreibt (nur Platzhalter-Text),
 * damit das Content-Script danach die Klarwert-Fassung schreiben kann.
 * Zwei Wege: navigator.clipboard (bis 11/2026) und execCommand('copy') mit eigenem copy-Ereignis (ChatGPT 12/2026).
 */
(() => {
  const cb = navigator.clipboard;
  if (!cb || (window as unknown as { __cpsSeite?: boolean }).__cpsSeite) return;
  (window as unknown as { __cpsSeite?: boolean }).__cpsSeite = true;
  const melde = (text: string, html?: string) => dispatchEvent(new CustomEvent('cps:kopiert', { detail: JSON.stringify({ text, html }) }));
  const writeText = cb.writeText.bind(cb);
  cb.writeText = async (t: string) => { await writeText(t); melde(String(t)); };
  const write = cb.write?.bind(cb);
  if (write) {
    cb.write = async (items: ClipboardItem[]) => {
      await write(items);
      for (const it of items) {
        const text = it.types.includes('text/plain') ? await (await it.getType('text/plain')).text() : '';
        const html = it.types.includes('text/html') ? await (await it.getType('text/html')).text() : undefined;
        if (text || html) melde(text, html);
      }
    };
  }
  // execCommand('copy'): die Seite setzt den Text in ihrem copy-Ereignis und stoppt es danach; ein später Hörer sieht nichts.
  // Darum ganz vorn (Fenster, Capture, document_start) mithören, was gesetzt wird, und nach dem Ereignis melden.
  addEventListener('copy', (e) => {
    const dt = e.clipboardData;
    if (!dt) return;
    const gesetzt: Record<string, string> = {};
    const setData = dt.setData.bind(dt);
    dt.setData = (typ: string, wert: string) => { gesetzt[typ.toLowerCase()] = String(wert); setData(typ, wert); };
    setTimeout(() => {
      const text = gesetzt['text/plain'] ?? gesetzt['text'] ?? '', html = gesetzt['text/html'];
      if (text || html) melde(text, html);
    });
  }, true);
})();
