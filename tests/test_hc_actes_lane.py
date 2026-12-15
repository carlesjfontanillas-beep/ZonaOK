import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))

from zonaok_hc_actes_lane import CATALOG, FEED, SCHEMA, apply, capture, compose
from zonaok_actes_live_publish import write

ROW = dict(iso='2026-12-15',time='20:00',competition='INFANTIL OR 7',home='A',away='B',
           leagueId='4786',matchId='',status='FINAL',homeScore=2,awayScore=1,scoreSource='Live')
ACTA = dict(matchId='151234',actaUrl='https://www.hoqueipatins.fecapa.cat/?liga=4786&vista=calendar&partido=151234',
            actaState='available',actaCheckedAt='2026-12-15T20:12:53Z')

def catalog(*rows):
    return {'schema':'zonaok-partits-total-v1','season':'2026/2027','matches':list(rows)}

def empty():
    return {'schema':SCHEMA,'season':'2026/2027','fixtures':{}}

class ActsLaneTest(unittest.TestCase):
    def feed(self, row=ROW):
        return capture(catalog(row),catalog({**row,**ACTA}),empty())[0]

    def test_scored_final_gets_act_without_editing_input_catalog(self):
        src=catalog(dict(ROW))
        result,n=apply(src,self.feed())
        self.assertEqual(n,1)
        self.assertEqual(src['matches'],[ROW])
        self.assertEqual(result['matches'][0],{**ROW,**ACTA})
        self.assertEqual(result['stats']['verifiedActes'],1)
        self.assertEqual(apply(result,self.feed())[1],0)

    def test_mismatch_and_ambiguous_never_override_live(self):
        for rows in ([{**ROW,'homeScore':3}], [{**ROW,'matchId':'151235'}],
                     [{**ROW,'status':'SUSPÈS'}], [{**ROW,'status':'EN JOC'}],
                     [{**ROW,'actaState':'administrative'}], [ROW,dict(ROW)],
                     [ROW,{**ROW,'matchId':'151234','home':'C'}],
                     [{**ROW,'federation':'HE'}], [{**ROW,'time':'21:00'}]):
            with self.subTest(rows=rows):
                c=catalog(*rows)
                self.assertEqual(apply(c,self.feed()),(c,0))

    def test_acta_with_corrected_score_waits_until_results_agree(self):
        new={**ROW,**ACTA,'homeScore':3}
        f,n,h=capture(catalog(ROW),catalog(new),empty())
        self.assertEqual((n,h),(1,1))
        self.assertEqual(apply(catalog(ROW),f)[1],0)
        self.assertEqual(apply(catalog({**ROW,'homeScore':3}),f)[1],1)

    def test_old_season_does_not_break_next_publish(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp)
            out={**catalog(ROW),'season':'2027/2028'}
            write(root,CATALOG,out)
            write(root,FEED,self.feed())
            self.assertEqual(compose(root),0)
            self.assertEqual(json.loads((root/CATALOG).read_text()),out)

    def test_public_package_joins_channels_without_touching_source(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp)
            src,output=root/'source',root/'pages'
            for folder in (src,output):
                write(folder,CATALOG,catalog(ROW))
                write(folder,FEED,self.feed())
            self.assertEqual(compose(output,compatibility=True),1)
            self.assertEqual(json.loads((src/CATALOG).read_text())['matches'],[ROW])
            self.assertEqual(json.loads((output/CATALOG).read_text())['matches'][0]['matchId'],'151234')
            self.assertEqual(json.loads((output/'zonaok-actes.json').read_text())['fixtures'][0]['id'],'151234')

    def test_bad_official_url_is_not_exported(self):
        f,n,h=capture(catalog(ROW),catalog({**ROW,**ACTA,'actaUrl':'https://example.com/?liga=4786&partido=151234'}),empty())
        self.assertEqual((n,h),(0,0))
        self.assertEqual(f,empty())
