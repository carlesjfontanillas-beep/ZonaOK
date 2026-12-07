import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_score_authority import official_total, protected, needs_review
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
