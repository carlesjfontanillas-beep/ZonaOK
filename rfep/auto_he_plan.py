#!/usr/bin/env python3
"""RFEP-only scheduler: Madrid wall clock, match-window gating and durable work queue."""
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
import re,hashlib,json,os
MADRID=ZoneInfo('Europe/Madrid')
REGULAR=('3568','3569','3571','3574','3575','3572','3573')
CUPS=('3592','3593')
LEAGUES=REGULAR+CUPS  # Historical validation: never remove existing data.
PAUSED_LEAGUES=frozenset(CUPS+('3571','3572','3573'))  # Only the four visible regular leagues; historical data stays intact.
ACTIVE_LEAGUES=tuple(l for l in LEAGUES if l not in PAUSED_LEAGUES)
ACTIVE_REGULAR=tuple(l for l in REGULAR if l not in PAUSED_LEAGUES)
def task_enabled(kind,ident):
    return (kind=='live' and ident=='all') or str(ident).split(':')[0] in ACTIVE_LEAGUES
def prune_paused(state):
    for k,t in list(state.get('pending',{}).items()):
        if not task_enabled(t['kind'],t['id']):state['pending'].pop(k)
    return state
PRIORITY={'live':0,'live-acta':1,'acta':2,'calendar':3,'standings':4,'stats':5,'teams':6,'roster':7}
FINAL=re.compile(r'\b(?:FINAL|FINALIZADO|FINALITZAT|ACABADO|ACABAT|FINISHED)\b',re.I)
CANCEL=re.compile(r'AJORN|APLAZ|SUSP|CANCEL|ANUL|HORARI PENDENT',re.I)
ACTIVE=re.compile(r'EN JOC|EN JUEGO|LIVE|PLAYING|PERIODO [12]|PERIODE [12]|DESCANS',re.I)
MAX_ATTEMPTS=2
DAILY_MODES={'jugadors':2,'actes':3,'classificacions':4,'agenda':5,'weekend':7}
def key(v):return str(v or '')
def scores(r):return all(type(r.get(k)) is int and r[k]>=0 for k in ('homeScore','awayScore'))
def match_key(r):return key(r['leagueId'])+':'+key(r['matchId'])
def time_of(r):
    if r.get('scheduleConfirmed') is False or r.get('time')=='00:00' and r.get('timeProvisional'):return None
    if CANCEL.search(str(r.get('status') or '')):return None
    try:return datetime.fromisoformat(r['iso']+'T'+r['time']).replace(tzinfo=MADRID)
    except (ValueError,TypeError,KeyError):return None
def active_window(r,now):
    t=time_of(r)
    return bool(t and -timedelta(minutes=15)<=now.astimezone(MADRID)-t<timedelta(minutes=180))
def scheduled_match_window(rows, now):
    """Offline fifteen-minute HE cadence, using the sporting day across midnight."""
    local=now.astimezone(MADRID)
    day=local.date()
    starts={}
    for r in rows:
        if key(r.get('leagueId')) not in ACTIVE_REGULAR or not r.get('home') or not r.get('away'):
            continue
        if r.get('dateProvisional') or r.get('timeProvisional') or r.get('time')=='00:00':
            continue
        t=time_of(r)
        if t and t.date() in (day,day-timedelta(days=1)):
            starts.setdefault(t.date(),[]).append(t)
    for games in starts.values():
        end=max(games)+timedelta(hours=2)
        # Last scheduled quarter-hour at or after last kickoff + 120 minutes.
        if end.minute%15 or end.second:
            end=end.replace(second=0,microsecond=0)+timedelta(minutes=15-end.minute%15)
        if min(games)<=local<end+timedelta(minutes=15):
            return True
    return False

def live_incidence_targets(rows, now, final_captures):
    """Include a just-finished match once so its last incidents are not lost."""
    targets=set()
    for row in rows:
        ident=match_key(row)
        if not key(row.get('matchId')).isdigit() or not active_window(row,now):
            continue
        status=key(row.get('status'))
        if ACTIVE.search(status) and not FINAL.search(status):
            targets.add(ident)
        elif FINAL.search(status) and ident not in final_captures:
            try: captured=datetime.fromisoformat((row.get('finalDetectedAt') or row.get('capturedAt','')).replace('Z','+00:00'))
            except (TypeError, ValueError, AttributeError): continue
            if captured.tzinfo and timedelta(0)<=now-captured<=timedelta(minutes=10 if os.environ.get('MATCH_CYCLE_ONLY')=='true' else 25):
                targets.add(ident)
    return targets

def fixture_key(r):
    return tuple(key(r.get(k)) for k in ('leagueId','home','away','iso','time'))
def unresolved_live(docs):
    finals=docs['resultats']['rows']+docs['resultats'].get('finalsSenseId',[])
    ids={match_key(r) for r in finals if key(r.get('matchId')).isdigit()}
    fixtures={fixture_key(r) for r in finals}
    cancelled={fixture_key(r) for r in docs['agenda']['rows'] if CANCEL.search(key(r.get('status')))}
    return [r for r in docs['directe']['rows'] if key(r.get('leagueId')) in ACTIVE_LEAGUES
            and ACTIVE.search(key(r.get('status'))) and not FINAL.search(key(r.get('status')))
            and not CANCEL.search(key(r.get('status'))) and match_key(r) not in ids
            and fixture_key(r) not in fixtures and fixture_key(r) not in cancelled]
# Adaptive budgets keep shared HC/HE queue occupancy short during matches.
# Defaults remain conservative until actual verified capture durations exist.
CAPTURE_LIMITS={
    'live':(60,105), 'live-acta':(75,105), 'calendar':(75,105),
    'acta':(90,105), 'standings':(75,105), 'stats':(105,120),
    'teams':(75,105), 'roster':(90,120),
}
def capture_timeout(state,kind):
    low,high=CAPTURE_LIMITS[kind]
    samples=[x for x in state.get('captureDurations',{}).get(kind,[])
             if type(x) in (int,float) and 0<x<=high][-12:]
    if len(samples)<5:return high
    return min(high,max(low,int(max(samples)*3+15)))
def note_capture(state,kind,seconds):
    m=state.setdefault('captureDurations',{})
    m[kind]=(m.get(kind,[])+[round(seconds,2)])[-12:]
def block_limits(docs,state,now,live_only=False):
    if live_only:return 6,120
    finalids={match_key(r) for r in docs['resultats']['rows'] if key(r.get('matchId')).isdigit()}
    in_window=any(key(r.get('leagueId')) in ACTIVE_LEAGUES and active_window(r,now)
                  and match_key(r) not in finalids for r in docs['agenda']['rows'])
    urgent=any(task_enabled(t['kind'],t['id']) and (t['kind'] in ('live','live-acta') or t.get('recoverLive'))
               for t in state.get('pending',{}).values())
    return (8,150) if in_window or urgent else (12,240)
def fingerprint(rows):
    items=sorted((match_key(r),r.get('homeScore'),r.get('awayScore')) for r in rows)
    return hashlib.sha256(json.dumps(items).encode()).hexdigest()
def recent(row, day, days):
    try:
        return 0 <= (day - datetime.fromisoformat(row['iso']).date()).days <= days
    except (ValueError, KeyError, TypeError):
        return False

def standings_deficits(group, fixtures, lid):
    """Compare official standings with the minimum proven by unique official finals."""
    def team_name(v):
        import unicodedata
        return re.sub(r'[^A-Z0-9]+',' ',''.join(c for c in unicodedata.normalize('NFD',str(v or '')) if unicodedata.category(c)!='Mn').upper()).strip()
    teams={team_name(t.get('team')):t for t in group.get('standings',[])}
    totals={};seen=set()
    for r in fixtures:
        if key(r.get('leagueId'))!=lid or not FINAL.search(key(r.get('status'))) or not scores(r):continue
        h,a=team_name(r.get('home')),team_name(r.get('away'))
        if h not in teams or a not in teams or h==a:continue
        ident=(key(r.get('matchId')) or (r.get('iso'),r.get('time'),h,a))
        if ident in seen:continue
        seen.add(ident)
        for t,gf,ga in ((h,r['homeScore'],r['awayScore']),(a,r['awayScore'],r['homeScore'])):
            v=totals.setdefault(t,[0,0,0]);v[0]+=1;v[1]+=gf;v[2]+=ga
    deficits=[]
    for t,expected in totals.items():
        try:actual=[int(teams[t][k]) for k in ('played','gf','ga')]
        except (ValueError,TypeError,KeyError):continue
        if any(a<b for a,b in zip(actual,expected)):deficits.append({'team':t,'actual':actual,'minimum':expected})
    return deficits

def standings_finals(docs):
    # The official agenda contains the earlier season results even if the
    # dedicated results archive is still being recovered.
    rows={}
    for name in ('agenda','resultats'):
        for r in docs.get(name,{}).get('rows',[]):
            if key(r.get('matchId')).isdigit() and FINAL.search(key(r.get('status'))) and scores(r):
                rows[match_key(r)]=r
    return list(rows.values())

def stale_standings_leagues(docs,now):
    fixtures=standings_finals(docs)
    recent_leagues={key(r.get('leagueId')) for r in docs.get('resultats',{}).get('rows',[]) if FINAL.search(key(r.get('status'))) and scores(r) and recent(r,now.astimezone(MADRID).date(),1)}
    return {key(g.get('leagueId')) for g in docs.get('classificacions',{}).get('competitions',{}).values() if key(g.get('leagueId')) in ACTIVE_REGULAR and key(g.get('leagueId')) in recent_leagues and standings_deficits(g,fixtures,key(g.get('leagueId')))}

def standings_due(results, state, now):
    """Return active league groups with a recent final and a changed result set."""
    day = now.astimezone(MADRID).date()
    fingerprints = state['standingsFingerprints']
    for league_id in ACTIVE_REGULAR:
        rows = [row for row in results if key(row.get('leagueId')) == league_id]
        if any(recent(row, day, 2) for row in rows) and fingerprints.get(league_id) != fingerprint(rows):
            yield league_id

def new_state(import_report):
    return {'source':'RFEP','accessHold':bool(import_report.get('deniedResponses')),'holdReason':'previous-http-denial' if import_report.get('deniedResponses') else None,'pending':{},'completedSlots':{},'standingsFingerprints':{},'statsFingerprints':{},'failed':[],'lastRunAt':None}
def covered_acta(docs, result):
    """Reuse only an official acta with matching final and validated incidents."""
    ident=match_key(result)
    a=next((x for x in docs.get('actes',{}).get('rows',[]) if match_key(x)==ident),{})
    official=a.get('official',{})
    return bool(a.get('officialValidated') is True and official.get('validated') is True
        and any(match_key(x)==ident and x.get('validated') is True for x in docs.get('incidencies',{}).get('rows',[]))
        and all(type(result.get(side+'Score')) is int
                and official.get('teams',{}).get(side,{}).get('score')==result[side+'Score']
                for side in ('home','away')))

def reuse_postmatch(docs,state,other=None):
    """Reconcile both lane queues against shared published, validated data.
    Never mark a partial official ranking or stale standings as complete.
    """
    other=other or {}
    finals={match_key(r):r for r in docs.get('resultats',{}).get('rows',[]) if scores(r)}
    standings=docs.get('classificacions',{}).get('competitions',{}).values()
    complete={}
    for lid in ACTIVE_LEAGUES:
        rows=[r for r in finals.values() if key(r['leagueId'])==lid]
        if not rows:continue
        fp=fingerprint(rows)
        groups=[g for g in standings if key(g.get('leagueId'))==lid]
        official_standings=bool(groups and all(g.get('standings') and not standings_deficits(g,standings_finals(docs),lid) for g in groups))
        has_stats=any(key(r.get('leagueId'))==lid for r in docs.get('estadistiques',{}).get('rows',[]))
        for kind,field in (('standings','standingsFingerprints'),('stats','statsFingerprints')):
            if kind=='standings' and not official_standings:continue
            if kind=='stats' and not has_stats:continue
            for src in (state,other):
                if src.get(field,{}).get(lid)!=fp:continue
                if kind=='stats' and (src.get('statsMissingColumns',{}).get(lid) or any(f.get('task')=='stats:'+lid for f in src.get('failed',[]))):continue
                # A known partial capture in either lane is not certified by an older fingerprint.
                if kind=='stats' and any(x.get('statsMissingColumns',{}).get(lid) or any(f.get('task')=='stats:'+lid for f in x.get('failed',[])) for x in (state,other)):continue
                state.setdefault(field,{})[lid]=fp
                complete[kind+':'+lid]=True
                break
    reused=[]
    for k,t in list(state.get('pending',{}).items()):
        # Explicit historical/full refresh tasks remain eligible; only remove
        # cached postmatch work whose complete current result set is proven.
        if t['kind']=='acta' and t['id'] in finals and covered_acta(docs,finals[t['id']]):
            state['pending'].pop(k);reused.append(k)
        elif k in complete and not t.get('forceRefresh'):
            state['pending'].pop(k);reused.append(k)
    if reused:print('HE: dades ja publicades, sense nova consulta:',', '.join(reused),flush=True)
    return reused

def plan(mode,docs,state,now):
    prune_paused(state)
    now=now.astimezone(MADRID);day=now.date().isoformat()
    if mode=='tick':
        if state.get('accessHold'):return state
        # Catch up daily jobs once per Madrid date, not once per watchdog wake.
        slots=state.setdefault('completedSlots',{})
        for task,hour in DAILY_MODES.items():
            if now.hour>=hour and (task!='weekend' or now.weekday()==0) and slots.get(task)!=day:
                plan(task,docs,state,now)
        last=state.get('livePollAt')
        try:due=not last or now-datetime.fromisoformat(last)>=timedelta(minutes=10)
        except (ValueError,TypeError):due=True
        if due:plan('directe',docs,state,now)
        for task in ('flash','classificacions-live','stats-live'):
            last=state.get('plannedAt',{}).get(task)
            try:due=not last or now-datetime.fromisoformat(last)>=timedelta(minutes=15)
            except (ValueError,TypeError):due=True
            if due:plan(task,docs,state,now)
        return state
    results,agenda,live=([r for r in docs[n]['rows'] if key(r.get('leagueId')) in ACTIVE_LEAGUES] for n in ('resultats','agenda','directe'))
    finalids={match_key(r) for r in results}
    byleague={l:[r for r in results if key(r['leagueId'])==l] for l in ACTIVE_LEAGUES}
    def covered(r):return covered_acta(docs,r)
    def add(kind,ident,force=False):
        if not task_enabled(kind,ident):return
        k=kind+':'+ident
        # Live parser failures recover at the next eligible three-minute cycle;
        # historical failures keep the six-hour cooldown.
        # An access denial is a separate persistent hold and is never retried here.
        for f in ([] if force else reversed(state.get('failed',[]))):
            if f.get('task')!=k:continue
            try:
                cooldown=timedelta(hours=24) if kind == 'acta' else timedelta(minutes=3) if kind in ('live','live-acta','standings') else timedelta(hours=6)
                if now-datetime.fromisoformat(f['at'])<cooldown:return
            except (ValueError,TypeError,KeyError):return
            break
        state['pending'].setdefault(k,{'kind':kind,'id':ident,'attempts':0,'queuedAt':now.isoformat()})
        if force or (kind in ('standings','stats') and mode in ('classificacions','jugadors','cycle','retry-stats')):
            state['pending'][k]['forceRefresh']=True
    def missing_acts(days):
        for r in results:
            if recent(r,now.date(),days) and not covered(r) and key(r.get('matchId')).isdigit():add('acta',match_key(r))
    def missed_results(days):
        for r in agenda:
            if recent(r,now.date(),days) and (not key(r.get('matchId')).isdigit() or match_key(r) not in finalids) and not CANCEL.search(str(r.get('status') or '')):
                if r.get('iso')==day and not (time_of(r) and now-time_of(r)>timedelta(minutes=150)):continue
                add('calendar',key(r['leagueId']))
    # Stale LIVE fixtures may disappear from the live view: recover their
    # official league calendar, at most once per 30 minutes per league.
    if mode in ('directe','cycle','continue') and not state.get('accessHold'):
        for lid in {key(r['leagueId']) for r in unresolved_live(docs) if not active_window(r,now)}:
            last=state.get('recoveryPollAt',{}).get(lid)
            try:due=not last or now-datetime.fromisoformat(last)>=timedelta(minutes=30)
            except (ValueError,TypeError):due=True
            if due:
                add('calendar',lid)
                if 'calendar:'+lid in state['pending']:state['pending']['calendar:'+lid]['recoverLive']=True
    if mode=='directe':
        if any(active_window(r,now) and (not key(r.get('matchId')).isdigit() or match_key(r) not in finalids) for r in agenda):add('live','all')
        for ident in sorted(live_incidence_targets(live,now,state.get('liveIncidenceFinals',{}))):
            add('live-acta',ident)
    elif mode=='flash':
        missing_acts(2)
        for ident in sorted(live_incidence_targets(live,now,state.get('liveIncidenceFinals',{}))):
            add('live-acta',ident)
    elif mode=='classificacions-live':
        for l in sorted(set(standings_due(results,state,now))|stale_standings_leagues(docs,now)):add('standings',l)
    elif mode=='stats-live':
        for l in ACTIVE_LEAGUES:
            if any(recent(r,now.date(),2) and covered(r) for r in byleague[l]) and state['statsFingerprints'].get(l)!=fingerprint(byleague[l]):add('stats',l)
    elif mode=='recover-pending':
        for r in agenda:
            at=time_of(r)
            if (at and timedelta(hours=3)<=now-at<=timedelta(days=2)
                    and (not key(r.get('matchId')).isdigit() or match_key(r) not in finalids)
                    and not CANCEL.search(str(r.get('status') or ''))):
                add('calendar',key(r['leagueId']))
                task=state['pending'].get('calendar:'+key(r['leagueId']))
                if task:task['hourlyRecovery']=True
    elif mode=='agenda':
        for l in ACTIVE_LEAGUES:add('calendar',l)
    elif mode in ('actes','weekend'):
        days=7 if mode=='weekend' else 15
        missed_results(days);missing_acts(days)
    elif mode=='classificacions':
        for l in ACTIVE_REGULAR:add('standings',l)
    elif mode=='retry-stats':
        for l in ACTIVE_LEAGUES:
            if any(f.get('task')=='stats:'+l for f in state.get('failed',[])):add('stats',l,force=True)
    elif mode=='jugadors':
        for l in ACTIVE_LEAGUES:
            if state['statsFingerprints'].get(l)!=fingerprint(byleague[l]) or state.get('statsMissingColumns',{}).get(l):add('stats',l)
        if now.weekday()==0:
            roster_keys={(key(r['leagueId']),key(r['teamId'])) for r in docs['plantilles']['rows']}
            for r in docs['clubs']['rows']:
                l,t=key(r['leagueId']),key(r.get('teamId'))
                if t.isdigit():add('roster',l+':'+t)
                elif l in CUPS:add('teams',l)
        missing_acts(15)
    elif mode=='cycle':
        # Complete refresh of all calendars and missing acts plus stale rankings.
        # Network execution remains separately gated by accessHold.
        for l in ACTIVE_LEAGUES:add('calendar',l)
        missing_acts(15)
        for l in ACTIVE_REGULAR:add('standings',l)
        for l in ACTIVE_LEAGUES:add('stats',l)
        for r in docs['clubs']['rows']:
            l,t=key(r['leagueId']),key(r.get('teamId'))
            if not t.isdigit() and l in CUPS:add('teams',l)
            elif t.isdigit() and (l,t) not in {(key(x['leagueId']),key(x['teamId'])) for x in docs['plantilles']['rows']}:add('roster',l+':'+t)
    elif mode!='continue':raise ValueError('Unknown RFEP mode '+mode)
    # Recover genuinely failed historical tasks at later nightly checkpoints,
    # even if a match is too old for the normal recent-match window.
    if mode in ('jugadors','actes','weekend'):
        for f in state.get('failed',[]):
            kind,sep,ident=str(f.get('task','')).partition(':')
            if sep and kind in ('acta','calendar','standings','stats','teams','roster') and ident.split(':')[0] in ACTIVE_LEAGUES:
                add(kind,ident)
    # A chained/nightly block must give way to a due live poll, but not poll
    # more often just because historical work is chained.
    window=any(active_window(r,now) and (not key(r.get('matchId')).isdigit() or match_key(r) not in finalids) for r in agenda)
    if mode in ('cycle','continue'):
        last=state.get('livePollAt')
        try:due=not last or now-datetime.fromisoformat(last)>=timedelta(minutes=10)
        except (ValueError,TypeError):due=True
        if window and due:add('live','all')
    if not window:state['pending'].pop('live:all',None)
    final_captures=state.get('liveIncidenceFinals',{})
    current_live=live_incidence_targets(live,now,final_captures)
    if final_captures:
        current_ids={match_key(row) for row in live if active_window(row,now)}
        state['liveIncidenceFinals']={ident: at for ident,at in final_captures.items() if ident in current_ids}
    for k,t in list(state['pending'].items()):
        if t['kind']=='live-acta' and t['id'] not in current_live:state['pending'].pop(k)
    if not state.get('accessHold'):
        if mode in DAILY_MODES and now.hour>=DAILY_MODES[mode]:state.setdefault('completedSlots',{})[mode]=day
        if mode in ('flash','classificacions-live','stats-live'):state.setdefault('plannedAt',{})[mode]=now.isoformat()
    return state

POSTMATCH_KINDS=frozenset(('acta','standings','stats'))
def recent_postmatch(r,now):
    if key(r.get('leagueId')) not in ACTIVE_LEAGUES or not key(r.get('matchId')).isdigit() or not scores(r) or not FINAL.search(key(r.get('status'))):
        return False
    try:
        seen=datetime.fromisoformat(key(r.get('scoreUpdatedAt') or r.get('finalDetectedAt')).replace('Z','+00:00'))
    except (ValueError,TypeError):
        return False
    return bool(seen.tzinfo and timedelta(0)<=now-seen<=timedelta(minutes=45 if os.environ.get('ZONAOK_HE_SCHEDULED_POSTMATCH')=='1' else 10))

def plan_postmatch(docs,state,now):
    """Queue recent finals and retry delayed partial rankings after a later checkpoint."""
    prune_paused(state)
    state['pending']={k:v for k,v in state['pending'].items() if v['kind'] in POSTMATCH_KINDS}
    if state.get('accessHold'):return state
    known=set(state['pending'])
    recent=[r for r in docs['resultats']['rows'] if recent_postmatch(r,now)]
    ids={match_key(r) for r in recent}
    leagues={key(r['leagueId']) for r in recent}|stale_standings_leagues(docs,now)
    # A structurally partial official table is retried once a later 15-minute
    # checkpoint has elapsed, even after its final leaves the live post-match window.
    for failure in state.get('failed',[]):
        task=key(failure.get('task'))
        if not task.startswith('stats:') or not key(failure.get('error')).startswith('Partial ranking:'):
            continue
        lid=task.split(':',1)[1]
        if not task_enabled('stats',lid):
            continue
        try:
            failed_at=datetime.fromisoformat(key(failure.get('at')).replace('Z','+00:00'))
        except (ValueError,TypeError):
            continue
        if failed_at.tzinfo and now-failed_at>=timedelta(minutes=1):
            leagues.add(lid)
            retry_at=(failed_at+timedelta(minutes=1)).isoformat()
            queued=state['pending'].setdefault(task,{'kind':'stats','id':lid,'attempts':0,'queuedAt':now.isoformat()})
            queued['retryAfter']=retry_at
    if recent:
        for mode in ('flash','stats-live'):
            plan(mode,docs,state,now)
    if leagues:plan('classificacions-live',docs,state,now)
    state['pending']={k:v for k,v in state['pending'].items()
        if v['kind'] in POSTMATCH_KINDS and (k in known
            or (v['kind']=='acta' and v['id'] in ids)
            or (v['kind'] in ('standings','stats') and v['id'] in leagues))}
    return state

def next_task(state):
    if state.get('accessHold'):return None
    now=datetime.now(MADRID)
    def ready(v):
        try:return not v.get('retryAfter') or now>=datetime.fromisoformat(v['retryAfter'])
        except (ValueError,TypeError):return False
    candidates=[(k,v) for k,v in state['pending'].items() if v['attempts']<MAX_ATTEMPTS and task_enabled(v['kind'],v['id']) and ready(v)]
    return min(candidates,key=lambda kv:((1.5 if kv[1]['kind']=='calendar' and kv[1].get('recoverLive') else 1.8 if kv[1]['kind']=='standings' else PRIORITY[kv[1]['kind']]),kv[1]['attempts'],kv[1]['queuedAt'],kv[0])) if candidates else None
