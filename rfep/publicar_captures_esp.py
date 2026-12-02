"""One-time copy of existing ESP test artifacts; no external federation requests."""
import json, sys
from pathlib import Path
src, cls, out = map(Path, sys.argv[1:4])
out.mkdir(parents=True, exist_ok=True)
def read(folder, kind):
    p=json.loads((folder/('rfep-'+kind+'.json')).read_text(encoding='utf-8'))
    assert p['source']=='RFEP'
    return p
def fields(row, keys):
    return {k:row[k] for k in keys.split() if k in row}
def write(kind, data):
    (out/(kind+'.json')).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
def packet(p, rows):
    return {**fields(p,'source reconciledAt capturedAt leagueId seasonText profileValidated officialActaValidated incidentsValidated'),'rows':rows}
diag=read(src,'diagnostic-reconciliacio')
assert diag['networkRequests']==0 and diag['verifiedCompetition']=='OK LIGA MASCULINA'
expected={'agenda':160,'resultats':35,'directe':52,'clubs':14,'jugadors-parcial':17,'actes-parcials':1}
for kind,count in expected.items():
    p=read(src,kind)
    assert len(p['rows'])==count, (kind,len(p['rows']))
    if kind in ('agenda','resultats','directe'):
        rows=[fields(r,'iso time competition home away homeScore awayScore leagueId matchId status homeTeamId awayTeamId homeLogo awayLogo venue round') for r in p['rows']]
    elif kind=='clubs':
        rows=[fields(r,'team shortTeam leagueId teamId group teamLogo') for r in p['rows']]
    elif kind=='jugadors-parcial':
        rows=[{**fields(r,'playerId teamId leagueId name teamName profileValidated'),'sports':fields(r.get('sports',{}),'goals played yellowCards blueCards redCards')} for r in p['rows']]
    else:
        rows=[{'matchId':r['matchId'],'summaryRowCount':len(r.get('summary',{}).get('rows',[]))} for r in p['rows']]
    write(kind,packet(p,rows))
    print(kind,len(rows))
p=read(cls,'classificacions')
assert p['schema']=='zonaok-classificacions-v2' and len(p['competitions'])==1
groups={}
for key,g in p['competitions'].items():
    assert len(g['standings'])==14 and key.split(':')[0]==str(diag['leagueId'])
    groups[key]={**fields(g,'leagueId competition category standingsAt capturedAt'),'name':diag['verifiedCompetition'],'standings':[fields(r,'pos team teamId played points gf ga difference stats shortTeam') for r in g['standings']]}
write('classificacions',{**fields(p,'schema source capturedAt'),'competitions':groups})
print('classificacions',sum(len(g['standings']) for g in groups.values()))
