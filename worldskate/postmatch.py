"""Read-only evidence for refreshing a World Skate standings table."""
from datetime import datetime, timedelta

from bootstrap import LEAGUES, SOURCE

STANDINGS_RETRY_LIMIT = 2


def timestamp(value):
    try:
        at = datetime.fromisoformat(value)
        return at if at.utcoffset() is not None else None
    except (TypeError, ValueError):
        return None


def stale_tables(results, standings, now=None):
    """Only consolidated official finals can invalidate a league's own table."""
    captures = standings.get("capturedByLeague", {})
    latest = {}
    for row in results["rows"]:
        league = str(row.get("leagueId") or "")
        at = timestamp(row.get("scoreUpdatedAt"))
        if (league not in LEAGUES or not str(row.get("matchId") or "").isdigit()
                or row.get("status") != "FINAL" or row.get("scoreSource") != SOURCE
                or not all(type(row.get(k)) is int and row[k] >= 0
                           for k in ("homeScore", "awayScore")) or not at):
            continue
        if now is not None and not timedelta() <= now - at <= timedelta(days=2):
            continue
        saved = timestamp(captures.get(league))
        if (not saved or saved < at) and (league not in latest or latest[league] < at):
            latest[league] = at
    return latest


def retry_available(previous, evidence, now):
    if (previous.get("finalObservedAt") != evidence
            or previous.get("attempts", 0) < STANDINGS_RETRY_LIMIT):
        return True
    last = timestamp(previous.get("lastAttemptAt"))
    return last is not None and now - last >= timedelta(hours=2)



def recent_details_due(results, summaries, incidents, reports, pending, now):
    """Only new or corrected exact finals can schedule detail/report work."""
    def rows_by_key(doc):
        return {(str(r.get("leagueId") or ""), str(r.get("matchId") or "")): r
                for r in doc.get("rows", [])}
    detail_rows, incident_rows, report_rows = map(rows_by_key, (summaries, incidents, reports))
    for key, row in rows_by_key(results).items():
        at = timestamp(row.get("scoreUpdatedAt"))
        if (key[0] not in LEAGUES or not key[1].isdigit()
                or row.get("status") != "FINAL" or row.get("scoreSource") != SOURCE
                or not all(type(row.get(k)) is int and row[k] >= 0
                           for k in ("homeScore", "awayScore"))
                or at is None or not timedelta() <= now - at <= timedelta(days=2)):
            continue
        def current(rows):
            captured = timestamp(rows.get(key, {}).get("capturedAt"))
            return captured is not None and captured >= at
        if not current(detail_rows) or not current(incident_rows):
            kind = "match-detail"
        elif not current(report_rows):
            kind = "official-report"
        else:
            continue
        if retry_available(pending.get(":".join((kind,*key)), {}), at.isoformat(), now):
            return True
    return False
