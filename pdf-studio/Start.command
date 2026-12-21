#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
echo "PrintPilot PDF Studio 7.5 · lokaler Test"
if ! command -v python3.12 >/dev/null || ! command -v pdftoppm >/dev/null; then
  echo 'Python 3.12 oder Poppler fehlt. Bitte zuerst die Anleitung LESEN.txt öffnen.'
  exit 1
fi
if command -v brew >/dev/null; then
  export DYLD_FALLBACK_LIBRARY_PATH="$(brew --prefix)/lib:/usr/local/lib:/usr/lib"
fi
if ! command -v gs >/dev/null; then echo 'Ohne Ghostscript steht die Separationsvorschau nicht zur Verfügung.'; fi
if [ ! -x .venv/bin/python ]; then python3.12 -m venv .venv; fi
if ! cmp -s requirements.txt .venv/installed.txt; then
  echo "Einmalige Installation der Python-Pakete im Testordner …"
  .venv/bin/python -m pip install -r requirements.txt
  cp requirements.txt .venv/installed.txt
fi
exec .venv/bin/python connector.py
