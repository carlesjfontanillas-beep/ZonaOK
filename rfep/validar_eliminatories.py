"""RFEP Supercopa: validate the captured four-team knockout bracket, not a league table."""
from collections import Counter
import re
from datetime import datetime
import unicodedata

CUPS={'3592':'SUPERCOPA DE ESPAÑA MASCULINA','3593':'SUPERCOPA DE ESPAÑA FEMENINA'}
def norm(value):
    return ' '.join(''.join(c for c in unicodedata.normalize('NFD',str(value or '')) if unicodedata.category(c)!='Mn').upper().split())

def knockout(lid,name,rows):
    """Validate identities, bracket shape and chronology. Never infer shootout winners."""
    errors=[]
    if lid not in CUPS or norm(name)!=norm(CUPS[lid]):errors.append('unknown-knockout-format')
    if len(rows)!=3:errors.append('expected-three-fixtures')
    ids=set(); teams=set(); timed=[]
    for r in rows:
        h,a=norm(r.get('home')),norm(r.get('away'))
        mid=str(r.get('matchId') or '')
        if str(r.get('leagueId'))!=lid or not h or not a or h==a:errors.append('invalid-team-or-league')
        if not re.fullmatch(r'\d+',mid) or mid in ids:errors.append('invalid-or-duplicate-match-id')
        ids.add(mid);teams.update((h,a))
        if not all(type(r.get(k)) is int and r[k]>=0 for k in ('homeScore','awayScore')):errors.append('missing-or-invalid-score')
        try: timed.append((datetime.fromisoformat(r['iso']+'T'+r['time']),r,h,a))
        except (KeyError,ValueError,TypeError):errors.append('missing-or-invalid-schedule')
    if len(teams)!=4:errors.append('expected-four-teams')
    stages={}
    unresolved=[]
    if len(timed)==3:
        timed.sort(key=lambda t:t[0])
        t1,t2,tf=timed
        if not tf[0]>max(t1[0],t2[0]):errors.append('final-not-after-semifinals')
        if len({t1[2],t1[3],t2[2],t2[3]})!=4:errors.append('semifinals-not-disjoint')
        finalists={tf[2],tf[3]}
        for _,r,h,a in (t1,t2):
            present=finalists & {h,a}
            if len(present)!=1:errors.append('invalid-finalist-link')
            elif r.get('homeScore')!=r.get('awayScore') and all(type(r.get(k)) is int for k in ('homeScore','awayScore')):
                winner=h if r['homeScore']>r['awayScore'] else a
                if winner not in present:errors.append('semifinal-score-conflicts-with-finalist')
            stages[str(r.get('matchId'))]='semifinal'
        stages[str(tf[1].get('matchId'))]='final'
        for _,r,_,_ in timed:
            if r.get('homeScore')==r.get('awayScore'):
                unresolved.append(str(r.get('matchId')))
    return {'format':'knockout','standingsApplicable':False,'validated':not errors,'fixtures':len(rows),'teams':len(teams),'stages':stages if not errors else {},'deciderNotCaptured':unresolved,'errors':errors}
