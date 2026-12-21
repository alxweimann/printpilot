import base64, io, shutil, tempfile, unittest
from pathlib import Path
from PIL import Image
from pypdf import PdfReader,PdfWriter
from pypdf.generic import NameObject as N, DictionaryObject as Dict, DecodedStreamObject, NumberObject, ArrayObject
from color_engine import ProfileStore
from test_color_engine import CMYK,RGB,AVAILABLE
import object_edit
from press_color import proof

GRAY=CMYK.parent/'default_gray.icc'


def sample(path):
    w=PdfWriter()
    page=w.add_blank_page(220,180)
    image=DecodedStreamObject()
    image.set_data(bytes([255,0,0,0,255,0,0,0,255,255,255,0]))
    image.update({N('/Subtype'):N('/Image'),N('/Width'):NumberObject(2),N('/Height'):NumberObject(2),
                  N('/ColorSpace'):N('/DeviceRGB'),N('/BitsPerComponent'):NumberObject(8)})
    nums=lambda *v:ArrayObject(map(NumberObject,v))
    tint=Dict({N('/FunctionType'):NumberObject(2),N('/Domain'):nums(0,1),
               N('/C0'):nums(0,0,0,0),N('/C1'):nums(1,0,0,0),N('/N'):NumberObject(1)})
    spot=ArrayObject([N('/Separation'),N('/TestBlue'),N('/DeviceCMYK'),tint])
    font=Dict({N('/Type'):N('/Font'),N('/Subtype'):N('/Type1'),N('/BaseFont'):N('/Helvetica')})
    page[N('/Resources')]=Dict({N('/XObject'):Dict({N('/Pic'):w._add_object(image.flate_encode())}),
                               N('/ColorSpace'):Dict({N('/Blue'):spot}),N('/Font'):Dict({N('/F1'):font})})
    stream=DecodedStreamObject()
    stream.set_data(b'0.3 0.3 0.3 1 k BT /F1 14 Tf 10 150 Td (Black) Tj ET '
                    b'1 0 0 rg 10 100 40 30 re f 0.6 g 60 100 40 30 re f '
                    b'1 .9 .8 1 k 110 100 40 30 re f /Blue cs .5 scn 160 100 40 30 re f '
                    b'q 80 0 0 80 10 10 cm /Pic Do Q')
    page[N('/Contents')]=w._add_object(stream)
    w.write(path)


class Press(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.src=self.root/'source.pdf'
        self.out=self.root/'out.pdf'
        self.store=ProfileStore(self.root/'icc')
        sample(self.src)

    def edit(self,mode,kind='all',**options):
        request=dict(page=1,press=dict(mode=mode,kind=kind,**options))
        p=object_edit.plan(self.src,request,store=self.store)
        object_edit.apply(self.src,p,self.out,self.root/'audit.json',self.store)
        def pic(path):
            return PdfReader(path).pages[0]['/Resources']['/XObject']['/Pic']._data
        self.assertEqual(pic(self.src),pic(self.out))
        self.assertEqual(PdfReader(self.out).pages[0].extract_text(),PdfReader(self.src).pages[0].extract_text())
        return object_edit.plan(self.out,{})['objects']

    def test_select_text(self):
        rows=self.edit('neutral','text')
        self.assertEqual(rows[0]['values'],[0,0,0,1])
        self.assertEqual(rows[1]['color'],'rgb')
        self.assertEqual(rows[2]['color'],'gray')

    def test_mono(self):
        rows=self.edit('mono')
        for row in rows[:4]:
            self.assertEqual(row['values'][:3],[0,0,0])
        self.assertEqual(rows[4]['color'],'spot:TestBlue')
        self.assertEqual(rows[4]['values'],[.5])

    def test_ink_limit(self):
        rows=self.edit('limit',limit=280)
        v=rows[3]['values']
        self.assertLessEqual(sum(v),2.8)
        self.assertAlmostEqual(sum(v),2.8,places=5)
        self.assertEqual(v[3],1)
        self.assertEqual(rows[0]['values'],[.3,.3,.3,1])

    def test_rename(self):
        rows=self.edit('rename',old='TestBlue',new='Blue 02')
        self.assertEqual(rows[4]['color'],'spot:Blue 02')
        if shutil.which('gs'):
            plates=object_edit.plates(self.out,1,'tac',300)['channels']
            self.assertIn('Blue 02',plates)
            self.assertNotIn('TestBlue',plates)
        self.assertEqual(rows[4]['values'],[.5])

    def test_invalid(self):
        for o in [dict(mode='limit',limit=99),dict(mode='rename',old='TestBlue',new='All')]:
            with self.assertRaises(ValueError):
                object_edit.plan(self.src,dict(page=1,press=dict(kind='all',**o)))

    @unittest.skipUnless(AVAILABLE and GRAY.exists(),'Test profiles missing')
    def test_icc(self):
        dst=self.store.import_profile(CMYK.read_bytes())['sha256']
        for path,index in [(RGB,1),(GRAY,2),(CMYK,3)]:
            with self.subTest(path=path):
                src=self.store.import_profile(path.read_bytes())['sha256']
                rows=self.edit('convert','vector',src=src,dst=dst,keep=True,bpc=True,intent='relative')
                self.assertEqual(rows[index]['color'],'cmyk')
                self.assertEqual(rows[0]['values'],[.3,.3,.3,1])
                self.out.unlink()
                (self.root/'audit.json').unlink()

    @unittest.skipUnless(AVAILABLE and shutil.which('gs'),'Ghostscript or profiles missing')
    def test_proof(self):
        for paper in (False,True):
            result=proof(self.src,1,CMYK.read_bytes(),paper)
            with Image.open(io.BytesIO(base64.b64decode(result['png']))) as im:
                self.assertEqual(im.mode,'RGB')
                self.assertIn('icc_profile',im.info)
                self.assertEqual(im.width,1400)
