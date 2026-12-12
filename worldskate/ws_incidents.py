"""Parse the English and Spanish WS play-by-play, preserving official event labels."""
import re
from collections import Counter
from lectors import incident_id, incident_norm

CLOCK = re.compile(r"^\d{1,2}:[0-5]\d$")
PERIOD = re.compile(r"^(?:PERIOD(?:O|E)?\s*|P)([1-4])$",re.I)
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
    ("TIEMPO MUERTO", "timeout"),
    ("TARJETA AMARILLA ", "card"),
    ("TARJETA AZUL ", "card"),
    ("TARJETA ROJA ", "card"),
    ("FALTA DIRECTA ", "directFoul"),
    ("PENALTI ", "penaltyShot"),
    ("GOL ", "goal"),
    ("FALTA ", "teamFoul"),
)

def parse(text, fixture, observed_at):
    lines = [s.strip() for s in text.splitlines() if s.strip()]
    try:
        start = next(i for i, line in enumerate(lines) if incident_norm(line) in ("PLAY BY PLAY", "INCIDENCIAS"))
    except StopIteration:
        return []
    blocks, period, current = [], "", None
    for line in lines[start+1:]:
        p = PERIOD.fullmatch(line)
        if p:
            if current:
                blocks.append(current)
                current = None
            period = "P"+p[1]
        elif re.fullmatch(r"P[1-4]\s*\d{1,2}:[0-5]\d", line, re.I):
            if current:
                blocks.append(current)
            period = line[:2].upper()
            current = (period,line[2:].strip(),[])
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
        # A shared clock can contain multiple separate official events.
        # Partition at recognized event labels so a player or score cannot
        # accidentally be attributed to the next incident.
        positions = [i for i, line in enumerate(body)
                     if any(incident_norm(line).startswith(prefix)
                            for prefix, _ in LABELS)]
        for index, i in enumerate(positions):
            line = body[i]
            end = positions[index+1] if index+1 < len(positions) else len(body)
            begin = positions[index-1]+1 if index else 0
            before = body[begin:i]
            after = body[i+1:end]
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
            score = next((SCORE.fullmatch(x) for x in reversed(before) if SCORE.fullmatch(x)),None)
            player = next((x for x in after if re.match(r"^#\s*\d+",x)),"")
            item={"event":kind,"period":period,"matchClock":clock,"team":teams[team],
                  "player":player,"score":("-".join(score.groups()) if kind=="goal" and score else ""),
                  "description":line,"observedAt":observed_at}
            if kind=="card":
                item["cardType"]={"TARJETA AMARILLA ":"yellow","TARJETA AZUL ":"blue","TARJETA ROJA ":"red"}.get(prefix,prefix.split()[0].lower())
            if kind=="teamFoul":
                number=next((x for x in reversed(before) if x.isdigit()),None)
                if number is not None:
                    item["teamFouls"]=int(number)
            if kind=="penaltyShot":
                if any(incident_norm(x) in ("NO GOAL", "NO GOL", "SIN GOL") for x in after):
                    item["outcome"]="missed"
            key=tuple(item[k] for k in ("event","period","matchClock","team","player","score"))
            counts[key]+=1
            item["ordinal"]=counts[key]
            item["eventId"]=incident_id("2026/2027",fixture,item)
            out.append(item)
    return out

def validate_goals(rows,fixture):
    goals=[r for r in rows if r["event"]=="goal"]
    count=Counter(r["team"] for r in goals)
    return (count[fixture["home"]]==fixture["homeScore"]
            and count[fixture["away"]]==fixture["awayScore"]
            and len({r["eventId"] for r in rows})==len(rows))
