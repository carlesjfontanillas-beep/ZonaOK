import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_jugadors_auto import empty,verify_master
from zonaok_jugadors_incremental import replace_verified_match
from zonaok_actes_jugadors_probe import full_name_forms,same_player_name,ingest_appearances

def summary(pid,name,shirt=9,side="away"):
    return {"playerId":pid,"name":name,"nameKeys":[name],"shirtNumber":shirt,"side":side,"stats":{"goals":1}}
def official(name,shirt=9):
    return {"nameKeys":[name],"shirtNumber":shirt,"captain":False,"stats":{"goals":1,"blueCards":0}}

class TestFullNames(unittest.TestCase):
    def test_compound_and_single_surname(self):
        for s,o in [("Jean Louis Paul Dupont Martin","DUPONT MARTIN,JEAN,LOUIS,PAUL"),
                    ("René André","ANDRÉ,RENÉ"),("AndreRene","ANDRÉ RENÉ"),
                    ("René André","RENEANDRE")]:
            self.assertTrue(same_player_name(summary("123",s),official(o)),(s,o))
    def test_no_truncated_name_or_wrong_shirt(self):
        self.assertFalse(same_player_name(summary("123","Jean Louis Paul Dupont Martin"),official("Jean Dupont Martin")))
        self.assertFalse(same_player_name(summary("123","René André"),official("ANDRE RENE",10)))
        self.assertFalse(same_player_name(summary("123","René André"),official("Pierre André")))
    def test_unique_match_and_statistics(self):
        doc=empty("41")
        result=ingest_appearances(doc,"1","2",[summary("123","René André")],[official("ANDRÉ,RENÉ")],"2026-12-01T10:00:00Z")
        self.assertEqual(result["officialMatched"],1)
        self.assertEqual(result["conflicts"],0)
        self.assertEqual(doc["matchAppearances"]["41|1|2|away|123"]["stats"]["blueCards"],0)
    def test_ambiguity_rejected_both_directions(self):
        for ss,oo in [([summary("123","René André")],[official("ANDRE RENE"),official("RENE ANDRE")]),
                      ([summary("123","René André"),summary("124","André René",side="home")],[official("ANDRE RENE")])]:
            result=ingest_appearances(empty("41"),"1","2",ss,oo,"2026-12-01T10:00:00Z")
            self.assertEqual(result["officialMatched"],0)
    def test_corrected_acta_replaces_removed_player_and_goal(self):
        old=empty("41")
        first=empty("41")
        s=summary("123","René André",9)
        result=ingest_appearances(first,"1","2",[s],[official("ANDRÉ,RENÉ",9)],"2026-12-01T10:00:00Z")
        self.assertEqual(result["officialMatched"],1)
        replace_verified_match(old,first,"1","2")
        updated=empty("41")
        s2=summary("456","Sara Mas Peiris",30)
        o2=official("MAS PEIRIS,SARA",30)
        s2["stats"]["goals"]=0
        o2["stats"]["goals"]=0
        result=ingest_appearances(updated,"1","2",[s2],[o2],"2026-12-01T12:00:00Z")
        self.assertEqual(result["officialMatched"],1)
        replace_verified_match(old,updated,"1","2")
        self.assertNotIn("41|1|2|away|123",old["matchAppearances"])
        row=old["matchAppearances"]["41|1|2|away|456"]
        self.assertEqual(row["actaName"],"Sara Mas Peiris")
        self.assertEqual(row["stats"]["goals"],0)
        self.assertTrue(verify_master(old))

    def test_corrected_name_same_id_uses_official_acta_name(self):
        master=empty("41")
        first=empty("41")
        ingest_appearances(first,"1","2",[summary("123","René André")],[official("ANDRÉ,RENÉ")],"2026-12-01T10:00:00Z")
        replace_verified_match(master,first,"1","2")
        newer=empty("41")
        ingest_appearances(newer,"1","2",[summary("123","Sara Mas Peiris")],[official("MAS PEIRIS,SARA")],"2026-12-01T12:00:00Z")
        replace_verified_match(master,newer,"1","2")
        self.assertEqual(master["matchAppearances"]["41|1|2|away|123"]["actaName"],"Sara Mas Peiris")
        self.assertTrue(verify_master(master))

    def test_conflicting_stat_stays_conflict(self):
        s=summary("123","René André")
        o=official("ANDRE RENE");o["stats"]["goals"]=2
        result=ingest_appearances(empty("41"),"1","2",[s],[o],"2026-12-01T10:00:00Z")
        self.assertEqual(result["conflicts"],1)


class TestDorsalAsSupportingEvidence(unittest.TestCase):
    def s(self,given="Anna",family="Serra",shirt=12,side="home",pid="123"):
        r=summary(pid,given+" "+family,shirt,side)
        r["nameParts"]=[given,family]
        return r
    def o(self,name="SERRA VILA, ANNA",shirt=12,side="home"):
        return {**official(name,shirt),"officialName":name,"side":side}
    def test_abbreviated_name_with_same_team_and_shirt(self):
        self.assertTrue(same_player_name(self.s(),self.o()))
        for candidate in (self.o("SERRA VILA, NÚRIA"),self.o(side="away"),self.o(shirt=13),self.o(side=None)):
            self.assertFalse(same_player_name(self.s(),candidate))
        self.assertFalse(same_player_name(self.s(given="A"),self.o("SERRA VILA, A")))
    def test_new_shirt_requires_full_name_and_uses_report_shirt(self):
        s=self.s(family="Serra Vila")
        o=self.o(shirt=31)
        self.assertTrue(same_player_name(s,o))
        doc=empty("41")
        result=ingest_appearances(doc,"1","2",[s],[o],"2026-12-01T10:00:00Z")
        self.assertEqual(result["officialMatched"],1)
        self.assertEqual(doc["matchAppearances"]["41|1|2|home|123"]["shirtNumber"],31)
    def test_ambiguous_names_do_not_get_resolved_by_shirt(self):
        cases=[([self.s()],[self.o(),self.o("SERRA FONT, ANNA",31)]),
               ([self.s(),self.s(shirt=31,pid="124")],[self.o()])]
        for ss,oo in cases:
            result=ingest_appearances(empty("41"),"1","2",ss,oo,"2026-12-01T10:00:00Z")
            self.assertEqual(result["officialMatched"],0)
    def test_unrelated_name_cell_cannot_override_official_name(self):
        o=self.o("PONS RIUS, JOANA")
        o["nameKeys"].append("Anna Serra")
        self.assertFalse(same_player_name(self.s(),o))
