import sys
import unittest
from pathlib import Path
from datetime import datetime,timezone
from unittest.mock import patch
import yaml
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from zonaok_nocturn import permitted,choose_stage,EARLY,LATE,TASKS,night_prefix,task_state,recover,child_completed,stage_tasks

def utc(day,h,m=0):
    return datetime.fromisoformat(f'{day}T{h:02d}:{m:02d}:00+00:00')

class NightTest(unittest.TestCase):
    def test_cet_cest(self):
        for day,early,late in [('2026-12-07',1,4),('2027-07-07',0,3)]:
            self.assertEqual(choose_stage(utc(day,early,5),f'5 {early} * * *'),'early')
            self.assertEqual(choose_stage(utc(day,late,5),f'5 {late} * * *'),'late')
        self.assertEqual(choose_stage(utc('2026-12-07',0,5),'5 0 * * *'),'none')
        self.assertEqual(choose_stage(utc('2026-12-07',4,5),requested='dry-run'),'none')
    def test_recovery_stage_and_idempotency(self):
        now=utc('2026-12-09',1,25)
        self.assertEqual(choose_stage(now,requested='recover'),'early')
        self.assertEqual(choose_stage(utc('2026-12-09',4,25),requested='recover'),'late')
        self.assertEqual(choose_stage(utc('2026-12-09',5,0),requested='recover'),'none')
        self.assertEqual(night_prefix(now,'early'),'2026-12-09-early-')
        finished={'id':1,'status':'completed','conclusion':'success','display_title':'HC Actes 2026-12-09-early-1'}
        with patch('zonaok_nocturn.runs',return_value=[finished]), patch('zonaok_nocturn.api',return_value={'jobs':[{'name':'guard','conclusion':'success'},{'name':'importar / recent','conclusion':'success'}]}):
            self.assertEqual(task_state('hc-actes','early',now),'done')
        with patch('zonaok_nocturn.api',return_value={'jobs':[{'name':'guard','conclusion':'success'},{'name':'importar','conclusion':'skipped'}]}):
            self.assertFalse(child_completed(finished))
        with patch('zonaok_nocturn.runs',return_value=[{'status':'in_progress'}]), patch('zonaok_nocturn.dispatch') as send:
            self.assertEqual(recover(now),0)
            send.assert_not_called()
        with patch('zonaok_nocturn.runs',return_value=[]), patch('zonaok_nocturn.he_access_held',return_value=False), patch('zonaok_nocturn.fits',return_value=True), patch('zonaok_nocturn.dispatch') as send:
            self.assertEqual(recover(now),0)
            send.assert_called_once_with('zonaok-nocturn-coordinador.yml',{'stage':'early'})
        with patch('zonaok_nocturn.dispatch') as send:
            self.assertEqual(recover(utc('2026-12-09',12)),0)
            send.assert_not_called()
    def test_ws_deferred_worker_is_not_completed(self):
        run={'id':1,'conclusion':'success'}
        for conclusion, expected in [('skipped',False),('success',True)]:
            jobs=[{'name':'importar / recover','conclusion':'success','steps':[{'name':'Check pending work','conclusion':conclusion}]}]
            with patch('zonaok_nocturn.api',return_value={'jobs':jobs}):
                self.assertEqual(child_completed(run),expected)

    def test_guard(self):
        no=lambda sport,t:False
        with patch('zonaok_nocturn.Path.exists',return_value=False):
            self.assertTrue(permitted(utc('2026-12-07',1,5),10,window=no))
            self.assertFalse(permitted(utc('2026-12-07',0,55),10,window=no))
            self.assertFalse(permitted(utc('2026-12-07',4,55),10,window=no))
            self.assertFalse(permitted(utc('2026-12-07',1,5),10,True,window=no))
            self.assertTrue(permitted(utc('2026-12-07',4,5),41,True,window=no))
            self.assertFalse(permitted(utc('2026-12-07',1,5),10,window=lambda s,t:s=='he'))
            with patch('zonaok_nocturn.runs',return_value=[{'status':'in_progress'}]):
                self.assertFalse(permitted(utc('2026-12-07',1,5),10,check_active=True,window=no))
        with patch('zonaok_nocturn.Path.exists',return_value=True):
            self.assertFalse(permitted(utc('2026-12-07',1,5),10,window=no))
    def test_independent_lanes(self):
        now=utc('2026-12-07',1,5)
        with patch('zonaok_nocturn.Path.exists',return_value=False):
            self.assertTrue(permitted(now,10,window=lambda s,t:s=='he',sport='hc'))
            self.assertFalse(permitted(now,10,window=lambda s,t:s=='he',sport='he'))
            with patch('zonaok_nocturn.runs',side_effect=lambda w:[{'status':'in_progress'}] if w=='zonaok-he-auto.yml' else []):
                self.assertTrue(permitted(now,10,check_active=True,window=lambda s,t:False,sport='hc'))
                self.assertFalse(permitted(now,10,check_active=True,window=lambda s,t:False,sport='he'))

    def test_ws_has_independent_stages(self):
        self.assertEqual(stage_tasks('early','ws'),('ws-dades',))
        self.assertEqual(stage_tasks('late','ws'),('ws-dades',))
        self.assertNotIn('ws-dades',stage_tasks('early','hc'))
        self.assertNotIn('ws-dades',stage_tasks('early','he'))
        now=utc('2026-12-07',1,5)
        with patch('zonaok_nocturn.Path.exists',return_value=False), patch.dict(sys.modules,{'push_production': __import__('types').SimpleNamespace(read=lambda p: {'rows':[]})}):
            self.assertTrue(permitted(now,50,window=lambda s,t:s=='he',sport='ws'))
            self.assertFalse(permitted(now,50,window=lambda s,t:s=='ws',sport='ws'))
            with patch('zonaok_nocturn.runs',return_value=[{'status':'in_progress'}]):
                self.assertFalse(permitted(now,50,check_active=True,window=lambda s,t:False,sport='ws'))

    def test_ws_shared_production_lock(self):
        root=Path(__file__).resolve().parents[1]/'.github/workflows'
        def workflow(name):
            return yaml.load((root/name).read_text(),Loader=yaml.BaseLoader)
        live=workflow('zonaok-ws-import-live.yml')
        self.assertEqual(live['jobs']['import-live']['needs'],'preflight')
        self.assertNotIn('concurrency',live['jobs']['preflight'])
        for name in ('zonaok-ws-dades.yml','zonaok-ws-massiva-core.yml'):
            other=workflow(name)
            self.assertEqual(live['jobs']['import-live']['concurrency']['group'],other['concurrency']['group'])
            self.assertEqual(other['concurrency']['cancel-in-progress'],'false')

    def test_manual_rescue_is_serialized_with_all_periodic_rescues(self):
        root=Path(__file__).resolve().parents[1]/'.github/workflows'
        manual=yaml.load((root/'zonaok-nocturn-rescat.yml').read_text(),Loader=yaml.BaseLoader)
        job=manual['jobs']['rescat']
        self.assertEqual(set(job['strategy']['matrix']['sport']), {'hc','he','ws'})
        self.assertEqual(job['concurrency']['cancel-in-progress'],'false')
        for sport in ('hc','he','ws'):
            periodic=yaml.load((root/f'zonaok-nocturn-{sport}-rescat.yml').read_text(),Loader=yaml.BaseLoader)
            self.assertEqual(job['concurrency']['group'].replace('${{ matrix.sport }}',sport),periodic['concurrency']['group'])
        self.assertFalse(manual['concurrency']['group'].endswith('-ws'))

    def test_ws_rescue_dispatches_only_ws_and_never_while_active(self):
        now=utc('2026-12-15',1,12)
        with patch('zonaok_nocturn.runs',return_value=[]), patch('zonaok_nocturn.task_state',return_value='due'), patch('zonaok_nocturn.fits',return_value=True), patch('zonaok_nocturn.dispatch') as send:
            self.assertEqual(recover(now,'ws'),0)
            send.assert_called_once_with('zonaok-nocturn-ws-coordinador.yml',{'stage':'early'})
        with patch('zonaok_nocturn.runs',return_value=[{'status':'in_progress'}]), patch('zonaok_nocturn.dispatch') as send:
            self.assertEqual(recover(now,'ws'),0)
            send.assert_not_called()
        with patch('zonaok_nocturn.dispatch') as send:
            self.assertEqual(recover(utc('2026-12-15',12),'ws'),0)
            send.assert_not_called()

    def test_workflow_contracts(self):
        root=Path(__file__).resolve().parents[1]
        for task in set(EARLY+LATE):
            p=root/'.github/workflows'/f'zonaok-nocturn-{task}.yml'
            d=yaml.load(p.read_text(),Loader=yaml.BaseLoader)
            self.assertTrue(d['name'].startswith('ZonaOK Nocturn - '))
            self.assertNotIn('schedule',d['on'])
            job=d['jobs']['importar']
            self.assertEqual(job['needs'],'guard')
            called=yaml.load((root/job['uses'][2:]).read_text(),Loader=yaml.BaseLoader)
            declared=called['on']['workflow_call']['inputs']
            self.assertTrue(set(job['with'])<=set(declared))
            self.assertEqual(job['with']['nightly'],'true')
            self.assertIn(task,TASKS)

if __name__=='__main__':unittest.main()
