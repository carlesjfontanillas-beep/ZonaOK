#!/usr/bin/env python3
"""Independent monthly FECAPA birth-year import; no full dates or inferred ages."""
import argparse, asyncio, gzip, json, re, time, unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from zonaok_jugadors_auto import BASE, numeric, url, open_page, save

SCHEMA="zonaok-jugadors-anys-v1"
BLOCK_SIZE=100
MAX_ATTEMPTS=3
RETRY_HOURS=1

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


def extract_year(value):
    text=str(value or "").strip()
    match=re.fullmatch(r"(?:\d{1,2}[/.-]\d{1,2}[/.-])?((?:19|20)\d{2})",text)
    if not match:
        match=re.fullmatch(r"((?:19|20)\d{2})-\d{2}-\d{2}",text)
    year=int(match.group(1)) if match else None
    return year if valid_year(year) else None

def eligible_block(pending,retries,clock,limit=BLOCK_SIZE):
    ready=[]; delayed=[]; deferred=0
    for pid,member in pending:
        attempt=retries.get(pid,{})
        if attempt.get("count",0)>=MAX_ATTEMPTS:
            deferred+=1
            continue
        try: next_at=datetime.fromisoformat(attempt.get("nextAt",""))
        except (ValueError,TypeError): next_at=clock
        if next_at>clock:delayed.append(next_at);continue
        ready.append((pid,member))
    ready.sort(key=lambda item:(retries.get(item[0],{}).get("count",0),int(item[0])))
    return ready[:limit],len(ready),min(delayed,default=None),deferred

def record_retry(retries,pid,clock,blocked=False):
    old=retries.get(pid,{})
    # Portal-wide blocking is not a failed player lookup.
    count=old.get("count",0)+(0 if blocked else 1)
    retries[pid]={"count":count,"nextAt":(clock+timedelta(hours=RETRY_HOURS)).isoformat()}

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
            # Exact official fields shown by FECAPA's player overlay.
            data=await page.evaluate("""()=>{
              const active=document.querySelector('#sidgad-player-overlay.sidgad-activo');
              if(!active)return null;
              const name=active.querySelector('#sidgad-player-name');
              const birth=active.querySelector('#sidgad-player-birth');
              if(!name||!name.getClientRects().length)return null;
              return {name:name.innerText.trim(),birth:birth&&birth.getClientRects().length?birth.innerText.trim():null};
            }""")
            if data and data.get("name"):
                if tokens(data["name"]) not in expected:return "retry",None
                raw=data.get("birth")
                signature=(raw,data["name"])
                stable=stable+1 if signature==last else 1
                last=signature
                if stable>=3:
                    year=extract_year(raw)
                    if year:return "verified",year
                    # Only explicit unavailable values qualify; missing fields are retried.
                    if raw is not None and re.fullmatch(r"[-–—]+|N/?D|N/?A|No disponible|No informat",raw,re.I):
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

def checkpoint(path,master,years,without,retries,cycle,blocked=False):
    clock=datetime.now(timezone.utc)
    pending=plan(master,years,without)
    _,ready,delayed,deferred=eligible_block(pending,retries,clock)
    next_at=(clock+timedelta(hours=RETRY_HOURS)) if blocked else (clock if ready else delayed)
    state={"schema":SCHEMA,"source":"FECAPA","years":years,"checkedWithoutYear":sorted(without,key=int),
           "checkedAt":clock.isoformat(),"cycleMonth":cycle,"retries":retries,
           "pending":len(pending)-deferred,"deferred":deferred,"ready":0 if blocked else ready,
           "nextRunAt":next_at.isoformat() if next_at else None,"blocked":blocked}
    save(path,state)
    return state

async def run(a):
    with gzip.open(a.master,"rt",encoding="utf-8") as f:master=json.load(f)
    if master.get("schema")!="zonaok-jugadors-v1" or master.get("source")!="FECAPA":raise ValueError("invalid_master")
    prior=json.loads(a.output.read_text()) if a.output.exists() else {"schema":SCHEMA,"source":"FECAPA","years":{},"checkedWithoutYear":[]}
    if prior.get("schema")!=SCHEMA or prior.get("source")!="FECAPA":raise ValueError("invalid_previous")
    years=prior["years"];without=set(prior["checkedWithoutYear"])
    if not all(numeric(k) and valid_year(v) for k,v in years.items()) or not all(numeric(k) for k in without):raise ValueError("invalid_previous_values")
    clock=datetime.now(timezone.utc);cycle=clock.strftime("%Y-%m")
    retries=prior.get("retries",{}) if prior.get("cycleMonth")==cycle else {}
    if not isinstance(retries,dict):raise ValueError("invalid_retry_state")
    pending=plan(master,years,without)
    block,_,_,_=eligible_block(pending,retries,clock,a.block_size)
    attempted=added=missing=retry=0;blocked=False
    if block:
        from playwright.async_api import async_playwright
        from zonaok_fecapa_players import chromium_context
        calendar=calendar_targets(master)
        async with async_playwright() as pw:
            browser,ctx=await chromium_context(pw)
            deadline=time.monotonic()+a.budget_minutes*60
            try:
                async def bounded(pid,m):
                    try:return await asyncio.wait_for(read_one(ctx,master,pid,m,calendar),timeout=min(110,max(1,deadline-time.monotonic())))
                    except asyncio.TimeoutError:return "retry",None
                for i in range(0,len(block),2):
                    if time.monotonic()+10>=deadline:break
                    batch=block[i:i+2]
                    results=await asyncio.gather(*(bounded(pid,m) for pid,m in batch))
                    for (pid,_),(status,value) in zip(batch,results):
                        attempted+=1
                        if status=="verified" and valid_year(value):
                            years.setdefault(pid,value);retries.pop(pid,None);added+=1
                        elif status=="not_available":
                            without.add(pid);retries.pop(pid,None);missing+=1
                        else:
                            retry+=1
                            if status=="blocked":blocked=True
                            record_retry(retries,pid,datetime.now(timezone.utc),status=="blocked")
                    if attempted%10==0 or blocked:checkpoint(a.output,master,years,without,retries,cycle,blocked)
                    if blocked:break
            finally:
                await ctx.close();await browser.close()
    state=checkpoint(a.output,master,years,without,retries,cycle,blocked)
    print(json.dumps({"eligible":len(pending),"attempted":attempted,"added":added,"withoutYear":missing,"retry":retry,"remaining":state["pending"],"deferred":state["deferred"],"ready":state["ready"],"blocked":blocked,"totalYears":len(years)}))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--master",type=Path,required=True)
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--budget-minutes",type=int,default=20)
    parser.add_argument("--block-size",type=int,default=BLOCK_SIZE)
    args=parser.parse_args()
    if not 1<=args.budget_minutes<=30 or not 1<=args.block_size<=BLOCK_SIZE:parser.error("invalid block")
    asyncio.run(run(args))

if __name__=="__main__":main()
