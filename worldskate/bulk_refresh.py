"""Manual, scoped WS refresh of official calendar, teams, stats and standings.
Never modifies live notifications, verified results or archived reports.
"""
import argparse
import asyncio
import json
from collections import Counter
from datetime import datetime
from urllib.parse import urlsplit, parse_qs

from bootstrap import LEAGUES, SOURCE, init
from initial_queue import read
from capture import capture, OUT, check_calendar
from consolidate import save
from consolidate_blocks import normalized
from lectors import incident_norm

KINDS={"agenda":"calendar","estadistiques":"stats","classificacions":"standings","equips":"teams"}

def identity(kind,row):
    if kind=="teams": return str(row.get("teamId") or "")
    if kind=="stats": return (str(row.get("teamId") or ""),str(row.get("playerId") or ""))
    if kind=="standings": return (incident_norm(row.get("group") or ""),incident_norm(row.get("team") or ""))
    raise ValueError("Invalid refresh kind")

def ensure_complete(kind,previous,incoming):
    old={identity(kind,r) for r in previous}
    keys=[identity(kind,r) for r in incoming]
    if not keys or len(keys)!=len(set(keys)) or not old.issubset(keys):
        raise ValueError("Incomplete refresh; existing data preserved")

def merge_calendar(previous,incoming):
    """Match only exact fixtures or stable official IDs; reject partial refreshes."""
    def pair(r): return (incident_norm(r.get("home") or ""),incident_norm(r.get("away") or ""))
    def exact(r): return (*pair(r),r.get("iso"),r.get("time"))
    def mid(r):
        value=str(r.get("matchId") or "")
        return value if value.isdigit() else ""
    old_ids=Counter(mid(r) for r in previous if mid(r))
    new_ids=Counter(mid(r) for r in incoming if mid(r))
    if any(v!=1 for v in [*old_ids.values(),*new_ids.values()]):
        raise ValueError("Ambiguous calendar ID")
    used=set()
    merged=[]
    for row in incoming:
        candidates=[(i,r) for i,r in enumerate(previous) if mid(row) and mid(row)==mid(r)]
        if not candidates:
            candidates=[(i,r) for i,r in enumerate(previous) if exact(row)==exact(r)
                        and not (mid(r) and mid(row) and mid(r)!=mid(row))]
        if len(candidates)>1:
            raise ValueError("Ambiguous calendar fixture")
        if candidates:
            i,old=candidates[0]
            if i in used or pair(row)!=pair(old):
                raise ValueError("Calendar identity conflict")
            used.add(i)
            new={**old,**row}
            if not mid(row) and mid(old): new["matchId"]=mid(old)
            for k in ("videoUrl","homeLogo","awayLogo","venue","actaUrl"):
                if not row.get(k) and old.get(k): new[k]=old[k]
            if (old.get("iso"),old.get("time"))!=(row.get("iso"),row.get("time")):
                new.pop("startAt",None)
            if old.get("status")=="FINAL":
                for k in ("status","homeScore","awayScore","scoreUpdatedAt","scoreSource"):
                    if k in old: new[k]=old[k]
            merged.append(new)
        else:
            merged.append(row)
    if len(used)!=len(previous):
        raise ValueError("Calendar omitted or ambiguously rescheduled fixtures; previous calendar preserved")
    return merged

async def run(topic, leagues):
    from playwright.async_api import async_playwright
    init()
    kind=KINDS[topic]
    failures=0
    async with async_playwright() as p:
        browser=await p.webkit.launch()
        try:
            ctx=await browser.new_context(locale="es-ES",viewport={"width":1360,"height":980})
            for league in leagues:
                try:
                    await capture(ctx,league,kind)
                    packet=json.loads((OUT/(league+"-"+kind+".json")).read_text(encoding="utf-8"))
                    if kind=="calendar":
                        url=urlsplit(packet["url"])
                        if (packet.get("source")!=SOURCE or packet.get("federation")!="WS"
                            or packet.get("staging") is not True or str(packet.get("leagueId"))!=league
                            or url.scheme!="https" or url.hostname not in ("www.wse.sidgad.com","wse.sidgad.com")
                            or parse_qs(url.query).get("liga")!=[league] or parse_qs(url.query).get("vista")!=["calendar"]
                            or datetime.fromisoformat(packet["capturedAt"]).tzinfo is None
                            or not check_calendar(packet["data"],league)):
                            raise ValueError("Unverified calendar capture")
                        rows=[{**r,"federation":"WS"} for r in packet["data"]["rows"]]
                        previous=[r for r in read("agenda")["rows"] if str(r.get("leagueId"))==league]
                        rows=merge_calendar(previous,rows)
                        dest,stamp="agenda",packet["capturedAt"]
                    else:
                        dest,rows,lid,stamp=normalized(packet,kind)
                        if lid!=league: raise ValueError("Mixed league")
                        ensure_complete(kind,[r for r in read(dest)["rows"] if str(r.get("leagueId"))==league],rows)
                    save(dest,rows,league,stamp)
                    print("WS_MASSIVE_SAVED",topic,league,len(rows),flush=True)
                except Exception as e:
                    failures+=1
                    print("WS_MASSIVE_PENDING",topic,league,str(e)[:250],flush=True)
                    if "HTTP 403" in str(e) or "HTTP 429" in str(e):
                        print("WS_MASSIVE_STOP access or rate restriction",flush=True)
                        break
        finally:
            await browser.close()
    return int(bool(failures))

if __name__=="__main__":
    import os
    if os.environ.get("GITHUB_REF")!="refs/heads/main" or os.environ.get("WS_RECOVERY_ENABLED")!="1":
        raise SystemExit("Authorized WS production workflow required")
    p=argparse.ArgumentParser()
    p.add_argument("--topic",choices=KINDS,required=True)
    p.add_argument("--league",choices=("all",*LEAGUES),default="all")
    a=p.parse_args()
    raise SystemExit(asyncio.run(run(a.topic,LEAGUES if a.league=="all" else (a.league,))))
