import tempfile,unittest
from pathlib import Path
from pypdf import PdfWriter,PdfReader
from pypdf.generic import NameObject as N,DictionaryObject as Dict,DecodedStreamObject as Stream,NumberObject as Num,ArrayObject as Arr
from pdf_color import make_plan,apply
from correction import digest
from test_color_engine import AVAILABLE,RGB,CMYK

class PDFColorTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup);self.root=Path(self.temp.name);self.source=self.root/'source.pdf';self.output=self.root/'output.pdf';self.audit=self.root/'audit.json'
    def fixture(self,content,*,image=False,second=False):
        w=PdfWriter();page=w.add_blank_page(200,300);font=Dict({N('/Type'):N('/Font'),N('/Subtype'):N('/Type1'),N('/BaseFont'):N('/Helvetica')});resources=Dict({N('/Font'):Dict({N('/F1'):w._add_object(font)})})
        if image:
            img=Stream();img.set_data(bytes([255,0,0,0,255,0]));img.update(Dict({N('/Type'):N('/XObject'),N('/Subtype'):N('/Image'),N('/Width'):Num(2),N('/Height'):Num(1),N('/BitsPerComponent'):Num(8),N('/ColorSpace'):N('/DeviceRGB')}));resources[N('/XObject')]=Dict({N('/Img'):w._add_object(img.flate_encode())})
        page[N('/Resources')]=resources;stream=Stream();stream.set_data(content);page[N('/Contents')]=w._add_object(stream)
        if second:
            page2=w.add_blank_page(200,300);page2[N('/Resources')]=resources;stream=Stream();stream.set_data(b'q 100 0 0 100 0 0 cm /Img Do Q /Unknown gs');page2[N('/Contents')]=w._add_object(stream)
        w.write(self.source)
    def execute(self,mode,src=None,dst=None):
        h=digest(self.source);plan=make_plan(self.source,mode,src,dst);report=apply(self.source,plan,self.output,self.audit,src,dst,approved=True);self.assertEqual(digest(self.source),h);self.assertTrue(report['applied']);self.assertFalse(report['production_approved']);return plan
    @unittest.skipUnless(AVAILABLE,'ICC fixtures unavailable')
    def test_vector_only_rgb_and_embedded_profile(self):
        self.fixture(b'1 0 0 rg 0 0 30 30 re f 0 0 1 rg BT /F1 12 Tf (Hi) Tj ET')
        plan=self.execute('rgb_vectors',RGB.read_bytes(),CMYK.read_bytes());self.assertEqual(len(plan['actions']),1)
        page=PdfReader(self.output).pages[0];ops=page.get_contents().operations;self.assertIn(b'cs',[o for _,o in ops]);self.assertIn(b'rg',[o for _,o in ops]);self.assertEqual(page['/Resources']['/ColorSpace']['/PPColorCMYK'][1].get_object().get_data(),CMYK.read_bytes())
    @unittest.skipUnless(AVAILABLE,'ICC fixtures unavailable')
    def test_rgb_image_shared_resource_unchanged_on_skipped_page(self):
        self.fixture(b'q 100 0 0 100 0 0 cm /Img Do Q',image=True,second=True);plan=self.execute('rgb_images',RGB.read_bytes(),CMYK.read_bytes());self.assertEqual(len(plan['actions']),1);self.assertEqual(plan['skipped'][0]['page'],2)
        pages=PdfReader(self.output).pages;self.assertEqual(len(pages[0]['/Resources']['/XObject']['/Img'].get_data()),8);self.assertEqual(len(pages[1]['/Resources']['/XObject']['/Img'].get_data()),6)
    @unittest.skipUnless(AVAILABLE,'ICC fixtures unavailable')
    def test_rgb_text_preserves_pure_black_and_vector_rgb(self):
        self.fixture(b'0 0 0 rg BT /F1 12 Tf (Hi) Tj ET 0 0 1 rg 0 0 20 20 re f')
        plan=self.execute('rgb_text',RGB.read_bytes(),CMYK.read_bytes())
        self.assertEqual(len(plan['actions']),1);self.assertEqual(plan['actions'][0]['after_cmyk_percent'],[0,0,0,100]);self.assertEqual(plan['actions'][0]['role'],'text')
        self.assertIn(b'rg',[o for _,o in PdfReader(self.output).pages[0].get_contents().operations])

    @unittest.skipUnless(AVAILABLE,'ICC fixtures unavailable')
    def test_combined_rgb_text_vector_and_image(self):
        self.fixture(b'1 0 0 rg 0 0 30 30 re f BT /F1 12 Tf (Hi) Tj ET q 100 0 0 100 0 0 cm /Img Do Q',image=True)
        plan=self.execute('rgb_all',RGB.read_bytes(),CMYK.read_bytes())
        self.assertEqual(len(plan['actions']),2);self.assertEqual({a['kind'] for a in plan['actions']},{'image','color_operator'});self.assertEqual(next(a for a in plan['actions'] if a['kind']=='color_operator')['role'],'text+vector')

    def test_conformance_metadata_rejected(self):
        self.fixture(b'0.5 0.5 0.5 1 k BT /F1 12 Tf (Hi) Tj ET')
        with self.source.open('rb') as f:
            writer=PdfWriter(clone_from=PdfReader(f));writer.add_metadata({'/GTS_PDFXVersion':'PDF/X-4'});writer.write(self.root/'pdfx.pdf')
        with self.assertRaisesRegex(ValueError,'conformance'):make_plan(self.root/'pdfx.pdf','rich_black_text')

    def test_rich_black_text_exact_and_vector_untouched(self):
        self.fixture(b'0.5 0.5 0.5 1 k BT /F1 12 Tf (Hi) Tj ET 0.5 0.5 0.5 1 k 0 0 30 30 re f');plan=self.execute('rich_black_text');self.assertEqual(len(plan['actions']),1);ops=PdfReader(self.output).pages[0].get_contents().operations;self.assertEqual([list(map(float,v)) for v,o in ops if o==b'k'],[[0,0,0,1],[.5,.5,.5,1]])
    def test_shared_color_state_rejected(self):
        self.fixture(b'0.5 0.5 0.5 1 k BT /F1 12 Tf (Hi) Tj ET 0 0 30 30 re f')
        with self.assertRaisesRegex(ValueError,'no eligible'):make_plan(self.source,'rich_black_text')
    def test_plan_requires_approval_and_revision(self):
        self.fixture(b'0.5 0.5 0.5 1 k BT /F1 12 Tf (Hi) Tj ET');plan=make_plan(self.source,'rich_black_text')
        with self.assertRaisesRegex(ValueError,'approval'):apply(self.source,plan,self.output,self.audit)
        plan['actions'][0]['after_cmyk_percent']=[10,20,30,40]
        with self.assertRaisesRegex(ValueError,'plan mismatch'):apply(self.source,plan,self.output,self.audit,approved=True)
        self.assertFalse(self.output.exists())

if __name__=='__main__':unittest.main()
