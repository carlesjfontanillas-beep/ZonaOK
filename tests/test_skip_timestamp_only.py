import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from zonaok_skip_timestamp_only import equivalent, prune, FIELDS


class TimestampOnlyTest(unittest.TestCase):
    def test_only_top_level_timestamp(self):
        old = {"updatedAt": "a", "matches": [{"score": 1, "updatedAt": "a"}], "sources": {"directe": {"capturedAt": "a"}}}
        self.assertTrue(equivalent(old, dict(old, updatedAt="b"), FIELDS["zonaok-tots-partits.json"]))
        self.assertFalse(equivalent(old, dict(old, matches=[{"score": 2, "updatedAt": "a"}]), FIELDS["zonaok-tots-partits.json"]))
        self.assertFalse(equivalent(old, dict(old, matches=[{"score": 1, "updatedAt": "b"}]), FIELDS["zonaok-tots-partits.json"]))
        self.assertFalse(equivalent(old, dict(old, sources={"directe": {"capturedAt": "b"}}), FIELDS["zonaok-tots-partits.json"]))

    def test_he_derived_preserves_provenance(self):
        old = {"capturedAt":"a","sourceDigest":"hash","sourceCapturedAt":{"actes":"a"},"rows":[{"goals":1}]}
        for name in ("esp/fitxes-calculades.json","esp/estadistiques-calculades.json"):
            fields=FIELDS[name]
            self.assertTrue(equivalent(old,dict(old,capturedAt="b"),fields))
            self.assertFalse(equivalent(old,dict(old,sourceDigest="new"),fields))
            self.assertFalse(equivalent(old,dict(old,sourceCapturedAt={"actes":"b"}),fields))
            self.assertFalse(equivalent(old,dict(old,rows=[{"goals":2}]),fields))

    def test_git_preserves_state_and_real_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def git(*args):
                return subprocess.check_output(["git", "-C", tmp, *args])
            git("init", "-q")
            git("config", "user.email", "test@example.invalid")
            git("config", "user.name", "Test")
            def write(name, data):
                (root / name).write_text(json.dumps(data), encoding="utf-8")
            write("zonaok-actes.json", {"generatedAt": "a", "fixtures": []})
            write("zonaok-tots-partits.json", {"updatedAt": "a", "matches": []})
            write("state.json", {"checkedAt": "a"})
            git("add", ".")
            git("commit", "-qm", "base")
            write("zonaok-actes.json", {"generatedAt": "b", "fixtures": []})
            write("zonaok-tots-partits.json", {"updatedAt": "b", "matches": [{"id": 1}]})
            write("state.json", {"checkedAt": "b"})
            git("add", ".")
            prune(root)
            self.assertEqual(set(git("diff", "--cached", "--name-only").decode().splitlines()), {"zonaok-tots-partits.json", "state.json"})
            self.assertEqual(json.loads((root / "zonaok-actes.json").read_text())["generatedAt"], "a")


if __name__ == "__main__":
    unittest.main()
