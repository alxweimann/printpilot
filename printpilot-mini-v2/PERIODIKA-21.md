# Periodika · PrintPilot Mini 2.1

Nur für die geschützte 2.1-Testumgebung, nicht für Version 2.0 oder die öffentliche Vorschau.

## Bedienung
- SUPERADMIN schaltet Periodika global ein und erteilt individuelle Modulrechte. Standard: aus. Display liest, USER ändert Erledigt-Status, ADMIN verwaltet Serien und Termine.
- Unter Periodika Serienname, Kunde, Notizen, Startmontag, Wochenintervall (1–52) sowie Wochentag, Wochenoffset und Uhrzeit der drei Termine eingeben.
- Datenanlieferung, Korrekturabzug und Fertigstellung müssen chronologisch sein. Termine können über Wochen hinweg liegen. Feiertage/Sperrtage werden pro Serie manuell als Datum eingetragen; es gibt keine automatische Verschiebung.
- Die geschützte Timeline zeigt Periodika an den jeweiligen Tagen (einschließlich Wochenende), getrennt von Auftragskapazität. Farben: blau, violett, grün; orange bei Feiertagswarnung, rot bei Verzug. Filter und Link zur einzelnen Ausgabe.
- Ausgabe öffnen: Termine nur dieser Ausgabe ändern, auslassen/wieder aufnehmen, Status für Lieferung, Korrektur, Druckfreigabe und Fertigstellung setzen. Beim Status werden Benutzer und Zeitpunkt gespeichert.
- Serie bearbeiten: gesamte Serie oder ab ausgewählter Ausgabe; individuell gespeicherte Ausgaben bleiben erhalten. Pause blendet Ausgaben aus, Fortsetzen stellt sie wieder her. Ende ab einem Montag begrenzt die Serie; Ende kann aufgehoben werden. Serien werden nicht gelöscht.
- Keine automatische Maschinenbelegung oder Auftragserstellung. Keine Mandanten.

## Daten und Betrieb
Persistenz in der isolierten Test-D1-Tabelle test_periodicals. Revisionsprüfung verhindert unbeabsichtigtes Überschreiben paralleler Änderungen. Neue Freigabespalte in Test-Modulkonfiguration und Test-Benutzerrechten. Bestehende Testdaten bleiben unverändert. Das Bootstrap- und Update-Skript legen die zusätzlichen Tabellen/Spalten ausschließlich für die dedizierte, vorher überprüfte Test-D1 an. Keine Produktionsmigration.

## Prüfungen
`npm test`: Serienmodell, Wiederholungs-ID, Wochenüberlappung, Feiertag, ungültige Daten, Rechte, Status, individuelle Änderung, Pause, Auslassen, Ende, Änderung ab Ausgabe, Einbindung in Timeline, keine Kartenalternative in der geschützten 2.1-Ansicht und Regressionstests. Ein echter Browser- und Live-Test nach dem geschützten Deployment bleibt separat erforderlich.
