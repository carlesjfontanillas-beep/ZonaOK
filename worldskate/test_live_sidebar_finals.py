"""Regression: WSE scoreboard finals remain visible without inventing match IDs."""
import json
import unittest
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from import_live import promote_cached_finals, recovery_targets, retain_recent_final, sidebar_score
from initial_queue import reuse_verified_final
from push_production import exact, has_unconsolidated_final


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


    def test_existing_verified_final_merger_preserves_other_results(self):
        fixture = dict(self.fixture, matchId="3540")
        final = dict(
            sidebar_score({"status": "FINAL", "homeScore": 5, "awayScore": 4},
                          fixture, self.at),
            actaUrl="https://www.wse.sidgad.com/?liga=342&vista=calendar&partido=3540",
        )
        other = dict(fixture, leagueId="351", matchId="3444",
                     home="JUVENTUDE PACENSE", away="UD OLIVEIRENSE",
                     homeScore=4, awayScore=4, status="FINAL",
                     scoreUpdatedAt=self.at.isoformat(), scoreSource="WSE")
        with TemporaryDirectory() as folder, patch("initial_queue.ROOT", Path(folder)):
            for name, rows in (("agenda", [fixture]), ("directe", [final]),
                               ("resultats", [other])):
                Path(folder, name + ".json").write_text(json.dumps({
                    "source": "WSE", "federation": "WS",
                    "capturedAt": self.at.isoformat(), "rows": rows,
                }), encoding="utf-8")
            self.assertTrue(reuse_verified_final({"league": "342", "id": "3540"}))
            doc = json.loads(Path(folder, "resultats.json").read_text(encoding="utf-8"))
            self.assertEqual(len(doc["rows"]), 2)
            self.assertTrue(any(r["leagueId"] == "342" and r["matchId"] == "3540"
                                and r["homeScore"] == 5 and r["awayScore"] == 4
                                for r in doc["rows"]))
            self.assertIn(other, doc["rows"])
            self.assertTrue(reuse_verified_final({"league": "342", "id": "3540"}))
            doc = json.loads(Path(folder, "resultats.json").read_text(encoding="utf-8"))
            self.assertEqual(len(doc["rows"]), 2)

    def test_completed_live_card_consolidates_without_browser(self):
        fixture = dict(self.fixture, matchId="3540")
        final = dict(
            sidebar_score({"status": "FINAL", "homeScore": 5, "awayScore": 4},
                          fixture, self.at),
            actaUrl="https://www.wse.sidgad.com/?liga=342&vista=calendar&partido=3540",
        )
        with TemporaryDirectory() as folder, patch("initial_queue.ROOT", Path(folder)), patch("import_live.ROOT", Path(folder)):
            for name, rows in (("agenda", [fixture]), ("directe", [final]), ("resultats", [])):
                Path(folder, name + ".json").write_text(json.dumps({
                    "source": "WSE", "federation": "WS",
                    "capturedAt": self.at.isoformat(), "rows": rows,
                }), encoding="utf-8")
            self.assertTrue(has_unconsolidated_final([fixture], [], [final], self.at))
            self.assertEqual(promote_cached_finals(self.at), 1)
            rows = json.loads(Path(folder, "resultats.json").read_text(encoding="utf-8"))["rows"]
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["matchId"], "3540")
            self.assertFalse(has_unconsolidated_final([fixture], rows, [final], self.at))
            self.assertEqual(promote_cached_finals(self.at), 0)

if __name__ == "__main__":
    unittest.main()
