"""Plan HC score updates from a Mac file. Never contacts a federation or writes production."""
import argparse
import collections
import copy
import datetime as dt
import json
import re
import unicodedata
from pathlib import Path
from zoneinfo import ZoneInfo

# Reuse the production Live matcher and its single shared equivalence catalogue.
# Importing this module does not launch a browser or request FECAPA.
from importlib import import_module

live = import_module(f"{__package__ + '.' if __package__ else ''}zonaok_fecapa_unificat")
build_club_alias_table = live.build_club_alias_table
club_alias_index = live.club_alias_index
competition_compatible = live.competition_compatible
load_equivalence_catalog = live.load_equivalence_catalog
load_standings_aliases = live.load_standings_aliases
match_index = live.match_index
state_competition = live.state_competition

FIELDS = ("iso", "time", "competition", "home", "away")
# Labels observed in the Mac capture and independently checked against the three
# official FECAPA fixtures 163862, 163865 and 163866. Never infer a code or reuse
# it in another competition. Canonical matching below must still be unique.
VERIFIED_CODES = {
    "LCV MASTER 50": {
        "HCSENTMENAT": "HCS", "GEIEG": "GEG",
        "CLUB HOQUEI PREMIA A": "HPMA", "UNIO ESPORTIVA LA GARRIGA 50": "UELG",
        "UEH VETERANS 50": "UEH5", "CLUB HOQUEI LES FRANQUESES": "CHLF",
    }
}


def norm(value):
    if not isinstance(value, str) or len(value) > 200:
        return ""
    return " ".join(re.findall(r"[A-Z0-9]+", unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().upper()))


def key(row):
    v = [norm(row.get(f)) for f in FIELDS]
    # The official live scoreboard and the calendar use different labels.
    if v[2] == "MASTER 50 LLIGA CATALANA DE VETERANS":
        v[2] = "LCV MASTER 50"
    return tuple(v)


def is_hc(row):
    return not state_competition(row.get("competition") or "") and str(row.get("matchId") or "").split(":")[0].upper() not in ("HE", "WS") and all(
        str(row.get(f) or "HC").upper() in ("HC", "FECAPA", "FCP") for f in ("sport", "federation")
    )


def plan(payload, catalog, now):
    preview = payload.get("schema") == "zonaok-fcp-marker-preview-v1" and payload.get("source") == "https://www.hoqueipatins.fecapa.cat/"
    agenda_pdf = payload.get("schema") == "zonaok-mac-hc-agenda-pdf-v1" and payload.get("source") == "FECAPA:Agenda PDF"
    if not preview and not agenda_pdf and (payload.get("schema") != "zonaok-mac-hc-v1" or payload.get("source") != "FECAPA:Marcador FCP"):
        raise ValueError("Format o font incorrectes")
    if catalog.get("schema") != "zonaok-partits-total-v1" or not isinstance(catalog.get("matches"), list):
        raise ValueError("Catàleg incorrecte")
    captured = dt.datetime.fromisoformat(payload["capturedAt"].replace("Z", "+00:00"))
    if captured.tzinfo is None or not -300 <= (now - captured).total_seconds() <= 86400:
        raise ValueError("Captura fora de la finestra autoritzada")
    local = captured.astimezone(ZoneInfo("Europe/Madrid"))
    rows = payload.get("rows")
    if not isinstance(rows, list) or len(rows) > 3000:
        raise ValueError("Lot incorrecte")
    by_key, by_code, by_id = collections.defaultdict(list), collections.defaultdict(list), collections.defaultdict(list)
    by_kickoff = collections.defaultdict(list)
    live_alias_index = club_alias_index(build_club_alias_table(catalog, {}))
    standings_aliases = load_standings_aliases(Path(__file__).resolve().parents[1] / "zonaok-classificacions.json")
    for i, t in enumerate(catalog["matches"]):
        if not is_hc(t):
            continue
        by_key[key(t)].append(i)
        by_kickoff[(t.get("iso"), t.get("time"))].append(i)
        trusted = VERIFIED_CODES.get(norm(t.get("competition")), {})
        hcode = t.get("homeCode") or trusted.get(norm(t.get("home")))
        acode = t.get("awayCode") or trusted.get(norm(t.get("away")))
        if norm(hcode) and norm(acode):
            by_code[key({**t, "home": hcode, "away": acode})].append(i)
        mid = str(t.get("matchId") or "")
        if mid.isdecimal():
            by_id[mid].append(i)
    proposed, rejected = collections.defaultdict(list), collections.Counter()
    for r in rows:
        try:
            if preview and isinstance(r, dict):
                recent = [local.date() - dt.timedelta(days=i) for i in range(2)]
                iso = next((d.isoformat() for d in recent if (d.day, d.month) == (r.get("day"), r.get("month"))), "")
                r = {**r, "iso": iso, "home": r.get("homeCode"), "away": r.get("awayCode")}
            if not isinstance(r, dict) or not is_hc(r) or r.get("status") != "FINAL":
                raise ValueError
            h, a = r.get("homeScore"), r.get("awayScore")
            if any(type(x) is not int or not 0 <= x <= 100 for x in (h, a)):
                raise ValueError
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", r["iso"]) or not re.fullmatch(r"\d{2}:\d{2}", r["time"]):
                raise ValueError
            kickoff = dt.datetime.fromisoformat(r["iso"] + "T" + r["time"]).replace(tzinfo=local.tzinfo)
            if not all(key(r)) or kickoff > local or not 0 <= (local.date() - kickoff.date()).days <= 1:
                raise ValueError
        except (ValueError, KeyError, TypeError):
            rejected["invalid_or_outside_window"] += 1
            continue
        mid = str(r.get("matchId") or "")
        ids = by_id[mid] if mid.isdecimal() else []
        exact = list(set(by_key[key(r)] + (by_code[key(r)] if preview else [])))
        # ID optional: exact date, time, competition and both teams, with no guessing.
        if agenda_pdf:
            # PDF contains names and slot, not official IDs. Accept exact unique fixtures only.
            if mid or len(exact) != 1 or any(str(catalog["matches"][exact[0]].get(f) or "").upper() in ("HE", "WS", "RFEP", "WSE") for f in ("source", "federation", "sport")):
                rejected["unmatched_or_ambiguous"] += 1
                continue
            i = exact[0]
        elif len(ids) == 1 and (not exact or ids[0] in exact):
            i = ids[0]
            target = catalog["matches"][i]
            if tuple(target.get(f) for f in ("iso", "time")) != (r["iso"], r["time"]):
                rejected["id_conflict"] += 1
                continue
        elif len(exact) == 1 and not ids and (not mid or not catalog["matches"][exact[0]].get("matchId")):
            i = exact[0]
        elif not exact and not ids:
            # Don't permit Live's different-time or different-category fallbacks.
            # Score-only import: same date, time and compatible competition.
            eligible = [n for n in by_kickoff[(r["iso"], r["time"])]
                        if competition_compatible(key(catalog["matches"][n])[2], key(r)[2])]
            at = match_index([catalog["matches"][n] for n in eligible], r, "directe",
                             alias_index=live_alias_index, standing_aliases=standings_aliases)
            if at is None:
                rejected["unmatched_or_ambiguous"] += 1
                continue
            i = eligible[at]
        else:
            rejected["unmatched_or_ambiguous"] += 1
            continue
        proposed[i].append((h, a))
    changes = []
    for i, scores in sorted(proposed.items()):
        t = catalog["matches"][i]
        if len(set(scores)) != 1:
            rejected["conflicting_results"] += 1
            continue
        if (agenda_pdf and t.get("actaState") == "available") or t.get("homeScore") is not None or t.get("awayScore") is not None or norm(t.get("status")) not in ("", "PREVIA", "PROGRAMAT", "PENDENT"):
            rejected["already_scored_or_not_scheduled"] += 1
            continue
        h, a = scores[0]
        changes.append({"index": i, **{f: t.get(f) for f in FIELDS}, "matchId": t.get("matchId"), "homeScore": h, "awayScore": a})
    return {"received": len(rows), "changes": changes, "rejected": dict(rejected), "published": False, **({"agendaPDF": True} if agenda_pdf else {})}


def stage(report, catalog, mirror, stamp):
    """Build two candidate documents; do not write to the checkout or publish."""
    if mirror.get("schema") != "zonaok-all-v1" or mirror.get("kind") != "resultats-7dies" or not isinstance(mirror.get("rows"), list):
        raise ValueError("Fitxer de resultats públics incorrecte")
    main, recent = copy.deepcopy(catalog), copy.deepcopy(mirror)
    seen = {key(r) for r in recent["rows"]}
    ids = {str(r["matchId"]) for r in recent["rows"] if r.get("matchId")}
    staged = []
    for c in report["changes"]:
        t = main["matches"][c["index"]]
        mid = str(t.get("matchId") or "")
        if key(t) in seen or (mid and mid in ids):
            continue  # never overwrite or duplicate the mirror
        assert t.get("homeScore") is None and t.get("awayScore") is None
        t.update(homeScore=c["homeScore"], awayScore=c["awayScore"], status="FINAL",
                 scoreSource="FECAPA:Agenda PDF (Drecera Mac)" if report.get("agendaPDF") is True else "FECAPA:Marcador FCP (Drecera Mac)", scoreUpdatedAt=stamp, finalDetectedAt=stamp)
        recent["rows"].append(copy.deepcopy(t))
        seen.add(key(t))
        if mid:
            ids.add(mid)
        staged.append(c["index"])
    if staged:
        main["updatedAt"] = stamp
        recent["publishedAt"] = stamp
        if report.get("agendaPDF") is True and isinstance(main.get("stats"), dict):
            main["stats"]["withScores"] = sum(type(r.get("homeScore")) is int and type(r.get("awayScore")) is int for r in main["matches"])
    return main, recent, staged


def self_test():
    now = dt.datetime(2026, 12, 16, 10, tzinfo=dt.timezone.utc)
    x = dict(iso="2026-12-16", time="09:00", competition="ALEVÍ OR 1", home="A Club", away="B Club")
    new = {**x, "status": "FINAL", "homeScore": 0, "awayScore": 0}
    p = dict(schema="zonaok-mac-hc-v1", source="FECAPA:Marcador FCP", capturedAt=now.isoformat(),
             rows=[new, {**new, "sport": "HE"}, {**new, "iso": "2026-12-12"}, {**new, "away": "Unknown"}, {**new, "status": "LIVE"}])
    c = dict(schema="zonaok-partits-total-v1", matches=[x])
    assert len(plan(p, c, now)["changes"]) == 1
    assert x.get("homeScore") is None
    mirror = dict(schema="zonaok-all-v1", kind="resultats-7dies", rows=[{**x, "iso": "2026-12-12", "homeScore": 4, "awayScore": 1}])
    report = plan(p, c, now)
    m2, r2, changed = stage(report, c, mirror, now.isoformat())
    assert changed == [0] and m2["matches"][0]["homeScore"] == 0
    assert r2["rows"][:-1] == mirror["rows"] and r2["rows"][-1] == m2["matches"][0]
    assert not stage(report, c, r2, now.isoformat())[2]
    assert not plan(p, m2, now)["changes"]
    original = dict(schema="zonaok-fcp-marker-preview-v1", source="https://www.hoqueipatins.fecapa.cat/",
                    capturedAt=now.isoformat(), rows=[{**new, "day": 16, "month": 12, "homeCode": "AC", "awayCode": "BC"}])
    assert not plan(original, c, now)["changes"]
    assert len(plan(original, {**c, "matches": [{**x, "homeCode": "AC", "awayCode": "BC"}]}, now)["changes"]) == 1
    pdf = {**p, "schema": "zonaok-mac-hc-agenda-pdf-v1", "source": "FECAPA:Agenda PDF", "rows": [new]}
    pdf_report = plan(pdf, {**c, "matches": [{**x, "matchId": "12345"}]}, now)
    assert len(pdf_report["changes"]) == 1 and pdf_report["agendaPDF"]
    assert not plan(pdf, {**c, "matches": [x, x]}, now)["changes"]
    assert not plan({**pdf, "rows": [{**new, "away": "Unknown"}]}, c, now)["changes"]
    assert not plan(pdf, {**c, "matches": [{**x, "source": "HE"}]}, now)["changes"]
    assert not plan(p, {**c, "matches": [x, x]}, now)["changes"]
    assert not plan(p, {**c, "matches": [{**x, "homeScore": 2, "awayScore": 1}]}, now)["changes"]
    assert not plan({**p, "rows": [new, {**new, "awayScore": 1}]}, c, now)["changes"]
    shared = load_equivalence_catalog()
    assert shared.get("teamAliases") and shared.get("manualAliases"), "Catàleg Live absent"
    # Real catalogue aliases, not a local hard-coded team map.
    cx = {**x, "home": "CP SANT CELONI B", "away": "FC BARCELONA"}
    rx = {**new, "home": "CPSCB", "away": "FCB"}
    assert len(plan({**p, "rows": [rx]}, {**c, "matches": [cx]}, now)["changes"]) == 1
    assert not plan({**p, "rows": [rx]}, {**c, "matches": [cx, cx]}, now)["changes"]
    assert not plan({**p, "rows": [{**rx, "time": "09:05"}]}, {**c, "matches": [cx]}, now)["changes"]
    assert not plan({**p, "rows": [{**rx, "competition": "OK LIGA"}]}, {**c, "matches": [{**cx, "competition": "OK LIGA"}]}, now)["changes"]
    official_x = {**x, "competition": "NACIONAL CATALANA MASCULINA", "leagueId": "4774",
                  "home": "CAPELLADES", "away": "CE ARENYS DE MUNT SOLARTRADEX"}
    official_r = {**new, "competition": official_x["competition"], "home": "NAC", "away": "ADM"}
    assert len(plan({**p, "rows": [official_r]}, {**c, "matches": [official_x]}, now)["changes"]) == 1
    assert not plan({**p, "rows": [{**official_r, "home": "ADM", "away": "NAC"}]}, {**c, "matches": [official_x]}, now)["changes"]
    print(f"Motor Live compartit: {len(shared['teamAliases'])} equivalències oficials de grup i {len(shared['manualAliases'])} entrades revisades; controls de duplicats, horari i RFEP correctes.")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--self-test", action="store_true")
    cli.add_argument("--input", type=Path)
    cli.add_argument("--catalog", type=Path, default=Path("zonaok-tots-partits.json"))
    cli.add_argument("--mirror", type=Path, default=Path("zonaok-tots-resultats-7dies.json"))
    cli.add_argument("--stage-dir", type=Path)
    args = cli.parse_args()
    if args.self_test:
        self_test()
    else:
        if not args.input or args.input.stat().st_size > 2_000_000:
            cli.error("Cal un fitxer de captura (màxim 2 MB)")
        now = dt.datetime.now(dt.timezone.utc)
        catalog = json.loads(args.catalog.read_text())
        report = plan(json.loads(args.input.read_text()), catalog, now)
        if args.stage_dir:
            main, mirror, changed = stage(report, catalog, json.loads(args.mirror.read_text()), now.isoformat())
            report["staged"] = len(changed)
            if changed:
                root = args.stage_dir.resolve()
                files = ("zonaok-tots-partits.json", "zonaok-tots-resultats-7dies.json")
                if any((root / n).resolve() in (args.catalog.resolve(), args.mirror.resolve()) for n in files):
                    cli.error("La carpeta de prova no pot ser la de les dades d’entrada")
                root.mkdir(parents=True, exist_ok=True)
                for name, value in zip(files, (main, mirror)):
                    with (root / name).open("x", encoding="utf-8") as fh:
                        fh.write(json.dumps(value, ensure_ascii=False, indent=2) + "\n")
        print(json.dumps(report, ensure_ascii=False, indent=2))
