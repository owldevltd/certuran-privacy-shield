/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Dokument → Markdown. Läuft nur in Erweiterungsseiten (Offscreen-Dokument, Dokument-Werkstatt) —
 * nie in der ChatGPT-Seite. Unterstützt: TXT/MD/CSV/JSON/LOG, EML (inkl. Anhänge), PDF mit Textebene, DOCX.
 */
import mammoth from 'mammoth/mammoth.browser.js';
import * as pdfjs from 'pdfjs-dist';
import PostalMime from 'postal-mime';

pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdf.worker.min.mjs');

export interface Extrakt {
  /** Inhalt als Markdown (ohne Originaldateiname — der kann selbst personenbezogen sein) */
  markdown: string;
  format: 'text' | 'eml' | 'pdf' | 'docx';
  /** PDF ohne (ausreichende) Textebene, z. B. Scan → nicht prüfbar */
  ohneText?: boolean;
}

import { pruefbar, TEXT_ENDUNGEN } from '../gemeinsam/formate.js';
export { pruefbar as unterstuetzt };
const endung = (name: string) => (name.split('.').pop() ?? '').toLowerCase();

function dekodiere(buf: ArrayBuffer): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

export async function extrahiere(name: string, mime: string, buf: ArrayBuffer, tiefe = 0): Promise<Extrakt | null> {
  const e = endung(name);
  if (e === 'eml' || mime === 'message/rfc822') return { markdown: await eml(buf, tiefe), format: 'eml' };
  if (e === 'pdf' || mime === 'application/pdf') return pdf(buf);
  if (e === 'docx' || mime.includes('wordprocessingml')) return { markdown: htmlZuMarkdown((await mammoth.convertToHtml({ arrayBuffer: buf })).value), format: 'docx' };
  if (TEXT_ENDUNGEN.includes(e) || mime.startsWith('text/')) return { markdown: dekodiere(buf), format: 'text' };
  return null;
}

// ------------------------------------------------------------------ E-Mail
/** ISO-Datum der Mail deutsch ausgeben (TT.MM.JJJJ hh:mm) — so greift auch die Datums-Erkennung. */
function datumDe(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const z = (n: number) => String(n).padStart(2, '0');
  return `${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}`;
}
async function eml(buf: ArrayBuffer, tiefe: number): Promise<string> {
  const m = await PostalMime.parse(buf);
  const adr = (a?: { name?: string; address?: string } | { name?: string; address?: string }[]) =>
    (Array.isArray(a) ? a : a ? [a] : []).map((x) => (x.name ? `${x.name} <${x.address ?? ''}>` : x.address ?? '')).join(', ');
  const kopf = [
    ['Von', adr(m.from)], ['An', adr(m.to)], ['Cc', adr(m.cc)], ['Betreff', m.subject ?? ''], ['Datum', datumDe(m.date)],
  ].filter(([, v]) => v).map(([k, v]) => `- **${k}:** ${v}`).join('\n');
  const text = m.text?.trim() || (m.html ? htmlZuMarkdown(m.html) : '');
  const teile = [kopf, '', text];
  for (const a of m.attachments ?? []) {
    const aname = a.filename ?? 'Anhang';
    const inhalt = typeof a.content === 'string' ? new TextEncoder().encode(a.content).buffer : a.content;
    const x = tiefe < 2 && pruefbar(aname, a.mimeType) ? await extrahiere(aname, a.mimeType, inhalt as ArrayBuffer, tiefe + 1).catch(() => null) : null;
    teile.push('', `## Anhang (${a.mimeType})`, '', x && !x.ohneText ? x.markdown : '_(Anhang nicht ausgewertet)_');
  }
  return teile.join('\n').trim();
}

// ------------------------------------------------------------------ PDF
async function pdf(buf: ArrayBuffer): Promise<Extrakt> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: false }).promise;
  const seiten: string[] = [];
  let zeichen = 0;
  for (let i = 1; i <= doc.numPages; i++) {
    const s = await doc.getPage(i);
    const tc = await s.getTextContent();
    // Zeilen über die y-Position rekonstruieren; Lücken in x als Leerzeichen
    const zeilen: { y: number; teile: { x: number; t: string }[] }[] = [];
    for (const it of tc.items) {
      if (!('str' in it) || !it.str) continue;
      const y = Math.round(it.transform[5] as number), x = it.transform[4] as number;
      let z = zeilen.find((l) => Math.abs(l.y - y) <= 2);
      if (!z) { z = { y, teile: [] }; zeilen.push(z); }
      z.teile.push({ x, t: it.str });
      zeichen += it.str.replace(/\s/g, '').length;
    }
    zeilen.sort((a, b) => b.y - a.y);
    const text = zeilen.map((z) => z.teile.sort((a, b) => a.x - b.x).map((p) => p.t).join(' ').replace(/\s{2,}/g, ' ').trim());
    // Absätze: große vertikale Lücken → Leerzeile
    const mitAbsaetzen: string[] = [];
    zeilen.forEach((z, j) => { if (j > 0 && zeilen[j - 1]!.y - z.y > 22) mitAbsaetzen.push(''); mitAbsaetzen.push(text[j]!); });
    seiten.push(mitAbsaetzen.join('\n'));
  }
  const ohneText = zeichen < 20 * doc.numPages;
  return { markdown: seiten.map((s, i) => (doc.numPages > 1 ? `## Seite ${i + 1}\n\n${s}` : s)).join('\n\n'), format: 'pdf', ohneText };
}

// ------------------------------------------------------------------ HTML → Markdown (für DOCX und HTML-Mails)
export function htmlZuMarkdown(html: string): string {
  const d = new DOMParser().parseFromString(html, 'text/html');
  const inline = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? '').replace(/\s+/g, ' ');
    if (!(n instanceof Element)) return '';
    const innen = [...n.childNodes].map(inline).join('');
    switch (n.tagName) {
      case 'STRONG': case 'B': return innen.trim() ? `**${innen.trim()}**` : '';
      case 'EM': case 'I': return innen.trim() ? `_${innen.trim()}_` : '';
      case 'BR': return '\n';
      case 'A': { const h = n.getAttribute('href'); return h && h !== innen && !h.startsWith('#') ? `${innen} (${h})` : innen; }
      default: return innen;
    }
  };
  const block = (n: Element): string[] => {
    const tag = n.tagName;
    if (/^H[1-6]$/.test(tag)) return [`${'#'.repeat(Number(tag[1]))} ${inline(n).trim()}`, ''];
    if (tag === 'P' || tag === 'DIV' && ![...n.children].some((c) => /^(P|DIV|TABLE|UL|OL|H\d)$/.test(c.tagName))) { const t = inline(n).trim(); return t ? [t, ''] : []; }
    if (tag === 'UL' || tag === 'OL') return [...[...n.children].filter((c) => c.tagName === 'LI').map((li, i) => `${tag === 'OL' ? `${i + 1}.` : '-'} ${inline(li).trim()}`), ''];
    if (tag === 'TABLE') {
      const zeilen = [...n.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => inline(c).trim().replace(/\|/g, '\\|')));
      if (!zeilen.length) return [];
      const breite = Math.max(...zeilen.map((z) => z.length));
      const z = zeilen.map((r) => `| ${[...r, ...Array(breite - r.length).fill('')].join(' | ')} |`);
      return [z[0]!, `|${' --- |'.repeat(breite)}`, ...z.slice(1), ''];
    }
    if (['SCRIPT', 'STYLE', 'HEAD'].includes(tag)) return [];
    return [...n.children].flatMap(block).concat(n.children.length ? [] : [inline(n).trim()].filter(Boolean));
  };
  return [...d.body.children].flatMap(block).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
