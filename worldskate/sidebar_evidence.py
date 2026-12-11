"""Reconcile official WSE live-sidebar IDs with an existing calendar snapshot.
Read-only by design. Never derive IDs from team names or assume a timezone.
"""
from collections import Counter, defaultdict
from datetime import datetime
from urllib.parse import urlsplit, parse_qs
from bootstrap import LEAGUES
from lectors import incident_norm

def key(row):
    return (str(row.get("leagueId","")),row.get("iso"),row.get("time"),
            incident_norm(row.get("home") or ""),incident_norm(row.get("away") or ""))

def reconcile(agenda, packet):
    if any(d.get("source")!="WSE" or d.get("federation")!="WS" for d in (agenda,packet)):
        raise ValueError("Wrong official source envelope")
    url=urlsplit(packet.get("url",""))
    if url.scheme!="https" or url.hostname not in ("www.wse.sidgad.com","wse.sidgad.com"):
        raise ValueError("Invalid official page")
    stamp=datetime.fromisoformat(packet["capturedAt"].replace("Z","+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("Missing capture timezone")
    data=packet["data"]
    if data.get("errors") or data.get("counts",{}).get("invalid"):
        raise ValueError("Unverified sidebar")
    rows=agenda["rows"]
    prior_counts=Counter(key(r) for r in rows)
    prior_ids=defaultdict(set)
    for r in rows:
        if str(r.get("matchId") or "").isdigit():
            prior_ids[(str(r.get("leagueId")),str(r["matchId"]))].add(key(r))
    candidates=defaultdict(list)
    by_id=defaultdict(set)
    for r in data["rows"]:
        league,mid=str(r.get("leagueId") or ""),str(r.get("matchId") or "")
        k=key(r)
        if league not in LEAGUES or not mid.isdigit() or not all(k):
            continue
        candidates[k].append(r)
        by_id[(league,mid)].add(k)
    output=[]
    for r in rows:
        k=key(r)
        if r.get("federation")!="WS" or r.get("scheduleConfirmed") is not True:
            continue
        if prior_counts[k]!=1 or len(candidates[k])!=1 or str(r.get("matchId") or "").isdigit():
            continue
        match=candidates[k][0]
        ident=(k[0],str(match["matchId"]))
        if len(by_id[ident])!=1 or prior_ids[ident]-{k}:
            continue
        output.append({"leagueId":ident[0],"matchId":ident[1],"iso":r["iso"],"time":r["time"],
                       "home":r["home"],"away":r["away"],"capturedAt":packet["capturedAt"],
                       "source":"WSE","federation":"WS","proof":"exact-official-sidebar",
                       "startAt":None})
    return {"dryRun":True,"recovered":output}

async def probe(agenda, leagues):
    from playwright.async_api import async_playwright
    from capture import guard
    from bootstrap import official_url
    from lectors import JS_DIRECTE
    from datetime import timezone
    reports=[]
    async with async_playwright() as p:
        browser=await p.webkit.launch()
        try:
            context=await browser.new_context(viewport={"width":1360,"height":980},locale="en-GB")
            for league in leagues:
                page=await context.new_page()
                try:
                    response=await page.goto(official_url(league,"calendar"),wait_until="domcontentloaded",timeout=30000)
                    if not response or response.status>=400:
                        raise ValueError("Official calendar unavailable")
                    guard(page,league)
                    data=await page.evaluate(JS_DIRECTE,"")
                    # An unready sidebar may become available shortly. Use bounded polling.
                    for _ in range(8):
                        if not data.get("errors") and data.get("rows"):
                            break
                        await page.wait_for_timeout(650)
                        guard(page,league)
                        data=await page.evaluate(JS_DIRECTE,"")
                    packet={"source":"WSE","federation":"WS","url":page.url,
                            "capturedAt":datetime.now(timezone.utc).isoformat(),"data":data}
                    result=reconcile(agenda,packet)
                    reports.append({"league":league,**result})
                    print("WS_SIDEBAR_IDS",league,len(result["recovered"]),flush=True)
                except Exception as e:
                    reports.append({"league":league,"error":str(e)[:300]})
                    print("WS_SIDEBAR_UNAVAILABLE",league,str(e)[:300],flush=True)
                finally:
                    await page.close()
        finally:
            await browser.close()
    return {"dryRun":True,"reports":reports}

if __name__=="__main__":
    import argparse,asyncio,json
    from pathlib import Path
    p=argparse.ArgumentParser()
    p.add_argument("--agenda",type=Path,required=True)
    p.add_argument("--league",action="append",choices=LEAGUES,required=True)
    p.add_argument("--output",type=Path,default=Path("ws-sidebar-evidence.json"))
    a=p.parse_args()
    result=asyncio.run(probe(json.loads(a.agenda.read_text(encoding="utf-8")),a.league))
    a.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
