import copy,csv,tempfile,unittest,shutil,subprocess
from pathlib import Path
from decimal import Decimal as D
from pypdf import PdfWriter,PdfReader
from pypdf.generic import NameObject as N,RectangleObject as Rect,DecodedStreamObject as Stream
from PIL import Image
from geometry import mm_to_pt
from correction import digest
from impose import make_plan,apply
from gang import export_map,verify_quantities
from impose_marks import reflect_box

class GangTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name);self.src=self.root/'source.pdf';self.out=self.root/'output.pdf';self.audit=self.root/'audit.json'
    def fixture(self,sizes=((85,55),(105,148),(85,55),(105,148))):
        w=PdfWriter()
        for i,(a,b) in enumerate(sizes):
            p=w.add_blank_page(float(mm_to_pt(a+6)),float(mm_to_pt(b+6)));p[N('/TrimBox')]=Rect(tuple(mm_to_pt(v) for v in (3,3,a+3,b+3)));p[N('/BleedBox')]=p.mediabox
            s=Stream();s.set_data(f'{int(i%3==0)} {int(i%3==1)} {int(i%3==2)} rg 0 0 1000 1000 re f'.encode());p[N('/Contents')]=w._add_object(s)
        w.write(self.src)
    def opts(self,**kw):
        return {'mode':'gang','jobs':[{'name':'Karten','page':1,'quantity':120},{'name':'Flyer','page':2,'quantity':87}],'sheet_mm':[450,320],'margins_mm':[5,5,5,10],'bleed_mm':3,'gap_mm':[2,2],'rotation':'auto',**kw}
    def execute(self,p):
        old=digest(self.src);r=apply(self.src,p,self.out,self.audit,True);self.assertEqual(digest(self.src),old);self.assertEqual(r['output_sha256'],digest(self.out));return r
    def test_exact_mixed_quantities_and_repeat(self):
        self.fixture();p=make_plan(self.src,self.opts());verify_quantities(p['forms'],[120,87]);self.assertTrue(p['quantity_verified']);self.assertEqual((p['sheet_count'],p['baseline_sheet_count'],p['sheet_saving']),(21,24,3))
        self.assertTrue(any(sum(n>0 for n in f['copies_per_job'])==2 for f in p['forms']));self.assertTrue(any(f['print_count']>1 for f in p['forms']))
        self.execute(p);r=PdfReader(self.out);self.assertEqual(len(r.pages),p['form_count'])
        for side,page in zip(p['sides'],r.pages):self.assertEqual(set(page['/Resources']['/XObject']),{'/PPSource'+str(x['page']) for x in side['sources']})
    def test_duplex_and_job_grain(self):
        self.fixture();jobs=[{'name':'A','page':1,'back_page':3,'quantity':11,'grain':'height'},{'name':'B','page':2,'back_page':4,'quantity':9,'rotation':'0'}]
        p=make_plan(self.src,self.opts(jobs=jobs,duplex=True,turn='top_bottom',back_offset_mm=[1,0],sheet_grain='width',marks={'crop':True,'registration':True}))
        self.assertEqual(p['output_page_count'],2*p['form_count'])
        for f,b in zip(p['sides'][::2],p['sides'][1::2]):
            for x,y in zip(f['placements'],b['placements']):
                if x['job']==1:self.assertEqual(x['rotation'],90)
                self.assertEqual(x['page']+2,y['page']);self.assertEqual(y['rotation'],(180-x['rotation'])%360)
                target=reflect_box(tuple(map(D,x['trim_mm'])),D(450),D(320),'top_bottom',(D(1),D(0)))
                self.assertTrue(all(abs(a-b)<D('.00001') for a,b in zip(target,map(D,y['trim_mm']))))
        self.execute(p)
    def test_invalid_jobs_and_unfittable(self):
        self.fixture()
        for jobs in ([{'page':1,'quantity':1},{'page':1,'quantity':1}], [{'page':1,'quantity':0}], [{'page':1,'quantity':2,'bleed_mm':10}], [{'page':2,'quantity':3,'grain':'width'}]):
            with self.assertRaises(ValueError):make_plan(self.src,self.opts(jobs=jobs))
        with self.assertRaisesRegex(ValueError,'fits'):make_plan(self.src,self.opts(sheet_mm=[50,50]))
    def test_determinism_tamper_and_high_quantity(self):
        self.fixture();o=self.opts(jobs=[{'page':1,'quantity':120000},{'page':2,'quantity':80001}])
        p=make_plan(self.src,o);self.assertEqual(p,make_plan(self.src,o));self.assertLess(p['form_count'],20);verify_quantities(p['forms'],[120000,80001])
        q=copy.deepcopy(p);q['forms'][0]['print_count']+=1
        with self.assertRaisesRegex(ValueError,'mismatch'):self.execute(q)
        self.assertFalse(self.out.exists());self.execute(p)
    def test_csv_formula_safe(self):
        self.fixture();p=make_plan(self.src,self.opts(jobs=[{'page':1,'quantity':5,'name':'=CMD()'},{'page':2,'quantity':4,'name':'B'}]))
        file=self.root/'map.csv';export_map(p,file)
        with file.open(encoding='utf-8-sig',newline='') as f:rows=list(csv.DictReader(f,delimiter=';'))
        self.assertTrue(any(r['job']=="'=CMD()" for r in rows));self.assertEqual(sum(int(r['produced_quantity']) for r in rows),9)
    @unittest.skipUnless(shutil.which('pdftoppm'),'Poppler missing')
    def test_raster_distinct_forms(self):
        self.fixture();p=make_plan(self.src,self.opts(jobs=[{'page':1,'quantity':1},{'page':2,'quantity':1}]))
        self.execute(p)
        subprocess.run(['pdftoppm','-r','72','-singlefile','-png',str(self.out),str(self.root/'render')],check=True,capture_output=True,timeout=10)
        with Image.open(self.root/'render.png') as img:
            for q in p['sides'][0]['placements']:
                l,b,r,t=map(D,q['trim_mm']);x=round(float(mm_to_pt((l+r)/2)));y=round(float(mm_to_pt(D(320)-(b+t)/2)))
                color=img.getpixel((x,y));self.assertEqual(color,(255,0,0) if q['job']==1 else (0,255,0))

if __name__=='__main__':unittest.main()
