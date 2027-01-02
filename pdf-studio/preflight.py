"""Conservative, read-only print preflight; not a PDF/X validator or RIP."""
from collections import Counter
from math import hypot, isfinite
from pypdf.generic import ContentStream, ArrayObject

from profiles import get_profile
from mark_rules import MIN_STROKE_PT, stroke_scale, white_overprint

IDENTITY = (1., 0., 0., 1., 0., 0.)
MAX_OPERATIONS = 200000
MAX_DEPTH = 20
MAX_RECORDS = 5000
RULES = ('geometry', 'bleed_box', 'hairline', 'color', 'fonts', 'image_resolution', 'transparency', 'overprint', 'output_intent', 'nominal_tac', 'pdfx', 'ink_coverage', 'bleed_artwork')


def resolve(value):
    return value.get_object() if hasattr(value, 'get_object') else value


def resource(resources, category, key):
    group = resolve(resources.get(category, {}))
    return resolve(group.get(key))


def compose(outer, inner):
    a,b,c,d,e,f = outer
    g,h,i,j,k,l = inner
    return (a*g+c*h,b*g+d*h,a*i+c*j,b*i+d*j,a*k+c*l+e,b*k+d*l+f)


def matrix(values):
    result = tuple(float(v) for v in values)
    if len(result) != 6 or not all(isfinite(v) for v in result):
        raise ValueError('invalid transformation')
    return result


def color_family(value, resources, seen=None):
    seen = set() if seen is None else seen
    value = resolve(value)
    if isinstance(value, ArrayObject):
        family = str(value[0]) if value else 'unknown'
        if family == '/ICCBased' and len(value) > 1:
            profile = resolve(value[1])
            if profile.get('/N') == 3:
                try:
                    data = profile.get_data()
                    if len(data) >= 132 and data[36:40] == b'acsp' and int.from_bytes(data[:4],'big') == len(data):
                        if data[16:20] == b'RGB ': return 'ICCBased/RGB'
                        if data[16:20] == b'Lab ': return 'ICCBased/Lab'
                except Exception:
                    pass
            return f'ICCBased/{profile.get("/N", "?")}'
        if family == '/Indexed' and len(value) > 1:
            return 'Indexed/' + color_family(value[1], resources, seen)
        if family in ('/Separation','/DeviceN') and len(value) > 1:
            names = value[1]; return family[1:] + ':' + str(names)
        return family.removeprefix('/')
    name = str(value)
    if name in ('/DeviceRGB','/DeviceCMYK','/DeviceGray','/Pattern'):
        return name[1:]
    if name in seen or len(seen) > 10:
        return 'unknown'
    seen.add(name)
    alternate = resource(resources, '/ColorSpace', name)
    return color_family(alternate, resources, seen) if alternate is not None else 'unknown'


def spot_definition(value,resources,seen=None):
    seen=set() if seen is None else seen;value=resolve(value)
    if not isinstance(value,ArrayObject):
        name=str(value)
        if name in seen or len(seen)>10:return None
        seen.add(name);alternate=resource(resources,'/ColorSpace',name)
        return spot_definition(alternate,resources,seen) if alternate is not None else None
    if len(value)<4 or str(value[0]) not in ('/Separation','/DeviceN'):return None
    names=resolve(value[1]);names=[str(x) for x in names] if isinstance(names,ArrayObject) else [str(names)]
    fn=resolve(value[3]);kind=fn.get('/FunctionType') if hasattr(fn,'get') else None
    return {'space':str(value[0])[1:],'names':names,'alternate_color_space':color_family(value[2],resources),'tint_function_type':str(kind) if kind is not None else None,'reserved_names':[n for n in names if n in ('/All','/None')],'conversion_verified':False}


def font_embedding(font):
    if not font:
        return 'unknown'
    subtype = str(font.get('/Subtype'))
    if subtype == '/Type3':
        return 'type3'  # Glyph programs require separate validation.
    descendants = resolve(font.get('/DescendantFonts', [])) if subtype == '/Type0' else [font]
    if not descendants:
        return 'unknown'
    states = []
    for child in descendants:
        descriptor = resolve(resolve(child).get('/FontDescriptor', {}))
        states.append(any(resolve(descriptor.get(k)) is not None for k in ('/FontFile','/FontFile2','/FontFile3')))
    return 'embedded' if all(states) else 'not_embedded'


class Scanner:
    def __init__(self, reader, profile):
        self.reader = reader
        self.profile = profile
        self.findings = []
        self.colors = Counter()
        self.fonts = {}
        self.images = []
        self.incomplete = set()
        self.operations = 0
        self.page = None
        self.unique = set()
        self.counts = Counter()
        self.image_budget = 16000000
        self.gaps = set()
        self.victim = {'warning':0,'info':0}
        self.objects = []
        self.truncated = False
        self.current_id = None
        self.nominal_cmyk = [];self.spot_definitions={}

    def finding(self, rule, severity, code, message, **data):
        severity = self.profile["levels"].get(code, severity)
        if self.current_id is not None:
            data.setdefault("object_id", self.current_id)
        key = (self.page,rule,code,message,str(data))
        if key in self.unique: return
        self.counts[rule,severity] += 1
        item = dict(rule=rule,severity=severity,code=code,message=message,page=self.page,**data)
        if len(self.findings) < MAX_RECORDS:
            self.unique.add(key)
            self.findings.append(item)
            return
        self.truncated = True
        # Continue counting, retaining critical examples ahead of notices.
        for level in ('info','warning'):
            if level == severity: break
            i = self.victim[level]
            while i < len(self.findings) and self.findings[i]['severity'] != level:
                i += 1
            self.victim[level] = i
            if i < len(self.findings):
                self.findings[i] = item
                return

    def unknown(self, *rules):
        self.incomplete.update(rules)
        if self.page: self.gaps.update((self.page,r) for r in rules)

    def record(self, kind, **data):
        if len(self.objects) < MAX_RECORDS:
            self.objects.append({"id": self.current_id, "page":self.page,"kind":kind, **data})
        else:
            self.truncated = True

    def color(self, family):
        self.colors[family] += 1
        if family == 'unknown' or 'Pattern' in family:
            self.unknown('color')
        if 'DeviceRGB' in family or 'CalRGB' in family or 'ICCBased/RGB' in family:
            self.finding('color', self.profile['rgb_level'], 'RGB_COLOR', 'RGB-Farbraum erkannt; Ausgabeprofil und Konvertierung prüfen.', family=family)
        elif 'ICCBased/3' in family:
            self.finding('color', 'info', 'ICC_3_COMPONENT', 'ICC-Farbraum mit drei Komponenten erkannt; Profiltyp und Konvertierung noch nicht validiert.', family=family)
        elif family.startswith(('Separation:', 'DeviceN:')):
            self.finding('color','info','SPOT_COLOR','Sonderfarbraum erkannt; Zuordnung prüfen.',family=family)

    def record_spot(self,definition):
        if definition:
            key=(self.page,str(definition))
            if len(self.spot_definitions)<MAX_RECORDS:self.spot_definitions[key]={'page':self.page,**definition}
            else:self.truncated=True

    def paint(self, state, channel):
        family=state[channel];self.color(family);self.record_spot(state.get(channel+'_spot'))
        values=state.get(channel+'_values')
        kind = {'DeviceCMYK':'cmyk','DeviceRGB':'rgb','DeviceGray':'gray'}.get(family)
        if white_overprint(kind,values,state['OP' if channel=='stroke' else 'op']):
            self.finding('overprint','error','WHITE_OVERPRINT','Weiß überdruckt und kann in der Ausgabe verschwinden.',role=channel)
        if family!='DeviceCMYK' or values is None:return
        if len(values)!=4 or not all(isfinite(x) and 0<=x<=1 for x in values):
            self.unknown('nominal_tac');return
        cmyk=[round(x*100,5) for x in values];tac=round(sum(cmyk),5)
        sample={'page':self.page,'object_id':self.current_id,'role':channel,'cmyk_percent':cmyk,'nominal_tac_percent':tac}
        if len(self.nominal_cmyk)<MAX_RECORDS:self.nominal_cmyk.append(sample)
        else:self.truncated=True;self.unknown('nominal_tac')
        limit=self.profile.get('tac_limit')
        if limit is not None and tac>limit:
            self.finding('nominal_tac','warning','NOMINAL_TAC_HIGH',f'Nominaler CMYK-Objektfarbauftrag über {limit} %. Kein Nachweis für Gesamtfarbauftrag der gerippten Seite.',**{k:v for k,v in sample.items() if k!='page'})

    def scan_cmyk(self,image,w,h,name):
        # Raw component maxima, never a proof of effective ink coverage.
        try:
            if (not hasattr(image,'get_data') or w*h>self.image_budget or
                image.get('/BitsPerComponent')!=8 or str(image.get('/Filter')) not in ('None','/FlateDecode') or
                any(k in image for k in ('/Mask','/SMask','/Decode','/F','/Alternates'))):
                self.unknown('nominal_tac')
                return
            self.image_budget -= w*h
            from PIL import Image,ImageMath
            raw=image.get_data()
            if len(raw)!=4*w*h:
                self.unknown('nominal_tac')
                return
            peak=0
            for y in range(0,h,128):
                end=min(y+128,h)
                im=Image.frombytes('CMYK',(w,end-y),raw[4*w*y:4*w*end])
                c,m,yellow,k=im.split()
                total=ImageMath.lambda_eval(lambda p:p['c']+p['m']+p['y']+p['k'],c=c,m=m,y=yellow,k=k)
                peak=max(peak,total.getextrema()[1])
            percent=round(peak*100/255,2)
            if percent>self.profile['tac_limit']:
                self.finding('nominal_tac','warning','IMAGE_TAC_HIGH',
                             'Nominaler Farbauftrag im CMYK-Bild zu hoch.',name=name,percent=percent)
        except Exception:
            self.unknown('nominal_tac')

    def scan_image(self, image, ctm, unit, resources, name):
        mask = resolve(image.get('/ImageMask', False))
        if bool(getattr(mask, 'value', mask)):
            mono = True
            family = 'ImageMask'
        else:
            family = color_family(image.get('/ColorSpace'),resources)
            mono = int(image.get('/BitsPerComponent', 0)) == 1 and family == 'DeviceGray'
            self.color(family);self.record_spot(spot_definition(image.get('/ColorSpace'),resources))
        if image.get('/SMask') or image.get('/Mask'):
            self.finding('transparency','info','IMAGE_MASK','Bildmaske oder Softmask vorhanden.')
        try:
            w,h = int(image['/Width']),int(image['/Height'])
            x,y = hypot(ctm[0],ctm[1])*unit,hypot(ctm[2],ctm[3])*unit
            det = ctm[0]*ctm[3]-ctm[1]*ctm[2]
            if min(x,y,w,h)<=0 or not isfinite(x+y) or abs(det)<1e-12:
                raise ValueError()
            dpi = (w*72/x,h*72/y)
            if self.profile.get('tac_limit') and family=='DeviceCMYK':
                self.scan_cmyk(image,w,h,name)
            if not all(isfinite(v) for v in dpi): raise ValueError()
            limit = self.profile['mono_ppi' if mono else 'image_ppi']
            a,b,c,d,e,f=ctm
            corners=[[e,f],[a+e,b+f],[a+c+e,b+d+f],[c+e,d+f]]
            item = {'page':self.page,'name':name,'pixels':[w,h],'ppi':[round(v,1) for v in dpi],'minimum_ppi':limit,'monochrome':mono,'family':family,'corners_pdf':corners,'object_id':self.current_id}
            if len(self.images) < MAX_RECORDS: self.images.append(item)
            else: self.truncated=True; self.unknown('image_resolution')
            self.record('image', **{k:v for k,v in item.items() if k not in ('page','object_id')})
            if min(dpi)<limit:
                self.finding('image_resolution','warning','LOW_IMAGE_RESOLUTION',f'Bildauflösung unter {limit} ppi.',**{k:v for k,v in item.items() if k != 'page'})
        except (KeyError,ValueError,TypeError,OverflowError):
            self.unknown('image_resolution')

    def scan(self, stream, resources, ctm, unit, depth=0, active=frozenset(), state=None, path="root"):
        if stream is None: return
        if depth>MAX_DEPTH or id(stream) in active:
            self.unknown('color','fonts','image_resolution','transparency','overprint'); return
        active=active|{id(stream)}
        state = dict(state or {'fill':'DeviceGray','stroke':'DeviceGray','font':None,'textmode':0,'width':1,'OP':False,'op':False})
        stack=[]
        for index, (operands, operator) in enumerate(ContentStream(stream,self.reader).operations):
            self.current_id = f"p{self.page}/{path}/{index}"
            self.operations += 1
            if self.operations>MAX_OPERATIONS:
                raise ValueError('operation budget exceeded')
            if operator in (b'S',b's',b'B',b'B*',b'b',b'b*') and not state.get('stroke_spot'):
                scale = stroke_scale(ctm,unit)
                if scale is None and state['width'] != 0:
                    self.unknown('hairline')
                elif state['width']*(scale or 1) < MIN_STROKE_PT:
                    self.finding('hairline','warning','HAIRLINE','Linie unter 0,25 pt.',width_pt=state['width']*(scale or 1))
            if operator==b'q': stack.append((ctm,dict(state)))
            elif operator==b'Q':
                if not stack: raise ValueError('unbalanced graphics stack')
                ctm,state=stack.pop()
            elif operator==b'w': state['width']=float(operands[0])
            elif operator==b'cm': ctm=compose(ctm,matrix(operands))
            elif operator in (b'g',b'G',b'rg',b'RG',b'k',b'K'):
                channel='fill' if operator.islower() else 'stroke'
                state[channel]={b'g':'DeviceGray',b'rg':'DeviceRGB',b'k':'DeviceCMYK'}[operator.lower()]
                state[channel+'_values']=tuple(float(v) for v in operands);state[channel+'_spot']=None
            elif operator in (b'cs',b'CS'):
                channel='fill' if operator==b'cs' else 'stroke'
                state[channel]=color_family(operands[0],resources);state[channel+'_values']=None;state[channel+'_spot']=spot_definition(operands[0],resources)
            elif operator in (b'sc',b'SC',b'scn',b'SCN'):
                channel='fill' if operator.islower() else 'stroke'
                if state[channel] in ('DeviceCMYK','DeviceGray','DeviceRGB'):state[channel+'_values']=tuple(float(v) for v in operands)
                elif state[channel]=='Pattern':self.unknown('color','fonts','image_resolution','transparency','overprint')
            elif operator in (b'f',b'F',b'f*',b'B',b'B*',b'b',b'b*'):
                families=[state['fill']]
                self.paint(state,'fill')
                if operator in (b'B',b'B*',b'b',b'b*'): self.paint(state,'stroke');families.append(state['stroke'])
                self.record('vector',families=families,operator=operator.decode())
            elif operator in (b'S',b's'): self.paint(state,'stroke');self.record('vector',families=[state['stroke']],operator=operator.decode())
            elif operator==b'Tf': state['font']=(str(operands[0]),resource(resources,'/Font',operands[0]))
            elif operator==b'Tr': state['textmode']=int(operands[0])
            elif operator in (b'Tj',b'TJ',b"'",b'"'):
                font=state['font']; mode=state['textmode']
                base,status=None,'unknown'
                if not font: self.unknown('fonts')
                else:
                    name,obj=font; base=str(obj.get('/BaseFont',name)) if obj else name; status=font_embedding(obj)
                    if len(self.fonts)<MAX_RECORDS: self.fonts[(self.page,base,status)]={'page':self.page,'name':base,'embedding':status}
                    else: self.truncated=True;self.unknown('fonts')
                    if status=='not_embedded': self.finding('fonts','error','FONT_NOT_EMBEDDED','Verwendete Schrift nicht eingebettet.',font=base)
                    elif status!='embedded': self.unknown('fonts')
                if mode in (0,2,4,6): self.paint(state,'fill')
                if mode in (1,2,5,6): self.paint(state,'stroke')
                self.record('text',font=base,embedding=status,text_mode=mode,families=[state[k] for k, modes in [('fill',(0,2,4,6)),('stroke',(1,2,5,6))] if mode in modes])
            elif operator==b'gs':
                gs=resource(resources,'/ExtGState',operands[0])
                if gs is None: self.unknown('transparency','overprint','fonts'); continue
                if '/LW' in gs: state['width']=float(gs['/LW'])
                if '/Font' in gs: self.unknown('fonts')
                if any(float(gs.get(k,1))<1 for k in ('/ca','/CA')) or str(gs.get('/BM','/Normal')) not in ('/Normal','/Compatible') or str(gs.get('/SMask','/None'))!='/None':
                    self.finding('transparency','info','GRAPHICS_TRANSPARENCY','Transparenz, Blendmodus oder Softmask gesetzt.')
                if '/SMask' in gs and str(gs['/SMask'])!='/None': self.unknown('color','fonts','image_resolution')
                if '/OP' in gs: state['OP']=bool(gs['/OP'].value) if hasattr(gs['/OP'],'value') else bool(gs['/OP']); state['op']=state['OP'] if '/op' not in gs else state['op']
                if '/op' in gs: state['op']=bool(gs['/op'].value) if hasattr(gs['/op'],'value') else bool(gs['/op'])
                if state['OP'] or state['op']: self.finding('overprint','info','OVERPRINT_ENABLED','Überdrucken ist in einem Grafikzustand aktiviert.')
            elif operator==b'Do':
                obj=resource(resources,'/XObject',operands[0])
                if obj is None: self.unknown('color','fonts','image_resolution','transparency','overprint'); continue
                subtype=str(obj.get('/Subtype'))
                if subtype=='/Image': self.scan_image(obj,ctm,unit,resources,str(operands[0]))
                elif subtype=='/Form':
                    group=resolve(obj.get('/Group',{}))
                    if str(group.get('/S'))=='/Transparency': self.finding('transparency','info','TRANSPARENCY_GROUP','Transparenzgruppe vorhanden.')
                    form_resources=resolve(obj.get('/Resources',resources)); form_matrix=matrix(obj.get('/Matrix',IDENTITY))
                    self.scan(obj,form_resources,compose(ctm,form_matrix),unit,depth+1,active,state,f"{path}/{index}")
                else: self.unknown('color','fonts','image_resolution','transparency','overprint')
            elif operator==b'INLINE IMAGE':
                keys={'/W':'/Width','/H':'/Height','/BPC':'/BitsPerComponent','/CS':'/ColorSpace','/IM':'/ImageMask'}
                image={keys.get(k,k):v for k,v in operands['settings'].items()}
                cs=image.get('/ColorSpace')
                image['/ColorSpace']={'/RGB':'/DeviceRGB','/G':'/DeviceGray','/CMYK':'/DeviceCMYK'}.get(str(cs),cs)
                self.scan_image(image,ctm,unit,resources,'Inline')
            elif operator==b'sh': self.unknown('color','transparency')
        if stack: raise ValueError('unbalanced graphics stack')


def run_preflight(reader, pages, profile_name, overrides=None, *, source=None):
    profile=get_profile(profile_name, overrides); scanner=Scanner(reader,profile)
    for page, geometry in zip(reader.pages,pages):
        scanner.page=geometry['page'];scanner.current_id=None
        for issue in geometry['issues']:
            scanner.finding('bleed_box' if issue=='BLEEDBOX_MISSING' else 'geometry','warning' if issue=='BLEEDBOX_MISSING' else 'error',issue,'Seitenrahmen oder Zielformat prüfen.')
        if 'boxes' in geometry and geometry['boxes']['BleedBox']['source']=='defined' and geometry['boxes']['TrimBox']['source']=='defined':
            margins=geometry['bleed_box_margins_mm_pdf_left_bottom_right_top']
            if any(float(v)<profile['bleed_mm']-0.01 for v in margins): scanner.finding('bleed_box','warning','BLEED_BOX_TOO_SMALL',f'Box-Abstand unter {profile["bleed_mm"]} mm.',margins_mm=margins)
        else: scanner.unknown('bleed_box')
        try:
            if page.get('/Annots'): scanner.unknown('color','fonts','image_resolution','transparency','overprint')
            unit=float(page.get('/UserUnit',1))
            if not isfinite(unit) or unit<=0: raise ValueError('invalid UserUnit')
            group=resolve(page.get('/Group',{}))
            if str(group.get('/S'))=='/Transparency': scanner.finding('transparency','info','TRANSPARENCY_GROUP','Transparenzgruppe auf Seite vorhanden.')
            scanner.scan(page.get_contents(),resolve(page.get('/Resources',{})),IDENTITY,unit)
        except Exception:
            scanner.current_id=None
            scanner.unknown('color','fonts','image_resolution','transparency','overprint')
            scanner.finding('color','warning','CONTENT_SCAN_INCOMPLETE','Seiteninhalte konnten nicht vollständig analysiert werden.')
    scanner.current_id=None
    gap_pages={}
    for n,rule in scanner.gaps: gap_pages.setdefault(n,[]).append(rule)
    for n in sorted(gap_pages):
        scanner.page=n
        scanner.finding('color','warning','PARTIAL_CONTENT','Teile der Seite konnten nicht geprüft werden.',
                        rules=sorted(gap_pages[n]))
    sample_edges(scanner,pages,source)
    scanner.page=None;scanner.current_id=None
    root=reader.root_object; intents=[]
    for intent in resolve(root.get('/OutputIntents',[])):
        obj=resolve(intent);entry={'identifier':str(obj.get('/OutputConditionIdentifier','')),'subtype':str(obj.get('/S','')),'icc_present':obj.get('/DestOutputProfile') is not None,'icc_status':'not_present'}
        if entry['icc_present']:
            try:
                from color_engine import describe
                info=describe(resolve(obj['/DestOutputProfile']).get_data())
                entry['icc_status']='parsed';entry['icc']={k:info[k] for k in ('sha256','description','icc_version','color_space','device_class')}
            except (OSError,ValueError,TypeError,AttributeError):
                entry['icc_status']='unverified';scanner.finding('output_intent','warning','ICC_OUTPUT_INTENT_UNVERIFIED','ICC-Output-Intent konnte nicht erfolgreich analysiert werden.')
        intents.append(entry)
    if not intents or not any(i['icc_present'] for i in intents): scanner.finding('output_intent','warning','ICC_OUTPUT_INTENT_MISSING','Kein Output Intent mit eingebettetem ICC-Profil gefunden.')
    metadata=reader.metadata or {}; declaration=str(metadata.get('/GTS_PDFXVersion',''))
    scanner.finding('pdfx','info','PDFX_NOT_VERIFIED','PDF/X-Konformität nicht validiert; vorhandene Deklaration ist kein Nachweis.',declaration=declaration)
    not_checked={'pdfx','ink_coverage'}
    if not scanner.sampled: not_checked.add('bleed_artwork')
    checks={}
    for rule in RULES:
        checks[rule]={'coverage':'not_checked' if rule in not_checked else 'partial' if rule in scanner.incomplete or rule in ('bleed_artwork','hairline','color','fonts','image_resolution','transparency','overprint','output_intent','nominal_tac') else 'checked', 'errors':scanner.counts[rule,'error'],'warnings':scanner.counts[rule,'warning']}
    return {'sampled_pages':scanner.sampled,'profile':profile_name,'settings':profile,'checks':checks,'findings':scanner.findings,'colors':dict(scanner.colors),'fonts':list(scanner.fonts.values()),'images':scanner.images,'output_intents':intents,'pdfx_declared':declaration,'production_approved':False,'objects':scanner.objects,'nominal_cmyk_samples':scanner.nominal_cmyk,'spot_definitions':list(scanner.spot_definitions.values()),'report_truncated':scanner.truncated}


def sample_edges(scanner,pages,source):
    """Bound the automatic raster pass. The manual tool can inspect other pages."""
    scanner.sampled = []
    mm = scanner.profile['bleed_mm']
    if not source or not mm:
        return
    candidates = [g['page'] for g in pages if not g['issues'] and
                  g['boxes']['TrimBox']['source']=='defined' and
                  g['boxes']['BleedBox']['source']=='defined' and
                  min(map(float,g['bleed_box_margins_mm_pdf_left_bottom_right_top']))+.01 >= mm]
    if not candidates:
        return
    try:
        from edge_check import check
        rows = check(source,[mm]*4,0,candidates[:32],geometry={'pages':pages,'source_sha256':None})['pages']
    except Exception:
        rows = []
    for row in rows:
        if len(row.get('edges',{})) != 4:
            continue
        scanner.page=row['page']
        scanner.sampled.append(scanner.page)
        for side,edge in row['edges'].items():
            if edge['interrupted']:
                scanner.finding('bleed_artwork','warning','EDGE_INTERRUPTED',
                    f"Motiv endet möglicherweise am Endformat ({side}).",side=side,
                    interrupted=edge['interrupted'],samples=edge['ink_samples'])
    if len(scanner.sampled)<len(candidates):
        scanner.page=None
        scanner.finding('bleed_artwork','warning','EDGE_INCOMPLETE',
            f"Randprüfung nur auf {len(scanner.sampled)} von {len(candidates)} geeigneten Seiten durchgeführt.",
            remaining=[n for n in candidates if n not in scanner.sampled])
