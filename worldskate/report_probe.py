"""Development-only official printable report capture."""
import asyncio
import json
import re
from datetime import datetime, timezone
from bootstrap import official_url
from capture import guard, stable
from initial_queue import read
from official_report import OFFICIAL_TABLES, official_tables, norm
from consolidate_details import upsert

async def run():
    from playwright.async_api import async_playwright
    league, match = "339", "3521"
    fixture = next(r for r in read("resultats")["rows"] if str(r["leagueId"])==league and str(r["matchId"])==match)
    partial = next(r for r in read("actes-parcials")["rows"] if str(r["leagueId"])==league and str(r["matchId"])==match)
    async with async_playwright() as p:
        browser = await p.webkit.launch()
        try:
            ctx = await browser.new_context(locale="en-GB",viewport={"width":1360,"height":980})
            page = await ctx.new_page()
            url = official_url(league,"calendar",partido=match)
            response = await page.goto(url,wait_until="domcontentloaded",timeout=30000)
            if not response or response.status>=400:
                raise ValueError("Official source unavailable")
            guard(page,league)
            scope=page.locator(".sidgad-match-modal:visible")
            await scope.wait_for(timeout=15000)
            controls=scope.locator(".sidgad-modal-tab-btn,[role=tab],button,a")
            options=[]
            labels=[]
            for e in await controls.all():
                if not await e.is_visible():
                    continue
                label=(await e.inner_text()).strip()
                if label:
                    labels.append(label[:80])
                if re.fullmatch(r"(?:Match report|Official match report|Official report|Match acta|Acta partido|Acta oficial|Acta)",label,re.I):
                    options.append(e)
            print("WS_REPORT_CONTROLS",json.dumps(labels[:40],ensure_ascii=False),flush=True)
            if len(options)==1:
                await options[0].click(timeout=5000)
                guard(page,league)
            elif len(options)>1:
                raise ValueError("Ambiguous report tab")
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
                matches=[x for x in partial["players"] if x.get("side")==r["side"] and x.get("shirtNumber")==r["shirtNumber"] and sorted(norm(x.get("name")).split())==sorted(norm(r["name"]).split())]
                if len(matches)==1:
                    r["playerId"]=matches[0]["playerId"]
            if len(report["rows"])!=20 or not all(r.get("playerId") for r in report["rows"]):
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
    asyncio.run(run())
