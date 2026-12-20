import ctypes.util
import hashlib
import os
import tempfile
import unittest
from pathlib import Path
from color_engine import ColorError, ProfileStore, describe, read_profile, convert, nominal_tac

RGB=Path(os.environ.get('PRINTPILOT_TEST_RGB_ICC','/usr/share/color/icc/ghostscript/srgb.icc'))
CMYK=Path(os.environ.get('PRINTPILOT_TEST_CMYK_ICC','/usr/share/color/icc/ghostscript/default_cmyk.icc'))
AVAILABLE=RGB.is_file() and CMYK.is_file() and ctypes.util.find_library('lcms2')


class NominalTests(unittest.TestCase):
    def test_tac(self): self.assertEqual(nominal_tac([70,60,50,100]),280)
    def test_bad_values(self):
        for values in ([1,2,3],[True,0,0,0],[101,0,0,0],[float('nan'),0,0,0]):
            with self.assertRaises(ColorError):nominal_tac(values)


@unittest.skipUnless(AVAILABLE,'LittleCMS and real RGB/CMYK test profiles required')
class ICCTests(unittest.TestCase):
    def setUp(self):self.rgb=read_profile(RGB);self.cmyk=read_profile(CMYK)
    def test_profile_identity(self):
        a=describe(self.rgb);b=describe(self.cmyk)
        self.assertEqual(a['sha256'],hashlib.sha256(self.rgb).hexdigest());self.assertEqual(a['color_space'],'RGB ');self.assertEqual(b['color_space'],'CMYK');self.assertEqual(b['device_class'],'prtr')
    def test_store_idempotence_and_integrity(self):
        with tempfile.TemporaryDirectory() as root:
            store=ProfileStore(root);a=store.import_profile(self.rgb);store.import_profile(self.rgb);store.import_profile(self.cmyk)
            self.assertEqual(len(store.list()),2);self.assertEqual(store.get(a['sha256']),self.rgb)
            with self.assertRaises(ColorError):store.get('../bad')
            Path(root,a['sha256']+'.icc').write_bytes(b'tampered')
            with self.assertRaises(ColorError):store.get(a['sha256'])
    def test_real_transform(self):
        red=convert(self.rgb,self.cmyk,[100,0,0],preserve_black=False);green=convert(self.rgb,self.cmyk,[0,100,0],preserve_black=False)
        self.assertNotEqual(red['output_cmyk_percent'],green['output_cmyk_percent']);self.assertEqual(red['conversion_mode'],'icc');self.assertAlmostEqual(sum(red['output_cmyk_percent']),red['nominal_tac_percent'],places=4);self.assertFalse(red['production_approved'])
    def test_pure_black_policy(self):
        self.assertEqual(convert(self.rgb,self.cmyk,[0,0,0])['output_cmyk_percent'],[0,0,0,100]);r=convert(self.cmyk,self.cmyk,[0,0,0,37.5]);self.assertEqual(r['output_cmyk_percent'],[0,0,0,37.5]);self.assertEqual(r['conversion_mode'],'preserve_pure_k');self.assertEqual(convert(self.rgb,self.cmyk,[0,0,0],preserve_black=False)['conversion_mode'],'icc')
    def test_tac_warning_does_not_change_color(self):
        a=convert(self.rgb,self.cmyk,[100,0,0]);b=convert(self.rgb,self.cmyk,[100,0,0],tac_limit=1);self.assertEqual(a['output_cmyk_percent'],b['output_cmyk_percent']);self.assertTrue(b['exceeds_tac_limit'])
    def test_invalid_profiles_and_channels(self):
        for bad in (b'bad',self.rgb[:-1],self.rgb[:36]+b'bad!'+self.rgb[40:]):
            with self.assertRaises(ColorError):describe(bad)
        with self.assertRaises(ColorError):convert(self.rgb,self.rgb,[10,20,30])
        with self.assertRaises(ColorError):convert(self.rgb,self.cmyk,[0,0,0,0])

if __name__=='__main__':unittest.main()
