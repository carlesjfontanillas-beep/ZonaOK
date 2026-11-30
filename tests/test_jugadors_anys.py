import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from datetime import datetime, timedelta, timezone
from zonaok_jugadors_anys import plan, calendar_targets, valid_year, tokens, extract_year, eligible_block, record_retry, validate_snapshot, page_context, base_target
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

    def test_exact_birth_field(self):
        self.assertEqual(extract_year("19/03/2001"),2001)
        self.assertEqual(extract_year("2014-02-01"),2014)
        self.assertIsNone(extract_year("25"))
        self.assertIsNone(extract_year("—"))
    def test_block_limit_resume_and_retry(self):
        clock=datetime(2026,11,30,tzinfo=timezone.utc)
        pending=[(str(i),{}) for i in range(1,206)]
        retries={"1":{"count":3,"nextAt":clock.isoformat()}}
        record_retry(retries,"2",clock)
        batch,ready,delayed,deferred=eligible_block(pending,retries,clock)
        self.assertEqual((len(batch),ready,deferred),(100,203,1))
        self.assertEqual(batch[0][0],"3")
        self.assertEqual(delayed,clock+timedelta(hours=1))
        self.assertEqual(eligible_block(pending,retries,clock+timedelta(hours=1))[1],204)
        record_retry(retries,"2",clock,blocked=True)
        self.assertEqual(retries["2"]["count"],1)
        done={pid:2014 for pid,_ in batch}
        self.assertEqual(len([pid for pid,_ in pending if pid not in done]),105)

    def test_hidden_header_text_and_exact_birth(self):
        expected={tokens("Jugador Exemple")}
        data={"active":True,"stage":"birth_field_found","name":["Jugador Exemple"],"birth":"19/03/2001"}
        self.assertEqual(validate_snapshot(data,expected),("verified",2001))
        self.assertEqual(validate_snapshot({**data,"name":["Un Altre"]},expected),("name_mismatch",None))
        self.assertEqual(validate_snapshot({**data,"birth":None},expected),("birth_field_missing",None))
        self.assertEqual(validate_snapshot({**data,"active":False,"stage":"overlay_closed"},expected),("overlay_closed",None))
    def test_context_for_roster_and_click(self):
        target="https://www.hoqueipatins.fecapa.cat/?liga=4774&vista=plantillas&filtro=11169&jugador=39326&s=41"
        base=base_target(target)
        self.assertTrue(page_context(target,target))
        self.assertFalse(page_context(base,target))
        self.assertTrue(page_context(base,target,require_player=False))
        self.assertFalse(page_context(target.replace("39326","15405"),target,require_player=False))
