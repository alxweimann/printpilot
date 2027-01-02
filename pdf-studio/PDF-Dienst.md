# PDF Studio 8.0 in PrintPilot 2.1

Der geschützte Test-Worker liefert die Oberfläche unter /pdf-studio/ aus.
Nur der Superadmin hat anfangs Zugriff. In der Modulverwaltung kann er PDF Studio global deaktivieren oder für einzelne Benutzer freigeben. DISPLAY bleibt ausgeschlossen. Cloudflare Access muss das jeweilige Konto ebenfalls zulassen.

## Am Arbeitsplatz

- Windows x64 braucht Python 3.12 mit Python-Launcher. Start.cmd ausführen.
- macOS braucht Python 3.12 und Poppler. Start.command ausführen oder im Terminal mit bash öffnen.
- Der erste Start installiert die Python-Abhängigkeiten in .venv. Für Separationen zusätzlich Ghostscript installieren. ICC-Konvertierung benötigt LittleCMS und passende Profile.
- Im Browser anmelden, den 16-stelligen Code aus dem Startfenster eingeben und bei Nachfrage lokalen Zugriff erlauben. Das Fenster geöffnet lassen. Bei einem Kontowechsel den Dienst mit Strg+C beenden und neu starten.

Der Dienst lauscht nur auf 127.0.0.1:8766. Keine Portfreigabe einrichten.
Der Code gilt bis zum Ende dieses Prozesses. Keine Codes weitergeben.
PDF-Dateien und ICC-Profile werden lokal verarbeitet. Gespeicherte Einstellungen liegen im jeweiligen Browser, ICC-Profile unter ~/.printpilot/studio-21/icc. Der Zugriff auf den lokalen Rechner ist separat zu schützen.
Die Weboberfläche prüft die Freigabe vor jeder Anfrage, bei Fokus und alle 30 Sekunden. Ein Entzug löscht keine lokalen Kopien und beendet keine bereits gestarteten Python-Prozesse.
Nur vertrauenswürdige Testdateien verwenden und das Ergebnis separat prüfen. Die eigenständige lokale Variante über service.py läuft unabhängig von der Webanmeldung.

## Größenänderungen und Stanzlinien ab 7.6

Zuerst den alten Dienst mit Strg+C beenden. Das neue Paket separat entpacken und starten. Nach dem Verbinden in PrintPilot die Datei Stanztest.pdf öffnen. Die zwei Seiten sind absichtlich gleich aufgebaut.

- Die blaue Fläche auswählen. Unter „Größe ändern / skalieren“ die Breite in mm oder die horizontale Skalierung in Prozent einstellen. Der Mittelpunkt bleibt fest. Die Achsen liegen im lokalen Koordinatensystem des Objekts. Die geometrischen Maße schließen die Strichstärke aus, die Kontur skaliert mit.
- „Objekt entfernen“ entfernt den gesamten gemalten Pfad inklusive aller Teilpfade und der Kontur oder die gewählte Bildplatzierung. Keine sichere Schwärzung. Bilddaten und ungenutzte Ressourcen können im PDF verbleiben.
- „Stanzlinien“ wählen und die gewünschte Sonderfarbkontur anhand ihres Namens auswählen. Der Bereich „Aktuelle Seite“ erfasst alle unterstützten Striche dieser Farbe auf der gewählten Seite. „Gesamtes Dokument“ umfasst auch andere Seiten. Prüfe den Plan auf gleichfarbige Gestaltungselemente. Der Vergleich zeigt jeweils nur die aktuelle Seite.
- Auf der Testseite müssen nach dem Entfernen beider Konturen die blaue Füllung, das kleine magentafarbene Quadrat und das zweifarbige Bild übrig bleiben. Die Sonderfarbe bleibt wegen des Quadrats absichtlich vorhanden.
- Zuerst vergleichen. Danach die Änderung bestätigen und in eine Arbeitskopie übernehmen oder als Kopie mit Prüfprotokoll herunterladen.

Bearbeitbar sind unterstützte Vektorpfade und einfache platzierte Bilder. Text, Verläufe, Masken, komplexe Gruppen und nicht unterstützte Farbräume sind ausgenommen. Unter Umständen erkennt der Dienst nur einen Teil der Konturen. Seitenrahmen und vorhandene Beschneidungen bleiben erhalten. Ausgaben und Separationen vor Produktion separat prüfen.

## TrimBox ab 7.7

Alten Dienst beenden und dieses Paket in einem eigenen Ordner entpacken. Nach dem Start die geschützte Testseite neu laden und verbinden.

Links „TrimBox“ oder im Befund „TrimBox definieren“ wählen. Entweder den Sichtbereich jeder Seite übernehmen oder ein festes Endformat in mm mittig im Sichtbereich setzen. Bei Druckmarken oder vorhandenem Beschnitt ist der Sichtbereich oft größer als das gewünschte Endformat. Die gestrichelte Vorschau zeigt nur die angezeigte Seite.

„TrimBox in Kopie setzen“ ändert die aktuelle Seite oder auf Wunsch alle Seiten und prüft die Arbeitskopie neu. Die Schaltfläche „Arbeitskopie speichern“ sichert sie als PDF. Unter „Objekte“ kann die Änderung im Sitzungsverlauf rückgängig gemacht werden. Bei unpassenden Rahmen oder nicht unterstützten Dokumentfunktionen wird die Änderung abgebrochen. Die Funktion erzeugt keinen zusätzlichen Beschnitt und skaliert das Motiv nicht.

## Preflight 8.0

Den bisherigen Dienst mit Strg+C beenden und die neue ZIP-Datei vollständig in einen eigenen Ordner entpacken. Windows nutzt Start.cmd, macOS Start.command. Bei fehlendem Ausführungsrecht im Terminal in den entpackten Ordner wechseln und bash Start.command ausführen. Die geschützte Testseite unter https://printpilot-mini-v21-test.alex-weimann.workers.dev/pdf-studio/ neu laden und mit dem neuen Code verbinden.

Zum Ausprobieren die beigelegte Testdruck-8.pdf im Profil Offsetdruck öffnen. Die Beispieldatei enthält absichtlich mehrere Probleme. „Weiß steht auf Überdrucken“ öffnen und „Weiß aussparen · Vorschau“ wählen. Vor dem Bestätigen die Änderungsliste lesen. Die normale Bildschirmvorschau simuliert Überdruck nicht zuverlässig. Die Separationen zusätzlich kontrollieren. Erst nach Bestätigung „Anwenden und erneut prüfen“ wählen. Die Haarlinie bleibt bis zu ihrer eigenen Korrektur sichtbar. Der Korrekturvorschlag betrifft alle unterstützten Treffer der aktuellen Seite. Der Haarlinienvorschlag setzt 0,25 pt und überspringt Sonderfarbkonturen. Das Original bleibt erhalten.

Die Randprüfung nimmt Stichproben auf bis zu 32 geeigneten Seiten mit definiertem Endformat und ausreichender BleedBox. Weitere Seiten meldet der Bericht. Helle Motive, weiße Ränder oder sehr schmale Details von Hand prüfen. „Rand ansehen“ öffnet die gesonderte Prüfung. Ein absichtlich weißer Rand braucht keine automatische Spiegelung.

Bei eingestelltem Farbauftragslimit prüft der Dienst zusätzlich einfache 8-Bit-DeviceCMYK-Bilder ohne Maske und abweichendes Decoding, unkomprimiert oder Flate, bis insgesamt 16 Millionen Bildpixel. Der Wert beschreibt die Eingangsdaten. Die gerenderte Gesamtflächendeckung und die PDF/X-Konformität bleiben separat zu prüfen. ICC-RGB wird anhand der Profilkennzeichnung erkannt. Komplexe Objekte können außerhalb der Bearbeitungsfunktionen liegen. Technische Konturen und Farben vor der Ausgabe kontrollieren.
