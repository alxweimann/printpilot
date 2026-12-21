from local_render import renderer
"""Private temporary worker for plan, actual sheet preview, and approved export."""
import argparse,json,shutil,subprocess,zipfile
from pathlib import Path
from impose import make_plan,apply
from bleed_worker import token

def main():
    parser=argparse.ArgumentParser();parser.add_argument('input');parser.add_argument('request');parser.add_argument('directory');args=parser.parse_args()
    try:
        req=json.loads(Path(args.request).read_text());required={'source','stage','options'}
        if not isinstance(req,dict) or not required<=req.keys() or req.keys()-required-{'token','approve','preview_side'}:raise ValueError('invalid imposition request')
        stage=req['stage']
        if stage not in ('plan','preview','apply'):raise ValueError('invalid stage')
        plan=make_plan(args.input,req['options'])
        if req['source']!=plan['source_sha256']:raise ValueError('source revision differs')
        check=token(plan)
        if stage=='plan':print(json.dumps({'plan':plan,'token':check}));return
        if req.get('token')!=check or (stage=='apply' and req.get('approve') is not True):raise ValueError('approval or token missing/invalid')
        root=Path(args.directory);output=root/'imposed.pdf';audit=root/'impose-report.json';apply(args.input,plan,output,audit,True)
        if stage=='preview':
            side=req.get('preview_side',1)
            if type(side) is not int or not 1<=side<=len(plan['sides']):raise ValueError('invalid preview side')
            exe=renderer()
            if not exe:raise ValueError('Poppler not installed')
            r=subprocess.run([*exe,'-f',str(side),'-l',str(side),'-singlefile','-scale-to','1600','-png',str(output),str(root/'impose-preview')],capture_output=True,timeout=25)
            if r.returncode or not (root/'impose-preview.png').is_file():raise ValueError('sheet preview failed')
        else:
            with zipfile.ZipFile(root/'impose.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
                z.write(output,'imposed.pdf');z.write(audit,'impose-report.json')
                if plan['kind']=='cut_stack':
                    from cutstack import export_map
                    table=root/'cut-stack-map.csv';export_map(plan,table);z.write(table,table.name)
                elif plan['kind']=='gang':
                    from gang import export_map
                    table=root/'gang-runlist.csv';export_map(plan,table);z.write(table,table.name)
                elif plan['kind']=='fold_signature':
                    from fold_signature import export_map
                    table=root/'fold-signature-runlist.csv';export_map(plan,table);z.write(table,table.name)
                elif plan['kind']=='manual':
                    from manual_impose import export_map
                    table=root/'manual-runlist.csv';export_map(plan,table);z.write(table,table.name)
                elif plan['kind']=='binding':
                    from binding import export_map,export_components
                    table=root/'binding-runlist.csv';export_map(plan,table);z.write(table,table.name)
                    for component in export_components(output,plan,root):z.write(component,component.name)
                elif plan['kind']=='booklet':
                    from booklet import export_map,export_components
                    table=root/'booklet-runlist.csv';export_map(plan,table);z.write(table,table.name)
                    for component in export_components(output,plan,root):z.write(component,component.name)
        print(json.dumps({'created':True}))
    except (OSError,ValueError,TypeError,KeyError,AttributeError,ArithmeticError,subprocess.TimeoutExpired) as e:parser.exit(2,f'Imposition stopped: {e}\n')

if __name__=='__main__':main()
