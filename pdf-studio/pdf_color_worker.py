"""Local subprocess adapter for profile-bound PDF color plans and downloads."""
import object_edit,subprocess
import argparse,json,hashlib,zipfile
from pathlib import Path
from color_engine import ProfileStore
from pdf_color import make_plan,apply


def token(plan):return hashlib.sha256(json.dumps(plan,sort_keys=True,separators=(',',':'),ensure_ascii=True).encode()).hexdigest()


def main():
    p=argparse.ArgumentParser();p.add_argument('root');p.add_argument('input');p.add_argument('request');p.add_argument('directory');args=p.parse_args()
    try:
        req=json.loads(Path(args.request).read_text());required={'mode','source','stage'};optional={'src_icc','dst_icc','intent','bpc','preserve_black','token','approve','metadata_policy'}
        if not isinstance(req,dict) or not required<=set(req) or req['stage'] not in ('plan','apply'):
            raise ValueError('invalid color request')
        if req['mode']=='plates' and req['stage']=='plan':
            if set(req)!=required|{'page','channel','limit'} or object_edit.digest(args.input)!=req['source']:
                raise ValueError('Invalid separation request')
            print(json.dumps(object_edit.plates(args.input,req['page'],req['channel'],req['limit'])))
            return
        if req['mode']=='objects':
            if set(req)-required-{'options','metadata_policy','approve','token'}:
                raise ValueError('Invalid object request')
            plan=object_edit.plan(Path(args.input),req['options'],req.get('metadata_policy','preserve'))
        else:
            if set(req)-required-optional:raise ValueError('invalid color request')
            store=ProfileStore(args.root);src=store.get(req['src_icc']) if req.get('src_icc') else None;dst=store.get(req['dst_icc']) if req.get('dst_icc') else None
            plan=make_plan(args.input,req['mode'],src,dst,intent=req.get('intent','relative'),bpc=req.get('bpc',True),preserve_black=req.get('preserve_black',True),metadata_policy=req.get('metadata_policy','preserve'))
        if plan['source_sha256']!=req['source']:raise ValueError('source revision differs')
        check=token(plan)
        if req['stage']=='plan':print(json.dumps({'plan':plan,'token':check}));return
        if req.get('approve') is not True or req.get('token')!=check:raise ValueError('approval or plan token missing/invalid')
        directory=Path(args.directory);output=directory/'corrected.pdf';audit=directory/'color-report.json'
        if req["mode"]=="objects":object_edit.apply(Path(args.input),plan,output,audit)
        else:apply(args.input,plan,output,audit,src,dst,approved=True)
        with zipfile.ZipFile(directory/'color.zip','w',compression=zipfile.ZIP_DEFLATED) as z:z.write(output,'corrected.pdf');z.write(audit,'color-report.json')
        print(json.dumps({'created':True}))
    except (subprocess.SubprocessError,IndexError,OSError,ValueError,TypeError,KeyError,AttributeError) as error:p.exit(2,f'Color correction stopped: {error}\n')

if __name__=='__main__':main()
