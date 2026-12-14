import json,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_amistosos_publics import OWNER_ID,REPO,TRAIN_SCHEMA,TRAIN_TITLE,SCHEMA,apply,catalog
class TrainingsTest(unittest.TestCase):
    def setUp(self):
        self.known=catalog([("HC",[{"competition":"INFANTIL OR 2","home":"Equip A","away":"Equip B","venue":"Pavelló Exemple"}])])
        self.store={"schema":TRAIN_SCHEMA,"rows":[],"revisions":{}}
        self.row={"id":"training-example-01","type":"Selecció espanyola","date":"2026-12-20","time":"17:00","venue":"Pavelló Exemple","category":"INFANTIL OR 2"}
    def event(self,action,n=5,user=OWNER_ID,**fields):
        return {"action":"opened","repository":{"full_name":REPO,"owner":{"id":OWNER_ID}},"sender":{"id":user},"issue":{"title":TRAIN_TITLE[action],"body":json.dumps({"action":action,**fields}),"number":n,"user":{"id":user}}}
    def test_owner_publishes_and_withdraws_training(self):
        e=self.event("upsert",training={**self.row,"players":[123],"score":7})
        p=apply(e,self.store,self.known)
        self.assertEqual(p["rows"],[self.row])
        deleted=apply(self.event("remove",6,id=self.row["id"]),p,self.known)
        self.assertEqual(deleted["rows"],[])
        self.assertEqual(apply(e,deleted,self.known),deleted)
    def test_non_owner_and_non_catalog_values_rejected(self):
        for e in [self.event("upsert",user=8,training=self.row),self.event("upsert",training={**self.row,"venue":"no validada"}),self.event("upsert",training={**self.row,"type":"no validat"}),self.event("upsert",training={**self.row,"date":"2026-02-31"})]:
            with self.assertRaises(ValueError):apply(e,self.store,self.known)
    def test_cannot_mix_storage_domains(self):
        with self.assertRaises(ValueError):apply(self.event("upsert",training=self.row),{"schema":SCHEMA,"rows":[],"revisions":{}},self.known)

    def test_generic_category_allowed_without_accepting_unknown_categories(self):
        broad={**self.row,"category":"Infantil"}
        self.assertEqual(apply(self.event("upsert",training=broad),self.store,self.known)["rows"],[broad])
        with self.assertRaises(ValueError):
            apply(self.event("upsert",training={**self.row,"category":"Aleví"}),self.store,self.known)

    def test_all_day_has_no_fictitious_kickoff(self):
        day={**self.row,"time":"","allDay":True}
        self.assertEqual(apply(self.event("upsert",training=day),self.store,self.known)["rows"],[day])
        for bad in ({**day,"time":"18:00"},{**self.row,"time":""}):
            with self.assertRaises(ValueError):apply(self.event("upsert",training=bad),self.store,self.known)
