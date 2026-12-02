/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 */

/**
 * Arten personenbezogener Daten. Der Name ist zugleich der Platzhalter-Präfix (`[EMAIL_1]`).
 * Format-Arten erkennen Regeln (src/format), Sprach-Arten die Spracherkennung.
 */
export type FormatArt =
  | 'IBAN' | 'KREDITKARTE' | 'EMAIL' | 'IP' | 'KVNR' | 'AUSWEIS' | 'ZUGANG'
  | 'USTID' | 'STEUERNR' | 'DATUM' | 'KFZ' | 'BIC' | 'TEL' | 'SVNR' | 'REGISTER' | 'AKTENZEICHEN';

/** ZUGANG gibt es in beiden: passwortförmige Werte erkennen Regeln, PIN/TAN/Benutzername die Spracherkennung. */
export type SprachArt = 'VORNAME' | 'NACHNAME' | 'FIRMA' | 'STRASSE' | 'ORT' | 'ZUGANG';

export type Art = FormatArt | SprachArt;

/** Fund im Text. Offsets sind JavaScript-String-Indizes (UTF-16), `end` exklusiv. */
export interface Hit {
  art: Art;
  start: number;
  end: number;
  value: string;
}
