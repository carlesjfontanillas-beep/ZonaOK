import os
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
    def test_hc_push_only_from_kickoff_to_closing_delivery(self):
        day = "2026-12-12"
        fixture = {"iso": day, "time": "22:00", "status": "PREVIA", "scheduleConfirmed": True}
        self.assertFalse(cycle.hc_push_window([fixture], local(day,21,59)))
        self.assertTrue(cycle.hc_push_window([fixture], local(day,22,0)))
        self.assertTrue(cycle.hc_push_window([fixture], local("2026-12-13",0,10)))
        self.assertFalse(cycle.hc_push_window([fixture], local("2026-12-13",0,15)))
        self.assertFalse(cycle.hc_push_window([], local(day,22,0)))
        self.assertFalse(cycle.hc_push_window([dict(fixture,status="AJORNAT")], local(day,22,0)))
        self.assertFalse(cycle.hc_push_window([dict(fixture,timeProvisional=True)], local(day,22,0)))

    def test_hc_capture_by_competition(self):
        day = "2026-12-12"
        ordinary = {"iso": day, "time": "20:00", "competition": "ALEVI OR", "status": "PREVIA"}
        nacional = dict(ordinary, leagueId="4774")
        for hour, minute, expected in [(19, 0, (False, False)), (20, 0, (False, False)),
                                       (20, 44, (False, False)), (20, 45, (True, False)),
                                       (21, 0, (True, False)),
                                       (22, 59, (True, False)), (23, 0, (False, False))]:
            self.assertEqual(cycle.hc_capture_due([ordinary], local(day, hour, minute)), expected)
        self.assertEqual(cycle.hc_capture_due([nacional], local(day, 19, 44)), (False, False))
        self.assertEqual(cycle.hc_capture_due([nacional], local(day, 19, 45)), (True, True))
        self.assertEqual(cycle.hc_capture_due([dict(nacional, status="AJORNAT")], local(day, 20)), (False, False))
        self.assertEqual(cycle.hc_capture_due([dict(ordinary, status="FINAL", homeScore=2, awayScore=1)], local(day, 21)), (False, False))

    def test_hc_agenda_recovery(self):
        now = local("2026-12-12", 8)
        report = {"schema": "zonaok-agenda-daily-report-v1", "sourceRows": 100,
                  "capturedAt": local("2026-12-11", 5).isoformat()}
        for fixtures, expected in [
            ([{"iso": "2026-12-12", "time": "13:00"}], True),
            ([{"iso": "2026-12-12", "time": "10:30"}], False),
            ([{"iso": "2026-12-12", "time": "08:15"}], False),
            ([], False),
        ]:
            with patch.object(cycle.Path, "exists", return_value=False), patch.object(cycle, "document", return_value=report), patch.object(cycle, "read_rows", return_value=fixtures):
                self.assertEqual(cycle.hc_agenda_recovery_due(now), expected)
        with patch.object(cycle.Path, "exists", return_value=False), patch.object(cycle, "document", return_value=dict(report, capturedAt=now.isoformat())):
            self.assertFalse(cycle.hc_agenda_recovery_due(now))

    def test_hc_agenda_rechecks_stale_daily_capture_before_matches(self):
        day = "2026-12-14"
        old = {"schema": "zonaok-agenda-daily-report-v1", "sourceRows": 12148,
               "capturedAt": local(day, 5, 4).isoformat()}
        vet = {"iso": day, "time": "18:30", "competition": "LCV GRUP A"}
        with patch.object(cycle.Path, "exists", return_value=False), patch.object(cycle, "document", return_value=old):
            with patch.object(cycle, "read_rows", return_value=[vet]):
                self.assertFalse(cycle.hc_agenda_recovery_due(local(day, 12)))
                self.assertTrue(cycle.hc_agenda_recovery_due(local(day, 14, 51)))
                self.assertFalse(cycle.hc_agenda_recovery_due(local(day, 15, 51)))
                self.assertFalse(cycle.hc_agenda_recovery_due(local(day, 20)))
            with patch.object(cycle, "read_rows", return_value=[dict(vet, status="AJORNAT")]):
                self.assertFalse(cycle.hc_agenda_recovery_due(local(day, 14, 51)))
            active={"iso": day, "time": "14:00"}
            with patch.object(cycle, "read_rows", return_value=[vet,active]):
                self.assertFalse(cycle.hc_agenda_recovery_due(local(day, 14, 51)))
        fresh=dict(old,capturedAt=local(day,14,40).isoformat())
        with patch.object(cycle.Path, "exists", return_value=False), patch.object(cycle, "document", return_value=fresh), patch.object(cycle, "read_rows", return_value=[vet]):
            self.assertFalse(cycle.hc_agenda_recovery_due(local(day, 14, 51)))
        with patch.object(cycle.Path, "exists", return_value=True):
            self.assertFalse(cycle.hc_agenda_recovery_due(local(day, 14, 51)))

    def test_supervisor_recovers_agenda_only_without_active_or_recent_run(self):
        day = "2026-12-14"
        now = local(day, 14, 51)
        pending = {"status": "in_progress", "event":"schedule",
                   "created_at": local(day,14,20).isoformat()}
        recent = {"status":"completed","event":"workflow_dispatch",
                  "created_at":local(day,14,10).isoformat()}
        for history, expected in (([],True),([pending],False),([recent],False)):
            with patch.object(cycle,"hc_agenda_recovery_due",return_value=True), patch.object(cycle,"runs",return_value=history), patch.object(cycle,"dispatch") as dispatch:
                self.assertEqual(cycle.recover_hc_agenda(now),expected)
                if expected:
                    dispatch.assert_called_once_with("zonaok-hc-agenda-recovery.yml")
                else:
                    dispatch.assert_not_called()
        with patch.object(cycle,"hc_agenda_recovery_due",return_value=False), patch.object(cycle,"runs") as runs:
            self.assertFalse(cycle.recover_hc_agenda(now))
            runs.assert_not_called()

    def test_ws_postmatch_due(self):
        now = local("2026-12-12", 20)
        row = {"leagueId": "342", "matchId": "123", "status": "FINAL",
               "scoreSource": "WSE", "scoreUpdatedAt": now.isoformat()}
        for results, live, expected in [([], [row], True), ([row], [row], False),
                                        ([], [dict(row, status="EN JOC")], False)]:
            with patch.object(cycle.Path, "is_file", return_value=False), \
                 patch.object(cycle, "document", side_effect=[{"rows": results}, {"rows": live}]):
                self.assertEqual(cycle.ws_postmatch_due(now), expected)

    def test_ws_data_wakes_for_a_consolidated_final_until_its_table_is_refreshed(self):
        now = local("2026-12-12", 20)
        row = {"leagueId": "342", "matchId": "123", "status": "FINAL",
               "homeScore": 4, "awayScore": 2, "scoreSource": "WSE",
               "scoreUpdatedAt": now.isoformat()}
        for captured, expected in [("2026-12-12T10:00:00+00:00", True), (now.isoformat(), False)]:
            docs = {"ws/resultats.json": {"rows": [row]}, "ws/directe.json": {"rows": [row]},
                    Path("ws/classificacions.json"): {"capturedByLeague": {"342": captured}},
                    Path("ws/auto-estat.json"): {}}
            with patch.object(cycle.Path, "is_file", return_value=True), \
                    patch.object(cycle, "document", side_effect=docs.__getitem__):
                self.assertEqual(cycle.ws_postmatch_due(now), expected)

    def test_ws_phase_uses_official_window(self):
        for active in (False, True):
            with patch.object(cycle, "ws_window", return_value=active):
                self.assertEqual(cycle.sport_phase("ws", local("2026-12-12", 20)), "live" if active else "idle")

    def test_access_hold(self):
        with patch.object(cycle,"document",return_value={"accessHold":True}), patch.object(cycle,"sport_phase",return_value="live"):
            self.assertFalse(cycle.sport_window("he",local("2026-12-07",20)))
            self.assertTrue(cycle.sport_window("hc",local("2026-12-07",20)))
    def test_no_import_during_idle_or_preparation(self):
        for slot in ("idle","prepare"):
            with patch.object(cycle,"sport_phase",return_value=slot), patch.object(cycle,"runs",return_value=[]), patch.object(cycle,"document",return_value={}), patch.object(cycle,"launch") as launch:
                cycle.clock(slot,local("2026-12-07",17))
                launch.assert_not_called()
    def test_clock_ordinary_hc_waits_for_score_without_delaying_push(self):
        day="2026-12-15"
        row={"iso":day,"time":"20:00","competition":"ALEVI OR","status":"PREVIA"}
        with patch.object(cycle,"safe_phase",side_effect=lambda sport, now: "live" if sport=="hc" else "idle"), \
             patch.object(cycle,"safe_window",return_value=True), patch.object(cycle,"read_rows",return_value=[row]), \
             patch.object(cycle,"nocturn_worker_active",return_value=False), patch.object(cycle,"report_freshness"), \
             patch.object(cycle,"stale_targets",side_effect=lambda windows,now:[k for k,v in windows.items() if v]), \
             patch.object(cycle,"launch") as launch:
            cycle.clock("live",local(day,20,44))
            launch.assert_called_once_with("push")
            launch.reset_mock()
            cycle.clock("live",local(day,20,45))
            self.assertEqual({call.args[0] for call in launch.call_args_list},{"hc","push"})

    def test_completed_live_run_does_not_repeat_the_priority_acta_request(self):
        with patch.object(sys,"argv",["match_cycle","coordinate","--imports-only"]), \
             patch.dict(os.environ,{"GITHUB_EVENT_NAME":"workflow_run","IMPORT_WORKFLOW":"ZonaOK - HC Import Live"}), \
             patch.object(cycle,"sport_window",side_effect=lambda sport,now:sport=="hc"), \
             patch.object(cycle,"safe_window",return_value=False), patch.object(cycle,"nocturn_worker_active",return_value=False), \
             patch.object(cycle,"hc_score_capture_due",return_value=False), patch.object(cycle,"hc_postmatch_work",return_value=True), \
             patch.object(cycle,"ws_postmatch_due",return_value=False), patch.object(cycle.Path,"exists",return_value=False), \
             patch.object(cycle,"report_freshness"), patch.object(cycle,"document",return_value={}), \
             patch.object(cycle,"stale_targets",return_value=[]) as stale, patch.object(cycle,"launch") as launch:
            cycle.main()
        self.assertTrue(stale.call_args.args[0]["hc_data"])
        launch.assert_not_called()

    def test_supervisor_does_not_queue_an_acta_worker_alongside_active_hc_data(self):
        for history in ([{"status":"in_progress"}], [{"status":"queued"}], []):
            with patch.object(cycle,"runs",return_value=history), patch.object(cycle,"dispatch") as dispatch:
                cycle.launch("hc_data")
                if history:
                    dispatch.assert_not_called()
                else:
                    dispatch.assert_called_once_with("zonaok-hc-data.yml",{"repair_only":"true"})

    def test_backup_clock_recovers_push_for_either_sport(self):
        for active in ("hc", "he", "ws"):
            for held in (False, True):
                with self.subTest(active=active, held=held), \
                     patch.object(cycle, "sport_phase", side_effect=lambda sport, now: "live" if sport == active else "idle"), \
                     patch.object(cycle, "he_access_held", return_value=held), \
                     patch.object(cycle, "nocturn_worker_active", return_value=False), \
                     patch.object(cycle, "report_freshness"), \
                     patch.object(cycle, "stale_targets", return_value=["push"]) as targets, \
                     patch.object(cycle, "launch") as launch:
                    cycle.clock("live", local("2026-12-07", 20))
                    self.assertTrue(targets.call_args.args[0]["push"])
                    self.assertEqual(targets.call_args.args[0]["he"], active == "he" and not held)
                    self.assertEqual(targets.call_args.args[0]["ws"], active == "ws")
                    launch.assert_called_once_with("push")

    def test_clock_isolates_broken_agenda(self):
        def phase(sport, now):
            if sport == "hc":
                raise ValueError("invalid HC agenda")
            return "live"
        with patch.object(cycle, "sport_phase", side_effect=phase), \
             patch.object(cycle, "sport_window", return_value=True), \
             patch.object(cycle, "nocturn_worker_active", return_value=False), \
             patch.object(cycle, "report_freshness"), \
             patch.object(cycle, "stale_targets", return_value=["he", "ws"]) as targets, \
             patch.object(cycle, "launch") as launch:
            cycle.clock("live", local("2026-12-12", 20))
            self.assertFalse(targets.call_args.args[0]["hc"])
            self.assertTrue(targets.call_args.args[0]["he"])
            self.assertTrue(targets.call_args.args[0]["ws"])
            self.assertEqual([c.args[0] for c in launch.call_args_list], ["he", "ws"])

    def test_clock_dispatch_failure_does_not_block_other_lanes(self):
        with patch.object(cycle, "sport_phase", return_value="live"), \
             patch.object(cycle, "sport_window", return_value=True), \
             patch.object(cycle, "nocturn_worker_active", return_value=False), \
             patch.object(cycle, "report_freshness"), \
             patch.object(cycle, "stale_targets", return_value=["hc", "he", "ws"]), \
             patch.object(cycle, "launch", side_effect=[OSError("HC dispatch"), None, None]) as launch:
            with self.assertRaises(RuntimeError):
                cycle.clock("live", local("2026-12-12", 20))
            self.assertEqual([c.args[0] for c in launch.call_args_list], ["hc", "he", "ws"])

    def test_no_import_while_night_worker_active(self):
        with patch.object(cycle,"sport_phase",return_value="live"), patch.object(cycle,"sport_window",return_value=True), patch.object(cycle,"nocturn_worker_active",side_effect=lambda now,sport:sport=="hc"), patch.object(cycle,"report_freshness"), patch.object(cycle,"stale_targets",side_effect=lambda windows,now:[k for k,v in windows.items() if v]), patch.object(cycle,"launch") as launch:
            cycle.clock("live",local("2026-12-07",5))
            self.assertEqual([c.args[0] for c in launch.call_args_list],["he","ws","push"])
    def test_shared_hold_and_verified_restoration(self):
        hold={"accessHold":True,"holdAt":"2026-12-07T22:28:32+00:00"}
        old={"accessHold":False,"accessRestoredAt":"2026-12-07T22:22:54+00:00"}
        new={"accessHold":False,"accessRestoredAt":"2026-12-08T10:00:00+00:00"}
        with patch.object(cycle.Path,"exists",return_value=True):
            for first,second,expected in [(old,hold,True),(hold,old,True),(new,hold,False),(hold,new,False),(new,{"accessHold":True},True)]:
                with patch.object(cycle,"document",side_effect=[first,second]):
                    self.assertEqual(cycle.he_access_held(),expected)
    def test_he_lanes_are_serial(self):
        with patch.object(cycle,"runs",side_effect=[[],[{"status":"in_progress"}]]), patch.object(cycle,"dispatch") as dispatch:
            cycle.launch("he_data")
            dispatch.assert_not_called()
        with patch.object(cycle,"runs",side_effect=[[],[]]), patch.object(cycle,"dispatch") as dispatch:
            cycle.launch("he")
            dispatch.assert_called_once()
    def test_cadence(self):
        self.assertEqual(cycle.CADENCE["hc"],5)
        self.assertEqual(cycle.CADENCE["he"],15)
        self.assertEqual(cycle.CADENCE["ws"],15)
        self.assertEqual(cycle.CADENCE["push"],5)

    def test_fallback_skips_active_or_recent_turn(self):
        now = local("2026-12-12", 20)
        for sport in ("hc", "he", "ws"):
            for history, expected in [
                ([{"status": "in_progress", "id": 99}], False),
                ([{"status": "completed", "conclusion": "success", "id": 99,
                   "run_started_at": local("2026-12-12", 19, 58).isoformat()}], False),
                ([{"status": "completed", "conclusion": "success", "id": 99,
                   "run_started_at": local("2026-12-12", 19, 54).isoformat()}], sport == "hc"),
            ]:
                with patch.object(cycle, "runs", return_value=history):
                    self.assertEqual(cycle.scheduled_fallback_due(sport, now), expected)

    def test_stale_successor_does_not_block(self):
        now=local("2026-12-08",20)
        stale={"id":1,"status":"queued","created_at":local("2026-12-07",20).isoformat()}
        fresh={"id":2,"status":"queued","created_at":local("2026-12-08",19,58).isoformat()}
        self.assertFalse(cycle.fresh_successor(stale, "3", now))
        self.assertTrue(cycle.fresh_successor(fresh, "3", now))
        self.assertFalse(cycle.fresh_successor(fresh, "2", now))

class IsolatedHcPush(unittest.TestCase):
    def setUp(self):
        self.now=datetime.fromisoformat("2026-12-16T21:01:16+00:00")
        self.fixture={"iso":"2026-12-16","time":"22:00","status":"Programat"}
        self.history=[{"id":49901884086,"run_attempt":1,"status":"completed","conclusion":"failure",
                       "run_started_at":"2026-12-16T20:51:25+00:00"},
                      {"id":49899871768,"run_attempt":1,"status":"completed","conclusion":"failure",
                       "run_started_at":"2026-12-16T20:41:17+00:00"}]
        self.jobs=[{"name":"avisos","conclusion":"success"},
                   {"name":"ZonaOK Push WS","conclusion":"success"},
                   {"name":"avisos-he","conclusion":"failure","steps":[
                    {"name":"Enviar avisos RFEP pel Worker compartit","conclusion":"success"},
                    {"name":"Enviar incidències HE pel Worker compartit","conclusion":"failure"}]}]

    def targets(self, fixtures=None):
        with patch.object(cycle,"runs",return_value=self.history), patch.object(cycle,"read_rows",return_value=fixtures or [self.fixture]), patch.object(cycle,"api",return_value={"jobs":self.jobs}) as api:
            return cycle.stale_targets({"push":True},self.now),api.call_count

    def test_dec16_replay_is_hc_only(self):
        self.assertEqual(self.targets(),(["push_hc"],2))
        with patch.object(cycle,"runs",return_value=[]), patch.object(cycle,"dispatch") as dispatch:
            cycle.launch("push_hc")
            dispatch.assert_called_once_with("zonaok-push-events.yml",{
                "test_scenario":"scheduled_now","event_source":"directe",
                "match_cycle_only":"true","hc_only":"true"})

    def test_keeps_cooldown_without_fresh_eligible_kickoff(self):
        for changed in ({"time":"21:50"},{"time":"22:05"},{"status":"AJORNAT"},
                        {"status":"FINAL"},{"scheduleConfirmed":False}):
            with self.subTest(changed=changed):
                self.assertEqual(self.targets([{**self.fixture,**changed}]),([],0))

    def test_does_not_override_hc_ws_or_other_he_failure(self):
        for index in (0,1):
            with self.subTest(index=index):
                self.jobs[index]["conclusion"]="failure"
                self.assertEqual(self.targets(),([],1))
                self.jobs[index]["conclusion"]="success"
        self.jobs[2]["steps"][0]["conclusion"]="failure"
        self.assertEqual(self.targets(),([],1))

    def test_active_shared_run_is_never_duplicated(self):
        self.history.insert(0,{"id":1,"status":"queued"})
        self.assertEqual(self.targets(),([],0))

    def test_cannot_bypass_cooldown_without_job_evidence(self):
        with patch.object(cycle,"runs",return_value=self.history), patch.object(cycle,"read_rows",return_value=[self.fixture]), patch.object(cycle,"api",side_effect=OSError):
            self.assertEqual(cycle.stale_targets({"push":True},self.now),[])

if __name__ == "__main__":
    unittest.main()
