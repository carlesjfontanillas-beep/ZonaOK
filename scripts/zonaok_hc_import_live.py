#!/usr/bin/env python3
"""Independent HC import pilot: direct WebKit readers, bounded stages, verified commits."""
from __future__ import annotations
import argparse, gzip, json, os, signal, subprocess, time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from zonaok_schedule_gate import MADRID, should_run, directe_followup_count
from zonaok_live_finals import recent_acta_final, targets, just_finished, live_acta_eligible
from zonaok_score_authority import needs_review
from zonaok_match_cycle import hc_capture_due

CAT=Path('zonaok-tots-partits.json')
STAND=Path('zonaok-classificacions.json')
STATE=Path('imports/hc-import-live-state.json')
REPORT=Path('hc-import-live-report.json')
COMMON=['zonaok-tots-partits.json','zonaok-tots-resultats-7dies.json','zonaok-actes.json']
FILES={
 'directe':COMMON+['imports/directe-incidencies.json'],
 'incidencies':['zonaok-live-idp.json','zonaok-live-incidents.json'],
 'actes':COMMON+['imports/actes-live-state.json','imports/jugadors-master.json.gz','imports/jugadors-maintenance-state.json'],
 'classificacions':['zonaok-classificacions.json','zonaok-equivalencies-equips.json'],
}
BOUNDS={'directe':(150,240),'incidencies':(120,180),'actes':(150,270),'classificacions':(80,180)}
def utc():return datetime.now(timezone.utc)
def read(p):return json.loads(Path(p).read_text(encoding='utf-8'))
def save(p,obj):
    p=Path(p);p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def timeout_for(kind,state):
    lo,hi=BOUNDS[kind]
    samples=[x for x in state.get('durations',{}).get(kind,[]) if isinstance(x,(int,float)) and 0<x<=hi][-10:]
    return hi if len(samples)<3 else int(max(lo,min(hi,median(samples)*2+35)))
def schedule(doc,standings,now,live_only=False):
    if os.environ.get('ZONAOK_HOURLY_RECOVERY')=='1':
        from zonaok_fecapa_unificat import base_calendar_targets
        missing=base_calendar_targets(doc['matches'],now,standings,days=1,all_categories=True,include_scored_identity=True)
        return {'directe':bool(missing),'incidencies':False,'actes':False,'classificacions':False}, {'directeReason':'hourly_pending_results','pendingLeagues':len(missing),'pendingFixtures':sum(map(len,missing.values()))}

    if os.environ.get('ZONAOK_URGENT_LIVE')=='1':
        # The live lane never runs act/standings stages. Don't scan their
        # backlog or read their evidence before the time-sensitive scoreboard.
        live,incident_due=hc_capture_due(doc['matches'],now)
        return {'directe':live,'incidencies':incident_due,'actes':False,'classificacions':False}, {'directeReason':'adaptive_hc_capture','postmatchDeferred':True}
    live,reason=should_run('directe','2,12,22,32,42,52 * * * *',now,CAT)
    return {'directe':live,'incidencies':not live_only,'actes':False,'classificacions':False}, {'directeReason':reason,'postmatchDeferred':True,'urgent':bool(directe_followup_count(CAT,now))}
class StageError(RuntimeError):pass
def cmd(args,deadline,allowed=(0,),env=None):
    remaining=int(deadline-time.monotonic())
    if remaining<3:raise StageError('budget_exhausted_before_command')
    print('Run:', ' '.join(map(str,args)),flush=True)
    p=subprocess.Popen(list(map(str,args)),env=env,start_new_session=True)
    try:rc=p.wait(timeout=remaining)
    except subprocess.TimeoutExpired:
        os.killpg(p.pid,signal.SIGTERM)
        try:p.wait(timeout=5)
        except subprocess.TimeoutExpired:
            os.killpg(p.pid,signal.SIGKILL);p.wait()
        raise StageError('time_limit: '+str(args[0]))
    if rc not in allowed:raise StageError('return_code_'+str(rc)+': '+str(args[0]))
    return rc
def py(script,*args,deadline,web=False,env=None,allowed=(0,)):
    command=['python','scripts/'+script,*args]
    if web:command=['xvfb-run','-a',*command]
    return cmd(command,deadline,allowed=allowed,env=env)
def git(*args,deadline,allowed=(0,)):
    return cmd(['git',*args],deadline,allowed=allowed)
def clean_snapshot(deadline):
    git('fetch','--depth=1','origin','main',deadline=deadline)
    git('reset','--hard','origin/main',deadline=deadline)
def valid_files(kind):
    return [p for p in FILES[kind] if Path(p).exists()]
def publish(kind,deadline):
    git('add','--',*valid_files(kind),str(STATE),deadline=deadline)
    py('zonaok_skip_timestamp_only.py',deadline=deadline)
    if git('diff','--cached','--quiet',deadline=deadline,allowed=(0,1))==0:return 'no_change'
    git('commit','-m','ZonaOK HC Import Live: '+kind+' validated',deadline=deadline)
    # Retry only as a fast-forward rebase; never force-push or overwrite concurrent work.
    for attempt in range(1,4):
        try:
            git('push','origin','HEAD:main',deadline=deadline)
            return 'published'
        except StageError:
            if attempt == 3:
                raise
            time.sleep(attempt * 2)
            git('fetch','--deepen=50','origin','main',deadline=deadline)
            rebased=git('rebase','origin/main',deadline=deadline,allowed=(0,1))
            if rebased:
                git('rebase','--abort',deadline=deadline,allowed=(0,1,128))
                raise StageError('publish_conflict_preserved_for_next_tick')
    raise StageError('publish_retry_exhausted')
def stage(kind,work,deadline):
    if kind=='directe':
        cap=work/'directe.json';diag=work/'directe-report.json';merge=work/'directe-merge.json'
        py('zonaok_fecapa_unificat.py','collect','--mode','directe','--scope','fast','--offset','auto','--limit','1','--capture',cap,'--report',diag,deadline=deadline,web=True)
        packet=read(cap);d=read(diag)
        if packet.get('kind')!='directe' or d.get('errors') or not d.get('seasonText'):raise StageError('unverified_directe')
        py('zonaok_fecapa_unificat.py','merge','--mode','directe','--capture',cap,'--register-state-finals','--output',CAT,'--compat','--report',merge,deadline=deadline)
        py('zonaok_fecapa_unificat.py','validate','--output',CAT,deadline=deadline)
        py('zonaok_deduplicar_partits.py','--report',work/'dedup.json',deadline=deadline)
        Path('imports/directe-incidencies.json').write_bytes(merge.read_bytes())
        return {'captureRows':len(packet.get('rows',[])),'counts':d.get('counts',{}),'selection':d.get('selectionWindow',{}),'territories':d.get('territories',{}),'warnings':d.get('warnings',[]),'calendarRecovery':d.get('baseCalendarFallback',{}),'merge':read(merge)}
    if kind=='incidencies':
        selection=work/'nc.json';packet=work/'nc-incidencies.json'
        pending=work/'nc-idp-pending.json'
        verified=work/'nc-idp-verified.json'
        # Reuse official IDs already verified and archived in previous captures.
        from zonaok_live_idp import document as idp_document, merge as merge_idps, verified_saved_url, LEAGUES
        from zonaok_push_live_incidents import norm
        idp_path=Path('zonaok-live-idp.json')
        archive_path=Path('zonaok-live-incidents.json')
        saved=read(idp_path) if idp_path.exists() else idp_document([])
        if archive_path.exists():
            archive=read(archive_path)
            if archive.get('schema')=='zonaok-live-incidents-v1' and archive.get('season')=='2026/2027':
                rows=[m.get('fixture',{}) for m in archive.get('matches',{}).values() if m.get('observedAt')]
                rows=[r for r in rows if LEAGUES.get(norm(r.get('competition')))==str(r.get('leagueId')) and str(r.get('matchId','')).isdigit() and verified_saved_url(r)]
                saved=merge_idps(saved,idp_document(rows))
                save(idp_path,saved)
        py('zonaok_live_idp.py','select','--input',CAT,'--output',pending,deadline=deadline)
        unresolved = len(read(pending).get('matches', []))
        lookup_deferred = False
        if unresolved:
            # A missing ID is optional work. Reserve the rest of the stage
            # for known matches and leave unverified IDs for a later tick.
            lookup_end = deadline - 60
            if lookup_end - time.monotonic() < 5:
                lookup_deferred = True
            else:
                try:
                    py('zonaok_live_idp.py','collect','--input',pending,'--output',verified,deadline=lookup_end,web=True)
                except StageError as exc:
                    if str(exc) != 'time_limit: xvfb-run':
                        raise
                    lookup_deferred = True
                    print('::warning::HC IDP: timebox reached; unverified IDs deferred', flush=True)
                else:
                    if read(verified).get('rows'):
                        py('zonaok_live_idp.py','merge','--input',verified,'--output','zonaok-live-idp.json',deadline=deadline)
        py('zonaok_push_live_incidents.py','candidates','--input',CAT,'--output',selection,deadline=deadline)
        count=len(read(selection).get('matches',[]))
        if not count and lookup_deferred:
            return {'skipped':'idp_lookup_deferred','unresolvedIds':unresolved}
        if not count and not verified.exists():return {'skipped':'no_nacional_candidates'}
        if not count:return {'candidates':0,'capturedMatches':0,'incidents':0}
        # Read official pages and merge only validated incidents; never send test push.
        py('zonaok_push_live_incidents.py','capture','--input',selection,'--output',packet,deadline=deadline-10,web=True)
        d=read(packet)
        rows=[m['fixture'] for m in d.get('matches',[]) if m.get('observedAt') and verified_saved_url(m.get('fixture',{}))]
        if rows:save(idp_path,merge_idps(read(idp_path) if idp_path.exists() else idp_document([]),idp_document(rows)))
        if len(d.get('matches',[]))<count:
            print('::warning::HC incidències parcials: '+str(len(d.get('matches',[])))+'/'+str(count),flush=True)
        py('zonaok_live_incidents_archive.py','merge','--input','zonaok-live-incidents.json','--packet',packet,'--output','zonaok-live-incidents.json',deadline=deadline)
        return {'candidates':count,'capturedMatches':len(d.get('matches',[])),'partial':lookup_deferred or len(d.get('matches',[]))<count,'idpLookupDeferred':lookup_deferred,'incidents':sum(len(r.get('incidents',[])) for r in d.get('matches',[])),'errors':d.get('errors',[])}
    if kind=='actes':
        private=work/'players';private.mkdir(mode=0o700)
        with gzip.open('imports/jugadors-master.json.gz','rb') as src,open(private/'jugadors-master.json','wb') as dst:dst.write(src.read())
        (private/'jugadors-maintenance-state.json').write_bytes(Path('imports/jugadors-maintenance-state.json').read_bytes())
        env={**os.environ,'ZONAOK_ACTES_WINDOW':'live','ZONAOK_IDS_BUDGET_SECONDS':'60'}
        py('zonaok_actes_recovery_only.py','ids',deadline=deadline,web=True,env=env)
        py('zonaok_actes_recovery_only.py','acts',private,deadline=deadline,web=True,env=env)
        py('verify_public_master.py',private/'jugadors-master.json',deadline=deadline)
        py('zonaok_fecapa_unificat.py','validate',deadline=deadline)
        with open('imports/jugadors-master.json.gz','wb') as dst:
            with gzip.GzipFile(fileobj=dst,mode='wb',mtime=0,filename='') as z:z.write((private/'jugadors-master.json').read_bytes())
        Path('imports/jugadors-maintenance-state.json').write_bytes((private/'jugadors-maintenance-state.json').read_bytes())
        d=read('imports/actes-live-state.json').get('lastActs',{})
        return {k:d.get(k) for k in ('selected','attempted','verified','remainingEligible','pendingCompleteActs','readyNext','reasons')}
    if kind=='classificacions':
        cap=work/'standings.json';diag=work/'standings-report.json'
        # Explicit recent-final targets, including yesterday; do not mark a skipped read fresh.
        catalog=read(CAT); now=utc(); urgent=os.environ.get('ZONAOK_URGENT_LIVE')=='1'
        if urgent:catalog={**catalog,'matches':[r for r in catalog['matches'] if just_finished(r,now)]}
        selected=targets(catalog,read(STAND),now,include_yesterday=not urgent)
        if not selected:return {'skipped':'no_stale_final_groups'}
        seconds=max(15,min(120,int(deadline-time.monotonic())-35))
        rc=py('zonaok_classificacions_auto.py','collect','--scope','live','--include-yesterday','--offset','0','--limit','20','--league-ids',','.join(selected),'--budget-seconds',str(seconds),'--existing',STAND,'--capture',cap,'--report',diag,deadline=deadline,web=True,allowed=(0,2))
        d=read(diag);packet=read(cap);groups=packet.get('packet',packet).get('competitions',{})
        if not groups:
            if not d.get('selection',{}).get('selectedLeagueIds') and not targets(read(CAT),read(STAND),utc(),include_yesterday=True):return {'skipped':'targets_already_current'}
            raise StageError('standings_no_verified_groups: '+json.dumps({'selection':d.get('selection'),'failed':d.get('failed'),'blocked':d.get('blocked'),'unattempted':d.get('unattemptedLeagueIds')},ensure_ascii=False)[:1200])
        py('zonaok_classificacions_auto.py','merge','--capture',cap,'--existing',STAND,'--output',STAND,'--report',work/'standings-merge.json',deadline=deadline)
        py('zonaok_equivalencies.py','--standings',STAND,deadline=deadline)
        return {'selected':len(selected),'groups':len(groups),'partial':bool(rc or d.get('failed') or d.get('unattemptedLeagueIds') or d.get('blocked')),'stats':d.get('stats',{}),'failed':d.get('failed',[])}
    raise StageError('unknown_stage')
def newly_published_finals(doc,since,now):
    from zonaok_live_finals import stamp
    # The canonical match writer emits finalDetectedAt only on a new official
    # close. MatchId/roster verification is still the separate act lane's job.
    return sum(bool(recent_acta_final(r,now)
                 and (at:=stamp(r.get('finalDetectedAt')))
                 and since-timedelta(seconds=1)<=at<=now)
               for r in doc.get('matches',()) if not str(r.get('leagueId','')).startswith(('HE:','WS:'))
               and all(str(r.get(k, '')).upper() not in ('HE','WS','RFEP','WSE') for k in ('source','federation')))

def request_postmatch(deadline,since):
    repo=os.environ.get('GITHUB_REPOSITORY')
    if not repo or not os.environ.get('GH_TOKEN'):
        return 0
    count=newly_published_finals(read(CAT),since,utc())
    if not count:
        return 0
    cmd(['gh','workflow','run','zonaok-hc-data.yml','--repo',repo,'--ref','main','-f','fresh_only=true'],
        min(deadline,time.monotonic()+9))
    return count

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--mode',choices=('test','tick','plan'),default='test')
    parser.add_argument('--budget-seconds', type=int, default=390)
    parser.add_argument('--publish',action='store_true')
    args=parser.parse_args()
    state=read(STATE) if STATE.exists() else {'source':'HC/FECAPA','durations':{}}
    report={'source':'HC/FECAPA','mode':args.mode,'publish':args.publish,'startedAt':utc().isoformat(),'results':[]}
    deadline=time.monotonic()+args.budget_seconds
    failure=False
    try:
        doc=read(CAT);standings=read(STAND)
        live_only=Path('.github/zonaok-directe-only').exists()
        due,context=schedule(doc,standings,utc(),live_only)
        report.update(due=due,context=context,budgets={k:timeout_for(k,state) for k in BOUNDS})
        if args.mode=='plan':return
        if args.mode=='test':due['directe']=True
        # While an official capture is needed, always update results before using them.
        git('config','user.name','github-actions[bot]',deadline=deadline)
        git('config','user.email','41898282+github-actions[bot]@users.noreply.github.com',deadline=deadline)
        with TemporaryDirectory() as tmp:
            for kind in BOUNDS:  # Scoreboard first, then incidents; post-match stages only when due.
                if not due.get(kind):continue
                if deadline-time.monotonic()<85:
                    report.setdefault('deferred',[]).append(kind)
                    failure=True
                    continue
                clean_snapshot(deadline)
                capture_started=utc()
                start=time.monotonic()
                # Allow up to 35s separately for publication; never kill a push to main mid-stage deliberately.
                limit=timeout_for(kind,state)
                # Preserve a separate urgent capture allowance for the other live stage.
                if kind in ('directe','incidencies'):
                    limit=min(limit,180)
                if os.environ.get('ZONAOK_URGENT_LIVE')=='1' and kind in ('actes','classificacions'):limit=min(limit,75)
                end=min(deadline-35,start+limit)
                work=Path(tmp)/kind;work.mkdir()
                try:
                    result=stage(kind,work,end)
                    seconds=round(time.monotonic()-start,2)
                    if result.get('skipped'):
                        report['results'].append({'kind':kind,'status':'skipped',**result})
                        if result.get('skipped')=='idp_lookup_deferred':failure=True
                        continue
                    partial=bool(result.get('partial') or result.get('errors') or (kind=='directe' and any(v.get('status')!='verified' for v in result.get('territories',{}).values())))
                    state.setdefault('durations',{}).setdefault(kind,[]).append(seconds)
                    state['durations'][kind]=state['durations'][kind][-10:]
                    state.setdefault('last',{})[kind]={'at':utc().isoformat(),'seconds':seconds,'partial':partial}
                    publication='validated_only'
                    if args.publish:
                        save(STATE,state)
                        publication=publish(kind,deadline)
                        if publication=='published' and kind=='directe' and not live_only:
                            try:
                                result['postmatchRequested']=request_postmatch(deadline,capture_started)
                            except (StageError, ValueError, OSError) as exc:
                                print('::warning::Torn ràpid d’actes no confirmat; el torn periòdic el recuperarà:',exc,flush=True)
                        if publication=='published' and kind in ('directe','incidencies') and os.environ.get('ZONAOK_URGENT_LIVE')=='1':
                            try:py('zonaok_push_direct.py','hc','--stage',kind,deadline=min(deadline,time.monotonic()+18))
                            except (StageError, OSError) as exc:
                                print('::warning::Direct Push pending safety cycle:',exc,flush=True)
                                try:py('zonaok_match_cycle.py','notify',deadline=min(deadline,time.monotonic()+8))
                                except (StageError, OSError):pass
                    report['results'].append({'kind':kind,'status':'partial' if partial else 'verified','seconds':seconds,'publication':publication,**result})
                    if os.environ.get('ZONAOK_URGENT_LIVE')!='1':
                        due,_=schedule(read(CAT),read(STAND),utc(),live_only)
                    # In Live, retain the turn's due incident pass even if the
                    # just-published scoreboard now marks that fixture FINAL.
                    # Its own capture still checks the current allowed window.
                except (StageError,ValueError,OSError) as exc:
                    report['results'].append({'kind':kind,'status':'failed','error':str(exc)[:1400]})
                    failure=True
                    # A blocked or failed official capture is not authorization to try another access route.
                    break
    finally:
        report['finishedAt']=utc().isoformat()
        save(REPORT,report)
        print(json.dumps(report,ensure_ascii=False,indent=2),flush=True)
    if failure:raise SystemExit(1)
if __name__=='__main__':main()
