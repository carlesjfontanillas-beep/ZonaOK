import json
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_schedule_gate import should_run, LIVE_CRONS, directe_followup_count

class TestDirecteWindow(unittest.TestCase):
    def test_evening_window_and_delayed_queue(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"matches.json"
            row={"iso":"2026-11-25","time":"21:00","competition":"NACIONAL CATALANA MASCULINA","status":"SENSE COMENÇAR","homeScore":0,"awayScore":0}
            def check(hour,minute,expected,day=25):
                path.write_text(json.dumps({"matches":[row]}))
                now=datetime(2026,11,day,hour,minute,tzinfo=ZoneInfo("Europe/Madrid"))
                self.assertEqual(should_run("directe",LIVE_CRONS["directe"],now,path)[0],expected)
            check(20,29,False)
            check(20,30,True)
            check(20,59,True)
            check(21,0,True)
            check(23,30,True)
            check(23,32,True)
            check(23,45,True)
            check(23,46,True)
            row["status"]="FINAL"
            check(22,0,False)
            row["homeScore"]=None
            check(22,0,True)
            row.update(time="22:15",status="EN JOC")
            check(0,45,True,26)
            check(1,1,True,26)
            check(4,0,False,26)
            row.update(iso='2026-11-25',time='21:00',competition='INFANTIL OR',status='SENSE COMENÇAR')
            check(20,29,False)
            check(20,30,True)
            check(21,0,True)

    def test_followup_bounded_and_no_final(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'matches.json'
            row={'iso':'2026-11-28','time':'11:00','competition':'INFANTIL OR','status':'SENSE COMENÇAR'}
            def count(h,m):
                p.write_text(json.dumps({'matches':[row]}))
                return directe_followup_count(p,datetime(2026,11,28,h,m,tzinfo=ZoneInfo('Europe/Madrid')))
            self.assertEqual(count(10,24),0)
            self.assertEqual(count(10,25),1)
            self.assertEqual(count(13,45),1)
            self.assertEqual(count(13,46),0)
            row.update(status='FINAL',homeScore=3,awayScore=1)
            self.assertEqual(count(12,0),0)

class TestNewSchedule(unittest.TestCase):
    def test_agenda_daily_slot_and_push_daily_slot(self):
        for month in (1, 7):
            now=datetime(2026,month,25,5,37,tzinfo=ZoneInfo("Europe/Madrid"))
            self.assertTrue(should_run("agenda","0 5 * * *",now,Path("nonexistent"))[0])
            self.assertTrue(should_run("push","0 6 * * *",now,Path("nonexistent"))[0])

    def test_agenda_night_guard_on_delayed_and_manual_runs(self):
        for month in (1,7):
            for hour,minute,expected in [(4,59,False),(5,0,True),(5,59,True),(6,0,False),(10,0,False),(14,0,False)]:
                now=datetime(2026,month,25,hour,minute,tzinfo=ZoneInfo('Europe/Madrid'))
                for cron in ('0 5 * * *',''):
                    self.assertEqual(should_run('agenda',cron,now,Path('nonexistent'))[0],expected)
                self.assertFalse(should_run('agenda','0 9 * * *',now,Path('nonexistent'))[0])
    def test_push_windows_final_and_active(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"matches.json"
            row={"iso":"2026-11-25","time":"21:00","status":"SENSE COMENÇAR"}
            def check(h,m,wanted,day=25):
                p.write_text(json.dumps({"matches":[row]}))
                now=datetime(2026,11,day,h,m,tzinfo=ZoneInfo("Europe/Madrid"))
                self.assertEqual(should_run("push","5,10,15,20,25,30,35,40,45,50,55 * * * *",now,p)[0],wanted)
            check(20,29,False)
            check(20,30,True)
            check(23,30,True)
            check(23,31,False)
            row["status"]="EN JOC"
            check(23,45,True)
            check(0,15,True,26)
            row["status"]="FINAL"
            check(23,20,True)
            check(23,45,False)
            row["status"]="AJORNAT"
            check(21,0,False)

if __name__=="__main__":
    unittest.main()
