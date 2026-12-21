"""Press corrections on isolated painted marks and a raster soft proof."""
import base64
import io
import math
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageCms
from pypdf import PdfReader
from color_engine import convert_many, describe, INTENTS
from pdf_color import verify_target_intent

MODES=('neutral','mono','limit','convert','rename')


def correction(row,mode,limit=None):
    """Output DeviceCMYK. Pixel data, shadings and named colors are excluded."""
    color,v=row['color'],row['values']
    if color not in ('cmyk','gray','rgb'):
        return {}
    if mode=='limit':
        if color!='cmyk' or sum(v)*100<=limit+1e-6:
            return {}
        c,m,y,k=v
        ratio=(limit/100-k)/(c+m+y)
        # Round down so serialization cannot push a channel over the requested sum.
        values=[math.floor(x*ratio*1e6)/1e6 for x in (c,m,y)]+[k]
        return dict(cmyk=values,method='scale_cmy_keep_k')
    if color=='gray':
        k=1-v[0]
    elif color=='rgb':
        if mode=='neutral' and len(set(v))!=1:
            return {}
        k=1-sum(a*b for a,b in zip(v,(.2126,.7152,.0722)))
    else:
        c,m,y,k=v
        if not any((c,m,y)):
            return {}
        if mode=='neutral' and not (k==1 and c==m==y):
            return {}
        k=1-(1-k)*sum((1-a)*b for a,b in zip(v,(.2126,.7152,.0722)))
    return dict(cmyk=[0,0,0,round(max(0,min(1,k)),7)],method=mode)


def prepare(reader,result,store):
    opts=result['options']['press']
    if not isinstance(opts,dict):
        raise ValueError('Ungültige Farboptionen')
    mode=opts.get('mode')
    kind=opts.get('kind')
    if mode not in MODES or kind not in ('all','text','vector'):
        raise ValueError('Ungültige Farbaktion')
    required={'mode','kind'}
    if mode=='convert':
        required.update(('src','dst','intent','bpc','keep'))
    if mode=='limit':
        required.add('limit')
    if mode=='rename':
        required.update(('old','new'))
    if set(opts)!=required:
        raise ValueError('Farboptionen prüfen')
    if mode=='limit' and (type(opts['limit']) not in (int,float) or not 100<=opts['limit']<=400):
        raise ValueError('Grenze zwischen 100 und 400 % wählen')
    if mode=='convert':
        if opts['intent'] not in INTENTS or any(type(opts[k])!=bool for k in ('keep','bpc')):
            raise ValueError('ICC-Einstellungen prüfen')
        src,dst=store.get(opts['src']),store.get(opts['dst'])
        a,b=describe(src),describe(dst)
        if b['device_class']!='prtr' or b['color_space']!='CMYK':
            raise ValueError('CMYK-Druckerprofil erforderlich')
        verify_target_intent(reader,opts['dst'])
        source_space=a['color_space'].strip().lower()
        if source_space not in ('rgb','cmyk','gray'):
            raise ValueError('Quellprofil nicht unterstützt')
        result['profiles']=[a['description'],b['description']]
        keys=list(dict.fromkeys(tuple(r['values']) for r in result['objects']
            if r['color']==source_space and not r['default_spaces'] and (kind=='all' or (kind=='text')==r['text'])))
        swatches=convert_many(src,dst,[[v*100 for v in k] for k in keys],intent=opts['intent'],
                             black_point_compensation=opts['bpc'],preserve_black=opts['keep'])
        cache={key:dict(cmyk=[x/100 for x in s['output_cmyk_percent']],method=s['conversion_mode'])
               for key,s in zip(keys,swatches)}
    if mode=='rename':
        for name in (opts['old'],opts['new']):
            if not isinstance(name,str) or not name.isascii() or not name.isprintable() or not 1<=len(name)<=80 or name.strip()!=name or name.lower() in ('all','none','cyan','magenta','yellow','black'):
                raise ValueError('Gültigen, nicht reservierten Sonderfarbnamen eingeben')
        if any(r['color']=='spot:'+opts['new'] for r in result['objects']):
            raise ValueError('Zielname bereits in Verwendung. Zusammenführen separat prüfen.')
    for row in result['objects']:
        if kind!='all' and (kind=='text')!=row['text']:
            continue
        if mode=='rename':
            if row['color']!='spot:'+opts['old']:
                continue
            change=dict(rename=opts['new'],tint=row['values'][0],whole=kind=='all')
        else:
            if row['default_spaces']:
                result['skipped'].setdefault(str(row['page']),{})['PDF-Standardfarbraum überschrieben']=1
                continue
            if mode=='convert':
                if row['color']!=source_space:
                    continue
                key=tuple(row['values'])
                change=cache[key]
                if row['color']=='cmyk' and row['values']==change['cmyk']:
                    continue
            else:
                change=correction(row,mode,opts.get('limit'))
        if change:
            result['actions'].append(dict(id=row['id'],**change))


def proof(path,page,profile,paper,exe='gs'):
    reader=PdfReader(path,strict=True)
    if type(page)!=int or not 1<=page<=len(reader.pages) or type(paper)!=bool:
        raise ValueError('Ungültige Proof-Einstellungen')
    info=describe(profile)
    if info['device_class']!='prtr' or info['color_space']!='CMYK':
        raise ValueError('CMYK-Druckerprofil erforderlich')
    with tempfile.TemporaryDirectory() as folder:
        root=Path(folder)
        (root/'press.icc').write_bytes(profile)
        box=reader.pages[page-1].mediabox
        w,h=float(box.width),float(box.height)
        if reader.pages[page-1].rotation%180:
            w,h=h,w
        scale=1400/max(w,h)
        width,height=max(1,round(w*scale)),max(1,round(h*scale))
        subprocess.run([exe,'-q','-dSAFER','-dBATCH','-dNOPAUSE','-dPDFSTOPONERROR',
            '-sDEVICE=tiff32nc','-dShowAnnots=false',f'-g{width}x{height}','-dFIXEDMEDIA','-dPDFFitPage',
            f'-dFirstPage={page}',f'-dLastPage={page}','-sOutputICCProfile=press.icc',
            '-sOutputFile=proof.tif',str(Path(path).resolve())],cwd=folder,timeout=35,check=True,capture_output=True)
        with Image.open(root/'proof.tif') as im:
            if im.mode!='CMYK' or im.size!=(width,height):
                raise ValueError('Proof-Raster ungültig')
            srgb=ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB'))
            intent=ImageCms.Intent.ABSOLUTE_COLORIMETRIC if paper else ImageCms.Intent.RELATIVE_COLORIMETRIC
            preview=ImageCms.profileToProfile(im,io.BytesIO(profile),srgb,renderingIntent=intent,outputMode='RGB')
            buf=io.BytesIO()
            preview.save(buf,'PNG',icc_profile=srgb.tobytes())
            return dict(png=base64.b64encode(buf.getvalue()).decode(),paper=paper,profile=info['description'])
