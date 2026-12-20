# AdressManager · PrintPilot Mini 2.1

Der bestehende eigenständige AdressManager wurde aus seinem vorhandenen
Quellcode als eigenes PrintPilot-Modul integriert. Keine Neuentwicklung
seines Import-, Sortier-, Prüf- oder Exportverfahrens. Der ursprüngliche
Standalone-Build bleibt weiterhin möglich.

## Bedienung
- SUPERADMIN aktiviert den globalen Schalter **AdressManager** und vergibt
  das persönliche Modulrecht an Mitarbeiter. Das Modul ist standardmäßig
  global und individuell ausgeschaltet; SUPERADMIN erbt das globale Recht.
- DISPLAY-Konten erhalten auch bei einer fehlerhaften Grant-Zeile keinen
  Zugriff; bei Rollenwechsel zu DISPLAY wird das Recht dauerhaft entfernt
  und protokolliert.
- Im Hauptmenü der geschützten Timeline sowie auf der Startseite ohne
  Produktionsplanung erscheint der AdressManager, sofern berechtigt.
- Bestehender mehrstufiger Arbeitsablauf: Excel/CSV-Import, Felder, flexible
  Prioritäten, natürliche Hausnummern-/Straßensortierung, gerade/ungerade,
  unabhängige Originalprüfung, GiroCode/EPC-Prüfung, Datenvorschau, lokale
  Produktionspakete, InDesign-Variablen in UTF-16LE mit BOM und vorhandenes
  JSX-Hilfsskript. Die lokalen Auftragsprofile und die optional verschlüsselte
  Archivfunktion bleiben erhalten; keine neue automatische Datenveränderung.
- Die Oberfläche hat lediglich einen PrintPilot-Rücksprung und die
  Kennzeichnung der lokalen Datenverarbeitung erhalten.

## Daten- und Zugriffsschutz
- Keine Speicherung, kein Upload und keine Empfänger-/Zahlungsdaten-API
  in PrintPilot/D1. Dateiauswahl, Verarbeitung und Export laufen im Browser.
  Die einzige zusätzliche Netzabfrage überprüft den Modulzugriff (GET,
  keine Kundendaten). Die CSP erlaubt nur diesen Verbindungsendpunkt und
  lokale Ressourcen. Kein Cache der geschützten Worker-Antworten.
- Bei Sitzungs-/Rechteentzug oder fehlender Bestätigung verschwindet die
  Datenansicht und wird durch die Sperrseite ersetzt. Prüfung vor Mount,
  beim Sichtbarwerden und ungefähr alle zehn Sekunden im aktiven Browser;
  Browser können Hintergrundabfragen verzögern. Bereits exportierte
  Dateien oder bereits geladene Daten lassen sich nicht rückwirkend
  zuverlässig löschen.
- Die Excel-Bibliothek war ursprünglich npm-xlsx 0.18.5. Aktualisiert auf
  das offizielle, im Lockfile referenzierte SheetJS 0.20.3-Release
  (https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz), das die
  CVE-2023-30533 und CVE-2024-22363 adressiert. Der Datumstest verwendet nun
  dieselben Leseoptionen wie der tatsächliche Import; die unabhängige
  Prüfung der originalen Excel-Seriennummern und formatierten Werte sowie
  negativer Manipulationen bleibt bestehen. Kein Anspruch auf allgemeine
  Sicherheitsfreigabe beliebiger unbekannter Dateien.

## Geschützte Testbereitstellung (noch nicht ausgeführt)
- `npm ci --prefix adressmanager --ignore-scripts`
- `npm run --prefix adressmanager build:protected`
- Das erzeugt `adressmanager/dist-protected/worker-entry.mjs`, das die
  vier lokalen Browser-Artefakte direkt im Worker kapselt. Der bestehende
  `src/test-worker-21.js` empfängt unverändert den realen Access-Kontext
  und prüft Host, Testmarker, Identität, Rolle und Modulrechte vor jeder
  Seite/Datei. Kein Cloudflare Static-Assets-Router: dieser reicht laut
  offizieller Dokumentation `ctx.access` nicht an den User-Worker weiter
  (https://developers.cloudflare.com/workers/static-assets/routing/worker-script/).
  Diese Einschränkung ist auch bei der späteren Matrix-Auslieferung zu
  beachten; die Messenger-Logik wird hier nicht verändert.
- Das vorhandene, explizit aufzurufende Update-Skript baut den geschützten
  Einstieg, prüft die exakten isolierten Worker-/D1-/Access-Identitäten
  und ergänzt fehlende `adressmanager`-Spalten in den beiden Testtabellen
  mit Default 0, ohne Reseed. Zusätzliche Worker-Bindings (z. B. eine
  später tatsächlich konfigurierte Matrix-Instanz) führen vorsorglich
  zum Abbruch, damit keine Secrets oder anderen Bindings überschrieben
  werden. In diesem Fall ist ein geprüftes gemeinsames Deployment nötig.
- Der Testpfad /adressmanager/ und die Dateien dürfen nicht über eine
  öffentliche Vorschau oder ein separates öffentliches Asset-Hosting
  erreichbar werden. Die produktive Version 2.0 wird nicht geändert.
- Vor echter Nutzung: bestehende geschützte 2.1-Instanz explizit aktualisieren,
  Access- und Direktpfad-Schutz online nachprüfen, Modul für das Testkonto
  freigeben, Test mit fiktiven Daten und abschließende Abnahme.

## Validierung
- 170/170 PrintPilot-Node-Tests.
- 128/128 AdressManager-Node-Tests.
- 41/41 vorhandene AdressManager-Chromium-E2E-Tests inklusive manueller
  Sortierung, Hausnummernparität, Quellabgleich, GiroCode PNG-Rücklesung,
  Manipulations-/Archivtests, ZIP-Roundtrip und Desktop-/Mobil-Layout.
- Zusätzlicher tatsächlicher Chromium-Test gegen den generierten
  geschützten Worker: Import, Sortierung, ZIP-/UTF-16LE-Export, JSX-
  Download, kein Upload, Live-Rechteentzug. Sämtliche Daten fiktiv.
- Automatischer Test-Workflow ohne Cloud-Geheimnisse oder Deployment.

- Der vollständige echte Synapse-Regressionstest bleibt nach Ergänzung der
  Modulrechte ebenfalls bestanden.
