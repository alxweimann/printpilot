# PrintPilot PDF Studio – Phase 1

Unabhängiger, lokaler PDF-Geometriekern. Der produktive PrintPilot-Worker bleibt unverändert.

## Start

    cd pdf-studio
    python -m pip install -r requirements.txt
    python -m unittest -v
    python cli.py beispiel.pdf --target-mm 210 297

Die CLI gibt JSON mit Seitenanzahl, effektiven PDF-Boxen, physischen Maßen in mm,
Rotation, UserUnit, Box-Abständen und optionalem Formatvergleich aus. Rückgabecode
0 = keine Geometriehinweise, 1 = Geometriehinweise, 2 = Eingabefehler.
Standardtoleranz: ±0,25 mm pro Dimension. Zielmaße beziehen sich auf die angezeigte
Seitenausrichtung. Fehlende Trim-/BleedBox werden als solche gemeldet. Die
vorgeschlagenen Koordinaten sind in unrotierten PDF-Koordinaten angegeben.

## Grenzen

- Rein lesende Prüfung, keine Änderung der Datei, kein Freigabevermerk.
- Box-Abstände beweisen nicht, dass die Druckgrafik den Beschnitt ausfüllt.
- Noch keine PDF/X-, Font-, Farb-, Auflösungs- oder Inhaltsprüfung.
- Für den lokalen lesenden Adapter wird pypdf verwendet; die spätere
  Korrektur-Engine kann separat auf qpdf/pikepdf aufbauen.
- Nur für lokale vertrauenswürdige Testdateien. Ein späterer Server benötigt
  isolierte Worker, Laufzeit-/Speicherlimits, sichere Uploads und Berechtigungen.
- Nächste Schritte: isolierter PDF-Dienst, Viewer, Preflight-Regelprofile,
  protokollierte Korrekturen, Farbmanagement, Beschnitt und Ausschießen.

## Lokaler Viewer und PDF-Dienst

Zusätzlich zur CLI stehen ein lokaler HTTP-Dienst und eine browserbasierte Oberfläche bereit.
Installiere Poppler (`poppler-utils` unter Debian/Raspberry Pi OS; `brew install poppler` unter macOS).
Dann:

    python service.py

Öffne anschließend http://127.0.0.1:8765 im Browser. Der Dienst bindet absichtlich
nur an die Loopback-Adresse. PDF öffnen oder hineinziehen, Seiten wechseln,
Rahmen ein-/ausblenden, Zielformat wählen und prüfen. Vorschau: PNG mit maximal
1600 Pixeln Kantenlänge aus Poppler, keine verbindliche Farb- oder Überdrucksimulation.
Der Medienrahmen ist die Bezugsfläche, die Boxen werden einschließlich Rotation
und nicht-null Seitenursprung überlagert. Bei abweichendem Seitenverhältnis wird
auf die Box-Überlagerung verzichtet. Keine PDF-Änderung oder Dateispeicherung
über die Dauer des Requests hinaus; die Browser-Datei wird je Auftrag erneut übertragen.

### Tests

    python -m unittest -v
    node --test test_overlay.mjs

Optionaler Browser-End-to-End-Test (separat Playwright und Chromium installieren):

    python browser_test.py

`CHROMIUM_PATH` kann auf eine passende Chromium-Installation zeigen. Der
Browser-Test kann erst in einer Umgebung mit funktionsfähigem Chromium laufen.

### Entwicklungsgrenze

Der Dienst begrenzt Uploads auf 100 MiB, gleichzeitig laufende Verarbeitung auf
zwei Aufträge und einzelne PDF-Unterprozesse auf 30 Sekunden. Das ist noch kein
Produktivserver oder Sandbox für unvertrauenswürdige PDFs. Container-Isolation,
Speicherlimits, zuverlässige Job-Warteschlange, Authentifizierung und persistente
Dateiverwaltung folgen separat. Nicht per Tunnel oder Portfreigabe veröffentlichen.

## Phase 2: Teil-Preflight für Offset und Digitaldruck

    python cli.py beispiel.pdf --profile offset --target-mm 210 297
    python cli.py beispiel.pdf --profile digital

Im Viewer kann das Prüfprofil ausgewählt werden. Startwerte (betriebliche
Vorschläge, keine PDF/X- oder Ghent-Normgrenzen): Offset 300 ppi, Digital 250 ppi,
1-Bit-Graubilder/Bildmasken 600 ppi, Beschnittrahmen jeweils 3 mm. RGB im Offset
wird als Warnung, im Digitaldruck als Info gemeldet. Später werden die Profile
benutzerdefiniert und maschinen-/papierbezogen konfigurierbar.

Der Scanner untersucht verwendete Farboperatoren, Schriftressourcen und
Bild-XObjects (inklusive rekursiver Form-XObjects sowie CTM/UserUnit). PPI-Werte
sind entlang der Bildachsen berechnet; das ist keine vollständige RIP-Analyse.
Er meldet erkannte Sonderfarben, RGB, fehlende Schriftdateiverweise, niedrige
Auflösung, Transparenz-/Überdruckzustände und vorhandene Output Intents.
Ein eingebetteter Schriftdateiverweis bzw. ICC-Profilverweis beweist noch keine
Gültigkeit der jeweiligen Datei. Unbenutzte Ressourcen sind keine Befunde.

**Keine Druckfreigabe:** komplexe Patterns, Shadings, Inline-Bilder, Annotations-
und Maskeninhalte werden noch nicht vollständig analysiert. Schriftprogramme,
Glyphen, ICC-Profile, tatsächliche Überdruckwirkung und Transparenzverrechnung
werden nicht validiert. PDF/X-Konformität, Gesamtfarbauftrag und echter
Bildbeschnitt sind ausdrücklich `not_checked`. Prüfresultate enthalten getrennte
Coverage- und Fehler-/Warnungsfelder. Keine Dateiänderung.

## Konfigurierbare Prüfprofile, Objektliste und Korrekturplanung

Die Grenzwerte für Bildauflösung (Farbe/1-Bit), Box-Beschnitt, Formattoleranz und
Befundstufen der unterstützten Regeln lassen sich anpassen. Im Viewer werden
Profil-Einstellungen bei ausdrücklichem Speichern pro Profil lokal im Browser
gesichert (keine PDFs oder Prüfergebnisse im Local Storage). Die CLI akzeptiert:

    python cli.py beispiel.pdf --profile offset --profile-settings '{"image_ppi": 280, "bleed_mm": 2, "levels": {"LOW_IMAGE_RESOLUTION": "error"}}' --tolerance-mm 0.25 --target-mm 210 297

Regelstufen sind `info`, `warning`, `error`; zwingende Analyse-/Geometriehinweise
sind nicht frei abschaltbar. Objektmeldungen bleiben Teilprüfungen, unabhängig
von ihrer Einstufung. Jede erkannte Bildplatzierung, Text- und Vektor-Maloperation
bekommt eine positionsbezogene ID aus Seite, Form-Aufruf und Operatorindex.
Bildplatzierungen enthalten die vier Eckkoordinaten, die tatsächlichen
PPI-Werte und den Bildfarbraum; Auswahl im Viewer markiert den umschließenden
Rahmen der Platzierung (nicht den effektiven, ggf. geclippten Bildinhalt).
Text- und Vektoreinträge haben noch keine räumlichen Markierungen. IDs gelten
nur für die analysierte Dateirevision, nicht für nachträglich veränderte Dateien.
Der Bericht begrenzt Listen auf jeweils 5000 Datensätze und markiert Kürzungen.

Die Korrekturplanung erstellt ausschließlich Vorschläge zur TrimBox-Normalisierung
innerhalb der Toleranz, bei vorhandener, plausibler Box-Geometrie. Der Plan enthält
SHA-256 der Eingabe, alte/neue Koordinaten, Zielmaß, Seitenzahl sowie eine zwingende
Anforderung an Inhaltsprüfung und explizite Freigabe. **Es wird noch keine PDF
geschrieben oder geändert.** Ein späterer Ausführungsdienst muss den Hash und alle
Vorbedingungen erneut prüfen und die Korrektur auf einer Kopie durchführen.
