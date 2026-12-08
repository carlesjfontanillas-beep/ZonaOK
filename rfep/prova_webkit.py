#!/usr/bin/env python3
"""RFEP-only WebKit compatibility pilot. No production writes or FECAPA requests."""
import asyncio, json, re, sys, os
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse, urlencode
from playwright.async_api import async_playwright

from lectors import matches, standings, players, acta
from access_policy import observe_failure
from actes_rfep import OFFICIAL_TABLES, SUMMARY_INCIDENTS, VIDEO_LINK, official_tables, summary_incidents

ROOT='https://www.hockeypatines.fep.es/'
LEAGUE='3568'
TEAM='3688'
PLAYER='4093'
MATCH='34436'
SEASON='41'
STAMP=datetime.now(timezone.utc).isoformat()
OUT=Path(os.environ.get('RFEP_OUTPUT','rfep-prova'))
OUT.mkdir(parents=True,exist_ok=True)
HOSTS={'www.hockeypatines.fep.es','hockeypatines.fep.es'}
BLOCK=int(os.environ.get('RFEP_BLOCK','0'))
RETRY=int(os.environ.get('RFEP_RETRY','0'))
SEQUENCE=(1,2,5,6) if os.environ.get('RFEP_MODE','correccions')=='correccions' else (1,2,3,4,5,6)
BUDGET=min(120,max(25,int(os.environ.get('RFEP_BUDGET_SECONDS','95'))))
report={'source':'RFEP','browser':'webkit','capturedAt':STAMP,'block':BLOCK,'retry':RETRY,'budgetSeconds':BUDGET,'results':{}}
blocked=[]
ancillary_failures=[]

def adapt(js):
    return js  # Independent RFEP parsers already adapted in lectors.py.

def url(**q):
    return ROOT+('?' + urlencode(q) if q else '')

def write(name,data):
    (OUT/('rfep-'+name+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

def packet(name,rows,**meta):
    write(name,{'source':'RFEP','capturedAt':STAMP,'leagueId':LEAGUE,'rows':rows,**meta})

def observe(res):
    result=observe_failure(res,blocked,ancillary_failures)
    if result and result[0]=="ancillary":
        print("RFEP static resource unavailable:",json.dumps(result[1]),flush=True)

def guard(page):
    # Request failures are diagnostics; validated RFEP page data decides whether a
    # capture can be published. Never stop unrelated queued tasks on an asset 403.
    if urlparse(page.url).hostname not in HOSTS: raise RuntimeError('Redirecció fora de RFEP.')

async def stable(page,js,arg=None,valid=None):
    prev=None; count=0; result=None
    for _ in range(24):
        await page.wait_for_timeout(650)
        guard(page)
        result=await page.evaluate(js,arg)
        if valid and not valid(result):
            count=0;continue
        sig=json.dumps(result,sort_keys=True,ensure_ascii=False)
        count=count+1 if sig==prev else 1
        prev=sig
        if count>=3:return result
    raise RuntimeError('No hi ha dades completes i estables.')

async def open_page(ctx,target):
    p=await ctx.new_page()
    p.on('response',observe)
    try:
        # Never navigate FECAPA or any other federation.
        if urlparse(target).hostname not in HOSTS:raise RuntimeError('URL no RFEP')
        res=await p.goto(target,wait_until='domcontentloaded',timeout=30000)
        if res and res.status in (401,403,429,503):
            blocked.append({'host':urlparse(target).hostname,'status':res.status})
        if not res or res.status>=400:raise RuntimeError('HTTP '+str(res.status if res else 'unknown'))
        guard(p)
        return p
    except Exception:
        await p.close()
        raise

async def run(ctx,name,target,fn):
    try:
        p=await open_page(ctx,target)
        try:
            result=await fn(p)
            guard(p)
        finally:await p.close()
        report['results'][name]={'status':'ok',**result}
    except Exception as exc:
        report['results'][name]={'status':'failed','error':str(exc)[:400]}
    print(name,json.dumps(report['results'][name],ensure_ascii=False),flush=True)

async def classification(p):
    js=adapt(standings.JS_EXTRACT)
    r=await stable(p,js,False,lambda x:bool(x.get('groups')))
    groups=r['groups']
    for group in groups:
        rows=group['rows']
        for row in rows:standings.check_row(row)
        if len({x['pos'] for x in rows})!=len(rows):raise ValueError('Posicions repetides')
    # Reuse the validated FECAPA matching algorithm: same group, position and stats.
    await p.set_viewport_size({'width':390,'height':844})
    aliases=0
    try:
        narrow=await stable(p,js,True,lambda x:bool(x.get('groups')))
        aliases=standings.pair_mobile_names(groups,narrow['groups'])
    except Exception:
        if blocked:raise
    finally:
        await p.set_viewport_size({'width':1360,'height':980})
    guard(p)
    # Use only explicit club names and logos in the already-loaded RFEP catalogue.
    catalogue=await p.evaluate(matches.JS_CLUB_LOGOS,SEASON)
    guard(p)
    by_name={standings.norm(k):v for k,v in catalogue.items()}
    catalogue_recovered=0
    comps={}; clubs=[]; pairs=[]
    for group in groups:
        name=group['name']; key=LEAGUE+':'+standings.slug(name)
        for row in group['rows']:
            if row.get('shortTeamSource'):row['shortTeamSource']=row['shortTeamSource'].replace('FECAPA','RFEP')
            crest=by_name.get(standings.norm(row['team']))
            if not row.get('teamLogo') and crest:
                row['teamLogo']=crest
                row['logoSource']='RFEP-cataleg-nom-explicit'
                catalogue_recovered+=1
            club={'team':row['team'],'leagueId':LEAGUE,'group':name}
            for k in ('teamId','teamLogo','shortTeam'): 
                if row.get(k):club[k]=row[k]
            clubs.append(club)
            if row.get('shortTeam'):pairs.append({**club,'source':row['shortTeamSource']})
        comps[key]={'name':name,'category':standings.category_name(name),'competition':standings.competition_name(name),'leagueId':LEAGUE,'url':p.url,'capturedAt':STAMP,'standingsAt':STAMP,'standings':group['rows']}
    write('classificacions',{'schema':'zonaok-classificacions-v2','source':'RFEP','capturedAt':STAMP,'competitions':comps})
    packet('clubs',clubs)
    packet('cataleg-escuts',[{'team':k,'teamLogo':v} for k,v in catalogue.items()],seasonId=SEASON)
    packet('sigles',pairs)
    missing=sum('SAN' not in x['stats'] for g in groups for x in g['rows'])
    return {'groups':len(groups),'teams':len(clubs),'verifiedAliases':aliases,'logos':sum(bool(x.get('teamLogo')) for x in clubs),'missingSAN':missing,'catalogueLogos':len(catalogue),'catalogueLogosRecovered':catalogue_recovered}

async def calendar(p):
    r=await stable(p,adapt(matches.JS_CALENDAR),LEAGUE,lambda x:bool(x.get('rows')))
    rows=r['rows']
    for row in rows:
        if row.get('leagueId') and row['leagueId']!=LEAGUE:raise ValueError('Lliga fora de la prova')
        # RFEP assigns the official match ID when the starting acta is created.
        # Missing IDs on scheduled fixtures are normal, not rejected records.
        scored=row.get('homeScore') is not None and row.get('awayScore') is not None
        row['idpState']='available' if row.get('matchId') else ('review' if scored else 'pending_acta')
        # Date/time can change. Preserve a separate fixture identity, never
        # substitute this composite for the official RFEP matchId.
        if row.get('leagueId') and row.get('round') and row.get('home') and row.get('away'):
            row['fixtureKey']='RFEP:'+':'.join([str(row['leagueId']),standings.norm(row.get('competition','')),str(row['round']),standings.norm(row['home']),standings.norm(row['away'])])
    packet('agenda',rows)
    packet('calendari-descartats',r.get('discarded',[]))
    packet('calendari-sense-id',[{k:x.get(k) for k in ('round','home','away','iso','time','officialDate','officialTime','scheduleConfirmed','leagueId','idpState','fixtureKey')} for x in rows if not x.get('matchId')])
    packet('resultats',[x for x in rows if x.get('homeScore') is not None and x.get('awayScore') is not None])
    return {'rows':len(rows),'withMatchId':sum(bool(x.get('matchId')) for x in rows),'idpPendingActa':sum(x.get('idpState')=='pending_acta' for x in rows),'idpNeedsReview':sum(x.get('idpState')=='review' for x in rows),'scored':sum(x.get('homeScore') is not None and x.get('awayScore') is not None for x in rows),'invalid':r.get('invalid'),'provisional':r.get('provisional',0),'ambiguousIds':r.get('ambiguousIds')}

async def live(p):
    r=await stable(p,adapt(matches.JS_DIRECTE),'',lambda x:bool(x.get('rows')) or (x.get('seasonText') and not x.get('errors')))
    packet('directe',r['rows'],seasonText=r.get('seasonText'))
    return {'rows':len(r['rows']),'counts':r.get('counts'),'errors':r.get('errors')}

async def roster(p):
    args={'league':LEAGUE,'team':TEAM,'season':SEASON}
    r=await stable(p,adapt(players.EXTRACT),args,lambda x:bool(x.get('rows')))
    teams=await p.evaluate(adapt(players.DISCOVER),args)
    guard(p)
    # Sports fields only; do not capture birth dates or contact information.
    packet('plantilles',r['rows'],teamId=TEAM)
    packet('equips',teams)
    return {'players':len(r['rows']),'teamsDiscovered':len(teams),'headers':r.get('headerCounts')}

async def profile(p,competition_name=None):
    args={'league':LEAGUE,'team':TEAM,'season':SEASON,'competitionName':competition_name or ('OK LIGA MASCULINA' if LEAGUE=='3568' else '')}
    js=adapt(players.PROFILE_DIAG)
    base=await stable(p,js,args,lambda x:x.get('ready'))
    scope=p.locator('.sidgad-player-overlay-shell:visible')
    if await scope.count()!=1:scope=p.locator('.sidgad-player-overlay-body:visible')
    views={'initial':base}
    for key,pattern in [('summary',r'^(?:Resum|Resumen|Estadísticas individuales|Estadísticas|Summary)$'),('matches',r'^(?:Partits|Partidos|Matches)(?:\s*\(\d+\))?$')]:
        if await scope.count()!=1:break
        tab='resumen' if key=='summary' else 'partidos'
        options=[x for x in await scope.locator('#sidgad-player-ficha [data-ficha-tab="'+tab+'"]').all() if await x.is_visible()]
        for role in ('tab','button','link'):
            if len(options)==1:break
            options=[x for x in await scope.get_by_role(role,name=re.compile(pattern,re.I)).all() if await x.is_visible()]
            if len(options)==1:break
        if len(options)!=1:continue
        await options[0].click(timeout=5000)
        await p.wait_for_timeout(1800);guard(p)
        # A player with several competitions may default to Todas or another
        # competition. Select the unique matching visible option explicitly.
        if key=='summary' and args.get('competitionName'):
            selects=[x for x in await scope.locator('#sidgad-player-ficha select[data-ficha-select], #sidgad-player-ficha select').all() if await x.is_visible()]
            if len(selects)==1:
                opts=await selects[0].locator('option').all()
                expected=args['competitionName'].strip().casefold()
                matching=[o for o in opts if (await o.inner_text()).strip().casefold()==expected]
                if len(matching)==1:
                    value=await matching[0].get_attribute('value')
                    if value is not None and value!=await selects[0].input_value():
                        await selects[0].select_option(value=value,timeout=5000)
                        await p.wait_for_timeout(1200);guard(p)
        try:
            views[key]=await stable(p,js,{**args,'matchTab':key=='matches'},lambda x:x.get('ready') and x.get('activeTab')==tab)
        except RuntimeError:
            guard(p)
    summary=views.get('summary',base)
    confirmed=summary.get('leagueConfirmed') is True and summary.get('activeTab')=='resumen'
    sports={k:v for k,v in summary.get('fields',{}).items() if k!='birthYear'} if confirmed else {}
    links=views.get('matches',{}).get('matches',[])
    validated=confirmed and bool(sports or summary.get('rawCards'))
    empty_summary=summary.get('activeTab')=='resumen' and not confirmed and not summary.get('rawCards') and not any(k in summary.get('fields',{}) for k in ('played','goals','assists','directFreeHits','penalties','blueCards','redCards'))
    structure=await p.evaluate("""() => {const root=document.querySelector('.sidgad-player-overlay-shell,.sidgad-player-overlay-body');if(!root)return {};return {classes:[...new Set([...root.querySelectorAll('[class*="sidgad-player"]')].flatMap(e=>[...e.classList]))].slice(0,100),controls:[...root.querySelectorAll('[role="tab"],button[aria-controls],button[class*="tab"]')].map(e=>({label:(e.getAttribute('aria-label')||e.innerText||'').trim().slice(0,70),controls:e.getAttribute('aria-controls'),className:e.className})),tables:root.querySelectorAll('table').length}}""")
    guard(p)
    packet('jugadors',[{'playerId':PLAYER,'teamId':TEAM,'leagueId':LEAGUE,'identity':summary.get('identity',{}),'competition':summary.get('competition'),'sports':sports,'rawCards':summary.get('rawCards',{}) if confirmed else {},'matches':links,'profileValidated':validated,'summaryWithoutLeagueData':empty_summary}])
    packet('jugadors-diagnostic',[{'views':{k:{'fields':sorted(x.get('fields',{})),'activeTab':x.get('activeTab'),'competition':x.get('competition'),'leagueConfirmed':x.get('leagueConfirmed'),'cardFields':sorted(x.get('rawCards',{})),'tableInfo':x.get('tableInfo',[]),'labels':x.get('discoveredLabels',{}),'matches':len(x.get('matches',[]))} for k,x in views.items()},'structure':structure}])
    return {'fields':sorted(sports),'matchLinks':len(links),'validated':validated}

async def act(p):
    args={'league':LEAGUE,'match':MATCH}
    probe=await stable(p,adapt(acta.PROBE),args,lambda x:x.get('actaScope'))
    scope=p.locator('.sidgad-match-modal:visible')
    async def open_tab(pattern):
        options=[x for x in await scope.locator('.sidgad-modal-tab-btn,[role=tab],button,a').all() if await x.is_visible() and re.fullmatch(pattern,(await x.inner_text()).strip(),re.I)]
        if len(options)!=1:return False
        guard(p)
        await options[0].click(timeout=5000)
        await p.wait_for_timeout(1200)
        guard(p)
        return True
    await open_tab(r'(?:Ficha resumen|Resumen|Fitxa resum)')
    summary=await p.evaluate(acta.CAPTURE,{'league':LEAGUE,'mode':'summary'})
    guard(p)
    incidence=await p.evaluate(SUMMARY_INCIDENTS)
    guard(p)
    team_names=list({x.get('teamName') for x in summary.get('rows',[]) if x.get('teamName')})
    fixture={'leagueId':LEAGUE,'matchId':MATCH,'internalId':'RFEP:'+LEAGUE+':'+MATCH}
    events=summary_incidents(incidence.get('text',''),fixture,team_names,STAMP)
    video=await p.evaluate(VIDEO_LINK)
    guard(p)
    official={'rows':[],'validated':False}
    selected=await open_tab(r'(?:Acta partido|Acta del partido|Acta oficial|Acta)')
    if selected:
        try:
            tables=await stable(p,OFFICIAL_TABLES,None,lambda x:bool(x))
            expected_teams={side:next(iter(names)) for side in ('home','away') if len(names:={x.get('teamName') for x in summary.get('rows',[]) if x.get('side')==side and x.get('teamName')})==1}
            official=official_tables(tables,expected_teams)
        except RuntimeError:
            guard(p)
    # Link official rows to IDs only when side, number and normalized name agree.
    for row in official.get('rows',[]):
        name=sorted(standings.norm(row.get('name')).split())
        candidates=[x for x in summary.get('rows',[]) if x.get('side')==row.get('side') and x.get('shirtNumber')==row.get('shirtNumber') and x.get('playerId') and sorted(standings.norm(x.get('name')).split())==name]
        if len(candidates)==1:row['playerId']=candidates[0]['playerId']
    # Resolve duplicate shirt numbers only through independently matched
    # unique player IDs in the already captured summary, never by shirt alone.
    if not official.get('validated') and official.get('rows'):
        from collections import Counter
        rows=official['rows']
        counts=Counter((r['side'],r['shirtNumber']) for r in rows)
        duplicate=[r for r in rows if counts[r['side'],r['shirtNumber']]>1]
        ids=[(r['side'],str(r['playerId'])) for r in rows if r.get('playerId')]
        if duplicate and len(ids)==len(set(ids)) and all(str(r.get('playerId','')).isdigit() for r in duplicate) and {r['side'] for r in rows}=={'home','away'} and all(official.get('teams',{}).get(side,{}).get('name') and official.get('scoreCheck',{}).get(side,{}).get('matches') is True for side in ('home','away')):
            official['validated']=True
            official['validationNote']='Duplicate shirt number; distinct player IDs linked to summary.'
    guard(p)
    packet('actes',[{'matchId':MATCH,'summary':summary,'official':official,'video':video}])
    packet('incidencies-diagnostic',[{'matchId':MATCH,'summaryPanelFound':incidence.get('found',False),'parsedEvents':len(events),'officialTabFound':selected,'probe':{'tabs':probe.get('tabs'),'tables':probe.get('tables')}}])
    if incidence.get('found'):
        packet('incidencies',[{'matchId':MATCH,'incidents':events,'validated':bool(events) or 'NO HAY INCIDENCIAS' in incidence.get('text','').upper()}])
    return {'summaryRows':len(summary.get('rows',[])),'officialRows':len(official.get('rows',[])),'officialValidated':official.get('validated',False),'validated':official.get('validated',False),'incidentsValidated':bool(events) or 'NO HAY INCIDENCIAS' in incidence.get('text','').upper(),'incidents':len(events),'videoAvailable':video.get('available',False)}

async def statistics(p):
    # Kept outside the executable sequences until RFEP access is restored.
    from estadistiques_rfep import JS_SCORERS
    r=await stable(p,JS_SCORERS,{'league':LEAGUE,'season':SEASON},lambda x:bool(x.get('rows')))
    guard(p)
    packet('estadistiques',r['rows'],validated=r['validated'],headers=r['headers'],missingColumns=r.get('missingColumns',[]),invalid=r['invalid'],duplicates=r['duplicates'],inactiveRows=r.get('inactiveRows',0),rejected=r.get('rejected',[]))
    return {'tables':r['tableCount'],'playerRows':len(r['rows']),'validated':r['validated'],'invalid':r['invalid'],'duplicates':r['duplicates']}

STAGES=[
 ('classificacions-sigles-clubs',url(liga=LEAGUE,vista='clasificaciones'),classification),
 ('agenda-resultats',url(liga=LEAGUE,vista='calendar'),calendar),
 ('directe',ROOT,live),
 ('plantilles',url(liga=LEAGUE,vista='plantillas',filtro=TEAM),roster),
 ('jugador',url(liga=LEAGUE,vista='plantillas',filtro=TEAM,jugador=PLAYER,s=SEASON),profile),
 ('actes-incidencies',url(liga=LEAGUE,vista='calendar',filtro=TEAM,partido=MATCH),act),
 ('estadistiques',url(liga=LEAGUE,vista='estadisticas',filtro=TEAM),statistics),
]

async def main():
    async with async_playwright() as pw:
        browser=await pw.webkit.launch(headless=True)
        try:
            ctx=await browser.new_context(locale='es-ES',timezone_id='Europe/Madrid',viewport={'width':1360,'height':980})
            selected=[STAGES[i-1] for i in SEQUENCE] if BLOCK==0 else [STAGES[BLOCK-1]]
            for name,target,fn in selected:
                if blocked:break
                await run(ctx,name,target,fn)
        finally:await browser.close()

def incomplete():
    return any(r['status']!='ok' or r.get('validated') is False or r.get('incidentsValidated') is False for r in report['results'].values())

if __name__ == '__main__':
    timed_out=False
    fatal=False
    try:
        if BLOCK not in (0,*SEQUENCE) or RETRY not in (0,1):
            raise ValueError('Bloc o reintent invàlid')
        asyncio.run(asyncio.wait_for(main(),timeout=BUDGET if BLOCK else 420))
    except TimeoutError:
        timed_out=True
        report['timeout']=True
    except Exception as exc:
        fatal=True
        report['fatal']=str(exc)[:400]
    finally:
        report['deniedResponses']=blocked
        report['ancillaryFailures']=ancillary_failures
        report['complete']=bool(report['results']) and not (blocked or timed_out or fatal or incomplete())
        write('diagnostic',report)
        print(json.dumps(report,ensure_ascii=False,indent=2))
        next_block=0
        next_retry=0
        if BLOCK and not blocked and not fatal:
            if timed_out and RETRY==0:
                next_block=BLOCK
                next_retry=1
            elif BLOCK in SEQUENCE and SEQUENCE.index(BLOCK)+1<len(SEQUENCE):
                next_block=SEQUENCE[SEQUENCE.index(BLOCK)+1]
        if os.environ.get('GITHUB_OUTPUT'):
            with open(os.environ['GITHUB_OUTPUT'],'a',encoding='utf-8') as f:
                print('next_block='+str(next_block),file=f)
                print('next_retry='+str(next_retry),file=f)
                print('blocked='+str(bool(blocked)).lower(),file=f)
    sys.exit(0 if report['complete'] else 2)
