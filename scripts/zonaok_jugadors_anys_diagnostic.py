#!/usr/bin/env python3
"""Read-only, strictly limited diagnostic of five official FECAPA profile URLs."""
import asyncio,json,re,gzip,argparse
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright
from zonaok_jugadors_anys import extract_year
from zonaok_jugadors_auto import url, numeric
from zonaok_fecapa_unificat import chromium_context, ROOT

ROSTER_TARGET="https://www.hoqueipatins.fecapa.cat/?liga=4774&vista=plantillas&filtro=11244"
TARGETS=[
 ("plantilla_11244","https://www.hoqueipatins.fecapa.cat/?liga=4774&vista=plantillas&filtro=11244&jugador=14801&s=41"),
 ("plantilla","https://www.hoqueipatins.fecapa.cat/?liga=4774&vista=plantillas&filtro=11169&jugador=39326&s=41"),
 ("calendari","https://www.hoqueipatins.fecapa.cat/?liga=4774&vista=calendar&filtro=11169&partido=146331&jugador=15405&s=41"),
]
def five_targets():
    with gzip.open(Path("imports/jugadors-master.json.gz"),"rt",encoding="utf-8") as f:master=json.load(f)
    targets=list(TARGETS)
    seen={parse_qs(urlparse(target).query)["jugador"][0] for _,target in targets}
    for m in sorted(master["memberships"].values(),key=lambda m:(str(m.get("leagueId","")),str(m.get("teamFilterId","")),str(m.get("playerId","")))):
        pid,league,team,season=(m.get(k) for k in ("playerId","leagueId","teamFilterId","seasonId"))
        if pid in seen or season!=master["seasonId"] or not all(numeric(v) for v in (pid,league,team,season)):continue
        targets.append(("cataleg_"+str(len(targets)+1),url(league,season,team,pid)))
        seen.add(pid)
        if len(targets)==5:break
    if len(targets)!=5 or len(seen)!=5:raise ValueError("five_distinct_profiles_required")
    return targets

SCAN=r"""()=>{
 const fields=[...document.querySelectorAll('[id*="player-birth"],[id*="jugador-nacimiento"],[id*="player-name"]')];
 const birth=document.querySelector('#sidgad-player-birth');
 const overlay=document.querySelector('#sidgad-player-overlay');
 const compact=document.querySelector('.sidgad-player-hero-card');
 const exactLinks=[...document.querySelectorAll('a[href]')].filter(a=>{try{return new URL(a.href,location.href).searchParams.has('jugador')}catch{return false}});
 return {birthValue:birth?.textContent?.trim()||'',overlay:!!overlay,
   overlayClass:overlay?.className||'',compact:!!compact,fieldIds:[...new Set(fields.map(e=>e.id))].slice(0,20),
   anchors:document.querySelectorAll('a[href]').length,playerLinks:exactLinks.length,
   frames:document.querySelectorAll('iframe').length,tables:document.querySelectorAll('table').length,
   bodyLength:document.body?.innerText?.length||0};
}"""
async def probe(ctx,label,target,roster=False):
 page=await ctx.new_page()
 network={}
 failures=set()
 def response(r):
    u=urlparse(r.url)
    if u.hostname in ('www.hoqueipatins.fecapa.cat','hoqueipatins.fecapa.cat','sidgad.cloud','sidgad.es','www.sidgad.es'):
        key=f'{u.hostname}:{r.request.resource_type}:{r.status}'
        network[key]=network.get(key,0)+1
        if r.request.resource_type=='script' and r.status>=400:
            failures.add((u.hostname,u.path,r.status))
 page.on('response',response)
 try:
    r=await page.goto(target,wait_until='domcontentloaded',timeout=25000)
    print(json.dumps({'probe':label,'http':r.status if r else None,'queryMatches':parse_qs(urlparse(page.url).query)==parse_qs(urlparse(target).query)}),flush=True)
    found=False
    for wait in (3,7,10):
        await asyncio.sleep(wait)
        summaries=[]
        for frame in page.frames:
            u=urlparse(frame.url)
            if u.hostname not in ('www.hoqueipatins.fecapa.cat','hoqueipatins.fecapa.cat','sidgad.cloud','sidgad.es','www.sidgad.es') and frame!=page.main_frame:continue
            try:
                data=await frame.evaluate(SCAN)
                year=extract_year(data.pop('birthValue',''))
                # Never print names, birth dates, or per-player personal values.
                data.update(host=u.hostname,main=frame==page.main_frame,yearReadable=year is not None)
                summaries.append(data)
                if roster:
                    exact=await frame.evaluate("""()=>[...document.querySelectorAll('a[href]')].some(a=>{try{const u=new URL(a.href,location.href);return u.searchParams.get('jugador')==='14801'}catch{return false}})""")
                    data["exactPlayerLink"]=exact
                    found=found or exact
                else:found=found or year is not None
            except Exception:continue
        print(json.dumps({'probe':label,'frames':summaries,'rosterLinkFound' if roster else 'yearReadable':found,'network':network,'failedScripts':sorted(failures)}),flush=True)
        if found:break
    return found
 except Exception as e:
    print(json.dumps({'probe':label,'error':type(e).__name__}),flush=True);return False
 finally:await page.close()
async def check_portal(ctx):
    """Normal landing page used by the existing Agenda/Directe collector."""
    page=await ctx.new_page()
    try:
        r=await page.goto(ROOT,wait_until="domcontentloaded",timeout=30000)
        if not r or not r.ok:
            print(json.dumps({"portalReady":False,"http":r.status if r else None}),flush=True)
            return False
        for _ in range(20):
            info=await page.evaluate("""()=>{
                const normal=!!document.querySelector('#sidgad-seccion-partidos,#sidgad-season-selector,.sidgad-liga-team-selector,.sidgad-liga-grupo');
                const challenge=!!document.querySelector('#challenge-form,#cf-challenge-running,script[src*="/cdn-cgi/challenge-platform/"]');
                return {normal,challenge};
            }""")
            if info["normal"] and not info["challenge"]:
                print(json.dumps({"portalReady":True,"http":r.status}),flush=True)
                return True
            if info["challenge"]:
                print(json.dumps({"portalReady":False,"reason":"access_challenge","http":r.status}),flush=True)
                return False
            await asyncio.sleep(.5)
        print(json.dumps({"portalReady":False,"reason":"no_official_content","http":r.status}),flush=True)
        return False
    except Exception as e:
        print(json.dumps({"portalReady":False,"reason":type(e).__name__}),flush=True)
        return False
    finally:
        await page.close()

async def main():
 parser=argparse.ArgumentParser();parser.add_argument('--roster-only',action='store_true');args=parser.parse_args()
 async with async_playwright() as pw:
    browser,ctx=await chromium_context(pw)
    try:
        if not await check_portal(ctx):
            print(json.dumps({'examples':0,'readable':0,'reason':'portal_unavailable'}),flush=True)
            return
        roster_ok=await probe(ctx,'plantilla_base',ROSTER_TARGET,roster=True)
        print(json.dumps({'rosterLinkFound':roster_ok}),flush=True)
        if args.roster_only:return
        targets=five_targets()
        results=[]
        for label,target in targets:
            results.append(await probe(ctx,label,target))
        print(json.dumps({'examples':len(results),'readable':sum(results)}),flush=True)
    finally:await ctx.close();await browser.close()
if __name__=='__main__':asyncio.run(main())
