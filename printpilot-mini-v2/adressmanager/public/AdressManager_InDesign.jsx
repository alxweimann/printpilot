/* AdressManager 2.0 – InDesign data merge helper (Windows + macOS).
 * Run from InDesign Scripts panel with the ORIGINAL TEMPLATE open.
 * Does not overwrite source files or template.
 */
(function () {
  function stop(message) { alert('AdressManager: ' + message); return; }
  if (app.documents.length === 0) return stop('Bitte zuerst die InDesign-Vorlage öffnen.');
  var template = app.activeDocument;
  if (template.modified) return stop('Bitte die Vorlage zuerst speichern. Ungespeicherte Änderungen verhindern die Zusammenführung.');
  var source = File.openDialog('AdressManager: geprüfte Variablen.txt auswählen', '*.txt');
  if (!source) return;
  if (!source.exists || !/\.txt$/i.test(source.name)) return stop('Nur eine vorhandene TXT-Datenquelle ist zulässig.');
  var data = '';
  try {
    source.encoding = 'UTF-16';
    if (!source.open('r')) return stop('Die TXT-Datei konnte nicht gelesen werden.');
    data = source.read();
    source.close();
  } catch (e) {
    try { source.close(); } catch (ignore) {}
    return stop('Die Datenquelle konnte nicht geprüft werden: ' + e);
  }
  if (data.charAt(0) === '\uFEFF') data = data.substring(1);
  var lines = data.split(/\r\n|\n|\r/);
  if (lines.length < 2) return stop('Die Datei enthält keine Datensätze.');
  var fields = lines[0].split('\t');
  if (fields.length < 2 || (fields[0] !== 'AM_Datensatz_ID' && fields[0] !== 'AM_Interne_Datensatz_ID')) {
    return stop('Die Datei besitzt keine gültige AdressManager-Datensatz-ID.');
  }
  var fieldNames = {};
  for (var c = 0; c < fields.length; c++) {
    if (!fields[c] || fieldNames['field:' + fields[c]]) return stop('Leerer oder doppelter Spaltenname: ' + fields[c]);
    fieldNames['field:' + fields[c]] = true;
  }
  var seen = {};
  var count = 0;
  for (var i = 1; i < lines.length; i++) {
    if (i === lines.length - 1 && lines[i] === '') continue;
    var cells = lines[i].split('\t');
    if (cells.length !== fields.length || !cells[0] || seen['id:' + cells[0]]) return stop('Ungültige Feldanzahl oder doppelte Datensatz-ID in Zeile ' + (i + 1) + '.');
    seen['id:' + cells[0]] = true;
    count++;
  }
  if (count === 0) return stop('Die Datei enthält keine Datensätze.');
  if (!confirm('AdressManager – Datenzusammenführung\n\nVorlage: ' + template.name + '\nQuelle: ' + source.fsName + '\nDatensätze: ' + count + '\n\nDie Vorlage wird nicht überschrieben. Fortfahren?')) return;
  try {
    template.dataMergeProperties.selectDataSource(source);
    template.dataMergeProperties.mergeRecords();
    alert('Zusammenführung gestartet. Bitte das neue Dokument prüfen und separat speichern. Die Vorlage bleibt erhalten.');
  } catch (e) {
    stop('InDesign-Zusammenführung fehlgeschlagen: ' + e + '\nDie Vorlage wurde nicht automatisch gespeichert.');
  }
}());
