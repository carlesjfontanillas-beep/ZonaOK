#!/usr/bin/env python3
"""One-shot RFEP 3568 capture from ordinary public pages.
No scheduled runs, no retry after denial, no token reuse, no production writes.
Existing validated snapshots are kept even when additional access is denied.
"""
import asyncio,json,os,re
from pathlib import Path
from datetime import datetime,timezone
from playwright.async_api import async_playwright
import prova_webkit as pilot
from lectors import standings

BASE=Path('rfep-base')
OUT=Path('rfep-importacio-puntual')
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
clubs=read(BASE/'clubs/rfep-clubs.json')
agenda=read(BASE/'calendar/rfep-agenda.json')
results=read(BASE/'calendar/rfep-resultats.json')
standings_doc=read(BASE/'clubs/rfep-classificacions.json')
by_team={key(c['teamId']):c for c in clubs['rows']}
by_name={norm(c['team']):c for c in clubs['rows']}
by_match={key(x['matchId']):x for x in results['rows']}
assert len(by_team)==len(by_name)==14
assert len(agenda['rows'])==182 and len(by_match)==35
assert len({(norm(r['home']),norm(r['away'])) for r in agenda['rows']})==182
for r in agenda['rows']:
    assert key(r['leagueId'])==LEAGUE
    for side in ('home','away'):
        c=by_name[norm(r[side])]
        r[side+'TeamId']=c['teamId']
        r[side+'Logo']=c['teamLogo']
    r['competition']='OK LIGA MASCULINA'
for r in results['rows']:
    assert key(r['matchId']) in {key(x['matchId']) for x in agenda['rows']}
for name,d in [('clubs',clubs),('classificacions',standings_doc),('sigles',read(BASE/'clubs/rfep-sigles.json')),('agenda',agenda),('resultats',packet([r for r in agenda['rows'] if r.get('homeScore') is not None and r.get('awayScore') is not None],True,capturedAt=agenda.get('capturedAt')))]:
    write(OUT/('rfep-'+name+'.json'),{**d,'complete':True})
existing=read(BASE/'calendar/rfep-jugadors-observats.json')
write(OUT/'rfep-jugadors-observats.json',existing)
old_roster=read(BASE/'roster/rfep-plantilles.json')
old_act=read(BASE/'acts/rfep-actes.json')
rosters={key(old_roster['teamId']):old_roster}
acts={key(r['matchId']):r for r in old_act['rows']}
incidents={}
failures=[]
report={'source':'RFEP','leagueId':LEAGUE,'mode':'one-shot','startedAt':datetime.now(timezone.utc).isoformat(),'priorDeniedViewsExcluded':['individual player profile','general statistics'],'networkRetryCount':0}
def save():
    # Keep all independently observed match links when a full roster is added.
    known={(key(r['teamId']),key(r['playerId'])):{**r,'matches':list(r.get('matches',[]))} for r in existing['rows']}
    for team,d in rosters.items():
        for r in d['rows']:
            k=(team,key(r['id']))
            record=known.setdefault(k,{'playerId':k[1],'teamId':team,'matches':[]})
            record.update({'name':r['name'],'teamName':by_team[team]['team'],'sports':r.get('sports',{}),'profileValidated':False,'rosterCaptured':True})
    for mid,item in acts.items():
        fixture=by_match.get(mid)
        if not fixture:continue
        for row in item.get('summary',{}).get('rows',[]):
            side=row.get('side')
            if side not in ('home','away') or norm(row.get('teamName'))!=norm(fixture[side]):continue
            club=by_name[norm(fixture[side])]
            team=key(club['teamId']);pid=key(row.get('playerId'))
            if not pid.isdigit():continue
            k=(team,pid)
            record=known.setdefault(k,{'playerId':pid,'teamId':team,'name':row['name'],'teamName':club['team'],'sports':{},'profileValidated':False,'rosterCaptured':False,'matches':[]})
            if sorted(norm(record.get('name')).split())!=sorted(norm(row.get('name')).split()):continue
            entry={'matchId':mid,'side':side,'stats':row.get('stats',{}),'shirtNumber':row.get('shirtNumber'),'position':row.get('position'),'source':'RFEP-acta-resum'}
            record['matches']=[m for m in record.get('matches',[]) if key(m.get('matchId'))!=mid]+[entry]
    write(OUT/'rfep-plantilles.json',packet([{'teamId':k,'team':by_team[k]['team'],'players':d['rows'],'capturedAt':d.get('capturedAt')} for k,d in rosters.items()],len(rosters)==14))
    write(OUT/'rfep-jugadors-observats.json',packet(list(known.values()),False,profileValidated=False))
    official=sum(a.get('official',{}).get('validated') is True for a in acts.values())
    write(OUT/'rfep-actes.json',packet(list(acts.values()),official==len(by_match),officialValidated=official,totalExpected=len(by_match)))
    write(OUT/'rfep-incidencies.json',packet(list(incidents.values()),len(incidents)==len(by_match)))
    report.update({'teams':14,'rostersCaptured':len(rosters),'playersObserved':len(known),'actaSummariesCaptured':sum(bool(a.get('summary',{}).get('rows')) for a in acts.values()),'officialActasValidated':official,'expectedActas':len(by_match),'incidentMatchesValidated':len(incidents),'individualProfilesValidated':0,'generalStatisticsValidated':False,'deniedResponses':pilot.blocked,'failures':failures,'complete':False})
    write(OUT/'rfep-importacio-estat.json',report)
    print(json.dumps(report,ensure_ascii=False),flush=True)
async def capture(ctx,kind,ident,fn,target):
    # At most one visit to a public page. No retry on errors.
    pilot.OUT=OUT/'captures'/kind/ident
    pilot.OUT.mkdir(parents=True,exist_ok=True)
    page=None
    try:
        page=await pilot.open_page(ctx,target)
        result=await asyncio.wait_for(fn(page),timeout=55)
        pilot.guard(page)
        return result,pilot.OUT
    except Exception as e:
        failures.append({'type':kind,'id':ident,'error':str(e)[:250]})
        return None,None
    finally:
        if page:await page.close()
async def main():
    save()
    async with async_playwright() as pw:
        browser=await pw.webkit.launch(headless=True)
        try:
            ctx=await browser.new_context(locale='es-ES',timezone_id='Europe/Madrid',viewport={'width':1360,'height':980})
            # These public roster pages were accessible during the prior pilot.
            for team in by_team:
                if pilot.blocked:break
                if team in rosters:continue
                pilot.TEAM=team
                result,path=await capture(ctx,'plantilla',team,pilot.roster,pilot.url(liga=LEAGUE,vista='plantillas',filtro=team))
                if result and path:
                    d=read(path/'rfep-plantilles.json')
                    rows=d['rows']
                    if rows and key(d.get('teamId'))==team and all(key(r['team'])==team and key(r['league'])==LEAGUE and key(r['id']).isdigit() for r in rows) and len({key(r['id']) for r in rows})==len(rows):
                        rosters[team]=d
                    else:failures.append({'type':'plantilla','id':team,'error':'Invalid roster identity'})
                save()
                if not pilot.blocked:await asyncio.sleep(2)
            for mid,f in by_match.items():
                if pilot.blocked:break
                if acts.get(mid,{}).get('official',{}).get('validated') and mid in incidents:continue
                pilot.MATCH=mid
                pilot.TEAM=key(by_name[norm(f['home'])]['teamId'])
                result,path=await capture(ctx,'acta',mid,pilot.act,pilot.url(liga=LEAGUE,vista='calendar',partido=mid))
                if result and path:
                    d=read(path/'rfep-actes.json')['rows']
                    if len(d)==1 and key(d[0].get('matchId'))==mid:
                        item=d[0]
                        summary=item.get('summary',{}).get('rows',[])
                        if summary and all(r.get('side') in ('home','away') and norm(r.get('teamName'))==norm(f[r['side']]) for r in summary):
                            official=item.get('official',{})
                            if official.get('validated'):
                                for side in ('home','away'):
                                    actual=official.get('teams',{}).get(side,{})
                                    if norm(actual.get('name'))!=norm(f[side]) or actual.get('score')!=f.get(side+'Score'):
                                        official['validated']=False
                            acts[mid]=item
                            ip=path/'rfep-incidencies.json'
                            if ip.exists():
                                ir=read(ip)['rows']
                                if len(ir)==1 and key(ir[0].get('matchId'))==mid and ir[0].get('validated') is True:incidents[mid]=ir[0]
                        else:failures.append({'type':'acta','id':mid,'error':'Unverified match teams'})
                save()
                if not pilot.blocked:await asyncio.sleep(2)
        finally:await browser.close()
    report['finishedAt']=datetime.now(timezone.utc).isoformat()
    save()
    # The report deliberately remains incomplete until all missing source views are validated.
    if pilot.blocked:raise SystemExit(2)
if __name__=='__main__':
    asyncio.run(main())
