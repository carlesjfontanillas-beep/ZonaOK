#!/usr/bin/env python3
"""RFEP-only automatic refresh. Bounded WebKit tasks, safe merge, persistent access hold."""
import argparse,asyncio,json,os,re,sys,time,unicodedata
from datetime import datetime,timezone,timedelta
from pathlib import Path
from urllib.parse import urlparse,parse_qs,unquote
from auto_he_plan import *

ROOT=Path('esp')
DATA_LANE=os.environ.get('ZONAOK_HE_DATA_LANE')=='1'
STATE=ROOT/('auto-estat-dades.json' if DATA_LANE else 'auto-estat.json')
DOCS=('agenda','resultats','directe','actes','incidencies','actes-parcials','clubs','classificacions','plantilles','jugadors-parcial','estadistiques','fitxes')
STAMP=datetime.now(timezone.utc).isoformat()
class StandingsNotReady(ValueError):pass
def read(n): 
    d=json.loads((ROOT/(n+'.json')).read_text(encoding='utf-8'));assert d['source']=='RFEP',n;return d
def write(n,d):
    p=STATE if n=='auto-estat' else ROOT/(n+'.json');tmp=p.with_suffix('.tmp')
    tmp.write_text(json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8');tmp.replace(p)
def docs():return {n:read(n) for n in DOCS}
def norm(v):return re.sub(r'[^A-Z0-9]+',' ',''.join(c for c in unicodedata.normalize('NFD',str(v or '')) if unicodedata.category(c)!='Mn').upper()).strip()
def namekey(v):return sorted(norm(v).split())
def sel(r,fields):return {k:r[k] for k in fields.split() if k in r}
SPORTS='number position played goals assists goalsAgainst saves foulsCommitted foulsReceived yellowCards blueCards redCards directFreeHits penalties goalsPerGame'
def pkey(r):return key(r['leagueId']),key(r['teamId']),key(r['playerId'])
def pair(r):return key(r['leagueId']),norm(r['home']),norm(r['away'])
def clubkey(r):return key(r['leagueId']),norm(r['team'])
def access_time(value):
    try:
        dt=datetime.fromisoformat(str(value).replace('Z','+00:00'))
        return dt if dt.tzinfo else None
    except (ValueError,TypeError):
        return None

def sync_access(s, other):
    """Retire the indefinite legacy pause, but share bounded server-denial cooldowns."""
    s.update(accessHold=False,holdReason=None)
    deadlines=[access_time(x.get('requestRetryAfter')) for x in (s,other)]
    active=[t for t in deadlines if t and t>datetime.now(timezone.utc)]
    if active:s['requestRetryAfter']=max(active).isoformat()
    else:s.pop('requestRetryAfter',None)
    return s

def record_denial(s, task, failures, now):
    """Stop the current capture block and preserve work for a later ordinary retry."""
    task['attempts']=max(0,task['attempts']-1)
    s['requestFailures']=(s.get('requestFailures',[])+failures)[-100:]
    s['requestRetryAfter']=(now+timedelta(minutes=30)).isoformat()
    task['retryAfter']=s['requestRetryAfter']

def peer_state():
    other=ROOT/('auto-estat.json' if DATA_LANE else 'auto-estat-dades.json')
    return json.loads(other.read_text(encoding='utf-8')) if other.exists() else {}

def state():
    s=json.loads(STATE.read_text(encoding='utf-8')) if STATE.exists() else new_state({} if DATA_LANE else read('importacio-estat'))
    return sync_access(s,peer_state())
def replace_rows(d,n,rows):
    d[n]={**d[n],'rows':rows,'capturedAt':STAMP}
def merge_rows(d,n,rows,fn):
    m={fn(r):r for r in d[n]['rows']};m.update({fn(r):r for r in rows});replace_rows(d,n,list(m.values()))
def valid_snapshot(d):
    assert set(d)==set(DOCS)
    for n,v in d.items():assert v['source']=='RFEP',n
    for n,fn in [('agenda',pair),('resultats',match_key),('actes',match_key),('incidencies',match_key),('clubs',clubkey),('jugadors-parcial',pkey),('estadistiques',pkey),('plantilles',lambda r:(key(r['leagueId']),key(r['teamId'])))]:
        rr=d[n]['rows'];assert len({fn(r) for r in rr})==len(rr),('duplicate',n)
    assert all(key(r['matchId']).isdigit() and key(r['leagueId']) in LEAGUES and scores(r) for r in d['resultats']['rows'])
    archive=d['resultats'].get('finalsSenseId',[])
    assert isinstance(archive,list)
    assert len({final_fixture_key(r) for r in archive})==len(archive),'duplicate no-ID finals'
    assert all(not key(r.get('matchId')) and key(r.get('leagueId')) in LEAGUES
               and scores(r) and FINAL.search(key(r.get('status'))) and time_of(r)
               and r.get('scoreUpdatedAt') for r in archive),'invalid no-ID final'
    ids={match_key(r) for r in d['resultats']['rows']}
    assert all(match_key(r) in ids for n in ('actes','incidencies') for r in d[n]['rows'])
    assert all(key(r['leagueId']) in LEAGUES for r in d['agenda']['rows'])
def save_changed(d,before):
    valid_snapshot(d)
    for n in DOCS:
        if d[n]!=before[n]:write(n,d[n])
def league_rows(d,n,lid):return [r for r in d[n]['rows'] if key(r['leagueId'])==lid]
def clubmap(d,lid):return {norm(r['team']):r for r in league_rows(d,'clubs',lid)}
def competition(d,lid):return next(r['competition'] for r in d['agenda']['rows'] if key(r['leagueId'])==lid)
def video_url(r):
    """Allow only exact, match-specific RFEP video destinations."""
    value=r.get('videoUrl')
    if not isinstance(value,str) or not re.match(r'^https://',value,re.I) or re.search(r'[\s\\]',value):return ''
    try:
        u=urlparse(value)
        if u.scheme!='https' or u.username or u.password or u.port is not None or u.fragment or u.params or not re.fullmatch(r'[A-Za-z0-9.-]+',u.netloc):return ''
        h,p,q=u.hostname,u.path,u.query
        if h in ('okliga.tv','www.okliga.tv') and re.fullmatch(r'/player/\d+',p) and not q:
            return 'https://www.okliga.tv'+p
        if h=='www.youtube.com' and ((p=='/watch' and re.fullmatch(r'v=[A-Za-z0-9_-]{11}',q)) or (re.fullmatch(r'/live/[A-Za-z0-9_-]{11}',p) and not q)):
            return 'https://'+h+p+('?' + q if q else '')
        if q:return ''
        allowed=(
            (h=='www.siroko.com' and re.fullmatch(r'/tv/es/video/[a-z0-9-]+',p)) or
            (h=='tiivii.tv' and re.fullmatch(r'/(?:player/\d+|videodetail/\d+(?:/[a-z0-9-]+)?)',p)) or
            (h=='laxarxames.cat' and re.fullmatch(r'/movie-details/\d+',p)) or
            (h=='www.esportplus.tv' and re.fullmatch(r'/stream/\d+',p)) or
            (h=='sites.google.com' and re.fullmatch(r'/view/chp-tv/player/[^/]+',p) and re.fullmatch(r'[^_\W]+(?:-[^_\W]+)*',unquote(p.rsplit('/',1)[1])))
        )
        return 'https://'+h+p if allowed else ''
    except (ValueError,TypeError):
        return ''

def unique_new_video(d,r,fixture,incoming):
    """Do not introduce a video URL reused by distinct fixtures.

    Existing links are preserved, even if source later becomes ambiguous.
    Compare normalized fixture identities, not names of video providers.
    """
    value=video_url(r)
    if not value:return ''
    if value==video_url(fixture):return value
    if sum(video_url(x)==value for x in incoming)>1:return ''
    fixture_pair=pair(fixture)
    if any(video_url(x)==value and pair(x)!=fixture_pair
           for n in ('agenda','resultats','directe') for x in d[n]['rows']):return ''
    return value

def final_record(r):
    return {**r,'status':'FINAL','scoreUpdatedAt':STAMP,'scoreSource':'RFEP'}
def final_fixture_key(r):
    return (*pair(r),key(r.get('iso')),key(r.get('time')))

def archive_unidentified_finals(d,incoming):
    """Preserve official FINAL scores without inventing match identifiers.

    The separate archive never enters the ID-dependent acta/statistics rows.
    Only exact unique scheduled fixtures with an explicit final are accepted.
    """
    doc=d['resultats']
    official={final_fixture_key(r) for r in doc['rows']}
    counts={}
    for r in d['agenda']['rows']:
        k=final_fixture_key(r);counts[k]=counts.get(k,0)+1
    archive={final_fixture_key(r):r for r in doc.get('finalsSenseId',[]) if final_fixture_key(r) not in official}
    for r in incoming:
        k=final_fixture_key(r)
        if k in official or counts.get(k)!=1 or key(r.get('matchId')) or not scores(r) or not FINAL.search(key(r.get('status'))):
            continue
        if key(r.get('leagueId')) not in LEAGUES or not time_of(r):continue
        stamp=r.get('capturedAt') or r.get('scoreUpdatedAt')
        if not stamp:continue
        previous=archive.get(k)
        try:
            if previous and datetime.fromisoformat(previous['scoreUpdatedAt'])>datetime.fromisoformat(stamp):continue
        except (ValueError,TypeError,KeyError):continue
        archive[k]={**r,'matchId':'','status':'FINAL','scoreSource':'RFEP','scoreUpdatedAt':stamp}
    rows=sorted(archive.values(),key=final_fixture_key)
    if rows!=doc.get('finalsSenseId',[]):
        d['resultats']={**doc,'finalsSenseId':rows,
            'finalsSenseIdCapturedAt':max((r['scoreUpdatedAt'] for r in rows),default=doc.get('finalsSenseIdCapturedAt',''))}

def append_final(d,r):
    assert key(r.get('matchId')).isdigit() and scores(r)
    old=next((x for x in d['resultats']['rows'] if match_key(x)==match_key(r)),None)
    if old:
        assert pair(old)==pair(r),'result ID/team conflict'
        if (old['homeScore'],old['awayScore'])==(r['homeScore'],r['awayScore']) and (not video_url(r) or video_url(old)==video_url(r)):
            archive_unidentified_finals(d,[]);return
    record=final_record(r)
    if old and (old['homeScore'],old['awayScore'])==(r['homeScore'],r['awayScore']):
        # Video-only changes must not restart acta and standings work.
        for field in ('scoreUpdatedAt','finalDetectedAt'):
            if field in old: record[field]=old[field]
            else: record.pop(field,None)
    if old and not video_url(record) and video_url(old):record['videoUrl']=video_url(old)
    merge_rows(d,'resultats',[record],match_key)
    archive_unidentified_finals(d,[])
def team_fields(d,lid,r):
    c=clubmap(d,lid)
    for s in ('home','away'):
        v=c.get(norm(r[s]),{})
        for src,field in [('teamId','TeamId'),('teamLogo','Logo')]:
            if v.get(src):r[s+field]=v[src]
    return r
def merge_live(d,raw):
    if raw.get('errors'):raise ValueError('Live source not verified')
    known=d['agenda']['rows'];existing=d['resultats']['rows'];out=[];seen=set();eligible=0
    for r in raw['rows']:
        lid=key(r.get('leagueId'))
        if lid and lid not in LEAGUES:continue  # Never map an explicit unimported league ID by name.
        lids=[lid] if lid in LEAGUES else [l for l in LEAGUES if norm(competition(d,l))==norm(r.get('competition'))]
        if len(lids)!=1:continue
        lid=lids[0]
        if lid not in ACTIVE_LEAGUES:continue
        eligible+=1
        clubs=clubmap(d,lid)
        def team_ok(f,s):
            c=clubs.get(norm(f[s]),{})
            return norm(r[s]) in {norm(f[s]),norm(c.get('shortTeam'))}-{''}
        pool=[f for f in known if key(f['leagueId'])==lid and team_ok(f,'home') and team_ok(f,'away')]
        mid=key(r.get('matchId'))
        byid=[f for f in pool if mid and key(f.get('matchId'))==mid]
        candidates=byid or [f for f in pool if f.get('iso')==r.get('iso') and f.get('time')==r.get('time') and (not mid or not f.get('matchId') or key(f['matchId'])==mid)]
        if len(candidates)!=1:continue
        f=candidates[0];k=pair(f)
        if k in seen:raise ValueError('Duplicate live fixture')
        seen.add(k)
        x=team_fields(d,lid,{**f,'leagueId':lid,'competition':competition(d,lid),'iso':r['iso'],'time':r['time'],'matchId':mid or key(f.get('matchId')),'status':r.get('status') or '','homeScore':None,'awayScore':None,'capturedAt':STAMP})
        new_video=unique_new_video(d,r,f,raw['rows'])
        if new_video:
            x['videoUrl']=new_video
            f['videoUrl']=new_video
        if scores(r) and (FINAL.search(x['status']) or ACTIVE.search(x['status'])):x.update(homeScore=r['homeScore'],awayScore=r['awayScore'])
        elif ACTIVE.search(x['status']):
            previous_live=next((q for q in d['directe']['rows'] if pair(q)==k and scores(q) and ACTIVE.search(key(q.get('status'))) and not FINAL.search(key(q.get('status')))),None)
            if previous_live:x.update(homeScore=previous_live['homeScore'],awayScore=previous_live['awayScore'])
        prior=next((q for q in existing if q['leagueId']==lid and x['matchId'] and key(q.get('matchId'))==x['matchId']),None)
        if prior and not FINAL.search(x['status']):x={**x,'homeScore':prior['homeScore'],'awayScore':prior['awayScore'],'status':'FINAL'}
        if FINAL.search(x['status']) and scores(x) and x['matchId'].isdigit():
            old_live=next((q for q in d['directe']['rows'] if pair(q)==k and FINAL.search(key(q.get('status')))),None)
            x['finalDetectedAt']=(prior or {}).get('finalDetectedAt') or (prior or {}).get('scoreUpdatedAt') or (old_live or {}).get('finalDetectedAt') or (old_live or {}).get('capturedAt') or STAMP
            append_final(d,x)
        out.append(x)
    if not out and eligible:raise ValueError('No live fixture uniquely reconciled')
    archive_unidentified_finals(d,out)
    # Preserve the last known live records for fixtures missing from the new view.
    if out:
        bypair={pair(r):r for r in d['directe']['rows'] if key(r.get('leagueId')) in PAUSED_LEAGUES or active_window(r,datetime.now(timezone.utc)) or r in unresolved_live(d)}
        bypair.update({pair(r):r for r in out})
        replace_rows(d,'directe',list(bypair.values()))
def apply_verified_live_id(d, fixture, match_id, snapshot):
    """Attach an official card ID only to the unique, exact current fixture."""
    if not re.fullmatch(r'\d{4,10}', match_id) or key(fixture.get('leagueId')) not in ACTIVE_LEAGUES:
        return False
    identity=final_fixture_key(fixture)
    agenda=[r for r in d['agenda']['rows'] if final_fixture_key(r)==identity]
    live=[r for r in d['directe']['rows'] if final_fixture_key(r)==identity]
    if len(agenda)!=1 or len(live)!=1 or not scores(snapshot):
        return False
    if snapshot.get('matchStatus') not in ('EN JOC','FINAL'):
        return False
    if snapshot['matchStatus']!='FINAL' and (FINAL.search(key(live[0].get('status'))) or
            any(final_fixture_key(r)==identity for r in d['resultats']['rows'])):
        return False
    if any(key(r.get('matchId')) not in ('',match_id) for r in agenda+live):
        return False
    for name in ('agenda','directe','resultats'):
        if any(key(r.get('leagueId'))==key(fixture['leagueId']) and
               key(r.get('matchId'))==match_id and final_fixture_key(r)!=identity
               for r in d[name]['rows']):
            return False
    if any(final_fixture_key(r)==identity and key(r.get('matchId'))!=match_id
           for r in d['resultats']['rows']):
        return False
    agenda[0]['matchId']=match_id
    live[0].update(matchId=match_id,homeScore=snapshot['homeScore'],
                   awayScore=snapshot['awayScore'],status=snapshot['matchStatus'],capturedAt=STAMP)
    d['agenda']['capturedAt']=STAMP
    d['directe']['capturedAt']=STAMP
    if snapshot['matchStatus']=='FINAL':
        live[0].setdefault('finalDetectedAt',STAMP)
        append_final(d,live[0])
    return True

async def recover_live_id(d,s,p,pilot):
    """One bounded, normal public-card lookup per live poll, never during an access hold."""
    if s.get('accessHold') or pilot.blocked:
        return
    now=datetime.now(timezone.utc)
    candidates=[r for r in d['directe']['rows']
                if key(r.get('leagueId')) in ACTIVE_LEAGUES and not key(r.get('matchId'))
                and r.get('capturedAt')==STAMP and active_window(r,now)
                and time_of(r) and now>=time_of(r)
                and (ACTIVE.search(key(r.get('status'))) or FINAL.search(key(r.get('status'))))]
    recovery=s.setdefault('liveIdRecovery',{})
    valid_keys={'|'.join(final_fixture_key(r)) for r in candidates}
    for k in list(recovery):
        if k not in valid_keys:recovery.pop(k,None)
    if not candidates:return
    f=min(candidates,key=lambda r:recovery.get('|'.join(final_fixture_key(r)),{}).get('attemptedAt',''))
    k='|'.join(final_fixture_key(f))
    previous=recovery.get(k,{})
    try:
        if previous.get('attemptedAt') and now-datetime.fromisoformat(previous['attemptedAt'])<timedelta(minutes=3):
            return
    except (ValueError,TypeError):
        pass
    entry={'attemptedAt':now.isoformat(),'status':'pending'}
    recovery[k]=entry
    fixture=dict(f)
    try:
        from zonaok_push_rfep import open_rfep_card,modal_snapshot
        scope=await asyncio.wait_for(open_rfep_card(p,fixture,pilot.blocked,reuse_verified_live_page=True),timeout=45)
        pilot.guard(p)
        if scope is None:
            entry['reason']='official_card_unverified'
            print('::warning::RFEP marcador publicat, però incidències pendents: identificador oficial no verificat',flush=True)
            return
        snapshot=modal_snapshot(await scope.inner_text(),fixture)
        q=parse_qs(urlparse(p.url).query)
        if q.get('liga') and q['liga']!=[key(f['leagueId'])]:
            entry['reason']='official_league_conflict'
            return
        if not snapshot or not apply_verified_live_id(d,f,key(fixture.get('matchId')),snapshot):
            entry['reason']='official_identity_conflict_or_incomplete'
            return
        entry.update(status='verified',matchId=fixture['matchId'])
        print('RFEP recovered official live ID:',f['leagueId'],fixture['matchId'],flush=True)
    except Exception as exc:
        # The existing guard propagates access denial to the persistent hold.
        pilot.guard(p)
        entry['reason']=str(exc)[:160] or type(exc).__name__
        print('RFEP live ID pending:',entry['reason'],flush=True)

def merge_calendar(d,lid,raw,now):
    if raw.get('discarded') or raw.get('ambiguousIds'):raise ValueError('Calendar contains rejected or ambiguous rows')
    incoming=[r for r in raw['rows'] if 'DESCANSO' not in (norm(r['home']),norm(r['away']))]
    old=league_rows(d,'agenda',lid);idx={pair(r):r for r in old}
    fresh={pair(r):r for r in incoming}
    if len(fresh)!=len(incoming) or set(fresh)!=set(idx):raise ValueError('Calendar fixture coverage changed; manual review required')
    today=now.astimezone(MADRID).date().isoformat()
    result_index={pair(r):r for r in league_rows(d,'resultats',lid)}
    output=[]
    for k,f in idx.items():
        r=fresh[k];mid=key(r.get('matchId'));oldmid=key(f.get('matchId'))
        if mid and oldmid and mid!=oldmid:raise ValueError('Calendar ID conflict')
        x={**f,'matchId':mid or oldmid}
        # Only confirmed source scheduling replaces a confirmed date/time.
        for field in ('iso','time','officialDate','officialTime','dateProvisional','timeProvisional','scheduleConfirmed','scheduleIssue'):
            if r.get('scheduleConfirmed') or not f.get('scheduleConfirmed'):
                if field in r:x[field]=r[field]
        new_video=unique_new_video(d,r,f,incoming)
        if new_video:x['videoUrl']=new_video
        if r.get('venue'):x['venue']=r['venue']
        if r.get('round'):x['round']=r['round']
        if r.get('status'):x['status']=r['status']
        x=team_fields(d,lid,x)
        explicit=FINAL.search(str(r.get('status') or ''))
        historical=bool(r.get('iso') and r['iso']<today and not ACTIVE.search(str(r.get('status') or '')) and not CANCEL.search(str(r.get('status') or '')))
        if scores(r) and x['matchId'].isdigit() and (explicit or historical):
            x.update(homeScore=r['homeScore'],awayScore=r['awayScore'],status='FINAL')
            append_final(d,x)
        elif k in result_index:
            x.update(homeScore=result_index[k]['homeScore'],awayScore=result_index[k]['awayScore'],status='FINAL')
        if video_url(x) and x['matchId'].isdigit() and k in result_index:
            saved=result_index[k]
            if key(saved.get('matchId'))==x['matchId'] and video_url(saved)!=video_url(x):
                merge_rows(d,'resultats',[{**saved,'videoUrl':video_url(x)}],match_key)
        output.append(x)
    # Reconcile the live display with verified calendar finals immediately.
    finalized={pair(r):r for r in output if FINAL.search(key(r.get('status'))) and scores(r)}
    live_rows=[{**r,**finalized[pair(r)]} if pair(r) in finalized and final_fixture_key(r)==final_fixture_key(finalized[pair(r)]) else r for r in d['directe']['rows']]
    if live_rows!=d['directe']['rows']:replace_rows(d,'directe',live_rows)
    assert len({key(r['matchId']) for r in output if r.get('matchId')})==sum(bool(r.get('matchId')) for r in output)
    replace_rows(d,'agenda',[r for r in d['agenda']['rows'] if key(r['leagueId'])!=lid]+output)
def add_player(d,lid,tid,team,pid,name,sports=None):
    if not tid.isdigit() or not pid.isdigit():return
    k=(lid,tid,pid);old=next((r for r in d['jugadors-parcial']['rows'] if pkey(r)==k),None)
    if old and namekey(old['name'])!=namekey(name):raise ValueError('Player identity conflict')
    r={**(old or {}),'leagueId':lid,'competition':competition(d,lid),'teamId':tid,'teamName':team,'playerId':pid,'name':(old or {}).get('name') or name}
    r['sports']={**sel(sports or {},SPORTS),**r.get('sports',{})}
    r.setdefault('matches',[]);r.setdefault('profileValidated',False)
    merge_rows(d,'jugadors-parcial',[r],pkey)
def safe_row(r):
    return {**sel(r,'playerId name teamName side shirtNumber playerCategory position captain startingFive'),'stats':sel(r.get('stats',{}),SPORTS)}
def safe_events(rows):
    return [
        {**sel(r, 'event eventId period matchClock team player score ordinal description cardType observedAt'),
         **(sel(r, 'details') if r.get('event') == 'directFoul' else {})}
        for r in rows
    ]
def event_identity(r):
    # One verified fixture: live and final acta can hash the same play differently.
    # Preserve ordinal, player and card type to distinguish simultaneous plays.
    from lectors import incident_norm
    fields=('event','period','matchClock','team','player','score','ordinal','cardType')
    if all(r.get(k) not in (None,'') for k in ('event','period','matchClock','ordinal')):
        values=tuple(incident_norm(r.get(k)) for k in fields)
        if r['event'] not in ('goal','foul','timeout','card','directFoul','penalty','disallowedGoal'):
            values+=(incident_norm(r.get('description')),)
        return ('play',)+values
    return ('id',r['eventId']) if r.get('eventId') else ('fallback',)+tuple(incident_norm(r.get(k)) for k in fields+('description',))

def union_events(*groups):
    merged={}
    for rows in groups:
        for r in safe_events(rows):
            k=event_identity(r)
            prior=merged.get(k,{})
            merged[k]={**prior,**r}
            # Preserve the first known event ID and observation for replay safety.
            if prior.get('eventId'):merged[k]['eventId']=prior['eventId']
            if prior.get('observedAt'):merged[k]['observedAt']=prior['observedAt']
    return list(merged.values())
def merge_acta(d,lid,mid,a,inc):
    f=next(r for r in d['resultats']['rows'] if match_key(r)==lid+':'+mid)
    o=a['official'];summary=a['summary']['rows']
    assert key(a['matchId'])==mid and o.get('validated') and {r['side'] for r in summary}=={'home','away'}
    assert all(norm(r['teamName'])==norm(f[r['side']]) for r in summary)
    assert all(norm(o['teams'][s]['name'])==norm(f[s]) and o['teams'][s]['score']==f[s+'Score'] for s in ('home','away'))
    assert key(inc['matchId'])==mid and inc.get('validated') is True
    entry={'leagueId':lid,'matchId':mid,'summaryRowCount':len(summary),'summary':{'rows':[safe_row(r) for r in summary]},'officialValidated':True,'official':{'validated':True,'rows':[safe_row(r) for r in o['rows']],'teams':o['teams'],'periods':o.get('periods',[]),'scoreCheck':o.get('scoreCheck',{}),**sel(o,'validationNote')}}
    merge_rows(d,'actes',[entry],match_key)
    merge_rows(d,'actes-parcials',[sel(entry,'leagueId matchId summaryRowCount officialValidated')],match_key)
    ident=lid+':'+mid
    live_doc=read('incidencies-directe') if (ROOT/'incidencies-directe.json').exists() else {'rows':[]}
    captured=next((r.get('incidents',[]) for r in live_doc['rows'] if match_key(r)==ident and r.get('validated')),[])
    prior=next((r.get('incidents',[]) for r in d['incidencies']['rows'] if match_key(r)==ident),[])
    merge_rows(d,'incidencies',[{'leagueId':lid,'matchId':mid,'validated':True,'incidents':union_events(prior,captured,inc.get('incidents',[]))}],match_key)
    clubs=clubmap(d,lid)
    for r in summary:
        c=clubs[norm(f[r['side']])];tid=key(c.get('teamId'));pid=key(r.get('playerId'))
        if pid.isdigit() and tid.isdigit():add_player(d,lid,tid,c['team'],pid,r['name'])
async def capture(d,s,task):
    import prova_webkit as pilot
    from lectors import matches,players,acta
    from actes_rfep import SUMMARY_INCIDENTS,summary_incidents
    kind,ident=task['kind'],task['id']
    if not task_enabled(kind,ident):raise ValueError('Paused competition: '+ident)
    lid,_,ref=ident.partition(':')
    pilot.LEAGUE=lid
    pilot.OUT=Path('rfep-auto-captures')/kind/ident.replace(':','-');pilot.OUT.mkdir(parents=True,exist_ok=True)
    p=None
    try:
        if kind=='live':target=pilot.ROOT
        elif kind=='calendar':target=pilot.url(liga=lid,vista='calendar')
        elif kind=='standings':target=pilot.url(liga=lid,vista='clasificaciones')
        elif kind=='live-acta':pilot.MATCH=ref;target=pilot.url(liga=lid,partido=ref)
        elif kind=='acta':pilot.MATCH=ref;target=pilot.url(liga=lid,vista='calendar',partido=ref)
        elif kind=='stats':target=pilot.url(liga=lid,vista='estadisticas')
        elif kind=='teams':target=pilot.url(liga=lid,vista='plantillas')
        elif kind=='roster':pilot.TEAM=ref;target=pilot.url(liga=lid,vista='plantillas',filtro=ref)
        else:raise ValueError(kind)
        p=await pilot.open_page(capture.ctx,target)
        if kind!='live':
            q=parse_qs(urlparse(p.url).query)
            if q.get('liga')!=[lid]:raise ValueError('Wrong source league')
        if kind=='live':
            r=await pilot.stable(p,matches.JS_DIRECTE,'',lambda x:not x.get('errors') and bool(x.get('seasonText')))
            merge_live(d,r)
            await recover_live_id(d,s,p,pilot)
            s['livePollAt']=STAMP
        elif kind=='calendar':
            js=matches.JS_CALENDAR.replace("const scopedLeague=/^3568$/.test(String(league))?String(league):'';","const scopedLeague=/^\\d{4,6}$/.test(String(league))?String(league):'';")
            r=await pilot.stable(p,js,lid,lambda x:bool(x.get('rows')))
            merge_calendar(d,lid,r,datetime.now(timezone.utc))
            s.setdefault('recoveryPollAt',{})[lid]=STAMP
        elif kind=='standings':
            await pilot.classification(p)
            raw=json.loads((pilot.OUT/'rfep-classificacions.json').read_text())
            cl=json.loads((pilot.OUT/'rfep-clubs.json').read_text())['rows']
            cl=[r for r in cl if norm(r['team'])!='DESCANSO']
            old=clubmap(d,lid)
            assert {norm(r['team']) for r in cl}==set(old),'Standings coverage mismatch'
            groups={k:v for k,v in d['classificacions']['competitions'].items() if key(v['leagueId'])!=lid}
            for k,v in raw['competitions'].items():
                assert key(v['leagueId'])==lid
                v['standings']=[r for r in v['standings'] if norm(r['team'])!='DESCANSO']
                v.update(name=competition(d,lid),competition=competition(d,lid),category=competition(d,lid))
                deficits=standings_deficits(v,standings_finals(d),lid)
                if deficits:raise StandingsNotReady('Official standings not yet reflecting known finals: '+json.dumps(deficits,ensure_ascii=False))
                groups[k]=v
            d['classificacions']={**d['classificacions'],'capturedAt':STAMP,'competitions':groups}
            merge_rows(d,'clubs',[{**old[norm(r['team'])],**{k:v for k,v in sel(r,'team teamId teamLogo shortTeam').items() if v},'leagueId':lid} for r in cl],clubkey)
            s['standingsFingerprints'][lid]=fingerprint(league_rows(d,'resultats',lid))
        elif kind=='acta':
            await pilot.act(p)
            a=json.loads((pilot.OUT/'rfep-actes.json').read_text())['rows'][0]
            i=json.loads((pilot.OUT/'rfep-incidencies.json').read_text())['rows'][0]
            merge_acta(d,lid,ref,a,i)
        elif kind=='live-acta':
            from zonaok_push_rfep import fixture_id, official_team_fouls, modal_snapshot_diagnostic, modal_kickoff_verified
            f=next(r for r in d['directe']['rows'] if match_key(r)==ident)
            await pilot.stable(p,acta.PROBE,{'league':lid,'match':ref},lambda x:x.get('actaScope'))
            summary=await p.evaluate(acta.CAPTURE,{'league':lid,'mode':'summary'})
            assert summary.get('rows') and {r.get('side') for r in summary['rows']}=={'home','away'} and all(norm(r['teamName'])==norm(f[r['side']]) for r in summary['rows']), 'RFEP direct IDP ordered teams unverified'
            assert parse_qs(urlparse(p.url).query).get('partido')==[ref], 'RFEP direct IDP URL mismatch'
            panel=await p.evaluate(SUMMARY_INCIDENTS);pilot.guard(p)
            assert panel.get('found')
            fixture={**f,'internalId':fixture_id(f)}
            assert fixture['internalId']
            events=summary_incidents(panel.get('text',''),fixture,[f['home'],f['away']],STAMP)
            modal=p.locator('.sidgad-match-modal:visible')
            assert await modal.count()==1
            modal_text=await modal.inner_text()
            if not modal_kickoff_verified(modal_text,fixture):
                raise ValueError('RFEP direct IDP kickoff unverified')
            official,header_error=modal_snapshot_diagnostic(modal_text,fixture)
            if official:
                if not apply_verified_live_id(d,fixture,ref,official):
                    raise ValueError('RFEP direct IDP catalog identity conflict')
                f=next(r for r in d['directe']['rows'] if match_key(r)==ident)
                fixture={**f,'internalId':fixture_id(f)}
            else:
                # The exact official ID, kickoff and both ordered team tables
                # independently verify this incident list. Do not lose it if
                # the header score/status parser fails; keep the list score.
                print('::warning::RFEP '+ident+' verified incidents; header incomplete: '+str(header_error),flush=True)
            fouls=official_team_fouls(modal_text,events,fixture)
            # Read the official header only, never the period labels in the incident list.
            header=re.split(r'FICHA RESUMEN|ESTAD[IÍ]STICAS DEL PARTIDO|INCIDENCIAS',modal_text,maxsplit=1,flags=re.I)[0]
            labels=[norm(v) for v in header.splitlines() if v.strip()]
            periods=[int(x[1]) for v in labels if (x:=re.fullmatch(r'PERIODO\s+([1-9])',v))]
            official_period=periods[0] if len(set(periods))==1 else None
            at_break=any(v in ('DESCANSO','DESCANS','MEDIA PARTE','MITJA PART') for v in labels)
            # Live incidents are separate from validated final records.
            n='incidencies-directe'
            old=read(n) if (ROOT/(n+'.json')).exists() else {'source':'RFEP','rows':[]}
            m={match_key(r):r for r in old['rows']}
            previous=m.get(ident,{})
            snapshot={**previous,'leagueId':lid,'matchId':ref,'fixture':fixture,
                      'incidents':union_events(previous.get('incidents',[]),events),
                      'capturedAt':STAMP,'validated':True,'headerVerified':bool(official)}
            if header_error:snapshot['headerDiagnostic']=header_error
            else:snapshot.pop('headerDiagnostic',None)
            if official_period:
                snapshot.update(officialPeriod=official_period,periodObservedAt=STAMP)
            if at_break or (official_period and official_period>=2):
                snapshot['halfTimeConfirmed']=True
            if any(str(e.get('period','')).upper()=='P2' for e in events):
                snapshot.update(halfTimeConfirmed=True,secondPartStarted=True)
            if set(fouls)=={'home','away'}:
                snapshot.update(teamFouls=fouls,teamFoulsObservedAt=STAMP)
            if scores(f):
                snapshot.update(homeScore=f['homeScore'],awayScore=f['awayScore'])
            if FINAL.search(str(f.get('status') or '')):
                snapshot.update(matchStatus='FINAL',finalDetectedAt=previous.get('finalDetectedAt') or STAMP)
                s.setdefault('liveIncidenceFinals',{})[ident]=STAMP
            else:
                snapshot.update(matchStatus='EN JOC',startConfirmed=True)
            m[ident]=snapshot
            write(n,{**old,'capturedAt':STAMP,'rows':list(m.values())})
        elif kind=='stats':
            await pilot.statistics(p)
            raw=json.loads((pilot.OUT/'rfep-estadistiques.json').read_text())
            old={pkey(r):r for r in d['jugadors-parcial']['rows']}
            rr=raw['rows'];assert rr and not raw.get('duplicates'),'Empty or ambiguous ranking'
            verified=[r for r in rr if key(r['leagueId'])==lid and pkey(r) in old and namekey(r['name'])==namekey(old[pkey(r)]['name'])]
            assert verified,'Ranking identities incomplete'
            unverified=[r for r in rr if key(r.get('leagueId'))==lid and not (pkey(r) in old and namekey(r['name'])==namekey(old[pkey(r)]['name']))]
            known_teams={key(r.get('teamId')) for r in d['clubs']['rows'] if key(r.get('leagueId'))==lid}
            def zero_ratio(value):
                return not value or (value.get('scored')==0 and value.get('attempts')==0)
            # RFEP lists rostered players with no appearances; they have no player-card row yet.
            # Accept only source-validated, known-team rows with no played matches or recorded stats.
            unplayed=[r for r in unverified if pkey(r) not in old and key(r.get('teamId')) in known_teams
                and r.get('played') in (None,0) and r.get('goals') in (None,0)
                and r.get('goalsPerGame') in (None,0) and r.get('assists') in (None,0)
                and zero_ratio(r.get('directFreeHits')) and zero_ratio(r.get('penalties'))
                and r.get('blueCards') in (None,0) and r.get('redCards') in (None,0)]
            verified.extend(unplayed)
            partial=not raw.get('validated') or len(verified)!=len(rr)
            # Keep the last known verified rows when the new snapshot is partial.
            # Optional missing columns are not zeros and do not invalidate other fields.
            incoming=[{**sel(r,'leagueId playerId teamId name shortTeam rank played goals goalsPerGame assists directFreeHits directFreeHitPct penalties penaltyPct blueCards redCards teamLogo'),'capturedAt':STAMP} for r in verified]
            prior={pkey(r):{**r,'capturedAt':r.get('capturedAt') or d['estadistiques'].get('capturedAt')} for r in d['estadistiques']['rows'] if partial or key(r['leagueId'])!=lid}
            prior.update({pkey(r):r for r in incoming})
            replace_rows(d,'estadistiques',list(prior.values()))
            missing=raw.get('missingColumns',[])
            s.setdefault('statsMissingColumns',{})[lid]=missing
            k='stats:'+lid
            s['failed']=[f for f in s.get('failed',[]) if f.get('task')!=k]
            if partial:
                unverified=[r for r in rr if key(r.get('leagueId'))==lid and not (pkey(r) in old and namekey(r['name'])==namekey(old[pkey(r)]['name']))]
                diagnostic={name:raw.get(name) for name in ('validated','invalid','duplicates','inactiveRows','tableCount','headers','missingColumns','rejected')}
                diagnostic.update(rawRows=len(rr),verifiedRows=len(verified),unverifiedCount=len(unverified),
                    unverifiedSample=[sel(r,'playerId teamId name played goals') for r in unverified[:30]])
                print('HE stats partial diagnosis '+lid+': '+json.dumps(diagnostic,ensure_ascii=False),flush=True)
                s['failed'].append({'task':k,'error':'Partial ranking: '+str(len(verified))+' verified rows; see workflow diagnostics','at':STAMP})
                s['statsFingerprints'].pop(lid,None)
            else:s['statsFingerprints'][lid]=fingerprint(league_rows(d,'resultats',lid))
        elif kind=='teams':
            rr=await pilot.stable(p,players.DISCOVER,{'league':lid,'season':pilot.SEASON},lambda x:bool(x))
            old=clubmap(d,lid);m={}
            for r in rr:
                n=norm(r.get('label'));tid=key(r.get('id'))
                if n in old and tid.isdigit():
                    if n in m and m[n]!=tid:raise ValueError('Club ID ambiguity')
                    m[n]=tid
            assert set(m)==set(old) and len(set(m.values()))==len(m)
            merge_rows(d,'clubs',[{**old[n],'teamId':tid} for n,tid in m.items()],clubkey)
            for tid in m.values():
                k='roster:'+lid+':'+tid
                s['pending'].setdefault(k,{'kind':'roster','id':lid+':'+tid,'attempts':0,'queuedAt':STAMP})
        elif kind=='roster':
            await pilot.roster(p)
            raw=json.loads((pilot.OUT/'rfep-plantilles.json').read_text())
            rr=raw['rows'];c=next(r for r in league_rows(d,'clubs',lid) if key(r.get('teamId'))==ref)
            assert rr and key(raw['teamId'])==ref and all(key(r['team'])==ref and key(r['league'])==lid and key(r['id']).isdigit() for r in rr)
            assert len({key(r['id']) for r in rr})==len(rr)
            entry={'leagueId':lid,'teamId':ref,'team':c['team'],'players':[{**sel(r,'id name position'),'sports':sel(r.get('sports',{}),SPORTS)} for r in rr]}
            merge_rows(d,'plantilles',[entry],lambda r:(key(r['leagueId']),key(r['teamId'])))
            for r in rr:add_player(d,lid,ref,c['team'],key(r['id']),r['name'],r.get('sports',{}))
        pilot.guard(p)
    finally:
        if p:await p.close()

def match_cycle_standings_enabled():
    # Live jobs may not scan old standings; historical queue is retained.
    return False

def selected_task(s, d, now):
    retry=access_time(s.get('requestRetryAfter'))
    if retry and now<retry:return None
    if DATA_LANE:
        return next_task({**s,'pending':{k:v for k,v in s['pending'].items() if v['kind'] in POSTMATCH_KINDS}})
    if os.environ.get('ZONAOK_HOURLY_RECOVERY')=='1':
        return next_task({**s,'pending':{k:v for k,v in s['pending'].items() if v['kind']=='calendar' and v.get('hourlyRecovery')}})
    if os.environ.get('ZONAOK_DIRECTE_ONLY') != '1':
        kinds = set(os.environ.get('ZONAOK_NIGHT_KINDS', '').split(',')) - {''}
        if kinds:
            return next_task({**s, 'pending': {k:v for k,v in s['pending'].items() if v['kind'] in kinds}})
        return next_task(s)
    due = set(standings_due(d['resultats']['rows'], s, now)) if match_cycle_standings_enabled() else set()
    # Filter the eligible tasks without removing queued maintenance work.
    pending = {
        k: task for k, task in s['pending'].items()
        if task['kind'] in ('live', 'live-acta')
        or (task['kind'] == 'calendar' and task.get('recoverLive') and os.environ.get('MATCH_CYCLE_ONLY')!='true')
        or (task['kind'] == 'standings' and task['id'] in due)
    }
    return next_task({**s, 'pending': pending})

def gate(mode,restored):
    d=docs();valid_snapshot(d);s=state()
    if restored:
        # Only explicit operator confirmation of restored authorized source access.
        s.update(accessHold=False,holdReason=None,accessRestoredAt=STAMP)
    now = datetime.now(timezone.utc)
    if os.environ.get('ZONAOK_HE_NIGHTLY_ONCE')=='1':
        day=now.astimezone(MADRID).date().isoformat()
        if s.get('nightAgendaAttemptDay')==day:
            print('HE: repàs nocturn ja intentat; cap segona lectura',flush=True)
            if os.environ.get('GITHUB_OUTPUT'):
                with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write('run=false\n')
            return
        s['nightAgendaAttemptDay']=day
    reuse_postmatch(d,s,peer_state())
    if DATA_LANE:
        if mode!='postmatch' or restored:raise ValueError('Invalid post-match lane request')
        plan_postmatch(d,s,now)
    else:
        plan(mode,d,s,now)
    if mode == 'directe' and match_cycle_standings_enabled() and not s.get('accessHold'):
        plan('classificacions-live',d,s,now)
    reuse_postmatch(d,s,peer_state())
    # Retain queued tasks during a hold, without repeated scheduled writes.
    write('auto-estat',s)
    run=bool(selected_task(s,d,now))
    print(json.dumps({'mode':mode,'accessHold':s.get('accessHold'),'holdReason':s.get('holdReason'),'pending':len(s['pending']),'run':run},ensure_ascii=False))
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write('run='+str(run).lower()+'\n')
async def run():
    import copy
    import prova_webkit as pilot
    from playwright.async_api import async_playwright
    d=docs();s=state();prune_paused(s)
    reuse_postmatch(d,s,peer_state());write('auto-estat',s)
    if not selected_task(s,d,datetime.now(timezone.utc)):return
    start=time.monotonic();processed=0
    max_tasks,budget=block_limits(d,s,datetime.now(timezone.utc),os.environ.get('ZONAOK_DIRECTE_ONLY')=='1')
    nightly=os.environ.get('ZONAOK_HE_NIGHTLY_ONCE')=='1'
    if nightly:max_tasks,budget=len(ACTIVE_REGULAR),850
    attempted=set()
    print(json.dumps({'blockMaxTasks':max_tasks,'blockBudgetSeconds':budget,'captureTimeouts':{k:capture_timeout(s,k) for k in CAPTURE_LIMITS}},ensure_ascii=False),flush=True)
    async with async_playwright() as pw:
        browser=await asyncio.wait_for(pw.webkit.launch(headless=True),timeout=30)
        try:
            capture.ctx=await browser.new_context(locale='es-ES',timezone_id='Europe/Madrid',viewport={'width':1360,'height':980})
            while processed<max_tasks and time.monotonic()-start<budget:
                eligible={**s,'pending':{k:v for k,v in s['pending'].items() if k not in attempted}} if nightly else s
                t=selected_task(eligible,d,datetime.now(timezone.utc))
                if not t:break
                k,task=t
                if nightly:attempted.add(k)
                task['attempts']+=1;s['lastRunAt']=STAMP;s['inFlight']=k;write('auto-estat',s)
                before=copy.deepcopy(d);work=copy.deepcopy(d);st=copy.deepcopy(s)
                capture_start=time.monotonic();limit=capture_timeout(s,task['kind'])
                try:
                    await asyncio.wait_for(capture(work,st,task),timeout=limit)
                    duration=time.monotonic()-capture_start
                    save_changed(work,before);d=work
                    s.update(st);s['pending'].pop(k,None)
                    note_capture(s,task['kind'],duration)
                    if task['kind']!='stats':s['failed']=[f for f in s.get('failed',[]) if f.get('task')!=k]
                    if task['kind'] in ('live','calendar'):
                        plan('flash',d,s,datetime.now(timezone.utc))
                        plan('classificacions-live',d,s,datetime.now(timezone.utc))
                    if task['kind']=='acta':
                        if DATA_LANE:
                            before_keys=set(s['pending'])
                            plan('stats-live',d,s,datetime.now(timezone.utc))
                            lid=task['id'].split(':')[0]
                            s['pending']={k:v for k,v in s['pending'].items() if k in before_keys or (v['kind']=='stats' and v['id']==lid)}
                        else:plan('stats-live',d,s,datetime.now(timezone.utc))
                    reuse_postmatch(d,s,peer_state())
                    print('Verified task:',k,'durationSeconds:',round(duration,2),'timeoutSeconds:',limit,flush=True)
                except Exception as e:
                    print('Task pending:',k,type(e).__name__,str(e)[:160],'durationSeconds:',round(time.monotonic()-capture_start,2),'timeoutSeconds:',limit,flush=True)
                    if isinstance(e,TimeoutError):s.setdefault('captureDurations',{}).pop(task['kind'],None)
                    if pilot.blocked:
                        record_denial(s,task,pilot.blocked,datetime.now(timezone.utc))
                        print('::warning::Resposta RFEP denegada; cua conservada, reintent ordinari ajornat 30 minuts',flush=True)
                        break
                    elif isinstance(e,StandingsNotReady):
                        task.update(attempts=0,retryAfter=(datetime.now(timezone.utc)+timedelta(minutes=3)).isoformat())
                        print('::warning::Classificacio pendent de la federacio; es conserva la cua',flush=True)
                    elif task['attempts']>=MAX_ATTEMPTS:
                        s['failed']=(s['failed']+[{'task':k,'error':str(e)[:200] or type(e).__name__,'at':STAMP}])[-250:]
                        s['pending'].pop(k,None)
                finally:
                    s.pop('inFlight',None);write('auto-estat',s)
                processed+=1
                await asyncio.sleep(2)
        finally:await asyncio.wait_for(browser.close(),timeout=20)
    s['ancillaryFailures']=pilot.ancillary_failures[-100:]
    if pilot.blocked:s['requestFailures']=(s.get('requestFailures',[])+pilot.blocked)[-100:]
    s['lastBlockFinishedAt']=datetime.now(timezone.utc).isoformat()
    s['lastBlockMetrics']={'processed':processed,'seconds':round(time.monotonic()-start,2),'maxTasks':max_tasks,'budgetSeconds':budget}
    write('auto-estat',s)
    print(json.dumps({'processed':processed,'pending':len(s['pending']),'accessHold':s.get('accessHold'),'failed':len(s['failed'])},ensure_ascii=False))
async def check_access():
    """One explicitly requested normal WebKit read; never disable access checks.

    Keep the existing hold until an ordinary, complete official capture
    succeeds. A rejected or incomplete probe changes only diagnostics.
    """
    import copy
    import prova_webkit as pilot
    from playwright.async_api import async_playwright
    request=json.loads(Path('.github/zonaok-rfep-access-check.json').read_text())
    d=docs();valid_snapshot(d);s=state()
    if request['holdAt']!=s.get('holdAt') or s.get('lastAccessCheckRequest')==request['request']:
        print('No hi ha una comprovació d’accés nova autoritzada',flush=True)
        return
    s.update(lastAccessCheckRequest=request['request'],lastAccessCheckAt=STAMP,lastAccessCheckResult='started')
    write('auto-estat',s)
    work=copy.deepcopy(d);candidate=copy.deepcopy(s)
    try:
        async with async_playwright() as pw:
            browser=await asyncio.wait_for(pw.webkit.launch(headless=True),timeout=30)
            try:
                capture.ctx=await browser.new_context(locale='es-ES',timezone_id='Europe/Madrid',viewport={'width':1360,'height':980})
                await asyncio.wait_for(capture(work,candidate,{'kind':'live','id':'all'}),timeout=105)
                if not work['directe']['rows'] or candidate.get('livePollAt')!=STAMP:
                    raise ValueError('Captura En directe no verificada')
                valid_snapshot(work)
                save_changed(work,d)
                s.update(candidate,accessHold=False,holdReason=None,accessRestoredAt=STAMP,lastAccessCheckResult='verified')
                s['pending'].pop('live:all',None)
                print('Accés RFEP verificat; captura i publicació normals recuperades',flush=True)
            finally:await asyncio.wait_for(browser.close(),timeout=20)
    except Exception as exc:
        s.update(accessHold=False,holdReason=None,lastAccessCheckResult='denied' if pilot.blocked else 'unverified',lastAccessCheckError=str(exc)[:180])
        if pilot.blocked:s['requestFailures']=(s.get('requestFailures',[])+pilot.blocked)[-100:]
        print('RFEP: accés encara no verificat:',type(exc).__name__,str(exc)[:160],flush=True)
    finally:
        s['ancillaryFailures']=pilot.ancillary_failures[-100:]
        write('auto-estat',s)

if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('action',choices=['gate','run','validate','decision','check-access']);a.add_argument('--mode',default='continue');a.add_argument('--restored',action='store_true');args=a.parse_args()
    if args.action=='gate':gate(args.mode,args.restored)
    elif args.action=='run':asyncio.run(run())
    elif args.action=='check-access':asyncio.run(check_access())
    elif args.action=='validate':valid_snapshot(docs());print('RFEP snapshot validated')
    else:
        s=prune_paused(state())
        # A hard timeout may leave an attempted task. Remove only exhausted tasks.
        for k,t in list(s['pending'].items()):
            if t['attempts']>=MAX_ATTEMPTS:
                s['failed']=(s['failed']+[{'task':k,'error':'attempt limit','at':STAMP}])[-250:]
                s['pending'].pop(k,None)
        s.pop('inFlight',None);write('auto-estat',s)
        with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write('continue='+str(bool(next_task(s))).lower()+'\n')
