#!/usr/bin/env python3
"""Night-only coordinator. No federation access: dispatch existing bounded workers."""
import argparse
import json
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zonaok_match_cycle import MADRID, sport_window, sport_phase, he_access_held, runs, dispatch, api, timestamp

TASKS = {
    'he-agenda': (10, False), 'he-actes': (10, False),
    'he-jugadors': (10, False), 'he-classificacions': (10, False),
    'hc-actes': (15, False), 'hc-jugadors': (23, False),
    'hc-classificacions': (13, False), 'hc-agenda': (41, True),
    'ws-dades': (50, False),
}
EARLY = ('he-agenda','he-actes','he-jugadors','he-classificacions',
         'hc-actes','hc-jugadors','hc-classificacions','ws-dades')
LATE = ('hc-agenda','hc-actes','hc-classificacions','hc-jugadors','ws-dades')
IMPORTS = ('zonaok-hc-import-live.yml','zonaok-he-auto.yml',
           'zonaok-hc-data.yml','zonaok-he-data.yml','zonaok-push-events.yml',
           'zonaok-auto-agenda.yml','zonaok-auto-actes.yml',
           'zonaok-actes-live.yml','zonaok-classificacions-auto.yml','jugadors-public.yml')

def utcnow():
    return datetime.now(timezone.utc)

def permitted(now, minutes, agenda=False, check_active=False, window=sport_window, sport='all'):
    local = now.astimezone(MADRID)
    deadline = local.replace(hour=6, minute=0, second=0, microsecond=0)
    if not 2 <= local.hour < 6 or local + timedelta(minutes=minutes) > deadline:
        return False
    if agenda and local.hour != 5:
        return False
    if Path('.github/zonaok-directe-only').exists():
        return False
    try:
        # Only the same federation's live imports share the night worker's data.
        lanes = ('hc','he','ws') if sport == 'all' else (sport,)
        imports = IMPORTS if sport == 'all' else tuple(w for w in IMPORTS if w in (
            ('zonaok-he-auto.yml','zonaok-he-data.yml') if sport == 'he' else
            ('zonaok-hc-import-live.yml','zonaok-hc-data.yml','zonaok-auto-agenda.yml',
             'zonaok-auto-actes.yml','zonaok-actes-live.yml','zonaok-classificacions-auto.yml','jugadors-public.yml')))
        if sport == 'ws':
            imports = ('zonaok-ws-import-live.yml','zonaok-ws-dades.yml')
            # Missing or malformed official agenda cannot authorize bulk work.
            from sys import path as module_path
            module_path.insert(0,'worldskate')
            from push_production import read
            read(Path('ws/agenda.json'))
        if any(window(lane, t) for lane in lanes
               for t in (now, now + timedelta(minutes=minutes))):
            return False
        if check_active and any(r.get('status') != 'completed'
                                for w in imports for r in runs(w)):
            return False
    except Exception as exc:
        print(f'::warning::Nocturn: control no verificable: {exc}', flush=True)
        return False
    return True

def choose_stage(now, cron='', requested='auto'):
    local = now.astimezone(MADRID)
    if requested == 'dry-run':
        return 'none'
    if requested == 'recover':
        if local.hour==2 and local.fold==0 and local.replace(fold=1).utcoffset()!=local.utcoffset():return 'none'
        return 'early' if 2<=local.hour<5 else ('late' if local.hour==5 else 'none')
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

COORDINATOR='zonaok-nocturn-coordinador.yml'

def night_prefix(now,stage):
    return now.astimezone(MADRID).date().isoformat()+'-'+stage+'-'

def child_history(task,stage,now):
    prefix=night_prefix(now,stage)
    workflow='zonaok-nocturn-'+task+'.yml'
    return [r for r in runs(workflow) if prefix in str(r.get('display_title',''))]

def child_completed(run):
    if run.get('conclusion')!='success':return False
    # A green guard with the actual worker skipped is not completion.
    jobs=api(f"actions/runs/{run['id']}/jobs?filter=latest&per_page=100")['jobs']
    for job in jobs:
        if job.get('conclusion') != 'success' or str(job.get('name','')).lower() == 'guard':
            continue
        steps = job.get('steps') or []
        # WS recovery can legitimately have no eligible work, but a skipped
        # queue check means that the mode guard deferred the entire turn.
        checks = [s for s in steps if s.get('name') == 'Check pending work']
        if checks and not any(s.get('conclusion') == 'success' for s in checks):
            continue
        return True
    return False

def task_state(task,stage,now):
    history=child_history(task,stage,now)
    if any(r.get('status')!='completed' for r in history):return 'active'
    if any(child_completed(r) for r in history):return 'done'
    if any(r.get('conclusion') in ('startup_failure','action_required') for r in history):return 'structural-failure'
    if len(history)>=2:return 'retry-limit'
    if history:
        stamp=timestamp(history[0].get('updated_at') or history[0].get('created_at'))
        if not stamp or now-stamp<timedelta(minutes=12):return 'cooldown'
    return 'due'

def fits(task,stage,now):
    local=now.astimezone(MADRID)
    end=local.replace(hour=5 if stage=='early' else 6,minute=0,second=0,microsecond=0)
    minutes,agenda=TASKS[task]
    return local+timedelta(minutes=minutes)<=end and permitted(now,minutes,agenda,True,sport=task.split('-')[0])

def stage_tasks(stage, sport='all'):
    return tuple(t for t in (EARLY if stage=='early' else LATE) if sport=='all' or t.startswith(sport+'-'))

def recover(now, sport='all'):
    coordinator = COORDINATOR if sport=='all' else f'zonaok-nocturn-{sport}-coordinador.yml'
    stage=choose_stage(now,requested='recover')
    if stage=='none':
        print('Rescat nocturn: fora de finestra; cap importació',flush=True)
        return 0
    # Ignore obsolete waiting records, never ignore a running coordinator.
    def blocks(run):
        status = run.get('status')
        if status == 'completed':
            return False
        if status not in ('queued', 'pending', 'requested', 'waiting'):
            return True
        stamp = timestamp(run.get('updated_at') or run.get('created_at'))
        return not stamp or now - stamp <= timedelta(minutes=15)
    if any(blocks(r) for r in runs(coordinator)):
        print('Rescat nocturn: coordinador actiu o en cua; no es duplica',flush=True)
        return 0
    for task in stage_tasks(stage, sport):
        if task.startswith('he-') and he_access_held():continue
        state=task_state(task,stage,now)
        if state=='due' and fits(task,stage,now):
            dispatch(coordinator,{'stage':stage})
            print('Rescat nocturn sol·licitat:',stage,task,flush=True)
            return 0
        print('Rescat nocturn:',task,state,flush=True)
    print('Rescat nocturn: cap torn executable pendent',flush=True)
    return 0

def coordinate(stage, sport='all'):
    token = night_prefix(utcnow(),stage)+os.environ['GITHUB_RUN_ID']+'-'+os.environ.get('GITHUB_RUN_ATTEMPT','1')
    report = {}
    failures = False
    stage_end = 5 if stage=='early' else 6
    for task in stage_tasks(stage, sport):
        now = utcnow()
        local = now.astimezone(MADRID)
        minutes, agenda = TASKS[task]
        end = local.replace(hour=stage_end,minute=0,second=0,microsecond=0)
        state=task_state(task,stage,now)
        if state=='done':
            report[task]='already-completed';continue
        if state=='active':
            report[task]='already-active';failures=True;break
        if state in ('cooldown','retry-limit','structural-failure'):
            report[task]=state;failures=True;continue
        if task.startswith('he-') and he_access_held():
            report[task]='access-hold';continue
        if local + timedelta(minutes=minutes) > end or not permitted(now,minutes,agenda,True,sport=task.split('-')[0]):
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
                if report[task]=='success' and not child_completed(found[0]):report[task]='guard-skipped'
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
    p.add_argument('action',choices=['check','gate','stage','coordinate','recover'])
    p.add_argument('--minutes',type=int,default=10)
    p.add_argument('--agenda',action='store_true')
    p.add_argument('--stage',choices=['auto','dry-run','early','late','recover'],default='auto')
    p.add_argument('--cron',default='')
    p.add_argument('--sport',choices=['all','hc','he','ws'],default='all')
    args=p.parse_args()
    if args.action=='recover':return recover(utcnow(),args.sport)
    if args.action=='stage':
        stage=choose_stage(utcnow(),args.cron,args.stage)
        print('Etapa:',stage);set_output('stage',stage);return 0
    if args.action=='coordinate':
        if args.stage not in ('early','late'):return 2
        return coordinate(args.stage,args.sport)
    ok=permitted(utcnow(),args.minutes,args.agenda,args.action=='gate',sport=args.sport)
    print('Nocturn autoritzat:',ok)
    if args.action=='gate':
        set_output('run',str(ok).lower());return 0
    return 0 if ok else 1

if __name__=='__main__':
    raise SystemExit(main())
