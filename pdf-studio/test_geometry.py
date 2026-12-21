import unittest
from decimal import Decimal as D
from geometry import mm_to_pt, pt_to_mm, plan_trim

class GeometryTests(unittest.TestCase):
    def test_a4_landscape(self):
        result = plan_trim((0,0,mm_to_pt("297.120"),mm_to_pt("209.880")), (297,210))
        self.assertTrue(result["within_tolerance"])
        x0,y0,x1,y1 = result["proposed_box"]
        self.assertAlmostEqual(pt_to_mm(x1-x0),D(297),places=20)
        self.assertAlmostEqual(pt_to_mm(y1-y0),D(210),places=20)
        self.assertTrue(result["requires_validation"])

    def test_outside_tolerance(self):
        self.assertFalse(plan_trim((0,0,mm_to_pt(298),mm_to_pt(210)),(297,210))["within_tolerance"])

    def test_user_unit(self):
        result = plan_trim((0,0,mm_to_pt("148.5"),mm_to_pt(105)),(297,210),user_unit=2)
        self.assertTrue(result["within_tolerance"])

    def test_invalid_box(self):
        with self.assertRaises(ValueError):
            plan_trim((0,0,-1,10),(297,210))

if __name__ == "__main__":
    unittest.main()
