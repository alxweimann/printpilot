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

## 20.12.2026 – E2EE-Entwicklung hat Vorrang

Geräteentscheidung: **betriebliche Geräte und private Mitarbeiter-Smartphones**.
Die Personalverwaltung folgt erst nach dem Messenger. Jede Installation erhält
eine eigene Matrix-Geräteidentität. Bestehende Geräte oder der persönliche
Recovery-Key dürfen neue Geräte verifizieren. Kein alleiniger Administrator-
Zugriff auf private Nachrichten oder Wiederherstellungsschlüssel. Geräteverlust:
Sitzung/Device sperren und Schlüsselrotation bzw. Entzug weiterer
Nachrichten prüfen. Eine Sperre kann bereits lokal entschlüsselte Inhalte
nicht zurückholen. Benachrichtigungen ohne Klartextvorschau, Anhänge noch aus.

Die SDK-Kandidatenimplementierung liegt in `matrix/e2ee-client.mjs`, getrennt
vom alten Pilot und vom Worker. Sie verwendet die Matrix-Rust-Krypto-Laufzeit
(via `matrix-js-sdk`, exakt gepinnter Lockfile) und OnlySignedDevicesIsolationMode.
Sie verweigert Senden ohne bestätigtes, eigens cross-signiertes Gerät,
eingerichteten Wiederherstellungsspeicher, aktive Mitgliedschaft und zuvor
konfigurierten privaten, verschlüsselten Raum. Räume sind nicht föderiert,
nur auf Einladung erreichbar, ohne Gastzugang und mit Historienfreigabe ab
Beitritt. Es gibt keinen Klartext-Fallback. Raumnamen, Mitglieder und weitere
Metadaten sind nicht durch Nachrichten-E2EE geschützt; keine Geschäftsinhalte
in unverschlüsselten Raumzustand schreiben. Klarnachrichten werden nicht über
PrintPilot-Worker oder D1 geleitet.

Der getrennte GitHub-Workflow startet Synapse ausschließlich temporär auf
127.0.0.1, mit zufälligem Registrierungsschlüssel, erfundenen Testkonten und
gelöschtem temporären Datenverzeichnis. Keine GitHub-/Cloudflare-Secrets,
keine produktiven Identitäten, keine Remote-Datenbank oder Veröffentlichung.
Die SDK-/Synapse-Abhängigkeiten sind separat von PrintPilot und versioniert.
Das Testprogramm prüft tatsächliche verschlüsselte Matrix-Wire-Events,
Entschlüsselung durch vorgesehene Geräte, Nichtzugriff von Außenstehenden,
keinen Klartext bei einem nicht cross-signierten Ersatzgerät und Sperre
unverschlüsselter Räume. Dieser SDK-Nachweis ist **noch keine produktiv
freigegebene Messenger-Anwendung**.

Weiter vor Freigabe: getrennten EU-Produktions-/Test-Homeserver auswählen
und betreiben (kein offener Registrierungspfad und keine Föderation),
geprüfte PrintPilot-/Matrix-Konto- und Gerätezuordnung, sichere
interaktive Nutzerverifikation (SAS/QR, kein automatisches Stillschweigen),
kontrollierte Freigabe/Entzug der Modulrechte auch auf Matrix-Ebene,
browserseitige sichere Sitzung/IndexedDB mit exklusivem Gerätestore,
Wiederherstellungs-Oberfläche, Chat-UI-Integration, Gerätesperre und
Nachrichten-/Metadaten-Retention prüfen. Der Cloudflare-Pilot bleibt gesperrt,
bis diese Integrationen und Sicherheitsprüfungen erfolgreich abgeschlossen sind.

Automatisierter lokaler Nachweis (Matrix SDK 45.4.0, Synapse 1.167.1):
112/112 PrintPilot-Regressionstests einschließlich Policy-Tests; zusätzlicher
echter Matrix-Integrationstest erfolgreich. Direkte Nachricht und
Dreiergruppe verschlüsselt, Empfänger entschlüsseln, Außenstehender erhält
keinen Event-Zugriff, nicht signiertes Ersatzgerät keinen lesbaren Inhalt,
Wiederherstellung eines neuen Geräts mit dem bestehenden Test-Recovery-Key
in einem zweiten SDK-Client erfolgreich, Klartext-Raum blockiert. Der
Recovery-Key wurde nur in RAM zwischen Test-Clients übergeben; ein reales
QR/SAS-/Recovery-UI ist weiterhin zu implementieren.

## 20.12.2026 – isolierte Chat-Oberfläche an Matrix-Sitzungsmodell angebunden

Die neue Matrix-Oberfläche bleibt **außerhalb** sämtlicher Worker- und öffentlicher
Vorschau-Routen. `matrix/chat-shell.mjs` übernimmt das vorhandene PrintPilot-
Messenger-Layout und entfernt das alte Client-Skript vollständig; kein
Aufruf der bisherigen D1-Messenger-API und kein Demo-/Klartext-Fallback.
`matrix/chat-view.mjs` bedient Chatliste, Suche, Direkt-/Gruppenfilter,
Einladungen (manuell annehmen/ablehnen), Nachrichteneingabe, Verlauf, explizite
private Lesemarken und die Geräte-/Sicherheitsübersicht. Gruppentitel werden aus
den berechtigten Teilnehmerkürzeln gebildet, damit Geschäftsinhalte nicht in
unverschlüsseltem Matrix-Raumzustand gespeichert werden.

`matrix/ui-session.mjs` ist die UI-Schnittstelle zum vorhandenen Matrix-SDK-
Chatmodell. Sie verlangt eine zum SDK-Nutzer passende, überprüfte PrintPilot-
Identität und eine vertrauenswürdige, aktuelle Modulfreigabe samt Matrix-
Teilnehmerverzeichnis. Ohne Freigabe, signiertes Gerät oder vollständige
Raumrichtlinie bleiben Chatliste, Lesen, Schreiben und Raumverwaltung gesperrt.
Auch eingeladene Teilnehmer zählen bei der Raumprüfung. Bei einem Fehler
werden die geladenen Nachrichten und der Entwurf aus der UI entfernt. Der
Adapter ist **nicht** der serverseitige Berechtigungsdienst; die tatsächliche
Matrix-Kontosperre, SSO, Rechteentzug und die sichere browserseitige Sitzung
müssen noch implementiert werden. Noch keine produktive Browser-Einbindung;
Geräteübersicht ist lesend, interaktive Verifikation, Einrichtung und
Wiederherstellung der Schlüssel über echte Nutzeroberflächen folgen.

Tests: 137/137 lokale Node-Regressionstests (inklusive isolierter Shell,
Zugriffs-/Raumrichtlinien, UI-DOM-Vertrag und gesperrtem Zugriff). Der echte
temporäre Synapse-Integrationstest wurde um den neuen UI-Sitzungsadapter
erweitert (verschlüsselte Wire-Events, Empfänger-Entschlüsselung, Entzug
der UI-Modulfreigabe). Er benötigt die gepinnten Synapse-Abhängigkeiten
und muss separat in CI bestätigt werden. Der DOM-Vertragstest ist kein
echter Browser- oder Mobilgeräte-Systemtest. Kein Hosting beauftragt,
keine Produktiv- oder Test-Worker-Freigabe ausgelöst.

## 20.12.2026 – interaktive SAS-Geräteverifizierung

Der isolierte Sicherheitsdialog (`matrix/security-view.mjs`) und die neue
SDK-Sitzungssteuerung (`matrix/sas-session.mjs`) erlauben die Verifizierung
eines weiteren eigenen Geräts. Das bereits signierte Gerät initiiert die
Anfrage; am Ziel muss sie ausdrücklich geöffnet und angenommen werden.
Anschließend werden die vom Matrix-SDK ausgehandelten Emojis und/oder drei
Zahlen auf beiden Geräten verglichen. Übereinstimmung und Abweichung sind
getrennte Aktionen; es gibt keine automatische Bestätigung. Erfolgreich ist
der Vorgang erst nach SDK-Bestätigung und tatsächlicher Cross-Signing-
Vertrauensprüfung beider Geräte. Eine andere Gegenstelle, unbekannte Anfragen
oder ein Wechsel des Geräts während der Anfrage führen zum Abbruch. Beim
Schließen wird die laufende Verifizierung abgebrochen, der Code verschwindet.
Alle UI-Aktionen durchlaufen weiterhin die identitätsgebundene Modulprüfung.
Der Dialog bleibt in der isolierten Matrix-Shell, ohne Worker-/D1-/Demo-Pfad.

Technische SDK-Besonderheit: Das Rust-SDK meldet die Geräte-ID der Gegenstelle
bei neuen ausgehenden Anfragen unter Umständen erst nach Annahme. Bis dahin
wird die Anfrage an die explizit gewählte Geräte-ID gebunden und es werden
keine Vergleichsaktionen angeboten. Der SAS-Methodencheck nutzt das vom
Rust-SDK implementierte `otherPartySupportsMethod` statt des bei dieser
Version nicht implementierten `methods`-Getters.

**Validierung:** 143/143 lokale Node-Tests (einschließlich SAS-Steuerung,
Abbruch/abweichender Code, Fremdgerät, verzögert auftauchender Geräte-ID und
DOM-Vertrag der Sicherheitsoberfläche). Der echte temporäre Synapse-1.167.1-
Integrationstest mit Matrix SDK 45.4.0 ist zusätzlich vollständig bestanden:
zwei verschiedene Testgeräte verglichen echte SDK-SAS-Codes und bestätigten
beide, Cross-Signing bestätigt; außerdem verschlüsselte Direkt-/Gruppen-
Nachrichten, unberechtigte Geräte und Konten, Recovery auf Ersatzgerät,
Geräteentzug mit interaktiver Authentifizierung und gesperrte Klartext-Räume.
Der Test wurde ausschließlich lokal mit fiktiven Konten ausgeführt, ohne
Hosting oder Cloudflare-Deployment. Die DOM-Tests ersetzen keinen Browser-
oder Mobilgeräte-Systemtest. Interaktive Recovery-/Ersteinrichtung samt
sicherer Browser-Session (IndexedDB, Kontenzuordnung, Rechteentzug) und
Geräteentzug-Oberfläche sind weiterhin offen; kein produktiver Einsatz.

## 20.12.2026 – Ersteinrichtung und Schlüsselwiederherstellung

Die isolierte Geräte-/Sicherheitsoberfläche bietet jetzt die erstmalige
Verschlüsselungseinrichtung, das ausdrückliche Sichern des persönlichen
Wiederherstellungsschlüssels und die Wiederherstellung per maskierter Eingabe.
`matrix/recovery-key-access.mjs` stellt die vor SDK-Initialisierung zu
installierenden CryptoCallbacks bereit. Die Schlüsselbytes werden nur
während des jeweiligen Vorgangs im Arbeitsspeicher gehalten und die
anwendungseigenen Bytekopien danach gelöscht. Keine Speicherung des
Wiederherstellungsschlüssels in Browser-Speichern, PrintPilot-Datenbank oder
Worker. SDK-Geräteschlüssel bleiben davon getrennt. Das Schließen vor
Bestätigung bricht die Schlüsselanzeige ab; bei entzogenem UI-Zugriff wird
der angezeigte/eingegebene Schlüssel entfernt.

Die erste Einrichtung ist nur bei genau einem registrierten Gerät, fehlender
Matrix-Cross-Signing-Identität, fehlendem Secret Storage und definitiv
fehlendem Server-Backup verfügbar. Eine authentifizierende UIA-Funktion muss
vom vertrauenswürdigen Sitzungsaufbau übergeben werden; kein Passwort wird im
Dialog gespeichert oder an PrintPilot weitergeleitet. Bereits vorhandene
Identitäten werden nicht mit einem Reset-Pfad überschrieben. Nach
Schlüsselanzeige muss der Nutzer die Sicherung bestätigen. Ein Abbruch davor
lässt die bereits eingerichtete Cross-Signing-Identität ohne neuen
Wiederherstellungsspeicher bestehen und ermöglicht späteren sicheren Versuch.
Vor der Backup-Erstellung wird der Serverstatus frisch abgefragt; nur ein
explizites Matrix M_NOT_FOUND gilt als Abwesenheit, nicht ein Netzwerkfehler.
Eine serverseitig serialisierte Erstinitialisierung zur Vermeidung
gleichzeitiger Einrichtungsversuche gehört noch zur späteren Integration.

Bei der Wiederherstellung wird der eingegebene Schlüssel lokal mit dem
SDK validiert und geprüft, ob alle benötigten Secrets entschlüsselbar sind.
Jede Aufforderung zum erneuten Hochladen einer Cross-Signing-Identität wird
verweigert. Nach der vom SDK bestätigten Gerätevertrauensprüfung kann ein
signiertes und zum privaten Backup-Schlüssel passendes Nachrichtenbackup
importiert werden. Die Zahl der importierten Schlüssel ist sichtbar; eine
vollständige Wiederherstellung aller Nachrichten wird nicht versprochen, da
nur tatsächlich vorhandene Backups/Schlüssel wiederherstellbar sind.

**Validierung:** 151/151 lokale Node-Tests. Der echte temporäre
Synapse-Integrationstest (Matrix SDK 45.4.0, Synapse 1.167.1) ist vollständig
bestanden: erste Geräteidentität und neuer Schlüsselspeicher, Abbruch vor
Speichern, falscher Recovery-Key, erfolgreicher Import vorhandener
verschlüsselter Nachrichten-Keys auf neuem Gerät und nachweislich
entschlüsselte historische Testnachricht; unveränderte Identität und
Backup-Version, SAS, Rechteprüfung, Geräteentzug, verschlüsselte
Direkt-/Gruppennachrichten weiterhin bestanden. Kein Hosting,
kein produktiver Deployment-Schritt. DOM-Tests sind noch kein
Browser-/Mobilgeräte-Systemtest. Offen: sicherer Browser-Sitzungsaufbau
mit exklusiver Geräteablage und Login-/UIA-Anbindung, serverseitig
verbindliche PrintPilot-/Matrix-Konten- und Rechtezuordnung, interaktive
Geräteentzug-Oberfläche und die abschließenden Systemtests.
