import tempfile
import unittest
from pathlib import Path
from decimal import Decimal
import pymupdf
from PIL import Image,ImageChops
from pypdf import PdfWriter,PdfReader
from pypdf.generic import NameObject as N,RectangleObject as Rect,DictionaryObject as Dict,DecodedStreamObject
from bleed import make_plan,apply
from edge_check import check
from action_worker import execute
from action_report import render
from test_actions import profile

ART=b'0 0 1 rg 20 20 100 80 re f 1 0 0 rg 20 40 4 20 re f '
MARKS=b'0 G 0.3 w 20 3 m 20 10 l 120 3 m 120 10 l 20 110 m 20 117 l 120 110 m 120 117 l S 3 20 m 10 20 l S 3 100 m 10 100 l S 130 20 m 137 20 l S 130 100 m 137 100 l S'
TEXT=b'BT /F1 9 Tf 21 80 Td (Demo) Tj ET'


def fixture(path,art=ART,margin=0,declared=False,rotate=0,second=False):
    writer=PdfWriter()
    page=writer.add_blank_page(140,120)
    page[N('/MediaBox')]=Rect([20-margin,20-margin,120+margin,100+margin])
    page[N('/TrimBox')]=Rect([20,20,120,100])
    if declared:
        page[N('/BleedBox')]=Rect([12,12,128,108])
    page.rotate(rotate)
    font=Dict({N('/Type'):N('/Font'),N('/Subtype'):N('/Type1'),N('/BaseFont'):N('/Helvetica')})
    page[N('/Resources')]=Dict({N('/Font'):Dict({N('/F1'):writer._add_object(font)})})
    stream=DecodedStreamObject()
    stream.set_data(art)
    page[N('/Contents')]=writer._add_object(stream)
    if second:
        page=writer.add_blank_page(300,120)
        page[N('/TrimBox')]=Rect([0,0,300,120])
        stream=DecodedStreamObject()
        stream.set_data(b'0 1 0 0 k 0 0 300 120 re f')
        page[N('/Contents')]=writer._add_object(stream)
    writer.write(path)


def raster(path):
    with pymupdf.open(str(path)) as doc:
        pix=doc[0].get_pixmap(annots=False)
        return Image.frombytes('RGB',(pix.width,pix.height),pix.samples)


class EdgeTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.src=self.root/'source.pdf'
        self.out=self.root/'output.pdf'

    def edit(self,mode):
        margin=str(Decimal(8)*Decimal('25.4')/72)
        plan=make_plan(self.src,mode,[margin]*4)
        self.assertEqual(len(plan['actions']),1,plan['skipped'])
        apply(self.src,plan,self.out,self.root/'audit.json',True)
        return plan

    def test_stretched(self):
        fixture(self.src)
        self.edit('stretch')
        after=raster(self.out)
        self.assertEqual(after.size,(116,96))
        self.assertIsNone(ImageChops.difference(raster(self.src),after.crop((8,8,108,88))).getbbox())
        self.assertEqual(after.getpixel((1,58)),(255,0,0))
        self.assertEqual(after.getpixel((2,2)),(0,0,255))

    def test_solid_background(self):
        fixture(self.src)
        self.edit('background')
        after=raster(self.out)
        self.assertIsNone(ImageChops.difference(raster(self.src),after.crop((8,8,108,88))).getbbox())
        self.assertEqual(after.getpixel((1,58)),(0,0,255))

    def test_declared_but_blank(self):
        fixture(self.src,margin=8,declared=True)
        result=check(self.src,[2]*4)['pages'][0]
        self.assertFalse(result['edges']['links']['missing'])
        self.assertEqual(result['edges']['links']['interrupted'],100)
        self.edit('background')
        self.assertEqual(check(self.out,[2]*4)['pages'][0]['edges']['links']['interrupted'],0)

    def test_non_background(self):
        fixture(self.src,b'1 0 0 rg 25 25 10 20 re f')
        self.assertFalse(make_plan(self.src,'background',[3]*4)['actions'])

    def test_marks_keep_design(self):
        fixture(self.src,ART+TEXT+b' 0 G .3 w 40 45 m 50 45 l S '+MARKS,20,True)
        self.assertTrue(check(self.src,[3]*4)['pages'][0]['marks'])
        self.edit('marks')
        a,b=raster(self.src),raster(self.out)
        self.assertIsNone(ImageChops.difference(a,b).crop((12,12,128,108)).getbbox())
        self.assertIsNotNone(ImageChops.difference(a,b).getbbox())
        self.assertEqual(PdfReader(self.out).pages[0].extract_text(),'Demo')
        self.assertFalse(make_plan(self.out,'marks',[0]*4)['actions'])

    def test_partial_marks_skipped(self):
        for data in (MARKS.rsplit(b'S',2)[0]+b'S',MARKS.replace(b'0.3 w',b'2 w'),MARKS.replace(b'0 G',b'1 0 0 RG')):
            fixture(self.src,ART+data,20,True)
            self.assertFalse(make_plan(self.src,'marks',[0]*4)['actions'])

    def test_rotation_and_safety(self):
        fixture(self.src,ART+TEXT,rotate=90)
        result=check(self.src,[1,2,3,4],3)['pages'][0]
        self.assertEqual(result['edges']['oben']['requested'],2)
        self.assertTrue(any(f['kind']=='Text' and f['side']=='oben' for f in result['warnings']))
        self.assertTrue(any('Logo' in f['kind'] for f in result['warnings']))

    def test_batch(self):
        fixture(self.src,ART+TEXT,second=True)
        p=profile(dict(action='safety',target=3),dict(action='stretch',target=[3]*4,pages='first'),
                  dict(action='background',target=[1,2,3,4],pages='last'))
        out,report=execute(self.src,p,'preserve',self.root)
        self.assertEqual([s['count'] for s in report['steps']],[0,1,1])
        self.assertIn('Abstandsrisiken',render(dict(report,filename='Demo.pdf')))
        self.assertEqual(len(PdfReader(out).pages),2)
