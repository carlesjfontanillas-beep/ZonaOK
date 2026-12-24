/* Shared display/filter key. This does not alter match identities or disciplinary rules. */
const normalize=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const youth=[['ESCOLETA','ESCOLETA',0],['INICIACIO','INICIACIÓ',1],['PREBENJAMI','PREBENJAMÍ',2],['MINIFEM','MINIFEM',3],['BENJAMI','BENJAMÍ',4],['FEM 11','FEM 11',5],['ALEVI','ALEVÍ',6],['FEM 13','FEM 13',7],['INFANTIL','INFANTIL',8],['FEM 15','FEM 15',9],['JUVENIL','JUVENIL',10],['FEM 17','FEM 17',11],['JUNIOR','JÚNIOR',12],['FEM 19','FEM 19',13]];
export function alertCategory(fed,category,competition){
 const c=normalize(category),n=normalize(competition),name=String(category||competition||'').trim().toLocaleUpperCase('ca');
 for(const [k,label,age] of youth){
  const re=new RegExp('(?:^| )'+k+'(?: |$)');
  if(re.test(c)||re.test(n)){
   const tier=/\bPLATA BRONZE\b/.test(n)?'PLATA-BRONZE':/\bOR\b/.test(n)?'OR':/\bPLATA\b/.test(n)?'PLATA':/\bBRONZE\b/.test(n)?'BRONZE':'';
   return {label:label+(tier?' '+tier:''),age,tier:['OR','PLATA','PLATA-BRONZE','BRONZE',''].indexOf(tier)};
  }
 }
 if(/\bMASTER\b/.test(c+' '+n))return {label:'MÀSTER 50',age:26,tier:0};
 if(/\b(VETERANS?|LCV)\b/.test(c+' '+n))return {label:'VETERANS',age:25,tier:0};
 let label=(fed==='HC'&&c==='SENIOR'?String(competition).replace(/\s+GRUP\s+[A-Z0-9]+$/i,''):fed!=='HC'?String(competition||category):name).trim().toLocaleUpperCase('ca');
 if(fed==='HC'){
  const division=normalize(label).match(/^([123]) CATALANA( FEMENINA)?$/);
  if(division)label=division[1]+' CATALANA'+(division[2]||'');
  if(c==='ALTRES COMPETICIONS'&&/^FASES FINALS/.test(n))label='FASE FINAL · '+String(competition).toLocaleUpperCase('ca');
 }
 const normalized=normalize(label);
 const order=/^OK LIGA (MASCULINA|IBERDROLA)$/.test(normalized)?15:/^OK LIGA PLATA/.test(normalized)?16:/^OK LIGA BRONCE/.test(normalized)?17:/^NACIONAL/.test(normalized)?18:/^1 CATALANA/.test(normalized)?19:/^2 CATALANA/.test(normalized)?20:/^3 CATALANA/.test(normalized)?21:22;
 return {label,age:order,tier:0};
}
export function alertCategoryOptions(items){
 const unique=new Map();
 for(const x of items){const k=normalize(x.label);if(k&&!unique.has(k))unique.set(k,x)}
 return [...unique.values()].sort((a,b)=>a.age-b.age||a.tier-b.tier||a.label.localeCompare(b.label,'ca',{numeric:true,sensitivity:'base'})).map(x=>x.label);
}
