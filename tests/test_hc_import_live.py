import unittest
from zonaok_hc_import_live import timeout_for,BOUNDS,FILES
class PilotTests(unittest.TestCase):
    def test_initial_budget(self):
        for kind,(_,high) in BOUNDS.items():self.assertEqual(timeout_for(kind,{}),high)
    def test_adaptive(self):
        self.assertEqual(timeout_for('directe',{'durations':{'directe':[30,40,50]}}),150)
        self.assertEqual(timeout_for('directe',{'durations':{'directe':[150,160,170]}}),240)
    def test_no_he_publication(self):
        self.assertTrue(all(not p.startswith('esp/') for files in FILES.values() for p in files))
    def test_state_only_sidebar_not_territory(self):
        from zonaok_fecapa_unificat import sidebar_capture
        self.assertEqual(sidebar_capture({'seasonText':'2026/2027','counts':{'exported':1},'rows':[{'competition':'OK LIGA MASCULINA'}]}),([], 'unverified_or_empty'))

import os, sys, tempfile, time, types, unittest
from pathlib import Path
from unittest.mock import patch
import zonaok_hc_import_live as h

class IdpBudgetTests(unittest.TestCase):
    def fixture(self, *, count, failure):
        run=[]
        def py(name, op, *args, deadline, **kwargs):
            run.append((name,op,deadline))
            if '--output' in args: out=args[args.index('--output')+1]
            if name=='zonaok_live_idp.py' and op=='select': h.save(out,{'matches':[{},{}]})
            if name=='zonaok_live_idp.py' and op=='collect': raise h.StageError(failure)
            if op=='candidates': h.save(out,{'matches':[{}]*count})
            if op=='capture': h.save(out,{'matches':[{'fixture':{},'incidents':[{}]}]*count})
        loader=types.SimpleNamespace(document=lambda r:{'rows':r},merge=lambda a,b:a,verified_saved_url=lambda r:False,LEAGUES={})
        match=types.SimpleNamespace(norm=lambda x:x)
        return run,py,{'zonaok_live_idp':loader,'zonaok_push_live_incidents':match}

    def test_timeout_preserves_budget_for_known_match(self):
        run,py,mods=self.fixture(count=1,failure='time_limit: xvfb-run')
        with tempfile.TemporaryDirectory() as tmp, patch.dict(sys.modules,mods), patch.object(h,'py',py):
            end=time.monotonic()+80
            out=h.stage('incidencies',Path(tmp),end)
        self.assertEqual(out['capturedMatches'],1)
        self.assertTrue(out['partial'])
        self.assertTrue(out['idpLookupDeferred'])
        self.assertEqual(run[1][2],end-60)
        self.assertEqual(run[3][2],end-10)

    def test_timeout_does_not_fake_fresh_incidences_and_keeps_due_results(self):
        run,py,mods=self.fixture(count=0,failure='time_limit: xvfb-run')
        real_stage=h.stage
        def stage(kind,work,deadline):
            if kind=='directe':return {'captureRows':1}
            return real_stage(kind,work,deadline)
        with tempfile.TemporaryDirectory() as tmp, patch.dict(sys.modules,mods), patch.dict(os.environ,{'ZONAOK_URGENT_LIVE':'1'}), patch.object(h,'py',py), patch.object(h,'git'), patch.object(h,'clean_snapshot'), patch.object(h,'stage',stage), patch.object(h,'REPORT',Path(tmp)/'report'), patch.object(h,'read',side_effect=lambda p:__import__('json').loads(Path(p).read_text()) if Path(p).exists() else {}), patch.object(h,'schedule',return_value=({'directe':True,'incidencies':True},{})), patch.object(sys,'argv',['import','--mode','tick']):
            with self.assertRaises(SystemExit) as exc:
                h.main()
            self.assertEqual(exc.exception.code,1)
            report=h.read(h.REPORT)
        self.assertEqual([(x['kind'],x['status']) for x in report['results']],[('directe','verified'),('incidencies','skipped')])
        self.assertEqual(report['results'][1]['unresolvedIds'],2)

    def test_score_is_published_before_an_incident_capture_even_if_final(self):
        operations=[]
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,{'ZONAOK_URGENT_LIVE':'1'}), patch.object(h,'py'), patch.object(h,'git'), patch.object(h,'clean_snapshot'), patch.object(h,'save',wraps=h.save), patch.object(h,'STATE',Path(tmp)/'state'), patch.object(h,'REPORT',Path(tmp)/'report'), patch.object(h,'read',side_effect=lambda p:__import__('json').loads(Path(p).read_text()) if Path(p).exists() and p==h.REPORT else {}), patch.object(h,'stage',side_effect=lambda k,*a:operations.append('capture:'+k) or {}), patch.object(h,'publish',side_effect=lambda k,*a:operations.append('publish:'+k) or 'published'), patch.object(h,'schedule',side_effect=[({'directe':True,'incidencies':True},{}),({'directe':False,'incidencies':False},{})]), patch.object(sys,'argv',['import','--mode','tick','--publish']):
            h.main()
        self.assertEqual(operations,['capture:directe','publish:directe','capture:incidencies','publish:incidencies'])

    def test_urgent_schedule_does_not_consult_postmatch_or_read_calendar(self):
        with patch.dict(os.environ,{'ZONAOK_URGENT_LIVE':'1','ZONAOK_HOURLY_RECOVERY':'0'}), patch.object(h,'hc_capture_due',return_value=(True,False)) as due, patch.object(h,'should_run',side_effect=AssertionError), patch.object(h,'targets',side_effect=AssertionError), patch.object(h,'read',side_effect=AssertionError):
            stages,report=h.schedule({'matches':[]},{},h.utc())
        self.assertEqual(stages,{'directe':True,'incidencies':False,'actes':False,'classificacions':False})
        self.assertTrue(report['postmatchDeferred'])
        due.assert_called_once()

    def test_only_new_hc_finals_request_acta_lane(self):
        from datetime import datetime, timedelta, timezone
        clock=datetime(2026,12,15,20,8,tzinfo=timezone.utc)
        row={'iso':'2026-12-15','time':'19:00','home':'A','away':'B','competition':'INFANTIL OR','homeScore':2,'awayScore':1,'status':'FINAL','finalDetectedAt':clock.isoformat()}
        old={**row,'finalDetectedAt':(clock-timedelta(minutes=40)).isoformat()}
        visiting={**row,'leagueId':'HE:3568'}
        import os
        with patch.dict(os.environ,{'GITHUB_REPOSITORY':'owner/repo','GH_TOKEN':'test'}), patch.object(h,'read',return_value={'matches':[row,old,visiting]}), patch.object(h,'utc',return_value=clock), patch.object(h,'cmd') as command:
            self.assertEqual(h.request_postmatch(time.monotonic()+15,clock-timedelta(seconds=10)),1)
            command.assert_called_once()
            self.assertIn('fresh_only=true',command.call_args.args[0])
            self.assertEqual(h.request_postmatch(time.monotonic()+15,clock+timedelta(seconds=5)),0)
            command.assert_called_once()

    def test_other_errors_never_swallowed(self):
        _,py,mods=self.fixture(count=1,failure='return_code_3: xvfb-run')
        with tempfile.TemporaryDirectory() as tmp, patch.dict(sys.modules,mods), patch.object(h,'py',py):
            with self.assertRaisesRegex(h.StageError,'return_code_3'):
                h.stage('incidencies',Path(tmp),time.monotonic()+80)

if __name__=='__main__':unittest.main()
