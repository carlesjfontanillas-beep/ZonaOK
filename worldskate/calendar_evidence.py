"""Read-only WSE calendar evidence probe for unresolved official match IDs.

Only public rendered row attributes and visible text; no hidden API calls.
Browser timezone comparison is diagnostic, not proof of venue timezone.
"""
import argparse
import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path
from capture import capture, guard
from bootstrap import official_url, LEAGUES
from lectors import incident_norm

ROW_EVIDENCE = r"""() => {
 const T=e=>(e?.innerText||'').trim();
 const keep=/^(data-(match-id|idp|partido-id|partido|id-partido|league-id|liga|calendar-action|start-at|datetime|timezone|timestamp|date|time|utc)|href|datetime|title|aria-label)$/i;
 return [...document.querySelectorAll('table.sidgad-calendario-table tr.sidgad-calendario-partido,table.sidgad-calendario-table tr:has([data-match-id])')].filter(r=>r.getClientRects().length).map(r=>({
  home:T(r.querySelector('.sidgad-col-equipo-home')),
  away:T(r.querySelector('.sidgad-col-equipo-away')),
  date:T(r.querySelector('.sidgad-col-dia')),
  time:T(r.querySelector('.sidgad-col-hora')),
  evidence:[r,...r.querySelectorAll('*')].flatMap(n=>{
   const attrs=Object.fromEntries([...n.attributes].filter(a=>keep.test(a.name)).map(a=>[a.name,a.value.slice(0,400)]));
   return Object.keys(attrs).length?[{tag:n.tagName,cls:String(n.className||'').slice(0,100),attrs}]:[];
  }).slice(0,40)
 }));
}"""
async def probe(league, browser):
    result=[]
    for zone in ("Europe/Madrid","UTC"):
        context=await browser.new_context(viewport={"width":1360,"height":980},locale="en-GB",timezone_id=zone)
        try:
            # Existing validated calendar reader, followed by public DOM evidence.
            data=await capture(context,league,"calendar")
            page=await context.new_page()
            try:
                response=await page.goto(official_url(league,"calendar"),wait_until="domcontentloaded",timeout=30000)
                if not response or response.status>=400:
                    raise RuntimeError("Calendar not available")
                guard(page,league)
                await page.wait_for_selector("table.sidgad-calendario-table",timeout=15000)
                # Wait until the public rows are present; never click unknown controls.
                await page.wait_for_selector("table.sidgad-calendario-table tr.sidgad-calendario-partido,table.sidgad-calendario-table [data-match-id]",timeout=15000)
                guard(page,league)
                evidence=await page.evaluate(ROW_EVIDENCE)
                result.append({"browserTimezone":zone,"rows":data["rows"],"evidence":evidence})
            finally:
                await page.close()
        finally:
            await context.close()
    return result

async def main(args):
    from playwright.async_api import async_playwright
    report={"source":"WSE","federation":"WS","dryRun":True,"capturedAt":datetime.now(timezone.utc).isoformat(),"leagues":{}}
    agenda=json.loads(args.agenda.read_text(encoding="utf-8"))
    if agenda.get("source")!="WSE" or agenda.get("federation")!="WS":
        raise ValueError("Invalid production snapshot")
    async with async_playwright() as p:
        browser=await p.webkit.launch()
        try:
            for league in args.league:
                try:
                    observations=await probe(league,browser)
                    targets=[r for r in agenda["rows"] if str(r.get("leagueId"))==league and r.get("iso")==args.day]
                    key=lambda r:(incident_norm(r.get("home","")),incident_norm(r.get("away","")),r.get("iso"),r.get("time"))
                    recovered=[]
                    for target in targets:
                        matches=[r for r in observations[0]["rows"] if key(r)==key(target)]
                        if len(matches)==1 and str(matches[0].get("matchId","")).isdigit():
                            recovered.append({"home":target["home"],"away":target["away"],"iso":target["iso"],"time":target["time"],"matchId":matches[0]["matchId"]})
                    report["leagues"][league]={"targets":len(targets),"recovered":recovered,"observations":observations}
                    print("WS_IDS",league,len(recovered),"/",len(targets),flush=True)
                except Exception as e:
                    report["leagues"][league]={"error":str(e)[:300]}
                    print("WS_PROBE_ERROR",league,str(e)[:300],flush=True)
        finally:
            await browser.close()
    args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    return int(any("error" in r for r in report["leagues"].values()))

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--league",action="append",choices=LEAGUES,required=True)
    p.add_argument("--day",required=True)
    p.add_argument("--agenda",type=Path,required=True)
    p.add_argument("--output",type=Path,default=Path("ws-calendar-evidence.json"))
    raise SystemExit(asyncio.run(main(p.parse_args())))
