import sys
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import zonaok_match_cycle as cycle

def local(day, hour, minute=0):
    return datetime.fromisoformat(f"{day}T{hour:02d}:{minute:02d}:00").replace(tzinfo=cycle.MADRID)

class AdaptiveCycle(unittest.TestCase):
    def test_windows_cet_and_cest(self):
        for day in ("2026-12-07", "2027-07-07"):
            match = {"iso": day, "time": "20:30", "status": "PREVIA"}
            for hour, minute, expected in [(18, 29, "idle"), (18, 30, "prepare"),
                                          (19, 29, "prepare"), (19, 30, "live"),
                                          (23, 29, "live"), (23, 30, "idle")]:
                self.assertEqual(cycle.daily_phase([match], {}, local(day,hour,minute)), expected)
    def test_final_and_no_match(self):
        day = "2026-12-07"
        match = {"iso": day, "time": "20:30", "status": "FINAL",
                 "finalDetectedAt": local(day,22,10).isoformat()}
        self.assertEqual(cycle.daily_phase([match], {}, local("2026-12-08",0,9)), "live")
        self.assertEqual(cycle.daily_phase([match], {}, local("2026-12-08",0,10)), "idle")
        self.assertEqual(cycle.daily_phase([], {}, local(day,20)), "idle")
        self.assertEqual(cycle.daily_phase([{**match,"status":"AJORNAT"}],{},local(day,20)), "idle")
    def test_access_hold(self):
        with patch.object(cycle,"document",return_value={"accessHold":True}), patch.object(cycle,"sport_phase",return_value="live"):
            self.assertFalse(cycle.sport_window("he",local("2026-12-07",20)))
            self.assertTrue(cycle.sport_window("hc",local("2026-12-07",20)))
    def test_no_import_during_idle_or_preparation(self):
        for slot in ("idle","prepare"):
            with patch.object(cycle,"sport_phase",return_value=slot), patch.object(cycle,"runs",return_value=[]), patch.object(cycle,"document",return_value={}), patch.object(cycle,"launch") as launch:
                cycle.clock(slot,local("2026-12-07",17))
                launch.assert_not_called()
    def test_no_import_while_night_worker_active(self):
        with patch.object(cycle,"sport_phase",return_value="live"), patch.object(cycle,"sport_window",return_value=True), patch.object(cycle,"nocturn_worker_active",return_value=True), patch.object(cycle,"launch") as launch:
            cycle.clock("live",local("2026-12-07",5))
            launch.assert_not_called()
    def test_cadence(self):
        self.assertEqual(cycle.CADENCE["hc"],5)
        self.assertEqual(cycle.CADENCE["he"],5)

if __name__ == "__main__":
    unittest.main()
