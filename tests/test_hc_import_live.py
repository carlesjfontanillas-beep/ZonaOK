import unittest
from zonaok_hc_import_live import timeout_for,BOUNDS,FILES
class PilotTests(unittest.TestCase):
    def test_initial_budget(self):
        for kind,(_,high) in BOUNDS.items():self.assertEqual(timeout_for(kind,{}),high)
    def test_adaptive(self):
        self.assertEqual(timeout_for('directe',{'durations':{'directe':[30,40,50]}}),150)
        self.assertEqual(timeout_for('directe',{'durations':{'directe':[150,160,170]}}),240)
    def test_no_he_publication(self):
        self.assertTrue(all(not p.startswith('esp/') for files in FILES.values() for p in files))
    def test_state_only_sidebar_not_territory(self):
        from zonaok_fecapa_unificat import sidebar_capture
        self.assertEqual(sidebar_capture({'seasonText':'2026/2027','counts':{'exported':1},'rows':[{'competition':'OK LIGA MASCULINA'}]}),([], 'unverified_or_empty'))
if __name__=='__main__':unittest.main()
