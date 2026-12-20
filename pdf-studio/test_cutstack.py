import copy,csv,shutil,subprocess,tempfile,unittest
from pathlib import Path
from decimal import Decimal as D
from pypdf import PdfWriter,PdfReader
from pypdf.generic import NameObject as N,RectangleObject as Rect,DecodedStreamObject as Stream
from PIL import Image,ImageChops
from impose import make_plan,apply
from cutstack import export_map,batches,verify_schedule
from correction import digest
from impose_marks import reflect_box

class CutStackTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name);self.source=self.root/'source.pdf';self.output=self.root/'sheet.pdf';self.audit=self.root/'audit.json'
    def fixture(self,count=10,*,bad=None,blank=None):
        w=PdfWriter()
        for i in range(1,count+1):
            p=w.add_blank_page(80,60);p[N('/TrimBox')]=Rect((0,0,79 if i==bad else 80,60))
            if i==blank:continue
            s=Stream();s.set_data(f'{i%3/2} {i%5/4} {i%7/6} rg 0 0 80 60 re f 0 0 0 rg {i%10} 1 5 5 re f'.encode());p[N('/Contents')]=w._add_object(s)
        w.write(self.source)
    def opts(self,**kw):
        return {'mode':'cut_stack','start_page':1,'end_page':10,'record_sides':1,'stack_height':100,'slot_order':'row','sheet_order':'ascending','sheet_mm':[100,100],'margins_mm':[5,5,5,5],'bleed_mm':0,'gap_mm':[2,2],'rotation':'0','grid':[2,2],**kw}
    def execute(self,p):
        old=digest(self.source);r=apply(self.source,p,self.output,self.audit,True);self.assertEqual(digest(self.source),old);self.assertEqual(r['output_sha256'],digest(self.output));return r
    def test_exact_schedule_and_blanks(self):
        self.fixture();p=make_plan(self.source,self.opts())
        self.assertEqual(p['count'],4);self.assertEqual(p['sheet_count'],3);self.assertEqual(p['blank_slots'],2)
        self.assertEqual([x['records'] for x in p['batches'][0]['sheets']],[[1,4,7,10],[2,5,8,None],[3,6,9,None]])
        self.assertTrue(p['sequence_verified']);self.execute(p)
        with self.output.open('rb') as f:
            r=PdfReader(f);self.assertEqual(len(r.pages),3);self.assertEqual(set(r.pages[0]['/Resources']['/XObject']),{'/PPSource1','/PPSource4','/PPSource7','/PPSource10'})
    def test_multi_batch_reverse_and_column_sequence(self):
        self.fixture(17);p=make_plan(self.source,self.opts(end_page=17,stack_height=2,slot_order='column',sheet_order='descending'))
        self.assertEqual([g['sheet_count'] for g in p['batches']],[2,2,1])
        self.assertEqual(p['batches'][0]['sheets'][0]['records'],[2,4,6,8])
        self.assertEqual(p['batches'][0]['sheets'][1]['records'],[1,3,5,7])
        self.assertEqual(p['batches'][2]['sheets'][0]['records'],[17,None,None,None])
        x=[D(q['trim_mm'][0]) for q in p['placements']];self.assertEqual(x[0],x[1]);self.assertLess(x[0],x[2])
        self.execute(p)
    def test_duplex_stacks_pair_and_mark_output(self):
        self.fixture(14,blank=4)
        p=make_plan(self.source,self.opts(end_page=14,record_sides=2,turn='top_bottom',back_offset_mm=[1,-1],marks={'crop':True,'registration':True},sheet_mm=[140,140]))
        self.assertEqual(p['record_count'],7);self.assertEqual(p['output_page_count'],4);self.assertEqual(p['blank_slots'],1)
        for f,b in zip(p['sides'][::2],p['sides'][1::2]):
            self.assertEqual(f['sheet'],b['sheet'])
            for a,q in zip(f['slots'],b['slots']):
                self.assertEqual(a['record'],q['record'])
                if a['record'] is not None:self.assertEqual(a['page']+1,q['page'])
                target=reflect_box(tuple(map(D,a['trim_mm'])),D(140),D(140),'top_bottom',(D(1),D(-1)))
                self.assertTrue(all(abs(x-y)<D('.00001') for x,y in zip(target,map(D,q['trim_mm']))))
        self.execute(p);r=PdfReader(self.output)
        self.assertEqual(len(r.pages),4);forms=[q['/Resources']['/XObject']['/PPSource4'].get_data() for q in r.pages if '/PPSource4' in q['/Resources']['/XObject']];self.assertEqual(forms,[b''])
        path=self.root/'map.csv';export_map(p,path)
        with path.open(encoding='utf-8-sig',newline='') as f:rows=list(csv.DictReader(f,delimiter=';'))
        self.assertEqual(len(rows),8);self.assertEqual(sum(r['record']=='' for r in rows),1);self.assertEqual(rows[0]['front_source_page'],'1');self.assertEqual(rows[0]['back_source_page'],'2')
    def test_range_start_and_mixed_format_fail_closed(self):
        self.fixture(12,bad=11)
        p=make_plan(self.source,self.opts(start_page=3,end_page=10,record_sides=2,turn='left_right'))
        self.assertEqual(sorted(q['page'] for side in p['sides'] for q in side['placements']),list(range(3,11)))
        with self.assertRaisesRegex(ValueError,'page 11'):make_plan(self.source,self.opts(end_page=12))
        with self.assertRaisesRegex(ValueError,'complete'):make_plan(self.source,self.opts(end_page=11,record_sides=2,turn='left_right'))
    def test_auto_uniform_and_tamper(self):
        self.fixture();o=self.opts(rotation='auto');o.pop('grid');p=make_plan(self.source,o)
        self.assertEqual(len({q['rotation'] for q in p['placements']}),1)
        modified=copy.deepcopy(p);modified['sides'][0]['placements'][0]['page']=2
        with self.assertRaisesRegex(ValueError,'mismatch'):self.execute(modified)
        self.assertFalse(self.output.exists())
    def test_blank_template_allowed_but_not_implicit_geometry(self):
        self.fixture(4,blank=1);p=make_plan(self.source,self.opts(end_page=4));self.execute(p)
        with self.output.open('rb') as f:self.assertEqual(PdfReader(f).pages[0]['/Resources']['/XObject']['/PPSource1'].get_data(),b'')
    def test_schedule_property(self):
        for records in range(1,35):
            for slots in range(1,9):
                for height in (1,2,5):
                    for direction in ('ascending','descending'):
                        groups=list(batches(records,slots,height,direction));verify_schedule(groups,records,slots)
    @unittest.skipUnless(shutil.which('pdftoppm'),'Poppler missing')
    def test_raster_variable_artwork_correct_slot(self):
        self.fixture(4)
        mm=lambda p:str(D(p)*D('25.4')/D(72))
        p=make_plan(self.source,self.opts(end_page=4,sheet_mm=[mm(160),mm(120)],margins_mm=[0,0,0,0],gap_mm=[0,0]))
        self.execute(p)
        subprocess.run(['pdftoppm','-r','72','-singlefile','-png',str(self.output),str(self.root/'sheet')],check=True,capture_output=True,timeout=10)
        with Image.open(self.root/'sheet.png') as sheet:
            for i,(x,y) in enumerate(((0,0),(80,0),(0,60),(80,60)),1):
                subprocess.run(['pdftoppm','-r','72','-f',str(i),'-l',str(i),'-singlefile','-png',str(self.source),str(self.root/'source')],check=True,capture_output=True,timeout=10)
                with Image.open(self.root/'source.png') as orig:self.assertIsNone(ImageChops.difference(orig,sheet.crop((x,y,x+80,y+60))).getbbox())

if __name__=='__main__':unittest.main()
