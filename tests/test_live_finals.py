import sys,unittest
from datetime import datetime,timezone
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from zonaok_live_finals import targets,recent_acta_final
class LiveFinals(unittest.TestCase):
    def test_only_affected_group_and_retry(self):
        clock=datetime(2026,11,28,12,tzinfo=timezone.utc)
        r={'iso':'2026-11-28','time':'10:00','status':'FINAL','homeScore':2,'awayScore':1,'leagueId':'4784','competition':'JUVENIL OR 6','home':'A','away':'B','finalDetectedAt':'2026-11-28T11:00:00Z'}
        groups={'competitions':{'4784:a':{'leagueId':'4784','name':'JUVENIL OR 6','standingsAt':'2026-11-28T10:00:00Z','standings':[{'team':'A'},{'team':'B'}]},'4784:b':{'leagueId':'4784','name':'JUVENIL OR 8'},'4786:c':{'leagueId':'4786','name':'INFANTIL OR 10'}}}
        self.assertEqual(targets({'matches':[r]},groups,clock),{'4784':{'JUVENIL OR 6'}})
        self.assertEqual(targets({'matches':[dict(r,leagueId='')]},groups,clock),{'4784':{'JUVENIL OR 6'}})
        self.assertEqual(targets({'matches':[dict(r,status='EN JOC'),dict(r,iso='2026-11-26')]},groups,clock),{})
        recovered=dict(r,iso='2026-11-27',agendaRecoveredAt='2026-11-28T11:00:00Z')
        self.assertEqual(targets({'matches':[recovered]},groups,clock),{'4784':{'JUVENIL OR 6'}})
        groups['competitions']['4784:a']['standingsAt']='2026-11-28T11:10:00Z'
        self.assertEqual(targets({'matches':[r]},groups,clock),{})
    def test_yesterday_acta_not_lost_after_midnight(self):
        clock=datetime(2026,11,28,12,tzinfo=timezone.utc)
        r={'iso':'2026-11-27','time':'21:00','homeScore':2,'awayScore':1,'competition':'JUVENIL OR 6','status':'FINAL'}
        self.assertTrue(recent_acta_final(r,clock))
        self.assertTrue(recent_acta_final(dict(r,status=''),clock))
        self.assertFalse(recent_acta_final(dict(r,status='EN JOC'),clock))
        self.assertFalse(recent_acta_final(dict(r,competition='OK LIGA PLATA SUR'),clock))
        # Explicit finals are eligible for act recovery for seven calendar days.
        self.assertTrue(recent_acta_final(dict(r,iso='2026-11-26'),clock))
        self.assertTrue(recent_acta_final(dict(r,iso='2026-11-21'),clock))
        self.assertFalse(recent_acta_final(dict(r,iso='2026-11-20'),clock))
        self.assertFalse(recent_acta_final(dict(r,iso='2026-11-26',status=''),clock))
        self.assertFalse(recent_acta_final(dict(r,iso='2026-11-26',actaState='administrative'),clock))
        self.assertFalse(recent_acta_final(dict(r,homeScore=None),clock))
    def test_nightly_includes_yesterday_even_if_acta_complete(self):
        clock=datetime(2026,11,30,3,tzinfo=timezone.utc)
        r={'iso':'2026-11-29','time':'11:00','status':'FINAL','homeScore':2,'awayScore':1,'leagueId':'4784','competition':'JUVENIL OR 6','home':'A','away':'B','actaState':'available','finalDetectedAt':'2026-11-29T12:00:00Z'}
        groups={'competitions':{'4784:a':{'leagueId':'4784','name':'JUVENIL OR 6','standingsAt':'2026-11-29T11:00:00Z','standings':[{'team':'A'},{'team':'B'}]}}}
        self.assertEqual(targets({'matches':[r]},groups,clock),{})
        self.assertEqual(targets({'matches':[r]},groups,clock,include_yesterday=True),{'4784':{'JUVENIL OR 6'}})
        self.assertEqual(targets({'matches':[dict(r,status='EN JOC')]},groups,clock,include_yesterday=True),{})
        self.assertEqual(targets({'matches':[dict(r,iso='2026-11-28')]},groups,clock,include_yesterday=True),{})
        groups['competitions']['4784:a']['standingsAt']='2026-11-29T12:10:00Z'
        self.assertEqual(targets({'matches':[r]},groups,clock,include_yesterday=True),{})
if __name__=='__main__':unittest.main()
