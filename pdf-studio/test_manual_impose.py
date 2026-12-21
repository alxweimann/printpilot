import copy,csv,tempfile,unittest
from pathlib import Path
from decimal import Decimal as D
from pypdf import PdfReader,PdfWriter
from pypdf.generic import NameObject as N,RectangleObject as Rect,DecodedStreamObject as Stream
from geometry import mm_to_pt
from correction import digest
from impose import make_plan,apply
from manual_impose import export_map
from impose_marks import reflect_box

class ManualTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name);self.src=self.root/'source.pdf';w=PdfWriter()
        for i,(a,b) in enumerate([(80,60),(80,60),(60,80),(50,40),(50,40)]):
            p=w.add_blank_page(float(mm_to_pt(a+10)),float(mm_to_pt(b+10)));p[N('/TrimBox')]=Rect(tuple(mm_to_pt(v) for v in (5,5,a+5,b+5)));p[N('/BleedBox')]=p.mediabox
            s=Stream();s.set_data(f'0 0 0 1 k 0 0 {10+i} 30 re f'.encode());p[N('/Contents')]=w._add_object(s)
        w.write(self.src)
    def opts(self,**kw):
        return {'mode':'manual','sheet_mm':[250,200],'margins_mm':[5]*4,'bleed_mm':3,'gap_mm':[2,2],'duplex':True,'turn':'left_right','slots':[{'page':1,'back_page':2,'xy_mm':[20,20],'rotation':0},{'page':1,'back_page':3,'xy_mm':[120,20],'rotation':90,'back_rotation':90},{'page':None,'back_page':4,'xy_mm':[20,110],'rotation':180}],'print_count':10,**kw}
    def test_registered_mixed_rotations_blank_and_export(self):
        for turn in ('left_right','top_bottom'):
            p=make_plan(self.src,self.opts(turn=turn,back_offset_mm=[1,-1]))
            self.assertEqual(p['count'],3);self.assertEqual(len(p['sides'][0]['placements']),2)
            for a,b in zip(p['sides'][0]['slots'],p['sides'][1]['slots']):
                ref=reflect_box(tuple(map(D,a['trim_mm'])),D(250),D(200),turn,(D(1),D(-1)))
                self.assertTrue(all(abs(x-y)<D('.00001') for x,y in zip(map(D,b['trim_mm']),ref)))
            out=self.root/(turn+'.pdf');apply(self.src,p,out,self.root/(turn+'.json'),True);self.assertEqual(len(PdfReader(out).pages),2)
        path=self.root/'map.csv';export_map(p,path)
        with path.open(encoding='utf-8-sig') as f:self.assertEqual(len(list(csv.DictReader(f,delimiter=';'))),6)
    def test_guides_preview_and_print(self):
        o=self.opts(guides=[{'kind':'fold','line_mm':[50,10,50,100],'print':False},{'kind':'fold','line_mm':[10,10,10,15],'print':True}])
        p=make_plan(self.src,o);self.assertEqual(p['sides'][0]['marks']['fold_segments'],1)
        self.assertEqual(len(p['sides'][1]['guides']),2)
        self.assertEqual(p['sides'][1]['guides'][1]['line_mm'],['240','10','240','15'])
        apply(self.src,p,self.root/'guides.pdf',self.root/'guides.json',True)
        o['guides'][0]['print']=True
        with self.assertRaisesRegex(ValueError,'intersects'):make_plan(self.src,o)
    def test_reject_overlap_gap_bounds_and_mismatch(self):
        for xy in ([50,20],[107,20],[1,1]):
            o=self.opts();o['slots'][1]['xy_mm']=xy
            with self.assertRaises(ValueError):make_plan(self.src,o)
        o=self.opts();o['slots'][1]['back_rotation']=0
        with self.assertRaisesRegex(ValueError,'align'):make_plan(self.src,o)
        o=self.opts();o['slots'][0]['rotation']=45
        with self.assertRaisesRegex(ValueError,'rotation'):make_plan(self.src,o)
    def test_single_side_repeated_source_and_grain(self):
        slots=[{'page':1,'xy_mm':[20,20],'rotation':180,'grain':'height'},{'page':1,'xy_mm':[120,20],'rotation':0}]
        o=self.opts(slots=slots,duplex=False,sheet_grain='height');del o['turn'];p=make_plan(self.src,o);self.assertEqual(len(p['sides'][0]['sources']),1)
        before=digest(self.src);apply(self.src,p,self.root/'single.pdf',self.root/'single.json',True);self.assertEqual(digest(self.src),before)
        o['sheet_grain']='width'
        with self.assertRaisesRegex(ValueError,'grain'):make_plan(self.src,o)
