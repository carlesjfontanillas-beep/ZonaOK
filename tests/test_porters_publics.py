import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_porters_publics import OWNER_ID,REPO,SCHEMA,TITLE,apply

class PublicKeepers(unittest.TestCase):
    def setUp(self):
        self.base={"schema":SCHEMA,"matches":{}}
        self.cmd={"match":"HC|4789|152574","scores":[4,2],"revision":0,"sides":{"home":{"goals":["21","89"],"played":[]}}}
    def event(self,cmd=None,owner=OWNER_ID,num=3):
        return {"action":"opened","repository":{"full_name":REPO,"owner":{"id":OWNER_ID}},
        "sender":{"id":owner},"issue":{"title":TITLE,"number":num,"user":{"id":owner},
        "body":json.dumps(cmd or self.cmd)}}
    @staticmethod
    def evidence(scope,league,match):
        assert (scope,league,match)==("HC","4789","152574")
        return [4,2],{"home":{"21","89"},"away":{"17"}}
    def test_owner_publishes_allocation_without_player_names(self):
        got=apply(self.event(),self.base,self.evidence)
        self.assertEqual(got["matches"][self.cmd["match"]],{"scores":[4,2],"revision":3,"home":{"goals":["21","89"],"played":["21","89"]},"away":None})
        self.assertEqual(apply(self.event(),got,self.evidence),got)
        cleared=apply(self.event({**self.cmd,"revision":3,"sides":{"home":None}},num=5),got,self.evidence)
        self.assertIsNone(cleared["matches"][self.cmd["match"]]["home"])
        with self.assertRaises(ValueError):apply(self.event(num=4),got,self.evidence)
    def test_rejects_nonowner_wrong_scores_and_wrong_keeper(self):
        cases=[self.event(owner=7),self.event({**self.cmd,"scores":[4,3]}),
               self.event({**self.cmd,"sides":{"home":{"goals":["17","21"],"played":[]}}}),
               self.event({**self.cmd,"sides":{"away":{"goals":["17"]*4,"played":[]}}}),
               self.event({**self.cmd,"sides":{"home":{"goals":["21","89"],"played":["21"],"name":"Do not publish"}}})]
        for e in cases:
            with self.assertRaises(ValueError):apply(e,self.base,self.evidence)
