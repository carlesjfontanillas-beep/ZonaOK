#!/usr/bin/env python3
"""Prioritat de finals del dia, només competicions afectades. No escriu dades."""
from datetime import datetime,timedelta,timezone
from zoneinfo import ZoneInfo
import re, json, unicodedata
from pathlib import Path
MADRID=ZoneInfo('Europe/Madrid')
FINAL=re.compile(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME|ACTA TANCADA|ACTA CERRADA)\b',re.I)
def norm(s):
    return re.sub(r'[^A-Z0-9]+',' ',''.join(c for c in unicodedata.normalize('NFD',str(s or '')) if unicodedata.category(c)!='Mn').upper()).strip()
def stamp(v):
    try:
        d=datetime.fromisoformat(str(v or '').replace('Z','+00:00'))
        return d.astimezone(timezone.utc) if d.tzinfo else None
    except (ValueError,TypeError):return None
def just_finished(r,now):
    if not FINAL.search(norm(r.get('status'))) or not all(type(r.get(k)) is int and r[k]>=0 for k in ('homeScore','awayScore')):return False
    observed=stamp(r.get('finalDetectedAt'))
    if not observed:return False
    return timedelta(0)<=now-observed<=timedelta(minutes=10)

def current_final(r,now):
    if not FINAL.search(norm(r.get('status'))) or not all(type(r.get(k)) is int and r[k]>=0 for k in ('homeScore','awayScore')):return False
    try:kickoff=datetime.strptime(str(r.get('iso'))+' '+str(r.get('time')),'%Y-%m-%d %H:%M').replace(tzinfo=MADRID)
    except (ValueError,TypeError):return False
    local=now.astimezone(MADRID)
    # Recovered missing results explicitly recorded by the daily Agenda
    # remain eligible within the seven-day recovery window.
    recovery=stamp(r.get('agendaRecoveredAt'))
    if recovery and recovery<=now and local.date()-timedelta(days=7)<=kickoff.date()<local.date():
        return True
    return kickoff<=local and (kickoff.date()==local.date() or (kickoff.date()==local.date()-timedelta(days=1) and kickoff.hour>=20 and local.hour<4))
def recent_acta_final(r,now):
    """Explicit finals remain eligible throughout the seven-day recovery window."""
    if norm(r.get('competition')).startswith('OK LIGA') or r.get('actaState')=='administrative':return False
    if re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL',norm(r.get('status'))):return False
    if current_final(r,now):return True
    local=now.astimezone(MADRID)
    if FINAL.search(norm(r.get('status'))) and all(type(r.get(k)) is int and r[k]>=0 for k in ('homeScore','awayScore')):
        try:
            kickoff=datetime.strptime(str(r.get('iso'))+' '+str(r.get('time')),'%Y-%m-%d %H:%M').replace(tzinfo=MADRID)
            if local.date()-timedelta(days=7)<=kickoff.date()<=local.date() and kickoff<=local:return True
        except (ValueError,TypeError):
            pass
    if r.get('iso')!=(now.astimezone(MADRID).date()-timedelta(days=1)).isoformat():return False
    if re.search(r'EN JOC|EN DIRECTE|EN DIRECTO|LIVE|PLAYING|PRIMERA PART|SEGONA PART|DESCANS',norm(r.get('status'))):return False
    return all(type(r.get(k)) is int and r[k]>=0 for k in ('homeScore','awayScore'))

def postmatch_recovery_window(rows,now):
    """Extra HC repair is a post-match window, not a 24h source poll."""
    local=now.astimezone(MADRID)
    if not 6 <= local.hour < 23:
        return False
    for r in rows:
        if str(r.get('source') or '').strip().upper() in ('HE','WS') or not recent_acta_final(r,now):
            continue
        try:
            kickoff=datetime.strptime(str(r.get('iso'))+' '+str(r.get('time')),'%Y-%m-%d %H:%M').replace(tzinfo=MADRID)
        except (ValueError,TypeError):
            continue
        if not timedelta(0) <= local-kickoff <= timedelta(days=2):continue
        final=stamp(r.get('finalDetectedAt'))
        # A recently confirmed late result also opens the daytime repair window.
        if local-kickoff <= timedelta(hours=16) or (final and timedelta(0)<=now-final<=timedelta(hours=3)):
            return True
    return False

def live_acta_eligible(r,now):
    """A verified final is eligible immediately; never delay an acta artificially."""
    return current_final(r,now) and recent_acta_final(r,now)

def live_acta_pending(r,now):
    return live_acta_eligible(r,now) and r.get('actaState')!='available'

def acta_retry_due(entry,now):
    if entry.get('failures',0)<2:return True
    last=stamp(entry.get('lastAttemptAt'))
    failures=entry.get('failures',0)
    reason=str(entry.get('reason') or '').strip().lower()
    # Keep recoverable source failures eligible during the seven-day window.
    # After repeated failures back off, but do not defer these until tomorrow.
    delay=timedelta(hours=24)
    if reason in ('timeout','timeouterror','connectionerror','connectionreseterror'):
        delay=timedelta(minutes=30) if failures<4 else timedelta(hours=2)
    elif reason in ('incomplete_or_changed_roster','summary_empty','official_empty','official_unavailable'):
        delay=timedelta(hours=2 if failures<4 else 4)
    return not last or now-last>=delay

def acta_retry_record(previous,diagnostic,now):
    if diagnostic.get('status')=='verified':return {}
    return {'failures':previous.get('failures',0)+1,'lastAttemptAt':now.isoformat(),
            'reason':diagnostic.get('reason','unverified'),'status':'pending-source'}

def live_acta_priority(r,now,previous_attempt=''):
    # New finals first, then rotate pending work by oldest attempt.
    return (0 if just_finished(r,now) else 1,previous_attempt)

def group_behind_results(group, fixtures):
    """Known official finals establish minimum PJ/GF/GC, not recalculated standings."""
    teams={norm(t.get('team')):t for t in group.get('standings',[]) if isinstance(t,dict)}
    totals={}
    seen=set()
    for r in fixtures:
        if not FINAL.search(norm(r.get('status'))) or norm(r.get('competition'))!=norm(group.get('name')):continue
        if r.get('leagueId') and str(r['leagueId'])!=str(group.get('leagueId')):continue
        home,away=norm(r.get('home')),norm(r.get('away'))
        if home not in teams or away not in teams or home==away:continue
        a,b=r.get('homeScore'),r.get('awayScore')
        if type(a) is not int or type(b) is not int or min(a,b)<0:continue
        ident=(r.get('iso'),r.get('time'),home,away)
        if ident in seen:continue
        seen.add(ident)
        for t,gf,ga in ((home,a,b),(away,b,a)):
            v=totals.setdefault(t,[0,0,0]);v[0]+=1;v[1]+=gf;v[2]+=ga
    for team,expected in totals.items():
        row=teams[team]
        try:actual=[int(row[k]) for k in ('played','gf','ga')]
        except (ValueError,TypeError,KeyError):continue
        if any(a<b for a,b in zip(actual,expected)):return True
    return False

def targets(fixtures,standings,now=None,*,include_yesterday=False):
    now=now or datetime.now(timezone.utc)
    groups=standings.get('competitions',{})
    output={}
    local=now.astimezone(MADRID)
    yesterday=local.date()-timedelta(days=1)
    yesterday_end=datetime.combine(yesterday,datetime.max.time(),tzinfo=MADRID)
    for r in fixtures.get('matches',[]):
        if not isinstance(r,dict):continue
        eligible=current_final(r,now)
        if not eligible and include_yesterday and r.get('iso')==yesterday.isoformat():
            eligible=current_final(r,yesterday_end)
        official_update=stamp(r.get('scoreUpdatedAt')) if r.get('scoreSource')=='FECAPA:acta_oficial' else None
        if official_update and timedelta(0)<=now-official_update<=timedelta(days=7) and recent_acta_final(r,now):eligible=True
        # A confirmed historical final can still prove a table is behind.
        # Do not broaden ordinary live polling without positive standings evidence.
        if not eligible and include_yesterday and recent_acta_final(r,now):
            eligible=any(isinstance(g,dict)
                and norm(g.get('name'))==norm(r.get('competition'))
                and (not r.get('leagueId') or str(g.get('leagueId'))==str(r['leagueId']))
                and group_behind_results(g,fixtures.get('matches',[]))
                for g in groups.values())
        if not eligible:continue
        observed=official_update or stamp(r.get('finalDetectedAt') or r.get('actaCheckedAt') or r.get('lastDirecteAt') or r.get('scoreUpdatedAt'))
        if not observed or observed>now:continue
        lid=str(r.get('leagueId') or '')
        exact=[(k,g) for k,g in groups.items() if isinstance(g,dict) and norm(g.get('name'))==norm(r.get('competition')) and (not lid or str(g.get('leagueId'))==lid)]
        if not lid:
            # Infer only from an exact, unique official group and both full names.
            exact=[(k,g) for k,g in exact if {norm(r.get('home')),norm(r.get('away'))} <= {norm(t.get('team')) for t in g.get('standings',[]) if isinstance(t,dict)}]
            lids={str(g.get('leagueId') or '') for _,g in exact}
            if len(lids)!=1:continue
            lid=next(iter(lids))
        if not re.fullmatch(r'\d{4,6}',lid):continue
        matching=exact or [(k,g) for k,g in groups.items() if isinstance(g,dict) and str(g.get('leagueId'))==lid]
        if matching and all((stamp(g.get('standingsAt') or g.get('capturedAt')) or datetime.min.replace(tzinfo=timezone.utc))>=observed and not group_behind_results(g,fixtures.get('matches',[])) for _,g in matching):continue
        names={norm(g.get('name')) for _,g in exact if norm(g.get('name'))}
        if lid not in output:output[lid]=names or None
        elif output[lid] is not None:
            output[lid]=output[lid]|names if names else None
    return output
def read_targets(*,include_yesterday=False):
    return targets(json.loads(Path('zonaok-tots-partits.json').read_text()),json.loads(Path('zonaok-classificacions.json').read_text()),include_yesterday=include_yesterday)
def main():
    result=read_targets()
    print(json.dumps({k:sorted(v) if v is not None else None for k,v in result.items()},ensure_ascii=False))
if __name__=='__main__':main()
