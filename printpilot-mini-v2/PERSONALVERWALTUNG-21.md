# Personalverwaltung · PrintPilot Mini 2.1

Getrenntes Modul nur in der geschützten 2.1-Testumgebung. Keine Mandanten, keine Änderungen an Produktion 2.0.

## Ablauf
- SUPERADMIN aktiviert das Modul global und vergibt individuelle Rechte.
- ADMIN mit Modulrecht richtet pro Mitarbeiter und Kalenderjahr Jahresurlaub, Resturlaub aus dem Vorjahr, reguläre Wochentage und arbeitsfreie/Feiertage ein.
- USER mit Modulrecht sieht nur das eigene Konto und beantragt eigenen Urlaub. ADMIN hat eine Übersicht über alle offenen Anträge, genehmigt oder lehnt ab. Ein Mitarbeiter kann offene eigene Anträge stornieren; eine genehmigte Abwesenheit storniert nur ADMIN.
- ADMIN kann Urlaub, Krankheit, Überstundenabbau, Schulung oder Sonderurlaub direkt erfassen. Es werden keine Diagnosen oder medizinischen Freitexte gespeichert.
- DISPLAY mit Modulrecht sieht ausschließlich die kompakten genehmigten Abwesenheiten in der Timeline, kein Urlaubskonto.
- Nur genehmigte Termine werden in der Wochen-/Tages-Timeline unter dem Tag angezeigt. Urlaub ist grün; die übrigen Typen sind für ADMIN farblich unterscheidbar. Nicht-Administratoren sehen fremde Nicht-Urlaubs-Abwesenheiten neutral als „Abwesend“. Jeder sieht die eigene Kategorie.
- Die Anzeige ist auch ohne Periodika unabhängig nutzbar, beeinflusst die Auftragsanzahl nicht und lässt sich filtern.

## Berechnung und Schutz
- Urlaubstage werden intern in halben Tagen gezählt; keine Rundungsfehler. Ein Halbtag gilt nur für ein Datum. Überlappungen (auch zwei Halbtage am selben Datum) werden vorsorglich abgewiesen. Anträge über den Jahreswechsel werden je Jahr aufgeteilt.
- Arbeitstage und Feiertage werden vom ADMIN pro Mitarbeiter/Jahr vorgegeben. Urlaubskonto = Jahresanspruch + Übertrag - genehmigte Urlaubstage. Offene Anträge werden separat ausgewiesen und reservieren das noch verfügbare Guthaben. Andere Abwesenheitsarten belasten den Urlaub nicht.
- Geänderte Arbeitstage/Feiertage dürfen bestehende aktive Buchungen nicht rückwirkend verändern; die API lehnt eine solche Änderung ab. Kein automatischer gesetzlicher Anspruch, keine automatische Übertragung oder Verfallsberechnung, keine automatische Kapazitätszuweisung.
- Revisionsprüfung verhindert parallele Überschneidungen und Überbuchungen. Änderungsakteur und Zeitpunkt werden in der Antragshistorie gespeichert, nicht im allgemeinen Auftrags-Audit. Timeline-API gibt nur Datum, Kürzel, freigegebene Kategorie und Halbtag aus.
- Neue Testspalten standardmäßig deaktiviert. Personal-Daten werden separat in test_personnel auf der verifizierten Test-D1 gespeichert. Keine Produktionsmigration.

## Prüfungen
Automatisierte Tests: Modulrechte, Rollen, Datenschutz, Feiertage/Arbeitswoche, ganz/halb, Antrag/Freigabe/Ablehnung/Storno, Konflikte, Jahreswechsel, Budget, Timeline zusammen mit Periodika und ohne Periodika; Regressionssuite. Browserprüfung auf dem geschützten Teststand mit einer Musterperson bzw. Musterwerten.
