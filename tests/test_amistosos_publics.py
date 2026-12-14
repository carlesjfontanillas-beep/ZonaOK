import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_amistosos_publics import OWNER_ID,REPO,SCHEMA,apply,catalog

class PublicFriendlyTest(unittest.TestCase):
    def setUp(self):
        self.catalog=catalog([("HC",[{"competition":"ALEVÍ OR 3","home":"Barça","away":"Equip C","venue":"Pavelló Prova"},
                            {"competition":"INFANTIL OR 2","home":"Club B","away":"Equip D"}])])
        self.base={"schema":SCHEMA,"rows":[],"revisions":{}}
        self.match={"id":"exemple-amistos-1","date":"2026-12-20","time":"17:00","category":"ALEVÍ OR 3","venue":"Pavelló Prova",
                    "home":{"name":"Club B","category":"INFANTIL OR 2","scope":"HC"},
                    "away":{"name":"Barça","category":"ALEVÍ OR 3","scope":"HC"},"homeScore":None,"awayScore":None}
    def event(self, cmd, n=20, uid=OWNER_ID):
        return {"action":"opened","repository":{"full_name":REPO,"owner":{"id":OWNER_ID}},"sender":{"id":uid},
                "issue":{"user":{"id":uid},"number":n,"title":"ZonaOK amistós: "+("retirar" if cmd["action"]=="remove" else "publicar"),
                         "body":json.dumps(cmd)}}
    def test_owner_can_publish_and_remove_without_replaying(self):
        event=self.event({"action":"upsert","match":self.match})
        live=apply(event,self.base,self.catalog)
        self.assertEqual(live["rows"],[self.match])
        removed=apply(self.event({"action":"remove","id":self.match["id"]},21),live,self.catalog)
        self.assertEqual(removed["rows"],[])
        self.assertEqual(apply(event,removed,self.catalog),removed)
    def test_other_account_or_fork_rejected(self):
        event=self.event({"action":"upsert","match":self.match},uid=44)
        with self.assertRaises(ValueError):apply(event,self.base,self.catalog)
        event=self.event({"action":"upsert","match":self.match});event["repository"]["full_name"]="other/ZonaOK"
        with self.assertRaises(ValueError):apply(event,self.base,self.catalog)
    def test_invalid_values_rejected(self):
        for bad in ({"time":"25:00"},{"venue":"forged venue"},{"date":"2026-02-31"},{"homeScore":2},{"away":{"name":"Altre","category":"ALEVÍ OR 3","scope":"HC"}}):
            with self.assertRaises(ValueError):apply(self.event({"action":"upsert","match":{**self.match,**bad}}),self.base,self.catalog)
    def test_only_whitelisted_match_fields_reach_the_manifest(self):
        event=self.event({"action":"upsert","match":{**self.match,"notes":"not published","playerList":[123]}})
        self.assertEqual(apply(event,self.base,self.catalog)["rows"],[self.match])

    def test_partial_goal_details_and_goalkeepers_use_opposing_score(self):
        record={**self.match,"date":"2020-12-20","homeScore":2,"awayScore":1,
                "playerStats":{"homeScorers":[{"name":"Jugador Prova","goals":1}],
                               "homeKeepers":[{"name":"Porter Zero","goals":0},{"name":"Porter Un","goals":1}],
                               "awayKeepers":[{"name":"Porter Dos","goals":2}]}}
        e=self.event({"action":"upsert","match":record})
        self.assertEqual(apply(e,self.base,self.catalog)["rows"],[record])
        for bad in ({"awayScore":0},{"homeScore":1},{"homeScore":None,"awayScore":None}):
            with self.assertRaises(ValueError):apply(self.event({"action":"upsert","match":{**record,**bad}}),self.base,self.catalog)
