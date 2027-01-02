"""Validated, declarative filters for one print correction step."""
from profiles import get_profile


def number(v, lo, hi):
    return type(v) in (float,int) and lo<=v<=hi


EDGE_ACTIONS={'mirror','stretch','background','marks','safety'}


def validate_step(step):
    if not isinstance(step,dict) or set(step)-{'action','target','kind','color','values','spot','side',
                                               'pages','first','last','count','size'}:
        raise ValueError('Unbekannte Aktionseinstellung')
    action=step.get('action')
    if action not in (*EDGE_ACTIONS,'neutral','mono','limit','white','hair','replace','opacity','overprint','knockout','black_text'):
        raise ValueError('Unbekannte Aktion')
    if (step.get('kind','all') not in ('all','text','vector') or
        step.get('side','all') not in ('all','fill','stroke') or
        step.get('pages','all') not in ('all','odd','even','first','last')):
        raise ValueError('Objekt- oder Seitenfilter ungültig')
    for k in ('first','last','count'):
        if k in step and (type(step[k])!=int or step[k]<1):
            raise ValueError('Ungültige Seitenzahl')
    if step.get('last',float('inf'))<step.get('first',1):
        raise ValueError('Seitenbereich ist vertauscht')
    color=step.get('color','all')
    channels={'cmyk':4,'gray':1,'rgb':3,'spot':1}
    if color not in ('all',*channels):
        raise ValueError('Ungültiger Farbfilter')
    if 'spot' in step and (color!='spot' or not isinstance(step['spot'],str) or not step['spot'].strip()):
        raise ValueError('Sonderfarbname fehlt')
    for key,n,limit in [('values',channels.get(color),100),('size',2,100000)]:
        if key in step and (not isinstance(step[key],list) or len(step[key])!=n or
                            not all(number(v,0 if key=='values' else .01,limit) for v in step[key])):
            raise ValueError('Farbwerte oder Format prüfen')
    target=step.get('target')
    if action in EDGE_ACTIONS:
        if set(step)&{'kind','side','color','spot','values'}:
            raise ValueError('Beschnittaktionen verwenden nur Seitenfilter')
        if action=='marks':
            if 'target' in step:raise ValueError('Schnittmarken benötigen keinen Zielwert')
        elif action=='safety':
            if not number(target,.01,30):raise ValueError('Sicherheitsabstand 0,01 bis 30 mm')
        elif not isinstance(target,list) or len(target)!=4 or not all(number(v,0,30) for v in target):
            raise ValueError('Vier Beschnittwerte 0 bis 30 mm erforderlich')
    elif action=='limit':
        if not number(target,100,400):raise ValueError('Grenze zwischen 100 und 400 %')
    elif action=='replace':
        if not isinstance(target,list) or len(target)!=4 or not all(number(v,0,100) for v in target):
            raise ValueError('Vier CMYK-Zielwerte von 0 bis 100 eingeben')
    elif action=='opacity':
        if not number(target,0,100):
            raise ValueError('Deckkraft von 0 bis 100 eingeben')
    elif action=='hair':
        if not number(target,.01,10):
            raise ValueError('Mindestbreite von 0,01 bis 10 pt eingeben')
    elif 'target' in step:
        raise ValueError('Unerwarteter Zielwert')


def validate(profile):
    if not isinstance(profile,dict) or set(profile)!={'name','process','settings','steps'}:
        raise ValueError('Ungültige Aktionsliste')
    if not isinstance(profile['name'],str) or not 1<=len(profile['name'].strip())<=100:
        raise ValueError('Profilnamen eingeben')
    settings=profile['settings']
    if (not isinstance(settings,dict) or not {'image_ppi','bleed_mm'}<=set(settings) or
        set(settings)-{'image_ppi','bleed_mm','tac_limit'}):
        raise ValueError('Bildauflösung und Beschnitt im Profil prüfen')
    get_profile(profile['process'],settings)
    if not isinstance(profile['steps'],list) or not 1<=len(profile['steps'])<=20:
        raise ValueError('1 bis 20 Aktionen erforderlich')
    for step in profile['steps']:
        validate_step(step)


def matches_page(n,step,pages):
    if step.get('count',len(pages))!=len(pages) or not step.get('first',1)<=n<=step.get('last',len(pages)):
        return False
    if not dict(all=True,odd=n%2==1,even=n%2==0,first=n==1,last=n==len(pages))[step.get('pages','all')]:
        return False
    if 'size' in step:
        if 'boxes' not in pages[n-1]:return False
        trim=pages[n-1]['boxes']['TrimBox']
        if trim['source']!='defined' or any(abs(float(a)-b)>.1 for a,b in zip(trim['size_mm'],step['size'])):
            return False
    return True


def matches(r,step,pages):
    if not matches_page(r['page'],step,pages):
        return False
    if step.get('kind','all') not in ('all','text' if r['text'] else 'vector'):
        return False
    if step.get('side','all') not in ('all',r['side']):
        return False
    if step.get('color','all') not in ('all',r['color'].split(':')[0]):
        return False
    if 'spot' in step and 'spot:'+step['spot']!=r['color']:
        return False
    return 'values' not in step or all(abs(a*100-b)<.00001 for a,b in zip(r['values'],step['values']))


def correction(r,step):
    from mark_rules import white_overprint
    action=step['action']
    color,v=r['color'],r['values']
    if action in ('neutral','mono','limit'):
        from press_color import correction as press_correction
        return {} if r['default_spaces'] else press_correction(r,action,step.get('target'))
    if action=='hair' and not color.startswith('spot:') and r['width'] is not None and r['width']+1e-7<step['target']:
        return {'width':step['target']/r['scale']}
    if action=='white' and white_overprint(color,v,r['overprint']):
        return {'overprint':False}
    if action in ('overprint','knockout') and r['overprint']!=(action=='overprint'):
        return {'overprint':action=='overprint'}
    if action=='opacity' and r['alpha']!=step['target']/100:
        return {'alpha':step['target']/100}
    if action=='black_text' and r['text'] and color=='cmyk' and v[3]==1 and any(v[:3]):
        return {'cmyk':[0,0,0,1]}
    if action=='replace':
        tint=v[0] if color.startswith('spot:') else 1
        new=[x*tint/100 for x in step['target']]
        if color!='cmyk' or v!=new:
            return {'cmyk':new}
    return {}
