#!/usr/bin/env python3
"""Resume a one-shot RFEP import in bounded, durable blocks."""
import asyncio,json,os,re,time,sys
from pathlib import Path
from datetime import datetime,timezone
from urllib.parse import urlparse
from playwright.async_api import async_playwright
import importar_detalls_pendents as job

MAX_ATTEMPTS=2
MAX_TASKS=8
SOFT_SECONDS=240
MAX_BLOCKS=150
OUT=job.OUT
BASE=job.base
pilot=job.pilot
checkpoint=OUT/'rfep-bloc-estat.json'
denial=OUT/'rfep-denegacio.json'

def atomic_write(p,data):
    p.parent.mkdir(parents=True,exist_ok=True)
    tmp=p.with_name(p.name+'.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    tmp.replace(p)

job.write=atomic_write

def load(path):
    return json.loads(path.read_text(encoding='utf-8'))

def tasks(states,attempts):
    pending=[]
    for kind in ('plantilla','acta'):
        for s in states:
            ids=[tid for tid in s.byid if tid not in s.rosters] if kind=='plantilla' else [mid for mid in s.fixtures if mid not in s.acts or mid not in s.incidents]
            for ident in ids:
                k=s.lid+':'+kind+':'+ident
                pending.append((s,kind,ident,k))
    eligible=[t for t in pending if attempts.get(t[3],0)<MAX_ATTEMPTS]
    eligible.sort(key=lambda t:(attempts.get(t[3],0)>0,t[1]!='plantilla'))
    return eligible,[t[3] for t in pending if attempts.get(t[3],0)>=MAX_ATTEMPTS]

def continuation(block,pending,blocked,technical_failures):
    return bool(pending and not blocked and block<MAX_BLOCKS and technical_failures<2)

def prior_state(block):
    path=BASE/'rfep-detalls-estat.json'
    if not path.is_file():raise RuntimeError('No previous validated checkpoint; do not restart from scratch.')
    report=job.read(path)
    if report.get('deniedResponses') or (BASE/'rfep-denegacio.json').exists():
        raise RuntimeError('Prior RFEP access denial; manual authorization/access review required.')
    meta=BASE/'rfep-bloc-estat.json'
    if block==1 and not meta.exists():
        return report,{},0
    d=job.read(meta)
    if d.get('block')!=block-1 or not d.get('continue'):
        raise RuntimeError('Previous block does not authorize continuation.')
    attempts=d.get('attempts',{})
    if not isinstance(attempts,dict) or any(type(v) is not int or v<0 or v>MAX_ATTEMPTS for v in attempts.values()):
        raise RuntimeError('Invalid attempt counters.')
    return report,attempts,int(d.get('technicalFailures',0))

def install_denial_guard():
    original=pilot.observe
    def observe(response):
        original(response)
        host=urlparse(response.url).hostname or ''
        # Also recognize denial on the RFEP site's own API subresources.
        if response.status in (401,403,429,503) and (host=='sidgad.com' or host.endswith('.sidgad.com')):
            pilot.blocked.append({'host':host,'status':response.status})
        if pilot.blocked:
            atomic_write(denial,{'source':'RFEP','deniedResponses':pilot.blocked})
    pilot.observe=observe

async def main():
    block=int(os.environ['RFEP_BLOCK_NUMBER'])
    assert 1<=block<=MAX_BLOCKS
    prior,attempts,technical_failures=prior_state(block)
    states=[job.State(lid) for lid in job.ORDER]
    for s in states:
        # Preserve the previously recorded failures alongside recovered data.
        s.failures=list(prior.get('competitions',{}).get(s.lid,{}).get('failures',[]))
        s.save()
    install_denial_guard()
    started=time.monotonic()
    processed=0
    reason='budget'
    eligible,exhausted=tasks(states,attempts)
    def save(allow=False):
        pending,exhausted=tasks(states,attempts)
        denied=bool(pilot.blocked or denial.exists())
        state={'source':'RFEP','block':block,'maxBlocks':MAX_BLOCKS,'attempts':attempts,'processed':processed,'eligibleRemaining':len(pending),'exhausted':exhausted,'technicalFailures':technical_failures,'deniedResponses':pilot.blocked,'reason':reason,'continue':bool(allow and continuation(block,pending,denied,technical_failures))}
        atomic_write(checkpoint,state)
        job.report.update({'block':block,'eligibleRemaining':len(pending),'exhausted':exhausted,'deniedResponses':pilot.blocked,'completeRosterAndSummaryData':all(x['rostersCaptured']==x['teams'] and x['actaSummariesCaptured']==x['expectedActas'] and x['incidentMatchesValidated']==x['expectedActas'] for x in job.report['competitions'].values()),'continue':state['continue'],'blockReason':reason})
        atomic_write(OUT/'rfep-detalls-estat.json',job.report)
        print(json.dumps({k:v for k,v in state.items() if k not in ('attempts','exhausted')},ensure_ascii=False),flush=True)
    save()
    if not eligible:
        reason='queue-complete-or-exhausted'
        save(True)
        return
    try:
        async with async_playwright() as pw:
            browser=await asyncio.wait_for(pw.webkit.launch(headless=True),timeout=30)
            try:
                ctx=await browser.new_context(locale='es-ES',timezone_id='Europe/Madrid',viewport={'width':1360,'height':980})
                # A fresh browser per block; resume by identity, not by row number.
                for s,kind,ident,k in eligible[:MAX_TASKS]:
                    if pilot.blocked:break
                    if time.monotonic()-started>=SOFT_SECONDS:break
                    attempts[k]=attempts.get(k,0)+1
                    save()
                    operation=job.rosters(ctx,s,{ident}) if kind=='plantilla' else job.acts(ctx,s,{ident})
                    await asyncio.wait_for(operation,timeout=110)
                    processed+=1
                    save()
                technical_failures=0
            finally:await asyncio.wait_for(browser.close(),timeout=20)
    except TimeoutError:
        # A local technical timeout is eligible for a bounded restart. The
        # response listener persists denials before any further request.
        technical_failures+=1
        reason='local-technical-timeout'
    if pilot.blocked or denial.exists():reason='access-denied'
    elif not tasks(states,attempts)[0]:reason='queue-complete-or-exhausted'
    elif technical_failures>=2:reason='technical-restart-limit'
    elif block>=MAX_BLOCKS:reason='block-limit'
    elif processed>=MAX_TASKS:reason='batch-complete'
    job.report['blockFinishedAt']=datetime.now(timezone.utc).isoformat()
    save(True)

def recover_timeout():
    # Only for a known local process timeout, never a generic code failure.
    # The denial marker is written immediately by the response observer.
    if not checkpoint.is_file():raise RuntimeError('No durable checkpoint available.')
    state=job.read(checkpoint)
    report=job.read(OUT/'rfep-detalls-estat.json')
    block=int(os.environ['RFEP_BLOCK_NUMBER'])
    assert state['block']==block
    denied=bool(state.get('deniedResponses') or report.get('deniedResponses') or denial.exists())
    technical=int(state.get('technicalFailures',0))+1
    state.update(technicalFailures=technical,reason='hard-local-timeout',**{'continue':continuation(block,state['eligibleRemaining'],denied,technical)})
    if denied:state['reason']='access-denied'
    atomic_write(checkpoint,state)
    report.update(blockReason=state['reason'],**{'continue':state['continue']})
    atomic_write(OUT/'rfep-detalls-estat.json',report)
    print(json.dumps({k:v for k,v in state.items() if k not in ('attempts','exhausted')},ensure_ascii=False),flush=True)

if __name__=='__main__':
    if sys.argv[1:]==['--recover-timeout']:recover_timeout()
    else:asyncio.run(main())
