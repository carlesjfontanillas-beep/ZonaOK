import sys
import unittest
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from zonaok_agenda_dates_review import combine_agenda_cards


class AgendaCards(unittest.TestCase):
    def setUp(self):
        self.today = '2026-12-15'
        self.future = dict(competition='ALEVÍ OR 3', home='A', away='B',
                           iso='2026-12-20', time='17:00', homeScore=None, awayScore=None)
        self.played = dict(self.future, iso='2026-12-14', homeScore=0, awayScore=0)
        self.old = [self.future, self.played]
        self.views = dict(temporada=self.view(self.future), jugados=self.view(self.played))

    def view(self,*rows):
        return dict(rows=list(rows), selected=True, invalid=0, found=len(rows))

    def test_reads_both_periods_and_preserves_zero_zero(self):
        self.assertEqual(combine_agenda_cards(self.views,self.old,self.today),self.old)

    def test_rejects_wrong_period_and_empty_view(self):
        self.views['jugados']['selected']=False
        with self.assertRaisesRegex(RuntimeError,'jugados'):
            combine_agenda_cards(self.views,self.old,self.today)
        self.views['jugados']=self.view()
        with self.assertRaisesRegex(RuntimeError,'jugados'):
            combine_agenda_cards(self.views,self.old,self.today)

    def test_rejects_large_loss_of_known_future_fixtures(self):
        old=self.old+[dict(self.future,home=f'Club {i}') for i in range(5)]
        with self.assertRaisesRegex(RuntimeError,'Cobertura.*temporada'):
            combine_agenda_cards(self.views,old,self.today)

    def test_rejects_conflicting_scores(self):
        self.views['temporada']=self.view(self.future,dict(self.played,homeScore=2))
        with self.assertRaisesRegex(RuntimeError,'contradictoris'):
            combine_agenda_cards(self.views,self.old,self.today)

    def test_calendar_confirmation_is_required_in_recovery_too(self):
        import asyncio
        from datetime import date
        from unittest.mock import patch
        from zonaok_agenda_daily import recover_calendar_schedules
        candidate=dict(self.future,time='12:00')
        for verdict in (False,True):
            report={'agendaFormat':'cards'}
            verified=[(0,candidate,'official competition calendar')] if verdict else []
            with patch('zonaok_agenda_dates_review.calendar_check',return_value=(verified,[],[],0)):
                out=asyncio.run(recover_calendar_schedules(None,report,[self.future],[candidate],
                                                          today=date(2026,12,15)))
            self.assertEqual(out[0]['time'],candidate['time'] if verdict else self.future['time'])
            self.assertEqual(report['unconfirmedCardScheduleChanges'],int(not verdict))
