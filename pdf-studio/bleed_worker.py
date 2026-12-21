from local_render import renderer
"""Local subprocess adapter for bleed plans, temporary previews and ZIP outputs."""
import argparse,hashlib,json,shutil,subprocess,zipfile
from pathlib import Path
from PIL import Image
from bleed import make_plan,apply


def token(plan):return hashlib.sha256(json.dumps(plan,sort_keys=True,separators=(',',':'),ensure_ascii=True).encode()).hexdigest()


def render_comparison(original,corrected,action,directory):
    exe=renderer()
    if not exe:raise ValueError('Poppler not installed')
    box=list(map(float,action['new_media_pdf']));span=max(box[2]-box[0],box[3]-box[1])*max(1,float(action['user_unit']));dpi=min(150,1150*72/span)
    if dpi<0.001:raise ValueError('page too large for preview')
    page=str(action['page'])
    for path,stem in ((original,'before'),(corrected,'after')):
        result=subprocess.run([*exe,'-r',str(dpi),'-f',page,'-l',page,'-singlefile','-png','-hide-annotations',str(path),str(directory/stem)],capture_output=True,timeout=25)
        if result.returncode:raise ValueError('preview render failed')
    with Image.open(directory/'before.png') as a,Image.open(directory/'after.png') as b:
        a.load();b.load()
        if max(*a.size,*b.size)>1600:raise ValueError('preview dimensions exceeded')
        width=max(a.width,b.width);height=max(a.height,b.height);out=Image.new('RGB',(width*2+30,height+20),'#30343b');out.paste(a,(10+(width-a.width)//2,10+(height-a.height)//2));out.paste(b,(20+width+(width-b.width)//2,10+(height-b.height)//2));out.save(directory/'bleed-preview.png')


def main():
    p=argparse.ArgumentParser();p.add_argument('input');p.add_argument('request');p.add_argument('directory');args=p.parse_args()
    try:
        req=json.loads(Path(args.request).read_text());required={'mode','source','stage','margins'};optional={'safety','pages','per_page','metadata_policy','token','approve','preview_page'}
        if not isinstance(req,dict) or not required<=set(req) or set(req)-required-optional:raise ValueError('invalid bleed request')
        if req['stage'] not in ('plan','preview','apply'):raise ValueError('invalid stage')
        if req['mode']=='inspect_edges' and req['stage']=='plan':
            from edge_check import check
            result=check(Path(args.input),req['margins'],req.get('safety',3),req.get('pages'),req.get('per_page'))
            if result['source_sha256']!=req['source']:raise ValueError('source revision differs')
            print(json.dumps(result))
            return
        plan=make_plan(args.input,req['mode'],req['margins'],req.get('pages'),req.get('per_page'),req.get('metadata_policy','preserve'))
        if plan['source_sha256']!=req['source']:raise ValueError('source revision differs')
        check=token(plan)
        if req['stage']=='plan':print(json.dumps({'plan':plan,'token':check}));return
        if req.get('token')!=check or (req['stage']=='apply' and req.get('approve') is not True):raise ValueError('approval or token missing/invalid')
        directory=Path(args.directory);output=directory/'corrected.pdf';audit=directory/'bleed-report.json'
        # Preview explicitly requests a private temporary derivative, not a released output.
        apply(args.input,plan,output,audit,True)
        if req['stage']=='preview':
            action=next((a for a in plan['actions'] if a['page']==req.get('preview_page')),plan['actions'][0]);render_comparison(Path(args.input),output,action,directory)
        else:
            with zipfile.ZipFile(directory/'bleed.zip','w',compression=zipfile.ZIP_DEFLATED) as z:z.write(output,'corrected.pdf');z.write(audit,'bleed-report.json')
        print(json.dumps({'created':True}))
    except (OSError,ValueError,TypeError,KeyError,AttributeError,ArithmeticError,subprocess.TimeoutExpired) as exc:p.exit(2,f'Bleed operation stopped: {exc}\n')

if __name__=='__main__':main()
