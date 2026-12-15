import sys
import unittest
from datetime import datetime,timezone
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from zonaok_hc_agenda_replay import apply,fixture,SEASON

class Replay(unittest.TestCase):
    def setUp(self):
        self.now=datetime(2026,12,15,7,30,tzinfo=timezone.utc)
        self.r={'competition':'ALEVI OR 3','home':'A','away':'B','iso':'2026-12-14','time':'21:00','homeScore':None,'awayScore':None}
        self.doc={'season':SEASON,'matches':[self.r]}
        self.packet={'schema':'zonaok-hc-reviewed-delta-v1','season':SEASON,
                     'capturedAt':'2026-12-15T07:25:00Z','changes':[{'kind':'results','key':list(fixture(self.r)),'score':[0,0]}]}
    def test_exact_zero_score(self):
        d,r=apply(self.doc,self.packet,self.now)
        self.assertEqual((d['matches'][0]['homeScore'],d['matches'][0]['awayScore'],r['results']),(0,0,1))
        self.assertIsNone(self.r['homeScore'])
    def test_no_overwrites_or_ambiguous(self):
        for rows in ([dict(self.r,homeScore=2,awayScore=1)],[self.r,self.r],[dict(self.r,time='20:00')]):
            d,r=apply(dict(self.doc,matches=rows),self.packet,self.now)
            self.assertEqual(d['matches'],rows)
            self.assertEqual(r['results'],0)
    def test_reject_stale_capture(self):
        with self.assertRaisesRegex(ValueError,'stale'):
            apply(self.doc,dict(self.packet,capturedAt='2026-12-14T07:00:00Z'),self.now)
    def test_verified_schedule_and_duplicate_reject(self):
        future=dict(self.r,iso='2026-12-16',leagueId='4789')
        change={'kind':'schedule','key':list(fixture(future)),'leagueId':'4789',
                'newIso':'2026-12-17','newTime':'18:00'}
        p=dict(self.packet,changes=[change])
        d,r=apply(dict(self.doc,matches=[future]),p,self.now)
        self.assertEqual((d['matches'][0]['iso'],d['matches'][0]['time'],r['schedules']),('2026-12-17','18:00',1))
        with self.assertRaisesRegex(ValueError,'duplicate'):
            apply(dict(self.doc,matches=[future,dict(future,iso='2026-12-17',time='18:00')]),p,self.now)

    def test_only_confirmed_alias_and_preserve_distinct_data(self):
        old=dict(self.r,competition='FEM 11 PLATA',home='CP CORBERA',away='IGUALADA FEMENÍ HCP',
                 iso='2027-01-10',time='15:45')
        winner=dict(old,away='ËSC IGUALADA FEMENÍ HCP',iso='2027-01-09',time='13:15')
        packet=dict(self.packet,changes=[{'kind':'duplicate','key':list(fixture(old)),
                                         'keepIso':winner['iso'],'keepTime':winner['time']}])
        out,report=apply(dict(self.doc,matches=[winner,old]),packet,self.now)
        self.assertEqual((out['matches'],report['duplicates']),([winner],1))
        for prior in (dict(old,matchId='159123'),dict(old,venue='Una altra pista')):
            out,report=apply(dict(self.doc,matches=[winner,prior]),packet,self.now)
            self.assertEqual(len(out['matches']),2)
            self.assertEqual(report['duplicates'],0)

    def test_retire_only_unique_unplayed_future_slot_and_keep_history(self):
        old=dict(self.r,iso='2026-12-19')
        e={'kind':'retire','key':list(fixture(old)),'leagueId':'4789',
           'evidence':'absent-in-season-and-league-calendar'}
        packet=dict(self.packet,changes=[e])
        out,report=apply(dict(self.doc,matches=[old]),packet,self.now)
        self.assertEqual(out['matches'],[])
        self.assertEqual(report['retired'][0]['prior'],old)
        self.assertEqual(report['duplicates'],0)
        for prior in (dict(old,matchId='159123'),dict(old,homeScore=2,awayScore=1),dict(old,status='AJORNAT')):
            out,report=apply(dict(self.doc,matches=[prior]),packet,self.now)
            self.assertEqual(out['matches'],[prior])
            self.assertEqual(report['retired'],[])
        with self.assertRaisesRegex(ValueError,'absence'):
            apply(dict(self.doc,matches=[old]),dict(packet,changes=[dict(e,evidence='only-one-source')]),self.now)
