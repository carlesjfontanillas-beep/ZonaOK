#!/usr/bin/env python3
"""RFEP 3568 one-shot completion. Only ordinary public browser navigation.
No API tokens, no denial retries, no schedules, no FECAPA or production writes.
"""
import asyncio,json,re
from pathlib import Path
from datetime import datetime,timezone
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright
import prova_webkit as pilot
from lectors import standings

BASE=Path('rfep-base')
OUT=Path('rfep-completacio')
OUT.mkdir(exist_ok=True)
LEAGUE='3568'
def read(p):
    d=json.loads(p.read_text(encoding='utf-8'))
    assert d['source']=='RFEP'
    return d
def write(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def packet(rows,complete=False,**meta):
    return {'source':'RFEP','leagueId':LEAGUE,'complete':complete,'rows':rows,**meta}
def norm(v):return standings.norm(v)
def key(v):return str(v or '')
def namekey(v):return sorted(norm(v).split())
results=read(BASE/'rfep-resultats.json')['rows']
fixtures={key(x['matchId']):x for x in results}
old_acts=read(BASE/'rfep-actes.json')
acts={key(r['matchId']):r for r in old_acts['rows']}
old_inc=read(BASE/'rfep-incidencies.json')
incidents={key(r['matchId']):r for r in old_inc['rows']}
rosters=read(BASE/'rfep-plantilles.json')
observed=read(BASE/'rfep-jugadors-observats.json')
players={(key(r['teamId']),key(r['playerId'])):r for r in observed['rows']}
assert len(fixtures)==len(acts)==len(incidents)==35
assert len(rosters['rows'])==14 and len(players)==181
assert all(t.isdigit() and p.isdigit() for t,p in players)
profiles={}
identity_only={}
previous_profiles=BASE/'rfep-fitxes.json'
if previous_profiles.exists():
    for r in read(previous_profiles)['rows']:
        k=(key(r.get('teamId')),key(r.get('playerId')))
        if k not in players or namekey(r.get('identity',{}).get('name'))!=namekey(players[k]['name']):continue
        if r.get('profileValidated') is True:profiles[k]=r
        elif r.get('identityValidated') is True:identity_only[k]=r
stats=read(BASE/'rfep-estadistiques.json') if (BASE/'rfep-estadistiques.json').exists() else None
failures=[]
report={'source':'RFEP','leagueId':LEAGUE,'mode':'one-shot','startedAt':datetime.now(timezone.utc).isoformat(),'networkRetryCount':0}
def save():
    for name in ('clubs','sigles','agenda','resultats','classificacions','plantilles','incidencies'):
        if name=='incidencies':
            d=packet(list(incidents.values()),len(incidents)==len(fixtures))
        else:d=read(BASE/('rfep-'+name+'.json'))
        write(OUT/('rfep-'+name+'.json'),d)
    official=sum(r.get('official',{}).get('validated') is True for r in acts.values())
    write(OUT/'rfep-actes.json',packet(list(acts.values()),official==len(fixtures),officialValidated=official,totalExpected=len(fixtures)))
    # Merge source-validated profile cards and existing captured acta match records.
    enriched=[]
    for (team,pid),r in players.items():
        rec={**r,'matches':[],'profileValidated':False}
        for mid,item in acts.items():
            f=fixtures[mid]
            for row in item.get('summary',{}).get('rows',[]):
                side=row.get('side')
                if side not in ('home','away') or key(f.get(side+'TeamId'))!=team or key(row.get('playerId'))!=pid:continue
                if namekey(row.get('name'))!=namekey(r['name']):continue
                rec['matches'].append({'matchId':mid,'side':side,'stats':row.get('stats',{}),'position':row.get('position'),'shirtNumber':row.get('shirtNumber'),'source':'RFEP-acta-resum'})
        if (team,pid) in profiles:rec['profile']=profiles[team,pid];rec['profileValidated']=True
        elif (team,pid) in identity_only:rec['profile']=identity_only[team,pid];rec['identityValidated']=True
        enriched.append(rec)
    write(OUT/'rfep-jugadors-observats.json',packet(enriched,len(profiles)==len(players),profileValidated=len(profiles)))
    write(OUT/'rfep-fitxes.json',packet([*profiles.values(),*identity_only.values()],len(profiles)==len(players),totalExpected=len(players),validatedProfiles=len(profiles),identityOnly=len(identity_only)))
    if stats is not None:write(OUT/'rfep-estadistiques.json',stats)
    report.update({'teams':14,'rostersCaptured':14,'playersObserved':len(players),'actaSummariesCaptured':len(acts),'officialActasValidated':official,'expectedActas':len(fixtures),'incidentMatchesValidated':len(incidents),'individualProfilesValidated':len(profiles),'identityOnlyProfiles':len(identity_only),'expectedProfiles':len(players),'generalStatisticsValidated':bool(stats and stats.get('validated')),'generalStatisticsRows':len(stats.get('rows',[])) if stats else 0,'deniedResponses':pilot.blocked,'failures':failures,'complete':official==len(fixtures) and len(profiles)==len(players) and bool(stats and stats.get('validated') and stats.get('complete'))})
    write(OUT/'rfep-importacio-estat.json',report)
    print(json.dumps({k:v for k,v in report.items() if k!='failures'},ensure_ascii=False),flush=True)

async def capture(ctx,kind,ident,fn,target):
    # A single ordinary navigation to each source view. No credentials or retries.
    pilot.OUT=OUT/'captures'/kind/ident
    pilot.OUT.mkdir(parents=True,exist_ok=True)
    page=None
    try:
        page=await pilot.open_page(ctx,target)
        result=await asyncio.wait_for(fn(page),timeout=65)
        pilot.guard(page)
        return result,pilot.OUT
    except Exception as e:
        failures.append({'type':kind,'id':ident,'error':str(e)[:250]})
        return None,None
    finally:
        if page:await page.close()

async def capture_act(ctx,mid):
    f=fixtures[mid]
    pilot.MATCH=mid
    pilot.TEAM=key(f['homeTeamId'])
    result,path=await capture(ctx,'acta',mid,pilot.act,pilot.url(liga=LEAGUE,vista='calendar',partido=mid))
    if not result:return False
    rows=read(path/'rfep-actes.json')['rows']
    if len(rows)!=1 or key(rows[0].get('matchId'))!=mid:return False
    item=rows[0];o=item.get('official',{})
    valid=bool(o.get('validated'))
    for side in ('home','away'):
        team=o.get('teams',{}).get(side,{})
        if norm(team.get('name'))!=norm(f[side]) or team.get('score')!=f.get(side+'Score'):valid=False
    if not valid:
        # Keep the previously validated summary and incidence records, but retain
        # only structural diagnostics from the failed official read.
        failures.append({'type':'acta','id':mid,'error':'Official structure or match identity not validated','layout':o.get('layoutDiagnostic',[]),'layoutRows':o.get('layoutRows',[])})
        return False
    acts[mid]={**acts[mid],'official':o,'video':item.get('video',acts[mid].get('video'))}
    return True

async def capture_profile(ctx,team,pid):
    pilot.TEAM=team;pilot.PLAYER=pid
    async def exact_profile(p):
        q=parse_qs(urlparse(p.url).query)
        if q.get('jugador')!=[pid] or q.get('liga')!=[LEAGUE] or q.get('filtro')!=[team]:raise RuntimeError('Profile URL identity mismatch')
        return await pilot.profile(p)
    result,path=await capture(ctx,'fitxa',team+'-'+pid,exact_profile,pilot.url(liga=LEAGUE,vista='plantillas',filtro=team,jugador=pid,s=pilot.SEASON))
    if not result:return False
    rows=read(path/'rfep-jugadors.json')['rows']
    if len(rows)!=1:return False
    p=rows[0]
    if key(p.get('playerId'))!=pid or key(p.get('teamId'))!=team or namekey(p.get('identity',{}).get('name'))!=namekey(players[team,pid]['name']):
        failures.append({'type':'fitxa','id':team+'-'+pid,'error':'Player identity not validated'})
        return False
    if p.get('profileValidated') is True:
        profiles[team,pid]=p
        identity_only.pop((team,pid),None)
        return True
    if p.get('summaryWithoutLeagueData') and not players[team,pid].get('sports',{}).get('played') and not players[team,pid].get('matches'):
        identity_only[team,pid]={**p,'identityValidated':True,'profileValidated':False,'sports':{},'status':'no-league-data-visible'}
        return True
    failures.append({'type':'fitxa','id':team+'-'+pid,'error':'Competition or sports data not validated','summaryWithoutLeagueData':p.get('summaryWithoutLeagueData',False)})
    return False

async def main():
    global stats
    save()
    async with async_playwright() as pw:
        browser=await pw.webkit.launch(headless=True)
        try:
            ctx=await browser.new_context(locale='es-ES',timezone_id='Europe/Madrid',viewport={'width':1360,'height':980})
            # The previous 48 ordinary roster/acta page visits succeeded without
            # denial. First validate one official acta before requesting the rest.
            first=next((mid for mid in ['34441',*fixtures] if not acts[mid].get('official',{}).get('validated')),None)
            if first is None or await capture_act(ctx,first):
                save()
                for mid in fixtures:
                    if pilot.blocked:break
                    if mid==first or acts[mid].get('official',{}).get('validated'):continue
                    await asyncio.sleep(2)
                    await capture_act(ctx,mid)
                    save()
            else:
                report['actaBulkHeld']='First official acta not validated; avoid repeating a parsing error.'
                save()
            # Statistics and profiles are separate normal public views. Do not
            # replay signed API URLs or any previously denied subresource URL.
            # A fresh access denial immediately stops every remaining capture.
            if not pilot.blocked:
                result,path=await capture(ctx,'estadistiques',LEAGUE,pilot.statistics,pilot.url(liga=LEAGUE,vista='estadisticas'))
                if result and path:
                    d=read(path/'rfep-estadistiques.json')
                    valid=d.get('validated') is True and bool(d['rows']) and all((key(r['teamId']),key(r['playerId'])) in players for r in d['rows'])
                    stats={**d,'validated':valid,'complete':valid and {(key(r['teamId']),key(r['playerId'])) for r in d['rows']}==set(players),'coverage':'Visible league table; complete only when all 181 captured player/team identities are represented.'}
                    if not valid:failures.append({'type':'estadistiques','id':LEAGUE,'error':'Unverified ranking rows or identities'})
                save()
            if not pilot.blocked:
                pending=[k for k in players if k not in profiles and k not in identity_only]
                # Prioritize actual participants, keep inactive profiles separate.
                pending.sort(key=lambda k:not bool(players[k].get('sports',{}).get('played') or players[k].get('matches')))
                consecutive=0
                for team,pid in pending:
                    if pilot.blocked:break
                    await asyncio.sleep(2)
                    ok=await capture_profile(ctx,team,pid)
                    consecutive=0 if ok else consecutive+1
                    save()
                    if consecutive>=3:
                        report['profilesBulkHeld']='Three consecutive identity/data failures; no further visits.'
                        break
        finally:await browser.close()
    report['finishedAt']=datetime.now(timezone.utc).isoformat()
    save()
    if not report['complete']:raise SystemExit(2)
if __name__=='__main__':asyncio.run(main())
