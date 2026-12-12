"""WS notification preparation. Local dry-run only; no network or delivery."""
from datetime import datetime, timedelta, timezone
from collections import defaultdict
import hashlib

LEAGUES = {"339", "342", "351", "352"}
EVENTS = {"start", "goal", "card", "teamFoul", "penalty", "penaltyShot", "directFreeHit", "directFoul", "halfTime", "final", "scheduleChange"}

def date(value):
    try:
        d = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return d if d.tzinfo else None
    except (ValueError, TypeError):
        return None

def identity(league, match, event):
    return "WS:" + hashlib.sha256(f"{league}|{match}|{event}".encode()).hexdigest()

def prepare(fixtures, captures, state, now=None):
    """Prepare new candidates from verified live snapshots, never historical archives.
    Initial observation is a baseline, not a notification. No send side effects.
    """
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        raise ValueError("Timezone-aware clock required")
    state = dict(state)
    seen = set(state.get("seen", []))
    baseline = set(state.get("baseline", []))
    queue = {e["eventId"]: e for e in state.get("queue", [])}
    idx = {(str(r.get("leagueId")), str(r.get("matchId"))): r
           for r in fixtures if r.get("source") == "WSE" and r.get("federation") == "WS"
           and r.get("scheduleConfirmed") is True}
    for snap in captures:
        if snap.get("source") != "WSE" or snap.get("federation") != "WS":
            continue
        league, match = str(snap.get("leagueId")), str(snap.get("matchId"))
        if league not in LEAGUES or not match.isdigit():
            continue
        f = idx.get((league, match))
        start = date((f or {}).get("startAt"))
        observed = date(snap.get("capturedAt"))
        if not f or not start or not observed or not (start - timedelta(hours=1) <= observed <= now):
            continue
        if observed < now - timedelta(hours=6):
            continue
        final = date(snap.get("finalDetectedAt") or f.get("finalDetectedAt"))
        end = final + timedelta(hours=1) if final and final >= start else start + timedelta(hours=3)
        if observed >= end or now >= end:
            continue
        match_key = league + ":" + match
        first = match_key not in baseline
        baseline.add(match_key)
        for event in snap.get("events", []):
            kind = event.get("event")
            source_id = event.get("eventId")
            when = date(event.get("observedAt"))
            if kind not in EVENTS or not source_id or not when or when > observed or when < now-timedelta(hours=6):
                continue
            if when < start-timedelta(hours=1) or when >= end:
                continue
            eid = agenda_start_identity(f) if kind == "start" else identity(league, match, "final" if kind == "final" else source_id)
            if eid in seen or (kind == "start" and identity(league,match,"scheduled-start") in seen):
                continue
            seen.add(eid)
            if first:
                continue
            queue[eid] = {"eventId":eid, "source":"WSE", "federation":"WS",
                          "event":kind,"observedAt":when.isoformat(),
                          "fixture":{"leagueId":league,"matchId":match,
                                     "competition":f.get("competition"),
                                     "iso":f.get("iso"),"time":f.get("time"),
                                     "home":f.get("home"),"away":f.get("away"),"homeLogo":f.get("homeLogo"),"awayLogo":f.get("awayLogo"),"round":f.get("round"),"homeScore":f.get("homeScore"),"awayScore":f.get("awayScore"),"status":f.get("status"),"previousIso":f.get("previousIso"),"previousTime":f.get("previousTime")},
                          "period":event.get("period"),"matchClock":event.get("matchClock"),
                          "team":event.get("team"),"player":event.get("player"),
                          "score":event.get("score"),"cardType":event.get("cardType"),
                          "teamFouls":event.get("teamFouls"),"outcome":event.get("outcome"),"description":event.get("description")}
    def order(e):
        period = {"P1":1,"P2":2,"P3":3,"P4":4,"ET1":3,"ET2":4}.get(e.get("period"),0)
        kind = e["event"]
        if kind == "start": period = -1
        if kind == "halfTime": period = 1.5
        if kind == "final": period = 99
        try:
            mins, secs = map(int,(e.get("matchClock") or "0:0").split(":"))
            clock = -(mins*60+secs)
        except (ValueError, TypeError):
            clock = 0
        return period,clock,e["observedAt"],e["eventId"]
    fresh = [e for e in queue.values() if date(e.get("observedAt")) and now-timedelta(hours=6)<=date(e["observedAt"])<=now]
    groups = defaultdict(list)
    for e in fresh:
        f=e["fixture"]
        groups[(f["leagueId"],f["matchId"])].append(e)
    # Select at most two per match. Merge the match queues by their heads:
    # capture timestamps must never reverse two events in the same match.
    streams = {key: sorted(group,key=order)[:2] for key,group in groups.items()}
    batch = []
    while streams:
        key = min(streams,key=lambda k:(date(streams[k][0]["observedAt"]),k))
        batch.append(streams[key].pop(0))
        if not streams[key]:
            del streams[key]
    state.update(seen=sorted(seen),baseline=sorted(baseline),queue=fresh)
    return state, batch

def acknowledge(state, confirmed_ids):
    """Remove only individually confirmed event IDs; retry everything else."""
    ids = set(confirmed_ids)
    return {**state, "queue":[e for e in state.get("queue",[])
                              if e["eventId"] not in ids]}

def agenda_start_identity(f):
    """Stable agenda identity independent of later official match ID discovery."""
    import unicodedata
    def norm(v):
        return " ".join(unicodedata.normalize("NFKC", str(v or "")).casefold().split())
    return identity(str(f.get("leagueId")), "|".join(norm(f.get(k)) for k in ("iso","time","home","away")), "agenda-start")

def scheduled_starts(fixtures, state, now=None):
    """Generate an agenda start only for an explicitly verified offset-aware time.
    No replay after a missed polling window; no real delivery here.
    """
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        raise ValueError("Timezone-aware clock required")
    seen = set(state.get("seen", []))
    queue = list(state.get("queue", []))
    for f in fixtures:
        league, match = str(f.get("leagueId")), str(f.get("matchId"))
        start = date(f.get("startAt"))
        status = str(f.get("status","")).upper()
        if (f.get("source") != "WSE" or f.get("federation") != "WS"
            or f.get("scheduleConfirmed") is not True or league not in LEAGUES
            or not start or not f.get("home") or not f.get("away") or not f.get("iso") or not f.get("time")
            or status in {"FINAL","CANCELADO","CANCELLED","APLAZADO","POSTPONED","SUSPENDIDO","ANULADO"}
            or not start <= now < start + timedelta(minutes=5)):
            continue
        eid = agenda_start_identity(f)
        legacy = identity(league,match,"scheduled-start") if match.isdigit() else None
        if eid in seen or legacy in seen:
            continue
        seen.add(eid)
        if legacy:
            seen.add(legacy)
        queue.append({"eventId":eid,"source":"WSE","federation":"WS","event":"start",
                      "observedAt":start.isoformat(),"scheduled":True,
                      "fixture":{**{k:f.get(k) for k in ("competition","iso","time","home","away")},
                                 "leagueId":league,"matchId":match}})
    return {**state,"seen":sorted(seen),"queue":queue}


def favorite_matches(event, teams, league_ids):
    """Only explicit WS team preferences. No implicit club-wide subscription."""
    import unicodedata
    def norm(v):
        return " ".join("".join(c for c in unicodedata.normalize("NFD",str(v or "").upper()) if not unicodedata.combining(c)).split())
    f=event["fixture"]
    sides={norm(f.get("home")),norm(f.get("away"))}
    for key in teams:
        parts=key.split("|")
        if len(parts)<3:
            continue
        if str(league_ids.get(key,"")) != "WS:"+f["leagueId"]:
            continue
        if norm(parts[1]) in sides:
            return True
    return False
