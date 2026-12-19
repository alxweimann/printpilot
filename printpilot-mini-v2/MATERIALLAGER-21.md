# PrintPilot Mini 2.1 – Modul 2: Materiallager

Nur Entwicklungsbranch `feature/printpilot-mini-v2-1`.

## Oberfläche und Rechte

- Unter `/materials`, erreichbar über „Materiallager“ in der bestehenden Timeline; Rückweg über „Produktionsplanung“.
- Übersicht, Suche nach Artikelnummer, Name, Lagerort, Kategorie- und Bestandsfilter.
- Warnung bei Bestand ≤ Mindestbestand, separater Status bei 0 Bestand.
- Administrator: Artikelstammdaten anlegen/bearbeiten, Warenbewegungen buchen.
- USER: Artikel und Historie lesen, Wareneingänge/Entnahmen buchen.
- DISPLAY: nur lesen.
- Die Demo startet mit erfundenen Daten und Admin-Bedienmöglichkeiten. Jede Änderung bleibt ausschließlich im Speicher der geöffneten Materiallagerseite und verfällt beim Neuladen/Verlassen. Es gibt keine öffentliche JSON-API und keine Datenbankbindung.

## Datenmodell und Integrität

- `materials`: stabile UUID, eindeutige Artikelnummer, Bezeichnung, Kategorie, Lagerort, Einheit, Bestand, Mindestbestand, Revision.
- Artikel beginnen bei 0. Anfangsbestände werden als Wareneingang gebucht, nicht direkt eingetragen.
- Mengen werden exakt in Tausendsteln der Einheit als Ganzzahl gespeichert; Bogen, Stück, Rollen, Packungen und Kartons nur ganzzahlig. Die Mengeneinheit ist nach der ersten Warenbewegung nicht mehr editierbar, damit die Historie konsistent bleibt.
- `material_movements`: unveränderliche Historie (Richtung, Menge, resultierender Bestand, Einheit, Bemerkung, Benutzer, Zeitstempel). UUID des Artikels ermöglicht die spätere Zuordnung zu Bestellpositionen. Die Buchung und Bestandsänderung erfolgen atomar mittels SQLite-Trigger. Revisionsprüfung verhindert Buchung auf veraltetem Bestand. Negative Bestände sind ausgeschlossen.
- Stammdatenänderungen werden zusätzlich in `audit_log` protokolliert.
- Die Historie zeigt 50 Bewegungen pro Seite, ältere Einträge sind nachladbar. Die Übersicht lehnt >2.000 Artikel sichtbar ab statt unbemerkt abzuschneiden.
- Keine Artikel-/Bewegungslöschung, keine Lieferanten-/Bestellpositionen oder automatische Bestandsberechnung aus Aufträgen in dieser ersten Ausbaustufe.

## Geschützte Endpunkte

- `GET /api/v2/materials`
- `POST /api/v2/materials` (Admin)
- `GET /api/v2/materials/:id`
- `PUT /api/v2/materials/:id` (Admin, revision)
- `GET /api/v2/materials/:id/movements?before=...`
- `POST /api/v2/materials/:id/movements` (Admin/USER, revision)

Alle Schreibzugriffe erfordern JSON und den vorhandenen Schutzheader. Der Autor einer Warenbewegung wird ausschließlich aus dem authentifizierten Konto übernommen. Artikeleingaben: sku, name, category, location, unit, minimum (Zahl oder Dezimalstring). Bewegung: direction (in/out), quantity, note, revision.

## Test- und Veröffentlichungsgrenze

`npm test` nutzt für das neue Lager eine lokale SQLite-In-Memory-Datenbank mit den vier Migrationen. Keine Cloudflare-D1-Datenbank wird dabei verändert.

Die Migration `0004_materials.sql` darf **ausschließlich** in einer neuen, separat eingerichteten, geschützten 2.1-Testdatenbank mit 0001–0003 ausgeführt werden. Nicht den 2.0-Worker, dessen Wrangler-Konfiguration, den älteren Produktionsworker oder dessen Daten verwenden. Es ist noch ein kontrollierter D1-/Access-Mehrbenutzertest nötig, insbesondere für parallele Buchungen und die tatsächliche Access-Identität vor einer produktiven Freigabe.

Die öffentliche Preview-Action führt Tests aus und veröffentlicht ausschließlich den DB-losen Demo-Worker `printpilot-mini-v21-preview`. Keine Remote-Migration oder produktive Veröffentlichung wird dadurch ausgelöst.

## Ausbau für den Druckereialltag

Migration `0005_material_details.sql` ergänzt ausschließlich neue Spalten. Vorhandene Artikel, Bestände, Revisionen und Bewegungen bleiben erhalten. Sie benötigt Migration 0004 und darf ebenfalls nur in der separaten, geschützten 2.1-Test-D1 ausgeführt werden.

- Optionale Materialstammdaten: Hersteller/Marke (`manufacturer`), Format/Abmessungen (`format`), ganzzahlige Grammatur 1–2.000 g/m² (`grammage`, null möglich), Materialnotiz (`notes`). Die Suche und Detailansicht berücksichtigen diese Daten. Alte Editoren, die die neuen Felder nicht mitsenden, überschreiben sie nicht.
- Bei Beständen unter Mindestbestand zeigt die Übersicht die konkrete Fehlmenge in der Artikelspezifischen Einheit (Differenz, noch kein Bestellvorschlag).
- Warenbewegungen erhalten optional einen strukturierten Beleg-/Auftragsbezug (`reference`). Dies ist vorerst ein manuell erfasster Text, keine Verknüpfung zu einem Auftrag oder einer Bestellung.
- **Inventurkorrektur (nur Admin):** über die vorhandene Bewegungs-API mit `direction: "count"`, `quantity` = tatsächlich gezählter Bestand, `note` = Pflicht-Korrekturgrund, `revision` = zuvor geladene Version. Der Ist-Bestand darf null sein. Nur die Differenz wird atomar als typisierte Bewegung `kind: "inventory"` mit gezähltem Wert `counted_milli` gespeichert. Bei gleicher Menge wird bewusst keine falsche Null-Bewegung erzeugt; es handelt sich noch nicht um ein eigenes Inventurprotokoll für Null-Differenzen oder Inventurlisten.
- USER und DISPLAY können keine Inventurkorrekturen durchführen. USER darf unverändert normale Ein-/Ausgänge buchen. Der öffentliche Demo-Modus bietet weiterhin temporäre Admin-Bedienung mit erfundenen Daten.
- Tests prüfen auch die Migration von bereits vorhandenen Lagerdaten, Teildifferenzen, Korrektur auf null, Pflichtgrund, Rollen und Revisionskonflikte. Eine echte Remote-Migration ist nicht Teil dieses Entwicklungsschritts.
