"""The production calendar reader resolves the requested fixture, not a club-logo lookalike."""
import asyncio
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from zonaok_agenda_dates_review import calendar_check


def row(away, iso="2027-01-18", competition="LCV GRUP A"):
    return {"home":"FCBETERANS", "away":away, "iso":iso, "time":"18:30",
            "competition":competition, "homeScore":None, "awayScore":None}


def browser(rows, statuses):
    page=MagicMock()
    page.goto=AsyncMock(side_effect=[MagicMock(status=s) for s in statuses])
    page.evaluate=AsyncMock(return_value={"rows":rows})
    page.wait_for_selector=AsyncMock()
    page.close=AsyncMock()
    ctx=MagicMock()
    ctx.new_page=AsyncMock(return_value=page)
    return ctx,page


class NightlyCalendar(unittest.TestCase):
    def test_exact_team_and_unchanged_dates_are_confirmed(self):
        old=[row("CP CORBERA"),row("CE ARENYS DE MUNT"),row("CP VILANOVA B")]
        fixtures=[row("CP CORBERA","2027-02-01"),row("CE ARENYS DE MUNT"),row("CP VILANOVA C")]
        ctx,page=browser(fixtures,[200])
        with patch("zonaok_agenda_dates_review.league_ids_by_competition",return_value={"LCV GRUP A":["5045"]}):
            a,r,p,n=asyncio.run(calendar_check(ctx,old,[],[(i,"audit",[]) for i in range(3)],{},full_audit=True))
        self.assertEqual([(i,x["iso"]) for i,x,_ in a],[(0,"2027-02-01"),(1,"2027-01-18")])
        self.assertEqual(n,1)
        self.assertEqual([i for i,*_ in p],[2])
        self.assertEqual(r,[])
        page.goto.assert_awaited_once()

    def test_denial_and_budget_are_reported_without_more_requests(self):
        old=[row("CP CORBERA"),row("CP PREMIÀ",competition="LCV MÀSTER 50")]
        for statuses, deadline, reason in (([403],None,"HTTP 403"),([429],None,"HTTP 429"),([],0,"time_budget")):
            ctx,page=browser([],statuses)
            report={}
            with patch("zonaok_agenda_dates_review.league_ids_by_competition",return_value={"LCV GRUP A":["5045"],"LCV MASTER 50":["5046"]}):
                a,r,p,n=asyncio.run(calendar_check(ctx,old,[],[(i,"audit",[]) for i in range(2)],report,full_audit=True,deadline=deadline))
            self.assertEqual(report["calendarStop"],reason)
            self.assertEqual(len(p),2)
            self.assertEqual(a,[])
            self.assertEqual(page.goto.await_count,len(statuses))
            page.close.assert_awaited_once()
