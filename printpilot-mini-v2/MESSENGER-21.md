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

## 20.12.2026 – dauerhafte Gerätesitzung und Rechteprüfung

Neue isolierte Browser-Laufzeit in `matrix/browser-device-session.mjs`,
`matrix/local-device-key.mjs`, `matrix/browser-messenger.mjs` und
`matrix/device-unlock-view.mjs`. Der bestehende Messenger erhält Schaltflächen
zum Sperren und bestätigten Abmelden. Vor sämtlichen lokalen Crypto-Zugriffen
muss ein vertrauenswürdiger Login-Broker ein passendes Matrix-Gerät samt
Access-Token und aktueller Freigabe bestätigen. Ein Matrix-`whoami`-Aufruf
prüft Benutzer- und Geräte-ID gegen den Grant. Nur der gepinnte
Homeserver-Ursprung ist erlaubt; HTTP ist ausschließlich für den expliziten
disposablen Loopback-Integrationstest erlaubt. Token und Nachrichtentimeline
bleiben im Arbeitsspeicher (SDK MemoryStore ohne LocalStorage-Parameter).
Keine neue produktive Login-Strecke oder Worker-Route.

Die Crypto-Datenbank ist pro Homeserver, Matrix-Konto und Gerät eindeutig
benannt. Web Locks verhindern einen gleichzeitig laufenden SDK-Client mit
derselben Ablage innerhalb desselben Browserprofils. Eine lokale, getrennte
Passphrase mit mindestens 16 Zeichen entsperrt die Ablage; bei Neuanlage
muss sie wiederholt werden. Web Crypto PBKDF2-SHA-256 (600.000 Iterationen,
zufälliger 32-Byte-Salt) liefert zwei voneinander getrennte 32-Byte-Teile:
den Crypto-Store-Schlüssel für das offizielle Matrix-Rust-SDK und einen
HMAC-Prüfschlüssel. Nur Salt und Prüftag sind in der gerätespezifischen
Metadaten-DB gespeichert. Falsche Passphrasen werden vor Öffnung des
SDK-Stores abgewiesen. Die eigenen Bytekopien werden nach Gebrauch gelöscht;
JavaScript-/SDK-Arbeitsspeicher ist kein sicher löschbarer Datenträger.
Fehlt bei einem bestehenden Gerät die Ablage, wird sie nicht einfach neu
angelegt. Der Broker muss die Neuanlage explizit erlauben (`allowNewStore`)
und dieses Recht nach bestätigter Geräteanlage serverseitig widerrufen.
Browser ohne benötigte IndexedDB-/Web-Locks-Unterstützung bleiben gesperrt.

Sperren beendet die UI und den SDK-Sync, entfernt Zugangsdaten aus der
laufenden Sitzung und lässt die verschlüsselte lokale Ablage bestehen.
Jeder UI-Zugriff und regelmäßige Hintergrundprüfungen benötigen eine
aktuelle Berechtigungsbestätigung; bei Ablauf, Fehler, Zugriffsentzug
oder Seitenwechsel wird die Sitzung beendet. Browser können
Hintergrundprüfungen drosseln. Explizites Abmelden versucht die Matrix-Sitzung
serverseitig zu widerrufen und löscht ausschließlich die gerätespezifischen
lokalen Datenbanken. Erfolg wird erst nach Bestätigung gemeldet; bei
blockierter Löschung bleibt die exklusive Sperre bestehen, solange eine
Löschung noch aussteht. Ein verlorenes Gerät muss zusätzlich serverseitig
über die spätere Verwaltung gesperrt werden.

`matrix/authorization-db.mjs` prüft die vorhandene 2.1-Modulverwaltung
direkt auf Datenbankebene: globaler Messenger-Schalter, persönliches Modulrecht,
aktive Mitarbeiterkonten, SUPERADMIN-Sonderregel, explizite Matrix-Konto-
Zuordnung und zeitlich begrenzte serverseitig authentifizierte Gerätebindung.
DISPLAY ist auch bei fehlerhafter Freigabe ausgeschlossen. Die Ausgabe für
die Chatliste enthält nur Matrix-IDs und Kürzel der berechtigten gemappten
Mitarbeiter. Kein Mandant und keine zusätzliche Benutzerverwaltung.
`matrix/test-authorization-schema.sql` liegt bewusst außerhalb der Worker-
Migrationen; die lesende Schnittstelle ist noch nicht öffentlich geroutet,
es werden keine echten Konten angelegt und keine Zugangstoken gespeichert.
Der produktive Broker muss die geprüfte Gerätebindung ausschließlich aus
seiner vertrauenswürdigen Sitzung ableiten (nicht aus Browserparametern),
Geräteanmeldungen und die Erstinitialisierung serialisieren und die
eigentliche Matrix-Kontosperre/Token-Revocation bei Rechteentzug umsetzen.

**Validierung:** 157/157 lokale Node-Tests. Der echte lokale Synapse-
Integrationstest nutzt zusätzlich `fake-indexeddb` 6.2.4 als ausschließlich
testseitige IndexedDB-Implementierung, die tatsächliche verschlüsselte
SDK-Store-Implementierung und die echte PrintPilot-2.1-SQL-Rechtestruktur.
Geprüft: exklusiver Zugriff, falsche lokale Passphrase, Wiederöffnen derselben
Geräteidentität und Entschlüsselung des vorherigen Verlaufs ohne Recovery-Key,
Sitzungsstopp nach Änderung des echten Modulrechts, explizites Abmelden
mit ungültig gewordenem Matrix-Token und bestätigte Löschung aller drei
gerätespezifischen Datenbanken. Die bisherigen E2EE-, Recovery-, SAS- und
Geräteentzug-Integrationstests bleiben bestanden. Dies ist ein SDK-/Datenbank-
Integrationstest, kein Test in realem Safari/Chrome oder auf realen
Smartphones. Kein Hosting, kein Deployment, keine Änderungen an 2.0.

### Serverseitiger Anmelde-Broker und Rechteentzug (isolierter Kandidat)

- `login-broker.mjs`: serverseitige, einmalige und fünf Minuten gültige
  SSO-Reservierung, Zuordnung zur authentifizierten PrintPilot-Identität,
  serverseitig bestimmtes Matrix-Gerät, erneute SQL-Rechteprüfung unmittelbar
  vor Ausgabe eines Matrix-Zugangstokens. Keine Passwörter, Matrix-Tokens
  oder Recovery-Schlüssel in D1. Bestehende Gerätebindung bleibt erhalten;
  nach bestätigter Store-Initialisierung wird die Neuanlage nicht mehr erlaubt.
- `matrix-server-api.mjs`: getrennter Client für Matrix-Einmal-Login und
  Synapse-Administration, fest konfigurierte Origin, kein Impersonation-Login.
- `broker-http.mjs`: Kandidat für ausschließlich Access-geschützte JSON-POST-
  Endpunkte, strikte Origin-Prüfung, keine Benutzeridentität im Request-Body,
  HttpOnly/Secure-Gerätebindung und keine Cachebarkeit der Antworten.
  `broker-browser.mjs` entfernt Einmal-Token und State aus der Callback-URL;
  das spätere Routing muss außerdem Referrer-Leaks und Query-Logging
  vermeiden. Die UI kann nach SDK-Initialisierung den Store bestätigen.
- `revocation.mjs`: bei Entzug des persönlichen oder globalen Messenger-
  Rechts werden verwaltete Matrix-Konten lokal gesperrt, laufende Login-
  Reservierungen verworfen, Matrix-Konten gesperrt und vorhandene Geräte
  samt Tokens remote widerrufen. Der Status bleibt bei Serverfehlern
  auf pending und lässt sich erneut abgleichen. Nur ausdrücklich zugeordnete,
  lokale Nicht-Admin-Konten dürfen verändert werden. Auch nach erneuter
  Modulfreigabe bleibt ein widerrufenes Konto bis zur gesonderten geprüften
  Wiederaktivierung gesperrt. Ein globaler Entzug hat denselben Effekt auf
  alle zugeordneten Konten; Geräte müssen danach neu eingerichtet werden.
  Die Zuordnung blockiert eine harte PrintPilot-Kontolöschung, damit
  ein noch nicht remote widerrufenes Konto nicht unbemerkt verwaist.
- Alle Bestandteile bleiben außerhalb des produktiven Workers. Ein realer
  SSO-Provider, sichere Konto-Provisionierung und Wiederaktivierung,
  ausgelöste/periodische Abgleiche, sichere serverseitige Secret-Verwaltung,
  individuelle serverseitige Gerätewiderrufe bei Verlust sowie Browser- und
  Smartphone-Tests sind noch notwendig. Der Broker ist kein Ersatz für
  die Matrix-E2EE und ändert weder Raumverschlüsselung noch Recovery.

**Validierung:** 162/162 Node-Tests und vollständiger echter Synapse-Test.
Der lokale Synapse stellt über interaktive Passwortauthentifizierung einen
echten Einmal-Login-Token aus (nur Test, kein produktiver SSO-Ersatz).
Geprüft sind dessen Broker-Austausch, Matrix-Identität und Geräte-ID,
Wiederverwendungsablehnung sowohl im Broker als auch in Synapse,
Store-Bestätigung, unmittelbare lokale Rechteverweigerung,
bestätigte Remote-Kontosperre, Ungültigkeit aller beiden Testgeräte-Tokens,
Anmeldeverweigerung nach Sperre und Schutz des Synapse-Admin-Kontos.
Erneuter Login desselben Geräts ist zusätzlich durch den Broker-Unit-Test
abgedeckt. Kein tatsächlicher Browser-/SSO-Provider-Test und kein Deployment.

## Abschluss des isolierten Messenger-Entwicklungsstands

Die finale Test-Integration ist in der geschützten 2.1-Worker-Codebasis
vorhanden, **nicht aktiviert und nicht bereitgestellt**. Das bisherige
Vorschau-/Produktivverhalten bleibt ohne die expliziten Matrix-Testbindungen
unverändert.

- Automatische Kontoanlage erst nach verifizierter Anmeldung eines aktiven,
  individuell berechtigten Mitarbeiters. Eine einmalig gebundene unveränderliche
  SSO-Identität darf nicht zu einem anderen E-Mail-Konto oder Subject wechseln.
  Synapse-Konten erhalten keine vom Broker gespeicherten Passwörter.
- SUPERADMIN-Ansicht unter `/settings/messenger`: Konto-/Gerätestatus,
  Einzelgerätewiderruf, ausdrückliche Wiederaktivierung nach bestätigter
  Kontosperre, manueller Rechteabgleich. Automatische Provisionierung,
  Zustandsänderungen und Administrationsaktionen werden protokolliert.
- Datenbank-Trigger persistieren Rechteentzug in derselben Rechtetransaktion,
  selbst bei sofortiger erneuter Freigabe. Geschützte Rechteänderungen stoßen
  den Abgleich an; ein isolierter Scheduled-Handler kann ausstehende Aktionen
  wiederholen. Kein Cron wurde eingerichtet. Admin-Operationen werden durch
  einen DB-Lock serialisiert. Nach einem Prozessabsturz muss ein Betreiber
  verifizieren, dass kein Job mehr läuft, und erst dann einen eventuell
  verbliebenen Lock administrativ entfernen; niemals per Browser.
- Gerätewiderruf sperrt die Bindung sofort lokal und wartet gegebenenfalls
  auf einen in-flight Login, bevor der einzelne Matrix-Gerätetoken entfernt
  wird. Andere Geräte bleiben aktiv. Eine widerrufene Bindung kann aus dem
  Browser-Cookie entfernt und durch ein neues Gerät ersetzt werden. Bereits
  auf verlorenen Geräten gespeicherte Daten/Schlüssel können dadurch **nicht**
  rückwirkend gelöscht werden. Raum- und Schlüsselhistorie werden bei
  Kontosperrung nicht absichtlich gelöscht.
- Geschützte Messenger-Seite, Callback, API und Browser-Assets sind hinter
  der globalen und persönlichen Modulprüfung des Test-Workers vorgesehen.
  Der Browser-Build bündelt das fest gepinnte SDK und liefert dessen native
  WebAssembly separat aus. Kein Legacy-Chat-Fallback im aktivierten Matrix-
  Pfad. SSO-UIA-Fallback für Cross-Signing nutzt den offiziellen
  Matrix-Authentifizierungsdialog; keine Passwortabfrage in PrintPilot.
- Automatisierte Checks: `npm test`, `node matrix/build-browser.mjs`,
  `PP_MATRIX_BROWSER_TEST=true bash matrix/run-integration.sh` (mit den
  gepinnten Synapse-Abhängigkeiten und Chromium; optional
  `PP_CHROMIUM_PATH` für ein installiertes alternatives Binary).
  Der GitHub-Workflow ist ausschließlich für Tests, ohne Cloud-Secrets.

### Noch notwendige Schritte vor Live-Betrieb (nach Hosting-Entscheidung)

1. Separaten Synapse-Host, signierte HTTPS-Verbindungen, gesicherte
   persistente DB, Backups/Wiederherstellung, Patch- und Monitoring-Prozess
   einrichten. Admin-API ausschließlich aus dem Broker-Netz bzw. hinter
   administrativer Zugriffskontrolle erreichbar machen. Keine offene
   Registrierung, keine Admin-Impersonation, kein Login-Token-Minting über
   bestehende Sitzungen im Produktivbetrieb. Browserzugriff auf reguläre
   Matrix-Client-Endpunkte, aber POST-Login nur über den Broker (Proxy-Gate
   einschließlich aller API-Versionen); fremde Matrix-Clients und Föderation
   explizit sperren. Sonst könnten direkte SSO-Logins außerhalb PrintPilot
   Geräte ohne PrintPilot-Bindung anlegen. Diese Einschränkung wurde nicht
   an einem realen Proxy verifiziert. Kontowiderruf entfernt alle Remote-
   Geräte; Einzelgeräteverwaltung betrifft die PrintPilot-gebundenen Geräte.
2. Tatsächlichen vertrauenswürdigen OIDC-Provider in Access und Synapse
   konfigurieren und die Übereinstimmung des unveränderlichen
   `user_uuid` mit dem Matrix-`external_id` des Providers nachweisen – keine
   E-Mail-Gleichheit als Ersatz. Erst dann die explizite Testbestätigung
   setzen. SSO-Redirect-Whitelist nur für den geschützten Test-Origin;
   Callback-Query und Tokens nicht loggen, keine Drittressourcen.
   Der lokale Test nutzt einen nativen einmaligen Synapse-Login-Token als
   Ersatz für den noch nicht gewählten externen IdP.
3. Isolierte Test-DB mit frischem `matrix/test-authorization-schema.sql`
   initialisieren, nur nach Marker-/Schema-Prüfung; diese Datei ist keine
   produktive Migration und darf nicht erneut auf bereits vorhandenes
   Schema angewandt werden. Falls eine ältere Versuchsdatenbank existiert,
   separate geprüfte Upgrade-Migration erstellen. Browser-Build
   `matrix/dist` als authentifizierte Asset-Bindung bereitstellen.
   `MATRIX_TEST_ENABLE` und `MATRIX_TEST_IDP_SUBJECT_CONFIRMED` müssen
   dem Testmarker entsprechen. Ferner `MATRIX_HOMESERVER`,
   `MATRIX_SERVER_NAME`, `MATRIX_SSO_PROVIDER`, geheimes
   `MATRIX_ADMIN_TOKEN` und geschützte `MATRIX_ASSETS` konfigurieren.
4. Rechte-Abgleich-Cron im separaten Test-Worker konfigurieren, überwachen
   und Fehler alarmieren. Rechteentzug ist lokal sofort, Remote-Widerruf
   erst nach erfolgreicher Synapse-Bestätigung. Solange der Host offline
   ist, bleiben bestehende Remote-Tokens möglicherweise bis zum Abgleich
   nutzbar; kein falscher Erfolg wird angezeigt.
5. Mit endgültigem IdP die Login-/UIA-SSO-Kette, HTTPS/Proxy-Regeln,
   realen Safari-/iOS-/Android-Geräten, geräteübergreifende Verifizierung
   und Backup-Wiederherstellung end-to-end abnehmen. Chromium mit
   Smartphone-Viewport ist kein Nachweis echter iOS-/Android-Hardware.
   Keine produktiven Konten, Kundentexte oder Schlüssel in den Tests.

**Abschlussvalidierung:** 168/168 lokale Tests bestanden; vollständiger
Synapse-Test inklusive tatsächlicher Kontoanlage mit externer Zuordnung,
einzelnem Gerätewiderruf bei weiter gültigem anderem Gerätetoken, dauerhaftem
Rechteentzug, expliziter Reaktivierung sowie sämtlichen bisherigen E2EE-,
SAS- und Recovery-Tests bestanden. Echter Chromium-Headless-Test bei
393 × 852 CSS-Pixeln mit nativer WebAssembly/IndexedDB, Entsperrung,
Cookie-Sicherheitsattributen, Callback-Bereinigung, Geräte-Rechteentzug
und SUPERADMIN-Ansicht bestanden. Der Browser verwendet ausschließlich
interne Test-Origin-Routen zu einem temporären Loopback-Synapse, keine
produktive Infrastruktur. Kein Deployment.
