"""Guard the fast path without reaching FECAPA or writing production data."""
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import zonaok_agenda_dates_review as agenda

def card(score=None):
    return {"iso":"2026-12-01" if score else "2027-01-03","time":"17:00",
            "competition":"INFANTIL OR 10","home":"Equip A","away":"Equip B",
            "homeScore":score[0] if score else None,"awayScore":score[1] if score else None}

def view(*rows,selected=True):
    return {"rows":list(rows),"selected":selected,"found":len(rows),"invalid":0,"excludedDates":0}

class AgendaPageReuse(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.click=AsyncMock()
        self.page=Mock()
        self.page.close=AsyncMock()
        self.page.wait_for_selector=AsyncMock()
        self.page.evaluate=AsyncMock(return_value=view(card((0,0))))
        self.page.locator.return_value.get_by_role.return_value.click=self.click
        self.ctx=Mock(new_page=AsyncMock(return_value=self.page))
        self.temps=view(card())
        self.results=view(card((0,0)))

    async def test_captures_both_views_after_one_navigation(self):
        report={}
        with patch.object(agenda,"open_card_view",AsyncMock(return_value=self.temps)) as open_view:
            rows=await agenda.capture(self.ctx,report,[])
        open_view.assert_awaited_once_with(self.page,"temporada")
        self.click.assert_awaited_once()
        self.assertEqual(len(rows),2)
        self.assertEqual(rows[-1]["homeScore"],0)
        self.assertEqual(report["sourcePages"],1)
        self.assertEqual(report["agendaNavigation"],"period-filter")
        self.page.close.assert_awaited_once()

    async def test_missing_button_falls_back_to_public_results_url(self):
        report={}
        self.click.side_effect=agenda.PlaywrightTimeoutError("control no disponible")
        with patch.object(agenda,"open_card_view",AsyncMock(side_effect=[self.temps,self.results])) as open_view:
            rows=await agenda.capture(self.ctx,report,[])
        self.assertEqual([x.args[1] for x in open_view.await_args_list],["temporada","jugados"])
        self.assertEqual(len(rows),2)
        self.assertEqual(report["sourcePages"],2)
        self.assertEqual(report["agendaNavigation"],"results-url-fallback")

    async def test_unverified_view_falls_back_and_remains_guarded(self):
        report={}
        self.page.evaluate.return_value=view(selected=False)
        with patch.object(agenda,"open_card_view",AsyncMock(side_effect=[self.temps,view(selected=False)])):
            with self.assertRaisesRegex(RuntimeError,"verificar la vista FECAPA jugados"):
                await agenda.capture(self.ctx,report,[])
        self.page.close.assert_awaited_once()

    async def test_initial_access_denial_does_not_retry(self):
        with patch.object(agenda,"open_card_view",AsyncMock(side_effect=RuntimeError("FECAPA HTTP 403 a temporada"))) as open_view:
            with self.assertRaisesRegex(RuntimeError,"403"):
                await agenda.capture(self.ctx,{},[])
        open_view.assert_awaited_once()
        self.click.assert_not_awaited()
