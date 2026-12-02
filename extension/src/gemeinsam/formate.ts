/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Welche Dateien kann das Plugin prüfen? (ohne die Extraktions-Bibliotheken zu laden)
 */
export const TEXT_ENDUNGEN = ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log', 'xml', 'yaml', 'yml', 'ini'];
export const MAX_BYTES = 20 * 1024 * 1024;
const endung = (name: string) => (name.split('.').pop() ?? '').toLowerCase();

export function pruefbar(name: string, mime: string): boolean {
  const e = endung(name);
  return TEXT_ENDUNGEN.includes(e) || mime.startsWith('text/') || e === 'eml' || mime === 'message/rfc822'
    || e === 'pdf' || mime === 'application/pdf' || e === 'docx' || mime.includes('wordprocessingml');
}
