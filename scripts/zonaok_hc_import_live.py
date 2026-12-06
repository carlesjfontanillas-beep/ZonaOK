#!/usr/bin/env python3
"""Single HC coordinator (pilot). Reuses verified WebKit workers; never holds their lock."""
from __future__ import annotations
import argparse,json,math,statistics,subprocess,time
from datetime import datetime,timedelta,timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from zonaok_schedule_gate import MADRID,should_run,push_window_count,directe_followup_count
from zonaok_live_finals import recent_acta_final,targets,stamp,norm

CATALOG=Path('zonaok-tots-partits.json')
STANDINGS=Path('zonaok-classificacions.json')
WORKERS={
    'push':('zonaok-push-events.yml',('test_scenario=scheduled_now',)),
    'directe':('zonaok-auto-directe.yml',('scope=fast','publish=true')),
    'actes':('zonaok-actes-live.yml',()),
    'classificacions':('zonaok-classificacions-auto.yml',('scope=live','publish=true')),
}
# Push includes HC incident history/IDP and its existing real-transport safeguards.
# Nightly agenda, historical acts and players remain on their original schedules.
SHARED_NAMES={
    'ZonaOK - avisos FECAPA',
    'ZonaOK - En directe TOTAL AUTO (Safari / WebKit)',
    'ZonaOK - Actes i jugadors EN DIRECTE (Safari / WebKit)',
    'ZonaOK - Classificacions AUTO (Safari / WebKit)',
    'ZonaOK - Agenda TOTAL AUTO (Safari / WebKit)',
    'ZonaOK - Actes TOTAL AUTO (Safari / WebKit)',
    "ZonaOK - Repàs d'actes del cap de setmana (Safari / WebKit)",
    'Importació automàtica de jugadors (Safari / WebKit)',
    'ZonaOK - HE Import Live',
    'ZonaOK - HE actualitzacions AUTO (Safari / WebKit)',
    'ZonaOK - Catàleg oficial equips FECAPA (Safari / WebKit)',
}
FIELDS='databaseId,status,conclusion,createdAt,startedAt,updatedAt,displayTitle,event,workflowName'
CAPTURE_STEP={
 'directe':'Capturar directe a FECAPA amb navegador real',
 'actes':'Recuperar acta final i estadístiques dels mateixos partits',
 'classificacions':'Navegar per FECAPA i capturar les classificacions (V2 rapida/completa)',
}
FAIL={'failure','cancelled','timed_out','startup_failure','action_required','stale'}
def now():return datetime.now(timezone.utc)
def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))
def age(t,at):
    d=stamp(t)
    return max(0,(at-d).total_seconds()) if d else math.inf
def duration(run):
    a,b=stamp(run.get('startedAt')),stamp(run.get('updatedAt'))
    if a and b and 0<(b-a).total_seconds()<3600:return (b-a).total_seconds()
    return None
def limits(runs,urgent):
    samples=[duration(r) for r in runs if r.get('status')=='completed' and r.get('conclusion')=='success']
    samples=[x for x in samples if x is not None][:12]
    typical=statistics.median(samples) if samples else 150
    # Observation only: do not terminate a worker in the middle of publication.
    observe=int(max(90,min(240 if urgent else 300,typical*1.5+30)))
    interval=int(max(300 if urgent else 600,min(900,typical+90)))
    return {'observeSeconds':observe,'cadenceSeconds':interval,'typicalSeconds':round(typical,1),'samples':len(samples)}
def due_tasks(doc,standings,at,live_only=False):
    rows=doc.get('matches')
    if not isinstance(rows,list) or not rows:raise ValueError('Catàleg HC absent o buit')
    # Preserve the existing direct gate and its day/late-evening recovery logic.
    local=at.astimezone(MADRID)
    direct,reason=should_run('directe','2,12,22,32,42,52 * * * *',at,CATALOG)
    urgent=bool(directe_followup_count(CATALOG,at))
    push=push_window_count(CATALOG,at)
    pending=sum(recent_acta_final(r,at) and r.get('actaState')!='available' for r in rows)
    groups=targets(doc,standings,at)
    due={'push':bool(push),'directe':direct,'actes':bool(pending),'classificacions':bool(groups)}
    if live_only:due={k:v and k=='directe' for k,v in due.items()}
    return due,{'urgent':urgent,'pushFixtures':push,'directeReason':reason,'pendingActs':pending,'standingsLeagues':len(groups),'local':local.isoformat(),'directeOnly':live_only}
def choose(due,histories,at,urgent,test=False,used=()):
    for kind in WORKERS:
        if kind in used or not due.get(kind):continue
        runs=histories.get(kind,[])
        if any(r.get('status')!='completed' for r in runs):continue
        # Ignore synthetic push scenarios when assessing production recency.
        if kind=='push':
            runs=[r for r in runs if not any(r.get('displayTitle','').startswith('ZonaOK Push '+v) for v in ('empty','barca_nc','semireal_barca_voltrega'))]
        last=runs[0] if runs else None
        policy=limits(runs,urgent)
        if last and last.get('conclusion') in FAIL:
            consecutive=0
            for r in runs:
                if r.get('conclusion') not in FAIL:break
                consecutive+=1
            if consecutive>=2:continue # existing supervisor owns structural retries
            if age(last.get('updatedAt'),at)<600:continue
        if not test and last and age(last.get('startedAt') or last.get('createdAt'),at)<policy['cadenceSeconds']:continue
        return kind,policy
    return None,None
def gh(*args,timeout=35):
    return subprocess.check_output(['gh',*args],text=True,timeout=timeout,stderr=subprocess.STDOUT).strip()
def history(kind):
    return json.loads(gh('run','list','--workflow',WORKERS[kind][0],'--branch','main','--limit','12','--json',FIELDS))
def busy():
    rows=json.loads(gh('run','list','--branch','main','--limit','100','--json','databaseId,status,workflowName'))
    return [r for r in rows if r.get('status')!='completed' and r.get('workflowName') in SHARED_NAMES]
def classify(kind,run):
    status=run.get('status')
    if status!='completed':return 'pending'
    if run.get('conclusion')!='success':return 'failed'
    jobs=run.get('jobs',[])
    if kind=='push':
        selected=[j for j in jobs if j.get('name') in ('avisos','historial-incidencies','publicar-incidencies-avisos','idp-nacional')]
        if any(j.get('conclusion') in FAIL for j in selected):return 'failed'
        if not any(j.get('conclusion')=='success' for j in selected):return 'skipped'
        return 'transport_unverified'
    captures=[s for j in jobs for s in j.get('steps',[]) if s.get('name')==CAPTURE_STEP[kind]]
    if any(s.get('conclusion')=='success' for s in captures):return 'capture_completed'
    if any(s.get('conclusion') in FAIL for s in captures):return 'failed'
    return 'skipped' if captures else 'unverified'
def diagnostics(kind,runid):
    artifact={'directe':'zonaok-directe-diagnostic','classificacions':'zonaok-classificacions-diagnostic','push':'zonaok-push-diagnostic'}.get(kind)
    if not artifact:return {}
    with TemporaryDirectory() as tmp:
        try:gh('run','download',str(runid),'-n',artifact,'-D',tmp,timeout=40)
        except (subprocess.SubprocessError,OSError):return {'artifact':'unavailable'}
        names={'directe':['diagnostic-directe-auto.json','fusio-directe-auto.json'],
            'classificacions':['diagnostic-classificacions.json'],
            'push':['push-transport-report.json','push-incidents-transport-report.json']}[kind]
        out={}
        for name in names:
            files=list(Path(tmp).rglob(name))
            if not files:continue
            d=read(files[0])
            if not isinstance(d,dict):continue
            out[name]={k:d[k] for k in ('counts','stats','selectionWindow','errors','warnings','accepted','duplicates','rejected','deferred','territories','failed') if k in d}
        return out
def observe(kind,runid,seconds,deadline):
    end=min(time.monotonic()+seconds,deadline)
    while True:
        r=json.loads(gh('run','view',str(runid),'--json','status,conclusion,jobs,url'))
        if r['status']=='completed' or time.monotonic()>=end:break
        time.sleep(min(10,max(0,end-time.monotonic())))
    result={'kind':kind,'runId':runid,'url':r.get('url'),'status':r.get('status'),'conclusion':r.get('conclusion'),'verification':classify(kind,r)}
    if r['status']=='completed' and deadline-time.monotonic()>45:
        result['diagnostics']=diagnostics(kind,runid)
        for d in result['diagnostics'].values():
            if isinstance(d,dict) and (d.get('errors') or d.get('failed') or any(t.get('status') not in ('verified',None) for t in (d.get('territories') or {}).values() if isinstance(t,dict))):
                result['verification']='partial_or_unverified'
    return result
def dispatch(kind,before,deadline):
    worker,args=WORKERS[kind]
    cmd=['workflow','run',worker,'--ref','main']
    for arg in args:cmd+=['-f',arg]
    gh(*cmd)
    # Never assume that the newest run is ours when concurrent dispatches race.
    end=min(time.monotonic()+45,deadline)
    while time.monotonic()<end:
        new=[r for r in history(kind) if r['databaseId'] not in before and r.get('event')=='workflow_dispatch']
        if len(new)==1:return new[0]['databaseId']
        if len(new)>1:return None
        time.sleep(5)
    return None
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--mode',choices=('test','tick','plan'),default='plan')
    args=parser.parse_args()
    report={'source':'HC/FECAPA','mode':args.mode,'startedAt':now().isoformat(),'results':[],'note':'Coordinator pilot; original workers and schedules retained.'}
    path=Path('hc-import-live-report.json')
    try:
        # Keep the coordinator outside the common writer lock; each child owns it.
        deadline=time.monotonic()+330
        doc=read(CATALOG);standings=read(STANDINGS);at=now()
        due,context=due_tasks(doc,standings,at,Path('.github/zonaok-directe-only').exists())
        report.update(due=due,context=context)
        histories={k:history(k) for k in WORKERS}
        report['adaptive']={k:limits(r,context['urgent']) for k,r in histories.items()}
        if args.mode=='plan':return
        used=[]
        max_blocks=1 if context['urgent'] or context['directeOnly'] or args.mode=='test' else 2
        for _ in range(max_blocks):
            active=busy()
            if active:
                report['sharedQueue']=active
                # A pilot can verify an already-running HC block instead of duplicating it.
                if args.mode=='test':
                    for kind in WORKERS:
                        ids={x['databaseId'] for x in histories[kind] if x['status']!='completed'}
                        candidate=next((x for x in active if x['databaseId'] in ids),None)
                        if candidate:
                            result=observe(kind,candidate['databaseId'],report['adaptive'][kind]['observeSeconds'],deadline)
                            report['results'].append({**result,'origin':'existing'});break
                break
            kind,policy=choose(due,histories,now(),context['urgent'],test=args.mode=='test',used=used)
            # Controlled first test, even when no match is in the normal window.
            # Never manufacture push events or override a failed access check.
            if not kind and args.mode=='test' and not used:
                prior=histories['directe']
                if not any(r['status']!='completed' for r in prior) and (not prior or prior[0].get('conclusion')=='success'):
                    kind='directe';policy=report['adaptive'][kind];report['forcedTest']='directe fast, normal access controls'
            if not kind or time.monotonic()+75>=deadline:break
            before={r['databaseId'] for r in histories[kind]}
            # Recheck queue immediately before requesting a worker.
            if busy():report['deferred']='shared queue occupied';break
            runid=dispatch(kind,before,deadline)
            used.append(kind)
            if runid is None:
                report['results'].append({'kind':kind,'verification':'dispatch_requested_id_unconfirmed'});break
            result=observe(kind,runid,policy['observeSeconds'],deadline)
            report['results'].append({**result,'origin':'dispatched'})
            if result['verification'] not in ('capture_completed','skipped'):break
            if args.mode=='test':break
    except Exception as exc:
        report['error']=type(exc).__name__+': '+str(exc)[:400]
        raise
    finally:
        report['finishedAt']=now().isoformat()
        path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
        print(json.dumps(report,ensure_ascii=False,indent=2),flush=True)
        if report.get('error'):print('::error::HC coordinator could not complete its checks',flush=True)
    if any(r.get('verification')=='failed' for r in report['results']):raise SystemExit(1)
if __name__=='__main__':main()
