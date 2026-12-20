import hashlib
import tempfile
import unittest
from pathlib import Path
from pypdf import PdfWriter
from pypdf.generic import NameObject, RectangleObject
from geometry import mm_to_pt
from inspection import inspect_pdf


class CorrectionPlanTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.path=Path(self.temp.name)/'original.pdf'

    def fixture(self,width=209.9,defined=True):
        writer=PdfWriter();page=writer.add_blank_page(float(mm_to_pt(216)),float(mm_to_pt(303)))
        def box(values): return RectangleObject([float(mm_to_pt(v)) for v in values])
        if defined: page[NameObject('/TrimBox')]=box([3,3,3+width,300])
        page[NameObject('/BleedBox')]=box([0,0,216,303]);writer.write(self.path)

    def test_plan_is_bound_to_source_and_not_applied(self):
        self.fixture();before=self.path.read_bytes();report=inspect_pdf(self.path,(210,297));plan=report['correction_plan']
        self.assertEqual(plan['source_sha256'],hashlib.sha256(before).hexdigest());self.assertEqual(len(plan['actions']),1)
        action=plan['actions'][0];self.assertTrue(action['requires_validation']);self.assertTrue(action['requires_explicit_approval']);self.assertFalse(action['content_scaled']);self.assertFalse(plan['applied']);self.assertEqual(before,self.path.read_bytes())

    def test_no_proposal_for_large_difference_missing_trim_or_exact(self):
        for width,defined in ((208,True),(210,False),(210,True)):
            with self.subTest(width=width,defined=defined):
                self.fixture(width,defined);self.assertEqual(inspect_pdf(self.path,(210,297))['correction_plan']['actions'],[])

    def test_tolerance_is_effective(self):
        self.fixture(209.7);self.assertFalse(inspect_pdf(self.path,(210,297))['correction_plan']['actions']);self.assertTrue(inspect_pdf(self.path,(210,297),'0.5')['correction_plan']['actions'])

if __name__=='__main__': unittest.main()
