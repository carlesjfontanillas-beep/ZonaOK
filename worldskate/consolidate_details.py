"""Persist validated match summary and complete goal chronology, not printable acta."""
import json
from capture import OUT
from initial_queue import read, write
from consolidate_finals import verified_final
from ws_incidents import parse, validate_goals
from lectors import incident_norm

def upsert(name,row):
    doc=read(name)
    key=lambda r:(str(r["leagueId"]),str(r["matchId"]))
    old={key(r):r for r in doc["rows"]}
    if old.get(key(row),{}).get("capturedAt","") > row["capturedAt"]:
        return
    old[key(row)]=row
    doc["rows"]=list(old.values())
    doc["capturedAt"]=max(r["capturedAt"] for r in doc["rows"])
    write(name,doc)

def store(packet):
    fixture=verified_final(packet,read("agenda")["rows"])
    data=packet["data"]
    base={"leagueId":fixture["leagueId"],"matchId":fixture["matchId"],"source":"WSE","federation":"WS","capturedAt":packet["capturedAt"],"url":packet["url"]}
    events=parse(data["fullText"],fixture,packet["capturedAt"])
    events_ok = bool(events) and validate_goals(events,fixture)
    if events_ok:
        upsert("incidencies",{**base,"events":events,"goalsVerified":True})
        print("WS_EVENTS_SAVED",fixture["matchId"],len(events))
    else:
        print("WS_EVENTS_PENDING",fixture["matchId"],len(events))
    roster=data.get("roster",{}).get("rows",[])
    teams={"home":fixture["home"],"away":fixture["away"]}
    good=all(r.get("side") in teams and incident_norm(r.get("teamName"))==incident_norm(teams[r["side"]]) and str(r.get("playerId","")).isdigit() and r.get("name") for r in roster)
    unique={(r.get("side"),r.get("playerId")) for r in roster}
    roster_ok = good and len(unique)==len(roster) and all(sum(r["side"]==side for r in roster)>=5 for side in teams)
    if roster_ok:
        rows=[{k:v for k,v in r.items() if k!="nameKeys"} for r in roster]
        upsert("actes-parcials",{**base,"status":"partial","kind":"official-match-summary","home":fixture["home"],"away":fixture["away"],"homeScore":fixture["homeScore"],"awayScore":fixture["awayScore"],"players":rows})
        print("WS_SUMMARY_SAVED",fixture["matchId"],len(rows))
    else:
        print("WS_SUMMARY_PENDING",fixture["matchId"],len(roster),data.get("roster",{}).get("sideEvidence"))

    if not events_ok or not roster_ok:
        raise ValueError("Incomplete match detail: chronology="+str(events_ok)+", roster="+str(roster_ok))
    return len(events)+len(roster)

if __name__=="__main__":
    for p in sorted(OUT.rglob("*-match-detail-*.json")):
        store(json.loads(p.read_text(encoding="utf-8")))
