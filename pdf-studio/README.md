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
