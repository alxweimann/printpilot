import tempfile,unittest,csv
from pathlib import Path
from pypdf import PdfReader,PdfWriter
from pypdf.generic import NameObject as N,RectangleObject as Rect,DecodedStreamObject as Stream
from geometry import mm_to_pt
from correction import digest
from impose import make_plan,apply
from binding import MODELS,spine_order,export_map,export_components

class BindingTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name);self.src=self.root/'source.pdf'
    def fixture(self,n=24,cover_width=None,inside=True):
        w=PdfWriter()
        for i in range(n+(2 if inside else 1) if cover_width is not None else n):
            a=80 if i<n else cover_width;b=60
            p=w.add_blank_page(float(mm_to_pt(a+10)),float(mm_to_pt(b+10)));p[N('/TrimBox')]=Rect(tuple(mm_to_pt(v) for v in (5,5,a+5,b+5)));p[N('/BleedBox')]=p.mediabox
            s=Stream();s.set_data(f'0 0 0 1 k 0 0 {10+i} 30 re f'.encode());p[N('/Contents')]=w._add_object(s)
        w.write(self.src)
    def opts(self,**kw):
        return {'mode':'binding','binding':'sewn','start_page':1,'end_page':24,'sheet_mm':[390,440],'margins_mm':[5]*4,'bleed_mm':3,'gap_mm':[2,2],'rotation':'0','turn':'left_right','grid':[1,1],'quantity':3,**kw}
    def test_spine_pairing_and_exact_mixed_sections(self):
        self.fixture()
        for n in MODELS:self.assertEqual(len(spine_order(n)),n)
        p=make_plan(self.src,self.opts(sections=[12,8,4]))
        self.assertEqual(p['section_sizes'],[12,8,4]);self.assertEqual(p['sheet_count'],9);self.assertEqual(p['output_page_count'],6)
        self.assertEqual(sorted(s['logical_page'] for a in p['sides'] for s in a['slots']),list(range(1,25)))
        original=digest(self.src);apply(self.src,p,self.root/'out.pdf',self.root/'report.json',True);self.assertEqual(digest(self.src),original)
    def test_cover_and_spine(self):
        self.fixture(24,162)
        p=make_plan(self.src,self.opts(sections=[16,8],spine={'mode':'caliper','caliper_mm':'.15','extra_mm':'.2'},cover={'pages':[25,26],'sheet_mm':[400,110],'margins_mm':[5]*4,'bleed_mm':3,'rotation':'0','grid':[2,1],'stock':'250g'}))
        self.assertEqual(float(p['spine_mm']),2);self.assertTrue(p['spine_estimated']);self.assertEqual(p['sheet_count'],8)
        self.assertEqual(p['forms'][-1]['overrun'],1);self.assertEqual(p['components'][1]['output_pages'],[5,6])
        out=self.root/'master.pdf';apply(self.src,p,out,self.root/'audit.json',True)
        files=export_components(out,p,self.root);self.assertEqual({f.name:len(PdfReader(f).pages) for f in files},{'inhalt.pdf':4,'umschlag.pdf':2})
        path=self.root/'runlist.csv';export_map(p,path)
        with path.open(encoding='utf-8-sig') as f:self.assertEqual(len(list(csv.DictReader(f,delimiter=';'))),28)
    def test_loose_leaf_and_padding(self):
        self.fixture(5)
        p=make_plan(self.src,self.opts(binding='perfect',end_page=5,section_pages=2))
        self.assertEqual(p['section_sizes'],[2,2,2]);self.assertEqual(p['logical_sequence'],[1,2,3,4,5,None])
        apply(self.src,p,self.root/'out.pdf',self.root/'audit.json',True)
        with self.assertRaises(ValueError):make_plan(self.src,self.opts(end_page=5,section_pages=2))
        with self.assertRaises(ValueError):make_plan(self.src,self.opts(end_page=5,sections=[8,4]))
    def test_cover_reject_and_grain(self):
        self.fixture(24,162,False)
        cover={'pages':[25],'sheet_mm':[400,110],'margins_mm':[5]*4,'bleed_mm':3,'rotation':'0','grid':[1,1]}
        with self.assertRaisesRegex(ValueError,'wrap TrimBox'):make_plan(self.src,self.opts(cover=cover))
        p=make_plan(self.src,self.opts(cover=cover,spine={'mode':'manual','width_mm':2}))
        self.assertEqual(p['sides'][-1]['component'],'cover');self.assertEqual(len(p['components'][-1]['output_pages']),1)
        with self.assertRaisesRegex(ValueError,'grain'):make_plan(self.src,self.opts(grain_along_spine=True,sheet_grain='width'))
    def test_automatic_remainder_and_invalid_padding(self):
        self.fixture(21)
        p=make_plan(self.src,self.opts(end_page=21,section_pages=16))
        self.assertEqual(p['section_sizes'],[16,8]);self.assertEqual(p['blank_pages_added'],3)
        with self.assertRaisesRegex(ValueError,'padding'):make_plan(self.src,self.opts(end_page=21,section_pages=16,padding='reject'))
