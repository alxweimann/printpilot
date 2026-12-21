"""Direct page marks. One selection represents one painted side of one mark."""
import base64, io, json, math, subprocess, tempfile
from pathlib import Path
from PIL import Image, ImageMath, ImageOps
from pypdf import PdfReader, PdfWriter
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


def scan(page, number):
    stream = page.get_contents()
    if stream is None:
        return [], {}
    spaces = mapping(res(page), '/ColorSpace')
    states = mapping(res(page), '/ExtGState')
    state = dict(fill=('gray',[0]), stroke=('gray',[0]), op=False, OP=False,
                 matrix=(1,0,0,1), width=1, tr=0)
    stack, rows, skips = [], [], {}
    start = None
    blocked = False

    def skip(reason):
        skips[reason] = skips.get(reason, 0) + 1

    for idx, (args, op) in enumerate(stream.operations):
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
            a,b,c,d = map(float,args[:4])
            e,f,g,h = state['matrix']
            state['matrix'] = (a*e+b*g,a*f+b*h,c*e+d*g,c*f+d*h)
        elif op == b'w':
            state['width'] = float(args[0])
        elif op == b'Tr':
            state['tr'] = int(args[0])
        elif op == b'gs':
            gs = states[args[0]]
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
        elif op in (b'Do',b'sh',b'INLINE IMAGE'):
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
                rows.append(dict(id=f'{number}.{idx}.{side}', page=number, index=idx,
                                 begin=begin, side=side, text=text, color=kind, values=values,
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


def plan(source, options, policy='preserve'):
    reader = PdfReader(source, strict=True)
    if set(options)-{'action','id','scope','target','minimum','page'}:
        raise ValueError('Invalid object options')
    action = options.get('action','scan')
    scope = options.get('scope','one')
    minimum = options.get('minimum',0.25)
    if scope not in ('one','page','all') or not valid(minimum,10) or minimum<0.01:
        raise ValueError('Invalid scope or width')
    rows, skipped = [], {}
    for number, page in enumerate(reader.pages,1):
        marks, reasons = scan(page,number)
        rows.extend(marks)
        if reasons:
            skipped[str(number)] = reasons
        if len(rows)>MAX_ACTIONS:
            raise ValueError('Zu viele Objekte')
    result = dict(source_sha256=digest(source), objects=rows, skipped=skipped,
                  options=options, actions=[], mode='objects')
    if action=='scan':
        return result
    ensure_supported(reader)
    result['metadata_changes'] = metadata_actions(reader,policy)
    if action not in ('replace','merge','overprint','knockout','hair','white','safe'):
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
                targets[row['page']] = row['space']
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
            if action=='merge':
                if r['page'] not in targets:
                    raise ValueError('Zielfarbe auf Seite '+str(r['page'])+' nicht direkt verwendet')
                change.update(spot=target,resource=targets[r['page']],tint=values[0])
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


def rewrite(writer, page, rows, edits):
    stream = page.get_contents()
    resources = copy_dict(res(page))
    states = copy_dict(mapping(resources,'/ExtGState'))
    groups = {}
    for r in rows:
        if r['id'] in edits:
            groups.setdefault(r['index'],[]).append((r,edits[r['id']]))
    before, after = {}, {}
    for idx, group in groups.items():
        mark = group[0][0]
        prefix, suffix = [([],b'q')], [([],b'Q')]
        if mark['text']:
            prefix, suffix = [], []
        flags = {}
        for r, change in group:
            stroke = r['side']=='stroke'
            if 'width' in change:
                prefix.append(([FloatObject(change['width'])],b'w'))
            if 'cmyk' in change or 'spot' in change:
                if 'spot' in change:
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
            original_flags = Dict({N('/OP'):BooleanObject(mark['stroke_op']),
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


def apply(source, approved_plan, output, audit):
    changes = approved_plan['metadata_changes']
    if plan(source,approved_plan['options'],changes['policy'])!=approved_plan:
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
    expected = []
    for n,page in enumerate(writer.pages,1):
        rows = [r for r in approved_plan['objects'] if r['page']==n]
        if any(r['id'] in edits for r in rows):
            rewrite(writer,page,rows,edits)
        expected.append(signature(Dict({k:page.raw_get(k) for k in page if k!='/Parent'})))
    data = io.BytesIO()
    writer.write(data)
    new = PdfReader(data,strict=True)
    if metadata_fingerprint(reader,changes)!=metadata_fingerprint(new,changes) or len(new.pages)!=len(expected):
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
        subprocess.run(['gs','-q','-dSAFER','-dBATCH','-dNOPAUSE','-dPDFSTOPONERROR',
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
