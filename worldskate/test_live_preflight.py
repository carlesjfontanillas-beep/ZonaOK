import unittest
from datetime import datetime, timedelta, timezone
from live_preflight import plan

NOW=datetime(2026,12,12,18,tzinfo=timezone.utc)
def fixture(**updates):
    return {"federation":"WS","leagueId":"339","matchId":"123","home":"BARÇA",
            "away":"CP CALAFELL","iso":"2026-12-12","time":"19:30",
            "scheduleConfirmed":True,"startAt":(NOW+timedelta(minutes=30)).isoformat(),**updates}
def doc(*rows):
    return {"source":"WSE","federation":"WS","rows":list(rows)}
class PreflightTests(unittest.TestCase):
    def test_confirmed_fixture(self):
        p=plan(doc(fixture()),doc(),NOW)
        self.assertEqual(len(p["active"]),1)
        self.assertEqual(p["active"][0]["source"],"WSE")
        self.assertIn("partido=123",p["active"][0]["url"])
    def test_missing_identity_and_zone(self):
        p=plan(doc(fixture(matchId="",startAt=None)),doc(),NOW)
        self.assertEqual(p["active"],[])
        self.assertEqual(set(p["blocked"][0]["reasons"]),{"missing-official-match-id","timezone-unverified"})
        self.assertEqual(p["refreshLeagues"],["339"])
    def test_no_historical_replay(self):
        p=plan(doc(fixture()),doc(fixture(status="FINAL")),NOW)
        self.assertEqual(p["active"],[])
        self.assertEqual(p["blocked"],[])
    def test_duplicate_identity(self):
        p=plan(doc(fixture(),fixture(away="Other")),doc(),NOW)
        self.assertFalse(p["active"])
        self.assertEqual(len(p["blocked"]),2)
    def test_wrong_source_and_window(self):
        with self.assertRaises(ValueError):
            plan({**doc(fixture()),"source":"RFEP"},doc(),NOW)
        for offset in (-4,2):
            self.assertFalse(plan(doc(fixture(startAt=(NOW+timedelta(hours=offset)).isoformat())),doc(),NOW)["active"])
    def test_cancelled(self):
        self.assertFalse(plan(doc(fixture(status="CANCELADO")),doc(),NOW)["active"])
if __name__=="__main__":
    unittest.main()
