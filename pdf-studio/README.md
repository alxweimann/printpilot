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
