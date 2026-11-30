import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_jugadors_anys import plan, calendar_targets, valid_year, tokens
class BirthYearsTest(unittest.TestCase):
    def setUp(self):
        self.master={"seasonId":"41","players":{"1":{},"2":{"birthYear":2014},"3":{},"4":{},"5":{"birthYearConflict":True},"6":{}},"memberships":{},"matchAppearances":{}}
        for pid in ("1","2","3","4","5"):
            self.master["memberships"][pid]={"playerId":pid,"leagueId":"4774","teamFilterId":"11169","seasonId":"41"}
    def test_only_new_and_missing(self):
        self.assertEqual([p for p,_ in plan(self.master,{"3":2013},{"4"})],["1"])
    def test_calendar_exact_membership(self):
        self.master["matchAppearances"]["a"]={"playerId":"1","leagueId":"4774","teamFilterId":"11169","matchId":"146331","seasonId":"41"}
        targets=calendar_targets(self.master)
        self.assertIn("vista=calendar",targets[("1","4774","11169")])
        self.assertIn("jugador=1",targets[("1","4774","11169")])
    def test_validation(self):
        self.assertTrue(valid_year(2014))
        self.assertFalse(valid_year("2014"))
        self.assertFalse(valid_year(0))
        self.assertEqual(tokens("Àlex Test"),tokens("TEST ALEX"))
