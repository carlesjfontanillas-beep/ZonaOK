#!/usr/bin/env node
'use strict';
// Build from the same immutable Pages snapshot and canonical ingest used by Jugadors.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),zlib=require('node:zlib');
const root=path.resolve(process.argv[2]||'.');
const source=name=>fs.readFileSync(path.join(root,name));
const masterRaw=source('imports/jugadors-master.json.gz'),fixturesRaw=source('zonaok-tots-partits.json');
let yearsRaw=Buffer.from('{}');try{yearsRaw=source('imports/jugadors-anys.json')}catch{}
const master=JSON.parse(zlib.gunzipSync(masterRaw)), catalog=JSON.parse(fixturesRaw), years=JSON.parse(yearsRaw);
if(!Array.isArray(catalog.matches)||!catalog.matches.length)throw Error('Missing season fixtures');
const window={}, ctx=vm.createContext({window,module:{exports:{}},fetch:async url=>{
 const file=new URL(String(url),'https://local.invalid/').pathname.slice(1);
 const clean=path.resolve(root,file);if(!clean.startsWith(root+path.sep))throw Error('Invalid local asset');
 return {ok:true,json:async()=>JSON.parse(fs.readFileSync(clean,'utf8'))};
},localStorage:{getItem:()=>null},location:{search:''},URL,URLSearchParams,document:{baseURI:'https://local.invalid/',readyState:'loading',getElementById:()=>null,addEventListener(){}},Event:class{}});
window.dispatchEvent=()=>{};
for(const p of ['jugadors-dades-prova.js','zonaok-federacions.js','jugadors-data.js'])vm.runInContext(String(source(p)),ctx,{filename:p});
const D=window.ZonaOKJugadors;
D.ingest(master,catalog,years.schema==='zonaok-jugadors-anys-v1'&&years.source==='FECAPA'?years.years:{});
if(!D.players.length||!D.memberships.length)throw Error('Empty player index');
const revision=crypto.createHash('sha256').update(masterRaw).update(fixturesRaw).update(yearsRaw).update(source('jugadors-data.js')).digest('hex').slice(0,20);
const out=path.join(root,'jugadors-blocs');fs.mkdirSync(out,{recursive:true});
const buckets=new Map(),fixtureGroups=new Map(),teams=[],teamMap=new Map();
// One official acta appearance per player/match. Conflicts for the same
// fixture are omitted, not counted twice. Store frequency and latest date
// so a combined HC/HE identity uses the mode over both sets of acts.
const shirtAppearances=new Map();
function addShirt(id,league,match,number,date){
 if(!/^(?:(?:HE|WS):)?[1-9]\d*$/.test(id)||!league||!match||!Number.isInteger(number)||number<0||number>999)return;
 const key=String(league)+'|'+String(match);
 if(!shirtAppearances.has(id))shirtAppearances.set(id,new Map());
 const games=shirtAppearances.get(id),old=games.get(key);
 if(old===null)return;
 const day=/^\d{4}-\d{2}-\d{2}$/.test(date||'')?date:'';
 if(old&&old[0]!==number){games.set(key,null);return;}
 games.set(key,[number,old&&old[1]>day?old[1]:day]);
}
function shirtCounts(){
 const result={};
 for(const [id,games] of shirtAppearances){
  const tally=new Map();
  for(const a of games.values()){
   if(!a)continue;const [number,date]=a,old=tally.get(number)||[number,0,''];
   old[1]++;if(date>old[2])old[2]=date;tally.set(number,old);
  }
  if(tally.size)result[id]=[...tally.values()].sort((a,b)=>a[0]-b[0]);
 }
 return result;
}
const index=D.players.map(p=>{
 const memberships=D.list(p.playerId);
 const refs=memberships.map(m=>{
  const team=[m.leagueId,m.teamFilterId,m.teamName,m.clubName,m.leagueName,m.groupName,m.seasonName,m.position||''];
  const key=JSON.stringify(team);
  if(!teamMap.has(key)){teamMap.set(key,teams.length);teams.push(team)}
  return teamMap.get(key);
 });
 const block=String(Number(p.playerId)%256).padStart(3,'0');
 if(!buckets.has(block))buckets.set(block,{});
 const appearances=D.matchesFor(p.playerId);
 for(const a of appearances)if(a.actaUrl&&['listed','played'].includes(a.participation))addShirt(p.playerId,a.leagueId,a.matchId,a.shirtNumber,a.fixture?.date);
 buckets.get(block)[p.playerId]=[p,memberships,appearances];
 return [p.playerId,p.name,p.birthYear??null,refs];
});
const keys=['iso','time','competition','groupName','leagueId','league','home','away','homeTeamId','awayTeamId','homeFilterId','awayFilterId','homeScore','awayScore','officialMatchId','matchId','status','friendly','isFriendly','actaState','scoreSource','scoreUpdatedAt','venue','round'];
for(const f of D.seasonFixtures){
 const group=String(f.leagueId||f.league||'').split(':')[0];if(!/^\d+$/.test(group))continue;
 const row=Object.fromEntries(keys.filter(k=>Object.hasOwn(f,k)).map(k=>[k,f[k]]));
 if(!fixtureGroups.has(group))fixtureGroups.set(group,[]);
 fixtureGroups.get(group).push(row);
 if(group==='5086') {
  if(!fixtureGroups.has('5046'))fixtureGroups.set('5046',[]);
  fixtureGroups.get('5046').push(row);
 }
}
function write(file,data){const bytes=JSON.stringify({revision,...data});fs.writeFileSync(path.join(out,file),bytes);fs.writeFileSync(path.join(out,file+'.gz'),zlib.gzipSync(bytes));}
for(const [k,players] of buckets)write('p-'+k+'.json',{players});
for(const [k,matches] of fixtureGroups)write('l-'+k+'.json',{matches});
write('index.json',{schema:'zonaok-jugadors-blocs-v1',seasonId:master.seasonId,teams,players:index,leagues:[...fixtureGroups.keys()]});
// Independent compact raw acta-card projection. Lookup is optional: if its
// additive transform fails, preserve the original sanctions projection.
for(const fed of ['hc','he']){
 const module=require('./zonaok_alerts_cards.cjs'),lookup={};
 try{
  let builder;
  if(fed==='hc'){
   let verifiedMaintenance=null;try{verifiedMaintenance=JSON.parse(source('imports/jugadors-maintenance-state.json'));}catch(e){console.warn('Actes HC: verificació de presència no disponible',e.message);}
   builder=sink=>module.build(master,catalog,sink,verifiedMaintenance);
  }
  else{
   const a=JSON.parse(source('esp/actes.json')),g=JSON.parse(source('esp/agenda.json')),r=JSON.parse(source('esp/resultats.json'));
   try{lookup.roster=JSON.parse(source('esp/jugadors-parcial.json'));}catch{}
   builder=sink=>module.buildHE(a,g,r,String(catalog.season),sink);
  }
  let cards;
  try{cards=builder(lookup);if(lookup.packet)write('cards-lookup-'+fed+'.json',lookup.packet);else throw Error('Lookup unavailable');}
  catch(e){console.warn('Selector '+fed+' no disponible:',e.message);for(const n of ['cards-lookup-'+fed+'.json','cards-lookup-'+fed+'.json.gz'])fs.rmSync(path.join(out,n),{force:true});if(!cards)cards=builder();}
  write('cards-'+fed+'.json',cards);console.log('Targetes '+fed.toUpperCase()+':',cards.matches.length,'partits');
 }catch(e){console.warn('Alertes '+fed+' no disponibles:',e.message);for(const n of ['cards-'+fed+'.json','cards-'+fed+'.json.gz','cards-lookup-'+fed+'.json','cards-lookup-'+fed+'.json.gz'])fs.rmSync(path.join(out,n),{force:true});}
}
console.log('Jugadors:',index.length,'· blocs:',buckets.size,'· lligues:',fixtureGroups.size);

function readRows(file){const p=JSON.parse(source(file));if(!Array.isArray(p.rows))throw Error('Invalid '+file);return p.rows;}
function writeFederation(prefix,players,data,rev){
 const rows=new Map();
 for(const p of players){
  const block=String(Number(p.playerId.split(':')[1])%64).padStart(2,'0');
  if(!rows.has(block))rows.set(block,{});
  rows.get(block)[p.playerId]=data(p);
 }
 for(const [block,values] of rows)write(prefix+'-'+block+'.json',{snapshot:rev,players:values});
 write(prefix+'-index.json',{schema:'zonaok-jugadors-federats-v1',snapshot:rev,players});
}
async function extra(){
 const F=window.ZonaOKFederacions;
 try{
  vm.runInContext(String(source('zonaok-rfep-preview.js')),ctx);
  const a=JSON.parse(source('esp/jugadors-parcial.json')),league=JSON.parse(source('esp/classificacions.json'));
  const detail=readRows('esp/fitxes-calculades.json'),byId=new Map();
  for(const row of detail){const id='HE:'+row.playerId;if(!byId.has(id))byId.set(id,[]);byId.get(id).push(row);
   for(const a of row.matches||[])if(a.listedOnActa===true&&a.source==='RFEP-acta')addShirt(id,row.leagueId,a.matchId,a.shirtNumber,a.iso);
  }
  const raw=ctx.module.exports.normalizePlayers(a,league,null);
  const players=raw.map(p=>({playerId:p.id,id:p.id,name:p.name,federation:'HE',memberships:p.memberships.map(m=>{
   const {matches,keeperMatches,...info}=m;
   return {...info,playerId:p.id,clubName:m.club,teamName:m.team,groupName:m.competition,leagueName:m.competition};
  })}));
  const rev=crypto.createHash('sha256').update(source('esp/fitxes-calculades.json')).update(source('esp/jugadors-parcial.json')).digest('hex').slice(0,20);
  if(players.length&&detail.length)writeFederation('he',players,p=>byId.get(p.playerId)||[],rev);
 }catch(e){console.warn('HE blocks unavailable:',e.message);}
 try{
  vm.runInContext(String(source('zonaok-ws-jugadors.js')),ctx);
  const roster=readRows('ws/jugadors-parcial.json'),stats=readRows('ws/estadistiques.json'),profiles=readRows('ws/fitxes.json');
  const players=ctx.module.exports.normalize(roster,stats,profiles);
  for(const f of ['agenda','resultats','actes'])readRows('ws/'+f+'.json');
  await Promise.all(['agenda','resultats','actes'].map(F.loadWS));
  const fixtures=F.wsRows(),apps=new Map(),normal=D.norm;
  for(const row of fixtures){
   for(const p of F.wsActa(row)?.report?.rows||[]){
    const id='WS:'+p.playerId;if(!apps.has(id))apps.set(id,[]);
    addShirt(id,row.leagueId,row.officialMatchId||row.matchId,p.shirtNumber,row.iso);
    apps.get(id).push({...p,...row,date:row.iso,opponent:p.side==='home'?row.away:row.home,matchId:row.officialMatchId,leagueId:row.leagueId});
   }
  }
  const rev=crypto.createHash('sha256');
  for(const f of ['agenda','resultats','actes','jugadors-parcial','estadistiques','fitxes'])rev.update(source('ws/'+f+'.json'));
  if(players.length&&fixtures.length)writeFederation('ws',players,p=>({
   matches:(apps.get(p.playerId)||[]).filter(a=>p.memberships.some(m=>a.leagueId==='WS:'+m.leagueId&&normal(a.teamName)===normal(m.teamName))),
   fixtures:fixtures.filter(r=>p.memberships.some(m=>r.leagueId==='WS:'+m.leagueId&&['home','away'].some(side=>r[side+'TeamId']&&m.teamId?String(r[side+'TeamId'])===String(m.teamId):normal(r[side])===normal(m.teamName))))
  }),rev.digest('hex').slice(0,20));
 }catch(e){console.warn('WS blocks unavailable:',e.message);}
}
extra().then(()=>{const players=shirtCounts();write('dorsals.json',{schema:'zonaok-dorsals-v1',players});console.log('Dorsals:',Object.keys(players).length);}).catch(e=>{console.error(e);process.exitCode=1;});
