"""Attach only uniquely identified final HC fixtures, never mark an acta complete."""
from collections import Counter, defaultdict
from zonaok_fecapa_unificat import clean, make_match_url, norm, score_tuple

def exact_fixture(row):
    return tuple(norm(row.get(k)) for k in ("competition","home","away"))+(
        clean(row.get("iso")),clean(row.get("time")))

def link_final_agenda_ids(rows,pending,results=None):
    """Use a fresh JSON final or an ID already verified by the daily Agenda."""
    linked=0
    key_counts=Counter(exact_fixture(r) for r in rows if clean(r.get("source")).upper() not in ("HE","WS"))
    official=defaultdict(list)
    assigned={(clean(r.get("leagueId")),clean(r.get("matchId"))) for r in rows
              if clean(r.get("source")).upper() not in ("HE","WS")}
    for r in results or ():
        if r.get("status")=="FINAL" and score_tuple(r):
            official[exact_fixture(r)].append(r)
    for r in pending:
        before=(clean(r.get("leagueId")),clean(r.get("matchId")))
        if all(before) or clean(r.get("source")).upper() in ("HE","WS") or not score_tuple(r):
            continue
        key=exact_fixture(r)
        if not all(key) or key_counts[key]!=1:continue
        origin=r
        if results is not None:
            candidates=official[key]
            if len(candidates)!=1 or any(r.get(k)!=candidates[0].get(k) for k in ("homeScore","awayScore")):continue
            origin=candidates[0]
        identity=tuple(clean(origin.get(k)) for k in ("agendaOfficialLeagueId","agendaOfficialMatchId"))
        if any(a and a!=b for a,b in zip(before,identity)) or identity in assigned:
            continue
        url=make_match_url(*identity)
        if not url:continue
        r.update(leagueId=identity[0],matchId=identity[1],actaUrl=url)
        assigned.add(identity)
        linked+=1
    return linked
