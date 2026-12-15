#!/usr/bin/env python3
"""Single-writer FECAPA acta recovery: recover official IDs, then closed acta content."""
import asyncio, json, re, time, sys, copy, os
from pathlib import Path
from datetime import datetime, timezone, timedelta
from urllib.parse import urlparse, parse_qs
from types import SimpleNamespace
from playwright.async_api import async_playwright
from zonaok_fecapa_unificat import (CANONICAL, ROOT, JS_CALENDAR, league_ids_from_files,
    verified_league_rows, make_match_url, match_index, clean, write_compatibility, local_today,
    score_tuple, utc_now, chromium_context, JS_LEAGUES, territorial_navigation_control,
    base_category)
from zonaok_jugadors_incremental import candidates, norm
from zonaok_jugadors_blocks import run_matches, STATS_REVISION
from zonaok_score_authority import SOURCE, needs_review, protected
from zonaok_acta_agenda_ids import link_final_agenda_ids
from zonaok_agenda_dates_review import seasonal_json, validate_agenda_json, combine_agenda_cards
from zonaok_jugadors_auto import load, save, verify_master, enrich_names
from zonaok_jugadors_total_master import link_memberships

# Keep each historical interval's audit cursor and summary independent.
WINDOWS={
    "recent":("2026-11-12","2026-11-26","imports/actes-recovery-state.json"),
    "early":("2026-11-01","2026-11-12","imports/actes-recovery-20261101-12.json"),
    "october":("2026-10-01","2026-10-31","imports/actes-recovery-20261001-31.json"),
    "september":("2026-09-01","2026-09-30","imports/actes-recovery-20260901-30.json"),
    "review9":("2026-11-12","2026-11-26","imports/actes-recovery-review9.json"),
}
REVIEW9=frozenset({
    ("4779","148191"), ("4779","148198"), ("4782","150937"),
    ("4781","154014"), ("4784","151829"), ("4784","151834"),
    ("4791","159253"), ("4791","159285"), ("4814","156522"),
})
WINDOWS["live"]=((local_today()-timedelta(days=7)).isoformat(),local_today().isoformat(),"imports/actes-live-state.json")
WINDOW_NAME=os.environ.get("ZONAOK_ACTES_WINDOW","recent")
if WINDOW_NAME not in WINDOWS:raise ValueError("invalid_recovery_window")
START, END, state_file=WINDOWS[WINDOW_NAME]
STATE=Path(state_file)
WINDOW = START+"|"+END
def read(p,default):
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default
def write(p,doc):
    p.write_text(json.dumps(doc,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
def ids(r):
    return (clean(r.get("leagueId") or r.get("league")),clean(r.get("matchId") or r.get("id")))
def valid(r):
    return bool(make_match_url(*ids(r)))
def url_ids(row):
    u=urlparse(str(row.get("actaUrl") or ""))
    if u.scheme!="https" or u.hostname not in {"www.hoqueipatins.fecapa.cat","hoqueipatins.fecapa.cat"}:return None
    q=parse_qs(u.query)
    l,m=q.get("liga",[]),q.get("partido",[])
    if len(l)==len(m)==1 and make_match_url(l[0],m[0]):return l[0],m[0]
    return None
def attach(rows,r):
    l,m=ids(r)
    if not make_match_url(l,m):return False
    r={**r,"leagueId":l,"matchId":m}
    i=match_index(rows,r,"agenda")
    if i is None or not requires_acta(rows[i]) or valid(rows[i]):return False
    if any(ids(x)==(l,m) for x in rows):return False
    rows[i].update(leagueId=l,matchId=m,actaUrl=make_match_url(l,m))
    return True
def historical(r):
    return bool((WINDOW_NAME!="review9" or ids(r) in REVIEW9)
        and r.get("iso") and START<=r["iso"]<=END and not re.search(
        r"ajorn|aplaz|susp|cancel|anul",str(r.get("status","")),re.I))
def state_league(r):
    name=norm(r.get("competition")).replace("-"," ")
    name=" ".join(name.split())
    return name.startswith('ok liga')

def requires_acta(r):
    if (not historical(r) or state_league(r) or r.get('actaState')=='administrative'
            or clean(r.get("source")).upper() in ("HE","WS")):return False
    if WINDOW_NAME!='live':return True
    from zonaok_live_finals import recent_acta_final,live_acta_eligible
    now=datetime.now(timezone.utc)
    return live_acta_eligible(r,now) if os.environ.get('ZONAOK_URGENT_LIVE')=='1' else recent_acta_final(r,now)


def summarize(doc):
    rows=doc["matches"]; window=[r for r in rows if historical(r)]
    past=[r for r in window if requires_acta(r)]
    national=[r for r in window if state_league(r)]
    return dict(window={"from":START,"to":END},total=len(window),catalogTotal=len(rows),identified=sum(valid(r) for r in past),
        actaRequired=len(past),nationalScoreOnly=len(national),nationalWithScore=sum(score_tuple(r) for r in national),nationalMissingScore=sum(not score_tuple(r) for r in national),
        allWindowMissingScores=sum(not score_tuple(r) for r in window),
        missingHistoricalIDs=sum(not valid(r) for r in past),
        missingHistoricalScores=sum(not score_tuple(r) for r in past),
        historical=len(past),verified=sum(r.get("actaState")=="available" for r in past),
        historicalUnverified=sum(r.get("actaState")!="available" for r in past),
        pendingWithID=sum(valid(r) and r.get("actaState")!="available" for r in past))
def persist(doc, before):
    if len(doc["matches"])!=len(before["matches"]):raise ValueError("fixture_count_changed")
    for a,b in zip(before["matches"],doc["matches"]):
        if not requires_acta(a) and a!=b:raise ValueError("outside_acta_scope_changed")
        changed_score=(a.get("homeScore"),a.get("awayScore"))!=(b.get("homeScore"),b.get("awayScore"))
        authorized=protected(b) and valid(b) and bool(b.get("actaCheckedAt")) and b.get("scoreUpdatedAt")==b.get("actaCheckedAt") and b.get("actaCheckedAt")!=a.get("actaCheckedAt")
        if any(a.get(k)!=b.get(k) for k in ("iso","time","competition","home","away")) or (changed_score and not authorized):
            raise ValueError("fixture_or_score_changed")
        if valid(a) and ids(a)!=ids(b):raise ValueError("existing_id_changed")
        if a.get("actaState")=="available" and b.get("actaState")!="available":raise ValueError("verified_acta_lost")
    doc["updatedAt"]=utc_now()
    doc["stats"]={**doc.get("stats",{}),"total":len(doc["matches"]),
        "withScores":sum(bool(score_tuple(x)) for x in doc["matches"]),
        "withActaLinks":sum(bool(x.get("actaUrl")) for x in doc["matches"]),
        "verifiedActes":sum(x.get("actaState")=="available" for x in doc["matches"])}
    write(CANONICAL,doc);write_compatibility(doc)
def pending_league_priority(rows,pending,league_ids,standings):
    """Use the official standings group as a discovery hint, never as IDP proof."""
    by_comp={}
    for r in rows:
        l=ids(r)[0]
        if valid(r) and l in league_ids:
            by_comp.setdefault(norm(r.get("competition")),set()).add(l)
    for group in standings.get("competitions",{}).values():
        if not isinstance(group,dict):continue
        l=str(group.get("leagueId") or "")
        name=norm(group.get("name"))
        if l in league_ids and name:
            by_comp.setdefault(name,set()).add(l)
    priority={}
    unresolved=0
    for r in pending:
        related=set(by_comp.get(norm(r.get("competition")),set()))
        if ids(r)[0] in league_ids:related.add(ids(r)[0])
        if not related:unresolved+=1
        for l in related:priority[l]=priority.get(l,0)+1
    return priority,unresolved

def select_pending_leagues(league_ids,priority,checks,territorial,base_pending,unresolved,limit):
    """Bounded, persistent rotation: a large group cannot starve another."""
    order=lambda l:(checks.get(l,""),-priority.get(l,0),int(l))
    preferred=sorted(priority,key=order)
    fallback=sorted(set(league_ids)-set(preferred),key=order)
    selected=(preferred+fallback if unresolved or not preferred else preferred)[:limit]
    # Keep a known official competition in the plan even when generic discovery is needed.
    if unresolved and fallback and not any(l in fallback for l in selected) and (len(selected)>1 or not preferred):
        selected[-1]=fallback[0]
    if base_pending and territorial and not any(l in territorial for l in selected):
        candidate=min(territorial,key=order)
        if selected and (unresolved or not preferred) and (len(selected)>1 or not preferred):
            # Replace a fallback first, never the only known competition.
            fallback_slots=[i for i,l in enumerate(selected) if l not in priority]
            if fallback_slots:selected[fallback_slots[-1]]=candidate
            elif len(selected)>1:selected[-1]=candidate
    return selected

def explicitly_administrative(row):
    # A preview link or a 10-0 score alone proves nothing.
    status=norm(row.get("status"))
    return bool(re.search(r"\b(?:NO DISPUTAT|NO DISPUTADO|NO JUGAT|NO JUGADO|INCOMPAREIXENCA|INCOMPARECENCIA|RESULTAT ADMINISTRATIU|RESULTADO ADMINISTRATIVO)\b",status,re.I))

def record_administrative(rows,raw):
    if not explicitly_administrative(raw) or raw.get("actaUrl") or not score_tuple(raw):
        return False
    if not valid(raw):return False
    i=match_index(rows,raw,"agenda")
    if i is None:return False
    r=rows[i]
    if not requires_acta(r) or r.get("actaState")=="available" or r.get("actaUrl") or valid(r):return False
    if not score_tuple(r) or (r.get("homeScore"),r.get("awayScore"))!=(raw.get("homeScore"),raw.get("awayScore")):return False
    # Require exact fixture identity (including both clubs); no fuzzy or
    # administrative inference based on the score or an unverified link.
    if any(norm(r.get(k))!=norm(raw.get(k)) for k in ("iso","time","home","away")):return False
    r.update(actaState="administrative",actaCheckedAt=utc_now())
    return True

async def discover(doc,state):
    deadline=time.monotonic()+int(os.environ.get('ZONAOK_IDS_BUDGET_SECONDS','90' if WINDOW_NAME=='live' else '60'))
    rows=doc["matches"]; added=0
    for r in rows:
        if not requires_acta(r):continue
        if valid(r):
            if not r.get("actaUrl"):r["actaUrl"]=make_match_url(*ids(r))
            continue
        pair=url_ids(r)
        if pair and all(not old or old==new for old,new in zip(ids(r),pair)) and not any(ids(x)==pair for x in rows):
            r.update(leagueId=pair[0],matchId=pair[1]);added+=1
    for name,key in [("zonaok-actes.json","fixtures"),("zonaok-tots-actes.json","rows")]:
        for raw in read(Path(name),{}).get(key,[]):
            if not isinstance(raw,dict):continue
            raw=dict(raw)
            if isinstance(raw.get("key"),str):
                parts=raw["key"].split("|")
                if len(parts)==5:raw.update(zip(("iso","time","competition","home","away"),parts))
            if requires_acta(raw):added+=attach(rows,raw)
    pending=[r for r in rows if requires_acta(r) and r.get("actaState")!="available" and not valid(r)]
    agenda_ids=link_final_agenda_ids(rows,pending) if WINDOW_NAME=="live" else 0
    pending=[r for r in pending if not valid(r)]
    league_ids=set(league_ids_from_files())
    # Calendar supplied by the user is a discovery seed, NOT an assignment
    # of a fixture to that league. Every individual ID still needs DOM proof.
    seeds={'4817'}
    saved=state.get("territorialCalendarIds",[])
    territorial={str(x) for x in saved if re.fullmatch(r'\d{4,6}',str(x))}|seeds
    base_pending=any(base_category(r.get("competition")) for r in pending)
    checks=state.setdefault("windowLeagueChecks",{})
    report={"legacyIDs":added,"agendaIDs":agenda_ids,"calendarIDs":0,"checks":[],"untriedLeagues":0}
    if not pending or os.environ.get("ZONAOK_HC_ACTS_FRESH")=="1":
        return report
    async with async_playwright() as pw:
        browser,ctx=await chromium_context(pw)
        try:
            page=await ctx.new_page()
            if WINDOW_NAME=="live" and deadline-time.monotonic()>25:
                try:
                    packet=await asyncio.wait_for(seasonal_json(page,report),timeout=23)
                    if packet:
                        clock=datetime.now(timezone.utc)
                        views=validate_agenda_json(packet,clock)
                        combine_agenda_cards(views,rows,local_today().isoformat())
                        report["agendaIDs"]+=link_final_agenda_ids(rows,pending,views["jugados"]["rows"])
                        pending=[r for r in pending if not valid(r)]
                        if not pending:return report
                except (RuntimeError, ValueError, asyncio.TimeoutError) as error:
                    if re.search(r"HTTP (403|429|503)",str(error)):
                        report["blocked"]=str(error).partition("\n")[0]
                        return report
                    report["agendaLookup"]=type(error).__name__
                if re.fullmatch(r"HTTP (403|429|503)",str(report.get("agendaJsonFallback") or "")):
                    report["blocked"]=report["agendaJsonFallback"]
                    return report
            # Enumerate links exposed by each territorial LLIGUES tab.
            # Refresh no more often than hourly; on a failure retain the
            # already known candidates, and do not interrupt acta recovery.
            last=str(state.get("territorialDiscoveryAt",""))
            try:age=datetime.now(timezone.utc)-datetime.fromisoformat(last.replace("Z","+00:00"))
            except (ValueError,TypeError):age=timedelta(days=1)
            if base_pending and age>=timedelta(hours=1):
                evidence={}
                async def discover_territories():
                    await page.goto(ROOT,wait_until="domcontentloaded",timeout=12000)
                    for region in ("TARRAGONA","LLEIDA","BARCELONA","GIRONA"):
                        try:
                            tab=await territorial_navigation_control(page,r"^"+region+r"$")
                            if tab is None:
                                evidence[region]={"status":"control_unavailable"};continue
                            await tab.click(timeout=2000)
                            leagues=await territorial_navigation_control(page,r"^(LLIGUES|LIGAS)$")
                            if leagues is not None:await leagues.click(timeout=2000)
                            await page.wait_for_timeout(900)
                            found={str(x) for x in await page.evaluate(JS_LEAGUES) if re.fullmatch(r'\d{4,6}',str(x))}
                            territorial.update(found)
                            evidence[region]={"status":"candidates" if found else "empty","ids":len(found)}
                        except Exception as exc:evidence[region]={"status":type(exc).__name__}
                try:await asyncio.wait_for(discover_territories(),timeout=30)
                except Exception as exc:evidence["error"]=type(exc).__name__
                state["territorialDiscoveryAt"]=utc_now()
                state["territorialCalendarIds"]=sorted(territorial,key=int)
                report["territorialDiscovery"]=evidence
            league_ids.update(territorial)
            standings=read(Path("zonaok-classificacions.json"),{})
            priority,unresolved=pending_league_priority(rows,pending,league_ids,standings)
            # Keep the existing time budget but do not artificially stop at three leagues.
            # Known competition IDs can recover several fixtures in a single request.
            selected=select_pending_leagues(league_ids,priority,checks,territorial,base_pending,unresolved,12 if os.environ.get("ZONAOK_URGENT_LIVE")=="1" else 8)
            report["selectedLeagues"]=selected
            report["priorityLeagues"]=priority
            report["unresolvedWithoutLeague"]=unresolved
            report["untriedLeagues"]=sum(l not in checks for l in league_ids)
            report["territorialCandidates"]=len(territorial)
            for l in selected:
                if deadline-time.monotonic()<20:break
                if not any(requires_acta(r) and r.get('actaState')!='available' and not valid(r) for r in pending):break
                try:
                    res=await page.goto(ROOT+f"?liga={l}&vista=calendar",wait_until="domcontentloaded",timeout=min(25000,max(1000,int((deadline-time.monotonic()-2)*1000))))
                    if res and res.status in (403,429,503):
                        report["blocked"]=res.status;checks[l]=utc_now();break
                    await page.wait_for_selector("tr.sidgad-calendario-partido:visible, table.sidgad-calendario-table button[data-match-id]:visible",timeout=min(15000,max(1000,int((deadline-time.monotonic()-2)*1000))))
                    data=await page.evaluate(JS_CALENDAR,l)
                    accepted,meta=verified_league_rows(l,data["rows"],[])
                    # Only accept official row-local IDs. A recorded explicit
                    # administrative status with the same score is not an acta.
                    accepted_ids={ids(r) for r in accepted}
                    administrative_ids=set()
                    for raw in data["rows"]:
                        if ids(raw) in accepted_ids and record_administrative(rows,raw):
                            report["administrative"]=report.get("administrative",0)+1
                            administrative_ids.add(ids(raw))
                    n=sum(attach(rows,r) for r in accepted if ids(r) not in administrative_ids and (WINDOW_NAME=='live' or requires_acta(r)))
                    report["calendarIDs"]+=n
                    report["checks"].append({"league":l,"ids":n,"status":meta["status"],"accepted":len(accepted)})
                except Exception as exc:
                    report["checks"].append({"league":l,"error":type(exc).__name__})
                checks[l]=utc_now()
                await asyncio.sleep(1.5)
            await page.close()
        finally:await ctx.close();await browser.close()
    report["untriedLeagues"]=sum(l not in checks for l in league_ids) if any(requires_acta(r) and not valid(r) for r in rows) else 0
    return report
def all_candidates(doc):
    rows={}
    # Closed official acts can exist even if the cached fixture has no score.
    for r in doc["matches"]:
        if not requires_acta(r) or not valid(r):continue
        l,m=ids(r);key=l+"|"+m
        if key in rows:continue
        rows[key]={"leagueId":l,"matchId":m,"iso":r["iso"],"fingerprint":json.dumps([r.get("homeScore"),r.get("awayScore"),norm(r.get("status")),r.get("actaState"),r.get("actaUrl")],ensure_ascii=False,separators=(",",":"))}
    return rows
def coverage(master,matches,byid):
    fields=("Núm.","P","C","5i","G","As","PEN","FD","F→","F←","TA","TB","TR")  # Cat is retained when available, but is optional for acta completeness.
    appearances={}
    for a in master["matchAppearances"].values():
        k=a["leagueId"]+"|"+a["matchId"]
        if k in byid:appearances.setdefault(k,[]).append(a)
    result={}; counts={f:{"present":0,"missing":0} for f in fields}
    for k,r in byid.items():
        if not requires_acta(r) or r.get("actaState")!="available":continue
        detail=matches.get(k,{}).get("details",{}); people=appearances.get(k,[])
        missing=[]
        for f in fields:
            present=sum(any(f in block for block in (a.get("fecapaFields") or {}).values() if isinstance(block,dict)) for a in people)
            counts[f]["present"]+=present;counts[f]["missing"]+=len(people)-present
            if not people or present<len(people):missing.append("player:"+f)
        for f in ("header","teamStats","periods"):
            if not detail.get(f):missing.append(f)
        if not all(side in detail.get("fouls",{}) for side in ("home","away")):missing.append("fouls")
        # Staff is optional: preserve imported entries, but an absent staff list
        # does not make an otherwise complete official acta incomplete.
        if not score_tuple(r):missing.append("score")
        result[k]=missing
    return result,counts

async def acts(doc,root,control):
    path=root/"jugadors-master.json"; statepath=root/"jugadors-maintenance-state.json"
    master=load(path,"41");verify_master(master)
    state=read(statepath,{"matches":{},"rosters":{}})
    matches=state.setdefault("matches",{})
    rows=all_candidates(doc)
    byid={ "|".join(ids(r)):r for r in doc["matches"] if valid(r)}
    # Previous closed-acta evidence can be reused only with an identical fingerprint.
    def verified(k,r):
        v=matches.get(k,{})
        return v.get("status")=="verified" and v.get("statsRevision")==STATS_REVISION and v.get("fingerprint")==r["fingerprint"]
    def audit_due(k,r,clock):
        # A published acta can be corrected without changing the final score.
        # Revisit same-day snapshots after 3 hours and yesterday's after 12,
        # without endlessly re-reading older verified historical acts.
        if not verified(k,r) or k not in byid:
            return False
        today=clock.date()
        iso=r.get("iso","")
        if iso not in (today.isoformat(),(today-timedelta(days=1)).isoformat()):
            return False
        try:
            checked=datetime.fromisoformat(matches[k]["checkedAt"].replace("Z","+00:00"))
            if checked.utcoffset() is None:
                return False
            return clock-checked >= timedelta(hours=3 if iso==today.isoformat() else 12)
        except (ValueError,TypeError,KeyError):
            return False
    def promote(k):
        row=byid[k]; row["actaState"]="available";row["actaUrl"]=make_match_url(*ids(row))
        row["actaCheckedAt"]=matches[k].get("checkedAt") or utc_now()
    promoted=0
    for k,r in rows.items():
        if k in byid and verified(k,r) and byid[k].get("actaState")!="available":
            promote(k);promoted+=1
    missing_before,_=coverage(master,matches,byid)
    audits=control.setdefault("windowFieldAudits",{})
    attempts=control.setdefault("windowActAttempts",{})
    # Complete verified acts are final. Incomplete verified acts and acts
    # without verification remain eligible; no cooldown or one-audit cap.
    clock=datetime.now(timezone.utc)
    pending=[(k,r) for k,r in rows.items() if not verified(k,r)]
    audit_pending=[(k,r) for k,r in rows.items() if verified(k,r) and missing_before.get(k)]
    periodic=sorted(((k,r) for k,r in rows.items() if audit_due(k,r,clock)),
                    key=lambda item:(matches[item[0]].get("checkedAt",""),item[0]))[:4]
    periodic_keys={k for k,_ in periodic}
    review_keys={k for k in rows if needs_review(byid[k],matches.get(k,{})) and byid[k].get("actaState")=="available"}
    work=list({k:r for k,r in pending+audit_pending+periodic+[(k,rows[k]) for k in review_keys]}.items())
    # Availability is not completeness: retain unverified and field-gap
    # candidates even if an earlier import already exposed the acta link.
    # The existing retry policy and bounded plan still govern all candidates.
    from zonaok_live_finals import live_acta_priority,acta_retry_due,acta_retry_record
    retries=control.setdefault("actaRetries",{})
    deferred=[k for k,r in work if not acta_retry_due(retries.get(k,{}),clock)]
    work=[(k,r) for k,r in work if k not in deferred]
    if os.environ.get("ZONAOK_HC_ACTS_FRESH")=="1":
        from zonaok_live_finals import stamp
        work=[(k,r) for k,r in work if k not in periodic_keys and not verified(k,r)
              and (finished:=stamp(byid[k].get("finalDetectedAt") or byid[k].get("scoreUpdatedAt")))
              and timedelta(0)<=clock-finished<=timedelta(minutes=30)]
    plan=sorted(work,key=lambda x:(1 if x[0] in periodic_keys and not missing_before.get(x[0]) else 0,
                                    *live_acta_priority(byid[x[0]],clock,attempts.get(x[0],"")),
                                    -int(x[1]["iso"].replace("-","")),x[0]))[:40]
    audit_keys={k for k,_ in audit_pending}
    report={"selected":len(plan),"attempted":0,"verified":0,"pending":0,"reasons":{},"reusedVerified":promoted,"matchDiagnostics":{}}
    previous_audits={k:copy.deepcopy(matches[k]) for k,_ in plan if k in (audit_keys|review_keys|periodic_keys) and k in matches and matches[k].get("status")=="verified"}
    await run_matches(master,matches,plan,time.monotonic()+(4*60 if WINDOW_NAME=="live" else int(os.environ.get("ZONAOK_ACTES_BUDGET_SECONDS","120"))),report,workers=2 if WINDOW_NAME=="live" else 1)
    control.setdefault("matchDiagnostics",{}).update(report["matchDiagnostics"])
    for k,diagnostic in report["matchDiagnostics"].items():
        if k in rows and verified(k,rows[k]):
            retries.pop(k,None)
        else:
            retries[k]=acta_retry_record(retries.get(k,{}),diagnostic,datetime.now(timezone.utc))
    report["deferredSourceActs"]=deferred
    for k,r in plan:
        if k in matches and str(matches[k].get("checkedAt",""))>=clock.isoformat()[:19]:
            attempts[k]=matches[k]["checkedAt"]
        if verified(k,r) and k in byid:promote(k)
        if k in (audit_keys|review_keys|periodic_keys) and matches.get(k,{}).get("checkedAt") and str(matches[k]["checkedAt"])>=clock.isoformat()[:19]:
            audits[k]=int(audits.get(k,0))+1
            if k in previous_audits and not verified(k,r):
                matches[k]=previous_audits[k]
                control.setdefault("windowAuditFailures",{})[k]=utc_now()
    # Only a fresh, complete closed acta may correct an existing result.
    # A cached TOTAL or failed re-read is never new score evidence.
    for k,total in report.get("freshOfficialScores",{}).items():
        if k not in rows or not verified(k,rows[k]):continue
        row=byid[k]
        stamp=matches[k].get("checkedAt")
        if not stamp or str(stamp)<clock.isoformat()[:19]:continue
        old=(row.get("homeScore"),row.get("awayScore"))
        if old!=tuple(total):
            report.setdefault("scoreCorrections",[]).append({"match":k,"previous":list(old),"official":total})
        if old!=tuple(total) or not protected(row):
            row.update(homeScore=total[0],awayScore=total[1],scoreSource=SOURCE,scoreUpdatedAt=stamp,actaCheckedAt=stamp)
    # A change in the acta availability field alone must not trigger another scrape.
    write(CANONICAL,doc)
    fresh=all_candidates(doc)
    for k,r in fresh.items():
        if k in rows and verified(k,rows[k]):
            matches[k]["fingerprint"]=r["fingerprint"]
    enrich_names(master,Path("."));link_memberships(master)
    verify_master(master);save(path,master);save(statepath,state)
    report["remainingEligible"]=sum(not verified(k,r) for k,r in fresh.items())
    gaps,field_counts=coverage(master,matches,byid)
    report["coverage"]={"verifiedWithAllTrackedFields":sum(not v for v in gaps.values()),"verifiedWithGaps":sum(bool(v) for v in gaps.values()),"playerFields":field_counts,"optionalPlayerFields":["Cat"],"optionalActaFields":["staff"],"gapCounts":{f:sum(f in v for v in gaps.values()) for f in sorted({f for v in gaps.values() for f in v})},"unconfirmedGapsByMatch":{k:v for k,v in gaps.items() if v}}
    report["remainingAudit"]=sum(bool(v) and k in fresh and verified(k,fresh[k]) for k,v in gaps.items())
    remaining={k for k,r in fresh.items() if not verified(k,r) or gaps.get(k)}
    report["pendingCompleteActs"]=len(remaining)
    diagnostics=control.get("matchDiagnostics",{})
    report["pendingByMatch"]={k:{
        "iso":fresh[k]["iso"],"competition":byid[k].get("competition",""),
        "home":byid[k].get("home",""),"away":byid[k].get("away",""),
        "actaUrl":make_match_url(fresh[k]["leagueId"],fresh[k]["matchId"]),
        "verified":verified(k,fresh[k]),"missingFields":gaps.get(k,[]),
        "lastAttempt":diagnostics.get(k,{})} for k in sorted(remaining)}
    # Chain fresh work or genuine progress immediately. Persistent gaps
    # without progress remain eligible at the next scheduled execution,
    # rather than creating an endless self-dispatch loop.
    unattempted=sum(k not in attempts for k in remaining)
    before_gaps=sum(len(v) for v in missing_before.values())
    after_gaps=sum(len(v) for v in gaps.values())
    progress=len(remaining)<len(work) or (len(remaining)==len(work) and after_gaps<before_gaps)
    missing_ids=[r for r in doc["matches"] if requires_acta(r) and r.get("actaState")!="available" and not valid(r)]
    report["pendingWithoutID"]=len(missing_ids)
    report["pendingWithoutIDDetails"]=[{k:r.get(k) for k in ("iso","time","competition","home","away")} for r in missing_ids]
    report["readyNext"]=len(remaining) if progress else unattempted
    report["players"]=len(master["players"]);report["appearances"]=len(master["matchAppearances"])
    return report
async def main():
    phase=sys.argv[1]; doc=read(CANONICAL,{});before=copy.deepcopy(doc)
    control=read(STATE,{})
    control["window"]={"from":START,"to":END}
    if WINDOW_NAME=="review9":
        found={ids(r) for r in doc["matches"] if requires_acta(r) and valid(r)}
        if found!=REVIEW9:raise ValueError("review9_catalog_mismatch")
        control["requestedMatchIds"]=["|".join(k) for k in sorted(REVIEW9)]
    initial=summarize(doc)
    if phase=="ids":report=await discover(doc,control)
    elif phase=="acts":report=await acts(doc,Path(sys.argv[2]),control)
    else:raise ValueError("unknown_phase")
    persist(doc,before)
    report={"phase":phase,"before":initial,"after":summarize(doc),**report}
    control["last"+phase.title()]=report
    if phase=="acts":control["lastActsFinishedAt"]=utc_now()
    write(STATE,control);print(json.dumps(report,ensure_ascii=False),flush=True)
if __name__=="__main__":asyncio.run(main())
