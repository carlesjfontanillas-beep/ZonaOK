"""Regression: WSE scoreboard finals remain visible without inventing match IDs."""
import unittest
from datetime import datetime, timezone

from import_live import recovery_targets, retain_recent_final, sidebar_score
from push_production import exact


class SidebarFinalTests(unittest.TestCase):
    def setUp(self):
        self.fixture = {
            "leagueId": "342", "federation": "WS",
            "iso": "2026-12-12", "time": "21:00",
            "home": "SL BENFICA", "away": "ORKLA BIGUES I RIELLS",
            "matchId": "", "scheduleConfirmed": True,
        }
        self.at = datetime(2026, 12, 12, 22, 30, tzinfo=timezone.utc)

    def test_explicit_final_without_match_id_is_preserved(self):
        row = sidebar_score({"status": "FINAL", "homeScore": 5, "awayScore": 4},
                            self.fixture, self.at)
        self.assertEqual(row["status"], "FINAL")
        self.assertEqual((row["homeScore"], row["awayScore"]), (5, 4))
        self.assertEqual(row["matchId"], "")
        self.assertEqual(row["scoreSource"], "WSE")

    def test_live_and_interval_are_not_false_finals(self):
        for status in ("EN JOC", "PERIOD 2", "DESCANS", "HALF TIME"):
            with self.subTest(status=status):
                row = sidebar_score({"status": status, "homeScore": 2, "awayScore": 2},
                                    self.fixture, self.at)
                self.assertIsNotNone(row)
                self.assertEqual(row["status"], "EN JOC")

    def test_unverified_states_and_invalid_scores_never_publish(self):
        for status, home, away in [
            ("", 5, 4), ("AJORNAT", 5, 4), ("FINALITZAT", 5, 4),
            ("FINAL", -1, 4), ("FINAL", True, 4),
            ("FINAL", "5", 4), ("FINAL", 5, None),
        ]:
            with self.subTest(status=status, home=home, away=away):
                self.assertIsNone(sidebar_score({"status": status, "homeScore": home,
                                                  "awayScore": away},
                                                self.fixture, self.at))

    def test_unidentified_final_remains_eligible_for_official_recovery(self):
        final = sidebar_score({"status": "FINAL", "homeScore": 5, "awayScore": 4},
                              self.fixture, self.at)
        now = datetime(2026, 12, 13, 0, 0, tzinfo=timezone.utc)
        self.assertIn(exact(self.fixture),
                      recovery_targets([self.fixture], [], [final], now))
        verified = dict(final, matchId="3537")
        self.assertNotIn(exact(self.fixture),
                         recovery_targets([self.fixture], [verified], [final], now))

    def test_final_survives_other_matches_but_live_does_not(self):
        final = sidebar_score({"status": "FINAL", "homeScore": 5, "awayScore": 4},
                              self.fixture, self.at)
        playing = sidebar_score({"status": "EN JOC", "homeScore": 5, "awayScore": 4},
                                self.fixture, self.at)
        tomorrow = datetime(2026, 12, 13, 20, 0, tzinfo=timezone.utc)
        self.assertTrue(retain_recent_final(final, tomorrow))
        self.assertFalse(retain_recent_final(playing, tomorrow))
        later = datetime(2026, 12, 16, 20, 0, tzinfo=timezone.utc)
        self.assertFalse(retain_recent_final(final, later))


if __name__ == "__main__":
    unittest.main()
