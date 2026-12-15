import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from zonaok_actes_live_publish import merge, merge_catalog, merge_acta_snapshot, Conflict

def row(**kw):
    return {"iso":"2026-11-28","time":"10:00","competition":"INFANTIL OR",
            "home":"A","away":"B","homeScore":2,"awayScore":1,
            "status":"FINAL", **kw}

class LivePublishTest(unittest.TestCase):
    def test_isolated_publisher_keeps_full_catalog_with_existing_match_state(self):
        from tempfile import TemporaryDirectory
        import zonaok_actes_live_publish as publisher
        from zonaok_hc_actes_lane import FEED

        with TemporaryDirectory() as work:
            base, capture, current = [Path(work) / label for label in ("b", "a", "c")]
            original = row(leagueId="4781", matchId="123456")
            states = {"matches": {"4781|123456": {"status": "verified"}}}
            master = {"players": {"1": {}}, "memberships": {},
                      "matchAppearances": {"41|4781|123456|home|1": {}}}
            for location in (base, capture, current):
                candidate = {**original, "actaState": "available",
                    "actaUrl": "https://www.hoqueipatins.fecapa.cat/?liga=4781&vista=calendar&partido=123456"}
                publisher.write(location, publisher.CATALOG,
                    {"season": "41", "matches": [candidate if location == capture else original]})
                publisher.write(location, publisher.STATE, states)
                publisher.write(location, publisher.MASTER, master)
            before = (current / publisher.CATALOG).read_bytes()
            from unittest.mock import patch
            with patch("zonaok_jugadors_auto.verify_master"):
                publisher.main(base, capture, current, isolated=True)
            self.assertEqual((current / publisher.CATALOG).read_bytes(), before)
            data = publisher.read(current, FEED)
            self.assertEqual(len(data["fixtures"]), 1)
            self.assertEqual(publisher.read(current, publisher.STATE), states)

    def test_unrelated_player_and_timestamp_updates(self):
        b={"players":{"1":{"lastSeenAt":"2026-11-28T11:00:00Z","nameVariants":["A"]}}}
        a={"players":{"1":{"lastSeenAt":"2026-11-28T12:00:00Z","nameVariants":["A","B"]},"2":{"name":"X"}}}
        c={"players":{"1":{"lastSeenAt":"2026-11-28T13:00:00Z","nameVariants":["A","C"]},"3":{"name":"Y"}}}
        d=merge(b,a,c,master=True)
        self.assertEqual(set(d["players"]),{"1","2","3"})
        self.assertEqual(d["players"]["1"]["nameVariants"],["A","B","C"])
        self.assertEqual(d["players"]["1"]["lastSeenAt"],"2026-11-28T13:00:00Z")
    def test_replay_removes_superseded_acta_player_safely(self):
        old={"matchAppearances":{"41|1|2|home|123":{"stats":{"goals":1}}},
             "players":{"123":{"name":"Old"}}}
        captured={"matchAppearances":{"41|1|2|home|456":{"stats":{"goals":0}}},
                  "players":{"456":{"name":"New"}}}
        latest={"matchAppearances":dict(old["matchAppearances"]),
                "players":dict(old["players"])}
        merged=merge(old,captured,latest,master=True)
        self.assertEqual(set(merged["matchAppearances"]),{"41|1|2|home|456"})
        self.assertEqual(set(merged["players"]),{"456"})
        changed={"matchAppearances":{"41|1|2|home|123":{"stats":{"goals":2}}},
                 "players":dict(old["players"])}
        with self.assertRaises(Conflict):
            merge(old,captured,changed,master=True)

    def test_preserve_live_updates_and_new_fixtures(self):
        b=row()
        a={**b,"leagueId":"4781","matchId":"123456","actaState":"available"}
        c={**b,"directeUpdatedAt":"now"}
        new=row(home="C")
        d,n=merge_catalog({"matches":[b]},{"matches":[a]},{"matches":[new,c],"sources":{"directe":1}})
        self.assertEqual(n,1)
        self.assertEqual(d["matches"],[new,{**c,"leagueId":"4781","matchId":"123456","actaState":"available"}])
        self.assertEqual(d["sources"],{"directe":1})
    def test_concurrent_fixture_check_timestamps(self):
        b=row(actaState="available",actaCheckedAt="2026-11-28T10:00:00Z")
        a={**b,"actaCheckedAt":"2026-11-28T11:00:00Z"}
        c={**b,"actaCheckedAt":"2026-11-28T12:00:00Z"}
        result,_=merge_catalog({"matches":[b]},{"matches":[a]},{"matches":[c]})
        self.assertEqual(result["matches"][0]["actaCheckedAt"],c["actaCheckedAt"])
        # A concurrent evidence update supersedes a timestamp-only refresh.
        latest={**c,"actaUrl":"official"}
        result,_=merge_catalog({"matches":[b]},{"matches":[a]},{"matches":[latest]})
        self.assertEqual(result["matches"][0],latest)
        result,_=merge_catalog({"matches":[b]},{"matches":[latest]},{"matches":[a]})
        self.assertEqual(result["matches"][0],latest)
        # Genuinely different evidence is still rejected.
        with self.assertRaises(Conflict):
            merge_catalog({"matches":[b]},{"matches":[{**a,"actaUrl":"other"}]},{"matches":[latest]})

    def test_score_source_update_survives_timestamp_only_refresh(self):
        b=row(scoreSource="calendar",scoreUpdatedAt="2026-11-28T10:00:00Z")
        a={**b,"scoreSource":"FECAPA:acta_oficial","scoreUpdatedAt":"2026-11-28T11:00:00Z"}
        c={**b,"scoreUpdatedAt":"2026-11-28T12:00:00Z"}
        for captured,current in ((a,c),(c,a)):
            result,_=merge_catalog({"matches":[b]},{"matches":[captured]},{"matches":[current]})
            self.assertEqual(result["matches"][0],a)

    def test_official_acta_over_provisional_concurrent_status(self):
        b=row(actaState="pending",scoreSource="calendar",scoreUpdatedAt="2026-11-28T10:00:00Z")
        a={**b,"actaState":"available","scoreSource":"FECAPA:acta_oficial","scoreUpdatedAt":"2026-11-28T11:00:00Z"}
        c={**b,"actaState":"missing","scoreSource":"live","scoreUpdatedAt":"2026-11-28T12:00:00Z"}
        for captured,current in ((a,c),(c,a)):
            result,_=merge_catalog({"matches":[b]},{"matches":[captured]},{"matches":[current]})
            self.assertEqual(result["matches"][0],a)
        with self.assertRaises(Conflict):
            merge_catalog({"matches":[b]},{"matches":[a]},{"matches":[{**c,"homeScore":3}]})
        with self.assertRaises(Conflict):
            merge_catalog({"matches":[b]},{"matches":[a]},{"matches":[{**c,"actaState":"administrative"}]})

    def test_reject_score_conflict(self):
        b=row()
        a={**b,"actaState":"available"}
        with self.assertRaises(Conflict):
            merge_catalog({"matches":[b]},{"matches":[a]},{"matches":[row(homeScore=3)]})
    def test_reject_ambiguous_fixture(self):
        b=row()
        with self.assertRaises(Conflict):
            merge_catalog({"matches":[b]},{"matches":[{**b,"actaState":"available"}]},{"matches":[b,b]})
    def test_reject_conflicting_statistics(self):
        with self.assertRaises(Conflict):
            merge({"goals":1},{"goals":2},{"goals":3},master=True)
    def test_reject_duplicate_id(self):
        b=row()
        a={**b,"leagueId":"4781","matchId":"123456"}
        with self.assertRaises(Conflict):
            merge_catalog({"matches":[b]},{"matches":[a]},{"matches":[b,row(home="C",leagueId="4781",matchId="123456")]})

    def test_identical_concurrent_acta_checks_keep_latest(self):
        old={"status":"pending","fingerprint":"official","checkedAt":"2026-11-28T10:00:00Z"}
        captured={**old,"checkedAt":"2026-11-28T11:00:00Z"}
        latest={**old,"checkedAt":"2026-11-28T12:00:00+00:00"}
        self.assertEqual(merge_acta_snapshot(old,captured,latest),latest)
        self.assertEqual(merge_acta_snapshot(old,latest,captured),latest)

    def test_acta_snapshot_real_conflicts_remain_blocked(self):
        old={"status":"pending","fingerprint":"official","checkedAt":"2026-11-28T10:00:00Z"}
        captured={**old,"checkedAt":"2026-11-28T11:00:00Z"}
        latest={**old,"checkedAt":"2026-11-28T12:00:00Z"}
        for changed in ({"status":"verified"},{"fingerprint":"different"},{"statsRevision":4},{"details":{"goals":3}}):
            with self.assertRaises(Conflict):
                merge_acta_snapshot(old,captured,{**latest,**changed})


class RecoverySelectionTest(unittest.TestCase):
    def test_known_groups_use_only_relevant_leagues(self):
        from zonaok_actes_recovery_only import pending_league_priority, select_pending_leagues
        pending=[row(competition="3a"),row(competition="Fem 13 OR")]
        standings={"competitions":{"a":{"name":"3a","leagueId":"4781"},
                                   "b":{"name":"Fem 13 OR","leagueId":"4804"}}}
        leagues={"4781","4804","4774","4785"}
        priority,unresolved=pending_league_priority([],pending,leagues,standings)
        self.assertEqual(priority,{"4781":1,"4804":1})
        self.assertEqual(unresolved,0)
        self.assertEqual(select_pending_leagues(leagues,priority,{},set(),False,0,3),["4781","4804"])

    def test_rotate_and_reserve_unknown_league(self):
        from zonaok_actes_recovery_only import select_pending_leagues
        leagues={"4781","4804","4774","4785","4817"}
        priority={"4781":5,"4804":1,"4774":3,"4785":2}
        checks={"4781":"2026-12-05T08:00:00Z"}
        got=select_pending_leagues(leagues,priority,checks,{"4817"},True,1,3)
        self.assertIn("4817",got)
        self.assertNotIn("4781",got)
        self.assertEqual(len(got),3)

    def test_administrative_status_requires_explicit_evidence(self):
        from zonaok_actes_recovery_only import explicitly_administrative
        self.assertFalse(explicitly_administrative({"status":"FINAL","homeScore":10,"awayScore":0}))
        self.assertFalse(explicitly_administrative({"status":"Prèvia"}))
        self.assertTrue(explicitly_administrative({"status":"Resultat administratiu"}))
        self.assertTrue(explicitly_administrative({"status":"No disputat"}))

    def test_old_confirmed_final_remains_eligible(self):
        from datetime import datetime,timezone
        from zonaok_live_finals import recent_acta_final
        fixture=row()
        now=datetime(2026,12,5,8,tzinfo=timezone.utc)
        self.assertTrue(recent_acta_final(fixture,now))
        self.assertFalse(recent_acta_final({**fixture,"actaState":"administrative"},now))
        self.assertFalse(recent_acta_final({**fixture,"iso":"2026-11-27"},now))
