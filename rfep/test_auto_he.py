"""Offline scheduler and merge tests. Never contacts RFEP."""
import copy
from datetime import datetime
from auto_he_plan import *
from auto_he import merge_live,merge_calendar
now=datetime(2026,12,5,16,30,tzinfo=MADRID)
f={'leagueId':'3568','competition':'OK LIGA MASCULINA','home':'TEAM A','away':'TEAM B','iso':'2026-12-05','time':'17:00','matchId':'','homeScore':None,'awayScore':None,'status':'','scheduleConfirmed':True}
def packet(rows):return {'source':'RFEP','rows':rows}
d={n:packet([]) for n in ('agenda','resultats','directe','actes','incidencies','clubs','plantilles','jugadors-parcial','estadistiques')}
d['agenda']=packet([f]+[{**f,'leagueId':lid,'competition':'League '+lid,'iso':'2026-12-20'} for lid in LEAGUES if lid!='3568'])
d['clubs']=packet([{'leagueId':'3568','team':'TEAM A','teamId':'1','shortTeam':'AA'},{'leagueId':'3568','team':'TEAM B','teamId':'2','shortTeam':'BB'}])
assert not active_window(f,now)
assert not active_window(f,now+timedelta(minutes=14))
assert active_window(f,now+timedelta(minutes=15))
assert active_window(f,now+timedelta(minutes=209))
assert not active_window(f,now+timedelta(minutes=210))
assert not active_window({**f,'scheduleConfirmed':False},now)
s=new_state({'deniedResponses':[{'status':403}]})
plan('directe',d,s,now+timedelta(minutes=15))
assert len(s['pending'])==1 and next_task(s) is None
s['accessHold']=False
assert next_task(s)[0]=='live:all'
plan('agenda',d,s,now+timedelta(minutes=15))
assert len(s['pending'])==1+len(ACTIVE_LEAGUES) and next_task(s)[0]=='live:all'
plan('agenda',d,s,now+timedelta(minutes=15))
assert len(s['pending'])==1+len(ACTIVE_LEAGUES)
# Recover a late official ID only for a unique exact live fixture.
from auto_he import apply_verified_live_id
late_id=copy.deepcopy(d)
merge_live(late_id,{'rows':[{**f,'homeScore':1,'awayScore':0,'status':'EN JOC'}],'errors':[]})
snap={'homeScore':2,'awayScore':1,'matchStatus':'EN JOC'}
unchanged=copy.deepcopy(late_id)
assert not apply_verified_live_id(late_id,f,'',snap)
assert not apply_verified_live_id(late_id,{**f,'time':'18:00'},'12345',snap)
assert late_id==unchanged
assert apply_verified_live_id(late_id,f,'12345',snap)
assert late_id['agenda']['rows'][0]['matchId']=='12345'
assert late_id['directe']['rows'][0]['homeScore']==2
assert late_id['directe']['rows'][0]['matchId']=='12345'
verified=copy.deepcopy(late_id)
assert not apply_verified_live_id(late_id,f,'99999',snap)
assert late_id==verified
merge_live(late_id,{'rows':[{**f,'homeScore':2,'awayScore':1,'status':'EN JOC'}],'errors':[]})
assert late_id['directe']['rows'][0]['matchId']=='12345'
late_state=new_state({})
plan('flash',late_id,late_state,now+timedelta(minutes=45))
assert 'live-acta:3568:12345' in late_state['pending']
assert apply_verified_live_id(late_id,f,'12345',{'homeScore':3,'awayScore':1,'matchStatus':'FINAL'})
assert late_id['resultats']['rows'][0]['matchId']=='12345'
assert not apply_verified_live_id(late_id,f,'12345',snap)

# An explicit official final without an ID is retained separately, not
# inserted into the numeric-ID archive used for acts and player rankings.
noid=copy.deepcopy(d)
merge_live(noid,{'rows':[{**f,'homeScore':4,'awayScore':2,'status':'FINAL'}],'errors':[]})
assert not noid['resultats']['rows']
assert len(noid['resultats']['finalsSenseId'])==1
assert noid['resultats']['finalsSenseId'][0]['matchId']==''
assert noid['resultats']['finalsSenseId'][0]['homeScore']==4
merge_live(noid,{'rows':[{**f,'homeScore':1,'awayScore':0,'status':'EN JOC'}],'errors':[]})
assert noid['resultats']['finalsSenseId'][0]['homeScore']==4
merge_live(noid,{'rows':[{**f,'matchId':'12345','homeScore':4,'awayScore':2,'status':'FINAL'}],'errors':[]})
assert len(noid['resultats']['rows'])==1 and not noid['resultats']['finalsSenseId']
r={**f,'home':'AA','away':'BB','matchId':'12345','homeScore':0,'awayScore':0,'status':'PREVIA'}
merge_live(d,{'rows':[r],'errors':[]})
assert not d['resultats']['rows'] and d['directe']['rows'][0]['homeScore'] is None
merge_live(d,{'rows':[{**r,'status':'EN JOC','homeScore':2,'awayScore':1}],'errors':[]})
assert not d['resultats']['rows'] and d['directe']['rows'][0]['homeScore']==2
merge_live(d,{'rows':[{**r,'status':'EN JOC','homeScore':None,'awayScore':None}],'errors':[]})
assert d['directe']['rows'][0]['homeScore']==2 and d['directe']['rows'][0]['awayScore']==1
merge_live(d,{'rows':[{**r,'status':'FINAL','homeScore':4,'awayScore':2}],'errors':[]})
assert len(d['resultats']['rows'])==1 and d['resultats']['rows'][0]['matchId']=='12345'
assert d['agenda']['rows'][0]['matchId']==''
s=new_state({})
plan('flash',d,s,now)
assert next_task(s)[0]=='acta:3568:12345'
s['pending']['acta:3568:12345']['attempts']=MAX_ATTEMPTS
assert next_task(s) is None
s['accessHold']=True
plan('cycle',d,s,now)
assert next_task(s) is None
before=copy.deepcopy(d)
try:merge_calendar(d,'3568',{'rows':[],'discarded':[]},now)
except ValueError:pass
else:raise AssertionError('Incomplete calendar accepted')
assert d==before
merge_calendar(d,'3568',{'rows':[{**f,'matchId':'12345','homeScore':4,'awayScore':2,'status':'FINAL','iso':'2026-12-05','time':'17:00'}]},now)
assert len(d['resultats']['rows'])==1 and d['agenda']['rows'][-1]['matchId']=='12345'
s=new_state({});s['failed']=[{'task':'stats:3592','error':'partial','at':(now-timedelta(hours=7)).isoformat()},{'task':'acta:3568:12345','error':'pending','at':(now-timedelta(hours=1)).isoformat()}]
s['statsFingerprints']={l:fingerprint([r for r in d['resultats']['rows'] if r['leagueId']==l]) for l in LEAGUES}
s['statsMissingColumns']={'3575':['RJ']}
plan('jugadors',d,s,now)
assert 'stats:3592' not in s['pending'] and 'stats:3575' in s['pending'] and 'acta:3568:12345' not in s['pending']
s=new_state({});s['failed']=[{'task':'stats:3593','error':'old schema','at':now.isoformat()}]
plan('retry-stats',d,s,now);assert not s['pending']
tick_now=datetime(2026,12,5,16,30,tzinfo=MADRID)
s=new_state({});plan('tick',d,s,tick_now)
assert s['completedSlots']=={'jugadors':'2026-12-05','actes':'2026-12-05','classificacions':'2026-12-05','agenda':'2026-12-05'}
assert 'stats:3592' not in s['pending'] and 'calendar:3568' in s['pending']
s['pending'].clear();s['livePollAt']=tick_now.isoformat();plan('tick',d,s,tick_now+timedelta(minutes=1));assert not s['pending']
s=new_state({'deniedResponses':[{'status':403}]});plan('tick',d,s,tick_now);assert not s['pending'] and not s['completedSlots']
print('HE: finestres, prioritats, denegació, deduplicació, marcadors, calendari, recuperació i planificador de reserva validats offline.')

# HTTP errors observed by the browser: only clearly static 403s are ancillary.
from access_policy import classify_failure
base="https://www.server2.sidgad.es"
assert classify_failure(base+"/rfep/images/logos_clubes/101.png",403,"image")[0]=="ancillary"
assert classify_failure(base+"/assets/font.woff2",403,"font")[0]=="ancillary"
for kind in ("document","xhr","fetch","script","stylesheet","unknown"):
    assert classify_failure(base+"/calendar.php",403,kind)[0]=="blocking"
    assert classify_failure(base+"/image.png",403,kind)[0]=="blocking"
for status in (401,429,503):
    assert classify_failure(base+"/logo.png",status,"image")[0]=="blocking"
assert classify_failure(base+"/api/calendar",403,"image")[0]=="blocking"
assert classify_failure("https://www.hockeypatines.fep.es/?partido=34659",403,"document")[0]=="blocking"
assert classify_failure("https://example.com/image.png",403,"image") is None
print("RFEP: classificació conservadora de recursos i denegacions validada.")

# Stale LIVE survives the 180-minute window and requests official calendar recovery.
from auto_he import union_events
stale=copy.deepcopy(d)
stale['resultats']=packet([])
stale['agenda']=packet([{**f,'matchId':'12345'}])
stale['directe']=packet([{**f,'matchId':'12345','status':'LIVE','homeScore':2,'awayScore':1}])
late=now+timedelta(hours=8)
s=new_state({});plan('directe',stale,s,late)
assert s['pending']['calendar:3568']['recoverLive'] is True
merge_calendar(stale,'3568',{'rows':[{**f,'matchId':'12345','status':'FINAL','homeScore':4,'awayScore':2}]},late)
assert stale['directe']['rows'][0]['status']=='FINAL' and not unresolved_live(stale)
assert stale['resultats']['rows'][0]['homeScore']==4
e={'eventId':'goal-1','event':'goal','observedAt':'first'}
assert len(union_events([e],[{**e,'observedAt':'second'}], [{'eventId':'goal-2','event':'goal'}]))==2
print('HE: recuperació LIVE fora de franja i acumulació d’incidències verificades.')

# Historical competitions are retained but never scheduled or merged from live.
paused=copy.deepcopy(d)
pr={**f,'leagueId':'3592','matchId':'98765','status':'LIVE','homeScore':1,'awayScore':0}
paused['agenda']=packet([pr]);paused['directe']=packet([pr]);paused['resultats']=packet([])
s=new_state({});s['pending']['stats:3592']={'kind':'stats','id':'3592','attempts':0,'queuedAt':now.isoformat()}
plan('directe',paused,s,now);assert not s['pending']
plan('cycle',paused,s,now);assert all(task_enabled(x['kind'],x['id']) for x in s['pending'].values())
before=copy.deepcopy(paused);merge_live(paused,{'rows':[{**pr,'status':'FINAL','homeScore':3}],'errors':[]});assert paused==before
print('HE: Quatre lligues visibles; altres competicions congelades, historial conservat.')

# Adaptive budgets and capture limits are conservative and bounded.
s=new_state({})
assert block_limits(stale,s,late)==(12,240)
assert block_limits(stale,s,late,True)==(6,120)
s['pending']['live:all']={'kind':'live','id':'all','attempts':0,'queuedAt':late.isoformat()}
assert block_limits(stale,s,late)==(8,150)
assert capture_timeout(s,'acta')==105
for _ in range(5):note_capture(s,'acta',12)
assert capture_timeout(s,'acta')==90
note_capture(s,'acta',60);assert capture_timeout(s,'acta')==105
assert capture_timeout(s,'stats')==120
s['pending']['acta:3568:12345']={'kind':'acta','id':'3568:12345','attempts':0,'queuedAt':late.isoformat()}
s['pending']['calendar:3568']={'kind':'calendar','id':'3568','attempts':0,'queuedAt':late.isoformat(),'recoverLive':True}
assert next_task(s)[0]=='live:all'
s['pending'].pop('live:all');assert next_task(s)[0]=='calendar:3568'
print('HE: pressupostos adaptatius i prioritat de recuperació LIVE validats.')

# Re-reading the same incident must never renew its observation time.
from auto_he import union_events
assert union_events([{'eventId':'stable','observedAt':'2026-12-06T16:00:00Z'}],[{'eventId':'stable','observedAt':'2026-12-06T16:05:00Z'}])[0]['observedAt']=='2026-12-06T16:00:00Z'

# Active fixtures recover from parser failures after a short cooldown; a
# historical six-hour hold must never hide an active live incident task.
recovery_now=now+timedelta(minutes=50)
recovery_state=new_state({})
recovery_doc=copy.deepcopy(late_id)
recovery_doc['resultats']=packet([])
recovery_doc['directe']['rows'][0].update(status='EN JOC')
recovery_state['failed']=[{'task':'live-acta:3568:12345','error':'parser','at':(recovery_now-timedelta(minutes=2)).isoformat()}]
plan('flash',recovery_doc,recovery_state,recovery_now)
assert 'live-acta:3568:12345' not in recovery_state['pending']
plan('flash',recovery_doc,recovery_state,recovery_now+timedelta(minutes=2))
assert 'live-acta:3568:12345' in recovery_state['pending']
recovery_state['accessHold']=True
assert next_task(recovery_state) is None
from zonaok_push_rfep import modal_snapshot_diagnostic
header="OK LIGA MASCULINA\n05/12/2026\n17:00\nTEAM A\n1\n-\n0\nPERIODO 2\nTEAM B\nFICHA RESUMEN\n0 - 4"
assert modal_snapshot_diagnostic(header,f)==({'homeScore':1,'awayScore':0,'matchStatus':'EN JOC'},None)
assert modal_snapshot_diagnostic(header.replace('05/12/2026','06/12/2026'),f)[1]=='header_kickoff'
assert modal_snapshot_diagnostic(header.replace('PERIODO 2','PREVIA'),f)[1]=='header_status'

# Exact same play from live and final acta, with different fixture hashes.
play={'event':'goal','period':'P2','matchClock':'13:51','team':'CALDES','player':'#22 CARDONA','score':'2-3','ordinal':1,'eventId':'live-id','observedAt':'first'}
same={**play,'eventId':'acta-id','observedAt':'later'}
merged=union_events([play],[same])
assert len(merged)==1 and merged[0]['eventId']=='live-id' and merged[0]['observedAt']=='first'
assert len(union_events([play],[{**same,'ordinal':2}]))==2
assert len(union_events([play],[{**same,'player':'#4 JOSEPH'}]))==2
assert len(union_events([play],[{**same,'period':'P1'}]))==2
card={**play,'event':'card','score':'','cardType':'blue'}
assert len(union_events([card],[{**card,'eventId':'red-id','cardType':'red'}]))==2
print('HE: relectura Live/Acta sense duplicats i jugades simultànies preservades.')

# 26/12: four visible HE leagues, other imported historical records retained.
assert set(ACTIVE_LEAGUES)=={'3568','3569','3574','3575'}
assert all(task_enabled('calendar', lid) for lid in ACTIVE_REGULAR)
assert not any(task_enabled('calendar', lid) for lid in ('3571','3572','3573','3592','3593','9999'))
assert not scheduled_match_window([],now)
assert not scheduled_match_window([{**f,'leagueId':'3592'}],now+timedelta(hours=1))
assert not scheduled_match_window([f],now)
assert scheduled_match_window([f],now+timedelta(minutes=30))
assert scheduled_match_window([f],now+timedelta(hours=2,minutes=30))
assert not scheduled_match_window([f],now+timedelta(hours=2,minutes=45))
assert not scheduled_match_window([{**f,'leagueId':'3571'}],now+timedelta(minutes=30))
late_evening={**f,'time':'22:30'}
assert scheduled_match_window([late_evening],datetime(2026,12,6,0,30,tzinfo=MADRID))
assert not scheduled_match_window([late_evening],datetime(2026,12,6,1,0,tzinfo=MADRID))
