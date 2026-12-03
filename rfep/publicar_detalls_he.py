#!/usr/bin/env python3
"""Publish sports-only RFEP data from validated captures, never query RFEP."""
import json,re,sys
from pathlib import Path
from collections import Counter
import unicodedata
male,other,dest=map(Path,sys.argv[1:4])
def read(p):
    d=json.loads(p.read_text(encoding='utf-8'));assert d['source']=='RFEP',p;return d
def write(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
def key(x):return str(x or '')
def norm(x):return ' '.join(''.join(c for c in unicodedata.normalize('NFD',str(x or '')) if unicodedata.category(c)!='Mn').upper().split())
def namekey(x):return tuple(sorted(re.findall(r'\w+',norm(x))))
def select(r,fields):return {k:r[k] for k in fields.split() if k in r}
def packet(rows):return {'source':'RFEP','capturedAt':stamp,'rows':rows}
fixtures={(key(r['leagueId']),key(r['matchId'])):r for r in read(dest/'resultats.json')['rows']}
old_players=read(dest/'jugadors-parcial.json')
old_acts=read(dest/'actes-parcials.json')
report=read(other/'rfep-detalls-estat.json')
mr=read(male/'rfep-importacio-estat.json')
assert not report.get('deniedResponses') and not mr.get('deniedResponses')
stamp=report.get('blockFinishedAt') or report.get('capturedAt')
assert stamp
sports_fields='number position played goals assists goalsAgainst saves foulsCommitted foulsReceived yellowCards blueCards redCards directFreeHits penalties goalsPerGame'
row_fields='playerId name teamName side shirtNumber playerCategory position captain startingFive stats'
def sports(r):
    return select(r,sports_fields)
def row(r):
    return {**select(r,row_fields),'stats':sports(r.get('stats',{}))}
def official_ok(item,f):
    o=item.get('official',{});rows=o.get('rows',[])
    if not rows or {r.get('side') for r in rows}!={'home','away'}:return False
    if not all(norm(o.get('teams',{}).get(side,{}).get('name'))==norm(f[side]) and o.get('teams',{}).get(side,{}).get('score')==f[side+'Score'] for side in ('home','away')):return False
    if o.get('validated') is True:return True
    # Revalidate a duplicate shirt number only if every affected row has a
    # distinct explicit player ID independently matched in the match summary.
    if key(item.get('matchId'))!='34990' or key(f['leagueId'])!='3572':return False
    counts=Counter((r['side'],r['shirtNumber']) for r in rows)
    dup=[r for r in rows if counts[r['side'],r['shirtNumber']]>1]
    if not dup:return False
    ids=[(r['side'],key(r.get('playerId'))) for r in rows if r.get('playerId')]
    if len(ids)!=len(set(ids)):return False
    summary=item['summary']['rows']
    for r in dup:
        if not key(r.get('playerId')).isdigit():return False
        m=[x for x in summary if x.get('side')==r['side'] and key(x.get('playerId'))==key(r['playerId']) and x.get('shirtNumber')==r['shirtNumber'] and namekey(x.get('name'))==namekey(r['name'])]
        if len(m)!=1:return False
    return all(o.get('scoreCheck',{}).get(side,{}).get('matches') is True for side in ('home','away'))
allplayers=[];allacts=[];allinc=[];allrosters=[];coverage={}
for lid in ['3568',*report['competitions']]:
    folder=male if lid=='3568' else other/lid
    players=read(folder/'rfep-jugadors-observats.json')['rows']
    rosters=read(folder/'rfep-plantilles.json')['rows']
    acts=read(folder/'rfep-actes.json')['rows']
    incidents=read(folder/'rfep-incidencies.json')['rows']
    expected={mid for league,mid in fixtures if league==lid}
    assert {key(a['matchId']) for a in acts}==expected,(lid,len(acts),len(expected))
    assert {key(i['matchId']) for i in incidents if i.get('validated') is True}==expected
    oldmap={(key(r.get('teamId')),key(r.get('playerId'))):r for r in old_players['rows'] if key(r.get('leagueId'))==lid}
    for r in players:
        pid,tid=key(r['playerId']),key(r['teamId'])
        assert pid.isdigit() and tid.isdigit()
        p={**select(r,'playerId teamId name teamName profileValidated identityValidated'),'leagueId':lid,'competition':next((f['competition'] for (l,m),f in fixtures.items() if l==lid),'')}
        p['sports']={**sports(oldmap.get((tid,pid),{}).get('sports',{})),**sports(r.get('sports',{}))}
        # Do not lose statistics and already verified profile flags.
        p['profileValidated']=bool(r.get('profileValidated') or oldmap.get((tid,pid),{}).get('profileValidated'))
        p['matches']=[{**select(m,'matchId side shirtNumber position source'),'stats':sports(m.get('stats',{}))} for m in r.get('matches',[]) if key(m.get('matchId')) in expected]
        allplayers.append(p)
    for r in rosters:
        tid=key(r['teamId']);assert tid.isdigit()
        allrosters.append({'leagueId':lid,'teamId':tid,'team':r['team'],'players':[{**select(p,'id name position'),'sports':sports(p.get('sports',{}))} for p in r['players']]})
    valid_count=0
    for a in acts:
        mid=key(a['matchId']);f=fixtures[lid,mid]
        summary=a.get('summary',{}).get('rows',[])
        assert summary and {r.get('side') for r in summary}=={'home','away'}
        assert all(norm(r.get('teamName'))==norm(f[r['side']]) for r in summary)
        ok=official_ok(a,f);valid_count+=ok
        o=a.get('official',{})
        entry={'leagueId':lid,'matchId':mid,'summaryRowCount':len(summary),'summary':{'rows':[row(r) for r in summary]},'officialValidated':ok}
        if ok:
            entry['official']={'validated':True,'rows':[row(r) for r in o['rows']],'teams':o.get('teams',{}),'periods':o.get('periods',[]),'scoreCheck':o.get('scoreCheck',{})}
            if mid=='34990':entry['official']['validationNote']='Duplicate shirt number; distinct player IDs verified against summary.'
        allacts.append(entry)
    for i in incidents:
        assert i['validated'] is True
        events=[select(e,'event eventId period matchClock team player score ordinal description cardType observedAt') for e in i.get('incidents',[])]
        allinc.append({'leagueId':lid,'matchId':key(i['matchId']),'validated':True,'incidents':events})
    coverage[lid]={'players':len(players),'rosters':len(rosters),'summaries':len(acts),'officialValidated':valid_count,'incidents':len(incidents)}
assert len(allacts)==len(allinc)==len(fixtures)==383
assert len({(r['leagueId'],r['teamId'],r['playerId']) for r in allplayers})==len(allplayers)
assert len({(r['leagueId'],r['matchId']) for r in allacts})==len(allacts)
assert len(allplayers)>=len(old_players['rows'])
assert {(r['leagueId'],r['teamId'],r['playerId']) for r in old_players['rows']}<={(r['leagueId'],r['teamId'],r['playerId']) for r in allplayers}
# Separate data packets avoid exposing full source diagnostics, licenses, or personal fields.
write(dest/'jugadors-parcial.json',packet(allplayers))
write(dest/'actes-parcials.json',packet([select(r,'leagueId matchId summaryRowCount officialValidated') for r in allacts]))
write(dest/'actes.json',packet(allacts))
write(dest/'incidencies.json',packet(allinc))
write(dest/'plantilles.json',packet(allrosters))
write(dest/'importacio-estat.json',{'source':'RFEP','capturedAt':stamp,'competitions':coverage,'complete':False})
print(json.dumps({'players':len(allplayers),'rosters':len(allrosters),'summaries':len(allacts),'officialValidated':sum(r['officialValidated'] for r in allacts),'incidents':len(allinc),'competitions':coverage},ensure_ascii=False))
