const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const Totals=require('../zonaok-player-totals.js');
const run=(master,catalog)=>{
 const w={dispatchEvent(){}},c={window:w,URL,URLSearchParams,location:{search:''},document:{getElementById(){return null},addEventListener(){}},Event:class{}};
 vm.createContext(c);
 for(const file of ['jugadors-dades-prova.js','jugadors-data.js'])vm.runInContext(fs.readFileSync(require.resolve('../'+file),'utf8'),c);
 w.ZonaOKJugadors.ingest(master,catalog);
 return w.ZonaOKJugadors;
};
const url=(l,m)=>'https://www.hoqueipatins.fecapa.cat/?liga='+l+'&vista=calendar&partido='+m;
const player={playerId:'5',name:'Jugador Exemple'},other={playerId:'6',name:'Un Altre'};
const member=(l,p)=>({playerId:p,leagueId:l,teamFilterId:'90',seasonId:'41',teamName:'Equip Exemple',groupName:'LCV MÀSTER 50'});
const samples=(o={})=>{
 const f={leagueId:'5086',matchId:'165555',iso:'2026-12-01',status:'FINAL',competition:'LCV MÀSTER 50',actaState:'available',actaUrl:url('5086','165555'),home:'Equip Exemple',away:'Rival',homeScore:1,awayScore:0,...o};
 const a={leagueId:'5086',matchId:'165555',playerId:'5',seasonId:'41',side:'home',position:'field',participation:'listed',actaUrl:url('5086','165555'),source:'FECAPA:acta_oficial',teamName:'Equip Exemple',stats:{goals:1}};
 return [f,a];
};
test('L’acta alimenta el grup canònic però conserva la clau federativa',()=>{
 const [f,a]=samples(), m={schema:'zonaok-jugadors-v1',source:'FECAPA',seasonId:'41',players:{'5':player},memberships:{a:member('5046','5')},matchAppearances:{a}};
 const ui=run(m,{matches:[f]});
 const [entry]=ui.matchesFor('5');
 assert.equal(entry.leagueId,'5086');
 assert.equal(entry.statsLeagueId,'5046');
 assert.equal(entry.actaUrl,a.actaUrl);
 assert.equal(Totals.totals(ui.list('5'),ui.list('5'),ui.matchesFor('5')).sp.goals,1);
});
test('Una acta verificada afegeix el vincle si hi ha equip inequívoc',()=>{
 const [f,a]=samples(),m={schema:'zonaok-jugadors-v1',source:'FECAPA',seasonId:'41',players:{'5':player,'6':other},memberships:{b:member('5046','6')},matchAppearances:{a,duplicate:a}};
 const ui=run(m,{matches:[f]});
 assert.equal(ui.list('5').length,1);
 assert.equal(ui.matchesFor('5').length,1);
 assert.equal(Totals.totals(ui.list('5'),ui.list('5'),ui.matchesFor('5')).sp.played,1);
 for(const changed of [{actaState:'pending'},{home:'Equip Diferent'},{status:'EN JOC'},{actaUrl:''}]){
  const [unverified]=samples(changed);
  const bad=run(m,{matches:[unverified]});
  assert.equal(bad.matchesFor('5').length,0);
 }
});
test('No es crea cap equip a partir del dorsal o d’un nom ambigu',()=>{
 const [f,a]=samples(),m={schema:'zonaok-jugadors-v1',source:'FECAPA',seasonId:'41',players:{'5':player,'6':other},memberships:{b:member('5046','6'),c:{...member('5046','6'),teamFilterId:'91'}},matchAppearances:{a:{...a,shirtNumber:90}}};
 const ui=run(m,{matches:[f]});
 assert.equal(ui.list('5').length,0);
 assert.equal(ui.matchesFor('5').length,0);
});
