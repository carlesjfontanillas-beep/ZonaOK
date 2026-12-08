#!/usr/bin/env python3
"""Build RFEP-derived sports profiles and rankings entirely offline.
Never change the official source JSON. Acta participation means listed on sheet,
not necessarily minutes played. Unavailable individual figures remain null.
"""
import hashlib,json,re,sys,unicodedata
from pathlib import Path
from collections import Counter,defaultdict
from datetime import datetime,timezone

ROOT=Path(sys.argv[1] if len(sys.argv)>1 else 'esp')
STAMP=datetime.now(timezone.utc).isoformat()
def read(n):
    p=ROOT/(n+'.json');d=json.loads(p.read_text(encoding='utf-8'))
    assert d['source']=='RFEP',p
    return d
def write(n,d):
    p=ROOT/(n+'.json');tmp=p.with_suffix('.tmp')
    tmp.write_text(json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    tmp.replace(p)
def key(x):return str(x or '')
def norm(x):return ' '.join(''.join(c for c in unicodedata.normalize('NFD',str(x or '')) if unicodedata.category(c)!='Mn').upper().split())
def namekey(x):return tuple(sorted(re.findall(r'\w+',norm(x))))
def num(v):return type(v) is int and v>=0
def ratio(v):return isinstance(v,dict) and num(v.get('scored')) and num(v.get('attempts')) and v['scored']<=v['attempts']
def select(r,fields):return {k:r[k] for k in fields.split() if k in r}
def pkey(r):return key(r['leagueId']),key(r['teamId']),key(r['playerId'])
def mkey(r):return key(r['leagueId']),key(r['matchId'])
sources={n:read(n) for n in ('clubs','resultats','actes','incidencies','jugadors-parcial','plantilles','estadistiques','fitxes')}
# Content fingerprint: corrected incidents may retain the source timestamp.
# Include the derivation code, so a change of calculation also rebuilds.
digest=hashlib.sha256()
digest.update(Path(__file__).read_bytes())
for n,d in sorted(sources.items()):
    digest.update(n.encode());digest.update(json.dumps(d,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode())
source_digest=digest.hexdigest()
outputs=('fitxes-calculades','estadistiques-calculades','fitxes-calculades-estat')
try:
    if all(read(n).get('sourceDigest')==source_digest for n in outputs):
        print('HE: fitxes i estadistiques ja calculades amb les mateixes dades; 0 peticions RFEP')
        raise SystemExit(0)
except (OSError,ValueError,AssertionError):
    pass
rows=lambda n:sources[n]['rows']
fixtures={mkey(r):r for r in rows('resultats')}
acts={mkey(r):r for r in rows('actes')}
assert len(fixtures)==len(rows('resultats')) and len(acts)==len(rows('actes')) and set(acts)<=set(fixtures)
acts={k:a for k,a in acts.items() if a.get('officialValidated') is True and a.get('official',{}).get('validated') is True}
assert all(num(f.get('homeScore')) and num(f.get('awayScore')) for f in fixtures.values())
clubs={(key(c['leagueId']),norm(c['team'])):c for c in rows('clubs')}
assert len(clubs)==len(rows('clubs'))
competition={lid:f['competition'] for (lid,mid),f in fixtures.items()}
team_by_id={(lid,key(c['teamId'])):c for (lid,n),c in clubs.items() if key(c.get('teamId')).isdigit()}
def team_identity(lid,name):
    c=clubs[lid,norm(name)];tid=key(c.get('teamId'))
    return tid if tid.isdigit() else 'name:'+norm(c['team'])
official_rank={pkey(r):r for r in rows('estadistiques')}
official_profile={pkey(r):r for r in rows('fitxes') if r.get('profileValidated') is True}
assert len(official_rank)==len(rows('estadistiques'))
profiles={}
warnings=Counter()
observations=Counter()
count_fields=('goals','assists','yellowCards','blueCards','redCards','foulsCommitted','foulsReceived')
official_fields=('goals','assists','yellowCards','blueCards','redCards')
def ensure(lid,team_name,pid,name):
    tid=team_identity(lid,team_name);pid=key(pid)
    assert pid.isdigit() and namekey(name)
    k=(lid,tid,pid);c=clubs[lid,norm(team_name)]
    if k not in profiles:
        profiles[k]={'leagueId':lid,'competition':competition[lid],'teamId':tid if tid.isdigit() else None,'teamKey':tid,'playerId':pid,'name':name,'teamName':c['team'],'teamLogo':c.get('teamLogo') or None,'rosterCaptured':False,'originalProfileValidated':False,'matches':{},'positions':Counter(),'shirtNumbers':Counter(),'categories':Counter(),'rosterSports':{}}
    elif namekey(profiles[k]['name'])!=namekey(name):
        # The stable ID is retained, but do not merge discrepant identities.
        warnings['identityNameConflict']+=1
        return None
    return profiles[k]
for r in rows('jugadors-parcial'):
    lid,tid,pid=pkey(r);assert (lid,tid) in team_by_id
    p=ensure(lid,r['teamName'],pid,r['name'])
    assert p is not None
for r in rows('plantilles'):
    lid=key(r['leagueId']);tid=key(r['teamId'])
    assert (lid,tid) in team_by_id
    for v in r['players']:
        p=ensure(lid,r['team'],v['id'],v['name'])
        assert p is not None
        p['rosterCaptured']=True
        p['rosterSports']=v.get('sports',{})
# Every official score must reconcile with the recorded player goals.
for (lid,mid),a in acts.items():
    f=fixtures[lid,mid]
    o=a['official'];summary=a['summary']['rows']
    assert o.get('validated') and {r['side'] for r in summary}=={'home','away'}
    if not all(norm(o['teams'][s]['name'])==norm(f[s]) and o['teams'][s]['score']==f[s+'Score'] and o.get('scoreCheck',{}).get(s,{}).get('matches') is True for s in ('home','away')):
        warnings['actaNeedsReview']+=1
        continue
    assert len({(r['side'],key(r.get('playerId'))) for r in summary})==len(summary)
    for r in summary:
        side=r['side'];opposite='away' if side=='home' else 'home'
        assert norm(r['teamName'])==norm(f[side])
        pid=key(r.get('playerId'));assert pid.isdigit()
        p=ensure(lid,f[side],pid,r['name'])
        if p is None:continue
        matched=[v for v in o['rows'] if v.get('side')==side and key(v.get('playerId'))==pid and namekey(v['name'])==namekey(r['name'])]
        if not matched:
            # Only unique name + shirt + team + side may recover an omitted ID.
            matched=[v for v in o['rows'] if v.get('side')==side and not v.get('playerId') and v.get('shirtNumber')==r.get('shirtNumber') and namekey(v['name'])==namekey(r['name'])]
        if len(matched)!=1:
            warnings['officialRowUnmatched']+=1
        official=matched[0] if len(matched)==1 else {}
        st=r.get('stats',{});ost=official.get('stats',{})
        data={};conflicts=[]
        for field in count_fields:
            v,w=st.get(field),ost.get(field)
            if field in official_fields and num(w) and num(v) and w!=v:
                conflicts.append(field);data[field]=None;warnings['statConflict:'+field]+=1
            elif num(w) and field in official_fields:data[field]=w
            elif num(v):data[field]=v
            elif field in official_fields and official:
                # The verified acta has these columns; empty records mean no
                # recorded event, not an independently measured zero.
                data[field]=0
            else:data[field]=None
        # Foul fields absent in the summary are not imputed as zero.
        pos=r.get('position')
        if pos in ('field','goalkeeper'):p['positions'][pos]+=1
        if num(r.get('shirtNumber')):p['shirtNumbers'][r['shirtNumber']]+=1
        if r.get('playerCategory'):p['categories'][r['playerCategory']]+=1
        p['matches'][mid]={'matchId':mid,'iso':f.get('iso'),'time':f.get('time'),'round':f.get('round'),'side':side,'opponent':f[opposite],'teamScore':f[side+'Score'],'opponentScore':f[opposite+'Score'],'shirtNumber':r.get('shirtNumber'),'position':pos,'startingFive':official.get('startingFive') if official else None,'captain':official.get('captain') if official else None,'stats':data,'statConflicts':conflicts,'source':'RFEP-acta','listedOnActa':True}
        observations[lid]+=1

def sum_field(matches,field):
    vals=[m['stats'].get(field) for m in matches]
    known=[v for v in vals if num(v)]
    return sum(known) if known else None,len(known)
def select_number(d,f):
    v=d.get(f)
    return v if num(v) else None

output=[];rankings=[];coverage=defaultdict(Counter)
for k,p in sorted(profiles.items()):
    lid,tid,pid=k
    m=sorted(p['matches'].values(),key=lambda m:(m.get('iso') or '',m.get('time') or '',m['matchId']))
    rank=official_rank.get(k,{})
    profile=official_profile.get(k,{})
    for src in (rank,profile):
        if src:
            n=src.get('name') or src.get('identity',{}).get('name')
            if namekey(n)!=namekey(p['name']):raise ValueError('Official identity mismatch: '+':'.join(k))
    p['originalProfileValidated']=bool(profile)
    if profile:
        p['name']=profile.get('identity',{}).get('name') or p['name']
        if not p['teamLogo']:p['teamLogo']=profile.get('identity',{}).get('teamLogo')
    counts={};fields_known={}
    for f in count_fields:
        counts[f],fields_known[f]=sum_field(m,f)
    # Keep both the official ranking and the independent acta observations.
    # A listed player is not necessarily a player who entered the rink.
    sports={'actaAppearances':len(m),'played':None,'goals':None,'assists':None,'goalsPerGame':None,'goalsPerActa':None,'goalsAgainst':None,'goalsAgainstPerGame':None}
    provenance={}
    if m and fields_known['goals']==len(m):
        sports['goalsPerActa']=round(counts['goals']/len(m),3)
    for f in count_fields:
        value=select_number(rank,f)
        if value is not None:sports[f]=value;provenance[f]='RFEP-estadistiques'
        elif m and fields_known[f]==len(m):
            sports[f]=counts[f];provenance[f]='RFEP-actes-calculat'
        else:sports[f]=None
    # Official games played and goals must use the same statistical snapshot
    # when computing goals per game; never divide a roster value by acta rows.
    for source,d in [('RFEP-estadistiques',rank),('RFEP-fitxa',profile.get('sports',{})),('RFEP-plantilla',p['rosterSports'])]:
        if num(d.get('played')):
            sports['played']=d['played'];provenance['played']=source;break
    if num(rank.get('played')) and rank['played']>0 and num(rank.get('goals')):
        sports['goalsPerGame']=round(rank['goals']/rank['played'],3)
        provenance['goalsPerGame']='RFEP-estadistiques-calculat'
    for f in ('directFreeHits','penalties'):
        sports[f]=rank.get(f) if ratio(rank.get(f)) else None
        if sports[f] is not None:provenance[f]='RFEP-estadistiques'
    for f in ('directFreeHitPct','penaltyPct'):
        v=rank.get(f)
        sports[f]=v if type(v) in (int,float) and 0<=v<=100 else None
        if sports[f] is not None:provenance[f]='RFEP-estadistiques'
    pos=next(iter(p['positions'])) if len(p['positions'])==1 else None
    if len(p['positions'])>1:warnings['positionConflict']+=1
    # Source does not include substitutions/minutes per goalkeeper. Do not
    # assign the team's goals conceded to either goalkeeper.
    if pos=='goalkeeper':
        sports['goalsAgainst']=None;sports['goalsAgainstPerGame']=None
    shirts=sorted(p['shirtNumbers'])
    jersey=shirts[0] if len(shirts)==1 else None
    entry={k:v for k,v in p.items() if k not in ('matches','positions','shirtNumbers','categories','rosterSports')}
    entry.update({'profileType':'reconstructed','profileValidated':bool(profile),'position':pos,'shirtNumber':jersey,'shirtNumbers':shirts,'categories':sorted(p['categories']),'sports':sports,'fieldSources':provenance,'matches':m,'actaTotals':counts,'actaFieldsKnown':fields_known,'officialStatistics':select(rank,'rank played goals goalsPerGame assists directFreeHits directFreeHitPct penalties penaltyPct blueCards redCards'),'officialProfileSports':profile.get('sports',{}),'coverage':{'actaAppearances':len(m),'rosterCaptured':p['rosterCaptured'],'officialRankingAvailable':bool(rank),'originalProfileValidated':bool(profile),'teamIdConfirmed':tid.isdigit()}})
    output.append(entry)
    rankings.append({**select(entry,'leagueId competition teamId teamKey playerId name teamName teamLogo position shirtNumber profileValidated'),'sports':sports,'fieldSources':provenance,'actaTotals':counts,'actaFieldsKnown':fields_known,'officialRankingAvailable':bool(rank),'officialRank':rank.get('rank')})
    cv=coverage[lid];cv['players']+=1;cv['rosterPlayers']+=int(p['rosterCaptured']);cv['playersWithActas']+=int(bool(m));cv['originalProfiles']+=int(bool(profile));cv['officialRankingRows']+=int(bool(rank));cv['actaAppearances']+=len(m);cv['goalkeepers']+=int(pos=='goalkeeper')
# Rank within each competition only. A missing value is never a zero.
groups=defaultdict(list)
for r in rankings:groups[r['leagueId']].append(r)
for lid,group in groups.items():
    for field in ('goals','assists','yellowCards','blueCards','redCards','goalsPerGame','goalsPerActa'):
        valid=[r for r in group if type(r['sports'].get(field)) in (int,float) and r['position']=='field' and r['sports']['actaAppearances']>0]
        valid.sort(key=lambda r:(-r['sports'][field],namekey(r['name']),r['playerId']))
        prev=None;rank=0
        for i,r in enumerate(valid,1):
            v=r['sports'][field]
            if v!=prev:rank=i;prev=v
            r.setdefault('computedRanks',{})[field]=rank
    # Never produce a least-conceded goalkeeper ranking from team scores.
assert len({(r['leagueId'],r['teamKey'],r['playerId']) for r in output})==len(output)
assert len(output)>=len(rows('jugadors-parcial'))
assert sum(c['actaAppearances'] for c in coverage.values())+warnings['identityNameConflict']>=sum(observations.values())
assert set(coverage)<=set(competition)
source_stamps={n:d.get('capturedAt') for n,d in sources.items()}
meta={'source':'RFEP','derivedBy':'ZonaOK','capturedAt':STAMP,'sourceCapturedAt':source_stamps,'sourceDigest':source_digest,'schema':'zonaok-he-reconstructed-v1','limitations':['Acta appearances mean listed on match sheet, not confirmed minutes played.','Official ranking values and acta observations are preserved separately.','No inferred individual goalkeeper goals conceded or birth dates.','Missing club IDs are represented by a league-scoped teamKey; no ID is invented.','Foul totals are partial when match values are missing.']}
report={**meta,'matches':len(acts),'resultsExpected':len(fixtures),'matchSheetRows':sum(len(a['summary']['rows']) for a in acts.values()),'linkedAppearances':sum(c['actaAppearances'] for c in coverage.values()),'players':len(output),'officialProfiles':sum(c['originalProfiles'] for c in coverage.values()),'officialRankingRows':sum(c['officialRankingRows'] for c in coverage.values()),'competitions':{k:dict(v) for k,v in coverage.items()},'warnings':dict(warnings),'networkRequests':0}
write('fitxes-calculades',{**meta,'rows':output})
write('estadistiques-calculades',{**meta,'rows':rankings})
write('fitxes-calculades-estat',report)
print(json.dumps(report,ensure_ascii=False))
