# PrintPilot Mini 2.1 – Modul 3: Bestellwesen, erste Ausbaustufe

Nur Entwicklungsbranch `feature/printpilot-mini-v2-1`. Geschützte Oberfläche `/purchases`, erreichbar über Produktionsplanung und Materiallager. Öffentliche Vorschau mit ausschließlich fiktiven Daten; keine echten E-Mails, keine Datenbank, keine persistenten Änderungen.

## Ablauf

1. Mindestbestand – aktueller Bestand – bereits offene Anforderungen/Bestellungen = noch ungedeckter Bedarf. Ein Bestellvorschlag kann höchstens diesen Bedarf anfordern; serverseitiger SQL-Guard verhindert doppelte automatische Vorschläge.
2. Admin oder USER erstellt Materialanforderung. Admin wählt einen zugeordneten Lieferantenartikel und gibt frei oder lehnt mit Grund ab.
3. Admin markiert die Bestellung als bestellt; dies dokumentiert die Bestellung intern, **versendet nichts**.
4. Admin erfasst Teil-/Vollwareneingang mit Menge und Lieferschein/Beleg. Die Referenz ist je Bestellung eindeutig (Groß-/Kleinschreibung egal). Revisionsprüfung verhindert stale/doppelte Übermittlung.
5. In einer SQLite-Transaktion wird automatisch ein Eingang in der bestehenden Lagerhistorie erzeugt, der Bestand erhöht, die offene Bestellmenge reduziert, der Status aktualisiert und ein Historieneintrag erstellt. Keine Überlieferung, kein negativer/offener Rest; keine direkte Löschung von Buchungen. Stornieren vor erster Lieferung mit Grund.

## Lieferanten und Konditionen

Lieferantenname, Kontaktperson, E-Mail, Telefon, Kundennummer und Notiz. Ein Lieferantenartikel verbindet genau einen Lagerartikel mit einem Lieferanten, inkl. Lieferantenartikelnummer, Netto-Einkaufspreis in EUR und Bezugsmenge in der Artikelspezifischen Lagereinheit (z. B. 85 EUR / 1000 Bogen). Preis in Cent; Mengen in Tausendsteln der Lagereinheit. Preis, Bezugsmenge, Lieferantenname und -artikelnummer werden zum Zeitpunkt der Freigabe als Momentaufnahme gespeichert. Mengeneinheit eines Lagerartikels ist gesperrt, sobald ein Lieferantenartikel oder ein offener Bestellvorgang darauf verweist.

Admin verwaltet Lieferanten, Konditionen, Statuswechsel und Bestellwareneingänge. USER darf eigene Materialanforderungen erstellen; USER und DISPLAY lesen den Status, jedoch keine Einkaufspreise oder Lieferantenkontaktdaten. DISPLAY hat keinen Schreibzugriff.

## Umfang und Grenzen

Erste Stufe: **je Vorgang ein Lagerartikel**. Mehrere Positionen/Sammelbestellungen, Bestell-PDF/E-Mail-Versand, automatische Bedarfsberechnung aus Aufträgen, Rücksendungen sowie Stornierung eines offenen Restes nach Teillieferung sind nachfolgende Ausbauschritte. Belegbuchungen aus dem Bestellwesen dürfen nicht erneut manuell im Lager gebucht werden. Die öffentliche Demo aktualisiert ihre eigenen fiktiven Materialbestände auf der Bestellseite; beim Neuladen oder Navigieren beginnen beide öffentlichen Seiten wieder mit ihren Musterdaten. Nur das geschützte Backend verwendet dieselbe dauerhafte D1-Datenbank für beide Module.

## Sicherheit und Tests

Migration `0006_purchasing.sql` legt neue Tabellen und Schutztrigger an; bestehende Artikel und Aufträge werden nicht verändert. **Nur** in separat eingerichteter 2.1-Test-D1 nach Migrationen 0001–0005 anwenden. Keine Remote-Migration in der öffentlichen Preview-Action. Lokale Integrationstests nutzen SQLite im Speicher und prüfen Vorschläge, Rechte, Preis-Momentaufnahme, Revisionen, doppelte Belege, Teil-/Vollwareneingang und atomare Bestandsfortschreibung. Reale Access-/D1-Mehrbenutzertests stehen vor Produktivfreigabe aus.
