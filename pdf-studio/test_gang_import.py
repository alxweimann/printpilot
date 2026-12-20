import tempfile,unittest
from pathlib import Path
from pypdf import PdfWriter,PdfReader
from pypdf.generic import NameObject as N,RectangleObject as Rect,DictionaryObject as Dict,ArrayObject as Arr,DecodedStreamObject as Stream,TextStringObject
from gang_import import compile_sources
from correction import digest
from impose import make_plan,apply

class GangImportTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name);self.a=self.root/'a.pdf';self.b=self.root/'b.pdf';self.out=self.root/'compiled.pdf'
    def fixture(self,path,w=80,h=60,profile=None,pdfx=False):
        writer=PdfWriter();page=writer.add_blank_page(w,h);page[N('/TrimBox')]=Rect((0,0,w,h));s=Stream();s.set_data(b'0 0 1 rg 0 0 80 60 re f');page[N('/Contents')]=writer._add_object(s)
        if profile:writer.root_object[N('/OutputIntents')]=Arr([Dict({N('/Type'):N('/OutputIntent'),N('/S'):N('/GTS_PDFX'),N('/OutputConditionIdentifier'):TextStringObject(profile)})])
        if pdfx:writer.add_metadata({'/GTS_PDFXVersion':'PDF/X-4','/Title':'Original label'})
        writer.write(path)
    def test_import_metadata_and_source_trace(self):
        self.fixture(self.a,profile='same',pdfx=True);self.fixture(self.b,100,150,profile='same',pdfx=True)
        a,b=digest(self.a),digest(self.b);m=compile_sources([self.a,self.b],self.out,True);self.assertEqual([x['sha256'] for x in m],[a,b])
        self.assertEqual(digest(self.a),a);self.assertEqual(digest(self.b),b)
        with self.out.open('rb') as f:
            r=PdfReader(f);self.assertEqual(len(r.pages),2);self.assertNotIn('/GTS_PDFXVersion',r.metadata);self.assertNotIn('/Title',r.metadata);self.assertIn('/OutputIntents',r.root_object)
        p=make_plan(self.out,{'mode':'gang','jobs':[{'page':1,'quantity':2},{'page':2,'quantity':3}],'sheet_mm':[100,100],'margins_mm':[5,5,5,5],'bleed_mm':0,'gap_mm':[2,2],'rotation':'auto'})
        self.assertEqual(p['declared_compilation_sources'],m);apply(self.out,p,self.root/'imposed.pdf',self.root/'report.json',True)
    def test_mismatch_and_no_approval(self):
        self.fixture(self.a,profile='a');self.fixture(self.b,profile='b')
        with self.assertRaisesRegex(ValueError,'approval'):compile_sources([self.a,self.b],self.out)
        with self.assertRaisesRegex(ValueError,'OutputIntents differ'):compile_sources([self.a,self.b],self.out,True)
        self.assertFalse(self.out.exists())

if __name__=='__main__':unittest.main()
