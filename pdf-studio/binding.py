"""Gathered perfect-binding and sewn-section imposition, with wrap cover validation."""
import csv
from decimal import Decimal as D
from pathlib import Path
from pypdf import PdfReader
from inspection import inspect_pdf
from correction import ensure_supported,is_proven_blank
from pdf_color import metadata_actions
from bleed import check_artwork,strings,rect
from impose import EPS,normalize,values,page_geometry
from booklet import component_geometry,transform_spread,export_components
from fold_signature import simulate,create_side
from impose_marks import reflected_marks

# Last fold is vertical (left-side spine), not a horizontal fold.
Y3=[('y',1,-1,False),('y',2,1,True)]
MODELS={
 2:(1,1,[]),
 4:(2,1,[('x',1,-1,False)]),
 8:(2,2,[('y',1,-1,False),('x',1,-1,False)]),
 12:(2,3,Y3+[('x',1,-1,False)]),
 16:(4,2,[('x',2,-1,False),('y',1,-1,False),('x',3,-1,False)]),
 24:(2,6,[('y',3,-1,False),('y',4,-1,False),('y',5,1,True),('x',1,-1,False)]),
 32:(4,4,[('x',2,-1,False),('y',2,-1,False),('y',3,-1,False),('x',3,-1,False)])
}

def spine_order(n):
    c,r,steps=MODELS[n];order=simulate(c,r,steps)
    if n==2:return order
    # The outer/inner leaf pairs must share an original vertical edge
    # that becomes the LEFT edge of both leaves after folding.
    layers=order[::2]
    for i in range(len(layers)//2):
        a,b=layers[i],layers[-1-i]
        if a[1]!=b[1] or abs(a[0]-b[0])!=1:raise ValueError('section has no continuous paired spine')
        for leaf,other in ((a,b),(b,a)):
            x=leaf[0];sign=1
            for axis,crease,side,over in steps:
                if axis=='x' and (x<crease)==(side<0):x=2*crease-1-x;sign=-sign
            if (other[0]-leaf[0])*sign!=-1:raise ValueError('section spine is not on left edge')
    return order

def stock(v):
    if not isinstance(v,str) or len(v)>100 or any(ord(c)<32 for c in v):raise ValueError('invalid stock label')
    return v

def physical(o):
    required={'sheet_mm','margins_mm','bleed_mm','gap_mm','rotation','turn'}
    allowed=required|{'grid','limit','metadata_policy','marks','back_offset_mm','sheet_grain'}
    base=normalize({**{k:v for k,v in o.items() if k in allowed},'page':1,'back_page':2})
    return {k:v for k,v in base.items() if k not in ('page','back_page','duplex_layout','product_grain')}

def normalize_options(o):
    required={'mode','binding','start_page','end_page','sheet_mm','margins_mm','bleed_mm','gap_mm','rotation','turn'}
    allowed=required|{'section_pages','sections','quantity','padding','grid','limit','metadata_policy','marks','back_offset_mm','sheet_grain','content_stock','cover','spine','grain_along_spine'}
    if not isinstance(o,dict) or not required<=o.keys() or set(o)-allowed or o['mode']!='binding' or o['binding'] not in ('perfect','sewn'):raise ValueError('invalid binding settings')
    first,last=o['start_page'],o['end_page'];qty=o.get('quantity',1);pad=o.get('padding','end');grain=o.get('grain_along_spine',False)
    if type(first) is not int or type(last) is not int or not 1<=first<=last or type(qty) is not int or not 1<=qty<=1000000 or pad not in ('end','reject') or type(grain) is not bool:raise ValueError('invalid binding range, quantity or padding')
    valid=set(MODELS)-({2} if o['binding']=='sewn' else set())
    if 'sections' in o and 'section_pages' in o:raise ValueError('choose explicit sections or automatic section size')
    if 'sections' in o:
        sections=o['sections']
        if not isinstance(sections,list) or not sections or len(sections)>500 or any(type(n) is not int or n not in valid for n in sections):raise ValueError('invalid section list for binding type')
        section_options={'sections':sections}
    else:
        n=o.get('section_pages',16)
        if type(n) is not int or n not in valid:raise ValueError('invalid section size for binding type')
        section_options={'section_pages':n}
    out={**physical(o),'mode':'binding','binding':o['binding'],'start_page':first,'end_page':last,'quantity':qty,'padding':pad,'content_stock':stock(o.get('content_stock','')),'grain_along_spine':grain,**section_options}
    spine=o.get('spine',{'mode':'manual','width_mm':0})
    if not isinstance(spine,dict) or spine.get('mode') not in ('manual','caliper'):raise ValueError('invalid spine settings')
    if spine['mode']=='manual':
        if set(spine)-{'mode','width_mm'}:raise ValueError('invalid manual spine')
        out['spine']={'mode':'manual','width_mm':str(values([spine.get('width_mm')],1,0,200)[0])}
    else:
        if set(spine)-{'mode','caliper_mm','extra_mm'}:raise ValueError('invalid caliper spine')
        out['spine']={'mode':'caliper','caliper_mm':str(values([spine.get('caliper_mm')],1,D('.01'),D('1'))[0]),'extra_mm':str(values([spine.get('extra_mm',0)],1,0,20)[0])}
    if 'cover' in o:
        cover=o['cover'];required={'pages','sheet_mm','margins_mm','bleed_mm','rotation'}
        allowed=required|{'stock','sheet_grain','grid','limit','gap_mm','turn','back_offset_mm'}
        if not isinstance(cover,dict) or not required<=cover.keys() or set(cover)-allowed:raise ValueError('invalid wrap cover options')
        pages=cover['pages']
        if not isinstance(pages,list) or len(pages) not in (1,2) or any(type(p) is not int or p<1 or first<=p<=last for p in pages) or len(set(pages))!=len(pages):raise ValueError('cover requires one or two distinct spread pages outside content range')
        base={k:out[k] for k in ('gap_mm','turn','back_offset_mm','marks','metadata_policy')};base.update({k:v for k,v in cover.items() if k not in ('pages','stock')})
        out['cover']={**{k:v for k,v in physical(base).items() if k not in ('marks','metadata_policy')},'pages':pages,'stock':stock(cover.get('stock',''))}
    return out

def sections_for(o):
    count=o['end_page']-o['start_page']+1
    if 'sections' in o:s=o['sections']
    else:
        n=o['section_pages'];full,rem=divmod(count,n);s=[n]*full
        if rem:
            # Smallest permitted section >= remainder, not always the preferred size.
            valid=[i for i in MODELS if i<=n and (o['binding']=='perfect' or i!=2)]
            s.append(min(i for i in valid if i>=rem))
    missing=sum(s)-count
    if missing<0 or missing>=s[-1] or (missing and o['padding']=='reject'):raise ValueError('section sizes do not cover the page range with padding only at end')
    if len(s)>500:raise ValueError('too many sections; split job or use larger sections')
    return s,missing

def grain_options(o,enabled):
    if not enabled:return o
    if o['sheet_grain']=='unknown':raise ValueError('explicit sheet grain required for spine constraint')
    desired='0' if o['sheet_grain']=='height' else '90'
    if o['rotation'] not in ('auto',desired):raise ValueError('rotation conflicts with spine grain')
    return {**o,'rotation':desired}

def make_plan(source,options):
    o=normalize_options(options);report=inspect_pdf(source)
    if o['end_page']>report['page_count']:raise ValueError('source page does not exist')
    sections,blank=sections_for(o);seq=list(range(o['start_page'],o['end_page']+1))+[None]*blank
    spine=o['spine'];width=D(spine['width_mm']) if spine['mode']=='manual' else D(spine['caliper_mm'])*len(seq)/2+D(spine['extra_mm'])
    if width>200:raise ValueError('spine exceeds supported 200 mm range')
    geos={}
    with Path(source).open('rb') as f:
        reader=PdfReader(f,strict=True);ensure_supported(reader);meta=metadata_actions(reader,o['metadata_policy'])
        if set(reader.root_object)-{'/Type','/Pages','/OutputIntents','/Metadata','/Version','/Lang'}:raise ValueError('unsupported catalog features for imposition')
        for p in [i for i in seq if i is not None]+o.get('cover',{}).get('pages',[]):
            geos[p]=page_geometry(report,p,D(0))
            if not is_proven_blank(reader.pages[p-1]):check_artwork(reader.pages[p-1],reader,reserved_name=False)
    size=geos[o['start_page']]['size']
    if min(size)<D('.1') or any(any(abs(a-b)>EPS for a,b in zip(geos[p]['size'],size)) for p in seq if p is not None):raise ValueError('matching content TrimBoxes required')
    sides=[];forms=[];position=0;slots_used=0;content_o=grain_options(o,o['grain_along_spine'])
    def append_form(fo,comp,dim,cols,rows,order,sequence,index,component,logical_offset,stock_label,single=False):
        nonlocal slots_used
        slots_used+=len(sequence)*comp['copies_per_sheet']
        if slots_used>20000:raise ValueError('binding exceeds 20,000 slots; reduce use count or split job')
        a=create_side(report,geos,fo,comp,dim,cols,rows,order,sequence,index,'front',len(sides)+1)
        pair=[a]
        if not single:
            b=create_side(report,geos,fo,comp,dim,cols,rows,order,sequence,index,'back',len(sides)+2)
            b['marks']=reflected_marks(a['marks'],b['spreads'],comp['safe'],*map(D,comp['sheet_mm']),fo['turn'],tuple(map(D,fo['back_offset_mm'])))
            pair.append(b)
        for side in pair:
            side.update(component=component,section=index,stock=stock_label)
            for s in side['slots']+side['placements']:
                s['logical_page']=s['logical_page']-(index-1)*len(order)+logical_offset if component=='content' else None
        sides.extend(pair)
        forms.append({'component':component,'section':index,'logical_start':logical_offset+1 if component=='content' else None,'logical_end':logical_offset+len(sequence) if component=='content' else None,'pages_per_section':len(sequence) if component=='content' else None,'sheet_mm':comp['sheet_mm'],'stock':stock_label,'copies_per_sheet':comp['copies_per_sheet'],'print_count':comp['print_count'],'overrun':comp['copies_per_sheet']*comp['print_count']-o['quantity'],'output_pages':[s['output_page'] for s in pair]})
    for i,n in enumerate(sections,1):
        cols,rows,steps=MODELS[n];order=spine_order(n)
        comp=component_geometry(content_o,'content',(size[0]*cols/2,size[1]*rows))
        append_form(content_o,comp,size,cols,rows,order,seq[position:position+n],i,'content',position,o['content_stock'])
        forms[-1]['fold_steps']=[{'axis':a,'crease':c,'moving':'low' if s<0 else 'high','over':over} for a,c,s,over in steps]
        position+=n
    assigned=sorted((p['logical_page'],p['page']) for s in sides for p in s['slots'] if p['copy']==1)
    if assigned!=list(enumerate(seq,1)):raise ValueError('gathered section sequence verification failed')
    cover_size=None
    if 'cover' in o:
        cover=o['cover'];cover_size=(size[0]*2+width,size[1])
        for p in cover['pages']:
            if any(abs(a-b)>D('.01') for a,b in zip(geos[p]['size'],cover_size)):raise ValueError(f'cover page {p}: expected wrap TrimBox {cover_size[0]:.3f} x {cover_size[1]:.3f} mm (includes spine)')
        # Use the actual matching TrimBox geometry (no scaling).
        actual=geos[cover['pages'][0]]['size']
        if any(any(abs(a-b)>EPS for a,b in zip(geos[p]['size'],actual)) for p in cover['pages']):raise ValueError('cover spread TrimBoxes must match')
        co=grain_options({**{k:o[k] for k in ('quantity','marks','metadata_policy')},**{k:v for k,v in cover.items() if k not in ('pages','stock')}},o['grain_along_spine'])
        comp=component_geometry(co,'wrap',(actual[0]/2,actual[1]))
        append_form(co,comp,actual,1,1,simulate(1,1,[]),cover['pages']+[None]*(2-len(cover['pages'])),1,'cover',0,cover['stock'],len(cover['pages'])==1)
        # Spine boundaries in visual preview, not scored automatically.
        for s in sides:
            if s['component']!='cover':continue
            for spread in s['spreads']:
                x,y,r,t=map(D,spread['trim_mm']);rot=spread['rotation'];a=actual[0];h=actual[1]
                for pos in (size[0],a-size[0]):
                    if rot==0:line=(x+pos,y,x+pos,t)
                    elif rot==180:line=(r-pos,y,r-pos,t)
                    elif rot==90:line=(x,t-pos,r,t-pos)
                    else:line=(x,y+pos,r,y+pos)
                    s['fold_lines'].append(strings(line))
    components=[]
    for name in ('content','cover'):
        fs=[f for f in forms if f['component']==name]
        if fs:components.append({'component':name,'stock':fs[0]['stock'],'sheet_mm':fs[0]['sheet_mm'],'press_sheets':sum(f['print_count'] for f in fs),'output_pages':[p for f in fs for p in f['output_pages']]})
    return {'version':1,'kind':'binding','options':o,'source_sha256':report['source_sha256'],'metadata_changes':meta,'algorithm':'gathered_left_spine_sections','source_trim_mm':strings(size),'logical_sequence':seq,'logical_page_count':len(seq),'blank_pages_added':blank,'section_sizes':sections,'section_count':len(sections),'spine_mm':str(width),'spine_estimated':spine['mode']=='caliper','cover_trim_mm':strings(cover_size) if cover_size else None,'forms':forms,'components':components,'sheet_count':sum(f['print_count'] for f in forms),'output_page_count':len(sides),'placements':sides[0]['placements'],'count':sides[0]['copies_per_sheet'],'sequence_verified':True,'spine_pairing_verified':True,'production_approved':False,'requires_explicit_approval':True,'artwork_coverage_verified':False,'limitations':['Ideal equal-panel section models; no internal trim, creep, milling or paper-thickness folding correction.','Spine width is manual or a caliper estimate; verify against a physical dummy. Cover must be a precomposed wrap spread.'],'sides':sides}

def export_map(plan,path):
    with Path(path).open('x',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f,delimiter=';');writer.writerow(['component','section','side','output_pdf_page','component_pdf_page','copy','logical_page','source_page','rotation_deg','copies_per_press_sheet','print_count','stock'])
        for s in plan['sides']:
            pages=next(c['output_pages'] for c in plan['components'] if c['component']==s['component'])
            for p in s['slots']:writer.writerow([s['component'],s['section'],s['side'],s['output_page'],pages.index(s['output_page'])+1,p['copy'],p['logical_page'],p['page'],p['rotation'],s['copies_per_sheet'],s['print_count'],s['stock']])
