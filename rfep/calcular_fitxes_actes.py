import json,collections,unicodedata
from pathlib import Path
p=Path('esp')
def read(n):return json.loads((p/(n+'.json')).read_text())
def norm(s):return ' '.join(unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().upper().split())
acts=read('actes'); players=read('jugadors-parcial'); results=read('resultats')
fixtures={(str(r['leagueId']),str(r['matchId'])):r for r in results['rows']}
assert len(acts['rows'])==len(fixtures)==383
index=collections.defaultdict(list)
for r in players['rows']:index[str(r['leagueId']),str(r['playerId']),norm(r['teamName'])].append(r)
data={}; fields=['goals','assists','yellowCards','blueCards','redCards','foulsCommitted','foulsReceived']
for a in acts['rows']:
    lid,mid=str(a['leagueId']),str(a['matchId']); f=fixtures[lid,mid]; assert a['officialValidated']
    rows=a['summary']['rows']; official=a['official']['rows']
    for side in ('home','away'):
        assert sum(r['stats'].get('goals',0) for r in rows if r['side']==side)==f[side+'Score']
    seen=set()
    for r in rows:
        pid=str(r['playerId']); side=r['side']; team=r['teamName']; k=(lid,pid,norm(team))
        assert k not in seen;seen.add(k)
        matches=index[k]; assert len(matches)<=1
        base=matches[0] if matches else {}
        d=data.setdefault(k,{'leagueId':lid,'playerId':pid,'teamId':base.get('teamId'),'name':base.get('name',r['name']),'teamName':team,'competition':f['competition'],'matches':[],'source':'RFEP-actes-calculat'})
        o=[x for x in official if x.get('playerId')==r['playerId'] and x['side']==side]
        pos=r.get('position') or (o[0].get('position') if len(o)==1 else None)
        d['matches'].append({'matchId':mid,'date':f.get('iso'),'side':side,'home':f['home'],'away':f['away'],'homeScore':f['homeScore'],'awayScore':f['awayScore'],'position':pos,'shirtNumber':r.get('shirtNumber'),'stats':{k:r['stats'].get(k,0) for k in fields},'startingFive':o[0].get('startingFive') if len(o)==1 else None})
for k,rs in index.items():
    if k not in data:
        assert len(rs)==1
        r=rs[0];data[k]={**{x:r.get(x) for x in ('leagueId','playerId','teamId','name','teamName','competition')},'matches':[],'source':'RFEP-actes-calculat'}
for d in data.values():
    m=d['matches']; n=len(m); totals={k:sum(x['stats'][k] for x in m) for k in fields}
    positions={x['position'] for x in m if x['position']}
    d['position']=next(iter(positions)) if len(positions)==1 else None
    d['sports']={**totals,'actaAppearances':n,'goalsPerActa':round(totals['goals']/n,3) if n else None,'goalsAgainst':None}
    d['coverage']='listed-on-acta' if n else 'no-matching-acta'
    d['matches'].sort(key=lambda x:(x['date'] or '',x['matchId']))
rows=list(data.values())
rank=[]
for lid in sorted({d['leagueId'] for d in rows}):
    rr=sorted([d for d in rows if d['leagueId']==lid and d['position']=='field' and d['matches']],key=lambda d:(-d['sports']['goals'],d['name']))
    for i,d in enumerate(rr):
        rank.append({**{k:d[k] for k in ('leagueId','playerId','teamId','name','teamName','competition','position','source')},**d['sports'],'rank':i+1})
for n,r in [('fitxes-calculades',rows),('estadistiques-calculades',rank)]:
    (p/(n+'.json')).write_text(json.dumps({'source':'RFEP-actes-calculat','capturedAt':acts['capturedAt'],'matchesCovered':383,'rows':r},ensure_ascii=False,separators=(',',':'))+'\n')
print(json.dumps({'profiles':len(rows),'ranked':len(rank),'matches':len(fixtures),'unknownPosition':sum(d['position'] is None for d in rows),'missingTeamId':sum(not d['teamId'] for d in rows)}))
