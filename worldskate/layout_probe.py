"""Inspect official WS report controls and roster link context without changing data."""
import asyncio
import json
from bootstrap import official_url
from capture import guard

REPORT_DIAG = r"""() => {
 const t=e=>String(e?.innerText||e?.textContent||'').trim().replace(/\s+/g,' ');
 const vis=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
 const relevant=e=>/acta|report|print|sheet|official match/i.test([t(e).slice(0,120),e.title,e.getAttribute('aria-label'),String(e.className),e.id].join(' '));
 const controls=[...document.querySelectorAll('button,a,[role=tab],[role=button],input[type=button]')].filter(relevant).map(e=>({tag:e.tagName,text:t(e).slice(0,100),title:e.title,aria:e.getAttribute('aria-label'),className:String(e.className),id:e.id,visible:vis(e)}));
 const titles=[...document.querySelectorAll('td,th,h1,h2,h3,h4')].filter(e=>!e.querySelector('table')&&/OFFICIAL MATCH REPORT ROLLER HOCKEY/i.test(t(e))).map(e=>({tag:e.tagName,visible:vis(e),text:t(e).slice(0,120),parents:[e,e.parentElement,e.parentElement?.parentElement,e.parentElement?.parentElement?.parentElement].filter(Boolean).map(x=>({tag:x.tagName,className:String(x.className),id:x.id,visible:vis(x)}))}));
 return {controls:controls.slice(0,60),titles,frames:[...document.querySelectorAll('iframe')].map(e=>({className:String(e.className),title:e.title,visible:vis(e)})),tabs:[...document.querySelectorAll('[role=tab],.sidgad-modal-tab-btn')].map(e=>({text:t(e),visible:vis(e),className:String(e.className)}))};
}"""
ROSTER_DIAG = r"""() => {
 const t=e=>String(e?.innerText||e?.textContent||'').trim().replace(/\s+/g,' ');
 const vis=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
 const links=[...document.querySelectorAll('a[href]')].flatMap(a=>{try{const u=new URL(a.getAttribute('href'),document.baseURI);return u.searchParams.has('jugador')?[{visible:vis(a),liga:u.searchParams.get('liga'),filtro:u.searchParams.get('filtro'),vista:u.searchParams.get('vista'),s:u.searchParams.get('s'),className:String(a.className),named:!!t(a)}]:[]}catch{return []}});
 return {links:links.length,contexts:[...new Set(links.map(x=>JSON.stringify(x)))].slice(0,20).map(x=>JSON.parse(x)),tables:[...document.querySelectorAll('table')].filter(vis).map(e=>({className:String(e.className),rows:e.rows.length,headers:[...e.querySelectorAll('thead th')].map(t).slice(0,20)})),messages:[...document.querySelectorAll('h1,h2,h3,h4,[class*=empty],[class*=no-data]')].filter(vis).map(t).filter(Boolean).slice(0,20)};
}"""

async def run():
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        browser=await p.webkit.launch()
        try:
            for league,view,params,locale,js in [
                ("339","calendar",{"partido":"3521"},"en-GB",REPORT_DIAG),
                ("351","plantillas",{"filtro":"1212"},"es-ES",ROSTER_DIAG),
                ("339","plantillas",{"filtro":"1191"},"es-ES",ROSTER_DIAG),
            ]:
                ctx=await browser.new_context(locale=locale,viewport={"width":1360,"height":980})
                try:
                    page=await ctx.new_page()
                    response=await page.goto(official_url(league,view,**params),wait_until="domcontentloaded",timeout=30000)
                    if not response or response.status>=400:
                        raise ValueError("HTTP "+str(response.status if response else "unknown"))
                    await page.wait_for_timeout(3000)
                    guard(page,league)
                    print("WS_LAYOUT",league,view,json.dumps(await page.evaluate(js),ensure_ascii=False),flush=True)
                finally:
                    await ctx.close()
        finally:
            await browser.close()

if __name__=="__main__":
    asyncio.run(run())
