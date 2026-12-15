import json
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import initial_queue as queue
from postmatch import stale_tables, retry_available


NOW = datetime.now(timezone.utc).replace(microsecond=0)
FINAL = dict(leagueId="342", matchId="3010", status="FINAL", scoreSource="WSE",
             homeScore=2, awayScore=1, scoreUpdatedAt=NOW.isoformat())
OLD = (NOW - timedelta(hours=1)).isoformat()
TABLES = {"capturedByLeague": {"342": OLD, "339": OLD}}


class StandingsRefreshTest(unittest.TestCase):
    def reads(self, name):
        return {"resultats": {"rows": [FINAL]}, "classificacions": TABLES}.get(
            name, {"rows": []})

    def test_existing_table_refreshed_only_for_exact_official_final(self):
        rows = [FINAL, dict(FINAL, leagueId="339", status="EN JOC"),
                dict(FINAL, leagueId="339", scoreSource="community"),
                dict(FINAL, leagueId="339", matchId="")]
        self.assertEqual(stale_tables({"rows": rows}, TABLES), {"342": NOW})
        self.assertFalse(stale_tables({"rows": rows},
                         {"capturedByLeague": {"342": NOW.isoformat()}}))
        self.assertFalse(stale_tables({"rows": rows}, TABLES, NOW + timedelta(hours=7)))

    def test_postmatch_scope_excludes_bootstrap_tables_and_rosters(self):
        with patch.object(queue, "read", self.reads):
            tasks = queue.scope_tasks(queue.discover(), "postpartit")
        self.assertEqual([(t["kind"], t["league"]) for t in tasks],
                         [("standings", "342"), ("match-detail", "342")])
        self.assertEqual(tasks[0]["finalObservedAt"], NOW.isoformat())

    def test_new_final_reopens_failed_league_and_retry_is_bounded(self):
        task = {"kind": "standings", "league": "342", "id": "", "finalObservedAt": NOW.isoformat()}
        key = queue.task_key("standings", "342")
        old = {"attempts": 2, "lastAttemptAt": NOW.isoformat(), "finalObservedAt": OLD}
        state = {"pending": {key: old}}
        with patch.object(queue, "read", self.reads):
            pending = queue.pending_tasks(state, [task])
            self.assertEqual(pending[0]["attempts"], 0)
            state["pending"][key].update(attempts=2, lastAttemptAt=NOW.isoformat())
            self.assertFalse(queue.pending_tasks(state, [task]))
        self.assertTrue(retry_available(state["pending"][key], NOW.isoformat(), NOW + timedelta(hours=2)))

    def test_old_or_partial_table_never_replaces_public_table(self):
        task = {"kind": "standings", "league": "342", "id": "", "finalObservedAt": NOW.isoformat()}
        row_a = {"group": "Grup A", "team": "A", "leagueId": "342"}
        row_b = dict(row_a, team="B")
        old = {"rows": [row_a, row_b]}
        with TemporaryDirectory() as work, patch.object(queue, "OUT", Path(work)), \
                patch.object(queue, "read", return_value=old), patch.object(queue, "save") as save:
            (Path(work) / "342-standings.json").write_text(json.dumps({}))
            with patch.object(queue, "normalized", return_value=("classificacions", [row_a], "342", NOW.isoformat())):
                with self.assertRaisesRegex(ValueError, "Incomplete refresh"):
                    queue.store_task(task)
            with patch.object(queue, "normalized", return_value=("classificacions", [row_a, row_b], "342", OLD)):
                with self.assertRaisesRegex(ValueError, "predates"):
                    queue.store_task(task)
            save.assert_not_called()
