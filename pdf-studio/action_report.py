"""Offline, printable audit view. Treat filenames and PDF content as untrusted text."""
from html import escape

NAMES={'neutral':'Neutralfarben und Schwarz auf K','mono':'Text und Vektor auf K reduzieren',
       'limit':'CMY bei konstantem K reduzieren','stretch':'Randstreifen strecken','mirror':'Rand spiegeln','background':'Hintergrund verlängern',
       'marks':'Schnittmarken entfernen','safety':'Sicherheitsabstand und Randmotiv prüfen','hair':'Haarlinien verstärken','white':'Weiß aussparen','replace':'Farbe ersetzen',
       'opacity':'Deckkraft setzen','black_text':'Vierfarbigen Text mit 100 % K auf reines Schwarz setzen',
       'overprint':'Überdrucken','knockout':'Aussparen'}
LEVELS={'warning':'Warnung','error':'Fehler','info':'Hinweis'}


def value(n):
    return f'{n:.5f}'.rstrip('0').rstrip('.').replace('.',',')


def inks(v):
    return ' / '.join(value(x*100) for x in v)+' %'


def row(*cells):
    return '<tr>'+''.join('<td>'+escape(str(c))+'</td>' for c in cells)+'</tr>'


def table(head,body):
    return ('<table><thead><tr>'+''.join('<th>'+c+'</th>' for c in head)+
            '</tr></thead><tbody>'+''.join(body)+'</tbody></table>')


def changes(step):
    for entry in step['changes']:
        r,c=entry['before'],entry['change']
        if 'new_bleed_pdf' in c:
            if c['mark_strokes']:
                yield row(r['page'],'–','Schnittmarken','8 Linien','entfernt')
            else:
                yield row(r['page'],'–','Beschnitt · L/O/R/U','TrimBox erhalten',
                          ' / '.join(c['requested_mm_display_ltrb'])+' mm angefordert')
            continue
        if 'cmyk' in c:
            old=r['color']+' '+inks(r['values'])
            new='CMYK '+inks(c['cmyk'])
        elif 'width' in c:
            old=value(r['width'])+' pt'
            new=value(c['width']*r['scale'])+' pt'
        elif 'alpha' in c:
            old=value(r['alpha']*100)+' %'
            new=value(c['alpha']*100)+' %'
        else:
            flags=['Aussparen','Überdrucken']
            old,new=flags[r['overprint']],flags[c['overprint']]
        kind=('Text' if r['text'] else 'Vektor')+' · '+('Kontur' if r['side']=='stroke' else 'Fläche')
        yield row(r['page'],r['id'],kind,old,new)


def render(report):
    profile=report['profile']
    parts=['''<!doctype html><html lang="de"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>PrintPilot · Prüfprotokoll</title>
<style>body{font:15px/1.5 system-ui;color:#192838;max-width:980px;margin:4% auto;padding:0 3%;overflow-wrap:anywhere}
h1{font-size:24px}h2{font-size:18px;margin-top:30px;color:#245594;break-after:avoid}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:7px;border-bottom:1px solid #ccd7e4}
th{background:#edf3fb}tr{break-inside:avoid}small{color:#496082}strong{color:#934615}
@media print{body{margin:0;padding:0;font-size:10pt}table{font-size:9pt}}</style>
<body><small>PRINTPILOT PDF STUDIO · PRÜFPROTOKOLL</small>''',
           '<h1>'+escape(report['filename'])+'</h1>',
           '<p>'+escape(profile['name'])+' · '+('Offsetdruck' if profile['process']=='offset' else 'Digitaldruck')+
           ' · '+str(report['count'])+' Änderungen</p>',
           '<p>Teilprüfung ohne automatische Druckfreigabe. Die Ausgabe vor der Produktion kontrollieren.</p>']
    settings=report['after']['settings']
    parts.append('<p>Mindestauflösung '+value(settings['image_ppi'])+' ppi · Beschnitt '+
                 value(settings['bleed_mm'])+' mm · Grenze für nominalen Farbauftrag '+
                 ('offen' if settings['tac_limit'] is None else value(settings['tac_limit'])+' %')+'</p>')
    parts.append(table(['Prüfung','Fehler','Warnungen'],[
        row(label,*(sum(v[k] for v in report[phase]['checks'].values()) for k in ('errors','warnings')))
        for phase,label in [('before','Vorher'),('after','Nachher')]]))
    for step in report['steps']:
        parts.append(f'<h2>{step["step"]}. {NAMES[step["action"]]} · {step["count"]}</h2>')
        meta=step['metadata'] or {}
        removed=meta.get('remove_info_keys',[])+(['XMP'] if meta.get('remove_xmp') else [])
        if removed:
            parts.append('<strong>Entfernte Metadaten · '+escape(', '.join(removed))+'</strong>')
        if step['count']:
            parts.append(table(['Seite','Objekt-ID','Art','Vorher','Nachher'],changes(step)))
        for result in step.get('analysis',[]):
            parts.append('<h3>Seite '+str(result['page'])+'</h3>')
            if 'error' in result:
                parts.append(escape(result['error']))
                continue
            parts.append(table(['Kante','Soll mm','Deklariert mm','Auffällige Stichproben'],
                (row(side,e['requested'],e['declared'],str(e['interrupted'])+' / '+str(e['ink_samples']))
                 for side,e in result['edges'].items())))
            parts.append('<p>'+str(result['warning_count'])+' Abstandsrisiken · maximal 50 aufgeführt</p>')
            parts.append(table(['Objekt','Kante','Abstand mm'],
                (row(w['kind'],w['side'],w['mm']) for w in result['warnings'])))
        for page,reasons in step['skipped'].items():
            parts.append('<p>Ausgelassen auf Seite '+escape(page)+' · '+escape(', '.join(reasons if isinstance(reasons,list) else [
                f'{n} × {reason}' for reason,n in reasons.items()]))+'</p>')
    for key,label in [('after','Befunde nach der Bearbeitung'),('before','Ausgangsbefunde')]:
        pf=report[key]
        parts.append('<h2>'+label+'</h2>')
        if pf['report_truncated']:
            parts.append('<strong>Der Prüfbericht ist gekürzt.</strong>')
        parts.append(table(['Seite','Stufe','Prüfcode','Befund'],
            (row(f.get('page') or '–',LEVELS[f['severity']],f['code'],f['message']) for f in pf['findings'])))
    parts.append('<p>SHA-256 · Quelle<br>'+report['source_sha256']+'</p><p>SHA-256 · Ergebnis<br>'+
                 report['output_sha256']+'</p></body></html>')
    return ''.join(parts)
