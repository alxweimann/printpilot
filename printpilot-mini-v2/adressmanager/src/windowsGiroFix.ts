/**
 * Optional Windows-only repair for InDesign image fields.
 * Never changes the original merge file or the actual PNG assets.
 * Absolute paths can be created only after the user extracts the ZIP.
 */
export const windowsGiroCmd = [
  '@echo off',
  'setlocal',
  'cd /d "%~dp0"',
  'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0GiroCode_Windows_Pfade.ps1"',
  'set "result=%ERRORLEVEL%"',
  'echo.',
  'if not "%result%"=="0" echo Fehler: Es wurde keine Windows-Variablendatei erstellt.',
  'pause',
  'exit /b %result%'
].join('\r\n') + '\r\n';

export const windowsGiroPowerShell = String.raw`# AdressManager 2.0 - Windows InDesign GiroCode image paths
# Converts only the @GiroCode field in an additional local copy.
# Run from the extracted production directory by double-clicking the CMD file.
$ErrorActionPreference = 'Stop'
try {
    $root = Split-Path -Parent $MyInvocation.MyCommand.Path
    $source = Join-Path $root 'Variablen.txt'
    $target = Join-Path $root 'Variablen_Windows.txt'
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
        throw 'Variablen.txt fehlt im selben Ordner wie dieses Skript.'
    }
    if (Test-Path -LiteralPath $target) {
        throw 'Variablen_Windows.txt existiert bereits. Zum Schutz vorhandener Daten nicht ueberschrieben.'
    }
    $bytes = [System.IO.File]::ReadAllBytes($source)
    if ($bytes.Length -lt 4 -or ($bytes.Length % 2) -ne 0 -or $bytes[0] -ne 255 -or $bytes[1] -ne 254) {
        throw 'Variablen.txt muss UTF-16 LE mit BOM sein.'
    }
    $text = [System.Text.Encoding]::Unicode.GetString($bytes, 2, $bytes.Length - 2)
    $crlf = [string][char]13 + [string][char]10
    $lines = $text.Split([string[]]@($crlf), [System.StringSplitOptions]::None)
    if ($lines.Count -lt 2) { throw 'Keine Datenzeilen vorhanden.' }
    $header = $lines[0].Split([char]9)
    $imageIndex = [array]::IndexOf($header, '@GiroCode')
    if ($imageIndex -lt 0) { throw 'Spalte @GiroCode fehlt.' }
    if ($imageIndex -ne [array]::LastIndexOf($header, '@GiroCode')) {
        throw 'Doppelte GiroCode-Spalte gefunden.'
    }
    if ($header[0] -ne 'AM_Datensatz_ID' -and $header[0] -ne 'AM_Interne_Datensatz_ID') {
        throw 'Datensatz-ID-Spalte fehlt oder steht nicht an erster Stelle.'
    }
    $seen = @{}
    $count = 0
    for ($i = 1; $i -lt $lines.Count; $i++) {
        if ($i -eq ($lines.Count - 1) -and $lines[$i] -eq '') { continue }
        $cells = $lines[$i].Split([char]9)
        if ($cells.Length -ne $header.Length) {
            throw ('Spaltenanzahl stimmt in Datenzeile ' + $i + ' nicht.')
        }
        $id = $cells[0]
        if ($id -cnotmatch '^R[0-9]{6,}$' -or $seen.ContainsKey($id)) {
            throw ('Ungueltige oder doppelte Datensatz-ID in Zeile ' + $i + '.')
        }
        $seen[$id] = $true
        $expected = 'QR/' + $id + '.png'
        if ($cells[$imageIndex] -cne $expected) {
            throw ('Bildzuordnung stimmt nicht zu Datensatz ' + $id + '.')
        }
        $absolute = [System.IO.Path]::GetFullPath((Join-Path $root ('QR\' + $id + '.png')))
        if (-not (Test-Path -LiteralPath $absolute -PathType Leaf)) {
            throw ('QR-Datei fehlt: ' + $id + '.png')
        }
        $cells[$imageIndex] = $absolute
        $lines[$i] = [string]::Join([char]9, [string[]]$cells)
        $count++
    }
    if ($count -eq 0) { throw 'Keine GiroCode-Datensaetze vorhanden.' }
    $result = [string]::Join($crlf, [string[]]$lines)
    $resultBytes = [System.Text.Encoding]::Unicode.GetBytes($result)
    $output = New-Object byte[] ($resultBytes.Length + 2)
    $output[0] = 255
    $output[1] = 254
    [System.Array]::Copy($resultBytes, 0, $output, 2, $resultBytes.Length)
    # CreateNew refuses to overwrite an existing output, including races.
    $stream = New-Object System.IO.FileStream($target, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write)
    try { $stream.Write($output, 0, $output.Length) } finally { $stream.Dispose() }
    Write-Host ('ERFOLG: ' + $count + ' GiroCodes geprueft.')
    Write-Host 'Neue Datei: Variablen_Windows.txt'
    Write-Host 'InDesign: Diese Datei als Datenquelle auswaehlen.'
    exit 0
} catch {
    Write-Host ('FEHLER: ' + $_.Exception.Message) -ForegroundColor Red
    exit 1
}
`;
export const windowsGiroReadme = [
  'AdressManager 2.0 - GiroCode fuer Adobe InDesign unter Windows',
  '',
  'Der normale Mac-/Standard-Export Variablen.txt bleibt unveraendert.',
  'Windows kann die relativen QR-Bildverweise in InDesign unter Umstaenden nicht finden.',
  '',
  '1. Das komplette Produktions-ZIP in einen lokalen Ordner entpacken.',
  '2. GiroCode_Windows_Start.cmd in diesem Ordner doppelt anklicken.',
  '3. Das Fenster muss ERFOLG anzeigen (alle PNG-Dateien vorhanden).',
  '4. In Adobe InDesign Variablen_Windows.txt als Datenquelle auswaehlen.',
  '5. Vor dem Druck GiroCode-Lesbarkeit und richtige Datensatzzuordnung pruefen.',
  '',
  'Es wird ausschliesslich eine weitere TXT mit absoluten Windows-Bildpfaden erzeugt.',
  'Die Originaldatei, QR-PNGs, Datensatzreihenfolge und Zahlungsdaten bleiben unveraendert.',
  'Datei und QR-Ordner danach nicht verschieben; ggf. die Windows-Datei erneut erstellen.',
  'Existiert Variablen_Windows.txt bereits, wird sie aus Sicherheitsgruenden NICHT ueberschrieben.'
].join('\r\n') + '\r\n';
