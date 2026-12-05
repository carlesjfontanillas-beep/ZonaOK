#!/usr/bin/env python3
"""Superviseix els fluxos i recupera execucions de push encallades."""
import json,re,subprocess,sys
from datetime import datetime,timezone
from pathlib import Path
from zonaok_schedule_gate import directe_followup_count,push_window_count,read_matches,MADRID,agenda_window
from zonaok_live_finals import recent_acta_final,read_targets
from zonaok_push_rfep import gate as he_push_gate

WORKFLOWS={
 'zonaok-auto-directe.yml':['scope=fast','publish=true'],
 'zonaok-push-events.yml':['test_scenario=scheduled_now'],
 'zonaok-actes-live.yml':[],
 'zonaok-classificacions-auto.yml':['scope=live','publish=true'],
 'zonaok-auto-agenda.yml':['scope=daily','publish=true'],
 'zonaok-auto-actes.yml':['scope=full','publish=true'],
 'jugadors-public.yml':['mode=retry'],
 'zonaok-equivalencies-fecapa.yml':[],
 'zonaok-push-plan-inicial.yml':[],
}
FAIL={'failure','cancelled','timed_out','startup_failure','action_required','stale'}
PUSH='zonaok-push-events.yml'
PUSH_STALL_SECONDS=20*60
def retry_args(workflow,run):
    if workflow=='zonaok-classificacions-auto.yml' and run.get('displayTitle')=='Classificacions repàs nocturn':
        return ['scope=fast','limit=50','publish=true']
    if workflow!=PUSH:return WORKFLOWS[workflow]
    title=run.get('displayTitle','')
    # Only genuine events may be retried. Never replay fictitious notifications.
    if re.match(r'^ZonaOK Push (empty|barca_nc)( |$)',title):return None
    m=re.fullmatch(r'ZonaOK Push production (agenda|directe) ([0-9a-f]{40}) ([0-9a-f]{40})',title)
    if m:
        source,before,after=m.groups()
        return ['test_scenario=production','event_source='+source,'before_sha='+before,'after_sha='+after]
    # Legacy run names did not record their input; run the live schedule safely.
    return WORKFLOWS[PUSH]

def age_seconds(run,now):
    try:return (now-datetime.fromisoformat(run['updatedAt'].replace('Z','+00:00'))).total_seconds()
    except (ValueError,TypeError,KeyError):return 0

def cadence_age_seconds(run,now):
    # Comptem la cadència des de l'inici de l'execució, no des del final.
    for field in ('startedAt','createdAt'):
        try:return (now-datetime.fromisoformat(run[field].replace('Z','+00:00'))).total_seconds()
        except (ValueError,TypeError,KeyError,AttributeError):pass
    return age_seconds(run,now)

def decide(workflow,runs,now,due=False):
    if workflow=='zonaok-auto-agenda.yml' and not agenda_window(now):
        return None,'Agenda TOTAL reservada a les 05 h'
    if any(r.get('status')!='completed' for r in runs):return None,'actiu o en cua'
    if workflow==PUSH:
        runs=[r for r in runs if retry_args(workflow,r) is not None]
    latest=runs[0] if runs else None
    if latest and latest.get('conclusion') in FAIL:
        consecutive=0
        for r in runs:
            if r.get('conclusion') not in FAIL:break
            consecutive+=1
        # Unlimited cycles, but escalating delay prevents a tight error loop.
        delay=(120,300,600,900)[min(consecutive-1,3)]
        if age_seconds(latest,now)<delay:return None,f'pausa de reintent {delay}s'
        return retry_args(workflow,latest),f'error {latest["databaseId"]}, nou cicle després de {delay}s'
    interval=1800 if workflow=='zonaok-auto-actes.yml' else 600 if workflow in ('zonaok-auto-directe.yml','zonaok-actes-live.yml','zonaok-classificacions-auto.yml') else 300
    if due and (not latest or cadence_age_seconds(latest,now)>=interval):
        return WORKFLOWS[workflow],'cicle previst no activat'
    return None,'sense error pendent'

def gh(*args):
    return subprocess.check_output(['gh',*args],text=True).strip()

def main():
    now=datetime.now(timezone.utc)
    catalog=Path('zonaok-tots-partits.json')
    due_directe=bool(directe_followup_count(catalog,now))
    due_push=bool(push_window_count(catalog,now))
    try:
        he_state=json.loads(Path('esp/auto-estat.json').read_text())
        due_push=due_push or (not he_state.get('accessHold') and he_push_gate(Path('esp/agenda.json'),now)[0])
    except (OSError,ValueError,TypeError,KeyError) as exc:
        print(f'::warning::Push HE: no es pot verificar la finestra: {type(exc).__name__}',flush=True)
    local=now.astimezone(MADRID)
    historic_window=3 <= local.hour < 6
    due_actes=any(recent_acta_final(r,now) and r.get('actaState')!='available' for r in read_matches(catalog))
    try:due_classificacions=bool(read_targets())
    except (OSError,ValueError,TypeError,KeyError) as exc:
        print(f'::warning::Classificacions: no es pot verificar si toca actualitzar: {type(exc).__name__}',flush=True)
        due_classificacions=False
    due_historic=False
    if historic_window and not due_directe:
        for p in (Path('imports/actes-recovery-state.json'),Path('imports/actes-recovery-20261101-12.json'),Path('imports/actes-recovery-20261001-31.json'),Path('imports/actes-recovery-20260901-30.json')):
            try:
                after=json.loads(p.read_text()).get('lastActs',{}).get('after',{})
                due_historic |= bool(after.get('historicalUnverified',0))
            except (OSError,ValueError,TypeError):
                pass
    # Do not rely on an arbitrary scheduled success to prove the 05 h import ran.
    try:
        cap=json.loads(Path('imports/agenda-daily-report.json').read_text()).get('capturedAt')
        last=datetime.fromisoformat(cap.replace('Z','+00:00')).astimezone(MADRID)
        local=now.astimezone(MADRID)
        agenda_due=agenda_window(now) and (last.date()!=local.date() or last.hour<5)
    except (OSError,ValueError,TypeError,AttributeError):agenda_due=agenda_window(now)
    errors=0
    due_map={'zonaok-auto-directe.yml':due_directe,PUSH:due_push,'zonaok-actes-live.yml':due_actes,'zonaok-classificacions-auto.yml':due_classificacions,'zonaok-auto-agenda.yml':agenda_due,'zonaok-auto-actes.yml':due_historic}
    live_only=Path('.github/zonaok-directe-only').exists()
    for workflow in WORKFLOWS:
        if live_only and workflow!='zonaok-auto-directe.yml':
            print(f'{workflow}: ajornat durant represa En directe',flush=True)
            continue
        if workflow=='zonaok-auto-agenda.yml' and not agenda_window(now):
            print(f'{workflow}: Agenda TOTAL reservada a les 05 h',flush=True)
            continue
        if workflow=='zonaok-auto-actes.yml' and not historic_window:
            print(f'{workflow}: repàs històric reservat a la matinada',flush=True)
            continue
        if workflow=='jugadors-public.yml' and due_directe:
            print(f'{workflow}: repàs històric ajornat fins que acabi la finestra de partits',flush=True)
            continue
        try:
            runs=json.loads(gh('run','list','--workflow',workflow,'--branch','main','--limit','30','--json','databaseId,status,conclusion,updatedAt,startedAt,createdAt,displayTitle'))
            if workflow==PUSH:
                stalled=[r for r in runs if r.get('status')!='completed' and age_seconds(r,now)>=PUSH_STALL_SECONDS]
                if stalled:
                    for r in stalled:
                        run_id=r.get('databaseId')
                        if run_id is None:raise ValueError('Execució encallada sense identificador')
                        gh('run','cancel',str(run_id))
                        print(f'{workflow}: execució {run_id} encallada més de {PUSH_STALL_SECONDS}s; cancel·lada pel supervisor',flush=True)
                    # La cancel·lació genera un nou cicle del supervisor; aquest farà el reintent quan GitHub la tanqui.
                    continue
            args,reason=decide(workflow,runs,now,due=due_map.get(workflow,False))
            print(f'{workflow}: {reason}',flush=True)
            if args is None:continue
            # One recovery dispatch per supervisor pass. Do not amplify a busy
            # import queue; scheduled work and persistent state retain pending data.
            monitored=set(WORKFLOWS)|{'zonaok-he-auto.yml','zonaok-actes-live.yml','zonaok-actes-total.yml'}
            active=[]
            for status in ('in_progress','queued','pending','waiting','requested'):
                current=json.loads(gh('run','list','--branch','main','--status',status,'--limit','100','--json','workflowName,name,status,databaseId'))
                active.extend(r for r in current if r.get('name') in monitored or r.get('workflowName') in monitored or r.get('workflowName') in {
                    'ZonaOK - avisos FECAPA',
                    'ZonaOK - En directe TOTAL AUTO (Safari / WebKit)',
                    'ZonaOK - Agenda TOTAL AUTO (Safari / WebKit)',
                    'ZonaOK - Actes TOTAL AUTO (Safari / WebKit)',
                    'ZonaOK - Actes i jugadors EN DIRECTE (Safari / WebKit)',
                    'ZonaOK - Classificacions AUTO (Safari / WebKit)',
                    'Importació automàtica de jugadors (Safari / WebKit)',
                    'ZonaOK - HE actualitzacions AUTO (Safari / WebKit)',
                })
            if active:
                print(f'{workflow}: cua comuna ocupada; recuperació ajornada ({len(active)} execucions)',flush=True)
                break
            cmd=['workflow','run',workflow,'--ref','main']
            for a in args:cmd+=['-f',a]
            gh(*cmd)
            print(f'{workflow}: reactivació sol·licitada; un únic llançament per revisió',flush=True)
            break
        except (subprocess.CalledProcessError,ValueError,KeyError) as e:
            errors+=1
            print(f'::warning::No es pot supervisar {workflow}: {type(e).__name__}',flush=True)
    return 1 if errors else 0
if __name__=='__main__':sys.exit(main())
