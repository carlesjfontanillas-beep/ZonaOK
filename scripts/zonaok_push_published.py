#!/usr/bin/env python3
"""Build push payloads from the match data already published by the importers."""

import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from zonaok_push_events import MADRID
from zonaok_push_live_incidents import internal_match_id
from zonaok_push_rfep import SEASON, fixture_id, fixture_payload, identity, read_rows
from actes_rfep import incident_id
from auto_he_plan import ACTIVE_LEAGUES

PACKET = "zonaok-push-live-incidents-v1"
PUSH_EVENTS = {"goal", "card", "directFoul", "penalty"}
WINDOW = timedelta(minutes=165)


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def kickoff(fixture):
    try:
        return datetime.strptime(
            f"{fixture.get('iso')} {fixture.get('time')}", "%Y-%m-%d %H:%M"
        ).replace(tzinfo=MADRID)
    except ValueError:
        return None


def in_window(fixture, now):
    start = kickoff(fixture)
    return start is not None and timedelta(0) <= now.astimezone(MADRID) - start <= WINDOW


def packet(matches):
    return {"schema": PACKET, "season": SEASON, "matches": matches}


def hc_incidents(archive, detection, catalog, now):
    if archive.get("schema") != "zonaok-live-incidents-v1" or archive.get("season") != SEASON:
        raise ValueError("Invalid HC incidence archive")
    started = {
        internal_match_id(SEASON, event["fixture"])
        for event in detection["events"] if event["event"] == "start"
    }
    active = {
        internal_match_id(SEASON, fixture)
        for fixture in catalog["matches"]
        if in_window(fixture, now)
        and not any(word in str(fixture.get("status", "")).upper() for word in
                    ("AJORN", "APLAZ", "SUSP", "CANCEL", "ANUL"))
    }
    matches = []
    for row in archive["matches"].values():
        fixture = dict(row["fixture"])
        identity = internal_match_id(SEASON, fixture)
        if not identity or identity not in active:
            continue
        # The lookup identity is not part of this archive envelope unless it
        # was present when eventId was signed. Preserve the original identity
        # namespace and existing IDs so Worker deduplication remains stable.
        fixture.update(category=fixture.get("category") or fixture["competition"],
                       group=fixture.get("group") or fixture.get("round") or "")
        incidents = [e for e in row["incidents"] if e["event"] in PUSH_EVENTS]
        if incidents:
            matches.append({"fixture": fixture, "observedAt": row["observedAt"],
                            "startedNow": identity in started, "incidents": incidents})
    return packet(matches)


def official_key(row):
    return str(row.get("leagueId") or ""), str(row.get("matchId") or "")


def he_incidents(archive, live, results, now):
    if archive.get("source") != "RFEP":
        raise ValueError("Invalid HE incidence archive")
    by_id = {official_key(row): row for row in live + results if all(official_key(row))}
    matches = []
    for row in archive["rows"]:
        key = official_key(row)
        current = by_id.get(key)
        if key[0] not in ACTIVE_LEAGUES or not row.get("validated") or not current or not in_window(current, now):
            continue
        fixture = fixture_payload({**current, "internalId": fixture_id(current)})
        if not fixture["internalId"]:
            continue
        incidents = {}
        for event in row["incidents"]:
            if event["event"] in PUSH_EVENTS:
                event_id = incident_id(SEASON, fixture, event)
                incidents[event_id] = {**event, "eventId": event_id}
        if incidents:
            match = {"source": "RFEP", "fixture": fixture, "observedAt": row["capturedAt"],
                     "startedNow": False, "incidents": list(incidents.values())}
            if row.get("matchStatus") == "FINAL":
                match["matchStatus"] = "FINAL"
            matches.append(match)
    return packet(matches)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sport", choices=("hc", "he"))
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    if args.sport == "hc":
        archive = Path("zonaok-live-incidents.json")
        data = hc_incidents(load(archive), load("push-detection.json"),
                            load("push-after.json"), now) if archive.exists() else packet([])
    else:
        _, live = read_rows(Path("esp/directe.json"), "RFEP")
        results_doc, results = read_rows(Path("esp/resultats.json"), "RFEP")
        finals = [{**row, "status": "FINAL"} for row in results + results_doc.get("finalsSenseId", [])]
        by_fixture = {identity(row) or official_key(row): row for row in live + finals}
        Path("he-live.json").write_text(json.dumps({"source": "RFEP", "rows": list(by_fixture.values())}),
                                        encoding="utf-8")
        archive = Path("esp/incidencies-directe.json")
        data = he_incidents(load(archive), live, finals, now) if archive.exists() else packet([])
    args.output.write_text(json.dumps(data, ensure_ascii=False) + "\n", encoding="utf-8")
    print("Incidències preparades:", sum(len(row["incidents"]) for row in data["matches"]))


if __name__ == "__main__":
    main()
