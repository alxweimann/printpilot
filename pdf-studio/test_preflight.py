import hashlib
import tempfile
import unittest
from pathlib import Path
from pypdf import PdfWriter
from pypdf.generic import (NameObject as N, DictionaryObject as Dict, ArrayObject as Arr,
                           NumberObject as Num, FloatObject as Float, BooleanObject as Bool,
                           DecodedStreamObject as Stream, RectangleObject as Rect, TextStringObject as Text)
from geometry import mm_to_pt
from inspection import inspect_pdf


def dic(**values): return Dict({N('/'+k):v for k,v in values.items()})
def stream(data, **values):
    obj=Stream(); obj.set_data(data); obj.update(dic(**values)); return obj


class PreflightTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.path=Path(self.temp.name)/'sample.pdf'

    def fixture(self, *, nested=False, inline=False, embedded=False, unused=False, bleed=3, intent=False, unit=1, false_op=False):
        w=PdfWriter();page=w.add_blank_page(float(mm_to_pt(216)),float(mm_to_pt(303)))
        page[N('/UserUnit')]=Num(unit)
        def box(values): return Rect([float(mm_to_pt(x)) for x in values])
        page[N('/TrimBox')]=box((3,3,213,300));page[N('/BleedBox')]=box((3-bleed,3-bleed,213+bleed,300+bleed))
        descriptor=dic(FontName=N('/TestFont'))
        if embedded: descriptor[N('/FontFile2')]=w._add_object(stream(b'placeholder'))
        font=dic(Type=N('/Font'),Subtype=N('/TrueType'),BaseFont=N('/TestFont'),FontDescriptor=w._add_object(descriptor))
        image=stream(bytes(100*100*3),Type=N('/XObject'),Subtype=N('/Image'),Width=Num(100),Height=Num(100),ColorSpace=N('/DeviceRGB'),BitsPerComponent=Num(8))
        gs=dic(Type=N('/ExtGState'),ca=Float(.5),OP=Bool(not false_op),op=Bool(not false_op))
        resources=dic(Font=dic(F1=w._add_object(font)),XObject=dic(Im=w._add_object(image)),ExtGState=dic(GS=w._add_object(gs)))
        data=b'q /GS gs 0 1 0 0 k 0 0 20 20 re f 1 0 0 rg 0 0 20 20 re f BT /F1 12 Tf (Hi) Tj ET q 144 0 0 72 0 0 cm /Im Do Q Q'
        if nested:
            form=stream(data,Type=N('/XObject'),Subtype=N('/Form'),BBox=Rect((0,0,200,200)),Matrix=Arr([Num(2),Num(0),Num(0),Num(2),Num(0),Num(0)]),Resources=resources)
            resources=dic(XObject=dic(Fm=w._add_object(form)));data=b'q /Fm Do Q'
        if inline: data=b'BI /W 1 /H 1 /BPC 8 /CS /RGB ID \x00\x00\x00 EI\n'
        if unused: data=b'0 g 0 0 20 20 re f'
        page[N('/Resources')]=resources;page[N('/Contents')]=w._add_object(stream(data))
        if intent:
            icc=stream(b'placeholder',N=Num(4))
            w._root_object[N('/OutputIntents')]=Arr([w._add_object(dic(Type=N('/OutputIntent'),S=N('/GTS_PDFX'),OutputConditionIdentifier=Text('Test ICC'),DestOutputProfile=w._add_object(icc)))])
            w.add_metadata({'/GTS_PDFXVersion':'PDF/X-4'})
        w.write(self.path)

    def run_profile(self,profile='offset'):
        return inspect_pdf(self.path,profile=profile)['preflight']

    def test_used_content_and_original(self):
        self.fixture();before=hashlib.sha256(self.path.read_bytes()).digest();result=self.run_profile()
        codes={f['code'] for f in result['findings']}
        self.assertTrue({'FONT_NOT_EMBEDDED','RGB_COLOR','LOW_IMAGE_RESOLUTION','GRAPHICS_TRANSPARENCY','OVERPRINT_ENABLED','ICC_OUTPUT_INTENT_MISSING'}<=codes,codes)
        self.assertIn('DeviceCMYK',result['colors']);self.assertIn('DeviceRGB',result['colors'])
        self.assertEqual(result['images'][0]['ppi'],[50.0,100.0]);self.assertEqual(result['checks']['pdfx']['coverage'],'not_checked')
        self.assertFalse(result['production_approved']);self.assertEqual(before,hashlib.sha256(self.path.read_bytes()).digest())

    def test_profiles(self):
        self.fixture();offset=self.run_profile();digital=self.run_profile('digital')
        self.assertEqual(next(f for f in offset['findings'] if f['code']=='RGB_COLOR')['severity'],'warning')
        self.assertEqual(next(f for f in digital['findings'] if f['code']=='RGB_COLOR')['severity'],'info')
        self.assertEqual(digital['images'][0]['minimum_ppi'],250)

    def test_nested_form_and_userunit(self):
        self.fixture(nested=True,unit=2);result=self.run_profile()
        self.assertEqual(result['images'][0]['ppi'],[12.5,25.0]);self.assertEqual(result['fonts'][0]['embedding'],'not_embedded')

    def test_unused_resources_not_flagged(self):
        self.fixture(unused=True);result=self.run_profile()
        self.assertFalse(result['images']);self.assertFalse(result['fonts']);self.assertEqual(set(result['colors']),{'DeviceGray'})

    def test_embedded_presence_not_validation(self):
        self.fixture(embedded=True,intent=True,false_op=True);result=self.run_profile();codes={f['code'] for f in result['findings']}
        self.assertNotIn('FONT_NOT_EMBEDDED',codes);self.assertNotIn('ICC_OUTPUT_INTENT_MISSING',codes);self.assertNotIn('OVERPRINT_ENABLED',codes)
        self.assertEqual(result['pdfx_declared'],'PDF/X-4');self.assertEqual(result['checks']['fonts']['coverage'],'partial');self.assertEqual(result['checks']['pdfx']['coverage'],'not_checked')

    def test_too_little_bleed(self):
        self.fixture(bleed=1);self.assertIn('BLEED_BOX_TOO_SMALL',{x['code'] for x in self.run_profile()['findings']})

    def test_inline_coverage(self):
        self.fixture(inline=True);result=self.run_profile();self.assertEqual(result['checks']['image_resolution']['coverage'],'partial');self.assertEqual(result['checks']['ink_coverage']['coverage'],'not_checked')

    def test_exact_bleed(self):
        self.fixture();self.assertNotIn('BLEED_BOX_TOO_SMALL',{x['code'] for x in self.run_profile()['findings']})

    def test_spot_color_resource(self):
        writer=PdfWriter();page=writer.add_blank_page(200,200)
        tint=dic(FunctionType=Num(2),Domain=Arr([Num(0),Num(1)]),C0=Arr([Num(0)]*4),C1=Arr([Num(1),Num(0),Num(0),Num(0)]),N=Num(1))
        separation=Arr([N('/Separation'),N('/TestSpot'),N('/DeviceCMYK'),writer._add_object(tint)])
        page[N('/Resources')]=dic(ColorSpace=dic(Spot=separation))
        page[N('/Contents')]=writer._add_object(stream(b'/Spot cs 0.7 scn 0 0 100 100 re f'))
        writer.write(self.path);result=self.run_profile()
        self.assertIn('Separation:/TestSpot',result['colors'])
        self.assertIn('SPOT_COLOR',{f['code'] for f in result['findings']});spot=result['spot_definitions'][0];self.assertEqual(spot['names'],['/TestSpot']);self.assertEqual(spot['alternate_color_space'],'DeviceCMYK');self.assertEqual(spot['tint_function_type'],'2');self.assertFalse(spot['conversion_verified'])

    def test_custom_levels_and_thresholds(self):
        self.fixture()
        report=inspect_pdf(self.path,profile='offset',profile_settings={'image_ppi':40,'rgb_level':'error','levels':{'FONT_NOT_EMBEDDED':'warning'}})['preflight']
        by_code={f['code']:f for f in report['findings']}
        self.assertNotIn('LOW_IMAGE_RESOLUTION',by_code)
        self.assertEqual(by_code['RGB_COLOR']['severity'],'error')
        self.assertEqual(by_code['FONT_NOT_EMBEDDED']['severity'],'warning')
        self.assertEqual(self.run_profile()['settings']['image_ppi'],300)

    def test_object_ids_link_to_image_and_font_findings(self):
        self.fixture(nested=True);result=self.run_profile()
        objects={o['id']:o for o in result['objects']}
        self.assertEqual(len(objects),len(result['objects']))
        by_code={f['code']:f for f in result['findings']}
        image=objects[by_code['LOW_IMAGE_RESOLUTION']['object_id']]
        self.assertEqual(image['kind'],'image')
        self.assertEqual(image['corners_pdf'],[[0,0],[288,0],[288,144],[0,144]])
        self.assertEqual(objects[by_code['FONT_NOT_EMBEDDED']['object_id']]['kind'],'text')
        self.assertEqual([o['id'] for o in result['objects']],[o['id'] for o in self.run_profile()['objects']])

    def test_invalid_profiles(self):
        self.fixture()
        for overrides in ({'image_ppi':True},{'image_ppi':float('nan')},{'image_ppi':10**400},{'bleed_mm':-1},{'levels':{'CONTENT_SCAN_INCOMPLETE':'info'}},{'levels':{'LOW_IMAGE_RESOLUTION':'off'}},{'unknown':1}):
            with self.subTest(overrides=overrides):
                with self.assertRaises(ValueError): inspect_pdf(self.path,profile='offset',profile_settings=overrides)
        with self.assertRaises(ValueError): inspect_pdf(self.path,profile_settings={'image_ppi':100})

    def test_nominal_tac_only_on_painted_cmyk(self):
        writer=PdfWriter();page=writer.add_blank_page(200,200)
        page[N('/Contents')]=writer._add_object(stream(b'1 1 1 1 k q 0.1 0.2 0.3 0.4 k 0 0 50 50 re f Q 0 0 60 60 re f 1 1 1 1 K'))
        writer.write(self.path);result=inspect_pdf(self.path,profile='offset',profile_settings={'tac_limit':300})['preflight']
        self.assertEqual([x['nominal_tac_percent'] for x in result['nominal_cmyk_samples']],[100,400])
        findings=[x for x in result['findings'] if x['code']=='NOMINAL_TAC_HIGH'];self.assertEqual(len(findings),1);self.assertEqual(findings[0]['nominal_tac_percent'],400)
        self.assertEqual(result['checks']['ink_coverage']['coverage'],'not_checked')

    def test_unknown_profile(self):
        self.fixture()
        with self.assertRaises(ValueError): self.run_profile('unknown')


if __name__=='__main__': unittest.main()
