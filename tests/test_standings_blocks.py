import asyncio,sys,time,unittest
from pathlib import Path
from unittest.mock import patch,AsyncMock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from zonaok_classificacions_auto import pending_leagues,bounded_league,inactive_parent_ids
class Blocks(unittest.TestCase):
    def test_pending_keeps_unattempted(self):
        d={'selection':{'selectedLeagueIds':['4774','4775','4776']},'found':[{'leagueId':'4774'}],'failed':[{'leagueId':'4775'}]}
        self.assertEqual(pending_leagues(d),['4776'])
    def test_parent_without_data_excluded(self):
        self.assertIn('5074',inactive_parent_ids({},[]))
        self.assertNotIn('4774',inactive_parent_ids({},[]))
    def test_parent_with_data_restored(self):
        self.assertNotIn('5074',inactive_parent_ids({'x':{'leagueId':'5074'}},[]))
        self.assertNotIn('5075',inactive_parent_ids({},[{'leagueId':5075}]))
    def test_deadline_prevents_read(self):
        with patch('zonaok_classificacions_auto.read_league',new_callable=AsyncMock) as read:
            self.assertIsNone(asyncio.run(bounded_league(None,'4774',1,time.monotonic())))
            read.assert_not_called()
    def test_block_can_budget_one_attempt_for_live(self):
        with patch('zonaok_classificacions_auto.read_league',new_callable=AsyncMock) as read:
            asyncio.run(bounded_league(None,'4774',1,time.monotonic()+15,max_tries=1))
            read.assert_awaited_once_with(None,'4774',1,max_tries=1,max_polls=24)
    def test_observe_only_official_standings_responses(self):
        from zonaok_classificacions_auto import is_standings_response
        self.assertTrue(is_standings_response('https://sidgad.cloud/fecapa/standing/?id=4779'))
        self.assertFalse(is_standings_response('https://unknown.example/standing/'))
        self.assertFalse(is_standings_response('https://sidgad.cloud/fecapa/calendar/?id=4779'))
    def test_captures_public_loader_but_never_its_query_string(self):
        from zonaok_classificacions_auto import dependency_label
        self.assertEqual(dependency_label('https://www.server2.sidgad.es/new_portal/assets/js/sidgad-core.js?v=ignored'),
                         'sidgad-core.js')
        self.assertEqual(dependency_label('https://www.server2.sidgad.es/new_portal/standing/?id=4779'),
                         'standing')
        self.assertIsNone(dependency_label('https://www.server2.sidgad.es/new_portal/session/?secret=never'))

    def test_live_batch_keeps_longer_wait_and_checks_both_leagues(self):
        from zonaok_classificacions_auto import read_live_batch
        async def fake(context,league,expected,deadline,**kwargs):
            self.assertEqual(kwargs,{'max_tries':1,'max_polls':72})
            return ([{'name': league}],[],[])
        with patch('zonaok_classificacions_auto.bounded_league',side_effect=fake):
            r=asyncio.run(read_live_batch(None,['1','2'],{'1':1,'2':1},time.monotonic()+80))
        self.assertEqual({q[0] for q in r},{'1','2'})

    def test_live_batch_stops_on_explicit_access_denial(self):
        from zonaok_classificacions_auto import read_live_batch
        mock=AsyncMock(return_value=([],['http_403'],[]))
        with patch('zonaok_classificacions_auto.bounded_league',mock):
            r=asyncio.run(read_live_batch(None,['1','2'],{'1':1,'2':1},time.monotonic()+80))
        self.assertEqual(r,[('1',([],['http_403'],[]))])
        mock.assert_awaited_once()

    def test_webkit_stops_if_official_script_is_denied(self):
        from zonaok_classificacions_auto import dependency_access_denial
        self.assertEqual(dependency_access_denial([], {"sidgad-core.js":403}),
                         ("http_403","Recurs oficial sense accés: sidgad-core.js"))
        self.assertIsNone(dependency_access_denial([200], {"sidgad-core.js":200,"sidgad-router.js":"pending"}))
    def test_explicit_live_targets_include_yesterday(self):
        from types import SimpleNamespace
        from zonaok_classificacions_auto import select_live_targets
        with patch('zonaok_live_finals.read_targets',return_value={'4784':{'JUVENIL OR 6'},'4786':None,'4774':None}) as read:
            self.assertEqual(select_live_targets(SimpleNamespace(include_yesterday=True,league_ids='4786,4784',limit=1)),{'4786':None})
            read.assert_called_once_with(include_yesterday=True)
class SidgadDom(unittest.TestCase):
    def read_groups(self, invalid=False, english=True):
        import json, shutil, subprocess
        from zonaok_classificacions_auto import JS_EXTRACT
        if not shutil.which("node"):
            self.skipTest("Node required to execute the real browser reader")
        # Same shape as the official renderer: one phase, two group-labelled
        # tables, a colspan=2 heading, and an optional bonus between PTS/PJ.
        fixture = r"""
const english = LANG;
const invalid = INVALID;
const names = english
  ? [['PTS','Points'],['BON','Bonus points'],['GP','Games played'],['W','Games won'],
     ['D','Games drawn'],['L','Games lost'],['GF','Goals for'],['GA','Goals against'],['GD','Goal difference']]
  : [['PTS','Punts'],['BON','Punts de bonus'],['PJ','Partits jugats'],['PG','Partits guanyats'],
     ['PE','Partits empatats'],['PP','Partits perduts'],['GF','Gols a favor'],['GC','Gols en contra'],['DIF','Diferència de gols']];
const cell = (text, title='') => ({innerText: text, textContent: text,
  getAttribute: name => name === 'title' ? title : null, querySelectorAll: () => [], querySelector: () => null});
const title = cell('2ª CATALANA');
const block = {querySelector: () => title};
const table = (name, reverse, broken) => {
 const th = cell(name);
 const makeRow = (pos, team, id, nums) => ({
   cells: [cell(pos), cell(team), ...nums.map(String).map(s => cell(s))],
   attributes: [{name:'data-team-id',value:id}],querySelector: () => null
 });
 const rows = [
   makeRow('1', reverse?'Equip C':'Vilanova', reverse?'3':'1', [20,1,broken?9:10,6,2,2,39,20,19]),
   makeRow('2', reverse?'Equip D':'Claret', reverse?'4':'2', [19,0,10,6,1,3,38,21,17])
 ];
 return {closest: () => block, querySelector: () => th,
   querySelectorAll: selector => selector === 'thead th' ? [th, ...names.map(args => cell(...args))] : rows};
};
const tables = [table('GRUP A', true, false),table('2ª CATALANA GRUP B', false, invalid)];
globalThis.location = {href:'https://www.hoqueipatins.fecapa.cat/?liga=4779&vista=clasificaciones'};
globalThis.document = {querySelector:()=>tables[0], querySelectorAll: selector =>
 selector === 'table.sidgad-clasif-tabla' ? tables : []};
console.log(JSON.stringify((EXTRACT)()));
"""
        result = subprocess.run(["node", "-e", fixture.replace("INVALID",json.dumps(invalid))
            .replace("LANG",json.dumps(english)).replace("EXTRACT", JS_EXTRACT)], check=True,
            text=True,capture_output=True)
        return json.loads(result.stdout)

    def test_reads_each_group_and_translates_column_keys(self):
        from zonaok_classificacions_auto import check_row
        results = [self.read_groups(), self.read_groups(english=False)]
        self.assertEqual(results[0], results[1])
        self.assertEqual([g['name'] for g in results[0]['groups']],['2ª CATALANA GRUP A','2ª CATALANA GRUP B'])
        row = results[0]["groups"][1]["rows"][0]
        self.assertEqual((row["teamId"],row["points"],row["played"]),("1","20","10"))
        check_row(row)

    def test_rejects_inconsistent_group_without_discarding_other_groups(self):
        result = self.read_groups(invalid=True)
        self.assertEqual([g["name"] for g in result["groups"]],["2ª CATALANA GRUP A"])
        self.assertIn("Vilanova",result["errors"][0])

if __name__=='__main__':unittest.main()
