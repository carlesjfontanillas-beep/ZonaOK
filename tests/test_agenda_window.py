from datetime import date
import unittest
from scripts.zonaok_agenda_window import make_window

class WindowTests(unittest.TestCase):
    def test_calendar_boundaries_and_original_fields(self):
        rows = [{"iso": d, "home": "Barça", "away":"Sant Celoni", "homeScore": 4,
                 "awayScore": 2, "status": "FINAL", "officialMatchId": "1234"}
                for d in ("2026-12-06", "2026-12-07", "2026-12-14", "2026-12-27", "2026-12-28")]
        rows.append({"iso":"", "home":"Historic", "away":"No time"})
        packet = {"schema": "zonaok-partits-total-v1", "season": "2026/27",
                  "updatedAt": "2026-12-14T16:00:00Z", "matches": rows}
        result = make_window(packet, date(2026, 12, 14))
        self.assertEqual(result["coverage"], {"start": "2026-12-07", "end":"2026-12-27"})
        self.assertEqual(result["matches"], rows[1:4])
        self.assertIn("Historic", result["hcTeamNames"])
        self.assertEqual(packet["matches"], rows)
    def test_new_year_and_invalid_archive(self):
        p = {"schema": "zonaok-partits-total-v1", "matches": []}
        self.assertEqual(make_window(p, date(2027, 1, 1))["coverage"], {"start":"2026-12-21", "end":"2027-01-10"})
        with self.assertRaises(ValueError):
            make_window({"matches":[]},date(2026,12,14))

if __name__ == "__main__":
    unittest.main()
