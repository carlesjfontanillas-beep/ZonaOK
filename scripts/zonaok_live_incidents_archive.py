#!/usr/bin/env python3
"""Publica només incidències FECAPA reals; conserva les lectures anteriors."""
import argparse, json, re
from pathlib import Path
from zonaok_push_live_incidents import norm

SCHEMA="zonaok-live-incidents-v1"
PACKET="zonaok-push-live-incidents-v1"
SEASON="2026/2027"
LEAGUES={"NACIONAL CATALANA MASCULINA":"4774","NACIONAL CATALANA FEMENINA":"4775"}

def read(path):
    if not path or not Path(path).exists(): return {}
    return json.loads(Path(path).read_text(encoding="utf-8"))

def identity(f):
    league=LEAGUES.get(norm(f.get("competition")))
    mid=str(f.get("matchId") or "")
    if league and str(f.get("leagueId") or "")==league and re.fullmatch(r"\d{4,10}",mid):
        return league+"|"+mid
    return ""

def fixture_key(f):
    return tuple(norm(f.get(k)) for k in ("iso","time","competition","home","away"))

def real_matches(packet):
    if packet.get("schema")!=PACKET or packet.get("season")!=SEASON:return []
    return [m for m in packet.get("matches",[]) if isinstance(m,dict) and not m.get("test") and identity(m.get("fixture",{})) and isinstance(m.get("incidents"),list) and m.get("observedAt")]

def remaining(candidates, packet):
    done={fixture_key(m["fixture"]) for m in real_matches(packet)}
    return {**candidates,"matches":[m for m in candidates.get("matches",[]) if fixture_key(m["fixture"]) not in done]}

def merge(old, packets):
    matches=dict(old.get("matches",{})) if old.get("schema")==SCHEMA and old.get("season")==SEASON else {}
    for packet in packets:
        for m in real_matches(packet):
            f=m["fixture"];key=identity(f);at=m["observedAt"]
            previous=matches.get(key,{})
            if previous.get("observedAt","")>at:continue
            if previous and fixture_key(previous.get("fixture",{}))!=fixture_key(f):continue
            events=[]
            for e in m["incidents"]:
                if not isinstance(e,dict) or e.get("event") not in {"goal","card","directFoul","foul","penalty","timeout","disallowedGoal","other"} or not e.get("eventId"):continue
                events.append({k:e[k] for k in ("eventId","event","period","matchClock","team","player","score","ordinal","observedAt","cardType","description","details") if k in e})
            # Una lectura buida no esborra incidències ja verificades. Una lectura
            # completa posterior no duplica les anteriors ni perpetua correccions.
            fouls=m.get("teamFouls")
            valid_fouls=isinstance(fouls,dict) and all(type(fouls.get(side)) is int and fouls[side]>=0 for side in ("home","away"))
            final_at=previous.get("finalDetectedAt") or (m.get("finalDetectedAt") or at if m.get("matchStatus")=="FINAL" else None)
            lifecycle={field:True for field in ("halfTimeConfirmed","secondPartStarted") if m.get(field) is True or previous.get(field) is True}
            if not events and previous.get("incidents"):
                matches[key]={**previous,**lifecycle}
                if valid_fouls:
                    matches[key].update(teamFouls={"home":fouls["home"],"away":fouls["away"]},teamFoulsObservedAt=at)
                if final_at:
                    matches[key].update(matchStatus="FINAL",finalDetectedAt=final_at)
                continue
            prior_by_id={e["eventId"]:e for e in previous.get("incidents",[]) if e.get("eventId")}
            dedup={e["eventId"]:e for e in events}
            for eid,e in dedup.items():
                prior=prior_by_id.get(eid,{})
                if prior.get("observedAt"):e["observedAt"]=prior["observedAt"]
            matches[key]={"fixture":{k:f.get(k,"") for k in ("leagueId","matchId","iso","time","competition","home","away","actaUrl")},"observedAt":at,"incidents":list(dedup.values()),**lifecycle}
            if final_at:
                matches[key].update(matchStatus="FINAL",finalDetectedAt=final_at)
            elif m.get("matchStatus")=="LIVE":
                matches[key]["matchStatus"]="LIVE"
            if valid_fouls:
                matches[key].update(teamFouls={"home":fouls["home"],"away":fouls["away"]},teamFoulsObservedAt=at)
            elif "teamFouls" in previous:
                matches[key].update(teamFouls=previous["teamFouls"],teamFoulsObservedAt=previous.get("teamFoulsObservedAt",previous.get("observedAt")))
    return {"schema":SCHEMA,"season":SEASON,"matches":matches}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("mode",choices=("remaining","merge"));p.add_argument("--input",required=True);p.add_argument("--packet",action="append",default=[]);p.add_argument("--output",required=True)
    a=p.parse_args()
    packets=[read(x) for x in a.packet]
    data=remaining(read(a.input),packets[0] if packets else {}) if a.mode=="remaining" else merge(read(a.input),packets)
    Path(a.output).write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
if __name__=="__main__":main()
