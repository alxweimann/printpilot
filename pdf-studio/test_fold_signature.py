import csv,tempfile,unittest
from pathlib import Path
from decimal import Decimal as D
from pypdf import PdfReader,PdfWriter
from pypdf.generic import NameObject as N,RectangleObject as Rect,DecodedStreamObject as Stream
from geometry import mm_to_pt
from correction import digest
from impose import make_plan,apply
from fold_signature import PRESETS,simulate,export_map
from impose_marks import reflect_box

class FoldSignatureTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name);self.src=self.root/'source.pdf'
    def fixture(self,n=32,rotate=False):
        w=PdfWriter()
        for i in range(n):
            a,b=(60,80) if rotate and i%2 else (80,60)
            p=w.add_blank_page(float(mm_to_pt(a+10)),float(mm_to_pt(b+10)));p[N('/TrimBox')]=Rect(tuple(mm_to_pt(v) for v in (5,5,a+5,b+5)));p[N('/BleedBox')]=p.mediabox
            if rotate and i%2:p.rotate(90)
            s=Stream();s.set_data(f'0 0 0 1 k 0 0 {10+i} 30 re f'.encode());p[N('/Contents')]=w._add_object(s)
        w.write(self.src)
    def opts(self,**kw):
        return {'mode':'fold_signature','preset':'8_cross','start_page':1,'end_page':8,'sheet_mm':[390,310],'margins_mm':[5]*4,'bleed_mm':3,'gap_mm':[2,2],'rotation':'0','turn':'left_right','grid':[1,1],'quantity':3,**kw}
    def test_known_four_and_eight(self):
        self.fixture(8)
        p=make_plan(self.src,self.opts(preset='4_parallel',end_page=4))
        for side,expected in zip(p['sides'],([4,1],[2,3])):
            self.assertEqual([s['page'] for s in sorted(side['slots'],key=lambda x:x['column'])],expected)
        p=make_plan(self.src,self.opts())
        for s,expected in zip(p['sides'],([5,8,4,1],[7,6,2,3])):
            self.assertEqual([x['page'] for x in sorted(s['slots'],key=lambda x:(x['row'],x['column']))],expected)
    def test_all_presets_and_apply(self):
        self.fixture(32,True)
        old=digest(self.src)
        for key,(c,r,steps) in PRESETS.items():
            n=2*c*r
            with self.subTest(preset=key):
                order=simulate(c,r,steps);self.assertEqual(len(set(x[:3] for x in order)),n)
                p=make_plan(self.src,self.opts(preset=key,end_page=n,marks={'crop':True,'registration':True}))
                self.assertEqual(p['pages_per_signature'],n);self.assertEqual(p['sheet_count'],3)
                self.assertEqual(sorted(s['page'] for side in p['sides'] for s in side['slots']),list(range(1,n+1)))
                self.assertEqual(len(p['sides'][0]['fold_lines']),c+r-2)
                self.assertGreater(p['sides'][0]['marks']['fold_segments'],0)
                out=self.root/(key+'.pdf');apply(self.src,p,out,self.root/(key+'.json'),True);self.assertEqual(len(PdfReader(out).pages),2)
        self.assertEqual(digest(self.src),old)
    def test_rotated_turn_padding_copies(self):
        self.fixture(10,True)
        p=make_plan(self.src,self.opts(end_page=10,rotation='90',turn='top_bottom',grid=[2,1],back_offset_mm=[1,-1],marks={'crop':True}))
        self.assertEqual(p['blank_pages_added'],6);self.assertEqual(p['signature_count'],2);self.assertEqual(p['sheet_count'],4)
        for a,b in zip(p['sides'][::2],p['sides'][1::2]):
            self.assertEqual(len(a['slots']),8)
            for x,y in zip(a['spreads'],b['spreads']):
                ref=reflect_box(tuple(map(D,x['trim_mm'])),*map(D,a['sheet_mm']),'top_bottom',(D(1),D(-1)))
                self.assertTrue(all(abs(i-j)<D('.00001') for i,j in zip(ref,map(D,y['trim_mm']))))
        apply(self.src,p,self.root/'out.pdf',self.root/'audit.json',True)
        path=self.root/'map.csv';export_map(p,path)
        with path.open(encoding='utf-8-sig') as f:self.assertEqual(len(list(csv.DictReader(f,delimiter=';'))),32)
        with self.assertRaisesRegex(ValueError,'incomplete'):make_plan(self.src,self.opts(end_page=10,padding='reject'))
    def test_reject_invalid_geometry_or_fold(self):
        self.fixture(8)
        with self.assertRaises(ValueError):make_plan(self.src,self.opts(sheet_mm=[100,100]))
        with self.assertRaises(ValueError):make_plan(self.src,self.opts(preset='unknown'))
        with self.assertRaises(ValueError):simulate(2,2,[('x',1,-1,False)])
