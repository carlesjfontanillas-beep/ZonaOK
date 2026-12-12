#!/usr/bin/env python3
"""Discard only staged, timestamp-only changes to known public JSON files.

Never ignore sources, match status/score, per-match timestamps, standingsAt,
push plans, diagnostics or recovery state. They can drive other workflows.
"""
import json
import subprocess
from pathlib import Path

FIELDS = {
    "zonaok-tots-partits.json": {"updatedAt"},
    "zonaok-tots-resultats-7dies.json": {"publishedAt"},
    "zonaok-actes.json": {"generatedAt"},
    "esp/fitxes-calculades.json": {"capturedAt"},
    "esp/estadistiques-calculades.json": {"capturedAt"},
}


def equivalent(old, new, fields):
    if not isinstance(old, dict) or not isinstance(new, dict):
        return False
    # A newly added/removed timestamp field might be a schema change.
    if old.keys() != new.keys():
        return False
    if not all(isinstance(old[k], str) and isinstance(new[k], str)
               for k in fields & old.keys()):
        return False
    return ({k: v for k, v in old.items() if k not in fields}
            == {k: v for k, v in new.items() if k not in fields})


def prune(root=Path(".")):
    def git(*args):
        return subprocess.check_output(["git", "-C", str(root), *args])
    changed = set(git("diff", "--cached", "--name-only", "-z").decode().split("\x00"))
    for name, fields in FIELDS.items():
        if name not in changed:
            continue
        try:
            before = json.loads(git("show", "HEAD:" + name))
            staged = git("show", ":" + name)
            after = json.loads(staged)
            # Do not discard any additional unstaged change.
            if (root / name).read_bytes() != staged:
                continue
        except (OSError, ValueError, subprocess.CalledProcessError):
            continue
        if equivalent(before, after, fields):
            git("restore", "--source=HEAD", "--staged", "--worktree", "--", name)
            print("Sense canvis reals:", name)


if __name__ == "__main__":
    prune()
