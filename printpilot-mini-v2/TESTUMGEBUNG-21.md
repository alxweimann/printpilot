# PrintPilot Mini 2.1 – isolierte Testumgebung und Modulverwaltung

Nur Entwicklungsbranch `feature/printpilot-mini-v2-1`. Neuer Worker
`printpilot-mini-v21-test`, neue EU-D1 `printpilot-mini-v21-test-d1`.
Die öffentliche Vorschau und alle 2.0-/Produktivressourcen bleiben getrennt.

## Freigabe und Rechte

Nur eine ausdrücklich bestätigte E-Mail in dem GitHub-Environment-Secret
`PP21_SUPERADMIN_EMAIL` darf den initialen SUPERADMIN erhalten. Keine Passwörter
oder Tokens in Repository, Workflow-Eingaben oder Chat. Die bestehende
ADMIN-Rolle allein reicht nicht aus. Das Kürzel AW ist für den ersten Benutzer
vorgesehen. Ohne bestätigte Identität bleiben Worker-URL und Versions-URLs aus.

Die dedizierte Workflow-Datei prüft den Branch, neue Ressourcennamen, bestehende
Access-Policy (nur lesend), die neue EU-D1, Muster-Seeds, Worker-Identität und
Access-Ziel. Aktivierung nach dem dunklen Bootstrap: Die beiden exakten neuen IDs sind
in der dedizierten Workflow-Datei fest hinterlegt. Nur eine Änderung dieser
Datei im Entwicklungsbranch oder ein manueller Lauf kann die Aktivierung auslösen;
der Provisioner verweigert bereits aktive oder nicht bestätigte Ressourcen.
Bei Teilfehlern keine Ressourcen löschen oder überschreiben: erst Identitäten,
Bindings und Access-Policys kontrolliert prüfen.

## Modulverwaltung

`/settings` ist ausschließlich für SUPERADMIN; Einstellungen werden in
der isolierten D1 gespeichert und revisionsgesichert protokolliert.
Schalter: Produktionsplanung, Auftragskommentare, Materiallager, Bestellwesen,
Messenger-Pilot. Produktionsplanung/Kommentare und Materiallager/Bestellungen
haben Abhängigkeiten. Die Oberfläche schaltet erforderliche Eltern beim
Aktivieren mit ein beziehungsweise abhängige Module beim Deaktivieren aus;
die API weist inkonsistente Zustände ab. Messenger-Oberfläche optional, API
bleibt aufgrund des nicht freigegebenen Sicherheitskonzepts gesperrt.

Ausgeschaltete Modul-Endpunkte geben nach Authentifizierung 403 zurück.
Daten werden nicht gelöscht; bereits laufende Anfragen können noch abschließen.
Das gemeinsame Audit-Protokoll ist bei deaktivierten Fachmodulen eingeschränkt.
Die Modulverwaltung bleibt immer zugänglich. Neue Module müssen explizit in die
serverseitige Routenzuordnung aufgenommen werden. Keine Anwendung dieser
Test-Seeds auf bestehende Datenbanken. Echte Kundendaten sind in dieser Phase
nicht zulässig.

## Authentifizierter Praxistest am 19.12.2026

Mit dem einzigen freigegebenen SUPERADMIN-Konto in der geschützten Umgebung:
- Timeline: drei Musteraufträge, HINWEIS, Weiterverarbeitung. Schritt abgehakt,
  nach Seitenreload erhalten, wieder zurückgesetzt. Kommentar gespeichert und
  nach Modulabschaltung/Wiederfreigabe über API erneut gelesen.
- Modulverwaltung: alle fünf Module deaktiviert, Null-Modul-Startseite und
  direkte Seiten/API-Zugriffe abgewiesen, ursprüngliche fünf Schalter wiederhergestellt.
- Materiallager: Test-Laminat 12 m → 13 m → 12 m; Beleg, Kürzel, Zeit in Historie.
- Bestellwesen: eindeutig fiktive Position B-830A2787DF0A (1 m) angefordert,
  freigegeben, intern bestellt und geliefert; Bestellwareneingang automatisch
  im Lagerjournal. Testgegenbuchung stellt 12 m wieder her.
  Keine E-Mails/externen Bestellungen; Historie und Musterkommentar bleiben
  als Prüfnachweis erhalten.
- Messenger-Oberfläche erreichbar, Nachrichtenzugriff wie vorgesehen gesperrt.

Befund/Korrektur: Der Kommentarabruf erhielt bei erstem Öffnen einen noch
nicht eingebundenen Feed. Übergabe des konkreten DOM-Knotens und Schutz vor
veralteten Antworten; Uhrzeit in Weiterverarbeitung konsistent Europe/Berlin;
sichtbares Lieferdatum und eigenständiges FIX-Zeichen. Regressionstests ergänzen
die bisherigen 98 Tests.

Code-Update: dedizierter Workflow für 2.1 nur per expliziter Änderung der
Workflow-Datei auf Entwicklungsbranch (oder manueller Lauf).
Der Update-Provisioner verifiziert vorher/nachher exakte Worker-/D1-IDs, Marker,
einzelnen SUPERADMIN und Access-Destination/Policy. Kein Seeding, keine Migration,
keine Benutzer-/Policyänderung. Bei fehlgeschlagener Nachprüfung Test-Route schließen.

## Individuelle Benutzer-Modulrechte
Die SUPERADMIN-Modulverwaltung besitzt die zwei Ansichten "Globale Module" und
"Benutzerrechte" (`/settings/users`). Globale Konfiguration × persönliche
Freigabe × vorhandene Rolle bestimmt den effektiven Zugriff. Zugriff auf alle
global aktiven Module wird ausschließlich dem SUPERADMIN automatisch vererbt;
neue Nicht-SUPERADMIN-Konten starten ohne Rechte. Eine globale Sperre löscht
keine individuellen Freigaben. Produktionsplanung ist Voraussetzung für
Kommentare, Materiallager für Bestellungen. DISPLAY bleibt auch bei
Freigaben schreibgeschützt und erhält keinen Messenger-Zugriff. Der
Messenger-Server bleibt weiterhin aus Sicherheitsgründen gesperrt.

Berechtigungen werden revisionsgesichert und mit Audit-Eintrag gespeichert.
SUPERADMIN ist nicht über die Zuweisung sperrbar; andere Rollen dürfen weder
Benutzerrechte lesen noch ändern. Gesperrte Seiten und APIs verweigern Zugriff.
Inaktive Accounts sind nicht bearbeitbar. Die bestehende Cloudflare-Access-Liste
bleibt unverändert; weitere Benutzer müssen separat eingerichtet werden.

Die additive Tabelle `test_user_module_grants` wird ausschließlich nach
Überprüfung der exakten isolierten EU-D1, des Testmarkers und der Single-Owner-
Access-Policy angelegt. Keine alten Datenbanken, kein Seeding und keine
Anlage zusätzlicher Benutzer. Tests nutzen ausschließlich lokale fiktive Konten.

## Benutzerverwaltung (nur SUPERADMIN)
`/settings/accounts` und `/api/v2/test/accounts`: Benutzer anhand ihrer
Cloudflare-Access-Mailadresse anlegen, eindeutiges Kürzel (2–4 ASCII
Buchstaben/Ziffern) und ADMIN/USER/DISPLAY festlegen, aktivieren/deaktivieren,
revisionsgesichert speichern und letzte Änderungen einsehen. Neue Konten
werden immer inaktiv und ohne Modulfreigaben angelegt. Email ist der
unveränderliche Identitätsschlüssel; keine Löschung, keine Passwörter, keine
Einladung und keine Änderung von Cloudflare Access. Der SUPERADMIN ist gegen
Änderungen und Herabstufung geschützt. Deaktivierung verweigert weitere
Anfragen, auch bei einer noch bestehenden Access-Sitzung, und erhält Daten
sowie Modulfreigaben. Wechsel zu DISPLAY widerruft eine bestehende
Messenger-Freigabe atomar mit Audit; Rollenänderungen und
Kontostatusänderungen haben keine Auswirkung auf andere Konten.
Konto- und Rechteprotokolle sind nur für den SUPERADMIN bestimmt.
Der Link "Module zuweisen" wählt das aktive Konto direkt in den Benutzerrechten.

Die Testumgebung bleibt weiterhin durch die bestehende Single-Owner-Access-
Policy geschützt. Weitere Personen dürfen erst nach einer ausdrücklich
freigegebenen, separaten Access-Konfiguration tatsächlich einloggen. Keine
weiteren Live-Konten werden bei der Veröffentlichung erstellt. Der
Update-Provisioner verifiziert weiterhin genau einen SUPERADMIN und die
unveränderte Single-Owner-Access-Policy, erlaubt aber vorbereitete PrintPilot-
Konten in der isolierten Test-D1. Es wird keine neue Migration benötigt.
