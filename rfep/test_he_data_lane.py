"""Offline post-match lane and shared access tests."""
from datetime import datetime,timedelta
from auto_he_plan import *
from auto_he import sync_access
now=datetime(2026,12,6,17,0,tzinfo=MADRID)
def result(mid,minutes,league="3568"):
    return {"leagueId":league,"matchId":mid,"iso":"2026-12-06","time":"15:30","status":"FINAL",
            "homeScore":3,"awayScore":2,"finalDetectedAt":(now-timedelta(minutes=minutes)).isoformat()}
recent=result("12345",3)
old=result("12346",30)
paused=result("12347",3,"3571")
d={n:{"rows":[]} for n in ("agenda","directe","actes","incidencies","clubs","plantilles","resultats")}
d["resultats"]["rows"]=[recent,old,paused]
s=new_state({})
plan_postmatch(d,s,now)
assert "acta:3568:12345" in s["pending"]
assert "acta:3568:12346" not in s["pending"]
assert "acta:3571:12347" not in s["pending"]
assert "standings:3568" in s["pending"]
assert all(v["kind"] in POSTMATCH_KINDS for v in s["pending"].values())
plan_postmatch(d,s,now+timedelta(minutes=30))
assert "acta:3568:12345" in s["pending"]
hold={"accessHold":True,"holdAt":now.isoformat(),"holdReason":"http-denied"}
assert sync_access(new_state({}),hold)["accessHold"]
restored={"accessHold":False,"accessRestoredAt":(now+timedelta(minutes=1)).isoformat()}
assert not sync_access(dict(hold),restored)["accessHold"]
assert not sync_access(dict(restored),hold)["accessHold"]
print("HE post-match lane tests passed")
