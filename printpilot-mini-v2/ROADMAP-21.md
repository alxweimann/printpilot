# PrintPilot – Erweiterungs-Roadmap 2.1 und darüber hinaus

Stand: 20. Dezember 2026

## Verbindliche Grundlage

- Bestehende Produktionsplanung im freigegebenen Dark-Timeline-Design beibehalten.
- Bestehende Version 2.0, produktive Worker und echte Kundendaten nicht verändern.
- Entwicklung ausschließlich im Entwicklungsbranch `feature/printpilot-mini-v2-1`.
- Neue Module mit globalen SUPERADMIN-Schaltern, individuellen Benutzerfreigaben und serverseitiger Berechtigungsprüfung integrieren.
- Testumgebung und öffentliche Vorschau mit Musterdaten betreiben; geschützte Testumgebung getrennt halten.
- Neue Funktionen automatisiert testen und dokumentieren.

## Bisher festgelegte Reihenfolge

1. Auftragskommentare.
2. Materiallager.
3. Bestellwesen.
4. Verschlüsselter Mitarbeiter-Messenger (Versand erst nach Sicherheitsfreigabe).

Weitere bereits geplante Ausbaustufen: Personalverwaltung, Periodika/wiederkehrende Aufträge und erweiterte Maschinen- und Kapazitätsplanung. Benutzer- und Modulverwaltung für SUPERADMIN ist in der geschützten 2.1-Testumgebung vorhanden.

## Verbindlich ergänzte spätere Erweiterungen

### Adressmanager

Der bestehende PrintPilot-Adressmanager für variable Daten und Lettershop wird später als eigenständiges integriertes Modul aufgenommen. Die vorhandenen Funktionen und bewährten Arbeitsabläufe sollen erhalten bleiben; vor Umsetzung den aktuellen Adressmanager und dessen tatsächlichen Funktionsstand prüfen.

Vorgesehener Umfang aus der bisherigen Projektarbeit:
- Excel-/CSV-Import, Bereinigung, Dublettenprüfung und Adressaufbereitung.
- Anrede/Familienanrede, konfigurierbare Sortierung, Hausnummern gerade/ungerade, fortlaufende Nummerierung.
- Export für Adobe InDesign Data Merge/Datensatz-Zusammenführung, inklusive passender Feldnamen und Codierung.
- Unterstützung vorhandener GiroCode-Funktionen und Lettershop-Workflows.
- Zugriff ausschließlich für ausdrücklich freigeschaltete Benutzer. Bei personenbezogenen Adressdaten Datenschutz, Löschkonzept, Zugriffsschutz und sichere Verarbeitung vor produktiver Integration klären.

### InDesign-Tools und Downloads

Ein eigener Downloadbereich für die vorhandenen PrintPilot-InDesign-Skripte und zukünftige Plugins, unter anderem QR-Generator, GREP Cleaner und Blank Page Inserter. Die tatsächlichen freigegebenen aktuellen Dateien und Versionen vor Veröffentlichung prüfen; Skripte und Plugins technisch unterscheiden.

- Übersicht mit Name, Funktion, Versionsstand und kompatiblen InDesign-Versionen.
- Download der jeweiligen freigegebenen Datei (z. B. JSX bzw. Plugin-Paket), mit Installationsanleitung und Versionshinweisen.
- Einzelne freigegebene Versionen nachvollziehbar bereitstellen; keine automatische Installation.
- Downloadbereich als eigenständig schaltbares Modul, einschließlich serverseitiger Berechtigungen bei den Downloads.

Die beiden Erweiterungen sind verbindlich für später vorgemerkt. Ihre genaue Umsetzungsreihenfolge und Freigabe zur produktiven Verarbeitung werden beim jeweiligen Entwicklungsstart festgelegt. Diese Roadmap ist keine Implementierung der zusätzlichen Module.

### Kalkulation und Angebotserstellung

Verbindliche Designvorgabe: **Vorne möglichst einfach, im Hintergrund leistungsfähig.** Keine überladene ERP-Oberfläche, keine unnötigen Pflichtfelder oder Untermenüs. Ein kompakter, dunkler, gut lesbarer Kalkulationsdialog in der etablierten PrintPilot-Gestaltung mit sinnvollen Voreinstellungen.

- Ein zentraler Arbeitsbereich: Produkt, Endformat, Auflage, Papier/Material, Farbigkeit, Druckmaschine und Weiterverarbeitung; nur produktrelevante Felder anzeigen.
- Automatische Nutzen- und Druckbogenberechnung inklusive Makulatur, Klick- bzw. Maschinenkosten, Papier-/Materialkosten aus dem Materialstamm sowie Einrichtungs- und Weiterverarbeitungskosten.
- Zentrale Verwaltung der Kalkulationsgrundlagen und individuell einstellbarer Gewinnaufschlag. Keine wiederholte Eingabe von Stammdaten je Auftrag.
- Transparente Herstellkosten und Netto-Verkaufspreis; Beispielbeträge aus Entwürfen sind keine verbindlichen Tarife.
- Produktgruppen: Flyer/Folder, Broschüren, Visitenkarten, Briefpapier, Plakate, Aufkleber, Großformatdruck und freie Kalkulation.
- Workflow: Kalkulation → Angebot → Produktionsauftrag. Bereits erfasste Daten übernehmen, langfristig daraus Materialbedarf und Produktionszeiten ableiten.
- Modulfreigaben und serverseitige Rechte wie bei den bisherigen Modulen; tatsächliche Preise, Kundendaten und Kalkulationsgrundlagen geschützt halten.

Zuerst die einfache Kernkalkulation entwickeln und testen, danach Angebotserstellung und Übergabe an die Produktionsplanung ergänzen. Die Details der Rechenlogik und realen Maschinen-/Materialparameter werden bei der Umsetzung festgelegt. Diese Ergänzung ist eine Planungsvorgabe, keine bereits implementierte Funktion.
