import asyncio,sys,unittest
from unittest.mock import AsyncMock,patch
from datetime import date,datetime,timezone
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from zonaok_agenda_daily import merge,recover_calendar_schedules,validate_publication,resolve_state_logo
from zonaok_push_events import detect
from zonaok_schedule_gate import should_run
class DailyAgenda(unittest.TestCase):
    def row(self,iso='2026-11-27',home='A',away='B',**kw):
        return dict(iso=iso,time='17:00',competition='INFANTIL OR 10',home=home,away=away,homeScore=None,awayScore=None,status='',**kw)
    def run_merge(self,old,new):
        return merge({'schema':'zonaok-partits-total-v1','season':'2026/2027','matches':old},{'kind':'agenda-daily','season':'2026/2027','capturedAt':'2026-11-28T09:00:00Z','rows':new})
    def test_recover_yesterday_preserve_existing(self):
        a=self.row();b=self.row(home='C',away='D')
        b.update(homeScore=1,awayScore=2,lastDirecteAt='2026-11-27T18:00:00Z')
        out,report=self.run_merge([a,b],[dict(a,homeScore=4,awayScore=0),dict(b,homeScore=9,awayScore=9)])
        self.assertEqual(report['recoveredResultCount'],1)
        self.assertEqual(out['matches'][0]['status'],'FINAL')
        self.assertEqual(out['matches'][1]['homeScore'],1)
    def test_schedule_change_without_id_and_push(self):
        a=self.row(iso='2026-12-01')
        out,report=self.run_merge([a],[dict(a,time='19:00')])
        self.assertEqual(len(out['matches']),1)
        self.assertEqual(report['scheduleChangeCount'],1)
        before={'schema':'zonaok-partits-total-v1','season':'2026/2027','matches':[a]}
        events=detect(before,out,since=datetime(2026,11,27,9,tzinfo=timezone.utc),now=datetime(2026,11,28,9,1,tzinfo=timezone.utc),source='agenda')
        self.assertEqual([e['event'] for e in events],['scheduleChange'])
    def test_ambiguous_never_duplicate(self):
        a=self.row(iso='2026-12-01');b=dict(a,iso='2026-12-08')
        out,report=self.run_merge([a,b],[dict(a,time='19:00'),dict(b,time='20:00')])
        self.assertEqual(report['scheduleChangeCount'],0)
        self.assertEqual(len(out['matches']),2)
    def test_existing_official_slot_removes_stale_duplicate(self):
        a=dict(self.row(iso='2026-11-29',home='SHUM GRUES VIÑOLAS C',away='CH PALAFRUGELL A'),competition='PREBENJAMI PLATA GIRONA',time='09:15')
        b=dict(a,time='10:15')
        # Add an unrelated match so the existing source coverage guard remains active.
        others=[self.row(iso='2026-12-01',home='X'+str(i),away='Y'+str(i)) for i in range(5)]
        out,report=self.run_merge([a,b]+others,[b]+others)
        self.assertEqual(report['duplicatesRemoved'],1)
        self.assertEqual(report['unresolvedCount'],0)
        self.assertEqual([r['time'] for r in out['matches'] if r['home']==a['home']],['10:15'])
        self.assertEqual(report['catalogBefore']-report['catalogAfter'],1)
        out,report=self.run_merge([dict(a,matchId='12345',leagueId='4786'),dict(b,matchId='54321',leagueId='4786')]+others,[b]+others)
        self.assertEqual(report['duplicatesRemoved'],0)
        self.assertEqual(len(out['matches']),7)
        self.assertEqual(report['conflicts'][0]['possible'],[('2026-11-29','10:15')])
    def test_duplicate_pair_both_old_slots_changed(self):
        a=dict(self.row(iso='2027-01-09'),time='13:55')
        b=dict(a,iso='2027-01-10',time='10:15')
        c=dict(a,iso='2027-01-11',time='19:30')
        others=[self.row(iso='2026-12-01',home='X'+str(i),away='Y'+str(i)) for i in range(5)]
        out,report=self.run_merge([a,b]+others,[c]+others)
        self.assertEqual(report['duplicatesRemoved'],1)
        self.assertEqual(report['scheduleChangeCount'],1)
        self.assertEqual(report['unresolvedCount'],0)
        fixed=[r for r in out['matches'] if r['home']==a['home']][0]
        self.assertEqual((fixed['iso'],fixed['time']),(c['iso'],c['time']))
        self.assertEqual(fixed['agendaScheduleChange']['previousIso'],b['iso'])
        before={'schema':'zonaok-partits-total-v1','season':'2026/2027','matches':[a,b]+others}
        self.assertEqual([e['event'] for e in detect(before,out,since=datetime(2026,11,27,9,tzinfo=timezone.utc),now=datetime(2026,11,28,9,1,tzinfo=timezone.utc),source='agenda')],['scheduleChange'])
    def test_provisional_time_kept_until_official_change(self):
        a=dict(self.row(iso='2027-01-09'),time='13:55')
        out,report=self.run_merge([a],[a])
        self.assertEqual(report['scheduleChangeCount'],0)
        self.assertEqual(out['matches'][0]['time'],'13:55')
    def test_publication_allows_only_audited_removal(self):
        a=dict(self.row(iso='2026-12-01'),time='13:55')
        b=dict(a,time='17:00')
        others=[self.row(iso='2026-12-01',home='X'+str(i),away='Y'+str(i)) for i in range(5)]
        before={'schema':'zonaok-partits-total-v1','season':'2026/2027','matches':[a,b]+others}
        packet={'kind':'agenda-daily','season':'2026/2027','capturedAt':'2026-11-28T09:00:00Z','rows':[b]+others}
        out,report=merge(before,packet)
        self.assertEqual(validate_publication(before,out,packet,report),1)
        with self.assertRaises(ValueError):
            validate_publication(before,dict(out,matches=out['matches'][1:]),packet,report)
        with self.assertRaises(ValueError):
            validate_publication(before,out,packet,dict(report,duplicateRepairs=[]))
    def test_state_leagues_not_required_in_catalan_agenda(self):
        a=dict(self.row(),competition='OK LIGA MASCULINA',home='BARÇA',away='PONS LLEIDA',homeScore=4,awayScore=2)
        b=dict(a,iso='2026-12-01',homeScore=None,awayScore=None)
        c=dict(a,home='CPV',away='PONS LLEIDA')
        d=dict(a,home='SHUM FRIT RAVICH',homeScore=None,awayScore=None)
        e=dict(d,home='CH LLORET VILA ESPORTIVA',status='AJORNAT')
        others=[self.row(iso='2026-12-01',home='X'+str(i),away='Y'+str(i)) for i in range(25)]
        out,report=self.run_merge([a,b,c,d,e]+others,others)
        self.assertEqual(len(out['matches']),30)
        self.assertEqual(report['stateAcceptedCount'],4)
        self.assertEqual(sorted(r['reason'] for r in report['conflicts']),['state_missing_result'])
        self.assertEqual(report['stateLogoFallbacks'][0]['shortTeam'],'CPV')
        self.assertFalse(any(r['reason']=='not_uniquely_found_in_agenda' for r in report['conflicts']))
    def test_official_calendar_overrides_previous_manual_choice(self):
        a=dict(self.row(iso='2026-11-29',home='CH LES FRANQUESES',away="UNIO ESPORTIVA D HORTA B"),competition='BCN BENJAMI PLATA 3',time='10:45')
        b=dict(a,iso='2026-11-28',time='17:00')
        out,report=self.run_merge([a],[b])
        self.assertEqual(report['scheduleChangeCount'],1)
        self.assertEqual(report['unresolvedCount'],0)
        self.assertEqual((out['matches'][0]['iso'],out['matches'][0]['time']),('2026-11-28','17:00'))
    def test_state_logo_collision_and_safe_fallback(self):
        a=dict(self.row(),competition='OK LIGA PLATA SUR',home='CHM',away='SHA',homeScore=3,awayScore=6,homeLogo='https://sidgad.cloud/fecapa/images/logos_clubes/9999.png')
        e=resolve_state_logo(a,'home',{'9999':['CH MATARÓ A','CHM']})
        self.assertEqual(e['team'],'CH MATARÓ')
        self.assertIsNone(resolve_state_logo(a,'home',{'9999':['CH MATARÓ','CH MOLLERUSSA']}))
        self.assertIsNone(resolve_state_logo(a,'home',{}))
        b=dict(a,competition='OK LIGA MASCULINA',home='CPV',away='SHUM')
        e=resolve_state_logo(b,'home',{'9999':['CLUB PATÍ VILAFRANCA AKO']})
        self.assertEqual(e['team'],'AMETLLER ORIGEN CP VILAFRANCA')
        others=[self.row(iso='2026-12-01',home='X'+str(i),away='Y'+str(i)) for i in range(5)]
        doc={'schema':'zonaok-partits-total-v1','season':'2026/2027','matches':[a]+others,'clubAliases':{'9999':['CH MATARÓ A']}}
        packet={'kind':'agenda-daily','season':'2026/2027','capturedAt':'2026-11-28T09:00:00Z','rows':others}
        out,report=merge(doc,packet)
        self.assertEqual(report['stateLogoResolutions'][0]['team'],'CH MATARÓ')
        self.assertEqual(report['unresolvedCount'],0)
        self.assertEqual(validate_publication(doc,out,packet,report),0)
    def test_imminent_stale_agenda_uses_verified_veterans_calendar(self):
        def fixture(away,day):
            return dict(self.row(iso=day,home="FCBETERANS",away=away),
                        competition="LCV GRUP A",time="18:30",venue="PALAU BLAUGRANA")
        old=[fixture("CP CORBERA","2026-12-14"),fixture("CE ARENYS DE MUNT","2026-12-14"),
             fixture("CP BELL-LLOC","2026-12-18")]
        report={}
        official=[dict(old[0],iso="2027-02-01"),dict(old[1],iso="2027-01-18")]
        with patch("zonaok_agenda_dates_review.calendar_check",new_callable=AsyncMock) as check:
            check.return_value=([(i,r,"Calendari oficial FECAPA per IDP") for i,r in enumerate(official)],[],[],0)
            rows=asyncio.run(recover_calendar_schedules(None,report,old,list(old),today=date(2026,12,13)))
        self.assertEqual([x[0] for x in check.call_args.args[3]],[0,1])
        self.assertEqual(report["dailyCalendarCandidates"],2)
        doc={"schema":"zonaok-partits-total-v1","season":"2026/2027","matches":old}
        packet={"kind":"agenda-daily","season":"2026/2027","capturedAt":"2026-12-13T10:00:00Z","rows":rows}
        out,audit=merge(doc,packet)
        self.assertEqual(audit["scheduleChangeCount"],2)
        self.assertEqual({r["away"]: r["iso"] for r in out["matches"]},
                         {"CP CORBERA":"2027-02-01","CE ARENYS DE MUNT":"2027-01-18","CP BELL-LLOC":"2026-12-18"})
        self.assertEqual(validate_publication(doc,out,packet,audit),0)
        events=detect(doc,out,since=datetime(2026,12,13,9,tzinfo=timezone.utc),now=datetime(2026,12,13,10,1,tzinfo=timezone.utc),source="agenda")
        self.assertEqual([e["event"] for e in events],["scheduleChange","scheduleChange"])

    def test_nightly_reviews_future_through_end_of_season_and_notifies_only_confirmed(self):
        def fixture(away,day):
            return dict(self.row(iso=day,home="FCBETERANS",away=away),
                        competition="LCV GRUP A",time="18:30",venue="PALAU BLAUGRANA")
        yesterday=fixture("CP CORBERA","2026-12-13")
        later=fixture("CE ARENYS DE MUNT","2027-01-18")
        beyond=fixture("CP BELL-LLOC","2027-05-01")
        unavailable=fixture("CP VOLTREGA","2027-02-04")
        old=[yesterday,later,beyond,unavailable]
        incoming=[yesterday,later,dict(beyond,iso="2027-05-03"),dict(unavailable,iso="2027-02-05")]
        confirmed=[(0,dict(yesterday,iso="2027-02-01"),"IDP"),
                   (1,dict(later,iso="2027-01-21"),"IDP"),(2,beyond,"IDP")]
        report={}
        with patch("zonaok_agenda_dates_review.calendar_check",new_callable=AsyncMock) as check:
            check.return_value=(confirmed,[],[(3,"Source not verified",[])],1)
            rows=asyncio.run(recover_calendar_schedules(None,report,old,incoming,today=date(2026,12,14),full_audit=True))
        self.assertTrue(check.call_args.kwargs["full_audit"])
        self.assertEqual([x[0] for x in check.call_args.args[3]],[0,1,2,3])
        self.assertEqual(report["nightlyCalendar"]["fixtures"],4)
        self.assertEqual(report["nightlyCalendar"]["verified"],3)
        self.assertEqual(report["nightlyCalendar"]["unresolved"],1)
        self.assertEqual(len(report["nightlyCalendar"]["deferredChanges"]),1)
        self.assertEqual([r["iso"] for r in rows],["2027-02-01","2027-01-21","2027-05-01","2027-02-04"])
        doc={"schema":"zonaok-partits-total-v1","season":"2026/2027","matches":old}
        packet={"kind":"agenda-daily","season":"2026/2027","capturedAt":"2026-12-14T04:05:00Z","rows":rows,"captureReport":report}
        out,audit=merge(doc,packet)
        self.assertEqual(audit["scheduleChangeCount"],2)
        self.assertEqual(audit["nightlyCalendar"]["unresolved"],1)
        self.assertEqual(validate_publication(doc,out,packet,audit),0)
        events=detect(doc,out,since=datetime(2026,12,14,4,tzinfo=timezone.utc),now=datetime(2026,12,14,4,6,tzinfo=timezone.utc),source="agenda")
        self.assertEqual([e["event"] for e in events],["scheduleChange","scheduleChange"])
        _,repeat=merge(out,packet)
        self.assertEqual(repeat["scheduleChangeCount"],0)

    def test_daily_madrid_dst(self):
        # The timezone-aware workflow runs at 05:00 Madrid all year.
        for month,utc_hour in [(1,4),(7,3)]:
            now=datetime(2026,month,10,utc_hour,12,tzinfo=timezone.utc)
            self.assertTrue(should_run('agenda','0 5 * * *',now,Path('unused'))[0])
            self.assertFalse(should_run('agenda','0 8 * * *',now,Path('unused'))[0])
            outside=datetime(2026,month,10,utc_hour+1,12,tzinfo=timezone.utc)
            self.assertFalse(should_run('agenda','0 5 * * *',outside,Path('unused'))[0])
if __name__=='__main__':unittest.main()
