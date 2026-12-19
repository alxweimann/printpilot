# PrintPilot Mini 2.1 – Modul 4: Messenger (isolierter Test-Pilot)

**Nicht für echte Mitarbeiterkommunikation freigegeben. Keine Ende-zu-Ende-Verschlüsselung (E2EE).** Nur im Entwicklungsbranch `feature/printpilot-mini-v2-1`. Version 2.0, produktive Worker, echte Mitarbeiter- und Kundendaten bleiben unberührt.

## Erste Ausbaustufe

- `/messenger`: Dark-Design, Teamchat, private Direktnachrichten, Gruppen, Suche, Ungelesen-Filter, Nachrichtenverlauf und Status; responsive Chatliste und Detailansicht.
- Öffentliche Vorschau: ausschließlich erfundene Kürzel und Texte, Änderungen nur im Arbeitsspeicher der Seite, kein D1, kein Netzwerk für API-Aufrufe, keine echte Zustellung. Keine Browser-Push-Benachrichtigungen.
- Geschützter Pilot: aktiver ADMIN oder USER mit eindeutigem Kürzel (2–4 Zeichen). DISPLAY und inaktive Konten sind ausgeschlossen. Teamchat ist für alle aktiven Mitarbeiter sichtbar, einschließlich bisheriger Teamnachrichten. Direktnachrichten genau zwei Teilnehmer, Gruppen zwei bis zwanzig feste Teilnehmer. Auch ADMIN erhält **keinen** API-Lesezugriff auf fremde private Räume. Der Server/Betreiber kann allerdings technisch entschlüsseln.
- Gruppenmitgliedschaften sind vorerst unveränderlich. Bei geänderten Teilnehmern muss eine neue Gruppe erstellt werden; deaktivierte Zugänge werden sofort beim nächsten API-Aufruf abgewiesen. Keine Änderung von Nachrichten; keine Dateianhänge, externen Dienste oder E-Mail/Push. Noch keine produktive Aufbewahrungs-/Löschfunktion.
- Lesemarken pro Raum/Benutzer, interne Ungelesen-Zähler, Verlauf mit 50er-Cursor, maximal 4.000 Zeichen/12.000 UTF-8-Bytes pro Nachricht, idempotente Nachrichtenkennung gegen doppelte Übermittlung, Absender aus Access-Identität. In der geschützten Testansicht sichtbare Aktualisierung im 10-Sekunden-Intervall (Polling, kein WebSocket). Kein persistenter Browsercache.

## Sicherheitsgrenzen

| Ebene | Pilot |
| --- | --- |
| Transport | HTTPS/Cloudflare Access muss in der getrennten Umgebung geprüft sein |
| Zugriff | Bestehende geprüfte Access-Identität + aktive Rolle + Mitgliedschaft pro Raum |
| Nachrichtenspeicherung | Web Crypto AES-256-GCM (96-Bit Zufallsnonce, 128-Bit Tag), zusätzlicher authentifizierter Kontext mit Raum, Nachrichtenkennung, Absender und Schlüsselkennung. Gruppentitel ebenfalls verschlüsselt. |
| Schlüssel | Getrenntes Worker-Secret, Version pro Chiffretext, alte Schlüssel für alten Verlauf; fehlender/falscher Schlüssel schließt Lesezugriff fehlersicher. |
| E2EE | **Nein.** Pilot-Worker und Betreiber mit Zugriff auf Schlüssel können Nachrichten entschlüsseln. |

Keine Klartexte, Schlüssel oder Entschlüsselungsfehler in Audit-Logs. Metadaten wie Absenderkonto, Teilnehmer, Nachrichtenzeit, Länge, Lesepositionen und Schlüsselkennung verbleiben in der Test-D1. Die Verschlüsselung schützt gegen isolierte Offenlegung eines D1-Abzugs ohne Schlüssel, nicht gegen einen kompromittierten Worker, Browser, Gerätezugriff oder aktive Veränderung von Datenbank-/Access-Regeln. API-Auslieferung ohne Cache; Browser-Nachrichten werden nicht dauerhaft gespeichert. Die öffentliche Demo verwendet keine echten Schlüssel und hat keine Schreib-API.

**Doppelte Test-Sperre:** Messenger-API gibt 503 zurück, sofern nicht explizit `MESSENGER_TEST_MODE=isolated-test-only` und ein gültiges `MESSENGER_TEST_KEYS`-Secret vorhanden sind. Das JSON-Schema ist `{"active":"key-version","keys":{"key-version":"<64 Hex-Zeichen eines sicher zufällig erzeugten 256-Bit-Schlüssels>"}}`. Kein Testschlüssel aus dem Repository in einem Worker verwenden. Schlüssel niemals in Git, D1, Logs, Screenshots oder der öffentlichen Vorschau ablegen. Neue Key-ID bei Rotation; alte Schlüssel bis zum Ende der Aufbewahrung gesichert verfügbar halten. Keine automatische produktive Aktivierung oder Remote-Migration.

Migration `0008_messenger_pilot.sql` nur nach 0001–0007 in einer separaten 2.1-Test-D1 ausführen. Bestehende Tabellen werden nicht verändert. Vor Freigabe müssen Authentifizierung, eigene D1, Secret-Trennung, Schlüssel-/Backup-Recovery, Rate Limits, Deaktivierung und Gerätezugang in einer kontrollierten Umgebung geprüft werden. Der Pilot soll ausschließlich erfundene Nachrichten enthalten; keine Migration von Pilotnachrichten in die spätere E2EE-Anwendung.

## Entscheidung für echte E2EE (nächste Ausbaustufe)

Keine selbst entwickelte Schlüsselverteilung und kein statischer Gruppenschlüssel. Bevor echte Mitarbeiterkommunikation freigeschaltet wird, Matrix mit einem betreibbaren getrennten Homeserver und offiziellem SDK mit gepflegter E2EE-Implementierung evaluieren (Matrix-Spezifikation, Olm/Megolm über gepflegte Bibliotheken, Geräteidentität und Cross-Signing). SDK-Version und Sicherheitsupdates festlegen, keine unsicheren Fallbacks auf Klartext. Eigene Implementierung der Ratchets/Kryptoprotokolle ausgeschlossen.

- PrintPilot-/Matrix-Identität mit geprüfter Kontenzuordnung und SSO, kein gemeinsam genutztes Konto.
- Jede Installation als eigenes Gerät registrieren. Verifikation bestehender/neuer Geräte, geschützte Schlüsselwiederherstellung, gesicherte Schlüsselablage; verlorene Geräte sperren. Neue Gruppenmitglieder erhalten keine stillschweigende Freigabe alter Nachrichten. Schlüsselrotation und Entfernung aus Räumen praktisch testen.
- Server speichert nur verschlüsselte Nachrichten, keine Entschlüsselungsschlüssel für Inhalte. Push/Dateianhänge erst nach E2EE-Prüfung; keine Nachrichtenvorschau in externen Benachrichtigungen ohne ausdrückliche Entscheidung.
- Vor Produktionsbetrieb entscheiden: ausschließlich betriebliche Geräte oder auch private Smartphones, Gerätewechsel/Offboarding, Lösch-/Aufbewahrungspolitik, externe Sicherung, Sicherheitsreview. Kein Produktiv-Rollout ohne getrennte Pilotumgebung und diese Entscheidungen.
- Aktueller Pilot ist bewusst wegwerfbar: keine serverseitig entschlüsselbaren Altnachrichten übernehmen.

Primärquellen zur technischen Architektur:
- Matrix E2EE implementation guide: https://matrix.org/docs/guides/end-to-end-encryption-implementation-guide/
- Matrix Client-Server-Spezifikation, End-to-End Encryption: https://spec.matrix.org/unstable/client-server-api/#end-to-end-encryption
- Cloudflare Worker Secrets: https://developers.cloudflare.com/workers/configuration/secrets/

## Tests

`npm test`: vollständige bisherige Suite plus Messenger-Tests in getrenntem SQLite-Speicher: Rollen, explizite Gate-Konfiguration, keine Klartextspeicherung, Nachrichtenduplikate, private Mitgliedschaft einschließlich Admin, Deaktivierung, Schlüsselrotation, Authenticated-Encryption-Manipulationsschutz, Lesemarken, Verlaufspaginierung, öffentliche Vorschau ohne API und D1. Diese Tests sind **kein** Nachweis einer geprüften E2EE oder eines produktiven Cloudflare-Access-/D1-Betriebs.
