#!/usr/bin/env python3
"""One-time RFEP 2026/27 league inventory and basic data capture.
No automatic schedule, no FECAPA, no production overwrite, no denial retries.
"""
import asyncio,json,re,shutil
from pathlib import Path
from datetime import datetime,timezone
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright
import prova_webkit as pilot
from lectors import matches,standings
from validar_eliminatories import CUPS,knockout

OUT=Path('rfep-altres-competicions')
OUT.mkdir(exist_ok=True)
BASE=Path('rfep-altres-base')
SEASON='41'
STAMP=datetime.now(timezone.utc).isoformat()
# IDs and exact labels observed in the user-provided RFEP match JSON.
SEEDS={'3569':'OK LIGA IBERDROLA','3571':'OK LIGA PLATA FEMENINA','3572':'OK LIGA BRONCE MASCULINA NORTE','3573':'OK LIGA BRONCE MASCULINA SUR','3574':'OK LIGA PLATA NORTE'}
DISCOVER=r"""season=>{
 const clean=x=>String(x||'').replace(/\s+/g,' ').trim();
 const cards=[...document.querySelectorAll('button.sidgad-liga-card[data-season-id="'+season+'"]')];
 const rows=[],unidentified=[];
 for(const c of cards){
   const ids=new Set();
   const add=v=>{if(/^\d{4,6}$/.test(String(v||'')))ids.add(String(v));};
   for(const a of c.attributes){
     if(/^data-(?:(?:id-)?liga(?:-id)?|league-id|id-league)$/i.test(a.name))add(a.value);
   }
   for(const el of [c,...c.querySelectorAll('a[href],[data-href],[data-url]')]){
     for(const attr of ['href','data-href','data-url']){
       const raw=el.getAttribute(attr);if(!raw)continue;
       try{const u=new URL(raw,location.href);if(u.protocol==='https:'&&/^(www\.)?hockeypatines\.fep\.es$/.test(u.hostname)&&(!u.searchParams.has('s')||u.searchParams.get('s')===season))add(u.searchParams.get('liga'));}catch{}
     }
   }
   const title=c.querySelector('.sidgad-liga-nombre,.sidgad-liga-title,.sidgad-liga-titulo,h1,h2,h3,h4');
   const name=clean(title?.innerText||c.getAttribute('aria-label')||c.getAttribute('title')||'');
   const logos=[...c.querySelectorAll('.sidgad-liga-equipos img')].map(e=>clean(e.getAttribute('alt')||e.getAttribute('title'))).filter(Boolean);
   if(ids.size===1)rows.push({leagueId:[...ids][0],name,teamHints:[...new Set(logos)],source:'season-catalogue'});
   else unidentified.push({name,teamHints:[...new Set(logos)],reason:ids.size?'conflicting-ids':'no-explicit-league-id',attributeNames:[...c.attributes].map(a=>a.name)});
 }
 return {rows,unidentified,cardCount:cards.length};
}"""
def write(path,d):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def packet(lid,rows,**kw):
    return {'source':'RFEP','leagueId':lid,'seasonId':SEASON,'capturedAt':STAMP,'rows':rows,**kw}
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def norm(s):return standings.norm(s)
def exact_page(p,lid,view):
    q=parse_qs(urlparse(p.url).query)
    if q.get('liga')!=[lid] or q.get('vista')!=[view]:
        raise RuntimeError('Unexpected RFEP league/view URL')
async def opened(ctx,lid,view,fn):
    p=await pilot.open_page(ctx,pilot.url(liga=lid,vista=view))
    try:
        exact_page(p,lid,view)
        r=await fn(p)
        pilot.guard(p)
        exact_page(p,lid,view)
        return r
    finally:await p.close()

# Reuse only the scoped calendar TABLE parser; permit the verified current league
# rather than the former hardcoded 3568. No provisional dates from league 3568.
CALENDAR=matches.JS_CALENDAR.replace("const scopedLeague=/^3568$/.test(String(league))?String(league):'';","const scopedLeague=/^\\d{4,6}$/.test(String(league))?String(league):'';")
assert CALENDAR!=matches.JS_CALENDAR
async def calendar(p,lid):
    return await pilot.stable(p,CALENDAR,lid,lambda x:bool(x.get('rows')))

def reconcile(lid,info,raw,clubs):
    rows=raw['rows']
    byname={}
    for c in clubs:byname.setdefault(norm(c['team']),[]).append(c)
    team_hints={norm(n) for n in info.get('teamHints',[])}
    team_names=set(byname)|team_hints
    accepted=[]; rejected=list(raw.get('discarded',[])); seen=set(); ids=set()
    # Never infer a fixture league from a global live panel.
    for r in rows:
        h,a=norm(r.get('home')),norm(r.get('away'))
        mid=str(r.get('matchId') or '')
        k=(norm(r.get('competition')),str(r.get('round') or ''),h,a)
        if not r.get('leagueId')==lid or not h or not a or h==a or not team_names or h not in team_names or a not in team_names:
            rejected.append({'reason':'league-or-team-not-verified','home':r.get('home'),'away':r.get('away'),'leagueId':r.get('leagueId')});continue
        if k in seen or mid and mid in ids:
            rejected.append({'reason':'duplicate-fixture','home':r.get('home'),'away':r.get('away'),'matchId':mid});continue
        seen.add(k)
        if mid:ids.add(mid)
        r=dict(r)
        r['competition']=r.get('competition') or info.get('name') or ''
        r['fixtureKey']='RFEP:'+':'.join([lid,*k])
        scored=r.get('homeScore') is not None and r.get('awayScore') is not None
        r['idpState']='available' if mid else ('review' if scored else 'pending_acta')
        for side,team in [('home',h),('away',a)]:
            candidates=byname.get(team,[])
            if len(candidates)==1:
                c=candidates[0]
                if c.get('teamId'):r[side+'TeamId']=c['teamId']
                if c.get('teamLogo'):r[side+'Logo']=c['teamLogo']
        accepted.append(r)
    valid=bool(accepted) and not rejected and not raw.get('ambiguousIds')
    return accepted,rejected,valid

async def main():
    report={'source':'RFEP','seasonId':SEASON,'mode':'one-shot','capturedAt':STAMP,'competitions':{},'deniedResponses':[],'scope':'basic-data; plantilles, actes, fitxes i estadistiques pendents per competicio'}
    catalog={lid:{'leagueId':lid,'name':name,'source':'user-provided-RFEP-match-json'} for lid,name in SEEDS.items()}
    if (BASE/'rfep-altres-estat.json').exists():
        old=read(BASE/'rfep-altres-estat.json')
        assert old['source']=='RFEP' and old['seasonId']==SEASON and not old.get('deniedResponses')
        for c in read(BASE/'rfep-cataleg-competicions.json')['rows']:
            catalog[c['leagueId']]=c
        for lid,state in old['competitions'].items():
            if not state.get('validated'):continue
            shutil.copytree(BASE/lid,OUT/lid,dirs_exist_ok=True)
            folder=OUT/lid
            d=read(folder/'rfep-agenda.json')
            rests=[r for r in d['rows'] if 'DESCANSO' in (norm(r.get('home')),norm(r.get('away')))]
            real=[r for r in d['rows'] if r not in rests]
            # Keep source slots in their own file, but do not expose them as matches.
            write(folder/'rfep-descansos.json',{**d,'rows':rests})
            write(folder/'rfep-agenda.json',{**d,'rows':real})
            report['competitions'][lid]={**state,'fixtures':len(real),'restSlots':len(rests),'pendingSchedule':sum(not r.get('scheduleConfirmed') for r in real),'reused':True}
    def save():
        report['deniedResponses']=pilot.blocked
        report['catalogueCount']=len(catalog)
        report['completeBasicData']=bool(catalog) and not pilot.blocked and not report.get('unidentifiedCards') and all(report['competitions'].get(lid,{}).get('validated') for lid in catalog)
        write(OUT/'rfep-cataleg-competicions.json',{'source':'RFEP','seasonId':SEASON,'rows':list(catalog.values()),'unidentifiedCards':report.get('unidentifiedCards',[])})
        write(OUT/'rfep-altres-estat.json',report)
        print(json.dumps(report,ensure_ascii=False),flush=True)
    save()
    async with async_playwright() as pw:
        browser=await pw.webkit.launch(headless=True)
        try:
            ctx=await browser.new_context(locale='es-ES',timezone_id='Europe/Madrid',viewport={'width':1360,'height':980})
            p=None
            try:
                p=await pilot.open_page(ctx,pilot.ROOT)
                d=await pilot.stable(p,DISCOVER,SEASON,lambda x:x.get('cardCount',0)>0)
                for c in d['rows']:
                    lid=c['leagueId']
                    if lid=='3568':continue
                    existing=catalog.get(lid,{})
                    if existing.get('name') and c.get('name') and norm(existing['name'])!=norm(c['name']):
                        report.setdefault('catalogueConflicts',[]).append({'leagueId':lid,'seedName':existing['name'],'catalogueName':c['name']})
                        continue
                    catalog[lid]={**existing,**c,'name':c.get('name') or existing.get('name','')}
                known={norm(c['name']):lid for lid,c in catalog.items() if c.get('name')}
                known['OK LIGA MASCULINA']='3568'
                unresolved=[]
                for c in d['unidentified']:
                    if norm(c.get('name')) in known:
                        lid=known[norm(c['name'])]
                        if lid in catalog:catalog[lid]['teamHints']=c.get('teamHints',[])
                    else:unresolved.append(c)
                report['catalogueCardCount']=d['cardCount']
                pilot.guard(p)
                await p.close();p=None
                # A card has no liga attribute. Open its exact visible public control
                # and read only a unique league ID from the resulting URL or newly
                # displayed navigation links. Never guess consecutive IDs.
                for c in unresolved:
                    if pilot.blocked:break
                    q=None
                    try:
                        q=await pilot.open_page(ctx,pilot.ROOT)
                        await pilot.stable(q,DISCOVER,SEASON,lambda x:x.get('cardCount',0)>0)
                        cards=await q.locator('button.sidgad-liga-card[data-season-id="'+SEASON+'"]').all()
                        exact=[]
                        for card in cards:
                            title=card.locator('.sidgad-liga-nombre,.sidgad-liga-title,.sidgad-liga-titulo,h1,h2,h3,h4').first
                            label=await title.inner_text() if await title.count() else await card.get_attribute('aria-label') or await card.get_attribute('title') or ''
                            if norm(label)==norm(c['name']) and await card.is_visible():exact.append(card)
                        if len(exact)!=1:raise RuntimeError('No unique competition card')
                        before=set(await q.evaluate(matches.JS_LEAGUES))
                        await exact[0].click(timeout=5000)
                        await q.wait_for_timeout(2000)
                        pilot.guard(q)
                        route=parse_qs(urlparse(q.url).query).get('liga',[])
                        after=set(await q.evaluate(matches.JS_LEAGUES))
                        fresh=after-before
                        lid=route[0] if len(route)==1 and re.fullmatch(r'\d{4,6}',route[0]) else next(iter(fresh)) if len(fresh)==1 else None
                        if not lid or lid=='3568' or lid in catalog:raise RuntimeError('Competition ID not uniquely resolved')
                        catalog[lid]={'leagueId':lid,'name':c['name'],'teamHints':c.get('teamHints',[]),'source':'public-competition-card'}
                        c['resolved']=lid
                    except Exception as e:c['resolutionError']=str(e)[:200]
                    finally:
                        if q:await q.close()
                    if not pilot.blocked:await asyncio.sleep(3)
                report['unidentifiedCards']=[c for c in unresolved if not c.get('resolved')]
            except Exception as e:report['catalogueError']=str(e)[:250]
            finally:
                if p:await p.close()
            save()
            for lid,info in catalog.items():
                if pilot.blocked:break
                if report['competitions'].get(lid,{}).get('validated'):continue
                pilot.LEAGUE=lid
                folder=OUT/lid
                folder.mkdir(exist_ok=True)
                pilot.OUT=folder
                state={'name':info.get('name'),'errors':[]}
                report['competitions'][lid]=state
                clubs=[]
                if lid in CUPS:
                    state.update({'format':'knockout','standingsApplicable':False})
                else:
                    try:
                        state['classificacions']=await opened(ctx,lid,'clasificaciones',pilot.classification)
                        clubs=read(folder/'rfep-clubs.json')['rows']
                        if not clubs or any(c.get('leagueId')!=lid for c in clubs):raise RuntimeError('Invalid club packet')
                        if len({(c.get('group'),norm(c['team'])) for c in clubs})!=len(clubs):raise RuntimeError('Duplicate teams in group')
                        state['standingsValidated']=True
                    except Exception as e:state['errors'].append({'view':'clasificaciones','error':str(e)[:250]})
                save()
                if pilot.blocked:break
                await asyncio.sleep(3)
                try:
                    raw=await opened(ctx,lid,'calendar',lambda p:calendar(p,lid))
                    rows,rejected,valid=reconcile(lid,info,raw,clubs)
                    rests=[r for r in rows if 'DESCANSO' in (norm(r.get('home')),norm(r.get('away')))]
                    rows=[r for r in rows if r not in rests]
                    write(folder/'rfep-descansos.json',packet(lid,rests))
                    write(folder/'rfep-agenda.json',packet(lid,rows,validated=valid,complete=valid))
                    # Preserve scores as source observations, not live/scheduled final inference.
                    scored=[r for r in rows if r.get('homeScore') is not None and r.get('awayScore') is not None]
                    write(folder/'rfep-resultats.json',packet(lid,scored,validated=valid,complete=valid))
                    write(folder/'rfep-calendari-descartats.json',packet(lid,rejected))
                    state.update({'calendarValidated':valid,'fixtures':len(rows),'restSlots':len(rests),'scores':len(scored),'rejectedRows':len(rejected),'pendingSchedule':sum(not r.get('scheduleConfirmed') for r in rows),'ambiguousIds':raw.get('ambiguousIds',0)})
                    if lid in CUPS:
                        bracket=knockout(lid,info.get('name'),rows)
                        state['knockout']=bracket
                        write(folder/'rfep-eliminatories.json',packet(lid,[],**bracket))
                        state['validated']=bool(valid and bracket['validated'])
                    else:
                        state['validated']=bool(valid and state.get('standingsValidated'))
                except Exception as e:state['errors'].append({'view':'calendar','error':str(e)[:250]})
                save()
                if not pilot.blocked:await asyncio.sleep(3)
        finally:await browser.close()
    report['finishedAt']=datetime.now(timezone.utc).isoformat()
    save()
    if not report['completeBasicData']:raise SystemExit(2)

if __name__=='__main__':asyncio.run(main())
