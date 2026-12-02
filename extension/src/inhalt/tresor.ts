/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Zuordnungen (Platzhalter → Klarwert) des aktuellen Chats. Ablage, Verschlüsselung und Modus („flüchtig“/„gemerkt“)
 * liegen im Service Worker; das Content-Script hält nur den Tresor des offenen Chats im Speicher.
 *
 * Chat-Schlüssel: Host + ID aus der URL (seiten.ts). Ein neuer Chat hat zunächst keine ID; dann gilt ein vorläufiger
 * Schlüssel je Tab. ChatGPT vergibt die ID zweistufig (`/c/local-…` → `/c/<id>`) — der vorläufige Tresor zieht mit.
 */
import { neuerTresor, verschmelze, type Tresor } from '@certuran/privacy-shield-core';
import type { AnHintergrund, Modus, TresorAntwort } from '../gemeinsam/nachrichten.js';
import { chatIdAus } from '../gemeinsam/seiten.js';

const VORLAEUFIG = `neu-${crypto.randomUUID()}`;
const chatAusUrl = (url: string): string => { const id = chatIdAus(url); return id ? `${location.host}:${id}` : VORLAEUFIG; };
const istVorlaeufig = (k: string) => k.startsWith('neu-') || /:local-/.test(decodeURIComponent(k));
import { lebt, sende } from './laufzeit.js';

export class TresorVerwaltung {
  chat = chatAusUrl(location.href);
  tresor: Tresor = neuerTresor();
  modus: Modus = 'fluechtig';
  gesperrt = false;
  private speichernGeplant = 0;
  /** wird aufgerufen, wenn sich Chat, Inhalt, Modus oder Sperre ändern */
  beiAenderung: () => void = () => {};

  async start(): Promise<void> {
    await this.neuLaden();
    const takt = setInterval(() => { if (!lebt()) { clearInterval(takt); return; } void this.pruefeUrl().catch(() => {}); }, 400); // Single-Page-App: URL-Wechsel ohne Neuladen
    addEventListener('popstate', () => void this.pruefeUrl().catch(() => {}));
  }

  get vorlaeufig(): boolean { return istVorlaeufig(this.chat); }
  get anzahl(): number { return Object.keys(this.tresor.werte).length; }

  async neuLaden(): Promise<void> {
    const r = await sende<TresorAntwort>({ typ: 'tresorLaden', chat: this.chat });
    if (r?.tresor) { this.tresor = verschmelze(r.tresor, this.tresor); this.modus = r.modus; this.gesperrt = r.gesperrt; }
    // Gesperrt: gespeicherte Nummern unbekannt → neue Platzhalter ab 901, damit nach dem Entsperren nichts kollidiert
    if (this.gesperrt) this.tresor.start = Math.max(this.tresor.start ?? 0, 900); else delete this.tresor.start;
    this.beiAenderung();
  }

  /** Nach jeder Änderung am Tresor aufrufen. */
  geaendert(): void {
    clearTimeout(this.speichernGeplant);
    const chat = this.chat, t = this.tresor;
    this.speichernGeplant = setTimeout(() => void sende({ typ: 'tresorSpeichern', chat, tresor: t }).catch(() => {}), 150) as unknown as number;
    this.beiAenderung();
  }

  async leeren(): Promise<void> {
    this.tresor = neuerTresor();
    await sende({ typ: 'tresorLoeschen', chat: this.chat });
    this.beiAenderung();
  }

  async setzeModus(m: Modus): Promise<void> {
    await sende({ typ: 'tresorSpeichern', chat: this.chat, tresor: this.tresor });
    await sende({ typ: 'modusSetzen', chat: this.chat, modus: m });
    await this.neuLaden();
  }

  private async pruefeUrl(): Promise<void> {
    const neu = chatAusUrl(location.href);
    if (neu === this.chat) return;
    const alt = this.chat, alterTresor = this.tresor, alterModus = this.modus;
    this.chat = neu;
    this.tresor = neuerTresor();
    if (istVorlaeufig(alt) && Object.keys(alterTresor.werte).length) {
      // Umzug: Was im vorläufigen Chat eingefügt wurde, gehört jetzt zum Chat mit ID (Modus wandert mit).
      clearTimeout(this.speichernGeplant);
      await sende({ typ: 'tresorLoeschen', chat: alt });
      if (alterModus === 'gemerkt') await sende({ typ: 'modusSetzen', chat: neu, modus: 'gemerkt' });
      const r = await sende<TresorAntwort>({ typ: 'tresorLaden', chat: neu });
      this.tresor = r?.tresor && Object.keys(r.tresor.werte).length ? verschmelze(r.tresor, alterTresor) : alterTresor;
      this.modus = r?.modus ?? alterModus; this.gesperrt = r?.gesperrt ?? false;
      this.geaendert();
    } else {
      await this.neuLaden();
    }
  }
}
