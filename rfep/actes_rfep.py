"""RFEP-only readers for Ficha resumen and Acta partido."""
import re
from collections import Counter
from lectors import incident_id, incident_norm

OFFICIAL_TABLES=r"""() => {
 const vis=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const modal=[...document.querySelectorAll('.sidgad-match-modal')].filter(vis);
 if(modal.length!==1)return [];
 const txt=e=>String(e?.innerText||'').trim();
 const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').toUpperCase().trim();
 const root=modal[0], title=/^ACTA OFICIAL DE PARTIDO HOCKEY PATINES/i;
 const titleCells=[...root.querySelectorAll('td,th')].filter(c=>vis(c)&&!c.querySelector('table')&&title.test(txt(c)));
 if(!titleCells.length)return [];
 // Some official sheets use a header table followed by independent team tables.
 // Walk up to the nearest visible section with the official title and both teams.
 let section=titleCells[0].closest('table');
 for(let p=section;p&&root.contains(p);p=p.parentElement){
   section=p;
   const content=norm(txt(p));
   if(/\bLOCAL\b/.test(content)&&/\bVISITANTE\b/.test(content)&&/APELLIDOS/.test(content)&&/RESUMEN PARTIDO/.test(content))break;
 }
 // Read leaf rows in document order; avoid counting wrapper cells that contain
 // other tables and duplicate all their player rows.
 const rows=[...section.querySelectorAll('tr')].filter(r=>vis(r)&&[...r.cells].length&&![...r.cells].some(c=>c.querySelector('table')));
 return rows.length?[rows.map(r=>[...r.cells].map(c=>({text:txt(c),colspan:c.colSpan||1,rowspan:c.rowSpan||1})))]:[];
}"""

SUMMARY_INCIDENTS=r"""() => {
 const vis=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const modal=[...document.querySelectorAll('.sidgad-match-modal')].filter(vis);
 if(modal.length!==1)return {found:false,text:''};
 const txt=e=>String(e?.innerText||'').trim(), root=modal[0];
 const heads=[...root.querySelectorAll('*')].filter(e=>vis(e)&&/^INCIDENCIAS$/i.test(txt(e)));
 const candidates=new Set();
 for(const h of heads){
   for(let p=h.parentElement;p&&p!==root;p=p.parentElement){
     const t=txt(p);
     if(/PERIODO\s+\d/i.test(t)&&/\b\d{1,2}:\d{2}\b/.test(t)||/NO HAY INCIDENCIAS/i.test(t)){
       candidates.add(t);break;
     }
   }
 }
 const list=[...candidates];
 return list.length===1?{found:true,text:list[0]}:{found:false,text:'',candidateCount:list.length};
}"""

VIDEO_LINK=r"""() => {
 const vis=e=>!!e&&e.getClientRects().length>0;
 const root=[...document.querySelectorAll('.sidgad-match-modal')].filter(vis);
 if(root.length!==1)return {available:false};
 const controls=[...root[0].querySelectorAll('a,button,[role=tab],.sidgad-modal-tab-btn')].filter(e=>vis(e)&&/^V[IÍ]DEO$/i.test(String(e.innerText||e.getAttribute('aria-label')||'').trim()));
 const urls=new Set();
 for(const e of controls){
   if(e.tagName!=='A'||!e.getAttribute('href'))continue;
   try{const u=new URL(e.getAttribute('href'),document.baseURI);if(['https:','http:'].includes(u.protocol)&&u.hostname&&u.href!==location.href)urls.add(u.href);}catch{}
 }
 return {available:controls.length>0,url:urls.size===1?[...urls][0]:null};
}"""

def clean(s):
    return ' '.join(str(s or '').split())

def norm(s):
    return incident_norm(s)

def expand_table(rows):
    """Expand actual HTML rowspan/colspan to a logical grid."""
    grid=[]
    pending={}
    for physical in rows:
        cells={i:t for i,(t,n) in pending.items()}
        pending={i:(t,n-1) for i,(t,n) in pending.items() if n>1}
        col=0
        for c in physical:
            w=max(1,int(c.get('colspan',1)))
            h=max(1,int(c.get('rowspan',1)))
            if w>100 or h>100:raise ValueError('Invalid table span')
            while any(i in cells for i in range(col,col+w)):col+=1
            t=clean(c.get('text'))
            for i in range(col,col+w):
                cells[i]=t
                if h>1:pending[i]=(t,h-1)
            col+=w
        grid.append([cells.get(i,'') for i in range(max(cells,default=-1)+1)])
    return grid

def official_tables(tables, expected_teams=None):
    out={'rows':[],'teams':{},'staff':[],'periods':[],'metadata':{},'validated':False}
    if len(tables)!=1:return out
    grid=expand_table(tables[0])
    expected_teams=expected_teams or {}
    out['layoutDiagnostic']=[]
    side=None;cols=None;card_cols={};powerplay_cols=[];group_labels=[];header_at=-1;in_periods=False
    def cell(row,index):
        return row[index] if index is not None and 0<=index<len(row) else ''
    def number(v):
        return int(v) if re.fullmatch(r'\d{1,3}',v) else None
    for i,row in enumerate(grid):
        physical=[clean(c.get('text')) for c in tables[0][i]]
        first=next((x for x in physical if x),'')
        f=norm(first)
        # RFEP may render a team heading as a single cell, or as separate
        # physical cells. Do not require the exact synthetic three-cell layout.
        heading=re.match(r'^(?:EQUIPO\s+)?(LOCAL|VISITANTE)\b\s*[:\-]?\s*(.*)$',first,re.I)
        if heading:
            side='home' if norm(heading[1])=='LOCAL' else 'away'
            cols=None;card_cols={};powerplay_cols=[];group_labels=[]
            prefix=next(j for j,v in enumerate(physical) if v)
            tail=[heading[2].strip(),*physical[prefix+1:]]
            tail=[v for v in tail if v]
            team_parts=[]
            for v in tail:
                if norm(v).startswith('TPOS MUERTOS'):break
                team_parts.append(v)
            joined=re.split(r'\bT(?:POS|IEMPOS)\s+MUERTOS\b',' '.join(team_parts),maxsplit=1,flags=re.I)[0].strip()
            match=re.fullmatch(r'(.+?)\s+(\d{1,3})',joined)
            if match:
                name=match[1].strip(' :-')
                if not expected_teams.get(side) or norm(name)==norm(expected_teams[side]):
                    out['teams'][side]={'name':name,'score':number(match[2])}
            elif len(team_parts)>=2 and number(team_parts[-1]) is not None:
                name=' '.join(team_parts[:-1])
                if not expected_teams.get(side) or norm(name)==norm(expected_teams[side]):
                    out['teams'][side]={'name':name,'score':number(team_parts[-1])}
            out['layoutDiagnostic'].append({'row':i,'kind':'team-heading','side':side,'cellCount':len(physical),'parsed':side in out['teams']})
            for j,v in enumerate(physical[:-1]):
                if re.fullmatch(r'TPOS MUERTOS PERIODO [12]',norm(v)):
                    out['teams'].setdefault(side,{})['timeoutsP'+norm(v)[-1]]=physical[j+1]
            continue
        if f.rstrip(':')=='RESUMEN PARTIDO':
            in_periods=True;side=None;cols=None;continue
        if in_periods:
            if f in ('1','2','3','4','PENALTIS','TOTAL'):
                out['periods'].append({'period':first,'score':physical[1] if len(physical)>1 else '', 'fouls':physical[2] if len(physical)>2 else ''})
            continue
        for j,v in enumerate(physical[:-1]):
            if norm(v) in ('COMPETICION','TEMPORADA','INSTALACION','LOCALIDAD','FECHA - HORA','JORNADA','ARBITRO 1','ARBITRO 2','ARBITRO AUXILIAR','CRONOMETRADOR','DELEGADO PISTA','DELEGADO RFEP','DELEGADO ACTA','HORA INICIO'):
                out['metadata'][norm(v)]=physical[j+1]
        labels=[norm(v) for v in row]
        if side and any(re.fullmatch(r'APELLIDOS\s*,?\s*NOMBRE',norm(v)) for v in physical) and 'G' in labels and 'A' in labels:
            aliases={'number':('Nº','N°','NÚM.','NUM'), 'startingFive':('5',),'goalkeeper':('P',),'captain':('C',),'name':('APELLIDOS, NOMBRE','APELLIDOS NOMBRE','APELLIDOS,NOMBRE'),'goals':('G',),'assists':('A',)}
            cols={}
            for k,options in aliases.items():
                indices=[j for j,v in enumerate(labels) if v in options]
                if len(indices)==1:cols[k]=indices[0]
            out['layoutDiagnostic'].append({'row':i,'kind':'player-header','side':side,'columns':list(cols)})
            card_cols={};powerplay_cols=[];group_labels=labels;header_at=i
            if 'number' not in cols or 'name' not in cols:cols=None
            continue
        if side and cols and i==header_at+1:
            for k,options in {'yellowCards':('AM','AMARILLAS'),'blueCards':('AZULES',),'redCards':('R','ROJAS')}.items():
                indices=[j for j,v in enumerate(labels) if v in options]
                if len(indices)==1:card_cols[k]=indices[0]
            # Keep each explicit Inicio/Fin pair under its actual group.
            # Do not infer the meaning of repeated columns or blank times.
            for j in range(len(labels)-1):
                group=group_labels[j] if j<len(group_labels) else ''
                if re.fullmatch(r'(?:POWER PLAY|PP)\s*\d+\s*MIN',group) and j+1<len(group_labels) and group_labels[j+1]==group and labels[j]=='INICIO' and labels[j+1]=='FIN':
                    powerplay_cols.append((group,j,j+1))
            if card_cols or powerplay_cols:continue
        if not side or not cols:continue
        if re.match(r'^(?:\d+[º°] )?(?:ENTRENADOR|DELEGADO|AUXILIAR)\b',f):
            if len(physical)>1 and physical[1]:out['staff'].append({'side':side,'role':first,'name':physical[1]})
            continue
        shirt=number(cell(row,cols.get('number')))
        name=cell(row,cols.get('name'))
        if shirt is None or not name:continue
        item={'side':side,'teamName':out['teams'].get(side,{}).get('name'),'shirtNumber':shirt,'name':name,'stats':{},'rawFields':{}}
        for k in ('startingFive','goalkeeper','captain','goals','assists',*card_cols):
            idx=cols.get(k,card_cols.get(k))
            if idx is None:continue
            val=cell(row,idx);item['rawFields'][k]=val
            if k=='startingFive' and norm(val) in ('5','X','1','SI','✓'):item['startingFive']=True
            elif k=='goalkeeper' and norm(val)=='P':item['position']='goalkeeper'
            elif k=='captain' and norm(val)=='C':item['captain']=True
            elif k in ('goals','assists','yellowCards','blueCards','redCards'):
                n=number(val)
                if n is not None:item['stats'][k]=n
        if powerplay_cols:
            item['powerPlay']=[{'group':group,'start':cell(row,j),'end':cell(row,k)} for group,j,k in powerplay_cols]
        out['rows'].append(item)
    if not out['layoutDiagnostic'] or not out['rows']:
        # Structural labels only: no license identifiers or raw player/staff text.
        markers=('LOCAL','VISITANTE','APELLIDOS','NOMBRE','RESUMEN PARTIDO','Nº LICENCIA','TARJETAS','POWER PLAY','TPOS MUERTOS')
        out['layoutRows']=[{'row':i,'cells':len(row),'spans':[(c.get('colspan',1),c.get('rowspan',1)) for c in row],
          'markers':[[m for m in markers if re.search(r'(?<!\w)'+re.escape(m)+r'(?!\w)',norm(c.get('text')))] for c in row],
          'expectedTeamCells':[[side for side,name in expected_teams.items() if name and norm(name) in norm(c.get('text'))] for c in row]}
          for i,row in enumerate(tables[0])][:100]
    keys=[(r['side'],r['shirtNumber']) for r in out['rows']]
    out['validated']=bool(out['teams'].get('home',{}).get('name') and out['teams'].get('away',{}).get('name') and {r['side'] for r in out['rows']}=={'home','away'} and len(keys)==len(set(keys)))
    # A discrepancy is reported, not silently corrected (e.g. shootouts).
    out['scoreCheck']={side:{'teamScore':out['teams'].get(side,{}).get('score'),'sumRecordedPlayerGoals':sum(r['stats'].get('goals',0) for r in out['rows'] if r['side']==side)} for side in ('home','away')}
    for check in out['scoreCheck'].values():
        check['matches']=check['teamScore'] is not None and check['teamScore']==check['sumRecordedPlayerGoals']
    return out

def summary_incidents(text,fixture,team_names,observed_at):
    """RFEP may show period and clock on separate lines; preserve event order."""
    period='';blocks=[];current=None
    for line in str(text or '').splitlines():
        v=clean(line)
        if not v:continue
        p=re.fullmatch(r'(?:PERIODO\s*|P)([1-9])',norm(v))
        if p:
            if current:blocks.append(current);current=None
            period='P'+p[1];continue
        stamp=re.fullmatch(r'(?:P([1-9])\s*)?(\d{1,2}:\d{2})',norm(v))
        if stamp:
            if current:blocks.append(current)
            current={'period':'P'+stamp[1] if stamp[1] else period,'matchClock':stamp[2],'lines':[]};continue
        if current:current['lines'].append(v)
    if current:blocks.append(current)
    counts=Counter();out=[]
    for b in blocks:
        if not b['period']:continue
        desc='';event=''
        for v in b['lines']:
            label=norm(v)
            for pattern,kind in [(r'^FALTA DIRECTA\b','directFoul'),(r'^FALTA\b','foul'),(r'^TIEMPO MUERTO\b','timeout'),(r'^PENALTI(?:S)?\b','penalty'),(r'^TARJETA\b','card'),(r'^GOL\b','goal')]:
                if re.match(pattern,label):desc=v;event=kind;break
            if event:break
        if not event:continue
        if event=='goal' and re.search(r'ANUL|NO HAY GOL',norm(desc)):event='disallowedGoal'
        evidence=' '.join(b['lines'])
        teams=[t for t in set(team_names) if t and norm(t) in norm(evidence)]
        team=teams[0] if len(teams)==1 else ''
        player=next((v for v in b['lines'] if re.match(r'^#\s*\d+\b',v)),'')
        score=next((re.sub(r'\s+','',v) for v in b['lines'] if re.fullmatch(r'\d{1,2}\s*[-–:]\s*\d{1,2}',v)),'')
        # A clock and a score can share values; preserve only explicitly displayed score lines.
        sig=(event,b['period'],b['matchClock'],team,player,score)
        counts[sig]+=1
        item={'event':event,'period':b['period'],'matchClock':b['matchClock'],'team':team,'player':player,'score':score,'ordinal':counts[sig],'description':desc,'details':b['lines'],'observedAt':observed_at}
        if event=='card':
            item['cardType']=next((k for label,k in [('AZUL','blue'),('ROJA','red'),('AMARILLA','yellow')] if label in norm(desc)),'')
        item['eventId']=incident_id('2026/2027',fixture,item)
        out.append(item)
    return out
,first,re.I)
        if heading:
            side='home' if norm(heading[1])=='LOCAL' else 'away'
            cols=None;card_cols={};powerplay_cols=[];group_labels=[]
            prefix=next(j for j,v in enumerate(physical) if v)
            tail=[heading[2].strip(),*physical[prefix+1:]]
            tail=[v for v in tail if v]
            team_parts=[]
            for v in tail:
                if norm(v).startswith('TPOS MUERTOS'):break
                team_parts.append(v)
            joined=re.split(r'\bT(?:POS|IEMPOS)\s+MUERTOS\b',' '.join(team_parts),maxsplit=1,flags=re.I)[0].strip()
            match=re.fullmatch(r'(.+?)\s+(\d{1,3})',joined)
            if match:
                name=match[1].strip(' :-')
                if not expected_teams.get(side) or norm(name)==norm(expected_teams[side]):
                    out['teams'][side]={'name':name,'score':number(match[2])}
            elif len(team_parts)>=2 and number(team_parts[-1]) is not None:
                name=' '.join(team_parts[:-1])
                if not expected_teams.get(side) or norm(name)==norm(expected_teams[side]):
                    out['teams'][side]={'name':name,'score':number(team_parts[-1])}
            out['layoutDiagnostic'].append({'row':i,'kind':'team-heading','side':side,'cellCount':len(physical),'parsed':side in out['teams']})
            for j,v in enumerate(physical[:-1]):
                if re.fullmatch(r'TPOS MUERTOS PERIODO [12]',norm(v)):
                    out['teams'].setdefault(side,{})['timeoutsP'+norm(v)[-1]]=physical[j+1]
            continue
        if f.rstrip(':')=='RESUMEN PARTIDO':
            in_periods=True;side=None;cols=None;continue
        if in_periods:
            if f in ('1','2','3','4','PENALTIS','TOTAL'):
                out['periods'].append({'period':first,'score':physical[1] if len(physical)>1 else '', 'fouls':physical[2] if len(physical)>2 else ''})
            continue
        for j,v in enumerate(physical[:-1]):
            if norm(v) in ('COMPETICION','TEMPORADA','INSTALACION','LOCALIDAD','FECHA - HORA','JORNADA','ARBITRO 1','ARBITRO 2','ARBITRO AUXILIAR','CRONOMETRADOR','DELEGADO PISTA','DELEGADO RFEP','DELEGADO ACTA','HORA INICIO'):
                out['metadata'][norm(v)]=physical[j+1]
        labels=[norm(v) for v in row]
        if side and any(re.fullmatch(r'APELLIDOS\s*,?\s*NOMBRE',norm(v)) for v in physical) and 'G' in labels and 'A' in labels:
            aliases={'number':('Nº','N°','NÚM.','NUM'), 'startingFive':('5',),'goalkeeper':('P',),'captain':('C',),'name':('APELLIDOS, NOMBRE','APELLIDOS NOMBRE','APELLIDOS,NOMBRE'),'goals':('G',),'assists':('A',)}
            cols={}
            for k,options in aliases.items():
                indices=[j for j,v in enumerate(labels) if v in options]
                if len(indices)==1:cols[k]=indices[0]
            out['layoutDiagnostic'].append({'row':i,'kind':'player-header','side':side,'columns':list(cols)})
            card_cols={};powerplay_cols=[];group_labels=labels;header_at=i
            if 'number' not in cols or 'name' not in cols:cols=None
            continue
        if side and cols and i==header_at+1:
            for k,options in {'yellowCards':('AM','AMARILLAS'),'blueCards':('AZULES',),'redCards':('R','ROJAS')}.items():
                indices=[j for j,v in enumerate(labels) if v in options]
                if len(indices)==1:card_cols[k]=indices[0]
            # Keep each explicit Inicio/Fin pair under its actual group.
            # Do not infer the meaning of repeated columns or blank times.
            for j in range(len(labels)-1):
                group=group_labels[j] if j<len(group_labels) else ''
                if re.fullmatch(r'(?:POWER PLAY|PP)\s*\d+\s*MIN',group) and j+1<len(group_labels) and group_labels[j+1]==group and labels[j]=='INICIO' and labels[j+1]=='FIN':
                    powerplay_cols.append((group,j,j+1))
            if card_cols or powerplay_cols:continue
        if not side or not cols:continue
        if re.match(r'^(?:\d+[º°] )?(?:ENTRENADOR|DELEGADO|AUXILIAR)\b',f):
            if len(physical)>1 and physical[1]:out['staff'].append({'side':side,'role':first,'name':physical[1]})
            continue
        shirt=number(cell(row,cols.get('number')))
        name=cell(row,cols.get('name'))
        if shirt is None or not name:continue
        item={'side':side,'teamName':out['teams'].get(side,{}).get('name'),'shirtNumber':shirt,'name':name,'stats':{},'rawFields':{}}
        for k in ('startingFive','goalkeeper','captain','goals','assists',*card_cols):
            idx=cols.get(k,card_cols.get(k))
            if idx is None:continue
            val=cell(row,idx);item['rawFields'][k]=val
            if k=='startingFive' and norm(val) in ('5','X','1','SI','✓'):item['startingFive']=True
            elif k=='goalkeeper' and norm(val)=='P':item['position']='goalkeeper'
            elif k=='captain' and norm(val)=='C':item['captain']=True
            elif k in ('goals','assists','yellowCards','blueCards','redCards'):
                n=number(val)
                if n is not None:item['stats'][k]=n
        if powerplay_cols:
            item['powerPlay']=[{'group':group,'start':cell(row,j),'end':cell(row,k)} for group,j,k in powerplay_cols]
        out['rows'].append(item)
    if not out['layoutDiagnostic'] or not out['rows']:
        # Structural labels only: no license identifiers or raw player/staff text.
        markers=('LOCAL','VISITANTE','APELLIDOS','NOMBRE','RESUMEN PARTIDO','Nº LICENCIA','TARJETAS','POWER PLAY','TPOS MUERTOS')
        out['layoutRows']=[{'row':i,'cells':len(row),'spans':[(c.get('colspan',1),c.get('rowspan',1)) for c in row],
          'markers':[[m for m in markers if re.search(r'(?<!\w)'+re.escape(m)+r'(?!\w)',norm(c.get('text')))] for c in row],
          'expectedTeamCells':[[side for side,name in expected_teams.items() if name and norm(name) in norm(c.get('text'))] for c in row]}
          for i,row in enumerate(tables[0])][:100]
    keys=[(r['side'],r['shirtNumber']) for r in out['rows']]
    out['validated']=bool(out['teams'].get('home',{}).get('name') and out['teams'].get('away',{}).get('name') and {r['side'] for r in out['rows']}=={'home','away'} and len(keys)==len(set(keys)))
    # A discrepancy is reported, not silently corrected (e.g. shootouts).
    out['scoreCheck']={side:{'teamScore':out['teams'].get(side,{}).get('score'),'sumRecordedPlayerGoals':sum(r['stats'].get('goals',0) for r in out['rows'] if r['side']==side)} for side in ('home','away')}
    for check in out['scoreCheck'].values():
        check['matches']=check['teamScore'] is not None and check['teamScore']==check['sumRecordedPlayerGoals']
    return out

def summary_incidents(text,fixture,team_names,observed_at):
    """RFEP may show period and clock on separate lines; preserve event order."""
    period='';blocks=[];current=None
    for line in str(text or '').splitlines():
        v=clean(line)
        if not v:continue
        p=re.fullmatch(r'(?:PERIODO\s*|P)([1-9])',norm(v))
        if p:
            if current:blocks.append(current);current=None
            period='P'+p[1];continue
        stamp=re.fullmatch(r'(?:P([1-9])\s*)?(\d{1,2}:\d{2})',norm(v))
        if stamp:
            if current:blocks.append(current)
            current={'period':'P'+stamp[1] if stamp[1] else period,'matchClock':stamp[2],'lines':[]};continue
        if current:current['lines'].append(v)
    if current:blocks.append(current)
    counts=Counter();out=[]
    for b in blocks:
        if not b['period']:continue
        desc='';event=''
        for v in b['lines']:
            label=norm(v)
            for pattern,kind in [(r'^FALTA DIRECTA\b','directFoul'),(r'^FALTA\b','foul'),(r'^TIEMPO MUERTO\b','timeout'),(r'^PENALTI(?:S)?\b','penalty'),(r'^TARJETA\b','card'),(r'^GOL\b','goal')]:
                if re.match(pattern,label):desc=v;event=kind;break
            if event:break
        if not event:continue
        if event=='goal' and re.search(r'ANUL|NO HAY GOL',norm(desc)):event='disallowedGoal'
        evidence=' '.join(b['lines'])
        teams=[t for t in set(team_names) if t and norm(t) in norm(evidence)]
        team=teams[0] if len(teams)==1 else ''
        player=next((v for v in b['lines'] if re.match(r'^#\s*\d+\b',v)),'')
        score=next((re.sub(r'\s+','',v) for v in b['lines'] if re.fullmatch(r'\d{1,2}\s*[-–:]\s*\d{1,2}',v)),'')
        # A clock and a score can share values; preserve only explicitly displayed score lines.
        sig=(event,b['period'],b['matchClock'],team,player,score)
        counts[sig]+=1
        item={'event':event,'period':b['period'],'matchClock':b['matchClock'],'team':team,'player':player,'score':score,'ordinal':counts[sig],'description':desc,'details':b['lines'],'observedAt':observed_at}
        if event=='card':
            item['cardType']=next((k for label,k in [('AZUL','blue'),('ROJA','red'),('AMARILLA','yellow')] if label in norm(desc)),'')
        item['eventId']=incident_id('2026/2027',fixture,item)
        out.append(item)
    return out
