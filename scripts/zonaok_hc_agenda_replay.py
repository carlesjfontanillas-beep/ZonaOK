#!/usr/bin/env python3
"""Replay a small maintainer-approved WebKit delta on the latest catalogue."""
import copy
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from zonaok_fecapa_unificat import CANONICAL, SEASON, check_iso, check_time, load_unified, score_tuple, write_compatibility, clean, norm, state_competition, utc_now
from zonaok_agenda_daily import pair, slot, FINAL, LIVE, EXCLUDED

REPORT=Path('imports/agenda-hc-verificada-report.json')
MODES={'results':'FECAPA Resultats','schedule':'FECAPA calendari de competició','duplicate':'FECAPA fitxa única i àlies confirmat','retire':'No consta a les dues vistes oficials'}
MADRID=ZoneInfo('Europe/Madrid')

def fixture(r):
    return (*pair(r),*slot(r))

def apply(doc,packet,now):
    if packet.get('schema')!='zonaok-hc-reviewed-delta-v1' or packet.get('season')!=SEASON or doc.get('season')!=SEASON:
        raise ValueError('invalid season or schema')
    at=datetime.fromisoformat(packet['capturedAt'].replace('Z','+00:00'))
    if not now-timedelta(hours=3)<=at<=now+timedelta(minutes=1):
        raise ValueError('stale or future reviewed delta')
    today=now.astimezone(MADRID).date()
    yesterday=(today-timedelta(days=1)).isoformat()
    entries=packet['changes']
    if not isinstance(entries,list) or not 1<=len(entries)<=150:
        raise ValueError('invalid number of reviewed entries')
    before=doc['matches']; rows=copy.deepcopy(before)
    index=defaultdict(list)
    for i,r in enumerate(before):
        if clean(r.get('source')).upper() not in ('HE','WS') and not state_competition(r.get('competition')):
            index[fixture(r)].append(i)
    applied=[]; held=[]; seen=set(); removed=set(); retired=[]
    for e in entries:
        k=tuple(e['key'])
        mode=e['kind']
        if len(k)!=5 or not all(isinstance(v,str) and v for v in k) or k in seen or mode not in MODES:
            raise ValueError('duplicate or invalid fixture in delta')
        seen.add(k)
        matches=index[k]
        if len(matches)!=1:
            held.append({'key':k,'reason':'old slot not unique or no longer current'});continue
        row=rows[matches[0]]
        status=clean(row.get('status'))
        if any(row.get(k) and datetime.fromisoformat(row[k].replace('Z','+00:00'))>at for k in ('lastAgendaAt','directScheduleHoldAt')):
            held.append({'key':k,'reason':'newer observation or hold'});continue
        if score_tuple(row) or LIVE.search(status) or EXCLUDED.search(status):
            held.append({'key':k,'reason':'existing score, live or schedule hold'});continue
        if mode=='retire':
            lid=e['leagueId']
            if (not re.fullmatch(r'\d{4,6}',lid) or k[-2]<today.isoformat()
                    or e.get('evidence')!='absent-in-season-and-league-calendar'):
                raise ValueError('invalid official absence evidence')
            if (status or any(row.get(field) for field in ('leagueId','matchId','actaUrl','actaState',
                    'round','directScheduleHoldAt','lastDirecteAt','directeUpdatedAt',
                    'scoreUpdatedAt','events','incidents','incidencies'))
                    or sum(1 for other in before if pair(other)==k[:3])!=1):
                held.append({'key':k,'reason':'protected history or repeated fixture'});continue
            retired.append({'leagueId':lid,'prior':copy.deepcopy(row),'reason':MODES[mode]})
            removed.add(matches[0]);applied.append(e);continue
        if mode=='duplicate':
            keep=(*k[:3],e['keepIso'],e['keepTime'])
            dest=index[keep]
            active=rows[dest[0]] if len(dest)==1 else None
            optional={'iso','time','away','agendaUpdatedAt','lastAgendaAt'}
            safe_fields=active is not None and all(not value or active.get(field)==value
                                                    for field,value in row.items() if field not in optional)
            if (k[0]!='FEM 11 PLATA' or keep==k or not check_iso(keep[-2]) or not check_time(keep[-1])
                    or (active and {norm(row['away']),norm(active['away'])}
                        != {'IGUALADA FEMENI HCP','ESC IGUALADA FEMENI HCP'})):
                raise ValueError('duplicate proof is not the reviewed FEM 11 Plata alias')
            if (not safe_fields or (dest and dest[0] in removed) or row.get('matchId')
                    or row.get('leagueId') or row.get('actaUrl') or row.get('actaState')
                    or row.get('directScheduleHoldAt') or score_tuple(active or {})):
                held.append({'key':k,'reason':'distinct information, official ID, hold or no unique canonical entry'});continue
            removed.add(matches[0]);applied.append(e);continue
        if mode=='results':
            goals=e['score']
            if k[-2]!=yesterday or not isinstance(goals,list) or len(goals)!=2 or not all(type(v) is int and 0<=v<=199 for v in goals):
                raise ValueError('invalid yesterday final score')
            row.update(homeScore=goals[0],awayScore=goals[1],status='FINAL',
                       scoreSource=MODES[mode],scoreUpdatedAt=packet['capturedAt'],finalDetectedAt=packet['capturedAt'],agendaRecoveredAt=packet['capturedAt'])
        else:
            lid=e['leagueId']
            dest=e['newIso'],e['newTime']
            if not re.fullmatch(r'\d{4,6}',lid) or not check_iso(dest[0]) or not check_time(dest[1]) or dest[1]=='00:00' or dest[0]<today.isoformat() or dest==slot(row):
                raise ValueError('invalid verified future slot')
            if row.get('actaState')=='available' or FINAL.search(status) or (row.get('leagueId') and clean(row['leagueId'])!=lid):
                held.append({'key':k,'reason':'started, verified act or conflicting league'});continue
            row.update(iso=dest[0],time=dest[1],agendaScheduleChange={'previousIso':k[-2],'previousTime':k[-1],'capturedAt':packet['capturedAt'],'proof':MODES[mode]})
        row['lastAgendaAt']=packet['capturedAt']
        applied.append(e)
    rows=[row for i,row in enumerate(rows) if i not in removed]
    pre,post=Counter(map(fixture,before)),Counter(map(fixture,rows))
    if len(before)-len(removed)!=len(rows) or any(v>max(1,pre[k]) for k,v in post.items()):
        raise ValueError('would create duplicate or change fixture count')
    doc={**doc,'matches':rows}
    if applied:
        doc['updatedAt']=utc_now()
        doc['stats']={**doc.get('stats',{}),'total':len(rows),'withScores':sum(score_tuple(r) for r in rows)}
    return doc,{'capturedAt':packet['capturedAt'],'changes':applied,'held':held,
                'results':sum(e['kind']=='results' for e in applied),'schedules':sum(e['kind']=='schedule' for e in applied),'duplicates':len(removed)-len(retired),'retired':retired}

if __name__=='__main__':
    packet=json.loads(Path(sys.argv[1]).read_text())
    out,report=apply(load_unified(CANONICAL),packet,datetime.now(timezone.utc))
    print(json.dumps(report,ensure_ascii=False),flush=True)
    if report['changes']:
        CANONICAL.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
        write_compatibility(out)
        REPORT.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
