"""Classify browser-observed RFEP HTTP failures without changing requests.

Only a 403 on a clearly static image or font is ancillary. Requests for
documents, scripts, stylesheets, XHR/fetch, unknown resources, or rate limits
remain fail-closed. No endpoint requests or access-control workarounds.
"""
from pathlib import PurePosixPath
from urllib.parse import urlparse

HOSTS={"www.hockeypatines.fep.es","hockeypatines.fep.es"}
STATIC_TYPES={
    "image":{".png",".jpg",".jpeg",".gif",".svg",".webp",".ico",".avif"},
    "font":{".woff",".woff2",".ttf",".otf"},
    "script":{".js",".mjs"},
    "stylesheet":{".css"},
}

def classify_failure(url, status, resource_type):
    parsed=urlparse(url)
    host=(parsed.hostname or "").lower()
    if status not in (401,403,429,503):
        return None
    if not (host in HOSTS or any(host==d or host.endswith("."+d) for d in ("sidgad.cloud","sidgad.es","sidgad.com"))):
        return None
    kind=str(resource_type or "unknown").lower()
    ext=PurePosixPath(parsed.path).suffix.lower()
    # Do not log full URLs, query strings, tokens or response bodies.
    detail={"host":host,"status":status,"resourceType":kind,"extension":ext[:12]}
    # 403s on static assets must not pause validated captures or the task queue.
    ancillary=(status==403 and ext in STATIC_TYPES.get(kind,set()))
    return ("ancillary" if ancillary else "blocking",detail)

def observe_failure(response, blocked, ancillary):
    try:
        kind=response.request.resource_type
    except Exception:
        kind="unknown"
    result=classify_failure(response.url,response.status,kind)
    if result:
        severity,detail=result
        (ancillary if severity=="ancillary" else blocked).append(detail)
    return result
