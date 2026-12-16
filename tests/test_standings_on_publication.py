import json
from pathlib import Path
import tempfile
import unittest

from zonaok_standings_on_publication import filter_capture, group_targets, published_groups

def table(name, h, a, played=0, gf=0, ga=0):
    return {'leagueId':'4786','name':name,'standings':[
        dict(team=h,played=str(played),gf=str(gf),ga=str(ga)),
        dict(team=a,played=str(played),gf=str(ga),ga=str(gf))]}

def game(name='Infantil OR 10', h='Club A', a='Club B', pair=(2,0), status='FINAL', **kw):
    return dict(iso='2026-12-16',time='18:00',competition=name,home=h,away=a,
                status=status,homeScore=pair[0],awayScore=pair[1],**kw)

class PostPublishTests(unittest.TestCase):
    def setUp(self):
        self.st={'competitions':{'4786:or-10':table('Infantil OR 10','Club A','Club B'),
                                '4786:or-11':table('Infantil OR 11','Club C','Club D')}}
        self.key='4786:or-10'

    def test_only_new_final_in_affected_group(self):
        p={'matches':[game(status='En joc'),game('Infantil OR 11','Club C','Club D')]}
        c={'matches':[game(),game('Infantil OR 11','Club C','Club D')]}
        self.assertEqual(published_groups(p,c,self.st),[self.key])
        self.assertEqual(group_targets([self.key],self.st),{'4786':{'INFANTIL OR 10'}})

    def test_same_score_acta_only_and_other_federations(self):
        self.assertEqual(published_groups({'matches':[game()]},{'matches':[game(actaState='available')]},self.st),[])
        for r in (game(source='HE'),game(source='WS'),game(status='PREVIA'),game(a='Inventat')):
            self.assertEqual(published_groups({'matches':[]},{'matches':[r]},self.st),[])

    def test_only_scoped_official_table_and_no_stale(self):
        for played in (0,1):
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'capture.json'
                p.write_text(json.dumps({'competitions':{
                    self.key:{'name':'Infantil OR 10','leagueId':'4786','rows':table('Infantil OR 10','Club A','Club B',played,2*played,0)['standings']},
                    '4786:or-11':{'rows':[{'team':'unrelated'}]}}}))
                self.assertEqual(filter_capture(p,[self.key],{'matches':[game()]},self.st),played)
                self.assertEqual(list(json.loads(p.read_text())['competitions']),[self.key] if played else [])
