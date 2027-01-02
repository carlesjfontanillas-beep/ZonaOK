/* Amistosos i entrenaments: còpia privada xifrada, separada de les fonts federatives. */
((root)=>{
'use strict';
const KEY='ZONAOK_AMISTOSOS_V1', SCHEMA='zonaok-amistosos-v1', MAX=500, MODE={HC:'cat',HE:'esp',WS:'ws'};
const TRAIN_KEY='ZONAOK_ENTRENAMENTS_V1', TRAIN_SCHEMA='zonaok-entrenaments-v1', TRAIN_PUBLIC='zonaok-entrenaments-publics.json';
const TRAIN_TYPES=['Club o equip','Selecció catalana','Selecció espanyola','Selecció territorial','Tecnificació','Jornada 3x3','Campus','Altres entrenaments'];
// Keep the stored identifiers so existing public and private entries retain their identity.
const TRAIN_LABELS={'Selecció catalana':'FECAPA - Selecció Catalana','Selecció espanyola':'RFEP - Selecció Espanyola','Selecció territorial':'FECAPA - Selecció territorial'};
const trainingLabel=type=>Object.hasOwn(TRAIN_LABELS,type)?TRAIN_LABELS[type]:type;
const publicTrainingMetadata=new Map();
function trainingOfficialMeta(r){
 if(r?.visibility!=='public')return null;
 const m=publicTrainingMetadata.get(r.id);
 if(!m||m.type!==r.type)return null;
 // The federation name and original circular belong to this imported ID.
 // Rescheduling does not erase its territorial classification. Only retain
 // the old category or pending-place label while that field still matches.
 const categoryMatch=r.category===m.seedCategory||r.category===m.canonicalCategory;
 return {...m,categoryLabel:categoryMatch?m.categoryLabel:undefined,venuePending:m.venuePending&&r.venue===m.seedVenue,timePending:m.timePending&&r.allDay===true};
}
const officialTrainingDuration=r=>r.durationMinutes===undefined?trainingOfficialMeta(r)?.durationMinutes??null:r.durationMinutes;
function trainingLogo(r){
 if(!r)return null;
 if(r.type==='Selecció espanyola')return {alt:'RFEP',src:'https://fep.es/img/logo-rfep.png'};
 if(r.type==='Selecció catalana'||r.type==='Selecció territorial'||trainingOfficialMeta(r)?.area?.startsWith('ARC '))return {alt:'FECAPA',src:'https://www.fcpatinatge.cat/wp-content/uploads/2024/10/cropped-logo-footer-192x192.png'};
 return null;
}
const TRAINING_CANONICAL_CATEGORIES=['Prebenjamí','Benjamí','Aleví','Infantil','Juvenil','Júnior','MiniFem','FEM 13','FEM 15','FEM 17','FEM 19','Veterans','Sènior'];
const TRAIN_CATEGORY_SEPARATOR=' · ';
function canonicalTrainingCategory(value){
 const labels=String(value||'').split(TRAIN_CATEGORY_SEPARATOR);
 // The old single-label path remains compatible with existing imported events.
 if(labels.length===1||!labels.every(label=>TRAINING_CANONICAL_CATEGORIES.includes(label)))return TRAINING_CANONICAL_CATEGORIES.includes(value)?value:categoryFamily(value)||'';
 return TRAINING_CANONICAL_CATEGORIES.filter(label=>labels.includes(label)).join(TRAIN_CATEGORY_SEPARATOR);
}
function trainingCategorySelection(record,imported,items){
 const original=imported?.categoryLabel||record?.category||'';
 const labels=imported?.categoryLabel?[original]:original.split(TRAIN_CATEGORY_SEPARATOR).filter(Boolean);
 const selected=[], options=[...items];
 for(const [i,label] of labels.entries()){
   const id=options.find(c=>c.label===label)?.id||'existing-training-category-'+i;
   if(!options.some(c=>c.id===id))options.unshift({id,label});
   selected.push(id);
 }
 return {options,selected};
}
function chosenTrainingCategory(ids,selection,record,imported,isPublic){
 const idsSet=new Set(ids), previous=new Set(selection.selected);
 if(idsSet.size===previous.size&&[...idsSet].every(id=>previous.has(id)))
   return isPublic?canonicalTrainingCategory(record?.category||''):record?.category||'';
 const labels=selection.options.filter(c=>idsSet.has(c.id)).map(c=>c.label);
 let chosen;
 if(isPublic){
   const canonical=labels.flatMap(label=>{
     if(TRAINING_CANONICAL_CATEGORIES.includes(label))return [label];
     const matched=TRAINING_CANONICAL_CATEGORIES.filter(c=>CATEGORY_RULES.find(r=>r[0]===c)?.[1].test(norm(label)));
     if(!matched.length)throw Error('Desmarca la categoria original o tria una categoria de la llista per publicar.');
     return matched;
   });
   chosen=TRAINING_CANONICAL_CATEGORIES.filter(label=>canonical.includes(label)).join(TRAIN_CATEGORY_SEPARATOR);
 }else chosen=labels.join(TRAIN_CATEGORY_SEPARATOR);
 if(chosen.length>100)throw Error('La selecció és massa llarga. Treu alguna categoria.');
 return chosen;
}
const officialTrainingLabel=r=>r?.type==='Campus'?r.campusName:trainingOfficialMeta(r)?.area||trainingLabel(r.type);
const trainingTypeChoices=()=>TRAIN_TYPES.map(id=>({id,label:trainingLabel(id)}));
// A whole training type remains a wildcard, including newly published categories.
const TRAIN_CATEGORY_RULES=[
 ['prebenjami','Prebenjamí',/\b(prebenjami|pb iniciacio)\b/],['benjami','Benjamí',/\bbenjami\b/],['minifem','MiniFem',/\bmini\s?fem\b/],
 ['alevi','Aleví',/\balevi\b/],['sub13','Sub-13',/\bsub\s?13\b/],['fem13','FEM 13',/\bfem\s?13\b/],['infantil','Infantil',/\binfantil\b/],['fem15','FEM 15',/\bfem\s?15\b/],
 ['sub16','Sub-16',/\bsub\s?16\b/],['juvenil','Juvenil',/\bjuvenil\b/],['fem17','FEM 17',/\bfem\s?17\b/],['sub17','Sub-17',/\bsub\s?17\b/],['junior','Júnior',/\bjunior\b/],['fem19','FEM 19',/\bfem\s?19\b/],['sub19','Sub-19',/\bsub\s?19\b/],['sub23','Sub-23',/\bsub\s?23\b/],['senior','Sènior',/\bsenior\b/],['veterans','Veterans',/\bveterans?\b/]
];
const trainingCategoryChoices=()=>[...TRAIN_CATEGORY_RULES.map(([id,label])=>({id,label})),{id:'fem',label:'Femení (edat no indicada)'},{id:'unspecified',label:'Altres / categoria no indicada'}];
function trainingCategories(row){
 // Use the official category label when it is available; preserve the exact
 // group subtitle on the card. Do not infer ages from unnamed group numbers.
 const label=norm(trainingOfficialMeta(row)?.categoryLabel||row?.category||'');
 const found=TRAIN_CATEGORY_RULES.filter(([, ,re])=>re.test(label)).map(([id])=>id);
 return found.length?found:/\b(femeni(?:na)?|fem)\b/.test(label)?['fem']:['unspecified'];
}
const trainingCategoryKey=(type,id)=>type+'|'+id;
// Territorial preferences are independent of age. Missing official territory
// is a separate choice, never inferred from the rink or a group number.
const TRAIN_TERRITORIES=[['barcelona-nord','Barcelona Nord'],['barcelona-sud','Barcelona Sud'],['girona','Girona'],['lleida','Lleida'],['lleida-nord','Lleida Nord'],['tarragona','Tarragona'],['unspecified','No indicada']];
const trainingTerritoryChoices=type=>['Selecció territorial','Tecnificació'].includes(type)?TRAIN_TERRITORIES.map(([id,label])=>({id,label})):[];
const trainingTerritoryKey=(type,id)=>type+'|territory-exclude:'+id;
function trainingTerritory(row){
 const area=norm(trainingOfficialMeta(row)?.area||'').replace(/^arc /,'');
 return TRAIN_TERRITORIES.find(([id,label])=>id!=='unspecified'&&norm(label)===area)?.[0]||'unspecified';
}
// Campus choices use stable IDs and an explicit public/private scope. They
// remain in the existing synced trainingTypes set; no names or private data
// travel in a public request. A per-campus choice overrides legacy wildcards.
const campusChoicePattern=/^Campus\|([pl]):(campus-[a-f0-9-]{36})\|([a-z0-9-]+)$/;
const campusChoiceKey=(scope,id,choice)=>'Campus|'+scope+':'+id+'|'+choice;
function campusChoiceInfo(value){
 const m=typeof value==='string'&&value.match(campusChoicePattern);
 return m&&(['all','none','day-none'].includes(m[3])||(m[3].startsWith('day-')&&isDay(m[3].slice(4)))||trainingCategoryChoices().some(c=>c.id===m[3]))?{scope:m[1],id:m[2],choice:m[3]}:null;
}
function campusChoicesFor(row,picked,scope){
 if(row?.type!=='Campus'||!row.campusId)return [];
 return picked.map(campusChoiceInfo).filter(x=>x&&x.id===row.campusId&&x.scope===scope).map(x=>x.choice);
}
function trainingFavoriteTypes(state){
 const selected=new Set(Array.isArray(state?.trainingTypes)?state.trainingTypes:[]);
 return [...TRAIN_TYPES.flatMap(type=>[
  ...(selected.has(type)?[type]:trainingCategoryChoices().map(c=>trainingCategoryKey(type,c.id)).filter(k=>selected.has(k))),
  ...trainingTerritoryChoices(type).map(c=>trainingTerritoryKey(type,c.id)).filter(k=>selected.has(k))
 ]),...[...selected].filter(x=>campusChoiceInfo(x)).sort()];
}
function campusCategoryFollowed(row,category,picked,scope='p'){
 const overrides=campusChoicesFor(row,picked,scope).filter(c=>!c.startsWith('day-'));
 if(overrides.length)return !overrides.includes('none')&&(overrides.includes('all')||overrides.includes(category));
 // Existing private appointments already appear in the personal agenda.
 if(scope==='l')return true;
 return picked.includes('Campus')||picked.includes(trainingCategoryKey('Campus',category));
}
// Dates refine a campus selection without changing the saved categories.
function campusDateFollowed(row,date,picked,scope='p'){
 const days=campusChoicesFor(row,picked,scope).filter(c=>c.startsWith('day-'));
 return !days.length||(!days.includes('day-none')&&days.includes('day-'+date));
}
function trainingIsFollowed(row,selected,scope='p'){
 const picked=Array.isArray(selected)?selected:trainingFavoriteTypes(selected);
 if(row.type==='Campus')return campusDateFollowed(row,row.date,picked,scope)&&trainingCategories(row).some(c=>campusCategoryFollowed(row,c,picked,scope));
 const category=picked.includes(row.type)||trainingCategories(row).some(c=>picked.includes(trainingCategoryKey(row.type,c)));
 return category&&!picked.includes(trainingTerritoryKey(row.type,trainingTerritory(row)));
}
// Do not hide private ordinary events, or shared invitations, when changing
// favorites. An explicit campus override is just a visibility preference.
function followedTrainingRows(publicRows,ownRows,invited,selected,removed=new Set()){
 const types=trainingFavoriteTypes(selected);
 return withoutDuplicates(publicRows.filter(r=>trainingIsFollowed(r,types)),[...ownRows.filter(r=>r.type!=='Campus'||trainingIsFollowed(r,types,'l')),...invited],trainingKey).filter(r=>!removed.has(r.id));
}
function campusFavoriteCatalog(publicRows,privateRows){
 const groups=new Map();
 for(const [scope,rows] of [['p',publicRows],['l',privateRows]])for(const r of rows){
   if(r.type!=='Campus'||!r.campusId||!r.campusName)continue;
   const key=scope+':'+r.campusId;
   if(!groups.has(key))groups.set(key,{scope,id:r.campusId,name:r.campusName,startDate:r.date,endDate:r.date,categoryIds:new Set(),dates:new Set()});
   const g=groups.get(key);if(r.date<g.startDate)g.startDate=r.date;if(r.date>g.endDate)g.endDate=r.date;
   if(isDay(r.date))g.dates.add(r.date);
   for(const c of trainingCategories(r))g.categoryIds.add(c);
 }
 return [...groups.values()].map(({categoryIds,dates,...g})=>({...g,dates:[...dates].sort(),categories:trainingCategoryChoices().filter(c=>categoryIds.has(c.id))})).sort((a,b)=>b.startDate.localeCompare(a.startDate)||a.name.localeCompare(b.name,'ca',{sensitivity:'base'}));
}
const text=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
const norm=s=>text(s,240).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const pad=n=>String(n).padStart(2,'0');
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const localNow=(d=new Date())=>fmt.format(d).replace(' ','T');
const shortDay=new Intl.DateTimeFormat('ca-ES',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'});
const longDate=new Intl.DateTimeFormat('ca-ES',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short',year:'numeric'});
function dayShift(day,n){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function isDay(day){try{return /^20\d{2}-\d{2}-\d{2}$/.test(day)&&dayShift(day,0)===day;}catch{return false;}}
function validSide(side){
 const name=text(side?.name,120), category=text(side?.category,100), scope=side?.scope;
 if(!norm(name)||!norm(category)||!Object.hasOwn(MODE,scope))return null;
 return {name,category,scope};
}
const teamKey=t=>[t.scope,norm(t.category),norm(t.name)].join('|');
const fixtureKey=r=>[teamKey(r.home),teamKey(r.away),r.date,r.time,norm(r.category)].join('|');
const ENTRY_COLORS={default:'Per defecte',blue:'Blau cel',green:'Verd',purple:'Lila',rose:'Rosa',amber:'Ambre',slate:'Gris'};
const FRIENDLY_DEFAULT_COLOR='#444444', CAMPUS_DEFAULT_COLOR='#ede1fc';
const TOURNAMENT_COLOR='#e5b34d',OK3X3_COLOR='#f39142';
const TOURNAMENT_HORTA='vi-nadal-horta-2027';
const OK3X3_PROGRAM_ID='copa-ok-3x3-2027';
const loadTournamentCatalog=()=>import('./zonaok-torneigs-publics.js?v=20261227-horta-feed1').then(m=>m.ZonaOKLoadPublicTournaments());
const canonicalTournamentIds=new Set();
const isOK3X3=r=>r?.tournament?.kind==='ok3x3';
const entryType=r=>isOK3X3(r)?'3x3':r.tournament?'Torneig':'Amistós';
function rosterPlayerKey(value,scope){
 const m=/^(?:(HC|HE|WS):)?([1-9]\d{0,15})$/.exec(String(value??''));
 return m&&/^(HC|HE|WS)$/.test(scope)&&(!m[1]||m[1]===scope)?scope+':'+m[2]:'';
}
function ok3x3Roster(category,name){
 const members=Object.hasOwn(category.rosters||{},name)?category.rosters[name]:null;
 if(!Array.isArray(members))return [];
 return members.slice(0,32).map(p=>({playerId:rosterPlayerKey(p?.id,p?.scope),name:text(p?.name,120),club:text(p?.club,120),scope:p?.scope})).filter(p=>p.name);
}
const ok3x3PlayerSide=(row,side,scope,id)=>{
 const key=rosterPlayerKey(id,scope);
 return !!key&&(row[side]?.roster||[]).some(p=>p.playerId===key);
};
function playerFavoritesOK3x3(state,read){
 const ids=new Set(Object.values(state.playerIds||{}).map(v=>{const s=String(v??'');return rosterPlayerKey(s,s.includes(':')?s.split(':')[0]:'HC')}).filter(Boolean));
 for(const [key,scope] of [['zonaok.jugadors.preferences.v1','HC'],['ZONAOK_HE_JUGADORS_FAVORITS_V1','HE'],['ZONAOK_WS_JUGADORS_FAVORITS_V1','WS']]){
  try{const p=JSON.parse(read(key)||'[]'),list=Array.isArray(p)?p:p?.favorites;
   if(Array.isArray(list))for(const id of list){const s=String(id);const k=rosterPlayerKey(s,s.includes(':')?s.split(':')[0]:scope);if(k)ids.add(k);}
  }catch{}
 }
 return ids;
}
const labelTime=r=>r.time||(r.tournament?'Hora pendent':'');
const teamAlias=s=>norm(s).replace(/^(?:fc barcelona|bar|fcb)$/,'barca')
 .replace(/^(?:club pati |cp )?sant celoni(?= |$)|^cpsc(?= |$)/,'sant celoni');
const FAVORITES_KEY='ZONAOK_FAVORITS_V1';
const GLOBAL_FEDERATION_KEY='ZONAOK_FEDERACIO_V1';
function showOrganizedEvents(client){
 // Only the global selector controls event visibility. A player's or
 // participant's federation identifies their team, not the event source.
 const global=client?.ZonaOKFederacions?.mode;
 if(global)return global==='all';
 try{
  const saved=client?.localStorage?.getItem(GLOBAL_FEDERATION_KEY)||client?.localStorage?.getItem('ZONAOK_FEDERACIO_ADMIN_V1');
  return !['cat','esp','ws'].includes(saved);
 }catch{return true;}
}
const selectionList=x=>Array.isArray(x)?x.filter(v=>typeof v==='string'&&v.trim()):[];
const matchCategoryKey=v=>norm(v).replace(/\bfase\s*(\d+)/g,'fase $1');
function isProgramFavorite(row,prefs){
 const t=row?.tournament;
 return !!t&&row.visibility==='public'&&Array.isArray(prefs?.programs)&&prefs.programs.some(p=>
   p?.programId===t.id&&!p.teamName&&(p.categoryId===null||p.categoryId===t.categoryId));
}
// Explicit tournament picks are more specific than general club/team filters.
function programCategoryAllowed(row,prefs){
 const t=row?.tournament;
 if(!t||!Array.isArray(prefs?.programs))return true;
 const selections=prefs.programs.filter(p=>p?.programId===t.id&&(p.categoryId===null||typeof p.categoryId==='string'&&p.categoryId.trim()));
 return !selections.length||selections.some(p=>p.categoryId===null||p.categoryId===t.categoryId);
}
function programTeamSelections(row,prefs){
 const t=row?.tournament;
 return t&&Array.isArray(prefs?.programs)?prefs.programs.filter(p=>p?.programId===t.id&&p.categoryId===t.categoryId&&typeof p.teamName==='string'&&p.teamName.trim()):[];
}
function programTeamMatches(row,team,prefs){
 const name=teamAlias(team?.tournamentName||team?.name);
 return !!name&&programTeamSelections(row,prefs).some(p=>teamAlias(p.teamName)===name);
}
function selectionCanFollowCandidate(row,t,state={},clubMatch){
 if(!programCategoryAllowed(row,state))return false;
 if(programTeamSelections(row,state).length)return programTeamMatches(row,t,state);
 // Apply the same club aliases, TEAM legacy IDs and category checks to
 // hypothetical entrants as to confirmed entrants. Whole-program favorites
 // are deliberately not a match for a particular team.
 return tournamentFollowed(withoutOpponent(row,t,'home'),{...state,programs:[],categories:[],competitions:[]},clubMatch);
}
function bracketForAudience(row,now,match){
 const t=row?.tournament;
 if(!t?.bracket||!row.time||row.date+'T'+row.time<now||(t.homeResolved&&t.awayResolved))return null;
 const sides=['home','away'];
 if(sides.some(key=>t[key+'Resolved']&&match(row[key],key)))return {status:'opponent',reasons:[]};
 const hits=sides.flatMap(key=>(t.candidates?.[key]||[]).filter(x=> match(x.team,key)));
 if(!hits.length)return null;
 return {status:'possible',reasons:[...new Set(hits.map(x=>x.reason))],sides:sides.filter(key=>(t.candidates?.[key]||[]).some(x=>match(x.team,key)))};
}
const withoutOpponent=(r,t,key)=>({...r,home:key==='home'?t:{name:'',category:'',scope:''},away:key==='away'?t:{name:'',category:'',scope:''}});
function bracketCard(r,info,selected){
 return info?{...r,bracketDisplay:info,...(selected?{colorCandidateTeams:['home','away'].flatMap(side=>(r.tournament?.candidates?.[side]||[]).filter(x=>programTeamMatches(r,x.team,selected)).map(x=>x.team.tournamentName||x.team.name))}:{})}:r;
}
const tournamentAudienceKey=r=>r.tournament?.id+'|'+r.tournament?.categoryId;
function personalTournamentSide(r,match){
 return ['home','away'].some(side=>(!r.tournament?.bracket||r.tournament[side+'Resolved'])&&match(r[side],side));
}
function personalTournamentRows(rows,now,selected,clubMatch){
 const participants=new Set(),match=r=>(t)=>selectionCanFollowCandidate(r,t,selected,clubMatch);
 // Group fixtures remain available even after the group has finished. They
 // identify the followed entrants independently of the remaining bracket.
 for(const r of rows){
  if(!r.tournament)continue;
  const matches=match(r);
  if(personalTournamentSide(r,matches)||['home','away'].some(side=>(r.tournament.candidates?.[side]||[]).some(x=>matches(x.team))))participants.add(tournamentAudienceKey(r));
 }
 return rows.flatMap(r=>{
  if(!r.tournament)return [r];
  if(!programCategoryAllowed(r,selected))return [];
  const matches=match(r),info=bracketForAudience(r,now,matches);
  // An explicit choice of the whole tournament/category means all fixtures.
  if(isProgramFavorite(r,selected))return [bracketCard(r,info,selected)];
  // Selecting individual entrants narrows every fixture of that category,
  // even when a wider club preference is also saved.
  if(programTeamSelections(r,selected).length)return info||personalTournamentSide(r,matches)?[bracketCard(r,info,selected)]:[];
  if(r.tournament.bracket&&participants.has(tournamentAudienceKey(r))){
   // In a personal list the program favorite must not reintroduce a match
   // which none of the followed entrants can reach.
   if(!info&&!personalTournamentSide(r,matches))return [];
   return [bracketCard(r,info,selected)];
  }
  return info||tournamentFollowed(r,selected,clubMatch)?[bracketCard(r,info,selected)]:[];
 });
}
const bracketLabel=r=>r.bracketDisplay?.status==='opponent'?'Rival pendent':r.bracketDisplay?.status==='possible'?'Possible · pendent de resultats':'Equips pendents';
const provisionalBracket=r=>!!r.tournament?.bracket&&!r.tournament.finished&&(!r.tournament.homeResolved||!r.tournament.awayResolved);
function tournamentFollowed(row,prefs={},clubMatch){
 if(!row?.tournament)return true;
 const state=prefs||{};
 if(!programCategoryAllowed(row,state))return false;
 if(isProgramFavorite(row,state))return true;
 if(programTeamSelections(row,state).length)return ['home','away'].some(side=>(!row.tournament.bracket||row.tournament[side+'Resolved'])&&programTeamMatches(row,row[side],state));
 const sides=[row.home,row.away].filter(t=>t?.name&&
  !/^(?:local per confirmar|visitant per confirmar|\d+[a-z]* del grup|guanyador |perdedor )/.test(norm(t.name)));
 const linked=t=>t.catalog||t;
 const knownCategory=v=>matchCategoryKey(v);
 const cardCategory=knownCategory(row.category);
 const qualifiers=[cardCategory,...sides.map(t=>knownCategory(linked(t).category))].filter(Boolean);
 const tournamentKeys=[row.tournament.id,row.tournament.name].map(knownCategory).filter(Boolean);
 if([...selectionList(state.categories),...selectionList(state.competitions)].some(value=>{
   const k=knownCategory(value);
   return !!k&&(tournamentKeys.includes(k)||qualifiers.some(c=>c===k||c.startsWith(k+' ')));
 }))return true;
 if(isOK3X3(row))return sides.some(t=>(t.roster||[]).some(p=>state.rosterFavorites?.has?.(p.playerId)));
 const clubKey=v=>teamAlias(v).replace(/^(?:club pati |club hoquei |hoquei club |cp |hc |ch )/,'').replace(/(?: [a-f])+$/,'').trim()
   .replace(/^(?:ue horta|unio esportiva d horta|unio esportiva horta)(?= |$)/,'horta');
 if(selectionList(state.clubs).some(club=>sides.some(t=>{
   const k=clubKey(club),side=clubKey(t.catalog?.club||linked(t).name);
   return !!k&&(side===k||side.startsWith(k+' ')||(typeof clubMatch==='function'&&clubMatch(t,club)));
 })))return true;
 return selectionList(state.teams).some(id=>{
   const [kind,name,...pieces]=id.split('|');
   if(!name||!pieces.length)return false;
   const scope=/^(hc|he|ws)$/i.test(kind)?kind.toUpperCase():null;
   const wanted=knownCategory(pieces.join('|'));
   const names=[teamAlias(name),teamAlias(state.teamNames?.[id])].filter(Boolean);
   return !!wanted&&sides.some(t=>{
     const item=linked(t),side=knownCategory(item.category||row.category);
     const generic=knownCategory(categoryFamily(item.category||row.category));
     return (!scope||scope===item.scope)&&names.includes(teamAlias(item.name))&&
      (side===wanted||(!t.catalog&&side===generic&&wanted.startsWith(side+' ')));
   });
 });
}
// These stable IDs bind public scores to the tournament, never to an unrelated friendly.
const reservedTournamentMatch=id=>typeof id==='string'&&id.startsWith('torneig-');
function matchingPublishedTournamentScore(r,f,home,away,category){
 return legitScore(r)&&(f.canonicalSchedule?.date===true||r.date===f.date)&&(f.canonicalSchedule?.time===true||r.time===f.time)&&norm(r.category)===norm(category)&&
  r.home?.scope==='HC'&&r.away?.scope==='HC'&&teamAlias(r.home.name)===teamAlias(home)&&teamAlias(r.away.name)===teamAlias(away);
}
const bracketRank=/^@([AB])([1-9]\d*)$/;
const bracketPredecessor=/^@(guany|perd):(.+)$/;
function reachableGroupRanks(names,done,remaining,points){
 const scores=new Map(names.map(name=>[teamAlias(name),0]));
 for(const [h,a,hs,as] of done){
  scores.set(h,scores.get(h)+(hs===as?points.draw:hs>as?points.win:points.loss));
  scores.set(a,scores.get(a)+(hs===as?points.draw:as>hs?points.win:points.loss));
 }
 const options=names.map(()=>new Set());
 const record=()=>{for(const t of names){
  const n=scores.get(teamAlias(t)),other=[...scores.values()];
  const first=1+other.filter(x=>x>n).length,last=other.filter(x=>x>=n).length;
  for(let i=first;i<=last;i++)options[i-1].add(t);
 }};
 // Before the group starts every entrant can obtain every position. For
 // unusually large partially played groups prefer no provisional claims.
 if(!done.length)return names.map(()=>new Set(names));
 if(remaining.length>9)return null;
 const explore=i=>{
  if(i>=remaining.length){record();return;}
  const [h,a]=remaining[i],hs=scores.get(h),as=scores.get(a);
  for(const [x,y] of [[points.win,points.loss],[points.draw,points.draw],[points.loss,points.win]]){
   scores.set(h,hs+x);scores.set(a,as+y);explore(i+1);
  }
  scores.set(h,hs);scores.set(a,as);
 };
 explore(0);return options;
}
const bracketScore=f=>legitScore(f)&&(!(f.detail?.events||f.matchLog)?.some(e=>friendlyPhase(e.kind))||latestFriendlyPhase(f.detail?.events||f.matchLog)?.kind==='final');
const legitScore=f=>Number.isInteger(f?.homeScore)&&Number.isInteger(f?.awayScore)&&f.homeScore>=0&&f.homeScore<=99&&f.awayScore>=0&&f.awayScore<=99;
function tournamentMatchId(t,c,f){
 if(t===TOURNAMENT_HORTA&&/^amistos-horta-[a-z0-9-]+$/.test(f))return f;
 let hash=2166136261;
 for(const ch of JSON.stringify([t,c,f]))hash=Math.imul(hash^ch.charCodeAt(0),16777619);
 return 'torneig-'+t.slice(0,30)+'-'+(hash>>>0).toString(36);
}
function tournamentPlaceholder(ref,side){
 const a=/^@([AB])([1-9]\d*)$/.exec(ref||'');
 if(a)return a[2]+(['','r','n','r','t'][Number(a[2])]||'è')+' del grup '+a[1];
 const b=/^@(guany|perd):(.+)$/.exec(ref||'');
 return b?(b[1]==='guany'?'Guanyador ':'Perdedor ')+b[2].split('-').at(-1).toUpperCase():
  side==='home'?'Local per confirmar':'Visitant per confirmar';
}
function tournamentTeamRef(links,id,category,raw){
 if(!raw||links?.schema!=='zonaok-torneig-equips-v1')return null;
 const bucket=links.tournaments?.[id]?.[category];
 const item=bucket&&Object.hasOwn(bucket,raw)?bucket[raw]:null;
 if(!item||!norm(item.name)||!norm(item.category)||!['HC','HE','WS'].includes(item.scope))return null;
 return {name:text(item.name,120),category:text(item.category,100),scope:item.scope,
  ...(norm(item.club)?{club:text(item.club,120)}:{}),
  ...(/^\d{1,12}$/.test(String(item.teamId||''))?{teamId:String(item.teamId)}:{})};
}
function tournamentDisplayName(name,ref){
 // Categories have their own badge; use the verified catalogue name as-is.
 return ref?.name||name;
}
// A verified publication replaces the official static starter under the
// same id. Static fetch completion order cannot overwrite public edits.
function createOK3X3Overlay(programs){
 let fallback=null,active=false;
 const valid=p=>p?.id===OK3X3_PROGRAM_ID&&p.kind==='ok3x3'&&Array.isArray(p.categories)&&p.categories.every(c=>c&&Array.isArray(c.fixtures));
 return {
   fallback(p){if(!valid(p))return false;fallback=p;if(!active)programs.set(OK3X3_PROGRAM_ID,p);return true;},
   publication(p){if(!valid(p))return false;active=true;programs.set(OK3X3_PROGRAM_ID,{...p,cardColors:{...(fallback?.cardColors||{}),...(p.cardColors||{})}});return true;},
   missingFromRegistry(){if(!active)return;active=false;if(fallback)programs.set(OK3X3_PROGRAM_ID,fallback);else programs.delete(OK3X3_PROGRAM_ID);}
 };
}
function tournamentProjection(programs,published=[],local=[],hortaResults=null,removed=new Set(),teamLinks=null) {
 const byId=new Map(published.filter(r=>!removed.has(r.id)).map(r=>[r.id,r]));
 const device=new Map(local.map(r=>[r.id,r]));
 const projection=[], bound=new Set();
 const official=new Map((hortaResults?.rows||[]).filter(legitScore).map(r=>[r.id,r]));
 for(const p of programs){
  if(!/^[a-z0-9][a-z0-9-]{0,59}$/.test(p?.id)||!text(p.name,120)||!Array.isArray(p.categories))continue;
  const horta=p.id===TOURNAMENT_HORTA;
  for(const c of p.categories){
   if(!text(c?.id,60)||!norm(c.label)||!Array.isArray(c.fixtures))continue;
   const lookup=new Map(c.fixtures.map(f=>[f.id,f]));
   const ranks={},rankOptions={};
   for(const g of ['A','B']){
    const teams=c.groups?.[g]||[],given=(horta?hortaResults?.ranks?.[c.id]?.[g]:null)||c.ranks?.[g];
    if(teams.length>1&&given?.length===teams.length&&teams.every(t=>given.filter(y=>teamAlias(t)===teamAlias(y)).length===1)){ranks[g]=given;continue;}
    const points=c.points,group=c.fixtures.filter(f=>f.phase==='Grup '+g),totals=new Map(teams.map(t=>[teamAlias(t),0])),pairs=new Set(),doneGames=[],remaining=[];
    if(teams.length<2||totals.size!==teams.length)continue;
    if(!points||!(points.directWin===1||['win','draw','loss'].every(k=>Number.isFinite(points[k])))||group.length!==teams.length*(teams.length-1)/2)continue;
    let valid=true;
    for(const f of group){
     const key=tournamentMatchId(p.id,c.id,f.id),publishedGroup=horta&&/^amistos-horta-/.test(key)?byId.get(key):null;
     const clip=byId.get(key);
     const verified=matchingPublishedTournamentScore(clip,f,f.home,f.away,c.label)?clip:null;
     const r=f.confirmedScore===true&&legitScore(f)?f:(horta?official.get(f.id):null)||(legitScore(publishedGroup)?publishedGroup:verified||device.get(key))||f;
     const h=teamAlias(f.home),a=teamAlias(f.away),pair=[h,a].sort().join('|');
     const rn=x=>typeof x==='string'?x:x?.name;
     if(!totals.has(h)||!totals.has(a)||h===a||pairs.has(pair)){valid=false;break;}
     pairs.add(pair);
     if(!bracketScore(r)||r.home&&h!==teamAlias(rn(r.home))||r.away&&a!==teamAlias(rn(r.away))){remaining.push([h,a]);continue;}
     if(points.directWin===1){
      if(r.confirmedScore!==true||![r.homePoints,r.awayPoints].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=4)){remaining.push([h,a]);continue;}
      totals.set(h,totals.get(h)+r.homePoints);totals.set(a,totals.get(a)+r.awayPoints);
     }else{
      doneGames.push([h,a,r.homeScore,r.awayScore]);
      totals.set(h,totals.get(h)+(r.homeScore===r.awayScore?points.draw:r.homeScore>r.awayScore?points.win:points.loss));
      totals.set(a,totals.get(a)+(r.homeScore===r.awayScore?points.draw:r.awayScore>r.homeScore?points.win:points.loss));
     }
    }
    if(valid){
     if(points.directWin===1){
      rankOptions[g]=teams.map(()=>new Set());
      if(remaining.length)rankOptions[g]=teams.map(()=>new Set(teams));
      else for(const t of teams){
       const n=totals.get(teamAlias(t)),other=[...totals.values()];
       const first=1+other.filter(x=>x>n).length,last=other.filter(x=>x>=n).length;
       for(let i=first;i<=last;i++)rankOptions[g][i-1].add(t);
      }
     }else rankOptions[g]=reachableGroupRanks(teams,doneGames,remaining,points);
     // A rank is confirmed only when every possible remaining points
     // outcome assigns the same team. Ties stay open until a confirmed rank.
     if(rankOptions[g])ranks[g]=rankOptions[g].map(options=>options.size===1?[...options][0]:null);
    }
   }
   const done=new Map(),resolving=new Set();
   function resolve(f){
    if(!f||typeof f.id!=='string')return null;
    if(done.has(f.id))return done.get(f.id);
    if(resolving.has(f.id))return null;
    resolving.add(f.id);
    const id=tournamentMatchId(p.id,c.id,f.id),existing=horta&&/^amistos-horta-/.test(id)?byId.get(id):null, savedCopy=(!existing&&device.get(id))||null;
    const refs={};
    const team=(ref,side)=>{
     if(typeof ref!=='string'||!ref.trim()){refs[side]=tournamentPlaceholder(null,side);return {name:refs[side],category:c.label,scope:'HC'};}
     if(!ref.startsWith('@'))return {name:ref,category:c.label,scope:'HC'};
     const rank=bracketRank.exec(ref),pred=bracketPredecessor.exec(ref);
     const named=rank?ranks[rank[1]]?.[Number(rank[2])-1]:pred?resolve(lookup.get(pred[2]))?.[pred[1]==='guany'?'winner':'loser']:null;
     if(!named)refs[side]=tournamentPlaceholder(ref,side);
     return {name:named||refs[side],category:c.label,scope:'HC'};
    };
    const h=team(f.home,'home'),a=team(f.away,'away');
    // A device's old score copy cannot replace the shared programme's
    // identity or move a published match out of its favourite's week.
    // Keep annotations only for the same resolved fixture; never erase them.
    const copyMatches=savedCopy&&teamAlias(savedCopy.home?.name)===teamAlias(h.name)&&
     teamAlias(savedCopy.away?.name)===teamAlias(a.name)&&(!f.date||savedCopy.date===f.date)&&
     (!f.time||savedCopy.time===f.time);
    const privateCopy=copyMatches?savedCopy:null;
    const basis=existing||privateCopy;
    const named=(raw,stored,computed)=>typeof raw==='string'&&raw.startsWith('@')?computed:stored||computed;
    const resolvedHome=named(f.home,basis?.home,h),resolvedAway=named(f.away,basis?.away,a);
    const canResolve=(!refs.home||!f.home?.startsWith('@')&&!!basis?.home)&&(!refs.away||!f.away?.startsWith('@')&&!!basis?.away)&&teamAlias(resolvedHome.name)!==teamAlias(resolvedAway.name);
    const both=(home,away)=>teamAlias(home)===teamAlias(resolvedHome.name)&&teamAlias(away)===teamAlias(resolvedAway.name);
    const off=horta?official.get(f.id):null;
    const publishedScore=matchingPublishedTournamentScore(byId.get(id),f,resolvedHome.name,resolvedAway.name,c.label)?byId.get(id):null;
    const basisMatches=basis&&both(basis.home?.name,basis.away?.name);
    const result=!canResolve?null:f.confirmedScore===true&&legitScore(f)&&both(f.home,f.away)?f:legitScore(off)&&both(off.home,off.away)?off:
      publishedScore|| (legitScore(basis)&&basisMatches?basis:
      legitScore(f)&&(!f.lockedSides||both(f.lockedSides.home,f.lockedSides.away))?f:null);
    const sameLocal=canResolve&&result&&device.get(id),manualWinner=sameLocal&&both(sameLocal.home?.name,sameLocal.away?.name)&&sameLocal.homeScore===result.homeScore&&sameLocal.awayScore===result.awayScore?sameLocal.tournamentWinner:null;
    const finished=!!result&&bracketScore(result)&&(result!==basis||!sameLocal||!sameLocal.matchLog?.some(e=>friendlyPhase(e.kind))||latestFriendlyPhase(sameLocal.matchLog)?.kind==='final');
    const outcome=finished?(result.homeScore>result.awayScore?'home':result.homeScore<result.awayScore?'away':result.winner||result.detail?.winner||manualWinner):null;
    const venue=horta&&f.venue&&!f.canonicalSchedule?.venue?'CEM Horta · '+f.venue:(f.venue||p.location||'');
    const catalogTeam=(side,raw)=>{
     const tournamentName=typeof raw==='string'&&!raw.startsWith('@')?raw:side.name;
     side={...side,tournamentName};
     if(['ok3x3','ok4x4'].includes(p.kind)){const {catalog:_catalog,...personal}=side;return {...personal,roster:ok3x3Roster(c,tournamentName)};}
     const ref=tournamentTeamRef(teamLinks,p.id,c.id,side.name)||
      (!String(raw||'').startsWith('@')?tournamentTeamRef(teamLinks,p.id,c.id,raw):null);
     return ref?{...side,catalog:ref}:side;
    };
    const candidateSides={};
    const sideOptions=(raw,side)=>{
     if(!refs[side]||typeof raw!=='string')return [];
     const rank=bracketRank.exec(raw),pred=bracketPredecessor.exec(raw);
     if(rank){
      const pos=Number(rank[2]),names=c.groups?.[rank[1]];
      if(!Array.isArray(names)||pos>names.length)return [];
      const allowed=rankOptions[rank[1]]?.[pos-1];
      // When enumeration is too large, keep entrants conservatively possible.
      const ord=pos===1?'1r':pos===2?'2n':pos===3?'3r':pos+'è';
      return [...(allowed||names)].map(name=>({team:catalogTeam({name,category:c.label,scope:'HC'},name),reason:'Si acaba '+ord+' del grup '+rank[1]}));
     }
     if(!pred)return [];
     const prior=resolve(lookup.get(pred[2]));
     if(!prior)return [];
     // A real outcome takes precedence. If the decisive result is not yet
     // known, only sides that can reach the actual upstream fixture qualify.
     const candidates=[];
     for(const key of ['home','away']){
      if(prior.tournament[key+'Resolved'])candidates.push(prior[key]);
      else candidates.push(...(prior.tournament.candidates?.[key]||[]).map(x=>x.team));
     }
     const phase=String(prior.tournament.phase||'').trim();
     const path=norm(phase).replace(/\s+\d+$/,'');
     const stage=path==='semifinal'?'la semifinal':path==='quarts de final'?'els quarts de final':phase?'el partit «'+phase+'»':'el partit anterior';
     const reason=(pred[1]==='guany'?'Si guanya ':'Si perd ')+stage;
     return [...new Map(candidates.map(t=>[teamAlias(t.name),t])).values()].map(team=>({team,reason}));
    };
    for(const [key,raw,other] of [['home',f.home,'away'],['away',f.away,'home']]){
     const otherTeam=other==='home'?resolvedHome:resolvedAway;
     candidateSides[key]=sideOptions(raw,key).filter(x=>refs[other]||teamAlias(otherTeam.name)!==teamAlias(x.team.name));
    }
    const bracket=bracketRank.test(f.home)||bracketRank.test(f.away)||bracketPredecessor.test(f.home)||bracketPredecessor.test(f.away);
    const row={...basis,id,category:basis?.category||c.label,home:catalogTeam(resolvedHome,f.home),away:catalogTeam(resolvedAway,f.away),
      date:f.canonicalSchedule?.date?f.date:basis?.date||f.date,time:(f.canonicalSchedule?.time?f.time:basis?.time||f.time)||'',venue:f.canonicalSchedule?.venue?venue:basis?.venue??venue,homeScore:result?.homeScore??null,awayScore:result?.awayScore??null,
      ...(basisMatches?{}:{playerStats:undefined,matchLog:undefined,detail:undefined}),tournamentWinner:manualWinner||undefined,
      visibility:'public',tournament:{id:p.id,name:p.name,...(['ok3x3','ok4x4'].includes(p.kind)?{kind:p.kind}:{}),phase:text(f.phase,80),categoryId:c.id,fixtureId:f.id,cardColors:p.cardColors||{},shared:!!existing,publicScore:!!publishedScore||!!off&&result===off||result===f&&f.confirmedScore===true,officialScore:!!off&&result===off||result===f&&f.confirmedScore===true,localEdit:!!privateCopy&&!publishedScore,pending:!canResolve||!(f.canonicalSchedule?.time?f.time:basis?.time||f.time),
        homeResolved:!refs.home||!!basis&&!f.home?.startsWith('@'),awayResolved:!refs.away||!!basis&&!f.away?.startsWith('@'),finished,...(bracket?{bracket:true,candidates:candidateSides}:{})},
      winner:outcome==='home'?resolvedHome.name:outcome==='away'?resolvedAway.name:null,
      loser:outcome==='home'?resolvedAway.name:outcome==='away'?resolvedHome.name:null};
    resolving.delete(f.id);done.set(f.id,row);return row;
   }
   for(const f of c.fixtures){
    if(!isDay(f?.date)||(!f.home&&!f.away&&f.phase==='Grup únic'))continue;
    const row=resolve(f);if(!row||bound.has(row.id))continue;
    bound.add(row.id);
    projection.push(row);
   }
  }
 }
 return [...published.filter(r=>!bound.has(r.id)&&!removed.has(r.id)&&!reservedTournamentMatch(r.id)),...projection];
}

function tournamentScoreSnapshot(rows){
 return rows.filter(r=>r.tournament).map(r=>({category:r.tournament.categoryId,id:r.tournament.fixtureId,
   home:r.tournament.homeResolved?r.home.name:null,away:r.tournament.awayResolved?r.away.name:null,
   date:r.date,time:r.time,venue:r.venue,homeScore:r.homeScore,awayScore:r.awayScore,winner:r.winner,finished:r.tournament.finished}));
}
function tournamentPublicScoreRow(record,row,canonical){
 if(!canonical?.tournament||canonical.tournament.pending||
    !sameFriendlyFixture(record,canonical)||!sameFriendlyFixture(row,canonical))throw Error('El partit ha de tenir els dos equips i l’horari confirmats al programa públic. Publica primer els marcadors dels grups, si en falten.');
 if(!bracketScore(row))throw Error('Introdueix els dos gols i, si has registrat l’inici del partit, marca’l com a finalitzat.');
 // Only send public fixture facts and the numeric score; never notes, names of players or local overrides.
 if(canonical.tournament.officialScore&&!sameFriendlyScore(canonical,row))throw Error('El marcador oficial del torneig no es pot substituir per un d’anotat.');
 const {id,category,home,away,venue,date,time}=canonical;
 return {id,category,home,away,venue,date,time,homeScore:row.homeScore,awayScore:row.awayScore,
  ...(canonical.cardColor?{cardColor:canonical.cardColor}:{}),...(canonical.durationMinutes?{durationMinutes:canonical.durationMinutes}:{})};
}
async function confirmTournamentPublicScore(fetcher,expected,url=friendlyWriteUrl){
 const response=await fetcher(url,{cache:'no-store',credentials:'omit'});
 if(!response.ok)throw Error('No s’ha pogut comprovar el registre públic. Torna-ho a provar.');
 const packet=await response.json();
 if(packet.schema!==SCHEMA||!Array.isArray(packet.rows))throw Error('No s’ha pogut comprovar el registre públic. Torna-ho a provar.');
 const real=packet.rows.find(x=>x.id===expected.id);
 return sameFriendlyFixture(real,expected)&&sameFriendlyScore(real,expected);
}

const entryColor=(row)=>row.cardColor&&row.cardColor!=='default'?row.cardColor:row.type==='Campus'?CAMPUS_DEFAULT_COLOR:row.kind==='training'?'default':isOK3X3(row)?OK3X3_COLOR:row.tournament?TOURNAMENT_COLOR:FRIENDLY_DEFAULT_COLOR;
const ENTRY_COLOR_HEX=/^#[0-9a-f]{6}$/i;
// Public card colours come from the tournament record, with no device override.
const tournamentColorKey=(id,categoryId='',fixtureId='',team='')=>JSON.stringify([id,categoryId,fixtureId,team?teamAlias(team):'']);
function publicTournamentColor(row,colors=row?.tournament?.cardColors||{}){
 const t=row?.tournament;if(!t?.id)return '';
 const get=(category='',fixture='',team='')=>colors[tournamentColorKey(t.id,category,fixture,team)]||'';
 const specific=get(t.categoryId,t.fixtureId);if(specific)return specific;
 // When both sides have colours, the home team wins. A specific match overrides both.
 for(const side of ['home','away']){
  if(t[side+'Resolved']===false)continue;
  const team=row[side]?.tournamentName||row[side]?.name||row[side];
  if(team&&!String(team).startsWith('@')){const color=get(t.categoryId,'',team);if(color)return color;}
 }
 return get();
}
function tournamentColorTones(hex){
 const n=parseInt(hex.slice(1),16),rgb=[n>>16,n>>8&255,n&255];
 const mix=(base,weight)=>'#'+rgb.map((v,i)=>Math.round(v*weight+base[i]*(1-weight)).toString(16).padStart(2,'0')).join('');
 return {light:mix([255,255,255],.32),dark:mix([18,37,56],.3),accent:mix([36,56,75],.52)};
}

const ENTRY_PRESETS={blue:'#dbefff',green:'#d6f1dc',purple:'#ede1fc',rose:'#f9e1eb',amber:'#fff0cc',slate:'#e4ebf1'};
function cardTones(hex){
 const n=parseInt(hex.slice(1),16),rgb=[n>>16,n>>8&255,n&255];
 const mix=(base,weight)=>'#'+rgb.map((v,i)=>Math.round(v*weight+base[i]*(1-weight)).toString(16).padStart(2,'0')).join('');
 return {light:mix([255,255,255],.32),dark:mix([18,37,56],.3)};
}
const DURATION_STEPS=Array.from({length:24},(_,i)=>(i+1)*30);
function entryDetails(row){
 const {cardColor,durationMinutes}=row;
 if(cardColor!==undefined&&!(typeof cardColor==='string'&&(Object.hasOwn(ENTRY_COLORS,cardColor)||ENTRY_COLOR_HEX.test(cardColor))))throw Error('Tria un color de la llista.');
 if(durationMinutes!==undefined&&durationMinutes!==null&&!DURATION_STEPS.includes(durationMinutes))throw Error('Tria una durada de la llista.');
 return {...(cardColor!==undefined?{cardColor:cardColor.toLowerCase()}:{}),...(durationMinutes!==undefined?{durationMinutes}:{})};
}
const durationLabel=m=>m<60?m+' min':Math.floor(m/60)+' h'+(m%60?' '+m%60+' min':'');
const durationSuffix=row=>row.durationMinutes?' · '+durationLabel(row.durationMinutes):'';
const STAT_GROUPS=[['homeScorers','Golejadors locals','home',false],['awayScorers','Golejadors visitants','away',false],['homeKeepers','Porters locals','home',true],['awayKeepers','Porters visitants','away',true]];
function cleanPlayerStats(stats,h,a){
 if(stats==null)return null;
 if(typeof stats!=='object'||Array.isArray(stats))throw Error('El detall de gols no és vàlid.');
 const detail={};
 for(const [key,label,side,keeper] of STAT_GROUPS){
   if(!Object.hasOwn(stats,key))continue;
   const items=stats[key], seen=new Set(),limit=(side==='home')!==keeper?h:a;
   if(!Array.isArray(items)||items.length>20)throw Error(label+': com a màxim 20 entrades.');
   let sum=0;
   for(const item of items){
     const name=typeof item?.name==='string'?item.name.trim():'',gols=item?.goals,k=typeof name==='string'?name.normalize('NFC').toLocaleLowerCase('ca').replace(/\s+/g,' '):'';
     if(!/[\p{L}\p{N}]/u.test(k)||name.length>80||/[\u0000-\u001f]/.test(name)||!Number.isInteger(gols)||gols<(keeper?0:1)||gols>99)throw Error(label+': indica un nom i un nombre de gols vàlid.');
     if(seen.has(k))throw Error(label+': hi ha un nom repetit.');
     const playerId=keeper&&typeof item.playerId==='string'&&/^(?:(?:HC|HE|WS):)?[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}$/.test(item.playerId)?item.playerId:'';
     seen.add(k);sum+=gols;(detail[key]??=[]).push({name,goals:gols,...(playerId?{playerId}:{})});
   }
   if(items.length&&limit==null)throw Error('Posa el marcador abans de desar el detall de gols.');
   if(sum>limit&&items.length)throw Error(label+': la suma no pot superar els gols del marcador.');
 }
 return Object.keys(detail).length?detail:null;
}
const FRIENDLY_EVENTS={goal:'Gol',foul:'Falta',direct:'Falta directa',penalty:'Penal',yellow:'Targeta groga',blue:'Targeta blava',red:'Targeta vermella',timeout:'Temps mort'};
// Controls and order from the En joc incidence sheet, using the friendly's private record.
const FRIENDLY_PHASES={start:'Inici del partit',first:'1a part',break:'Mitja part',second:'2a part',final:'Final del partit'};
const FRIENDLY_PHASE_TILES={start:['▶','Inici'],first:['①','1a part'],break:['Ⅱ','Mitja part'],second:['②','2a part'],final:['■','Final']};
const FRIENDLY_EVENT_TILES={goal:['⚽','Gol'],foul:['✋','Falta'],direct:['➜','F. directa'],penalty:['◎','Penal'],yellow:['🟨','Groga'],blue:['🟦','Blava'],red:['🟥','Vermella'],timeout:['◷','Temps mort']};
const friendlyPhase=kind=>Object.hasOwn(FRIENDLY_PHASES,kind);
function latestFriendlyPhase(log){return log.slice().reverse().find(e=>friendlyPhase(e.kind));}
function friendlyMatchMinute(record,log,now=Date.now()){
 const phase=latestFriendlyPhase(log);
 if(phase){
  if(phase.kind==='break'||phase.kind==='final')return phase.minute;
  const delta=Math.max(0,Math.floor((now-phase.at)/60000));
  return Math.min(199,phase.minute+delta);
 }
 // Treat the stored kickoff and "now" as Madrid wall-clock labels, not the device timezone.
 const nowLabel=localNow(new Date(now)),kickoff=record.date+'T'+record.time;
 const elapsed=Math.floor((Date.parse(nowLabel+'Z')-Date.parse(kickoff+'Z'))/60000);
 if(!Number.isFinite(elapsed))return null;
 if(elapsed<0)return 0;
 return elapsed<=Math.max(90,record.durationMinutes||120)?elapsed:null;
}
function friendlyPhaseAvailable(phase,kind){
 if(kind==='start')return !phase;
 if(kind==='first')return !phase||phase.kind==='start';
 if(kind==='break')return !phase||phase.kind==='start'||phase.kind==='first';
 if(kind==='second')return phase?.kind==='break';
 if(kind==='final')return phase?.kind!=='final';
 return false;
}
const publicRosterId=value=>typeof value==='string'?(/^((?:HC|HE|WS):)?([1-9][0-9]{0,15})$/.exec(value)?.[2]||''):'';
function cleanSharedMatchDetail(input){
 if(!input||!Number.isSafeInteger(input.revision)||input.revision<1||input.revision>1000000||!Array.isArray(input.events))return null;
 const events=cleanFriendlyLog(input.events).map(e=>{
   const playerId=publicRosterId(e.playerId);
   return e.team===null?{team:null,kind:e.kind,minute:e.minute,at:e.at}:{team:e.team,kind:e.kind,minute:e.minute,...(playerId?{playerId}:{})};
 });
 const stats={};
 for(const [k] of STAT_GROUPS){
   if(!Array.isArray(input.stats?.[k]))continue;
   const good=input.stats[k].filter(x=>publicRosterId(x?.playerId)&&Number.isInteger(x.goals)&&x.goals>=0&&x.goals<=99).slice(0,20);
   if(good.length)stats[k]=good.map(x=>({playerId:publicRosterId(x.playerId),goals:x.goals}));
 }
 return {revision:input.revision,events,...(Object.keys(stats).length?{stats}:{}),...(['home','away'].includes(input.winner)?{winner:input.winner}:{})};
}
function friendlyKeeper(value){
 const name=text(value?.name,80),id=publicRosterId(value?.playerId);
 return name?{name,...(id?{playerId:id}:{})}:null;
}
function keeperChoices(value){
 const selected={};
 for(const side of ['home','away']){const k=friendlyKeeper(value?.[side]);if(k)selected[side]=k;}
 return Object.keys(selected).length?selected:null;
}
function mergeFriendlyKeeperGoals(shared,local){
 const published=local.filter(e=>e.forPublication);
 const key=e=>JSON.stringify([e.team,e.kind,e.minute,e.at??null,e.playerId||'']);
 const same=shared.length===published.length&&shared.every((e,i)=>key(e)===key(published[i]));
 return [...shared.map((e,i)=>({...e,forPublication:true,...(same&&published[i].keeper?{keeper:published[i].keeper}:{})})),...local.filter(e=>!e.forPublication)];
}
function cleanFriendlyLineups(data){
 const output={};
 for(const side of ['home','away']){
  if(!Array.isArray(data?.[side]))continue;
  const seen=new Set(),rows=[];
  for(const x of data[side].slice(0,40)){
   const person=friendlyKeeper(x);if(!person)continue;
   const key=person.playerId?'id:'+person.playerId:'name:'+norm(person.name);
   if(seen.has(key))continue;seen.add(key);
   const dorsal=String(x.dorsal??'').trim();
   rows.push({...person,...(/^\d{1,2}$/.test(dorsal)?{dorsal}:{}),...(x.goalkeeper===true?{goalkeeper:true}:{})});
  }
  if(rows.length)output[side]=rows;
 }
 return Object.keys(output).length?output:null;
}
function cleanFriendlyLog(log){
 if(log==null)return [];
 if(!Array.isArray(log)||log.length>400)throw Error('L’historial admet fins a 400 incidències.');
 return log.map(event=>{
  const team=event?.team,kind=event?.kind,minute=event?.minute??null,player=text(event?.player,80);
  if(friendlyPhase(kind)){
   const at=event.at;
   if(team!==null||!Number.isInteger(at)||at<0||at>8640000000000000||!Number.isInteger(minute)||minute<0||minute>199)throw Error('Hi ha una fase del partit no vàlida.');
   return {team:null,kind,minute,at,...(event.forPublication===true?{forPublication:true}:{})};
  }
  if(!['home','away'].includes(team)||!Object.hasOwn(FRIENDLY_EVENTS,kind)||(minute!==null&&(!Number.isInteger(minute)||minute<0||minute>199)))throw Error('Hi ha una incidència no vàlida.');
  const keeper=kind==='goal'?friendlyKeeper(event.keeper):null;
  return {team,kind,minute,...(keeper?{keeper}:{}),...(player?{player}:{}),...(publicRosterId(event.playerId)?{playerId:publicRosterId(event.playerId)}:{}),...(event.forPublication===true?{forPublication:true}:{})};
 });
}
function cleanRow(r){
 const id=r?.id,category=text(r?.category,100),home=validSide(r?.home),away=validSide(r?.away),venue=text(r?.venue,160);
 if(typeof id!=='string'||!/^[a-zA-Z0-9-]{12,60}$/.test(id)||!home||!away||teamKey(home)===teamKey(away)||!norm(category)||!isDay(r.date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time))throw Error('Hi ha un amistós amb dades no vàlides.');
 const h=r.homeScore,a=r.awayScore,empty=h==null&&a==null;
 if(!empty&&![h,a].every(x=>Number.isInteger(x)&&x>=0&&x<=99))throw Error('Tria els gols de tots dos equips.');
 const activeKeepers=keeperChoices(r.activeKeepers),lineups=cleanFriendlyLineups(r.lineups),playerStats=cleanPlayerStats(r.playerStats,empty?null:h,empty?null:a),matchLog=cleanFriendlyLog(r.matchLog),detail=cleanSharedMatchDetail(r.detail);
 return {id,category,home,away,venue,date:r.date,time:r.time,homeScore:empty?null:h,awayScore:empty?null:a,...entryDetails(r),...(h!=null&&h===a&&['home','away'].includes(r.tournamentWinner)?{tournamentWinner:r.tournamentWinner}:{}),...(playerStats?{playerStats}:{}),...(matchLog.length?{matchLog}:{}),...(activeKeepers?{activeKeepers}:{}),...(lineups?{lineups}:{}),...(detail?{detail}:{})};
}
function decode(raw){
 const obj=JSON.parse(raw);
 if(obj?.schema!==SCHEMA||!Array.isArray(obj.rows)||obj.rows.length>MAX)throw Error('Aquesta còpia no té el format d’amistosos de ZonaOK.');
 const rows=obj.rows.map(cleanRow);if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('La còpia conté partits duplicats.');
 return rows;
}
const encode=rows=>JSON.stringify({schema:SCHEMA,rows:rows.map(cleanRow)});
function sameFriendlyFixture(a,b){
 return !!a&&!!b&&a.id===b.id&&a.date===b.date&&a.time===b.time&&teamKey(a.home)===teamKey(b.home)&&teamKey(a.away)===teamKey(b.away);
}
function sameFriendlyScore(a,b){return !!a&&!!b&&a.homeScore===b.homeScore&&a.awayScore===b.awayScore;}
function scoresOnDevice(shared,local){
 const byId=new Map(local.map(r=>[r.id,r]));
 const published=shared.map(r=>{
   const l=byId.get(r.id);
   if(!sameFriendlyFixture(r,l))return r;
   const playerStats=sameFriendlyScore(r,l)&&l.playerStats?{playerStats:l.playerStats,statsOnDevice:true}:{};
   return {...r,...playerStats,...(l.matchLog?.length?{matchLog:l.matchLog}:{}),...(l.activeKeepers?{activeKeepers:l.activeKeepers}:{}),...(l.lineups?{lineups:l.lineups}:{})};
 });
 return withoutDuplicates(published,local,fixtureKey);
}
function publicationMatch(row,includeDetail){
 const value=cleanRow(row);delete value.matchLog;delete value.activeKeepers;delete value.lineups;delete value.tournamentWinner;if(!includeDetail)delete value.playerStats;
 return value;
}
function cleanTraining(r){
 const id=r?.id,type=r?.campusId&&r?.type==='Altres entrenaments'?'Campus':r?.type,venue=text(r?.venue,160),category=text(r?.category,100),allDay=r?.allDay===true;
 if(typeof id!=='string'||!/^[a-zA-Z0-9-]{12,60}$/.test(id)||!TRAIN_TYPES.includes(type)||!norm(venue)||!isDay(r.date)||(allDay?r.time!=='':!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time)))throw Error('Tria un tipus, una data, una hora i una pista vàlids.');
 const campus=type==='Campus';
 const campusName=campus?text(r.campusName,100):'';
 if(campus&&(!/^campus-[a-f0-9-]{36}$/.test(r.campusId||'')||!norm(campusName)||/[<>\p{Cc}\p{Cf}]/u.test(campusName)||allDay||id===r.campusId))throw Error('Indica el nom, la data i l’hora del campus.');
 if(!campus&&(r.campusId!==undefined||r.campusName!==undefined))throw Error('El campus no és vàlid.');
 return {id,type,date:r.date,time:r.time,venue,category,...(allDay?{allDay:true}:{}),...entryDetails(r),...(campus?{campusId:r.campusId,campusName}: {})};
}
function decodeTraining(raw){
 const packet=JSON.parse(raw);
 if(packet?.schema!==TRAIN_SCHEMA||!Array.isArray(packet.rows)||packet.rows.length>MAX)throw Error('El registre d’entrenaments no és vàlid.');
 const rows=packet.rows.map(cleanTraining);if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Hi ha entrenaments duplicats.');
 return rows;
}
const trainingWire=r=>{const row=cleanTraining(r);return row.type==='Campus'?{...row,type:'Altres entrenaments'}:row;};
const encodeTraining=rows=>JSON.stringify({schema:TRAIN_SCHEMA,rows:rows.map(cleanTraining)});
const trainingKey=r=>[r.type,r.date,r.time,norm(r.venue),norm(r.category),...(r.type==='Campus'?[r.campusId]:[])].join('|');
const trainingPictureId=row=>row?.type==='Campus'&&row.campusId&&!row.invitation?row.campusId:row.id;
function campusMembers(row,rows){return rows.filter(r=>r.type==='Campus'&&r.campusId===row.campusId).sort((a,b)=>(a.date+'T'+a.time).localeCompare(b.date+'T'+b.time));}
function validateCampusRows(rows,campusId){if(!rows.length||rows.length>60)throw Error('Tria entre 1 i 60 sessions.');const clean=rows.map(cleanTraining);if(clean.some(r=>r.type!=='Campus'||r.campusId!==campusId)||new Set(clean.map(r=>r.id)).size!==clean.length||new Set(clean.map(r=>r.date+'T'+r.time)).size!==clean.length)throw Error('No hi pot haver dues sessions del mateix campus a la mateixa hora.');return clean;}
const trainingWriteUrl='https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/trainings';
const trainingWriteKey='zonaok.training.publisher.v1';
const TRAINING_NOTE_PREFIX='zonaok.training.personal-note.v1:';
const TRAINING_NOTE_MAX=240;
function trainingNoteKey(id){return typeof id==='string'&&/^[a-zA-Z0-9-]{12,60}$/.test(id)?TRAINING_NOTE_PREFIX+id:'';}
function readTrainingNote(storage,id){
 const key=trainingNoteKey(id);if(!key)return '';
 try{return (storage.getItem(key)||'').slice(0,TRAINING_NOTE_MAX);}catch{return '';}
}
function writeTrainingNote(storage,id,value){
 const key=trainingNoteKey(id);if(!key)throw Error('No s’ha pogut identificar l’entrenament.');
 const note=typeof value==='string'?value.trim().slice(0,TRAINING_NOTE_MAX):'';
 if(note)storage.setItem(key,note);else storage.removeItem(key);
 return note;
}
function deviceTrainingNote(id){try{return readTrainingNote(root.localStorage,id);}catch{return '';}}

// Personal images are keyed separately from both public and backup event snapshots.
const trainingPictures=new Map();
const trainingPictureKey=id=>trainingNoteKey(id)?'training-photo:'+id:'';
const validTrainingPicture=(v,max=350000)=>typeof v==='string'&&v.length<=max&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
function cleanPrivateTrainingPicture(p){
 if(!p||!validTrainingPicture(p.value)||p.state!=null&&(!validTrainingPicture(p.state.source,3000000)||!Number.isFinite(p.state.zoom)))throw Error('La foto privada no és vàlida.');
 return {value:p.value,state:p.state?{source:p.state.source,zoom:p.state.zoom}:null};
}
const samePrivateTrainingPicture=(a,b)=>a===b||!!a&&!!b&&a.value===b.value&&a.state?.source===b.state?.source&&a.state?.zoom===b.state?.zoom;
function scanTrainingPictures(store,onFinish,onError){
 const result=Object.create(null),range=root.IDBKeyRange.bound('training-photo:','training-photo:\uffff');
 const req=store.openCursor(range);req.onerror=()=>onError(req.error);
 req.onsuccess=()=>{try{const cursor=req.result;if(!cursor){onFinish(result);return;}
  const id=String(cursor.key).slice('training-photo:'.length);if(cursor.value&&trainingPictureKey(id))result[id]=cleanPrivateTrainingPicture(cursor.value);
  cursor.continue();
 }catch(e){onError(e);}};
}
async function snapshotTrainingPictures(){
 if(!root.indexedDB)throw Error('Magatzem privat de fotos no disponible.');
 return new Promise((resolve,reject)=>{
  const open=root.indexedDB.open('zonaok-private-backup-v1',1);open.onupgradeneeded=()=>{if(!open.result.objectStoreNames.contains('device'))open.result.createObjectStore('device');};
  open.onerror=open.onblocked=()=>reject(Error('Magatzem privat de fotos no disponible.'));open.onsuccess=()=>{const db=open.result,tx=db.transaction('device','readonly');let pictures,failed;
   scanTrainingPictures(tx.objectStore('device'),r=>pictures=r,e=>{failed=e;tx.abort();});
   tx.oncomplete=()=>{db.close();resolve(pictures);};tx.onabort=tx.onerror=()=>{db.close();reject(failed||Error('No s’han pogut llegir les fotos.'));};
  };
 });
}
function loadTrainingPicture(id){
 const key=trainingPictureKey(id);
 if(!key||!root.indexedDB)return Promise.resolve(null);
 const previous=trainingPictures.get(id);
 if(previous)return previous;
 const current=privateDeviceRecord(root.indexedDB,key).then(p=>p&&validTrainingPicture(p.value)?p:null);
 trainingPictures.set(id,current);
 current.catch(()=>{if(trainingPictures.get(id)===current)trainingPictures.delete(id);});
 return current;
}
async function storeTrainingPicture(id,picture){
 const key=trainingPictureKey(id);
 if(!key||!root.indexedDB)throw Error('Magatzem de fotos no disponible.');
 if(picture&&(!validTrainingPicture(picture.value)||picture.state&&(!validTrainingPicture(picture.state.source,3000000)||!Number.isFinite(picture.state.zoom))))throw Error('La imatge no és vàlida.');
 await privateDeviceRecord(root.indexedDB,key,()=>picture);
 trainingPictures.set(id,Promise.resolve(picture));
 root.dispatchEvent(new Event('zonaok:private-profile-local-change'));
}


// A public photo is a separate, explicitly published annex. Local notes, private
// photos and invitations are never part of this public packet.
const trainingPhotoUrl=trainingWriteUrl.replace(/\/trainings$/,'/photos');
const trainingPhotoSchema='zonaok-public-photo-v1',publicTrainingPhotos=new Map();
const publicPhotoEqual=(a,b)=>a===b||!!a&&!!b&&a.value===b.value&&a.source===b.source&&a.zoom===b.zoom;
function cleanPublicTrainingPhoto(p,id){
 if(p?.schema!==trainingPhotoSchema||p.kind!=='training'||p.id!==id||!Number.isSafeInteger(p.revision)||p.revision<0||!Object.hasOwn(p,'photo'))throw Error('El servidor no ha confirmat la foto pública.');
 const photo=p.photo;
 if(photo!==null&&(!validTrainingPicture(photo?.value)||!validTrainingPicture(photo?.source,600000)||!Number.isFinite(photo.zoom)||photo.zoom<.6||photo.zoom>3||p.revision===0))throw Error('El servidor no ha confirmat la foto pública.');
 return {schema:trainingPhotoSchema,kind:'training',id,revision:p.revision,photo:photo===null?null:{value:photo.value,source:photo.source,zoom:photo.zoom}};
}
async function trainingPhotoFetch(url,options={}){
 const controller=new AbortController(),timer=root.setTimeout(()=>controller.abort(),9000);
 try{
  const response=await root.fetch(url,{credentials:'omit',cache:'no-store',redirect:'error',...options,signal:controller.signal});
  if(response.status===409)throw Error('La foto pública ha canviat. Torna a obrir l’editor.');
  if(response.status===401||response.status===403)throw Error('Aquest dispositiu no té permís per publicar la foto.');
  if(!response.ok)throw Error('El servei de fotos públiques no està disponible.');
  return await response.json();
 }finally{root.clearTimeout(timer);}
}
async function readPublicTrainingPhoto(id){
 if(!trainingNoteKey(id))throw Error('No s’ha pogut identificar l’entrenament.');
 const url=new URL(trainingPhotoUrl);url.searchParams.set('kind','training');url.searchParams.set('id',id);
 return cleanPublicTrainingPhoto(await trainingPhotoFetch(url),id);
}
function sharedTrainingPicture(row){
 // Only followed public records already rendered in the agenda are queried.
 if(row.visibility!=='public'||row.invitation)return Promise.resolve(null);
 const id=trainingPictureId(row),previous=publicTrainingPhotos.get(id),now=Date.now();
 if(previous&&previous.until>now)return previous.promise;
 const current={until:now+30000,promise:readPublicTrainingPhoto(id).catch(()=>null)};
 publicTrainingPhotos.set(id,current);
 if(publicTrainingPhotos.size>500)publicTrainingPhotos.delete(publicTrainingPhotos.keys().next().value);
 return current.promise;
}
function rememberPublicTrainingPhoto(packet){
 publicTrainingPhotos.set(packet.id,{until:Date.now()+30000,promise:Promise.resolve(packet)});
}
function localFormPicture(photo){return photo?{value:photo.value,state:{source:photo.source,zoom:photo.zoom}}:null;}
async function normalizeSharedTrainingPhoto(value,state){
 if(!value)return null;
 if(!validTrainingPicture(value))throw Error('La foto és massa gran.');
 const source=state?.source||value,zoom=state?.zoom??1;
 if(!validTrainingPicture(source,3000000)||!Number.isFinite(zoom)||zoom<.6||zoom>3)throw Error('La foto no és vàlida.');
 if(validTrainingPicture(source,600000))return {value,source,zoom};
 const img=new Image();img.src=source;await img.decode();
 if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>50000000)throw Error('La foto és massa gran.');
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
 for(const max of [1280,1024,800,640,480,384]){
  const scale=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  ctx.fillStyle='#061d33';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const bounded=canvas.toDataURL('image/jpeg',.78);
  if(validTrainingPicture(bounded,600000))return {value,source:bounded,zoom};
 }
 throw Error('La foto és massa gran per publicar-la.');
}
async function publishTrainingPhoto(id,revision,photo,key){
 if(!trainingKeyPattern.test(key||''))throw Error('Aquest dispositiu no té permís per publicar la foto.');
 // Use compare-and-swap; on a failed verification never report success, and
 // clear the cached public picture to allow a fresh read on reopening.
 publicTrainingPhotos.delete(id);
 const payload={action:'save',kind:'training',id,revision,photo};
 const response=await trainingPhotoFetch(trainingPhotoUrl,{method:'POST',
  headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(payload)});
 if(response?.confirmed!==true||response.kind!=='training'||response.id!==id||
    response.revision!==revision+1||!publicPhotoEqual(response.photo,photo))throw Error('El servidor no ha confirmat la foto pública.');
 const observed=await readPublicTrainingPhoto(id);
 if(observed.revision!==response.revision||!publicPhotoEqual(observed.photo,photo))throw Error('No s’ha pogut verificar que la foto sigui pública.');
 rememberPublicTrainingPhoto(observed);return observed;
}
const sameFormPicture=(value,state,old)=>(!value&&!old?.value)||!!value&&!!old?.value&&(state?.source||old?.state?.source?state?.source===old?.state?.source&&state?.zoom===old?.state?.zoom:value===old.value);


const friendlyWriteUrl=trainingWriteUrl.replace(/\/trainings$/,'/friendlies');
const friendlyBridge='https://zonaok-publicacio.pages.dev/v1/';
const friendlyReadUrl=friendlyBridge+'friendlies';
const tournamentRegistry=trainingWriteUrl.replace(/\/trainings$/,'/tournaments');
const trainingKeyPattern=/^(?:[A-Za-z0-9_-]{43}|z1\.[A-Za-z0-9_-]{43}\.\d{10}\.[A-Za-z0-9_-]{43})$/;
function publisherKeyFromInput(value,origin){
 if(typeof value!=='string')return '';
 const input=value.trim();
 if(trainingKeyPattern.test(input))return input;
 let url;try{url=new URL(input);}catch{return '';}
 const key=url.hash.slice(1);
 const approved={'https://carlesjfontanillas-beep.github.io':'/ZonaOK/activate-training-editor.html','https://zonaok.github.io':'/activate-training-editor.html'};
 const trusted=Object.hasOwn(approved,origin)&&Object.hasOwn(approved,url.origin)&&approved[url.origin]===url.pathname;
 if(!trusted||url.username||url.password||url.search||!trainingKeyPattern.test(key))return '';
 return key;
}
const adminPairCodePattern=/^ZOK-[A-Za-z0-9_-]{22}$/;
async function redeemAdminEditorCode(fetcher,code,origin){
 if(!adminPairCodePattern.test(code)||!['https://carlesjfontanillas-beep.github.io','https://zonaok.github.io'].includes(origin))throw Error('Codi no vàlid.');
 const res=await fetcher(trainingWriteUrl.replace('/trainings','/admin-device'),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'redeem',code})});
 if(!res.ok)throw Error('Codi incorrecte, caducat, ja utilitzat o corresponent a l’altre web.');
 const p=await res.json();
 if(!p?.confirmed||p.action!=='redeem'||p.role!=='admin'||!/^zd1_[A-Za-z0-9_-]{39}$/.test(p.token))throw Error('Permís no confirmat.');
 return p.token;
}
async function savePublicFriendly(fetcher,key,row,url=friendlyWriteUrl){
 if(!trainingKeyPattern.test(key||''))throw Error('Activa un cop el permís de publicació de ZonaOK en aquest dispositiu.');
 const expected=publicationMatch(row,false);
 const res=await fetcher(url,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({action:'upsert',match:expected})});
 if(res.status===401||res.status===403)throw Error('El permís per publicar no és vàlid en aquest dispositiu.');
 if(res.status===409)throw Error('Aquest amistós ja consta a l’agenda o el registre és ple.');
 if(!res.ok)throw Error('No s’ha confirmat la publicació. El formulari continua obert.');
 const p=await res.json(), confirmed=publicationMatch(p?.match,false);
 if(p?.action!=='upsert'||p.confirmed!==true||p.id!==expected.id||
    JSON.stringify(confirmed)!==JSON.stringify(expected))
   throw Error('El servidor no ha confirmat aquest amistós.');
 return confirmed;
}
async function savePublicTraining(fetcher,key,row){
 if(!trainingKeyPattern.test(key||''))throw Error('Aquest dispositiu encara no té activada la publicació d’entrenaments.');
 const expected=cleanTraining(row);
 const res=await fetcher(trainingWriteUrl,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({action:'upsert',training:expected})});
 if(res.status===401||res.status===403)throw Error('El permís per publicar no és vàlid en aquest dispositiu.');
 if(res.status===409)throw Error('L’entrenament ja és a l’agenda o el registre públic és ple.');
 if(!res.ok)throw Error('El servidor no ha confirmat la publicació. El formulari continua obert.');
 const p=await res.json(), confirmed=cleanTraining(p?.training);
 if(p?.action!=='upsert'||p.confirmed!==true||p.id!==expected.id||confirmed.id!==expected.id||
    JSON.stringify(confirmed)!==JSON.stringify(expected))
   throw Error('El servidor no ha confirmat aquest entrenament.');
 return confirmed;
}

async function savePublicCampus(fetcher,key,campusId,previous,rows){
 if(!trainingKeyPattern.test(key||''))throw Error('Aquest dispositiu encara no té activada la publicació d’entrenaments.');
 const expected=rows.length?validateCampusRows(rows,campusId):[];
 const availability=await fetcher(trainingWriteUrl,{credentials:'omit',cache:'no-store',redirect:'error'});
 if(!availability.ok||(await availability.json()).capabilities?.campus!==true)throw Error('La publicació de campus encara no està disponible. Les dades no s’han publicat.');
 const res=await fetcher(trainingWriteUrl,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({action:'campus',campusId,previous:previous.map(trainingWire),rows:expected.map(trainingWire)})});
 if(res.status===401||res.status===403)throw Error('El permís per publicar aquest campus no és vàlid.');
 if(res.status===409)throw Error('El campus ha canviat o ja hi ha una sessió duplicada. Torna a obrir l’editor.');
 if(!res.ok)throw Error('No s’ha confirmat la publicació del campus. El formulari continua obert.');
 const p=await res.json(),confirmed=(p?.rows||[]).map(cleanTraining);
 const sort=r=>[...r].sort((a,b)=>a.id.localeCompare(b.id));
 if(p?.action!=='campus'||p.confirmed!==true||p.campusId!==campusId||JSON.stringify(sort(confirmed))!==JSON.stringify(sort(expected)))throw Error('El servidor no ha confirmat totes les sessions.');
 return confirmed;
}
function withoutDuplicates(shared,local,key){
 const ids=new Set(shared.map(r=>r.id)),keys=new Set(shared.map(key));
 return [...shared,...local.filter(r=>!ids.has(r.id)&&!keys.has(key(r)))];
}
function mergeRows(local,incoming){
 const ids=new Set(local.map(r=>r.id)), merged=[...local];
 const fixture=r=>[teamKey(r.home),teamKey(r.away),r.date,r.time,norm(r.category)].join('|');
 const known=new Set(local.map(fixture));
 for(const r of incoming){const k=fixture(r);if(ids.has(r.id)||known.has(k))continue;ids.add(r.id);known.add(k);merged.push(r);}
 if(merged.length>MAX)throw Error('La còpia supera el límit de 500 amistosos.');
 return merged;
}
let hortaDetailPacket=null,hortaReadModule=null;
const loadHortaDetail=()=>import('./zonaok-horta-detall.js?v=20270102-verd1');
function officialHortaLive(r){
 if(r?.tournament?.id!==TOURNAMENT_HORTA||r.tournament.finished||!hortaReadModule)return null;
 return hortaReadModule.hortaLiveState(hortaDetailPacket,r.tournament.fixtureId,r.home.tournamentName||r.home.name,r.away.tournamentName||r.away.name);
}
function friendlyLiveState(r,now=localNow()){
 if(r.date!==now.slice(0,10)||r.date+'T'+r.time>now||r.tournament?.finished===true)return null;
 if(r.tournament?.id===TOURNAMENT_HORTA){
   const official=officialHortaLive(r);return official?{...official,official:true}:null;
 }
 const local=latestFriendlyPhase(r.matchLog||[]),shared=latestFriendlyPhase(r.detail?.events||[]);
 const phase=local&&shared?((local.at||0)>(shared.at||0)?local:shared):local||shared;
 if(!['start','first','break','second'].includes(phase?.kind))return null;
 const elapsed=Date.parse(now+'Z')-Date.parse(r.date+'T'+r.time+'Z');
 if(!Number.isFinite(elapsed)||elapsed>Math.max(180,(r.durationMinutes||120)+60)*60000)return null;
 const actual=localFriendlyScore(r)||r;
 return {homeScore:legitScore(actual)?actual.homeScore:null,awayScore:legitScore(actual)?actual.awayScore:null,phaseLabel:phase.kind==='break'?'Descans':'En joc',official:false};
}
function liveBadgeFriendly(state){
 const badge=make('small','zok-recent-live is-live');const dot=make('span','zok-live-dot');dot.setAttribute('aria-hidden','true');
 badge.append(dot,make('span','',state.phaseLabel==='Descans'?'Descans':'En joc'));
 badge.title=state.official?'Marcador provisional de l’organització UE Horta · darrer control '+new Date(state.checkedAt).toLocaleTimeString('ca-ES',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit'}):'Partit iniciat al registre de l’amistós';
 return badge;
}

function inPeriod(r,period,now){
 const key=r.date+'T'+r.time,day=now.slice(0,10);
 if(period==='live')return !!friendlyLiveState(r,now);
 // A local friendly without a score is still editable after kick-off.
 if(period==='past'){
   if(key>now||key<dayShift(day,-7)+now.slice(10))return false;
   // Actes i marcadors finals no comparteixen llista amb els partits en curs.
   if(friendlyLiveState(r,now))return false;
   if(r.tournament?.id===TOURNAMENT_HORTA)return r.tournament.finished===true;
   return r.homeScore!=null||r.visibility!=='public'||!!r.tournament;
 }
 if(period==='upcoming')return r.homeScore===null&&key>now&&key<=dayShift(day,7)+now.slice(10);
 if(period==='season'){const yr=Number(day.slice(0,4))-(day.slice(5,7)<'07'?1:0);return r.date>=yr+'-07-01'&&r.date<=(yr+1)+'-06-30';}
 return false;
}
function scopeOf(row){
 const direct=root?.ZonaOKFederacions?.federationCode?.(row);
 if(Object.hasOwn(MODE,direct))return direct;
 return row.federation==='WS'||row.source==='WSE'?'WS':row.federation==='HE'||/^(OK LIGA|IBERDROLA)\b/i.test(row.competition||'')?'HE':'HC';
}
const CATEGORY_RULES=[["Prebenjamí",/\b(prebenjami|pb iniciacio)\b/],["Benjamí",/\bbenjami\b/],["Aleví",/\balevi\b/],["Infantil",/\binfantil\b/],["Juvenil",/\bjuvenil\b/],["Júnior",/\bjunior\b/],["MiniFem",/\bmini\s?fem\b/],["FEM 13",/\bfem\s?13\b/],["FEM 15",/\bfem\s?15\b/],["FEM 17",/\bfem\s?17\b/],["FEM 19",/\bfem\s?19\b/],["Veterans",/\b(veterans?|lcv|masters?)\b/],["Sènior",/\b(senior|nacional catalana|[123](?:a)? catalana|ok liga|iberdrola|lliga catalana|supercopa catalana|wse |golden cat (masculina|femenina))/]];
function categoryFamily(value){const key=norm(value);return CATEGORY_RULES.find(([,re])=>re.test(key))?.[0]||'';}
function clubLabel(row,side){
 const explicit=text(row[side+'ClubName'],120);
 if(explicit)return explicit;
 const name=text(row[side],120).replace(/\s+[A-Z]$/,'').trim();
 if(/^(bar|barca|fc barcelona|fcb|fcbetrans|fcbeterans)$/.test(norm(name)))return 'Barça';
 if(/^(?:(?:cp|club pati) )?sant celoni$|^cpsc[a-d]?$/.test(norm(name)))return 'CP Sant Celoni';
 return name;
}
function catalogFrom(rows){
 const teams=new Map(), categories=new Map(), venues=new Map(), families=new Set();
 for(const row of rows){
   const category=text(row?.competition||row?.category,100);
   const v=text(row?.venue||row?.rink||row?.pista,160);
   if(norm(v)&&!/^(?:sense pista|pendent|per confirmar|no informat)/.test(norm(v))){
     const key=norm(v);if(!venues.has(key))venues.set(key,{venue:v,clubs:new Map()});
     const cl=clubLabel(row,'home'), entries=venues.get(key).clubs,k=norm(cl);
     if(k){const prior=entries.get(k);entries.set(k,{label:prior?.label||cl,count:(prior?.count||0)+1});}
   }
   if(!norm(category))continue;
   categories.set(norm(category),category);
   const family=categoryFamily(category);if(family)families.add(family);
   for(const side of ['home','away']){
     const t=validSide({name:row[side],category,scope:scopeOf(row)});
     if(t)teams.set(teamKey(t),{team:t,club:clubLabel(row,side),family});
   }
 }
 const cmp=(a,b)=>a.localeCompare(b,'ca',{sensitivity:'base',numeric:true});
 return {
    teams:[...teams].map(([id,t])=>({id,label:t.team.name+(t.family?' · '+t.family:'')+' · '+t.team.scope,...t,search:t.club})).sort((a,b)=>cmp(a.label,b.label)),
    categories:[...categories].map(([id,label])=>({id,label})).sort((a,b)=>cmp(a.label,b.label)),
    families:CATEGORY_RULES.map(([label])=>label).filter(l=>families.has(l)).map(label=>({id:norm(label),label})),
    venues:[...venues].map(([id,{venue,clubs}])=>{
      const list=[...clubs.values()].sort((a,b)=>b.count-a.count||cmp(a.label,b.label));
      return {id,venue,label:list.length?list[0].label+' · '+venue:venue,search:list.map(x=>x.label).join(' ')};
    }).sort((a,b)=>cmp(a.label,b.label)),
 };
}
function tournamentCalendarMatch(r){
 if(!r.tournament||provisionalBracket(r)||!isDay(r.date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time)||!r.home?.name||!r.away?.name||!r.id)throw Error('No hi ha data, hora i equips confirmats.');
 return {date:r.date,time:r.time,home:r.home.name,away:r.away.name,category:[r.category,r.tournament.name,r.tournament.phase].filter(Boolean).join(' · '),venue:r.venue,uid:'zonaok-amistos-'+r.id+'@zonaok.local',source:r.tournament.name||'Torneig',url:'https://zonaok.github.io/torneigs',durationMinutes:r.durationMinutes??90};
}
function entryCalendar(r,kind,now=new Date()){
 if(kind==='friendly'&&r.tournament){const exporter=typeof module!=='undefined'&&module.exports?require('./zonaok-calendar-export.js'):root.ZonaOKCalendarExport;return exporter.matchICS(tournamentCalendarMatch(r),now);}
 const row=kind==='training'?cleanTraining(r):cleanRow(r),compact=d=>d.toISOString().slice(0,19).replace(/[-:]/g,'')+'Z';
 const esc=v=>String(v).replace(/\\/g,'\\\\').replace(/\r\n|\n|\r/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
 let start,end='';
 if(row.allDay)start='DTSTART;VALUE=DATE:'+row.date.replace(/-/g,'');
 else{
   const wanted=Date.parse(row.date+'T'+row.time+':00Z');
   const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
   const offset=ms=>Date.parse(fmt.format(new Date(ms)).replace(' ','T')+':00Z')-ms;
   const near=wanted-offset(wanted);
   const actual=new Date(wanted-offset(near));
   if(fmt.format(actual)!==row.date+' '+row.time)throw Error('Aquesta hora no existeix pel canvi d’hora. Tria’n una altra.');
   start='DTSTART:'+compact(actual);
   const minutes=kind==='training'?officialTrainingDuration(r):(row.durationMinutes??120);
   if(minutes)end='DTEND:'+compact(new Date(actual.getTime()+minutes*60000));
 }
 const label=kind==='training'?'entrenament':'amistos';
 const pending=kind==='training'&&r.visibility==='public'&&row.allDay&&publicTrainingMetadata.get(row.id)?.timePending===true;
 const category=kind==='training'?(trainingOfficialMeta(r)?.categoryLabel||row.category):row.category;
 const title=kind==='training'?(row.type==='Campus'?'Campus · ':'Entrenament · ')+officialTrainingLabel(r)+(pending?' · Hora pendent':''):(r.tournament?'Torneig · ':'Amistós · ')+row.home.name+' – '+row.away.name;
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//ZonaOK//Agenda//CA','CALSCALE:GREGORIAN','BEGIN:VEVENT',
  'UID:zonaok-'+label+'-'+row.id+'@zonaok.local','DTSTAMP:'+compact(now),start,...(end?[end]:[]),'SUMMARY:'+esc(title),
  'LOCATION:'+esc(row.venue),...(pending?['STATUS:TENTATIVE','TRANSP:TRANSPARENT']:[]),...(category?['DESCRIPTION:'+esc('Categoria: '+category+(pending?' · Hora pendent de confirmar':''))]:[]),'END:VEVENT','END:VCALENDAR'];
 const encoder=new TextEncoder();
 return lines.map(line=>{let out='',bytes=0;for(const c of line){const n=encoder.encode(c).length;if(bytes+n>75){out+='\r\n ';bytes=1;}out+=c;bytes+=n;}return out;}).join('\r\n')+'\r\n';
}
const trainingCalendar=(r,now)=>entryCalendar(r,'training',now);
const friendlyCalendar=(r,now)=>entryCalendar(r,'friendly',now);

// Private backup: a random installation secret never leaves this client. Derive separate
// AES and access keys (the server sees only the access key, not the encryption key).
const PRIVATE_BACKUP_KEY='zonaok.private.backup.key.v1';
const PRIVATE_BACKUP_SCHEMA='zonaok-private-backup-v1';
const backupHex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const backupB64=bytes=>{let s='';const b=new Uint8Array(bytes);for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);};
const backupFromB64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function privateBackupKeys(crypto,secret){
 if(!/^[a-f0-9]{64}$/.test(secret))throw Error('Clau privada no vàlida.');
 const derive=label=>crypto.subtle.digest('SHA-256',new TextEncoder().encode('ZonaOK private v1:'+label+':'+secret));
 return {access:backupHex(await derive('access')),key:await crypto.subtle.importKey('raw',await derive('encryption'),'AES-GCM',false,['encrypt','decrypt'])};
}
async function encryptPrivateBackup(crypto,key,kind,raw){
 const iv=crypto.getRandomValues(new Uint8Array(12)),aad=new TextEncoder().encode(PRIVATE_BACKUP_SCHEMA+':'+kind);
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,new TextEncoder().encode(raw));
 return {schema:PRIVATE_BACKUP_SCHEMA,iv:backupB64(iv),ciphertext:backupB64(ciphertext)};
}
async function decryptPrivateBackup(crypto,key,kind,packet){
 if(packet?.schema!==PRIVATE_BACKUP_SCHEMA)throw Error('Format de còpia no vàlid.');
 const iv=backupFromB64(packet.iv);if(iv.length!==12)throw Error('Còpia no vàlida.');
 const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(PRIVATE_BACKUP_SCHEMA+':'+kind)},key,backupFromB64(packet.ciphertext));
 return new TextDecoder('utf-8',{fatal:true}).decode(plaintext);
}
function privateBackupSync(client,{kind,storageKey,decodeRows,encodeRows,secret,api,restore,deletedIds=[]}){
 const storage=client.localStorage,crypto=client.crypto,ack='zonaok.private.backup.ack.v1.'+kind;
 const digest=async raw=>backupHex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw)));
 return (async()=>{
   const before=storage.getItem(storageKey),last=storage.getItem(ack);
   if(before!==null)decodeRows(before);
   const {access,key}=await privateBackupKeys(crypto,secret);
   const headers={Authorization:'Bearer '+access,'Content-Type':'application/json'};
   const url=api+'/'+kind;
   const call=(method,body)=>client.fetch(url,{method,headers,credentials:'omit',cache:'no-store',redirect:'error',...(body?{body:JSON.stringify(body)}:{})});
   const hash=before===null?null:await digest(before);
   if(before!==null&&hash===last)return 'saved';
   const response=await call('GET');
   if(!response.ok&&response.status!==404)throw Error('Còpia remota no disponible.');
   const remote=response.ok?await response.json():null;
   let remoteRaw=null;
   if(remote){
     if(!/^[a-f0-9]{40}$/.test(remote.sha))throw Error('Versió de còpia no vàlida.');
     remoteRaw=encodeRows(decodeRows(await decryptPrivateBackup(crypto,key,kind,remote.packet)));
   }
   if(storage.getItem(storageKey)!==before)throw Error('Canvi local pendent.');
   if(before===null){
     if(remoteRaw===null)return 'empty';
     storage.setItem(storageKey,remoteRaw);storage.setItem(ack,await digest(remoteRaw));restore();return 'saved';
   }
   let raw=before;
   if(last===null&&remoteRaw!==null){
     // First migration, or a lost sync marker: preserve all existing entries; local edits win.
     const deleted=new Set(deletedIds);
     const rows=new Map(decodeRows(remoteRaw).filter(r=>!deleted.has(r.id)).map(r=>[r.id,r]));
     for(const row of decodeRows(before))rows.set(row.id,row);
     raw=encodeRows([...rows.values()]);decodeRows(raw);
     if(raw!==before){storage.setItem(storageKey,raw);restore();}
   }
   if(raw===remoteRaw){if(storage.getItem(storageKey)===raw)storage.setItem(ack,await digest(raw));return 'saved';}
   const packet=await encryptPrivateBackup(crypto,key,kind,raw);
   if(storage.getItem(storageKey)!==raw)throw Error('Canvi local pendent.');
   const write=await call('POST',{sha:remote?.sha||null,packet});
   if(!write.ok)throw Error('GitHub no ha confirmat la còpia.');
   const confirmed=await write.json();if(confirmed.confirmed!==true)throw Error('Còpia no confirmada.');
   if(storage.getItem(storageKey)===raw)storage.setItem(ack,await digest(raw));
   return 'saved';
 })();
}


// The same per-installation IndexedDB stores an independent complete snapshot, not
// only the cloud key. A transaction makes every local edit durable before UI success.
function privateDeviceRecord(indexedDB,field,change){
 return new Promise((resolve,reject)=>{
   const open=indexedDB.open('zonaok-private-backup-v1',1);
   open.onupgradeneeded=()=>{if(!open.result.objectStoreNames.contains('device'))open.result.createObjectStore('device');};
   open.onerror=()=>reject(Error('Magatzem privat no disponible.'));
   open.onblocked=()=>reject(Error('Magatzem privat bloquejat.'));
   open.onsuccess=()=>{
     const db=open.result;let result,failed;
     try{
       const tx=db.transaction('device',change?'readwrite':'readonly'),store=tx.objectStore('device'),req=store.get(field);
       req.onsuccess=()=>{try{
         const current=req.result??null;
         if(!change){result=current;return;}
         const next=change(current);result=next===undefined?current:next;
         if(next!==undefined)store.put(next,field);
       }catch(e){failed=e;tx.abort();}};
       tx.oncomplete=()=>{db.close();resolve(result??null);};
       tx.onabort=tx.onerror=()=>{db.close();reject(failed||Error('No s’ha pogut desar el registre privat.'));};
     }catch(e){db.close();reject(e);}
   };
 });
}
function privateLocalSnapshot(raw,decodeRows){
 try{if(raw!==null)decodeRows(raw);}catch{raw=null;}
 return {raw,ack:null,deleted:[]};
}
function privateEditedSnapshot(current,expectedRaw,raw,decodeRows){
 if(!current||current.raw!==expectedRaw)throw Error('El registre ha canviat en una altra finestra. Torna a provar-ho.');
 const previous=current.raw===null?[]:decodeRows(current.raw),next=decodeRows(raw),ids=new Set(next.map(r=>r.id));
 const deleted=new Set(current.deleted||[]);
 for(const row of previous)if(!ids.has(row.id))deleted.add(row.id);
 for(const id of ids)deleted.delete(id);
 return {raw,ack:current.ack??null,deleted:[...deleted]};
}
function samePrivateSnapshot(a,b){
 return !!a&&!!b&&a.raw===b.raw&&a.ack===b.ack&&JSON.stringify(a.deleted||[])===JSON.stringify(b.deleted||[]);
}
async function syncPrivateSnapshot(client,spec,record,secret,api){
 // Work against an isolated snapshot: localStorage may disappear or change while
 // the request is in flight, and must never become the source of a destructive PUT.
 const ack='zonaok.private.backup.ack.v1.'+spec.kind;
 const snapshot={...record,deleted:[...(record.deleted||[])]};
 const storage={getItem:k=>k===spec.storageKey?snapshot.raw:k===ack?snapshot.ack:null,
   setItem(k,v){if(k===spec.storageKey)snapshot.raw=v;else if(k===ack)snapshot.ack=v;}};
 let error=null;
 try{
   await privateBackupSync({localStorage:storage,crypto:client.crypto,fetch:client.fetch.bind(client)},
     {...spec,secret,api,restore(){},deletedIds:snapshot.deleted});
   snapshot.deleted=[];
 }catch(e){error=e;}
 return {snapshot,error};
}

if(typeof module!=='undefined'&&module.exports){module.exports={cleanPrivateTrainingPicture,samePrivateTrainingPicture,trainingCategorySelection,chosenTrainingCategory,canonicalTrainingCategory,trainingFavoriteTypes,campusChoiceInfo,campusChoiceKey,campusCategoryFollowed,campusDateFollowed,campusFavoriteCatalog,trainingCategoryChoices,trainingCategories,trainingTerritoryChoices,trainingTerritory,trainingIsFollowed,followedTrainingRows,showOrganizedEvents,isProgramFavorite,programTeamMatches,tournamentCategoryTeams,tournamentFollowed,selectionCanFollowCandidate,bracketForAudience,personalTournamentRows,reachableGroupRanks,createOK3X3Overlay,readTrainingNote,writeTrainingNote,privateDeviceRecord,privateLocalSnapshot,privateEditedSnapshot,samePrivateSnapshot,syncPrivateSnapshot,privateBackupKeys,encryptPrivateBackup,decryptPrivateBackup,privateBackupSync,tournamentProjection,tournamentMatchId,publicTournamentColor,tournamentColorKey,tournamentColorTones,tournamentFollowed,tournamentTeamRef,tournamentDisplayName,tournamentScoreSnapshot,tournamentPublicScoreRow,confirmTournamentPublicScore,entryColor,cardTones,trainingTypeChoices,trainingPictureId,campusMembers,validateCampusRows,trainingWire,savePublicCampus,friendlyCalendar,groupCalendarData,entryDetails,cleanRow,decode,encode,mergeRows,inPeriod,catalogFrom,categoryFamily,teamKey,scoresOnDevice,publicationMatch,redeemAdminEditorCode,isDay,localNow,cleanTraining,decodeTraining,encodeTraining,trainingKey,withoutDuplicates,TRAIN_TYPES,trainingCalendar,savePublicTraining,savePublicFriendly,publisherKeyFromInput,cleanSharedMatchDetail};return;}
const document=root.document;
root.ZonaOKTournamentColors={
 key:tournamentColorKey,
 resolve:publicTournamentColor,
 tones:tournamentColorTones,
 defaultColor:kind=>kind==='ok3x3'?OK3X3_COLOR:TOURNAMENT_COLOR
};

root.ZonaOKProjectPublishedTournament=(program,records,official,removed=[])=>{
 const valid=[];
 for(const raw of Array.isArray(records)?records:[]){try{valid.push({...publicationMatch(raw,false),visibility:'public'});}catch{}}
 return tournamentScoreSnapshot(tournamentProjection([program],valid,[],official,new Set(removed)));
};
if(document.documentElement.hasAttribute('data-zok-tournament-page'))return;
const catalogOnly=document.currentScript?.hasAttribute('data-zok-catalog-only')===true;
const make=(tag,cls,label)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(label!=null)e.textContent=label;return e;};
const applyEntryColor=(card,row)=>{
 const shared=publicTournamentColor(row),c=shared||entryColor(row);
 if(c==='default')return card;
 card.dataset.zokEntryColor=c;
 if(row.tournament){card.classList.add('zok-tournament-card');if(isOK3X3(row))card.classList.add('zok-ok3x3-card');card.dataset.tournamentId=row.tournament.id;
   card.style.setProperty('--accent',ENTRY_COLOR_HEX.test(c)&&c!==TOURNAMENT_COLOR?c:'#bd891b','important');
   card.setAttribute('aria-label',entryType(row)+' · '+row.tournament.name+' · '+row.home.name+' – '+row.away.name);}
 if(ENTRY_COLOR_HEX.test(c)){
   const {light,dark}=shared?tournamentColorTones(c):cardTones(c),bg=card.classList.contains('zok-friendly-player-card')?dark:light;
   card.style.setProperty('--zok-entry-light',light);
   card.style.setProperty('--zok-entry-dark',dark);
   card.style.setProperty('--tint',bg,'important');
   card.style.setProperty('background-color',bg,'important');
 }
 return card;
};
const button=(label,cls='')=>{const b=make('button',cls,label);b.type='button';return b;};
let week,resultsView,homeHost,homeStatus,dialog,openingId=0,catalog,catalogLoad,publicRows=[],publicTrainings=[],publicRead=null,homeCount,saveICS;
let trainingRevision=0, uploadedTrainings=[], legacyTrainings=[];
let friendlyRevision=0, uploadedFriendlies=[], legacyFriendlies=[], publicFriendlyDetail=false;
const PUBLIC='zonaok-amistosos-publics.json';
const tournamentPrograms=new Map(),ok3x3Overlay=createOK3X3Overlay(tournamentPrograms);
let hortaResults=null;
let tournamentTeamLinks=null;
const publicWithTournaments=(local=[])=>tournamentProjection([...tournamentPrograms.values()],publicRows,local,hortaResults,removedFriendly,tournamentTeamLinks);
function allMatchEntries(local){
 const published=publicWithTournaments(local), known=new Map(published.filter(r=>r.tournament).map(r=>[r.id,r.tournament]));
 return scoresOnDevice(published,local.filter(r=>!known.has(r.id)||known.get(r.id).shared));
}
const editorState={role:'',training:new Set(),friendly:new Set()};
const removedTraining=new Set(),removedFriendly=new Set();
let editorStateRun, editorStateChecked=0;
function canManage(row,kind='friendly'){
 if(!row)return false;
 return editorState.role==='admin'||editorState[kind].has(row.id);
}
// A stalled request (or body) must not leave the editor stuck. The server
// is still the only authority for permission; errors never grant access.
async function requestEditorPermission(key,action,url=trainingWriteUrl,limit=7000){
 const controller=new AbortController();let timer;
 try{
  return await Promise.race([
   (async()=>{
    const r=await root.fetch(url,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,
      headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({action})});
    if(r.status===401||r.status===403)return {state:'rejected'};
    if(!r.ok)return {state:'unavailable'};
    const p=await r.json();
    if(!p?.confirmed||p.action!==action||!['admin','creator'].includes(p.role))return {state:'unavailable'};
    return {state:'verified',permission:p};
   })(),
   new Promise(resolve=>{timer=setTimeout(()=>{resolve({state:'unavailable'});controller.abort();},limit);})
  ]);
 }catch{return {state:'unavailable'};}finally{clearTimeout(timer);}
}
function rememberedPublisher(){
 try{const key=root.localStorage.getItem(trainingWriteKey);return trainingKeyPattern.test(key||'')?key:'';}catch{return '';}
}
async function refreshEditorState(force=false){
 if(editorStateRun)return editorStateRun;
 if(!force&&Date.now()-editorStateChecked<60000)return 'verified';
 const key=rememberedPublisher();if(!key)return 'missing';
 editorStateRun=(async()=>{try{
   // An admin does not need the database inventory of owned entries.
   const result=await publicationAuthority(key,true);
   const {permission:p,state}=result;
   if(rememberedPublisher()!==key)return 'missing';
   if(state==='rejected'){editorState.role='';editorState.training.clear();editorState.friendly.clear();editorStateChecked=0;}
   if(state!=='verified')return state;
   editorState.role=p.role;editorState.training=new Set(Array.isArray(p.trainingIds)?p.trainingIds:[]);editorState.friendly=new Set(Array.isArray(p.friendlyIds)?p.friendlyIds:[]);editorStateChecked=Date.now();paint();return 'verified';
 }catch{return 'unavailable';}finally{editorStateRun=null;}})();return editorStateRun;
}
async function publicationAuthority(key,withOwnership){
 const probes=[friendlyBridge+'trainings',trainingWriteUrl];
 const work=probes.map(async (url,i)=>{
   const identity=await requestEditorPermission(key,'verify',url,11000);
   const result=!withOwnership||identity.state!=='verified'||identity.permission.role==='admin'?identity:await requestEditorPermission(key,'mine',url,11000);
   return {...result,i};
 });
 // Both routes end at the same permission authority. The first verified
 // connection wins; a network failure must not mask a response from the other.
 try{return await Promise.any(work.map(a=>a.then(x=>x.state==='verified'?x:Promise.reject(x.state))));}
 catch(error){return {state:error.errors?.includes('rejected')?'rejected':'unavailable'};}
}
async function friendlyPublisher(record){
 const key=rememberedPublisher();
 if(!key)throw Error('Activa un cop el permís de publicació de ZonaOK en aquest dispositiu.');
 const resolved=await publicationAuthority(key,!!record);
 if(resolved.state==='rejected')throw Error('El permís per publicar no és vàlid en aquest dispositiu.');
 if(resolved.state!=='verified')throw Error('ZonaOK no ha pogut connectar amb el servei de publicació. El partit públic no ha canviat.');
 if(key!==rememberedPublisher())throw Error('El permís del dispositiu ha canviat. Torna a provar-ho.');
 const p=resolved.permission;
 if(record&&p.role!=='admin'&&!(Array.isArray(p.friendlyIds)&&p.friendlyIds.includes(record.id)))
   throw Error('Només qui ha creat l’amistós o l’administrador el pot modificar.');
 return {key,url:resolved.i===0?friendlyReadUrl:friendlyWriteUrl};
}
function boundedFriendlyWork(promise,limit,message){
 let timer;
 return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),limit);})]).finally(()=>clearTimeout(timer));
}
function publishFriendlyBounded(row,{key,url}={key:rememberedPublisher(),url:friendlyWriteUrl}){
 const controller=new AbortController();
 return boundedFriendlyWork(savePublicFriendly((url,options)=>root.fetch(url,{...options,signal:controller.signal}),key,row,url),14000,
  'No s’ha pogut confirmar que s’hagi desat. Revisa el marcador i torna-ho a provar sense tancar l’editor.').finally(()=>controller.abort());
}
async function removeSharedTrainingOrMatch(kind,id){
 const key=root.localStorage.getItem(trainingWriteKey);
 if(!trainingKeyPattern.test(key||''))throw Error('Aquest dispositiu no té permís de publicació.');
 const r=await root.fetch(kind==='friendly'?friendlyWriteUrl:trainingWriteUrl,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({action:'remove',id})});
 if(!r.ok)throw Error('No s’ha pogut eliminar el registre públic.');
 const p=await r.json();
 if(!p.confirmed||p.action!=='remove'||p.id!==id)throw Error('El servidor no ha confirmat l’eliminació.');
 if(kind==='friendly'){friendlyRevision++;removedFriendly.add(id);uploadedFriendlies=uploadedFriendlies.filter(o=>o.id!==id);publicRows=publicRows.filter(o=>o.id!==id);}
 else{trainingRevision++;removedTraining.add(id);publicTrainingPhotos.delete(id);uploadedTrainings=uploadedTrainings.filter(o=>o.id!==id);publicTrainings=publicTrainings.filter(o=>o.id!==id);}
 editorState[kind].delete(id);paint();
}

let backupRun=null,backupAgain=false,backupStatus='';
const backupApi=trainingWriteUrl.replace(/\/trainings$/,'/private-backups');
function privateBackupNotice(){
 // La còpia privada continua funcionant; no mostrem l’estat tècnic a la portada.
}
// Existing key and permanent event snapshots share the per-installation database.
const privateSpecs={
 friendlies:{kind:'friendlies',storageKey:KEY,decodeRows:decode,encodeRows:encode},
 trainings:{kind:'trainings',storageKey:TRAIN_KEY,decodeRows:decodeTraining,encodeRows:encodeTraining}
};
const privateRecords={};
const privateRecordField=kind=>'events:'+kind;
function legacyItem(key){try{return root.localStorage.getItem(key);}catch{return null;}}
function mirrorPrivate(spec,record){
 try{
   if(record.raw!==null&&legacyItem(spec.storageKey)!==record.raw)root.localStorage.setItem(spec.storageKey,record.raw);
   const ackKey='zonaok.private.backup.ack.v1.'+spec.kind;
   if(record.ack&&legacyItem(ackKey)!==record.ack)root.localStorage.setItem(ackKey,record.ack);
   else if(!record.ack&&legacyItem(ackKey)!==null)root.localStorage.removeItem(ackKey);
 }catch{/* IndexedDB remains the authoritative copy. */}
}
async function loadPrivateRecord(spec){
 const kind=spec.kind;
 if(root.indexedDB){
   const record=await privateDeviceRecord(root.indexedDB,privateRecordField(kind),current=>{
     if(current&&Object.hasOwn(current,'raw')){try{if(current.raw!==null)spec.decodeRows(current.raw);return undefined;}catch{}}
     return privateLocalSnapshot(legacyItem(spec.storageKey),spec.decodeRows);
   });
   if(record.raw!==null)spec.decodeRows(record.raw);
   privateRecords[kind]=record;mirrorPrivate(spec,record);return record;
 }
 if(!privateRecords[kind])privateRecords[kind]={...privateLocalSnapshot(legacyItem(spec.storageKey),spec.decodeRows),ack:legacyItem('zonaok.private.backup.ack.v1.'+kind)};
 return privateRecords[kind];
}
async function refreshPrivateRecords(){
 const results=await Promise.allSettled(Object.values(privateSpecs).map(spec=>loadPrivateRecord(spec)));
 paint();
 if(results.some(r=>r.status==='rejected'))throw Error('Còpia local parcial.');
}
async function savePrivateRecord(spec,raw,expected){
 if(root.indexedDB){
   const record=await privateDeviceRecord(root.indexedDB,privateRecordField(spec.kind),
     current=>privateEditedSnapshot(current,expected,raw,spec.decodeRows));
   privateRecords[spec.kind]=record;mirrorPrivate(spec,record);
 }else{
   const current=privateRecords[spec.kind]||await loadPrivateRecord(spec);
   const record=privateEditedSnapshot(current,expected,raw,spec.decodeRows);
   root.localStorage.setItem(spec.storageKey,raw);privateRecords[spec.kind]=record;
 }
 backupStatus='Desat al dispositiu · Còpia GitHub pendent de confirmació.';privateBackupNotice();
 paint();void syncPrivateEvents();
}
async function backupKeyDB(value){
 if(!root.indexedDB)return null;
 return privateDeviceRecord(root.indexedDB,'key',value?()=>value:undefined);
}
async function profileLinkExists(){
 if(root.ZonaOKProfileSync?.local)return !!await root.ZonaOKProfileSync.local();
 if(!root.indexedDB)return false;
 return new Promise((resolve,reject)=>{
  const req=root.indexedDB.open('zonaok-profile-sync-v1',1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('local'))req.result.createObjectStore('local');};
  req.onerror=req.onblocked=()=>reject(Error('No s’ha pogut comprovar el perfil privat.'));
  req.onsuccess=()=>{const db=req.result,tx=db.transaction('local','readonly'),r=tx.objectStore('local').get('state');
   tx.oncomplete=()=>{db.close();resolve(!!r.result);};tx.onabort=tx.onerror=()=>{db.close();reject(Error('No s’ha pogut comprovar el perfil privat.'));};};
 });
}
function syncPrivateEvents(){
 if(!root.crypto?.subtle||!root.fetch)return;
 if(backupRun){backupAgain=true;return backupRun;}
 const run=async()=>{
   try{
     // A linked profile is the single private authority. The old installation
     // backup stays intact but cannot merge deleted recipient data back in.
     if(await profileLinkExists())return;
     await refreshPrivateRecords();
     let secret=legacyItem(PRIVATE_BACKUP_KEY);
     const dbSecret=await backupKeyDB();
     if(!secret&&/^[a-f0-9]{64}$/.test(dbSecret||'')){secret=dbSecret;try{root.localStorage.setItem(PRIVATE_BACKUP_KEY,secret);}catch{}}
     if(secret&&dbSecret&&secret!==dbSecret)throw Error('Claus privades diferents; còpia pausada.');
     if(!secret){
       if(!Object.values(privateRecords).some(r=>r.raw!==null))return;
       secret=backupHex(root.crypto.getRandomValues(new Uint8Array(32)));
       if(root.indexedDB)await backupKeyDB(secret);
       try{root.localStorage.setItem(PRIVATE_BACKUP_KEY,secret);}catch{if(!root.indexedDB)throw Error('Clau local no desada.');}
     }
     if(!/^[a-f0-9]{64}$/.test(secret))throw Error('Clau de còpia no vàlida.');
     if(!dbSecret&&root.indexedDB)await backupKeyDB(secret);
     const results=await Promise.allSettled(Object.values(privateSpecs).map(async spec=>{
       const before=privateRecords[spec.kind],result=await syncPrivateSnapshot(root,spec,before,secret,backupApi);
       if(root.indexedDB){
         const record=await privateDeviceRecord(root.indexedDB,privateRecordField(spec.kind),current=>{
           if(!samePrivateSnapshot(current,before)){backupAgain=true;return undefined;}
           return samePrivateSnapshot(current,result.snapshot)?undefined:result.snapshot;
         });
         privateRecords[spec.kind]=record;mirrorPrivate(spec,record);
       }else if(samePrivateSnapshot(privateRecords[spec.kind],before)){
         privateRecords[spec.kind]=result.snapshot;mirrorPrivate(spec,result.snapshot);
       }else backupAgain=true;
       if(result.error)throw result.error;
     }));
     paint();
     const failed=results.some(r=>r.status==='rejected');
     const next=failed?'Desat al dispositiu · Còpia GitHub pendent de confirmació.':'Còpia privada a GitHub sincronitzada.';
     if(next!==backupStatus){backupStatus=next;privateBackupNotice();}
   }catch{backupStatus='Còpia privada GitHub pendent; es mantenen les dades locals.';privateBackupNotice();}
 };
 backupRun=(root.navigator?.locks?root.navigator.locks.request('zonaok-private-backup-v1',run):run()).catch(()=>{backupStatus='Còpia privada GitHub pendent; es mantenen les dades locals.';privateBackupNotice();}).finally(()=>{backupRun=null;if(backupAgain){backupAgain=false;void syncPrivateEvents();}});
 return backupRun;
}

// Private profile adapter: authoritative per-installation records only.
root.ZonaOKProfileEvents={
 async snapshot({includePhotos=true}={}){
  const result={};
  for(const [kind,spec] of Object.entries(privateSpecs)){
   const r=await loadPrivateRecord(spec);
   const rows=r.raw===null?[]:spec.decodeRows(r.raw);
   result[kind]={raw:r.raw,rows,...(kind==='trainings'?{notes:Object.fromEntries(rows.map(row=>[row.id,deviceTrainingNote(row.id)]))}:{})};
  }
  const inviteKey=root.ZonaOKPrivateInvites?.storeKey;
  if(inviteKey){
   const raw=root.localStorage.getItem(inviteKey),list=raw===null?[]:JSON.parse(raw);
   if(!Array.isArray(list)||list.length>500)throw Error('Registre d’invitacions no vàlid.');
   const rows=[];
   for(const entry of list){
    if(!/^invite-[0-9a-f]{48}$/.test(entry?.id||''))throw Error('Invitació no vàlida.');
    const packet=root.ZonaOKPrivateInvites.verify(entry.packet,(kind,row)=>kind==='training'?cleanTraining(row):cleanRow(row));
    const hash=backupHex(await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(packet))));
    if(entry.id!=='invite-'+hash.slice(0,48))throw Error('Identitat d’invitació no vàlida.');
    rows.push({id:entry.id,packet});
   }
   result.invites={raw,rows};
  }else result.invites={raw:null,rows:[]};
  result.photos=includePhotos?await snapshotTrainingPictures():null;
  return result;
 },
 async apply(expected,rows,notes={},invites=[],photos=null){
  // Validate both packets before writing either one. Existing backup keys and
  // public records remain untouched; normal private write records deletions.
  const packets={},pictures=Object.create(null);
  for(const [kind,spec] of Object.entries(privateSpecs))packets[kind]=spec.encodeRows(rows[kind]);
  for(const [id,p] of Object.entries(photos||{})){if(!trainingPictureKey(id))throw Error('Identitat de foto no vàlida.');pictures[id]=cleanPrivateTrainingPicture(p);}
  const inviteKey=root.ZonaOKPrivateInvites?.storeKey;
  if(invites.length>500||(!inviteKey&&invites.length))throw Error('Registre d’invitacions no disponible.');
  if(inviteKey&&root.localStorage.getItem(inviteKey)!==expected.invites?.raw)throw Error('Les invitacions han canviat. Torna a sincronitzar.');
  for(const entry of invites){
   const packet=root.ZonaOKPrivateInvites.verify(entry.packet,(kind,row)=>kind==='training'?cleanTraining(row):cleanRow(row));
   const hash=backupHex(await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(packet))));
   if(entry.id!=='invite-'+hash.slice(0,48))throw Error('Identitat d’invitació no vàlida.');
  }
  for(const [kind,spec] of Object.entries(privateSpecs)){
   const r=await loadPrivateRecord(spec);
   if(r.raw!==expected[kind].raw)throw Error('El registre privat ha canviat. Torna a sincronitzar.');
   if(kind==='trainings'&&Object.entries(expected[kind].notes||{}).some(([id,note])=>deviceTrainingNote(id)!==note))throw Error('Una nota privada ha canviat. Torna a sincronitzar.');
  }
  if(!root.indexedDB)throw Error('Magatzem privat no disponible.');
  // Read/check/update both event records in one IndexedDB transaction. If any
  // native editor or old backup raced the sync, abort without changing either.
  const next=await new Promise((resolve,reject)=>{
   const open=root.indexedDB.open('zonaok-private-backup-v1',1),result={};let failed=null;
   open.onerror=open.onblocked=()=>reject(Error('Magatzem privat no disponible.'));
   open.onsuccess=()=>{
    const db=open.result,tx=db.transaction('device','readwrite'),st=tx.objectStore('device');
    for(const [kind,spec] of Object.entries(privateSpecs)){
     const req=st.get(privateRecordField(kind));
     req.onsuccess=()=>{try{
      const current=req.result;
      if(!current||current.raw!==expected[kind].raw)throw Error('El registre privat ha canviat. Torna a sincronitzar.');
      if((current.raw===null&&rows[kind].length===0)||packets[kind]===current.raw){result[kind]=current;return;}
      const record=privateEditedSnapshot(current,current.raw,packets[kind],spec.decodeRows);
      st.put(record,privateRecordField(kind));result[kind]=record;
     }catch(e){failed=e;tx.abort();}};
    }
    // Compare and replace private photographs in the same transaction as events.
    if(photos!==null)scanTrainingPictures(st,current=>{try{
     const before=expected.photos||{};
     for(const id of new Set([...Object.keys(current),...Object.keys(before)]))if(!samePrivateTrainingPicture(current[id]||null,before[id]||null))throw Error('Una foto privada ha canviat. Torna a sincronitzar.');
     for(const id of new Set([...Object.keys(current),...Object.keys(pictures)])){
      if(samePrivateTrainingPicture(current[id]||null,pictures[id]||null))continue;
      if(pictures[id])st.put(pictures[id],trainingPictureKey(id));else st.delete(trainingPictureKey(id));
     }
    }catch(e){failed=e;tx.abort();}},e=>{failed=e;tx.abort();});
    tx.oncomplete=()=>{db.close();resolve(result);};
    tx.onabort=tx.onerror=()=>{db.close();reject(failed||Error('No s’ha pogut desar el registre privat.'));};
   };
  });
  for(const [kind,spec] of Object.entries(privateSpecs)){privateRecords[kind]=next[kind];mirrorPrivate(spec,next[kind]);}
  if(photos!==null)for(const id of new Set([...Object.keys(expected.photos||{}),...Object.keys(pictures)]))trainingPictures.set(id,Promise.resolve(pictures[id]||null));
  for(const id of new Set([...Object.keys(expected.trainings.notes||{}),...rows.trainings.map(row=>row.id)])){const current=deviceTrainingNote(id),next=notes[id]||'';if(current!==next){if(current!==(expected.trainings.notes?.[id]||''))throw Error('Una nota privada ha canviat. Torna a sincronitzar.');writeTrainingNote(root.localStorage,id,next);}}
  void syncPrivateEvents();
  if(inviteKey&&(invites.length||expected.invites?.raw!==null)){
   if(root.localStorage.getItem(inviteKey)!==expected.invites?.raw)throw Error('Les invitacions han canviat. Torna a sincronitzar.');
   root.localStorage.setItem(inviteKey,JSON.stringify(invites));
  }
  paint();
 }
};
const attached=new Map();
function readPrivate(spec,label){
 try{const raw=privateRecords[spec.kind]?privateRecords[spec.kind].raw:legacyItem(spec.storageKey);
   return {rows:raw?spec.decodeRows(raw):[],raw,error:''};
 }catch{return {rows:[],raw:null,error:'No s’han pogut llegir els '+label+' d’aquest dispositiu.'};}
}
const read=()=>readPrivate(privateSpecs.friendlies,'amistosos');
const readTrainings=()=>readPrivate(privateSpecs.trainings,'entrenaments');
async function write(rows,expected=read().raw){
 if(rows.length>MAX)throw Error('Ja tens 500 amistosos desats.');
 if(!privateRecords.friendlies)await loadPrivateRecord(privateSpecs.friendlies);
 await savePrivateRecord(privateSpecs.friendlies,encode(rows),expected);
}
async function writeTrainings(rows,expected=readTrainings().raw){
 if(rows.length>MAX)throw Error('Ja tens 500 entrenaments desats.');
 if(!privateRecords.trainings)await loadPrivateRecord(privateSpecs.trainings);
 await savePrivateRecord(privateSpecs.trainings,encodeTraining(rows),expected);
}
const range=()=>{const today=localNow().slice(0,10),dow=new Date(today+'T12:00:00Z').getUTCDay();const start=dayShift(today,-(dow+6)%7);return {start,end:dayShift(start,6)};};
const order=(a,b)=>(a.date+'T'+a.time).localeCompare(b.date+'T'+b.time);
function friendlyFixture(r){return {id:r.id,iso:r.date,time:r.time,competition:r.category,
  home:tournamentDisplayName(r.home.name,r.home.catalog),away:tournamentDisplayName(r.away.name,r.away.catalog),
  homeScore:r.homeScore,awayScore:r.awayScore,venue:r.venue,federation:(r.home.catalog||r.home).scope,...(r.tournament?{followedTournament:r._followed!==false}:{}),...(isOK3X3(r)?{organizerRosterOnly:true}:{}),
  ...(r.home.catalog?{homeCatalog:r.home.catalog}:{}),...(r.away.catalog?{awayCatalog:r.away.catalog}:{})};}
function friendlyBadge(r){
 if(!r.tournament)return make('span','zok-friendly-label',entryType(r));
 const b=button(entryType(r),'zok-friendly-label zok-open-tournament'+(isOK3X3(r)?' zok-ok3x3-badge':''));
 b.title=[r.tournament.name,r.tournament.phase].filter(Boolean).join(' · ');
 b.setAttribute('aria-label',entryType(r)+': '+r.tournament.name+' · '+r.category);
 b.setAttribute('aria-haspopup','dialog');
 b.onclick=e=>{e.preventDefault();e.stopPropagation();openTournamentPanel(false,b,r.tournament);};
 return b;
}
function friendlyCategory(r){const badge=make('span','zok-friendly-category',r.category);badge.title=r.category;return badge;}
function eventEditor(kind,r,live=false,prepareOnly=false){return kind==='training'?openTraining(r):(live||r.tournament)&&!r.tournament?.pending?openFriendlyLive(r,null,prepareOnly):openEditor(r,false,false,prepareOnly);}
const privateInvites=root.ZonaOKPrivateInvites;
const cleanInvited=(kind,row)=>kind==='training'?cleanTraining(row):cleanRow(row);
const inviteUI=privateInvites?.makeUI({win:root,clean:cleanInvited,make,button,pane:label=>{
 const d=ensureDialog('',false);d.setAttribute('aria-label',label);
 d.replaceChildren(titleBar(label));showEventDialog(d);return d;
},paint,durationLabel,trainingLabel});
function invitedRows(kind){try{return privateInvites?.rows(root.localStorage,cleanInvited,kind)||[];}catch{return [];}}
async function eventMenu(kind,r,live=false,retry=false){
 if(inviteUI&&(r.invitation||r.visibility!=='public'&&!r.tournament)){
  inviteUI.menu(kind,r,()=>eventEditor(kind,r,kind==='friendly'||live));return;
 }
 const mayEdit=()=>canManage(r,kind)||!!r.tournament&&!!editorState.role&&!r.tournament.publicScore&&!r.tournament.shared;
 if(r.visibility!=='public'||mayEdit()){void eventEditor(kind,r,live);return;}
 // A device with a saved key can prepare a public friendly edit immediately.
 // No public mutation is possible until the real server confirms permission.
 if(kind==='friendly'&&!r.tournament?.pending&&rememberedPublisher()){
  void eventEditor(kind,r,live,true);return;
 }
 const token=++openingId,d=ensureDialog('',kind!=='training'||!!trainingDirectory?.view.open), status=make('p','zok-friendly-status','Comprovant els permisos…');
 status.setAttribute('role','status');
 d.replaceChildren(titleBar(kind==='training'?'Opcions de l’entrenament':r.tournament?'Opcions del partit de torneig':'Opcions de l’amistós'),status);
 showEventDialog(d);
 const state=await refreshEditorState(retry);
 if(token!==openingId||!d.open)return;
 if(mayEdit()){void eventEditor(kind,r,live);return;}
 if(state==='unavailable'){
  status.textContent='Ara no s’han pogut comprovar els permisos. No s’ha modificat el partit.';
  const again=button('Torna-ho a provar','zok-friendly-primary');
  again.onclick=()=>void eventMenu(kind,r,live,true);d.append(again);return;
 }
 if(editorState.role==='creator'){status.textContent='Aquesta entrada és pública. Només qui l’ha creat o l’administrador pot editar-la o eliminar-la.';return;}
 const form=make('form','zok-friendly-form'),label=make('label','zok-friendly-field','Enllaç privat o codi temporal'),field=make('input');
 field.type='password';field.placeholder='Enganxa-hi l’enllaç o el codi';field.autocomplete='off';field.autocapitalize='none';field.spellcheck=false;field.maxLength=400;label.append(field);
 const activate=make('button','zok-friendly-primary','Activa en aquesta app');activate.type='submit';
 status.textContent=state==='rejected'?'El permís d’aquest dispositiu ja no és vàlid. Activa’l amb l’enllaç privat.':'Aquest dispositiu no té el permís activat. Enganxa l’enllaç privat original o el codi temporal del teu Mac.';
 form.append(label,activate);
 form.onsubmit=async e=>{
   e.preventDefault();if(activate.disabled)return;
   const raw=field.value.trim(),pairing=adminPairCodePattern.test(raw);
   let key=publisherKeyFromInput(raw,root.location.origin);
   if(!key&&!pairing){status.textContent='Aquest enllaç o codi d’activació no és vàlid.';return;}
   activate.disabled=true;status.textContent='Activant el permís…';
   try{
     if(pairing)key=await redeemAdminEditorCode(root.fetch.bind(root),raw,root.location.origin);
     const {state:activation,permission:p}=await publicationAuthority(key,false);
     if(activation==='unavailable'){status.textContent='El servidor no ha respost. Torna-ho a provar.';return;}
     if(activation!=='verified')throw Error('Permís no confirmat.');
     root.localStorage.setItem(trainingWriteKey,key);
     field.value='';editorState.role=p.role;editorState.training.clear();editorState.friendly.clear();editorStateChecked=0;
     const ownership=p.role==='creator'?await refreshEditorState(true):'verified';
     paint();if(token!==openingId||!d.open)return;
     if(ownership==='unavailable'){
      status.textContent='El permís s’ha activat, però encara no s’ha pogut comprovar si ets el creador d’aquest partit.';
      const again=button('Torna-ho a provar','zok-friendly-primary');
      again.onclick=()=>void eventMenu(kind,r,live,true);form.replaceWith(again);return;
     }
     if(mayEdit())void eventEditor(kind,r,live);
     else{status.textContent='Permís activat. Només pots editar les entrades que has creat.';form.remove();}
   }catch{status.textContent='No s’ha pogut activar el permís. Comprova l’enllaç i torna-ho a provar.';}
   finally{activate.disabled=false;}
 };
 d.append(form);
}
function friendlyMore(r,iconOnly=false){
 const icon=iconOnly===true;
 const invited=r.invitation===true, options=invited||r.visibility!=='public'&&!r.tournament;
 const label=invited?'Opcions de la còpia':options?'Opcions de l’amistós':'Edita partit';
 const b=button(options?'⋯':icon?'':label,'zok-friendly-more'+(icon?' zok-friendly-more-icon':''));b.title=label;
 if(icon&&!options)b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 16 11-11 4 4L8 20H4zM13 7l4 4"/></svg>';
 b.setAttribute('aria-label',label+': '+r.home.name+' – '+r.away.name);
 b.onclick=()=>void eventMenu('friendly',r,true);return b;
}
function bracketSlot(r){
 const n=make('div','zok-bracket-slot');
 const status=r.bracketDisplay?.status||'waiting',knownOpponent=status==='opponent';
 const phase=r.tournament.phase,venue=r.venue;
 const court=String(venue||'').replace(/^CEM Horta\s*·\s*/i,'').replace(/^Pista\s+/i,'').replace(/\s*\((?:terratzo|parquet)\)\s*$/i,'');
 const label=[phase,court].filter(Boolean).join(' · ');
 const teams=r.home.name+' – '+r.away.name;
 const reason=(r.bracketDisplay?.reasons||[]).join(' o ');
 const details=[bracketLabel(r),phase,venue,teams,reason].filter(Boolean).join(' · ');
 n.dataset.bracketStatus=status;n.setAttribute('role','group');n.setAttribute('aria-label',details);n.title=details;
 if(label)n.append(make('strong','zok-bracket-location',label));
 if(knownOpponent)n.append(make('small','zok-bracket-opponent','Rival pendent'));
 const refs=make('small','zok-bracket-refs',teams);refs.setAttribute('aria-hidden','true');n.append(refs);
 return n;
}
function markProvisionalBracket(card,r){
 const status=r.bracketDisplay?.status||'waiting';
 card.classList.add('zok-bracket-pending');card.dataset.zokBracketStatus=status;
 if(status==='opponent')return;
 const mark=make('span','zok-bracket-watermark','?');mark.setAttribute('aria-hidden','true');
 card.append(mark);
}
function drawCard(r,compact=false){
 const provisional=provisionalBracket(r);
 const shared=r.visibility==='public', card=make('article','match gray zok-friendly-card');card.dataset.friendlyId=r.id;
 card.dataset.zokAgendaTime=r.date+'T'+r.time;
 if(!provisional)card.dataset.zokPlanning=JSON.stringify({id:'friendly:'+r.id,date:r.date,time:r.time,title:r.home.name+' – '+r.away.name,category:r.category,venue:r.venue,duration:r.durationMinutes,kind:'friendly'});
 const fixture=friendlyFixture(r);
 root.ZonaOKApplyFavoriteCardColor?.(card,fixture);
 const device=localFriendlyScore(r);
 const top=make('div','match-top'),scope=make('small','zok-friendly-scope',device||r.tournament?.localEdit?'Còpia local':shared?'Públic':'Privat');
 top.append(make('span','pill',r.category),friendlyBadge(r),scope);
 const edit=button('⋯','zok-friendly-edit');edit.setAttribute('aria-label',(r.invitation?'Opcions de la còpia: ':'Opcions del partit: ')+r.home.name+' – '+r.away.name);edit.title=r.tournament?'Opcions del torneig':'Opcions de l’amistós';
 edit.onclick=()=>void eventMenu('friendly',r);if(!provisional)top.append(edit);
 const date=make('div','match-date');date.append(make('strong','',labelTime(r)+durationSuffix(r)),make('small','',longDate.format(new Date(r.date+'T12:00:00Z'))));
 const teams=make('div','teams'),side=(t,key)=>{
  const d=make('div','side'),crest=make('div','crest');
  const linked=t.catalog||t,shown=tournamentDisplayName(t.name,t.catalog);
  const src=['ok3x3','ok4x4'].includes(r.tournament?.kind)?'':root.ZonaOKFavoriteLogoFor?.(linked.name);
  if(typeof src==='string'&&/^https?:\/\//i.test(src)){const img=make('img');img.src=src;img.alt='';img.loading='lazy';img.onerror=()=>{crest.replaceChildren(make('span','crest-fallback',t.name[0]));};crest.append(img);}
  else crest.append(make('span','crest-fallback',t.name[0]));
  const nameNode=make('strong','',shown.toLocaleUpperCase('ca'));nameNode.style.setProperty('font-weight','600','important');d.append(crest,nameNode);
  const resolved=!r.tournament?.bracket||r.tournament[key+'Resolved'];
  if(resolved){
    let selected={};try{selected=JSON.parse(root.localStorage.getItem(FAVORITES_KEY)||'{}')}catch{}
    const exact={...fixture,[key]:linked.name,competition:linked.category||r.category,federation:linked.scope};
    const followed=r.tournament?selectionCanFollowCandidate(r,t,selected):root.ZonaOKCompactFavoriteSide?.(exact,key);
    if(followed){nameNode.classList.add('zok-followed-team-name');nameNode.style.setProperty('font-weight','900','important');}
  }
  if(!r.invitation&&(t.catalog||!r.tournament))root.ZonaOKTeamLink?.bind(d,{...fixture,[key]:linked.name,...(linked.teamId?{[key+'TeamId']:linked.teamId}:{}),competition:linked.category||r.category,federation:linked.scope},key,shown);
  return d;
 };
 const score=device||r,active=friendlyLiveState(r);
 const recorded=score.homeScore!==null&&score.awayScore!==null;
 const phase=latestFriendlyPhase(Array.isArray(score.matchLog)&&score.matchLog.length?score.matchLog:Array.isArray(score.detail?.events)?score.detail.events:[]);
 const elapsed=Date.parse(localNow()+'Z')-Date.parse(r.date+'T'+r.time+'Z');
 const finished=r.tournament?.finished===true||phase?.kind==='final'||(!phase&&recorded&&elapsed>=(r.durationMinutes||120)*60000);
 if(recorded)card.dataset.zokFriendlyResult='1';
 const middle=make('div','middle');if(!provisional){
   const shown=active&&legitScore(active)?active:score;
   middle.append(make('div','score',shown.homeScore===null?'– : –':shown.homeScore+' : '+shown.awayScore));
   if(active){card.classList.add('zok-live-card');if(legitScore(active))card.classList.add('zok-live-score');middle.append(liveBadgeFriendly(active));}
   else middle.append(make('small','score-note',device?'Només en aquest dispositiu':score.homeScore===null?'Pendent':finished?'Final':'Resultat'));
 }
 teams.append(side(r.home,'home'),middle,side(r.away,'away'));
 if(provisional)markProvisionalBracket(card,r);
 if(compact){
   card.classList.add('zok-friendly-compact');
   // La temporada amaga .match-top; el distintiu ha d'anar a la capçalera visible.
   const head=make('div','match-date zok-friendly-compact-head'),extra=make('div','zok-friendly-header-extra');
   extra.append(friendlyCategory(r),friendlyBadge(r));if(!provisional)extra.append(friendlyMore(r,true));if(device)extra.append(make('small','zok-duration-chip','Còpia local'));if(r.durationMinutes)extra.append(make('small','zok-duration-chip',durationLabel(r.durationMinutes)));
   head.append(make('small','zok-recent-day',shortDay.format(new Date(r.date+'T12:00:00Z'))),make('strong','zok-recent-time',labelTime(r)),extra);
   card.append(head,teams);if(provisional){card.append(bracketSlot(r));return card;}card.append(friendlyActions(r,true));return bindFriendlyDetailCard(card,r);
 }
 card.append(top,date,teams);
 if(provisional)card.append(bracketSlot(r));
 else if(r.tournament)card.append(make('div','zok-tournament-event-name',[r.tournament.name,r.tournament.phase].filter(Boolean).join(' · ')));
 if(r.venue&&!provisional){const venue=make('div','venue');venue.append(make('strong','','📍 '+(root.ZonaOKVenueLabel?.(r.venue)??r.venue)));card.append(venue);}
 if(!provisional)card.append(friendlyActions(r));card.classList.add('zok-home-official');return card;
}
function friendlyActions(r,onlyIfRecorded=false){
 const actions=make('div','match-actions zok-friendly-match-actions');
 const maps=make('a','light','↗ Google Maps');maps.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(r.venue||r.home.name+' '+r.away.name);maps.target='_blank';maps.rel='noopener noreferrer';
 const detail=button('Detall del partit','zok-home-acta zok-friendly-read');detail.setAttribute('aria-haspopup','dialog');
 const icon=make('span','zok-duel-button-glyph','⌕'),label=make('span','zok-duel-button-text','Detall del partit');icon.setAttribute('aria-hidden','true');detail.classList.add('zok-duel-button-layout');detail.replaceChildren(icon,document.createTextNode(' '),label);
 detail.onclick=e=>{e.stopPropagation();showPublicFriendlyDetails(r,detail);};
 const cal=button('▦ Calendari','zok-calendar-btn');cal.type='button';cal.title='Afegir al calendari';cal.setAttribute('aria-label','Afegir al calendari: '+r.home.name+' contra '+r.away.name);cal.disabled=!isDay(r.date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time)||provisionalBracket(r);cal.onclick=e=>{e.stopPropagation();downloadEntryCalendar(r,'friendly');};
 actions.append(maps);
 if(!onlyIfRecorded||hasFriendlyMatchDetails(r)){actions.append(detail);actions.classList.add('zok-has-acta');}
 actions.append(cal);
 const video=r.tournament?.id===TOURNAMENT_HORTA&&(hortaDetailPacket?.rows?.find(x=>x.id===r.tournament?.fixtureId)?.videoUrl||officialHortaLive(r)?.videoUrl);
 if(typeof video==='string'&&/^https:\/\//.test(video)){try{const u=new URL(video);if(u.username||u.password)throw Error();const v=make('a','zok-home-acta','▶ Vídeo');v.href=u.href;v.target='_blank';v.rel='noopener noreferrer';actions.append(v);}catch{}}
 return actions;
}
function friendlyDetailData(r){
 let pending=null;
 try{const p=r.visibility==='public'?pendingFriendlyFor(r):null;if(p&&!p.conflict)pending=p.row;}catch{}
 const own=pending||r, publicDetail=r.detail;
 const localRecord=own!==r||r.visibility!=='public';
 const localEvents=Array.isArray(own.matchLog)?own.matchLog:[];
 const publicEvents=Array.isArray(publicDetail?.events)?publicDetail.events:[];
 const preferLocal=!!pending&&(localEvents.length||own.playerStats);
 const events=preferLocal&&localEvents.length?localEvents:publicEvents.length?publicEvents:localEvents;
 const stats={};
 let localStats=false;
 for(const [key] of STAT_GROUPS){
  const local=own.playerStats?.[key], published=publicDetail?.stats?.[key];
  if(preferLocal&&local?.length){stats[key]=local;localStats=true;}
  else if(published?.length)stats[key]=published;
  else if(local?.length){stats[key]=local;localStats=true;}
 }
 const winner=publicDetail?.winner;
 return {events,stats,winner,lineups:cleanFriendlyLineups(own.lineups),activeKeepers:keeperChoices(own.activeKeepers),score:pending&&legitScore(pending)?pending:r,
  local:localRecord||localStats||!!own.lineups||!!own.activeKeepers||events===localEvents&&localEvents.length>0};
}
function hasFriendlyMatchDetails(r){
 if(r.tournament?.id===TOURNAMENT_HORTA&&(r.tournament.finished||officialHortaLive(r)||hortaDetailPacket?.rows?.some(x=>x.id===r.tournament.fixtureId)))return true;
 const {events,stats,winner,lineups,activeKeepers}=friendlyDetailData(r);
 return !!lineups||!!activeKeepers||events.length>0||Object.keys(stats).length>0||winner==='home'||winner==='away';
}
function bindFriendlyDetailCard(card,r){
 if(!hasFriendlyMatchDetails(r))return card;
 card.classList.add('zok-acta-available');
 card.tabIndex=0;
 card.setAttribute('role','button');
 card.setAttribute('aria-haspopup','dialog');
 card.setAttribute('aria-label','Obrir detall del partit '+r.home.name+' – '+r.away.name);
 card.addEventListener('click',e=>{
  if(e.defaultPrevented)return;
  const control=e.target.closest?.('button,a,input,select,textarea,summary,[contenteditable="true"],[role="button"],[role="link"]');
  if(control&&control!==card)return;
  showPublicFriendlyDetails(r,card);
 });
 card.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.target!==card||(e.key!=='Enter'&&e.key!==' '))return;
  e.preventDefault();showPublicFriendlyDetails(r,card);
 });
 return card;
}
function showPublicFriendlyDetails(r,source){
 if(r.tournament?.id===TOURNAMENT_HORTA){
   void loadHortaDetail().then(m=>m.openHortaDetail(r.tournament.fixtureId,{home:r.home.tournamentName||r.home.name,away:r.away.tournamentName||r.away.name,category:r.category,phase:r.tournament.phase,date:r.date,time:r.time,venue:r.venue},source)).catch(()=>alert('No s’ha pogut obrir el detall oficial.'));
   return;
 }
 const af=root.ZonaOKActaFitxa;if(!af?.openFriendly)return;
 const data=friendlyDetailData(r),f=friendlyFixture(data.score),names={home:new Map(),away:new Map()};
 if(!legitScore(data.score)){f.homeScore=null;f.awayScore=null;}
 f.home=r.home.name;f.away=r.away.name;
 f.homeLogo=isOK3X3(r)?'':r.home.logo||(r.home.catalog||{}).logo;
 f.awayLogo=isOK3X3(r)?'':r.away.logo||(r.away.catalog||{}).logo;
 function show(current,content){
  content.append(make('p','zok-friendly-detail-notice','Anotacions de ZonaOK · No són una acta oficial'+(data.local?' · Inclou dades d’aquest dispositiu.':'.')));
  const playerName=(side,row)=>row.name||row.player||names[side]?.get(publicRosterId(String(row.playerId||'')))||'Jugador/a no identificat';
  if(current==='Incidències'&&data.events.length){
   const timeline=make('section','zok-friendly-detail-section');timeline.append(make('h3','','Incidències'));
   const list=make('ol','zok-friendly-timeline');
   for(const e of data.events){
    const type=e.team===null?FRIENDLY_PHASES[e.kind]:FRIENDLY_EVENTS[e.kind];if(!type)continue;
    const line=make('li','zok-friendly-timeline-event');line.dataset.event=e.kind;
    const minute=make('span','zok-friendly-event-minute',Number.isInteger(e.minute)?e.minute+'′':'—');
    if(!Number.isInteger(e.minute))minute.setAttribute('aria-label','Minut no informat');
    const words=make('div','zok-friendly-event-text');words.append(make('strong','',type));
    if(e.team==='home'||e.team==='away')words.append(make('small','',[r[e.team].name,e.player||e.playerId?playerName(e.team,e):''].filter(Boolean).join(' · ')));
    line.append(minute,words);list.append(line);
   }
   timeline.append(list);content.append(timeline);
  }
  if(current==='Incidències'&&!data.events.length)content.append(make('p','zok-af-muted','No hi ha incidències anotades.'));
  if(current==='Jugadors'){
   const section=make('section','zok-friendly-detail-section'),groups=make('div','zok-friendly-detail-groups');
   section.append(make('h3','','Plantilles del partit'),groups);
   for(const side of ['home','away']){
    const group=make('div','zok-friendly-detail-group'),list=make('ul');
    group.append(make('h4','',r[side].name+' · '+(side==='home'?'Local':'Visitant')));
    for(const person of data.lineups?.[side]||[]){
     const li=make('li'),textLabel=[person.dorsal,person.name].filter(Boolean).join(' · ');
     li.append(make('span','',textLabel));
     if(person.goalkeeper)li.append(make('strong','','Porter'));
     list.append(li);
    }
    if(!list.children.length)group.append(make('p','zok-af-muted','Cap convocatòria anotada.'));
    else group.append(list);
    if(data.activeKeepers?.[side])group.append(make('p','zok-af-muted','Darrer porter a pista anotat: '+data.activeKeepers[side].name));
    groups.append(group);
   }
   content.append(section);
  }
  if((current==='Jugadors'||current==='Resum')&&Object.keys(data.stats).length){
   const section=make('section','zok-friendly-detail-section'),groups=make('div','zok-friendly-detail-groups');section.append(make('h3','','Estadístiques anotades'),groups);
   for(const [key,label,side,keeper] of STAT_GROUPS){
    const rows=data.stats[key];if(!rows?.length)continue;
    const group=make('div','zok-friendly-detail-group'),list=make('ul');group.append(make('h4','',label),list);
    for(const x of rows){const row=make('li'),count=make('strong','',String(x.goals));count.setAttribute('aria-label',x.goals+(keeper?' gols encaixats':' gols'));row.append(make('span','',playerName(side,x)),count);list.append(row);}
    groups.append(group);
   }
   content.append(section);
  }
  if(current==='Jugadors'&&!Object.keys(data.stats).length)content.append(make('p','zok-af-muted','No hi ha estadístiques individuals anotades.'));
  if(current==='Resum'&&!legitScore(data.score))content.append(make('p','zok-af-muted','Encara no s’ha anotat el marcador.'));
  if(current==='Resum'&&data.winner&&r[data.winner])content.append(make('p','zok-friendly-detail-notice','Guanyador del desempat: '+r[data.winner].name));
 }
 const authorized=r.visibility!=='public'||canManage(r,'friendly')||!!r.tournament&&!!editorState.role&&!r.tournament.publicScore&&!r.tournament.shared;
 const handle=af.openFriendly(f,{source,render:show,type:entryType(r),initialTab:data.events.length?'Incidències':'Resum',edit:authorized?()=>void eventMenu('friendly',r,true):null});
 const needsNames=data.events.some(e=>e.playerId&&!e.player)||Object.values(data.stats).some(rows=>rows.some(x=>x.playerId&&!x.name));
 if(needsNames)void Promise.allSettled(['home','away'].map(async side=>{
  const roster=isOK3X3(r)?r[side].roster||[]:await root.ZonaOKFriendlyRoster?.(r[side].catalog||r[side],{exactLeague:true})||[];
  const known=new Map(),ambiguous=new Set();
  for(const person of roster){const id=publicRosterId(String(person.playerId||''));if(!id||!person.name||ambiguous.has(id))continue;
   if(known.has(id)&&known.get(id)!==person.name){known.delete(id);ambiguous.add(id);}else known.set(id,person.name);}
  names[side]=known;
 })).then(()=>handle?.refresh());
}
function downloadEntryCalendar(r,kind){
 try{
   const name='ZonaOK-'+(kind==='training'?'entrenament':'amistos')+'-'+r.date+'.ics';
   if(!root.ZonaOKCalendarExport)throw Error('Actualitza ZonaOK per exportar el calendari.');
   const options={notify:message=>{if(homeStatus)homeStatus.textContent=message;}};
   if(kind==='friendly'&&r.tournament){void root.ZonaOKCalendarExport.exportMatch(tournamentCalendarMatch(r),options);return;}
   void root.ZonaOKCalendarExport.export(entryCalendar(r,kind),name,options);
 }catch(e){if(homeStatus)homeStatus.textContent=e.message||'No s’ha pogut preparar el calendari.';}
}
function homeDuration(minutes){
 return minutes?make('small','zok-home-event-duration','(Durada: '+durationLabel(minutes).replace(/\s+h\b/,'h')+')'):null;
}
function styleHomeFriendly(card,r){
 const date=card.querySelector('.match-date');
 if(!date)return;
 const time=date.querySelector('strong');
 if(time)time.textContent=labelTime(r);
 root.ZonaOKHomeEntryDate?.(date,r.date);
 const badge=make('div','zok-friendly-center-badge'),measure=make('span','zok-friendly-hour-width',r.time);
 measure.setAttribute('aria-hidden','true');
 badge.append(measure,friendlyBadge(r));date.append(badge);
 const duration=homeDuration(r.durationMinutes);if(duration)date.append(duration);
 root.ZonaOKHomeEntryButtons?.(card);
}
// Display the whole locally saved source rather than enlarging the square crop.
function openTrainingPicture(picture,source){
 if(document.querySelector('dialog.zok-training-photo-viewer[open]'))return;
 const d=make('dialog','zok-training-photo-viewer'), head=make('header','zok-training-photo-viewer-head');
 const title=make('strong','','Foto de l’entrenament'), close=button('×','zok-training-photo-viewer-close');
 const image=make('img','zok-training-photo-full');
 d.setAttribute('aria-label','Foto de l’entrenament ampliada');
 close.setAttribute('aria-label','Tanca la foto');close.autofocus=true;
 image.alt='Foto completa de l’entrenament';image.src=validTrainingPicture(picture.state?.source,3000000)?picture.state.source:picture.value;
 image.addEventListener('error',()=>{if(image.getAttribute('src')!==picture.value)image.src=picture.value;},{once:true});
 head.append(title,close);d.append(head,image);
 close.onclick=()=>d.close();
 d.addEventListener('close',()=>{d.remove();if(source.isConnected)source.focus({preventScroll:true});},{once:true});
 document.body.append(d);d.showModal();
}
function trainingPhotoViewerStyle(){
 if(document.getElementById('zok-training-photo-viewer-css'))return;
 const style=make('style');style.id='zok-training-photo-viewer-css';
 style.textContent=`
 .zok-training-has-photo>.zok-training-photo-open{display:block!important;box-sizing:border-box;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;padding:0!important;margin:0!important;border:0!important;border-radius:inherit!important;background:none!important;cursor:zoom-in;overflow:hidden}
 .zok-training-photo-open:focus-visible{outline:2px solid #ffc254;outline-offset:-3px}
 dialog.zok-training-photo-viewer:not([open]){display:none!important}
 dialog.zok-training-photo-viewer[open]{display:flex!important;flex-direction:column;position:fixed;inset:0;box-sizing:border-box;width:100%;height:100vh;height:100dvh;max-width:none;max-height:none;margin:0;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);border:0;border-radius:0;background:#061d33;color:#edf6ff;overflow:hidden}
 dialog.zok-training-photo-viewer::backdrop{background:#061d33}
 .zok-training-photo-viewer-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 14px;flex:none;color:#ffc254}
 .zok-training-photo-viewer-head>.zok-training-photo-viewer-close{display:grid;place-items:center;flex:none;width:44px;height:44px;min-width:44px;min-height:44px;margin:0;padding:0;border:1px solid #668da9;border-radius:12px;background:#163b55;color:#ffc254;font-size:30px;line-height:1;cursor:pointer}
 .zok-training-photo-full{display:block;flex:1 1 0;min-height:0;width:100%;max-width:100%;object-fit:contain;object-position:center}
 `;
 document.head.append(style);
}
function drawTraining(r,home=false,directory=false){
 const shared=r.visibility==='public', card=make('article','zok-training-card');
 const meta=trainingOfficialMeta(r), categoryLabel=meta?.categoryLabel||r.category, minutes=officialTrainingDuration(r), eventName=officialTrainingLabel(r);
 card.dataset.friendlyId=r.id;card.dataset.zokAgendaTime=r.date+'T'+r.time;
 card.dataset.zokPlanning=JSON.stringify({id:'training:'+r.id,date:r.date,time:r.time,title:eventName,category:categoryLabel,venue:r.venue,duration:minutes,kind:'training'});
 const top=make('div','zok-training-top'),badge=make('strong','zok-training-badge',r.type==='Campus'?'Campus':'Entrenament'),scope=make('small','zok-training-scope',shared?'Públic':'Privat');
 const day=new Date(r.date+'T12:00:00Z'),hour=r.allDay?(meta?.timePending?'Hora pendent':'Tot el dia'):r.time+' h',time=make('time','',longDate.format(day)+' · '+hour);
 if(home){
  card.classList.add('zok-training-home');
  const short=make('span','zok-training-day',shortDay.format(day)),full=make('span','zok-training-day-long',longDate.format(day)),clock=make('strong','zok-training-clock',r.allDay?hour:r.time);
  time.classList.add('zok-training-when');time.dateTime=r.allDay?r.date:r.date+'T'+r.time;time.title=longDate.format(day)+' · '+hour;time.replaceChildren(short,full,clock);root.ZonaOKHomeEntryDate?.(time,r.date);
  const duration=homeDuration(minutes);if(duration)time.append(duration);
  top.append(badge);
  if(categoryLabel){
   card.classList.add('zok-training-has-category');
   const category=make('span','pill zok-training-category-pill',categoryLabel);
   category.setAttribute('aria-label','Entrenament · '+categoryLabel);
   top.append(category);
  }
  top.append(scope);
 }else top.append(badge,time,scope);
 const edit=button('⋯','zok-training-edit');edit.setAttribute('aria-label',(r.invitation?'Opcions de la còpia: ':'Opcions de l’entrenament: ')+trainingLabel(r.type));edit.title='Opcions de l’entrenament';edit.onclick=()=>void eventMenu('training',r);
 top.append(edit);
 const row=make('div','zok-training-main'), info=make('div','zok-training-info');
 if(home||directory){
  const icon=make('span','zok-training-drill');icon.setAttribute('aria-hidden','true');
  icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 3-10h2l3 10m-9 0h10l2 4H3l2-4zm1-3h7m5 7h3m-2-2v4"/></svg>';info.append(icon);
  const brand=trainingLogo(r);
  if(brand){
    const logo=make('img','zok-training-picture');logo.alt=brand.alt;logo.decoding='async';logo.src=brand.src;
    logo.style.objectFit='contain';logo.style.width='100%';logo.style.height='100%';
    logo.addEventListener('load',()=>{if(card.isConnected&&!icon.classList.contains('zok-training-has-photo')){icon.removeAttribute('aria-hidden');icon.classList.add('zok-training-has-photo');icon.replaceChildren(logo)}},{once:true});
  }
  Promise.all([sharedTrainingPicture(r),loadTrainingPicture(trainingPictureId(r)).catch(()=>null)]).then(([packet,local])=>{
    const picture=localFormPicture(packet?.photo)||local;
    if(!picture||!card.isConnected)return;
    const img=make('img','zok-training-picture');img.alt='Foto de l’entrenament';img.decoding='async';img.src=picture.value;
    trainingPhotoViewerStyle();
    const open=button('','zok-training-photo-open');open.setAttribute('aria-label','Amplia la foto de l’entrenament');open.title='Amplia la foto';open.append(img);
    open.addEventListener('click',event=>{event.stopPropagation();openTrainingPicture(picture,open);});
    icon.removeAttribute('aria-hidden');icon.classList.add('zok-training-has-photo');icon.replaceChildren(open);
  }).catch(()=>{});

 }
 const typeLabel=make('strong','',eventName);
 const personalNote=home||directory?deviceTrainingNote(r.id):'';
 if(personalNote){
  const copy=make('div','zok-training-type-note');
  copy.append(typeLabel,make('p','zok-training-personal-note',personalNote));info.append(copy);
 }else info.append(typeLabel);
 if(categoryLabel)info.append(make('span','zok-training-category-text',categoryLabel));
 row.append(info);
 if(minutes&&!home){
  const duration=durationLabel(minutes).replace(' h','h');
  const chip=make('span','zok-training-duration','Durada: '+duration);
  row.append(chip);
 }
 const venue=make('div','zok-training-venue');const place=make('strong','','📍 '+(root.ZonaOKVenueLabel?.(r.venue)||r.venue));place.title=r.venue;venue.append(place);
 const actions=make('div','match-actions zok-training-actions'),maps=make('a','light','↗ Google Maps'),calendar=button('▦ Calendari','zok-calendar-btn');
 maps.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(r.venue);maps.target='_blank';maps.rel='noopener';
 maps.setAttribute('aria-label','Google Maps: '+r.venue);calendar.setAttribute('aria-label','Afegir al calendari: '+trainingLabel(r.type));
 calendar.onclick=()=>downloadEntryCalendar(r,'training');if(!meta?.venuePending)actions.append(maps);actions.append(calendar);
 if(directory&&meta?.source){const source=make('a','light','Circular');source.href=meta.source;source.target='_blank';source.rel='noopener';source.setAttribute('aria-label','Consulta la circular oficial');actions.append(source);}
 card.append(top);if(home)card.append(time);card.append(row,venue);
 card.append(actions);return card;
}
const homeCardRenderState=new WeakMap();
const homeGroupState=new WeakMap();
const campusGroupKey=r=>r?.kind==='training'&&r.type==='Campus'&&r.campusId?'campus:'+(r.visibility==='public'?'public':'private')+':'+r.campusId:'';
// Group only the already-filtered weekly entries. No name-based guesses,
// no new fixtures, and no blending of private and public sessions.
function homeEntryGroups(rows,{allTrainings=rows,selected={}}={}){
 const byId=new Map(),sequence=[];
 for(const row of rows){
   const key=campusGroupKey(row)||(row.tournament?.id&&row.tournament.name?'tournament:'+row.tournament.id:'');
   if(!key){sequence.push({row});continue;}
   if(!byId.has(key)){const group={key,kind:key.startsWith('campus:')?'campus':'tournament',rows:[]};byId.set(key,group);sequence.push(group);}
   byId.get(key).rows.push(row);
 }
 const dateOrder=(a,b)=>(a.date+'T'+(a.time||'99:99')).localeCompare(b.date+'T'+(b.time||'99:99'));
 for(const group of byId.values()){
   group.rows.sort(dateOrder);
   const first=group.rows[0];
   group.days=[...new Set(group.rows.map(r=>r.date))];
   group.name=group.kind==='campus'?first.campusName||'Campus':first.tournament.name;
   group.id=group.key+':'+group.days[0]; // the selected week's own summary
   group.total=group.kind==='campus'?Math.max(group.rows.length,new Set(allTrainings.filter(r=>campusGroupKey(r)===group.key).map(r=>r.id)).size):group.rows.length;
   group.possible=group.kind==='tournament'?group.rows.filter(provisionalBracket).length:0;
   group.categories=[...new Set(group.rows.map(r=>r.category).filter(Boolean))].map(category=>{
     if(group.kind!=='tournament')return category;
     const ids=new Set(group.rows.filter(r=>r.category===category).map(r=>r.tournament.categoryId));
     const names=[...new Set((Array.isArray(selected.programs)?selected.programs:[]).filter(p=>p.programId===first.tournament.id&&ids.has(p.categoryId)&&p.teamName).map(p=>p.teamName))];
     return [category,...names].join(' · ');
   });
 }
 return sequence;
}
function groupPlanningRow(row){
 if(row.kind==='training')return {id:'training:'+row.id,date:row.date,time:row.time,title:row.campusName||officialTrainingLabel(row),category:trainingOfficialMeta(row)?.categoryLabel||row.category,venue:row.venue,duration:officialTrainingDuration(row),kind:'training'};
 // A possible bracket slot remains visible, but is not a confirmed itinerary stop.
 if(provisionalBracket(row))return null;
 return {id:'friendly:'+row.id,date:row.date,time:row.time,title:row.home.name+' – '+row.away.name,category:row.category,venue:row.venue,duration:row.durationMinutes,kind:'friendly'};
}
function groupDateLabel(days,fullMonth=false){
 const fmt=new Intl.DateTimeFormat('ca-ES',{month:fullMonth?'long':'short',timeZone:'UTC'}),months=new Map();
 const monthLabel=d=>{const name=fmt.format(new Date(d+'T12:00:00Z'));return fullMonth?name.charAt(0).toLocaleUpperCase('ca-ES')+name.slice(1):name;};
 for(const d of days){const key=d.slice(0,7);if(!months.has(key))months.set(key,{month:monthLabel(d),days:[]});months.get(key).days.push(Number(d.slice(-2)));}
 return [...months.values()].map(m=>m.days.join(', ')+' '+m.month).join(' · ');
}
function groupTimeLabel(rows){
 if(!rows.length||rows.some(r=>r.allDay||!r.time||!r.durationMinutes))return '';
 const distinct=new Set(rows.map(r=>r.time+'|'+r.durationMinutes));
 if(distinct.size!==1)return 'Horaris diversos';
 const r=rows[0],parts=r.time.split(':').map(Number),end=parts[0]*60+parts[1]+r.durationMinutes;
 return r.time+'–'+String(Math.floor(end/60)%24).padStart(2,'0')+':'+String(end%60).padStart(2,'0')+(end>=1440?' (+1 dia)':'')+' h';
}
function groupCardColor(group){
 const first=group.rows[0];
 if(group.kind==='campus')return first.cardColor&&first.cardColor!=='default'?first.cardColor:'purple';
 return first.tournament.cardColors?.[tournamentColorKey(first.tournament.id)]||(isOK3X3(first)?OK3X3_COLOR:TOURNAMENT_COLOR);
}
function groupCalendarData(rows){
 const entries=rows.filter(r=>r.kind==='training'||!provisionalBracket(r)).filter(r=>r.time||r.allDay);
 const events=entries.map(r=>entryCalendar(r,r.kind==='training'?'training':'friendly').split('BEGIN:VEVENT\r\n')[1]?.split('END:VCALENDAR')[0]).filter(Boolean);
 if(!events.length)return '';
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//ZonaOK//Agenda//CA','CALSCALE:GREGORIAN','METHOD:PUBLISH',''].join('\r\n')+events.map(e=>'BEGIN:VEVENT\r\n'+e).join('')+'END:VCALENDAR\r\n';
}
function downloadGroupCalendar(group){
 try{
   const data=groupCalendarData(group.rows);if(!data)return;
   if(!root.ZonaOKCalendarExport)throw Error('Actualitza ZonaOK per exportar el calendari.');
   void root.ZonaOKCalendarExport.export(data,'ZonaOK-'+group.kind+'-'+group.days[0]+'.ics',{notify:message=>{if(homeStatus)homeStatus.textContent=message;}});
 }catch(e){if(homeStatus)homeStatus.textContent=e.message||'No s’ha pogut preparar el calendari.';}
}
function drawHomeGroup(group,expanded,onToggle){
 const first=group.rows[0],campus=group.kind==='campus',card=make('article','zok-home-group-card zok-home-group-'+group.kind);
 const chosen=groupCardColor(group),hex=ENTRY_PRESETS[chosen]||chosen;
 if(ENTRY_COLOR_HEX.test(hex)){const tones=cardTones(hex);card.style.setProperty('--zok-group-bg',ENTRY_PRESETS[chosen]||tones.light);card.style.setProperty('--zok-group-accent',tones.dark);}
 card.dataset.friendlyId='summary:'+group.id;card.dataset.zokAgendaTime=first.date+'T'+(first.time||'99:99');
 card.dataset.zokGroup=group.kind;card.dataset.zokGroupCount=String(group.rows.length);
 // Planning must see individual real events even when the summary is folded.
 card.dataset.zokPlanningList=JSON.stringify(group.rows.map(groupPlanningRow).filter(Boolean));
 const head=make('div','zok-group-heading'),badge=campus?make('span','zok-group-badge','Campus'):button(entryType(first)+' ›','zok-group-badge zok-group-open-tournament');
 if(!campus){badge.title='Obrir el torneig';badge.setAttribute('aria-label','Obrir '+group.name);badge.onclick=e=>{e.stopPropagation();openTournamentPanel(false,badge,first.tournament);};}
 const privacy=make('span','zok-group-privacy',first.visibility==='public'?'Públic':'Privat');
 const toggle=button(expanded?'−':'+','zok-group-toggle');toggle.setAttribute('aria-expanded',String(expanded));
 toggle.setAttribute('aria-label',(expanded?'Plega ':'Desplega ')+group.name);toggle.title=toggle.getAttribute('aria-label');
 toggle.onclick=e=>{e.stopPropagation();onToggle();};
 head.append(badge,privacy,toggle);
 const middle=make('div','zok-group-main'),titles=make('div','zok-group-titles');
 titles.append(make('strong','zok-group-title',group.name.toLocaleUpperCase('ca')));
 const details=group.categories.filter(Boolean).join(' / ');
 if(details)titles.append(make('span','zok-group-categories',details.toLocaleUpperCase('ca')));
 if(campus){
   const picture=make('span','zok-group-picture');
   picture.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 3-10h2l3 10m-9 0h10l2 4H3l2-4zm1-3h7m5 7h3m-2-2v4"/></svg>';
   const pictureId=typeof trainingPictureId==='function'?trainingPictureId(first):first.id;
   Promise.all([sharedTrainingPicture(first),loadTrainingPicture(pictureId).catch(()=>null)]).then(([packet,local])=>{
     const photo=localFormPicture(packet?.photo)||local;
     if(!photo||!card.isConnected)return;
     const img=make('img');img.src=photo.value;img.alt='Foto del campus';img.decoding='async';
     const open=button('','zok-group-photo-button');open.setAttribute('aria-label','Amplia la foto del campus');open.append(img);
     open.onclick=e=>{e.stopPropagation();trainingPhotoViewerStyle();openTrainingPicture(photo,open);};picture.replaceChildren(open);
   }).catch(()=>{});
   middle.append(picture);
 }
 middle.append(titles);
 const dates=make('div','zok-group-dates',groupDateLabel(group.days,campus));
 const time=campus?groupTimeLabel(group.rows):'';
 if(time)dates.append(make('span','zok-group-time',time));
 const footer=make('div','zok-group-footer'),confirmed=group.rows.length-group.possible;
 const count=make('strong','zok-group-count',campus?group.rows.length+' de '+group.total+' sessions':confirmed+(confirmed===1?' partit':' partits')+(group.possible?' · '+group.possible+' possibles ?':''));
 if(!campus&&group.possible)count.setAttribute('aria-label',confirmed+' partits confirmats, '+group.possible+' partits possibles');
 footer.append(count);
 const calendar=button('','zok-group-calendar');calendar.title='Afegeix les cites de la setmana al calendari';calendar.setAttribute('aria-label',calendar.title);
 calendar.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M12 13v5M9.5 15.5h5"/></svg>';
 calendar.disabled=!group.rows.some(r=>(r.kind==='training'||!provisionalBracket(r))&&(r.time||r.allDay));calendar.onclick=e=>{e.stopPropagation();downloadGroupCalendar(group);};footer.append(calendar);
 if(campus){const more=button('⋯','zok-group-more');more.title='Edita el campus';more.setAttribute('aria-label',more.title);more.onclick=e=>{e.stopPropagation();void eventMenu('training',first);};footer.append(more);}
 card.append(head,middle,dates);
 const venues=[...new Set(group.rows.map(r=>r.venue).filter(Boolean))];
 if(venues.length)card.append(make('small','zok-group-venue','📍 '+(venues.length===1?(root.ZonaOKVenueLabel?.(venues[0])||venues[0]):'Diverses pistes')));
 card.append(footer);
 return card;
}

let homePaintPreferences='';
function homeCardFallback(row){
 const card=make('article','match zok-home-official zok-friendly-card');
 const top=make('div','match-top'),when=make('div','match-date'),teams=make('div','teams');
 top.append(make('span','pill',row.category||''));
 if(row.kind==='training'){
  when.append(make('strong','',row.time||'Hora pendent'),make('small','',row.date));
  card.append(top,when,make('strong','',trainingLabel(row.type)),make('small','venue',row.venue||''));return card;
 }
 if(row.tournament){card.classList.add('zok-tournament-card');top.append(friendlyBadge(row));}
 when.append(make('strong','',row.time||'Hora pendent'),make('small','',row.date));
 const side=t=>{const cell=make('div','side'),name=String(t?.name||'Equip pendent').toLocaleUpperCase('ca');cell.append(make('strong','',name));return cell;};
 const middle=make('div','middle');middle.append(make('div','score',row.homeScore==null?'– : –':row.homeScore+' : '+row.awayScore));
 teams.append(side(row.home),middle,side(row.away));card.append(top,when,teams);
 if(row.venue)card.append(make('div','venue',row.venue));
 if(!provisionalBracket(row))card.append(friendlyActions(row));
 return card;
}
function integrateHome(host,rows,counter,render=drawCard,context={}){
 const old=[...host.children],previous=new Map(old.filter(n=>n.dataset.friendlyId).map(n=>[n.dataset.friendlyId,n]));
 const official=old.filter(n=>n.dataset.zokAgendaTime&&!n.dataset.friendlyId);
 const notices=old.filter(n=>!n.dataset.zokAgendaTime&&!n.dataset.friendlyId&&!n.dataset.friendlyDay);
 const cards=[],groups=homeEntryGroups(rows,context);
 let stateForHost=homeGroupState.get(host);
 const groupScope=context.weekStart||rows[0]?.date||'';
 if(!stateForHost||stateForHost.scope!==groupScope){stateForHost={scope:groupScope,expanded:new Set()};homeGroupState.set(host,stateForHost);}
 const visibleKeys=new Set(groups.filter(g=>g.rows).map(g=>g.id));
 for(const k of stateForHost.expanded)if(!visibleKeys.has(k))stateForHost.expanded.delete(k);
 const visible=[];
 for(const unit of groups){
   if(unit.row){visible.push(unit.row);continue;}
   const group=unit,expanded=stateForHost.expanded.has(group.id),first=group.rows[0],id='summary:'+group.id;
   const signature=JSON.stringify([group,expanded,homePaintPreferences]);
   const prev=previous.get(id),state=prev&&homeCardRenderState.get(prev);
   const pictureId=group.kind==='campus'?(typeof trainingPictureId==='function'?trainingPictureId(first):first.id):null;
   const localPhoto=pictureId?trainingPictures.get(pictureId):null,sharedPhoto=pictureId?publicTrainingPhotos.get(pictureId):null;
   let summary;
   try{
     if(state?.signature===signature&&state.localPhoto===localPhoto&&state.sharedPhoto===sharedPhoto&&(!sharedPhoto||sharedPhoto.until>Date.now()))summary=prev;
     else{
       summary=drawHomeGroup(group,expanded,()=>{
         if(stateForHost.expanded.has(group.id))stateForHost.expanded.delete(group.id);else stateForHost.expanded.add(group.id);
         integrateHome(host,rows,counter,render,context);
       });
       homeCardRenderState.set(summary,{signature,localPhoto:pictureId?trainingPictures.get(pictureId):null,sharedPhoto:pictureId?publicTrainingPhotos.get(pictureId):null});
     }
     cards.push(summary);
     if(expanded)visible.push(...group.rows);
   }catch(error){console.warn('ZonaOK: targeta agrupada simplificada',error?.name||'Error');visible.push(...group.rows);}
 }
 for(const row of visible){
   const key=row.date+'T'+row.time;
   const prior=previous.get(row.id),state=prior&&homeCardRenderState.get(prior);
   const training=row.kind==='training',pictureId=training&&typeof trainingPictureId==='function'?trainingPictureId(row):row.id,localPhoto=training?trainingPictures.get(pictureId):null;
   const sharedPhoto=training?publicTrainingPhotos.get(pictureId):null;
   const signature=JSON.stringify([row,homePaintPreferences,training?deviceTrainingNote(row.id):'',training?trainingOfficialMeta(row):null]);
   let card;
   if(state?.signature===signature&&(!training||state.localPhoto===localPhoto&&state.sharedPhoto===sharedPhoto&&
      (!sharedPhoto||sharedPhoto.until>Date.now()))){
     card=prior;
   }else{
     // If optional enhancements throw, retain a usable card for this exact
     // event instead of leaving the whole weekly list half-rendered.
     try{
       card=applyEntryColor(training?drawTraining(row,true):render(row),row);
       try{if(training)root.ZonaOKHomeEntryButtons?.(card);else styleHomeFriendly(card,row);}catch{/* Base card remains usable. */}
       homeCardRenderState.set(card,{signature,localPhoto:training?trainingPictures.get(pictureId):null,
         sharedPhoto:training?publicTrainingPhotos.get(pictureId):null});
     }catch(error){
       console.warn('ZonaOK: targeta d’agenda simplificada',error?.name||'Error');
       card=homeCardFallback(row);
     }
   }
   card.dataset.friendlyId=row.id;card.dataset.zokAgendaTime=key;cards.push(card);
 }
 const chronological=[...official,...cards].sort((a,b)=>a.dataset.zokAgendaTime.localeCompare(b.dataset.zokAgendaTime)||Number(Boolean(b.dataset.zokGroup))-Number(Boolean(a.dataset.zokGroup)));
 const next=[...notices,...chronological];
 for(const node of notices)if(Object.hasOwn(node.dataset,'zokNoOfficialMatches'))node.hidden=cards.length>0;
 // Identical refreshes do not detach images, interrupt scroll snapping or
 // force the mobile device to recreate all cards.
 if(old.length!==next.length||next.some((n,i)=>n!==old[i])){
   root.ZonaOKHomeCardsChanged?.();
   host.replaceChildren(...next);
 }
 host.classList.toggle('zok-friendly-present',cards.length>0);
 if(counter){const total=context.trainingView?rows.length:official.length+rows.filter(r=>r.kind!=='training').length;counter.textContent=total+(context.trainingView?(total===1?' entrenament':' entrenaments'):(total===1?' partit':' partits'));}
}
function integrate(host,rows,descending=false,counter=null,season=null,officialCount=null,render=drawCard,pageWindow=null){
 if(!host)return;
 if(host.id==='home-cards'){integrateHome(host,rows,counter,render);return;}
 for(const n of host.querySelectorAll(':scope > [data-friendly-id], :scope > [data-friendly-day]'))n.remove();
 const official=[...host.children].filter(x=>x.dataset.zokAgendaTime);
 const headings=new Map([...host.children].filter(n=>n.dataset.zokSeasonDay).map(n=>[n.dataset.zokSeasonDay,n]));
 const tail=(season||pageWindow)?host.querySelector(':scope > [data-zok-season-next]'):null;
 const fullFriendlyCount=rows.filter(r=>r.kind!=='training').length;
 if(pageWindow){
   // Time boundaries are exclusive at the previous page, inclusive at the
   // current tail, so equal-kickoff friendlies occur exactly once.
   rows=rows.filter(r=>{const key=r.date+'T'+r.time;return pageWindow.descending?
     (!pageWindow.after||key<pageWindow.after)&&(!pageWindow.through||key>=pageWindow.through):
     (!pageWindow.after||key>pageWindow.after)&&(!pageWindow.through||key<=pageWindow.through)});
 }else if(season){
   const start=season.hasPrevious?official[0]?.dataset.zokAgendaTime.slice(0,10):null;
   const end=season.hasNext?official.at(-1)?.dataset.zokAgendaTime.slice(0,10):null;
   rows=rows.filter(r=>(!start||r.date>=start)&&(!end||r.date<=end));
 }
 for(const row of rows){
   const key=row.date+'T'+row.time;
   let next=official.find(x=>descending?x.dataset.zokAgendaTime<key:x.dataset.zokAgendaTime>key);
   if(season&&next&&next.dataset.zokAgendaTime.slice(0,10)!==row.date)next=headings.get(next.dataset.zokAgendaTime.slice(0,10))||next;
   if(season&&!headings.has(row.date)){
     const label=shortDay.format(new Date(row.date+'T12:00:00Z'))+(row.date===localNow().slice(0,10)?' · Avui':'');
     const heading=make('h3','zok-season-day',label);heading.dataset.friendlyDay=row.date;
     host.insertBefore(heading,next||tail||null);headings.set(row.date,heading);
   }
   const card=applyEntryColor(row.kind==='training'?drawTraining(row,host.id==='home-cards'):render(row),row);
   if(host.id==='home-cards'){
     if(row.kind==='training')root.ZonaOKHomeEntryButtons?.(card);
     else styleHomeFriendly(card,row);
   }
   // Also tag cards made by the results renderer; refreshes replace rather than duplicate them.
   card.dataset.friendlyId=row.id;card.dataset.zokAgendaTime=key;
   host.insertBefore(card,next||tail||null);
 }
 host.classList.toggle('zok-friendly-present',rows.length>0);
 if(counter){const total=(officialCount??official.length)+(pageWindow?fullFriendlyCount:rows.filter(r=>r.kind!=='training').length);counter.textContent=total+(total===1?' partit':' partits');}
}
async function getJSON(url){
   const controller=new AbortController(),timeout=root.setTimeout(()=>controller.abort(),6000);
   try{const r=await root.fetch(url,{cache:'no-cache',signal:controller.signal});return r.ok?await r.json():null;}
   finally{root.clearTimeout(timeout);}
 }

let programsRead=null;
const publicProgramMetadata=new Map();
function refreshTournamentPrograms(){
 if(programsRead)return programsRead;
 programsRead=(async()=>{
   const [catalog,registry]=await Promise.allSettled([loadTournamentCatalog(),getJSON(tournamentRegistry)]);
   if(catalog.status==='fulfilled'){
    for(const p of catalog.value.tournaments){
     canonicalTournamentIds.add(p.id);
     publicProgramMetadata.set(p.id,{startDate:p.directory.startDate,endDate:p.directory.endDate,location:p.location});
     if(p.id===OK3X3_PROGRAM_ID){ok3x3Overlay.fallback(p);if(p.canonicalProgramme)ok3x3Overlay.publication(p);continue;}
     if(p.id===TOURNAMENT_HORTA)hortaResults=p.officialResults?.schema==='zonaok-torneig-resultats-v1'?p.officialResults:null;
     tournamentPrograms.set(p.id,p);
    }
   }
   const index=registry.status==='fulfilled'?registry.value:null;
   if(index?.schema!=='zonaok-torneigs-v1'||!Array.isArray(index.rows))return;
   const ids=[...new Set(index.rows.map(t=>t?.id))].filter(id=>typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,59}$/.test(id)&&(id===OK3X3_PROGRAM_ID?!tournamentPrograms.get(id)?.canonicalProgramme:!canonicalTournamentIds.has(id)));
   if(!ids.includes(OK3X3_PROGRAM_ID)&&!tournamentPrograms.get(OK3X3_PROGRAM_ID)?.canonicalProgramme)ok3x3Overlay.missingFromRegistry();
   for(const id of tournamentPrograms.keys())if(!ids.includes(id)&&!canonicalTournamentIds.has(id))tournamentPrograms.delete(id);
   for(let i=0;i<ids.length;i+=6)await Promise.allSettled(ids.slice(i,i+6).map(async id=>{
    const p=await getJSON(tournamentRegistry+'?id='+encodeURIComponent(id));
    if(p?.schema!=='zonaok-torneigs-v1'||p.tournament?.id!==id||!Array.isArray(p.tournament.categories))return;
    if(id===OK3X3_PROGRAM_ID)ok3x3Overlay.publication(p.tournament);
    else tournamentPrograms.set(id,p.tournament);
   }));
 })().finally(()=>{programsRead=null;});
 return programsRead;
}
function tournamentCategoryTeams(c){
 const values=[...Object.values(c.groups||{}).flatMap(g=>Array.isArray(g)?g:[]),
   ...(Array.isArray(c.fixtures)?c.fixtures.flatMap(f=>[f?.home,f?.away]):[])];
 return [...new Map(values.filter(n=>typeof n==='string'&&n.trim()&&!n.startsWith('@')).map(n=>[teamAlias(n),n.trim()])).values()]
  .sort((a,b)=>a.localeCompare(b,'ca',{sensitivity:'base'}));
}
function tournamentPublicMeta(program){
 const official=publicProgramMetadata.get(program.id)||{};
 const explicit=[program.startDate,program.endDate].filter(isDay);
 const officialDates=[official.startDate,official.endDate].filter(isDay);
 const fixtures=program.categories.flatMap(c=>[c?.date,...(Array.isArray(c?.fixtures)?c.fixtures.map(f=>f?.date):[])]).filter(isDay);
 const days=(explicit.length?explicit:officialDates.length?officialDates:fixtures).sort();
 return {startDate:days[0]||'',endDate:days.at(-1)||'',location:text(program.location,180)||text(official.location,180)};
}
async function publicPrograms(){
 await refreshTournamentPrograms();
 return [...tournamentPrograms.values()].filter(p=>p&&typeof p.name==='string'&&Array.isArray(p.categories)).map(p=>({
  id:p.id,name:p.name,kind:['ok3x3','ok4x4'].includes(p.kind)?p.kind:'hockey',...tournamentPublicMeta(p),
  categories:p.categories.filter(c=>typeof c?.id==='string'&&typeof c.label==='string').map(c=>({id:c.id,label:c.label,teams:tournamentCategoryTeams(c)}))
 }));
}
async function publicCampusFavorites(){
 const packets=await Promise.allSettled([getJSON(TRAIN_PUBLIC),getJSON(trainingWriteUrl), (async()=>{
   let raw=legacyItem(TRAIN_KEY);
   if(root.indexedDB){const record=await privateDeviceRecord(root.indexedDB,privateRecordField('trainings'));if(record&&Object.hasOwn(record,'raw'))raw=record.raw;}
   return raw===null?[]:decodeTraining(raw);
 })()]);
 const decodePacket=p=>{if(p.status!=='fulfilled'||!p.value)throw Error('Catàleg no disponible');return decodeTraining(JSON.stringify(p.value));};
 let legacy=[],shared=[],own=[],partial=false;
 try{legacy=decodePacket(packets[0]);}catch{partial=true;}
 try{shared=decodePacket(packets[1]);}catch{partial=true;}
 try{if(packets[2].status!=='fulfilled')throw Error('Campus locals no disponibles');own=packets[2].value;}catch{partial=true;}
 const removed=new Set(packets[1].status==='fulfilled'&&Array.isArray(packets[1].value?.removed)?packets[1].value.removed:[]);
 return {campuses:campusFavoriteCatalog(withoutDuplicates(shared,legacy,trainingKey).filter(r=>!removed.has(r.id)),own),partial};
}
if(catalogOnly){root.ZonaOKFriendlies={publicPrograms,publicCampusFavorites,campusChoiceInfo,campusChoiceKey,campusCategoryFollowed,campusDateFollowed,trainingTypeChoices,trainingCategoryChoices,trainingTerritoryChoices,trainingFavoriteTypes};return;}
async function refreshPublic(){
 if(publicRead)return publicRead;
 async function fetchPacket(url,decoder,shared=false){
   const controller=new AbortController(),timeout=root.setTimeout(()=>controller.abort(),8000);
   try{
     const r=await root.fetch(url,{cache:shared?'no-store':'no-cache',signal:controller.signal});
     if(!r.ok)throw Error('Registre públic no disponible');
     const txt=await r.text(),raw=shared||url===TRAIN_PUBLIC?JSON.parse(txt):null;
     return {rows:decoder(txt).map(row=>({...row,visibility:'public'})),trainingMetadata:url===TRAIN_PUBLIC?raw?.officialMetadata:null,publicDetail:raw?.capabilities?.publicMatchDetail===1,removed:Array.isArray(raw?.removed)?raw.removed.filter(id=>typeof id==='string'):[]};
   }finally{root.clearTimeout(timeout);}
 }
 const revision=trainingRevision,fRevision=friendlyRevision;
 const tournaments=refreshTournamentPrograms();
 const horta=loadHortaDetail().then(async m=>{hortaReadModule=m;hortaDetailPacket=await m.readHortaPacket()}).catch(()=>{});
 const reads=[
   tournaments,horta,
   getJSON('zonaok-torneig-equips.json?v=20261220-esquema1').then(p=>{if(p?.schema==='zonaok-torneig-equips-v1')tournamentTeamLinks=p;}),
   fetchPacket(PUBLIC,decode).then(p=>{legacyFriendlies=p.rows;}),
   Promise.any([fetchPacket(friendlyReadUrl,decode,true),fetchPacket(friendlyWriteUrl,decode,true)]).then(p=>{if(fRevision===friendlyRevision){uploadedFriendlies=p.rows;publicFriendlyDetail=p.publicDetail;for(const id of p.removed)removedFriendly.add(id);}})
 ];
 if(homeHost)reads.push(
   fetchPacket(TRAIN_PUBLIC,decodeTraining).then(p=>{legacyTrainings=p.rows;publicTrainingMetadata.clear();for(const r of p.rows){const m=p.trainingMetadata?.[r.id];if(m&&typeof m.categoryLabel==='string'&&m.categoryLabel.length<=70)publicTrainingMetadata.set(r.id,{categoryLabel:m.categoryLabel,type:r.type,seedCategory:r.category,canonicalCategory:canonicalTrainingCategory(r.category),seedVenue:r.venue,timePending:m.timePending===true,...(typeof m.area==='string'&&m.area.length<=70?{area:m.area}:{}),...(m.durationMinutes===75?{durationMinutes:75}:{}),...(typeof m.source==='string'&&/^https:\/\/(?:www\.fcpatinatge\.cat|fep\.es)\//.test(m.source)?{source:m.source}:{}),...(m.date===r.date&&m.time===r.time&&m.venue===r.venue?{date:m.date,time:m.time,venue:m.venue}:{}),venuePending:m.venuePending===true});}}),
   fetchPacket(trainingWriteUrl,decodeTraining,true).then(p=>{if(revision===trainingRevision){uploadedTrainings=p.rows;for(const id of p.removed)removedTraining.add(id);}})
 );
 function publish(){
   publicRows=withoutDuplicates(uploadedFriendlies,legacyFriendlies,fixtureKey).filter(r=>!removedFriendly.has(r.id));
   publicTrainings=withoutDuplicates(uploadedTrainings,legacyTrainings,trainingKey).filter(r=>!removedTraining.has(r.id));
   paint();
 }
 // Paint tournament selections as soon as the catalogue arrives, then
 // reconcile the remaining feeds once. Rebuilding every card after every
 // concurrent response generated needless DOM/layout work on mobile.
 const earlyPaint=tournaments.then(publish).catch(()=>{});
 publicRead=Promise.allSettled([...reads,earlyPaint]).then(results=>{try{publish();}catch(error){console.warn('ZonaOK: no s’han pogut mostrar els esdeveniments',error);}return results;}).finally(()=>{publicRead=null;});
 return publicRead;
}
function sameTeamName(a,b){const key=x=>norm(x).replace(/^(?:fc barcelona|barca)$/,'barca').replace(/^(?:cp sant celoni|cpsc)$/,'sant celoni');return !!key(a)&&key(a)===key(b);}
function matchesPlayerSide(t,members,scope){
 if(t.scope!==scope)return false;
 return members.some(m=>{
   const cat=m.groupName||m.leagueName||m.competition;
   return sameTeamName(t.name,m.teamName||m.team)&&(norm(t.category)===norm(cat)||(categoryFamily(t.category)&&categoryFamily(t.category)===categoryFamily(cat)));
 });
}
function drawPlayerCard(r,ownSide){
 const provisional=provisionalBracket(r);
 const c=make('article','zok-jp-card zok-jp-match-card zok-friendly-player-card');c.dataset.friendlyPlayer=r.id;
 const main=make('div','zok-jp-match-content'),side=make('div','zok-jp-match-side');
 const homeName=tournamentDisplayName(r.home.name,r.home.catalog),awayName=tournamentDisplayName(r.away.name,r.away.catalog);
 const title=make('strong','',r.date+' · '+(ownSide==='home'?awayName:ownSide==='away'?homeName:homeName+' – '+awayName).toLocaleUpperCase('ca'));
 const head=make('div','zok-friendly-player-heading');head.append(title,friendlyBadge(r));
 const footer=make('p','zok-jp-note',r.category+' · '+labelTime(r)+durationSuffix(r)+(provisional?'':' · Participació no confirmada'));
 main.append(head,footer);if(provisional){markProvisionalBracket(c,r);main.append(bracketSlot(r));}
 let kind='unknown';
 if(r.homeScore!==null&&ownSide){const own=r[ownSide+'Score'],opp=r[(ownSide==='home'?'away':'home')+'Score'];kind=own>opp?'win':own<opp?'loss':'draw';}
 const score=make('strong','zok-jp-match-score '+kind,r.homeScore===null?'— : —':r.homeScore+' : '+r.awayScore);
 if(r.homeScore===null)score.setAttribute('aria-label','Sense resultat');
 if(!provisional){side.append(score,friendlyMore(r));c.append(main,side);}else c.append(main);applyEntryColor(c,r);return provisional?c:bindFriendlyDetailCard(c,r);
}
function paintPlayerMatches(host,v,rows,now){
 if(v.before&&!v.before.isConnected)return;
 for(const n of host.querySelectorAll(':scope > [data-friendly-player]'))n.remove();
 const official=[...host.children].filter(x=>x.dataset.zokPlayerTime&&!x.dataset.friendlyPlayer);
 const past=[],next=[];
 for(let r of rows){
   if(!inPeriod(r,'season',now))continue;
   const personal=isOK3X3(r);
   const h=personal?ok3x3PlayerSide(r,'home',v.scope,v.playerId):matchesPlayerSide(r.home,v.members,v.scope),a=personal?ok3x3PlayerSide(r,'away',v.scope,v.playerId):matchesPlayerSide(r.away,v.members,v.scope);
   if(provisionalBracket(r)){
    const info=bracketForAudience(r,now,(team,side)=>personal?ok3x3PlayerSide({[side]:team},side,v.scope,v.playerId):
      !!team.catalog&&team.catalog.scope===v.scope&&v.members.some(m=>{
       const record=team.catalog,category=matchCategoryKey(m.groupName||m.leagueName||m.competition),teamId=String(m.teamId||'');
       return category===matchCategoryKey(record.category)&&(record.teamId&&teamId?record.teamId===teamId:sameTeamName(record.name,m.teamName||m.team));
      }));
    if(!info&&!h&&!a)continue;
    if(info)r=bracketCard(r,info);
   }else if(!h&&!a)continue;
   const date=r.date+'T'+(r.time||'23:59');
   (date>=now&&r.homeScore==null&&r.awayScore==null?next:past).push([r,h===a?null:h?'home':'away']);
 }
 const upcoming=next.sort((a,b)=>order(a[0],b[0])).map(([r,ownSide])=>{
   const card=drawPlayerCard(r,ownSide);card.dataset.zokPlayerTime=r.date+'T'+(r.time||'23:59');return card;
 });
 if(v.upcoming)v.upcoming(upcoming);
 else for(const card of upcoming)host.insertBefore(card,v.before||null);
 for(const [r,ownSide] of past.sort((a,b)=>order(b[0],a[0]))){
   const date=r.date+'T'+r.time,next=official.find(x=>x.dataset.zokPlayerTime<date);
   host.insertBefore(drawPlayerCard(r,ownSide),next||null);
 }
}
let homeMatchFilter=null;
function paint(){
 renderTrainingDirectory();
 const state=read(),now=localNow(),w=week||range();
 const showOrganizer=showOrganizedEvents(root);
 let selected={};try{selected=JSON.parse(root.localStorage.getItem(FAVORITES_KEY)||'{}')||{};}catch{}
 const clubMatchesCache=new Map();
 const clubMatch=(team,club)=>{
  const key=team.name+'|'+club;
  if(!clubMatchesCache.has(key))clubMatchesCache.set(key,root.zonaokFavoriteClubMatches?.({home:team.name,away:''},club)===true);
  return clubMatchesCache.get(key);
 };
 selected.rosterFavorites=playerFavoritesOK3x3(selected,k=>root.localStorage.getItem(k));
 const playerRows=showOrganizer?allMatchEntries(state.rows).filter(r=>r.tournament||!removedFriendly.has(r.id)).map(r=>{const live=friendlyLiveState(r,now);return live?{...r,_liveSnapshot:live}:r;}):[];
 if(showOrganizer)playerRows.push(...invitedRows('friendly'));
 const generalRows=personalTournamentRows(playerRows,now,selected,clubMatch);
 const trainings=showOrganizer&&homeHost?readTrainings():{rows:[],error:''};
 const weekTrainings=showOrganizer?followedTrainingRows(publicTrainings,trainings.rows,invitedRows('training'),selected,removedTraining).map(r=>({...r,kind:'training'})):[];
 const homeRows=homeMatchFilter?generalRows.filter(r=>r.invitation||r.bracketDisplay||isProgramFavorite(r,selected)||programTeamSelections(r,selected).length||isOK3X3(r)||homeMatchFilter(r)||
   (r.tournament?.bracket&&personalTournamentSide(r,t=>selectionCanFollowCandidate(r,t,selected,clubMatch)))):generalRows;
 const trainingView=root.ZonaOKTrainingFavoriteFilter?.()||'';
 homePaintPreferences=JSON.stringify([selected.clubs,selected.teams,selected.categories,selected.competitions,selected.programs,selected.clubColors,selected.teamColors,selected.clubLogoUrls,selected.teamLogoUrls,[...selected.rosterFavorites],editorState.role,[...editorState.training],[...editorState.friendly]]);
 const visibleHome=(trainingView?weekTrainings.filter(r=>trainingView==='all'||r.type===trainingView):[...homeRows,...weekTrainings]).filter(r=>r.date>=w.start&&r.date<=w.end).sort(order);
 if(homeHost)integrateHome(homeHost,visibleHome,homeCount,drawCard,{allTrainings:weekTrainings,selected,weekStart:w.start,trainingView});
 if(trainingView&&homeCount)homeCount.textContent=visibleHome.length+(visibleHome.length===1?' entrenament':' entrenaments');
 if(resultsView?.host?.isConnected&&!resultsView.host.closest('[hidden]')){
   const {host,period,missing,club,category,renderCard,matches}=resultsView,clubKey=norm(club),catKey=norm(category);
   const filtersPass=r=>matches?matches(friendlyFixture(r)):(!clubKey||[r.home,r.away].some(t=>norm(t.name).includes(clubKey)))&&(!catKey||norm(entryType(r)+' '+r.category).includes(catKey));
   const followedIds=new Set(generalRows.map(r=>r.id));
   const candidates=period==='live'?playerRows.map(r=>({...r,_followed:followedIds.has(r.id)})):generalRows;
   const chosen=missing?[]:candidates.filter(r=>inPeriod(r,period,now)&&(filtersPass(r)||
       !!r.bracketDisplay&&!!bracketForAudience(r,now,(t,key)=>{
         if(!selectionCanFollowCandidate(r,t,selected,clubMatch))return false;
         const candidate=withoutOpponent(r,t,key);
         return filtersPass(candidate)||!!t.catalog?.category&&filtersPass({...candidate,category:t.catalog.category});
       })))
      .sort(period==='past'?(a,b)=>order(b,a):order);
   if(period==='live'){const empty=host.querySelector(':scope > .empty');if(empty)empty.hidden=chosen.length>0;}
   integrate(host,chosen,period==='past',resultsView.counter,period==='season'?(resultsView.seasonWindow||{}):null,resultsView.officialCount,r=>{
     if(!renderCard||isOK3X3(r)||provisionalBracket(r))return drawCard(r,true);
     const label=make('span','zok-combined-badge');label.append(friendlyCategory(r),friendlyBadge(r));
     if(r.durationMinutes)label.append(make('small','zok-duration-chip',durationLabel(r.durationMinutes)));
     const device=localFriendlyScore(r);
     if(device)label.append(make('small','zok-duration-chip','Només en aquest dispositiu'));
     const f=friendlyFixture(device?{...r,homeScore:device.homeScore,awayScore:device.awayScore}:r);if(r.tournament&&!r.time)return drawCard(r,true);
     const live=friendlyLiveState(r,now);if(live){f.friendlyLive=live;if(legitScore(live)){f.homeScore=live.homeScore;f.awayScore=live.awayScore;}else{f.homeScore=null;f.awayScore=null;}}if(r.tournament?.finished||latestFriendlyPhase(r.matchLog||[])?.kind==='final'||latestFriendlyPhase(r.detail?.events||[])?.kind==='final')f.friendlyFinal=true;
     const video=hortaDetailPacket?.rows?.find(x=>x.id===r.tournament?.fixtureId)?.videoUrl||live?.videoUrl;
     if(r.tournament?.id===TOURNAMENT_HORTA&&typeof video==='string'&&/^https:\/\//.test(video))f.hortaVideo=video;
     if(r.tournament)for(const side of ['home','away'])if(!r.tournament.bracket||r.tournament[side+'Resolved'])f[side+'Followed']=selectionCanFollowCandidate(r,r[side],selected,clubMatch);
     return bindFriendlyDetailCard(renderCard(f,label,friendlyMore(r,true),friendlyActions(r,true)),r);
   },resultsView.pageWindow||null);
 }
 for(const [host,v] of attached){
   if(!host.isConnected){attached.delete(host);continue;}
   if(v.kind==='player'){
     paintPlayerMatches(host,v,playerRows.filter(r=>programCategoryAllowed(r,selected)),now);
   }else{
     const list=playerRows.filter(r=>r.date>=v.start&&r.date<=v.end&&!isOK3X3(r)&&programCategoryAllowed(r,selected)).flatMap(r=>{
       const info=bracketForAudience(r,now,(t,key)=>
         (!programTeamSelections(r,selected).length||programTeamMatches(r,t,selected))&&v.matches(withoutOpponent(r,t,key)));
       if(info)return [bracketCard(r,info)];
       return tournamentFollowed(r,selected,clubMatch)&&v.matches(r)?[r]:[];
     }).sort(v.descending?(a,b)=>order(b,a):order);
     integrate(host,list,v.descending,null,false,null,r=>drawCard(r,true));
     if(v.update)v.update(list.length);
   }
 }
 if(homeStatus&&(state.error||trainings.error))homeStatus.textContent=state.error||trainings.error;
 if(document.querySelector('.zok-app-tournament-panel[open]'))document.dispatchEvent(new Event('zonaok-tournament-results'));
}
async function choices(){
 if(catalog)return catalog;
 if(catalogLoad)return catalogLoad;
 catalogLoad=(async()=>{
   let base;
   if(typeof root.ZonaOKReadAgendaPacket==='function')base=(await root.ZonaOKReadAgendaPacket()).rows;
   else{const response=await root.fetch('zonaok-tots-partits.json',{cache:'no-cache'});if(response.ok)base=(await response.json()).matches;}
   if(!Array.isArray(base)||!base.length)throw Error('No s’ha pogut obrir el catàleg de ZonaOK.');
   const rows=[...base];
   const F=root.ZonaOKFederacions;
   if(F){await F.load?.('agenda').catch(()=>null);rows.push(...(F.agendaRows([], 'all')||[]));}
   return catalog=catalogFrom(rows);
 })().finally(()=>{catalogLoad=null});
 return catalogLoad;
}
function favorites(){
 try{
  const s=JSON.parse(root.localStorage.getItem('ZONAOK_FAVORITS_V1')||'{}');
  return (s.teams||[]).filter(x=>typeof x==='string').map(id=>norm(s.teamNames?.[id]||id.split('|')[1]));
 }catch{return [];}
}
let pickerSerial=0;
function picker(label,items,selected='',rank=()=>0,placeholder='Tria…',optional=false,standalone=false){
 const box=make('div','zok-friendly-picker zok-eq-field'),caption=make('label','',label),shell=make('div','zok-eq-input-shell');
 const input=make('input'),clear=make('button','zok-eq-clear','×'),menu=make('div','zok-eq-options');
 const key='zok-agenda-picker-'+(++pickerSerial), by=new Map(items.map(v=>[v.id,v]));
 input.type='search';input.id=key;input.autocomplete='off';input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',key+'-options');caption.htmlFor=key;
 clear.type='button';clear.setAttribute('aria-label','Esborra '+label.toLowerCase());
 menu.id=key+'-options';menu.setAttribute('role','listbox');menu.setAttribute('aria-label',label);
 let value=by.has(selected)?selected:'', active=-1, options=[], onPick;
 const paint=()=>{input.placeholder=standalone?(input.dataset.searchHint||'Cerca…'):(by.get(value)?.label||placeholder);clear.hidden=standalone?!input.value:!value&&!input.value;};
 const close=()=>{menu.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;};
 const choose=id=>{value=id;input.value='';paint();close();onPick?.();};
 function draw(){
  const words=norm(input.value).split(' ').filter(Boolean);
  const hits=items.filter(v=>words.every(w=>norm(v.label+' '+(v.search||'')).includes(w))).sort((a,b)=>rank(b)-rank(a));
  options=[...(optional?[{id:'',label:placeholder}]:[]),...hits];
  menu.replaceChildren();
  if(!hits.length)menu.append(make('p','zok-friendly-picker-help','No hi ha coincidències.'));
  for(const [index,opt] of options.entries()){
    const btn=make('button','',opt.label);btn.type='button';btn.id=key+'-option-'+index;btn.tabIndex=-1;
    btn.setAttribute('role','option');btn.setAttribute('aria-selected',String(opt.id===value));btn.onclick=()=>choose(opt.id);menu.append(btn);
  }
  menu.scrollTop=0;menu.hidden=false;input.setAttribute('aria-expanded','true');active=-1;input.removeAttribute('aria-activedescendant');paint();
 }
 clear.onclick=()=>{if(standalone)input.value='';else choose('');input.focus();draw();};
 input.addEventListener('focus',draw);
 input.addEventListener('click',()=>{if(menu.hidden)draw();});
 input.addEventListener('input',draw);
 input.addEventListener('blur',()=>setTimeout(()=>{if(!standalone&&document.activeElement!==input){input.value='';paint();close();}},180));
 menu.addEventListener('mousedown',e=>e.preventDefault());
 input.addEventListener('keydown',e=>{
   if(!standalone&&e.key==='Escape'&&!menu.hidden){e.preventDefault();e.stopPropagation();input.value='';paint();close();return;}
   if(e.key==='Enter'&&!menu.hidden){e.preventDefault();if(active>=0)choose(options[active].id);return;}
   if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
   e.preventDefault();if(menu.hidden)draw();if(!options.length)return;
   active=active<0?(e.key==='ArrowDown'?0:options.length-1):(active+(e.key==='ArrowDown'?1:-1)+options.length)%options.length;
   for(const node of menu.querySelectorAll('.zok-agenda-option-active'))node.classList.remove('zok-agenda-option-active');
   const node=document.getElementById(key+'-option-'+active);if(node){input.setAttribute('aria-activedescendant',node.id);node.classList.add('zok-agenda-option-active');node.scrollIntoView({block:'nearest'});}
 });
 shell.append(input,clear);box.append(caption,shell,menu);paint();close();
 return {box,by,input,byLabel:()=>by.get(value)?.label||placeholder,resetSearch:()=>{input.value='';draw();},get value(){return value;},set onPick(fn){onPick=fn;},fill:()=>{if(!menu.hidden)draw();}};
}
// Keep the real application chrome interactive around tournament subpages.
let tournamentAppView=null,tournamentMatchParent=null;
function activateTournamentView(view,chrome){
 const {mast,nav}=chrome,body=document.body,release=[];
 for(const node of mast.parentElement.children){
   if(node!==mast&&!node.inert){node.inert=true;release.push(node);}
 }
 const subViews=[];let closed=false;
 const topView=()=>subViews.at(-1)||view;
 const measure=()=>{
   for(const node of [view,...subViews]){
     node.style.setProperty('--zok-tournament-top',Math.ceil(mast.getBoundingClientRect().bottom)+'px');
     node.style.setProperty('--zok-tournament-bottom',Math.max(0,Math.ceil(root.innerHeight-nav.getBoundingClientRect().top))+'px');
   }
 };
 const showSubView=(d,source=document.activeElement)=>{
   const parent=topView(),active=parent.querySelector('iframe')?.contentDocument?.activeElement;
   const focus=active||(parent.contains(source)?source:null);
   subViews.push(d);parent.inert=true;parent.classList.add('zok-tournament-covered');
   d.classList.add('zok-tournament-in-app-view','zok-tournament-subview');
   measure();d.show();
   // A reusable native options dialog may be closed then immediately opened
   // as this in-app subview. Safari dispatches the previous close later.
   // Ignore that stale event rather than exposing the covered directory.
   const onClose=()=>{
     if(d.open)return;
     d.removeEventListener('close',onClose);
     d.classList.remove('zok-tournament-in-app-view','zok-tournament-subview');
     for(const picker of d.querySelectorAll('.zok-entry-search[open]'))picker.close();
     const index=subViews.indexOf(d);
     if(index>=0)for(const child of subViews.splice(index+1).reverse())if(child.open)child.close();
     if(index>=0)subViews.splice(index,1);
     if(closed||topView()!==parent)return;
     parent.inert=false;parent.classList.remove('zok-tournament-covered');
     if(parent.open&&focus?.isConnected)focus.focus({preventScroll:true});
   };
   d.addEventListener('close',onClose);
 };
 const watcher=new ResizeObserver(measure);watcher.observe(mast);watcher.observe(nav);
 const navigate=e=>{
   if(e.target.closest('.zok-brand-home,[data-tab],.zok-nav-favorites button,.zok-nav-scroll button,.zok-nav-scroll a,.zok-nav-fixed button,.zok-nav-fixed a,.zok-header-actions .zok-profile-action'))close(false);
 };
 const escape=e=>{const target=topView();if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();(target.querySelector('.zok-entry-search[open]')||target).close();}};
 const close=(restore=true)=>{
   if(tournamentAppView?.view!==view)return;
   closed=true;tournamentAppView=null;watcher.disconnect();
   root.removeEventListener('resize',measure);
   view.removeEventListener('close',nativeClose);
   mast.removeEventListener('click',navigate,true);nav.removeEventListener('click',navigate,true);
   document.removeEventListener('keydown',escape);
   body.classList.remove('zok-tournament-in-app');
   view.classList.remove('zok-tournament-in-app-view');
   for(const node of release)node.inert=false;
   for(const picker of view.querySelectorAll('.zok-entry-search[open]'))picker.close();
   for(const child of subViews.splice(0).reverse())if(child.open)child.close();
   if(view.open)view.close();
   if(restore&&chrome.focus?.isConnected)chrome.focus.focus({preventScroll:true});
 };
 tournamentAppView={view,close,showSubView,topView};
 body.classList.add('zok-tournament-in-app');view.classList.add('zok-tournament-in-app-view');measure();
 root.addEventListener('resize',measure);
 mast.addEventListener('click',navigate,true);nav.addEventListener('click',navigate,true);
 document.addEventListener('keydown',escape);
 const nativeClose=()=>{if(!view.open)close();};
 view.addEventListener('close',nativeClose);
}
function tournamentChrome(){
 const mast=document.querySelector('main.app>.mast'),nav=document.querySelector('.zok-bottom-nav');
 return mast&&nav?{mast,nav,focus:document.activeElement}:null;
}
// Shared content-area dialogs for other in-app tools, with native fallback.
root.ZonaOKAppDialogs={
 open(view,parent=null,source=null){
   if(view.open)return true;
   const chrome=tournamentChrome();
   if(!chrome)return false;
   if(parent){
     if(tournamentAppView?.topView()!==parent)return false;
     tournamentAppView.showSubView(view,source||document.activeElement);
   }else{
     tournamentAppView?.close(false);
     if(source?.isConnected)chrome.focus=source;
     activateTournamentView(view,chrome);
     view.show();
   }
   syncEntryViewport();
   return true;
 }
};
function showEventDialog(d){
 if(d.open)return;
 const chrome=d.classList.contains('zok-inline-match-editor')&&tournamentChrome();
 if(!chrome){d.showModal();return;}
 if(trainingDirectory?.view.open&&tournamentAppView?.view===trainingDirectory.view){tournamentAppView.showSubView(d);return;}
 if(tournamentMatchParent&&tournamentAppView?.view===tournamentMatchParent){tournamentAppView.showSubView(d);return;}
 tournamentAppView?.close(false);
 activateTournamentView(d,chrome);
 d.show();
}
function syncEntryViewport(){
 const v=root.visualViewport;
 for(const d of document.querySelectorAll('.zok-entry-editor[open],.zok-entry-search[open],.zok-tournament-in-app-view[open]')){
   d.style.setProperty('--zok-visible-height',(v?.height||root.innerHeight)+'px');
   d.style.setProperty('--zok-visible-top',(v?.offsetTop||0)+'px');
 }
}
root.visualViewport?.addEventListener('resize',syncEntryViewport);
root.visualViewport?.addEventListener('scroll',syncEntryViewport);
function entryPicker(label,items,selected,placeholder,searchHint,optional=false,rank=()=>0){
 const control=picker(label,items,selected,rank,placeholder,optional,true);
 let onPick;
 const box=make('div','zok-training-field'),labelText=make('span','zok-training-label',label);
 const trigger=button('','zok-training-choice'),chosen=make('span'),chevron=make('span','','›');
 chevron.setAttribute('aria-hidden','true');trigger.setAttribute('aria-haspopup','dialog');trigger.append(chosen,chevron);box.append(labelText,trigger);
 const paint=()=>{chosen.textContent=control.byLabel();trigger.setAttribute('aria-label',label+': '+chosen.textContent);};paint();
 trigger.onclick=()=>{
   const pane=make('dialog','zok-friendly-dialog zok-entry-search'),head=titleBar(label,()=>pane.close());
   pane.setAttribute('aria-label','Tria: '+label);head.lastElementChild.autofocus=true;
   pane.append(head,control.box);
   control.box.querySelector('label').textContent=searchHint;control.input.dataset.searchHint=searchHint;
   const embedded=trigger.closest('.zok-tournament-in-app-view');
   if(embedded){
    // Put the pick list in the editor's viewport without covering the app bars.
    embedded.append(pane);
    for(const node of embedded.children)if(node!==pane)node.inert=true;
    pane.show();
   }else{document.body.append(pane);pane.showModal();}
   syncEntryViewport();control.resetSearch();
   control.onPick=()=>{paint();pane.close();onPick?.();};
   pane.addEventListener('close',()=>{pane.remove();if(embedded)for(const node of embedded.children)node.inert=false;if(trigger.isConnected&&trigger.closest('dialog[open]'))trigger.focus({preventScroll:true});},{once:true});
 };
 return {box,by:control.by,get value(){return control.value;},set onPick(fn){onPick=fn;}};
}
function trainingMultiPicker(label,items,selected){
 const box=make('div','zok-training-field'),labelText=make('span','zok-training-label',label);
 const trigger=button('','zok-training-choice'),chosen=make('span'),chevron=make('span','','›');
 chevron.setAttribute('aria-hidden','true');trigger.setAttribute('aria-haspopup','dialog');trigger.append(chosen,chevron);box.append(labelText,trigger);
 let value=new Set(selected);
 const paint=()=>{chosen.textContent=items.filter(c=>value.has(c.id)).map(c=>c.label).join(TRAIN_CATEGORY_SEPARATOR)||'Sense categoria';trigger.setAttribute('aria-label',label+': '+chosen.textContent);};paint();
 trigger.onclick=()=>{
   const pane=make('dialog','zok-friendly-dialog zok-entry-search'),head=titleBar(label,()=>pane.close());
   pane.setAttribute('aria-label','Tria: '+label);
   const fields=make('div','zok-friendly-picker zok-eq-field'),caption=make('label','','Cerca una categoria…'),input=make('input'),menu=make('div','zok-eq-options');
   const key='zok-training-multiple-'+(++pickerSerial);
   input.id=key;input.type='search';input.autocomplete='off';input.placeholder='Cerca una categoria…';caption.htmlFor=key;
   menu.setAttribute('role','listbox');menu.setAttribute('aria-multiselectable','true');menu.setAttribute('aria-label',label);menu.style.cssText='overflow-y:auto;min-height:0;flex:1 1 auto';
   fields.style.cssText='display:flex;flex-direction:column;min-height:0;flex:1 1 auto;gap:7px';
   input.style.cssText='width:100%;min-height:44px;flex-shrink:0';
   let draft=new Set(value);
   const limitNotice=make('p','zok-friendly-note','La selecció és massa llarga. Treu alguna categoria.');limitNotice.hidden=true;limitNotice.setAttribute('role','status');limitNotice.style.cssText='font-size:14px;margin:0;color:#fbc252;flex-shrink:0';
   const done=button('Confirma','zok-friendly-primary');done.style.cssText='width:100%;margin-top:7px;flex-shrink:0';
   done.onclick=()=>{if(done.disabled)return;value=new Set(draft);paint();pane.close();};
   function draw(){
     const words=norm(input.value).split(' ').filter(Boolean);
     const opts=[{id:'',label:'Sense categoria'},...items.filter(c=>words.every(w=>norm(c.label).includes(w)))];
     menu.replaceChildren();
     for(const opt of opts){
       const checked=opt.id?draft.has(opt.id):draft.size===0;
       const b=button('');b.setAttribute('role','option');b.setAttribute('aria-selected',String(checked));
       b.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:7px;width:100%;text-align:left;min-height:44px';
       const tick=make('span','',checked?'✓':'');tick.setAttribute('aria-hidden','true');tick.style.cssText='color:#fbc252;font-size:21px;font-weight:bold;flex:none;width:24px;text-align:center';
       b.append(make('span','',opt.label),tick);
       b.onclick=()=>{const scroll=menu.scrollTop;if(!opt.id)draft.clear();else if(draft.has(opt.id))draft.delete(opt.id);else draft.add(opt.id);draw();menu.scrollTop=scroll;const next=[...menu.children].find(n=>n.firstChild?.textContent===opt.label);next?.focus({preventScroll:true});};
       menu.append(b);
     }
     const tooLong=items.filter(c=>draft.has(c.id)).map(c=>c.label).join(TRAIN_CATEGORY_SEPARATOR).length>100;
     limitNotice.hidden=!tooLong;done.disabled=tooLong;
     done.textContent=draft.size?'Confirma ('+draft.size+')':'Confirma';
   }
   input.addEventListener('input',draw);fields.append(caption,input,menu);pane.append(head,fields,limitNotice,done);
   const embedded=trigger.closest('.zok-tournament-in-app-view');
   if(embedded){embedded.append(pane);for(const node of embedded.children)if(node!==pane)node.inert=true;pane.show();}
   else{document.body.append(pane);pane.showModal();}
   syncEntryViewport();draw();
   pane.addEventListener('close',()=>{pane.remove();if(embedded)for(const node of embedded.children)node.inert=false;if(trigger.isConnected&&trigger.closest('dialog[open]'))trigger.focus({preventScroll:true});},{once:true});
 };
 return {box,get values(){return [...value];}};
}
function visibilityField(shared,change){
 const box=make('fieldset','zok-entry-visibility'),options=make('div','zok-entry-modes');
 box.append(make('legend','','Visibilitat'),options);
 const radios=[];
 for(const [value,name] of [['private','Privat'],['public','Públic']]){
   const label=make('label'),radio=make('input');radio.type='radio';radio.name='zonaok-visibility';radio.value=value;
   radio.checked=value===(shared?'public':'private');
   label.append(radio,make('span','',name));options.append(label);radios.push(radio);
   radio.addEventListener('change',()=>change(radios[1].checked));
 }
 change(radios[1].checked);
 return {box,get isPublic(){return radios[1].checked;}};
}
function statsEditor(record,getTeam){
 const box=make('details','zok-friendly-stat-editor');box.open=!!record?.playerStats;
 box.append(make('summary','','Golejadors i porters'));
 box.append(make('p','zok-friendly-note','Opcional. Afegeix qui ha marcat i quants gols ha encaixat cada porter, encara que n’hagi encaixat 0. No entra a les estadístiques oficials.'));
 const groups=make('div','zok-friendly-stat-groups'),hint=make('p','zok-friendly-note');
 hint.setAttribute('role','status');
 const load=button('Torna a carregar les plantilles');load.hidden=true;
 const sides=['home','away'],rosters={home:[],away:[]},refreshRows=new Set(),refreshLabels=[];
 let generation=0,attempted=false;
 for(const [key,label,side,keeper] of STAT_GROUPS){
   const group=make('fieldset','zok-friendly-stat-group'),title=make('legend','',label),note=make('small','zok-friendly-note');note.hidden=true;
   const entries=make('div','zok-friendly-stat-entries'),add=button(keeper?'+ Afegir porter':'+ Afegir golejador');
   group.append(title,note,entries,add);
   const candidates=()=>rosters[side].filter(p=>norm(p.name)&&(!keeper||p.goalkeeper));
   const syncLabel=(ready=false)=>{
     const team=getTeam(side);
     title.textContent=label+(team?.name?' · '+team.name:'');
     note.hidden=!(ready&&keeper&&team&&!candidates().length);
     note.textContent='No consta cap porter d’aquest equip. Pots escriure’n el nom.';
   };
   refreshLabels.push(syncLabel);syncLabel();
   function append(v={}){
     if(entries.childElementCount>=20)return;
     const row=make('div','zok-friendly-stat-row'),names=make('div','zok-friendly-stat-name');
     const picker=make('select','zok-friendly-stat-pick');
     picker.setAttribute('aria-label',(keeper?'Tria un porter':'Tria un golejador')+(getTeam(side)?.name?' · '+getTeam(side).name:''));
     const name=make('input','');name.type='text';name.maxLength=80;name.autocomplete='off';name.placeholder=keeper?'Nom del porter':'Nom del golejador';
     name.setAttribute('aria-label',name.placeholder);name.value=v.name||'';
     const initial=keeper?0:1,goals=make('input','');goals.type='number';goals.inputMode='numeric';goals.min=String(initial);goals.max='99';goals.step='1';goals.placeholder='Gols';goals.setAttribute('aria-label',keeper?'Gols encaixats':'Gols marcats');goals.value=v.goals??initial;
     const drop=button('×');drop.setAttribute('aria-label','Treu aquesta entrada');
     names.append(picker,name);row.append(names,goals,drop);
     let selected=null,manual=false,chosenHere=false,choices=[];
     const sync=()=>{
       const t=getTeam(side),sameTeam=record?.[side]&&t&&teamKey(record[side])===teamKey(t);
       choices=candidates();
       const key=norm(name.value),matches=key?choices.filter(p=>norm(p.name)===key):[];
       const current=selected&&choices.includes(selected)?selected:null;
       selected=manual?null:current||(sameTeam&&v.playerId&&matches.find(p=>String(p.playerId)===String(v.playerId)))||null;
       picker.replaceChildren(new Option(keeper?'Tria un porter…':'Tria un golejador…',''),...choices.map((p,i)=>new Option(p.name,String(i))),new Option('Escriu un altre nom…','manual'));
       picker.value=selected?String(choices.indexOf(selected)):(manual||key?'manual':'');
       picker.hidden=!choices.length;
       name.hidden=!picker.hidden&&picker.value!=='manual';
       picker.setAttribute('aria-label',(keeper?'Tria un porter':'Tria un golejador')+(t?.name?' · '+t.name:''));
     };
     picker.addEventListener('change',()=>{
       manual=picker.value==='manual';chosenHere=true;
       selected=!manual&&picker.value!==''?choices[Number(picker.value)]||null:null;
       name.value=selected?.name||'';
       name.hidden=!manual;
       if(manual)name.focus();
     });
     name.addEventListener('input',()=>{selected=null;manual=true;});
     refreshRows.add(sync);drop.onclick=()=>{refreshRows.delete(sync);row.remove();};
     row.collect=()=>{
       const key=norm(name.value),t=getTeam(side),sameTeam=record?.[side]&&t&&teamKey(record[side])===teamKey(t);
       const goalValue=goals.value===''?null:Number(goals.value);
       if(!name.value.trim()&&(!goals.value||goalValue===initial)&&!goals.validity?.badInput)return null;
       const playerId=keeper&&((selected&&candidates().includes(selected)&&String(selected.playerId||''))||(sameTeam&&key===norm(v.name)?v.playerId:''));
       return {name:name.value,goals:goalValue,...(playerId?{playerId}:{})};
     };
     row.collectPublic=()=>{
       const playerId=chosenHere&&selected&&candidates().includes(selected)&&publicRosterId(String(selected.playerId||''));
       const value=Number(goals.value);
       return playerId&&goals.value!==''&&Number.isInteger(value)&&value>=initial&&value<=99?{playerId,goals:value}:null;
     };
     entries.append(row);sync();return picker.hidden?name:picker;
   }
   for(const v of record?.playerStats?.[key]||[])append(v);
   add.onclick=()=>append()?.focus();
   group.collect=()=>Array.from(entries.children,r=>r.collect()).filter(Boolean);group.collectPublic=()=>Array.from(entries.children,r=>r.collectPublic()).filter(Boolean);
   group.dataset.statsKey=key;groups.append(group);
 }
 async function loadRosters(){
   const rev=++generation,teams=sides.map(getTeam);
   attempted=true;load.hidden=true;
   if(teams.every(t=>!t)){hint.textContent='Tria els equips per veure les plantilles.';return;}
   hint.textContent='Carregant les plantilles…';
   const results=await Promise.allSettled(teams.map(async t=>{
     if(!t)return [];
     if(typeof root.ZonaOKFriendlyRoster!=='function')throw Error('Plantilla no disponible');
     return root.ZonaOKFriendlyRoster(t);
   }));
   if(rev!==generation)return;
   for(const [i,side] of sides.entries())rosters[side]=results[i].status==='fulfilled'&&Array.isArray(results[i].value)?results[i].value:[];
   const failed=results.flatMap((r,i)=>r.status==='rejected'?[i===0?'local':'visitant']:[]);
   load.hidden=!failed.length;
   hint.textContent=failed.length?'No s’ha pogut carregar la plantilla '+failed.join(' ni la ')+'. Pots tornar-ho a provar o escriure els noms.':
     rosters.home.length||rosters.away.length?'Afegeix una fila i tria el nom al desplegable de l’equip.':'No hi ha noms disponibles per a aquests equips. Pots escriure’ls.';
   for(const label of refreshLabels)label(true);
   for(const refresh of refreshRows)refresh();
 }
 load.onclick=()=>void loadRosters();
 box.addEventListener('toggle',()=>{if(box.open&&!attempted)void loadRosters();});
 box.append(load,hint,groups);
 return {box,collect:()=>Object.fromEntries(Array.from(groups.children,g=>[g.dataset.statsKey,g.collect()])),collectPublic:()=>Object.fromEntries(Array.from(groups.children,g=>[g.dataset.statsKey,g.collectPublic()]).filter(([,v])=>v.length)),resetRoster:()=>{
   generation++;attempted=false;load.hidden=true;rosters.home=[];rosters.away=[];hint.textContent='';
   for(const label of refreshLabels)label();
   for(const refresh of refreshRows)refresh();
   if(box.open)void loadRosters();
 }};
}
function dateTimeFields(record,kind){
 const date=make('input');date.type='date';date.required=true;date.min='2000-01-01';date.max='2099-12-31';
 const today=localNow().slice(0,10),w=week||range();date.value=record?.date||(today>=w.start&&today<=w.end?today:w.start);
 const [savedHour='',savedMinute='']=(record?.time||'').split(':');
 const hour=make('select','zok-clock-hour'),minute=make('select','zok-clock-minute'),pair=make('div','zok-clock-pair');
 const buildTime=(select,n,placeholder,label,value)=>{
   select.setAttribute('aria-label',label);select.required=true;
   select.append(new Option(placeholder,''));for(let i=0;i<n;i++){const v=pad(i);select.append(new Option(v,v));}
   select.value=value;
   select.style.cssText=`appearance:none;-webkit-appearance:none;box-sizing:border-box;width:100%;min-width:0;height:34px;min-height:34px;border:1px solid #7597b0;border-radius:8px;background:#183d5b;color:#edf6ff;text-align:center;padding:0 12px 0 3px;font-size:14px;font-variant-numeric:tabular-nums;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='m2 3 3 3 3-3' fill='none' stroke='%23edf6ff' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E");background-repeat:no-repeat;background-size:9px;background-position:right 3px center;`;
 };
 // Native select menus are deliberately used: Safari/iOS gives a familiar
 // picker without opening the keyboard, and every exact minute is available.
 buildTime(hour,24,'HH','Hora (hores)',savedHour);buildTime(minute,60,'MM','Hora (minuts)',savedMinute);
 pair.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;align-items:center;min-width:0';
 pair.append(hour,minute);
 const time={get value(){return hour.value!==''&&minute.value!==''?hour.value+':'+minute.value:'';}};
 const d=make('label','','Data'),t=make('label','','Hora'),length=make('label','','Durada'),duration=make('select','zok-duration-select');
 const inherited=kind==='training'&&record?.durationMinutes===undefined&&trainingOfficialMeta(record)?.durationMinutes===75;
 const options=['',...DURATION_STEPS.map(String)];
 if(inherited)options.splice(3,0,'official75');
 if(kind==='training'&&record?.allDay===true)options.unshift('legacy');
 for(const value of options)duration.append(new Option(value==='legacy'?(trainingOfficialMeta(record)?.timePending?'Hora pendent':'Tot el dia'):value==='official75'?'1 h 15 min':value?durationLabel(Number(value)):'Sense',value));
 duration.value=record?.allDay?'legacy':inherited?'official75':String(record?.durationMinutes??(kind==='friendly'?120:''));
 d.append(date);t.append(pair);length.append(duration);
 const line=make('div','zok-friendly-clock zok-friendly-clock-duration');line.append(d,t,length);
 const sync=()=>{for(const select of [hour,minute]){select.disabled=duration.value==='legacy';select.required=!select.disabled;select.style.opacity=select.disabled?'.42':'1';}};
 duration.addEventListener('change',sync);sync();
 return {line,date,time,duration};
}
function colorField(record,kind){
 const wrap=make('div','zok-friendly-color'),label=make('span','','Color de fons'),
   picker=make('input','zok-favorite-color zok-entry-color-picker'),reset=button('Per defecte','zok-entry-reset-color');
 picker.type='color';picker.setAttribute('aria-label','Color de fons');picker.title='Color de fons';
 let base=kind==='training'?(record?.type==='Campus'?CAMPUS_DEFAULT_COLOR:'#d0f0e9'):record?.tournament?TOURNAMENT_COLOR:FRIENDLY_DEFAULT_COLOR;
 let value=record?.cardColor||'default';
 const refresh=()=>{picker.value=ENTRY_COLOR_HEX.test(value)?value:ENTRY_PRESETS[value]||base;reset.disabled=value==='default';};
 picker.addEventListener('input',()=>{value=picker.value;reset.disabled=false;});
 picker.addEventListener('change',()=>{value=picker.value;reset.disabled=false;});
 reset.onclick=()=>{value='default';refresh();};refresh();
 const inner=make('div','zok-entry-color-line');inner.append(picker,reset);wrap.append(label,inner);
 return {wrap,get value(){return value;},setBase(next){base=next;refresh();}};
}
function venueChoices(items,id,old){return known(items,id,old,{venue:old});}
function simple(label,options,value,required=true){
 const wrapper=make('label','',label),select=make('select');select.required=required;
 select.add(new Option('—',''));for(const option of options)select.add(new Option(String(option),String(option)));
 select.value=value==null?'':String(value);wrapper.append(select);return {wrapper,select};
}
function known(items,id,label,extra={}){
 return !id||items.some(x=>x.id===id)?items:[{id,label,...extra},...items];
}
function ensureDialog(mode='',inline=mode==='tournament'||mode==='friendly'){
 if(!dialog){dialog=make('dialog','zok-friendly-dialog');document.body.append(dialog);dialog.addEventListener('close',()=>requestAnimationFrame(()=>renderTrainingDirectory(true)));}
 if(dialog.open&&(dialog.classList.contains('zok-inline-match-editor')!==inline)&&tournamentChrome()){
  if(tournamentAppView?.view===dialog)tournamentAppView.close(false);
  else dialog.close();
 }
 dialog.classList.toggle('zok-entry-editor',!!mode);
 dialog.classList.toggle('zok-tournament-editor',mode==='tournament');
 dialog.classList.toggle('zok-inline-match-editor',inline);
 dialog.setAttribute('aria-label',mode==='training'?'Entrenament':mode==='tournament'?'Partit de torneig':'Partit amistós');return dialog;
}
function titleBar(title,onBack=()=>dialog.close()){
 const header=make('header','zok-app-tournament-bar zok-friendly-title-bar');
 const back=button('','zok-app-tournament-back');
 back.setAttribute('aria-label','Torna enrere');back.title='Torna enrere';
 back.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 12H4m7-7-7 7 7 7"/></svg>';
 back.onclick=onBack;
 header.append(make('h2','',title),back);return header;
}
function duplicateAction(open,save){
 const copy=button('Duplica');copy.onclick=()=>{if(!save.disabled)void open();};return copy;
}
function eventCategory(picker,record,duplicate){
 const selected=picker.by.get(picker.value)?.label;
 return duplicate&&picker.value===norm(categoryFamily(record?.category))?record.category:selected;
}

function friendlyEditRecord(record,state){
 const shared=record.visibility==='public',source=(shared?publicWithTournaments(state.rows):state.rows).find(r=>r.id===record.id);
 if(!source)throw Error(shared?'Aquest amistós ja no és al registre públic.':'Aquest amistós ja no és al dispositiu.');
 const local=shared?state.rows.find(r=>sameFriendlyFixture(r,source)):null;
 return {...source,visibility:shared?'public':'private',
  ...(local?.playerStats&&sameFriendlyScore(local,source)?{playerStats:local.playerStats}:{}),
  ...(local?.matchLog?{matchLog:local.matchLog}:{}),...(local?.activeKeepers?{activeKeepers:local.activeKeepers}:{}),...(local?.lineups?{lineups:local.lineups}:{})};
}
const pendingFriendlyKey='zonaok.friendly.pending.v1';
function pendingFriendlyRows(){
 const raw=root.localStorage.getItem(pendingFriendlyKey);
 if(!raw)return [];
 const parsed=JSON.parse(raw);
 if(!Array.isArray(parsed)||parsed.length>MAX)throw Error('No s’ha pogut llegir el desat pendent.');
 return parsed;
}
function pendingFriendlyFor(record){
 try{
  const x=pendingFriendlyRows().find(x=>x?.record?.id===record.id);
  if(!x||!sameFriendlyFixture(record,x.record))return null;
  const row=cleanRow(x.record),base=x.base;
  const conflict=!Array.isArray(base)||(!sameFriendlyScore(record,row)&&
     (base[0]!==record.homeScore||base[1]!==record.awayScore));
  return {row,conflict};
 }catch{return null;}
}
function localFriendlyScore(record){
 if(record.visibility!=='public'||record.tournament)return null;
 const x=pendingFriendlyFor(record);
 return x&&!x.conflict&&x.row.homeScore!==null&&x.row.awayScore!==null&&!sameFriendlyScore(record,x.row)?x.row:null;
}
function rememberPendingFriendly(record,row){
 if(!sameFriendlyFixture(record,row))throw Error('No es pot recuperar una anotació d’un altre partit.');
 const list=pendingFriendlyRows().filter(x=>x?.record?.id!==row.id);
 if(list.length>=MAX)throw Error('El dispositiu no té més espai per a partits pendents.');
 const entry={record:cleanRow(row),base:[record.homeScore,record.awayScore]};
 const value=JSON.stringify([...list,entry]);
 root.localStorage.setItem(pendingFriendlyKey,value);
 if(root.localStorage.getItem(pendingFriendlyKey)!==value)throw Error('El dispositiu no ha confirmat la còpia.');
 return JSON.stringify(entry);
}
function clearPendingFriendly(id,expected){
 if(!expected)return;
 try{
  const old=pendingFriendlyRows(),next=old.filter(x=>x?.record?.id!==id||JSON.stringify(x)!==expected);
  if(next.length!==old.length)root.localStorage.setItem(pendingFriendlyKey,JSON.stringify(next));
 }catch{}
}
function liveFingerprint(row){return JSON.stringify(cleanRow(row));}
function friendlyCorrectedMinute(anchor,now,max){
 if(!anchor||!Number.isInteger(anchor.value)||anchor.value<0||anchor.value>max||!Number.isFinite(anchor.at))return null;
 return Math.min(max,anchor.value+(anchor.paused?0:Math.floor(Math.max(0,now-anchor.at)/60000)));
}
async function openFriendlyLive(requested,official=null,prepareOnly=false,saveDraft=null){
 const token=++openingId,d=ensureDialog(requested?.tournament?'tournament':'friendly',!official),status=make('p','zok-friendly-status');status.setAttribute('role','status');
 const dialogTitle=official?'Anota incidències':'Edita partit';
 const online=official?.isShared===true;
 if(online)status.textContent='Carregant les incidències compartides…';
 d.replaceChildren(titleBar(dialogTitle),status);
 showEventDialog(d);d.scrollTop=0;syncEntryViewport();
 try{
  if(!official&&!saveDraft&&root.indexedDB){
   if(prepareOnly)await boundedFriendlyWork(refreshPrivateRecords(),1700,'No s’ha pogut llegir el detall privat.').catch(()=>undefined);
   else await refreshPrivateRecords();
  }
  if(token!==openingId||!d.open)return;
  const initial=official?await official.load():saveDraft?{}:read();if(initial.error)throw Error(initial.error);
  if(token!==openingId||!d.open)return;status.textContent='';
  let record=official?{...requested,matchLog:initial.events}:saveDraft?{...cleanRow(requested),tournament:requested.tournament,visibility:'private'}:friendlyEditRecord(requested,initial),fingerprint=official?null:liveFingerprint(record);
  const publishTournament=!official&&!saveDraft&&!!record.tournament;
  const shared=!official&&record.visibility==='public'&&!publishTournament;
  if(shared&&!prepareOnly&&!canManage(record))throw Error('Només el creador o l’administrador pot editar un amistós públic.');
  const pending=shared?pendingFriendlyFor(record):null;
  const start=pending&&!pending.conflict?pending.row:record;
  if(shared&&prepareOnly){status.textContent='Els canvis del partit públic només s’aplicaran quan es confirmi el permís en desar.';void refreshEditorState();}
  if(pending&&!pending.conflict)status.textContent='Còpia recuperada d’aquest dispositiu. Encara no s’ha publicat el marcador.';
  if(pending?.conflict)status.textContent='El marcador públic ha canviat. No s’ha aplicat la còpia pendent.';
  const form=make('form','zok-friendly-live'),board=make('div','zok-friendly-live-board'),mode=make('fieldset','zok-friendly-live-mode');
  const provisional=official?make('strong','zok-friendly-official-source zok-friendly-live-provisional'):null;
  if(provisional)provisional.setAttribute('aria-live','polite');
  const detailEnabled=!official&&record.visibility==='public'&&publicFriendlyDetail;
  const localLog=cleanFriendlyLog(start.matchLog);
  const oldShared=detailEnabled?record.detail?.events||[]:[];
  const log=detailEnabled&&!(pending&&!pending.conflict)?
   mergeFriendlyKeeperGoals(oldShared,localLog):localLog;
  const sides=['home','away'],inputs={},teamButtons={};
  if(online)log.forEach((event,index)=>{const prior=initial.events[index];event.sharedId=prior.sharedId;event.displayMinute=prior.displayMinute;});
  const baseline=online?log.slice():[];
  let team='',dirty=false,busy=false,refreshTie=()=>{};
  const validScoreValue=raw=>raw===''?null:/^\d{1,2}$/.test(raw)?Number(raw):NaN;
  const count=(side,kind)=>log.filter(e=>e.team===side&&e.kind===kind).length;
  const selectTeam=side=>{if(team===side)return;team=side;for(const k of sides)teamButtons[k]?.setAttribute('aria-pressed',String(k===team));void loadLiveRoster(side);};
  const legend=make('legend','','1 · Tria l’equip'),choices=make('div','zok-friendly-live-select');
  mode.append(legend,choices);
  for(const side of sides){
   const teamData=record[side],cell=make('label','zok-friendly-live-side'),caption=make('strong','',teamData.name),input=make('input');
   input.type='number';input.inputMode='numeric';input.min='0';input.max='99';input.step='1';
   input.value=start[side==='home'?'homeScore':'awayScore']??'';
   input.setAttribute('aria-label',(official?'Gols segons FECAPA: ':'Gols: ')+teamData.name);
   if(official){input.readOnly=true;input.tabIndex=-1;input.placeholder='—';}
   input.addEventListener('input',()=>{dirty=true;status.textContent='';});
   const logo=root.ZonaOKFavoriteLogoFor?.(teamData.name);
   if(typeof logo==='string'&&/^https?:\/\//i.test(logo)){const img=make('img');img.src=logo;img.alt='';img.addEventListener('error',()=>img.remove(),{once:true});cell.append(img);}
   cell.append(caption,input);board.append(cell);inputs[side]=input;
   const pick=button(side==='home'?'Local':'Visitant');pick.setAttribute('aria-label',pick.textContent+': '+teamData.name);
   teamButtons[side]=pick;pick.onclick=()=>selectTeam(side);choices.append(pick);
  }
  for(const k of sides)teamButtons[k].setAttribute('aria-pressed','false');
  const lineups=cleanFriendlyLineups(start.lineups)||{};
 const personalRoster=['ok3x3','ok4x4'].includes(requested?.tournament?.kind);
 const lineupRosterPromises={};
 const teamCatalogue=side=>{
  if(personalRoster)return Promise.resolve(requested[side]?.roster||[]);
  if(!lineupRosterPromises[side]){
   const load=Promise.resolve().then(()=>root.ZonaOKFriendlyRoster?.(requested[side]?.catalog||record[side],{exactLeague:true})||[]);
   lineupRosterPromises[side]=load;load.catch(()=>{if(lineupRosterPromises[side]===load)delete lineupRosterPromises[side];});
  }
  return lineupRosterPromises[side];
 };
 const detailFields=make('div','zok-friendly-live-fields');
  const minute=make('input'),minuteLabel=make('label','zok-friendly-field','Minut');
  minute.type='number';minute.inputMode='numeric';minute.min='0';minute.max=online?'120':'199';minute.step='1';minute.placeholder='—';minuteLabel.append(minute);
  const minuteMax=online?120:199;
  const minuteKey='zonaok.live-minute.v1:'+JSON.stringify([official?'official':'friendly',String(record.id),record.date,record.time]);
  let manualMinute=false,minuteAnchor=null;
  try{const saved=JSON.parse(root.localStorage.getItem(minuteKey)||'null');
   if(saved&&saved.at<=Date.now()&&friendlyCorrectedMinute(saved,Date.now(),minuteMax)!==null)minuteAnchor=saved;
  }catch(_){}
  const pausedClock=kind=>kind==='break'||kind==='final';
  function setMinuteAnchor(value,kind,now=Date.now()){
   minuteAnchor={value,at:now,paused:pausedClock(kind)};
   try{root.localStorage.setItem(minuteKey,JSON.stringify(minuteAnchor));}catch(_){}
  }
  function applyManualMinute(){
   if(!manualMinute)return minuteNow();
   const value=minute.value===''?null:Number(minute.value);
   manualMinute=false;
   if(!Number.isInteger(value)||value<0||value>minuteMax){updateClock();return minuteNow();}
   setMinuteAnchor(value,latestFriendlyPhase(log)?.kind);updateClock();return value;
  }
  minute.addEventListener('input',()=>{manualMinute=true;});
  minute.addEventListener('change',applyManualMinute);
  minute.addEventListener('blur',applyManualMinute);
  const phaseControls=make('fieldset','zok-friendly-live-phase'),phaseRow=make('div','zok-friendly-live-stage-buttons'),phaseButtons={};
  const phaseState=make('p','zok-friendly-live-phase-status');
  phaseControls.append(make('legend','','Estat del partit'),phaseState,phaseRow);
  function minuteNow(){
   const corrected=friendlyCorrectedMinute(minuteAnchor,Date.now(),minuteMax);
   if(corrected!==null)return corrected;
   const last=latestFriendlyPhase(log);
   const minutes=online&&last?.sharedId?(['break','final'].includes(last.kind)?last.displayMinute:friendlyMatchMinute(record,log.filter(e=>!e.sharedId))):friendlyMatchMinute(record,log);
   return online&&minutes!==null?Math.min(minutes,120):minutes;
  }
  function updateClock(){
   const phase=latestFriendlyPhase(log),value=minuteNow();
   if(!manualMinute)minute.value=value??'';
   const label=phase?({start:'Inici',first:'1a part',break:'Mitja part',second:'2a part',final:'Final'})[phase.kind]:(localNow()<record.date+'T'+record.time?'Pendent d’inici':'Segons l’horari previst');
   phaseState.textContent=label+(value!==null?' · '+value+'′':'');
   const writable=!official||official.open();
   if(official){
    const [h,a]=official.score();inputs.home.value=h??'';inputs.away.value=a??'';
    const hasOfficialScore=Number.isInteger(h)&&Number.isInteger(a);
    const homeGoals=count('home','goal'),awayGoals=count('away','goal');
    provisional.hidden=hasOfficialScore||homeGoals+awayGoals===0;
    provisional.textContent=provisional.hidden?'':'Gols anotats · '+homeGoals+' – '+awayGoals+(online?' (provisional)':' (notes privades)');
    counters.textContent=(hasOfficialScore?'':'Gols anotats: '+homeGoals+' – '+awayGoals+' · ')+'Faltes anotades: '+count('home','foul')+' – '+count('away','foul');
    for(const node of eventButtons.children)node.disabled=!writable;
    if(!writable)phaseState.textContent=online?'El registre compartit és només de lectura.':'FECAPA ja no mostra el partit en joc.';
   }
   for(const [kind,b] of Object.entries(phaseButtons)){b.disabled=!writable||!friendlyPhaseAvailable(phase,kind);b.setAttribute('aria-pressed',String(phase?.kind===kind));}
  }
  function pilotTile(icon,caption,label){
   const b=button('');b.setAttribute('aria-label',label);
   const glyph=make('span','zok-friendly-live-glyph',icon);glyph.setAttribute('aria-hidden','true');
   b.append(glyph,make('span','',caption));return b;
  }
  for(const [kind,label] of Object.entries(FRIENDLY_PHASES)){
   const b=pilotTile(...FRIENDLY_PHASE_TILES[kind],label);phaseButtons[kind]=b;phaseRow.append(b);
   b.onclick=()=>{
    if(busy||(official&&!official.open())||!friendlyPhaseAvailable(latestFriendlyPhase(log),kind))return;
    if(localNow()<record.date+'T'+record.time){status.textContent='Encara no ha arribat l’hora del partit.';return;}
    if(log.length>=400){status.textContent='L’historial ja té 400 incidències.';return;}
    const latest=latestFriendlyPhase(log),now=Date.now();
    const m=applyManualMinute();
    const value=kind==='start'||(kind==='first'&&!latest&&!minuteAnchor)?0:kind==='second'&&!minuteAnchor&&!latest.sharedId?latest.minute:m;
    if(!Number.isInteger(value)||value<0||value>(online?120:199)){status.textContent='Indica el minut per registrar aquesta fase.';return;}
    log.push({team:null,kind,minute:value,at:now,...(detailEnabled?{forPublication:true}:{})});
    if(minuteAnchor)setMinuteAnchor(value,kind,now);
    manualMinute=false;dirty=true;status.textContent='';paintLog();
   };
  }
  const player=make('input'),playerLabel=make('label','zok-friendly-field','Jugador/a (opcional)'),picker=make('select'),rosterHint=make('small','zok-friendly-note','Tria primer un equip.');
  player.type='text';player.maxLength=80;player.autocomplete='off';player.placeholder='Escriu el nom';player.hidden=true;
  picker.disabled=true;picker.append(make('option','','Sense jugador/a'));playerLabel.append(picker,player);
  rosterHint.id='zok-live-roster-guide';picker.setAttribute('aria-describedby',rosterHint.id);player.setAttribute('aria-describedby',rosterHint.id);
  const loadedRosters={};
   let rosterRequest=0;
   async function loadLiveRoster(side){
    if(!side)return;
    const request=++rosterRequest;
    const fallbackHint=online||detailEnabled?'Un nom escrit a mà queda només en aquest dispositiu.':'Si no hi trobes el jugador, pots escriure’n el nom.';
    const none=make('option','','Sense jugador/a');none.value='';
    const custom=make('option','','Escriu un altre nom…');custom.value='manual';
    player.hidden=true;player.value='';picker.disabled=false;picker.replaceChildren(none,custom);rosterHint.textContent='Carregant plantilla…';
    const isCurrent=()=>request===rosterRequest&&team===side&&token===openingId&&d.open;
    try{
     // Un ID d'una altra federació no és un ID HC per a les incidències.
     // Els noms manuals continuen seleccionables, sense publicar un vincle fals.
     const confirmed=!official&&lineups[side]?.length?lineups[side]:isOK3X3(requested)?(requested[side]?.roster||[]).map(p=>({...p,playerId:p.scope===requested[side]?.scope?p.playerId:''})):online?official.roster(side):[];
     if(!personalRoster&&!confirmed.length&&!loadedRosters[side]){
      const loadRole=typeof root.ZonaOKFriendlyRoster==='function'
       ?Promise.resolve().then(()=>root.ZonaOKFriendlyRoster(record[side],{exactLeague:online}))
       :Promise.resolve([]);
      loadedRosters[side]=loadRole;
      loadRole.catch(()=>{if(loadedRosters[side]===loadRole)delete loadedRosters[side];});
     }
     const names=confirmed.length?confirmed:personalRoster?await teamCatalogue(side):await loadedRosters[side];if(!isCurrent())return;
     const identified=(Array.isArray(names)?names:[]).map(x=>({name:text(x?.name,80),id:publicRosterId(String(x?.playerId||''))})).filter(x=>x.name);
     const list=[...new Set(identified.map(x=>x.name))].sort((a,b)=>a.localeCompare(b,'ca'));
     for(const name of list){const opt=make('option','',name);opt.value=name;
       const exactly=identified.filter(x=>x.name===name);
       if(exactly.length===1&&exactly[0].id)opt.dataset.rosterId=exactly[0].id;
       picker.insertBefore(opt,custom);
     }
     if(online&&!confirmed.length&&list.length)rosterHint.textContent='Plantilla de l’equip, no del partit. En aquesta anotació el nom només es desa en aquest dispositiu.';
     else if(!list.length)rosterHint.textContent='Plantilla no disponible. '+fallbackHint;
     else rosterHint.textContent=online?'Els noms escrits manualment només es desen en aquest dispositiu.':'';
    }catch{if(isCurrent())rosterHint.textContent='No s’ha pogut carregar la plantilla. '+fallbackHint;}
   }
   picker.addEventListener('change',()=>{player.value=picker.value==='manual'?'':picker.value;player.hidden=picker.value!=='manual';if(!player.hidden)player.focus();});
   detailFields.append(playerLabel,minuteLabel,rosterHint);
  const active=keeperChoices(start.activeKeepers)||{};
  const privateStats=official?null:statsEditor(start,side=>record[side]);
  if(privateStats){privateStats.box.open=false;privateStats.box.querySelector('summary').textContent='Totals manuals (opcional)';}
  const keepPanel=official?null:make('fieldset','zok-friendly-live-keepers');
  const currentKeeperControls={},keeperRefresh={};
  if(keepPanel){
   keepPanel.append(make('legend','','Porter a pista'),make('p','zok-friendly-note','L’assignació per gol es desa en aquest dispositiu. Els canvis de porter només afecten els gols següents.'));
   const grid=make('div','zok-friendly-live-keeper-grid');keepPanel.append(grid);
   for(const side of sides){
    const wrapper=make('label','zok-friendly-field',side==='home'?'Porter local':'Porter visitant');
    const control=make('select'),manual=make('input');control.setAttribute('aria-label',wrapper.textContent);
    manual.type='text';manual.maxLength=80;manual.placeholder='Nom del porter';manual.hidden=true;manual.setAttribute('aria-label',wrapper.textContent+' · nom manual');
    const first=new Option('Sense assignar','');
    control.append(first);wrapper.append(control,manual);grid.append(wrapper);
    const add=(p,value)=>{
     const option=new Option(p.name,value);option.dataset.keeper=JSON.stringify(p);control.add(option);return option;
    };
    if(active[side]){add(active[side],'previous');control.value='previous';}
    control.add(new Option('Escriu un nom…','manual'));
    let keeperEpoch=0;
    const roster=async()=>{
     const epoch=++keeperEpoch;
     try{
      const called=lineups[side]||[];
      const list=called.length?called:await teamCatalogue(side);
      if(token!==openingId||!d.open||epoch!==keeperEpoch)return;
      const previous=control.value;
      control.querySelectorAll('option[value^="roster-"]').forEach(o=>o.remove());
      for(const [i,p] of list.filter(x=>called.length?x.goalkeeper:personalRoster||x.goalkeeper).entries()){
       const v=friendlyKeeper(p);
       if(v){const o=add(v,'roster-'+i);if(p.dorsal!=null&&String(p.dorsal).trim())o.textContent=p.dorsal+' · '+v.name;}
      }
      if(previous==='manual')control.value=previous;
      else if(active[side]){
       const identity=JSON.stringify(active[side]),choose=[...control.options].find(o=>o.dataset.keeper===identity);
       control.value=choose?.value||add(active[side],'saved').value;
      }else control.value='';
     }catch{}
    };
    keeperRefresh[side]=roster;
    currentKeeperControls[side]={control,manual};
    const update=()=>{
     const value=control.value==='manual'?friendlyKeeper({name:manual.value}):JSON.parse(control.selectedOptions[0]?.dataset.keeper||'null');
     if(value)active[side]=value;else delete active[side];
     manual.hidden=control.value!=='manual';dirty=true;
    };
    control.onchange=()=>{update();if(!manual.hidden)manual.focus();};manual.oninput=update;
    void roster();
   }
  }
  const lineupPanel=official?null:make('details','zok-friendly-lineups');
  if(lineupPanel){
   lineupPanel.append(make('summary','','Plantilles del partit'),make('p','zok-friendly-note','Tria els convocats de cada equip. Només s’anoten els que afegeixis. Es desa en aquest dispositiu.'));
   for(const side of sides){
    const group=make('details','zok-friendly-lineup-side'),heading=make('summary'),list=make('ul','zok-friendly-lineup-list');
    group.append(heading,list);lineupPanel.append(group);
    const search=make('input'),pick=make('select'),searchLabel=make('label','zok-friendly-field','Cerca a la plantilla');
    search.type='search';search.autocomplete='off';searchLabel.append(search);
    pick.setAttribute('aria-label','Jugadors disponibles · '+record[side].name);
    const choose=button('Afegeix el jugador triat'),manualLabel=make('label','zok-friendly-field','Nom fora del catàleg'),manual=make('input'),addManual=button('Afegeix un nom');
    manual.type='text';manual.maxLength=80;manual.autocomplete='off';manualLabel.append(manual);
    const inputs=make('div','zok-friendly-lineup-controls');inputs.append(searchLabel,pick,choose,manualLabel,addManual);group.append(inputs);
    const feedback=make('p','zok-friendly-note');feedback.setAttribute('role','status');group.append(feedback);
    let pool=[];
    function onUpdate(){
     dirty=true;draw();
     if(team===side)void loadLiveRoster(side);
     void keeperRefresh[side]?.();
    }
    function addPlayer(player){
     const x=friendlyKeeper(player),current=lineups[side]||[];
     if(!x)return;
     if(current.length>=40){feedback.textContent='Màxim de 40 convocats per equip.';return;}
     if(current.some(y=>x.playerId&&y.playerId?x.playerId===y.playerId:norm(x.name)===norm(y.name))||
        x.playerId&&(lineups[side==='home'?'away':'home']||[]).some(y=>y.playerId===x.playerId)){
      feedback.textContent='Aquest jugador ja consta entre els convocats.';return;
     }
     current.push({...x,...(player.goalkeeper?{goalkeeper:true}:{})});lineups[side]=current;
     manual.value='';feedback.textContent='';onUpdate();
    }
    function refreshPicker(){
     const q=norm(search.value),available=pool.filter(x=>!q||norm(x.name).includes(q)).slice(0,100);
     pick.replaceChildren(new Option(available.length?'Tria un nom…':'Cap coincidència al catàleg',''),...available.map(x=>new Option(x.name,String(pool.indexOf(x)))));
     choose.disabled=true;
    }
    function draw(){
     const people=lineups[side]||[];heading.textContent=record[side].name+' · '+(side==='home'?'Local':'Visitant')+' ('+people.length+')';
     list.replaceChildren();
     for(const [i,person] of people.entries()){
      const li=make('li'),num=make('input'),role=make('input');
      num.type='text';num.maxLength=2;num.inputMode='numeric';num.placeholder='—';num.value=person.dorsal||'';num.setAttribute('aria-label','Dorsal · '+person.name);
      num.oninput=()=>{num.value=num.value.replace(/[^0-9]/g,'').slice(0,2);if(num.value)person.dorsal=num.value;else delete person.dorsal;dirty=true;};
      role.type='checkbox';role.checked=!!person.goalkeeper;
      role.onchange=()=>{person.goalkeeper=role.checked;dirty=true;void keeperRefresh[side]?.();};
      const dLabel=make('label','','Dorsal'),rLabel=make('label','','Porter');dLabel.append(num);rLabel.prepend(role);
      role.setAttribute('aria-label','Porter · '+person.name);
      const remove=button('Treu');remove.setAttribute('aria-label','Treu '+person.name+' dels convocats');
      remove.onclick=()=>{people.splice(i,1);onUpdate();};
      li.append(make('span','',person.name),dLabel,rLabel,remove);list.append(li);
     }
     if(!people.length)list.append(make('li','zok-friendly-note','Cap convocat anotat.'));
    }
    search.oninput=refreshPicker;
    pick.onchange=()=>{choose.disabled=pick.value==='';};
    choose.onclick=()=>{if(pick.value!=='')addPlayer(pool[+pick.value]);};
    addManual.onclick=()=>addPlayer({name:manual.value.trim()});
    manual.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addManual.click();}};
    draw();refreshPicker();
    let loading=false,loaded=false;
    group.ontoggle=()=>{
     if(!group.open||loading||loaded)return;
     loading=true;feedback.textContent='Carregant la plantilla…';
     void teamCatalogue(side).then(rows=>{
      if(token!==openingId||!d.open)return;
      pool=(Array.isArray(rows)?rows:[]).filter(p=>friendlyKeeper(p));loaded=true;
      refreshPicker();feedback.textContent=pool.length?'':'No hi ha una plantilla verificable al catàleg. Pots escriure’n el nom.';
     }).catch(()=>{feedback.textContent='No s’ha pogut llegir el catàleg. Pots escriure’n el nom.';}).finally(()=>{loading=false;});
    };
   }
  }
  const eventArea=make('fieldset','zok-friendly-live-mode'),eventButtons=make('div','zok-friendly-live-events'),ledger=make('details','zok-friendly-live-history'),summary=make('summary'),entries=make('ol');
  ledger.open=true;ledger.append(summary,entries);
  const counters=make('p','zok-friendly-live-counters');counters.setAttribute('aria-live','polite');
  function paintLog(){
   updateClock();refreshTie();summary.textContent='Incidències · '+log.length;
   if(!official)counters.textContent='Faltes: '+count('home','foul')+' – '+count('away','foul');
   if(!log.length){entries.replaceChildren(make('li','zok-friendly-note','Encara no hi ha incidències.'));return;}
   entries.replaceChildren(...log.map((event,index)=>{
    const phase=friendlyPhase(event.kind),title=phase?FRIENDLY_PHASES[event.kind]:FRIENDLY_EVENTS[event.kind]+' · '+record[event.team].name;
    const item=make('li'),label=make('span','',((event.displayMinute===null||event.minute===null)?'':event.minute+'′ · ')+title+(event.player?' · '+event.player:''));
    const remove=button('Treu');remove.setAttribute('aria-label','Treu '+label.textContent);
    remove.onclick=()=>{if(busy||(online&&!official.open()))return;
     if(!official&&event.kind==='goal'){const input=inputs[event.team],score=validScoreValue(input.value);if(Number.isInteger(score)&&score>0)input.value=String(score-1);}
     const corrected=phase&&minuteAnchor?minuteNow():null;
     log.splice(index,1);if(phase){manualMinute=false;if(corrected!==null)setMinuteAnchor(corrected,latestFriendlyPhase(log)?.kind);}
     dirty=true;status.textContent='';paintLog();
    };
    item.append(label);
    if(!official&&event.kind==='goal'){
     const side=event.team==='home'?'away':'home';
     const labelKeeper=make('label','zok-friendly-field','Porter que ha encaixat el gol');
     const picker=make('select'),manual=make('input');picker.setAttribute('aria-label','Porter que ha encaixat el gol');
     manual.type='text';manual.maxLength=80;manual.placeholder='Nom del porter';manual.hidden=true;manual.setAttribute('aria-label','Nom del porter que ha encaixat el gol');
     picker.append(new Option('Sense assignar',''));
     const options=new Map();
     const include=k=>{if(k&&!options.has(JSON.stringify(k)))options.set(JSON.stringify(k),k);};
     include(event.keeper);include(active[side]);
     for(const o of currentKeeperControls[side]?.control.options||[])if(o.dataset.keeper)include(JSON.parse(o.dataset.keeper));
     for(const [key,k] of options)picker.append(new Option(k.name,key));
     const customKeeper=new Option('Escriu un nom…','manual');picker.append(customKeeper);
     picker.onfocus=()=>{
      for(const o of currentKeeperControls[side]?.control.options||[])if(o.dataset.keeper&&!options.has(o.dataset.keeper)){
       const k=JSON.parse(o.dataset.keeper);options.set(o.dataset.keeper,k);picker.add(new Option(k.name,o.dataset.keeper),customKeeper);
      }
     };
     picker.value=event.keeper?JSON.stringify(event.keeper):'';
     const update=()=>{
      const k=picker.value==='manual'?friendlyKeeper({name:manual.value}):JSON.parse(picker.value||'null');
      if(k)event.keeper=k;else delete event.keeper;
      manual.hidden=picker.value!=='manual';dirty=true;
     };
     picker.onchange=()=>{update();if(!manual.hidden)manual.focus();};manual.oninput=update;
     labelKeeper.append(picker,manual);item.append(labelKeeper);
    }
    if(!online||official.canRemove(event))item.append(remove);return item;
   }).reverse());
  }
  eventArea.append(make('legend','','2 · Què ha passat?'),eventButtons);
  for(const [kind,label] of Object.entries(FRIENDLY_EVENTS)){
   if(online&&['timeout','yellow'].includes(kind))continue;
   const control=pilotTile(...FRIENDLY_EVENT_TILES[kind],label);if(kind==='goal')control.classList.add('zok-friendly-live-goal');
   control.onclick=()=>{
    if(busy||(official&&!official.open()))return;
    if(!team){status.textContent='Tria primer Local o Visitant.';teamButtons.home.focus();return;}
    if(latestFriendlyPhase(log)?.kind==='final'){status.textContent='El partit està marcat com a final. Treu aquesta incidència per continuar anotant.';return;}
    try{
     if(log.length>=400)throw Error('L’historial ja té 400 incidències.');
     const m=applyManualMinute(),name=player.value.trim();
     if(online&&m!==null&&(!Number.isInteger(m)||m<0||m>120))throw Error('Indica un minut entre 0 i 120.');
     const playerId=detailEnabled&&picker.value!=='manual'?publicRosterId(picker.selectedOptions[0]?.dataset.rosterId):'';
     const [event]=cleanFriendlyLog([{team,kind,minute:m,player:name,...(playerId?{playerId}:{}),...(detailEnabled?{forPublication:true}:{})}]);
     if(!official&&kind==='goal'){
      const input=inputs[team],other=inputs[team==='home'?'away':'home'];
      const value=validScoreValue(input.value),opponent=validScoreValue(other.value);
      if(Number.isNaN(value)||Number.isNaN(opponent)||value>=99)throw Error('Revisa el marcador abans d’afegir el gol.');
      input.value=String((value??0)+1);if(opponent===null)other.value='0';
     }
     if(!official&&kind==='goal'){const keeper=active[team==='home'?'away':'home'];if(keeper)event.keeper={...keeper};}
     log.push(event);player.value='';player.hidden=true;if(!picker.disabled)picker.value='';manualMinute=false;dirty=true;status.textContent='';paintLog();
    }catch(error){status.textContent=error.message;}
   };
   eventButtons.append(control);
  }
  paintLog();
  const footer=make('div','zok-friendly-live-actions zok-friendly-live-actions-single'),save=make('button','zok-friendly-primary',saveDraft?'Desa al torneig':online?'Publica les anotacions':official?'Desa les anotacions':publishTournament?(detailEnabled?'Publica el partit':'Publica el marcador'):detailEnabled?'Publica el partit':'Desa el partit');save.type='submit';
  if(online&&official.privateCount()){
   const share=button('Comparteix notes privades');share.onclick=async()=>{
    if(busy||!official.open())return;
    if(dirty){status.textContent='Desa primer els canvis del registre compartit.';return;}
    busy=true;save.disabled=true;share.disabled=true;
    try{const count=await official.publishPrivate();if(count!==null&&token===openingId&&d.open){await openFriendlyLive(requested,official);if(d.open)d.querySelector('.zok-friendly-status').textContent=count?count+' anotacions compartides.':'No hi ha anotacions noves per compartir.';}}
    catch{status.textContent='No s’han pogut confirmar totes les notes. Pots reintentar-ho sense duplicar-les.';}
    finally{busy=false;save.disabled=false;share.disabled=false;}
   };
   footer.classList.remove('zok-friendly-live-actions-single');footer.append(share);
  }
  footer.append(save);
  let snapshot='';
  function pendingRow(){
   if(pending?.conflict&&!dirty)throw Error('El marcador públic ha canviat. La còpia anterior es conserva; revisa els gols abans de tornar a desar.');
   const h=validScoreValue(inputs.home.value),a=validScoreValue(inputs.away.value);
   if(Number.isNaN(h)||Number.isNaN(a)||(h===null)!==(a===null))throw Error('Indica els gols dels dos equips o deixa els dos camps buits.');
   if((h!==null||log.length)&&record.date+'T'+record.time>localNow())throw Error('Pots anotar el partit a partir de l’hora d’inici.');
   return cleanRow({...record,homeScore:h,awayScore:a,matchLog:log,activeKeepers:active,lineups,playerStats:privateStats?.collect(),tournamentWinner:tiebreak?.select.value});
  }
  if(publishTournament){
   const keep=button('Desa en aquest dispositiu','zok-friendly-primary');
   footer.classList.remove('zok-friendly-live-actions-single');
   keep.onclick=async()=>{
    if(busy)return;
    keep.disabled=true;busy=true;
    try{
     const row=pendingRow(),current=read();if(current.error)throw Error(current.error);
     const newest=friendlyEditRecord(record,current);
     if(liveFingerprint(newest)!==fingerprint)throw Error('El partit ha canviat. Torna a obrir l’editor abans de desar.');
     await write([...current.rows.filter(x=>x.id!==row.id),row],current.raw);
     paint();if(homeStatus)homeStatus.textContent='Anotacions desades només en aquest dispositiu.';
     if(token===openingId&&d.open)d.close();
    }catch(error){status.textContent=error.message||'No s’han pogut desar les anotacions.';}
    finally{busy=false;keep.disabled=false;}
   };
   footer.prepend(keep);
  }
  if(shared){
   const keep=button('Desa en aquest dispositiu','zok-friendly-primary');
   footer.classList.remove('zok-friendly-live-actions-single');
   keep.onclick=()=>{
    if(busy)return;
    try{snapshot=rememberPendingFriendly(record,pendingRow());paint();status.textContent='Còpia desada en aquest dispositiu. El marcador públic no ha canviat.';}
    catch(error){status.textContent=error.message||'No s’ha pogut desar la còpia en aquest dispositiu.';}
   };
   footer.append(keep);
  }
  if(official)form.append(make('strong','zok-friendly-official-source','Marcador oficial · FECAPA'));
  if(online)form.append(make('p','zok-friendly-note','Anotacions dels usuaris · No són dades oficials de FECAPA.'));
  form.append(board);
  let tiebreak=null;
  if(!official&&record.tournament&&!/^Grup /i.test(record.tournament.phase||'')){
    tiebreak=simple('Guanyador si empat',['home','away'],start.tournamentWinner,false);
    tiebreak.select.options[0].textContent='Pendent de desempat';
    tiebreak.select.options[1].textContent=record.home.name;
    tiebreak.select.options[2].textContent=record.away.name;
    refreshTie=()=>{tiebreak.wrapper.hidden=inputs.home.value===''||inputs.home.value!==inputs.away.value;};
    for(const input of Object.values(inputs))input.addEventListener('input',refreshTie);
    tiebreak.select.addEventListener('change',()=>{dirty=true;});
    refreshTie();form.append(tiebreak.wrapper);
  }
  if(provisional)form.append(provisional);
  if(lineupPanel)form.append(lineupPanel);
  if(keepPanel)form.append(keepPanel);
  form.append(phaseControls,mode,detailFields,eventArea,counters,ledger,...(privateStats?[privateStats.box]:[]),
    make('p','zok-friendly-note',online?'Les anotacions són públiques a ZonaOK. No canvien el marcador, l’acta ni les estadístiques oficials.':official?'Les anotacions es desen en aquest dispositiu. No canvien el marcador, l’acta ni les estadístiques oficials.':detailEnabled?'El marcador, les noves incidències i els jugadors triats de la plantilla es publiquen. Els noms escrits a mà no es publiquen. Les còpies antigues continuen privades.':publishTournament?'El marcador final es publica per a tothom. Les incidències, noms i desempats s’anoten només en aquest dispositiu.':shared?'El marcador es publica. Les incidències i els noms que anotis queden a la còpia privada.':'El marcador i les incidències es desen a la còpia privada.'),status,footer);
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;
   busy=true;save.disabled=true;
   try{
    if(official){
     cleanFriendlyLog(log);
     if(online)await official.save(log,baseline);else await official.save(cleanFriendlyLog(log),initial.revision);
     if(token===openingId&&d.open)d.close();
     return;
    }
    const row=pendingRow();
    if(saveDraft){await saveDraft(row);if(token===openingId&&d.open)d.close();return;}
    const state=read();if(state.error)throw Error(state.error);
    const latest=friendlyEditRecord(record,state);
    if(liveFingerprint(latest)!==fingerprint)throw Error('El partit ha canviat. Torna a obrir l’editor abans de desar.');
    snapshot='';
    if(shared){try{snapshot=rememberPendingFriendly(record,row);if(!record.tournament)paint();}catch{/* Continue online; success must be confirmed by the server. */}}
    if(detailEnabled){
     const isTournament=publishTournament;
     const existing=record.detail;
     const publishedLog=log.filter(e=>e.forPublication);
     const projected={...(existing?.stats||{})};
     for(const [key,items] of Object.entries(privateStats?.collectPublic()||{})){
      const values=new Map((projected[key]||[]).map(x=>[x.playerId,x]));
      for(const current of items)values.set(current.playerId,current);
      projected[key]=[...values.values()];
     }
     for(const side of ['home','away']){
      const totals=new Map();
      for(const event of publishedLog)if(event.kind==='goal'&&event.team===side&&event.playerId)
       totals.set(event.playerId,(totals.get(event.playerId)||0)+1);
      const scored=side==='home'?row.homeScore:row.awayScore;
      if(scored!==null&&[...totals.values()].reduce((a,b)=>a+b,0)<=scored&&totals.size<=20)
       projected[side+'Scorers']=[...totals].map(([playerId,goals])=>({playerId,goals}));
     }
     const updated=cleanSharedMatchDetail({revision:(existing?.revision||0)+1,
       events:publishedLog,stats:projected,winner:isTournament?row.tournamentWinner:undefined});
     const isIdentical=existing&&JSON.stringify({...existing,revision:0})===JSON.stringify({...updated,revision:0});
     if(!sameFriendlyScore(row,record)||(!isIdentical&&((updated?.events?.length||0)>0||!!existing||!!updated?.winner))){
      if(isTournament)tournamentPublicScoreRow(record,row,record);
      status.textContent='Connectant amb el servei de publicació…';
      const publisher=await friendlyPublisher(record);
      if(token!==openingId||!d.open)return;
      const confirmed=await publishFriendlyBounded({...row,detail:updated},publisher);
      friendlyRevision++;
      uploadedFriendlies=[...uploadedFriendlies.filter(r=>r.id!==confirmed.id),{...confirmed,visibility:'public'}];
      publicRows=withoutDuplicates(uploadedFriendlies,legacyFriendlies,fixtureKey);
     }
     const current=read();
     if(current.error)throw Error(current.error);
     // Keep only genuinely private content locally. Never republish legacy entries.
     const mirror=log.some(e=>e.forPublication&&e.keeper);
     const deviceEvents=log.filter(e=>!e.forPublication||mirror);
     const personal=cleanRow({...row,detail:undefined,matchLog:deviceEvents,tournamentWinner:undefined});
     await write([...current.rows.filter(x=>x.id!==row.id),...((personal.playerStats||personal.matchLog||personal.activeKeepers||personal.lineups)?[personal]:[])],current.raw);
     if(shared)clearPendingFriendly(record.id,snapshot);
     paint();if(homeStatus)homeStatus.textContent='Partit públic actualitzat a ZonaOK.';
     if(token===openingId&&d.open)d.close();
     return;
    }
    if(publishTournament){
     status.textContent='Comprovant el marcador públic…';
     const publisher=await friendlyPublisher(record.tournament.shared?record:null);
     if(token!==openingId||!d.open)return;
     const controller=new AbortController(),timer=root.setTimeout(()=>controller.abort(),12000);
     const connection=(url,options)=>root.fetch(url,{...options,signal:controller.signal});
     try{
      const latestResponse=await connection(publisher.url,{credentials:'omit',cache:'no-store'});
      const packet=latestResponse.ok?await latestResponse.json():null;
      if(packet?.schema!==SCHEMA||!Array.isArray(packet.rows))throw Error('El registre públic no respon. No s’ha publicat ni esborrat res; pots reintentar-ho.');
      const workerRows=decode(JSON.stringify(packet)).map(r=>({...r,visibility:'public'}));
      const removed=new Set(Array.isArray(packet.removed)?packet.removed:[]);
      const data=withoutDuplicates(workerRows,legacyFriendlies,fixtureKey);
      const canonical=tournamentProjection([...tournamentPrograms.values()],data,[],hortaResults,removed).find(r=>r.id===row.id);
      const payload=tournamentPublicScoreRow(record,row,canonical);
      if(canonical.tournament.publicScore&&!sameFriendlyScore(canonical,record)&&!sameFriendlyScore(canonical,row))throw Error('El marcador públic ha canviat. Torna a obrir el partit abans de publicar.');
      if(!canonical.tournament.publicScore||!sameFriendlyScore(canonical,payload)){
       status.textContent='Publicant el marcador…';
       await savePublicFriendly(connection,publisher.key,payload,publisher.url);
       if(!await confirmTournamentPublicScore(connection,payload,publisher.url))throw Error('Enviat, però encara no s’ha pogut confirmar que sigui visible. Pots reintentar-ho.');
      }
      friendlyRevision++;
      editorState.friendly.add(row.id);
      uploadedFriendlies=[...workerRows.filter(x=>x.id!==row.id),{...payload,visibility:'public'}];
      publicRows=withoutDuplicates(uploadedFriendlies,legacyFriendlies,fixtureKey);
      try{
       const current=read();
       if(current.error)throw Error(current.error);
       await write([...current.rows.filter(x=>x.id!==row.id),...((row.playerStats||row.matchLog||row.tournamentWinner||row.activeKeepers||row.lineups)?[row]:[])],current.raw);
      }catch{paint();throw Error('Marcador públic confirmat. No s’ha pogut desar la còpia privada de les anotacions.');}
      paint();if(homeStatus)homeStatus.textContent='Marcador de torneig publicat a ZonaOK.';
      if(token===openingId&&d.open)d.close();
      return;
     }finally{root.clearTimeout(timer);}
    }
    const updatePublic=shared&&!sameFriendlyScore(row,record);
    let publisher;
    if(updatePublic){
     status.textContent='Connectant amb el servei de publicació…';
     publisher=await friendlyPublisher(record);if(token!==openingId||!d.open)return;
    }
    if(updatePublic){
     status.textContent='Publicant el marcador…';
     const confirmed=await publishFriendlyBounded(row,publisher);
     friendlyRevision++;
     uploadedFriendlies=[...uploadedFriendlies.filter(x=>x.id!==confirmed.id),{...confirmed,visibility:'public'}];
     publicRows=withoutDuplicates(uploadedFriendlies,legacyFriendlies,fixtureKey);
     const current=read();
     record=friendlyEditRecord({...confirmed,visibility:'public'},current);fingerprint=liveFingerprint(record);
     try{
      if(current.error)throw Error(current.error);
      await write([...current.rows.filter(x=>x.id!==row.id),...((row.playerStats||row.matchLog||row.tournamentWinner||row.activeKeepers||row.lineups)?[row]:[])],current.raw);
     }catch{
      paint();throw Error('Marcador publicat, però les incidències no s’han desat a la còpia privada. Torna a prémer Desa per reintentar-ho.');
     }
    }else{
     await write([...state.rows.filter(x=>x.id!==row.id),...((!shared||row.playerStats||row.matchLog||row.activeKeepers||row.lineups)?[row]:[])],state.raw);
    }
    if(shared)clearPendingFriendly(record.id,snapshot);
    paint();if(homeStatus)homeStatus.textContent=record.tournament?(shared?'Torneig actualitzat.':'Partit de torneig desat en aquest dispositiu.'):shared?'Amistós actualitzat.':'Amistós privat desat.';
    if(token===openingId&&d.open)d.close();
   }catch(error){status.textContent=(error.message||'No s’ha pogut desar el partit.')+(snapshot?' La còpia queda desada en aquest dispositiu.':'');}
   finally{busy=false;save.disabled=false;}
  };
  const heading=titleBar(dialogTitle);
  if(!official&&!saveDraft){
   const options=button('Configura el partit');
   options.onclick=()=>{if(!dirty||root.confirm('Obrir les opcions sense desar el marcador o les incidències?'))void openEditor(record);};
   heading.insertBefore(options,heading.lastElementChild);
  }
  d.replaceChildren(heading,make('p','zok-friendly-note',record.category+' · '+longDate.format(new Date(record.date+'T12:00:00Z'))+' · '+labelTime(record)),form);
  const timer=setInterval(()=>{if(token!==openingId||!d.open){clearInterval(timer);return;}updateClock();},1000);
 }catch(error){status.textContent=error.message||'No s’ha pogut obrir aquest amistós.';}
}
root.ZonaOKOfficialIncidentEditor=(record,adapter)=>openFriendlyLive(record,adapter);
async function openEditor(record=null,draft=false,duplicate=false,prepareOnly=false){
 const title=record&&!draft&&!duplicate?'Configura el partit':'Crea el partit';
 if(duplicate)record={...record,homeScore:null,awayScore:null,playerStats:null,matchLog:null,activeKeepers:null,lineups:null};
 const token=++openingId,d=ensureDialog(record?.tournament?'tournament':'friendly'), status=make('p','zok-friendly-status','Carregant equips, categories i pistes…');status.setAttribute('role','status');
 d.replaceChildren(titleBar(title),status);showEventDialog(d);d.scrollTop=0;syncEntryViewport();
 try{
   if(root.indexedDB){
    if(prepareOnly)await boundedFriendlyWork(refreshPrivateRecords(),1700,'No s’ha pogut llegir el detall privat.').catch(()=>undefined);
    else await refreshPrivateRecords();
   }
   const c=await choices();if(token!==openingId||!d.open)return;
   if(!c.teams.length||!c.categories.length)throw Error('Ara no hi ha equips o categories disponibles al catàleg.');
   const localTournament=!!record?.tournament;
   const shared=!duplicate&&record?.visibility==='public'&&!record?.tournament;
   if(shared&&!prepareOnly&&!canManage(record))throw Error('Només el creador o l’administrador pot editar un amistós públic.');
   if(record&&!duplicate){
    const local=read().rows.find(row=>sameFriendlyFixture(row,record));
    if(local)record={...record,...(sameFriendlyScore(local,record)&&local.playerStats?{playerStats:local.playerStats}:{}),...(local.matchLog?{matchLog:local.matchLog}:{})};
   }
   const hb=record?.home,ab=record?.away,hId=hb?teamKey(hb):'',aId=ab?teamKey(ab):'',cId=norm(record?.category),vId=norm(record?.venue);
   if(draft&&(!c.teams.some(x=>x.id===hId)||!c.teams.some(x=>x.id===aId)||!c.categories.some(x=>x.id===cId)||vId&&!c.venues.some(x=>x.id===vId)))throw Error('Alguna selecció de l’enllaç ja no es troba al catàleg. Tanca’l i torna a triar-la.');
   const form=make('form','zok-friendly-form'),fav=favorites();
   const cat=entryPicker('Categoria',record?.tournament?known(c.families,cId,record.category):c.families,record?.tournament?cId:norm(categoryFamily(record?.category)),'Tria la categoria…','Cerca una categoria…');
   const rank=x=>(norm(x.family)===cat.value?2:0)+(fav.includes(norm(x.team?.name))?1:0);
   const usableTeams=new Map();
   for(const x of c.teams){
     const key=x.team.scope+'|'+norm(x.team.name)+'|'+norm(x.family||x.team.category);
     if(!usableTeams.has(key)||x.id===hId||x.id===aId)usableTeams.set(key,x);
   }
   const isPlaceholder=side=>record?.tournament?.pending&&/^(local per confirmar|visitant per confirmar|[0-9]+[a-zè]* del grup|guanyador |perdedor )/i.test(side?.name||'');
   const pickerTeams=known(known([...usableTeams.values()],isPlaceholder(hb)?'':hId,hb?.name,{team:hb}),isPlaceholder(ab)?'':aId,ab?.name,{team:ab});
   const home=entryPicker('Equip local',pickerTeams,hId,'Tria l’equip local…','Cerca per club o equip…',false,rank),away=entryPicker('Equip visitant',pickerTeams,aId,'Tria l’equip visitant…','Cerca per club o equip…',false,rank);
   const venue=entryPicker('Pista (opcional)',venueChoices(c.venues,vId,record?.venue),vId,'Sense pista assignada','Cerca per club o pista…',true);
   const {line:clockLine,date,time,duration}=dateTimeFields(record,record?.tournament?'tournament':'friendly'),color=colorField(record,'friendly');
   const save=make('button','zok-friendly-primary','Desa');save.type='submit';
   const actions=make('div','zok-friendly-line');actions.append(save);
   const visibility=visibilityField(record?.visibility==='public'&&!record?.tournament,()=>{status.textContent='';});
   let draftId=duplicate?null:record?.id;
   if(record&&!draft&&!duplicate&&!record.tournament&&!prepareOnly){
     actions.append(duplicateAction(()=>openEditor(record,false,true),save));
     const del=button('Elimina');del.onclick=async()=>{
       if(save.disabled||!root.confirm(shared?'Vols eliminar aquest amistós de l’agenda de tothom?':'Vols eliminar aquest amistós privat?'))return;
       del.disabled=save.disabled=true;
       try{
         if(shared)await removeSharedTrainingOrMatch('friendly',record.id);
         const state=read();if(!state.error)await write(state.rows.filter(r=>r.id!==record.id),state.raw);else if(!shared)throw Error(state.error);
         if(homeStatus)homeStatus.textContent='Amistós eliminat.';if(token===openingId&&d.open)d.close();
       }catch(error){status.textContent=error.message||'No s’ha pogut eliminar.';}
       finally{del.disabled=save.disabled=false;}
     };actions.append(del);
   }
   status.textContent=prepareOnly?'Els canvis del partit públic només s’aplicaran quan es confirmi el permís en desar.':'';
   if(prepareOnly)void refreshEditorState();
   const fields=make('div','zok-editor-fields'),dock=make('div','zok-editor-dock');
   fields.append(cat.box,home.box,away.box,venue.box,clockLine,color.wrap);
   if(!record?.tournament)fields.append(visibility.box);
   else fields.append(make('p','zok-friendly-note','Les opcions d’horari i color són locals.'));
   dock.append(status,actions);form.append(fields,dock);
   form.onsubmit=async(event)=>{
     event.preventDefault();
     if(save.disabled)return;
     save.disabled=true;
     try{
       const state=read();if(state.error)throw Error(state.error);
       const latest=record&&!duplicate?(state.rows.find(r=>r.id===record.id)||record):null;
       const prior=latest?{...record,...latest,homeScore:record.visibility==='public'?record.homeScore:latest.homeScore,awayScore:record.visibility==='public'?record.awayScore:latest.awayScore}:null;
       const sameSides=prior&&home.value===teamKey(prior.home)&&away.value===teamKey(prior.away);
       if(prior&&!sameSides&&(prior.homeScore!==null||prior.awayScore!==null||prior.playerStats||prior.matchLog?.length||prior.activeKeepers||prior.lineups||prior.detail))throw Error('El partit ja té marcador o anotacions. No es poden canviar els equips en aquesta fitxa.');
       const row=cleanRow({id:draftId||(draftId=root.crypto.randomUUID()),category:eventCategory(cat,record,duplicate),home:home.by.get(home.value)?.team,away:away.by.get(away.value)?.team,venue:venue.by.get(venue.value)?.venue||'',date:date.value,time:time.value,cardColor:color.value,durationMinutes:duration.value?Number(duration.value):null,homeScore:sameSides?prior.homeScore:null,awayScore:sameSides?prior.awayScore:null,playerStats:sameSides?prior.playerStats:null,tournamentWinner:sameSides?prior.tournamentWinner:null,matchLog:sameSides?prior.matchLog:null,activeKeepers:sameSides?prior.activeKeepers:null,lineups:sameSides?prior.lineups:null});
       const sameMeeting=r=>r.id!==row.id&&r.date===row.date&&r.time===row.time&&teamKey(r.home)===teamKey(row.home)&&teamKey(r.away)===teamKey(row.away);
        if(duplicate&&sameMeeting(record))throw Error('Canvia la data, l’hora o algun equip perquè no coincideixi amb l’original.');
        if(state.rows.some(sameMeeting)||duplicate&&publicRows.some(sameMeeting))throw Error('Aquest amistós ja està desat.');
       if(shared&&!visibility.isPublic)throw Error('Aquest amistós és públic. No s’ha convertit en privat.');
       if(visibility.isPublic){
         const previouslyPublic=shared&&publicFriendlyDetail?record.detail:null;
         const detail=previouslyPublic;
         let route;
         if(shared){
           if(!sameFriendlyFixture(record,row)&&previouslyPublic)throw Error('El partit ja té incidències públiques. L’horari i els equips no es poden reassignar en aquesta pantalla.');
         }
         if(publicRows.some(r=>r.id!==row.id&&fixtureKey(r)===fixtureKey(row)))throw Error('Aquest amistós ja és públic.');
         status.textContent='Comprovant permís per desar…';
         route=await friendlyPublisher(shared?record:null);
         if(token!==openingId||!d.open)return;
         status.textContent='Publicant l’amistós a l’agenda compartida…';
         const saved=await publishFriendlyBounded(detail?{...row,detail}:row,route);
         friendlyRevision++;editorState.friendly.add(saved.id);
         uploadedFriendlies=[...uploadedFriendlies.filter(r=>r.id!==saved.id),{...saved,visibility:'public'}];
         publicRows=withoutDuplicates(uploadedFriendlies,legacyFriendlies,fixtureKey);
         let privateStatsLost=false;
         try{const current=read();if(current.error)throw Error(current.error);await write([...current.rows.filter(r=>r.id!==row.id),...((row.playerStats||row.matchLog||row.tournamentWinner||row.activeKeepers||row.lineups)?[row]:[])],current.raw);}catch{privateStatsLost=!!(row.playerStats||row.matchLog||row.tournamentWinner);}
         paint();
         if(homeStatus)homeStatus.textContent=privateStatsLost?'Amistós publicat. No s’ha pogut desar el detall privat de gols.':
           (row.playerStats||row.matchLog||row.tournamentWinner||row.activeKeepers||row.lineups)?'Amistós publicat. Les anotacions es desen a la còpia privada.':'Amistós publicat a l’agenda compartida.';
       }else{
         await write([...state.rows.filter(r=>r.id!==row.id),row],state.raw);
         if(homeStatus)homeStatus.textContent=localTournament?'Partit de torneig desat en aquest dispositiu.':'Amistós privat desat en aquest dispositiu.';
       }
       if(token===openingId&&d.open){
         if(draft&&root.location.hash.startsWith('#amistos='))root.history.replaceState(null,'',root.location.pathname+root.location.search);
         d.close();
       }
     }catch(error){status.textContent=error.message||'No s’ha pogut desar l’amistós.';}
     finally{save.disabled=false;}
   };
   d.replaceChildren(titleBar(title),form);
 }catch(error){if(token===openingId)status.textContent=error.message||'No s’ha pogut obrir el catàleg.';}
}
function campusSessionEditor(initial,first,disabled=false){
 const box=make('section','zok-campus-sessions'),heading=make('strong','','Sessions del campus'),list=make('div'),add=button('+ Afegeix un dia','zok-training-choice');
 box.style.cssText='display:grid;gap:7px;min-width:0';heading.style.cssText='font-size:16px;color:#fbc252';list.style.cssText='display:grid;gap:7px;min-width:0';
 const sessions=[];
 const append=(row)=>{
  const item=make('div','zok-campus-session'),sessionId=row?.id||root.crypto.randomUUID(),controls=dateTimeFields(row,'training'),remove=button('×');
  item.style.cssText='display:grid;grid-template-columns:minmax(0,1fr) 36px;gap:7px;align-items:end;border:1px solid #668da9;border-radius:8px;padding:7px;min-width:0';
  controls.line.style.setProperty('grid-template-columns','minmax(0,1fr) minmax(0,1fr) minmax(0,.8fr)','important');
  controls.line.style.setProperty('gap','5px','important');
  for(const field of controls.line.querySelectorAll('input,select')){field.style.setProperty('min-width','0','important');field.style.setProperty('width','100%','important');}
  // Campus date/time controls remain editable independently, unlike shared fields.
  remove.setAttribute('aria-label','Elimina aquest dia');remove.style.cssText='height:36px;width:36px;min-width:36px;padding:0;font-size:23px';
  const descriptor={id:sessionId,controls,item,remove};
  remove.onclick=()=>{if(sessions.length<=1)return;const pos=sessions.indexOf(descriptor);sessions.splice(pos,1);item.remove();sync();};
  item.append(controls.line,remove);list.append(item);sessions.push(descriptor);sync();
 };
 const sync=()=>{add.disabled=sessions.length>=60;for(const s of sessions)s.remove.disabled=sessions.length<=1;};
 const values=()=>sessions.map(({id,controls})=>({id,date:controls.date.value,time:controls.time.value,durationMinutes:controls.duration.value?Number(controls.duration.value):null}));
 add.onclick=()=>{if(sessions.length>=60)return;const last=values().at(-1)||first();append({...last,id:null,date:isDay(last.date)?dayShift(last.date,1):localNow().slice(0,10)});};
 for(const row of initial)append(row);
 if(!initial.length)append(first());
 box.append(heading,list,add);
 return {box,values,add,list,append,ensure:()=>{if(!sessions.length)append(first());}};
}
async function openTraining(record=null,duplicate=false,oneDay=false){
 const title=record?.type==='Campus'?(duplicate?'Duplica el campus':oneDay?'Edita la sessió':'Edita el campus'):duplicate?'Duplica l’entrenament':record?'Edita l’entrenament':'Afegeix un entrenament';
 const token=++openingId,d=ensureDialog('training',true), status=make('p','zok-friendly-status','Carregant les pistes…');status.setAttribute('role','status');
 const trainingTitle=()=>titleBar(title);
 d.replaceChildren(trainingTitle(),status);showEventDialog(d);d.scrollTop=0;syncEntryViewport();
 try{
   if(root.indexedDB)await refreshPrivateRecords();
   const c=await choices();if(token!==openingId||!d.open)return;
   const shared=!duplicate&&record?.visibility==='public';
   const existingCampus=record?.type==='Campus'&&!duplicate;
   const sourceRows=existingCampus?(shared?publicTrainings:readTrainings().rows):[];
   const existingMembers=existingCampus?campusMembers(record,sourceRows):[];
   if(existingCampus&&(!existingMembers.length||existingMembers.some(r=>shared&&!canManage(r,'training'))))throw Error('No es pot editar el campus complet. Torna a obrir l’entrenament.');
   if(shared&&!canManage(record,'training'))throw Error('Només el creador o l’administrador pot editar un entrenament públic.');
   if(!c.venues.length&&!record?.venue)throw Error('Ara no hi ha pistes disponibles al catàleg.');
   const form=make('form','zok-friendly-form');
   const imported=trainingOfficialMeta(record);
   const typeChoices=trainingTypeChoices().map(c=>c.id===record?.type&&imported?.area?{...c,label:imported.area+' · '+c.label}:c);
   const type=entryPicker('Tipus d’entrenament',typeChoices,record?.type,'Tria el tipus…','Cerca un tipus…');
   type.box.querySelector('.zok-training-label')?.remove();
   const noteField=make('label','zok-friendly-field zok-training-personal-field');
   const noteInput=make('textarea');noteInput.rows=2;noteInput.maxLength=TRAINING_NOTE_MAX;
   noteInput.placeholder='Nota personal…';noteInput.setAttribute('aria-label','Nota personal (opcional, només en aquest dispositiu)');
   noteInput.value=!duplicate&&record?deviceTrainingNote(record.id):'';
   noteField.append(noteInput);
   const persistNote=(id,value)=>{try{writeTrainingNote(root.localStorage,id,value);return true;}catch{return false;}};
   let oldPicture=null,initialPicture=null,photoEditor=null,photoPacket=null,photoUnavailable=false,publishedDuringSave=false,currentPhotoVisibility=false,fileSelection=null;
   const photoField=make('div','zok-training-photo-field');
   const placeholder=button('','zok-training-photo-placeholder');
   placeholder.title='Afegeix una foto';placeholder.setAttribute('aria-label','Afegeix una foto de l’entrenament');
   placeholder.style.cssText='display:grid;place-items:center;width:min(112px,100%);aspect-ratio:1;max-width:100%;padding:12px;border:1px solid #6b95b6;border-radius:12px;background:#173d59;color:#fbc252;box-sizing:border-box;margin:0 auto 7px;cursor:pointer';
   placeholder.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="72%" height="72%" aria-hidden="true"><path d="m6 15 3-10h2l3 10m-9 0h10l2 4H3l2-4zm1-3h7m5 7h3m-2-2v4"/></svg>';
   const defaultPlaceholder=placeholder.innerHTML;
   const refreshLogo=()=>{
     const brand=trainingLogo(record&&record.type===type.value?record:{type:type.value});
     placeholder.innerHTML=defaultPlaceholder;
     if(brand){
       const img=make('img','zok-training-editor-logo');img.alt=brand.alt;img.style.cssText='width:100%;height:100%;max-height:88px;object-fit:contain';img.decoding='async';
       img.addEventListener('load',()=>{if(img.src===brand.src&&placeholder.dataset.logo===brand.src)placeholder.replaceChildren(img)},{once:true});
       placeholder.dataset.logo=brand.src;img.src=brand.src;
     }else delete placeholder.dataset.logo;
   };
   refreshLogo();type.onPick=refreshLogo;
   placeholder.onclick=()=>photoEditor?.element.querySelector('input[type=file]')?.click();
   const syncPlaceholder=()=>{const has=!!photoEditor?.value;placeholder.hidden=has;placeholder.style.display=has?'none':'grid';};
   photoField.append(placeholder);
   if(root.ZonaOKPhotoEditor&&root.indexedDB){
     try{
       oldPicture=!duplicate&&record?await loadTrainingPicture(trainingPictureId(record)):null;
       if(shared){
         try{photoPacket=await readPublicTrainingPhoto(trainingPictureId(record));rememberPublicTrainingPhoto(photoPacket);}
         catch{photoUnavailable=uploadedTrainings.some(r=>r.id===record.id);}
       }
       if(token!==openingId||!d.open)return;
       initialPicture=localFormPicture(photoPacket?.photo)||oldPicture;
       photoEditor=root.ZonaOKPhotoEditor.create({value:initialPicture?.value||'',state:initialPicture?.state,compact:true,onChange:()=>{
         syncPlaceholder();if(!photoEditor||photoEditor.pending||!fileSelection)return;
         const chosen=fileSelection;fileSelection=null;
         // A new successfully decoded file chosen while the entry is PUBLIC
         // is an explicit new photo; choose the public option by default.
         // Old local photos and private→public toggles still require opt-in.
         if(chosen.shared&&currentPhotoVisibility&&!photoUnavailable&&photoEditor.value&&photoEditor.state?.source&&photoEditor.state.source!==chosen.oldSource){
           photoPublish.checked=true;syncPhotoVisibility(true);
         }
       }});
       photoEditor.element.querySelector('input[type=file]')?.addEventListener('change',event=>{
         fileSelection=event.target.files?.length?{shared:currentPhotoVisibility,oldSource:photoEditor.state?.source}:null;
       },true);
       // Keep only reset/delete; the crop itself handles the two-finger gesture.
       for(const control of photoEditor.element.querySelectorAll('button'))if(['+ Apropa','− Allunya'].includes(control.getAttribute('aria-label')))control.remove();
       photoEditor.element.style.justifyItems='center';
       const preview=photoEditor.element.querySelector('canvas'),upload=[...photoEditor.element.querySelectorAll('button')].find(x=>x.textContent==='Puja o ajusta la foto');
       if(preview){preview.style.width='min(190px,100%)';preview.setAttribute('aria-label','Vista prèvia del retall. Pessiga amb dos dits per ajustar la foto.');}
       if(upload){upload.style.setProperty('max-width','100%','important');upload.style.setProperty('font-size','12px','important');upload.style.setProperty('padding','6px 8px','important');upload.style.setProperty('white-space','normal','important');}
       photoField.append(photoEditor.element);syncPlaceholder();
       const help=make('small','zok-training-photo-privacy');help.hidden=true;
       photoField.append(help);
     }catch{placeholder.disabled=true;photoField.append(make('small','','No s’ha pogut obrir el magatzem de fotos d’aquest dispositiu.'));}
   }else{placeholder.disabled=true;photoField.append(make('small','','El selector de fotos no està disponible.'));}
   const persistDevices=async(id,photoValue,photoState)=>{
     const errors=[];
     if(!persistNote(id,noteInput.value))errors.push('la nota personal');
     if(photoEditor&&!sameFormPicture(photoValue,photoState,initialPicture)){
       try{await storeTrainingPicture(id,photoValue?{value:photoValue,state:photoState??null}:null);}
       catch{errors.push('la foto');}
     }
     return errors;
   };

   const venueKey=norm(record?.venue),venue=entryPicker('Pista',venueChoices(c.venues,venueKey,record?.venue),venueKey,'Tria el club o la pista…','Cerca per club o pista…');
   const categorySelection=trainingCategorySelection(record,imported,c.families);
   const category=trainingMultiPicker('Categories (opcional)',categorySelection.options,categorySelection.selected);
   for(const choice of [venue,category])choice.box.querySelector('.zok-training-label')?.remove();
   const {line:clockLine,date,time,duration}=dateTimeFields(record,'training'),color=colorField(record,'training');
   const nameLabel=make('label','zok-friendly-field','Nom del campus'),campusName=make('input');
   campusName.type='text';campusName.maxLength=100;campusName.placeholder='Nom del campus';campusName.value=record?.campusName||'';nameLabel.append(campusName);
   const fromMain=()=>({date:date.value,time:time.value,durationMinutes:duration.value&&duration.value!=='legacy'&&duration.value!=='official75'?Number(duration.value):null});
   const campusSessions=campusSessionEditor(existingCampus&&!oneDay?existingMembers:record&&!duplicate&&!shared?[record]:record?.type==='Campus'&&duplicate?[{...record,id:null}]:[],fromMain);
   // An existing private entry may become the first campus session. Others
   // are incorporated only when individually selected by the user.
   const importExisting=button('Incorpora un entrenament existent','zok-training-choice');
   const importedPrivate=new Map(record&&!duplicate&&!shared&&!existingCampus?[[record.id,cleanTraining(record)]]:[]);
   importExisting.onclick=()=>{
     const state=readTrainings(),chosen=new Set(campusSessions.values().map(r=>r.id));
     const venueValue=venue.by.get(venue.value)?.venue;
     const options=state.rows.filter(r=>r.type!=='Campus'&&!chosen.has(r.id)&&norm(r.venue)===norm(venueValue)).sort(order);
     const pane=make('dialog','zok-friendly-dialog zok-entry-search');
     pane.setAttribute('aria-label','Incorpora sessions existents');pane.append(titleBar('Entrenaments existents',()=>pane.close()));
     if(!options.length)pane.append(make('p','zok-friendly-status','No hi ha altres entrenaments privats amb aquesta pista.'));
     for(const r of options){
       const add=button(longDate.format(new Date(r.date+'T12:00:00Z'))+' · '+r.time+' · '+trainingLabel(r.type),'zok-training-choice');
       add.onclick=()=>{if(campusSessions.values().length>=60)return;importedPrivate.set(r.id,cleanTraining(r));campusSessions.append(r);pane.close();};pane.append(add);
     }
     d.append(pane);for(const node of d.children)if(node!==pane)node.inert=true;pane.show();
     pane.addEventListener('close',()=>{pane.remove();for(const node of d.children)node.inert=false;},{once:true});
   };
   campusSessions.box.append(importExisting);
   if(existingCampus){type.box.querySelector('button').disabled=true;}
   
   const sharedCampusControls=[nameLabel,photoField,venue.box,category.box,color.wrap];
   const setControlDisabled=(node,disabled)=>{for(const child of node.querySelectorAll('button,input,select,textarea'))child.disabled=disabled;};
   const activeCampus=()=>type.value==='Campus';
   const updateCampusUI=()=>{
     const active=activeCampus(),full=active&&!oneDay;
     const h=d.querySelector('.zok-friendly-title-bar h2');if(h&&!record)h.textContent=active?'Afegeix un campus':title;

     nameLabel.hidden=!active;nameLabel.style.display=active?'':'none';campusName.required=active&&!oneDay;
     campusSessions.box.hidden=!full;campusSessions.box.style.display=full?'grid':'none';importExisting.hidden=!full||shared||visibility.isPublic;importExisting.style.display=importExisting.hidden?'none':'';
     for(const item of campusSessions.list.querySelectorAll('input,select'))item.disabled=!full;
     clockLine.hidden=full;clockLine.style.display=full?'none':'';for(const item of clockLine.querySelectorAll('input,select'))item.disabled=full;
     if(!full)duration.dispatchEvent(new Event('change'));
     color.setBase(active?CAMPUS_DEFAULT_COLOR:'#d0f0e9');
     if(oneDay&&active)for(const node of sharedCampusControls)setControlDisabled(node,true);
   };
   type.onPick=()=>{refreshLogo();updateCampusUI();};
   let campusId=existingCampus?record.campusId:'campus-'+root.crypto.randomUUID();
   const save=make('button','zok-friendly-primary','Desa');save.type='submit';
   const actions=make('div','zok-friendly-line');actions.append(save);
   const photoPublishWrap=make('label','zok-training-photo-publish');
   const photoPublish=make('input');photoPublish.type='checkbox';photoPublish.checked=false;
   photoPublishWrap.style.cssText='display:flex;align-items:center;gap:6px;min-width:0;font-size:13px;overflow-wrap:anywhere';
   photoPublish.style.cssText='flex:none;width:19px;height:19px;min-height:19px;margin:0';
   photoPublishWrap.append(photoPublish,make('span','','Publica la foto'));
   const syncPhotoVisibility=isPublic=>{
     currentPhotoVisibility=isPublic;
     const help=photoField.querySelector('.zok-training-photo-privacy')||form.querySelector('.zok-training-photo-privacy');
     photoPublishWrap.hidden=!isPublic||!photoEditor;photoPublishWrap.style.display=photoPublishWrap.hidden?'none':'flex';
     photoPublish.disabled=photoUnavailable;
     if(!isPublic||photoUnavailable)photoPublish.checked=false;
     if(help){help.hidden=!isPublic||!photoUnavailable;help.textContent=help.hidden?'':'No es pot comprovar ara la foto pública. Torna a obrir l’editor per publicar-la.';}
     photoPublishWrap.title='Si marques aquesta opció, els canvis a la foto seran visibles per a tothom, també si la treus.';
   };
   const visibility=visibilityField(record?.visibility==='public',isPublic=>{status.textContent='';syncPhotoVisibility(isPublic);if(importExisting.isConnected){importExisting.hidden=isPublic||shared;importExisting.style.display=importExisting.hidden?'none':'';}});
   photoPublish.addEventListener('change',()=>syncPhotoVisibility(visibility.isPublic));
   let draftId=duplicate?null:record?.id;
   if(record&&!duplicate){
     if(existingCampus){
       const scopeEdit=button(oneDay?'Edita tot el campus':'Edita només aquest dia','zok-friendly-primary');
       scopeEdit.onclick=()=>void openTraining(record,false,!oneDay);actions.append(scopeEdit);
     }else actions.append(duplicateAction(()=>openTraining(record,true),save));
     const del=button('Elimina');del.onclick=async()=>{
       const publicNow=shared||publishedDuringSave;
       if(save.disabled||!root.confirm(existingCampus&&!oneDay?(publicNow?'Vols eliminar tot el campus de l’agenda de tothom?':'Vols eliminar tot el campus privat?'):(publicNow?'Vols eliminar aquest entrenament de l’agenda de tothom?':'Vols eliminar aquest entrenament privat?')))return;
       del.disabled=save.disabled=true;
       try{
         const removing=existingCampus&&!oneDay?existingMembers:[record];
         const removeIds=new Set(removing.map(r=>r.id)),remaining=existingCampus?existingMembers.filter(r=>!removeIds.has(r.id)):[];
         if(publicNow&&existingCampus){
           await savePublicCampus(root.fetch.bind(root),rememberedPublisher(),campusId,existingMembers,remaining);
           trainingRevision++;for(const id of removeIds){removedTraining.add(id);editorState.training.delete(id);}
           uploadedTrainings=uploadedTrainings.filter(r=>!removeIds.has(r.id));publicTrainings=publicTrainings.filter(r=>!removeIds.has(r.id));
         }else if(publicNow)await removeSharedTrainingOrMatch('training',record.id);
         const state=readTrainings();if(!state.error)await writeTrainings(state.rows.filter(r=>!removeIds.has(r.id)),state.raw);else if(!publicNow)throw Error(state.error);
         const removedNote=removing.map(r=>persistNote(r.id,'')).every(Boolean);
         let removedPhoto=true;
         if(root.indexedDB&&(!existingCampus||!remaining.length))try{await storeTrainingPicture(trainingPictureId(record),null);}catch{removedPhoto=false;}
         paint();
         if(homeStatus)homeStatus.textContent=removedNote&&removedPhoto?'Entrenament eliminat.':'Entrenament eliminat. No s’han pogut netejar tots els annexos del dispositiu.';if(token===openingId&&d.open)d.close();
       }catch(error){status.textContent=error.message||'No s’ha pogut eliminar.';}
       finally{del.disabled=save.disabled=false;}
     };actions.append(del);
   }
   status.textContent='';
   const fields=make('div','zok-editor-fields'),dock=make('div','zok-editor-dock');
   const photoClock=make('div','zok-training-photo-clock');
   photoClock.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 10px;align-items:start;min-width:0';
   clockLine.style.setProperty('grid-template-columns','minmax(0,1fr)','important');
   clockLine.style.setProperty('align-items','start','important');
   for(const field of clockLine.querySelectorAll('input,select')){
     field.style.setProperty('width','100%','important');field.style.setProperty('min-width','0','important');field.style.setProperty('max-width','100%','important');
   }
   const photoHelp=photoField.querySelector('.zok-training-photo-privacy');
   const photoClockDetails=make('div','zok-training-photo-clock-details');
   photoClockDetails.style.cssText='display:grid;grid-template-columns:minmax(0,1fr);gap:7px;align-content:start;min-width:0;overflow-wrap:anywhere';
   photoClockDetails.append(clockLine,photoPublishWrap);
   if(photoHelp){photoHelp.style.cssText='color:#c3d9eb;font-size:12px;line-height:1.3';photoClockDetails.append(photoHelp);}
   photoClock.append(photoField,photoClockDetails);
   fields.append(type.box,nameLabel,noteField,photoClock,campusSessions.box,venue.box,category.box);
   if(imported?.source){
     const source=make('a','zok-training-editor-source','Circular original');source.href=imported.source;source.target='_blank';source.rel='noopener noreferrer';
     source.style.cssText='display:block;color:#fbc252;font-size:14px;text-align:right;padding:0 7px;text-decoration:none';fields.append(source);
   }
   fields.append(color.wrap,visibility.box);
   dock.append(status,actions);form.append(fields,dock);
   updateCampusUI();
   if(oneDay&&existingCampus){visibility.box.hidden=true;visibility.box.style.display='none';for(const input of visibility.box.querySelectorAll('input'))input.disabled=true;}
   form.onsubmit=async(event)=>{
     event.preventDefault();
     if(save.disabled)return;
     if(photoEditor?.pending){status.textContent='Espera que s’acabi de preparar la foto.';return;}
     save.disabled=true;
     const photoValue=photoEditor?.value,photoState=photoEditor?.state;
     try{
       const state=readTrainings();if(state.error)throw Error(state.error);
       const savedCategory=chosenTrainingCategory(category.values,categorySelection,record,imported,visibility.isPublic);
       if(activeCampus()){
         if(record&&!existingCampus&&!duplicate&&shared)throw Error('Crea un campus nou per conservar l’entrenament públic original.');
         if((shared||publishedDuringSave)&&!visibility.isPublic)throw Error('Un campus públic no es pot convertir en privat des d’aquí.');
         const build=day=>cleanTraining({...day,type:'Campus',campusId,campusName:campusName.value,venue:venue.by.get(venue.value)?.venue,category:savedCategory,cardColor:color.value});
         const next=oneDay?existingMembers.map(r=>r.id===record.id?cleanTraining({...r,...fromMain()}):cleanTraining(r)):campusSessions.values().map(build);
         const rows=validateCampusRows(next,campusId),oldIds=new Set(existingMembers.map(r=>r.id)),newIds=new Set(rows.map(r=>r.id));
         const converted=new Set([...importedPrivate.keys()].filter(id=>newIds.has(id)));
         if(converted.size&&visibility.isPublic)throw Error('Les sessions privades incorporades han de continuar privades. Crea un campus públic nou si cal.');
         for(const id of converted)if(JSON.stringify(state.rows.find(r=>r.id===id))!==JSON.stringify(importedPrivate.get(id)))throw Error('Una sessió incorporada ha canviat. Torna a obrir l’editor.');
         if([...state.rows,...publicTrainings].some(r=>!oldIds.has(r.id)&&r.type==='Campus'&&r.campusId===campusId))throw Error('El campus ha canviat. Torna a obrir l’editor.');
         if(existingCampus&&!shared&&JSON.stringify(campusMembers(record,state.rows))!==JSON.stringify(existingMembers))throw Error('El campus s’ha modificat en un altre dispositiu. Torna a obrir l’editor.');
         if(visibility.isPublic){
           status.textContent='Publicant totes les sessions del campus…';
           const key=rememberedPublisher(),wantsPhoto=!oneDay&&photoEditor&&photoPublish.checked&&!photoPublish.disabled;
           const photo=wantsPhoto?await normalizeSharedTrainingPhoto(photoValue,photoState):null;
           const saved=await savePublicCampus(root.fetch.bind(root),key,campusId,shared?existingMembers:[],rows);
           publishedDuringSave=true;trainingRevision++;
           for(const r of saved){editorState.training.add(r.id);removedTraining.delete(r.id);}
           for(const id of oldIds)if(!newIds.has(id)){removedTraining.add(id);editorState.training.delete(id);}
           uploadedTrainings=[...uploadedTrainings.filter(r=>r.campusId!==campusId),...saved.map(r=>({...r,visibility:'public'}))];
           publicTrainings=withoutDuplicates(uploadedTrainings,legacyTrainings,trainingKey);
           const current=readTrainings();if(!current.error)await writeTrainings(current.rows.filter(r=>r.campusId!==campusId),current.raw);
           if(wantsPhoto){
             try{
               if(!photoPacket){photoPacket=await readPublicTrainingPhoto(campusId);if(photoPacket.revision!==0)throw Error('La foto pública ha canviat. Torna a obrir l’editor.');}
               if(!publicPhotoEqual(photoPacket.photo,photo))photoPacket=await publishTrainingPhoto(campusId,photoPacket.revision,photo,key);
             }catch(error){paint();status.textContent='Campus publicat; foto no confirmada. '+error.message+' Torna a obrir l’editor.';return;}
           }
         }else await writeTrainings([...state.rows.filter(r=>r.campusId!==campusId&&!converted.has(r.id)),...rows],state.raw);
         if(!oneDay&&photoEditor&&(!sameFormPicture(photoValue,photoState,initialPicture)||!existingCampus&&photoValue))await storeTrainingPicture(campusId,photoValue?{value:photoValue,state:photoState??null}:null);
         for(const id of oldIds)if(!newIds.has(id))persistNote(id,'');
         if(record&&newIds.has(record.id))persistNote(record.id,noteInput.value);
         else if(!record&&rows.length)persistNote(rows[0].id,noteInput.value);
         paint();if(homeStatus)homeStatus.textContent=visibility.isPublic?'Campus publicat.':'Campus privat desat.';
         if(token===openingId&&d.open)d.close();
         return;
       }
       // The 75-minute federation duration is inherited from its public
       // source; unchanged saves omit this server field instead of rounding.
       const inheritedDuration=duration.value==='official75';
       if(inheritedDuration&&(!visibility.isPublic||duplicate||type.value!==record?.type))throw Error('Tria una durada de la llista per a la còpia o el nou tipus.');
       const row=cleanTraining({id:draftId||(draftId=root.crypto.randomUUID()),type:type.value,date:date.value,time:duration.value==='legacy'?'':time.value,allDay:duration.value==='legacy',cardColor:color.value,...(inheritedDuration?{}:{durationMinutes:duration.value&&duration.value!=='legacy'?Number(duration.value):null}),venue:venue.by.get(venue.value)?.venue,category:savedCategory});
       if(duplicate&&trainingKey(row)===trainingKey(record))throw Error('Canvia la data, l’hora, la pista, el tipus o la categoria perquè no coincideixi amb l’original.');
        if([...state.rows,...publicTrainings].some(r=>r.id!==row.id&&trainingKey(r)===trainingKey(row)))throw Error('Aquest entrenament ja consta a l’agenda.');
       if((shared||publishedDuringSave)&&!visibility.isPublic)throw Error('No s’ha modificat l’entrenament públic. No es pot convertir en privat des d’aquí.');
       if(visibility.isPublic){
         status.textContent='Publicant a l’agenda compartida…';
         const publicationKey=root.localStorage.getItem(trainingWriteKey);
         // Compress the public copy before publishing the entry; the full local
         // copy remains on the device. Nothing is uploaded without opting in.
         const wantsPhoto=photoEditor&&photoPublish.checked&&!photoPublish.disabled;
         const publicPhoto=wantsPhoto?await normalizeSharedTrainingPhoto(photoValue,photoState):null;
         const saved=await savePublicTraining(root.fetch.bind(root),publicationKey,row);
         publishedDuringSave=true;
         trainingRevision++;editorState.training.add(saved.id);
         uploadedTrainings=[...uploadedTrainings.filter(r=>r.id!==saved.id),{...saved,visibility:'public'}];
         publicTrainings=withoutDuplicates(uploadedTrainings,legacyTrainings,trainingKey);
         try{const current=readTrainings();if(!current.error)await writeTrainings(current.rows.filter(r=>r.id!==row.id),current.raw);}catch{}
         const localErrors=await persistDevices(saved.id,photoValue,photoState);
         if(wantsPhoto){
           try{
             // For a new or previously static record the public photo endpoint
             // is readable only after the event is confirmed. Never overwrite
             // a photo discovered unexpectedly, nor perform an implicit retry.
             if(!photoPacket){photoPacket=await readPublicTrainingPhoto(saved.id);if(photoPacket.revision!==0)throw Error('La foto pública ha canviat. Torna a obrir l’editor.');}
             const sameSource=!!publicPhoto&&!!photoPacket.photo&&publicPhoto.source===photoPacket.photo.source&&publicPhoto.zoom===photoPacket.photo.zoom;
             if(!sameSource&&!publicPhotoEqual(publicPhoto,photoPacket.photo))photoPacket=await publishTrainingPhoto(saved.id,photoPacket.revision,publicPhoto,publicationKey);
             else{
               const observed=await readPublicTrainingPhoto(saved.id);
               if(observed.revision!==photoPacket.revision||!publicPhotoEqual(observed.photo,photoPacket.photo))throw Error('La foto pública ha canviat. Torna a obrir l’editor.');
               photoPacket=observed;rememberPublicTrainingPhoto(observed);
             }
             photoPublish.checked=false;syncPhotoVisibility(true);
           }catch(error){
             photoUnavailable=true;syncPhotoVisibility(true);paint();
             status.textContent='Entrenament publicat, però la foto no s’ha pogut confirmar. '+(error.message||'Torna a obrir l’editor.');
             return;
           }
         }
         if(localErrors.length){paint();status.textContent='Entrenament publicat'+(wantsPhoto?' i foto pública verificada':'')+'. No s’ha pogut desar '+localErrors.join(' ni ')+' en aquest dispositiu.';return;}
         paint();
         if(homeStatus){let following=false;try{following=trainingIsFollowed({...saved,visibility:'public'},JSON.parse(root.localStorage.getItem(FAVORITES_KEY)||'{}'));}catch{} homeStatus.textContent=following?'':'Selecciona el tipus d’entrenament a Favorits per veure’l a Inici.';}
       }else{
         await writeTrainings([...state.rows.filter(r=>r.id!==row.id),row],state.raw);
         const localErrors=await persistDevices(row.id,photoValue,photoState);
         if(localErrors.length){paint();status.textContent='Entrenament privat desat. No s’ha pogut desar '+localErrors.join(' ni ')+' en aquest dispositiu.';return;}
         paint();
         if(homeStatus)homeStatus.textContent='Entrenament privat desat en aquest dispositiu.';
       }
       if(token===openingId&&d.open)d.close();
     }catch(error){status.textContent=error.message||'No s’ha pogut desar l’entrenament.';}
     finally{save.disabled=false;}
   };
   d.replaceChildren(trainingTitle(),form);
 }catch(error){if(token===openingId)status.textContent=error.message||'No s’han pogut obrir les pistes.';}
}

// A real directory for the profile shortcut. Public browsing here is explicit;
// agenda visibility still follows the saved training types. Private entries only
// come from this device's existing private event store and accepted invitations.
let trainingDirectory=null;
function trainingDirectoryStyle(){
 if(document.getElementById('zok-training-directory-css'))return;
 const style=make('style');style.id='zok-training-directory-css';style.textContent=`
 .zok-training-directory>.zok-friendly-title-bar{height:50px;min-height:50px;max-height:50px;padding:4px 7px;gap:7px;background:#163b55}
 .zok-training-directory>.zok-friendly-title-bar>h2{font-size:18px;font-weight:800;flex:1}
 .zok-training-directory .zok-directory-add,.zok-training-directory>.zok-friendly-title-bar>.zok-app-tournament-back{display:grid;place-items:center;box-sizing:border-box;width:40px;height:40px;min-width:40px;min-height:40px;padding:0;margin:0;border:1px solid #d5ab59;border-radius:9px;color:#ffca66;background:#204969;font-size:26px;line-height:1}
 .zok-training-directory>.zok-friendly-title-bar>.zok-app-tournament-back::before{display:none}
 .zok-training-directory .zok-directory-add svg{width:24px;height:24px}
 .zok-training-directory-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;padding:7px;flex:none}
 .zok-training-directory-filters select{box-sizing:border-box;width:100%;min-width:0;height:40px;font-size:14px!important;color:#edf6ff!important;background:#163b55!important;border:1px solid #668da9;border-radius:8px;padding:0 6px}.zok-training-directory-filters select option{background:#163b55;color:#edf6ff}
 .zok-training-directory-list{min-height:0;flex:1;overflow:auto;overscroll-behavior:contain;padding:0 7px 7px;display:flex;flex-direction:column;gap:7px}
 .zok-training-directory-list h3,.zok-training-directory-list summary{margin:0;padding:7px;background:#163b55;border-radius:7px;color:#fbc252;font-size:16px;line-height:1.3;font-weight:800}
 .zok-training-directory-list section,.zok-training-directory-list details[open]{display:flex;flex-direction:column;gap:7px;min-width:0}
 .zok-training-directory-list details>article{margin-top:7px}
 .zok-training-directory-list .zok-training-card{padding:9px;gap:7px;background:#d0f0e9;color:#12333d;min-width:0}
 .zok-training-directory-list .zok-training-top{flex-wrap:wrap;gap:7px}
 .zok-training-directory-list .zok-training-top time{flex:1 1 100%;order:3;white-space:normal;overflow:visible;font-size:14px}
 .zok-training-directory-list :is(.zok-training-badge,.zok-training-scope,.zok-training-duration,.zok-training-info span,.zok-training-venue,.zok-training-venue strong,.zok-training-personal-note,.zok-training-actions a,.zok-training-actions button){font-size:14px!important}
 .zok-training-directory-list .zok-training-edit{margin-left:auto;width:40px;height:40px;min-height:40px;font-size:20px}
 .zok-training-directory-list .zok-training-info{align-items:center;display:grid;grid-template-columns:44px minmax(0,1fr);gap:4px 7px;overflow-wrap:break-word}
 .zok-training-directory-list .zok-training-info strong{font-size:16px!important;text-transform:uppercase;line-height:1.15}
 .zok-training-directory-list .zok-training-info .zok-training-category-text{grid-column:2}
 .zok-training-directory-list .zok-training-type-note p{margin:4px 0 0}
 .zok-training-directory-list .zok-training-drill{grid-row:span 2;width:44px;height:44px;display:grid;place-items:center;overflow:hidden;border-radius:8px}
 .zok-training-directory-list .zok-training-drill svg,.zok-training-directory-list .zok-training-picture{width:100%;height:100%;max-width:44px;max-height:44px;object-fit:contain}
 .zok-training-directory-list .zok-training-main{display:flex;flex-wrap:wrap;justify-content:space-between}
 .zok-training-directory-list .zok-training-actions{display:flex;flex-wrap:nowrap;align-items:stretch;gap:7px}
 .zok-training-directory-list .zok-training-actions>:is(a,button){box-sizing:border-box;flex:1 0 auto;min-width:max-content;min-height:40px;padding:7px 4px!important;display:inline-flex!important;align-items:center;justify-content:center;white-space:nowrap!important;overflow-wrap:normal!important;line-height:1.15!important}
 .zok-training-directory-list .zok-directory-new{border:2px solid #fbc252;box-shadow:0 0 0 1px #fbc25255}
 .zok-training-directory-list .zok-directory-new-label{background:#fbc252;color:#182a36;border-radius:6px;padding:3px 6px;font-size:14px;font-weight:800}
 .zok-training-directory-list .zok-directory-msg{font-size:14px;line-height:1.35;margin:7px 0;color:#e3edf8}
 .zok-training-directory-list .zok-directory-more{font-size:14px;min-height:40px;border:1px solid #668da9;background:#163b55;color:#fbc252;border-radius:8px}
 `;document.head.append(style);
}
function renderTrainingDirectory(force=false){
 const state=trainingDirectory;if(!state?.view.open||state.view.inert)return;
 const local=readTrainings(),news=root.ZonaOKMenuNews,pending=new Set(news?.pendingTrainingIds?.()||[]);
 for(const id of pending)state.novel.add(id);
 let selected={};try{selected=JSON.parse(root.localStorage.getItem(FAVORITES_KEY)||'{}')||{}}catch{}
 const ownRows=[...local.rows,...invitedRows('training')],publicRows=publicTrainings.filter(r=>!removedTraining.has(r.id));
 let rows=withoutDuplicates(publicRows,ownRows,trainingKey).filter(r=>!removedTraining.has(r.id));
 const mode=state.scope.value, type=state.type.value;
 if(mode==='private')rows=rows.filter(r=>r.visibility!=='public');
 else if(mode==='public')rows=rows.filter(r=>r.visibility==='public');
 else if(mode==='favorites')rows=followedTrainingRows(publicRows,local.rows,invitedRows('training'),selected,removedTraining);
 if(type)rows=rows.filter(r=>r.type===type);
 const today=localNow().slice(0,10),novel=rows.filter(r=>r.visibility==='public'&&state.novel.has(r.id)).sort(order);
 const next=rows.filter(r=>!novel.includes(r)&&r.date>=today).sort(order),past=rows.filter(r=>!novel.includes(r)&&r.date< today).sort((a,b)=>order(b,a));
 const signature=JSON.stringify([rows,novel.map(r=>r.id),mode,type,local.error,state.loading,state.limits,state.pastOpen,today,rows.map(r=>publicTrainingMetadata.get(r.id)),rows.map(r=>deviceTrainingNote(r.id))]);
 if(!force&&signature===state.signature)return;state.signature=signature;
 const list=state.list,scroll=list.scrollTop,seen=[];
 list.replaceChildren();
 function cards(rows,host,key){
   const cap=state.limits[key]||40;
   const groups=[],campuses=new Map();
   for(const r of rows){
     if(r.type==='Campus'&&r.campusId&&!r.invitation){
       const groupKey=(r.visibility==='public'?'public:':'private:')+r.campusId;
       if(!campuses.has(groupKey)){const group=[];campuses.set(groupKey,group);groups.push(group);}
       campuses.get(groupKey).push(r);
     }else groups.push([r]);
   }
   const render=r=>{
     const card=applyEntryColor(drawTraining(r,false,true),r);
     if(key==='novel'){card.classList.add('zok-directory-new');card.querySelector('.zok-training-top').prepend(make('span','zok-directory-new-label','Nou'));if(pending.has(r.id))seen.push(r.id);}
     return card;
   };
   for(const group of groups.slice(0,cap)){
     const r=group[0];
     if(r.type!=='Campus'||r.invitation){host.append(render(r));continue;}
     const details=make('details','zok-directory-campus'),summary=make('summary'),label=make('strong','',r.campusName),subtitle=make('span','','CAMPUS · '+group.length+(group.length===1?' sessió':' sessions'));
     const days=group.map(x=>x.date).sort(), dateLabel=make('span','',shortDay.format(new Date(days[0]+'T12:00:00Z'))+(days.at(-1)!==days[0]?' – '+shortDay.format(new Date(days.at(-1)+'T12:00:00Z')):''));
     details.style.cssText='border:1px solid #8195b9;border-radius:12px;padding:7px;min-width:0';summary.style.cssText='display:grid;grid-template-columns:1fr max-content;gap:7px;font-size:14px;cursor:pointer;min-height:44px;align-items:center;color:#142d44;border-radius:8px;padding:7px;list-style:none';
     const base=entryColor(r),bg=ENTRY_COLOR_HEX.test(base)?base:ENTRY_PRESETS[base]||CAMPUS_DEFAULT_COLOR;
     summary.style.background=cardTones(bg).light;label.style.cssText='font-size:18px;font-weight:800;grid-column:1';subtitle.style.cssText='grid-column:1';dateLabel.style.cssText='grid-column:2;grid-row:2;font-weight:700';
     const plus=make('span','','+');plus.style.cssText='grid-column:2;grid-row:1;text-align:right;font-size:24px;font-weight:800';details.addEventListener('toggle',()=>{plus.textContent=details.open?'−':'+';if(details.open&&!body.childElementCount)for(const member of group)body.append(render(member));});
     summary.append(label,plus,subtitle,dateLabel);const body=make('div');body.style.cssText='display:grid;gap:7px;margin-top:7px';details.append(summary,body);host.append(details);
     if(key==='novel')for(const member of group)if(pending.has(member.id))seen.push(member.id);
   }
   if(groups.length>cap){const more=button('Més entrenaments ('+(groups.length-cap)+')','zok-directory-more');more.onclick=()=>{state.limits[key]=cap+40;renderTrainingDirectory(true)};host.append(more);}
 }
 function section(rows,label,key){
   if(!rows.length)return;
   const box=make('section');box.append(make('h3','',label));cards(rows,box,key);list.append(box);
 }
 section(novel,'Novetats','novel');section(next,'Pròxims entrenaments','next');
 if(past.length){const details=make('details');details.open=state.pastOpen;details.append(make('summary','','Passats ('+past.length+')'));if(details.open)cards(past,details,'past');details.addEventListener('toggle',()=>{if(!details.isConnected||state.pastOpen===details.open)return;state.pastOpen=details.open;renderTrainingDirectory(true)});list.append(details)}
 if(local.error)list.append(make('p','zok-directory-msg',local.error));
 if(state.loading)list.append(make('p','zok-directory-msg','Actualitzant els entrenaments públics…'));
 else if(!rows.length)list.append(make('p','zok-directory-msg','No hi ha entrenaments en aquesta selecció.'));
 list.scrollTop=scroll;
 // Only acknowledge IDs that exist in the rendered public novelty section.
 // Keep their gold highlight until this visit ends.
 if(seen.length)news?.seeTrainings?.(seen);
}
function openTrainingDirectory(){
 if(trainingDirectory?.view.open)return;
 trainingDirectoryStyle();
 const view=make('dialog','zok-app-tournament-panel zok-training-directory'),header=titleBar('ENTRENAMENTS',()=>view.close());
 view.setAttribute('aria-label','Entrenaments');
 const add=button('','zok-directory-add');add.title='Afegeix un entrenament';add.setAttribute('aria-label',add.title);
 add.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
 add.onclick=()=>void openTraining();header.insertBefore(add,header.lastElementChild);
 const filters=make('div','zok-training-directory-filters'),scope=make('select'),type=make('select');
 scope.setAttribute('aria-label','Mostra entrenaments');type.setAttribute('aria-label','Tipus d’entrenament');
 for(const [value,label] of [['all','Tots'],['favorites','Seguits'],['public','Públics'],['private','Privats']])scope.add(new Option(label,value));
 type.add(new Option('Tots els tipus',''));for(const item of trainingTypeChoices())type.add(new Option(item.label,item.id));
 for(const filter of [scope,type])filter.style.cssText='appearance:none!important;-webkit-appearance:none!important;background:#163b55!important;color:#edf6ff!important;border:1px solid #668da9!important;padding:0 25px 0 7px!important;background-image:linear-gradient(45deg,transparent 50%,#fbc252 50%),linear-gradient(135deg,#fbc252 50%,transparent 50%)!important;background-position:calc(100% - 13px) 50%,calc(100% - 8px) 50%!important;background-size:5px 5px!important;background-repeat:no-repeat!important;font-size:14px!important';
 filters.append(scope,type);const list=make('div','zok-training-directory-list');view.append(header,filters,list);document.body.append(view);
 const state={view,scope,type,list,novel:new Set(),limits:{},pastOpen:false,loading:true};trainingDirectory=state;
 for(const f of [scope,type])f.onchange=()=>{state.limits={};state.pastOpen=false;list.scrollTop=0;renderTrainingDirectory(true)};
 const updated=()=>renderTrainingDirectory();
 root.addEventListener('zonaok:menu-news-updated',updated);
 view.addEventListener('close',()=>{root.removeEventListener('zonaok:menu-news-updated',updated);if(trainingDirectory===state)trainingDirectory=null;view.remove()},{once:true});
 if(!root.ZonaOKAppDialogs.open(view))view.showModal();
 renderTrainingDirectory(true);
 void refreshPublic().finally(()=>{if(trainingDirectory===state){state.loading=false;renderTrainingDirectory(true)}});
 void root.ZonaOKMenuNews?.refresh?.();
}

function maybeDraft(){
 const hash=root.location.hash;if(!hash.startsWith('#amistos=')||hash.length>2400)return;
 try{const fields=JSON.parse(decodeURIComponent(hash.slice(9)));void openEditor(cleanRow({...fields,homeScore:null,awayScore:null}),true);}
 catch{if(homeStatus)homeStatus.textContent='No s’ha pogut llegir l’enllaç de l’amistós.';}
}
function mountTournamentMatchEditor(shell,frame,directory){
 let update=null;
 document.addEventListener('zonaok-tournament-results',send);
 shell.addEventListener('close',()=>document.removeEventListener('zonaok-tournament-results',send),{once:true});
 function send(){try{update?.();}catch{}}
 frame.addEventListener('load',()=>{
   update=null;
   try{
     const source=frame.contentWindow,url=new URL(source.location.href);
     if(url.origin!==directory.origin||url.pathname!==directory.pathname)return;
     source.ZonaOKOpenTournamentDraftMatch=(record,save)=>{
      if(tournamentAppView?.view!==shell||shell.inert||source.location.href!==url.href||typeof save!=='function')return false;
      tournamentMatchParent=shell;
      try{void openFriendlyLive(record,null,false,save);return true;}
      finally{tournamentMatchParent=null;}
     };
     const tournament=url.searchParams.get('torneig');
     if(!tournament)return;
     update=()=>{
       const program=tournamentPrograms.get(tournament);
       if(!program||source.location.href!==url.href||typeof source.ZonaOKRenderTournamentScores!=='function')return;
       const rows=tournamentProjection([program],publicRows,read().rows,hortaResults,removedFriendly).filter(r=>r.tournament?.id===tournament);
       source.ZonaOKRenderTournamentScores(tournamentScoreSnapshot(rows));
     };
     send();
     source.ZonaOKOpenTournamentMatch=async(category,fixture)=>{
       if(tournamentAppView?.view!==shell||shell.inert)return false;
       if(!tournamentPrograms.has(tournament))await refreshPublic();
       if(tournamentAppView?.view!==shell||shell.inert||source.location.href!==url.href)return false;
       const program=tournamentPrograms.get(tournament);
       const match=program?.categories.find(c=>c.id===category)?.fixtures.find(f=>f.id===fixture);
       if(!match)return false;
       const key=tournamentMatchId(tournament,category,fixture);
       const row=tournamentProjection([program],publicRows,read().rows,hortaResults,removedFriendly).find(r=>r.id===key&&r.tournament?.id===tournament);
       if(!row)return false;
       tournamentMatchParent=shell;
       try{void eventMenu('friendly',row,true);return true;}
       finally{tournamentMatchParent=null;}
     };
   }catch{}
 });
}
function openTournamentPanel(create=false,restore=null,target=null){
 const shell=make('dialog','zok-app-tournament-panel'), header=make('header','zok-app-tournament-bar');
 const title='Torneigs';
 const label=make('strong','',title),back=button('','zok-app-tournament-back');
 back.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 12H4m7-7-7 7 7 7"/></svg>';
 back.autofocus=true;header.append(label,back);
 const frame=make('iframe');frame.title=title+' de ZonaOK';
 const directory=new URL('torneigs.html?v=20261224-icons1&app=1',document.baseURI);
 mountTournamentMatchEditor(shell,frame,directory);
 const initial=new URL(directory.href);
 if(target?.id){initial.searchParams.set('torneig',target.id);if(target.categoryId)initial.searchParams.set('categoria',target.categoryId);}
 frame.src=initial.href+(create?'#nou':'');
 let observer=null;
 function currentScreen(){
   try{
     const url=new URL(frame.contentWindow.location.href);
     if(url.origin===directory.origin&&url.pathname===directory.pathname){
       const doc=frame.contentDocument,editors=['setup','canonical-editor'].map(id=>doc.getElementById(id));
       return {detail:url.searchParams.has('torneig'),editing:editors.some(el=>el&&!el.hidden),doc};
     }
   }catch{}
   return {};
 }
 function labelBack(){
   const {detail,editing}=currentScreen();
   back.hidden=!detail&&!editing;
   const text=editing?(detail?'Torna al programa':'Torna als torneigs'):detail&&!target?'Torna als torneigs':'Torna a l’app';
   back.setAttribute('aria-label',text);back.title=text;
 }
 back.onclick=()=>{
   const page=currentScreen();
   if(page.editing){page.doc.getElementById(page.doc.getElementById('canonical-editor')?.hidden===false?'canonical-close':'close')?.click();labelBack();return;}
   if(page.detail&&!target){frame.src=directory.href;return;}
   shell.close();
 };
 frame.addEventListener('load',()=>{
   observer?.disconnect();const doc=currentScreen().doc;
   if(doc){observer=new MutationObserver(labelBack);for(const id of ['setup','canonical-editor']){const el=doc.getElementById(id);if(el)observer.observe(el,{attributes:true,attributeFilter:['hidden']});}}
   labelBack();
 });
 labelBack();shell.setAttribute('aria-label',title+' de ZonaOK');
 shell.append(header,frame);document.body.append(shell);
 shell.addEventListener('close',()=>{observer?.disconnect();shell.remove();if(!chrome)restore?.focus({preventScroll:true});},{once:true});
 const chrome=tournamentChrome();
 if(chrome){tournamentAppView?.close(false);activateTournamentView(shell,{...chrome,focus:restore});shell.show();}
 else shell.showModal();
 return shell;
}
function mount(){
 const controls=document.querySelector('#zok-friendly-controls');if(!controls){void refreshPublic();return;}
 homeHost=document.querySelector('#home-cards');homeCount=document.querySelector('#home-count');homeStatus=document.querySelector('#zok-friendly-feedback');
 const menu=make('details','zok-friendly-menu'),plus=make('summary','','+');plus.setAttribute('aria-label','Afegeix a l’agenda');plus.title='Afegeix a l’agenda';
 const actions=make('div','zok-friendly-menu-actions');
 const directoryButton=(label,path,accent)=>{
   const b=button(label),icon=make('span');
   icon.style.cssText='display:inline-flex;vertical-align:-3px;margin-inline-end:7px;color:'+accent;
   icon.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+path+'</svg>';
   b.prepend(icon);return b;
 };
 const addIcon='<path d="M12 5v14M5 12h14"/>';
 const add=directoryButton('Partit amistós',addIcon,'#fbc252');
 const training=directoryButton('Entrenament',addIcon,'#fbc252');
 add.setAttribute('aria-label','Afegir partit amistós');
 training.setAttribute('aria-label','Afegir entrenament');
 add.onclick=()=>{menu.open=false;void openEditor();};
 training.onclick=()=>{menu.open=false;void openTraining();};
 const tournament=directoryButton('Torneigs','<path d="M8 3h8v8a4 4 0 0 1-8 0V3ZM8 5H4v3a3 3 0 0 0 4 3m8-6h4v3a3 3 0 0 1-4 3m-4 4v5m-4 1h8"/>','#fbc252');
 tournament.onclick=()=>{menu.open=false;openTournamentPanel(false,plus);};
 actions.append(add,training,tournament);
 if(inviteUI){
  const importInvite=directoryButton('Importa una invitació','<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>','#fbc252');
  importInvite.onclick=()=>{menu.open=false;inviteUI.paste();};actions.append(importInvite);
 }
 menu.append(plus,actions);controls.prepend(menu);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.open){menu.open=false;plus.focus();}});
 document.addEventListener('click',e=>{if(menu.open&&!menu.contains(e.target))menu.open=false;});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){void refreshPublic();void refreshEditorState();void syncPrivateEvents();}});
 paint();void refreshPublic();void syncPrivateEvents();if(!inviteUI?.handoff())maybeDraft();
}
function friendlyKeeperLog(rows,members,scope,id,name,now){
 const K=root.ZonaOKKeepers, pid=K?.playerKey(scope,id);
 if(!pid||!norm(name))return [];
 const entries=[];
 for(const r of rows){
   if(r.homeScore===null||r.date+'T'+r.time>now||!inPeriod(r,'season',now))continue;
   const picks=[];
   for(const [side,opp] of [['home','away'],['away','home']]){
     if(!matchesPlayerSide(r[side],members,scope))continue;
     const list=r.playerStats?.[side+'Keepers']||[];
     const matching=list.filter(p=>K.playerKey(scope,p.playerId)===pid&&norm(p.name)===norm(name));
     if(matching.length===1)picks.push({goals:matching[0].goals,partial:list.reduce((n,x)=>n+x.goals,0)<r[opp+'Score']});
     else if(!list.length){
      const recorded=(r.matchLog||[]).filter(e=>e.team===opp&&e.kind==='goal'&&e.keeper?.playerId);
      const mine=recorded.filter(e=>K.playerKey(scope,e.keeper.playerId)===pid&&norm(e.keeper.name)===norm(name));
      if(mine.length&&recorded.length<=r[opp+'Score'])picks.push({goals:mine.length,partial:recorded.length<r[opp+'Score']});
     }
   }
   if(picks.length===1)entries.push({id:r.id,date:r.date,...picks[0]});
 }
 return entries;
}
root.ZonaOKFriendlies={
 publicPrograms,trainingTypeChoices,trainingCategoryChoices,trainingTerritoryChoices,trainingFavoriteTypes,openTrainingDirectory,
 openDraftMatch:(record,save)=>openFriendlyLive(record,null,false,save),
 async keeperLog(members,scope,id,name){await refreshPublic();return friendlyKeeperLog(allMatchEntries(read().rows).filter(r=>r.tournament||!removedFriendly.has(r.id)),members,scope,id,name,localNow());},
 renderWeek(w,calendar,matchFilter=null){week=w;saveICS=calendar;homeMatchFilter=typeof matchFilter==='function'?matchFilter:null;paint();},
 renderResults(host,options){resultsView={host,...options};paint();},
 liveResultFixtures(){if(!showOrganizedEvents(root))return [];const now=localNow();return allMatchEntries(read().rows).filter(r=>r.tournament||!removedFriendly.has(r.id)).filter(r=>!!friendlyLiveState(r,now)).map(friendlyFixture);},
 clearClub(host){attached.delete(host);host.classList.remove('zok-friendly-present');},
 renderClub(host,options){attached.set(host,{kind:'club',...options});paint();},
 playerMatches(host,members,scope,before,upcoming,playerId){attached.set(host,{kind:'player',members,scope,before,upcoming,playerId});queueMicrotask(paint);}
};
root.addEventListener('zonaok:cataleg-torneigs-actualitzat',async()=>{
 const reader=await import('./zonaok-torneigs-publics.js?v=20261227-horta-feed1');
 await Promise.allSettled([publicRead,programsRead].filter(Boolean));
 reader.invalidateTournamentCatalogue();await refreshPublic();
});
root.addEventListener('focus',()=>{void refreshPublic();void refreshEditorState();void syncPrivateEvents();});
root.addEventListener('online',()=>void syncPrivateEvents());
void refreshEditorState();
root.setInterval(()=>{if(!document.hidden){void refreshPublic();void syncPrivateEvents();}},90000);
root.addEventListener('zonaok:jugadors-preferences',paint);
root.addEventListener('storage',e=>{if((e.key===GLOBAL_FEDERATION_KEY&&!root.ZonaOKFederacions)||e.key?.startsWith(TRAINING_NOTE_PREFIX)||e.key===FAVORITES_KEY||/^ZONAOK_(HE|WS)_JUGADORS_FAVORITS_V1$|^zonaok\.jugadors\.preferences\.v1$/.test(e.key||''))paint();else if(e.key===KEY||e.key===TRAIN_KEY||e.key===null){paint();void syncPrivateEvents();}});
root.addEventListener('zonaok:favorites-updated',paint);

root.addEventListener('pageshow',paint);
root.addEventListener('zonaok:federacio-canvi',paint);
root.addEventListener('hashchange',()=>{if(!inviteUI?.handoff())maybeDraft();});
root.addEventListener('storage',e=>{if(e.key===privateInvites?.storeKey)paint();});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(typeof window==='undefined'?null:window);





