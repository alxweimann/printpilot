import hashlib
import tempfile
import unittest
from pathlib import Path
from decimal import Decimal as D
from pypdf import PdfWriter
from pypdf.generic import NameObject, RectangleObject, NumberObject
from geometry import mm_to_pt
from inspection import inspect_pdf


class InspectionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "sample.pdf"

    def make_pdf(self, *, rotate=0, unit=1, trim=True, bleed=True, bad=False,
                 encrypted=False, inherited=False, second=False):
        writer = PdfWriter()
        page = writer.add_blank_page(width=float(mm_to_pt(216) / unit),
                                     height=float(mm_to_pt(303) / unit))
        def box(coords):
            return RectangleObject([float(mm_to_pt(v) / unit) for v in coords])
        if trim:
            page[NameObject("/TrimBox")] = box((3, 3, 213, 300))
        if bleed:
            page[NameObject("/BleedBox")] = box((0, 0, 216, 303))
        if bad:
            page[NameObject("/TrimBox")] = box((-3, 3, 213, 300))
        page[NameObject("/Rotate")] = NumberObject(rotate)
        page[NameObject("/UserUnit")] = NumberObject(unit)
        if inherited:
            parent = page["/Parent"]
            parent[NameObject("/MediaBox")] = page.pop(NameObject("/MediaBox"))
            parent[NameObject("/Rotate")] = page.pop(NameObject("/Rotate"))
        if second:
            writer.add_blank_page(width=100, height=100)
        if encrypted:
            writer.encrypt("secret")
        writer.write(self.path)

    def test_exact_a4_and_no_mutation(self):
        self.make_pdf()
        before = hashlib.sha256(self.path.read_bytes()).digest()
        report = inspect_pdf(self.path, (210, 297))
        page = report["pages"][0]
        self.assertEqual(page["issues"], [])
        self.assertTrue(page["trim_plan"]["geometry_candidate"])
        self.assertFalse(report["production_approved"])
        self.assertAlmostEqual(D(page["boxes"]["TrimBox"]["size_mm"][0]), D(210), places=4)
        self.assertAlmostEqual(D(page["bleed_box_margins_mm_pdf_left_bottom_right_top"][0]), D(3), places=4)
        self.assertEqual(before, hashlib.sha256(self.path.read_bytes()).digest())

    def test_rotation_and_user_unit_and_inheritance(self):
        self.make_pdf(rotate=90, unit=2, inherited=True)
        page = inspect_pdf(self.path, (297, 210))["pages"][0]
        self.assertEqual(page["rotation"], 90)
        self.assertTrue(page["trim_plan"]["geometry_candidate"])

    def test_missing_boxes_do_not_pass(self):
        self.make_pdf(trim=False, bleed=False)
        page = inspect_pdf(self.path, (216, 303))["pages"][0]
        self.assertIn("TRIMBOX_MISSING", page["issues"])
        self.assertIn("BLEEDBOX_MISSING", page["issues"])
        self.assertEqual(page["boxes"]["TrimBox"]["source"], "default:CropBox")
        self.assertFalse(page["trim_plan"]["geometry_candidate"])

    def test_bad_geometry(self):
        self.make_pdf(bad=True)
        page = inspect_pdf(self.path, (216, 297))["pages"][0]
        self.assertIn("TRIMBOX_OUTSIDE_MEDIABOX", page["issues"])
        self.assertFalse(page["trim_plan"]["geometry_candidate"])

    def test_outside_tolerance(self):
        self.make_pdf()
        page = inspect_pdf(self.path, (211, 297))["pages"][0]
        self.assertIn("FORMAT_OUTSIDE_TOLERANCE", page["issues"])

    def test_multiple_pages(self):
        self.make_pdf(second=True)
        report = inspect_pdf(self.path, (210, 297))
        self.assertEqual(report["page_count"], 2)
        self.assertIn("FORMAT_OUTSIDE_TOLERANCE", report["pages"][1]["issues"])

    def test_encrypted_rejected(self):
        self.make_pdf(encrypted=True)
        with self.assertRaisesRegex(ValueError, "Encrypted"):
            inspect_pdf(self.path)

    def test_invalid_target_rejected(self):
        self.make_pdf()
        with self.assertRaises(ValueError):
            inspect_pdf(self.path, (0, 297))

    def test_invalid_rotation(self):
        self.make_pdf(rotate=45)
        page = inspect_pdf(self.path)["pages"][0]
        self.assertEqual(page["issues"], ["INVALID_PAGE_GEOMETRY"])


if __name__ == "__main__":
    unittest.main()
