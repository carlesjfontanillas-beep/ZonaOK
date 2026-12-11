import unittest
from datetime import datetime, timedelta, timezone
from bootstrap import official_url, asset_url, window, LEAGUES
from capture import check_calendar

class WSBootstrapTests(unittest.TestCase):
    def test_leagues(self):
        self.assertEqual(set(LEAGUES), {"339","342","351","352"})
        self.assertIn("liga=339", official_url("339","calendar"))
        with self.assertRaises(ValueError):
            official_url("3568","calendar")

    def test_assets(self):
        for suffix in ("60.png","60_1.png","60_3.webp"):
            url = "https://sidgad.cloud/worldskate/images/logos_clubes/" + suffix
            self.assertEqual(asset_url(url), url)
        with self.assertRaises(ValueError):
            asset_url("https://sidgad.cloud/rfep/images/logos_clubes/60.png")

    def test_window(self):
        start = datetime(2026,12,11,19,tzinfo=timezone.utc)
        row = {"leagueId":"339","scheduleConfirmed":True,"startAt":start.isoformat()}
        self.assertFalse(window([],start))
        self.assertFalse(window([row],start-timedelta(minutes=61)))
        self.assertTrue(window([row],start-timedelta(hours=1)))
        self.assertTrue(window([row],start))
        self.assertFalse(window([row],start+timedelta(hours=3)))
        final = start+timedelta(minutes=90)
        row["finalDetectedAt"] = final.isoformat()
        self.assertTrue(window([row],final+timedelta(minutes=59)))
        self.assertFalse(window([row],final+timedelta(hours=1)))
        row["scheduleConfirmed"] = False
        self.assertFalse(window([row],start))

    def test_calendar(self):
        row = {"leagueId":"339","home":"A","away":"B","round":"1"}
        self.assertTrue(check_calendar({"rows":[row]},"339"))
        self.assertFalse(check_calendar({"rows":[row,row]},"339"))
        self.assertFalse(check_calendar({"rows":[row]},"342"))
        self.assertFalse(check_calendar({"rows":[]},"339"))
        self.assertFalse(check_calendar({"rows":[row],"ambiguousIds":1},"339"))

if __name__ == "__main__":
    unittest.main()
