import json
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_push_rfep import candidates, modal_snapshot, official_team_fouls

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
