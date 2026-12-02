/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Unterstützte KI-Chats. Einzige Stelle mit seitenspezifischem Wissen: Adressmuster (→ Manifest, Host-Rechte)
 * und wie die Chat-ID in der URL steht (→ Zuordnungen je Chat). Alles andere hängt an Browser-Ereignissen und
 * funktioniert seitenunabhängig.
 */
export interface Seite { name: string; muster: string[]; chatId: RegExp }

declare const __E2E__: boolean;

export const SEITEN: Seite[] = [
  { name: 'ChatGPT', muster: ['https://chatgpt.com/*', 'https://chat.openai.com/*'], chatId: /\/c\/([^/?#]+)/ },
  { name: 'Claude', muster: ['https://claude.ai/*'], chatId: /\/chat\/([^/?#]+)/ },
  { name: 'Gemini', muster: ['https://gemini.google.com/*'], chatId: /\/app\/([^/?#]+)/ },
  { name: 'Microsoft Copilot', muster: ['https://copilot.microsoft.com/*'], chatId: /\/chats\/([^/?#]+)/ },
  { name: 'Microsoft 365 Copilot', muster: ['https://m365.cloud.microsoft/*', 'https://copilot.cloud.microsoft/*'], chatId: /[?&](?:conversationId|chatId|threadId)=([^&#]+)|\/chats?\/([^/?#]+)/ },
  { name: 'Mistral Le Chat', muster: ['https://chat.mistral.ai/*'], chatId: /\/chat\/([^/?#]+)/ },
  { name: 'Langdock', muster: ['https://app.langdock.com/*'], chatId: /\/chats?\/([^/?#]+)/ },
  ...(typeof __E2E__ !== 'undefined' && __E2E__ ? [{ name: 'Prüfstand', muster: ['http://localhost:8765/*'], chatId: /\/c\/([^/?#]+)/ }] : []),
];

export const ALLE_MUSTER: string[] = SEITEN.flatMap((s) => s.muster);

const alsRegex = (muster: string) => new RegExp(`^${muster.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
export function seiteFuer(url: string): Seite | undefined {
  return SEITEN.find((s) => s.muster.some((m) => alsRegex(m).test(url)));
}
/** Chat-ID aus der aktuellen Adresse (null = neuer Chat ohne ID). */
export function chatIdAus(url: string): string | null {
  const s = seiteFuer(url);
  const u = new URL(url);
  const m = s?.chatId.exec(u.pathname + u.search);
  return m ? (m[1] ?? m[2] ?? null) : null;
}
