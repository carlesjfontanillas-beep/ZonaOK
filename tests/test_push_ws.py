import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "scripts"), str(ROOT / "worldskate")]

from push_production import collect, kickoff, smoke, window
from zonaok_push_outbox import add_records, blank, delivery_batches, records, resolve, ws_outcomes

FIXTURE = {"iso": "2026-12-12", "time": "19:00", "home": "CP VILA-SANA",
           "away": "CP ESNECA FRAGA", "leagueId": "342", "federation": "WS",
           "round": "1", "scheduleConfirmed": True, "matchId": ""}
START = datetime(2026, 12, 12, 18, tzinfo=timezone.utc)


class WorldSkatePushTests(unittest.TestCase):
    def test_prepare_one_hour_and_keep_identity_when_id_arrives(self):
        self.assertEqual(kickoff(FIXTURE), START)
        self.assertFalse(window([FIXTURE], START - timedelta(minutes=61)))
        self.assertFalse(collect([FIXTURE], [], [], [], START - timedelta(minutes=61)))
        early, = collect([FIXTURE], [], [], [], START - timedelta(hours=1))
        due, = collect([dict(FIXTURE, matchId="42")], [], [], [], START)
        self.assertEqual(early["eventId"], due["eventId"])
        self.assertEqual(datetime.fromisoformat(early["observedAt"]), START)
        self.assertEqual(early["startSource"], "Agenda")
        self.assertFalse(collect([dict(FIXTURE, timeProvisional=True)], [], [], [], START))

    def test_final_explicitly_verified_and_shared_batch_order(self):
        fixture = dict(FIXTURE, matchId="42")
        at = START + timedelta(minutes=70)
        card = {"event": "card", "eventId": "a" * 64, "team": fixture["home"],
                "period": "P2", "matchClock": "10:00", "cardType": "blue", "observedAt": at.isoformat()}
        final = dict(fixture, status="FINAL", scoreSource="WSE", scoreUpdatedAt=at.isoformat(),
                     homeScore=0, awayScore=1)
        rows = collect([fixture], [], [final], [{"fixture": fixture, "incidents": [card]}], at)
        self.assertEqual([r["event"] for r in rows], ["card", "finish"])
        self.assertFalse(collect([fixture], [], [dict(final, scoreSource="")], [], at))
        queue = blank("ws-events")
        packet = {"schema": "zonaok-push-event-batch-v1", "season": "2026/2027", "events": rows[::-1]}
        add_records(queue, records("ws-events", packet), at.isoformat())
        self.assertEqual(list(delivery_batches(queue, list(queue["items"]))),
                         [[r["eventId"] for r in rows]])

    def test_confirmed_schedule_change(self):
        old = dict(FIXTURE, matchId="42")
        new = dict(old, time="20:00")
        at = START - timedelta(hours=2)
        change, = collect([new], [], [], [], at, [old], at)
        self.assertEqual(change["event"], "scheduleChange")
        self.assertEqual(change["fixture"]["previousTime"], "19:00")

    def test_worker_outcome_and_durable_dedup(self):
        row = smoke(START, "1234", FIXTURE["home"], "342")
        self.assertTrue(row["test"])
        self.assertIn("FICTICI", row["fixture"]["competition"])
        ids = [row["eventId"], "1" * 64, "2" * 64, "3" * 64]
        report = {"http": 503, "response": {"wsResults": dict(zip(
            ids, ("accepted", "duplicate", "pending", "unmatched")))}}
        ack, blocked = ws_outcomes(report, ids)
        self.assertEqual(ack, {ids[0], ids[1], ids[3]})
        self.assertEqual(blocked, {})
        self.assertNotIn(ids[2], ack)  # Actual pending delivery must still retry.
        state = blank("ws-events")
        add_records(state, {ids[0]: row, ids[3]: dict(row, eventId=ids[3])}, START.isoformat())
        resolve(state, ack, blocked, START.isoformat())
        add_records(state, {ids[0]: row}, START.isoformat())
        self.assertEqual(state["items"][ids[0]]["status"], "done")
        self.assertEqual(state["items"][ids[3]]["status"], "done")
        fresh = blank("ws-events")
        add_records(fresh, {ids[0]: row}, (START + timedelta(hours=3)).isoformat())
        self.assertEqual(fresh["items"][ids[0]]["status"], "expired")
