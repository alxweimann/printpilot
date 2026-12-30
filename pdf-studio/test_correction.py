import json
import tempfile
import shutil
import subprocess
import unittest
from pathlib import Path
from pypdf import PdfWriter, PdfReader
from pypdf.generic import NameObject as N, RectangleObject as R, DecodedStreamObject as Stream, DictionaryObject as Dict, ArrayObject as Arr, TextStringObject as Text
from correction import make_edit_plan, apply_edit, digest
from geometry import mm_to_pt


class CorrectionTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name);self.source=self.root/'source.pdf';self.output=self.root/'output.pdf';self.audit=self.root/'audit.json'

    def fixture(self, *, annotated=False, rotated=False, icc=False):
        w=PdfWriter();page=w.add_blank_page(float(mm_to_pt(216)),float(mm_to_pt(303)))
        def box(values): return R([float(mm_to_pt(x)) for x in values])
        page[N('/TrimBox')]=box([3,3,212.9,300]);page[N('/BleedBox')]=box([0,0,216,303])
        content=Stream();content.set_data(b'0 0 0 1 k 10 20 100 80 re f\n');page[N('/Contents')]=w._add_object(content)
        if rotated: page.rotate(90)
        if annotated: page[N('/Annots')]=Arr()
        blank=w.add_blank_page(200,300);blank[N('/TrimBox')]=R([0,0,200,300]);blank[N('/BleedBox')]=R([0,0,200,300])
        if icc:
            profile=Stream();profile.set_data(b'ICC test fixture bytes');profile[N('/N')]=__import__('pypdf').generic.NumberObject(4)
            intent=Dict({N('/Type'):N('/OutputIntent'),N('/S'):N('/GTS_PDFX'),N('/OutputConditionIdentifier'):Text('fixture'),N('/DestOutputProfile'):w._add_object(profile)})
            w._root_object[N('/OutputIntents')]=Arr([w._add_object(intent)])
        w.write(self.source)

    def execute(self, plan):
        before=digest(self.source);result=apply_edit(self.source,plan,self.output,self.audit,approved=True)
        self.assertEqual(digest(self.source),before);self.assertEqual(digest(self.output),result['output_sha256']);self.assertTrue(result['verification']['geometry_verified']);self.assertFalse(result['production_approved']);self.assertEqual(json.loads(self.audit.read_text())['output_sha256'],result['output_sha256']);return result

    def test_define_missing_trim(self):
        w=PdfWriter()
        w.add_blank_page(350,400)
        w.add_blank_page(400,500)
        w.write(self.source)
        result=self.execute(make_edit_plan(self.source,'define_trim',page=1))
        pages=result['after']['pages']
        self.assertEqual(pages[0]['boxes']['TrimBox']['source'],'defined')
        self.assertEqual(pages[0]['issues'],['BLEEDBOX_MISSING'])
        self.assertIn('TRIMBOX_MISSING',pages[1]['issues'])

    def test_center_rotated_trim(self):
        self.fixture(rotated=True)
        with self.assertRaises(ValueError): make_edit_plan(self.source,'define_trim',page=0,size_mm=[297,210])
        result=self.execute(make_edit_plan(self.source,'define_trim',page=1,size_mm=[297,210]))
        box=result['after']['pages'][0]['boxes']['TrimBox']
        self.assertEqual([round(float(v)) for v in box['size_mm']],[297,210])
        self.assertAlmostEqual(float(box['coordinates_pdf'][0]),float(mm_to_pt(3)),places=4)

    def test_normalize_trim_and_preserve_icc(self):
        self.fixture(icc=True);result=self.execute(make_edit_plan(self.source,'trim',target=(210,297)))
        self.assertAlmostEqual(float(result['after']['pages'][0]['boxes']['TrimBox']['size_mm'][0]),210,places=4)
        self.assertEqual(result['verification']['page_mapping_original_1based'],[1,2]);self.assertIn('/OutputIntents',PdfReader(self.output).root_object)

    @unittest.skipUnless(shutil.which('pdftoppm'),'Poppler missing')
    def test_trim_render_unchanged(self):
        self.fixture();self.execute(make_edit_plan(self.source,'trim',target=(210,297)))
        for path,stem in ((self.source,'before'),(self.output,'after')):
            subprocess.run(['pdftoppm','-f','1','-l','1','-singlefile','-scale-to','800','-png',str(path),str(self.root/stem)],check=True,capture_output=True,timeout=10)
        self.assertEqual((self.root/'before.png').read_bytes(),(self.root/'after.png').read_bytes())

    def test_rotated_trim(self):
        self.fixture(rotated=True);result=self.execute(make_edit_plan(self.source,'trim',target=(297,210)))
        self.assertAlmostEqual(float(result['after']['pages'][0]['boxes']['TrimBox']['size_mm'][1]),210,places=4)

    def test_rotate(self):
        self.fixture();result=self.execute(make_edit_plan(self.source,'rotate',page=1,degrees=90));self.assertEqual(result['after']['pages'][0]['rotation'],90)

    def test_insert(self):
        self.fixture();result=self.execute(make_edit_plan(self.source,'insert_blank',position=2,size_mm=(148,210)));self.assertEqual(result['verification']['page_mapping_original_1based'],[1,None,2]);self.assertEqual(result['after']['page_count'],3)

    def test_remove(self):
        self.fixture();result=self.execute(make_edit_plan(self.source,'remove_blank',page=2));self.assertEqual(result['verification']['page_mapping_original_1based'],[1])

    def test_nonblank_rejected(self):
        self.fixture()
        with self.assertRaisesRegex(ValueError,'not proven blank'): make_edit_plan(self.source,'remove_blank',page=1)

    def test_explicit_approval(self):
        self.fixture();plan=make_edit_plan(self.source,'rotate',page=1,degrees=90)
        with self.assertRaisesRegex(ValueError,'approval'): apply_edit(self.source,plan,self.output,self.audit)
        self.assertFalse(self.output.exists())

    def test_modified_source_rejected(self):
        self.fixture();plan=make_edit_plan(self.source,'rotate',page=1,degrees=90)
        with self.source.open('ab') as stream:stream.write(b'\n% revised\n')
        with self.assertRaisesRegex(ValueError,'revision'): self.execute(plan)
        self.assertFalse(self.output.exists())

    def test_tampered_plan_rejected(self):
        self.fixture();plan=make_edit_plan(self.source,'trim',target=(210,297));plan['actions'][0]['proposed_box_pdf'][0]='0'
        with self.assertRaisesRegex(ValueError,'plan no longer'): self.execute(plan)
        self.assertFalse(self.output.exists())

    def test_no_overwrite(self):
        self.fixture();plan=make_edit_plan(self.source,'rotate',page=1,degrees=90);self.output.write_bytes(b'protected')
        with self.assertRaisesRegex(ValueError,'separate paths'): self.execute(plan)
        self.assertEqual(self.output.read_bytes(),b'protected')

    def test_unsupported_features_rejected(self):
        self.fixture(annotated=True)
        with self.assertRaisesRegex(ValueError,'unsupported page feature'): make_edit_plan(self.source,'rotate',page=1,degrees=90)

if __name__=='__main__': unittest.main()
