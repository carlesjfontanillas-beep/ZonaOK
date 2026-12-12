"""Read the official WSE player overlay. Development only."""
import asyncio
import json
import re
import os
from datetime import datetime, timezone
from urllib.parse import urlsplit, parse_qs

from bootstrap import ROOT, LEAGUES, SOURCE, official_url, asset_url
from capture import guard, stable

PROFILE = r"""() => {
 const root=document.querySelector('#sidgad-player-overlay.sidgad-activo');
 if(!root)return {};
 const t=s=>String(root.querySelector(s)?.textContent||'').trim();
 const img=s=>root.querySelector(s)?.getAttribute('src')||'';
 return {firstName:t('.sidgad-player-pila'),lastName:t('.sidgad-player-apellidos'),
 team:t('#sidgad-player-team-name'),teamHref:root.querySelector('#sidgad-player-team-name a[href]')?.href||'',teamLogo:img('#sidgad-player-team-logo'),
 photo:img('#sidgad-player-avatar'),nationality:t('#sidgad-player-nationality'),
 birth:t('#sidgad-player-birth'),age:t('#sidgad-player-age'),
 ready:!!root.querySelector('#sidgad-player-ficha')};
}"""

def normalize(data,league,player,team,expected_name,url):
    q=parse_qs(urlsplit(url).query)
    if q.get("jugador")!=[player] or q.get("liga")!=[league] or q.get("filtro")!=[team]:
        raise ValueError("Wrong official player context")
    if data.get("teamHref"):
        u=urlsplit(data["teamHref"])
        team_q=parse_qs(u.query)
        if u.scheme!="https" or u.hostname not in ("www.wse.sidgad.com","wse.sidgad.com") or team_q.get("equipo")!=[team] or team_q.get("liga")!=[league]:
            raise ValueError("Wrong official team in profile")
    name=(data["firstName"]+" "+data["lastName"]).strip()
    from report_probe import name_key
    if not name or name_key(name)!=name_key(expected_name):
        raise ValueError("Player name mismatch")
    row={"source":SOURCE,"federation":"WS","leagueId":league,"playerId":player,
         "teamId":team,"name":name,"firstName":data["firstName"],"lastName":data["lastName"],
         "team":data.get("team") or None,"nationality":data.get("nationality") or None,"url":url,
         "capturedAt":datetime.now(timezone.utc).isoformat()}
    # A missing photo is not an asset. Do not construct filenames.
    for field,folder in (("photo","fichas"),("teamLogo","logos_clubes")):
        val=data.get(field,"")
        if not val or "no_foto" in val or "no_logo" in val:
            continue
        try:
            verified=asset_url(val)
            if urlsplit(verified).path.startswith("/worldskate/images/"+folder+"/"):
                row[field]=verified
        except ValueError:
            pass
    return row

async def _capture_in_context(ctx,league,player,team,matches,url):
    page=await ctx.new_page()
    try:
        resp=await page.goto(url,wait_until="domcontentloaded",timeout=30000)
        if not resp or resp.status>=400:
            raise ValueError("Official source unavailable")
        guard(page,league)
        data=await stable(page,PROFILE,None,lambda x:bool(x.get("firstName") and x.get("lastName") and x.get("ready")),league)
        row=normalize(data,league,player,team,matches[0]["name"],page.url)
        path=ROOT/"fitxes.json"
        doc=json.loads(path.read_text())
        if doc.get("source")!=SOURCE or doc.get("federation")!="WS":
            raise ValueError("Wrong destination")
        key=lambda r:(str(r["leagueId"]),str(r["playerId"]),str(r["teamId"]))
        previous={key(r):r for r in doc["rows"]}
        old=previous.get(key(row),{})
        previous[key(row)]={**old,**row}
        doc["rows"]=list(previous.values())
        doc["capturedAt"]=row["capturedAt"]
        tmp=path.with_suffix(".tmp")
        tmp.write_text(json.dumps(doc,ensure_ascii=False,indent=2)+"\n")
        tmp.replace(path)
        print("WS_PROFILE_SAVED",league,player,team,"photo",bool(row.get("photo")),flush=True)
    finally:
        await page.close()

async def run(league,player,team,context=None):
    roster=json.loads((ROOT/"jugadors-parcial.json").read_text())
    matches=[r for r in roster["rows"] if str(r.get("leagueId"))==league and str(r.get("playerId"))==player and str(r.get("teamId"))==team]
    if len(matches)!=1:
        raise ValueError("No unique verified roster identity")
    url=official_url(league,"estadisticas",filtro=team,jugador=player,s="41")
    if context is not None:
        return await _capture_in_context(context,league,player,team,matches,url)
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        browser=await p.webkit.launch()
        try:
            ctx=await browser.new_context(locale="es-ES",viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
            return await _capture_in_context(ctx,league,player,team,matches,url)
        finally:
            await browser.close()

if __name__=="__main__":
    import argparse
    if os.environ.get("GITHUB_REF")!="refs/heads/dev/ws-integration":
        raise SystemExit("Development branch required")
    p=argparse.ArgumentParser()
    p.add_argument("--league",choices=LEAGUES,required=True)
    p.add_argument("--player",required=True)
    p.add_argument("--team",required=True)
    a=p.parse_args()
    asyncio.run(run(a.league,a.player,a.team))
