import importlib.util, json, os, tempfile, unittest
from pathlib import Path
SCRIPT=Path(__file__).resolve().parents[1]/'scripts'/'zonaok_fecapa_unificat.py'
spec=importlib.util.spec_from_file_location('zok_unificat',SCRIPT)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)


def packet(kind, rows, at='2026-11-23T18:00:00Z'):
    return {'schema':'zonaok-captura-v1','kind':kind,'season':'2026/2027','capturedAt':at,'rows':rows}


def row(mid='151001', league='4789', home='BARÇA', away='CP SANT CELONI'):
    return {'iso':'2026-11-22','time':'17:00','competition':'ALEVÍ OR 3','leagueId':league,
            'matchId':mid,'home':home,'away':away,'homeScore':None,'awayScore':None,
            'status':'','venue':'Pista A'}


class TestTargetedTerritories(unittest.TestCase):
    def test_only_pending_regions_and_exact_general_finals(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        now=datetime(2026,12,12,18,0,tzinfo=ZoneInfo('Europe/Madrid'))
        a={**row(),'iso':'2026-12-12','time':'17:00','competition':'BENJAMI BARCELONA'}
        b={**a,'matchId':'151002','competition':'BENJAMI GIRONA'}
        final={**a,'status':'FINAL','homeScore':2,'awayScore':1}
        self.assertEqual(m.pending_regional_tabs([a,b],[final],now),('GIRONA',))
        self.assertEqual(m.pending_regional_tabs([a,b],[],now),('BARCELONA','GIRONA'))
        self.assertEqual(m.pending_regional_tabs([final],[],now),())
        self.assertEqual(m.pending_regional_tabs([{**a,'time':'17:30'}],[],now),())
        self.assertEqual(m.pending_regional_tabs([{**a,'competition':'BENJAMI OR 2'}],[],now),m.REGIONAL_TABS)
        self.assertEqual(m.pending_regional_tabs([],[],now),m.REGIONAL_TABS)
        self.assertEqual(m.pending_regional_tabs([a],[{**final,'status':'EN JOC'}],now),('BARCELONA',))


class TestOverdueScoresAllCategories(unittest.TestCase):
    def test_calendar_recovery_all_hc_categories(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        now=datetime(2026,12,12,14,0,tzinfo=ZoneInfo('Europe/Madrid'))
        a={**row(),'iso':'2026-12-12','time':'11:00','competition':'INFANTIL PLATA 7'}
        b={**a,'matchId':'151002','competition':'OK LIGA'}
        self.assertEqual(m.base_calendar_targets([a,b],now,days=0,all_categories=True),{'4789':[a]})
        self.assertEqual(m.base_calendar_targets([a],now,days=0),{})
        self.assertEqual(m.base_calendar_targets([{**a,'homeScore':2,'awayScore':1}],now,days=0,all_categories=True),{})
    def test_scoreboard_accepts_full_three_hours(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        now=datetime(2026,12,12,14,0,tzinfo=ZoneInfo('Europe/Madrid'))
        a={**row(),'iso':'2026-12-12','time':'11:00','status':'FINAL','homeScore':2,'awayScore':1}
        self.assertTrue(m.urgent_scoreboard_row(a,now))
        self.assertFalse(m.urgent_scoreboard_row({**a,'time':'10:59'},now))


class TestDirecteAccess(unittest.TestCase):
    def test_denial_of_essential_script_stops_capture(self):
        diagnostic={'networkEvidence':[{'kind':'http','status':403,'resource':'script',
            'url':'https://www.server2.sidgad.es/new_portal/assets/js/sidgad-core.js'}]}
        with self.assertRaises(PermissionError):
            m.require_directe_access(diagnostic)
        self.assertFalse(diagnostic['publishSafe'])
        self.assertEqual(diagnostic['accessDenied'][0]['status'],403)

    def test_nonessential_asset_or_normal_response_does_not_stop(self):
        diagnostic={'networkEvidence':[
            {'kind':'http','status':403,'resource':'image','url':'https://sidgad.cloud/logo.png'},
            {'kind':'http','status':200,'resource':'script','url':'https://www.server2.sidgad.es/new_portal/assets/js/sidgad-core.js'}]}
        m.require_directe_access(diagnostic)
        self.assertEqual(m.directe_access_denials(diagnostic),[])


class TestDirecteRecoveryWindow(unittest.TestCase):
    def test_previous_day_scores_recovered_after_four_am(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        now=datetime(2026,12,1,8,45,tzinfo=ZoneInfo('Europe/Madrid'))
        match={**row(),'iso':'2026-11-30','time':'21:00','homeScore':4,'awayScore':1,'status':'FINAL'}
        self.assertTrue(m.direct_live_window(match,now))
        self.assertTrue(m.direct_live_window({**match,'status':''},now))
        self.assertFalse(m.direct_live_window({**match,'status':'EN JOC'},now))
        self.assertFalse(m.direct_live_window({**match,'status':'AJORNAT'},now))
        self.assertFalse(m.direct_live_window({**match,'homeScore':None,'awayScore':None},now))
        self.assertFalse(m.direct_live_window({**match,'iso':'2026-11-23'},now))
        self.assertFalse(m.direct_live_window({**match,'iso':'2026-12-02'},now))

    def test_all_categories_start_thirty_minutes_before(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        zone=ZoneInfo('Europe/Madrid')
        match={**row(),'iso':'2026-12-01','time':'21:00'}
        for category in ('ALEVÍ OR 3','NACIONAL CATALANA MASCULINA'):
            match['competition']=category
            self.assertFalse(m.direct_live_window(match,datetime(2026,12,1,20,29,tzinfo=zone)))
            self.assertTrue(m.direct_live_window(match,datetime(2026,12,1,20,30,tzinfo=zone)))


class TestUnified(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.old=os.getcwd();os.chdir(self.tmp.name)
        self.empty={'schema':'zonaok-partits-total-v1','season':'2026/2027','sources':{},'matches':[]}
    def tearDown(self):os.chdir(self.old);self.tmp.cleanup()
    def test_agenda_adds_and_constructs_acta_url_without_claiming_available(self):
        got,stats=m.merge_unified(packet('agenda',[row()]),self.empty,'agenda')
        self.assertEqual(stats['new'],1);self.assertEqual(got['stats']['withActaLinks'],1)
        p=got['matches'][0]
        self.assertEqual(p['actaUrl'],'https://www.hoqueipatins.fecapa.cat/?liga=4789&vista=calendar&partido=151001')
        self.assertEqual(p['actaState'],'pending')
    def test_directe_only_updates_existing_and_preserves_other_rows(self):
        a,_=m.merge_unified(packet('agenda',[row(),row(mid='151002',home='CC VILANOVA')]),self.empty,'agenda')
        upd={**row(),'homeScore':3,'awayScore':1,'status':'FINAL'}
        ghost={**row(mid='199999',home='INVENTAT'),'homeScore':5,'awayScore':0}
        b,stats=m.merge_unified(packet('directe',[upd,ghost],at='2026-11-23T19:00:00Z'),a,'directe')
        self.assertEqual(stats['unmatched'],1)
        self.assertEqual(len(b['matches']),2)
        self.assertEqual(next(x for x in b['matches'] if x['matchId']=='151001')['homeScore'],3)
        self.assertIsNone(next(x for x in b['matches'] if x['matchId']=='151002')['homeScore'])
    def test_state_final_registration_and_idempotent_score_merge(self):
        official={**row(mid='',league='',home='BAR',away='LLO'),
                  'iso':'2026-11-29','time':'12:00','competition':'OK LIGA MASCULINA',
                  'homeScore':3,'awayScore':1,'status':'FINAL'}
        data=packet('directe',[official],at='2026-12-01T10:00:00Z')
        seeded,added=m.register_state_final_fixtures(data,self.empty)
        self.assertEqual(len(added),1)
        self.assertIsNone(seeded['matches'][0]['homeScore'])
        got,stats=m.merge_unified(data,seeded,'directe')
        self.assertEqual((stats['updated'],stats['unmatched']),(1,0))
        self.assertEqual((got['matches'][0]['homeScore'],got['matches'][0]['awayScore']),(3,1))
        self.assertFalse(got['matches'][0]['matchId'])
        self.assertFalse(got['matches'][0]['leagueId'])
        self.assertFalse(got['matches'][0]['actaUrl'])
        again,added=m.register_state_final_fixtures(data,got)
        self.assertFalse(added)
        self.assertEqual(again['matches'],got['matches'])

    def test_state_registration_refuses_unknown_nonfinal_or_duplicate(self):
        official={**row(mid='',league='',home='CPV',away='BAR'),
                  'iso':'2026-11-29','time':'12:00','competition':'OK LIGA MASCULINA',
                  'homeScore':3,'awayScore':1,'status':'FINAL'}
        def run(rows,base=self.empty):
            return m.register_state_final_fixtures(packet('directe',rows,at='2026-12-01T10:00:00Z'),base)
        for changes in ({'status':'EN JOC'},{'status':''},{'home':'UNKNOWN'},
                        {'iso':'2026-12-02'},{'competition':'ALEVI OR 3'},{'matchId':'151001'}):
            self.assertFalse(run([{**official,**changes}])[1])
        self.assertFalse(run([official,{**official,'time':'13:00'}])[1])
        existing={**self.empty,'matches':[{**official,'home':'CP VOLTREGA MOVENTO STERN','time':'13:00'}]}
        self.assertFalse(run([official],existing)[1])
        got,added=run([official])
        self.assertEqual(added[0]['identityPending'],['home'])
        self.assertEqual(got['matches'][0]['home'],'CPV')
        self.assertEqual(len(got['matches'][0]['stateIdentityCandidates']['home']),2)

    def test_directe_suspended_midnight_updates_unique_unplayed_fixture(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        old={**row(mid='',league='',home='GEIEG',away='CLUB PATI CALAFELL'),'iso':'2026-12-01','time':'21:00','competition':'LCV MÀSTER 50'}
        upd={**old,'time':'00:00','status':'SUSPÈS'}
        now=datetime(2026,12,1,20,50,tzinfo=ZoneInfo('Europe/Madrid'))
        self.assertTrue(m.direct_live_window(upd,now))
        a,_=m.merge_unified(packet('agenda',[old]),self.empty,'agenda')
        b,stats=m.merge_unified(packet('directe',[upd],at='2026-12-01T19:50:00Z'),a,'directe')
        self.assertEqual(stats['updated'],1)
        self.assertEqual(len(b['matches']),1)
        self.assertEqual(b['matches'][0]['time'],'00:00')
        self.assertEqual(b['matches'][0]['status'],'SUSPÈS')
        self.assertIsNone(b['matches'][0]['homeScore'])
        c,stats=m.merge_unified(packet('directe',[{**old,'status':'SENSE COMENÇAR'}],at='2026-12-01T20:00:00Z'),b,'directe')
        self.assertEqual(c['matches'][0]['time'],'00:00')
        dup={**a,'matches':[old,{**old,'time':'22:00'}]}
        d,stats=m.merge_unified(packet('directe',[upd],at='2026-12-01T19:50:00Z'),dup,'directe')
        self.assertEqual(stats['unmatched'],1)
        self.assertEqual({x['time'] for x in d['matches']},{'21:00','22:00'})
        scored={**a,'matches':[{**old,'homeScore':2,'awayScore':1,'status':'FINAL'}]}
        e,stats=m.merge_unified(packet('directe',[upd],at='2026-12-01T19:50:00Z'),scored,'directe')
        self.assertEqual(e['matches'][0]['time'],'21:00')
        self.assertEqual(e['matches'][0]['homeScore'],2)
    def test_directe_valls_castellar_aliases_and_final(self):
        old={**row(mid='',league='',home='HC VALLS',away='HOQUEI CLUB CASTELLAR'),
             'iso':'2026-11-26','time':'19:30','competition':'3ª CATALANA GRUP E'}
        a,_=m.merge_unified(packet('agenda',[old]),self.empty,'agenda')
        upd={**old,'home':'HCV','away':'HCC','competition':'3ª CATALANA',
             'homeScore':1,'awayScore':1,'status':'FINAL'}
        b,stats=m.merge_unified(packet('directe',[upd],at='2026-11-26T20:00:00Z'),a,'directe')
        self.assertEqual(stats['updated'],1)
        self.assertEqual((b['matches'][0]['homeScore'],b['matches'][0]['awayScore']),(1,1))
        self.assertEqual(b['matches'][0]['home'],'HC VALLS')
        self.assertEqual(b['matches'][0]['competition'],'3ª CATALANA GRUP E')
    def test_directe_aliases_reject_ambiguous_conflicting_or_wrong_hour(self):
        old={**row(mid='151001',league='4789',home='HC VALLS',away='HOQUEI CLUB CASTELLAR')}
        upd={**old,'leagueId':'','matchId':'','home':'HCV','away':'HCC','competition':'3ª CATALANA'}
        self.assertIsNone(m.match_index([old,{**old,'matchId':'151002'}],upd,'directe'))
        self.assertIsNone(m.match_index([old],{**upd,'leagueId':'4789','matchId':'151002'},'directe'))
        self.assertIsNone(m.match_index([old],{**upd,'time':'17:05'},'directe'))
        self.assertIsNone(m.match_index([old],{**upd,'away':'XYZ'},'directe'))
        self.assertFalse(m.directe_team_alias('CP SANT CELONI A','CPSCB'))
        self.assertFalse(m.directe_team_alias('FC BARCELONA VETERANS','FCB'))
    def test_official_club_alias_table_persists_and_matches(self):
        logo=lambda n:f'https://sidgad.cloud/fecapa/images/logos_clubes/{n}.png'
        old={**row(mid='',league='',home='CLUB PATI EXEMPLE A',away='HOQUEI MOSTRA B'),
             'homeLogo':logo(501),'awayLogo':logo(502)}
        a,_=m.merge_unified(packet('agenda',[old]),self.empty,'agenda')
        upd={**old,'home':'XYZ','away':'QWE','homeScore':2,'awayScore':3,'status':'FINAL'}
        b,stats=m.merge_unified(packet('directe',[upd],at='2026-11-23T19:00:00Z'),a,'directe')
        self.assertEqual(stats['updated'],1)
        self.assertEqual(b['matches'][0]['homeScore'],2)
        self.assertEqual(b['clubAliases']['501'],['CLUB PATI EXEMPLE A','XYZ'])
        self.assertEqual(b['clubAliases']['502'],['HOQUEI MOSTRA B','QWE'])
        index=m.club_alias_index(b['clubAliases'])
        self.assertTrue(m.directe_team_alias('CLUB PATI EXEMPLE A','XYZ',index))
        self.assertFalse(m.directe_team_alias('CLUB PATI EXEMPLE A','CPEA',index))
        self.assertFalse(m.official_logo_id('https://example.com/501.png'))
    def test_club_alias_conflicting_logo_is_not_used(self):
        table={'501':['CLUB PATI EXEMPLE A','XYZ'],'502':['XYZ','HOQUEI MOSTRA B']}
        index=m.club_alias_index(table)
        self.assertFalse(m.directe_team_alias('CLUB PATI EXEMPLE A','XYZ',index))
        self.assertFalse(m.directe_team_alias('HOQUEI MOSTRA B','XYZ',index))
    def test_older_directe_does_not_replace_newer_result(self):
        a,_=m.merge_unified(packet('agenda',[row()]),self.empty,'agenda')
        new={**row(),'homeScore':4,'awayScore':2}
        b,_=m.merge_unified(packet('directe',[new],at='2026-11-23T19:00:00Z'),a,'directe')
        stale={**new,'homeScore':0,'awayScore':0}
        c,stats=m.merge_unified(packet('directe',[stale],at='2026-11-23T18:00:00Z'),b,'directe')
        self.assertEqual(c['matches'][0]['homeScore'],4);self.assertEqual(stats['unchanged'],1)
    def test_acta_pending_does_not_downgrade_verified(self):
        a,_=m.merge_unified(packet('agenda',[row()]),self.empty,'agenda')
        url=m.make_match_url('4789','151001')
        act={'leagueId':'4789','matchId':'151001','actaUrl':url,'actaState':'available','actaCheckedAt':'2026-11-23T20:00:00Z'}
        b,_=m.merge_unified(packet('actes',[act],at='2026-11-23T20:00:00Z'),a,'actes')
        act2={**act,'actaState':'pending','actaCheckedAt':'2026-11-23T21:00:00Z'}
        c,_=m.merge_unified(packet('actes',[act2],at='2026-11-23T21:00:00Z'),b,'actes')
        self.assertEqual(c['matches'][0]['actaState'],'available')
    def test_compat_app_schemas_and_fixtures(self):
        a,_=m.merge_unified(packet('agenda',[row()]),self.empty,'agenda')
        ret=m.write_compatibility(a)
        self.assertFalse(Path('zonaok-tots-agenda.json').exists())
        results=json.loads(Path('zonaok-tots-resultats-7dies.json').read_text())
        actes=json.loads(Path('zonaok-actes.json').read_text())
        self.assertEqual(results['kind'],'resultats-7dies')
        self.assertEqual(results['agendaCount'],1)
        self.assertEqual(actes['fixtures'][0]['id'],'151001')
        self.assertEqual(actes['fixtures'][0]['actaUrl'],m.make_match_url('4789','151001'))
    def test_capture_empty_does_not_publish(self):
        with self.assertRaises(ValueError):m.merge_unified(packet('agenda',[]),self.empty,'agenda')
    def test_protect_existing_json_unknown_schema(self):
        Path('zonaok-tots-partits.json').write_text('{"schema":"unknown","matches":[]}')
        with self.assertRaises(ValueError):m.load_unified(Path('zonaok-tots-partits.json'))
    def test_reconcile_original_legacy_agenda(self):
        Path('zonaok-tots-agenda.json').write_text(json.dumps({'schema':'zonaok-all-v1','rows':[row()]}))
        x=m.load_unified(Path('zonaok-tots-partits.json'))
        self.assertEqual(len(x['matches']),1)

    def test_group_disambiguates_official_shared_code(self):
        from unittest.mock import patch
        a={**row(mid='',league='4784',home='CP SANT CELONI A',away='RIVAL A'),'competition':'JUVENIL OR 8'}
        b={**row(mid='',league='4784',home='CP SANT CELONI B',away='RIVAL B'),'competition':'JUVENIL OR 6'}
        groups={
            'JUVENIL OR 8':{'4784':{('CP SANT CELONI A','CPSC'):{'4784'},('RIVAL A','RVA'):{'4784'}}},
            'JUVENIL OR 6':{'4784':{('CP SANT CELONI B','CPSC'):{'4784'},('RIVAL B','RVB'):{'4784'}}},
        }
        pairs={k:v for g in groups.values() for p in g.values() for k,v in p.items()}
        incoming={**b,'leagueId':'','competition':'JUVENIL OR','home':'CPSC','away':'RVB'}
        with patch.object(m,'catalog_group_aliases',return_value=groups):
            self.assertEqual(m.match_index([a,b],incoming,'directe',standing_aliases=pairs),1)
            self.assertIsNone(m.match_index([a,b,{**b}],incoming,'directe',standing_aliases=pairs))
            self.assertIsNone(m.match_index([a,b],{**incoming,'away':'UNKNOWN'},'directe',standing_aliases=pairs))
            self.assertEqual(m.match_index([a,b],{**incoming,'competition':'JUVENIL OR 6'},'agenda',standing_aliases=pairs),1)

    def test_one_side_unknown_requires_unique_fixture_and_category(self):
        from unittest.mock import patch
        a={**row(mid='',league='4784',home='CLUB EXEMPLE A',away='RIVAL A'),'competition':'JUVENIL OR 6'}
        incoming={**a,'leagueId':'','competition':'JUVENIL OR','home':'CEX','away':'NOVASIGLA'}
        pairs={('CLUB EXEMPLE A','CEX'):{'4784'}}
        with patch.object(m,'catalog_group_aliases',return_value={}):
            self.assertEqual(m.match_index([a],incoming,'directe',standing_aliases=pairs),0)
            self.assertIsNone(m.match_index([a,{**a,'away':'RIVAL B'}],incoming,'directe',standing_aliases=pairs))
            self.assertIsNone(m.match_index([a],{**incoming,'competition':'INFANTIL OR'},'directe',standing_aliases=pairs))



class TestBaseCalendarFallback(unittest.TestCase):
    def setUp(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        self.now=datetime(2026,11,28,21,30,tzinfo=ZoneInfo('Europe/Madrid'))
        self.old={**row(mid='',league='',home='CP A',away='CP B'),'iso':'2026-11-28','time':'10:00','competition':'BCN BENJAMÍ OR 2'}
        self.known={**self.old,'iso':'2026-11-21','leagueId':'4810','matchId':'152345'}
        self.official={**self.old,'leagueId':'4810','matchId':'152346','homeScore':2,'awayScore':1,'status':'FINAL'}

    def test_exact_league_and_overdue_only(self):
        late={**self.old,'time':'21:00'}
        self.assertEqual(m.base_calendar_targets([self.old,self.known,late],self.now),{'4810':[self.old]})
        ambiguous={**self.known,'leagueId':'4811'}
        self.assertEqual(m.base_calendar_targets([self.old,self.known,ambiguous],self.now),{})

    def test_calendar_requires_unique_fixture_and_official_ids(self):
        got=m.base_calendar_scores([self.old],[self.official],[self.old,self.known])
        self.assertEqual(len(got),1)
        self.assertEqual(got[0]['status'],'FINAL')
        self.assertTrue(got[0]['calendarFallback'])
        self.assertEqual(m.base_calendar_scores([self.old],[self.official,self.official],[self.old,self.known]),[])
        self.assertEqual(m.base_calendar_scores([self.old],[{**self.official,'matchId':''}],[self.old]),[])
        self.assertEqual(m.base_calendar_scores([self.old],[self.official],[self.old,self.old]),[])

    def test_no_invented_final_or_live_result(self):
        self.assertEqual(m.base_calendar_scores([self.old],[{**self.official,'status':''}],[self.old])[0]['status'],'')
        self.assertEqual(m.base_calendar_scores([self.old],[{**self.official,'status':'EN JOC'}],[self.old]),[])

    def test_reschedule_without_previous_id(self):
        old={**self.old,'homeScore':None,'awayScore':None,'status':''}
        official={**old,'iso':'2027-01-09','time':'12:30','leagueId':'4810','matchId':'152346'}
        found=m.calendar_schedule_changes([old],[official],[old],self.now)
        self.assertEqual(len(found),1)
        prev={'schema':'zonaok-partits-total-v1','season':'2026/2027','matches':[old],'sources':{}}
        got,_=m.merge_unified(packet('directe',found,at='2026-11-28T20:30:00Z'),prev,'directe')
        self.assertEqual(len(got['matches']),1)
        changed=got['matches'][0]
        self.assertEqual((changed['iso'],changed['time'],changed['matchId']),('2027-01-09','12:30','152346'))
        self.assertEqual(changed['agendaScheduleChange']['previousIso'],old['iso'])
        self.assertEqual(changed['agendaScheduleChange']['previousTime'],old['time'])

    def test_reschedule_known_id_and_ambiguity(self):
        old={**self.old,'leagueId':'4810','matchId':'152346','homeScore':None,'awayScore':None,'status':''}
        official={**old,'iso':'2027-01-09','time':'12:30'}
        self.assertEqual(len(m.calendar_schedule_changes([old],[official],[old],self.now)),1)
        self.assertEqual(m.calendar_schedule_changes([old],[official,official],[old],self.now),[])
        scored={**old,'homeScore':1,'awayScore':2}
        self.assertEqual(m.calendar_schedule_changes([scored],[official],[scored],self.now),[])
        anonymous={**old,'matchId':''}
        self.assertEqual(m.calendar_schedule_changes([anonymous],[official],[anonymous,{**anonymous,'iso':'2026-12-01'}],self.now),[])

    def test_fallback_does_not_replace_concurrent_result(self):
        old={**self.old,'homeScore':3,'awayScore':2,'status':'FINAL'}
        prev={'schema':'zonaok-partits-total-v1','season':'2026/2027','matches':[old],'sources':{}}
        got,_=m.merge_unified(packet('directe',[{**self.official,'calendarFallback':True}],at='2026-11-28T20:30:00Z'),prev,'directe')
        self.assertEqual((got['matches'][0]['homeScore'],got['matches'][0]['awayScore']),(3,2))


class TestTerritorialCategoryNavigation(unittest.IsolatedAsyncioTestCase):
    async def test_only_unique_visible_navigation_control(self):
        from unittest.mock import AsyncMock, MagicMock
        def node(visible,nav):
            n=MagicMock()
            n.is_visible=AsyncMock(return_value=visible)
            n.evaluate=AsyncMock(return_value=nav)
            return n
        good,badge,hidden=node(True,True),node(True,False),node(False,True)
        page=MagicMock()
        page.get_by_text.return_value.all=AsyncMock(return_value=[good,badge,hidden])
        self.assertIs(await m.territorial_navigation_control(page,r'^BENJAM[IÍ]$'),good)
        page.get_by_text.return_value.all=AsyncMock(return_value=[good,node(True,True)])
        self.assertIsNone(await m.territorial_navigation_control(page,r'^BENJAM[IÍ]$'))

    async def test_category_filters_reject_other_territory_and_capture_verified(self):
        from unittest.mock import AsyncMock, MagicMock, patch
        good=MagicMock();good.click=AsyncMock()
        page=MagicMock();page.wait_for_timeout=AsyncMock()
        official={**row(),'homeScore':2,'awayScore':1,'competition':'BENJAMÍ LLEIDA'}
        page.evaluate=AsyncMock(side_effect=[
            {'seasonText':'2026/2027','counts':{'territoryMatched':0},'rows':[official]},
            {'seasonText':'2026/2027','counts':{'territoryMatched':1},'rows':[official]},
        ])
        with patch.object(m,'territorial_navigation_control',new=AsyncMock(side_effect=[good,good,None,None])):
            rows,reports=await m.territorial_category_captures(page,'LLEIDA')
        self.assertEqual(rows,[official,official])
        self.assertEqual(reports['TOTES']['status'],'unchanged_without_territorial_header')
        self.assertEqual(reports['BENJAMI']['withScores'],1)
        self.assertEqual(reports['PREBENJAMI']['status'],'control_unavailable')


    def test_sidebar_keeps_official_rows_without_region_badge(self):
        official={**row(),'homeScore':2,'awayScore':1,'competition':'PREBENJAMÍ PLATA-BRONZE F1'}
        prior={**official,'competition':'BCN BENJAMÍ OR 2'}
        before={'seasonText':'2026/2027','counts':{'territoryMatched':0},'rows':[prior]}
        after={**before,'rows':[official]}
        batch,status=m.sidebar_capture(after,m.sidebar_fixture_signature(before))
        self.assertEqual(batch,[official])
        self.assertEqual(status,'changed_without_territorial_header')
        self.assertEqual(m.sidebar_capture(after,m.sidebar_fixture_signature(after))[1],
                         'unchanged_without_territorial_header')
        self.assertEqual(m.sidebar_capture({**after,'errors':['Temporada no verificada']}),([], 'unverified_or_empty'))


class TestMissingOfficialIdentityRecovery(unittest.TestCase):
    def setUp(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        self.now=datetime(2026,12,12,23,30,tzinfo=ZoneInfo('Europe/Madrid'))
        self.old={**row(mid='',league='',home='SE LA SALLE BONANOVA B',away='CH MATARÓ B'),
                  'iso':'2026-12-12','time':'12:30','competition':'BCN BENJAMÍ PLATA 3',
                  'homeScore':1,'awayScore':3,'scoreSource':'En directe'}
        self.known={**row(mid='155303',league='4811',home='SE LA SALLE BONANOVA B',away='MOLLET HC B'),
                    'iso':'2026-10-24','time':'10:00','competition':'BCN BENJAMÍ PLATA 3',
                    'homeScore':4,'awayScore':9}
        self.official={**self.old,'leagueId':'4811','matchId':'155327',
                       'homeScore':1,'awayScore':3}

    def test_scored_fixture_with_missing_id_is_recovered_by_hourly_target(self):
        self.assertEqual(m.base_calendar_targets([self.known,self.old],self.now,days=1,all_categories=True),{})
        got=m.base_calendar_targets([self.known,self.old],self.now,days=1,all_categories=True,
                                    include_scored_identity=True)
        self.assertEqual(got,{'4811':[self.old]})

    def test_identity_only_keeps_existing_result_and_provides_exact_acta_link(self):
        found=m.base_calendar_identities([self.old],[self.official],[self.old,self.known])
        self.assertEqual(len(found),1)
        self.assertTrue(found[0]['calendarIdentityOnly'])
        self.assertIsNone(found[0]['homeScore'])
        prev={'schema':'zonaok-partits-total-v1','season':'2026/2027',
              'matches':[self.old,self.known],'sources':{}}
        got,diag=m.merge_unified(packet('directe',found,at='2026-12-12T22:30:00Z'),prev,'directe')
        updated=next(x for x in got['matches'] if x['home']=='SE LA SALLE BONANOVA B' and x['away']=='CH MATARÓ B')
        self.assertEqual((updated['leagueId'],updated['matchId']),('4811','155327'))
        self.assertEqual((updated['homeScore'],updated['awayScore']),(1,3))
        self.assertEqual(updated['scoreSource'],'En directe')
        self.assertEqual(updated['actaUrl'],m.make_match_url('4811','155327'))
        self.assertEqual(diag['updated'],1)

    def test_identity_recovery_does_not_replace_scored_or_invent_unscored_result(self):
        # The existing live scoreboard is authoritative for its own score.
        official={**self.official,'homeScore':8,'awayScore':1,'status':'FINAL'}
        self.assertEqual(m.base_calendar_scores([self.old],[official],[self.old]),[])
        recovered=m.base_calendar_identities([self.old],[official],[self.old])
        self.assertEqual(len(recovered),1)
        self.assertIsNone(recovered[0]['homeScore'])
        self.assertEqual(recovered[0]['status'],'')
        # When FECAPA only provides an ID without a score, the result stays
        # absent; an acta can be looked up later but is not fabricated.
        blank={**self.old,'homeScore':None,'awayScore':None,'scoreSource':''}
        unscored={**self.official,'homeScore':None,'awayScore':None}
        found=m.base_calendar_identities([blank],[unscored],[blank])
        self.assertEqual(len(found),1)
        prev={'schema':'zonaok-partits-total-v1','season':'2026/2027',
              'matches':[blank],'sources':{}}
        got,_=m.merge_unified(packet('directe',found,at='2026-12-12T22:30:00Z'),prev,'directe')
        self.assertEqual((got['matches'][0]['homeScore'],got['matches'][0]['awayScore']),(None,None))
        self.assertEqual(got['matches'][0]['matchId'],'155327')

    def test_no_id_attached_when_calendar_or_catalog_is_ambiguous(self):
        self.assertEqual(m.base_calendar_identities([self.old],[self.official,self.official],[self.old]),[])
        self.assertEqual(m.base_calendar_identities([self.old],[self.official],[self.old,dict(self.old)]),[])
        conflicting={**self.known,'leagueId':'4811','matchId':'155327'}
        self.assertEqual(m.base_calendar_identities([self.old],[self.official],[self.old,conflicting]),[])

    def test_identity_only_never_overwrites_existing_verified_id(self):
        old={**self.old,'leagueId':'4811','matchId':'155320',
             'actaState':'available','actaUrl':m.make_match_url('4811','155320')}
        self.assertEqual(m.base_calendar_identities([old],[self.official],[old]),[])



class TestUniqueAnonymousReschedule(unittest.TestCase):
    def setUp(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        self.now=datetime(2026,12,12,23,30,tzinfo=ZoneInfo('Europe/Madrid'))
        self.old={**row(mid='',league='',home='CP MONTESQUIU',away='AHC ANDORRA B'),
                  'iso':'2026-12-12','time':'12:45','competition':'ALEVÍ PLATA 1'}
        self.official={**self.old,'iso':'2027-01-09','time':'12:30',
                       'competition':'ALEVÍ PLATA 8','leagueId':'4790'}

    def test_confirmed_unique_pair_can_change_date_without_id_or_score(self):
        found=m.calendar_anonymous_schedule_changes([self.old],[self.official],
                                                    [self.old],self.now,'4790')
        self.assertEqual(len(found),1)
        self.assertEqual(found[0]['calendarScheduleChange']['proof'],
                         'unique-official-calendar-pair-no-idp')
        prev={'schema':'zonaok-partits-total-v1','season':'2026/2027',
              'matches':[self.old],'sources':{}}
        got,counts=m.merge_unified(packet('directe',found,at='2026-12-12T22:42:00Z'),prev,'directe')
        updated=got['matches'][0]
        self.assertEqual((updated['iso'],updated['time']),('2027-01-09','12:30'))
        self.assertEqual((updated['leagueId'],updated['matchId']),('',''))
        self.assertEqual((updated['homeScore'],updated['awayScore']),(None,None))
        self.assertEqual(updated['agendaScheduleChange']['previousIso'],'2026-12-12')
        self.assertEqual(counts['updated'],1)

    def test_anonymous_change_requires_unique_pair_and_same_family(self):
        self.assertEqual(m.calendar_anonymous_schedule_changes([self.old],[self.official],
                                                               [self.old,dict(self.old)],self.now,'4790'),[])
        self.assertEqual(m.calendar_anonymous_schedule_changes([self.old],[self.official,self.official],
                                                               [self.old],self.now,'4790'),[])
        wrong={**self.official,'competition':'JÚNIOR PLATA 8'}
        self.assertEqual(m.calendar_anonymous_schedule_changes([self.old],[wrong],
                                                               [self.old],self.now,'4790'),[])
        wrong={**self.official,'leagueId':'4789'}
        self.assertEqual(m.calendar_anonymous_schedule_changes([self.old],[wrong],
                                                               [self.old],self.now,'4790'),[])

    def test_no_anonymous_change_with_score_or_provisional_schedule(self):
        scored={**self.old,'homeScore':2,'awayScore':1}
        self.assertEqual(m.calendar_anonymous_schedule_changes([scored],[self.official],
                                                               [scored],self.now,'4790'),[])
        zero={**self.official,'time':'00:00'}
        self.assertEqual(m.calendar_anonymous_schedule_changes([self.old],[zero],
                                                               [self.old],self.now,'4790'),[])
        played={**self.official,'iso':'2026-12-11'}
        self.assertEqual(m.calendar_anonymous_schedule_changes([self.old],[played],
                                                               [self.old],self.now,'4790'),[])


if __name__=='__main__':unittest.main()
