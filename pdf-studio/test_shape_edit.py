import tempfile, unittest, shutil
from pathlib import Path
from pypdf import PdfWriter, PdfReader
from pypdf.generic import NumberObject as Num, DecodedStreamObject
from object_edit import N, Arr, Dict, plan, apply, path_box, pick, digest


def sample(path):
    w=PdfWriter()
    for _ in range(2):
        page=w.add_blank_page(360,288)
        fn=Dict({N('/FunctionType'):Num(2),N('/Domain'):Arr(map(Num,[0,1])),
                 N('/C0'):Arr(map(Num,[0,0,0,0])),N('/C1'):Arr(map(Num,[0,1,0,0])),N('/N'):Num(1)})
        space=Arr([N('/Separation'),N('/CutContour'),N('/DeviceCMYK'),fn])
        im=DecodedStreamObject()
        im.update({N('/Type'):N('/XObject'),N('/Subtype'):N('/Image'),N('/Width'):Num(2),
                   N('/Height'):Num(1),N('/ColorSpace'):N('/DeviceRGB'),N('/BitsPerComponent'):Num(8)})
        im.set_data(bytes([255,170,0,20,45,95]))
        page[N('/Resources')]=Dict({N('/ColorSpace'):Dict({N('/Die'):space}),
                                    N('/XObject'):Dict({N('/Photo'):w._add_object(im)})})
        st=DecodedStreamObject()
        st.set_data(b'0.9 0.1 0 0 k /Die CS 1 SCN 3 w 40 95 150 100 re B* '
                    b'215 95 100 100 re S /Die cs 1 scn 40 25 40 40 re f '
                    b'q 100 0 0 50 215 210 cm /Photo Do Q')
        page[N('/Contents')]=w._add_object(st)
    w.write(path)


class TestEdit(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.d=Path(tmp.name)
        self.src=self.d/'in.pdf'
        sample(self.src)
        self.rows=plan(self.src,{})['objects']

    def edit(self,num,action,scope='one',**kw):
        opts=dict(action=action,id=self.rows[num]['id'],page=1,scope=scope,**kw)
        p=plan(self.src,opts)
        out=self.d/'out.pdf'
        apply(self.src,p,out,self.d/'log.json')
        self.assertEqual(p['source_sha256'],digest(self.src))
        return plan(out,{})['objects']

    def test_spot_strokes_only(self):
        rows=self.edit(1,'cut','all',target='spot:CutContour')
        for n in (1,2):
            self.assertEqual([(r['side'],r['color']) for r in rows if r['page']==n],
                             [('fill','cmyk'),('fill','spot:CutContour'),('image','image')])
            self.assertIn(b'f*',PdfReader(self.d/'out.pdf').pages[n-1].get_contents().get_data())

    def test_scope_and_mismatch(self):
        with self.assertRaises(ValueError):self.edit(1,'cut',target='spot:Other')
        with self.assertRaises(ValueError):self.edit(3,'cut',target='spot:CutContour')
        with self.assertRaises(ValueError):self.edit(0,'remove','all')
        with self.assertRaises(ValueError):self.edit(0,'scale',target=[0,100])
        rows=self.edit(1,'cut','page',target='spot:CutContour')
        self.assertEqual([r['page'] for r in rows if r['side']=='stroke'],[2,2])

    def test_remove_path(self):
        rows=self.edit(0,'remove')
        self.assertEqual(len(rows),len(self.rows)-2)
        self.assertEqual(rows[0]['side'],'stroke')

    def test_resize_path(self):
        rows=self.edit(1,'scale',target=[50,150])
        for r in rows[:2]:
            self.assertAlmostEqual(r['geometry']['mm'][0],75*25.4/72)
            self.assertAlmostEqual(r['geometry']['mm'][1],150*25.4/72)
        self.assertEqual(rows[2]['geometry'],self.rows[2]['geometry'])
        self.assertIn(b'0.5 0.0 0.0 1.5 57.5 -72.5 cm',PdfReader(self.d/'out.pdf').pages[0].get_contents().get_data())

    def test_image(self):
        if shutil.which('pdftoppm'):
            self.assertEqual(pick(self.src,1,.75,.19),self.rows[4]['id'])
        rows=self.edit(4,'scale',target=[200,150])
        self.assertAlmostEqual(rows[4]['geometry']['mm'][0],200*25.4/72)

    def test_remove_image(self):
        rows=self.edit(4,'remove')
        self.assertEqual([r['page'] for r in rows if r['side']=='image'],[2])

    def test_curve(self):
        self.assertEqual(path_box([([0,0],b'm'),([0,100,100,100,100,0],b'c')]),[0,0,100,75])
