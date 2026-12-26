"""Development-only official printable report capture."""
import asyncio
import json
import re
from datetime import datetime, timezone
from access_hold import require_access, check_response
from bootstrap import official_url
from capture import guard, stable, reveal_match_modal
from initial_queue import read
from official_report import OFFICIAL_TABLES, official_tables, norm
from consolidate_details import upsert

def name_key(name):
    return sorted(re.findall(r"[^\W_]+", norm(name), flags=re.UNICODE))

async def run(league="339", match="3521"):
    from playwright.async_api import async_playwright
    require_access()
    fixture = next(r for r in read("resultats")["rows"] if str(r["leagueId"])==league and str(r["matchId"])==match)
    partial = next(r for r in read("actes-parcials")["rows"] if str(r["leagueId"])==league and str(r["matchId"])==match)
    async with async_playwright() as p:
        browser = await p.webkit.launch()
        try:
            ctx = await browser.new_context(locale="en-GB",viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
            page = await ctx.new_page()
            url = official_url(league,"calendar",partido=match)
            response = await page.goto(url,wait_until="domcontentloaded",timeout=30000)
            check_response(response)
            if not response or response.status>=400:
                raise ValueError("Official source unavailable")
            guard(page,league)
            await reveal_match_modal(page, league, match)
            scope=page.locator(".sidgad-match-modal:visible")
            tabs=scope.locator('button.sidgad-modal-tab-btn:visible')
            print("WS_MOBILE_TABS",await tabs.evaluate_all("(els)=>els.map(e=>e.dataset.target)"),flush=True)
            tab=scope.locator('button[data-target="sidgad-ficha-acta"]:visible')
            await tab.wait_for(timeout=10000)
            if await tab.count()!=1:
                raise ValueError("Ambiguous official report tab")
            await tab.click(timeout=5000)
            guard(page,league)
            await page.locator("#sidgad-ficha-acta .sidgad-acta-hoja").wait_for(state="visible",timeout=15000)
            tables=await stable(page,OFFICIAL_TABLES,None,lambda x:bool(x),league)
            report=official_tables(tables,{"home":fixture["home"],"away":fixture["away"]})
            print("WS_REPORT_DIAGNOSTIC",json.dumps({"rows":len(report["rows"]),"layout":report.get("layoutDiagnostic"),"scoreCheck":report.get("scoreCheck"),"periods":report.get("periods")},ensure_ascii=False),flush=True)
            if not report.get("validated") or not all(c["matches"] for c in report["scoreCheck"].values()):
                raise ValueError("Unverified official report")
            for side in ("home","away"):
                if report["teams"][side]["score"]!=fixture[side+"Score"]:
                    raise ValueError("Report score mismatch")
            date=datetime.strptime(fixture["iso"],"%Y-%m-%d").strftime("%d/%m/%Y")
            if norm(report["metadata"].get("DATE - TIME"))!=norm(date+" - "+fixture["time"]):
                raise ValueError("Report date/time mismatch")
            for r in report["rows"]:
                matches=[x for x in partial["players"] if x.get("side")==r["side"] and x.get("shirtNumber")==r["shirtNumber"] and name_key(x.get("name"))==name_key(r["name"])]
                if len(matches)==1:
                    r["playerId"]=matches[0]["playerId"]
            print("WS_REPORT_IDENTITY",json.dumps({"report":len(report["rows"]),"partial":len(partial["players"]),"linked":sum(bool(r.get("playerId")) for r in report["rows"]),"unmatched":[{"side":r["side"],"shirtNumber":r["shirtNumber"]} for r in report["rows"] if not r.get("playerId")] }),flush=True)
            if len(report["rows"])!=len(partial["players"]) or not all(r.get("playerId") for r in report["rows"]):
                raise ValueError("Reference report player identity mismatch")
            stamp=datetime.now(timezone.utc).isoformat()
            upsert("actes",{"source":"WSE","federation":"WS","leagueId":league,"matchId":match,"capturedAt":stamp,"url":url,"status":"final","report":report})
            print("WS_REPORT_SAVED",league,match,len(report["rows"]),flush=True)
        finally:
            await browser.close()

if __name__=="__main__":
    import os
    if os.environ.get("GITHUB_REF")!="refs/heads/dev/ws-integration":
        raise SystemExit("Development branch required")
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument("--league",default="339",choices=("339","342","351","352"))
    parser.add_argument("--match",default="3521")
    args=parser.parse_args()
    asyncio.run(run(args.league,args.match))

