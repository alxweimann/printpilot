# PDF Studio 7.5 in PrintPilot 2.1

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
