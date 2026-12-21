"""Optional per-form production annotations. Geometry in millimetres from bottom left."""
import os,hashlib
from functools import lru_cache
from pathlib import Path
from decimal import Decimal as D
from bleed import rect,strings,fmt
from geometry import mm_to_pt
from impose_marks import contained,intersection,line_bounds,reflect_line

KINDS=('label','offset','digital','registration','crop','fold','gripper','lay')
SOLIDS=['1000','0100','0010','0001']
STRIPS={'digital':SOLIDS+['5000','0500','0050','0005'],
        'offset':SOLIDS+['0110','1010','1100','0000']+[s.replace('1',v) for v in '257' for s in SOLIDS]}

@lru_cache(maxsize=1)
def font():
    try:from fontTools.ttLib import TTFont
    except ImportError as exc:raise ValueError('Für Vektorbeschriftungen bitte fonttools aus requirements.txt installieren.') from exc
    paths=[os.getenv('PRINTPILOT_MARK_FONT'),'/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf','/System/Library/Fonts/Supplemental/Arial.ttf','C:/Windows/Fonts/arial.ttf']
    path=next((Path(p) for p in paths if p and Path(p).is_file()),None)
    if not path:raise ValueError('Beschriftung benötigt eine TrueType-Schrift über PRINTPILOT_MARK_FONT.')
    return TTFont(path),hashlib.sha256(path.read_bytes()).hexdigest()

@lru_cache(maxsize=512)
def glyph(char):
    from fontTools.pens.basePen import BasePen
    from fontTools.pens.boundsPen import BoundsPen
    f,_=font();gs=f.getGlyphSet();name=f.getBestCmap().get(ord(char))
    if not name:raise ValueError('Zeichen fehlt in Beschriftungsschrift: '+char)
    commands=[]
    class Pen(BasePen):
        def _moveTo(self,p):commands.append((*p,'m'))
        def _lineTo(self,p):commands.append((*p,'l'))
        def _curveToOne(self,a,b,c):commands.append((*a,*b,*c,'c'))
        def _closePath(self):commands.append(('h',))
    g=gs[name];bounds=BoundsPen(gs);g.draw(bounds);g.draw(Pen(gs))
    path='\n'.join(' '.join([*(fmt(v) for v in cmd[:-1]),cmd[-1]]) for cmd in commands)
    return g.width,bounds.bounds,path

def lettering(text,size,emit=False):
    f,_=font();scale=D(size)/f['head'].unitsPerEm
    x=0;points=[];parts=[]
    for ch in text:
        width,box,cmds=glyph(ch)
        if box:points.extend([(x+box[0],box[1]),(x+box[2],box[3])])
        if emit:parts.append((x,cmds))
        x+=width
    xs,ys=zip(*points);left,bottom=min(xs),min(ys)
    dim=tuple(D(str(v))*scale+D('.2') for v in (max(xs)-left,max(ys)-bottom))
    if not emit:return dim
    factor=fmt(mm_to_pt(scale))
    y=fmt(mm_to_pt(D('.1')-D(str(bottom))*scale))
    out=[]
    for offset,path in parts:
        if path:
            x=fmt(mm_to_pt(D('.1')+D(str(offset-left))*scale))
            out.append(f'q {factor} 0 0 {factor} {x} {y} cm\n{path}\nf Q')
    return '\n'.join(out)

def clean(raw):
    from impose import values
    if not isinstance(raw,dict) or set(raw)-{'job','customer','quantity','stock','gsm','cover_gsm','items'}:raise ValueError('Invalid press mark settings')
    result={}
    for key in ('job','customer','stock'):
        s=raw.get(key,'')
        if not isinstance(s,str) or not s.isprintable() or len(s)>70:raise ValueError('Invalid press label')
        result[key]=s.strip()
    for key,limit in [('quantity',10000000),('gsm',2000),('cover_gsm',2000)]:
        n=raw.get(key)
        if n is not None and (type(n) is not int or not 1<=n<=limit):raise ValueError('Invalid '+key)
        result[key]=n
    items=raw.get('items')
    if not isinstance(items,list) or not 1<=len(items)<=40:raise ValueError('1–40 Druckmarken erforderlich.')
    result['items']=[]
    for it in items:
        if not isinstance(it,dict) or set(it)-{'kind','xy_mm','size_mm','rotation','scope'} or it.get('kind') not in KINDS:raise ValueError('Invalid press mark')
        k=it['kind'];r=it.get('rotation',0);scope=it.get('scope','all')
        if type(r)!=int or r not in (0,90,180,270) or scope not in ('all','content','cover'):raise ValueError('Invalid mark rotation or scope')
        size=values([it.get('size_mm',3)],1,1,10 if k=='label' else 30)[0]
        result['items'].append(dict(kind=k,rotation=r,size_mm=str(size),xy_mm=strings(values(it.get('xy_mm'),2,0,2000)),scope=scope))
    return result

def caption(cfg,plan,side,form,index):
    opts=plan['options'];qty=cfg['quantity'] or opts.get('quantity')
    stock=side.get('stock') or next((c.get('stock') for c in plan.get('components',[]) if c['component']==side.get('component')),None) or cfg['stock']
    gsm=cfg['cover_gsm'] if side.get('component')=='cover' else cfg['gsm']
    face={'front':'Schön','back':'Wider','shared':'Gemeinsame Form'}[side['side']]
    component={'cover':'Umschlag','content':'Inhalt'}.get(side.get('component'))
    return ' | '.join(filter(None,[cfg['job'],cfg['customer'],component,stock,
        f"{gsm} g/m²" if gsm else '',f'Auflage {qty}' if qty else '',
        f'Bogen {form}',f'Form {index}/{len(plan["sides"])}',face,
        f"{side['print_count']} Druckbogen" if side.get('print_count') else '']))

def decorate(plan,raw):
    cfg=clean(raw);opts=plan['options'];opts['press']=cfg;form=0;used=set()
    if len(cfg['items'])*len(plan['sides'])>10000:raise ValueError('Too many production marks')
    for index,side in enumerate(plan['sides'],1):
        back=side['side']=='back'
        if not back:form+=1
        w,h=map(D,side.get('sheet_mm',opts['sheet_mm']));l,t,r,b=map(D,side.get('margins_mm',opts['margins_mm']))
        safe=(l,b,w-r,h-t);marks=side['marks']
        blocked=[rect(p['bleed_mm']) for p in side.get('spreads',side.get('slots',side['placements']))]
        blocked.extend(line_bounds(rect(m['line_mm'])) for m in marks['segments'])
        extra=[];segments=[]
        for j,item in enumerate(cfg['items'],1):
            if item['scope'] not in ('all',side.get('component','content')):continue
            used.add(j);k=item['kind'];x,y=map(D,item['xy_mm']);size=D(item['size_mm']);rot=item['rotation']
            entry={'kind':k,'size_mm':str(size),'rotation':rot}
            if k in ('registration','crop','fold'):
                if side['side']=='shared':raise ValueError('Individuelle Schnitt-, Falz- und Passermarken erfordern getrennte Formen.')
                if k=='registration':
                    c=size/2;lines=[(x,y+c,x+size,y+c),(x+c,y,x+c,y+size)]
                else:lines=[{0:(x,y,x+size,y),90:(x,y+size,x,y),180:(x+size,y,x,y),270:(x,y,x,y+size)}[rot]]
                if back:
                    setup=opts['cover'] if side.get('component')=='cover' and 'cover' in opts else opts
                    lines=[reflect_line(line,w,h,setup['turn'],tuple(map(D,setup['back_offset_mm']))) for line in lines]
                bounds=[line_bounds(line) for line in lines]
                box=(min(z[0] for z in bounds),min(z[1] for z in bounds),max(z[2] for z in bounds),max(z[3] for z in bounds))
                segments.extend({'kind':k,'line_mm':strings(line)} for line in lines)
            else:
                if k=='label':
                    entry['text']=caption(cfg,plan,side,form,index)
                    entry['font_sha256']=font()[1];a,d=lettering(entry['text'],size)
                elif k in STRIPS:
                    entry['patches']=STRIPS[k];a,d=size*len(STRIPS[k]),size
                else:a=d=size
                if rot%180:a,d=d,a
                box=(x,y,x+a,y+d);entry['box_mm']=strings(box);extra.append(entry)
            if not contained(safe,box) or any(intersection(box,z) for z in blocked):
                raise ValueError(f'Form {index}, Marke {j} ({k}): außerhalb des Druckbereichs oder Kollision. Position oder Größe ändern.')
            blocked.append(box)
        # Some VDP sides reuse a template mark dict.
        side['press_items']=extra
        side['marks']={**marks,'segments':marks['segments']+segments,
           'crop_segments':marks['crop_segments']+sum(m['kind']=='crop' for m in segments),
           'fold_segments':marks.get('fold_segments',0)+sum(m['kind']=='fold' for m in segments),
           'registration_targets':marks['registration_targets']+sum(m['kind']=='registration' for m in segments)//2}
    if len(used)!=len(cfg['items']):raise ValueError('Markensatz enthält eine nicht vorhandene Komponente.')
    return plan

def commands(side):
    ops=[]
    for item in side.get('press_items',[]):
        k=item['kind'];x,y,r,t=map(D,item['box_mm']);s=mm_to_pt(item['size_mm'])
        matrix={0:(1,0,0,1,x,y),90:(0,-1,1,0,x,t),180:(-1,0,0,-1,r,t),270:(0,1,-1,0,r,y)}[item['rotation']]
        ops+=['q',' '.join(fmt(v) for v in (*matrix[:4],*map(mm_to_pt,matrix[4:])))+' cm','0 0 0 1 k']
        if k=='label':ops.append(lettering(item['text'],item['size_mm'],True))
        elif k in STRIPS:
            for i,patch in enumerate(item['patches']):
                color=' '.join('1' if c=='1' else fmt(D(c)/10) for c in patch)
                ops.append(f'{color} k {fmt(i*s)} 0 {fmt(s)} {fmt(s)} re f')
        else:
            points=[(0,1),(1,1),(.5,0)] if k=='gripper' else [(0,0),(1,0),(0,1)]
            for i,(a,b) in enumerate(points):ops.append(f'{fmt(s*D(a))} {fmt(s*D(b))} '+('l' if i else 'm'))
            ops.append('h f')
        ops.append('Q')
    return ('\n'.join(ops)+'\n').encode() if ops else b''
