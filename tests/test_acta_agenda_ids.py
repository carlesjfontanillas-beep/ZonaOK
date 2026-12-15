import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_acta_agenda_ids import link_final_agenda_ids

def row(**extra):
    return {"competition":"ALEVÍ OR 3","home":"Equip A","away":"Equip B","iso":"2026-12-14",
            "time":"17:00","homeScore":0,"awayScore":0,"status":"FINAL",**extra}

class TestAgendaIds(unittest.TestCase):
    def test_existing_verified_hint_links_but_does_not_confirm_acta(self):
        r=row(agendaOfficialLeagueId="4789",agendaOfficialMatchId="152802")
        self.assertEqual(link_final_agenda_ids([r],[r]),1)
        self.assertEqual(r["matchId"],"152802")
        self.assertNotIn("actaState",r)
        self.assertEqual(r["homeScore"],0)

    def test_fresh_results_require_exact_match_and_score(self):
        for changed in ({"away":"different"},{"awayScore":1},{"time":"19:30"},{"status":"EN JOC"}):
            with self.subTest(changed=changed):
                r=row();data=row(agendaOfficialLeagueId="4789",agendaOfficialMatchId="152802",**changed)
                self.assertEqual(link_final_agenda_ids([r],[r],[data]),0)
        r=row();data=row(agendaOfficialLeagueId="4789",agendaOfficialMatchId="152802")
        self.assertEqual(link_final_agenda_ids([r],[r],[data]),1)

    def test_no_assignment_if_fixture_or_id_is_repeated_or_not_hc(self):
        data=row(agendaOfficialLeagueId="4789",agendaOfficialMatchId="152802")
        for r,other in ((row(),row()),(row(),row(leagueId="4789",matchId="152802",away="Other"))):
            self.assertEqual(link_final_agenda_ids([r,other],[r],[data]),0)
        r=row(source="HE")
        self.assertEqual(link_final_agenda_ids([r],[r],[data]),0)
