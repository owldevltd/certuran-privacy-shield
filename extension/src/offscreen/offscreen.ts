/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Offscreen-Dokument: wandelt Dokumente in Markdown um (pdf.js, mammoth, postal-mime laufen hier, nicht in der Webseite).
 */
import { extrahiere } from '../extraktion/extraktion.js';
import { unb64, type AnOffscreen, type DokumentAntwort } from '../gemeinsam/nachrichten.js';

chrome.runtime.onMessage.addListener((m: AnOffscreen, _s, antworte) => {
  if (m?.ziel !== 'offscreen' || m.typ !== 'extrahiere') return false;
  extrahiere(m.name, m.mime, unb64(m.b64))
    .then((x) => antworte((x ? { markdown: x.markdown, format: x.format, ohneText: x.ohneText } : { fehler: 'Format nicht unterstützt' }) satisfies DokumentAntwort))
    .catch((e) => antworte({ fehler: String(e?.message ?? e) } satisfies DokumentAntwort));
  return true;
});
