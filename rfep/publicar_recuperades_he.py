"""One-off offline publication of already captured HE sports data. No origin requests."""
import json, re, sys
from pathlib import Path
from collections import Counter
from datetime import datetime
male, other, dest = map(Path, sys.argv[1:4])
def read(p):
    d=json.loads(p.read_text(encoding='utf-8'))
    assert d['source']=='RFEP', p
    return d
def write(name,d):
    (dest/(name+'.json')).write_text(json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
def select(r,keys):
    return {k:r[k] for k in keys.split() if k in r}
def logo(v):
    v=str(v or '')
    if re.fullmatch(r'/rfep/images/logos_clubes/[A-Za-z0-9_.-]+\.(?:png|gif)',v,re.I): return 'https://sidgad.cloud'+v
    if re.fullmatch(r'https://sidgad\.cloud/(?:rfep|fep|fecapa)/images/logos_clubes/[A-Za-z0-9_.-]+\.(?:png|gif)',v,re.I): return v
    return ''
def stamp(p): return p.get('capturedAt') or p.get('reconciledAt') or ''
def dateval(s):
    try:return datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()
    except (ValueError,TypeError,AttributeError):return 0
def packet(old,rows,stamps):
    return {'source':'RFEP','capturedAt':max(stamps+[stamp(old)],key=dateval),'rows':rows}
def preserve(old,kind,lid,rows,ts):
    # Replace only the named league, and never replace a newer snapshot.
    oldrows=old['rows']; subset=[r for r in oldrows if str(r.get('leagueId',''))==lid]
    per=old.get('leagueCapturedAt',{})
    if subset and dateval(per.get(lid,stamp(old)))>dateval(ts): return oldrows,False
    return [r for r in oldrows if str(r.get('leagueId',''))!=lid]+rows,True
def fixture(r,lid,name):
    x=select(r,'iso time home away homeScore awayScore matchId status homeTeamId awayTeamId venue round officialDate officialTime dateProvisional timeProvisional scheduleConfirmed')
    x.update(leagueId=lid,competition=name,homeLogo=logo(r.get('homeLogo')),awayLogo=logo(r.get('awayLogo')))
    return x
def club(r,lid,name):
    return {**select(r,'team shortTeam teamId'),'leagueId':lid,'group':name,'teamLogo':logo(r.get('teamLogo'))}
def fixtures_key(r):
    return (r['leagueId'],r.get('matchId') or (r.get('round'),r['home'],r['away'],r.get('iso'),r.get('time')))
report=read(other/'rfep-altres-estat.json')
catalog=read(other/'rfep-cataleg-competicions.json')
names={str(r['leagueId']):r['name'] for r in catalog['rows']}
assert set(names)=={'3569','3571','3572','3573','3574','3575','3592','3593'}
assert report['seasonId']=='41'
old={k:read(dest/(k+'.json')) for k in ['agenda','resultats','clubs','classificacions','jugadors-parcial','actes-parcials']}
for k in ('agenda','resultats','clubs'):
    old[k]['leagueCapturedAt']=old[k].get('leagueCapturedAt',{})
    for r in old[k]['rows']:
        lid=str(r.get('leagueId',''))
        if lid:old[k]['leagueCapturedAt'].setdefault(lid,stamp(old[k]))
groups=dict(old['classificacions']['competitions'])
counts={}
for lid,name in names.items():
    info=report['competitions'][lid]
    assert info['calendarValidated'] is True, lid
    folder=other/lid
    ag=read(folder/'rfep-agenda.json');res=read(folder/'rfep-resultats.json')
    assert ag.get('validated') is True and res.get('validated') is True
    assert len(ag['rows'])==info['fixtures'] and len(res['rows'])==info['scores']
    assert all(str(r['leagueId'])==lid and r.get('home') and r.get('away') and 'DESCANSO' not in (r['home'].upper(),r['away'].upper()) for r in ag['rows'])
    rows=[fixture(r,lid,name) for r in ag['rows']]
    assert len({fixtures_key(r) for r in rows})==len(rows),lid
    scores=[fixture(r,lid,name) for r in res['rows']]
    assert all(type(r.get(k)) is int and r[k]>=0 for r in scores for k in ('homeScore','awayScore'))
    assert all(fixtures_key(r) in {fixtures_key(a) for a in rows} for r in scores)
    for k,data,ts in [('agenda',rows,stamp(ag)),('resultats',scores,stamp(res))]:
        merged,changed=preserve(old[k],k,lid,data,ts)
        old[k]['rows']=merged
        if changed:old[k]['leagueCapturedAt'][lid]=ts
    if info.get('standingsValidated') is True:
        cl=read(folder/'rfep-classificacions.json');clubs=read(folder/'rfep-clubs.json')
        assert len(cl['competitions'])==info['classificacions']['groups']
        for gid,g in cl['competitions'].items():
            assert str(g['leagueId'])==lid and len(g['standings'])==info['classificacions']['teams']
            key=lid+':'+gid.split(':',1)[-1]
            ts=g.get('standingsAt') or stamp(cl)
            if key in groups and dateval(groups[key].get('standingsAt') or stamp(old['classificacions']))>dateval(ts):continue
            groups[key]={'name':name,'competition':name,'category':name,'leagueId':lid,'standingsAt':ts,'capturedAt':ts,'standings':[{**select(r,'pos team teamId played points gf ga difference stats shortTeam'),'teamLogo':logo(r.get('teamLogo'))} for r in g['standings'] if str(r.get('team','')).strip().upper()!='DESCANSO']}
        cs=[club(r,lid,name) for r in clubs['rows'] if str(r.get('team','')).strip().upper()!='DESCANSO']
    else:
        # Knockout cups have calendar/results but no validated league table.
        cs=[{'team':team,'leagueId':lid,'group':name} for team in sorted({r[k] for r in rows for k in ('home','away')})]
    ts=stamp(ag)
    merged,changed=preserve(old['clubs'],'clubs',lid,cs,ts)
    old['clubs']['rows']=merged
    if changed:old['clubs']['leagueCapturedAt'][lid]=ts
    counts[lid]={'name':name,'fixtures':len(rows),'confirmed':sum(r.get('scheduleConfirmed') is not False for r in rows),'scores':len(scores),'standings':bool(info.get('standingsValidated'))}
# Keep the already published 3568 calendar; upgrade verified standings and players.
mreport=read(male/'rfep-importacio-estat.json')
assert str(mreport['leagueId'])=='3568'
mc=read(male/'rfep-classificacions.json')
for gid,g in mc['competitions'].items():
    assert str(g['leagueId'])=='3568' and len(g['standings'])==14
    key='3568:'+gid.split(':',1)[-1];ts=g.get('standingsAt') or stamp(mc)
    if key not in groups or dateval(groups[key].get('standingsAt') or stamp(old['classificacions']))<=dateval(ts):
        groups[key]={'name':'OK LIGA MASCULINA','competition':'OK LIGA MASCULINA','category':'OK LIGA MASCULINA','leagueId':'3568','standingsAt':ts,'capturedAt':ts,'standings':[{**select(r,'pos team teamId played points gf ga difference stats shortTeam'),'teamLogo':logo(r.get('teamLogo'))} for r in g['standings']]}
players=read(male/'rfep-jugadors-observats.json')
stats=read(male/'rfep-estadistiques.json')
assert stats['validated'] is True and stats['complete'] is True and mreport['generalStatisticsValidated'] is True
def pk(r):return (str(r['playerId']),str(r['teamId']))
statmap={pk(r):r for r in stats['rows']}
assert len(statmap)==len(stats['rows'])==len(players['rows'])==mreport['expectedProfiles']==181
assert set(statmap)=={pk(r) for r in players['rows']}
playerrows=[]
for r in players['rows']:
    sr=statmap[pk(r)]
    sports={**select(r.get('sports',{}),'played goals assists yellowCards blueCards redCards'),**{k:v for k,v in select(sr,'played goals assists blueCards redCards').items() if type(v) is int and v>=0}}
    playerrows.append({**select(r,'playerId teamId name teamName profileValidated'),'leagueId':'3568','competition':'OK LIGA MASCULINA','sports':sports})
ts=mreport['finishedAt']
merged,changed=preserve(old['jugadors-parcial'],'jugadors-parcial','3568',playerrows,ts)
# Legacy packet has no per-league stamps; maintain other leagues and prior newer copies.
playerpacket=packet(old['jugadors-parcial'],merged,[ts] if changed else [])
if changed:playerpacket['leagueCapturedAt']={**old['jugadors-parcial'].get('leagueCapturedAt',{}),'3568':ts}
# Store only match-summary coverage; no official acta claim.
acts=read(male/'rfep-actes.json')
assert len(acts['rows'])==mreport['actaSummariesCaptured']
actrows=[{'leagueId':'3568','matchId':str(r['matchId']),'summaryRowCount':len(r.get('summary',{}).get('rows',[]))} for r in acts['rows']]
assert len({r['matchId'] for r in actrows})==len(actrows)
# Old one-row packet was 3568 without leagueId.
actold=old['actes-parcials'];actold['rows']=[{**r,'leagueId':str(r.get('leagueId') or '3568')} for r in actold['rows']]
actmerged,actchanged=preserve(actold,'actes-parcials','3568',actrows,ts)
# Complete all validations before writing. Retain all existing leagues.
assert len(groups)>=7
for k in ('agenda','resultats','clubs'):
    d=old[k]
    write(k,{**packet(d,d['rows'],list(d['leagueCapturedAt'].values())),'leagueCapturedAt':d['leagueCapturedAt']})
write('classificacions',{'source':'RFEP','schema':'zonaok-classificacions-v2','capturedAt':max([stamp(old['classificacions'])]+[g.get('standingsAt','') for g in groups.values()],key=dateval),'competitions':groups})
write('jugadors-parcial',playerpacket)
write('actes-parcials',packet(actold,actmerged,[ts] if actchanged else []))
print(json.dumps({'newCompetitions':counts,'agenda':len(old['agenda']['rows']),'results':len(old['resultats']['rows']),'standingsGroups':len(groups),'players':len(merged),'actaSummaries':len(actmerged),'officialActasValidated':mreport['officialActasValidated']},ensure_ascii=False))
