#!/usr/bin/env python3
"""Independent monthly FECAPA birth-year import; no full dates or inferred ages."""
import argparse, asyncio, gzip, json, re, time, unicodedata
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from zonaok_jugadors_auto import PROFILE_DIAG, BASE, numeric, url, open_page, save

SCHEMA="zonaok-jugadors-anys-v1"

def valid_year(value):
    return type(value) is int and 1900<=value<=datetime.now(timezone.utc).year

def tokens(value):
    normalized="".join(c for c in unicodedata.normalize("NFKD",str(value or "")) if not unicodedata.combining(c)).upper()
    return tuple(sorted(re.findall(r"[A-Z0-9]+",normalized)))

def plan(master,years,without):
    members={}
    for m in master["memberships"].values():
        pid=m.get("playerId")
        if m.get("seasonId")!=master["seasonId"] or not all(numeric(v) for v in (pid,m.get("leagueId"),m.get("teamFilterId"))):continue
        members.setdefault(pid,[]).append(m)
    result=[]
    for pid,p in master["players"].items():
        if p.get("birthYearConflict") or valid_year(p.get("birthYear")) or valid_year(years.get(pid)) or pid in without:continue
        if not members.get(pid):continue
        choices=sorted(members[pid],key=lambda m:(m.get("lastSeenAt",""),m["leagueId"],m["teamFilterId"]),reverse=True)
        result.append((pid,choices[0]))
    return sorted(result,key=lambda x:int(x[0]))

def calendar_targets(master):
    result={}
    for a in master.get("matchAppearances",{}).values():
        if a.get("seasonId")!=master["seasonId"]:continue
        pid,league,team,match=(a.get(k) for k in ("playerId","leagueId","teamFilterId","matchId"))
        if not all(numeric(x) for x in (pid,league,team,match)):continue
        key=(pid,league,team)
        if key not in result:result[key]=BASE+"?"+urlencode({"liga":league,"vista":"calendar","filtro":team,"partido":match,"jugador":pid,"s":master["seasonId"]})
    return result

async def read_page(ctx,target,master,pid,m):
    page=await ctx.new_page()
    try:
        league,team,season=m["leagueId"],m["teamFilterId"],master["seasonId"]
        await open_page(page,target,".sidgad-player-name-compact")
        p=master["players"][pid]
        expected={tokens(n) for n in [p.get("name"),*p.get("nameVariants",[])] if n}
        last=None;stable=0
        for _ in range(10):
            data=await page.evaluate(PROFILE_DIAG,{"league":league,"team":team,"season":season})
            if data.get("ready"):
                actual=await page.locator(".sidgad-player-hero-card .sidgad-player-name-compact").first.inner_text(timeout=3000)
                if tokens(actual) not in expected:return "retry",None
                year=data.get("fields",{}).get("birthYear")
                signature=(year,data.get("labelCounts",{}).get("birthYear",0))
                stable=stable+1 if signature==last else 1
                last=signature
                if stable>=3:
                    if valid_year(year):return "verified",year
                    if data.get("labelCounts",{}).get("birthYear",0):return "retry",None
                    return "not_available",None
            await page.wait_for_timeout(650)
        return "retry",None
    except Exception as error:
        return ("blocked" if str(error) in {"HTTP_403","HTTP_429","HTTP_503"} else "retry"),None
    finally:
        await page.close()

async def read_one(ctx,master,pid,m,calendar):
    primary=url(m["leagueId"],master["seasonId"],m["teamFilterId"],pid)
    status,year=await read_page(ctx,primary,master,pid,m)
    if status in {"verified","blocked"}:return status,year
    alternative=calendar.get((pid,m["leagueId"],m["teamFilterId"]))
    if alternative:
        other,value=await read_page(ctx,alternative,master,pid,m)
        if other in {"verified","blocked"}:return other,value
        if other=="retry" or status=="retry":return "retry",None
    return status,year

def checkpoint(path,master,years,without):
    save(path,{"schema":SCHEMA,"source":"FECAPA","years":years,"checkedWithoutYear":sorted(without,key=int),
               "checkedAt":datetime.now(timezone.utc).isoformat(),
               "pending":len(plan(master,years,without))})

async def run(a):
    with gzip.open(a.master,"rt",encoding="utf-8") as f:master=json.load(f)
    if master.get("schema")!="zonaok-jugadors-v1" or master.get("source")!="FECAPA":raise ValueError("invalid_master")
    prior=json.loads(a.output.read_text()) if a.output.exists() else {"schema":SCHEMA,"source":"FECAPA","years":{},"checkedWithoutYear":[]}
    if prior.get("schema")!=SCHEMA or prior.get("source")!="FECAPA":raise ValueError("invalid_previous")
    years=prior["years"];without=set(prior["checkedWithoutYear"])
    if not all(numeric(k) and valid_year(v) for k,v in years.items()) or not all(numeric(k) for k in without):raise ValueError("invalid_previous_values")
    pending=plan(master,years,without);calendar=calendar_targets(master)
    attempted=added=missing=retry=0;blocked=False;unconfirmed=set()
    if pending:
        from playwright.async_api import async_playwright
        from zonaok_fecapa_players import chromium_context
        async with async_playwright() as pw:
            browser,ctx=await chromium_context(pw)
            deadline=time.monotonic()+a.budget_minutes*60
            try:
                async def bounded(pid,m):
                    try:return await asyncio.wait_for(read_one(ctx,master,pid,m,calendar),timeout=min(110,max(1,deadline-time.monotonic())))
                    except asyncio.TimeoutError:return "retry",None
                for i in range(0,len(pending),2):
                    if time.monotonic()+10>=deadline:break
                    batch=pending[i:i+2]
                    results=await asyncio.gather(*(bounded(pid,m) for pid,m in batch))
                    for (pid,_),(status,value) in zip(batch,results):
                        attempted+=1
                        if status=="verified" and valid_year(value):
                            years.setdefault(pid,value);added+=1
                        elif status=="not_available":
                            unconfirmed.add(pid);missing+=1
                        else:
                            retry+=1
                            if status=="blocked":blocked=True
                    # Do not mark missing players as processed before the source has yielded real years.
                    if years:without.update(unconfirmed)
                    if attempted%20==0 or blocked:checkpoint(a.output,master,years,without)
                    if blocked or (attempted>=40 and not years):break
            finally:
                await ctx.close();await browser.close()
    if attempted or not a.output.exists():checkpoint(a.output,master,years,without)
    print(json.dumps({"eligible":len(pending),"attempted":attempted,"added":added,"withoutYear":missing,"retry":retry,"remaining":len(plan(master,years,without)),"blocked":blocked,"totalYears":len(years)}))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--master",type=Path,required=True)
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--budget-minutes",type=int,default=240)
    args=parser.parse_args()
    if not 1<=args.budget_minutes<=270:parser.error("invalid budget")
    asyncio.run(run(args))

if __name__=="__main__":main()
