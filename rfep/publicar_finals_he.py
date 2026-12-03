#!/usr/bin/env python3
"""Publish validated RFEP completion checkpoints, without contacting RFEP."""
import json,re,sys,unicodedata
from datetime import datetime
from pathlib import Path
src,dest=map(Path,sys.argv[1:3])
def read(p):
    d=json.loads(p.read_text(encoding='utf-8'));assert d['source']=='RFEP',p;return d
def write(p,d):p.write_text(json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
def key(v):return str(v or '')
def norm(v):return ' '.join(''.join(c for c in unicodedata.normalize('NFD',str(v or '')) if unicodedata.category(c)!='Mn').upper().split())
def namekey(v):return tuple(sorted(re.findall(r'\w+',norm(v))))
def select(r,fields):return {k:r[k] for k in fields.split() if k in r}
SPORTS='number position played goals assists goalsAgainst saves foulsCommitted foulsReceived yellowCards blueCards redCards directFreeHits penalties goalsPerGame'
state=read(src/'rfep-final-estat.json')
block=state['block']
assert type(block) is int and block>0
oldstat=read(dest/'importacio-estat.json')
if oldstat.get('finalBlock',0)>=block:
    print('Checkpoint ja publicat o anterior');sys.exit(0)
if state['continue'] and block!=1 and block%10!=0:
    print('Checkpoint conservat; publicació al següent lot de deu blocs.');sys.exit(0)
stamp=state['capturedAt']
def packet(rows):return {'source':'RFEP','capturedAt':stamp,'rows':rows}
ids=('3568','3569','3571','3574','3575','3572','3573','3592','3593')
fixtures={(key(r['leagueId']),key(r['matchId'])):r for r in read(dest/'resultats.json')['rows']}
old={n:read(dest/(n+'.json')) for n in ('jugadors-parcial','actes','actes-parcials','incidencies','plantilles','clubs')}
oldplayers={(key(r['leagueId']),key(r['teamId']),key(r['playerId'])):r for r in old['jugadors-parcial']['rows']}
oldacts={(key(r['leagueId']),key(r['matchId'])):r for r in old['actes']['rows']}
def playerkey(r):return key(r['leagueId']),key(r['teamId']),key(r['playerId'])
def matchkey(r):return key(r['leagueId']),key(r['matchId'])
def sports(r):return select(r,SPORTS)
def safe_row(r):
    return {**select(r,'playerId name teamName side shirtNumber playerCategory position captain startingFive'),'stats':sports(r.get('stats',{}))}
def from_league(lid,name):
    d=read(src/lid/('rfep-'+name+'.json'));assert key(d['leagueId'])==lid;return d['rows']
players={};acts=dict(oldacts);rosters={};clubs={};profiles=[];stats=[];coverage={}
for lid in ids:
    lr=state['competitions'][lid]
    fs={m:f for (l,m),f in fixtures.items() if l==lid}
    clubrows=from_league(lid,'clubs')
    team_names={norm(r['team']):r for r in clubrows}
    assert len(team_names)==lr['teams']
    for c in clubrows:
        clubs[lid,norm(c['team'])]={**select(c,'team shortTeam teamId leagueId group teamLogo'),'leagueId':lid}
    for r in from_league(lid,'plantilles'):
        tid=key(r['teamId']);assert tid.isdigit() and norm(r['team']) in team_names and key(team_names[norm(r['team'])].get('teamId'))==tid
        rosters[lid,tid]={'leagueId':lid,'teamId':tid,'team':r['team'],'players':[{**select(p,'id name position'),'sports':sports(p.get('sports',{}))} for p in r['players']]}
    lp={}
    for r in from_league(lid,'jugadors-observats'):
        k=playerkey(r);assert k[0]==lid and k[1].isdigit() and k[2].isdigit() and k not in players
        prior=oldplayers.get(k,{})
        assert not prior or namekey(prior['name'])==namekey(r['name'])
        p={**prior,**select(r,'leagueId playerId teamId name teamName competition profileValidated identityValidated'),'sports':{**sports(prior.get('sports',{})),**sports(r.get('sports',{}))}}
        p['profileValidated']=bool(prior.get('profileValidated') or r.get('profileValidated'))
        mm={key(m['matchId']):m for m in prior.get('matches',[]) if key(m.get('matchId')) in fs}
        for m in r.get('matches',[]):
            if key(m.get('matchId')) in fs:mm[key(m['matchId'])]={**select(m,'matchId side shirtNumber position source'),'stats':sports(m.get('stats',{}))}
        p['matches']=list(mm.values());players[k]=p;lp[k[1:]]=p
    for a in from_league(lid,'actes'):
        mid=key(a['matchId']);f=fs[mid]
        assert matchkey(a)==(lid,mid)
        if not a.get('officialValidated'):continue
        o=a['official']
        assert o.get('validated') and {r.get('side') for r in o['rows']}=={'home','away'}
        assert all(norm(o['teams'][s]['name'])==norm(f[s]) and o['teams'][s]['score']==f[s+'Score'] for s in ('home','away'))
        rows=a['summary']['rows']
        assert {r.get('side') for r in rows}=={'home','away'} and all(norm(r['teamName'])==norm(f[r['side']]) for r in rows)
        acts[lid,mid]={'leagueId':lid,'matchId':mid,'summaryRowCount':len(rows),'summary':{'rows':[safe_row(r) for r in rows]},'officialValidated':True,'official':{'validated':True,'rows':[safe_row(r) for r in o['rows']],'teams':o['teams'],'periods':o.get('periods',[]),'scoreCheck':o.get('scoreCheck',{}),**select(o,'validationNote')}}
    for r in from_league(lid,'fitxes'):
        k=(key(r['teamId']),key(r['playerId']))
        assert k in lp and namekey(r.get('identity',{}).get('name'))==namekey(lp[k]['name'])
        assert r.get('profileValidated') or r.get('identityValidated')
        p={**select(r,'playerId teamId leagueId profileValidated identityValidated status'),'leagueId':lid,'identity':select(r.get('identity',{}),'name teamName teamLogo'),'sports':sports(r.get('sports',{}))}
        # Keep only verified match references within this competition.
        p['matches']=[select(m,'matchId leagueId') for m in r.get('matches',[]) if key(m.get('matchId')) in fs]
        profiles.append(p)
    path=src/lid/'rfep-estadistiques.json'
    if path.exists():
        d=read(path)
        if d.get('validated'):
            ss=[]
            for r in d['rows']:
                k=(key(r['teamId']),key(r['playerId']))
                assert k in lp
                assert namekey(r['name'])==namekey(lp[k]['name'])
                ss.append({**select(r,'playerId teamId name shortTeam rank played goals goalsPerGame assists directFreeHits directFreeHitPct penalties penaltyPct blueCards redCards teamLogo'),'leagueId':lid})
            assert len({(r['teamId'],r['playerId']) for r in ss})==len(ss)
            stats.extend(ss)
    coverage[lid]=dict(lr)
assert set(oldplayers)<=set(players)
assert set(acts)==set(fixtures)
assert all(not oldacts[k].get('officialValidated') or acts[k].get('officialValidated') for k in oldacts)
# Never discard published league rosters if a partial checkpoint is missing one.
assert {(key(r['leagueId']),key(r['teamId'])) for r in old['plantilles']['rows']}<=set(rosters)
def merge_optional(name,rows,fn):
    path=dest/(name+'.json')
    prev=read(path)['rows'] if path.exists() else []
    m={fn(r):r for r in prev}
    m.update({fn(r):r for r in rows})
    write(path,packet(list(m.values())))
write(dest/'jugadors-parcial.json',packet(list(players.values())))
write(dest/'actes.json',packet(list(acts.values())))
write(dest/'actes-parcials.json',packet([select(r,'leagueId matchId summaryRowCount officialValidated') for r in acts.values()]))
write(dest/'plantilles.json',packet(list(rosters.values())))
oldclubs={(key(r['leagueId']),norm(r['team'])):r for r in old['clubs']['rows']}
assert set(oldclubs)<=set(clubs)
for k,c in clubs.items():
    c={**oldclubs.get(k,{}),**{f:v for f,v in c.items() if v not in (None,'')}}
    clubs[k]=c
write(dest/'clubs.json',{**old['clubs'],'capturedAt':max(stamp,old['clubs'].get('capturedAt','')),'rows':list(clubs.values())})
merge_optional('fitxes',profiles,playerkey)
merge_optional('estadistiques',stats,playerkey)
complete=all(c['rosters']==c['teams'] and c['officialActasValidated']==c['expectedActas'] and c['profilesValidated']==c['players'] and c['statisticsValidated'] and c.get('statisticsRosterCoverage',{}).get('observed')==c['players'] for c in coverage.values()) if all(isinstance(c.get('statisticsRosterCoverage'),dict) for c in coverage.values()) else False
write(dest/'importacio-estat.json',{'source':'RFEP','capturedAt':stamp,'finalBlock':block,'competitions':coverage,'complete':complete,'deniedResponses':state.get('deniedResponses',[]),'eligibleRemaining':state['eligibleRemaining'],'exhaustedCount':len(state['exhausted'])})
print(json.dumps({'block':block,'players':len(players),'rosters':len(rosters),'officialValidated':sum(bool(a['officialValidated']) for a in acts.values()),'profiles':len(profiles),'statisticsRows':len(stats),'complete':complete},ensure_ascii=False))
