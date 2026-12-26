"""Bounded WS recovery queue; production execution requires explicit workflow opt-in."""
import argparse
import asyncio
import json
import os
from datetime import datetime, timedelta, timezone
from collections import Counter, defaultdict, deque
from pathlib import Path
from zoneinfo import ZoneInfo

from bootstrap import ROOT, LEAGUES, SOURCE, init
from capture import capture, OUT
from consolidate_blocks import normalized, save_roster
from consolidate import save
from consolidate_finals import verified_final
from postmatch import stale_tables, retry_available, timestamp

LIMIT_ATTEMPTS = 2

TOPICS = {
    "all": None,
    "jugadors": {"roster","profile"},
    "actes": {"match-probe","match-detail","official-report"},
}

TOPICS["postpartit"] = TOPICS["actes"] | {"standings"}
TOPICS["automatic"] = {"match-detail", "official-report", "standings"}

def scope_tasks(tasks, topic="all", league=None):
    if topic not in TOPICS or (league is not None and league not in LEAGUES):
        raise ValueError("Invalid WS recovery scope")
    kinds = TOPICS[topic]
    return [t for t in tasks if (kinds is None or t["kind"] in kinds)
            and (league is None or t["league"] == league)
            and (topic != "postpartit" or t["kind"] != "standings" or t.get("finalObservedAt"))
            and (topic != "automatic" or (timestamp(t.get("finalObservedAt")) is not None
                     and timedelta() <= datetime.now(timezone.utc)-timestamp(t["finalObservedAt"]) <= timedelta(minutes=90)))]


def read(name):
    p = ROOT / (name + ".json")
    if not p.exists():
        return {"source": SOURCE, "federation": "WS", "rows": []}
    d = json.loads(p.read_text(encoding="utf-8"))
    if d.get("source") != SOURCE or d.get("federation") != "WS":
        raise ValueError("Non-WS document: " + name)
    return d

def write(name, d):
    p = ROOT / (name + ".json")
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(p)

def stamp():
    return datetime.now(timezone.utc).isoformat()

def task_key(kind, league, ident=""):
    return ":".join([kind, league, ident])

def discover():
    tasks = []
    def add(kind, league, ident=""):
        if league in LEAGUES:
            tasks.append({"kind":kind,"league":league,"id":ident})
    for league in LEAGUES:
        if not read("estadistiques").get("capturedByLeague",{}).get(league):
            add("stats",league)
    results = read("resultats")
    final_rows = {(str(r["leagueId"]),str(r["matchId"])): r for r in results["rows"]}
    final_keys = set(final_rows)
    def evidence(key):
        row = final_rows[key]
        at = timestamp(row.get("scoreUpdatedAt"))
        return at.isoformat() if at and row.get("scoreSource") == SOURCE and row.get("status") == "FINAL" else None
    for r in read("agenda")["rows"] + [r for r in read("directe")["rows"] if r.get("status") == "FINAL" and r.get("scoreSource") == "WSE"]:
        league, mid = str(r.get("leagueId","")), str(r.get("matchId",""))
        if mid.isdigit() and (league,mid) not in final_keys and all(type(r.get(k)) is int for k in ("homeScore","awayScore")):
            add("match-probe",league,mid)
    standings = read("classificacions")
    outdated = stale_tables(results, standings)
    for league in LEAGUES:
        if league in outdated or not standings.get("capturedByLeague", {}).get(league):
            add("standings", league)
            if league in outdated:
                tasks[-1]["finalObservedAt"] = outdated[league].isoformat()
    # Alternate unfinished match summaries and rosters to advance both datasets.
    def current_keys(name):
        current = set()
        for row in read(name)["rows"]:
            key = (str(row["leagueId"]), str(row["matchId"]))
            if key not in final_rows:
                continue
            stamp = timestamp(evidence(key))
            saved = timestamp(row.get("capturedAt"))
            # Missing timestamps preserve historical entries; new verified
            # score correction requires refreshed summaries and incidents.
            if stamp is None or (saved is not None and saved >= stamp):
                current.add(key)
        return current
    completed_details = current_keys("actes-parcials") & current_keys("incidencies")
    details = sorted(final_keys - completed_details)
    reports = sorted((final_keys & completed_details) - current_keys("actes"))
    for league, mid in reports:
        add("official-report", league, mid)
        if evidence((league, mid)):
            tasks[-1]["finalObservedAt"] = evidence((league, mid))
    known_rosters = read("jugadors-parcial").get("capturedByTeam",{})
    rosters = []
    for r in read("equips")["rows"]:
        league, tid = str(r.get("leagueId","")), str(r.get("teamId",""))
        if tid.isdigit() and not known_rosters.get(league+":"+tid):
            rosters.append((league,tid))
    for i in range(max(len(details),len(rosters))):
        if i < len(details):
            add("match-detail",*details[i])
            if evidence(details[i]):
                tasks[-1]["finalObservedAt"] = evidence(details[i])
        if i < len(rosters):
            add("roster",*rosters[i])
    def profile_key(r):
        return tuple(str(r.get(k,"")) for k in ("leagueId","teamId","playerId"))
    completed_profiles = {profile_key(r) for r in read("fitxes")["rows"]}
    for league, team, player in sorted({profile_key(r) for r in read("jugadors-parcial")["rows"]} - completed_profiles):
        if team.isdigit() and player.isdigit():
            add("profile", league, team + ":" + player)
    return list({task_key(t["kind"], t["league"], t["id"]): t for t in tasks}.values())

def deferred_until(task, agenda, today):
    # Only defer on positive evidence: confirmed future fixtures and no scores.
    if task["kind"] not in ("stats", "standings", "roster"):
        return None
    if task["kind"] == "roster" and task["league"] != "351":
        return None
    rows = [r for r in agenda if str(r.get("leagueId")) == task["league"]]
    if not rows or any(type(r.get("homeScore")) is int or type(r.get("awayScore")) is int for r in rows):
        return None
    if any(not r.get("scheduleConfirmed") or not r.get("iso") or r.get("dateProvisional") for r in rows):
        return None
    first = min(r["iso"] for r in rows)
    return first if first > today else None

def priority_league(today=None):
    today = today or datetime.now(ZoneInfo("Europe/Madrid")).date().isoformat()
    # User-requested match-day priority: expires automatically after 12 Dec.
    return "342" if today == "2026-12-12" else None

def pending_tasks(state, tasks):
    pending = state.setdefault("pending", {})
    current = {}
    agenda = read("agenda")["rows"]
    now = datetime.now(timezone.utc)
    today = now.astimezone(ZoneInfo("Europe/Madrid")).date().isoformat()
    appearances = {}
    for row in read("estadistiques")["rows"]:
        ident = (str(row.get("leagueId","")),str(row.get("teamId",""))+":"+str(row.get("playerId","")))
        if ident in appearances:
            appearances[ident] = None  # conflicting or duplicate evidence: do not infer participation
        else:
            appearances[ident] = row.get("played")
    for task in tasks:
        key = task_key(task["kind"],task["league"],task["id"])
        old = pending.get(key,{})
        until = deferred_until(task, agenda, today)
        current[key] = {**task, "attempts":old.get("attempts",0),
                        "lastError":old.get("lastError","")}
        if old.get("lastAttemptAt"):
            current[key]["lastAttemptAt"] = old["lastAttemptAt"]
        evidence = task.get("finalObservedAt")
        if evidence and retry_available(old, evidence, now):
            if old.get("finalObservedAt") != evidence:
                current[key].update(attempts=0, lastError="")
            elif current[key]["attempts"] >= LIMIT_ATTEMPTS:
                current[key]["attempts"] = LIMIT_ATTEMPTS - 1
        # Reopen failed tasks once when their actual reader changes.
        reader_files = {
            "match-probe": ("consolidate_finals.py", "capture.py", "lectors.py"),
            "match-detail": ("consolidate_finals.py", "consolidate_details.py", "ws_incidents.py", "capture.py", "lectors.py"),
            "official-report": ("official_report.py", "report_probe.py"),
        }
        if task["kind"] in reader_files:
            import hashlib
            digest = hashlib.sha256()
            for filename in reader_files[task["kind"]]:
                digest.update(Path(__file__).with_name(filename).read_bytes())
            revision = digest.hexdigest()
            current[key]["readerRevision"] = revision
            if old.get("readerRevision") != revision and current[key]["attempts"] > 0:
                current[key].update(attempts=0,lastError="")
        if task["kind"] in ("match-probe","match-detail","official-report") and current[key]["attempts"] >= LIMIT_ATTEMPTS:
            try:
                last = datetime.fromisoformat(old.get("lastAttemptAt",""))
                if datetime.now(timezone.utc)-last >= timedelta(hours=2 if task["kind"] == "match-probe" else 24):
                    current[key]["attempts"] = LIMIT_ATTEMPTS-1
            except (ValueError,TypeError):
                pass
        # Reopen exhausted profiles once for the new official statistics reader.
        revision = "stats-overlay-v1"
        if task["kind"] == "profile":
            if old.get("profileReaderRevision") != revision:
                current[key].update(attempts=0,lastError="",profileReaderRevision=revision)
            else:
                current[key]["profileReaderRevision"] = revision
        # A failed profile with blank official appearance statistics may not
        # yet have a complete overlay. Do not retry until new positive evidence.
        if task["kind"] == "profile":
            played = appearances.get((task["league"],task["id"]))
            active = type(played) is int and played > 0
            known = (task["league"],task["id"]) in appearances
            if old.get("status") == "awaiting-participation":
                if active:
                    current[key].update(attempts=0,lastError="")
                else:
                    current[key]["status"] = "awaiting-participation"
                    continue
            elif (known and not active and played is None
                    and current[key]["attempts"] >= LIMIT_ATTEMPTS
                    and current[key]["lastError"] == "Incomplete or unstable source"):
                current[key]["status"] = "awaiting-participation"
                continue
        if old.get("priorityRetryDate"):
            current[key]["priorityRetryDate"] = old["priorityRetryDate"]
        # The user prefers reconstructing incomplete 342 rosters from official acts.
        if (task["league"] == "342" and task["kind"] == "roster"
                and current[key]["attempts"] > 0):
            current[key]["status"] = "awaiting-official-act"
            continue
        if until:
            current[key].update(status="not-yet-available", deferredUntil=until, attempts=0, lastError="")
        elif old.get("deferredUntil"):
            current[key].update(attempts=0, lastError="")
    state["pending"] = current
    return [t for t in current.values() if t["attempts"] < LIMIT_ATTEMPTS and not t.get("deferredUntil") and t.get("status") not in ("awaiting-official-act","awaiting-participation")]

def select_block(todo, pending, limit, priority=None):
    """Recover verified match finals and their details before historical profiles.

    Fair league rotation remains in force for non-match recovery work.  A large
    player backlog must not prevent a new final from getting its acta attempt.
    """
    match_kinds = {"match-probe": 0, "match-detail": 1, "official-report": 2}
    urgent = sorted((t for t in todo if t["kind"] in match_kinds),
                    key=lambda t: (t["attempts"], match_kinds[t["kind"]],
                                   t["league"], t["id"]))
    if urgent:
        # Reserve one slot for a table invalidated by an official final.
        refresh = [t for t in todo if t.get("finalObservedAt")]
        refresh.sort(key=lambda t: (t["attempts"], t["league"]))
        first = urgent[:limit - 1] + refresh[:1] if refresh and limit > 1 else urgent[:limit]
        if len(first) == limit:
            return first
        chosen = {task_key(t["kind"], t["league"], t["id"]) for t in first}
        remaining = [t for t in todo if task_key(t["kind"], t["league"], t["id"]) not in chosen]
        return first + select_block(remaining, pending, limit - len(first), priority)
    refresh = sorted((t for t in todo if t.get("finalObservedAt")),
                     key=lambda t: (t["attempts"], t["league"]))
    if refresh:
        selected = refresh[:limit]
        return selected + (select_block([t for t in todo if t not in selected], pending,
                                        limit - len(selected), priority) if len(selected) < limit else [])
    preferred = [t for t in todo if t["league"] == priority]
    if preferred:
        # Finish eligible match-day work before using slots for other leagues.
        # Prefer first attempts, then retries, preserving discovery order.
        return sorted(preferred,key=lambda t:t["attempts"])[:limit]
    failures = Counter(t["league"] for t in pending.values()
                       if t.get("lastError") == "Incomplete or unstable source" and t.get("attempts",0)>0)
    groups = defaultdict(deque)
    for task in sorted(todo,key=lambda t:t["attempts"]):
        groups[task["league"]].append(task)
    # Prefer leagues with established data; still test one item from an
    # unavailable league in each block. No repeated empty-source monopoly.
    order = sorted(groups,key=lambda league:(failures[league]>=3, failures[league],league))
    selected = []
    counts = Counter()
    while len(selected)<limit:
        progressed = False
        for league in order:
            if len(selected)>=limit:
                break
            if not groups[league]:
                continue
            if failures[league]>=3 and counts[league]>=1:
                continue
            selected.append(groups[league].popleft())
            counts[league]+=1
            progressed=True
        if not progressed:
            break
    return selected


def reuse_verified_final(task):
    """Reuse an already validated live final without another WSE request."""
    from push_production import exact
    from urllib.parse import urlsplit, parse_qs
    league, ident = task["league"], task["id"]
    def identity(r):
        return str(r.get("leagueId") or ""), str(r.get("matchId") or "")
    live = [r for r in read("directe")["rows"] if identity(r)==(league,ident)]
    agenda = [r for r in read("agenda")["rows"] if identity(r)==(league,ident)]
    if len(live)!=1 or len(agenda)!=1:
        return False
    row, fixture = live[0], agenda[0]
    if (exact(row)!=exact(fixture) or row.get("status")!="FINAL" or row.get("scoreSource")!=SOURCE
            or not all(type(row.get(k)) is int and row[k]>=0 for k in ("homeScore","awayScore"))):
        return False
    try:
        at=datetime.fromisoformat(row["scoreUpdatedAt"])
        u=urlsplit(row["actaUrl"])
        q=parse_qs(u.query)
        if at.utcoffset() is None or u.scheme!="https" or u.hostname not in ("www.wse.sidgad.com","wse.sidgad.com") or q.get("liga")!=[league] or q.get("partido")!=[ident]:
            return False
    except (KeyError,ValueError,TypeError):
        return False
    for field in ("homeScore","awayScore"):
        if fixture.get(field) is not None and fixture[field]!=row[field]:
            return False
    doc=read("resultats")
    old_rows = [x for x in doc["rows"] if identity(x)==(league,ident)]
    if len(old_rows) > 1:
        return False
    old = old_rows[0] if old_rows else None
    if old is not None:
        if exact(old) != exact(row):
            return False
        if all(old.get(k)==row[k] for k in ("homeScore","awayScore")):
            return True  # No artificial "new result" timestamp.
        old_at = timestamp(old.get("scoreUpdatedAt"))
        if old_at is not None and old_at >= at:
            return False
    merged={**(old or {}),**fixture,**row}
    for field in ("videoUrl","previewUrl","homeLogo","awayLogo"):
        if not merged.get(field) and fixture.get(field):merged[field]=fixture[field]
    if old is None:
        doc["rows"].append(merged)
    else:
        doc["rows"] = [merged if x is old else x for x in doc["rows"]]
    doc["capturedAt"]=max(doc.get("capturedAt") or "",row["scoreUpdatedAt"])
    write("resultats",doc)
    return True


def store_task(task):
    kind, league, ident = task["kind"],task["league"],task["id"]
    packet = json.loads((OUT/(league+"-"+kind+("-"+ident if ident else "")+".json")).read_text(encoding="utf-8"))
    if kind == "match-detail":
        from consolidate_details import store
        return store(packet)
    if kind == "match-probe":
        row = verified_final(packet,read("agenda")["rows"])
        doc = read("resultats")
        keys = {(str(r["leagueId"]),str(r["matchId"])):r for r in doc["rows"]}
        key = (league,ident)
        if keys.get(key,{}).get("scoreUpdatedAt","") <= row["scoreUpdatedAt"]:
            keys[key] = row
            doc["rows"] = list(keys.values())
            doc["capturedAt"] = max(doc.get("capturedAt") or "",row["scoreUpdatedAt"])
            write("resultats",doc)
        return 1
    dest, rows, lid, captured = normalized(packet,kind)
    if kind == "standings":
        from bulk_refresh import ensure_complete
        standings = read(dest)
        previous = [r for r in standings["rows"] if str(r.get("leagueId")) == lid]
        ensure_complete(kind, previous, rows)
        evidence = timestamp(task.get("finalObservedAt"))
        if evidence and timestamp(captured) < evidence:
            raise ValueError("Standings capture predates the verified final")
    if kind == "roster":
        save_roster(rows,lid,captured)
    else:
        save(dest,rows,lid,captured)
    return len(rows)

async def run(limit, topic="all", league=None):
    from playwright.async_api import async_playwright
    from access_hold import held
    if held():
        print("WS source held; no source access")
        return
    init()
    state = read("auto-estat")
    todo = scope_tasks(pending_tasks(state,discover()),topic,league)
    state["initialized"] = True
    state["lastBlockAt"] = stamp()
    write("auto-estat",state)
    if not todo:
        print("WS_QUEUE no eligible tasks; unresolved",len(state["pending"]))
        return
    async with async_playwright() as p:
        browser = await p.webkit.launch()
        try:
            es = await browser.new_context(viewport={"width":1360,"height":980},locale="es-ES")
            en = await browser.new_context(viewport={"width":1360,"height":980},locale="en-GB")
            mobile = await browser.new_context(locale="es-ES",viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
            selected = select_block(todo,state["pending"],limit)
            print("WS_QUEUE_BLOCK",json.dumps(Counter(t["league"] for t in selected)),flush=True)
            for task in selected:
                key = task_key(task["kind"],task["league"],task["id"])
                try:
                    context = en if task["kind"] in ("match-probe","match-detail") else es
                    if task["kind"] == "match-probe" and reuse_verified_final(task):
                        count = 1
                    elif task["kind"] == "official-report":
                        from report_probe import run as capture_report
                        await asyncio.wait_for(capture_report(task["league"],task["id"]),timeout=65)
                        count = 1
                    elif task["kind"] == "profile":
                        from profile_capture import run as capture_profile
                        team, player = task["id"].split(":")
                        await asyncio.wait_for(capture_profile(task["league"],player,team,context=mobile),timeout=65)
                        count = 1
                    else:
                        await asyncio.wait_for(capture(context,task["league"],task["kind"],task["id"] or None),timeout=55)
                        count = store_task(task)
                    state["pending"].pop(key,None)
                    print("WS_QUEUE_SAVED",key,count,flush=True)
                except Exception as exc:
                    t = state["pending"][key]
                    t["attempts"] += 1
                    t["lastError"] = str(exc)[:300]
                    t["lastAttemptAt"] = stamp()
                    print("WS_QUEUE_PENDING",key,t["attempts"],t["lastError"],flush=True)
                write("auto-estat",state)
                if held():
                    break
        finally:
            await browser.close()
    print("WS_QUEUE remaining",len(state["pending"]),"eligible",sum(t["attempts"]<LIMIT_ATTEMPTS and not t.get("deferredUntil") for t in state["pending"].values()),flush=True)

if __name__ == "__main__":
    # Mandatory safety gate: this bootstrap is never a production scheduler.
    if not (os.environ.get("GITHUB_REF") == "refs/heads/dev/ws-integration" or (os.environ.get("GITHUB_REF") == "refs/heads/main" and os.environ.get("WS_RECOVERY_ENABLED") == "1")):
        raise SystemExit("WS recovery requires an authorized branch and workflow")
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit",type=int,default=5,choices=range(1,17))
    parser.add_argument("--topic",choices=TOPICS,default="all")
    parser.add_argument("--league",choices=LEAGUES)
    parser.add_argument("--check",action="store_true",help="Report eligible scoped work, without writing")
    args = parser.parse_args()
    if args.check:
        print(len(scope_tasks(pending_tasks(read("auto-estat"),discover()),args.topic,args.league)))
    else:
        asyncio.run(run(args.limit,args.topic,args.league))

