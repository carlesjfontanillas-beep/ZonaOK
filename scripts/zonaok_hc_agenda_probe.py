#!/usr/bin/env python3
"""Read-only check of the public, rendered FECAPA Agenda with production WebKit."""
import asyncio
import json
import re
from collections import Counter
from urllib.parse import urlparse
from playwright.async_api import async_playwright
from zonaok_fecapa_unificat import AGENDA_URL, CANONICAL, chromium_context, load_unified
from zonaok_agenda_dates_review import capture, is_agenda_packet


async def run():
    report={}
    resources=Counter()
    agenda_transport=[]
    errors=Counter()
    dom=[]
    runtime=Counter()
    polling=set()
    async with async_playwright() as pw:
        browser,context=await chromium_context(pw)
        async def sample(page):
            for delay in (2,18):
                await asyncio.sleep(delay)
                if page.is_closed():
                    return
                try:
                    state=await page.evaluate("""() => ({
                      loading: !!document.querySelector('#sidgad-loading-overlay')?.getClientRects().length,
                      filters: document.querySelectorAll('#sidgad-agenda-filtros button').length,
                      cards: document.querySelectorAll('#sidgad-agenda-lista a.sidgad-ag-partido').length,
                      tables: document.querySelectorAll('table').length,
                      hasAgendaSetup: typeof SIDGAD_AGENDA === 'object'
                    })""")
                    dom.append(state)
                except Exception:
                    return

        def observe(page):
            def start_sample():
                task=asyncio.create_task(sample(page))
                polling.add(task)
                task.add_done_callback(polling.discard)
            page.on('domcontentloaded',start_sample)
            def pageerror(error):
                runtime[re.sub(r'https?://\S+','[url]',str(error))[:150]]+=1
            page.on('pageerror',pageerror)

            def response(res):
                host=urlparse(res.url).hostname or ''
                if is_agenda_packet(res):
                    # Observe the site’s own request for diagnostics; never read its body.
                    agenda_transport.append((res.status,urlparse(res.url).path))
                if host.endswith(('.fecapa.cat','.sidgad.es','.sidgad.cloud','.sidgad.com')):
                    path=urlparse(res.url).path
                    if res.status>=400 or res.request.resource_type in ('document','script','fetch','xhr'):
                        clean_path=re.sub(r'[0-9A-Za-z._-]{28,}','[redacted]',path)[:120]
                        resources[(res.status,res.request.resource_type,host,clean_path,res.headers.get('content-type','')[:64])]+=1
            def failed(req):
                host=urlparse(req.url).hostname or ''
                if host.endswith(('.fecapa.cat','.sidgad.es','.sidgad.cloud')):
                    errors[(req.resource_type,host,(req.failure or 'failed')[:80])]+=1
            page.on('response',response)
            page.on('requestfailed',failed)
        context.on('page',observe)
        try:
            rows=await capture(context,report,load_unified(CANONICAL)['matches'],prefer_json=False)
            if any(status in (401,403,429) for status,_ in agenda_transport):
                raise RuntimeError('FECAPA ha denegat o limitat el recurs de l’agenda')
            if report.get('agendaFormat')!='cards':
                raise RuntimeError('No s’ha validat el format nou a les dues vistes')
            print(f'Fitxes vàlides al DOM de FECAPA: {len(rows)}',flush=True)
        finally:
            print(json.dumps({'coverage':report,
                              'responses':[[*k,count] for k,count in resources.items()],
                              'failedRequests':[[*k,count] for k,count in errors.items()],
                              'agendaTransport':agenda_transport,'domSamples':dom,'pageErrors':dict(runtime)},
                             ensure_ascii=False),flush=True)
            for task in polling:
                task.cancel()
            await context.close()
            await browser.close()

if __name__=='__main__':
    asyncio.run(run())
