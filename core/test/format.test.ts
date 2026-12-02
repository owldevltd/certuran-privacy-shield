/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Format-Detektoren. Straßen, Orte, Namen, PIN und Benutzernamen erkennt die Spracherkennung, nicht diese Regeln.
 */
import { describe, expect, it } from 'vitest';
import { scanFormate } from '../src/format/index.js';
import type { FormatArt } from '../src/types.js';

const werte = (text: string, art: FormatArt): string[] => scanFormate(text).filter((h) => h.art === art).map((h) => h.value);

describe('E-Mail', () => {
  it('erkennt Adressen inkl. (at)-Schreibweise', () => {
    expect(werte('Schreiben Sie an max.mustermann+x@firma-web.de bitte.', 'EMAIL')).toEqual(['max.mustermann+x@firma-web.de']);
    expect(werte('Kontakt: info(at)beispiel.de.', 'EMAIL')).toEqual(['info(at)beispiel.de']);
  });
});

describe('IBAN', () => {
  it('DE-Format immer, fremde Formate nur mit gültiger Prüfsumme', () => {
    expect(werte('Konto DE89 3704 0044 0532 0130 00 bei der Bank.', 'IBAN')).toEqual(['DE89 3704 0044 0532 0130 00']);
    expect(werte('IBAN: DE89370400440532013000.', 'IBAN')).toEqual(['DE89370400440532013000']);
    expect(werte('Test: DE00 0000 0000 0000 0000 00 bitte.', 'IBAN')).toEqual(['DE00 0000 0000 0000 0000 00']);
    expect(werte('Code XX00 1234 5678 9012 3456 79 im System.', 'IBAN')).toEqual([]);
  });
});

describe('Telefon', () => {
  it('deutsche Formate', () => {
    expect(werte('Mobil: 0171 2345678 tagsüber.', 'TEL')).toEqual(['0171 2345678']);
    expect(werte('Ruf mich an: +49 173 346 5175!', 'TEL')).toEqual(['+49 173 346 5175']);
    expect(werte('Zentrale (030) 901820-11 wählen.', 'TEL')).toEqual(['(030) 901820-11']);
    expect(werte('Telefon 0221/478-0 (Vermittlung).', 'TEL')).toEqual(['0221/478-0']);
  });
  it('Rechnungs-, Versions- und Bestellnummern bleiben liegen', () => {
    expect(werte('Rechnung RE-2026-08154 über 1.234,56 Euro.', 'TEL')).toEqual([]);
    expect(werte('Version 2.4.68 ist installiert.', 'TEL')).toEqual([]);
    expect(werte('Bestellnummer 4711 vom Lager.', 'TEL')).toEqual([]);
  });
});

describe('Datum', () => {
  it('Formate', () => {
    expect(werte('Geboren am 12.03.1987 in Köln.', 'DATUM')).toEqual(['12.03.1987']);
    expect(werte('Geboren am 12. März 1987 in Köln.', 'DATUM')).toEqual(['12. März 1987']);
    expect(werte('Importiert 2026-09-05 nachts.', 'DATUM')).toEqual(['2026-09-05']);
    expect(werte('DOB: 03/12/1987 laut Akte.', 'DATUM')).toEqual(['03/12/1987']);
    expect(werte('Frist bis 1.2.26 einhalten.', 'DATUM')).toEqual(['1.2.26']);
  });
  it('Unplausibles bleibt liegen', () => {
    expect(werte('Messwert 45.13.2020 im Protokoll.', 'DATUM')).toEqual([]);
    expect(werte('Artikel 99/99/99 im Katalog.', 'DATUM')).toEqual([]);
    expect(werte('Stichtag 2026-02-30 gibt es nicht.', 'DATUM')).toEqual([]);
  });
});

describe('Kreditkarte', () => {
  it('Präfix + Luhn', () => {
    expect(werte('Karte 4111 1111 1111 1111 belastet.', 'KREDITKARTE')).toEqual(['4111 1111 1111 1111']);
    expect(werte('MC 5500-0000-0000-0004 hinterlegt.', 'KREDITKARTE')).toEqual(['5500-0000-0000-0004']);
    expect(werte('Amex 378282246310005 gültig.', 'KREDITKARTE')).toEqual(['378282246310005']);
    expect(werte('Karte 4111 1111 1111 1112 belastet.', 'KREDITKARTE')).toEqual([]);
    expect(werte('Seriennummer 1234 5678 9012 3456 gelistet.', 'KREDITKARTE')).toEqual([]);
  });
});

describe('IP', () => {
  it('IPv4 und IPv6', () => {
    expect(werte('Router unter 192.168.178.1 erreichbar.', 'IP')).toEqual(['192.168.178.1']);
    expect(werte('DNS auf 8.8.8.8 gestellt.', 'IP')).toEqual(['8.8.8.8']);
    expect(werte('Link-local fe80::1a2b:3c4d aktiv.', 'IP')).toEqual(['fe80::1a2b:3c4d']);
    expect(werte('v6: 2001:0db8:85a3:0000:0000:8a2e:0370:7334 fest.', 'IP')).toEqual(['2001:0db8:85a3:0000:0000:8a2e:0370:7334']);
  });
  it('Versionen, Uhrzeiten, Bereichsüberschreitung, MAC bleiben liegen', () => {
    expect(werte('Apache 2.4.68 läuft.', 'IP')).toEqual([]);
    expect(werte('Termin um 12:30:45 Uhr.', 'IP')).toEqual([]);
    expect(werte('Wert 999.999.999.999 gemessen.', 'IP')).toEqual([]);
    expect(werte('MAC 00:1A:2B:3C:4D:5E am Gerät.', 'IP')).toEqual([]);
    expect(werte('Siehe Klasse::methode und 1:: dort.', 'IP')).toEqual([]);
  });
});

describe('KFZ', () => {
  it('amtliche Schreibweise', () => {
    expect(werte('Fahrzeug K-AB 1234 gemeldet.', 'KFZ')).toEqual(['K-AB 1234']);
    expect(werte('Anhänger HH-X 7 geparkt.', 'KFZ')).toEqual(['HH-X 7']);
    expect(werte('E-Auto M-QW 8E geladen.', 'KFZ')).toEqual(['M-QW 8E']);
    expect(werte('Papier in DIN-A 4 bitte.', 'KFZ')).toEqual([]);
    expect(werte('IM AB 12 steht nichts.', 'KFZ')).toEqual([]);
  });
});

describe('BIC', () => {
  it('Ländercode + Kontext', () => {
    expect(werte('Empfänger COBADEFFXXX bitte nutzen.', 'BIC')).toEqual(['COBADEFFXXX']);
    expect(werte('IBAN DE89 3704 0044 0532 0130 00, BIC MARKDEFF.', 'BIC')).toEqual(['MARKDEFF']);
    expect(werte('MARKDEFF ohne IBAN in der Nähe bleibt liegen.', 'BIC')).toEqual([]);
    expect(werte('Volksbank GENODEM1 gebucht.', 'BIC')).toEqual(['GENODEM1']);
    expect(werte('DEUTSCHE BANK AG informiert.', 'BIC')).toEqual([]);
    expect(werte('MIT FREUNDLICHEN GRUESSEN', 'BIC')).toEqual([]);
  });
});

describe('KVNR', () => {
  it('Versichertennummer', () => {
    expect(werte('Die Versichertennummer ist X123456789, falls nötig.', 'KVNR')).toEqual(['X123456789']);
  });
});

describe('Steuer-ID', () => {
  it('11 Ziffern mit Prüfziffer und Ziffernverteilung', () => {
    expect(werte('Steuer-ID 86095742719 liegt vor.', 'STEUERNR')).toEqual(['86095742719']);
    expect(werte('Meine ID: 86 095 742 719.', 'STEUERNR')).toEqual(['86 095 742 719']);
    expect(werte('Falsche Prüfziffer 86095742718 bleibt liegen.', 'STEUERNR')).toEqual([]);
    expect(werte('Bestellung 12345678901 bleibt liegen.', 'STEUERNR')).toEqual([]);
    expect(werte('Steuernummer 21/815/08150 beim Finanzamt.', 'STEUERNR')).toEqual(['21/815/08150']);
  });
});

describe('Zugangsdaten (Form, ohne Marker)', () => {
  it('passwortförmige Zeichenfolgen', () => {
    expect(werte('das Passwort lautet Sommerurlaub2026!TEST.', 'ZUGANG')).toEqual(['Sommerurlaub2026!TEST']);
    expect(werte('bitte FictionalVPN!9921 nutzen.', 'ZUGANG')).toEqual(['FictionalVPN!9921']);
    expect(werte('läuft über admin_max mit TotallyFakeDatabasePassword!, das ändern wir.', 'ZUGANG')).toEqual(['TotallyFakeDatabasePassword!']);
    expect(werte('Zugriff mit der Kennung xY7#qq99Kk erlaubt.', 'ZUGANG')).toEqual(['xY7#qq99Kk']);
    expect(werte('Notiert: S0mmer!Regen~24 für später.', 'ZUGANG')).toEqual(['S0mmer!Regen~24']);
    expect(werte('Neues WLAN-Kennwort: Hund2024Katze! ab heute.', 'ZUGANG')).toEqual(['Hund2024Katze!']);
  });
  it('normale Wörter, Produktnamen, Dateinamen bleiben liegen', () => {
    expect(werte('Bitte beachten Sie die Anlagen! Wichtige Änderung!', 'ZUGANG')).toEqual([]);
    expect(werte('Windows11 und Office365 wurden installiert.', 'ZUGANG')).toEqual([]);
    expect(werte('Das ThinkPad-X1 ist bestellt.', 'ZUGANG')).toEqual([]);
    expect(werte('Anbei der Bericht_2026.pdf zur Ansicht.', 'ZUGANG')).toEqual([]);
    expect(werte('Wir treffen uns bei McDonalds am YouTube-Stand von PayPal.', 'ZUGANG')).toEqual([]);
    expect(werte('Das Passwort sollte diese Woche geändert werden.', 'ZUGANG')).toEqual([]);
  });
  it('Anführungs- und Sonderzeichen machen kein Passwort', () => {
    expect(werte('Kein »Rundum-sorglos-Paket«, lieber »Teamgeist« und »Angebot«.', 'ZUGANG')).toEqual([]);
    expect(werte('Bedarfswert in kWh/(m²a) angeben.', 'ZUGANG')).toEqual([]);
  });
  it('Markdown-Hervorhebung macht kein Passwort', () => {
    expect(werte('- **Von:** Anna\n- **Betreff:** Rückfrage\n_**Wichtig:**_ bitte lesen', 'ZUGANG')).toEqual([]);
    expect(werte('Das Kennwort ist **Hund2024Katze!** — bitte ändern.', 'ZUGANG')).toEqual(['Hund2024Katze!']);
  });
  it('Versalien-Folgen sind keine CamelCase-Höcker', () => {
    expect(werte('Siehe [CODEMAP.md](CODEMAP.md); dort steht mehr.', 'ZUGANG')).toEqual([]);
    expect(werte('GEBÄUDEREINIGUNG Schulze ab Montag.', 'ZUGANG')).toEqual([]);
  });
});

describe('Sozialversicherungsnummer, Register, Aktenzeichen', () => {
  it('SV-Nummer mit Prüfziffer', () => {
    expect(werte('Meine SV-Nummer: 15 070649 C 103.', 'SVNR')).toEqual(['15 070649 C 103']);
    expect(werte('RVNR 15070649C103 liegt vor.', 'SVNR')).toEqual(['15070649C103']);
    expect(werte('Falsche Prüfziffer 15 070649 C 104.', 'SVNR')).toEqual([]);
    expect(werte('Kein Datum: 15 073249 C 103.', 'SVNR')).toEqual([]);
  });
  it('Registernummern', () => {
    expect(werte('Amtsgericht Köln, HRB 98765.', 'REGISTER')).toEqual(['HRB 98765']);
    expect(werte('Eingetragen unter HRA 1234 B und VR 4711.', 'REGISTER')).toEqual(['HRA 1234 B', 'VR 4711']);
    expect(werte('Die HRB-Abteilung ist zuständig.', 'REGISTER')).toEqual([]);
    expect(werte('Siehe PR57 im Repository.', 'REGISTER')).toEqual([]);
  });
  it('Gerichtliche Aktenzeichen', () => {
    expect(werte('Az. 2 O 123/24 beim Landgericht.', 'AKTENZEICHEN')).toEqual(['2 O 123/24']);
    expect(werte('Beschluss 1 BvR 2017/21 und VI ZR 123/20.', 'AKTENZEICHEN')).toEqual(['1 BvR 2017/21', 'VI ZR 123/20']);
    expect(werte('Verfahren 123 Js 4567/2024 eingestellt.', 'AKTENZEICHEN')).toEqual(['123 Js 4567/2024']);
    expect(werte('Am 1 Mai 2024/25 war Feiertag.', 'AKTENZEICHEN')).toEqual([]);
    // Bekannte Grenze: Mengenangabe + Bruch hat die Form eines Aktenzeichens
    expect(werte('Wir haben 3 Stk 12/24 bestellt.', 'AKTENZEICHEN')).toEqual(['3 Stk 12/24']);
  });
});

describe('Ausweis', () => {
  it('Seriennummern deutscher Dokumente', () => {
    expect(werte('Personalausweis: L01X00T47 zur Vorlage.', 'AUSWEIS')).toEqual(['L01X00T47']);
    expect(werte('Pass C01X00T47 liegt vor.', 'AUSWEIS')).toEqual(['C01X00T47']);
    expect(werte('Ausweis T22000129 gültig bis 2031.', 'AUSWEIS')).toEqual(['T22000129']);
  });
  it('fremde Alphabete und Kundennummern bleiben liegen', () => {
    expect(werte('Die Kundennummer STROM-7719021 bitte angeben.', 'AUSWEIS')).toEqual([]);
    expect(werte('Artikel B12345678 und A12345678 nachbestellen.', 'AUSWEIS')).toEqual([]);
    expect(werte('Der Reisepass liegt im unteren Schreibtischfach.', 'AUSWEIS')).toEqual([]);
  });
});

describe('Scanner', () => {
  it('Platzhalter sind Schutzzonen', () => {
    expect(scanFormate('Rest [TEL_1] und [VORNAME_12] Ende')).toEqual([]);
    expect(scanFormate('[EMAIL_1] und dazu max@firma.de sowie 0171 2345678.').map((h) => h.value)).toEqual(['max@firma.de', '0171 2345678']);
  });
  it('bei Überlappung gewinnt der verlässlichere Detektor', () => {
    const hits = scanFormate('IBAN DE89 3704 0044 0532 0130 00, Tel 0171 2345678, am 12.03.1987.');
    expect(hits.map((h) => h.art)).toEqual(['IBAN', 'TEL', 'DATUM']);
  });
  it('Offsets sind String-Indizes, auch mit Umlauten', () => {
    const t = 'Grüße an max@firma.de!';
    const [h] = scanFormate(t);
    expect(t.slice(h!.start, h!.end)).toBe('max@firma.de');
  });
});
