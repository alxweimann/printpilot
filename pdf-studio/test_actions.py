import io
import json
import tempfile
import unittest
from pathlib import Path
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject as N, RectangleObject
from action_rules import validate
from action_worker import execute, token
from object_edit import plan, digest


def profile(*steps):
    return dict(name='Iridesse',process='digital',settings={'image_ppi':250,'bleed_mm':3},steps=list(steps))


def fixture():
    w=PdfWriter()
    for i in range(3):
        page=w.add_blank_page(220*72/25.4,307*72/25.4)
        if i!=2:
            page[N('/TrimBox')]=RectangleObject([0,0,210*72/25.4,297*72/25.4])
        stream=DecodedStreamObject()
        stream.set_data(b'0 1 0 0 k 0 0 30 30 re f 1 0 0 0 k 40 40 10 10 re f 0 w 0 0 m 50 50 l S')
        page[N('/Contents')]=w._add_object(stream)
    buf=io.BytesIO()
    w.write(buf)
    return buf.getvalue()


class Actions(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.source=self.root/'source.pdf'
        self.source.write_bytes(fixture())
        self.one=dict(action='replace',color='cmyk',values=[0,100,0,0],target=[0,0,0,100],
                      kind='vector',side='fill',size=[210,297],pages='odd',count=3)
        self.two=dict(action='overprint',color='cmyk',values=[0,0,0,100],side='fill')

    def test_chain(self):
        original=digest(self.source)
        out,report=execute(self.source,profile(self.one,self.two),'preserve',self.root)
        self.assertEqual(original,digest(self.source))
        self.assertEqual([s['count'] for s in report['steps']],[1,1])
        self.assertEqual(report['steps'][0]['output_sha256'],report['steps'][1]['source_sha256'])
        rows=plan(out,{})['objects']
        self.assertTrue(rows[0]['overprint'])
        self.assertEqual(rows[0]['values'],[0,0,0,1])
        self.assertFalse(any(r['overprint'] for r in rows[1:]))
        self.assertFalse(report['production_approved'])

    def test_reverse(self):
        _,report=execute(self.source,profile(self.two,self.one),'preserve',self.root)
        self.assertEqual([s['count'] for s in report['steps']],[0,1])

    def test_empty(self):
        out,report=execute(self.source,profile(dict(self.one,count=2),dict(self.one,kind='text'),
            dict(self.one,pages='last'),dict(self.one,size=[297,210])),'preserve',self.root)
        self.assertEqual(report['count'],0)
        self.assertEqual(out,self.source)

    def test_even(self):
        out,report=execute(self.source,profile(dict(action='hair',target=.25,pages='even',first=2,last=3)),
                           'preserve',self.root)
        self.assertEqual(report['steps'][0]['changes'][0]['before']['page'],2)
        self.assertEqual([r['width'] for r in plan(out,{})['objects'] if r['side']=='stroke'],[0,.25,0])

    def test_invalid(self):
        for step in (dict(action='unknown'),dict(action='hair',target=0),
                     dict(action='opacity',target=101),dict(self.one,values=[0]),
                     dict(self.one,count=True),dict(self.one,first=4,last=3),dict(self.one,size=[0,210])):
            with self.assertRaises(ValueError):
                validate(profile(step))

    def test_text_profile_and_escaping(self):
        from action_report import render
        from test_object_edit import Objects
        t=Objects()
        t.setUp()
        self.addCleanup(t.doCleanups)
        steps=[dict(action='replace',kind='text',color='spot',spot='Blue',target=[20,20,20,100]),
               dict(action='opacity',kind='text',target=60)]
        output,report=execute(t.src,profile(*steps),'preserve',self.root)
        rows=plan(output,{})['objects']
        self.assertEqual(rows[4]['values'],[.1,.1,.1,.5])
        self.assertEqual(rows[5]['alpha'],.6)
        self.assertEqual(rows[3]['color'],'spot:Blue')
        report['filename']='<script>alert(1)</script>'
        html=render(report)
        self.assertNotIn('<script>',html)
        self.assertIn('&lt;script&gt;',html)
        self.assertIn('60 %',html)
