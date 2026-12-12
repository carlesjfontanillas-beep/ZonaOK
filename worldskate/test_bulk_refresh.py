import unittest
from bulk_refresh import merge_calendar, ensure_complete
from initial_queue import scope_tasks

def fixture(**updates):
    return {"leagueId":"342","matchId":"123","home":"BARÇA","away":"CP CALAFELL",
            "iso":"2026-12-12","time":"19:30","status":"","startAt":"2026-12-12T19:30:00+01:00",**updates}

class BulkTests(unittest.TestCase):
    def test_scoped_recovery(self):
        tasks=[{"kind":"profile","league":"342"},{"kind":"roster","league":"339"},
               {"kind":"official-report","league":"342"},{"kind":"stats","league":"342"}]
        self.assertEqual(scope_tasks(tasks,"jugadors","342"),tasks[:1])
        self.assertEqual(scope_tasks(tasks,"actes","342"),tasks[2:3])
        self.assertEqual(len(scope_tasks(tasks,"all")),4)
    def test_keep_existing_id_and_video(self):
        a=fixture(videoUrl="https://www.youtube.com/watch?v=abcdefghijk")
        b=fixture(matchId="",videoUrl="")
        self.assertEqual(merge_calendar([a],[b])[0]["matchId"],"123")
        self.assertEqual(merge_calendar([a],[b])[0]["videoUrl"],a["videoUrl"])
    def test_no_loss_on_partial_or_conflict(self):
        a=fixture()
        for b in ([],[fixture(matchId="321")],[fixture(away="OTHER")]):
            with self.assertRaises(ValueError):
                merge_calendar([a],b)
    def test_schedule_change_removes_unverified_start_at(self):
        r=merge_calendar([fixture()],[fixture(time="20:00")])[0]
        self.assertNotIn("startAt",r)
    def test_full_refresh_preserves_verified_membership(self):
        p={"teamId":"1","playerId":"2"}
        ensure_complete("stats",[p],[p,{"teamId":"1","playerId":"3"}])
        with self.assertRaises(ValueError):
            ensure_complete("stats",[p],[{"teamId":"1","playerId":"3"}])
    def test_existing_final_is_preserved(self):
        a=fixture(status="FINAL",homeScore=4,awayScore=2)
        b=fixture(homeScore=None,awayScore=None)
        r=merge_calendar([a],[b])[0]
        self.assertEqual((r["status"],r["homeScore"],r["awayScore"]),("FINAL",4,2))
if __name__=="__main__":
    unittest.main()
