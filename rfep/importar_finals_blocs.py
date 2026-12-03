#!/usr/bin/env python3
"""RFEP completion from published verified data. One-shot chain, bounded checkpoints."""
import asyncio,json,os,re,sys,time,unicodedata
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright
import prova_webkit as pilot
from lectors import players
OUT=Path('rfep-finals');OUT.mkdir(exist_ok=True)
BASE=Path('rfep-finals-base')
ESP=Path('esp')
MAX_BLOCKS=400;MAX_ATTEMPTS=2;MAX_TASKS=8;SOFT_SECONDS=240
BLOCK=int(os.environ.get('RFEP_FINAL_BLOCK','1'))
STATE=OUT/'rfep-final-estat.json'
DENIAL=OUT/'rfep-denegacio.json'
STAMP=datetime.now(timezone.utc).isoformat()
def read(p):
    d=json.loads(p.read_text(encoding='utf-8'));assert d['source']=='RFEP',p;return d
def write(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    t=p.with_name(p.name+'.tmp');t.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');t.replace(p)
def key(x):return str(x or '')
def norm(x):return ' '.join(''.join(c for c in unicodedata.normalize('NFD',str(x or '')) if unicodedata.category(c)!='Mn').upper().split())
def namekey(x):return tuple(sorted(re.findall(r'\w+',norm(x))))
def packet(lid,rows,**kw):return {'source':'RFEP','leagueId':lid,'capturedAt':STAMP,'rows':rows,**kw}
def choose(r,fields):return {k:r[k] for k in fields.split() if k in r}
SPORTS='number position played goals assists goalsAgainst saves foulsCommitted foulsReceived yellowCards blueCards redCards directFreeHits penalties goalsPerGame'
order=['3568','3569','3571','3574','3575','3572','3573','3592','3593']
published_clubs=read(ESP/'clubs.json')['rows']
published_players=read(ESP/'jugadors-parcial.json')['rows']
published_rosters=read(ESP/'plantilles.json')['rows']
published_results=read(ESP/'resultats.json')['rows']
published_acts=read(ESP/'actes.json')['rows']
published_inc=read(ESP/'incidencies.json')['rows']
class League:
    def __init__(self,lid):
        self.lid=lid
        self.clubs={norm(r['team']):dict(r) for r in published_clubs if key(r['leagueId'])==lid}
        self.fixtures={key(r['matchId']):r for r in published_results if key(r['leagueId'])==lid}
        self.name=next(iter(self.fixtures.values()))['competition']
        self.rosters={key(r['teamId']):r for r in published_rosters if key(r['leagueId'])==lid}
        self.players={(key(r['teamId']),key(r['playerId'])):r for r in published_players if key(r['leagueId'])==lid}
        self.acts={key(r['matchId']):r for r in published_acts if key(r['leagueId'])==lid}
        self.incidents={key(r['matchId']):r for r in published_inc if key(r['leagueId'])==lid}
        self.profiles={};self.stats=None
        folder=BASE/lid
        if folder.is_dir():
            for n,attr,fn in [('clubs','clubs',lambda r:norm(r['team'])),('plantilles','rosters',lambda r:key(r['teamId'])),('jugadors-observats','players',lambda r:(key(r['teamId']),key(r['playerId']))),('actes','acts',lambda r:key(r['matchId'])),('incidencies','incidents',lambda r:key(r['matchId'])),('fitxes','profiles',lambda r:(key(r['teamId']),key(r['playerId'])))]:
                p=folder/('rfep-'+n+'.json')
                if p.exists():
                    d=read(p);assert key(d['leagueId'])==lid
                    getattr(self,attr).update({fn(r):r for r in d['rows']})
            p=folder/'rfep-estadistiques.json'
            if p.exists():self.stats=read(p)
        if lid=='3568' and BLOCK==1:
            # Import the independently validated source profiles and ranking.
            p=BASE/'masculina'/'rfep-fitxes.json'
            if p.exists():
                for r in read(p)['rows']:
                    k=(key(r['teamId']),key(r['playerId']))
                    if k in self.players and namekey(r.get('identity',{}).get('name'))==namekey(self.players[k]['name']) and (r.get('profileValidated') or r.get('identityValidated')):self.profiles[k]=r
            p=BASE/'masculina'/'rfep-estadistiques.json'
            if p.exists():
                d=read(p)
                if d.get('validated') and {(key(r['teamId']),key(r['playerId'])) for r in d['rows']}==set(self.players):self.stats=d
        self.reconcile()
    def reconcile(self):
        for tid,roster in self.rosters.items():
            for r in roster['players']:
                k=(tid,key(r['id']))
                item=self.players.setdefault(k,{'leagueId':self.lid,'playerId':k[1],'teamId':tid,'name':r['name'],'teamName':roster['team'],'competition':self.name,'sports':{},'matches':[],'profileValidated':False})
                if namekey(item['name'])==namekey(r['name']):
                    item['sports']={**choose(r.get('sports',{}),SPORTS),**item.get('sports',{})}
        for mid,a in self.acts.items():
            f=self.fixtures.get(mid)
            if not f:continue
            for r in a.get('summary',{}).get('rows',[]):
                side=r.get('side')
                if side not in ('home','away') or norm(r.get('teamName'))!=norm(f[side]):continue
                team=self.clubs.get(norm(f[side]),{})
                tid=key(team.get('teamId'));pid=key(r.get('playerId'))
                if not tid.isdigit() or not pid.isdigit():continue
                item=self.players.setdefault((tid,pid),{'leagueId':self.lid,'playerId':pid,'teamId':tid,'name':r['name'],'teamName':f[side],'competition':self.name,'sports':{},'matches':[],'profileValidated':False})
                if namekey(item['name'])!=namekey(r['name']):continue
                item['matches']=[m for m in item.get('matches',[]) if key(m.get('matchId'))!=mid]+[{'matchId':mid,'side':side,'stats':choose(r.get('stats',{}),SPORTS),'shirtNumber':r.get('shirtNumber'),'position':r.get('position'),'source':'RFEP-acta-resum'}]
        if self.stats and self.stats.get('validated'):
            for r in self.stats['rows']:
                k=(key(r['teamId']),key(r['playerId']))
                if k in self.players:
                    self.players[k]['sports'].update({k:v for k,v in choose(r,SPORTS).items() if v is not None})
        for k,r in self.profiles.items():
            if k in self.players and r.get('profileValidated'):
                self.players[k]['profileValidated']=True
                self.players[k]['sports'].update(choose(r.get('sports',{}),SPORTS))
    def save(self):
        self.reconcile()
        folder=OUT/self.lid
        for n,rows in [('clubs',self.clubs.values()),('plantilles',self.rosters.values()),('jugadors-observats',self.players.values()),('actes',self.acts.values()),('incidencies',self.incidents.values()),('fitxes',self.profiles.values())]:
            write(folder/('rfep-'+n+'.json'),packet(self.lid,list(rows)))
        if self.stats:write(folder/'rfep-estadistiques.json',self.stats)
    def coverage(self):
        return {'teams':len(self.clubs),'teamsWithId':sum(key(r.get('teamId')).isdigit() for r in self.clubs.values()),'rosters':len(self.rosters),'players':len(self.players),'officialActasValidated':sum(r.get('officialValidated') is True for r in self.acts.values()),'expectedActas':len(self.fixtures),'profilesValidated':sum(r.get('profileValidated') is True for r in self.profiles.values()),'identityOnly':sum(r.get('identityValidated') is True and not r.get('profileValidated') for r in self.profiles.values()),'statisticsValidated':bool(self.stats and self.stats.get('validated')),'statisticsRows':len(self.stats.get('rows',[])) if self.stats else 0,'statisticsRosterCoverage':self.stats.get('rosterCoverage') if self.stats else None}
def tasks(leagues,attempts):
    pending=[]
    def add(s,kind,ident):pending.append((s,kind,ident,s.lid+':'+kind+':'+ident))
    for s in leagues:
        if any(not key(c.get('teamId')).isdigit() for c in s.clubs.values()):add(s,'teams','all')
        for c in s.clubs.values():
            tid=key(c.get('teamId'))
            if tid.isdigit() and tid not in s.rosters:add(s,'roster',tid)
        for mid in s.fixtures:
            if not s.acts.get(mid,{}).get('officialValidated'):add(s,'acta',mid)
        if not (s.stats and s.stats.get('validated')):add(s,'stats','all')
        for k,r in s.players.items():
            if k not in s.profiles:add(s,'profile',':'.join(k))
    priorities={'teams':0,'roster':1,'acta':2,'stats':3,'profile':4}
    eligible=[t for t in pending if attempts.get(t[3],0)<MAX_ATTEMPTS]
    eligible.sort(key=lambda t:(priorities[t[1]],attempts.get(t[3],0)>0))
    return eligible,[t[3] for t in pending if attempts.get(t[3],0)>=MAX_ATTEMPTS]
def public_row(r):
    return {**choose(r,'playerId name teamName side shirtNumber playerCategory position captain startingFive'),'stats':choose(r.get('stats',{}),SPORTS)}
def install_guard():
    original=pilot.observe
    def observe(res):
        original(res);h=urlparse(res.url).hostname or ''
        if res.status in (401,403,429,503) and (h=='sidgad.com' or h.endswith('.sidgad.com')):pilot.blocked.append({'host':h,'status':res.status})
        if pilot.blocked:write(DENIAL,{'source':'RFEP','deniedResponses':pilot.blocked})
    pilot.observe=observe
async def capture(ctx,s,kind,ident):
    lid=s.lid;pilot.LEAGUE=lid
    pilot.OUT=OUT/'captures'/lid/kind/ident.replace(':','-');pilot.OUT.mkdir(parents=True,exist_ok=True)
    p=None
    try:
        if kind=='teams':target=pilot.url(liga=lid,vista='plantillas')
        elif kind=='roster':pilot.TEAM=ident;target=pilot.url(liga=lid,vista='plantillas',filtro=ident)
        elif kind=='acta':pilot.MATCH=ident;target=pilot.url(liga=lid,vista='calendar',partido=ident)
        elif kind=='stats':target=pilot.url(liga=lid,vista='estadisticas')
        else:
            pilot.TEAM,pilot.PLAYER=ident.split(':')
            target=pilot.url(liga=lid,vista='plantillas',filtro=pilot.TEAM,jugador=pilot.PLAYER,s=pilot.SEASON)
        p=await pilot.open_page(ctx,target)
        if kind=='teams':
            d=await pilot.stable(p,players.DISCOVER,{'league':lid,'season':pilot.SEASON},lambda x:len(x)>=len(s.clubs))
            mapping={}
            for r in d:
                n=norm(r.get('label'));tid=key(r.get('id'))
                if n in s.clubs and tid.isdigit():
                    if n in mapping and mapping[n]!=tid:raise RuntimeError('Conflicting cup team IDs')
                    mapping[n]=tid
            if len(mapping)!=len(s.clubs) or len(set(mapping.values()))!=len(mapping):raise RuntimeError('Cup team identity incomplete')
            for n,tid in mapping.items():s.clubs[n]['teamId']=tid
        elif kind=='roster':
            await pilot.roster(p)
            d=read(pilot.OUT/'rfep-plantilles.json');rows=d['rows']
            team=next(c for c in s.clubs.values() if key(c.get('teamId'))==ident)
            if not rows or key(d['teamId'])!=ident or key(d['leagueId'])!=lid or not all(key(r['team'])==ident and key(r['league'])==lid and key(r['id']).isdigit() for r in rows) or len({key(r['id']) for r in rows})!=len(rows):raise RuntimeError('Roster identities invalid')
            s.rosters[ident]={'leagueId':lid,'teamId':ident,'team':team['team'],'players':rows}
        elif kind=='acta':
            await pilot.act(p)
            d=read(pilot.OUT/'rfep-actes.json')['rows'];f=s.fixtures[ident]
            if len(d)!=1 or key(d[0]['matchId'])!=ident:raise RuntimeError('Acta ID mismatch')
            a=d[0];o=a['official'];summary=a['summary']['rows']
            if not o.get('validated') or {r['side'] for r in summary}!={'home','away'} or not all(norm(r['teamName'])==norm(f[r['side']]) for r in summary):raise RuntimeError('Official acta or summary not validated')
            if not all(norm(o['teams'][side]['name'])==norm(f[side]) and o['teams'][side]['score']==f[side+'Score'] for side in ('home','away')):raise RuntimeError('Acta score/team mismatch')
            s.acts[ident]={'leagueId':lid,'matchId':ident,'summaryRowCount':len(summary),'summary':{'rows':[public_row(r) for r in summary]},'officialValidated':True,'official':{'validated':True,'rows':[public_row(r) for r in o['rows']],'teams':o['teams'],'periods':o.get('periods',[]),'scoreCheck':o.get('scoreCheck',{})}}
        elif kind=='stats':
            await pilot.statistics(p)
            d=read(pilot.OUT/'rfep-estadistiques.json')
            ids={(key(r['teamId']),key(r['playerId'])) for r in d['rows']}
            if not d.get('validated') or not ids or not ids<=set(s.players):raise RuntimeError('Statistics contain unverified player/team IDs')
            if any(namekey(r['name'])!=namekey(s.players[key(r['teamId']),key(r['playerId'])]['name']) for r in d['rows']):raise RuntimeError('Statistics name mismatch')
            d.update(rosterCoverage={'observed':len(ids),'expected':len(s.players)},complete=ids==set(s.players))
            s.stats=d
        else:
            tid,pid=ident.split(':')
            q=parse_qs(urlparse(p.url).query)
            if q.get('jugador')!=[pid] or q.get('liga')!=[lid] or q.get('filtro')!=[tid]:raise RuntimeError('Profile URL identity mismatch')
            await pilot.profile(p,s.name)
            d=read(pilot.OUT/'rfep-jugadors.json')['rows']
            if len(d)!=1:raise RuntimeError('Profile count mismatch')
            r=d[0];player=s.players[tid,pid]
            if key(r['playerId'])!=pid or key(r['teamId'])!=tid or namekey(r.get('identity',{}).get('name'))!=namekey(player['name']):raise RuntimeError('Profile identity mismatch')
            if not r.get('profileValidated'):
                if r.get('summaryWithoutLeagueData') and not player.get('sports',{}).get('played') and not player.get('matches'):
                    r.update(identityValidated=True,status='no-league-data-visible',sports={})
                else:raise RuntimeError('Profile competition/sports not validated')
            s.profiles[tid,pid]=r
        pilot.guard(p)
        return True
    finally:
        if p:await p.close()

async def main():
    assert 1<=BLOCK<=MAX_BLOCKS
    previous=BASE/'rfep-final-estat.json'
    attempts={};failures=[];technical=0
    if BLOCK>1:
        d=read(previous)
        assert d['block']==BLOCK-1 and d['continue'] and not d.get('deniedResponses') and not (BASE/'rfep-denegacio.json').exists()
        attempts=d['attempts'];failures=d.get('failures',[]);technical=d.get('technicalFailures',0)
    leagues=[League(lid) for lid in order]
    install_guard()
    processed=0;reason='budget'
    start=time.monotonic()
    def save(allow=False):
        for s in leagues:s.save()
        remaining,exhausted=tasks(leagues,attempts)
        denied=bool(pilot.blocked or DENIAL.exists())
        state={'source':'RFEP','block':BLOCK,'capturedAt':STAMP,'attempts':attempts,'failures':failures,'eligibleRemaining':len(remaining),'exhausted':exhausted,'processed':processed,'technicalFailures':technical,'reason':reason,'deniedResponses':pilot.blocked,'continue':bool(allow and remaining and not denied and technical<2 and BLOCK<MAX_BLOCKS),'competitions':{s.lid:s.coverage() for s in leagues}}
        write(STATE,state)
        print(json.dumps({k:v for k,v in state.items() if k not in ('attempts','failures','exhausted')},ensure_ascii=False),flush=True)
    save()
    try:
        async with async_playwright() as pw:
            browser=await asyncio.wait_for(pw.webkit.launch(headless=True),timeout=30)
            try:
                ctx=await browser.new_context(locale='es-ES',timezone_id='Europe/Madrid',viewport={'width':1360,'height':980})
                while processed<MAX_TASKS and time.monotonic()-start<SOFT_SECONDS and not pilot.blocked:
                    pending,_=tasks(leagues,attempts)
                    if not pending:break
                    s,kind,ident,k=pending[0];attempts[k]=attempts.get(k,0)+1;save()
                    try:await asyncio.wait_for(capture(ctx,s,kind,ident),timeout=105)
                    except Exception as e:failures.append({'task':k,'error':str(e)[:200] or type(e).__name__})
                    processed+=1;save()
                    if not pilot.blocked:await asyncio.sleep(2)
                technical=0
            finally:await asyncio.wait_for(browser.close(),timeout=20)
    except TimeoutError:
        technical+=1;reason='local-timeout'
    if pilot.blocked or DENIAL.exists():reason='access-denied'
    elif not tasks(leagues,attempts)[0]:reason='queue-complete-or-exhausted'
    elif processed>=MAX_TASKS:reason='batch-complete'
    save(True)
def recover_timeout():
    d=read(STATE);assert d['block']==BLOCK
    d['technicalFailures']=int(d.get('technicalFailures',0))+1
    d['reason']='hard-local-timeout'
    d['continue']=bool(d['eligibleRemaining'] and not DENIAL.exists() and not d.get('deniedResponses') and d['technicalFailures']<2 and BLOCK<MAX_BLOCKS)
    write(STATE,d)
if __name__=='__main__':
    if sys.argv[1:]==['--recover-timeout']:recover_timeout()
    else:asyncio.run(main())
