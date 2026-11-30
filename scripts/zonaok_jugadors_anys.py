#!/usr/bin/env python3
"""Independent monthly FECAPA birth-year import; no full dates or inferred ages."""
import argparse, asyncio, gzip, json, re, time, unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urlparse, parse_qs, urlunparse
from zonaok_jugadors_auto import BASE, numeric, url, save

SCHEMA="zonaok-jugadors-anys-v1"
BLOCK_SIZE=100
READER_REVISION=3
PROBE_SIZE=8
PROBE_IDS=('39326','15405')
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

# The field IDs are from the actual FECAPA inspector. Read textContent,
# not innerText/getClientRects: the desktop header may be hidden in compact mode.
READ_BIRTH=r"""()=>{
 const overlay=document.querySelector('#sidgad-player-overlay');
 if(!overlay)return {stage:'overlay_missing'};
 const nameNodes=[overlay.querySelector('#sidgad-player-name'),overlay.querySelector('#sidgad-player-name-compact')];
 const name=nameNodes.map(n=>n?.textContent?.replace(/\s+/g,' ').trim()||'').filter(Boolean);
 const birth=overlay.querySelector('#sidgad-player-birth');
 const active=overlay.classList.contains('sidgad-activo')||overlay.getAttribute('aria-hidden')==='false'||(overlay.getClientRects().length>0&&getComputedStyle(overlay).display!=='none'&&getComputedStyle(overlay).visibility!=='hidden');
 return {stage:!active?'overlay_closed':!name.length?'name_empty':!birth?'birth_field_missing':'birth_field_found',
         active,name,birth:birth?birth.textContent.trim():null};
}"""

def page_context(url_value,target,require_player=True):
    actual=urlparse(url_value); wanted=urlparse(target)
    if actual.scheme!="https" or actual.hostname not in {"www.hoqueipatins.fecapa.cat","hoqueipatins.fecapa.cat"}:return False
    q=parse_qs(actual.query); w=parse_qs(wanted.query)
    keys=["liga","vista","filtro"]+(["partido"] if "partido" in w else [])
    if any(q.get(k)!=w.get(k) for k in keys):return False
    if "s" in q and q["s"]!=w.get("s"):return False
    if "jugador" in q and q["jugador"]!=w.get("jugador"):return False
    return not require_player or q.get("jugador")==w.get("jugador")

def base_target(target):
    u=urlparse(target); pairs=parse_qs(u.query);pairs.pop("jugador",None)
    return urlunparse(u._replace(query=urlencode(pairs,doseq=True)))

def official_names(player):
    return {tokens(n) for n in [player.get("name"),*player.get("nameVariants",[])] if n and tokens(n)}

def validate_snapshot(data,expected):
    stage=data.get("stage","overlay_missing")
    if not data.get("active"):return stage,None
    names=data.get("name",[])
    if not names:return "name_empty",None
    if not any(tokens(n) in expected for n in names):return "name_mismatch",None
    raw=data.get("birth")
    if raw is None:return "birth_field_missing",None
    year=extract_year(raw)
    if year:return "verified",year
    if re.fullmatch(r"[-–—]+|N/?D|N/?A|No disponible|No informat",raw,re.I):return "not_available",None
    return "birth_empty_or_invalid",None

async def navigate(page,target):
    response=await page.goto(target,wait_until="domcontentloaded",timeout=20000)
    if not response or not response.ok:return "blocked" if response and response.status in (403,429,503) else "http_error"
    return "ok"

async def wait_snapshot(page,target,expected,clicked=False,seconds=12):
    until=time.monotonic()+seconds
    last=None;stable=0;reason="overlay_missing"
    while time.monotonic()<until:
        if page_context(page.url,target,require_player=not clicked):
            data=await page.evaluate(READ_BIRTH)
            reason,year=validate_snapshot(data,expected)
            signature=(reason,year)
            stable=stable+1 if signature==last else 1;last=signature
            if reason=="verified" and stable>=2:return reason,year
            # Give asynchronously loaded placeholders time to resolve.
            if reason=="not_available" and stable>=5:return reason,None
        else:reason="url_context"
        await asyncio.sleep(.5)
    return reason,None

async def click_exact_player(page,target,pid):
    # Click only a visible FECAPA link whose jugador parameter equals the ID.
    links=page.locator('a.sidgad-player-link[href], a[href*="jugador="]')
    until=time.monotonic()+10
    while time.monotonic()<until:
        for i in range(await links.count()):
            link=links.nth(i)
            try:
                href=await link.get_attribute("href",timeout=1000)
                if not href:continue
                from urllib.parse import urljoin
                dest=urljoin(page.url,href)
                if parse_qs(urlparse(dest).query).get("jugador")!=[pid] or not page_context(dest,target):continue
                if not await link.is_visible():continue
                await link.click(timeout=4000)
                return True
            except Exception:continue
        await asyncio.sleep(.5)
    return False

async def read_page(ctx,target,master,pid,m):
    page=await ctx.new_page()
    try:
        expected=official_names(master["players"][pid])
        if not expected:return "name_missing",None
        status=await navigate(page,target)
        if status!="ok":return status,None
        reason,year=await wait_snapshot(page,target,expected,seconds=10)
        if reason in {"verified","not_available"}:return reason,year
        # A direct URL can leave the overlay closed. Load the exact roster
        # or acta and activate the verified player link like a normal click.
        status=await navigate(page,base_target(target))
        if status!="ok":return status,None
        if not page_context(page.url,target,require_player=False):return "base_context",None
        if not await click_exact_player(page,target,pid):return "link_missing_"+reason,None
        reason2,year=await wait_snapshot(page,target,expected,clicked=True,seconds=12)
        return reason2,year
    except Exception as error:
        return "error_"+type(error).__name__,None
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
        if status=="not_available" and other=="not_available":return status,None
        return "calendar_"+other,None
    return status,year

def checkpoint(path,master,years,without,retries,cycle,blocked=False):
    clock=datetime.now(timezone.utc)
    pending=plan(master,years,without)
    _,ready,delayed,deferred=eligible_block(pending,retries,clock)
    next_at=(clock+timedelta(hours=RETRY_HOURS)) if blocked else (clock if ready else delayed)
    state={"schema":SCHEMA,"source":"FECAPA","years":years,"checkedWithoutYear":sorted(without,key=int),
           "checkedAt":clock.isoformat(),"cycleMonth":cycle,"readerRevision":READER_REVISION,"retries":retries,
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
    retries=prior.get("retries",{}) if prior.get("cycleMonth")==cycle and prior.get("readerRevision")==READER_REVISION else {}
    if not isinstance(retries,dict):raise ValueError("invalid_retry_state")
    pending=plan(master,years,without)
    probe=not years
    # The two known official examples are prioritized only if present in the master.
    block,_,_,_=eligible_block(pending,retries,clock,a.block_size)
    if probe:
        preferred=[item for item in pending if item[0] in PROBE_IDS and item[0] not in retries]
        block=(preferred+[item for item in block if item[0] not in {p[0] for p in preferred}])[:PROBE_SIZE]
    attempted=added=missing=retry=0;blocked=False
    reasons={}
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
                    except asyncio.TimeoutError:return "timeout",None
                for i in range(0,len(block),2):
                    if time.monotonic()+10>=deadline:break
                    batch=block[i:i+2]
                    results=await asyncio.gather(*(bounded(pid,m) for pid,m in batch))
                    for (pid,_),(status,value) in zip(batch,results):
                        attempted+=1
                        reasons[status]=reasons.get(status,0)+1
                        print(json.dumps({"attempt":attempted,"stage":status,"recovered":added+(status=="verified" and valid_year(value))}),flush=True)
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
    # Prevent endless immediate runs until real data proves the reader works.
    probe_failed=probe and attempted>0 and not added
    state=checkpoint(a.output,master,years,without,retries,cycle,blocked or probe_failed)
    print(json.dumps({"reasons":reasons,"probeFailed":probe_failed,"eligible":len(pending),"attempted":attempted,"added":added,"withoutYear":missing,"retry":retry,"remaining":state["pending"],"deferred":state["deferred"],"ready":state["ready"],"blocked":blocked,"totalYears":len(years)}))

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
