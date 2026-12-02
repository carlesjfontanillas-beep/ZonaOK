#!/usr/bin/env python3
"""One-shot public RFEP origin availability check, without subresources or tokens."""
import json,urllib.request,urllib.error,sys
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse
URL='https://www.hockeypatines.fep.es/'
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        return None
out={'source':'RFEP','checkedAt':datetime.now(timezone.utc).isoformat(),'target':URL,'requests':1,'scope':'public-origin-http-only','browserDataValidated':False,'statisticsValidated':False,'status':None}
try:
    with urllib.request.build_opener(NoRedirect()).open(urllib.request.Request(URL,method='GET'),timeout=20) as res:
        out['status']=res.status
        out['contentType']=res.headers.get('Content-Type','')
        out['publicOriginAvailable']=res.status==200 and 'html' in out['contentType'].lower()
except urllib.error.HTTPError as e:
    out['status']=e.code
    out['publicOriginAvailable']=False
    out['blocked']=e.code in (401,403,429,503)
except Exception as e:
    out['errorType']=type(e).__name__
    out['publicOriginAvailable']=False
out['note']='One public HTML request only; no retries, session reuse, API or blocked subresource requests.'
p=Path('rfep-access-check')
p.mkdir(exist_ok=True)
(p/'rfep-access-check.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(out,ensure_ascii=False,indent=2))
sys.exit(0 if out.get('publicOriginAvailable') else 2)
