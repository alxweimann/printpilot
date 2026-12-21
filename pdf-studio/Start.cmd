@echo off
setlocal
cd /d "%~dp0" || goto error
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
set "PYTHONPATH="
set "PYTHONHOME="
echo PrintPilot PDF Studio 7.5 - lokaler Windows-Test
if exist ".venv\Scripts\python.exe" goto packages
py -3.12 -c "import struct; assert struct.calcsize('P')==8" >nul 2>&1
if errorlevel 1 goto fallback
py -3.12 -m venv .venv || goto error
goto packages
:fallback
python -c "import sys,struct; assert sys.version_info[:2]==(3,12) and struct.calcsize('P')==8" >nul 2>&1
if errorlevel 1 goto missing
python -m venv .venv || goto error
:packages
fc /b "requirements.txt" ".venv\installed.txt" >nul 2>&1
if not errorlevel 1 goto studio
echo Installiere Python-Pakete im Testordner. Internetverbindung erforderlich.
".venv\Scripts\python.exe" -m pip install --only-binary=:all: -r "requirements.txt" || goto error
copy /y "requirements.txt" ".venv\installed.txt" >nul || goto error
:studio
".venv\Scripts\python.exe" connector.py
if errorlevel 1 goto error
exit /b 0
:missing
echo Python 3.12 fuer Windows x64 fehlt. Siehe LESEN.txt.
pause
exit /b 1
:error
echo Start fehlgeschlagen. Bitte die Meldung oben beachten.
pause
exit /b 1
