"""WS official report reader, adapted from the HE reader."""
import re
from collections import Counter
from lectors import incident_id, incident_norm

OFFICIAL_TABLES=r"""() => {
 const vis=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const modal=[...document.querySelectorAll('#sidgad-ficha-acta .sidgad-acta-hoja')].filter(e=>/(?:OFFICIAL MATCH REPORT ROLLER HOCKEY|ACTA OFICIAL(?: DE PARTIDO)?(?: DE HOCKEY PATINES)?|ACTA DEL PARTIDO)/i.test(e.textContent||''));
 if(modal.length!==1)return [];
 const txt=e=>String(e?.textContent||'').trim();
 const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').toUpperCase().trim();
 const root=modal[0], title=/^(?:OFFICIAL MATCH REPORT ROLLER HOCKEY|ACTA OFICIAL(?: DE PARTIDO)?(?: DE HOCKEY PATINES)?|ACTA DEL PARTIDO)/i;
 const titleCells=[...root.querySelectorAll('td,th')].filter(c=>!c.querySelector('table')&&title.test(txt(c)));
 if(!titleCells.length)return [];
 // Some official sheets use a header table followed by independent team tables.
 // Walk up to the nearest visible section with the official title and both teams.
 let section=root;
 for(let p=section;p&&root.contains(p);p=p.parentElement){
   section=p;
   const content=norm(txt(p));
   if(/\b(?:HOME|LOCAL)\b/.test(content)&&/\b(?:AWAY|VISITANTE)\b/.test(content)&&/SURNAME|APELLIDOS/.test(content)&&/MATCH SUMMARY|RESUMEN PARTIDO|RESUMEN DEL PARTIDO/.test(content))break;
 }
 // Read leaf rows in document order; avoid counting wrapper cells that contain
 // other tables and duplicate all their player rows.
 const rows=[...section.querySelectorAll('table.sidgad-acta-grid tr')].filter(r=>[...r.cells].length&&![...r.cells].some(c=>c.querySelector('table')));
 return rows.length?[rows.map(r=>[...r.cells].map(c=>({text:txt(c),colspan:c.colSpan||1,rowspan:c.rowSpan||1})))]:[];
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
        heading=re.match(r'^(?:EQUIPO\s+)?(HOME|AWAY|LOCAL|VISITANTE)\b\s*[:\-]?\s*(.*)$',first,re.I)
        if heading:
            side='home' if norm(heading[1]) in ('HOME','LOCAL') else 'away'
            cols=None;card_cols={};powerplay_cols=[];group_labels=[]
            prefix=next(j for j,v in enumerate(physical) if v)
            tail=[heading[2].strip(),*physical[prefix+1:]]
            tail=[v for v in tail if v]
            team_parts=[]
            for v in tail:
                if norm(v).startswith(('TIMEOUTS','TPOS MUERTOS','TIEMPOS MUERTOS')):break
                team_parts.append(v)
            joined=re.split(r'\bTIMEOUTS\b',' '.join(team_parts),maxsplit=1,flags=re.I)[0].strip()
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
                if re.fullmatch(r'TIMEOUTS PERIOD [12]',norm(v)):
                    out['teams'].setdefault(side,{})['timeoutsP'+norm(v)[-1]]=physical[j+1]
            continue
        if f.rstrip(':') in ('MATCH SUMMARY','RESUMEN PARTIDO','RESUMEN DEL PARTIDO'):
            in_periods=True;side=None;cols=None;continue
        if in_periods:
            if f in ('1','2','3','4','PENALTIES','TOTAL'):
                out['periods'].append({'period':first,'score':physical[1] if len(physical)>1 else '', 'fouls':physical[2] if len(physical)>2 else ''})
            continue
        for j,v in enumerate(physical[:-1]):
            metadata_label={'COMPETICION':'COMPETITION','TEMPORADA':'SEASON','FECHA - HORA':'DATE - TIME','FECHA HORA':'DATE - TIME','JORNADA':'ROUND','ARBITRO 1':'REFEREE 1','ARBITRO 2':'REFEREE 2'}.get(norm(v),norm(v))
            if metadata_label in ('COMPETITION','SEASON','VENUE','TOWN','DATE - TIME','ROUND','REFEREE 1','REFEREE 2','ASSISTANT REFEREE','TIMEKEEPER','VENUE DELEGATE','WSE DELEGATE','REPORT DELEGATE','START TIME'):
                out['metadata'][metadata_label]=physical[j+1]
        labels=[norm(v) for v in row]
        if side and any(re.fullmatch(r'(?:SURNAME\s*,?\s*NAME|APELLIDOS\s*,?\s*NOMBRE)',norm(v)) for v in physical) and 'G' in labels and ('A' in labels or 'AS' in labels):
            aliases={'number':('NO.','NO','Nº','NUM'), 'startingFive':('5',),'goalkeeper':('P',),'captain':('C',),'name':('SURNAME, NAME','SURNAME NAME','SURNAME,NAME','APELLIDOS, NOMBRE','APELLIDOS NOMBRE','APELLIDOS,NOMBRE'),'goals':('G',),'assists':('A','AS')}
            cols={}
            for k,options in aliases.items():
                indices=[j for j,v in enumerate(labels) if v in options]
                if len(indices)==1:cols[k]=indices[0]
            out['layoutDiagnostic'].append({'row':i,'kind':'player-header','side':side,'columns':list(cols)})
            card_cols={};powerplay_cols=[];group_labels=labels;header_at=i
            if 'number' not in cols or 'name' not in cols:cols=None
            continue
        if side and cols and i==header_at+1:
            for k,options in {'yellowCards':('Y','YELLOW'),'blueCards':('BLUE',),'redCards':('R','RED')}.items():
                indices=[j for j,v in enumerate(labels) if v in options]
                if len(indices)==1:card_cols[k]=indices[0]
            # Keep each explicit Inicio/Fin pair under its actual group.
            # Do not infer the meaning of repeated columns or blank times.
            for j in range(len(labels)-1):
                group=group_labels[j] if j<len(group_labels) else ''
                if re.fullmatch(r'(?:POWER PLAY|PP)\s*\d+\s*MIN',group) and j+1<len(group_labels) and group_labels[j+1]==group and labels[j]=='START' and labels[j+1]=='END':
                    powerplay_cols.append((group,j,j+1))
            if card_cols or powerplay_cols:continue
        if not side or not cols:continue
        if re.match(r'^(?:COACH|ASSISTANT COACH|TEAM MANAGER|ASSISTANT)\b',f):
            j=next(j for j,v in enumerate(physical) if v)
            if j+1<len(physical) and physical[j+1]:out['staff'].append({'side':side,'role':first,'name':physical[j+1]})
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

