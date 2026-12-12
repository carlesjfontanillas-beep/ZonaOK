"""Build the existing ZonaOK transport envelopes for WS, offline only.

These packets are contract candidates: the production outbox/Worker has not
yet been authorized or verified for WSE. Never send these from this module.
"""
import re
from collections import Counter
from push_prepare import date, LEAGUES, agenda_start_identity

SEASON = "2026/2027"
LIFECYCLE = {"start":"start", "final":"finish", "scheduleChange":"scheduleChange"}
INCIDENTS = {"goal","card","teamFoul","penaltyShot","directFoul","halfTime"}
HEX = re.compile(r"[0-9a-f]{64}")
CLOCK = re.compile(r"\d{1,2}:[0-5]\d")

def adapt(candidate):
    if candidate.get("source") != "WSE" or candidate.get("federation") != "WS":
        raise ValueError("Not a WSE candidate")
    f = candidate.get("fixture") or {}
    league, match = str(f.get("leagueId","")), str(f.get("matchId",""))
    if league not in LEAGUES or (not match.isdigit() and not (candidate.get("event") == "start" and candidate.get("scheduled") is True and match in ("", "None"))):
        raise ValueError("Invalid WS fixture identity")
    if not all(isinstance(f.get(k),str) and f[k].strip() for k in ("iso","time","competition","home","away")):
        raise ValueError("Incomplete WS fixture")
    eid = str(candidate.get("eventId",""))
    if not eid.startswith("WS:") or not HEX.fullmatch(eid[3:]):
        raise ValueError("Invalid WS candidate ID")
    if date(candidate.get("observedAt")) is None:
        raise ValueError("Unverified observation timestamp")
    fixture = {k:v for k,v in f.items() if v is not None}
    fixture["category"] = fixture["competition"]
    fixture["group"] = fixture.get("round") or ""
    fixture["leagueId"], fixture["matchId"] = league,match if match.isdigit() else ""
    # Raw IDs match the federation-specific detector convention. A separate
    # source marker prevents accidental HC/HE routing. Hash includes WS.
    fixture["federation"] = "WS"
    kind = candidate.get("event")
    row = {"eventId":eid[3:],"source":"WSE","event":LIFECYCLE.get(kind,kind),
           "observedAt":candidate["observedAt"],"fixture":fixture}
    if kind in LIFECYCLE:
        if kind == "final":
            if fixture.get("status") != "FINAL" or not all(type(fixture.get(k)) is int and fixture[k]>=0 for k in ("homeScore","awayScore")):
                raise ValueError("Final score not verified")
        if kind == "scheduleChange" and not all(fixture.get(k) for k in ("previousIso","previousTime")):
            raise ValueError("Previous schedule missing")
        if kind == "start" and candidate.get("scheduled") is True:
            row["startSource"]="Agenda"
        return "ws-events",row
    if kind not in INCIDENTS:
        raise ValueError("Unsupported WSE event")
    if kind != "halfTime":
        if candidate.get("period") not in {"P1","P2","P3","P4"} or not CLOCK.fullmatch(str(candidate.get("matchClock",""))):
            raise ValueError("Invalid WS match clock")
        if candidate.get("team") not in {f["home"],f["away"]}:
            raise ValueError("Incidence team not in fixture")
    if kind == "card" and candidate.get("cardType") not in {"yellow","blue","red"}:
        raise ValueError("Invalid card type")
    inc = {k:v for k,v in candidate.items() if k in {"period","matchClock","team","player","score","cardType","teamFouls","outcome","description"} and v is not None}
    inc.update(eventId=eid[3:],event=kind,observedAt=candidate["observedAt"])
    return "ws-incidents", {"source":"WSE","fixture":fixture,"observedAt":candidate["observedAt"],"incidents":[inc]}

def packets(batch):
    """Preserve the order of the already selected dry-run batch.

    Split by consecutive lane, not by event type globally: start must precede
    its incidents, and finish follows them. Reject over-limit or duplicate IDs.
    Returns explicit rejected candidates without silently discarding them.
    """
    counts=Counter()
    seen=set()
    out, rejected=[],[]
    for c in batch:
        try:
            lane,row=adapt(c)
            f=row["fixture"]
            key=(f["leagueId"],f["matchId"] or agenda_start_identity(f))
            if counts[key]>=2 or c["eventId"] in seen:
                raise ValueError("Batch cap or duplicate")
            counts[key]+=1
            seen.add(c["eventId"])
            schema, field = ("zonaok-push-event-batch-v1","events") if lane=="ws-events" else ("zonaok-push-live-incidents-v1","matches")
            if not out or out[-1]["lane"]!=lane:
                out.append({"lane":lane,"packet":{"schema":schema,"season":SEASON,field:[]}})
            out[-1]["packet"][field].append(row)
        except (ValueError,TypeError,KeyError) as e:
            rejected.append({"eventId":c.get("eventId"),"reason":str(e)})
    return {"dryRun":True,"packets":out,"rejected":rejected}
