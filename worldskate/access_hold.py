"""Stop WS reads on explicit source refusal until manually reviewed."""
import json
from datetime import datetime, timezone
from bootstrap import ROOT

class AccessHeld(RuntimeError):
    pass

def held():
    return (ROOT / "access-hold.json").exists()

def require_access():
    if held():
        raise AccessHeld("WS source access is held; review required")

def check_response(response):
    status = getattr(response, "status", None)
    if status in (401, 403, 429):
        path = ROOT / "access-hold.json"
        if not path.exists():
            path.write_text(json.dumps({"federation":"WS","source":"WSE",
                "status":status,"detectedAt":datetime.now(timezone.utc).isoformat(),
                "reason":"Official source refused access; no automatic retry."},indent=2)+"\n")
        raise AccessHeld("WS source HTTP " + str(status))
