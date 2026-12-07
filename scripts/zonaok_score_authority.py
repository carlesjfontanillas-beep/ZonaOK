"""Strict score evidence from a closed FECAPA acta."""
import re
SOURCE = "FECAPA:acta_oficial"
def official_total(details):
    if details.get("source") != "FECAPA": return None
    totals = [p.get("score","") for p in details.get("periods",[]) if str(p.get("period","")).strip().lower()=="total"]
    if len(totals)!=1: return None
    m=re.fullmatch(r"\s*(\d+)\s*[-:]\s*(\d+)\s*",str(totals[0]))
    if not m: return None
    score=tuple(map(int,m.groups()))
    # When the official summary exposes goals, both readings must agree.
    for label, values in details.get("teamStats",{}).items():
        if str(label).strip().lower() in ("gols","goles"):
            try: goals=tuple(int(values[k]) for k in ("home","away"))
            except (ValueError,TypeError,KeyError): return None
            if goals!=score: return None
    return score
def protected(row):
    return row.get("scoreSource")==SOURCE and row.get("actaState")=="available" and all(type(row.get(k)) is int and row[k]>=0 for k in ("homeScore","awayScore"))
def needs_review(row, state):
    if protected(row): return False
    if row.get("actaState")!="available": return True
    score=(row.get("homeScore"),row.get("awayScore"))
    if score==(0,0): return True
    total=official_total(state.get("details",{})) if state.get("status")=="verified" else None
    return total is not None and total!=score
