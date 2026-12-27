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
 const children=[],classes=new Set(),box={classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},replaceChildren:()=>{children.length=0;},append:(...v)=>children.push(...v)};
 const counter={textContent:''},state={value:initial},renders=[];
 const window={ZonaOKFriendlies:{trainingFavoriteTypes:()=>[],renderWeek(w,cal,matchFilter){
   const rows=personalTournamentRows(projected,'2026-12-27T22:28',state.value)
     .filter(r=>r.date>=w.start&&r.date<=w.end);
   renders.push({rows,matchFilter});
 }},ZonaOKFederacions:{mode:'all'}};
 const doc={getElementById:()=>({})};
 const ctx={window,document:doc,localStorage:{getItem:()=>JSON.stringify(state.value)},section:'home',trainingView:false,holdAgendaView:()=>false,chosenWeek:()=>({start:'2026-12-21',end:'2026-12-27'}),exportICS:()=>{},zonaokFavoriteState:()=>state.value,zonaokHomeFavorites:()=>({clubFavorites:[],teamFavorites:[],mode:'all'}),zonaokSetHomeFavoriteTitle:()=>{},zonaokConfigureFavoriteNav:()=>{},zonaokFavoriteTeamRows:()=>[],zonaokFavoriteClubRows:()=>[],favoriteHelpCard:(...v)=>({help:v}),mk:(tag,cls,message)=>({tag,cls,message,dataset:{}}),$$:s=>s==='#home-cards'?box:counter};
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
