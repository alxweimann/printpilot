# Toolsammlung – isolierte 2.1-Testumgebung

Die Toolsammlung ist ein eigenständig freischaltbares Modul. Globale Freigabe und Benutzerrechte sind erforderlich; DISPLAY hat keinen Zugriff. Originalskripte bleiben privat. Das öffentliche Repository enthält nur den Katalog mit Dateinamen, Versionen, Größen und Prüfsummen, keine JSX-Inhalte.

## Installation (SUPERADMIN)
1. Modul in der Modulverwaltung global aktivieren.
2. Privates ZIP mit den zwölf Originalskripten lokal entpacken.
3. Unter `/toolsammlung/` im Bereich „Originalskripte installieren“ alle JSX-Dateien auswählen und installieren. Seite neu laden.
4. Berechtigten Benutzern das Modul individuell freischalten.

Nur die im Katalog festgelegte Dateigröße und SHA-256-Prüfsumme werden akzeptiert. Binärdaten werden ausschließlich in der isolierten Test-D1-Datenbank gespeichert, nicht in GitHub; jeder Download prüft die Identität erneut und setzt `no-store` sowie `Content-Disposition: attachment`. Downloads werden nach einer Sperrung nicht mehr ausgegeben. Bereits lokal gespeicherte Dateien können nicht zurückgerufen werden. Der Katalog führt keine Skripte serverseitig oder im Browser aus.

Die Originalskripte werden bewusst nicht geändert. Browser und InDesign sind getrennt; die Skriptausführung muss in InDesign selbst erfolgen. Der 8-Seiten-Falzproof ist ausdrücklich nicht produktionsfreigegeben. Der QR-Generator hat laut Originaldateiname Version 1.7; die interne Kommentarzeile mit älterer Version bleibt unverändert. Mimaki-Calc und kundenspezifische Testskripte sind nicht Teil dieses ersten Katalogs.

## Tests
`npm test` prüft Berechtigungen, Navigationslink, Sperrung, unzulässige Installationen und Dateipfade. Mit `PP_TOOLS_ORIGINALS=/pfad/zu/entpackten/originalen npm test` werden zusätzlich alle zwölf echten Originaldateien durch Installation und Download bytegenau verglichen. Ohne private Dateien wird dieser Test bewusst übersprungen.
