import copy,shutil,subprocess,tempfile,unittest
from pathlib import Path
from decimal import Decimal as D
from pypdf import PdfWriter,PdfReader
from pypdf.generic import NameObject as N,RectangleObject as Rect,DecodedStreamObject as Stream,NumberObject as Num
from PIL import Image,ImageChops
from impose import make_plan,apply,packing
from geometry import mm_to_pt
from correction import digest

class ImposeTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name);self.src=self.root/'source.pdf';self.out=self.root/'sheet.pdf';self.audit=self.root/'report.json'
    def fixture(self,rotation=0,unit=1,bleed=True,complex=False,multi=False):
        w=PdfWriter()
        for i in range(2 if multi else 1):
            p=w.add_blank_page(80,60);outer=(7,17,93,83) if bleed else (10,20,90,80)
            p[N('/MediaBox')]=Rect(outer);p[N('/CropBox')]=Rect(outer);p[N('/TrimBox')]=Rect((10,20,90,80))
            if bleed:p[N('/BleedBox')]=Rect(outer)
            if unit!=1:p[N('/UserUnit')]=Num(unit)
            p.rotate(rotation);s=Stream();s.set_data(b'0 0 1 rg 7 17 86 66 re f 1 0 0 rg 10 20 20 15 re f 0 1 0 rg 65 65 25 15 re f'+(b' /G gs' if complex else b''));p[N('/Contents')]=w._add_object(s)
        w.write(self.src)
    def opts(self,**kw):
        return {'page':1,'sheet_mm':[100,100],'margins_mm':[5,8,7,10],'bleed_mm':1,'gap_mm':[2,3],'rotation':'auto',**kw}
    def execute(self,p):
        old=digest(self.src);r=apply(self.src,p,self.out,self.audit,True);self.assertEqual(digest(self.src),old);self.assertEqual(r['output_sha256'],digest(self.out));self.assertFalse(r['production_approved']);return r
    def test_mixed_beats_uniform(self):
        a,b=D(6),D(4);sizes={0:(a,b),90:(b,a)};p,mode=packing(D(10),D(10),sizes,D(0),D(0),'auto')
        self.assertEqual(len(p),3);self.assertEqual({i[2] for i in p},{0,90});self.assertTrue(mode.startswith('mixed'))
        for r in ('0','90'):self.assertEqual(len(packing(D(10),D(10),sizes,D(0),D(0),r)[0]),2)
    def test_sra3_visitenkarten(self):
        w=PdfWriter();page=w.add_blank_page(float(mm_to_pt(91)),float(mm_to_pt(61)))
        page[N('/TrimBox')]=Rect(tuple(mm_to_pt(v) for v in (3,3,88,58)));page[N('/BleedBox')]=page.mediabox
        content=Stream();content.set_data(b'0 0 0 1 k 0 0 300 200 re f');page[N('/Contents')]=w._add_object(content);w.write(self.src)
        p=make_plan(self.src,self.opts(sheet_mm=[450,320],margins_mm=[5,5,5,10],bleed_mm=3,gap_mm=[0,0]))
        self.assertEqual(p['count'],23);self.execute(p)
    def test_metadata_policy(self):
        self.fixture()
        with self.src.open('rb') as f:
            w=PdfWriter(clone_from=PdfReader(f));w.add_metadata({'/GTS_PDFXVersion':'PDF/X-4','/Title':'Keep'});path=self.root/'pdfx.pdf';w.write(path)
        self.src=path
        with self.assertRaisesRegex(ValueError,'conformance'):make_plan(self.src,self.opts())
        self.execute(make_plan(self.src,self.opts(metadata_policy='working_copy',limit=1)))
        r=PdfReader(self.out);self.assertEqual(r.metadata.title,'Keep');self.assertNotIn('/GTS_PDFXVersion',r.metadata)
    def test_margin_gap_manual_grid_and_export(self):
        self.fixture();p=make_plan(self.src,self.opts(rotation='0',grid=[2,3]));self.assertEqual(p['count'],6)
        a,b=([D(v) for v in x['bleed_mm']] for x in p['placements'][:2]);self.assertAlmostEqual(float(b[0]-a[2]),2);self.execute(p)
        with self.out.open('rb') as f:self.assertEqual(len(PdfReader(f).pages),1)
    def test_source_rotation_userunit_and_selected_page(self):
        self.fixture(rotation=90,unit=2,multi=True);p=make_plan(self.src,self.opts(page=2,rotation='90',grid=[1,1]));m=list(map(D,p['placements'][0]['matrix']));self.assertEqual(m[:4],[-2,0,0,-2]);r=list(map(D,p['placements'][0]['trim_mm']));self.assertAlmostEqual(float(r[2]-r[0]),80*2*25.4/72);self.execute(p)
    def test_reject_insufficient_bleed_and_invalid_grid(self):
        self.fixture()
        for o in (self.opts(bleed_mm=3),self.opts(rotation='0',grid=[100,2]),self.opts(margins_mm=[50,0,50,0])):
            with self.assertRaises(ValueError):make_plan(self.src,o)
        self.fixture(bleed=False)
        with self.assertRaisesRegex(ValueError,'BleedBox'):make_plan(self.src,self.opts())
        p=make_plan(self.src,self.opts(bleed_mm=0,limit=1));self.assertEqual(p['count'],1)
    def test_approval_and_tamper(self):
        self.fixture();p=make_plan(self.src,self.opts(limit=2))
        with self.assertRaisesRegex(ValueError,'approval'):apply(self.src,p,self.out,self.audit)
        q=copy.deepcopy(p);q['placements'][0]['matrix'][4]='0'
        with self.assertRaisesRegex(ValueError,'mismatch'):self.execute(q)
        self.assertFalse(self.out.exists());self.execute(p)
    def test_bleed_engine_chain(self):
        from bleed import make_plan as bleed_plan,apply as bleed_apply
        self.fixture(bleed=False)
        extended=self.root/'extended.pdf';bleed_apply(self.src,bleed_plan(self.src,'mirror',[3]*4),extended,self.root/'bleed.json',True)
        self.src=extended;self.execute(make_plan(self.src,self.opts(bleed_mm=3,limit=1)))
    @unittest.skipUnless(shutil.which('pdftoppm'),'Poppler missing')
    def test_rotated_render_matches_clockwise(self):
        self.fixture(bleed=False)
        mm=lambda p:str(D(p)*D('25.4')/D(72))
        p=make_plan(self.src,self.opts(sheet_mm=[mm(100),mm(100)],margins_mm=[0,0,0,0],bleed_mm=0,gap_mm=[0,0],rotation='90',grid=[1,1]))
        self.execute(p)
        for f,n in ((self.src,'orig'),(self.out,'sheet')):
            subprocess.run(['pdftoppm','-r','72','-singlefile','-png',str(f),str(self.root/n)],check=True,capture_output=True)
        with Image.open(self.root/'orig.png') as a,Image.open(self.root/'sheet.png') as b:
            self.assertIsNone(ImageChops.difference(a.transpose(Image.Transpose.ROTATE_270),b.crop((20,10,80,90))).getbbox())
    def test_duplex_mixed_orientation_and_offset(self):
        from impose_marks import reflect_box
        self.fixture(multi=True)
        for turn in ('left_right','top_bottom'):
            p=make_plan(self.src,self.opts(back_page=2,turn=turn,back_offset_mm=[1,-2]))
            self.assertEqual(len(p['sides']),2);self.assertEqual(p['count'],len(p['sides'][1]['placements']))
            for a,b in zip(p['placements'],p['sides'][1]['placements']):
                target=reflect_box(tuple(map(D,a['trim_mm'])),D(100),D(100),turn,(D(1),D(-2)))
                self.assertEqual(a['number'],b['number'])
                self.assertEqual(b['rotation'],(-a['rotation'] if turn=='left_right' else 180-a['rotation'])%360)
                self.assertTrue(all(abs(x-y)<D('.00001') for x,y in zip(target,map(D,b['trim_mm']))))
                m=list(map(D,b['matrix']));self.assertGreater(m[0]*m[3]-m[1]*m[2],0)
            if turn=='top_bottom':self.execute(p)
        with self.out.open('rb') as f:self.assertEqual(len(PdfReader(f).pages),2)
    def test_shared_forme_both_turns_and_pairing(self):
        from impose_marks import reflect_box
        self.fixture(multi=True)
        for turn in ('left_right','top_bottom'):
            p=make_plan(self.src,self.opts(sheet_mm=[140,140],gap_mm=[2,2],back_page=2,turn=turn,duplex_layout='shared',marks={'crop':True,'registration':True}))
            self.assertEqual(len(p['sides']),1);self.assertEqual(p['sides'][0]['side'],'shared')
            front=[q for q in p['placements'] if q['page']==1];back=[q for q in p['placements'] if q['page']==2]
            self.assertEqual(len(front),len(back));self.assertEqual(p['finished_per_sheet'],2*len(front))
            for a,b in zip(front,back):
                self.assertEqual(a['pair_number'],b['pair_number'])
                target=reflect_box(tuple(map(D,a['trim_mm'])),D(140),D(140),turn)
                self.assertTrue(all(abs(x-y)<D('.00001') for x,y in zip(target,map(D,b['trim_mm']))))
            self.execute(p);r=PdfReader(self.out);self.assertEqual(len(r.pages),1);self.assertEqual(set(r.pages[0]['/Resources']['/XObject']),{'/PPImposeSource','/PPImposeBack'})
            self.out.unlink();self.audit.unlink()
        with self.assertRaisesRegex(ValueError,'zero back offset'):make_plan(self.src,self.opts(back_page=2,turn='left_right',duplex_layout='shared',back_offset_mm=[1,0]))
    def test_duplex_size_mismatch_and_invalid_offset(self):
        self.fixture(multi=True);path=self.root/'different.pdf'
        w=PdfWriter(clone_from=self.src);w.pages[1][N('/TrimBox')]=Rect((10,20,89,80));w.write(path)
        with self.assertRaisesRegex(ValueError,'sizes must match'):make_plan(path,self.opts(back_page=2,turn='left_right'))
        with self.assertRaises(ValueError):make_plan(self.src,self.opts(back_page=2,turn='left_right',back_offset_mm=[50,0]))
        with self.assertRaises(ValueError):make_plan(self.src,self.opts(back_page=1,turn='left_right'))
    def test_grain_direction(self):
        self.fixture();p=make_plan(self.src,self.opts(sheet_grain='height',product_grain='width'))
        self.assertEqual({q['rotation'] for q in p['placements']},{90});self.execute(p)
        with self.assertRaisesRegex(ValueError,'conflicts'):make_plan(self.src,self.opts(rotation='0',sheet_grain='height',product_grain='width'))
    def test_marks_clear_of_bleed_and_valid_registration(self):
        from impose_marks import line_bounds,intersection,contained
        self.fixture(multi=True);p=make_plan(self.src,self.opts(sheet_mm=[140,140],gap_mm=[0,0],back_page=2,turn='top_bottom',marks={'crop':True,'registration':True,'crop_color':'registration'}))
        for side in p['sides']:
            marks=side['marks'];self.assertGreater(marks['crop_segments'],0);self.assertGreater(marks['omitted_segments'],0);self.assertEqual(marks['registration_targets'],4)
            safe=(D(5),D(10),D(133),D(132))
            for m in marks['segments']:
                bound=line_bounds(tuple(map(D,m['line_mm'])));self.assertTrue(contained(safe,bound))
                self.assertFalse(any(intersection(bound,tuple(map(D,q['bleed_mm']))) for q in side['placements']))
        self.execute(p);r=PdfReader(self.out)
        for page in r.pages:
            self.assertEqual(str(page['/Resources']['/ColorSpace']['/PPRegistration'][1]),'/All')
            self.assertIn(b'/PPRegistration CS 1 SCN',page.get_contents().get_data())
    @unittest.skipUnless(shutil.which('pdftoppm'),'Poppler missing')
    def test_duplex_visual_orientation_and_distinct_artwork(self):
        self.fixture(bleed=False,multi=True);path=self.root/'back-colored.pdf';w=PdfWriter(clone_from=self.src)
        content=Stream();content.set_data(b'1 1 0 rg 10 20 80 60 re f 1 0 1 rg 10 20 20 15 re f 0 0 0 rg 65 65 25 15 re f');w.pages[1][N('/Contents')]=w._add_object(content);w.write(path);self.src=path
        mm=lambda p:str(D(p)*D('25.4')/D(72))
        for turn,expected in (('left_right',Image.Transpose.ROTATE_90),('top_bottom',Image.Transpose.ROTATE_270)):
            p=make_plan(self.src,self.opts(sheet_mm=[mm(100),mm(100)],margins_mm=[0,0,0,0],bleed_mm=0,gap_mm=[0,0],rotation='90',grid=[1,1],back_page=2,turn=turn))
            self.execute(p)
            for f,n in ((self.src,'orig'),(self.out,'sheet')):
                subprocess.run(['pdftoppm','-r','72','-f','2','-l','2','-singlefile','-png',str(f),str(self.root/n)],check=True,capture_output=True,timeout=10)
            with Image.open(self.root/'orig.png') as a,Image.open(self.root/'sheet.png') as b:
                self.assertIsNone(ImageChops.difference(a.transpose(expected),b.crop((20,10,80,90))).getbbox())
            self.out.unlink();self.audit.unlink()
    def test_complex_rejected(self):
        self.fixture(complex=True)
        with self.assertRaises(ValueError):make_plan(self.src,self.opts())
    @unittest.skipUnless(shutil.which('pdftoppm'),'Poppler missing')
    def test_pixel_exact_repetition_and_rotation(self):
        self.fixture(bleed=False)
        # 160x140 points with 2x1 copies and 40 points top/bottom.
        mm=lambda p:str(D(p)*D('25.4')/D(72))
        p=make_plan(self.src,self.opts(sheet_mm=[mm(164),mm(140)],margins_mm=[mm(2),mm(40),mm(2),mm(40)],bleed_mm=0,gap_mm=[0,0],rotation='0',grid=[2,1]))
        self.execute(p)
        for f,n in ((self.src,'orig'),(self.out,'sheet')):
            subprocess.run(['pdftoppm','-r','72','-singlefile','-png',str(f),str(self.root/n)],check=True,capture_output=True)
        with Image.open(self.root/'orig.png') as a,Image.open(self.root/'sheet.png') as b:
            self.assertIsNone(ImageChops.difference(a,b.crop((2,40,82,100))).getbbox());self.assertIsNone(ImageChops.difference(a,b.crop((82,40,162,100))).getbbox())

if __name__=='__main__':unittest.main()
