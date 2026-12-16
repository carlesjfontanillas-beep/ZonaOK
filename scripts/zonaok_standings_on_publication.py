"""Select exact HC standings groups from a successful Pages publication."""
import argparse
from collections import defaultdict
import json
import os
from pathlib import Path
import re

from zonaok_live_finals import FINAL, group_behind_results, norm

def hc(row):
    return not any(str(row.get(k,'')).upper() in {'HE','WS','RFEP','WSE'}
                   for k in ('source','federation'))

def fixture(row):
    return tuple(norm(row.get(k)) for k in ('iso','time','competition','home','away'))

def score(row):
    pair = tuple(row.get(k) for k in ('homeScore','awayScore'))
    return pair if (all(type(x) is int and x >= 0 for x in pair)
        and FINAL.search(norm(row.get('status')))
        and not re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL', norm(row.get('status')))) else None

def match_id(row):
    return str(row.get('matchId') or '') if re.fullmatch(r'\d{4,10}',str(row.get('matchId') or '')) else ''

def published_groups(previous, current, standings):
    old_slots = defaultdict(set)
    old_ids = defaultdict(set)
    by_name = defaultdict(list)
    for row in previous['matches']:
        if hc(row) and (pair := score(row)) is not None:
            old_slots[fixture(row)].add(pair)
            if mid := match_id(row):
                old_ids[mid].add(pair)
    for key, group in standings['competitions'].items():
        lid = str(group.get('leagueId') or '')
        if re.fullmatch(r'\d{4,6}',lid) and key.startswith(lid+':'):
            teams = {norm(row.get('team')) for row in group.get('standings',[])}
            by_name[norm(group.get('name'))].append((key,lid,teams))
    out = set()
    for row in current['matches']:
        if not hc(row) or (pair := score(row)) is None:
            continue
        if pair in old_slots.get(fixture(row), set()) or pair in old_ids.get(match_id(row), set()):
            continue
        teams={norm(row.get(k)) for k in ('home','away')}
        if len(teams)!=2 or '' in teams:
            continue
        candidates = [(key,lid) for key,lid,roster in by_name[norm(row.get('competition'))]
                      if teams <= roster]
        if len(candidates)>1 and row.get('leagueId'):
            candidates=[(key,lid) for key,lid in candidates if lid==str(row['leagueId'])]
        if len(candidates)==1:
            out.add(candidates[0][0])
    return sorted(out)

def group_targets(keys, catalog):
    if not isinstance(keys,list) or not keys or not all(isinstance(k,str) and re.fullmatch(r'\d{4,6}:[a-z0-9_-]+',k) for k in keys):
        raise ValueError('Selecció de grups no vàlida')
    out=defaultdict(set)
    for k in keys:
        g=catalog['competitions'].get(k)
        lid=k.split(':',1)[0]
        if g and str(g.get('leagueId'))==lid and norm(g.get('name')):
            out[lid].add(norm(g['name']))
    return dict(out)

def filter_capture(path, keys, catalog, standings):
    group_targets(keys, standings)
    packet=json.loads(path.read_text())
    target=packet.get('packet',packet)
    groups=target.get('competitions',{})
    valid={}
    for key in keys:
        g=groups.get(key)
        old=standings['competitions'].get(key)
        if not g or not old or not g.get('rows'):
            continue
        def teams(rows):
            return {norm(row.get('team')):row for row in rows}
        before, after=teams(old.get('standings',[])), teams(g['rows'])
        if not before or set(before)!=set(after) or len(after)!=len(g['rows']):
            print(f'::warning::La taula de {key} no té tots els equips verificats.')
            continue
        if any(int(after[t]['played'])<int(before[t]['played']) for t in before):
            continue
        relevant=('pos','played','points','gf','ga','difference','stats')
        if all(all(str(after[t].get(k))==str(before[t].get(k)) for k in relevant) for t in before):
            continue
        # The table must acknowledge at least the known played games/goals.
        # Group name and membership were already checked when dispatching.
        fixtures=[{**r,'leagueId':g['leagueId']} for r in catalog['matches']
                  if hc(r) and norm(r.get('competition'))==norm(g.get('name'))]
        if group_behind_results({**g,'standings':g['rows']},fixtures):
            print(f'::warning::La taula de {key} encara no reflecteix els finals publicats.')
            continue
        valid[key]=g
    target['competitions']=valid
    path.write_text(json.dumps(packet,ensure_ascii=False)+'\n')
    print(f'Grups verificats: {len(valid)}/{len(keys)}')
    return len(valid)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('mode',choices=('select','filter'))
    p.add_argument('args',nargs='+')
    opts=p.parse_args()
    def read(path):
        return json.loads(Path(path).read_text())
    if opts.mode=='select':
        print(json.dumps(published_groups(*map(read,opts.args)),ensure_ascii=False,separators=(',',':')))
    else:
        path, raw, catalog, standings=opts.args
        keys=json.loads(raw)
        ready=bool(filter_capture(Path(path),keys,read(catalog),read(standings)))
        if output:=os.environ.get('GITHUB_OUTPUT'):
            with open(output,'a') as f:
                print('ready='+str(ready).lower(),file=f)
        if not ready:
            print('Cap classificació nova verificada; es conserva la taula vigent.')
