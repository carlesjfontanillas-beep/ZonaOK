import unittest
from sidebar_evidence import reconcile

def fixture(**updates):
    return {"federation":"WS","leagueId":"342","matchId":"","home":"BARÇA",
            "away":"CP CALAFELL","iso":"2026-12-12","time":"19:30","scheduleConfirmed":True,**updates}
def agenda(*rows):
    return {"source":"WSE","federation":"WS","rows":list(rows)}
def packet(*rows,**updates):
    return {"source":"WSE","federation":"WS","url":"https://www.wse.sidgad.com/?liga=342&vista=calendar",
            "capturedAt":"2026-12-12T18:00:00+00:00","data":{"rows":list(rows),"errors":[],"counts":{"invalid":0}},**updates}

class SidebarTests(unittest.TestCase):
    def test_exact_identity(self):
        r=reconcile(agenda(fixture()),packet(fixture(matchId="123")))
        self.assertEqual(len(r["recovered"]),1)
        self.assertEqual(r["recovered"][0]["matchId"],"123")
        self.assertIsNone(r["recovered"][0]["startAt"])
    def test_wrong_team_date_league_or_time(self):
        for changes in ({"away":"OTHER"},{"iso":"2026-12-13"},{"time":"19:45"},{"leagueId":"339"},{"leagueId":""}):
            self.assertFalse(reconcile(agenda(fixture()),packet(fixture(matchId="123",**changes)))["recovered"])
    def test_duplicate_rows_or_ids(self):
        r=fixture(matchId="123")
        for a,p in ((agenda(fixture(),fixture()),packet(r)),(agenda(fixture()),packet(r,r)),
                   (agenda(fixture(),fixture(matchId="123",away="OTHER")),packet(r)),
                   (agenda(fixture()),packet(r,fixture(matchId="123",away="OTHER")))):
            self.assertFalse(reconcile(a,p)["recovered"])
    def test_no_overwriting(self):
        self.assertFalse(reconcile(agenda(fixture(matchId="99")),packet(fixture(matchId="123")))["recovered"])
    def test_invalid_source(self):
        for p in (packet(fixture(matchId="123"),source="RFEP"),packet(fixture(matchId="123"),url="https://example.com/"),
                  packet(fixture(matchId="123"),capturedAt="2026-12-12T18:00:00")):
            with self.assertRaises(ValueError):
                reconcile(agenda(fixture()),p)
if __name__=="__main__":
    unittest.main()
