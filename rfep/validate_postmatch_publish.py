"""Fail closed if a new acta no longer matches the latest official final."""
import json
import subprocess
from pathlib import Path
from auto_he_plan import match_key

def check():
    before=json.loads(subprocess.check_output(["git","show","HEAD^:esp/actes.json"]))["rows"]
    old={match_key(r):r for r in before}
    results={match_key(r):r for r in json.loads(Path("esp/resultats.json").read_text())["rows"]}
    current=json.loads(Path("esp/actes.json").read_text())["rows"]
    for row in current:
        ident=match_key(row)
        if old.get(ident)==row:continue
        final=results[ident]
        assert row.get("officialValidated"),"Unverified new acta"
        assert all(row["official"]["teams"][side]["score"]==final[side+"Score"] for side in ("home","away")),"Final corrected during capture"
    print("New post-match acts agree with latest official scores")

if __name__=="__main__":check()
