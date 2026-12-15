"""Strict score evidence from a closed FECAPA acta."""
import re
SOURCE = "FECAPA:acta_oficial"

def report_score(packet, match):
    """Validate the official report already returned to the match's public page."""
    game = packet.get("game_data") if isinstance(packet,dict) else None
    if not isinstance(game,dict): return None
    if (str(game.get("game_id"))!=str(match) or str(game.get("season_id"))!="41"
            or str(game.get("game_completed")).lower()!="true"
            or str(game.get("period_name")).strip().upper()!="FINAL"):
        return None
    sides=[str(game.get(k,"")) for k in ("home_team_id","away_team_id")]
    goals=[str(game.get(k,"")) for k in ("home_team_score","away_team_score")]
    if (sides[0]==sides[1] or any(not re.fullmatch(r"[1-9]\d*",x) for x in sides)
            or any(not re.fullmatch(r"[0-9]{1,3}",x) or int(x)>199 for x in goals)):
        return None
    return tuple(map(int,goals))

def official_total(details):
    if details.get("source") != "FECAPA": return None
    score=details.get("officialReportScore")
    structured=isinstance(score,(list,tuple)) and len(score)==2 and all(type(x) is int and 0<=x<=199 for x in score)
    if structured:
        score=tuple(score)
    else:
        totals = [p.get("score","") for p in details.get("periods",[]) if str(p.get("period","")).strip().lower()=="total"]
        if len(totals)!=1: return None
        m=re.fullmatch(r"\s*(\d{1,3})\s*[-:]\s*(\d{1,3})\s*",str(totals[0]))
        if not m: return None
        score=tuple(map(int,m.groups()))
        if max(score)>199: return None
    corroborated=False
    for label, values in details.get("teamStats",{}).items():
        if str(label).strip().lower() in ("gols","goles"):
            try: goals=tuple(int(values[k]) for k in ("home","away"))
            except (ValueError,TypeError,KeyError): return None
            if goals!=score: return None
            corroborated=True
    # A bare 0–0 displayed in the printed sheet can be a placeholder.
    if score==(0,0) and not corroborated and not structured:
        return None
    return score

def protected(row):
    return row.get("scoreSource")==SOURCE and row.get("actaState")=="available" and all(type(row.get(k)) is int and row[k]>=0 for k in ("homeScore","awayScore"))

def needs_review(row, state):
    score=(row.get("homeScore"),row.get("awayScore"))
    details=state.get("details",{})
    total=official_total(details) if state.get("status")=="verified" else None
    if protected(row):
        return bool(details.get("officialReportScore") and total is not None and total!=score)
    if row.get("actaState")!="available" or score==(0,0): return True
    return total is not None and total!=score
