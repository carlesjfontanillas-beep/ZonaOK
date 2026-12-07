#!/usr/bin/env python3
"""Night-only coordinator. No federation access: dispatch existing bounded workers."""
import argparse
import json
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zonaok_match_cycle import MADRID, sport_window, runs, dispatch

TASKS = {
    'he-agenda': (10, False), 'he-actes': (10, False),
    'he-jugadors': (10, False), 'he-classificacions': (10, False),
    'hc-actes': (15, False), 'hc-jugadors': (23, False),
    'hc-classificacions': (13, False), 'hc-agenda': (41, True),
}
EARLY = ('he-agenda','he-actes','he-jugadors','he-classificacions',
         'hc-actes','hc-jugadors','hc-classificacions')
LATE = ('hc-agenda','hc-actes','hc-classificacions','hc-jugadors')
IMPORTS = ('zonaok-hc-import-live.yml','zonaok-he-auto.yml',
           'zonaok-hc-data.yml','zonaok-he-data.yml','zonaok-push-events.yml',
           'zonaok-auto-agenda.yml','zonaok-auto-actes.yml',
           'zonaok-actes-live.yml','zonaok-classificacions-auto.yml','jugadors-public.yml')

def utcnow():
    return datetime.now(timezone.utc)

def permitted(now, minutes, agenda=False, check_active=False, window=sport_window):
    local = now.astimezone(MADRID)
    deadline = local.replace(hour=6, minute=0, second=0, microsecond=0)
    if not 2 <= local.hour < 6 or local + timedelta(minutes=minutes) > deadline:
        return False
    if agenda and local.hour != 5:
        return False
    if Path('.github/zonaok-directe-only').exists():
        return False
    try:
        # Keep priority for either federation throughout the proposed bounded block.
        if any(window(sport, t) for sport in ('hc','he')
               for t in (now, now + timedelta(minutes=minutes))):
            return False
        if check_active and any(r.get('status') != 'completed'
                                for w in IMPORTS for r in runs(w)):
            return False
    except Exception as exc:
        print(f'::warning::Nocturn: control no verificable: {exc}', flush=True)
        return False
    return True

def choose_stage(now, cron='', requested='auto'):
    local = now.astimezone(MADRID)
    if requested == 'dry-run':
        return 'none'
    if requested in ('early','late'):
        return requested if (2 <= local.hour < 5 if requested=='early' else local.hour==5) else 'none'
    # Four UTC slots cover CET/CEST; only the intended local slot runs.
    try:
        hour = int(cron.split()[1])
        target = (hour + int(local.utcoffset().total_seconds() // 3600)) % 24
    except (ValueError, IndexError, AttributeError):
        return 'none'
    # During autumn's repeated hour, run only the second 02:00.
    if local.hour == 2 and local.fold == 0 and local.replace(fold=1).utcoffset()!=local.utcoffset():
        return 'none'
    if target == 2 and 2 <= local.hour < 5:
        return 'early'
    if target == 5 and local.hour == 5:
        return 'late'
    return 'none'

def set_output(key, value):
    out = os.environ.get('GITHUB_OUTPUT')
    if out:
        with open(out,'a') as f:
            print(f'{key}={value}',file=f)

def coordinate(stage):
    token = os.environ['GITHUB_RUN_ID']+'-'+os.environ.get('GITHUB_RUN_ATTEMPT','1')
    report = {}
    failures = False
    stage_end = 5 if stage=='early' else 6
    for task in EARLY if stage=='early' else LATE:
        now = utcnow()
        local = now.astimezone(MADRID)
        minutes, agenda = TASKS[task]
        end = local.replace(hour=stage_end,minute=0,second=0,microsecond=0)
        if local + timedelta(minutes=minutes) > end or not permitted(now,minutes,agenda,True):
            report[task] = 'deferred'
            continue
        workflow = 'zonaok-nocturn-'+task+'.yml'
        ticket = token+'-'+task
        if any(r.get('status')!='completed' for r in runs(workflow)):
            report[task]='already-active'
            # Never start another importer while the previous one is active.
            failures=True
            break
        dispatch(workflow,{'ticket':ticket})
        run_id = None
        visible_by = time.monotonic()+120
        while time.monotonic()<visible_by:
            found=[r for r in runs(workflow) if ticket in str(r.get('display_title',''))]
            if len(found)==1:
                run_id=found[0]['id'];break
            if len(found)>1:
                break
            time.sleep(8)
        if run_id is None:
            report[task]='unconfirmed-dispatch';failures=True;break
        # The child has its own hard timeout; never overlap if status is unknown.
        wait_by = time.monotonic()+(minutes+4)*60
        while time.monotonic()<wait_by:
            found=[r for r in runs(workflow) if r.get('id')==run_id]
            if found and found[0].get('status')=='completed':
                report[task]=found[0].get('conclusion','unknown')
                if report[task]!='success':failures=True
                break
            time.sleep(12)
        else:
            report[task]='still-active-or-unconfirmed';failures=True;break
    print(json.dumps(report,ensure_ascii=False),flush=True)
    summary=os.environ.get('GITHUB_STEP_SUMMARY')
    if summary:
        with open(summary,'a') as f:
            print('## ZonaOK Nocturn\n',file=f)
            for k,v in report.items():print(f'- {k}: {v}',file=f)
    return 1 if failures else 0

def main():
    p=argparse.ArgumentParser()
    p.add_argument('action',choices=['check','gate','stage','coordinate'])
    p.add_argument('--minutes',type=int,default=10)
    p.add_argument('--agenda',action='store_true')
    p.add_argument('--stage',choices=['auto','dry-run','early','late'],default='auto')
    p.add_argument('--cron',default='')
    args=p.parse_args()
    if args.action=='stage':
        stage=choose_stage(utcnow(),args.cron,args.stage)
        print('Etapa:',stage);set_output('stage',stage);return 0
    if args.action=='coordinate':
        if args.stage not in ('early','late'):return 2
        return coordinate(args.stage)
    ok=permitted(utcnow(),args.minutes,args.agenda,args.action=='gate')
    print('Nocturn autoritzat:',ok)
    if args.action=='gate':
        set_output('run',str(ok).lower());return 0
    return 0 if ok else 1

if __name__=='__main__':
    raise SystemExit(main())
