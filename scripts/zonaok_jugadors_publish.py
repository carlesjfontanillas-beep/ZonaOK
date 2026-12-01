#!/usr/bin/env python3
"""Replay player captures without replacing concurrent final-acta updates."""
import copy
import sys
from pathlib import Path
from zonaok_actes_live_publish import (
    MASTER, STATE, MISSING, Conflict, merge, merge_acta_snapshot, read, write,
)

SECTIONS=("players","memberships","matchAppearances")

def appearance_groups(master):
    groups={}
    for key,row in master.get("matchAppearances",{}).items():
        group=row["leagueId"]+"|"+row["matchId"]
        groups.setdefault(group,{})[key]=row
    return groups

def reconcile(base,captured,current,old_state,new_state,live_state):
    # Apply independent master changes, never delete live records.
    ignored={"matchAppearances","updatedAt","coverageVerified"}
    master=merge(*({k:v for k,v in x.items() if k not in ignored}
                   for x in (base,captured,current)),master=True)
    master["matchAppearances"]=dict(current.get("matchAppearances",{}))
    if "updatedAt" in current or "updatedAt" in captured:
        master["updatedAt"]=max(str(current.get("updatedAt","")),str(captured.get("updatedAt","")))
    if "coverageVerified" in current or "coverageVerified" in captured:
        master["coverageVerified"]=bool(current.get("coverageVerified") and captured.get("coverageVerified"))
    state=merge(*({k:v for k,v in x.items() if k!="matches"}
                  for x in (old_state,new_state,live_state)))
    state["matches"]=dict(live_state.get("matches",{}))
    bg,ag,cg=map(appearance_groups,(base,captured,current))
    bs,as_,cs=(x.get("matches",{}) for x in (old_state,new_state,live_state))
    deferred=[]
    changed=0
    for group in sorted(set(bg)|set(ag)|set(bs)|set(as_)):
        b,a,c=(x.get(group,{}) for x in (bg,ag,cg))
        old,new,latest=(x.get(group,MISSING) for x in (bs,as_,cs))
        if a==b and new==old:continue
        # Treat the appearance collection and maintenance state as one unit.
        # A concurrent edit of the same match wins; a different match may merge.
        try:
            if c!=b and c!=a:
                if a!=b:raise Conflict("same match changed concurrently")
                if new!=old:raise Conflict("concurrent appearance change")
            if new is MISSING and old is not MISSING:raise Conflict("state deletion")
            next_state=merge_acta_snapshot(old,new,latest)
            if latest!=old and a!=b and c==b and next_state!=latest:
                raise Conflict("concurrent state change")
            next_rows=merge(b,a,c,master=True)
        except Conflict:
            deferred.append(group)
            continue
        master["matchAppearances"].update(next_rows)
        if next_state is not MISSING:state["matches"][group]=next_state
        changed+=1
    # A new player from a deferred match must not become an orphan.
    references={v["playerId"] for section in ("memberships","matchAppearances")
                for v in master.get(section,{}).values()}
    master["players"]={k:v for k,v in master["players"].items()
                       if k in references or k in current["players"]}
    for section in SECTIONS:
        if not current.get(section,{}).keys()<=master.get(section,{}).keys():
            raise Conflict("live records would be lost")
    return master,state,changed,deferred

def self_test():
    def app(match,pid,goals):
        return {"leagueId":"1","matchId":match,"playerId":pid,"stats":{"goals":goals}}
    def snap(status):
        return {"status":status,"fingerprint":"official","checkedAt":"2026-12-01T10:00:00Z"}
    base={"players":{"1":{},"2":{}},"memberships":{"m1":{"playerId":"1"},"m2":{"playerId":"2"}},"matchAppearances":{"a":app("10","1",1)}}
    captured=copy.deepcopy(base);current=copy.deepcopy(base)
    captured["matchAppearances"]["a"]=app("10","1",2)
    captured["matchAppearances"]["b"]=app("20","2",3)
    current["matchAppearances"]["a"]=app("10","1",4)
    master,state,n,deferred=reconcile(base,captured,current,{"matches":{"1|10":snap("pending")}},{"matches":{"1|10":snap("verified"),"1|20":snap("verified")}},{"matches":{"1|10":snap("verified")}})
    assert master["matchAppearances"]["a"]["stats"]["goals"]==4
    assert master["matchAppearances"]["b"]["stats"]["goals"]==3
    assert state["matches"]["1|10"]==snap("verified") and state["matches"]["1|20"]==snap("verified")
    assert deferred==["1|10"] and n==1
    # Replay unrelated data over a newer main; no duplicate records.
    master2,state2,_,_=reconcile(base,captured,master,{"matches":{"1|10":snap("pending")}},{"matches":{"1|10":snap("verified"),"1|20":snap("verified")}},state)
    assert master2==master and state2==state
    print("Proves de fusió Jugadors: OK")

def main(base,captured,current):
    from zonaok_jugadors_auto import verify_master
    masters=[read(x,MASTER) for x in (base,captured,current)]
    states=[read(x,STATE) for x in (base,captured,current)]
    master,state,changed,deferred=reconcile(*masters,*states)
    verify_master(master)
    write(current,MASTER,master);write(current,STATE,state)
    print("Fusió Jugadors: partits aplicats",changed,"; conflictes conservats a la versió actual",len(deferred))
    if deferred:print("Partits per revisar en una nova captura:",",".join(deferred))

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:self_test()
    else:
        try:main(*(Path(p) for p in sys.argv[1:]))
        except Conflict as exc:sys.exit("Publicació conservadora Jugadors: "+str(exc))
