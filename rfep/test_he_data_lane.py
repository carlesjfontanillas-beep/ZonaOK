"""Offline post-match lane and shared access tests."""
from datetime import datetime,timedelta
import os
from unittest.mock import patch
from auto_he_plan import *
from auto_he import sync_access, record_denial, selected_task
from datetime import timezone
now=datetime(2026,12,6,17,0,tzinfo=MADRID)
def result(mid,minutes,league="3568"):
    return {"leagueId":league,"matchId":mid,"iso":"2026-12-06","time":"15:30","status":"FINAL",
            "homeScore":3,"awayScore":2,"finalDetectedAt":(now-timedelta(minutes=minutes)).isoformat()}
# CI runs this file both as a scheduled child (45-minute tolerance for
# delayed Actions) and on manual recovery (10-minute window). Test both
# modes independently, including the exact boundary, without changing
# the production planner or inheriting the caller's environment.
recent=result("12345",3)
old=result("12346",30)
expired=result("12349",46)
paused=result("12347",3,"3592")
d={n:{"rows":[]} for n in ("agenda","directe","actes","incidencies","clubs","plantilles","resultats")}
d["resultats"]["rows"]=[recent,old,expired,paused,result("12348",3,"3571")]
for scheduled, limit in (("0",10),("1",45)):
    with patch.dict(os.environ, {"ZONAOK_HE_SCHEDULED_POSTMATCH":scheduled}):
        assert recent_postmatch(result("12400",limit),now)
        assert not recent_postmatch(result("12401",limit+1),now)
        assert not recent_postmatch(result("12402",-1),now)
        s=new_state({})
        plan_postmatch(d,s,now)
        assert "acta:3568:12345" in s["pending"]
        assert ("acta:3568:12346" in s["pending"]) == (scheduled=="1")
        assert "acta:3568:12349" not in s["pending"]
        assert "acta:3592:12347" not in s["pending"]
        assert "acta:3571:12348" not in s["pending"]
        assert "standings:3568" in s["pending"]
        assert all(v["kind"] in POSTMATCH_KINDS for v in s["pending"].values())
        plan_postmatch(d,s,now+timedelta(minutes=60))
        assert "acta:3568:12345" in s["pending"]
hold={"accessHold":True,"holdAt":now.isoformat(),"holdReason":"http-denied"}
assert not sync_access(new_state({}),hold)["accessHold"]
restored={"accessHold":False,"accessRestoredAt":(now+timedelta(minutes=1)).isoformat()}
assert not sync_access(dict(hold),restored)["accessHold"]
assert not sync_access(dict(restored),hold)["accessHold"]
# A denial stops new requests temporarily without discarding queued work.
clock=datetime.now(timezone.utc)
denied=new_state({})
task={'kind':'acta','id':'3568:12345','attempts':1,'queuedAt':clock.isoformat()}
denied['pending']['acta:3568:12345']=task
record_denial(denied,task,[{'status':403}],clock)
assert task['attempts']==0
assert denied['requestFailures']==[{'status':403}]
assert datetime.fromisoformat(denied['requestRetryAfter'])==clock+timedelta(minutes=30)
peer=sync_access(new_state({}),denied)
assert peer['requestRetryAfter']==denied['requestRetryAfter']
assert selected_task(denied,d,clock) is None
expired=sync_access({'requestRetryAfter':(clock-timedelta(minutes=1)).isoformat()},{})
assert 'requestRetryAfter' not in expired
assert denied['pending']['acta:3568:12345'] is task
print("HE post-match lane and bounded denial cooldown tests passed")

# A fresh timestamp/fingerprint alone must not certify a stale official table.
fixture={"leagueId":"3568","matchId":"77777","iso":"2026-12-06","time":"15:30","status":"FINAL","home":"TEAM A","away":"TEAM B","homeScore":1,"awayScore":0,"finalDetectedAt":(now-timedelta(minutes=20)).isoformat()}
stale={"leagueId":"3568","standings":[{"team":"TEAM A","played":"0","gf":"0","ga":"0"},{"team":"TEAM B","played":"0","gf":"0","ga":"0"}]}
recovery={n:{"rows":[]} for n in ("agenda","directe","actes","incidencies","resultats")}
recovery["resultats"]["rows"]=[fixture]
recovery["classificacions"]={"competitions":{"test":stale}}
s=new_state({})
s["standingsFingerprints"]["3568"]=fingerprint([fixture])
assert stale_standings_leagues(recovery,now)=={"3568"}
plan_postmatch(recovery,s,now)
assert "standings:3568" in s["pending"]
assert next_task(s)[0]=="standings:3568"
stale["standings"]=[{"team":"TEAM A","played":"1","gf":"1","ga":"0"},{"team":"TEAM B","played":"1","gf":"0","ga":"1"}]
assert not stale_standings_leagues(recovery,now)

# Reuse of completed official acta and shared fingerprint, but retain stale
# standings, incomplete statistics and explicit refresh jobs.
fixture.update(home="TEAM A",away="TEAM B")
recovery['actes']['rows']=[{'leagueId':'3568','matchId':'77777','officialValidated':True,'official':{'validated':True,'teams':{'home':{'score':1},'away':{'score':0}}}}]
recovery['incidencies']['rows']=[{'leagueId':'3568','matchId':'77777','validated':True}]
recovery['estadistiques']={'rows':[{'leagueId':'3568','playerId':'10'}]}
fp=fingerprint([fixture])
peer=new_state({});peer['statsFingerprints']['3568']=fp;peer['standingsFingerprints']['3568']=fp
s=new_state({})
def queue():
    for kind,ident in [('acta','3568:77777'),('stats','3568'),('standings','3568')]:
        s['pending'][kind+':'+ident]={'kind':kind,'id':ident,'attempts':0}
queue()
assert len(reuse_postmatch(recovery,s,peer))==3 and not s['pending']
queue()
s['pending']['stats:3568']['forceRefresh']=True
stale['standings'][0]['played']='0'
assert reuse_postmatch(recovery,s,peer)==['acta:3568:77777']
assert set(s['pending'])=={'stats:3568','standings:3568'}
s['pending']['stats:3568'].pop('forceRefresh')
peer['failed']=[{'task':'stats:3568','error':'partial'}]
assert reuse_postmatch(recovery,s,peer)==[]
print('HE: actes, classificacions i estadistiques validades reutilitzades; dades parcials preservades.')

# An old final with a newly corrected score is eligible, unlike video-only metadata.
corrected=result('12399',90)
corrected['scoreUpdatedAt']=(now-timedelta(minutes=2)).isoformat()
assert recent_postmatch(corrected,now)
