#!/usr/bin/env python3
"""Reconcile previously captured RFEP artifacts. No network or FECAPA reads."""
import argparse, copy, json, re, unicodedata
from collections import defaultdict, Counter
from pathlib import Path
from urllib.parse import urlparse
from datetime import datetime, timezone

def norm(v):
    return re.sub(r'[^A-Z0-9]+',' ',''.join(c for c in unicodedata.normalize('NFD',str(v or '')) if not unicodedata.combining(c)).upper()).strip()

def logo(v):
    if not v:return ''
    if v.startswith('/'):v='https://sidgad.cloud'+v
    u=urlparse(v)
    return v if u.scheme=='https' and u.hostname=='sidgad.cloud' and re.fullmatch(r'/(?:rfep|fep)/images/logos_clubes/[a-z0-9][a-z0-9_-]*\.(?:png|gif)',u.path,re.I) else ''

def reconcile(docs):
    clubs=copy.deepcopy(docs['clubs']['rows'])
    agenda=copy.deepcopy(docs['agenda']['rows'])
    direct=copy.deepcopy(docs['directe']['rows'])
    roster=copy.deepcopy(docs['plantilles']['rows'])
    act=docs['actes']['rows']
    league=str(docs['agenda']['leagueId'])
    stamp=datetime.now(timezone.utc).isoformat()
    names={}; aliases=defaultdict(set)
    for c in clubs:
        if str(c['leagueId'])!=league:raise ValueError('Catàleg de lliga incorrecte')
        key=norm(c['team'])
        if key in names:raise ValueError('Nom complet duplicat')
        names[key]=c
        for v in (c['team'],c.get('shortTeam')):
            if norm(v):aliases[norm(v)].add(key)
        if logo(c.get('teamLogo')):c['teamLogo']=logo(c['teamLogo'])
    bytime=defaultdict(list)
    for r in agenda:
        if str(r.get('leagueId'))!=league:raise ValueError('Calendari fora de lliga')
        bytime[(r['iso'],r['time'])].append(r)
    paired=[]; score_conflicts=0
    for d in direct:
        candidates=[r for r in bytime.get((d['iso'],d['time']),[]) if norm(r['home']) in aliases[norm(d['home'])] and norm(r['away']) in aliases[norm(d['away'])]]
        # Do not silently overwrite official conflicting IDs or scores.
        candidates=[r for r in candidates if not(d.get('matchId') and r.get('matchId') and str(d['matchId'])!=str(r['matchId'])) and not(d.get('leagueId') and str(d['leagueId'])!=league)]
        if len(candidates)!=1:continue
        r=candidates[0]
        if all(x.get(k) is not None for x in (d,r) for k in ('homeScore','awayScore')) and (d['homeScore'],d['awayScore'])!=(r['homeScore'],r['awayScore']):
            score_conflicts+=1;continue
        paired.append((d,r))
    # Require consistent evidence from multiple matched fixtures, including all
    # teams, before treating a global sidebar competition as the calendar league.
    comp_counts=Counter(d.get('competition') for d,r in paired if d.get('competition'))
    verified_comp=''
    if len(comp_counts)==1 and len(paired)>=7 and {norm(r[s]) for d,r in paired for s in ('home','away')}==set(names):
        verified_comp=next(iter(comp_counts))
    verified_pairs=[(d,r) for d,r in paired if verified_comp and d.get('competition')==verified_comp]
    candidates_logos=defaultdict(set)
    for d,r in verified_pairs:
        for side in ('home','away'):
            v=logo(d.get(side+'Logo'))
            if v:candidates_logos[norm(r[side])].add(v)
    for r in agenda:
        for side in ('home','away'):
            v=logo(r.get(side+'Logo'))
            if v and norm(r[side]) in names:candidates_logos[norm(r[side])].add(v)
    new_logos=0
    for k,c in names.items():
        vals=candidates_logos[k]
        if not c.get('teamLogo') and len(vals)==1:
            c['teamLogo']=next(iter(vals));c['logoSource']='RFEP-partit-verificat';new_logos+=1
    fixed_ids=0
    for d,r in verified_pairs:
        d['sourceShortHome']=d['home'];d['sourceShortAway']=d['away']
        d['home']=r['home'];d['away']=r['away'];d['leagueId']=league
        d['identitySource']='RFEP-calendari-data-hora-equips'
        if r.get('matchId') and not d.get('matchId'):
            d['matchId']=r['matchId'];fixed_ids+=1
    agenda_logos=0
    for r in agenda:
        if verified_comp and all(norm(r[s]) in names for s in ('home','away')) and not r.get('competition'):
            r['competition']=verified_comp
            r['competitionSource']='RFEP-calendari-directe-coincidents'
        for side in ('home','away'):
            c=names.get(norm(r[side]))
            if not c:continue
            if c.get('teamId'):r[side+'TeamId']=c['teamId']
            if not r.get(side+'Logo') and c.get('teamLogo'):
                r[side+'Logo']=c['teamLogo'];agenda_logos+=1
    for d,r in verified_pairs:
        for side in ('home','away'):
            for suffix in ('TeamId','Logo'):
                k=side+suffix
                if r.get(k) and not d.get(k):d[k]=r[k]
    # Build observed player records from explicitly scoped official roster and
    # acta summaries; do not claim this is the missing individual-profile page.
    records={}
    for r in roster:
        if str(r['league'])!=league:raise ValueError('Plantilla fora de lliga')
        k=(str(r['id']),str(r['team']))
        if k in records:raise ValueError('Jugador duplicat dins la plantilla')
        records[k]={'playerId':k[0],'teamId':k[1],'leagueId':league,
                    'name':r['name'],'teamName':r.get('teamName'),
                    'sports':copy.deepcopy(r.get('sports',{})),'sportsSource':'RFEP-plantilles',
                    'profileValidated':False,'matches':[]}
    act_count=0; match_links=0
    for item in act:
        valid_matches=[r for r in agenda if r.get('matchId')==item.get('matchId')]
        if len(valid_matches)!=1:continue
        fixture=valid_matches[0]
        for row in item.get('summary',{}).get('rows',[]):
            act_count+=1
            if row.get('side') not in ('home','away'):continue
            side=row['side']
            if norm(row.get('teamName'))!=norm(fixture[side]):continue
            club=names.get(norm(fixture[side]))
            if not club or not club.get('teamId'):continue
            k=(str(row.get('playerId')),str(club['teamId']))
            if k not in records:continue
            records[k]['matches'].append({'matchId':item['matchId'],'leagueId':league,'source':'RFEP-acta-resum','stats':copy.deepcopy(row.get('stats',{})),'position':row.get('position'),'shirtNumber':row.get('shirtNumber')})
            match_links+=1
    players=list(records.values())
    def packet(rows,**kw):
        return {'source':'RFEP','reconciledAt':stamp,'leagueId':league,'rows':rows,**kw}
    result={
      'clubs':packet(clubs),
      'sigles':packet([{**c,'source':'RFEP-classificacions-vertical'} for c in clubs if c.get('shortTeam')]),
      'agenda':packet(agenda),
      'resultats':packet([r for r in agenda if r.get('homeScore') is not None and r.get('awayScore') is not None]),
      # Global direct feed: do not claim all rows belong to league 3568.
      'directe':{'source':'RFEP','reconciledAt':stamp,'rows':direct,'seasonText':docs['directe'].get('seasonText')},
      'jugadors-parcial':packet(players,profileValidated=False),
      'estadistiques-parcials':packet([{'playerId':r['playerId'],'teamId':r['teamId'],'sports':r['sports'],'matches':r['matches']} for r in players if r['sports'] or r['matches']],officialStatisticsViewValidated=False),
      'actes-parcials':packet(act,officialActaValidated=False,incidentsValidated=False)
    }
    summary={'source':'RFEP','reconciledAt':stamp,'networkRequests':0,'leagueId':league,
      'teams':len(clubs),'ambiguousAliases':{k:sorted(v) for k,v in aliases.items() if len(v)>1},
      'verifiedCompetition':verified_comp,'verifiedDirectMatches':len(verified_pairs),
      'directIdsRecovered':fixed_ids,'directScoreConflicts':score_conflicts,
      'agendaRows':len(agenda),'agendaRowsWithId':sum(bool(x.get('matchId')) for x in agenda),
      'newClubLogos':new_logos,'clubsWithLogo':sum(bool(c.get('teamLogo')) for c in clubs),
      'agendaLogoCellsRecovered':agenda_logos,'players':len(players),
      'playersWithRosterStats':sum(bool(x['sports']) for x in players),'playerMatchLinks':match_links,
      'actaSummaryRows':act_count,'unresolved':['22 calendar rows not captured','individual profile view','official acta and incidents','official statistics view: prior HTTP 403','missing club logos','missing calendar IDs'],
      'officialStatisticsViewValidated':False}
    return result,summary

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--input',required=True,type=Path)
    p.add_argument('--output',required=True,type=Path)
    a=p.parse_args()
    docs={}
    for n in ('clubs','agenda','directe','plantilles','actes'):
        paths=list(a.input.rglob('rfep-'+n+'.json'))
        if len(paths)!=1:raise ValueError('Expected exactly one artifact '+n)
        docs[n]=json.loads(paths[0].read_text(encoding='utf-8'))
        if docs[n].get('source')!='RFEP':raise ValueError('Source is not RFEP')
    result,summary=reconcile(docs)
    a.output.mkdir(parents=True,exist_ok=True)
    for n,data in {**result,'diagnostic-reconciliacio':summary}.items():
        (a.output/('rfep-'+n+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(summary,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
