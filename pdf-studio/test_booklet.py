import copy,csv,shutil,subprocess,tempfile,unittest
from pathlib import Path
from decimal import Decimal as D
from pypdf import PdfWriter,PdfReader
from pypdf.generic import NameObject as N,RectangleObject as Rect,DecodedStreamObject as Stream
from PIL import Image,ImageChops
from geometry import mm_to_pt
from correction import digest
from impose import make_plan,apply
from booklet import sheet_pairs,verify_pairing,export_map
from impose_marks import reflect_box

class BookletTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name);self.src=self.root/'source.pdf';self.out=self.root/'booklet.pdf';self.audit=self.root/'report.json'
    def fixture(self,n=8,bleed=5,rotate=False,bad=None):
        w=PdfWriter()
        for i in range(1,n+1):
            a,b=(60,80) if rotate and i%2==0 else (80,60);a=a-1 if i==bad else a
            p=w.add_blank_page(float(mm_to_pt(a+2*bleed)),float(mm_to_pt(b+2*bleed)));p[N('/TrimBox')]=Rect(tuple(mm_to_pt(v) for v in (bleed,bleed,a+bleed,b+bleed)))
            if bleed:p[N('/BleedBox')]=p.mediabox
            if rotate and i%2==0:p.rotate(90)
            s=Stream();s.set_data(f'{int(i%3==1)} {int(i%3==2)} {int(i%3==0)} rg 0 0 1000 1000 re f 0 0 0 rg 20 20 6 6 re f'.encode());p[N('/Contents')]=w._add_object(s)
        w.write(self.src)
    def opts(self,**kw):
        return {'mode':'booklet','start_page':1,'end_page':8,'sheet_mm':[200,100],'margins_mm':[5,5,5,5],'bleed_mm':3,'gap_mm':[2,2],'rotation':'0','turn':'left_right','grid':[1,1],**kw}
    def execute(self,p):
        old=digest(self.src);r=apply(self.src,p,self.out,self.audit,True);self.assertEqual(digest(self.src),old);self.assertEqual(r['output_sha256'],digest(self.out));return r
    def test_pairing_property(self):
        for n in range(4,1001,4):verify_pairing(sheet_pairs(n),n)
        self.assertEqual(sheet_pairs(8),[((8,1),(2,7)),((6,3),(4,5))])
        self.assertEqual(sheet_pairs(12)[-1],((8,5),(6,7)))
    def test_8_page_creep_and_marks(self):
        self.fixture();p=make_plan(self.src,self.opts(creep={'mode':'max','max_mm':1},marks={'crop':True,'registration':True},sheet_mm=[220,120]))
        self.assertEqual([s['source_pair'] for s in p['sides']],[[8,1],[2,7],[6,3],[4,5]])
        self.assertEqual([D(s['creep_mm']) for s in p['sides']],[0,0,1,1]);self.assertGreater(p['sides'][0]['marks']['fold_segments'],0)
        self.execute(p);r=PdfReader(self.out);self.assertEqual(len(r.pages),4);self.assertIn(b' re W n',r.pages[2].get_contents().get_data())
    def test_padding_and_reject(self):
        self.fixture(6)
        p=make_plan(self.src,self.opts(end_page=6,padding='before_last'))
        self.assertEqual(p['logical_sequence'],[1,2,3,4,5,None,None,6]);self.assertEqual(p['blank_pages_added'],2)
        self.assertEqual([s['source_pair'] for s in p['sides']],[[6,1],[2,None],[None,3],[4,5]])
        self.execute(p)
        with self.assertRaisesRegex(ValueError,'divisible'):make_plan(self.src,self.opts(end_page=6,padding='reject'))
    def test_separate_cover_different_sheet_and_quantity(self):
        self.fixture(12)
        p=make_plan(self.src,self.opts(start_page=5,end_page=12,cover_pages=[1,2,3,4],cover_sheet_mm=[400,100],cover_grid=[2,1],cover_rotation='0',quantity=3,content_stock='90g',cover_stock='250g',creep={'mode':'caliper','content_mm':'.1','cover_mm':'.2'}))
        self.assertEqual(p['logical_sequence'],[1,2,5,6,7,8,9,10,11,12,3,4]);self.assertEqual([s['component'] for s in p['sides']],['cover','cover','content','content','content','content'])
        self.assertEqual([D(s['creep_mm']) for s in p['sides']],[0,0,D('.2'),D('.2'),D('.3'),D('.3')])
        self.execute(p);r=PdfReader(self.out);self.assertAlmostEqual(float(r.pages[0].mediabox.width),float(mm_to_pt(400)),places=4);self.assertAlmostEqual(float(r.pages[2].mediabox.width),float(mm_to_pt(200)),places=4)
        c={v['component']:v for v in p['components']};self.assertEqual(c['cover']['overrun_booklets'],1);self.assertEqual(c['content']['overrun_booklets'],0)
        path=self.root/'map.csv';export_map(p,path)
        with path.open(encoding='utf-8-sig',newline='') as f:rows=list(csv.DictReader(f,delimiter=';'))
        self.assertEqual(len(rows),6);self.assertEqual(rows[0]['source_left'],'4')
    def test_44_page_square_production_example(self):
        w=PdfWriter()
        for i in range(44):
            page=w.add_blank_page(float(mm_to_pt(220)),float(mm_to_pt(220)));page[N('/TrimBox')]=Rect(tuple(mm_to_pt(v) for v in (5,5,215,215)));page[N('/BleedBox')]=page.mediabox
            s=Stream();s.set_data(b'0 0 0 1 k 0 0 700 700 re f');page[N('/Contents')]=w._add_object(s)
        w.write(self.src)
        o=self.opts(start_page=5,end_page=44,cover_pages=[1,2,3,4],sheet_mm=[450,320],cover_sheet_mm=[700,500],rotation='auto',cover_rotation='auto',quantity=300,creep={'mode':'max','max_mm':'.8'},marks={'crop':True,'registration':False});o.pop('grid')
        p=make_plan(self.src,o);self.assertEqual(p['logical_page_count'],44);self.assertEqual(p['sheet_count'],3100);self.assertEqual(p['output_page_count'],22)
        components={c['component']:c for c in p['components']}
        self.assertEqual(components['cover']['copies_per_sheet'],3);self.assertEqual(components['content']['copies_per_sheet'],1)
        self.execute(p)
        from booklet import export_components
        files=export_components(self.out,p,self.root);self.assertEqual({f.name:len(PdfReader(f).pages) for f in files},{'umschlag.pdf':2,'inhalt.pdf':20})
    def test_rotated_spreads_and_back_placement(self):
        self.fixture(8,rotate=True)
        for turn,expected in [('left_right',270),('top_bottom',90)]:
            p=make_plan(self.src,self.opts(sheet_mm=[100,200],rotation='90',turn=turn,back_offset_mm=[1,0]))
            for a,b in zip(p['sides'][::2],p['sides'][1::2]):
                self.assertEqual(b['spreads'][0]['rotation'],expected)
                target=reflect_box(tuple(map(D,a['spreads'][0]['trim_mm'])),D(100),D(200),turn,(D(1),D(0)))
                self.assertTrue(all(abs(x-y)<D('.00001') for x,y in zip(target,map(D,b['spreads'][0]['trim_mm']))))
            self.execute(p);self.out.unlink();self.audit.unlink()
    def test_insufficient_bleed_and_invalid_dimensions(self):
        self.fixture(8,bleed=3)
        with self.assertRaisesRegex(ValueError,'outer bleed'):make_plan(self.src,self.opts(creep={'mode':'max','max_mm':1}))
        self.fixture(8,bad=3)
        with self.assertRaisesRegex(ValueError,'matching'):make_plan(self.src,self.opts())
    def test_tamper_and_grain(self):
        self.fixture();o=self.opts(rotation='auto',sheet_grain='height',grain_along_fold=True);o.pop('grid');p=make_plan(self.src,o)
        self.assertEqual({s['spreads'][0]['rotation'] for s in p['sides']},{0})
        q=copy.deepcopy(p);q['sides'][0]['pair']=[1,8]
        with self.assertRaisesRegex(ValueError,'mismatch'):self.execute(q)
        self.assertFalse(self.out.exists())
    @unittest.skipUnless(shutil.which('pdftoppm'),'Poppler missing')
    def test_raster_pair_color_and_fold_clip(self):
        self.fixture(8);p=make_plan(self.src,self.opts(creep={'mode':'max','max_mm':1}));self.execute(p)
        for s in p['sides']:
            i=s['output_page'];subprocess.run(['pdftoppm','-r','72','-f',str(i),'-l',str(i),'-singlefile','-png',str(self.out),str(self.root/'render')],check=True,capture_output=True,timeout=10)
            with Image.open(self.root/'render.png') as img:
                for slot in s['slots']:
                    l,b,r,t=map(D,slot['trim_mm']);x=round(float(mm_to_pt((l+r)/2)));y=round(float(mm_to_pt(D(100)-(b+t)/2)));n=slot['page'];self.assertEqual(img.getpixel((x,y)),(255*int(n%3==1),255*int(n%3==2),255*int(n%3==0)))
                # Inward compensation must not paint the adjacent page.
                a,b=s['slots'];fold=D(a['trim_mm'][2]);cy=(D(a['trim_mm'][1])+D(a['trim_mm'][3]))/2;y=round(float(mm_to_pt(D(100)-cy)))
                for slot,x in ((a,int(mm_to_pt(fold))-2),(b,int(mm_to_pt(fold))+2)):
                    n=slot['page'];self.assertEqual(img.getpixel((x,y)),(255*int(n%3==1),255*int(n%3==2),255*int(n%3==0)))

if __name__=='__main__':unittest.main()
