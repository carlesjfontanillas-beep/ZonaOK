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
if __name__=='__main__':unittest.main()
