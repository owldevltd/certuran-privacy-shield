/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Content-Script (isolierte Welt): Tresor, Einfügen/Ablegen, Rückweg, Oberfläche.
 */
import { anzahlText, t } from '../gemeinsam/i18n.js';
import { ladeEinstellungen, STANDARD, type Einstellungen } from '../gemeinsam/einstellungen.js';
import { pseudonymisiere } from '@certuran/privacy-shield-core';
import type { AnHintergrund, AnInhalt, StatusAntwort } from '../gemeinsam/nachrichten.js';
import { Einfuegen } from './einfuegen.js';
import { sende } from './laufzeit.js';
import { Rueckweg } from './rueckweg.js';
import { TresorVerwaltung } from './tresor.js';
import { Oberflaeche } from './ui.js';

let einst: Einstellungen = STANDARD;
const tv = new TresorVerwaltung();
const ui = new Oberflaeche();
const einfuegen = new Einfuegen(tv, ui, () => einst);
const rueckweg = new Rueckweg(tv, ui, () => einst);

// Einfügen-Haken sofort (document_start), damit wir vor ChatGPT an der Reihe sind
einfuegen.start();

chrome.runtime.onMessage.addListener((m: AnInhalt, _s, antworte) => {
  if (m.typ === 'markierung') void einfuegen.markierungPseudonymisieren();
  else if (m.typ === 'platzhalterErsetzen') {
    const n = rueckweg.alles(true);
    ui.hinweis(n === 0 ? t(tv.anzahl ? 'ersetztKeine' : 'ersetztOhneZuordnungen') : anzahlText(n, 'ersetztEins', 'ersetztViele'));
    antworte(n);
  }
  else if (m.typ === 'status') antworte({ chat: tv.chat, zuordnungen: tv.anzahl, vorlaeufig: tv.vorlaeufig, modus: tv.modus, gesperrt: tv.gesperrt } satisfies StatusAntwort);
  else if (m.typ === 'tresorNeuLaden') void tv.neuLaden().catch(() => {});
  else if (m.typ === 'dokumentEinfuegen') void einfuegen.dokumentEinfuegen(m.markdown, m.funde);
  else if (m.typ === 'pseudonymisiere') { const r = pseudonymisiere(m.text, m.funde, tv.tresor); tv.geaendert(); antworte(r.text); }
  else if (m.typ === 'tresorLeeren') void tv.leeren().then(() => { ui.hinweis(t('zuordnungenGeloescht')); antworte(true); });
  else if (m.typ === 'einstellungenGeaendert') void ladeEinstellungen().then((e) => { einst = e; void tv.neuLaden(); }).catch(() => {});
  return m.typ === 'status' || m.typ === 'platzhalterErsetzen' || m.typ === 'tresorLeeren' || m.typ === 'pseudonymisiere';
});

async function start(): Promise<void> {
  einst = await ladeEinstellungen();
  await tv.start();
  ui.start();
  rueckweg.start();
  tv.beiAenderung = () => {
    rueckweg.alles();
    ui.abzeichen(einst.merken || tv.modus === 'gemerkt', tv.modus, tv.gesperrt, () => {
      if (tv.gesperrt) { ui.hinweis(t('erstPin')); return; }
      void tv.setzeModus(tv.modus === 'gemerkt' ? 'fluechtig' : 'gemerkt').then(() => ui.hinweis(tv.modus === 'gemerkt' ? t('jetztGemerkt') : t('jetztFluechtig')));
    });
  };
  tv.beiAenderung();
  // Diesen Chat als „zuletzt genutzt“ melden — Quelle für „Platzhalter ersetzen“ auf anderen Seiten (z. B. Gmail)
  const aktiv = () => { if (tv.anzahl && document.visibilityState === 'visible') void sende({ typ: 'chatAktiv', chat: tv.chat } satisfies AnHintergrund).catch(() => {}); };
  addEventListener('focus', aktiv);
  document.addEventListener('visibilitychange', aktiv);
  aktiv();
}
if (document.body) void start(); else addEventListener('DOMContentLoaded', () => void start(), { once: true });
