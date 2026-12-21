"""Simulate one file in a private directory. Only approved runs can be exported."""
import hashlib
import json
import sys
from pathlib import Path
from action_rules import validate
from inspection import inspect_pdf, MAX_BYTES
from object_edit import plan, apply, digest


def check(path, profile):
    pf=inspect_pdf(path,profile=profile['process'],profile_settings=profile['settings'])['preflight']
    return {k:pf[k] for k in ('settings','checks','findings','report_truncated')}


def execute(source,profile,policy,folder):
    validate(profile)
    if policy not in ('preserve','working_copy'):
        raise ValueError('Metadatenoption ungültig')
    report=dict(profile=profile,policy=policy,source_sha256=digest(source),
                before=check(source,profile),steps=[],production_approved=False)
    current=source
    total=0
    for i,step in enumerate(profile['steps'],1):
        try:
            draft=plan(current,{'rule':step},policy)
            edits=draft['actions']
            total+=len(edits)
            if total>30000:
                raise ValueError('Zu viele Änderungen')
            index={r['id']:r for r in draft['objects']}
            entry=dict(step=i,action=step['action'],count=len(edits),skipped=draft['skipped'],
                       source_sha256=draft['source_sha256'],metadata=draft.get('metadata_changes'),
                       changes=[dict(before=index[e['id']],change=e) for e in edits])
            if edits:
                out=folder/f'step-{i}.pdf'
                audit=folder/'temp.json'
                apply(current,draft,out,audit)
                audit.unlink()
                if out.stat().st_size>MAX_BYTES:
                    raise ValueError('Zwischenstand größer als 100 MiB')
                if current!=source:
                    current.unlink()
                current=out
            entry['output_sha256']=digest(current)
            report['steps'].append(entry)
        except Exception as exc:
            raise ValueError(f'Schritt {i} ({step["action"]}) · {exc}') from exc
    report.update(after=check(current,profile),output_sha256=digest(current),count=total)
    return current,report


def token(report):
    data=json.dumps(report,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    return hashlib.sha256(data).hexdigest()


def summary(report):
    def counts(pf):
        return {key:sum(c[key] for c in pf['checks'].values()) for key in ('errors','warnings')}
    result=dict(token=token(report),count=report['count'],before=counts(report['before']),
                after=counts(report['after']),truncated=report['after']['report_truncated'],steps=[])
    for step in report['steps']:
        meta=step['metadata'] or {}
        result['steps'].append(dict(count=step['count'],skipped=step['skipped'],
                                    pages=sorted({c['before']['page'] for c in step['changes']}),
                                    remove_xmp=meta.get('remove_xmp',False),
                                    remove_info_keys=meta.get('remove_info_keys',[])))
    return result


def main():
    folder=Path(sys.argv[1])
    req=json.loads((folder/'request.json').read_text())
    output,report=execute(folder/'source.pdf',req['profile'],req['policy'],folder)
    report['filename']=req['name']
    data=summary(report)
    if req['stage']=='apply':
        if req.get('approve') is not True or data['token']!=req.get('token'):
            raise ValueError('Datei oder Aktionsliste stimmt nicht mit der Freigabe überein')
        from action_report import render
        (folder/'report.html').write_text(render(report),encoding='utf-8')
        (folder/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
        if data['count']:
            output.rename(folder/'corrected.pdf')
    print(json.dumps(data))


if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        sys.exit(str(exc)[:350] or 'Datei konnte nicht verarbeitet werden')
