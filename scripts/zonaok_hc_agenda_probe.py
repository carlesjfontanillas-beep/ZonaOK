#!/usr/bin/env python3
"""Read-only check of the public, rendered FECAPA Agenda with production WebKit."""
import asyncio
import json
from collections import Counter
from urllib.parse import urlparse
from playwright.async_api import async_playwright
from zonaok_fecapa_unificat import AGENDA_URL, CANONICAL, chromium_context, load_unified
from zonaok_agenda_dates_review import capture


async def run():
    report={}
    resources=Counter()
    errors=Counter()
    async with async_playwright() as pw:
        browser,context=await chromium_context(pw)
        def observe(page):
            def response(res):
                host=urlparse(res.url).hostname or ''
                if host.endswith(('.fecapa.cat','.sidgad.es','.sidgad.cloud')):
                    path=urlparse(res.url).path
                    if res.status>=400 or 'sidgad-agenda.js' in path or res.request.resource_type=='document':
                        resources[(res.status,res.request.resource_type,host)]+=1
            def failed(req):
                host=urlparse(req.url).hostname or ''
                if host.endswith(('.fecapa.cat','.sidgad.es','.sidgad.cloud')):
                    errors[(req.resource_type,host,(req.failure or 'failed')[:80])]+=1
            page.on('response',response)
            page.on('requestfailed',failed)
        context.on('page',observe)
        try:
            rows=await capture(context,report,load_unified(CANONICAL)['matches'])
            if report.get('agendaFormat')!='cards':
                raise RuntimeError('No s’ha validat el format nou a les dues vistes')
            print(f'Fitxes vàlides al DOM de FECAPA: {len(rows)}',flush=True)
        finally:
            print(json.dumps({'coverage':report,
                              'responses':[[*k,count] for k,count in resources.items()],
                              'failedRequests':[[*k,count] for k,count in errors.items()]},
                             ensure_ascii=False),flush=True)
            await context.close()
            await browser.close()

if __name__=='__main__':
    asyncio.run(run())
