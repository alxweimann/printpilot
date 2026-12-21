import unittest,shutil,subprocess
from decimal import Decimal as D
from pypdf import PdfReader
from PIL import Image
import test_impose
from impose import make_plan,apply
from press_marks import STRIPS

def mark(kind,x,y,size=3,rotation=0,scope='all'):
    return {'kind':kind,'xy_mm':[x,y],'size_mm':size,'rotation':rotation,'scope':scope}

class PressTests(unittest.TestCase):
    def setUp(self):
        self.base=test_impose.ImposeTests();self.base.setUp();self.addCleanup(self.base.doCleanups)
        self.base.fixture(multi=True)
    def plan(self,items,**kw):
        opts=self.base.opts(**{'sheet_mm':[300,200],'rotation':'0','grid':[1,1],'back_page':2,'turn':'left_right',**kw})
        opts['press']={'job':'WP-26','customer':'Müller & Söhne','stock':'Matt','quantity':200,'gsm':135,'items':items}
        return make_plan(self.base.src,opts)
    def test_duplex_vector_output(self):
        p=self.plan([mark('label',10,12),mark('registration',10,25,5),mark('fold',40,25,5,90),mark('crop',80,25),mark('gripper',100,25),mark('lay',120,25),mark('offset',10,42),mark('digital',10,50)])
        a,b=p['sides'];self.assertIn('Müller & Söhne',a['press_items'][0]['text']);self.assertIn('135 g/m²',b['press_items'][0]['text']);self.assertIn('Form 2/2',b['press_items'][0]['text'])
        self.assertEqual(a['marks']['registration_targets'],1);self.assertEqual(b['marks']['segments'][0]['line_mm'],['290','27.5','285','27.5'])
        self.base.execute(p);reader=PdfReader(self.base.out)
        for page in reader.pages:
            data=page.get_contents().get_data();self.assertIn(b'/PPRegistration CS',data);self.assertIn(b'0 1 1 0 k',data);self.assertIn(b'0.5 0 0 0 k',data);self.assertIn(b' c\n',data)
    def test_reject_collisions(self):
        for items in ([mark('digital',140,100)],[mark('fold',1,1)],[mark('crop',11,30),mark('digital',10,29)],[mark('registration',15,30),mark('fold',16,31)],[mark('label',290,15)]):
            with self.assertRaisesRegex(ValueError,'Kollision'):self.plan(items)
        with self.assertRaisesRegex(ValueError,'Form 2'):self.plan([mark('crop',9,20)],back_offset_mm=[6,0])
    def test_turn_and_validation(self):
        p=self.plan([mark('fold',20,30,4,270)],turn='top_bottom',back_offset_mm=[1,2])
        self.assertEqual(p['sides'][1]['marks']['segments'][0]['line_mm'],['21','172','21','168'])
        with self.assertRaises(ValueError):self.plan([mark('label',10,12,scope='cover')])
        with self.assertRaises(ValueError):self.plan([mark('fake',20,20)])
        self.assertEqual(len(STRIPS['offset']),20)
    @unittest.skipUnless(shutil.which('pdftoppm'),'Poppler missing')
    def test_raster_label_and_strip(self):
        p=self.plan([mark('label',12,12,3),mark('digital',20,32,5)])
        self.base.execute(p);out=self.base.root/'proof'
        subprocess.run(['pdftoppm','-singlefile','-scale-to','1500','-png',str(self.base.out),str(out)],check=True)
        with Image.open(out.with_suffix('.png')) as im:
            self.assertLess(im.crop((60,910,1000,940)).convert('L').getextrema()[0],100)
            self.assertGreater(im.getpixel((112,827))[2],im.getpixel((112,827))[0])
    def test_booklet_separate_stock_and_grammage(self):
        import test_booklet
        b=test_booklet.BookletTests();b.setUp();self.addCleanup(b.doCleanups);b.fixture(12)
        cfg={'gsm':100,'cover_gsm':250,'items':[mark('label',10,10,2),mark('digital',10,20,2,scope='cover')]}
        p=make_plan(b.src,b.opts(start_page=5,end_page=12,sheet_mm=[300,150],cover_pages=[1,2,3,4],cover_sheet_mm=[320,160],cover_grid=[1,1],cover_rotation='0',cover_stock='Karton',content_stock='Natur',press=cfg))
        for side in p['sides']:
            cover=side['component']=='cover'
            self.assertEqual(len(side['press_items']),2 if cover else 1)
            self.assertIn('Karton | 250 g/m²' if cover else 'Natur | 100 g/m²',side['press_items'][0]['text'])
        b.execute(p)
    def test_machine_audit_and_approval(self):
        import json
        machine={'name':'Iridesse 1 · Test','checked':False,'modified':True}
        p=self.plan([mark('fold',10,20)],machine=machine,back_offset_mm=[1,0])
        self.assertEqual(p['options']['machine'],machine)
        self.assertFalse(p['production_approved'])
        self.base.execute(p)
        report=json.loads(self.base.audit.read_text())
        self.assertEqual(report['plan']['options']['machine'],machine)
        self.assertEqual(report['plan']['options']['back_offset_mm'],['1','0'])
        with self.assertRaisesRegex(ValueError,'machine'):
            self.plan([mark('fold',10,20)],machine={**machine,'checked':True})
