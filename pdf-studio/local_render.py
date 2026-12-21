"""Small Windows renderer for the page and sheet previews in this distribution."""
import os
from pathlib import Path
import shutil
import sys


def ghostscript():
    if os.name != 'nt':
        return 'gs'
    for name in ('gswin64c','gswin32c','gs'):
        found=shutil.which(name)
        if found:
            return found
    if os.name=='nt':
        root=Path(os.environ.get('ProgramFiles',r'C:\Program Files'))/'gs'
        for exe in sorted(root.glob('gs*/bin/gswin64c.exe'),reverse=True):
            if exe.is_file():
                return str(exe)
    raise ValueError('Für Separationen bitte Ghostscript installieren und das Studio neu starten.')


def renderer():
    if os.name != 'nt':
        exe = shutil.which('pdftoppm')
        return [exe] if exe else []
    return [sys.executable,str(Path(__file__).resolve())]


def main(args):
    import pymupdf as mu
    def value(key):
        return args[args.index(key)+1]
    if '-aa' in args:
        mu.TOOLS.set_aa_level(0)
    with mu.open(args[-2]) as doc:
        page=doc[int(value('-f'))-1]
        media=page.mediabox
        page.set_cropbox(mu.Rect(media.x0,0,media.x1,media.height))
        zoom=float(value('-r'))/72 if '-r' in args else float(value('-scale-to'))/max(page.rect.width,page.rect.height)
        if not 0<zoom or max(page.rect.width,page.rect.height)*zoom>2000:
            raise ValueError('Vorschau zu groß')
        pix=page.get_pixmap(matrix=mu.Matrix(zoom,zoom),colorspace=mu.csRGB,annots=False)
        pix.save(args[-1]+'.png')


if __name__=='__main__':
    main(sys.argv[1:])
