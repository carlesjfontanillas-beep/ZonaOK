#!/usr/bin/env python3
"""RFEP one-time capture of missing sports details, using published fixture IDs.
No schedule, no FECAPA requests, no direct API calls or credentials.
Stop on access denial. Keep verified partial packets separate from production.
"""
import asyncio,json,os
from datetime import datetime,timezone
from pathlib import Path
from playwright.async_api import async_playwright
import prova_webkit as pilot
from lectors import standings

OUT=Path('rfep-detalls-pendents')
OUT.mkdir(exist_ok=True)
ORDER=['3569','3571','3574','3575','3572','3573','3592','3593']
STAMP=datetime.now(timezone.utc).isoformat()
def read(p):
    d=json.loads(Path(p).read_text(encoding='utf-8'))
    assert d['source']=='RFEP',p
    return d
def write(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def key(v):return str(v or '')
def norm(v):return standings.norm(v)
def names(v):return sorted(norm(v).split())
allclubs=read('esp/clubs.json')['rows']
allresults=read('esp/resultats.json')['rows']
base=Path('rfep-detalls-base')
report={'source':'RFEP','capturedAt':STAMP,'mode':'one-shot','competitions':{},'deniedResponses':[],'networkRetryCount':0}
def packet(lid,rows,complete=False,**kw):
    return {'source':'RFEP','leagueId':lid,'capturedAt':STAMP,'rows':rows,'complete':complete,**kw}
def league(lid):
    clubs=[c for c in allclubs if key(c.get('leagueId'))==lid]
    fixtures=[r for r in allresults if key(r.get('leagueId'))==lid]
    byname={norm(c['team']):c for c in clubs}
    byid={key(c['teamId']):c for c in clubs if key(c.get('teamId')).isdigit()}
    bymatch={key(r['matchId']):r for r in fixtures}
    assert len(byname)==len(clubs) and len(bymatch)==len(fixtures)
    assert all(m.isdigit() for m in bymatch)
    assert all(norm(f[side]) in byname for f in fixtures for side in ('home','away'))
    return byname,byid,bymatch

class State:
    def __init__(self,lid):
        self.lid=lid
        self.byname,self.byid,self.fixtures=league(lid)
        self.rosters={};self.acts={};self.incidents={};self.failures=[]
        self.dir=OUT/lid
        if (base/lid/'rfep-plantilles.json').exists():
            for r in read(base/lid/'rfep-plantilles.json')['rows']:
                team=key(r['teamId'])
                if team in self.byid and norm(r['team'])==norm(self.byid[team]['team']):self.rosters[team]=r
        if (base/lid/'rfep-actes.json').exists():
            for a in read(base/lid/'rfep-actes.json')['rows']:
                if self.valid_summary(a):self.acts[key(a['matchId'])]=a
        if (base/lid/'rfep-incidencies.json').exists():
            for i in read(base/lid/'rfep-incidencies.json')['rows']:
                if key(i['matchId']) in self.acts and i.get('validated') is True:self.incidents[key(i['matchId'])]=i
    def valid_summary(self,a):
        f=self.fixtures.get(key(a.get('matchId')))
        rows=a.get('summary',{}).get('rows',[])
        return bool(f and rows and {r.get('side') for r in rows}=={'home','away'} and all(norm(r.get('teamName'))==norm(f[r['side']]) for r in rows))
    def save(self):
        lid=self.lid
        observed={}
        for tid,d in self.rosters.items():
            for r in d['players']:
                pid=key(r['id'])
                observed[(tid,pid)]={'leagueId':lid,'playerId':pid,'teamId':tid,'name':r['name'],'teamName':d['team'],'sports':r.get('sports',{}),'matches':[],'profileValidated':False,'rosterCaptured':True}
        for mid,a in self.acts.items():
            f=self.fixtures[mid]
            for r in a.get('summary',{}).get('rows',[]):
                side=r['side'];team=self.byname[norm(f[side])]
                tid=key(team.get('teamId'));pid=key(r.get('playerId'))
                if not tid.isdigit() or not pid.isdigit():continue
                k=(tid,pid)
                item=observed.setdefault(k,{'leagueId':lid,'playerId':pid,'teamId':tid,'name':r['name'],'teamName':team['team'],'sports':{},'matches':[],'profileValidated':False,'rosterCaptured':False})
                if names(item['name'])!=names(r['name']):continue
                item['matches']=[m for m in item['matches'] if m['matchId']!=mid]+[{'matchId':mid,'side':side,'stats':r.get('stats',{}),'shirtNumber':r.get('shirtNumber'),'position':r.get('position'),'source':'RFEP-acta-resum'}]
        official=sum(a.get('official',{}).get('validated') is True for a in self.acts.values())
        complete_rosters=len(self.rosters)==len(self.byname)
        write(self.dir/'rfep-plantilles.json',packet(lid,list(self.rosters.values()),complete_rosters,totalExpected=len(self.byname)))
        write(self.dir/'rfep-jugadors-observats.json',packet(lid,list(observed.values()),False,rostersComplete=complete_rosters))
        write(self.dir/'rfep-actes.json',packet(lid,list(self.acts.values()),official==len(self.fixtures),totalExpected=len(self.fixtures),officialValidated=official))
        write(self.dir/'rfep-incidencies.json',packet(lid,list(self.incidents.values()),len(self.incidents)==len(self.fixtures),totalExpected=len(self.fixtures)))
        report['competitions'][lid]={'teams':len(self.byname),'teamsWithId':len(self.byid),'rostersCaptured':len(self.rosters),'playersObserved':len(observed),'actaSummariesCaptured':len(self.acts),'officialActasValidated':official,'expectedActas':len(self.fixtures),'incidentMatchesValidated':len(self.incidents),'missingRosterTeamIds':[c['team'] for c in self.byname.values() if not key(c.get('teamId')).isdigit()],'failures':self.failures}
        report['deniedResponses']=pilot.blocked
        write(OUT/'rfep-detalls-estat.json',report)
        print(json.dumps({k:v for k,v in report['competitions'][lid].items() if k!='failures'}|{'leagueId':lid,'deniedResponses':pilot.blocked},ensure_ascii=False),flush=True)

async def capture(ctx,s,kind,ident,fn,target):
    pilot.LEAGUE=s.lid
    pilot.OUT=s.dir/'captures'/kind/ident
    pilot.OUT.mkdir(parents=True,exist_ok=True)
    p=None
    try:
        p=await pilot.open_page(ctx,target)
        await asyncio.wait_for(fn(p),timeout=65)
        pilot.guard(p)
        return pilot.OUT
    except Exception as e:
        s.failures.append({'type':kind,'id':ident,'error':str(e)[:250]})
        return None
    finally:
        if p:await p.close()

async def rosters(ctx,s,targets=None):
    for tid,c in s.byid.items():
        if targets is not None and tid not in targets:continue
        if pilot.blocked:break
        if tid in s.rosters:continue
        pilot.TEAM=tid
        path=await capture(ctx,s,'plantilla',tid,pilot.roster,pilot.url(liga=s.lid,vista='plantillas',filtro=tid))
        if path:
            d=read(path/'rfep-plantilles.json');rows=d['rows']
            if rows and key(d.get('teamId'))==tid and key(d.get('leagueId'))==s.lid and all(key(r['team'])==tid and key(r['league'])==s.lid and key(r['id']).isdigit() for r in rows) and len({key(r['id']) for r in rows})==len(rows):
                s.rosters[tid]={'teamId':tid,'team':c['team'],'players':rows,'capturedAt':d.get('capturedAt')}
            else:s.failures.append({'type':'plantilla','id':tid,'error':'Roster identity mismatch'})
        s.save()
        if not pilot.blocked:await asyncio.sleep(2)

async def acts(ctx,s,targets=None):
    for mid,f in s.fixtures.items():
        if targets is not None and mid not in targets:continue
        if pilot.blocked:break
        # Do not keep recapturing valid summaries while official parser is unresolved.
        if mid in s.acts and mid in s.incidents:continue
        pilot.MATCH=mid
        pilot.TEAM=key(f.get('homeTeamId'))
        path=await capture(ctx,s,'acta',mid,pilot.act,pilot.url(liga=s.lid,vista='calendar',partido=mid))
        if path:
            d=read(path/'rfep-actes.json')['rows']
            if len(d)==1 and key(d[0].get('matchId'))==mid and s.valid_summary(d[0]):
                item=d[0];o=item.get('official',{})
                if o.get('validated'):
                    for side in ('home','away'):
                        team=o.get('teams',{}).get(side,{})
                        if norm(team.get('name'))!=norm(f[side]) or team.get('score')!=f.get(side+'Score'):o['validated']=False
                previous=s.acts.get(mid,{})
                if previous.get('official',{}).get('validated') and not o.get('validated'):
                    item['official']=previous['official']
                s.acts[mid]=item
                ip=path/'rfep-incidencies.json'
                if ip.exists():
                    ir=read(ip)['rows']
                    if len(ir)==1 and key(ir[0].get('matchId'))==mid and ir[0].get('validated') is True:s.incidents[mid]=ir[0]
            else:s.failures.append({'type':'acta','id':mid,'error':'Match teams or summary not verified'})
        s.save()
        if not pilot.blocked:await asyncio.sleep(2)

async def main():
    states=[State(lid) for lid in ORDER]
    for s in states:s.save()
    async with async_playwright() as pw:
        browser=await pw.webkit.launch(headless=True)
        try:
            ctx=await browser.new_context(locale='es-ES',timezone_id='Europe/Madrid',viewport={'width':1360,'height':980})
            # Prioritize all roster captures, then historical acta summaries.
            for s in states:
                if pilot.blocked:break
                await rosters(ctx,s)
            for s in states:
                if pilot.blocked:break
                await acts(ctx,s)
        finally:await browser.close()
    report['finishedAt']=datetime.now(timezone.utc).isoformat()
    report['completeRosterAndSummaryData']=all(x['rostersCaptured']==x['teams'] and x['actaSummariesCaptured']==x['expectedActas'] and x['incidentMatchesValidated']==x['expectedActas'] for x in report['competitions'].values())
    report['deniedResponses']=pilot.blocked
    write(OUT/'rfep-detalls-estat.json',report)
    print(json.dumps(report,ensure_ascii=False))
    if pilot.blocked or not report['completeRosterAndSummaryData']:raise SystemExit(2)
if __name__=='__main__':asyncio.run(main())
