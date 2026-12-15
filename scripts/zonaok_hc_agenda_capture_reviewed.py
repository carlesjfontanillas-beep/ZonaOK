#!/usr/bin/env python3
"""Read official FECAPA pages in WebKit and emit a small verified delta (no writes to ZonaOK)."""
import argparse
import asyncio
import json
import os
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from playwright.async_api import async_playwright
from zonaok_fecapa_unificat import CANONICAL, SEASON, load_unified, score_tuple, chromium_context, utc_now
from zonaok_agenda_dates_review import capture, league_ids_by_competition
from zonaok_agenda_daily import recover_calendar_schedules
from zonaok_hc_agenda_replay import apply, fixture, MADRID

def build_delta(doc,rows,report,captured,now):
    yesterday=(now.astimezone(MADRID).date()-timedelta(days=1)).isoformat()
    result_index=defaultdict(list)
    for r in rows:
        if r['iso']==yesterday and score_tuple(r) and r['status']=='FINAL':
            result_index[fixture(r)].append(r)
    old_index=defaultdict(list)
    for existing in doc['matches']:
        old_index[fixture(existing)].append(existing)
    changes=[]
    for k, entries in result_index.items():
        existing=old_index[k]
        if len(entries)==len(existing)==1 and not score_tuple(existing[0]):
            changes.append({'kind':'results','key':list(k),
                            'score':[entries[0]['homeScore'],entries[0]['awayScore']]})
    leagues=league_ids_by_competition()
    verified={c['leagueId'] for c in report.get('leagueChecks',[]) if c['status']=='official-calendar-rows'}
    for r in report.get('dailyCalendarCorrections',[]):
        k=tuple(r['fixture'])
        prior=old_index[k]
        if len(prior)!=1 or tuple(r['officialSlot'])==k[-2:] or r['proof']!='Calendari oficial FECAPA per IDP':
            continue
        lids=[str(prior[0]['leagueId'])] if prior[0].get('leagueId') else leagues.get(k[0],[])
        iso,start=r['officialSlot']
        if len(lids)!=1 or lids[0] not in verified or start=='00:00' or iso<now.astimezone(MADRID).date().isoformat():
            continue
        changes.append({'kind':'schedule','key':list(k),'leagueId':lids[0],'newIso':iso,'newTime':start})
    audit={k:v for k,v in report['nightlyCalendar'].items() if k!='deferredChanges'}
    packet={'schema':'zonaok-hc-reviewed-delta-v1','season':SEASON,'capturedAt':captured,'changes':changes,'audit':audit}
    if changes:
        _, preview=apply(doc,packet,now)
        packet['changes']=preview['changes']
    return packet

async def run(output, budget):
    os.environ['ZONAOK_BROWSER']='webkit'
    report={}
    doc=load_unified(CANONICAL)
    captured=utc_now()
    async with async_playwright() as pw:
        browser,context=await chromium_context(pw)
        try:
            rows=await capture(context,report,doc['matches'])
            if report.get('agendaFormat') not in ('cards','json'):
                raise RuntimeError('No verified split FECAPA views')
            # Keep original Results evidence separate from the calendar-derived schedule rows.
            await recover_calendar_schedules(context,report,doc['matches'],rows,full_audit=True,deadline=time.monotonic()+budget)
        finally:
            await context.close()
            await browser.close()
    packet=build_delta(doc,rows,report,captured,datetime.now(timezone.utc))
    output.write_text(json.dumps(packet,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'views':report['agendaViews'],'audit':packet['audit'],
                      'results':sum(r['kind']=='results' for r in packet['changes']),
                      'schedules':sum(r['kind']=='schedule' for r in packet['changes'])},ensure_ascii=False))

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--output',type=Path,required=True)
    args.add_argument('--budget',type=int,default=300)
    cli=args.parse_args()
    if not 30<=cli.budget<=1320:
        args.error('--budget must be between 30 and 1320 seconds')
    asyncio.run(run(cli.output,cli.budget))
