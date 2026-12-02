/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 */

import type { FormatArt } from '../types.js';
import { isDatum, isIban, isIpv6, isKreditkarte, isLaendercode, isSteuerId, isSvnr, ziffern } from './validators.js';

/**
 * Art eines Detektors. Detektoren urteilen ausschließlich über die FORM des Werts, nie über Wörter
 * in seiner Umgebung — alles Kontextabhängige (PIN, Benutzername, Namen, Orte) erkennt die Spracherkennung.
 * - `format`:    formal definiert, meist mit Prüfsumme.
 * - `heuristik`: Formmerkmale ohne feste Norm (passwortförmige Zeichenfolgen).
 */
export type DetektorTyp = 'format' | 'heuristik';

export interface Span { start: number; end: number }

export interface Detektor {
  art: FormatArt;
  typ: DetektorTyp;
  finde(text: string): Span[];
}

/** Alle Treffer eines Musters; `ok` prüft den Wert. */
function treffer(text: string, re: RegExp, ok?: (v: string, start: number) => boolean): Span[] {
  const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  const out: Span[] = [];
  for (const m of text.matchAll(rx)) {
    if (!ok || ok(m[0], m.index!)) out.push({ start: m.index!, end: m.index! + m[0].length });
  }
  return out;
}

const MONATE = 'Januar|Februar|M(?:ä|ae)rz|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember' +
  '|Jan\\.|Feb\\.|Mär\\.|Apr\\.|Aug\\.|Sep\\.|Sept\\.|Okt\\.|Nov\\.|Dez\\.';

/** Normkürzel vor einem Bindestrich sind keine Zulassungsbezirke („DIN-A 4“). */
const NORMEN = new Set(['DIN', 'ISO', 'EN']);

// ------------------------------------------------------------------ Format

// Gruppen nur aus Großbuchstaben/Ziffern, sonst frisst das Muster Folgewörter und die Prüfsumme verwirft den Treffer.
const IBAN_MUSTER = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{2,4}){3,8}\b/u;

const iban: Detektor = {
  art: 'IBAN', typ: 'format',
  finde: (t) => treffer(t, IBAN_MUSTER, isIban),
};

const kreditkarte: Detektor = {
  art: 'KREDITKARTE', typ: 'format',
  finde: (t) => treffer(t, /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/, isKreditkarte),
};

const email: Detektor = {
  art: 'EMAIL', typ: 'format',
  finde: (t) => treffer(t, /[A-Za-z0-9._%+-]+(?:@|\(at\)|\[at\])[A-Za-z0-9.-]+\.[A-Za-z]{2,}/u),
};

const ip: Detektor = {
  art: 'IP', typ: 'format',
  finde: (t) => [
    ...treffer(t, /(?<![\d.])(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?![\d.])/),
    // Kandidat großzügig, Urteil durch den Validator (lehnt Uhrzeiten und MAC-Adressen ab).
    ...treffer(t, /(?<![0-9A-Za-z:.])[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}(?![0-9A-Za-z:.])/, isIpv6),
  ],
};

const kvnr: Detektor = {
  art: 'KVNR', typ: 'format',
  finde: (t) => treffer(t, /(?<![A-Za-z0-9])[A-Z]\d{9}(?![A-Za-z0-9])/),
};

const ustid: Detektor = {
  art: 'USTID', typ: 'format',
  finde: (t) => treffer(t, new RegExp('(?<![A-Za-z0-9])(?:' + [
    'DE\\s?\\d{9}', 'ATU\\s?\\d{8}', 'CY\\s?\\d{8}[A-Z]', 'NL\\s?\\d{9}B\\d{2}', 'FR\\s?[A-Z0-9]{2}\\d{9}', 'IT\\s?\\d{11}',
    'ES\\s?[A-Z0-9]\\d{7}[A-Z0-9]', 'BE\\s?0\\d{9}', 'LU\\s?\\d{8}', 'PL\\s?\\d{10}', 'CZ\\s?\\d{8,10}', 'DK\\s?\\d{8}',
    'SE\\s?\\d{12}', 'FI\\s?\\d{8}', 'IE\\s?\\d{7}[A-Z]{1,2}', 'GB\\s?\\d{9}',
  ].join('|') + ')(?![A-Za-z0-9])')),
};

const steuernr: Detektor = {
  art: 'STEUERNR', typ: 'format',
  // Steuernummer in der Schreibweise mit Schrägstrichen (21/815/08150).
  finde: (t) => treffer(t, /(?<![\d/])\d{2,4}\/\d{3,4}\/\d{4,5}(?![\d/])/),
};

const steuerId: Detektor = {
  art: 'STEUERNR', typ: 'format',
  // Steuerliche Identifikationsnummer: 11 Ziffern (auch 2-3-3-3 gruppiert), Prüfziffer ISO 7064 MOD 11,10
  // und Ziffernverteilung — zufällige 11-stellige Nummern fallen fast immer durch.
  finde: (t) => treffer(t, /(?<![\d.,])[1-9]\d(?: ?\d{3}){3}(?![\d.,]\d|\d)/, isSteuerId),
};

const ausweis: Detektor = {
  art: 'AUSWEIS', typ: 'format',
  // Seriennummer deutscher Ausweis-, Pass- und Aufenthaltstitel-Dokumente: 9 Zeichen aus 0-9 und
  // CFGHJKLMNPRTVWXYZ (keine Vokale, kein B/D/Q/S), Großbuchstabe vorn, mindestens drei Ziffern.
  finde: (t) => treffer(t, /(?<![A-Za-z0-9])[CFGHJKLMNPRTVWXYZ][CFGHJKLMNPRTVWXYZ0-9]{8}(?![A-Za-z0-9])/, (v) => ziffern(v) >= 3),
};

const datum: Detektor = {
  art: 'DATUM', typ: 'format',
  finde: (t) => [
    ...treffer(t, /\b\d{1,2}\.\s?\d{1,2}\.\s?\d{2,4}\b/, isDatum),
    ...treffer(t, /\b\d{4}-\d{2}-\d{2}\b/, isDatum),
    ...treffer(t, /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/, isDatum),
    ...treffer(t, new RegExp(`\\b\\d{1,2}\\.?\\s(?:${MONATE})\\s\\d{2,4}\\b`, 'iu'), isDatum),
  ],
};

const kfz: Detektor = {
  art: 'KFZ', typ: 'format',
  // Amtliche Schreibweise mit Bindestrich; die Leerzeichen-Form kollidiert mit Versalien-Wörtern.
  finde: (t) => treffer(t, /(?<![A-Za-z0-9-])[A-ZÄÖÜ]{1,3}-[A-Z]{1,2}\s?\d{1,4}[EH]?(?![A-Za-z0-9-])/u,
    (v) => !NORMEN.has(v.split('-')[0]!.toUpperCase())),
};

const bic: Detektor = {
  art: 'BIC', typ: 'format',
  // 8 oder 11 Stellen, Ländercode an Position 5–6. Reine 8-Buchstaben-Folgen sind oft Versalien-Wörter
  // („DEUTSCHE“) → dann nur, wenn höchstens 80 Zeichen entfernt eine gültige IBAN steht (Strukturregel).
  finde: (t) => {
    const ibans = treffer(t, IBAN_MUSTER, isIban);
    return treffer(t, /(?<![A-Za-z0-9])[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?(?![A-Za-z0-9])/, (v, start) => {
      if (!isLaendercode(v.slice(4, 6))) return false;
      if (v.length === 11 || /\d/.test(v)) return true;
      return ibans.some((i) => Math.max(i.start - (start + v.length), start - i.end) <= 80);
    });
  },
};

const tel: Detektor = {
  art: 'TEL', typ: 'format',
  finde: (t) => treffer(t, /(?<![\d\p{L}])(?:\+49|0049|\(0\d{1,4}\)|0\d{1,4})[\s\-/]?\d(?:[\s\-/]?\d){4,12}(?![\d\p{L}])/u,
    (v) => ziffern(v) >= 7 && ziffern(v) <= 15),
};

const svnr: Detektor = {
  art: 'SVNR', typ: 'format',
  // Sozialversicherungsnummer, auch mit Leerzeichen gruppiert („15 070649 C 103“); Urteil per Prüfziffer.
  finde: (t) => treffer(t, /(?<![A-Za-z0-9])\d{2}\s?\d{6}\s?[A-Z]\s?\d{3}(?![A-Za-z0-9])/, isSvnr),
};

const register: Detektor = {
  art: 'REGISTER', typ: 'format',
  // Handels-, Genossenschafts-, Partnerschafts- und Vereinsregister: Registerart + Nummer (+ optionaler Zusatz, z. B. „HRB 12345 B“).
  // PR/VR/GnR/GsR nur mit Leerzeichen vor der Nummer („PR57“ ist eher ein Pull-Request als ein Partnerschaftsregister).
  finde: (t) => treffer(t, /(?<![A-Za-z0-9])(?:HR\s?[AB]\s?|(?:GnR|PR|VR|GsR)\s)\d{1,6}(?:\s[A-Z]{1,2})?(?![A-Za-z0-9])/),
};

const aktenzeichen: Detektor = {
  art: 'AKTENZEICHEN', typ: 'format',
  // Gerichtliche Aktenzeichen: Spruchkörper (Ziffer oder römisch) + Registerzeichen + laufende Nummer/Jahr
  // („2 O 123/24“, „1 BvR 2017/21“, „VI ZR 123/20“, „12 Sa 456/21“, „123 Js 4567/24“).
  finde: (t) => treffer(t, /(?<![\p{L}\d])(?:[IVX]{1,5}|\d{1,3})\s?[A-Z][A-Za-z]{0,3}(?:\s?\([A-Za-z]{1,4}\))?\s\d{1,6}\/\d{2}(?:\d{2})?(?![\d\/])/u,
    (v) => !/^\d{1,3}\s?(?:Mai|Jan|Feb|Mär|Apr|Jun|Jul|Aug|Sep|Okt|Nov|Dez)\b/.test(v)),
};

// ------------------------------------------------------------------ Heuristik

const SONDER = '!@#$%^&*_?+=~§';
const DATEIENDUNG = /\.(?:pdf|docx?|xlsx?|pptx?|zip|rar|7z|jpe?g|png|gif|svg|csv|txt|html?|php|js|json|xml)$/i;

/**
 * Passwortförmige Zeichenfolgen. Höcker (Großbuchstabe direkt nach Kleinbuchstabe oder Ziffer) bzw. Sonderzeichen
 * mitten im Wort kommen in Fließtext praktisch nur bei Geheimnissen vor:
 * - Form A: ≥ 8 Zeichen, ≥ 3 Zeichenklassen (ohne Schluss-Satzzeichen) und ein Binnen-Signal.
 * - Form B: CamelCase-Passphrase ≥ 14 Zeichen mit ≥ 3 Höckern (Marken wie „PayPal“ haben einen).
 * Versalien-Folgen („CODEMAP“, „GEBÄUDEREINIGUNG“) sind keine Höcker.
 * Bindestrich-Teile werden einzeln geprüft („ThinkPad-X1“), Dateinamen/URLs/E-Mails ausgenommen.
 */
function passwortfoermig(seg: string): boolean {
  const kern = seg.replace(new RegExp(`[${escapeKlasse(SONDER)}]+$`), '');
  const klassen = [/\p{Ll}/u, /\p{Lu}/u, /\d/, new RegExp(`[${escapeKlasse(SONDER)}]`)].filter((r) => r.test(kern)).length;
  const hoecker = (seg.match(/(?<=[\p{Ll}\d])\p{Lu}/gu) ?? []).length;
  const binnenSonder = new RegExp(`.[${escapeKlasse(SONDER)}](?=.)`, 'u').test(seg);
  const formA = klassen >= 3 && (hoecker >= 1 || binnenSonder);
  const formB = [...seg].length >= 14 && hoecker >= 3;
  return formA || formB;
}
const escapeKlasse = (s: string): string => s.replace(/[\\\]^-]/g, '\\$&');

const zugangHeuristik: Detektor = {
  art: 'ZUGANG', typ: 'heuristik',
  finde: (t) => {
    const out: Span[] = [];
    for (const m of t.matchAll(/\S{8,64}/gu)) {
      // Satzzeichen hinten und Markdown-Hervorhebung am Rand („**Von:**“, „_wichtig_“) gehören nicht zum Wort
      const vorn = /^[*_~`]*/.exec(m[0])![0].length;
      const wort = m[0].slice(vorn).replace(/[,.;:)("'*_~`]+$/, '');
      if (wort.length < 8 || wort.includes('@') || wort.includes('://') || DATEIENDUNG.test(wort)) continue;
      if (wort.split('-').some((seg) => seg.length >= 8 && passwortfoermig(seg))) {
        out.push({ start: m.index! + vorn, end: m.index! + vorn + wort.length });
      }
    }
    return out;
  },
};

/**
 * Reihenfolge = Verlässlichkeit: Frühere Detektoren belegen ihre Stellen zuerst,
 * damit z. B. das Telefonmuster keine Teile einer IBAN oder eines Datums frisst.
 */
export const DETEKTOREN: readonly Detektor[] = [
  iban, kreditkarte, email, ip, kvnr, svnr, ausweis, zugangHeuristik, ustid, register, aktenzeichen, steuernr, steuerId, datum, kfz, bic, tel,
];
