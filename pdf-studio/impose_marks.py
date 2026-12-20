"""Vector crop and registration marks; millimetre geometry in PDF bottom-left coordinates."""
from decimal import Decimal as D
from pypdf.generic import NameObject as N,DictionaryObject as Dict,ArrayObject as Arr,NumberObject as Num
from geometry import mm_to_pt
from bleed import fmt,strings

STROKE=D('.1')
HALF=STROKE/2
REG_RADIUS=D('2.5')
REG_BAND=D('6')
EPS=D('.00001')

def inset(box,amount):
    x,y,r,t=box;return x+amount,y+amount,r-amount,t-amount

def reflect_box(box,w,h,turn,offset=(D(0),D(0))):
    x,y,r,t=box;dx,dy=offset
    if turn=='left_right':x,r=w-r,w-x
    elif turn=='top_bottom':y,t=h-t,h-y
    else:raise ValueError('invalid sheet turn')
    return x+dx,y+dy,r+dx,t+dy

def reflect_line(line,w,h,turn,offset):
    x,y,r,t=line;dx,dy=offset
    if turn=='left_right':x,r=w-x,w-r
    elif turn=='top_bottom':y,t=h-y,h-t
    else:raise ValueError('invalid sheet turn')
    return x+dx,y+dy,r+dx,t+dy

def line_bounds(line):
    x,y,r,t=line;return min(x,r)-HALF,min(y,t)-HALF,max(x,r)+HALF,max(y,t)+HALF

def intersection(a,b):
    return min(a[2],b[2])-max(a[0],b[0])>0 and min(a[3],b[3])-max(a[1],b[1])>0

def contained(a,b):
    return b[0]>=a[0]-EPS and b[1]>=a[1]-EPS and b[2]<=a[2]+EPS and b[3]<=a[3]+EPS

def reserve(settings):
    return (D(settings['length_mm'])+D(settings['offset_mm'])+HALF if settings['crop'] else D(0))+(REG_BAND if settings['registration'] else D(0))

def crop_lines(trim,bleed,length,gap):
    l,b,r,t=trim;x,y,u,v=bleed
    for yy in (b,t):
        yield (x-gap-length,yy,x-gap,yy)
        yield (u+gap,yy,u+gap+length,yy)
    for xx in (l,r):
        yield (xx,y-gap-length,xx,y-gap)
        yield (xx,v+gap,xx,v+gap+length)

def canonical(line):
    a,b,c,d=line
    return (c,d,a,b) if (c,d)<(a,b) else (a,b,c,d)

def mark_plan(placements,safe,settings):
    """Emit only strokes outside every bleed area and inside the printable window."""
    marks=[];skipped=0;seen=set();bleeds=[tuple(map(D,p['bleed_mm'])) for p in placements]
    def allowed(line):
        bound=line_bounds(line)
        return contained(safe,bound) and not any(intersection(bound,b) for b in bleeds)
    def add(kind,line):
        marks.append({'kind':kind,'line_mm':strings(line)})
    reg_bounds=[]
    if settings['registration']:
        x,y,r,t=safe;cx=(x+r)/2;cy=(y+t)/2;d=REG_BAND/2
        for a,b in ((cx,y+d),(cx,t-d),(x+d,cy),(r-d,cy)):
            lines=[(a-REG_RADIUS,b,a+REG_RADIUS,b),(a,b-REG_RADIUS,a,b+REG_RADIUS)]
            area=(a-REG_RADIUS-HALF,b-REG_RADIUS-HALF,a+REG_RADIUS+HALF,b+REG_RADIUS+HALF)
            if all(allowed(line) for line in lines) and not any(intersection(area,z) for z in reg_bounds):
                for line in lines:add('registration',line)
                reg_bounds.append(area)
            else:skipped+=2
    if settings['crop']:
        length,gap=D(settings['length_mm']),D(settings['offset_mm'])
        # Deduplicate nominally identical strokes; coordinate tolerance only for keys.
        for p,bleed in zip(placements,bleeds):
            for line in crop_lines(tuple(map(D,p['trim_mm'])),bleed,length,gap):
                key=tuple(v.quantize(EPS) for v in canonical(line))
                if key in seen:continue
                seen.add(key)
                if allowed(line) and not any(intersection(line_bounds(line),a) for a in reg_bounds):add('crop',line)
                else:skipped+=1
    return {'segments':marks,'omitted_segments':skipped,'crop_segments':sum(m['kind']=='crop' for m in marks),'registration_targets':sum(m['kind']=='registration' for m in marks)//2}

def fold_marks(plan,spreads,safe,settings):
    if not settings['crop']:return {**plan,'fold_segments':0}
    result={**plan,'segments':list(plan['segments']),'fold_segments':0}
    length,gap=D(settings['length_mm']),D(settings['offset_mm'])
    bleed_rects=[tuple(map(D,p['bleed_mm'])) for p in spreads]
    reg_bounds=[line_bounds(tuple(map(D,m['line_mm']))) for m in plan['segments'] if m['kind']=='registration']
    seen=set()
    for p,(x,y,r,t) in zip(spreads,bleed_rects):
        if p['rotation']%180==0:
            c=(x+r)/2;lines=[(c,y-gap-length,c,y-gap),(c,t+gap,c,t+gap+length)]
        else:
            c=(y+t)/2;lines=[(x-gap-length,c,x-gap,c),(r+gap,c,r+gap+length,c)]
        for line in lines:
            key=tuple(v.quantize(EPS) for v in canonical(line))
            if key in seen:continue
            seen.add(key);bound=line_bounds(line)
            if contained(safe,bound) and not any(intersection(bound,z) for z in bleed_rects+reg_bounds):
                result['segments'].append({'kind':'fold','line_mm':strings(line)});result['fold_segments']+=1
            else:result['omitted_segments']+=1
    return result

def reflected_marks(front,placements,safe,w,h,turn,offset):
    result={**front,'segments':[]}
    bleeds=[tuple(map(D,p['bleed_mm'])) for p in placements]
    for m in front['segments']:
        line=reflect_line(tuple(map(D,m['line_mm'])),w,h,turn,offset);bounds=line_bounds(line)
        if not contained(safe,bounds) or any(intersection(bounds,b) for b in bleeds):raise ValueError('back mark intersects artwork or leaves printable area')
        result['segments'].append({'kind':m['kind'],'line_mm':strings(line)})
    return result

def symmetric_marks(plan,placements,safe,w,h,turn):
    """For a shared form, keep only strokes having a reflected counterpart."""
    bleeds=[tuple(map(D,p['bleed_mm'])) for p in placements];zero=(D(0),D(0))
    def key(kind,line):return (kind,*(v.quantize(EPS) for v in canonical(line)))
    seen=set();segments=[];omitted=plan['omitted_segments']
    for mark in plan['segments']:
        kind=mark['kind'];line=tuple(map(D,mark['line_mm']));mirror=reflect_line(line,w,h,turn,zero)
        k=key(kind,line);mk=key(kind,mirror)
        if k in seen:continue
        if not contained(safe,line_bounds(mirror)) or any(intersection(line_bounds(mirror),b) for b in bleeds):
            omitted+=1;continue
        for line,lk in ((line,k),(mirror,mk)):
            if lk not in seen:segments.append({'kind':kind,'line_mm':strings(line)});seen.add(lk)
    return {'segments':segments,'omitted_segments':omitted,'crop_segments':sum(m['kind']=='crop' for m in segments),'registration_targets':sum(m['kind']=='registration' for m in segments)//2}

def registration_space():
    # /All is the PDF registration color; the tint transform supports composite devices.
    function=Dict({N('/FunctionType'):Num(2),N('/Domain'):Arr([Num(0),Num(1)]),N('/C0'):Arr([Num(0)]*4),N('/C1'):Arr([Num(1)]*4),N('/N'):Num(1)})
    return Arr([N('/Separation'),N('/All'),N('/DeviceCMYK'),function])

def mark_commands(plan,settings):
    segments=plan['segments']
    if not segments:return b''
    result=['q',fmt(mm_to_pt(STROKE))+' w','0 J','0 j','[] 0 d']
    for kind in ('crop','registration','fold'):
        lines=[m for m in segments if m['kind']==kind]
        if not lines:continue
        result.append('/PPRegistration CS 1 SCN' if kind=='registration' or settings['crop_color']=='registration' else '0 0 0 1 K')
        result.append('['+fmt(mm_to_pt('.6'))+' '+fmt(mm_to_pt('.5'))+'] 0 d' if kind=='fold' else '[] 0 d')
        for m in lines:
            x,y,r,t=(fmt(mm_to_pt(v)) for v in m['line_mm']);result.append(f'{x} {y} m {r} {t} l S')
    result.append('Q')
    return ('\n'.join(result)+'\n').encode()
