"""Parse the English WS play-by-play, preserving official event labels."""
import re
from collections import Counter
from lectors import incident_id, incident_norm

CLOCK = re.compile(r"^\d{1,2}:[0-5]\d$")
PERIOD = re.compile(r"^(?:PERIOD\s*|P)([1-4])$",re.I)
SCORE = re.compile(r"^(\d+)\s*[-–:]\s*(\d+)$")
LABELS = (
    ("PENALTY FOR ", "penaltyShot"),
    ("DIRECT FREE HIT ", "directFoul"),
    ("YELLOW CARD ", "card"),
    ("BLUE CARD ", "card"),
    ("RED CARD ", "card"),
    ("GOAL ", "goal"),
    ("PENALTY ", "teamFoul"),
    ("TIMEOUT", "timeout"),
)

def parse(text, fixture, observed_at):
    lines = [s.strip() for s in text.splitlines() if s.strip()]
    try:
        start = lines.index("PLAY BY PLAY")
    except ValueError:
        return []
    blocks, period, current = [], "", None
    for line in lines[start+1:]:
        p = PERIOD.fullmatch(line)
        if p:
            if current:
                blocks.append(current)
                current = None
            period = "P"+p[1]
        elif CLOCK.fullmatch(line) and period:
            if current:
                blocks.append(current)
            current = (period,line,[])
        elif current:
            current[2].append(line)
    if current:
        blocks.append(current)
    teams = {incident_norm(fixture[k]):fixture[k] for k in ("home","away")}
    out, counts = [], Counter()
    for period, clock, body in blocks:
        for i, line in enumerate(body):
            label = incident_norm(line)
            matched = next(((prefix, kind) for prefix,kind in LABELS if label.startswith(prefix)),None)
            if not matched:
                continue
            prefix,kind = matched
            team = label[len(prefix):].strip()
            if kind == "timeout" and not team and i+1<len(body):
                team=incident_norm(body[i+1])
            if team not in teams:
                continue
            score = next((SCORE.fullmatch(x) for x in body if SCORE.fullmatch(x)),None)
            player = next((x for x in body[i+1:] if re.match(r"^#\s*\d+",x)),"")
            item={"event":kind,"period":period,"matchClock":clock,"team":teams[team],
                  "player":player,"score":("-".join(score.groups()) if kind=="goal" and score else ""),
                  "description":line,"observedAt":observed_at}
            if kind=="card":
                item["cardType"]=prefix.split()[0].lower()
            if kind=="teamFoul":
                number=next((x for x in body[:i] if x.isdigit()),None)
                if number is not None:
                    item["teamFouls"]=int(number)
            if kind=="penaltyShot":
                if "NO GOAL" in body[i+1:]:
                    item["outcome"]="missed"
            key=tuple(item[k] for k in ("event","period","matchClock","team","player","score"))
            counts[key]+=1
            item["ordinal"]=counts[key]
            item["eventId"]=incident_id("2026/2027",fixture,item)
            out.append(item)
            break
    return out

def validate_goals(rows,fixture):
    goals=[r for r in rows if r["event"]=="goal"]
    count=Counter(r["team"] for r in goals)
    return (count[fixture["home"]]==fixture["homeScore"]
            and count[fixture["away"]]==fixture["awayScore"]
            and len({r["eventId"] for r in rows})==len(rows))
