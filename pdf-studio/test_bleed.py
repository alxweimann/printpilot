import shutil,subprocess,tempfile,unittest
from pathlib import Path
from pypdf import PdfWriter,PdfReader
from pypdf.generic import NameObject as N,RectangleObject as Rect,DecodedStreamObject as Stream,NumberObject as Num
from PIL import Image,ImageChops
from bleed import make_plan,apply,display_to_pdf,mirrors
from correction import digest
from decimal import Decimal as D

class BleedTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup);self.root=Path(self.temp.name);self.source=self.root/'source.pdf';self.output=self.root/'output.pdf';self.audit=self.root/'audit.json'
    def fixture(self,*,rotation=0,unit=1,existing=False,ambiguous=False,two=False,unsupported=False):
        w=PdfWriter()
        for _ in range(2 if two else 1):
            p=w.add_blank_page(80,60);inner=[10,20,90,80];outer=[7,17,93,83] if existing or ambiguous else inner
            p[N('/MediaBox')]=Rect(outer);p[N('/CropBox')]=Rect(outer);p[N('/TrimBox')]=Rect(inner);p[N('/UserUnit')]=Num(unit);p.rotate(rotation)
            if existing:p[N('/BleedBox')]=Rect(outer)
            content=Stream();content.set_data(b'0 0 1 rg 7 17 86 66 re f 1 0 0 rg 10 20 20 15 re f 0 1 0 rg 65 65 25 15 re f'+(b' /G gs' if unsupported else b''));p[N('/Contents')]=w._add_object(content)
        w.write(self.source)
    def execute(self,plan):
        h=digest(self.source);r=apply(self.source,plan,self.output,self.audit,True);self.assertEqual(digest(self.source),h);self.assertEqual(r['output_sha256'],digest(self.output));self.assertFalse(r['production_approved']);return r
    def test_a4_three_mm_output_boxes(self):
        from geometry import mm_to_pt
        w=PdfWriter()
        for rotation in (0,90,180,270):
            page=w.add_blank_page(float(mm_to_pt(210)),float(mm_to_pt(297)))
            page[N('/TrimBox')]=Rect(page.mediabox)
            page.rotate(rotation)
            content=Stream()
            content.set_data(b'0 0 1 rg 0 0 596 842 re f')
            page[N('/Contents')]=w._add_object(content)
        w.write(self.source)
        result=self.execute(make_plan(self.source,'mirror',[3]*4))
        for before,after in zip(result['before']['pages'],result['after']['pages']):
            self.assertEqual(before['boxes']['TrimBox'],after['boxes']['TrimBox'])
            self.assertEqual(after['issues'],[])
            for name in ('MediaBox','CropBox','BleedBox'):
                size=after['boxes'][name]['size_mm']
                expected=(303,216) if after['rotation']%180 else (216,303)
                for value,mm in zip(size,expected):
                    self.assertAlmostEqual(float(value),mm,places=4)
            for margin in after['bleed_box_margins_mm_pdf_left_bottom_right_top']:
                self.assertAlmostEqual(float(margin),3,places=4)

    def test_asymmetric_mirror_and_trim_unchanged(self):
        self.fixture();plan=make_plan(self.source,'mirror',[3,2,1,4]);a=plan['actions'][0];self.assertEqual(len(a['bands']),8);r=self.execute(plan);self.assertEqual(r['before']['pages'][0]['boxes']['TrimBox'],r['after']['pages'][0]['boxes']['TrimBox']);m=list(map(float,r['after']['pages'][0]['bleed_box_margins_mm_pdf_left_bottom_right_top']));self.assertEqual([round(x,4) for x in m],[3,4,1,2]);self.assertFalse(r['artwork_coverage_verified'])
    def test_rotation_and_user_unit(self):
        self.fixture(rotation=90,unit=2);p=make_plan(self.source,'mirror',[1,2,3,4]);r=self.execute(p);m=list(map(float,r['after']['pages'][0]['bleed_box_margins_mm_pdf_left_bottom_right_top']));self.assertEqual([round(x,4) for x in m],[2,1,4,3]);self.assertEqual(r['after']['pages'][0]['rotation'],90)
    def test_existing_bleed_preserved_and_no_shrink(self):
        self.fixture(existing=True);p=make_plan(self.source,'mirror',[3,0,3,0]);a=p['actions'][0];self.assertEqual(a['protected_pdf'],['7','17','93','83']);self.assertEqual(len(a['bands']),2);r=self.execute(p);m=list(map(float,r['after']['pages'][0]['bleed_box_margins_mm_pdf_left_bottom_right_top']));self.assertGreater(m[1],1);self.assertGreater(m[3],1)
    def test_box_only_and_ambiguity(self):
        self.fixture(ambiguous=True);self.assertFalse(make_plan(self.source,'mirror',[1,1,1,1])['actions']);p=make_plan(self.source,'box_only',[1,1,1,1]);self.assertEqual(len(p['actions']),1);self.assertFalse(p['actions'][0]['bands']);self.execute(p)
    def test_page_override_and_unchanged_page(self):
        self.fixture(two=True);p=make_plan(self.source,'mirror',[2,2,2,2],pages=[2],per_page={'2':[1,2,3,4]});self.assertEqual(p['actions'][0]['page'],2);self.execute(p)
    def test_unsupported_and_no_approval(self):
        self.fixture(unsupported=True);p=make_plan(self.source,'mirror',[1,1,1,1]);self.assertFalse(p['actions']);self.fixture();p=make_plan(self.source,'mirror',[1,1,1,1]);
        with self.assertRaisesRegex(ValueError,'approval'):apply(self.source,p,self.output,self.audit)
        p['actions'][0]['bands'][0]['matrix'][4]='0'
        with self.assertRaisesRegex(ValueError,'mismatch'):self.execute(p)
        self.assertFalse(self.output.exists())
    @unittest.skipUnless(shutil.which('pdftoppm'),'Poppler missing')
    def test_rendered_trim_pixel_exact_and_mirrored_edges(self):
        self.fixture();# 5.08 mm = 14.4 points; choose exact 10 pt via 2.54 mm at 100 dpi gives 10 px but use 72 dpi and exact 7.2pt increments at 10? choose 25.4/72*8
        margin=str(D(8)*D('25.4')/D(72));self.execute(make_plan(self.source,'mirror',[margin]*4))
        for path,stem in ((self.source,'before'),(self.output,'after')):
            subprocess.run(['pdftoppm','-r','72','-f','1','-l','1','-singlefile','-png',str(path),str(self.root/stem)],check=True,capture_output=True,timeout=10)
        with Image.open(self.root/'before.png') as a,Image.open(self.root/'after.png') as b:
            self.assertEqual(a.size,(80,60));self.assertEqual(b.size,(96,76));self.assertIsNone(ImageChops.difference(a,b.crop((8,8,88,68))).getbbox());self.assertIsNone(ImageChops.difference(a.crop((0,0,8,60)).transpose(Image.Transpose.FLIP_LEFT_RIGHT),b.crop((0,8,8,68))).getbbox())

if __name__=='__main__':unittest.main()
