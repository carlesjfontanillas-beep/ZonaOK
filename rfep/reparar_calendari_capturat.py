#!/usr/bin/env python3
"""Repair the known RFEP fixture from captured evidence only; no network."""
import argparse,json,unicodedata,re
from pathlib import Path
from datetime import datetime,timezone

def norm(v):
    return re.sub(r'[^A-Z0-9]+',' ',''.join(c for c in unicodedata.normalize('NFD',str(v or '')) if not unicodedata.combining(c)).upper()).strip()

def read(p):
    d=json.loads(p.read_text(encoding='utf-8'))
    assert d['source']=='RFEP' and d['leagueId']=='3568'
    return d

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--input',required=True,type=Path)
    p.add_argument('--output',required=True,type=Path)
    a=p.parse_args()
    agenda=read(a.input/'rfep-agenda.json')
    rejected=read(a.input/'rfep-calendari-descartats.json')
    rows=agenda['rows']
    assert len(rows)==181 and len(rejected['rows'])==1
    x=rejected['rows'][0]
    assert (x['round'],norm(x['home']),norm(x['away']),x['rawDate'],x['rawTime'],x['reason'])==('22','CE NOIA FREIXENET','ADISS HOCKEY RIVAS','03/04/2026','16:30','unrecognized-date')
    assert all(not(norm(r['home'])==norm(x['home']) and norm(r['away'])==norm(x['away'])) for r in rows)
    # This date is provisional, inferred from the reviewed round, not official.
    r={'iso':'2027-04-03','time':x['rawTime'],'home':x['home'],'away':x['away'],'competition':'','leagueId':'3568','matchId':'','round':x['round'],'officialDate':None,'officialTime':x['rawTime'],'rawDate':x['rawDate'],'rawTime':x['rawTime'],'dateProvisional':True,'timeProvisional':False,'scheduleConfirmed':False,'scheduleIssue':'rfep-date-error','homeScore':None,'awayScore':None,'actaUrl':'','status':'','homeLogo':'','awayLogo':'','venue':'','idpState':'pending_acta','fixtureKey':'RFEP:3568::22:'+norm(x['home'])+':'+norm(x['away']),'recoveredFrom':'rfep-calendari-descartats'}
    rows.append(r)
    # Every ordered pairing must occur exactly once for this league.
    keys=[(norm(y['home']),norm(y['away'])) for y in rows]
    teams={v for k in keys for v in k}
    assert len(teams)==14 and len(keys)==len(set(keys))==182
    assert set(keys)=={(h,v) for h in teams for v in teams if h!=v}
    assert sum(bool(y.get('matchId')) for y in rows)==35
    assert sum(y.get('homeScore') is not None and y.get('awayScore') is not None for y in rows)==35
    stamp=datetime.now(timezone.utc).isoformat()
    def packet(items):
        return {'source':'RFEP','leagueId':'3568','capturedAt':agenda['capturedAt'],'reconciledAt':stamp,'rows':items}
    outputs={'agenda':packet(rows),'resultats':packet([y for y in rows if y.get('homeScore') is not None and y.get('awayScore') is not None]),'calendari-descartats':packet([]),'calendari-sense-id':packet([{k:y.get(k) for k in ('round','home','away','iso','time','officialDate','officialTime','scheduleConfirmed','leagueId','idpState','fixtureKey','scheduleIssue')} for y in rows if not y.get('matchId')]),'calendari-incidencies':packet([r]),'diagnostic-calendari':{'source':'RFEP','leagueId':'3568','rows':182,'uniquePairings':182,'teams':14,'discarded':0,'pendingActa':147,'withMatchId':35,'scored':35,'scheduleUnconfirmed':sum(y.get('scheduleConfirmed') is False for y in rows),'networkRequests':0,'restored':r,'liveValidated':False}}
    a.output.mkdir(parents=True,exist_ok=True)
    for k,v in outputs.items():
        (a.output/('rfep-'+k+'.json')).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(outputs['diagnostic-calendari'],ensure_ascii=False,indent=2))
if __name__=='__main__':main()
