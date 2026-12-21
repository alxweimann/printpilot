"""Conservative recognition of solid page backgrounds and complete crop-mark sets."""
import math
import re
from decimal import Decimal as D
from pypdf.generic import ArrayObject, ContentStream
from pdf_color import res, mapping
from geometry import mm_to_pt


def stretches(inner,outer,unit):
    # Map a narrow interior strip to the missing area, without reflecting it.
    def axis(a,b,c,d):
        strip=min(mm_to_pt(D('0.1'))/unit,(b-a)/2)
        left=(a-c)/strip
        right=(d-b)/strip
        return [(c,a,left,c-left*a),(a,b,D(1),D(0)),(b,d,right,d-right*b)]
    result=[]
    for i,(l,r,sx,tx) in enumerate(axis(inner[0],inner[2],outer[0],outer[2])):
        for j,(b,t,sy,ty) in enumerate(axis(inner[1],inner[3],outer[1],outer[3])):
            if (i,j)!=(1,1) and l<r and b<t:
                result.append(dict(clip_pdf=list(map(str,(l,b,r,t))),
                                   matrix=list(map(str,(sx,0,0,sy,tx,ty)))))
    return result


def matrix(m,args):
    a,b,c,d,x,y=map(float,args)
    e,f,g,h,u,v=m
    return a*e+b*g,a*f+b*h,c*e+d*g,c*f+d*h,x*e+y*g+u,x*f+y*h+v


def point(m,x,y):
    a,b,c,d,u,v=m
    return a*x+c*y+u,b*x+d*y+v


IDENTITY=(1,0,0,1,0,0)


def background(page,trim):
    """Only accept the first painted object, an opaque axis-aligned rectangle."""
    stream=page.get_contents()
    if stream is None or '/Group' in page:
        return None
    m=IDENTITY
    color=None
    stack=[]
    box=None
    for args,op in stream.operations:
        if box is not None:
            if op not in (b'f',b'f*',b'F') or not color:
                return None
            l,b,r,t=map(float,trim)
            x,y,X,Y=box
            if min(x,X)<=l+.001 and min(y,Y)<=b+.001 and max(x,X)>=r-.001 and max(y,Y)>=t-.001:
                return color
            return None
        if op==b'q':
            stack.append((m,color))
        elif op==b'Q' and stack:
            m,color=stack.pop()
        elif op==b'cm':
            m=matrix(m,args)
        elif op in (b'k',b'rg',b'g'):
            v=list(map(float,args))
            if len(v)!={b'k':4,b'rg':3,b'g':1}[op] or not all(0<=c<=1 for c in v):
                return None
            color=None if v=={b'k':[0]*4,b'rg':[1]*3,b'g':[1]}[op] else dict(op=op.decode(),values=v)
        elif op==b're':
            a,b,c,d,_,_=m
            if not ((b==c==0) or (a==d==0)):
                return None
            x,y,w,h=map(float,args)
            box=(*point(m,x,y),*point(m,x+w,y+h))
        elif op not in (b'w',b'J',b'j',b'M',b'd',b'i',b'K',b'RG',b'G',b'n'):
            return None
    return None


def classify(p,q,trim,protected,unit):
    l,b,r,t=map(float,trim)
    L,B,R,T=map(float,protected)
    x,y=p
    u,v=q
    mm=float(unit)*25.4/72
    tol=.08/mm
    length=math.dist(p,q)*mm
    if not 1<=length<=12:
        return None
    if abs(x-u)<.005 and min(abs(x-l),abs(x-r))<=tol:
        corner='L' if abs(x-l)<=tol else 'R'
        if max(y,v)<B:
            return corner+'Bv',(b-max(y,v))*mm,length
        if min(y,v)>T:
            return corner+'Tv',(min(y,v)-t)*mm,length
    if abs(y-v)<.005 and min(abs(y-b),abs(y-t))<=tol:
        corner='B' if abs(y-b)<=tol else 'T'
        if max(x,u)<L:
            return 'L'+corner+'h',(l-max(x,u))*mm,length
        if min(x,u)>R:
            return 'R'+corner+'h',(min(x,u)-r)*mm,length
    return None


def marks(page,trim,protected,unit):
    """Return only eight matching black or registration lines outside bleed."""
    stream=page.get_contents()
    if stream is None:
        return []
    stack=[]
    m,width,black,registration,solid=IDENTITY,1,True,False,True
    path=[]
    found=[]
    for i,(args,op) in enumerate(stream.operations):
        if op in (b'm',b'l'):
            path.append((op,point(m,*map(float,args))))
            continue
        if op==b'S' and path and black and solid and not len(path)%2:
            scale=max(math.hypot(*m[:2]),math.hypot(*m[2:4]))*float(unit)
            lines=[]
            for (a,p),(b,q) in zip(path[::2],path[1::2]):
                if (a,b)!=(b'm',b'l'):
                    break
                line=classify(p,q,trim,protected,unit)
                if not line or not 0<=width*scale<=.6 or not .3<=line[1]<=12:
                    break
                lines.append((*line,i))
            else:
                found.extend(lines)
        if op in (b'S',b's',b'n',b'f',b'f*',b'F',b'B',b'b',b'B*',b'b*'):
            path=[]
        elif path:
            path=[(None,None)]
        if op in (b're',b'h',b'c',b'v',b'y',b'W',b'W*'):
            path=[(None,None)]
        if op==b'q':
            stack.append((m,width,black,registration,solid))
        elif op==b'Q':
            if not stack:
                return []
            m,width,black,registration,solid=stack.pop()
        elif op==b'cm':
            m=matrix(m,args)
        elif op==b'w':
            width=float(args[0])
        elif op==b'd':
            solid=not args[0]
        elif op in (b'G',b'K',b'RG'):
            registration=False
            black=list(map(float,args)) in ([0],[0,0,0],[0,0,0,1],[1,1,1,1])
        elif op==b'CS':
            spaces=mapping(res(page),'/ColorSpace')
            cs=spaces[args[0]] if args[0] in spaces else None
            registration=isinstance(cs,ArrayObject) and cs[:2]==['/Separation','/All']
            black=False
        elif op in (b'SC',b'SCN'):
            black=registration and len(args)==1 and args[0]==1
        elif op==b'gs':
            black=registration=False
            solid=False
            width=100
        elif op==b'INLINE IMAGE':
            return []
    if len(found)!=8 or len({f[0] for f in found})!=8:
        return []
    if any(max(v)-min(v)>.15 for v in zip(*[f[1:3] for f in found])):
        return []
    indices=sorted({f[3] for f in found})
    return indices if without_marks(page,indices) is not None else []


def without_marks(page,indices):
    # Replace only the paint operator. Do not reserialize fonts, strings or coordinates.
    stream=page.get_contents()
    data=bytearray(stream.get_data())
    ops=stream.operations
    strokes=[i for i,(_,op) in enumerate(ops) if op==b'S']
    tokens=list(re.finditer(rb'(?<!\S)S(?!\S)',data))
    if len(tokens)!=len(strokes):
        return None
    expected=list(ops)
    for i in indices:
        data[tokens[strokes.index(i)].start()]=ord('n')
        expected[i]=([],b'n')
    check=ContentStream(None,page.pdf)
    check.set_data(bytes(data))
    return bytes(data) if check.operations==expected else None
