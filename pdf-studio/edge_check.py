"""Artwork sampling and safety warnings, in physical millimetres."""
from decimal import Decimal
from pypdf import PdfReader
from bleed import display_to_pdf,valid_margins,rect
from bleed_edges import marks,background
from inspection import inspect_pdf

SIDES=['links','oben','rechts','unten']


def check(source,margins,safety=3,pages=None,per_page=None,*,geometry=None):
    import pymupdf as mu
    if type(safety) not in (int,float) or not 0<=safety<=30:
        raise ValueError('Sicherheitsabstand 0 bis 30 mm')
    report=geometry if geometry is not None else inspect_pdf(source)
    reader=PdfReader(source,strict=True) if geometry is None else None
    results=[]
    default=valid_margins(margins)
    if pages is not None and (not isinstance(pages,list) or not pages or
            any(type(n)!=int or not 1<=n<=len(report['pages']) for n in pages) or len(set(pages))!=len(pages)):
        raise ValueError('Seitenauswahl ungültig')
    with mu.open(str(source)) as doc:
        for n in pages if pages is not None else range(1,len(report['pages'])+1):
            geo=report['pages'][n-1]
            boxes=geo.get('boxes',{})
            row=dict(page=n)
            results.append(row)
            if not boxes or boxes['TrimBox']['source']!='defined' or set(geo['issues'])-{'BLEEDBOX_MISSING'}:
                row['error']='Explizite TrimBox fehlt oder Seitengeometrie ungültig'
                continue
            req=valid_margins((per_page or {}).get(str(n),default))
            trim=rect(boxes['TrimBox']['coordinates_pdf'])
            explicit=boxes['BleedBox']['source']=='defined'
            protected=rect(boxes['BleedBox']['coordinates_pdf']) if explicit else trim
            unit=Decimal(geo['user_unit'])
            if reader is not None:
                original=reader.pages[n-1]
                row.update(declared=explicit,background=background(original,trim),
                           marks=bool(marks(original,trim,protected,unit)))
            page=doc[n-1]
            page.set_rotation(0)
            crop=rect(boxes['CropBox']['coordinates_pdf'])
            x0,y0,x1,y1=[float(v*unit) for v in (trim[0]-crop[0],crop[3]-trim[3],
                                                trim[2]-crop[0],crop[3]-trim[1])]
            mm=25.4/72
            bounds=mu.Rect(x0,y0,x1,y1)
            findings=[]
            for kind,coords in (page.get_bboxlog() if safety else ()):
                if kind not in ('fill-text','stroke-text','fill-image','fill-path','stroke-path'):
                    continue
                box=mu.Rect(coords)
                if not box.intersects(bounds):
                    continue
                text=kind.endswith('text')
                if not text and (box.width>bounds.width*.75 or box.height>bounds.height*.75):
                    continue
                gaps=[box.x0-x0,y1-box.y1,x1-box.x1,box.y0-y0]
                dist=min(gaps)*mm
                if safety and dist<safety:
                    side=display_to_pdf(SIDES,geo['rotation'])[gaps.index(min(gaps))]
                    coords_pdf=[float(crop[0])+box.x0/float(unit),float(crop[3])-box.y1/float(unit),
                                float(crop[0])+box.x1/float(unit),float(crop[3])-box.y0/float(unit)]
                    findings.append(dict(box_pdf=coords_pdf,kind='Text' if text else 'Grafik / mögliches Logo',
                                         side=side,mm=round(dist,2)))
            row.update(warnings=findings[:50],warning_count=len(findings))
            scale=min(3,1400/max(page.rect.width,page.rect.height))
            pix=page.get_pixmap(matrix=mu.Matrix(scale,scale),colorspace=mu.csRGB,annots=False)
            def ink(x,y):
                a,b=int(x*scale),int(y*scale)
                return 0<=a<pix.width and 0<=b<pix.height and min(pix.pixel(a,b))<245
            actual=[float(v) for v in geo['bleed_box_margins_mm_pdf_left_bottom_right_top']] if explicit else [0]*4
            row['edges']={}
            for i,side in enumerate(display_to_pdf(SIDES,geo['rotation'])):
                wanted=float(req[SIDES.index(side)])
                if not wanted:
                    continue
                hits=lost=0
                for j in range(100):
                    f=(j+.5)/100
                    def sample(d):
                        x=x0+(x1-x0)*f
                        y=y0+(y1-y0)*f
                        return ink(*[(x0-d,y),(x,y1+d),(x1+d,y),(x,y0-d)][i])
                    if sample(-.25/mm):
                        hits+=1
                        if not all(sample(wanted*v/mm) for v in (.2,.55,.9)):
                            lost+=1
                row['edges'][side]=dict(requested=wanted,declared=round(actual[i],3),
                    missing=actual[i]+.01<wanted,ink_samples=hits,interrupted=lost)
    return dict(pages=results,source_sha256=report['source_sha256'],safety=safety)
