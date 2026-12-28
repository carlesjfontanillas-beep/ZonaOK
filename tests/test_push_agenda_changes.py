import sys
import subprocess
from unittest.mock import patch
import unittest
from pathlib import Path
from datetime import datetime,timezone
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from zonaok_push_agenda_changes import prepare, publication_plan
from zonaok_push_outbox import add_records, blank, records

NOW=datetime(2026,12,7,9,tzinfo=timezone.utc)
class AgendaChanges(unittest.TestCase):
    def test_hc(self):
        old={'iso':'2026-12-12','time':'10:00','home':'A','away':'B','competition':'INFANTIL OR 1','leagueId':'','matchId':'','lastAgendaAt':'2026-12-05T05:00:00Z'}
        new={**old,'time':'11:00','lastAgendaAt':'2026-12-07T08:00:00Z','agendaScheduleChange':{'previousIso':old['iso'],'previousTime':old['time'],'capturedAt':'2026-12-07T08:00:00Z','proof':'unique-season-pair'}}
        def doc(row):return {'schema':'zonaok-partits-total-v1','season':'2026/2027','sources':{'agenda':{'capturedAt':row['lastAgendaAt']}},'matches':[row]}
        batch=prepare('HC',doc(old),doc(new),doc(new),NOW)
        self.assertEqual([x['event'] for x in batch['events']],['scheduleChange'])
        self.assertFalse(prepare('HC',doc(old),doc(new),doc(old),NOW)['events'])
        self.assertFalse(prepare('HC',doc(old),doc(new),doc({**new,'status':'AJORNAT'}),NOW)['events'])
    def test_hc_new_id_with_reschedule(self):
        old={'iso':'2026-12-12','time':'12:45','home':'CP MONTESQUIU','away':'AHC ANDORRA B','competition':'ALEVI PLATA 1','leagueId':'','matchId':'','lastAgendaAt':'2026-12-05T05:00:00Z'}
        new={**old,'iso':'2027-01-09','time':'12:30','leagueId':'4807','matchId':'123456','lastAgendaAt':'2026-12-07T08:00:00Z','agendaScheduleChange':{'previousIso':old['iso'],'previousTime':old['time'],'capturedAt':'2026-12-07T08:00:00Z','proof':'unique-season-pair'}}
        def doc(row):return {'schema':'zonaok-partits-total-v1','season':'2026/2027','sources':{'agenda':{'capturedAt':row['lastAgendaAt']}},'matches':[row]}
        batch=prepare('HC',doc(old),doc(new),doc(new),NOW)
        self.assertEqual([x['event'] for x in batch['events']],['scheduleChange'])
        self.assertFalse(prepare('HC',doc(new),doc(new),doc(new),NOW)['events'])
        self.assertFalse(prepare('HC',doc(old),doc(new),doc(old),NOW)['events'])

    def test_hc_anonymous_official_calendar_date_change(self):
        old={'iso':'2026-12-12','time':'12:45','home':'CP MONTESQUIU',
             'away':'AHC ANDORRA B','competition':'ALEVI PLATA 1',
             'leagueId':'','matchId':'','lastAgendaAt':'2026-12-05T05:00:00Z'}
        new={**old,'iso':'2027-01-09','time':'12:30',
             'lastAgendaAt':'2026-12-07T08:00:00Z',
             'agendaScheduleChange':{'previousIso':old['iso'],
                 'previousTime':old['time'],'capturedAt':'2026-12-07T08:00:00Z',
                 'proof':'unique-official-calendar-pair-no-idp',
                 'officialLeagueId':'4790','officialCompetition':'ALEVI PLATA 8'}}
        def doc(rows):
            return {'schema':'zonaok-partits-total-v1','season':'2026/2027',
                    'sources':{'agenda':{'capturedAt':'2026-12-05T05:00:00Z'}},
                    'matches':rows}
        batch=prepare('HC',doc([old]),doc([new]),doc([new]),NOW)
        self.assertEqual(len(batch['events']),1)
        self.assertEqual(batch['events'][0]['event'],'scheduleChange')
        self.assertEqual(batch['events'][0]['fixture']['previousIso'],'2026-12-12')
        self.assertEqual(batch['events'][0]['fixture']['iso'],'2027-01-09')
        self.assertFalse(prepare('HC',doc([old,old]),doc([new]),doc([new]),NOW)['events'])
        self.assertFalse(prepare('HC',doc([old]),doc([new,new]),doc([new]),NOW)['events'])
        self.assertFalse(prepare('HC',doc([new]),doc([new]),doc([new]),NOW)['events'])
        self.assertFalse(prepare('HC',doc([old]),doc([new]),doc([{**new,'status':'AJORNAT'}]),NOW)['events'])

    def test_publication_plan_fresh_current_and_exact_pairs(self):
        old={'iso':'2026-12-12','time':'12:45','home':'A','away':'B',
             'competition':'ALEVI PLATA 1','leagueId':'','matchId':'',
             'lastAgendaAt':'2026-12-05T05:00:00Z'}
        new={**old,'time':'13:15','lastAgendaAt':'2026-12-07T08:00:00Z',
             'agendaScheduleChange':{'previousIso':old['iso'],'previousTime':old['time'],
                 'capturedAt':'2026-12-07T08:00:00Z','proof':'unique-season-pair'}}
        def doc(row):
            return {'schema':'zonaok-partits-total-v1','season':'2026/2027',
                    'sources':{'agenda':{'capturedAt':row['lastAgendaAt']}},'matches':[row]}
        docs={'previous':doc(old),'before':doc(old),'after':doc(new),'deployed':doc(new)}
        def fake_git(*args):
            if args[0]=='log':return 'after'
            if args==('rev-parse','after^'):return 'before'
            raise AssertionError(args)
        with patch('zonaok_push_agenda_changes.git',side_effect=fake_git), \
             patch('zonaok_push_agenda_changes.snapshot',side_effect=lambda sha,path:docs[sha]), \
             patch('zonaok_push_agenda_changes.subprocess.run') as ancestor:
            got=publication_plan('previous','deployed',NOW)
            self.assertEqual(len(got),1)
            event=prepare('HC',doc(old),doc(new),doc(new),NOW)['events'][0]
            self.assertEqual(got,[{'before':'before','after':'after','events':[event['eventId']]}])
            ancestor.assert_called_with(['git','merge-base','--is-ancestor','previous','deployed'],check=True)
            self.assertEqual(publication_plan('previous','deployed',NOW),got)
            self.assertEqual(publication_plan('previous','deployed',datetime(2026,12,7,11,tzinfo=timezone.utc)),[])
            docs['deployed']=doc({**new,'time':'14:00'})
            self.assertEqual(publication_plan('previous','deployed',NOW),[])
            ancestor.side_effect=subprocess.CalledProcessError(1,'git merge-base')
            with self.assertRaises(subprocess.CalledProcessError):
                publication_plan('previous','deployed',NOW)
        packet=prepare('HC',doc(old),doc(new),doc(new),NOW)
        state=blank('hc-events')
        add_records(state,records('hc-events',packet),NOW.isoformat())
        state['items'][event['eventId']]['status']='done'
        add_records(state,records('hc-events',packet),NOW.isoformat())
        self.assertEqual(len(state['items']),1)
        self.assertEqual(state['items'][event['eventId']]['status'],'done')
        late=blank('hc-events')
        add_records(late,records('hc-events',packet),'2026-12-07T11:00:00+00:00')
        self.assertEqual(late['items'][event['eventId']]['status'],'expired')

    def test_he(self):
        old={'iso':'2026-12-12','time':'10:00','home':'A','away':'B','competition':'OK LIGA MASCULINA','leagueId':'3568','round':'J8','scheduleConfirmed':True}
        new={**old,'time':'11:00'}
        def doc(row):return {'source':'RFEP','rows':[row]}
        self.assertEqual([x['event'] for x in prepare('HE',doc(old),doc(new),doc(new),NOW)['events']],['scheduleChange'])
        self.assertFalse(prepare('HE',doc(old),doc(new),doc({**new,'timeProvisional':True}),NOW)['events'])
        self.assertFalse(prepare('HE',doc(old),doc(new),doc(old),NOW)['events'])
        # Only four visible HE leagues share agenda notifications.
        for league in ('3568','3569','3574','3575'):
            before={**old,'leagueId':league};after={**new,'leagueId':league}
            self.assertEqual([x['event'] for x in prepare('HE',doc(before),doc(after),doc(after),NOW)['events']],['scheduleChange'])
        for league in ('3571','3572','3573','3592','3593'):
            before={**old,'leagueId':league};after={**new,'leagueId':league}
            self.assertFalse(prepare('HE',doc(before),doc(after),doc(after),NOW)['events'])
if __name__=='__main__':unittest.main()
