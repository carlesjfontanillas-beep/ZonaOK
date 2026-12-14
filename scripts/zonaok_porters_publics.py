#!/usr/bin/env python3
"""Publicar només l'atribució manual de ZonaOK, sense modificar dades federatives."""
import gzip
import json
import os
import re
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from zonaok_amistosos_publics import OWNER_ID, REPO, norm

MANIFEST = Path("zonaok-porters-publics.json")
SCHEMA = "zonaok-porters-publics-v1"
TITLE = "ZonaOK porters: publicar"
SIDES = ("home", "away")
KEY = re.compile(r"(HC|HE|WS)\|(\d{1,12})\|(\d{1,12})")
PLAYER = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,80}")

def plain(value, scope):
    if not isinstance(value, (str, int)) or isinstance(value, bool):
        return ""
    return str(value).removeprefix(scope + ":")

def load(path):
    if path.suffix == ".gz":
        with gzip.open(path, "rt", encoding="utf-8") as fd:
            return json.load(fd)
    return json.loads(path.read_text(encoding="utf-8"))

def row_ids(row, scope):
    return (plain(row.get("leagueId"), scope),
            plain(row.get("officialMatchId") or row.get("matchId"), scope))

def hc_ids(row):
    url = urlparse(row.get("actaUrl") or "")
    q = parse_qs(url.query)
    if url.scheme == "https" and url.netloc in ("www.hoqueipatins.fecapa.cat", "hoqueipatins.fecapa.cat"):
        league, match = q.get("liga", []), q.get("partido", [])
        if len(league) == len(match) == 1:
            return (league[0], match[0])
    return row_ids(row, "HC")

def numbers(value):
    return isinstance(value, list) and len(value) == 2 and all(type(x) is int and 0 <= x <= 99 for x in value)

def evidence(scope, league, match, root=Path(".")):
    identity = (league, match)
    if scope == "HC":
        archive = load(root / "zonaok-tots-partits.json")
        matches = [r for r in archive.get("matches", []) if hc_ids(r) == identity]
        scores = {(r.get("homeScore"), r.get("awayScore")) for r in matches
                  if norm(r.get("status", "")) in ("final", "finalitzat", "acabat")
                  and numbers([r.get("homeScore"), r.get("awayScore")])}
        if len(scores) != 1:
            raise ValueError("No s’ha pogut validar el marcador final FECAPA")
        score = list(scores.pop())
        archive = load(root / "imports/jugadors-master.json.gz")
        if archive.get("source") != "FECAPA":
            raise ValueError("Font d’acta incorrecta")
        people = archive.get("players", {})
        players = []
        for p in archive.get("matchAppearances", {}).values():
            if row_ids(p, "HC") != identity or p.get("position") != "goalkeeper":
                continue
            person = people.get(str(p.get("playerId")), {})
            if person.get("name") and (not p.get("actaName") or norm(p["actaName"]) == norm(person["name"])):
                players.append(p)
    else:
        folder, source = ("esp", "RFEP") if scope == "HE" else ("ws", "WSE")
        archive = load(root / folder / "actes.json")
        if archive.get("source") != source:
            raise ValueError("Font d’acta incorrecta")
        matches = [r for r in archive.get("rows", []) if row_ids(r, scope) == identity]
        if len(matches) != 1:
            raise ValueError("No hi ha una única acta verificable")
        match_row = matches[0]
        if scope == "HE" and match_row.get("officialValidated") is not True:
            raise ValueError("Acta RFEP encara no verificada")
        report = match_row.get("official" if scope == "HE" else "report") or {}
        checks = [report.get("scoreCheck", {}).get(s, {}) for s in SIDES]
        score = [c.get("teamScore") for c in checks]
        if report.get("validated") is not True or not numbers(score) or any(c.get("matches") is not True for c in checks):
            raise ValueError("No s’ha pogut validar el marcador de l’acta")
        results = load(root / folder / "resultats.json")
        if results.get("source") != source:
            raise ValueError("Font de resultats incorrecta")
        for r in results.get("rows", []):
            if row_ids(r, scope) != identity:
                continue
            pair = [r.get("homeScore"), r.get("awayScore")]
            if numbers(pair) and pair != score:
                raise ValueError("El resultat i l’acta no coincideixen")
        players = [p for p in report.get("rows", []) if p.get("position") == "goalkeeper"]
    allowed = {side: set() for side in SIDES}
    for p in players:
        pid, side = plain(p.get("playerId"), scope), p.get("side")
        if side in allowed and PLAYER.fullmatch(pid):
            allowed[side].add(pid)
    collision = allowed["home"] & allowed["away"]
    return score, {side: ids - collision for side, ids in allowed.items()}

def apply(event, public, lookup=evidence):
    issue = event.get("issue", {})
    number = issue.get("number")
    if (event.get("action") != "opened" or event.get("repository", {}).get("full_name") != REPO
        or event.get("repository", {}).get("owner", {}).get("id") != OWNER_ID
        or event.get("sender", {}).get("id") != OWNER_ID or issue.get("user", {}).get("id") != OWNER_ID
        or issue.get("title") != TITLE or type(number) is not int or number < 1):
        raise ValueError("Sol·licitud no autoritzada")
    if public.get("schema") != SCHEMA or not isinstance(public.get("matches"), dict):
        raise ValueError("Registre públic invàlid")
    raw = issue.get("body")
    if not isinstance(raw, str) or len(raw) > 16000:
        raise ValueError("Sol·licitud massa llarga o buida")
    cmd = json.loads(raw)
    if not isinstance(cmd, dict) or set(cmd) != {"match", "scores", "revision", "sides"}:
        raise ValueError("Sol·licitud invàlida")
    match_key = cmd.get("match")
    hit = KEY.fullmatch(match_key) if isinstance(match_key, str) else None
    if not hit or not numbers(cmd.get("scores")):
        raise ValueError("Identificador o marcador invàlid")
    previous = public["matches"].get(match_key, {})
    last = previous.get("revision", 0)
    if number <= last:
        return public
    if type(cmd["revision"]) is not int or cmd["revision"] != last:
        raise ValueError("Les anotacions públiques han canviat. Reobre l’acta abans de publicar.")
    scores, allowed = lookup(*hit.groups())
    if cmd["scores"] != scores:
        raise ValueError("El marcador ha canviat")
    notes = cmd["sides"]
    if not isinstance(notes, dict) or not notes or set(notes) - set(SIDES):
        raise ValueError("No hi ha cap equip vàlid per publicar")
    result = {"scores": scores, "revision": number, "home": None, "away": None}
    for index, side in enumerate(SIDES):
        if side not in notes:
            if previous.get("scores") == scores:
                result[side] = previous.get(side)
            continue
        value = notes[side]
        if len(allowed[side]) < 2:
            raise ValueError("L’acta no té dos porters verificats en aquest equip")
        if value is None:
            continue
        if not isinstance(value, dict) or set(value) != {"played", "goals"}:
            raise ValueError("Atribució invàlida")
        ids, goals = value["played"], value["goals"]
        if (not isinstance(ids, list) or len(ids) > len(allowed[side])
            or not isinstance(goals, list) or len(goals) != scores[1-index]
            or any(not isinstance(i, str) or i not in allowed[side] for i in ids)
            or any(not isinstance(g, str) or (g not in ("", "@empty") and g not in allowed[side]) for g in goals)):
            raise ValueError("L’atribució no quadra amb l’acta o el marcador")
        played = list(dict.fromkeys([*ids, *(g for g in goals if g in allowed[side])]))
        if played or any(goals):
            result[side] = {"goals": goals, "played": played}
    return {"schema": SCHEMA, "matches": {**public["matches"], match_key: result}}

if __name__ == "__main__":
    try:
        event = load(Path(os.environ["GITHUB_EVENT_PATH"]))
        old = load(MANIFEST)
        new = apply(event, old)
        if new != old:
            MANIFEST.write_text(json.dumps(new, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    except (ValueError, KeyError, TypeError, OSError) as exc:
        raise SystemExit("No s’ha publicat l’atribució: " + str(exc))
