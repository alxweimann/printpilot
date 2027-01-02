"""Regression cases for production risks in the 7.7 audit."""
import unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch
from PIL import ImageCms
from test_preflight import dic, stream, N, Num, Bool, Rect, Arr, PdfWriter, inspect_pdf
from object_edit import plan, apply
from impose import make_plan

WHITE = b'1 0 0 0 k 10 10 180 180 re f /G gs 0 0 0 0 k 40 40 80 80 re f'
HAIR = b'0 w 20 20 m 150 150 l S'
EDGE = b'0 g 10 10 200 200 re f'


def fixture(path, data, count=1):
    w=PdfWriter()
    add=w._add_object
    icc=ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
    font=dic(Type=N('/Font'),Subtype=N('/Type1'),BaseFont=N('/Helvetica'))
    res=dic(Font=dic(F=add(font)),
            ExtGState=dic(G=add(dic(Type=N('/ExtGState'),op=Bool(True),OPM=Num(1)))),
            ColorSpace=dic(R=Arr([N('/ICCBased'),add(stream(icc,N=Num(3)))])))
    contents=add(stream(data))
    for _ in range(count):
        page=w.add_blank_page(220,220)
        page[N('/TrimBox')]=Rect([10,10,210,210])
        page[N('/BleedBox')]=Rect([0,0,220,220])
        page[N('/Resources')]=res
        page[N('/Contents')]=contents
    w.write(path)


class Audit(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/'source.pdf'

    def inspect(self,data,count=1):
        fixture(self.path,data,count)
        self.pf=inspect_pdf(self.path,profile='offset',profile_settings={'rgb_level':'error'})['preflight']
        self.assertFalse(self.pf['production_approved'])
        return {f['code']:f for f in self.pf['findings']}

    def test_correct_then_recheck(self):
        for data,code,action in [(WHITE,'WHITE_OVERPRINT','white'),(HAIR,'HAIRLINE','hair')]:
            self.assertIn(code,self.inspect(data))
            original=self.path.read_bytes()
            p=plan(self.path,dict(action=action,scope='page',page=1))
            self.assertEqual(len(p['actions']),1)
            out=self.path.with_name(action+'.pdf')
            apply(self.path,p,out,out.with_suffix('.json'))
            self.assertEqual(original,self.path.read_bytes())
            after=inspect_pdf(out,profile='offset')['preflight']
            self.assertNotIn(code,[f['code'] for f in after['findings']])

    def test_inline(self):
        f=self.inspect(b'q 72 0 0 72 20 20 cm BI /W 1 /H 1 /BPC 8 /CS /RGB ID \xff\x00\x00 EI Q\n')
        self.assertEqual(f['RGB_COLOR']['severity'],'error')
        self.assertEqual(f['LOW_IMAGE_RESOLUTION']['ppi'],[1,1])

    def test_icc(self):
        self.assertEqual(self.inspect(b'/R cs 1 0 0 scn 20 20 40 40 re f')['RGB_COLOR']['severity'],'error')

    def test_state_and_scale(self):
        f=self.inspect(b'q /G gs Q 0 0 0 0 k 20 20 10 10 re f 2 0 0 2 0 0 cm 0.2 w 10 10 m 20 20 l S')
        self.assertNotIn('WHITE_OVERPRINT',f)
        self.assertNotIn('HAIRLINE',f)
        self.assertAlmostEqual(self.inspect(b'0.5 0 0 0.5 0 0 cm 0.4 w 10 10 m 20 20 l S')['HAIRLINE']['width_pt'],.2)

    def test_bound(self):
        with patch('preflight.MAX_RECORDS',5):
            f=self.inspect(b'/G gs\n'*6+b'BT /F 12 Tf 25 25 Td (Test) Tj ET\n'*9)
            self.assertTrue(self.pf['report_truncated'])
            self.assertIn('FONT_NOT_EMBEDDED',f)
            self.assertEqual(self.pf['checks']['fonts']['errors'],9)

    def test_edges(self):
        self.assertIn('EDGE_INTERRUPTED',self.inspect(EDGE))
        self.assertEqual(self.pf['checks']['bleed_artwork']['warnings'],4)
        self.assertNotIn('EDGE_INTERRUPTED',self.inspect(b'0 g 0 0 220 220 re f'))
        self.assertIn('EDGE_INCOMPLETE',self.inspect(EDGE,33))

    def test_unused_state(self):
        options=dict(page=1,sheet_mm=[210,297],margins_mm=[5]*4,bleed_mm=3,gap_mm=[6,6],rotation='auto')
        fixture(self.path,EDGE)
        self.assertTrue(make_plan(self.path,options)['sides'])
        fixture(self.path,WHITE)
        with self.assertRaises(ValueError): make_plan(self.path,options)

    def test_image_tac(self):
        w=PdfWriter()
        page=w.add_blank_page(220,220)
        obj=stream(bytes([255]*400),Type=N('/XObject'),Subtype=N('/Image'),Width=Num(10),Height=Num(10),ColorSpace=N('/DeviceCMYK'),BitsPerComponent=Num(8))
        page[N('/Resources')]=dic(XObject=dic(Im=w._add_object(obj.flate_encode())))
        page[N('/Contents')]=w._add_object(stream(b'q 72 0 0 72 20 20 cm /Im Do Q'))
        w.write(self.path)
        pf=inspect_pdf(self.path,profile='offset',profile_settings={'tac_limit':300})['preflight']
        self.assertEqual([f['percent'] for f in pf['findings'] if f['code']=='IMAGE_TAC_HIGH'],[400])
        self.assertEqual(pf['checks']['ink_coverage']['coverage'],'not_checked')
