/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 */

/** Prüfungen für Format-Detektoren: Prüfsummen und Plausibilität, keine Wortlisten. */

const digitsOnly = (s: string): string => s.replace(/\D/g, '');

/**
 * IBAN nach ISO 13616: Länge 15–34, Mod-97-Prüfsumme = 1.
 * Das deutsche Format (DE + 20 Ziffern) gilt auch mit falscher Prüfsumme als IBAN:
 * Eine vertippte echte IBAN ist genauso personenbezogen wie eine korrekte.
 */
export function isIban(raw: string): boolean {
  const iban = raw.replace(/\s+/g, '').toUpperCase();
  if (iban.length < 15 || iban.length > 34) return false;
  if (/^DE\d{20}$/.test(iban)) return true;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const ch of rearranged) {
    const n = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of n) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}

/** Kartennummer: 13–19 Ziffern, Präfix eines großen Kartennetzes (Visa, Mastercard, Amex, Discover), Luhn-Prüfsumme. */
export function isKreditkarte(raw: string): boolean {
  const d = digitsOnly(raw);
  if (d.length < 13 || d.length > 19) return false;
  const p2 = Number(d.slice(0, 2));
  const p4 = Number(d.slice(0, 4));
  const netz = d[0] === '4'
    || (p2 >= 51 && p2 <= 55) || (p4 >= 2221 && p4 <= 2720)
    || p2 === 34 || p2 === 37
    || p4 === 6011 || p2 === 65;
  if (!netz) return false;
  let sum = 0;
  for (let i = d.length - 1, alt = false; i >= 0; i--, alt = !alt) {
    let n = Number(d[i]);
    if (alt) n = n > 4 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return sum % 10 === 0;
}

/**
 * IPv6 nach RFC 4291 (Textform ohne eingebettetes IPv4): 8 Gruppen à 1–4 Hex-Ziffern,
 * oder weniger mit genau einem `::`. Mindestens zwei belegte Gruppen, damit ein
 * alleinstehendes `::` oder `1::` nicht als Adresse zählt.
 */
export function isIpv6(raw: string): boolean {
  const parts = raw.split('::');
  if (parts.length > 2) return false;
  const groups = (s: string): string[] => (s === '' ? [] : s.split(':'));
  const left = groups(parts[0] ?? '');
  const right = parts.length === 2 ? groups(parts[1] ?? '') : [];
  const all = [...left, ...right];
  if (!all.every((g) => /^[0-9A-Fa-f]{1,4}$/.test(g))) return false;
  if (all.length < 2) return false;
  return parts.length === 2 ? all.length <= 7 : all.length === 8;
}

/** Kalenderdatum gültig (für ISO-Form JJJJ-MM-TT). */
export function isKalenderdatum(jahr: number, monat: number, tag: number): boolean {
  if (monat < 1 || monat > 12 || tag < 1) return false;
  return tag <= new Date(Date.UTC(jahr, monat, 0)).getUTCDate();
}

/**
 * Datums-Plausibilität: Tag 1–31 und Monat 1–12. Bei `a/b/c` reicht eine plausible Deutung
 * (TT/MM oder MM/TT). Ausgeschriebene Monate sind über das Muster selbst plausibel.
 */
export function isDatum(v: string): boolean {
  let m = /^(\d{1,2})\.\s?(\d{1,2})\.\s?\d{2,4}$/.exec(v);
  if (m) return inRange(m[1], 1, 31) && inRange(m[2], 1, 12);
  m = /^(\d{1,2})\/(\d{1,2})\/\d{2,4}$/.exec(v);
  if (m) {
    return (inRange(m[1], 1, 31) && inRange(m[2], 1, 12)) || (inRange(m[1], 1, 12) && inRange(m[2], 1, 31));
  }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (m) return isKalenderdatum(Number(m[1]), Number(m[2]), Number(m[3]));
  return true;
}

const inRange = (s: string | undefined, lo: number, hi: number): boolean => {
  const n = Number(s);
  return n >= lo && n <= hi;
};

/** ISO-3166-1 alpha-2 (für den Ländercode einer BIC an Position 5–6). Das ist eine Norm, keine Heuristik. */
const ISO_3166 = new Set(('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG ' +
  'GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ ' +
  'LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR ' +
  'NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ ' +
  'TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW').split(' '));

export const isLaendercode = (cc: string): boolean => ISO_3166.has(cc);

/**
 * Steuerliche Identifikationsnummer (§ 139b AO): 11 Ziffern, erste ≠ 0.
 * Unter den ersten zehn Ziffern kommt genau eine zwei- oder dreimal vor (dreimal nicht direkt hintereinander),
 * alle übrigen höchstens einmal. Die elfte Ziffer ist die Prüfziffer nach ISO 7064 MOD 11,10.
 */
export function isSteuerId(raw: string): boolean {
  const d = digitsOnly(raw);
  if (!/^[1-9]\d{10}$/.test(d)) return false;
  const erste10 = d.slice(0, 10);
  const anzahl = new Map<string, number>();
  for (const c of erste10) anzahl.set(c, (anzahl.get(c) ?? 0) + 1);
  const mehrfach = [...anzahl].filter(([, n]) => n > 1);
  if (mehrfach.length !== 1 || mehrfach[0]![1] > 3) return false;
  if (mehrfach[0]![1] === 3 && erste10.includes(mehrfach[0]![0].repeat(3))) return false;
  let produkt = 10;
  for (const c of erste10) {
    let summe = (Number(c) + produkt) % 10;
    if (summe === 0) summe = 10;
    produkt = (summe * 2) % 11;
  }
  const pruef = (11 - produkt) % 10;
  return pruef === Number(d[10]);
}

/**
 * Sozialversicherungs-/Rentenversicherungsnummer: 2 Ziffern Bereich, 6 Ziffern Geburtsdatum (TTMMJJ),
 * Anfangsbuchstabe des Geburtsnamens, 2 Ziffern Seriennummer, Prüfziffer. Prüfung nach DRV: Buchstabe → zweistellige
 * Position im Alphabet, Gewichte 2-1-2-5-7-1-2-1-2-1-2-1, Quersummen der Produkte, Summe mod 10.
 */
export function isSvnr(raw: string): boolean {
  const v = raw.replace(/\s+/g, '').toUpperCase();
  const m = /^(\d{2})(\d{2})(\d{2})(\d{2})([A-Z])(\d{2})(\d)$/.exec(v);
  if (!m) return false;
  const tag = Number(m[2]), monat = Number(m[3]);
  if (tag < 1 || tag > 31 || monat < 1 || monat > 12) return false;
  const ziffernfolge = `${m[1]}${m[2]}${m[3]}${m[4]}${String(m[5]!.charCodeAt(0) - 64).padStart(2, '0')}${m[6]}`;
  const gewichte = [2, 1, 2, 5, 7, 1, 2, 1, 2, 1, 2, 1];
  let summe = 0;
  for (let i = 0; i < 12; i++) { const p = Number(ziffernfolge[i]) * gewichte[i]!; summe += Math.floor(p / 10) + (p % 10); }
  return summe % 10 === Number(m[7]);
}

/** Ziffern zählen (Telefon: 7–15 Ziffern nach E.164-Obergrenze). */
export const ziffern = (s: string): number => digitsOnly(s).length;
