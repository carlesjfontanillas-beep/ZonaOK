"""Guard the fast path without reaching FECAPA or writing production data."""
import asyncio
import sys
from copy import deepcopy
from datetime import datetime, timedelta, timezone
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
            rows=await agenda.capture(self.ctx,report,[],prefer_json=False)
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
            rows=await agenda.capture(self.ctx,report,[],prefer_json=False)
        self.assertEqual([x.args[1] for x in open_view.await_args_list],["temporada","jugados"])
        self.assertEqual(len(rows),2)
        self.assertEqual(report["sourcePages"],2)
        self.assertEqual(report["agendaNavigation"],"results-url-fallback")

    async def test_unverified_view_falls_back_and_remains_guarded(self):
        report={}
        self.page.evaluate.return_value=view(selected=False)
        with patch.object(agenda,"open_card_view",AsyncMock(side_effect=[self.temps,view(selected=False)])):
            with self.assertRaisesRegex(RuntimeError,"verificar la vista FECAPA jugados"):
                await agenda.capture(self.ctx,report,[],prefer_json=False)
        self.page.close.assert_awaited_once()

    async def test_initial_access_denial_does_not_retry(self):
        with patch.object(agenda,"open_card_view",AsyncMock(side_effect=RuntimeError("FECAPA HTTP 403 a temporada"))) as open_view:
            with self.assertRaisesRegex(RuntimeError,"403"):
                await agenda.capture(self.ctx,{},[],prefer_json=False)
        open_view.assert_awaited_once()
        self.click.assert_not_awaited()

class AgendaJson(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.now=datetime.now(timezone.utc)
        self.packet={
            "actualizado":self.now.isoformat(),
            "modalidades":{"hp":{"nombre_temp":"2026/2027","n":3}},
            "clubes":{},"pistas":{"10":{"nombre":"Pavelló"}},
            "partidos":[
                {"m":"hp","id":11,"liga":4786,"f":"2026-12-01","h":"17:00","comp":"INFANTIL OR",
                 "fase":"INFANTIL OR 10","l":"Equip A","v":"Equip B","p":10,"r":["0","0"]},
                {"m":"hp","id":12,"liga":4786,"f":"2027-01-03","h":"18:00","comp":"INFANTIL OR",
                 "fase":"INFANTIL OR 10","l":"Equip A","v":"Equip C","r":None},
                {"m":"hp","id":13,"liga":4786,"f":"2026-12-01","h":"18:00","comp":"INFANTIL OR",
                 "fase":"INFANTIL OR 10","l":"Equip C","v":"Equip B","r":None},
            ],
        }
        self.page=Mock(close=AsyncMock(),wait_for_selector=AsyncMock())
        self.ctx=Mock(new_page=AsyncMock(return_value=self.page))

    def test_accepts_zero_and_does_not_invent_an_unplayed_score(self):
        now=datetime(2026,12,15,tzinfo=timezone.utc)
        self.packet["actualizado"]=now.isoformat()
        result=agenda.validate_agenda_json(self.packet,now)
        self.assertEqual(len(result["jugados"]["rows"]),1)
        self.assertEqual(result["jugados"]["rows"][0]["homeScore"],0)
        self.assertEqual(result["jugados"]["rows"][0]["venue"],"Pavelló")
        self.assertIsNone(result["temporada"]["rows"][0]["homeScore"])

    def test_refuses_stale_incomplete_or_duplicate_packets(self):
        for kind in ("stale","incomplete","duplicate","wrong season"):
            with self.subTest(kind=kind):
                packet=deepcopy(self.packet)
                if kind=="stale":packet["actualizado"]=(self.now-timedelta(hours=7)).isoformat()
                if kind=="incomplete":packet["partidos"].pop()
                if kind=="duplicate":packet["partidos"][1]["id"]=11
                if kind=="wrong season":packet["modalidades"]["hp"]["nombre_temp"]="2025/2026"
                with self.assertRaises(ValueError):agenda.validate_agenda_json(packet,self.now)

    async def test_invalid_packet_reuses_rendered_page(self):
        self.page.evaluate=AsyncMock(side_effect=[view(card()),view(card((0,0)))])
        self.page.locator.return_value.get_by_role.return_value.click=AsyncMock()
        report={}
        with patch.object(agenda,"seasonal_json",AsyncMock(return_value={})) as observe:
            rows=await agenda.capture(self.ctx,report,[])
        observe.assert_awaited_once()
        self.assertEqual(len(rows),2)
        self.assertEqual(report["agendaFormat"],"cards")
        self.assertIn("agendaJsonFallback",report)

    async def test_denial_at_navigation_is_not_retried(self):
        with patch.object(agenda,"seasonal_json",AsyncMock(side_effect=RuntimeError("FECAPA HTTP 403 a temporada"))):
            with self.assertRaisesRegex(RuntimeError,"403"):await agenda.capture(self.ctx,{},[])
        self.page.wait_for_selector.assert_not_awaited()

    async def test_late_valid_packet_does_not_open_results_page(self):
        def remember(event, listener):
            self.listener=listener
        self.page.on.side_effect=remember
        self.page.goto=AsyncMock(return_value=Mock(status=200))
        response=Mock(url="https://api.sidgad.com/fecapa/v2/ag/agenda",
                      request=Mock(method="GET"),status=200,ok=True,json=AsyncMock(return_value=self.packet))
        async def late_cards(*args, **kwargs):
            self.listener(response)
            raise agenda.PlaywrightTimeoutError("DOM buit")
        self.page.wait_for_selector.side_effect=late_cards
        original=agenda.read_agenda_packet
        async def no_wait(packet, report, timeout):
            return await original(packet, report, 0) if timeout==12 else await original(packet, report, timeout)
        report={}
        with patch.object(agenda,"read_agenda_packet",side_effect=no_wait):
            rows=await agenda.capture(self.ctx,report,[])
        self.page.goto.assert_awaited_once()
        response.json.assert_awaited_once()
        self.assertEqual(report["agendaFormat"],"json")
        self.assertEqual(report["agendaStage"],"validated")
        self.assertTrue(any(r.get("agendaOfficialMatchId")=="12" for r in rows))
        self.assertTrue(any(r.get("homeScore")==0 for r in rows))

    async def test_explicit_json_denial_is_not_retried(self):
        packet=asyncio.get_running_loop().create_future()
        packet.set_result(Mock(status=403,ok=False,json=AsyncMock()))
        report={}
        with self.assertRaisesRegex(RuntimeError,"403"):
            await agenda.read_agenda_packet(packet,report,timeout=1)
        self.assertEqual(report["agendaJsonHttp"],403)

class AgendaOfficialIdentity(unittest.TestCase):
    def test_exact_identity_is_saved_without_marking_match_played(self):
        from zonaok_agenda_daily import attach_agenda_id, trusted_agenda_id
        a={**card(),"homeScore":None,"awayScore":None}
        b={**a,"agendaOfficialLeagueId":"4786","agendaOfficialMatchId":"151960"}
        dest=dict(a)
        attach_agenda_id(a,b,dest,{})
        self.assertEqual(trusted_agenda_id(dest),("4786","151960"))
        self.assertIsNone(dest["homeScore"])
        self.assertNotIn("actaUrl",dest)
        self.assertNotIn("matchId",dest)

    def test_no_attachment_on_changed_slot_teams_or_taken_id(self):
        from zonaok_agenda_daily import attach_agenda_id, no_conflict
        a=card()
        b={**a,"agendaOfficialLeagueId":"4786","agendaOfficialMatchId":"151960"}
        for incoming,existing in (({**b,"time":"19:00"},{}),({**b,"away":"Equip C"},{}),
                                  (b,{("4786","151960"):[dict(a)]})):
            dest=dict(a);attach_agenda_id(a,incoming,dest,existing)
            self.assertEqual(dest,a)
        self.assertFalse(no_conflict(b,{**b,"agendaOfficialMatchId":"151961"}))
