import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_score_authority import official_total, protected, needs_review, report_score
class TestScoreAuthority(unittest.TestCase):
    def details(self,score,goals=None):
        d={"source":"FECAPA","periods":[{"period":"TOTAL","score":score}]}
        if goals is not None:d["teamStats"]={"GOLS":dict(zip(("home","away"),map(str,goals)))}
        return d
    def test_valid_and_zero(self):
        self.assertEqual(official_total(self.details("2-1",(2,1))),(2,1))
        self.assertEqual(official_total(self.details("0-0",(0,0))),(0,0))
    def test_mismatch_and_absent(self):
        self.assertIsNone(official_total(self.details("1-5",(1,12))))
        self.assertIsNone(official_total({}))
        self.assertIsNone(official_total(self.details("invalid")))
    def test_review_and_protection(self):
        row={"homeScore":1,"awayScore":12,"actaState":"available"}
        evidence={"status":"verified","details":self.details("1-5")}
        self.assertTrue(needs_review(row,evidence))
        row.update(homeScore=0,awayScore=0)
        self.assertTrue(needs_review(row,{}))
        row["scoreSource"]="FECAPA:acta_oficial"
        self.assertTrue(protected(row))
        self.assertFalse(needs_review(row,evidence))

    def test_explicit_report_wins_over_printed_total_and_goals_must_agree(self):
        for before, score in (((0,0),(6,2)),((0,1),(1,3)),((0,0),(1,5)),((0,3),(0,5)),((2,0),(5,2)),((0,0),(2,3))):
            details=self.details(f"{before[0]}-{before[1]}",score)
            details["officialReportScore"]=list(score)
            self.assertEqual(official_total(details),score)
            details["teamStats"]["GOLS"]["home"]=str(score[0]+1)
            self.assertIsNone(official_total(details))
        self.assertIsNone(official_total(self.details("0-0")))

    def test_report_must_be_closed_and_match_the_requested_id_and_season(self):
        game=dict(game_id="146327",season_id="41",game_completed="true",period_name="FINAL",
                  home_team_id="11244",away_team_id="12467",home_team_score="2",away_team_score="2")
        self.assertEqual(report_score({"game_data":game},"146327"),(2,2))
        self.assertIsNone(report_score({"game_data":game},"999999"))
        for key,value in (("season_id","40"),("game_completed","false"),("period_name","DESCANS"),
                          ("away_team_id","11244"),("home_team_score",""),("home_team_score","200")):
            self.assertIsNone(report_score({"game_data":{**game,key:value}},"146327"))

    def test_protected_result_can_be_selected_for_recheck_on_verified_report(self):
        row={"homeScore":0,"awayScore":0,"scoreSource":"FECAPA:acta_oficial","actaState":"available"}
        details={**self.details("0-0",(6,2)),"officialReportScore":[6,2]}
        self.assertTrue(needs_review(row,{"status":"verified","details":details}))
        self.assertFalse(needs_review(row,{"status":"pending","details":details}))
