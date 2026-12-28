#!/usr/bin/env python3
"""Read only exact published agenda revisions, then discard obsolete changes."""
import argparse
import json
import re
import subprocess
import tempfile
from collections import Counter
from datetime import datetime, timezone, timedelta
from pathlib import Path
from zonaok_push_events import detect, identity, norm, EXCLUDED, LIVE, FINAL, valid_score
from zonaok_push_rfep import events as he_events, fixture_id, EXCLUDED_RE, FINAL_RE, LIVE_RE
from auto_he_plan import ACTIVE_LEAGUES

def git(*args):
    return subprocess.check_output(['git',*args],text=True).strip()

def snapshot(sha,path):
    return json.loads(git('show',f'{sha}:{path}'))

def playable(row, fed):
    if row.get('time')=='00:00' or valid_score(row):
        return False
    if fed=='HE':
        status=norm(row.get('status'))
        return (str(row.get('leagueId')) in ACTIVE_LEAGUES
                and row.get('scheduleConfirmed') is not False
                and not row.get('dateProvisional') and not row.get('timeProvisional')
                and not any(p.search(status) for p in (EXCLUDED_RE,FINAL_RE,LIVE_RE)))
    status=norm(row.get('status'))
    return not EXCLUDED.search(status) and status not in LIVE|FINAL

def keep_current(events, rows, fed, now):
    from zoneinfo import ZoneInfo
    out=[]
    for event in events:
        if event.get('event')!='scheduleChange':continue
        f=event['fixture']
        candidates=[r for r in rows if identity(r)==identity(f)]
        if len(candidates)!=1:continue
        row=candidates[0]
        if not playable(row,fed):continue
        if any(f.get(k) and row.get(k) and str(f[k])!=str(row[k]) for k in ('leagueId','matchId')):continue
        if fed=='HE' and (not fixture_id(row) or fixture_id(row)!=f.get('internalId')):continue
        try:
            kickoff=datetime.fromisoformat(row['iso']+'T'+row['time']).replace(tzinfo=ZoneInfo('Europe/Madrid'))
        except (ValueError,KeyError,TypeError):
            continue
        if kickoff<=now:continue
        out.append(event)
    return list({e['eventId']:e for e in out}.values())

def prepare(fed,before,after,current,now):
    if fed=='HC':
        raw=before.get('sources',{}).get('agenda',{}).get('capturedAt')
        since=datetime.fromisoformat(raw.replace('Z','+00:00')) if raw else datetime(2026,7,1,tzinfo=timezone.utc)
        candidates=detect(before,after,since=since,now=now,source='agenda')
        rows=current['matches']
    else:
        def eligible(d):
            counts=Counter(fixture_id(r) for r in d['rows'])
            return {**d,'rows':[r for r in d['rows'] if fixture_id(r) and counts[fixture_id(r)]==1 and playable(r,'HE')]}
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)
            for name,data in [('before',eligible(before)),('after',eligible(after)),('live',{'source':'RFEP','rows':[]})]:
                (p/name).write_text(json.dumps(data))
            candidates=he_events(p/'after',p/'live',before_agenda_path=p/'before',now=now)
        rows=current['rows']
    return {'schema':'zonaok-push-event-batch-v1','season':'2026/2027','events':keep_current(candidates,rows,fed,now)}

def publication_plan(previous, deployed, now):
    """Plan fresh exact HC revisions after successful Pages publication.
    This is read-only: the existing agenda-only workflow performs delivery.
    """
    from zonaok_push_outbox import NOTIFICATION_TTL
    path = 'zonaok-tots-partits.json'
    subprocess.run(['git', 'merge-base', '--is-ancestor', previous, deployed], check=True)
    current = snapshot(deployed, path)
    result = []
    commits = git('log', '--first-parent', '--reverse', '--format=%H',
                  f'{previous}..{deployed}', '--', path).splitlines()
    for after in commits:
        before = git('rev-parse', after + '^')
        batch = prepare('HC', snapshot(before,path), snapshot(after,path), current, now)
        fresh = []
        for event in batch['events']:
            observed = datetime.fromisoformat(event['observedAt'].replace('Z','+00:00'))
            if now - NOTIFICATION_TTL < observed <= now:
                fresh.append(event['eventId'])
        if fresh:
            result.append({'before': before, 'after': after, 'events': fresh})
    return result

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--federation',choices=['HC','HE'],required=True)
    p.add_argument('--before',required=True)
    p.add_argument('--after',required=True)
    p.add_argument('--output',type=Path,required=True)
    p.add_argument('--has-events',action='store_true')
    p.add_argument('--publication-plan',action='store_true',help='Read-only plan for newly deployed HC revisions')
    a=p.parse_args()
    if not all(re.fullmatch(r'[0-9a-f]{40}',v) for v in (a.before,a.after)):
        raise ValueError('invalid revision')
    if a.publication_plan:
        if a.federation != 'HC': raise ValueError('publication plan supports HC only')
        plan=publication_plan(a.before,a.after,datetime.now(timezone.utc))
        a.output.write_text(json.dumps(plan))
        print(f'HC: {sum(len(x["events"]) for x in plan)} fresh agenda changes after publication')
        return 0
    if git('rev-parse',a.after+'^')!=a.before:raise ValueError('not successive commits')
    subprocess.run(['git','merge-base','--is-ancestor',a.after,'origin/main'],check=True)
    path='zonaok-tots-partits.json' if a.federation=='HC' else 'esp/agenda.json'
    batch=prepare(a.federation,snapshot(a.before,path),snapshot(a.after,path),snapshot('origin/main',path),datetime.now(timezone.utc))
    a.output.write_text(json.dumps(batch,ensure_ascii=False))
    print(f'{a.federation}: {len(batch["events"])} scheduleChange events')
    return 3 if a.has_events and not batch['events'] else 0

if __name__=='__main__':raise SystemExit(main())
