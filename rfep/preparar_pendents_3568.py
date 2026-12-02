#!/usr/bin/env python3
"""RFEP league 3568: inventory actual captures and recover observed players.
No RFEP network requests, no production writes, no general statistics.
"""
import argparse,json,re,unicodedata
from pathlib import Path
from datetime import datetime,timezone

def norm(v):
    return re.sub(r'[^A-Z0-9]+',' ',''.join(c for c in unicodedata.normalize('NFD',str(v or '')) if not unicodedata.combining(c)).upper()).strip()

def read(p):
    d=json.loads(p.read_text(encoding='utf-8'))
    assert d['source']=='RFEP' and str(d['leagueId'])=='3568',p
    return d

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--input',required=True,type=Path)
    p.add_argument('--output',required=True,type=Path)
    a=p.parse_args()
    clubs=read(a.input/'clubs/rfep-clubs.json')['rows']
    fixtures=read(a.input/'calendar/rfep-resultats.json')['rows']
    roster=read(a.input/'roster/rfep-plantilles.json')
    acts=read(a.input/'acts/rfep-actes.json')['rows']
    by_name={norm(c['team']):c for c in clubs}
    by_id={str(c['teamId']):c for c in clubs}
    by_match={str(f['matchId']):f for f in fixtures}
    assert len(clubs)==len(by_name)==len(by_id)==14
    assert len(fixtures)==len(by_match)==35 and all(k.isdigit() for k in by_match)
    assert all(norm(f[s]) in by_name for f in fixtures for s in ('home','away'))
    team=str(roster['teamId'])
    assert team in by_id and all(str(r['team'])==team and str(r['league'])=='3568' for r in roster['rows'])
    players={}
    for r in roster['rows']:
        key=(team,str(r['id']))
        assert key not in players
        players[key]={'playerId':key[1],'teamId':team,'name':r['name'],'teamName':by_id[team]['team'],'rosterCaptured':True,'profileValidated':False,'sports':r.get('sports',{}),'matches':[],'sources':['RFEP-plantilles']}
    captured={}
    for item in acts:
        mid=str(item['matchId'])
        assert mid in by_match and mid not in captured
        f=by_match[mid]
        rows=item['summary']['rows']
        seen=set()
        for r in rows:
            side=r['side']
            assert side in ('home','away') and norm(r['teamName'])==norm(f[side])
            club=by_name[norm(f[side])]
            key=(str(club['teamId']),str(r['playerId']))
            assert key not in seen and key[1].isdigit()
            seen.add(key)
            rec=players.setdefault(key,{'playerId':key[1],'teamId':key[0],'name':r['name'],'teamName':club['team'],'rosterCaptured':False,'profileValidated':False,'sports':{},'matches':[],'sources':[]})
            assert sorted(norm(rec['name']).split())==sorted(norm(r['name']).split()),key
            if 'RFEP-acta-resum' not in rec['sources']:rec['sources'].append('RFEP-acta-resum')
            rec['matches'].append({'matchId':mid,'side':side,'stats':r.get('stats',{}),'position':r.get('position'),'shirtNumber':r.get('shirtNumber'),'source':'RFEP-acta-resum'})
        captured[mid]={'summaryRows':len(rows),'officialValidated':item.get('official',{}).get('validated') is True}
    roster_queue=[{'teamId':k,'team':c['team'],'status':'captured' if k==team else 'pending','knownPlayers':sum(p['teamId']==k for p in players.values())} for k,c in by_id.items()]
    act_queue=[{'matchId':k,'home':f['home'],'away':f['away'],'iso':f.get('iso'),'time':f.get('time'),'summaryRows':captured.get(k,{}).get('summaryRows',0),'officialValidated':captured.get(k,{}).get('officialValidated',False),'incidentsValidated':False} for k,f in by_match.items()]
    profiles=[{'teamId':k[0],'playerId':k[1],'status':'pending-access-restoration'} for k in players]
    result={'networkRequests':0,'leagueId':'3568','teams':len(clubs),'rostersCaptured':1,'rostersPending':13,'playersObserved':len(players),'playersFromRoster':len(roster['rows']),'playersAddedFromActa':sum(not p['rosterCaptured'] for p in players.values()),'individualProfilesValidated':0,'resultMatches':len(fixtures),'actaSummariesCaptured':len(captured),'officialActasValidated':sum(x['officialValidated'] for x in act_queue),'incidentsValidated':0,'generalStatisticsExcluded':True,'accessHold':'Prior RFEP/SIDGAD HTTP 403. No new requests until access restored.'}
    assert result['playersObserved']==27 and result['playersAddedFromActa']==10
    assert result['actaSummariesCaptured']==1
    a.output.mkdir(parents=True,exist_ok=True)
    stamp=datetime.now(timezone.utc).isoformat()
    def packet(rows):return {'source':'RFEP','leagueId':'3568','reconciledAt':stamp,'complete':False,'rows':rows}
    # All outputs are diagnostic/private-to-workflow test artifacts; never write production.
    for name,data in {'jugadors-observats':packet(list(players.values())),'cua-plantilles':packet(roster_queue),'cua-fitxes':packet(profiles),'cua-actes':packet(act_queue),'diagnostic-pendents':result}.items():
        (a.output/('rfep-'+name+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(result,ensure_ascii=False,indent=2))

if __name__=='__main__':main()
