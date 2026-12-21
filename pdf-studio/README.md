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
Anforderung an Inhaltsprüfung und explizite Freigabe. Diese Planungsfunktion allein schreibt keine PDF. Der nachfolgende
Ausführungsdienst prüft den Hash und alle Vorbedingungen nochmals und führt die
Korrektur auf einer Kopie aus.

## Phase 3: PDF Correction Engine (erste konservative Version)

Im Viewer: PDF prüfen, Aktion auswählen, **Korrekturplan erstellen**, Änderungen
kontrollieren und ausdrücklich bestätigen. Anschließend wird ein ZIP mit
`corrected.pdf` und `correction-report.json` heruntergeladen. Die geöffnete
Originaldatei bleibt unverändert. Der ZIP-Dateiname basiert auf dem Originalnamen.

Die erste Version unterstützt:
- TrimBox-Normalisierung aller geeigneten Seiten innerhalb der gewählten Toleranz
  (keine Skalierung, keine Änderung von MediaBox, CropBox, BleedBox oder ArtBox).
- Drehung einer Seite um 90/180/270 Grad relativ zum vorhandenen Rotate-Wert.
- Einfügen einer leeren Seite an gewählter Position mit explizitem Format.
- Entfernen einer nachweislich leeren Seite (keine Inhaltsoperatoren, keine
  Annotationen; keine Löschung aufgrund vermeintlicher optischer Leere).

CLI-Beispiel:

    python correction.py plan original.pdf trim --target 210 297 --tolerance 0.25 > plan.json
    python correction.py apply original.pdf plan.json corrected.pdf correction-report.json --approve --profile offset

Für andere Aktionen: `plan original.pdf rotate --page 1 --degrees 90`,
`plan original.pdf insert_blank --position 2 --size-mm 210 297`,
`plan original.pdf remove_blank --page 2`. Positions- und Seitenzahlen sind 1-basiert.

Der Ausführungsdienst bindet den Plan an SHA-256 der Eingabe, rekonstruiert ihn aus
der privaten Eingabekopie und akzeptiert keine veränderten Aktionen. Er schreibt
mit pypdf in eine neue PDF, öffnet diese erneut, kontrolliert Seitenabbildung,
Rahmen, Rotation, Inhalts-/Ressourcenfingerprints, Dokumentkatalog und Metadaten.
Bei Abweichungen bricht er ab. Das Protokoll enthält Vorher-/Nachher-Geometrie,
optional die Teil-Preflight-Berichte, Prüfsummen, Aktionen und Prüfergebnis.
Es entstehen keine Ausgabedateien, wenn eine Vorbedingung/Nachprüfung fehlschlägt;
vorhandene Zielpfade werden nicht überschrieben.

**Grenzen:** pypdf ist ein vollständiger PDF-Rewrite, keine Garantie für generelle
visuelle Äquivalenz oder PDF/X-Konformität. Der Medienrahmen-Rastervergleich ist
bisher ein Regressionstest eines Testdokuments, keine automatische RIP-Prüfung
jeder Kundendatei. Eingeschränkte PDF-Typen (z.B. Formulare, Signaturen,
Dokumentstruktur-Tags, Kommentare, Lesezeichen, optionale Inhalte und benannte
Ressourcen im Katalog) werden vorsorglich abgelehnt. Noch keine freie Bearbeitung
aller Boxen, ICC-Konvertierung, Beschnittgenerierung, oder Produktionsfreigabe.
Nur lokale vertrauenswürdige PDFs; keine öffentliche Bereitstellung des Dienstes.

## Phase 4: ICC Color Engine (erste Version)

Installiere LittleCMS 2 als Systembibliothek (z.B. `liblcms2-2` unter Debian /
Raspberry Pi OS; `brew install little-cms2` unter macOS). Keine ICC-Profile werden
mit PrintPilot gebündelt oder automatisch als Druckstandard ausgewählt.
Im Viewer unter **Farbmanagement** eigene `.icc`/`.icm`-Dateien importieren.
ISO Coated v2, PSO Coated v3 und PSO Uncoated v3 müssen als tatsächliche
ICC-Dateien importiert werden. Dateinamen oder Profilbeschreibungen allein
sind keine Identitäts- oder Normvalidierung. Importierte Profile werden unter
`~/.local/share/printpilot/pdf-studio/icc` (alternativ `PRINTPILOT_ICC_ROOT`)
nach SHA-256 abgelegt, ohne Originaldateien zu überschreiben. Nur dieser lokale
Profilbestand bleibt erhalten, keine PDFs oder Testfarbwerte.

Die Engine prüft ICC-Header, Version v2/v4, Tag-Grenzen, Profilklasse,
Farbraum und von LittleCMS gemeldete Rendering-Intent-Unterstützung. Die
ICC-Transformation nutzt native LittleCMS-2-Formatter mit 16 Bit je Kanal,
RGB/CMYK/Graustufen als Quelle und ein CMYK-Druckerprofil als Ziel.
Rendering Intent und Tiefenkompensierung sind auswählbar; die tatsächliche
Wirkung der Tiefenkompensation hängt vom Intent und den Profilen ab.
Alle Einzelfarbwerte nutzen Prozentwerte (RGB 0–100 %, nicht 0–255).
Optionaler Schwarzschutz erhält CMYK 0/0/0/K oder setzt exakt RGB 0/0/0 auf
0/0/0/100. Diese klar gekennzeichnete Ausnahme überschreibt das ICC-Ergebnis
bewusst und ist kein farbmetrischer Äquivalenznachweis. Andere neutrale Farben
werden nicht ungefragt in K umgewandelt.

CLI:

    python color_engine.py describe ziel.icc
    python color_engine.py convert quelle.icc ziel.icc 100 0 0 --intent relative --tac-limit 300

Nominale Summe C+M+Y+K wird auf resultierenden Einzelwerten und explizit
gezeichneten DeviceCMYK-Füll-/Konturfarbwerten im Preflight berechnet. Der
Grenzwert ist optional und konfigurierbar; Überschreitungen werden gemeldet,
niemals durch ungeeignete pauschale Kanalskalierung begrenzt. Bildpixel,
Überdruckverrechnung, ICC-Konvertierung auf RIP-Ebene, transparente Inhalte
und echte Gesamtfarbauftragsgrenzen sind damit nicht validiert. Der RIP-TAC
bleibt `not_checked`. ICC-Output-Intents in PDF werden nach Möglichkeit
analysiert und mit Profil-Hash ausgewiesen (keine Konformitätsprüfung).

**Noch kein PDF-Farbumbau:** Konvertierung zunächst nur für Einzelfarbwerte,
kein Eingriff in PDF-Objekte, keine pauschale Korrektur von vierfarbigem Schwarz,
keine Sonderfarbenkonvertierung, kein DeviceLink/echter TAC-Limiter und kein
Softproof. ICC-Dateien nur aus vertrauenswürdigen Quellen importieren; native
Parser laufen im lokalen Dienst in separaten temporären Unterprozessen, noch
nicht in einer produktiven Sandbox. Die Regressionstests nutzen die vorhandenen
Artifex-Systemprofile (CMYK-SWOP, **kein** ECI-/FOGRA-Normprofil). Optional
`PRINTPILOT_TEST_RGB_ICC` und `PRINTPILOT_TEST_CMYK_ICC` für andere lokale
Testprofile setzen. Es werden keine Profile ins GitHub-Repository kopiert.

### Phase 4b: erste PDF-Farbobjektkorrektur

Im Viewer **Farbmanagement → PDF-Farbkorrektur**: importierte RGB-Quelle und
CMYK-Ziel auswählen, Intent und Schwarzregel einstellen, Aktion wählen,
Korrekturplan erstellen, prüfen, bestätigen, korrigierte Kopie mit JSON-Protokoll
als ZIP herunterladen. Ein JSON-Plan mit allen Aktionen und übersprungenen
Einträgen ist separat exportierbar. Der Originalhash, beide ICC-Hashes und die
Plankennung werden bei der Ausführung erneut überprüft.

Unterstützte Aktionen:
- `rgb_vectors`: direkt gesetzte DeviceRGB-Füll-/Konturfarben, die ausschließlich
  von Vektor-Maloperationen genutzt werden.
- `rgb_text`: direkt gesetzte DeviceRGB-Farben, die ausschließlich für Text gelten.
- `rgb_images`: direkte, ungetaggte DeviceRGB-Bild-XObjects mit 8 Bit je Kanal,
  unkomprimiert oder Flate; keine Masken, Spezial-Decodes, JPEG/JPX oder Form-XObjects.
- `rgb_all`: die unterstützten Text-/Vektor-Farben und Bilder in einer Transaktion;
  gemeinsam genutzte Text-/Vektorfarbzustände sind hier explizit zulässig.
- `rich_black_text`: eng gefasste Regel C=M=Y>0, K=100 %, nur bei ausschließlich
  für Text genutzter direkter CMYK-Farbdefinition; Ausgabe 0/0/0/100. Kein
  automatisches Erkennen beliebiger dunkler Texte oder Bilder.

Die RGB-Quellzuordnung für ungetaggte Daten ist eine ausdrückliche Nutzerannahme.
RGB-Text und -Vektoren werden mit LittleCMS 16-Bit konvertiert; 8-Bit-Rasterbilder
mit einem separaten ICC-Rastertransform ohne Schwarzpixel-Sonderregel.
Konvertierte Objekte erhalten den echten CMYK-Ziel-ICC als ICCBased-Ressource;
vorhandene CMYK-Werte und Dokument-Output-Intents werden nicht pauschal geändert.
Ein abweichender vorhandener Output Intent stoppt die RGB-Konvertierung.
Die Engine prüft anschließend Geometrie, Katalog, unveränderte Objektressourcen,
alle Inhaltsoperatoren, Rasterdaten- und eingebettete ICC-Hashes. Keine
PDF/X-Freigabe. Dateien mit PDF/X-Deklaration oder XMP-Metadaten werden zunächst
vorsorglich abgelehnt, um keine unverifizierten Konformitätsangaben fortzuschreiben.

Komplexe Seiten (Forms, Shadings, benannte Farbräume, Transparenz-/Überdruck-
Grafikzustände, Masken, Type3-Schriften, Default-Farbraum-Overrides etc.) bleiben
unverändert und werden mit Grund im Plan aufgeführt. Eine vollständig konvertierte
PDF oder ein gültiger Ausgabestandard wird dadurch ausdrücklich nicht garantiert.
Sonderfarbenumwandlung, echte RIP-TAC-Begrenzung, JPEG-/JPX-Konvertierung, freie
Output-Intent-Änderung und PDF/X-Neuvalidierung folgen in getrennten Stufen.

CLI-Beispiel:

    python pdf_color.py plan original.pdf rgb_all --src-icc quelle.icc --dst-icc ziel.icc > plan.json
    python pdf_color.py apply original.pdf plan.json corrected.pdf color-report.json --src-icc quelle.icc --dst-icc ziel.icc --approve

Für `rich_black_text` entfallen die beiden ICC-Parameter. Der neue Farbkorrektur-
Workflow ist ausschließlich für vertrauenswürdige lokale PDFs gedacht; keine
öffentliche Bereitstellung. Die UI ist implementiert, ein vollständiger visueller
Browser-End-to-End-Test steht mangels lauffähiger Chromium-Installation noch aus.

### Phase 4c: JPEG, verschachtelte Bildressourcen, XMP und Output Intent

Die zuvor genannten Einschränkungen für alle JPEGs und jegliche XMP-Daten
wurden eingegrenzt:

- Direkte RGB-JPEG-Bilder (8 Bit, DCT, ohne spezielle DecodeParms, eingebettetes
  JPEG-ICC oder EXIF-Rotation) werden mit Pillow dekodiert und per LittleCMS
  konvertiert. CMYK-Ergebnis wird verlustfrei Flate-komprimiert, nicht erneut als
  JPEG kodiert. Bestehende JPEG-Verluste werden dadurch nicht rückgängig gemacht.
- Bild-XObjects in verschachtelten, nicht transparenten Form-XObjects mit eigenen
  Ressourcen werden bis acht Form-Ebenen verarbeitet. Ressourcenpfade sind im
  Korrekturplan enthalten. Die Engine kopiert nur die veränderten Formzweige;
  gemeinsam verwendete Originalressourcen in anderen Seiten bleiben unangetastet.
  Form-Inhaltsstreams und übrige Formressourcen werden nachgeprüft. Form-Text und
  Form-Vektoren bleiben weiterhin unverändert; vererbte Ressourcen, komplexe
  Grafikzustände, Masken, Shadings, JPX und spezielle JPEG-Fälle werden übersprungen.
- Gewöhnliches, sicher analysierbares XMP ohne erkannte Konformitätsdeklaration
  bleibt unverändert. Erkannte andere Konformitätsstandards (z.B. PDF/A) werden
  abgelehnt. PDF/X-deklarierte oder nicht sicher analysierbare XMP-Dateien können
  nur nach ausdrücklicher Auswahl der **nicht zertifizierten Arbeitskopie**
  verarbeitet werden: Bei Bedarf werden die gesamte XMP-Metadatenstruktur und
  die PDF/X-Info-Deklarationsfelder entfernt. Andere Info-Felder bleiben erhalten;
  die verworfenen Metadaten sind durch Originalhash und Änderungsplan dokumentiert,
  werden aber nicht als separate Wiederherstellungsdatei exportiert. Die Entfernung
  betrifft aktive Deklarationen und den XMP-Katalogverweis, nicht eine sichere
  Bereinigung aller unreferenzierten PDF-Objekte. Es wird keine
  PDF/X-Konformität bescheinigt oder XMP-Normkonformität festgestellt. CLI:
  `pdf_color.py plan ... --working-copy`. Die eigentliche Ausgabe erfordert danach
  wie gehabt eine gesonderte Bestätigung.
- Optionaler Modus `assign_output_intent`: nur **fehlenden** Output Intent anhand
  eines ausdrücklich ausgewählten CMYK-Drucker-ICC hinzufügen. Dies weist eine
  Ausgabebedingung zu, ohne irgendeinen Farbwert zu konvertieren. Bestehende Output
  Intents werden nicht ersetzt; der ICC-Hash und unveränderte Seiteninhalte werden
  nachgeprüft. Keine Behauptung von PDF/X-Konformität. CLI:
  `python pdf_color.py plan original.pdf assign_output_intent --dst-icc ziel.icc`.
- Preflight meldet beobachtete Separation-/DeviceN-Namen, Alternativfarbraum,
  Tint-Funktionstyp und reservierte Namen `/All` bzw. `/None`. Tint-Funktionen
  werden nicht ausgewertet, und Sonderfarben werden noch nicht in Prozessfarben
  konvertiert (kein automatischer Verlust von Schmuckfarben). RIP-TAC bleibt offen.

## Phase 5: Bleed Engine (erste Version)

Im Viewer **Beschnittzugabe**: Verfahren wählen, links/oben/rechts/unten in mm
festlegen (bezogen auf die angezeigte Seitenrotation), alle/aktuelle Seiten oder
individuell gewählte Seiten planen. Im Browser werden bis zu 70 individuelle
Seitenwertsätze pro Anfrage unterstützt; CLI erlaubt alle gewählten Seiten bis
zum allgemeinen Seitenlimit. Wertebereich pro Rand zunächst 0–30 mm.

- **Nur Box definieren:** Zielrechteck aus expliziter TrimBox + gewünschtem
  Beschnitt berechnen; bestehende deklarierte BleedBox nicht verkleinern. Die
  neue BleedBox muss vollständig in vorhandener MediaBox und CropBox liegen.
  Es wird kein neuer Bildinhalt erzeugt; vorhandener Motivbeschnitt ist nicht
  nachgewiesen.
- **Rand spiegeln:** Nur eindeutige Geometrie, bei der MediaBox und CropBox der
  TrimBox (ohne deklarierte BleedBox) bzw. dem vorhandenen deklarieren
  Beschnittrahmen entsprechen. Bestehende Randbereiche bleiben geschützt.
  Fehlende vier Randflächen und Ecken werden anhand des vorhandenen geschützten
  Inhalts über geclippte, reflektierte Form-XObjects synthetisch ergänzt. Kein
  Rasterisieren, keine Skalierung, keine Änderung der TrimBox. Ist vorhandenes
  Artwork außerhalb des geschützten Rechtecks mehrdeutig (z. B. Schnittmarken),
  wird die Seite übersprungen. Explizite ArtBox bleibt erhalten; eine nicht
  definierte ArtBox folgt standardmäßig dem CropBox-Ersatzwert.
- **Vorschau:** Plan-Hash erneut prüfen und temporäre PDF-Kopie rendern, links das
  Original, rechts die vorgeschlagene Seite bei gleicher Rasterauflösung.
  Vorschau speichert keine dauerhafte PDF; sie ersetzt keine Motivprüfung.
- **Freigabe:** Nur nach ausdrücklicher Bestätigung ZIP mit `corrected.pdf` und
  `bleed-report.json` ausgeben. Original-Hash, vier Ränder, Seitenrotation,
  UserUnit, ursprüngliche/neue Boxen, Spiegelmatrizen und Clip-Rechtecke werden
  protokolliert. Originale Inhaltsstreams und Ressourcen, generierte Formdaten,
  unveränderte Seiten und Geometrie werden anschließend verglichen.

CLI:

    python bleed.py plan original.pdf mirror --margins 3 3 3 3 > plan.json
    python bleed.py apply original.pdf plan.json corrected.pdf bleed-report.json --approve

Optionen `--pages 1 3`, `--per-page '{"1":[3,2,3,2],"3":[5,5,5,5]}'` und
`box_only` statt `mirror`. Für PDF/X-Deklarationen oder nicht sicher prüfbares XMP
ist `--working-copy` mit der bereits beschriebenen expliziten nicht zertifizierten
Metadatenbehandlung erforderlich.

**Grenzen:** synthetisch gespiegelt ist nicht gleich tatsächlich vorhandener,
professionell gestalteter Motivbeschnitt. Weißflächen, Text am Rand, wichtige
Motivdetails sowie Übergänge an zuvor vorhandenen Beschnittkanten können
ungeeignet sein. Keine Bilderkennung, Content-Aware-Erweiterung oder separate
intelligente Flächenfortsetzung. Transparenzgruppen, ExtGState, Muster, Shadings,
Masken, Type3 und andere nicht sicher interpretierbare Inhalte werden derzeit
abgelehnt/übersprungen. Der Raster-Regressionstest prüft für eine asymmetrisch
bemalte Testseite den unveränderten Endformatbereich und den gespiegelten Rand;
keine allgemeine Garantie der Pixelidentität für beliebige Kunden-PDFs. Keine
PDF/X-Zertifizierung und keine Druckfreigabe. Der Browser-End-to-End-Test steht
weiterhin aus; der HTTP-Plan/Vorschau/Download-Ablauf ist automatisiert getestet.

## Phase 6a: Impose Engine – Step & Repeat

Einseitige Wiederholung **einer ausgewählten PDF-Seite** auf einem neuen
Druckbogen. Die bisherige PDF wird weder überschrieben noch skaliert.
- Bogenbreite/-höhe 10–2000 mm, vier frei definierbare Ränder (unten inkl.
  Greiferrand), gleichmäßiger Beschnitt 0–30 mm und X-/Y-Abstand zwischen
  **Beschnittkanten**. Der Abstand zwischen Endformaten enthält beide Beschnitte.
- Automatisches Raster in 0°/90° sowie Vergleich aller möglichen Mischungen
  von horizontalen und vertikalen Drehungsbändern. Die beste dieser Strategien
  gewinnt, bei gleicher Nutzensumme werden einfache Raster bevorzugt.
  Keine Garantie für das globale Optimum beliebiger 2D-Verschachtelungen.
- Festes Raster (Spalten/Reihen, 0° oder 90°) oder optionales Nutzenlimit
  (maximal 1000). Das belegte Gesamtfeld wird innerhalb der freien Druckfläche
  zentriert; kein automatischer Maßstab. Geometrische Passung toleriert
  maximal 0,00001 mm PDF-Koordinatenrundung; keine echte Überlappung.
- Originale Seitenrotation und UserUnit werden physisch korrekt berücksichtigt.
  Endformat und definierter vorhandener Beschnitt sind Voraussetzung;
  bei 0 mm Beschnitt reicht TrimBox. Fehlender echter Beschnitt wird nicht
  simuliert: zuvor ggf. Bleed Engine benutzen. Bestehende Randmarken werden
  außerhalb des gewählten Beschnittrahmens abgeschnitten.
- Form-XObject mit unverändertem dekodiertem Inhaltsstream und Ressourcen;
  alle Kopien referenzieren dieses Formobjekt. Der Bogen erhält seine eigenen
  Media-/Crop-/Trim-/BleedBox in Bogengröße. Die einzelnen Nutzenboxen und
  Transformationsmatrizen stehen im JSON-Protokoll. Kein Rasterexport.
- Dateirevision, Plan, explizite Freigabe, Bogenboxen, Befehle,
  Forminhalte/Ressourcen und ursprüngliche Metadaten/Output Intents werden
  geprüft. PDF/X-Deklarationen nur mit expliziter nicht zertifizierter
  Arbeitskopie entfernen, wie in den vorigen Phasen.
- Lokale UI: Bogenplan mit Trim/Bleed, tatsächliche Poppler-Vorschau, ZIP mit
  imposed.pdf und impose-report.json. JSON-Optionen für die API und CLI:
  
      {"page":1,"sheet_mm":[450,320],"margins_mm":[5,5,5,10],
       "bleed_mm":3,"gap_mm":[0,0],"rotation":"auto"}

      python impose.py plan original.pdf options.json > plan.json
      python impose.py apply original.pdf plan.json imposed.pdf impose-report.json --approve

  Optional `"rotation":"0","grid":[2,3]` (Spalten/Reihen), alternativ
  `"limit":16`; `"metadata_policy":"working_copy"` für nicht zertifizierte
  Arbeitskopie. `/api/impose-plan`, `/api/impose-preview`, `/api/impose-apply`.

Testbeispiel Visitenkarte 85 × 55 mm, 3 mm Beschnitt, SRA3 450 × 320 mm,
5 mm links/oben/rechts, 10 mm unten, 0 mm zusätzlicher Abstand: 23 Nutzen
(im Vergleich zu 20 bzw. 21 bei einheitlicher Drehung). Das Test-PDF wird
tatsächlich ausgeschossen und nachgeprüft.

**Grenzen:** derzeit noch kein Schön-/Widerdruck, keine Druck-/Passer-/
Schneidemarken, kein Cut & Stack, keine Sammelformen oder Broschürenlogik.
Kein freies Verschieben einzelner Nutzen. Konservative Unterstützung
der gleichen Grafiktypen wie beim Bleed-Spiegeln; komplexe Transparenzen,
ExtGState, Muster, Masken und Type3 werden abgelehnt. Keine Prüfung auf
Laufrichtung, Bundzuwachs oder Maschinenfähigkeit; kein PDF/X-Zertifikat.
Artwork-Beschnittdeckung nicht geprüft. Browser-E2E-Skript erweitert,
aber im aktuellen Executor fehlt das Chromium-Binary; automatisierte
PDF-, Raster- und lokale HTTP-Prüfungen laufen unabhängig davon.

## Phase 6b: Duplex, gemeinsame Form, Marken und Laufrichtung

Erweiterung der Step-&-Repeat-Engine (Planversion 2; v1-Pläne neu
berechnen). Eine weitere ausgewählte Seite **derselben PDF** kann als
Rückseite dienen. Die angezeigten TrimBox-Größen müssen physisch gleich
sein (Toleranz 0,00001 mm), der geforderte Beschnitt muss auf beiden
Seiten vorhanden sein. Keine Spiegelung oder Skalierung des Motivs.

- `"back_page":2,"turn":"left_right","duplex_layout":"separate"`:
  getrennte Formen; PDF-Seite 1 ist Schön-, PDF-Seite 2 Widerdruck.
  Beim Wenden links/rechts wird die Position horizontal gespiegelt,
  die zusätzliche Nutzenrotation der Rückseite ist -r (mod 360).
  `"turn":"top_bottom"`: Position vertikal gespiegelt, Rotation 180-r.
  Originale Seitenrotation/UserUnit werden weiterhin unabhängig berücksichtigt.
- `"duplex_layout":"shared"`: **gemeinsame Druckform**, ein PDF-Bogen mit
  Vorder- und Rückseiten in gegenüberliegenden Bogenhälften. Dieselbe
  Form in zwei Druckgängen verwenden, Bogen dazwischen gemäß gewählter
  Achse wenden. Paare sind im Plan nummeriert. Raster und Nutzenlimit
  gelten pro Hälfte, maximal 1000 Nutzen insgesamt. Anzahl fertiger
  Produkte pro Bogen nach beiden Druckgängen steht im Plan. Es wird
  weiterhin nur eine Produkt-/Seitenpaarung unterstützt, keine Sammelform.
- `"back_offset_mm":[1,-0.5]`: optionaler Widerdruckversatz ±20 mm
  (positives X rechts, positives Y oben in der PDF des Widerdrucks).
  Nur bei getrennten Formen; gemeinsame Form zwingend ohne relativen Versatz.
  Die erlaubte Druckfläche wird aus beiden Seiten berechnet, sodass bei
  Umstülpen insbesondere der gegenüberliegende Greiferrand berücksichtigt
  wird. Eingabewerte sind Plan-Geometrie, keine kalibrierte Registerkorrektur.
- `"sheet_grain":"width","product_grain":"height"`: vorgegebene
  Laufrichtungsachsen entlang der angezeigten Bogen- bzw. Produktbreite/
  höhe. Automatik schränkt die Drehung entsprechend ein; widersprüchliche
  feste Drehung wird abgelehnt. Keine automatische Laufrichtungserkennung.
- `"marks":{"crop":true,"registration":true,"length_mm":3,
  "offset_mm":0.5,"crop_color":"black"}`: 0,1-mm-Vektor-Schneidemarken
  in K100 oder alternativ `"registration"` (PDF-Separation /All).
  Passerziele als vier Kreuze (je 5 mm breit/hoch, /All); eigener Streifen
  im druckbaren Bereich. Markenlänge und Abstand ab BESCHNITTKANTE
  sind einstellbar. Der Platz für Marken wird vor der Nutzenberechnung
  reserviert; Schneidemarken in zu schmalen Zwischenschnitten werden
  übersprungen und im Plan gezählt. Marken liegen außerhalb aller
  Beschnittflächen, innerhalb der konfigurierten Druckfläche; gemeinsam
  gedruckte Formen erhalten spiegelachsensymmetrische Marken. Separate
  Widerdruckmarken werden ebenfalls geometrisch reflektiert und ggf.
  verschoben. Keine Farbkontrollstreifen oder maschinenspezifischen Marken.
- UI zeigt bei getrennten Formen beide Bogenseiten separat, inklusive
  tatsächlicher Poppler-PDF-Vorschau und freigegebenem gemeinsamen ZIP.
  Bei gemeinsamer Form sind V/R-Paare im schematischen Plan sichtbar.
  `preview_side` (1/2) ist nur für die Vorschau relevant.

Die PDF-Ausgabe verwendet getrennte Form-XObjects mit unveränderten
dekodierten Quell-Inhaltsstreams und Ressourcen. Plan, Markenbefehle,
Maße, Platzierung, PDF-Farbressource /All und Metadaten werden nach dem
Schreiben geprüft. Rastertests prüfen zusätzlich die Ausrichtung sichtbar
unterschiedlicher Rückseiten, HTTP-Tests beide Vorschauen und ZIP.
Keine RIP-/Druckmaschinenfreigabe. Maschinenbedingte Wende- und
Greiferkonventionen vor der Produktion prüfen; komplexe Transparenzen
bleiben wie in Phase 6a ausgeschlossen. Browser-E2E bleibt ohne
funktionsfähiges Chromium im aktuellen Executor offen.

## Phase 6c: Cut & Stack für variable Druckdaten

Mehrseitige **bereits personalisierte PDF**, wählbarer zusammenhängender
Seitenbereich, ein- oder zweiseitige Datensätze. Bei zweiseitigen Daten
bilden immer zwei aufeinanderfolgende PDF-Seiten ein Paar (V/R). Ein
ungerader Bereich wird abgelehnt. Leere, ausdrücklich vorhandene PDF-Seiten
mit gültiger TrimBox können Teil eines Datensatzes sein; sie gelten nicht
als fehlender Restnutzen. Ein Restnutzen ohne Datensatz erhält dagegen
gar keinen Artwork-Form-XObject. Die tatsächliche Quellseitenzuordnung
ist im Plan und CSV eindeutig ausgewiesen.

Cut & Stack verwendet nur einheitlich gedrehte, schneidbare Raster.
Automatik vergleicht 0° und 90°, vorhandene Einstellungen für Bogenränder,
Beschnitt, Zwischenschnitt, Marken, Laufrichtung und getrennten Widerdruck
gelten weiterhin. Die Geometrie aller ausgewählten Quellseiten wird vor
dem Export geprüft (identisches angezeigtes Endformat, verfügbarer
Beschnitt, keine Skalierung). Nicht unterstützte Grafiktypen und
ungültige Geometrie stoppen den gesamten Plan; keine Datensätze still
übersprungen. Eine gemeinsame Druckform ist in diesem Verfahren nicht
verfügbar.

Beispiel: 10 Datensätze, 4 Nutzen, maximal 100 Bogen je Schneidestapel.
Die Daten auf drei Bogen lauten (Zeilen = Bogen, Spalten = Teilstapel):
   
    1  4  7  10
    2  5  8  -
    3  6  9  -

Nach dem Schneiden werden die Teilstapel in der festgelegten Reihenfolge
zusammengetragen: 1–3, 4–6, 7–9, 10. Leere Restnutzen aussortieren;
vorhandene leere Quellseiten hingegen gehören weiterhin zum Datensatz.
Physischer Stapel: Bogenposition 1 oben. PDF-Bogenreihenfolge kann je
Schneidestapel umgekehrt werden, wenn die Druckerauslage das verlangt.
Den tatsächlichen Drucker-/Finisher-Ablagestapel immer mit einem Muster
prüfen. Bei Duplex bleiben V/R jedes Bogens benachbarte PDF-Seiten.

Für große Auflagen kann der Schneidestapel begrenzt werden; die Engine
teilt in getrennte, in aufsteigender Datensatzfolge abzuschließende
Chargen. Der letzte Stapel enthält nur so viele Bogen wie erforderlich.
Zeilen- oder spaltenweises Zusammentragen beginnt links oben auf dem
Schöndruck. Alle Bogen verwenden dieselben Schnittpositionen/Marken,
auch wenn der letzte Stapel nicht voll belegt ist. Kein automatischer
Schneidemaschinen-Steuercode.

JSON-Optionen für `impose.py plan` oder dieselben HTTP-Endpunkte:

    {"mode":"cut_stack","start_page":1,"end_page":100,
     "record_sides":1,"stack_height":100,"slot_order":"row",
     "sheet_order":"ascending","sheet_mm":[450,320],
     "margins_mm":[5,5,5,10],"bleed_mm":3,"gap_mm":[0,0],
     "rotation":"0","grid":[2,2]}

Alternativen: `record_sides:2` mit `turn:"left_right"` oder
`"top_bottom"`, optional `back_offset_mm:[0,0]`;
`slot_order:"column"`; `sheet_order:"descending"`; ohne festes Raster
`rotation:"auto"`. Optionen für Marken, Laufrichtung und PDF/X-Arbeitskopie
entsprechen Phase 6b. Alle geometrischen Optionen wirken auf den
gesamten Auftrag.

Browser-UI: Verfahren Cut & Stack, Seitenbereich, Stapelhöhe, Schnitt-
und PDF-Ausgabereihenfolge, Anzahl Datensätze/Bogen/Stapel/Restnutzen,
Datensatznummern im Bogenplan, auswählbare PDF-Bogenseiten und deren
tatsächliche Rastervorschau. ZIP enthält `imposed.pdf`,
`impose-report.json`, zusätzlich `cut-stack-map.csv` (UTF-8 BOM,
Semikolon, Quellen-/Ausgabeseiten, Teilstapel, Datensatz, Koordinaten).

Die Software simuliert das Zusammenführen der Teilstapel und prüft
die Vollständigkeit jeder ausgewählten Quellseite genau einmal.
Zusätzlich werden die generierten Form-Inhalte/Ressourcen, die
tatsächlichen Platzierungsbefehle, Marken, Bogenboxen und Metadaten
nachgeprüft. Ein Rastertest vergleicht vier unterschiedliche
Originalseiten mit ihren jeweiligen Nutzen auf dem Ergebnisbogen.
Belastungstest: 1000 einfache Testseiten, 4 Nutzen, 250 Bogen,
3 Schneidestapel, erfolgreich exportiert. Die derzeitige lokale
Sicherheitsgrenze bleibt **1000 PDF-Quellseiten und 100 MB**, nicht
industrielle Millionen-Datensatz-Skalierung. Keine Datengenerierung
aus CSV/XLSX und kein formales PDF/VT-/FreeForm-Handling; die Eingabe
muss als fertige PDF vorliegen. Browser-E2E-Skript erweitert; der
lokale Chromium-Programmstart ist weiterhin nicht möglich.

## Phase 6d: Sammelformen – verschiedene Auftragsformate und Auflagen

`mode:"gang"`: bis zu 24 Aufträge aus ausgewählten Seiten einer
gemeinsamen Quell-PDF. Jede Seite ist maximal einem Auftrag bzw. einer
Auftragsseite zugeordnet. Unterschiedliche Endformate, Auflagen
(1–1.000.000 Exemplare je Auftrag), Beschnitte und zulässige Drehungen/
Laufrichtungen sind möglich. Eine Gruppe ist immer dieselbe Papier-/
Druckbedingung; die Material-/Maschineneignung wird nicht automatisch
geprüft. Ein- oder doppelseitig mit getrennten Vorder-/Rückformen,
bei Duplex jede Vorderseite mit expliziter Rückseite gleicher Größe;
gleiche Wende- und Versatzregeln wie Phase 6b. Kein gemeinsamer
Umschlag-/Umstülp-Druck mit gemischten Aufträgen in dieser Phase.

Der Algorithmus belegt freie Rechtecke, trennt sie mit guillotinenfähigen
horizontalen/vertikalen Schnitten und vergleicht sechs deterministische
Platzierungsstrategien. Die tatsächlichen Beschnittrechtecke und
Zwischenschnitte werden nochmals auf Überschneidungen überprüft.
Die Druckform wird so oft wiederholt, wie alle darauf enthaltenen
Aufträge ohne Überproduktion zulassen. Restauflagen werden in weiteren
Formen eingeplant; die Stückzahlen aller Motive werden mathematisch
gegen die Anforderung abgeglichen. Die Druckform-Layouts sind
heuristisch, nicht global optimal.

Zusätzlich wird eine Einzelproduktion mit derselben Packstrategie
berechnet. Ist deren Bogenanzahl kleiner (oder bei gleicher Bogenanzahl
die Anzahl verschiedener Formen kleiner), wird stattdessen der
Einzelplan verwendet. Die im Plan ausgewiesene Bogenzahl-Einsparung
bezieht sich nur auf diesen internen Vergleich; keine monetäre
Kostenberechnung. Beispiel: 120 Karten 85 × 55 mm und 87 Flyer
105 × 148 mm, 3 mm Beschnitt, SRA3 450 × 320 mm, Ränder 5/5/5/10 mm,
2 mm zusätzlicher Zwischenraum: 21 statt 24 Bogen, exakt 207 Exemplare
auf vier unterschiedlichen Druckformen. Große Testauflagen 120.000
und 80.001 wurden mit exakten Mengen und kompaktem PDF exportiert.

Die PDF enthält nur die unterschiedlichen Formen (eine Seite je Form,
zwei bei Duplex). **Nicht jede PDF-Seite nur einmal drucken:** Der
Laufzettel `gang-runlist.csv` (UTF-8 BOM, Semikolon) enthält die
Druckbogenanzahl pro Form, PDF-Seitennummern, Nutzen je Auftrag,
erzeugte und geforderte Mengen sowie ggf. die Originalquellen-Prüfsummen
und deren lokale Seitennummern. Der ZIP enthält außerdem die PDF und
das vollständige Prüfprotokoll. Wiederverwendbare Quell-Form-XObjects
werden pro Seite/Beschnittrahmen zwischengespeichert, nicht je Form
erneut eingebettet.

JSON-Optionen für die vorhandenen Plan-/Export-Endpunkte:

    {"mode":"gang","jobs":[
      {"name":"Karten","page":1,"quantity":120,"bleed_mm":3},
      {"name":"Flyer","page":2,"quantity":87,"rotation":"auto"}],
     "sheet_mm":[450,320],"margins_mm":[5,5,5,10],
     "bleed_mm":3,"gap_mm":[2,2],"rotation":"auto"}

Optional je Auftrag `grain:"width"` oder `"height"` mit gesetztem
`sheet_grain`; `duplex:true` mit `turn` und `back_page` je Auftrag,
`back_offset_mm`; vorhandene Markenoptionen. Ein expliziter Drehwert
je Auftrag überschreibt den globalen Standard.

**Mehrere separate PDFs:** Im Sammelformen-Panel wählbar. Der lokale
Endpunkt `/api/gang-import` nimmt ein binäres, längenbegrenztes Paket
von 2–24 PDF-Dateien (JSON-Liste `sizes` im Query, `approve=1`,
application/octet-stream) und stellt eine neue nicht zertifizierte
Arbeitskopie zusammen. Die Quelldateien bleiben unverändert. Alle
Quellseiten samt Rohinhalten, Ressourcen und Geometrie werden nach dem
Schreiben verifiziert. Identische OutputIntents (oder bei allen keine)
sind zwingend; widersprüchliche OutputIntents werden abgelehnt,
nicht automatisch konvertiert. Andere komplexe Dokumentfeatures
werden abgelehnt. Dokument-Info-/XMP-Deklarationen der einzelnen
Dateien werden bewusst nicht übernommen, deshalb ausdrückliche
Freigabe erforderlich. Quell-Prüfsummen und Seitenbereiche stehen
in `/PPGangSources` der Arbeitskopie; der Laufzettel übernimmt
diese deklarierten Herkunftsdaten. Originaldateinamen verbleiben im
Browser und werden dort als Auftragsnamen vorgeschlagen.
Die Arbeitskopie ist nicht PDF/X-zertifiziert; die ursprünglichen
Dateien bleiben unverändert.

**Grenzen:** max. 250 Nutzen je Form und 200 verschiedene Formen,
1.000 Quellseiten, 100 MiB Eingang/Arbeitskopie, keine automatische
Material-/Maschinenklassifikation, kein global optimales Nesting,
kein direkter Maschinen-Druckauftrag, keine Schneidemaschinenprogramme.
Marken können bei Kollision entfallen (Anzahl im Protokoll).
Komplexe Transparenzen bleiben ausgeschlossen. Die Ausgabe und
lokalen HTTP-Endpunkte werden automatisiert getestet; Browser-E2E
bleibt mangels funktionsfähigem Chromium offen.

## Phase 6e: Broschüren – Rückstichheftung

`mode:"booklet"`: links gebundene Rückstichheftung mit einem
Mittelfalz je offenem Nutzen. PDF-Quellseiten in Leserichtung;
gleiche angezeigte TrimBox-Größe für alle Seiten, auch bei
separatem Umschlag. Unterstützung aller durch vier teilbaren
logischen Seitenzahlen innerhalb der lokalen Quellseiten-Grenze.
Bei 8 Seiten: außen 8|1 und 2|7, innen 6|3 und 4|5. Die Lese-
reihenfolge wird durch rechnerische Simulation der Verschachtelung
verifiziert, leere Ergänzungsseiten sind echte nicht bedruckte
Positionen (keine Wiederholung von Kundendaten).

- Seitenbereich frei wählbar. `padding:"end"`, `"before_last"`
  (Standard Selfcover; bewahrt letzte Quellseite als Rücktitel),
  `"before_last_two"` oder `"reject"`. Bei separatem Umschlag
  werden Leerseiten standardmäßig am Inhaltsende ergänzt.
- Selfcover oder vier explizite, vom Inhaltsbereich getrennte
  Umschlagseiten `cover_pages:[C1,C2,C3,C4]` (außen vorn, innen vorn,
  innen hinten, außen hinten). In der zusammengefügten Lesereihenfolge
  werden C1, C2, alle Inhaltsseiten, C3, C4 gebildet. Bei separatem
  Umschlag ist der erste gefalzte Bogen die Umschlagform.
- Unabhängiges Bogenformat, Ränder, Beschnitt, Drehung, Nutzenlimit/
  Raster und Papierangabe für die Komponenten. Automatik vergleicht
  einheitliche 0°/90°-Raster offen gefalzter Nutzen. Grain-Option
  erzwingt die Papierlaufrichtung parallel zum Mittelfalz
  (aus den explizit eingestellten Bogen-Laufrichtungsachsen). Keine
  automatische Papier- oder Materialerkennung.
- Einzug zum Bund (Bundzuwachs): optional maximaler Einzug pro Seite
  an der innersten Lage, linear über die verschachtelten Lagen
  verteilt; alternativ Schätzung aus gemessener Papierdicke der
  vorhergehenden äußeren gefalzten Bogen (Umschlag separat).
  Die äußere Lage bleibt unverändert. Kein automatischer Rückschluss
  aus Grammatur. Höchstens 5 mm Einzug pro Seite; an echtem
  Falzmuster kalibrieren. Die **Endformatboxen bleiben unverändert**;
  ausschließlich das Seitenmotiv wird zum Bund verschoben und an
  der Falz-/Beschnittgrenze abgeschnitten. Bei unzureichendem
  deklarierten Außenbeschnitt (Beschnitt + Einzug) wird abgebrochen;
  kein künstlicher Beschnitt in dieser Engine. Die Mittelfalz
  erhält keinen überlappenden Beschnitt.
- Wendung links/rechts oder oben/unten, Rückseitenversatz,
  Schneide-, Falz- und Passermarken. Falzmarken als gestrichelte
  Vektorlinien außerhalb des Beschnitts, wenn Schneidemarken
  aktiviert sind; kollidierende Stöße/Marken entfallen mit
  Protokollierung. Die Markenzone wird vor dem Packen reserviert.
- Auflage in Broschüren, Druckbogenanzahl je Form
  = aufgerundete Auflage / offene Nutzen je Bogen. Die Anzahl
  zusätzlicher Exemplare je Komponente ist ausgewiesen (kein
  automatisch unbemerkter Überlauf). Jede Form laut Laufzettel
  entsprechend oft drucken, schneiden, falzen, in der seitlich
  angegebenen Reihenfolge von außen nach innen zusammentragen.
  Keine automatische Maschinenansteuerung.

Beispiel: 44 Seiten im Format 210 × 210 mm (4 Umschlag + 40 Inhalt),
Auflage 300, 3 mm Beschnitt, Quelle mit 5 mm Beschnitt, 0,8 mm maximaler
Einzug, Schneide-/Falzmarken, zusätzliche Passermarken aus, 2 mm
Zwischenschnitt: Inhalt SRA3 450 × 320 mm mit einem offenen Nutzen,
Umschlag 700 × 500 mm mit drei offenen Nutzen. 10 Inhalts-Falzbogen
pro Broschüre = 3.000 Inhaltsdruckbogen, 1 Umschlagform = 100
Umschlagdruckbogen, 22 PDF-Formseiten (Schön-/Widerdruck).
Das Beispiel wurde ausgegeben und nachgeprüft.

JSON-Beispiel für `impose.py plan` oder vorhandenen HTTP-Plan:

    {"mode":"booklet","start_page":5,"end_page":44,
     "cover_pages":[1,2,3,4],"quantity":300,
     "sheet_mm":[450,320],"margins_mm":[5,5,5,10],
     "cover_sheet_mm":[700,500],"cover_margins_mm":[5,5,5,10],
     "bleed_mm":3,"cover_bleed_mm":3,"gap_mm":[2,2],
     "rotation":"auto","cover_rotation":"auto",
     "turn":"left_right","padding":"end",
     "creep":{"mode":"max","max_mm":"0.8"},
     "marks":{"crop":true,"registration":false},
     "content_stock":"135 g/m²","cover_stock":"250 g/m²"}

Weitere Optionen: `grid:[cols,rows]`, `limit`,
`cover_grid`, `cover_limit`, `sheet_grain`,
`cover_sheet_grain`, `grain_along_fold:true`,
`back_offset_mm:[0,0]`, `creep:{"mode":"caliper","content_mm":"0.1",
"cover_mm":"0.25"}` (cover_mm nur mit separatem Umschlag).
PDFs mit getrennten Dateien können über die bereits geprüfte
Zusammenstellungsfunktion importiert werden, sofern Output Intents
identisch sind. Wenn erster Import genau vier Seiten und der zweite
den Inhalt enthält, schlägt die UI diese Seitenbereiche vor.

ZIP: `imposed.pdf` (alle Formen), `impose-report.json`,
`booklet-runlist.csv` (logische Seiten, Quellseiten, Bogenpaar,
Einzug, Druckanzahl je Form) und bei separatem Umschlag zusätzlich
die nachgeprüften Dateien `umschlag.pdf` und `inhalt.pdf`.
Alle verwendeten Quellform-Inhalte, Ressourcen, Metadaten,
Bogenboxen und exakten Befehle mit finalen Clip-Rechtecken werden
nach dem Schreiben geprüft; getrennte Komponenten werden zusätzlich
mit dem Master verglichen. Rastertests prüfen Seitenfarben und
Überlappungsfreiheit am Bund.

**Grenzen:** nur links gebundene Rückstichheftung mit Mittelfalz
(kein automatisches Ausschießen von 8-/16-/32-seitigen Offset-
Falzbogen, keine Klebe-/Fadenbindung und keine weiteren Falzarten);
keine Umschlagüberstände, abweichenden Endformate oder Rückenstärke.
Gleiche Quell-PDF bzw. explizite nicht zertifizierte Zusammenstellung.
Maximal 1.000 Quellseiten, 100 MiB, 20.000 Platzierungspositionen;
keine RIP-/Maschinenfreigabe. Komplexe Transparenzen bleiben
ausgeschlossen. Browser-E2E-Skript erweitert; funktionsfähiges
Chromium-Binary im aktuellen Executor weiterhin nicht vorhanden.

## Phase 6.6 – Offset-Falzbogen (geometrische Modelle)

Neues Verfahren `mode:"fold_signature"`. Die Engine simuliert ein gleichmäßiges
Raster aus beidseitigen Papierfeldern. Jeder Falz spiegelt die bewegten Felder,
kehrt ihre Schichtreihenfolge und sichtbare Seite um und berücksichtigt die
vertikale Orientierung. Aus dem finalen Stapel werden Seitenzahlen und
Drehungen abgeleitet; Schön-/Widerdruck werden getrennt ausgegeben.

| Preset | Seiten | Raster (Breite × Höhe) |
|---|---:|---|
| 4_parallel | 4 | 2 × 1 |
| 8_parallel | 8 | 4 × 1 |
| 8_cross | 8 | 2 × 2 |
| 12_zigzag_cross / 12_roll_cross | 12 | 3 × 2 |
| 16_combined | 16 | 4 × 2 |
| 24_zigzag_cross / 24_roll_cross | 24 | 3 × 4 |
| 32_combined | 32 | 4 × 4 |

Beispiel: `{"mode":"fold_signature","preset":"8_cross","start_page":1,"end_page":16,"sheet_mm":[450,320],"margins_mm":[5,5,5,10],"bleed_mm":3,"gap_mm":[5,5],"rotation":"auto","turn":"left_right","padding":"end","quantity":100,"marks":{"crop":true}}`.

Die Seiten werden in aufeinanderfolgende Signaturen aufgeteilt. Die letzte
Signatur kann mit Leerseiten ergänzt werden (`padding:"reject"` verbietet dies).
Mehrfachnutzen einer vollständigen Signatur, einheitliche Drehung, Registerversatz,
äußere Beschnittzugabe, Falzstriche außerhalb des Motivs, PDF-Vorschau und
`fold-signature-runlist.csv` werden unterstützt. Die Falzfolge steht im JSON-Plan
und in der Oberflächenvorschau. Die Quell-PDF bleibt unverändert.

**Modellgrenze:** Gleich breite Felder mit Lesefolge des aufgeschnittenen Stapels,
keine maschinenspezifisch validierten Falzbogen, keine Wickelbreitenkorrektur,
kein Zwischenbeschnitt und keine automatische Laufrichtungs- oder
Bund-/Falztoleranzprüfung. Insbesondere Wickelfalzmodelle sind idealisierte
Null-Dicken-Modelle; ein physischer Falzdummy mit korrektem Beschnitt und
Bindekante ist zwingend vor Produktion zu prüfen. Keine automatische
Druckfreigabe. Individuelle Falzschemen und grafischer Editor folgen separat.

## Phase 6.7 – Klebebindung und Fadenheftung

`mode:"binding"` sammelt Lagen in aufsteigender Lesereihenfolge statt sie
wie bei einer rückstichgehefteten Broschüre ineinanderzuschieben.
`binding:"perfect"` unterstützt zusätzlich beidseitige Einzelblätter (2 Seiten);
`binding:"sewn"` erlaubt 4/8/12/16/24/32 Seiten pro Lage. Die Falzmodelle
werden mit einer letzten vertikalen Falzung erzeugt. Jede äußere/innere
Blattpaarung wird auf eine gemeinsame linke Bundkante geprüft. Das ist eine
geometrische Prüfung, keine Maschinenfreigabe.

`section_pages` gibt die automatische Lagengröße vor; für einen Rest wird
die kleinste passende zulässige Lage gewählt. Alternativ `sections:[16,16,8]`
explizit angeben. Leerseiten nur am Ende der letzten Lage, optional ablehnen.
Alle Inhaltsseiten müssen dasselbe Endformat besitzen.

`spine:{"mode":"manual","width_mm":4}` oder
`spine:{"mode":"caliper","caliper_mm":"0.10","extra_mm":"0.5"}`:
Papierdicke × Blattzahl einschließlich Leerseiten + manueller Zuschlag.
Bei Fadenheftung ist der Zuschlag insbesondere für die reale Faden-/Falzdicke
am Muster zu ermitteln. Die errechnete Rückenbreite ist eine Schätzung.

Optionaler Gesamtumschlag als bereits gestaltete PDF-Druckseite (Rückseite,
Rücken, Vorderseite), zweite Seite optional für Innendruck:
`cover:{"pages":[41,42],"sheet_mm":[450,320],"margins_mm":[5,5,5,10],"bleed_mm":3,"rotation":"auto","stock":"250 g/m²"}`.
Die Umschlagseiten dürfen nicht im Inhaltsbereich liegen und müssen ein
passendes TrimBox-Format (2 × Inhaltsbreite + Rücken, Inhaltshöhe) aufweisen.
Es wird nicht skaliert. Für Inhalt und Umschlag sind eigene Papierbezeichnung,
Bogenformat, Ränder, Beschnitt und Nutzenoptimierung möglich. Bei
`grain_along_spine:true` muss die Laufrichtung des jeweiligen Bogens bekannt
sein; die Drehung wird entsprechend festgelegt.

Laufzettel `binding-runlist.csv` pro Lage/Form, inklusive Druckauflage,
Nutzen und Quellseiten; Plan enthält Überlauf und Bogenanzahl pro Komponente.
Bei separatem Umschlag enthält das ZIP `inhalt.pdf`, `umschlag.pdf` und
das gemeinsame `imposed.pdf`. Für den Umschlag werden die beiden
Rückenbegrenzungen in der geometrischen Vorschau angezeigt, aber keine
automatischen Rillmarken ausgegeben.

**Grenzen:** idealisierte gleich große Felder; keine automatische
Fräs-, Greif-/Falzüberstand-, Zwischenbeschnitt-, Bundzuwachs- oder
Fadendickenkorrektur. Keine automatische Montage einzelner Umschlagseiten.
Das physische Falz- und Bindemuster sowie Rücken/Material müssen vor
Produktion geprüft werden.

## Phase 6.8 – Individueller Ausschießeditor

`mode:"manual"` ermöglicht freie rechteckige Nutzenpositionen, verschiedene
PDF-Quellseiten und Drehungen 0/90/180/270 Grad ohne Skalierung.

```json
{"mode":"manual","sheet_mm":[450,320],"margins_mm":[5,5,5,10],"bleed_mm":3,"gap_mm":[2,2],"duplex":true,"turn":"left_right","back_offset_mm":[0,0],"slots":[{"page":1,"back_page":2,"xy_mm":[15,20],"rotation":0,"back_rotation":0}],"guides":[{"kind":"fold","line_mm":[150,10,150,300],"print":false}],"print_count":100}
```

Jeder Nutzen referenziert seine Quellseite; `null` bedeutet unbedruckt.
Die Koordinaten beziehen sich auf die untere linke Ecke der **gedrehten**
TrimBox auf dem Schöndruck. Der Widerdruck wird mit gewählter Wendeachse
und Registerversatz daraus abgeleitet. Zusätzliche Rückseitendrehung
ist möglich, sofern die Endformatgeometrie unverändert passt. Bei
unbedrucktem Schöndruck dient die Rückseite als Formatvorlage und die
zusätzliche Rückseitendrehung muss null sein. Für jeden Nutzen kann die
Laufrichtung vorgegeben werden. Beschnitt ist einheitlich pro Bogen.

Im Editor werden Nutzen mit Maus/Touch verschoben, dupliziert, entfernt oder
numerisch auf 0,01 mm positioniert; alternative Quellseiten, Drehungen
und Vorschau der Gegenseite sind verfügbar. Die Serverprüfung verwirft
Überlappungen, fehlenden Beschnitt, unzureichende Abstände, nicht passende
Rückseiten, unzulässige Laufrichtung und Nutzen außerhalb des Druckbereichs.
Bis zu 250 Nutzen und 100 horizontale/vertikale Hilfslinien pro Form.
Hilfslinien sind standardmäßig reine Vorschau; explizite Druckmarken
dürfen nicht in die reservierten Nutzen oder andere Druckmarken hineinragen.

Vorlagen werden als portable JSON-Dateien mit Bogenparametern, Seitennummern,
Nutzenkoordinaten und Hilfslinien heruntergeladen und erneut geladen.
Keine PDF-Inhalte oder Freigabedaten werden gespeichert. Die Seitennummern
müssen bei einem anderen PDF erneut geprüft werden. Der Export enthält
`imposed.pdf`, `impose-report.json` und `manual-runlist.csv`.
Aktuell ist der Editor auf eine zusammengehörige Druckform begrenzt;
die Widerdruckpositionen sind gekoppelt, nicht frei unabhängig verschiebbar.

## Phase 6.9 – Raster und Bearbeitungsverlauf

Im individuellen Editor einen Nutzen auswählen und Spalten sowie Reihen angeben.
Der Ausgangsnutzen zählt mit. Die Kopien wachsen im Schöndruck nach rechts
und oben. Der Schritt umfasst das gedrehte Endformat, zweimal den Beschnitt
und den jeweiligen Abstand X oder Y. Er wird auf 0,01 mm aufgerundet.
Beide Seiten werden bei Duplex auf Platz und Abstand geprüft. Bei Konflikten
bleibt das vorhandene Layout erhalten. Die vollständige PDF-Prüfung erfolgt
bei der Bogenberechnung.

Rückgängig und Wiederholen umfassen bis zu 50 Änderungen an Nutzen und Linien.
Ein Raster oder ein Ziehvorgang zählt als ein Schritt. Globale Druckeinstellungen
sind ausgenommen. Das Laden einer Vorlage beginnt einen neuen Verlauf.

Für die Druckbogen-API überträgt der Editor vier Byte JSON-Länge (Big Endian),
die UTF-8-Anfrage (maximal 128 KiB) und die PDF als zusammenhängenden POST-Body
mit dem Medientyp application/x-printpilot-impose. Die bisherige Abfrageform
bleibt für bestehende Clients verfügbar.

## Phase 6.10 – Ausrichten, Gruppen und Zoom

Mit Umschalttaste oder „Mehrfachauswahl“ lassen sich einzelne Nutzen oder
Gruppen zur Auswahl hinzufügen und entfernen. Zum gemeinsamen Ziehen die
Mehrfachauswahl ausschalten und auf einem ausgewählten Nutzen beginnen.
Ein Klick in eine freie Fläche hebt die Auswahl auf. Gruppen bleiben beim
Speichern als JSON erhalten. Zum Bearbeiten einzelner Seiten die Gruppe lösen.

Die Ausrichtung verwendet die Endformatkanten der Auswahl. Beim Verteilen
bleiben die äußeren Kanten stehen. Der freie Platz zwischen mindestens drei
Nutzen oder Gruppen wird gleichmäßig aufgeteilt. „Bogenmitte“ bezieht sich
auf die physische Bogenmitte. Der Editor verwirft Anordnungen, die den
Druckbereich auf einer Seite verlassen oder Mindestabstände verletzen.
Manuelles Ziehen kann vorübergehend Konflikte erzeugen. Die verbindliche
Geometrieprüfung erfolgt beim Berechnen des Bogens.

Einrasten berücksichtigt Hilfslinien, Bogenmitte, Ränder, Nutzenkanten
und Abstände inklusive Beschnitt. Alt unterdrückt es während des Ziehens.
Die Ansicht bietet 100–400 % Zoom, Verschieben und einen vergrößerten
Arbeitsbereich. Ansichtseinstellungen verändern die PDF-Ausgabe nicht.

## Phase 6.11 – Motivvorschau und Registerkontrolle

Der manuelle Editor lädt bis zu sechs Seiten pro Anfrage vom lokalen PDF-Dienst.
Die Miniaturen zeigen das gerenderte Endformat einschließlich PDF-Seitendrehung.
Auf eine freie Stelle im Schöndruck ziehen oder erst die Miniatur und dann den
Bogen antippen. Auf vorhandenen Nutzen wird die Quellseite der angezeigten
Bogenseite ersetzt. Im Widerdruck bleiben die Positionen an den Schöndruck gekoppelt.

Die Registeransicht zeigt die zurückgespiegelte Rückseite im Schöndruck.
Die pink gestrichelte Kontur markiert das rückseitige Endformat einschließlich
des eingestellten Versatzes. Die Deckkraft ist von 0 bis 100 Prozent einstellbar.
Das ist eine geometrische Bildschirmhilfe mit reduzierter Auflösung (bis 256 px
pro Motiv). Für die Kontrolle des Beschnitts die gerenderte Bogenvorschau verwenden.
Die Registeransicht ersetzt weder Farbproof noch Maschinenkontrolle.

Aus dem linken Lineal lassen sich vertikale und aus dem unteren horizontale
Hilfslinien ziehen. Sie sind zunächst ungedruckt und wirken bei aktivem Einrasten
als Fanglinien. Die Maßanzeige gibt die Ausdehnung und die Koordinaten der
Auswahl im Schöndruck an. Miniaturen, Lineale und Durchsicht ändern die PDF
und die gespeicherten Vorlagen nicht.

## Phase 6.12 – Druckmarken und Bogenbeschriftung

Unter „Druckmarken und Bogenbeschriftung“ bis zu 40 Elemente pro Satz anlegen.
X und Y in Millimetern beziehen sich auf die linke untere Ecke des Elements
auf dem Bogen. Größen sind Schriftgrad in mm, Feldkantenlänge, Kreuzdurchmesser
oder Linienlänge. Die vier Drehwinkel laufen im Uhrzeigersinn. Vorlagen
(PrintPilot-Markensatz.json) speichern Geometrie, Art und Komponentenfilter.
Sie enthalten keine Auftragsdaten. Beschriftungen im PDF und das Prüfprotokoll
enthalten die angegebenen Daten.

Beschriftung in 100 % K mit Auftragsnummer, Kunde, Papier, Grammatur,
Auflage, Bogennummer, Formnummer und Seite. Bogen zählt die Druckbogenpaare,
Form die einzelnen Ausgabeseiten. Die Auflagenangabe auf dem Etikett ändert
keine Mengenberechnung. Eigene Grammatur für Umschlag und Inhalt.
Schrift als Vektorpfade über fontTools und eine lokale TrueType-Datei.
Standardpfade für DejaVu Sans bzw. Arial oder PRINTPILOT_MARK_FONT setzen.
Die PDF-Vorschau zeigt die tatsächlichen Pfade, die Layoutansicht ist schematisch.

Digitalstreifen mit CMYK-Volltönen und 50-Prozent-Feldern. Offsetstreifen
zusätzlich mit Sekundärfarben, Papierweiß und 20-/70-Prozent-Feldern.
Eigene DeviceCMYK-Prüffelder, kein zertifizierter Medienkeil oder Messstandard.
Greiferpfeil zeigt bei 0° nach unten, das Anlagedreieck hat bei 0° den
rechten Winkel links unten. Beide sind manuell platzierbare Kennzeichnungen.

Schnitt-, Falz- und Passermarken folgen der Wendung und dem Registerversatz.
Bei gemeinsamer Form stattdessen automatische symmetrische Marken verwenden.
Beschriftung, Farbfelder und Anlagezeichen bleiben an der eingestellten
Position pro Bogenseite. Die Prüfung umfasst Druckbereich, reservierte
Beschnittflächen und andere Marken. Das Layout wird bei Kollisionen abgelehnt.
Der Markensatz reserviert keinen Platz in der Nutzenoptimierung. Bei Bedarf
Nutzenzahl oder Anordnung ändern. Die Markensätze sind separat von den
Vorlagen des manuellen Editors speicherbar.

## Phase 6.13 – Maschinenprofile und Produktionsvorlagen

Unter „Ausschießen → Maschinen und Produktionsvorlagen“ ein Profil wählen
und mit „Profil übernehmen“ anwenden. Zwei Iridesse-Beispiele, Versant und
Offset dienen als Ausgangspunkt. Alle Beispielwerte sind frei gewählte
Testwerte, keine Herstellerangaben oder gemessenen Registerkorrekturen.

Bogenbreite und -höhe, vier Ränder einschließlich Greiferrand unten,
Wendung, Widerdruckversatz X/Y, Papierlaufrichtung, Beschnitt, Abstände,
automatische Schneide- und Passermarken sowie die aktivierten Zusatzmarken
bilden eine Vorlage. Ein Profil ohne Zusatzmarken deaktiviert den bisherigen
Markensatz. Das Verfahren, Druckart, Seiten, Auflagen und Auftragsdaten
werden separat eingestellt. Ein eigener Umschlag behält seine eigenen
Format- und Randeinstellungen. Bei einseitigem Druck wird kein Versatz
angewendet. Gemeinsame Formen benötigen einen Versatz von null.

Aktuelle Einstellungen unter einem neuen Namen speichern oder ein eigenes
Profil auswählen und aktualisieren. Die vier Startbeispiele bleiben erhalten.
Bis zu 100 eigene Vorlagen werden im lokalen Browserspeicher für dieselbe
Adresse und denselben Port gespeichert. Für Sicherung und Gerätewechsel
die Bibliothek als JSON exportieren. Der Import ergänzt die Bibliothek,
vergibt bei Namenskonflikten neue Namen und setzt die Prüfkennzeichnung
zurück. Die Vorlagen enthalten weder PDF-Inhalte noch die Auftragsfelder
der Beschriftung.

„An der Maschine geprüft“ ist eine manuelle Angabe zum gespeicherten
Profil. Bei abweichenden Einstellungen wird der Plan als geändert und
ungeprüft protokolliert. Das Prüfprotokoll enthält Profilname, Prüfstatus und
die effektiv verwendeten Planparameter. Eine automatische Druckfreigabe
oder eine Übertragung an die Druckmaschine erfolgt nicht.

## 7.1 · Objekte und Druckfarben

Nach Öffnen und Prüfung einer PDF im Seitenbereich **Objekte & Druckfarben** öffnen.
**Objekte im Dokument prüfen** listet auf der aktuellen Seite direkt gezeichnete
Pfade und Textausgaben nach Operatornummer, Fläche und Kontur auf. Die Auswahl
erfolgt in der Liste. Für gleiche Gerätefarbwerte oder alle Tonwerte einer
benannten Sonderfarbe kann der Bereich auf Seite oder Dokument erweitert werden.
Bei Überdrucken bleibt der vorhandene Überdruckmodus OPM erhalten.

- CMYK-Ziele sind manuelle Prozentwerte. Für Separation wird der Vollton mit
  dem Rasterwert multipliziert. Diese lineare Zuordnung wertet keine
  Tintentransformationsfunktion aus. Für ICC-Konvertierungen das Farbmanagement nutzen.
- Zwei benannte Separation-Farben lassen sich bei gleichem Rasterwert auf eine
  Zielplatte legen. Die Zieldefinition muss auf jeder betroffenen Seite bereits
  direkt verwendet sein. Unbenutzte Ressourcen können als leere Platten verbleiben.
- Profile korrigieren gleichmäßig skalierte Konturen unter der eingestellten
  Mindeststärke (Vorgabe 0,25 pt), überdruckendes Geräteweiß oder beides.
  Verzerrte Konturen, Textstrichstärken, DeviceN, komplexe Clippfade, Verläufe,
  eingebettete Formulare und Bilder werden nicht automatisch korrigiert.
- Vor der Freigabe den Umfang und die ausgelassenen Inhalte prüfen. Der Server
  erstellt den Plan erneut, prüft Dateihash und Freigabetoken und liefert
  corrected.pdf und color-report.json in einer ZIP-Datei. Die Originaldatei
  bleibt erhalten. Bei PDF/X die Hinweise zur Arbeitskopie beachten.

Die optionale Vorschau benötigt eine aktuelle Ghostscript-Installation mit
dem Kommando gs und dem Gerät tiffsep. Die Simulation zeigt das Original
ohne Annotationen, eingepasst in 1000 × 1000 Pixel. Sie summiert die gerenderten
Prozess- und Sonderfarbplatten inklusive technischer Farben. Rot markiert Werte
oberhalb der gewählten Grenze (Vorgabe 300 %). Kleine Flächen können bei der
Rasterung verloren gehen. Die Werte hängen von Ghostscripts Farbmanagement und
verfügbaren Platten ab. Vor Produktion die Ausgabe am Ziel-RIP prüfen.

## 7.2 · Interaktive Objektbearbeitung

**Objekte & Druckfarben** öffnen und das Werkzeug **Objekt auswählen**
aktivieren. Ein Klick in die Seitenvorschau ermittelt den Farbauftrag eines
Text- oder Vektorobjekts. Zwei temporäre Renderings mit komplementären
Kennfarben dienen der Trefferauswahl. An Kanten, bei Transparenz, winzigen
Objekten oder komplexen Überlagerungen kann die Zuordnung scheitern.
Vor der Freigabe den markierten Listeneintrag und die Vorschau prüfen.

- **Pipette** übernimmt die Zielfarbe eines zweiten Objekts. CMYK und Grau
  werden direkt ausgewertet. Für RGB gilt eine einfache rechnerische Näherung.
  Für farbverbindliche Umrechnungen die ICC-Funktionen nutzen. Sonderfarben
  lassen sich innerhalb desselben Ressourcenbereichs zusammenführen.
- **Verschachtelung** bis acht Form-XObject-Ebenen. Bei Einzelauswahl wird
  nur die betroffene Platzierung kopiert. Ausgenommen sind unter anderem
  Transparenzgruppen, geerbte benannte Farbräume, Bilder und externe Verweise.
- **Deckkraft** ändert die Alpha-Konstante für Fläche oder Kontur. Softmasken
  und Mischmodi bleiben bestehen. Die Aktion **Ebenen beim Öffnen** steuert
  die Standardsichtbarkeit vorhandener einfacher PDF-Ebenen nach der Objektprüfung.
  Gesperrte Ebenen und dynamische Konfigurationen bleiben ausgenommen.
- **Vorher / Nachher vergleichen** zeigt die aktuelle Seite und die
  geplante Änderung mit Schieberegler. Die Vorschau wird aus dem geprüften
  Plan erzeugt. Zum Übernehmen ist eine eigene Bestätigung erforderlich.
- **In Arbeitskopie übernehmen** öffnet die neue PDF und ermöglicht weitere
  Bearbeitungen. Zurück und Wiederholen gelten für diese Arbeitskopien im
  geöffneten Tab. Bis zu 20 Schritte, insgesamt bis zu 256 MiB Dateidaten.
  Bei einer neuen Änderung nach Zurück entfällt der nachfolgende Verlauf.
  Vor dem Öffnen einer anderen Datei oder Neuladen den Stand als PDF sichern.
  Der ZIP-Export mit Protokoll ist separat und ändert den Verlauf nicht.

## 7.3 · Aktionslisten und Stapelverarbeitung

Im Seitenbereich **Aktionslisten → Profile & Stapelverarbeitung** öffnen.
Die Vorlagen „Iridesse – Druckdaten vorbereiten“ und „Offset – Druckdaten
vorbereiten“ sind editierbare Startwerte. Beide sparen überdruckendes
Geräteweiß aus und verstärken dünne Vektorkonturen. Vorgaben für die Iridesse
sind 0,25 pt und 250 ppi, für Offset 0,30 pt und 300 ppi. Der Beschnitt
beträgt bei der Prüfung jeweils 3 mm. Diese Werte sind keine Drucknormen.
Die Prüfung der Auflösung, des Beschnitts und des nominalen Farbauftrags
korrigiert diese Eigenschaften nicht automatisch.

1. Namen, Druckverfahren und Prüfgrenzen anpassen. Bis zu 20 Schritte anlegen,
   duplizieren, verschieben oder entfernen. Eigene Listen im Browser speichern
   oder als JSON exportieren und später importieren. Die Bibliothek gilt für
   den aktuellen Browser und die lokale Serveradresse einschließlich Port.
2. Pro Schritt eine Aktion und die gewünschten Bedingungen wählen. Alle
   Bedingungen gelten gemeinsam. Zahlenlisten mit Schrägstrichen trennen.
   Leere Filter schränken die Auswahl nicht ein. „Seitenzahl im Dokument“
   prüft die Gesamtzahl. Seitenauswahl und Bereich beziehen sich auf die
   Seitennummer ab 1. Das Format verlangt eine explizite TrimBox, beachtet
   Rotation und UserUnit und erlaubt ±0,1 mm je Achse.
3. Die geöffnete PDF oder bis zu 30 PDFs mit insgesamt maximal 100 MiB
   wählen. „Stapel prüfen“ simuliert alle Schritte nacheinander an temporären
   Arbeitskopien. Jeder Schritt liest den letzten Stand neu. Bei einem Fehler
   wird keine Teilkorrektur dieser Datei ausgegeben. Andere Dateien laufen
   weiter. Zeitlimit pro Datei und Durchlauf 90 Sekunden.
4. Fehler, Warnungen, Seiten und ausgelassene Inhalte prüfen. Gewünschte
   Dateien markieren und bestätigen. Beim Export muss der neu berechnete
   Bericht einschließlich Quell- und Ergebnishash mit der Vorschau übereinstimmen.
   Das ZIP enthält eine nummerierte Kopie je geänderter PDF, HTML- und
   JSON-Protokolle je erfolgreich ausgewählter Datei und Stapelbericht.json.
   Der Stapelbericht umfasst die beim Export ausgewählten Dateien. Bereits
   bei der Planung abgelehnte PDFs werden nur in der Oberfläche gemeldet.

Unterstützt werden Farbwechsel auf feste CMYK-Werte, reines Schwarz für
CMYK-Text mit 100 % K und weiteren Anteilen, Überdrucken, Aussparen,
Weißkorrektur, Deckkraft und Haarlinien. Ohne Filter trifft ein Farbwechsel
alle unterstützten Farben. Sonderfarbtöne werden linear skaliert. Für
ICC-Umrechnungen das Farbmanagement nutzen. Es gelten die Grenzen der
Objektbearbeitung aus 7.2. Die Berichte dienen der Kontrolle und ersetzen
keine Druckfreigabe. Die Originaldateien bleiben unverändert.

## 7.4 · Randmotiv, Sicherheitsabstand und Beschnittkorrektur

Im Bereich **Beschnittzugabe** die vier Zielwerte in der Reihenfolge links,
oben, rechts, unten festlegen. Bei individuellen Werten jede Seite in der
Vorschau aufrufen und die Werte übernehmen. **Randmotiv & Abstände prüfen**
untersucht die Seitenauswahl mit PyMuPDF (siehe requirements.txt).
Eine explizite TrimBox ist erforderlich. Seiten ohne eindeutiges Endformat
werden gemeldet und ausgelassen.

- Die Prüfung unterscheidet deklarierte BleedBox und sichtbaren Rand.
  Je Kante werden 100 Punkte 0,25 mm innerhalb des Endformats abgetastet.
  Bei einer erkennbaren Färbung wird an 20, 55 und 90 Prozent des
  angeforderten Beschnitts nach Motiv gesucht. Ein unterbrochener Verlauf
  ist ein Hinweis. Weiß, sehr helle Farben, schmale Linien und absichtlich
  wechselnde Motive können das Ergebnis beeinflussen.
- Der Sicherheitsabstand beträgt anfangs 3 mm. Orange Rahmen markieren
  Text und kleinere Grafikobjekte in der Gefahrenzone. Die Klassifikation
  als mögliches Logo ist eine Näherung anhand der Ausdehnung. Objekte über
  75 Prozent der Breite oder Höhe sind vom Grafikfilter ausgenommen.
  Pro Seite werden die ersten 50 Treffer gezeigt. Ein negativer Abstand
  bedeutet, dass der Objektbereich über eine Schnittkante hinausreicht.
- **Randstreifen strecken** verlängert den äußersten Streifen von bis zu
  0,1 mm mit einer positiven Skalierung. Wie beim Spiegeln müssen MediaBox
  und CropBox der geschützten Fläche entsprechen. Bei bereits ausreichender
  BleedBox werden vorhandene Ränder dabei nicht überschrieben.
- **Hintergrundfarbe verlängern** übernimmt die erste deckende, achsenparallele
  Rechteckfüllung in Gerätegrau, RGB oder CMYK, sofern sie das Endformat
  vollständig abdeckt. Die Farbe wird hinter das Motiv außerhalb der TrimBox
  gelegt. Für Fotos und Verläufe ein anderes Verfahren wählen.
- **Schnittmarken entfernen** erkennt vollständige Sätze aus acht gleichartigen,
  schwarzen bzw. in Passerfarbe angelegten Vektorlinien außerhalb der
  geschützten Fläche. Die Erkennung verlangt 1–12 mm Länge, 0,3–12 mm Abstand
  zum Endformat und höchstens 0,6 pt Stärke. Nur die zugehörigen separaten
  Zeichenbefehle werden deaktiviert. Seitenrahmen bleiben erhalten.
  Bei eingebetteten Bildern, Formularen und uneindeutigen Linien keine
  automatische Entfernung.

Den Plan erstellen, die Vorher-Nachher-Vorschau vergrößern und die Kopie
erst nach Sichtkontrolle bestätigen. In **Aktionslisten** stehen die
Randprüfung, Spiegeln, Strecken, Hintergrundverlängerung und Schnittmarken
als eigene Schritte mit Seitenfiltern bereit. Die Randprüfung verwendet die
Beschnittvorgabe des Profils. Sie kann vor und nach einer Korrektur stehen.
Die erzeugten Druckdaten benötigen weiterhin eine fachliche Freigabe.

## 7.5 · Druckfarben und Softproof

Unter **Farbmanagement → Druckfarben & Softproof** den Objektbereich und
die Korrektur für das gesamte Dokument auswählen. Der Plan enthält die
Original- und Zielwerte der erkannten Flächen und Konturen. Vor der Bestätigung
kann die aktuelle Seite als temporäre Korrekturvorschau gerendert werden.
Der ZIP-Export enthält eine neue PDF und das JSON-Protokoll.

- Neutralgrau und Tiefschwarz setzt Gerätegrau, gleichkanaliges RGB sowie
  gleiche CMY-Anteile bei 100 % K auf reines K. Bereits reines K bleibt erhalten.
- Auch farbige Objekte lassen sich ausdrücklich in K umwandeln. Diese
  rechnerische Grauwertnäherung entfernt Prozessfarbe aus Text und Vektoren.
  Bilder und Sonderfarben bleiben unverändert. Die Abrechnung einer Seite
  wird vom RIP bestimmt. Separationsprüfung vor der Ausgabe empfohlen.
- Für Grenzwerte von 100 bis 400 % werden CMY-Anteile eines einzelnen
  DeviceCMYK-Objekts proportional reduziert. K bleibt konstant. Überlagerungen,
  Bildpixel und Rasterwerte von Sonderfarben sind nicht Teil dieser Korrektur.
  Farbabweichungen sind möglich. Diese drei Verfahren gibt es auch in Aktionslisten.
- ICC-Umrechnung nutzt ein ausdrücklich gewähltes Quellprofil für den passenden
  Gerätefarbraum RGB, Grau oder CMYK. Die Umrechnung nach DeviceCMYK erfolgt
  mit LittleCMS. Überschriebene PDF-Standardfarbräume werden ausgelassen.
  Ein abweichender vorhandener Output Intent blockiert die Konvertierung.
  Es wird kein neuer Output Intent eingebettet. Für unterstützte RGB-Bilder
  weiterhin den eigenen Modus unter ICC-Profile & Farbkonvertierung verwenden.
- Eigene Kombinationen aus Profilen, Intent, Tiefenkompensierung und
  Schwarzausnahme lassen sich lokal benennen und speichern. Die ICC-Dateien
  müssen im lokalen Profilarchiv vorhanden sein. Keine Maschinenprofile enthalten.
- Umbenennen betrifft unterstützte Separation-Objekte mit unverändertem
  Tonwert und unveränderter Alternativfarbe. Bei eingeschränkter Auswahl oder
  komplexen Ressourcen kann die bisherige Platte bestehen bleiben.
- Der Softproof bezieht sich auf die Originalseite. Ghostscript rendert
  ins CMYK-Zielprofil. Die sRGB-Anzeige wird mit LittleCMS relativ oder
  bei Papierweißsimulation absolut farbmetrisch berechnet. Die Darstellung
  ist profil- und monitorabhängig. Keine verbindliche Druckfreigabe.
