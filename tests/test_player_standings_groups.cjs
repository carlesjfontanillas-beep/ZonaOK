const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {test}=require('node:test');
const src=fs.readFileSync(require.resolve('../jugadors.js'),'utf8');
const read=(a,b)=>{const start=src.indexOf(a),end=src.indexOf(b,start);assert.ok(start>=0&&end>start);return src.slice(start,end)};
const ctx={playerAgeCategory:()=>null};
vm.runInNewContext(read('function zokCategoryLabel(', 'function zokCategoryFamily(')+read('const ZONAOK_STANDINGS_DISPLAY_NAMES =', '// Classificacions del jugador:')+read('function playerStandingAge(', 'async function renderPlayerStandings(')+'; this.groups=playerStandingGroups;this.matches=playerStandingTeamMatches;',ctx);
const d=JSON.parse(fs.readFileSync(require.resolve('../zonaok-classificacions.json'))).competitions;
const member={leagueId:'4781',teamFilterId:'11143',teamName:'UNIÓ ESPORTIVA D´HORTA',leagueName:'3ª CATALANA',groupName:'3ª CATALANA'};
test('Grup C de Tercera Catalana a partir del codi oficial, no del nom genèric',()=>{
 const [g]=ctx.groups(d,[member]);assert.equal(g.id,'4781:3-catalana-grup-c');assert.equal(g.name,'3ª CATALANA GRUP C');
 const rows=g.group.standings.filter(r=>ctx.matches(r,g));assert.equal(rows.length,1);assert.equal(rows[0].teamId,'11143');
});
test('Cada equip amb ID únic dins de la lliga recupera la classificació corresponent',()=>{
 let checked=0;
 for(const [id,g] of Object.entries(d))for(const r of g.standings){
  if(!r.teamId)continue;
  const count=Object.values(d).filter(k=>k.leagueId===g.leagueId&&k.standings.some(row=>row.teamId===r.teamId)).length;
  if(count!==1)continue;
  const m={leagueId:g.leagueId,teamFilterId:r.teamId,teamName:r.team,groupName:'Categoria genèrica'};
  const [entry]=ctx.groups(d,[m]);assert.equal(entry.id,id);assert.ok(ctx.matches(r,entry));checked++;
 }
 assert.ok(checked>1000);
});
test('Evita grups ambigus, altres lligues i coincidències de nom amb un ID diferent',()=>{
 const make=(name,teamId,leagueId='4781')=>({leagueId,name,standings:[{team:member.teamName,teamId}]});
 const catalog={a:make('GRUP A','11143'),b:make('GRUP B','11143'),c:make('GRUP C','22222'),other:make('GRUP A','11143','4779')};
 assert.equal(ctx.groups(catalog,[member])[0].group,undefined);
 assert.equal(ctx.groups(catalog,[{...member,groupName:'GRUP B'}])[0].id,'b');
 assert.equal(ctx.groups({c:catalog.c,other:catalog.other},[member])[0].group,undefined);
 assert.equal(ctx.matches(catalog.c.standings[0],{id:'c',members:[member]}),false);
 const noId={leagueId:'4781',name:'GRUP F',standings:[{team:'UNIÓ ESPORTIVA D’HORTA'}]};
 assert.equal(ctx.groups({f:noId},[member])[0].id,'f');
});
test('La pestanya Classificacions renderitza el grup i ressalta l’equip',async()=>{
 const Totals=require('../zonaok-player-totals.js');
 const m={...member,seasonId:'41'};
 const acts=[{leagueId:'4781',teamFilterId:'11143',seasonId:'41',matchId:'1'}];
 const make=(tag,cls='',content='')=>({tag,cls,content,children:[],isConnected:true,append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},setAttribute(){}});
 const parent=make('root');
 Object.assign(ctx,{Totals,D:{list:()=>[m],matchesFor:()=>acts},root:parent,
  loadPlayerStandings:async()=>({catalog:d,capturedAt:'2026-12-25'}),
  el:make,btn:(label,action,cls)=>make('button',cls,label),
  window:{ZonaOKSetRankingLabel(){}}});
 vm.runInNewContext(read('function playerStandingsMemberships(', 'function playedTeamEntries(')+read('async function renderPlayerStandings(', 'const heKey=')+';this.render=renderPlayerStandings;',ctx);
 await ctx.render([m],'5',parent);
 const all=node=>[node,...node.children.flatMap(all)],nodes=all(parent);
 assert.ok(nodes.some(n=>n.tag==='h3'&&n.content==='3ª CATALANA GRUP C'));
 assert.equal(nodes.filter(n=>n.cls==='zok-jp-rank-current').length,1);
 assert.ok(!nodes.some(n=>String(n.content).includes('Classificació no disponible')));
});
