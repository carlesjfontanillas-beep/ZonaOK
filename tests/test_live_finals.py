import sys,unittest
from datetime import datetime,timezone,timedelta
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from zonaok_live_finals import targets,recent_acta_final,live_acta_pending,live_acta_priority,just_finished
class LiveFinals(unittest.TestCase):
    def test_acta_retry_transient_and_incomplete(self):
        from zonaok_live_finals import acta_retry_due,acta_retry_record
        now=datetime(2026,12,12,10,tzinfo=timezone.utc)
        for reason,minutes,backoff in [('timeout',30,120),('TimeoutError',30,120),('incomplete_or_changed_roster',120,240),('summary_empty',120,240),('official_empty',120,240),('official_unavailable',120,240)]:
            for failures in (2,3,4):
                entry={'failures':failures,'reason':reason,'lastAttemptAt':now.isoformat()}
                delay=backoff if failures>=4 else minutes
                self.assertFalse(acta_retry_due(entry,now+timedelta(minutes=delay-1)))
                self.assertTrue(acta_retry_due(entry,now+timedelta(minutes=delay)))

    def test_acta_retry_daily_after_two_failures(self):
        from zonaok_live_finals import acta_retry_due,acta_retry_record
        now=datetime(2026,12,12,10,tzinfo=timezone.utc)
        d={'status':'pending','reason':'persistent_source_error'}
        first=acta_retry_record({},d,now)
        self.assertTrue(acta_retry_due(first,now))
        second=acta_retry_record(first,d,now)
        self.assertFalse(acta_retry_due(second,now+timedelta(hours=23)))
        self.assertTrue(acta_retry_due(second,now+timedelta(hours=24)))
        self.assertEqual(acta_retry_record(second,{'status':'verified'},now),{})

    def test_missed_acta_still_due_after_ten_minutes(self):
        clock=datetime(2026,12,8,20,20,tzinfo=timezone.utc)
        missing={'iso':'2026-12-08','time':'17:00','competition':'INFANTIL OR 6','home':'CE ARENYS DE MUNT A','away':'CP CONGRÉS C','homeScore':5,'awayScore':3,'status':'FINAL','finalDetectedAt':'2026-12-08T18:35:05Z','leagueId':'','matchId':''}
        self.assertFalse(just_finished(missing,clock))
        self.assertTrue(live_acta_pending(missing,clock))
        self.assertFalse(live_acta_pending(dict(missing,actaState='available'),clock))
        self.assertFalse(live_acta_pending(dict(missing,status='EN JOC'),clock))
        self.assertFalse(live_acta_pending(dict(missing,status='AJORNAT'),clock))
        self.assertFalse(live_acta_pending(dict(missing,competition='OK LIGA'),clock))
        fresh=dict(missing,finalDetectedAt='2026-12-08T20:18:00Z')
        self.assertLess(live_acta_priority(fresh,clock),live_acta_priority(missing,clock))
        self.assertLess(live_acta_priority(missing,clock,''),live_acta_priority(missing,clock,'2026-12-08T20:10:00Z'))
    def test_ordinary_acta_due_immediately_after_observed_final(self):
        clock=datetime(2026,12,12,12,0,tzinfo=timezone.utc)
        r={'iso':'2026-12-12','time':'10:00','competition':'ALEVI OR','status':'FINAL',
           'homeScore':3,'awayScore':2,'finalDetectedAt':'2026-12-12T11:15:00Z'}
        self.assertTrue(live_acta_pending(r,clock-timedelta(minutes=45)))
        self.assertTrue(live_acta_pending(r,clock))
        self.assertFalse(live_acta_pending(dict(r,actaState='available'),clock))
        self.assertTrue(live_acta_pending(dict(r,leagueId='4774'),clock-timedelta(minutes=1)))
        self.assertFalse(live_acta_pending(dict(r,status='EN JOC'),clock))
        self.assertFalse(live_acta_pending(dict(r,homeScore=None),clock))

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
    def test_historical_final_with_proven_standings_gap(self):
        clock=datetime(2026,12,12,10,tzinfo=timezone.utc)
        r={'iso':'2026-12-06','time':'11:00','status':'FINAL','homeScore':2,'awayScore':1,'leagueId':'4784','competition':'JUVENIL OR 6','home':'A','away':'B','finalDetectedAt':'2026-12-06T12:00:00Z'}
        g={'leagueId':'4784','name':'JUVENIL OR 6','standingsAt':'2026-12-11T12:00:00Z','standings':[{'team':'A','played':0,'gf':0,'ga':0},{'team':'B','played':0,'gf':0,'ga':0}]}
        groups={'competitions':{'4784:a':g}}
        self.assertEqual(targets({'matches':[r]},groups,clock),{})
        self.assertEqual(targets({'matches':[r]},groups,clock,include_yesterday=True),{'4784':{'JUVENIL OR 6'}})
        g['standings']=[{'team':'A','played':1,'gf':2,'ga':1},{'team':'B','played':1,'gf':1,'ga':2}]
        self.assertEqual(targets({'matches':[r]},groups,clock,include_yesterday=True),{})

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

class PostmatchActaWindow(unittest.TestCase):
    def test_runs_in_daytime_after_a_recent_hc_final_only(self):
        from zonaok_live_finals import postmatch_recovery_window
        now=datetime(2026,12,15,10,30,tzinfo=timezone.utc)
        r={'iso':'2026-12-14','time':'22:00','homeScore':2,'awayScore':2,'status':'FINAL','competition':'2ª CATALANA'}
        self.assertTrue(postmatch_recovery_window([r],now))
        self.assertFalse(postmatch_recovery_window([dict(r, source='HE')],now))
        self.assertFalse(postmatch_recovery_window([dict(r, status='EN JOC')],now))
        self.assertFalse(postmatch_recovery_window([r],now+timedelta(hours=6)))
        self.assertFalse(postmatch_recovery_window([r],datetime(2026,12,14,22,30,tzinfo=timezone.utc)))

    def test_recently_imported_late_final_opens_a_bounded_window(self):
        from zonaok_live_finals import postmatch_recovery_window
        now=datetime(2026,12,15,10,30,tzinfo=timezone.utc)
        r={'iso':'2026-12-14','time':'12:00','homeScore':3,'awayScore':1,'status':'FINAL',
           'competition':'INFANTIL OR','finalDetectedAt':'2026-12-15T10:00:00Z'}
        self.assertTrue(postmatch_recovery_window([r],now))
        self.assertFalse(postmatch_recovery_window([r],now+timedelta(hours=3)))
