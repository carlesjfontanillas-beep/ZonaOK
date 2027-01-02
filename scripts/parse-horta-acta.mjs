export function parseHortaActa(text, fixture, sourceUrl, videoUrl, checkedAt) {
  const clean=s=>String(s??'').trim();
  const key=s=>clean(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const lines=String(text).split(/\r?\n/);
  const title=lines.find(l=>/· Fase de grups ·|· Semifinal|· Final|· Partit de posició/i.test(l))?.trim()||'';
  const dateLine=lines.find(l=>/Pista:.*Data:/.test(l))||'';
  const half=lines.find(l=>/\b1a part \d+\s*-\s*\d+/.test(l))||'';
  const resultLine=lines.slice(0,20).find(l=>/^\s*\S.*\s{5,}\d+\s*-\s*\d+\s*$/.test(l));
  const score=resultLine?.match(/(\d+)\s*-\s*(\d+)\s*$/);
  if(!title||!dateLine||!score)throw Error('Capçalera de l’acta no llegida');
  const start=lines.findIndex(l=>l.includes('JUGADORS CONVOCATS'));
  const column=lines[start+1]?.lastIndexOf('DORSAL NOM');
  const headers=lines[start]?.match(/JUGADORS CONVOCATS\s*·\s*(.*?)\s{2,}JUGADORS CONVOCATS\s*·\s*(.*)/);
  if(start<0||column<25||!headers)throw Error('Convocatòria no llegida');
  const names={home:headers[1].trim(),away:headers[2].trim()};
  const sides={home:[],away:[]},staff={home:[],away:[]},staffMode={home:false,away:false};
  const team=(label)=>key(label)===key(names.home)?'home':key(label)===key(names.away)?'away':null;
  const roles=/^(?:P|C|PC|CP)$/;
  const chron=lines.findIndex((l,i)=>i>start&&l.trim()==='CRONOLOGIA');
  if(chron<0)throw Error('Cronologia no llegida');
  for(const line of lines.slice(start+2,chron)){
    for(const side of ['home','away']){
      const chunk=clean(side==='home'?line.slice(0,column):line.slice(column));
      if(!chunk)continue;
      if(chunk==='COS TÈCNIC'){staffMode[side]=true;continue;}
      const parts=chunk.split(/\s{2,}/).map(clean).filter(Boolean);
      if(staffMode[side]){
        if(parts.length<1)continue;
        staff[side].push({name:parts[0],...(parts[1]?{role:parts[1]}:{})});
      }else{
        if(!/^\d+$/.test(parts[0])||!parts[1])throw Error('Dorsal o nom de l’acta no llegit: '+chunk);
        sides[side].push({number:Number(parts[0]),name:parts[1],role:roles.test(parts[2]||'')?parts[2]:''});
      }
    }
  }
  const statStart=lines.findIndex((l,i)=>i>chron&&l.includes('GOLEJADORS')&&l.includes('RESUM'));
  const events=[];
  for(const raw of lines.slice(chron+1,statStart)){
    const parts=raw.trim().split(/\s{2,}/);
    if(!/^\d{2}:\d{2}$/.test(parts[0]))continue;
    const [clock,part,teamLabel,...tail]=parts;
    const side=team(teamLabel), event=parts.at(-1);
    if(!side&&teamLabel!=='Fi de part'&&event!=='Fi de part'&&!/^(Inici|Fi) de/.test(event))throw Error('Equip no verificat: '+raw);
    const number=side&&tail.length>1&&/^\d+$/.test(tail[0])?Number(tail[0]):null;
    const name=number!==null&&tail.length>2?tail[1]:null;
    events.push({part,clock,team:side,type:event,...(number!==null?{number,name}:{})});
  }
  if(statStart<0)throw Error('Resum de l’acta absent');
  const stats=[], scorers=[];
  const statLabels=["Faltes d'equip 1a part","Faltes d'equip 2a part","Targetes blaves","Targetes vermelles","Directes (marcades/llançades)","Penals (marcats/llançats)"];
  const statLines=lines.slice(statStart+1,lines.findIndex((l,i)=>i>statStart&&l.trim()==='OBSERVACIONS'));
  for(const raw of statLines){
    const label=statLabels.find(x=>raw.includes(x));
    let left=raw;
    if(label){
      const offset=raw.indexOf(label);
      const values=raw.slice(offset+label.length).trim().split(/\s{2,}/);
      if(values.length!==2)throw Error('Estadística no llegida '+label);
      stats.push({label,home:values[0],away:values[1]});
      left=raw.slice(0,offset);
    }
    const chunks=left.trim().split(/\s{2,}/);
    if(/^\d+$/.test(chunks[0])&&chunks.length>=4){
      const side=team(chunks[2]);
      if(!side)throw Error('Golejador amb equip no identificat '+left);
      scorers.push({number:+chunks[0],name:chunks[1],team:side,goals:+chunks[3]});
    }
  }
  if(stats.length!==6)throw Error('Estadístiques incompletes '+stats.length);
  for(const side of ['home','away'])for(const player of sides[side])player.goals=scorers.find(p=>p.team===side&&p.number===player.number&&key(p.name)===key(player.name))?.goals??0;
  const obsStart=lines.findIndex(l=>l.trim()==='OBSERVACIONS');
  const observations=obsStart>=0?lines.slice(obsStart+1).find(l=>l.trim())?.trim()||'':null;
  const referees=lines.find(l=>/Àrbitres:/.test(l))?.split('Àrbitres:')[1].trim()||null;
  const periods=[...half.matchAll(/(\d+[a-z] part|Pròrroga)\s+(\d+)\s*-\s*(\d+)/gi)].map(m=>({label:m[1],home:+m[2],away:+m[3]}));
  const actaCode=title.split(' · ').at(-1);
  const [homeScore,awayScore]=score.slice(1).map(Number);
  if(homeScore!==fixture.homeScore||awayScore!==fixture.awayScore)throw Error('Marcador acta no coincideix');
  if(!title.toLowerCase().startsWith(fixture.category.toLowerCase())||!dateLine.includes(fixture.time)||!dateLine.includes(Number(fixture.date.slice(-2))+' de gener del 2027')||!dateLine.includes(fixture.venue.includes('Toda')?'Pista Eduard Toda':'Pista Feliu i Codina'))throw Error('Data, hora o pista no coincideixen');
  const goalSum=side=>scorers.filter(x=>x.team===side).reduce((a,x)=>a+x.goals,0);
  if(goalSum('home')!==homeScore||goalSum('away')!==awayScore)throw Error('Golejadors no quadren amb el marcador');
  return {...fixture,sourceUrl,actaCode,actaAvailable:true,actaRead:true,videoUrl,videoCheckedAt:checkedAt,checkedAt,lineups:sides,staff,events,stats,scorers,periods,observations,referees,sourceTeams:names};
}
