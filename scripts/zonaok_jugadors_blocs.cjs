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
const window={}, ctx=vm.createContext({window,module:{exports:{}},localStorage:{getItem:()=>null},location:{search:''},URL,URLSearchParams,document:{readyState:'loading',getElementById:()=>null,addEventListener(){}},Event:class{}});
window.dispatchEvent=()=>{};
for(const p of ['jugadors-dades-prova.js','zonaok-federacions.js','jugadors-data.js'])vm.runInContext(String(source(p)),ctx,{filename:p});
const D=window.ZonaOKJugadors;
D.ingest(master,catalog,years.schema==='zonaok-jugadors-anys-v1'&&years.source==='FECAPA'?years.years:{});
if(!D.players.length||!D.memberships.length)throw Error('Empty player index');
const revision=crypto.createHash('sha256').update(masterRaw).update(fixturesRaw).update(yearsRaw).update(source('jugadors-data.js')).digest('hex').slice(0,20);
const out=path.join(root,'jugadors-blocs');fs.mkdirSync(out,{recursive:true});
const buckets=new Map(),fixtureGroups=new Map(),teams=[],teamMap=new Map();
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
 buckets.get(block)[p.playerId]=[p,memberships,D.matchesFor(p.playerId)];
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
console.log('Jugadors:',index.length,'· blocs:',buckets.size,'· lligues:',fixtureGroups.size);
