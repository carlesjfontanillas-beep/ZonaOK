'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {runInNewContext}=require('node:vm');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
const read=f=>JSON.parse(fs.readFileSync(require.resolve('../'+f),'utf8'));
const {tournamentProjection,personalTournamentRows}=require('../zonaok-amistosos.js');
const teams=[{programId:'patins-de-gel-4x4-caldes-2026',categoryId:'alevi',teamName:'La Picadinha'}];
const projected=tournamentProjection(read('zonaok-torneigs-publics.json').tournaments);
function harness(initial={}){
 const children=[],classes=new Set(),box={children,classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},replaceChildren:(...v)=>{children.splice(0,children.length,...v);},append:(...v)=>children.push(...v)};
 const counter={textContent:''},state={value:initial},renders=[];
 const window={ZonaOKFriendlies:{trainingFavoriteTypes:()=>[],renderWeek(w,cal,matchFilter){
   const rows=personalTournamentRows(projected,'2026-12-27T22:28',state.value)
     .filter(r=>r.date>=w.start&&r.date<=w.end);
   renders.push({rows,matchFilter});
 }},ZonaOKFederacions:{mode:'all'}};
 const doc={getElementById:()=>({})};
 const ctx={window,document:doc,zokVisorPage:0,zonaokVisorSchedule:()=>{},localStorage:{getItem:()=>JSON.stringify(state.value)},section:'home',trainingView:false,holdAgendaView:()=>false,chosenWeek:()=>({start:'2026-12-21',end:'2026-12-27'}),exportICS:()=>{},zonaokFavoriteState:()=>state.value,zonaokHomeFavorites:()=>({clubFavorites:[],teamFavorites:[],mode:'all'}),zonaokSetHomeFavoriteTitle:()=>{},zonaokConfigureFavoriteNav:()=>{},zonaokFavoriteTeamRows:()=>[],zonaokFavoriteClubRows:()=>[],favoriteHelpCard:(...v)=>({help:v}),mk:(tag,cls,message)=>({tag,cls,message,dataset:{}}),$$:s=>s==='#home-cards'?box:counter};
 const main=html.slice(html.indexOf("let lastHomeFavoriteSnapshot="),html.indexOf("function emptyResults("));
 const restore=html.slice(html.indexOf("function refreshRestoredFavorites("),html.indexOf("window.addEventListener('pageshow',refreshRestoredFavorites"));
 runInNewContext(main+restore+';this.api={renderHome,refreshRestoredFavorites};',ctx);
 return {state,children,classes,renders,api:ctx.api};
}
test('favorit exclusiu de torneig obre Inici sense avisos de clubs/equips buits',()=>{
 const h=harness({programs:teams});h.api.renderHome();
 assert.equal(h.classes.has('zok-home-no-favorites'),false);
 assert.equal(h.children.some(x=>x.help),false);
 assert.equal(h.renders[0].rows.length,5);
});
test('en tornar a l’Inici restaurat, només repinta si els favorits han canviat',()=>{
 const h=harness({programs:[]});h.api.renderHome();assert.equal(h.renders.length,1);
 h.state.value={programs:teams};h.api.refreshRestoredFavorites();
 assert.equal(h.renders.length,2);assert.equal(h.renders[1].rows.length,5);
 h.api.refreshRestoredFavorites();assert.equal(h.renders.length,2);
});

test('Una còpia local antiga no mou ni amaga els cinc partits públics de La Picadinha',()=>{
 const programs=read('zonaok-torneigs-publics.json').tournaments;
 const prefs={clubs:['BARÇA','CP SANT CELONI'],programs:teams};
 const visible=rows=>personalTournamentRows(rows,'2026-12-28T12:45',prefs)
  .filter(r=>r.tournament?.id===teams[0].programId&&r.date>='2026-12-21'&&r.date<='2026-12-27');
 const first=visible(tournamentProjection(programs));
 assert.equal(first.length,5);
 const stale=first.map(r=>({...r,date:'2027-01-03',time:'19:00',home:{name:'Còpia antiga local',category:'Aleví',scope:'HC'},away:{name:'Còpia antiga visitant',category:'Aleví',scope:'HC'}}));
 const after=visible(tournamentProjection(programs,[],stale));
 assert.deepEqual(after.map(r=>[r.id,r.date,r.time,r.home.name,r.away.name,r.homeScore,r.awayScore]),
                 first.map(r=>[r.id,r.date,r.time,r.home.name,r.away.name,r.homeScore,r.awayScore]));
 const changedOnlyDate=first.map(r=>({...r,date:'2027-01-03'}));
 assert.equal(visible(tournamentProjection(programs,[],changedOnlyDate)).length,5);
});

test('una càrrega tardana del catàleg no desfà la selecció de torneigs d’una altra pàgina',()=>{
 const source=fs.readFileSync(require.resolve('../favorits.js'),'utf8');
 const save=source.slice(source.indexOf('  function save('),source.indexOf('  function competitionName('));
 let persisted={clubs:['BARÇA'],programs:teams};
 const ctx={selected:{clubs:['BARÇA','CP SANT CELONI'],programs:[]},STORAGE_KEY:'favorites',localStorage:{getItem:()=>JSON.stringify(persisted),setItem:(_,v)=>{persisted=JSON.parse(v)}},sessionStorage:{setItem(){}},location:{protocol:'https:'},nodes:{status:{}},renderCount(){},readSelection:()=>JSON.parse(JSON.stringify(persisted)),window:{dispatchEvent(){}},CustomEvent:function(){},Date};
 runInNewContext(save+';this.save=save;',ctx);
 ctx.save();assert.deepEqual(persisted.programs,teams);assert.equal(persisted.clubs.length,2);
 ctx.selected.programs=[];ctx.save({editPrograms:true});assert.deepEqual(persisted.programs,[]);
 // Do not resurrect a deliberate removal when a previously opened view
 // finishes fetching its catalogue/club crests.
 ctx.selected.programs=teams;ctx.save();assert.deepEqual(persisted.programs,[]);
});
