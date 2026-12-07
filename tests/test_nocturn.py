import sys
import unittest
from pathlib import Path
from datetime import datetime,timezone
from unittest.mock import patch
import yaml
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from zonaok_nocturn import permitted,choose_stage,EARLY,LATE,TASKS

def utc(day,h,m=0):
    return datetime.fromisoformat(f'{day}T{h:02d}:{m:02d}:00+00:00')

class NightTest(unittest.TestCase):
    def test_cet_cest(self):
        for day,early,late in [('2026-12-07',1,4),('2027-07-07',0,3)]:
            self.assertEqual(choose_stage(utc(day,early,5),f'5 {early} * * *'),'early')
            self.assertEqual(choose_stage(utc(day,late,5),f'5 {late} * * *'),'late')
        self.assertEqual(choose_stage(utc('2026-12-07',0,5),'5 0 * * *'),'none')
        self.assertEqual(choose_stage(utc('2026-12-07',4,5),requested='dry-run'),'none')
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
