from local_render import renderer,ghostscript
"""Direct page marks. One selection represents one painted side of one mark."""
import base64, io, json, math, subprocess, tempfile
from pathlib import Path
from PIL import Image, ImageMath, ImageOps
from pypdf import PdfReader, PdfWriter, PageObject
from pypdf.generic import DecodedStreamObject, NumberObject
from pypdf.generic import BooleanObject, FloatObject, TextStringObject, ByteStringObject
from pdf_color import (COLORS, OPS, Dict, N, Arr, copy_dict, mapping, res,
                       metadata_actions, metadata_fingerprint, MAX_ACTIONS)
from correction import digest, ensure_supported, signature

PATH = set(b'm l c v y h re'.split())
PAINT = set(b'S s f F f* B B* b b*'.split())
TEXT = {b'Tj', b'TJ', b"'", b'"'}
DEVICE = {'/DeviceGray':'gray','/DeviceRGB':'rgb','/DeviceCMYK':'cmyk'}
DEFAULT = {'gray':[0], 'rgb':[0,0,0], 'cmyk':[0,0,0,1]}
SIDES = ('fill','stroke')


def form_page(form, parent):
    child = PageObject(pdf=parent.pdf)
    child[N('/Contents')] = form
    child[N('/Resources')] = form['/Resources'] if '/Resources' in form else res(parent)
    child[N('/UserUnit')] = FloatObject(parent.user_unit)
    return child


def transform(state, args):
    a,b,c,d = map(float,args[:4])
    e,f,g,h = state['matrix']
    state['matrix'] = (a*e+b*g,a*f+b*h,c*e+d*g,c*f+d*h)


def path_box(operations):
    """Geometric bounds in the path's own axes, including cubic extrema."""
    points=[]
    current=first=None
    for args,op in operations:
        v=list(map(float,args))
        if not all(math.isfinite(x) for x in v):
            return None
        if op==b're':
            x,y,w,h=v
            first=current=(x,y)
            points.extend([current,(x+w,y+h)])
        elif op==b'h':
            current=first
        elif op in (b'm',b'l'):
            current=tuple(v)
            if op==b'm':
                first=current
            points.append(current)
        elif op in (b'c',b'v',b'y') and current:
            end=tuple(v[-2:])
            ctrl1=current if op==b'v' else v[:2]
            ctrl2=end if op==b'y' else v[-4:-2]
            axes=list(zip(current,ctrl1,ctrl2,end))
            points.append(end)
            for a,b,c,d in axes:
                A=-a+3*b-3*c+d
                B=2*(a-2*b+c)
                C=b-a
                disc=B*B-4*A*C
                if abs(A)<1e-12:
                    roots=[] if abs(B)<1e-12 else [-C/B]
                else:
                    roots=[] if disc<0 else [(-B+s*math.sqrt(disc))/(2*A) for s in (-1,1)]
                for t in roots:
                    if 0<t<1:
                        u=1-t
                        points.append(tuple(u**3*p+3*u*u*t*q+3*u*t*t*r+t**3*s for p,q,r,s in axes))
            current=end
        else:
            return None
    if not points:
        return None
    x,y=zip(*points)
    return [min(x),min(y),max(x),max(y)]


def geometry(box,state,page):
    if not box:
        return None
    a,b,c,d=state['matrix']
    unit=float(page.user_unit)*25.4/72
    w=(box[2]-box[0])*math.hypot(a,b)*unit
    h=(box[3]-box[1])*math.hypot(c,d)*unit
    if not all(math.isfinite(x) for x in [*box,w,h]) or not a*d-b*c:
        return None
    return dict(box=box,mm=[w,h])


def shape_actions(result,options):
    rows=result['objects']
    anchor=next((r for r in rows if r['id']==options.get('id')),None)
    scope=options.get('scope','one')
    action=options['action']
    if not anchor or anchor['text'] or type(options.get('page'))!=int or anchor['page']!=options['page']:
        raise ValueError('Bitte ein unterstütztes Objekt auf der aktuellen Seite auswählen.')
    if action=='cut':
        if anchor['side']!='stroke' or not anchor['color'].startswith('spot:') or options.get('target')!=anchor['color']:
            raise ValueError('Stanzkontur und Sonderfarbe ausdrücklich auswählen.')
        for r in rows:
            if r['text'] or r['side']!='stroke' or r['color']!=anchor['color']:
                continue
            if scope=='one' and r!=anchor or scope=='page' and r['page']!=anchor['page']:
                continue
            result['actions'].append(dict(id=r['id'],remove_stroke=True))
        return result
    if scope!='one':
        raise ValueError('Nur ein Objekt gleichzeitig bearbeiten.')
    if action=='remove':
        result['actions'].append(dict(id=anchor['id'],remove=True))
        return result
    factors=options.get('target')
    g=anchor.get('geometry')
    if not g or not isinstance(factors,list) or len(factors)!=2 or not all(valid(f,10000) and f>=0.1 for f in factors):
        raise ValueError('Skalierung je Achse zwischen 0,1 und 10.000 % erforderlich.')
    sx,sy=[f/100 for f in factors]
    if sx==sy==1:
        return result
    x0,y0,x1,y1=g['box']
    matrix=[sx,0,0,sy,(x0+x1)*(1-sx)/2,(y0+y1)*(1-sy)/2]
    result['actions'].append(dict(id=anchor['id'],matrix=matrix,mm=[g['mm'][0]*sx,g['mm'][1]*sy]))
    return result


def scan(page, number, path=(), inherited=None, budget=None, images=False):
    if budget is None:
        budget = [300000]

    stream = page.get_contents()
    if stream is None:
        return [], {}
    spaces = mapping(res(page), '/ColorSpace')
    states = mapping(res(page), '/ExtGState')
    defaults=any(k in spaces for k in ('/DefaultCMYK','/DefaultGray','/DefaultRGB'))
    state = inherited.copy() if inherited else dict(ca=1,CA=1,fill=('gray',[0]), stroke=('gray',[0]), op=False, OP=False,
                 matrix=(1,0,0,1), width=1, tr=0)
    stack, rows, skips = [], [], {}
    start = None
    blocked = False

    def skip(reason):
        skips[reason] = skips.get(reason, 0) + 1

    for idx, (args, op) in enumerate(stream.operations):
        budget[0] -= 1
        if budget[0]<0:
            raise ValueError('Zu viele Zeichenoperationen')
        if op in PATH:
            if start is None:
                start = idx
            continue
        if start is not None and op not in PAINT:
            blocked = True
        if op == b'n':
            start, blocked = None, False
        elif op == b'q':
            stack.append(state.copy())
        elif op == b'Q':
            state = stack.pop()
        elif op == b'cm':
            transform(state,args)
        elif op == b'w':
            state['width'] = float(args[0])
        elif op == b'Tr':
            state['tr'] = int(args[0])
        elif op == b'gs':
            gs = states[args[0]]
            for key in ('ca','CA'):
                if '/'+key in gs:
                    state[key] = float(gs['/'+key])
            for key in ('OP','op'):
                if '/'+key in gs:
                    state[key] = gs['/'+key].value
                elif key == 'op' and '/OP' in gs:
                    state[key] = state['OP']
            if '/LW' in gs:
                state['width'] = float(gs['/LW'])
        elif op in COLORS:
            side, kind = COLORS[op]
            state[side] = kind, list(map(float,args))
            state[side+'space'] = None
        elif op in (b'cs',b'CS'):
            side = SIDES[int(op==b'CS')]
            state[side+"space"] = str(args[0])
            space = spaces[args[0]] if args[0] in spaces else args[0]
            if isinstance(space, Arr) and space[0]=='/Separation' and space[1] not in ('/None','/All'):
                state[side] = 'spot:'+str(space[1])[1:], [1]
            else:
                kind = DEVICE.get(str(space)) if isinstance(space,N) else None
                state[side] = kind, DEFAULT.get(kind)
        elif op in (b'sc',b'SC',b'scn',b'SCN'):
            side = SIDES[int(op.isupper())]
            kind = state[side][0]
            if kind:
                state[side] = kind, list(map(float,args))
        elif op==b'Do':
            objects = mapping(res(page),'/XObject')
            form = objects[args[0]] if args[0] in objects else None
            if (images and form is not None and form.get('/Subtype')=='/Image' and start is None
                    and not any(k in form for k in ('/Mask','/SMask','/ImageMask','/OC','/SMaskInData'))):
                rows.append(dict(id='.'.join(map(str,(number,*path,idx,'image'))),page=number,index=idx,
                                 path=list(path),begin=idx,side='image',text=False,color='image',values=[],
                                 alpha=state['ca'],overprint=False,width=None,geometry=geometry([0,0,1,1],state,page)))
                if len(rows)>MAX_ACTIONS:
                    raise ValueError('Zu viele Objekte')
                continue
            if form is None or form.get('/Subtype')!='/Form' or '/Group' in form or '/Ref' in form or len(path)>=8:
                skip('Bild / Gruppe / komplexes XObject')
                continue
            nested = state.copy()
            transform(nested,form.get('/Matrix',[1,0,0,1,0,0]))
            for side in SIDES:
                if nested.get(side+'space'):
                    nested[side] = None,None
            marks, reasons = scan(form_page(form,page),number,path+(idx,),nested,budget,images)
            rows.extend(marks)
            for reason,count in reasons.items():
                skips[reason] = skips.get(reason,0)+count
            if len(rows)>MAX_ACTIONS:
                raise ValueError('Zu viele Objekte')
        elif op in (b'sh',b'INLINE IMAGE'):
            skip('XObject / Verlauf / Bild')
        elif op in PAINT or op in TEXT:
            text = op in TEXT
            begin = idx if text else start
            unsafe = blocked or begin is None or (text and state['tr'] not in (0,1,2))
            start, blocked = None, False
            if unsafe:
                skip('Clip / komplexer Pfad / Textmodus')
                continue
            sides = ((('fill',),('stroke',),SIDES)[state['tr']] if text else
                     ('stroke',) if op in (b'S',b's') else
                     ('fill',) if op in (b'f',b'F',b'f*') else SIDES)
            geom=None if text else geometry(path_box(stream.operations[begin:idx]),state,page)
            for side in sides:
                kind, values = state[side]
                if not kind or len(values)!=len(DEFAULT.get(kind,[1])) or not all(0<=v<=1 for v in values):
                    skip('Farbraum oder Farbwerte')
                    continue
                scale = width = None
                if side=='stroke' and not text:
                    a,b,c,d = state['matrix']
                    length = math.hypot(a,b)
                    if length and math.isclose(length,math.hypot(c,d)) and abs(a*c+b*d)<1e-8*length**2:
                        scale = length*float(page.user_unit)
                        width = state['width']*scale
                    else:
                        skip('Linienbreite bei Verzerrung')
                address = '.'.join(map(str,(number,*path,idx,side)))
                rows.append(dict(id=address, page=number, index=idx, path=list(path),default_spaces=defaults,
                                 alpha=state['CA' if side=='stroke' else 'ca'],
                                 begin=begin, side=side, text=text, geometry=geom, color=kind, values=values,
                                 overprint=state['OP' if side=='stroke' else 'op'],
                                 width=width, scale=scale, space=state.get(side+'space'),
                                 fill_op=state['op'], stroke_op=state['OP']))
                if len(rows)>MAX_ACTIONS:
                    raise ValueError('Zu viele Objekte')
        elif op not in OPS and op not in (b'BMC',b'BDC',b'EMC',b'MP',b'DP'):
            return [], {'Unbekannter Operator':1}
    if stack:
        raise ValueError('Unbalanced graphics state')
    return rows, skips


def valid(v, limit):
    return type(v) in (float,int) and 0<=v<=limit


def plan(source, options, policy='preserve',store=None):
    reader = PdfReader(source, strict=True)
    if set(options)=={'press','page'}:
        if type(options['page'])!=int or not 1<=options['page']<=len(reader.pages):
            raise ValueError('Ungültige Seite')
    elif set(options)=={'rule'}:
        from action_rules import validate_step
        validate_step(options['rule'])
    elif set(options)-{'action','id','scope','target','minimum','page'}:
        raise ValueError('Invalid object options')
    action = options.get('action','scan')
    scope = options.get('scope','one')
    minimum = options.get('minimum',0.25)
    if scope not in ('one','page','all') or not valid(minimum,10) or minimum<0.01:
        raise ValueError('Invalid scope or width')
    rows, skipped = [], {}
    for number, page in enumerate(reader.pages,1):
        marks, reasons = scan(page,number,images=action in ('scan','scale','remove','cut') and 'rule' not in options and 'press' not in options)
        rows.extend(marks)
        if reasons:
            skipped[str(number)] = reasons
        if len(rows)>MAX_ACTIONS:
            raise ValueError('Zu viele Objekte')
    result = dict(layers=layers(reader),source_sha256=digest(source), objects=rows, skipped=skipped,
                  options=options, actions=[], mode='objects')
    if 'press' in options:
        from press_color import prepare
        ensure_supported(reader,allow_layers=True)
        result['metadata_changes']=metadata_actions(reader,policy)
        prepare(reader,result,store)
        return result
    if 'rule' in options:
        from action_rules import matches, correction
        from inspection import inspect_page
        pages=[inspect_page(p,i,None,0) for i,p in enumerate(reader.pages,1)]
        for row in rows:
            if matches(row,options['rule'],pages):
                change=correction(row,options['rule'])
                if change:
                    result['actions'].append(dict(id=row['id'],**change))
        if result['actions']:
            ensure_supported(reader,allow_layers=True)
            result['metadata_changes']=metadata_actions(reader,policy)
        return result
    if action=='scan':
        return result
    ensure_supported(reader,allow_layers=True)
    result['metadata_changes'] = metadata_actions(reader,policy)
    if action in ('scale','remove','cut'):
        return shape_actions(result,options)
    if action=='layer':
        layer = next((l for l in result['layers'] if l['id']==options.get('id')),None)
        if not layer or layer['locked'] or type(options.get('target'))!=bool:
            raise ValueError('Ebene gesperrt oder nicht unterstützt')
        if options['target']!=layer['visible']:
            result['actions'].append(dict(id=layer['id'],visible=options['target']))
        return result
    if action not in ('opacity','replace','merge','overprint','knockout','hair','white','safe'):
        raise ValueError('Invalid correction')
    auto = action in ('hair','white','safe')
    anchor = next((r for r in rows if r['id']==options.get('id')),None)
    if not auto and not anchor:
        raise ValueError('Select a mark')
    page = options.get('page') if auto else anchor['page']
    if auto and (scope=='one' or type(page)!=int or not 1<=page<=len(reader.pages)):
        raise ValueError('Select page or document')
    targets = {}
    if action=='merge':
        target = options.get('target')
        if not anchor['color'].startswith('spot:') or not isinstance(target,str) or not target.startswith('spot:') or target==anchor['color']:
            raise ValueError('Zwei unterschiedliche Sonderfarben wählen')
        for row in rows:
            if row['color']==target:
                targets[(row['page'],tuple(row['path']))] = row['space']
    for r in rows:
        if scope!='all' and r['page']!=page:
            continue
        change = {}
        kind, values = r['color'], r['values']
        if auto:
            if action!='white' and r['width'] is not None and r['width']<minimum:
                change['width'] = minimum/r['scale']
            if action!='hair' and r['overprint'] and values=={'gray':[1],'rgb':[1,1,1],'cmyk':[0]*4}.get(kind):
                change['overprint'] = False
        else:
            if scope=='one' and r!=anchor:
                continue
            if kind!=anchor['color'] or (not kind.startswith('spot:') and values!=anchor['values']):
                continue
            if action=='opacity':
                if not valid(options.get('target'),100):
                    raise ValueError('Deckkraft 0 bis 100 %')
                change['alpha'] = options['target']/100
            elif action=='merge':
                if (r['page'],tuple(r['path'])) not in targets:
                    raise ValueError('Zielfarbe auf Seite '+str(r['page'])+' nicht direkt verwendet')
                change.update(spot=target,resource=targets[(r['page'],tuple(r['path']))],tint=values[0])
            elif action=='replace':
                target = options.get('target')
                if not isinstance(target,list) or len(target)!=4 or not all(valid(v,100) for v in target):
                    raise ValueError('Invalid CMYK')
                tint = values[0] if kind.startswith('spot:') else 1
                change['cmyk'] = [v*tint/100 for v in target]
            elif r['overprint']!=(action=='overprint'):
                change['overprint'] = action=='overprint'
        if change:
            result['actions'].append(dict(id=r['id'], **change))
    return result


def pdf_number(n):
    return NumberObject(n) if int(n)==n else FloatObject(n)


def rewrite(writer, page, rows, edits, depth=0):
    stream = page.get_contents()
    resources = copy_dict(res(page))
    states = copy_dict(mapping(resources,'/ExtGState'))
    # A fully renamed direct Separation may replace its old resource. Keep
    # both definitions if forms, patterns or unselected objects could share it.
    if depth==0 and any(e.get('whole') for e in edits.values()):
        xobjects=mapping(resources,'/XObject')
        simple=(not any(k in resources for k in ('/Pattern','/Shading','/ExtGState'))
                and all(x.get_object().get('/Subtype')=='/Image' and
                        x.get_object().get('/ColorSpace') in ('/DeviceRGB','/DeviceGray','/DeviceCMYK')
                        for x in xobjects.values())
                and not any(op==b'INLINE IMAGE' for _,op in stream.operations)
                and all(font.get_object().get('/Subtype')!='/Type3'
                        for font in mapping(resources,'/Font').values()))
        if simple:
            spaces=copy_dict(mapping(resources,'/ColorSpace'))
            for r in rows:
                if r['id'] not in edits:
                    continue
                key=N(r['space'])
                updated=Arr(spaces[key])
                updated[1]=N('/'+edits[r['id']]['rename'])
                spaces[key]=updated
            resources[N('/ColorSpace')]=spaces
            page[N('/Resources')]=resources
            return
    groups = {}
    for r in rows:
        if r['id'] in edits:
            if len(r['path'])==depth:
                groups.setdefault(r['index'],[]).append((r,edits[r['id']]))
    children = {}
    for r in rows:
        if r['id'] in edits and len(r['path'])>depth:
            children.setdefault(r['path'][depth],[]).append(r)
    if children:
        objects = copy_dict(mapping(resources,'/XObject'))
        for i, marks in children.items():
            form = objects[stream.operations[i][0][0]]
            child = form_page(form,page)
            original = text_bytes(child)
            rewrite(writer,child,marks,edits,depth+1)
            if text_bytes(child)!=original:
                raise ValueError('Form text bytes changed')
            clone = DecodedStreamObject()
            for k in form:
                if k not in ('/Length','/Filter','/DecodeParms','/Resources'):
                    clone[k] = form.raw_get(k)
            clone.set_data(child['/Contents'].get_data())
            clone[N('/Resources')] = child['/Resources']
            name = N('/PPForm'+str(i))
            while name in objects:
                name = N(name+'x')
            objects[name] = writer._add_object(clone)
            stream.operations[i] = ([name],b'Do')
        resources[N('/XObject')] = objects
    before, after, omit = {}, {}, set()
    renamed={}
    spaces=copy_dict(mapping(resources,'/ColorSpace'))
    for idx, group in groups.items():
        mark,edit = group[0]
        if edit.get('remove'):
            omit.update(range(mark['begin'],idx+1))
            continue
        if edit.get('remove_stroke'):
            op=stream.operations[idx][1]
            if op in (b'S',b's'):
                omit.update(range(mark['begin'],idx+1))
            else:
                stream.operations[idx]=([], {b'B':b'f',b'b':b'f',b'B*':b'f*',b'b*':b'f*'}[op])
            continue
        if 'matrix' in edit:
            before[mark['begin']]=[([],b'q'),(list(map(FloatObject,edit['matrix'])),b'cm')]
            after[idx]=[([],b'Q')]
            continue
        if mark['side']=='image' and 'pick' in edit:
            rgb=[FloatObject(v/255) for v in edit['pick']]
            before[idx]=[([],b'q'),(rgb,b'rg'),(list(map(NumberObject,[0,0,1,1])),b're'),([],b'f'),([],b'Q')]
            stream.operations[idx]=([],b'n')
            continue
        prefix, suffix = [([],b'q')], [([],b'Q')]
        if mark['text']:
            prefix, suffix = [], []
        flags, restore = {}, {}
        for r, change in group:
            stroke = r['side']=='stroke'
            if 'width' in change:
                prefix.append(([FloatObject(change['width'])],b'w'))
            if 'alpha' in change:
                key = N('/CA' if stroke else '/ca')
                flags[key] = pdf_number(change['alpha'])
                restore[key] = pdf_number(r['alpha'])
            if 'rename' in change:
                key=N(r['space'])
                if key not in renamed:
                    new_space=Arr(spaces[key])
                    new_space[1]=N('/'+change['rename'])
                    name=N('/PPInk'+str(idx))
                    while name in spaces:
                        name=N(name+'x')
                    spaces[name]=new_space
                    resources[N('/ColorSpace')]=spaces
                    renamed[key]=name
                change=dict(spot=change['rename'],resource=renamed[key],tint=change['tint'])
            if 'cmyk' in change or 'spot' in change or 'pick' in change:
                if 'pick' in change:
                    prefix.append(([FloatObject(c/255) for c in change['pick']],b'RG' if stroke else b'rg'))
                elif 'spot' in change:
                    prefix.extend([([N(change['resource'])],b'CS' if stroke else b'cs'),
                                   ([FloatObject(change['tint'])],b'SCN' if stroke else b'scn')])
                else:
                    prefix.append((list(map(FloatObject,change['cmyk'])), b'K' if stroke else b'k'))
                if mark['text']:
                    nums = list(map(FloatObject,r['values']))
                    if r['space']:
                        suffix.extend([([N(r['space'])],b'CS' if stroke else b'cs'),
                                       (nums,b'SCN' if stroke else b'scn')])
                    else:
                        suffix.append((nums,next(op for op,v in COLORS.items() if v==(r['side'],r['color']))))
            if 'overprint' in change:
                flags[N('/OP' if stroke else '/op')] = BooleanObject(change['overprint'])
        if flags:
            original_flags = Dict({**restore,N('/OP'):BooleanObject(mark['stroke_op']),
                                   N('/op'):BooleanObject(mark['fill_op'])})
            def setting(values):
                name = N('/PPEdit'+str(idx))
                while name in states:
                    name = N(name+'x')
                states[name] = values
                return ([name],b'gs')
            prefix.append(setting(Dict({**original_flags,**flags})))
            if mark['text']:
                suffix.append(setting(original_flags))
        before[mark['begin']], after[idx] = prefix, suffix
    ops = []
    for i, original in enumerate(stream.operations):
        if i in omit:continue
        ops.extend(before.get(i,()))
        ops.append(original)
        ops.extend(after.get(i,()))
    if states:
        resources[N('/ExtGState')] = states
    page[N('/Resources')] = resources
    stream.operations = ops
    stream.get_data()
    page[N('/Contents')] = writer._add_object(stream)


def text_bytes(page):
    stream = page.get_contents()
    if stream is None:
        return []
    return [v.original_bytes if isinstance(v,TextStringObject) else bytes(v)
            for args,op in stream.operations if op in TEXT
            for v in (args[0] if op==b'TJ' else args)
            if isinstance(v,(ByteStringObject,TextStringObject))]


def apply(source, approved_plan, output, audit,store=None):
    changes = approved_plan['metadata_changes']
    if plan(source,approved_plan['options'],changes['policy'],store)!=approved_plan:
        raise ValueError('Plan changed')
    edits = {a['id']:a for a in approved_plan['actions']}
    if not edits or output.exists() or audit.exists() or output==audit:
        raise ValueError('New files and nonempty plan required')
    reader = PdfReader(source,strict=True)
    writer = PdfWriter(clone_from=reader,strict=True,keep_initial_header=True)
    if changes['remove_xmp']:
        writer.root_object.pop(N('/Metadata'),None)
    for key in changes['remove_info_keys']:
        writer._info.get_object().pop(N(key),None)
    if any('alpha' in a for a in edits.values()) and writer.pdf_header<'%PDF-1.4':
        writer.pdf_header = '%PDF-1.4'
    if approved_plan['options'].get('action')=='layer':
        set_layer(writer,approved_plan['options'])
    expected = []
    for n,page in enumerate(writer.pages,1):
        rows = [r for r in approved_plan['objects'] if r['page']==n]
        if any(r['id'] in edits for r in rows):
            rewrite(writer,page,rows,edits)
        expected.append(signature(Dict({k:page.raw_get(k) for k in page if k!='/Parent'})))
    data = io.BytesIO()
    writer.write(data)
    new = PdfReader(data,strict=True)
    reference = writer if approved_plan['options'].get('action')=='layer' else reader
    if metadata_fingerprint(reference,changes)!=metadata_fingerprint(new,changes) or len(new.pages)!=len(expected):
        raise ValueError('Unexpected document change')
    for n,page in enumerate(new.pages,1):
        if text_bytes(page)!=text_bytes(reader.pages[n-1]):
            raise ValueError('Text bytes changed')
        if signature(Dict({k:page.raw_get(k) for k in page if k!='/Parent'}))!=expected[n-1]:
            raise ValueError('Unexpected page change')
    output.write_bytes(data.getvalue())
    audit.write_text(json.dumps(dict(plan=approved_plan,source_sha256=approved_plan['source_sha256'],output_sha256=digest(output),
                                     production_approved=False),indent=2))


def plates(source, page, channel, limit):
    if type(page)!=int or not 1<=page<=len(PdfReader(source).pages) or not valid(limit,400) or limit<1:
        raise ValueError('Invalid plate settings')
    with Path(source).open('rb') as pdf:
        if pdf.read(5)!=b'%PDF-':
            raise ValueError('PDF header required')
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run([ghostscript(),'-q','-dSAFER','-dBATCH','-dNOPAUSE','-dPDFSTOPONERROR',
                        '-sDEVICE=tiffsep','-dShowAnnots=false','-g1000x1000','-dFIXEDMEDIA',
                        '-dPDFFitPage',f'-dFirstPage={page}',f'-dLastPage={page}',
                        '-sOutputFile=plate.tif',str(Path(source).resolve())],
                       cwd=folder,check=True,timeout=35,capture_output=True)
        files = {f.name[6:-5]:f for f in Path(folder).glob('plate(*).tif')}
        if not {'Cyan','Magenta','Yellow','Black'}<=files.keys():
            raise ValueError('Separation failed')
        if channel=='tac':
            total = Image.new('I',(1000,1000))
            for file in files.values():
                with Image.open(file) as im:
                    total = ImageMath.lambda_eval(lambda x:x['a']+255-x['b'],a=total,b=im.convert('L'))
            peak = total.getextrema()[1]*100/255
            mask = ImageMath.lambda_eval(
                lambda x:(x['a']*100>int(limit*255))*255,a=total).convert('L')
            image = ImageOps.colorize(total.point(lambda v:v*100/limit).convert('L'),'white','#245d90')
            image.paste('#ea3246',(0,0,1000,1000),mask)
        else:
            if channel not in files:
                raise ValueError('Plate unavailable')
            image = Image.open(files[channel]).convert('L')
            peak = None
        buf = io.BytesIO()
        image.save(buf,'PNG')
        return dict(channels=sorted(files),peak=peak,png=base64.b64encode(buf.getvalue()).decode())


def layers(document):
    if '/OCProperties' not in document.root_object:
        return []
    oc = document.root_object['/OCProperties']
    cfg = oc['/D']
    base = cfg.get('/BaseState','/ON')
    complex_config = base not in ('/ON','/OFF') or bool(cfg.get('/AS') or cfg.get('/RBGroups'))
    result = []
    for i,ref in enumerate(oc['/OCGs']):
        group = ref.get_object()
        on, off = (ref in cfg.get(k,[]) for k in ('/ON','/OFF'))
        result.append(dict(id='layer-'+str(i),name=str(group.get('/Name',i+1)),
                           visible=on or (base=='/ON' and not off),
                           locked=complex_config or ref in cfg.get('/Locked',[]) or
                           '/Usage' in group or (on and off)))
    return result


def set_layer(writer, options):
    oc = writer.root_object['/OCProperties']
    cfg = copy_dict(oc['/D'])
    ref = oc['/OCGs'][int(options['id'].split('-')[1])]
    for k in ('/ON','/OFF'):
        values = Arr(x for x in cfg.get(k,[]) if x!=ref)
        if options['target']==(k=='/ON'):
            values.append(ref)
        cfg[N(k)] = values
    oc[N('/D')] = cfg


def pick(source, page, x, y):
    """Render two complementary mark IDs. Unchanged images cannot match both."""
    if type(page)!=int or not valid(x,1) or not valid(y,1):
        raise ValueError('Ungültiger Auswahlpunkt')
    reader = PdfReader(source,strict=True)
    if not 1<=page<=len(reader.pages):
        raise ValueError('Ungültige Seite')
    rows, _ = scan(reader.pages[page-1],page,images=True)
    if not rows:
        return None
    samples = []
    with tempfile.TemporaryDirectory() as root:
        path = Path(root)/'pick.pdf'
        for reverse in (False,True):
            writer = PdfWriter(clone_from=reader,strict=True)
            edits = {}
            for i,r in enumerate(rows):
                code = [10+10*((i//d)%24) for d in (1,24,576)]
                edits[r['id']] = dict(pick=[255-v for v in code] if reverse else code)
            rewrite(writer,writer.pages[page-1],rows,edits)
            writer.write(path)
            subprocess.run([* (renderer() or ["pdftoppm"]),'-f',str(page),'-l',str(page),'-singlefile','-scale-to','1600',
                            '-hide-annotations','-aa','no','-aaVector','no','-png',str(path),str(path.parent/'hit')],
                           check=True,timeout=25,capture_output=True)
            with Image.open(path.parent/'hit.png') as im:
                samples.append(im.getpixel((min(int(x*im.width),im.width-1),min(int(y*im.height),im.height-1))))
    first,second = samples
    if any(abs(a+b-255)>2 or abs(a-round(a/10)*10)>1 or not 9<=a<=241 for a,b in zip(first,second)):
        return None
    idx = sum((round(c/10)-1)*d for c,d in zip(first,(1,24,576)))
    return rows[idx]['id'] if idx<len(rows) else None
