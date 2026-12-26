import json
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_push_rfep import candidates, events, modal_snapshot, official_team_fouls

FIXTURE={"iso":"2026-12-05","time":"13:00","competition":"OK LIGA IBERDROLA",
         "home":"GENERALI HC PALAU","away":"MARTINELIA MANLLEU","round":"7",
         "leagueId":"3569","matchId":"","scheduleConfirmed":True}
HEADER="""FICHA DETALLE PARTIDO
OK LIGA IBERDROLA - JORNADA 7
05/12/2026 - 13:00
GENERALI HC PALAU
7
0 - 0
PERIODO 2
17:11
4
MARTINELIA MANLLEU
FICHA RESUMEN
ESTADÍSTICAS DEL PARTIDO
0
GOLES
0
7
FALTAS
4
"""
class HEArchiveTest(unittest.TestCase):
    def test_score_zero_and_countdown_are_distinct(self):
        self.assertEqual(modal_snapshot(HEADER,FIXTURE),{"homeScore":0,"awayScore":0,"matchStatus":"EN JOC"})
        self.assertEqual(official_team_fouls(HEADER,[],FIXTURE),{"home":7,"away":4})
    def test_match_identity_is_required(self):
        self.assertIsNone(modal_snapshot(HEADER,{**FIXTURE,"away":"OTHER"}))
        self.assertIsNone(modal_snapshot(HEADER,{**FIXTURE,"time":"14:00"}))
    def test_final(self):
        self.assertEqual(modal_snapshot(HEADER.replace("PERIODO 2","FINAL"),FIXTURE)["matchStatus"],"FINAL")
    def push_events(self, now, live=()):
        with tempfile.TemporaryDirectory() as root:
            agenda, snapshot = Path(root) / "agenda.json", Path(root) / "live.json"
            agenda.write_text(json.dumps({"source": "RFEP", "rows": [FIXTURE]}))
            snapshot.write_text(json.dumps({"source": "RFEP", "rows": list(live)}))
            return events(agenda, snapshot, now=datetime.fromisoformat(now))

    def test_agenda_start_can_recover_one_late_tick_without_idp(self):
        fresh = self.push_events("2026-12-05T12:00:00+00:00")
        late = self.push_events("2026-12-05T12:21:00+00:00")
        self.assertEqual([x["event"] for x in late], ["start"])
        self.assertEqual(late[0]["eventId"], fresh[0]["eventId"])
        self.assertEqual(late[0]["fixture"]["matchId"], "")
        self.assertEqual(self.push_events("2026-12-05T11:59:59+00:00"), [])
        self.assertEqual(self.push_events("2026-12-05T12:31:00+00:00"), [])

    def test_delayed_final_is_eligible_only_with_recent_official_confirmation(self):
        final = {**FIXTURE, "status": "FINAL", "homeScore": 2, "awayScore": 3,
                 "finalDetectedAt": "2026-12-05T14:53:00+00:00"}
        result = self.push_events("2026-12-05T14:56:00+00:00", [final])
        self.assertEqual([x["event"] for x in result], ["finish"])
        self.assertEqual(self.push_events("2026-12-05T15:24:00+00:00", [final]), [])
        self.assertEqual(self.push_events("2026-12-05T14:56:00+00:00",
                                          [{**final, "finalDetectedAt": ""}]), [])
        result = self.push_events("2026-12-05T12:21:00+00:00",
                                  [{**final, "finalDetectedAt": "2026-12-05T12:20:00+00:00"}])
        self.assertEqual([x["event"] for x in result], ["finish"])

    def test_only_visible_he_leagues_are_eligible_for_push(self):
        with tempfile.TemporaryDirectory() as root:
            a,l=Path(root)/"agenda.json",Path(root)/"live.json"
            all_rows=[{**FIXTURE,"leagueId":lid,"home":"HOME "+lid} for lid in ("3568","3569","3574","3575","3571","3572","3573","3592","3593")]
            a.write_text(json.dumps({"source":"RFEP","rows":all_rows}))
            l.write_text(json.dumps({"source":"RFEP","rows":[]}))
            result=events(a,l,now=datetime(2026,12,5,12,0,tzinfo=timezone.utc))
            self.assertEqual({e["fixture"]["leagueId"] for e in result},{"3568","3569","3574","3575"})

    def test_official_confirmed_id_only_for_archive(self):
        with tempfile.TemporaryDirectory() as root:
            a,l=Path(root)/"agenda.json",Path(root)/"live.json"
            a.write_text(json.dumps({"source":"RFEP","rows":[FIXTURE]}))
            l.write_text(json.dumps({"source":"RFEP","rows":[]}))
            now=datetime(2026,12,5,12,30,tzinfo=timezone.utc)
            self.assertEqual(candidates(a,l,now=now)["matches"],[])
            result=candidates(a,l,now=now,archive=True)["matches"]
            self.assertEqual(len(result),1)
            self.assertEqual(result[0]["fixture"]["matchId"],"34659")
            self.assertEqual(candidates(a,l,now=datetime(2026,12,6,12,30,tzinfo=timezone.utc),archive=True)["matches"],[])
