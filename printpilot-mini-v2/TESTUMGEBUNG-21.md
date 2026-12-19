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
