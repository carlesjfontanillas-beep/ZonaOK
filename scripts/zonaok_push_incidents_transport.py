#!/usr/bin/env python3
"""Isolate real incident payloads rejected by the Worker; never invent events."""
import json, os, sys
from pathlib import Path
from zonaok_push_transport import send

URL='https://zonaok-push.carles-j-fontanillas.workers.dev/sports-incidents'

def transport(packet,token,sender=None,max_requests=24, *, continue_unconfirmed=False):
    if sender is None:
        sender=lambda payload,auth:send(payload,auth,url=URL)
    report={'requests':0,'accepted':0,'duplicates':0,'rejected':[],'deferred':0,'stopped':False,'acknowledgedIds':[]}
    def send_part(matches):
        size=sum(len(m.get('incidents',[])) for m in matches)
        if report['stopped'] or report['requests']>=max_requests:
            report['deferred']+=size or 1
            return False
        report['requests']+=1
        status,result=sender({**packet,'matches':matches},token)
        if not isinstance(result,dict):
            result={'error':'invalid_worker_response'}
        if 200<=status<300 and result.get('ok') is True:
            accepted,duplicates=result.get('accepted',0),result.get('duplicates',0)
            if (not result.get('pending',0) and not result.get('failed',0)
                    and type(accepted) is int and type(duplicates) is int
                    and accepted>=0 and duplicates>=0 and accepted+duplicates==size):
                report['accepted']+=accepted
                report['duplicates']+=duplicates
                report['acknowledgedIds'].extend(e.get('eventId') for m in matches for e in m.get('incidents',[]))
                return True
            if continue_unconfirmed:
                # A partial aggregate cannot identify any acknowledged event. Keep this
                # batch pending, but don't prevent independent batches from progressing.
                report['rejected'].append({'http':status,'response':result,
                                           'reason':'incident_confirmation_missing',
                                           'eventIds':[e.get('eventId') for m in matches for e in m.get('incidents',[])]})
                return False
        isolatable=(status==400 and result.get('error') in ('invalid_incident', 'invalid_incident_id')) or (status==422 and result.get('error')=='incident_outside_window')
        if isolatable:
            # Split by fixture first, then by incident. Preserve actual IDs
            # and metadata so the Worker's deduplication remains effective.
            if len(matches)>1:
                cut=len(matches)//2
                left=send_part(matches[:cut]);right=send_part(matches[cut:])
                return left and right
            if len(matches) == 1:
                m=matches[0];events=m.get('incidents',[])
                if len(events)>1:
                    cut=len(events)//2
                    left=send_part([{**m,'incidents':events[:cut]}])
                    right=send_part([{**m,'incidents':events[cut:]}])
                    return left and right
        # Stop the remaining branches too on access, rate-limit or platform errors.
        if not isolatable:
            report['stopped']=True
        report['rejected'].append({'http':status,'response':result,
            'matches':[{'matchId':m.get('fixture',{}).get('matchId'),
                        'events':[{'eventId':e.get('eventId'),'type':e.get('event'),
                                   'cardType':e.get('cardType')} for e in m.get('incidents',[])]}
                       for m in matches]})
        return False
    ok=send_part(packet['matches'])
    return report,ok

if __name__=='__main__':
    packet=json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    report,ok=transport(packet,os.environ['ZONAOK_PUSH_TOKEN'])
    Path('push-incidents-transport-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(report,ensure_ascii=False))
    sys.exit(0 if ok else 1)
