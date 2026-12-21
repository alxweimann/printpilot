import tempfile, unittest, shutil
from pathlib import Path
from pypdf import PdfWriter, PdfReader
from pypdf.generic import DecodedStreamObject, BooleanObject, NumberObject
from object_edit import Dict, N, plan, apply, digest, plates, Arr

class Objects(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.src = self.root/'in.pdf'
        self.out = self.root/'out.pdf'
        self.audit = self.root/'report.json'
        writer = PdfWriter()
        page = writer.add_blank_page(100,100)
        nums = lambda *a: Arr(map(NumberObject,a))
        tint = Dict({N('/FunctionType'):NumberObject(2),N('/Domain'):nums(0,1),
                     N('/C0'):nums(0,0,0,0),N('/C1'):nums(1,0,0,0),N('/N'):NumberObject(1)})
        spot = Arr([N('/Separation'),N('/Blue'),N('/DeviceCMYK'),tint])
        page[N('/Resources')] = Dict({
            N('/ColorSpace'):Dict({N('/BlueInk'):spot}),
            N('/ExtGState'):Dict({N('/On'):Dict({N('/OP'):BooleanObject(True)})}),
            N('/Font'):Dict({N('/F1'):Dict({N('/Type'):N('/Font'),N('/Subtype'):N('/Type1'),N('/BaseFont'):N('/Helvetica')})})})
        stream = DecodedStreamObject()
        stream.set_data(b'q 2 0 0 2 0 0 cm /On gs 0 0 0 0 k 0.05 w 2 2 10 10 re B Q '
                        b'/BlueInk cs 0.5 scn 30 30 20 20 re f 60 60 10 10 re f '
                        b'BT /F1 10 Tf 5 80 Td (Hi) Tj (You) Tj ET')
        page[N('/Contents')] = writer._add_object(stream)
        writer.write(self.src)
        self.rows = plan(self.src,{})['objects']

    def run_edit(self,**opts):
        p = plan(self.src,opts)
        apply(self.src,p,self.out,self.audit)
        self.assertEqual(p['source_sha256'],digest(self.src))
        return plan(self.out,{})['objects']

    def test_profile(self):
        result = self.run_edit(action='safe',scope='page',page=1)
        self.assertFalse(result[0]['overprint'])
        self.assertTrue(result[1]['overprint'])
        self.assertEqual(result[1]['width'],0.25)
        self.assertEqual(result[2]['color'],'spot:Blue')

    def test_spot(self):
        result = self.run_edit(action='replace',id=self.rows[2]['id'],target=[20,0,0,100])
        self.assertEqual(result[2]['values'],[0.1,0,0,0.5])
        self.assertEqual(result[3]['color'],'spot:Blue')

    def test_text(self):
        result = self.run_edit(action='replace',id=self.rows[4]['id'],target=[0,0,0,100])
        self.assertEqual(result[4]['color'],'cmyk')
        self.assertEqual(result[5]['color'],'spot:Blue')

    def test_overprint(self):
        result = self.run_edit(action='overprint',id=self.rows[4]['id'])
        self.assertTrue(result[4]['overprint'])
        self.assertFalse(result[5]['overprint'])

    def test_tamper(self):
        p = plan(self.src,dict(action='hair',scope='all',page=1))
        p['actions'][0]['width']=5
        with self.assertRaises(ValueError):
            apply(self.src,p,self.out,self.audit)
        self.assertFalse(self.out.exists())

    @unittest.skipUnless(shutil.which('gs'),'Ghostscript unavailable')
    def test_separations(self):
        self.assertIn('Blue',plates(self.src,1,'tac',300)['channels'])
        self.assertTrue(plates(self.src,1,'Blue',300)['png'])

    def test_merge_preserves_tint(self):
        writer = PdfWriter(clone_from=self.src)
        page = writer.pages[0]
        spaces = page['/Resources']['/ColorSpace']
        target = Arr(spaces['/BlueInk'])
        target[1] = N('/DarkBlue')
        spaces[N('/Target')] = target
        stream = page.get_contents()
        stream.set_data(stream.get_data()+b' /Target cs 1 scn 10 10 10 10 re f')
        page[N('/Contents')] = writer._add_object(stream)
        writer.write(self.src)
        result = self.run_edit(action='merge',scope='all',id=self.rows[2]['id'],target='spot:DarkBlue')
        self.assertEqual(result[2]['color'],'spot:DarkBlue')
        self.assertEqual(result[2]['values'],[0.5])
        self.assertTrue(all(x['color']=='spot:DarkBlue' for x in result[2:]))

    @unittest.skipUnless(shutil.which('gs'),'Ghostscript unavailable')
    def test_tac_threshold(self):
        import base64, io
        from PIL import Image
        writer = PdfWriter()
        page = writer.add_blank_page(100,100)
        stream = DecodedStreamObject()
        stream.set_data(b'1 1 1 1 k 0 0 100 100 re f')
        page[N('/Contents')] = writer._add_object(stream)
        writer.write(self.src)
        result = plates(self.src,1,'tac',300)
        self.assertEqual(result['peak'],400)
        image = Image.open(io.BytesIO(base64.b64decode(result['png'])))
        self.assertEqual(image.getpixel((500,500)),(234,50,70))

    def shared_form(self):
        writer=PdfWriter()
        page=writer.add_blank_page(100,100)
        def form(data,resources):
            stream=DecodedStreamObject()
            stream.set_data(data)
            stream[N('/Subtype')]=N('/Form')
            stream[N('/BBox')]=Arr(map(NumberObject,[0,0,20,20]))
            stream[N('/Resources')]=resources
            return Dict({N('/XObject'):Dict({N('/Logo'):writer._add_object(stream)})})
        resources=form(b'0 1 0 0 k 0 0 20 20 re f',Dict())
        page[N('/Resources')]=form(b'/Logo Do',resources)
        stream=DecodedStreamObject()
        stream.set_data(b'/Logo Do q 1 0 0 1 50 0 cm /Logo Do Q')
        page[N('/Contents')]=writer._add_object(stream)
        writer.write(self.src)
        return plan(self.src,{})['objects']

    def test_isolated_nested_form(self):
        rows=self.shared_form()
        self.assertEqual(len(rows),2)
        result=self.run_edit(action='replace',id=rows[1]['id'],target=[100,0,0,0])
        self.assertEqual(result[0]['values'],[0,1,0,0])
        self.assertEqual(result[1]['values'],[1,0,0,0])

    @unittest.skipUnless(shutil.which('pdftoppm'),'Poppler unavailable')
    def test_pick_nested(self):
        from object_edit import pick
        rows=self.shared_form()
        self.assertEqual(pick(self.src,1,.6,.9),rows[1]['id'])
        self.assertEqual(pick(self.src,1,.1,.9),rows[0]['id'])
        self.assertIsNone(pick(self.src,1,.9,.1))

    def test_opacity_text(self):
        rows=self.run_edit(action='opacity',id=self.rows[4]['id'],target=35)
        self.assertEqual([r['alpha'] for r in rows],[1,1,1,1,.35,1])

    def test_layer(self):
        from pypdf.generic import TextStringObject
        writer=PdfWriter(clone_from=self.src)
        ref=writer._add_object(Dict({N('/Type'):N('/OCG'),N('/Name'):TextStringObject('Stanze')}))
        page=writer.pages[0]
        page['/Resources'][N('/Properties')]=Dict({N('/Cut'):ref})
        stream=DecodedStreamObject()
        stream.set_data(b'/OC /Cut BDC 0 g 0 0 100 100 re f EMC')
        page[N('/Contents')]=writer._add_object(stream)
        writer.root_object[N('/OCProperties')]=Dict({N('/OCGs'):Arr([ref]),N('/D'):Dict()})
        writer.write(self.src)
        self.assertTrue(plan(self.src,{})['layers'][0]['visible'])
        self.run_edit(action='layer',id='layer-0',target=False)
        self.assertFalse(plan(self.out,{})['layers'][0]['visible'])

        if shutil.which('pdftoppm'):
            from PIL import Image
            import subprocess
            for source,expected in [(self.src,0),(self.out,255)]:
                subprocess.run(['pdftoppm','-singlefile','-scale-to','100','-png',str(source),
                                str(self.root/'layer')],check=True,capture_output=True)
                with Image.open(self.root/'layer.png') as im:
                    self.assertEqual(im.getpixel((50,50))[0],expected)
