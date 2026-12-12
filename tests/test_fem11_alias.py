import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_fecapa_unificat import same_fixture
from zonaok_deduplicar_partits import deduplicate
from zonaok_agenda_daily import pair

class Fem11Alias(unittest.TestCase):
    def test_confirmed_alias_and_scope(self):
        a=dict(iso="2026-12-12",time="10:00",competition="FEM 11 PLATA",home="CLUB PATI CUBELLES",away="IGUALADA FEMENÍ HCP",homeScore=None,awayScore=None)
        b={**a,"away":"ËSC IGUALADA FEMENÍ HCP"}
        self.assertTrue(same_fixture(a,b))
        self.assertEqual(pair(a),pair(b))
        rows,report=deduplicate([a,b])
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["away"],a["away"])
        self.assertEqual(report["removed"],1)
        self.assertFalse(same_fixture({**a,"competition":"FEM 11 OR"},{**b,"competition":"FEM 11 OR"}))
    def test_conflicting_official_ids_not_merged(self):
        a=dict(iso="2026-12-12",time="10:00",competition="FEM 11 PLATA",home="CLUB PATI CUBELLES",away="IGUALADA FEMENÍ HCP",leagueId="4807",matchId="159755")
        b={**a,"away":"ESC IGUALADA FEMENÍ HCP","matchId":"159756"}
        self.assertEqual(len(deduplicate([a,b])[0]),2)
