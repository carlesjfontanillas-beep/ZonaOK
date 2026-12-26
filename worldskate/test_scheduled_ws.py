"""Offline-only checks for the normal WS import entry points."""
import unittest
from datetime import datetime, timedelta, timezone
from bootstrap import LEAGUES
from import_live import agenda_due, live_due
from postmatch import recent_details_due
from push_production import exact

class ScheduledWS(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026,12,28,19,0,tzinfo=timezone.utc)
        self.fixture = dict(leagueId=LEAGUES[0], federation="WS", home="A", away="B",
                            iso="2026-12-28", time="20:00", matchId="1", scheduleConfirmed=True)
        self.final = dict(self.fixture, status="FINAL", homeScore=0, awayScore=0,
                          scoreSource="WSE", scoreUpdatedAt=self.now.isoformat())

    def test_confirmed_match_window(self):
        self.assertFalse(live_due(self.now-timedelta(seconds=1),[self.fixture],[]))
        self.assertIn(exact(self.fixture), live_due(self.now,[self.fixture],[]))
        self.assertIn(exact(self.fixture), live_due(self.now+timedelta(minutes=119),[self.fixture],[]))
        self.assertIn(exact(self.fixture), live_due(self.now+timedelta(hours=2,minutes=2),[self.fixture],[]))
        self.assertFalse(live_due(self.now+timedelta(hours=2,minutes=15),[self.fixture],[]))
        self.assertFalse(live_due(self.now,[dict(self.fixture,scheduleConfirmed=False)],[]))
        self.assertFalse(live_due(self.now,[self.fixture],[self.final]))

    def test_refusal_holds_until_explicit_review(self):
        from unittest.mock import patch
        from tempfile import TemporaryDirectory
        from pathlib import Path
        from types import SimpleNamespace
        import access_hold
        with TemporaryDirectory() as work, patch.object(access_hold,"ROOT",Path(work)):
            self.assertFalse(access_hold.held())
            with self.assertRaises(access_hold.AccessHeld):
                access_hold.check_response(SimpleNamespace(status=403))
            self.assertTrue(access_hold.held())
            with self.assertRaises(access_hold.AccessHeld):
                access_hold.require_access()

    def test_daily_madrid_agenda(self):
        all_today = {"dailyVerifiedByLeague": {k:self.now.isoformat() for k in LEAGUES}}
        self.assertFalse(agenda_due(self.now, all_today))
        self.assertEqual(agenda_due(self.now+timedelta(days=1),all_today), list(LEAGUES))
        del all_today["dailyVerifiedByLeague"][LEAGUES[0]]
        self.assertEqual(agenda_due(self.now, all_today), [LEAGUES[0]])

    def test_detail_and_report_due_only_for_recent_verified_result(self):
        row={"leagueId":LEAGUES[0],"matchId":"1","capturedAt":self.now.isoformat()}
        saved={"rows":[row]}; missing={"rows":[]}; result={"rows":[self.final]}
        self.assertTrue(recent_details_due(result,missing,saved,saved,{},self.now))
        self.assertTrue(recent_details_due(result,saved,saved,missing,{},self.now))
        self.assertFalse(recent_details_due(result,saved,saved,saved,{},self.now))
        self.assertFalse(recent_details_due(result,missing,missing,missing,{},self.now+timedelta(days=3)))

if __name__ == "__main__":
    unittest.main()
