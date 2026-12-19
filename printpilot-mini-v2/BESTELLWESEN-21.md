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

## Sammelbestellungen und druckbare Bestelldokumente

- Admin bündelt 2–30 bereits freigegebene, noch ungebündelte Positionen **desselben Lieferanten** im Tab Sammelbestellungen. Bestehende Einzelanforderungen bleiben erhalten; es entsteht kein zusätzlicher Materialbedarf.
- Jede Sammelbestellung erhält eine SB-Nummer. Lieferantenanschrift, Kundennummer, optionale Lieferanschrift, Bestellhinweis, Artikelbezeichnung und technische Artikelmerkmale werden eingefroren; Preise und Bezugsmenge stammen aus der jeweiligen Freigabe. Die Auswahl wird in einer einzigen atomaren SQL-Operation validiert und gespeichert. Geänderte Revisionen, fremde Lieferanten und Doppelzuordnungen werden abgewiesen.
- Das A4-Bestelldokument enthält Positionen, Lieferantenartikelnummern, Mengen, Netto-Preis je Bezugsmenge, gerundete Positionsbeträge und Nettosumme. Druck oder PDF-Speicherung erfolgt über den Browser. Entwürfe, Stornos und öffentliche Musterdokumente sind gekennzeichnet. Die Einzelbestellansicht bietet ebenfalls ein Dokument, mit Artikelbezeichnung aus aktuellem Materialstamm.
- Das gemeinsame Markieren als bestellt aktualisiert alle Positionen atomar und schreibt die Ereignisse. Teillieferungen und vollständige Lieferungen werden weiterhin **pro Position** gebucht; Sammelstatus ergibt sich aus den Positionen. Ein Beleg kann mehrere Positionen einer Lieferung abdecken, jedoch nicht doppelt dieselbe Position.
- Nur Admin darf bündeln, drucken und die Sammelbestellung als bestellt markieren oder vor der ersten Lieferung komplett stornieren. USER und DISPLAY lesen Status ohne Einkaufspreise und Adressen. Keine echten Bestellungen werden versendet.

## Umfang und Grenzen

Sammelbestellungen werden aus bereits freigegebenen Positionen gebildet. Keine echte E-Mail-Übermittlung, keine automatische Auftragsbedarfsberechnung, keine Rücksendungen und keine Stornierung der Restmenge nach erfolgter Teillieferung. Die Anschriften sind optional; die echte Firmenadresse ist nicht vorkonfiguriert. Das Dokument wird im Browser gedruckt bzw. als PDF gespeichert, nicht serverseitig als PDF archiviert. Belegbuchungen aus dem Bestellwesen dürfen nicht erneut manuell im Lager gebucht werden. Die öffentliche Demo aktualisiert ihre eigenen fiktiven Materialbestände auf der Bestellseite; beim Neuladen oder Navigieren beginnen beide öffentlichen Seiten wieder mit ihren Musterdaten. Nur das geschützte Backend verwendet dieselbe dauerhafte D1-Datenbank für beide Module.

## Sicherheit und Tests

Migration `0006_purchasing.sql` legt neue Tabellen und Schutztrigger an; bestehende Artikel und Aufträge werden nicht verändert. **Nur** in separat eingerichteter 2.1-Test-D1 nach Migrationen 0001–0005 anwenden. Keine Remote-Migration in der öffentlichen Preview-Action. Lokale Integrationstests nutzen SQLite im Speicher und prüfen Vorschläge, Rechte, Preis-Momentaufnahme, Revisionen, doppelte Belege, Teil-/Vollwareneingang und atomare Bestandsfortschreibung. Reale Access-/D1-Mehrbenutzertests stehen vor Produktivfreigabe aus.

Migration `0007_purchase_groups.sql` ergänzt die Lieferantenanschrift und legt Sammelbestellungen, unveränderbare Zuordnungen und atomare Statuswechsel an. Nur auf die getrennte 2.1-Test-D1 nach Migration 0006 anwenden. Keine Remote-Migration aus der öffentlichen Demo-Veröffentlichung. Die Integrationstests prüfen zusätzlich die vollständige Rückabwicklung fehlerhafter Gruppierungen, Adress-/Preis-Momentaufnahmen, Rollen, Statuswechsel, Teilwareneingänge sowie Rundung der Nettobeträge.
