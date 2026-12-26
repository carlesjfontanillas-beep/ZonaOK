#!/usr/bin/env python3
"""Offline HC schedule; never opens FECAPA. Times are local Europe/Madrid."""
import argparse
import json
import re
from datetime import datetime, date, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
MADRID = ZoneInfo("Europe/Madrid")
EXCLUDED = re.compile(r"AJORN|APLAZ|SUSP|CANCEL|ANUL|RETIR|HORARI PENDENT", re.I)

def plan(rows, day):
    starts=set()
    for r in rows:
        if r.get('iso') != day.isoformat() or not r.get('home') or not r.get('away'):
            continue
        if any(str(r.get(k) or '').strip().upper() in {'HE','WS','RFEP','WSE','ESP'} for k in ('source','federation')):
            continue
        if EXCLUDED.search(str(r.get('status') or '')) or r.get('scheduleConfirmed') is False or r.get('dateProvisional') or r.get('timeProvisional'):
            continue
        value=r.get('time')
        if not isinstance(value,str) or not re.fullmatch(r'\d{2}:\d{2}', value) or value=='00:00':
            continue
        try:
            starts.add(datetime.combine(day,time.fromisoformat(value),MADRID))
        except ValueError:
            continue
    if not starts:
        return []
    first=min(starts)+timedelta(minutes=90)
    last=max(starts)+timedelta(hours=2)
    slots=[first]
    while slots[-1]+timedelta(hours=2)<last:
        slots.append(slots[-1]+timedelta(hours=2))
    if last!=slots[-1]:
        # Avoid a redundant ordinary pass very close to the mandatory closure.
        # Keep the first control even when a single match makes the gap short.
        if len(slots)>1 and last-slots[-1]<=timedelta(minutes=30):
            slots.pop()
        slots.append(last)
    return [{"at": t.isoformat(),"day":day.isoformat(),"closing":t==last} for t in slots]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('catalogue')
    p.add_argument('--day',required=True)
    a=p.parse_args()
    doc=json.loads(Path(a.catalogue).read_text(encoding='utf-8'))
    if not isinstance(doc.get('matches'),list) or not doc['matches']:
        raise SystemExit('Catàleg no vàlid; no es pot decidir el torn')
    print(json.dumps(plan(doc['matches'],date.fromisoformat(a.day)),ensure_ascii=False))
if __name__=='__main__': main()
