"""Read-only WS live preflight. Never sends notifications or modifies production.

The official agenda supplies local wall times, not necessarily timezone-aware
kickoffs. A fixture is actionable only with an explicitly verified startAt.
"""
from collections import Counter
from datetime import datetime, timedelta, timezone
from push_prepare import date, LEAGUES
from bootstrap import official_url

STOP = {"CANCELADO","CANCELLED","APLAZADO","POSTPONED","SUSPENDIDO","ANULADO"}

def plan(agenda, results, now=None):
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        raise ValueError("Timezone-aware clock required")
    for d in (agenda,results):
        if d.get("source")!="WSE" or d.get("federation")!="WS" or not isinstance(d.get("rows"),list):
            raise ValueError("Wrong official source envelope")
    def key(r): return str(r.get("leagueId","")),str(r.get("matchId") or "")
    counts=Counter(key(r) for r in agenda["rows"] if key(r)[1].isdigit())
    finals={key(r):r for r in results["rows"] if r.get("status")=="FINAL" and key(r)[1].isdigit()}
    active, blocked=[],[]
    for r in agenda["rows"]:
        league,mid=key(r)
        if league not in LEAGUES or r.get("federation")!="WS" or str(r.get("status","")).upper() in STOP:
            continue
        if key(r) in finals:
            # Finals already archived are never requeued as live fixtures.
            continue
        start=date(r.get("startAt"))
        # No timezone inference: report nearby calendar dates for operator review.
        if start is None:
            try: day=datetime.strptime(r["iso"],"%Y-%m-%d").date()
            except (ValueError,TypeError,KeyError): continue
            if abs((day-now.date()).days)>1: continue
        elif not start-timedelta(hours=1)<=now<start+timedelta(hours=3):
            continue
        reasons=[]
        if r.get("scheduleConfirmed") is not True: reasons.append("schedule-unconfirmed")
        if not mid.isdigit(): reasons.append("missing-official-match-id")
        elif counts[(league,mid)]!=1: reasons.append("ambiguous-official-match-id")
        if start is None: reasons.append("timezone-unverified")
        if not r.get("home") or not r.get("away"): reasons.append("missing-teams")
        if reasons:
            blocked.append({"leagueId":league,"matchId":mid,"iso":r.get("iso"),"time":r.get("time"),"home":r.get("home"),"away":r.get("away"),"reasons":reasons})
            continue
        active.append({**r,"source":"WSE","url":official_url(league,"calendar",partido=mid)})
    return {"dryRun":True,"active":active,"blocked":blocked,
            "refreshLeagues":sorted({r["leagueId"] for r in blocked})}

if __name__=="__main__":
    import argparse,json
    from pathlib import Path
    p=argparse.ArgumentParser()
    p.add_argument("--root",type=Path,default=Path("ws"))
    p.add_argument("--output",type=Path,default=Path("ws-live-preflight.json"))
    a=p.parse_args()
    output=plan(*(json.loads((a.root/n).read_text(encoding="utf-8")) for n in ("agenda.json","resultats.json")))
    a.output.write_text(json.dumps(output,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("WS_PREFLIGHT",len(output["active"]),"eligible;",len(output["blocked"]),"blocked; leagues",output["refreshLeagues"])
