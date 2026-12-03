#!/usr/bin/env python3
"""Revalidate existing RFEP capture without requests to RFEP or changing public JSON."""
import json,shutil,sys
from pathlib import Path
from validar_eliminatories import CUPS,knockout
src,dst=map(Path,sys.argv[1:3])
def read(p):
    d=json.loads(p.read_text(encoding='utf-8'))
    assert d['source']=='RFEP',p
    return d
def write(p,d):
    p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
report=read(src/'rfep-altres-estat.json')
assert report['seasonId']=='41' and not report.get('deniedResponses')
catalog=read(src/'rfep-cataleg-competicions.json')
assert set(CUPS)<=set(report['competitions'])
assert not report.get('unidentifiedCards')
shutil.copytree(src,dst,dirs_exist_ok=True)
for lid,name in CUPS.items():
    state=report['competitions'][lid]
    ag=read(src/lid/'rfep-agenda.json')
    res=read(src/lid/'rfep-resultats.json')
    assert ag.get('validated') is True and res.get('validated') is True
    assert {str(r['matchId']):(r['homeScore'],r['awayScore']) for r in ag['rows']}=={str(r['matchId']):(r['homeScore'],r['awayScore']) for r in res['rows']}
    b=knockout(lid,name,ag['rows'])
    assert b['validated'],b
    assert len(b['stages'])==3 and set(b['stages'].values())=={'semifinal','final'}
    # Prior league-table error is no longer applicable; preserve any other error.
    previous=state.get('errors',[])
    state['previousLeagueTableErrors']=[e for e in previous if e.get('view')=='clasificaciones']
    state['errors']=[e for e in previous if e.get('view')!='clasificaciones']
    state.update(format='knockout',standingsApplicable=False,knockout=b,validated=not state['errors'] and state.get('calendarValidated') is True)
    write(dst/lid/'rfep-eliminatories.json',{'source':'RFEP','leagueId':lid,'seasonId':'41',**b})
    print(json.dumps({'leagueId':lid,**b},ensure_ascii=False))
report['completeBasicData']=all(report['competitions'].get(c['leagueId'],{}).get('validated') for c in catalog['rows'])
report['validationMode']='offline-knockout'
report['networkRequests']=0
write(dst/'rfep-altres-estat.json',report)
assert report['completeBasicData'],report
print('Dades bàsiques RFEP: '+str(len(report['competitions']))+' competicions addicionals validades. Sense peticions a RFEP.')
