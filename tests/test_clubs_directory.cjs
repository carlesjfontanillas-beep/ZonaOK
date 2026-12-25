const vm=require('vm'),fs=require('fs'),assert=require('assert/strict');
class Elem {
 constructor(tag='div',id=''){this.tagName=tag.toUpperCase();this.id=id;this.children=[];this.dataset={};this.style={};this.attrs={};this.listeners={};this.hidden=false;this.value='';this._text='';this.className=''}
 append(...xs){for(const x of xs){if(x){x.parent=this;this.children.push(x)}}}
 replaceChildren(...xs){this.children=[];this._text='';this.append(...xs)}
 setAttribute(k,v){this.attrs[k]=String(v)}
 getAttribute(k){return this.attrs[k]}
 addEventListener(k,f){(this.listeners[k]??=[]).push(f)}
 emit(k){for(const f of this.listeners[k]||[])f({target:this})}
 click(){this.emit('click')}
 focus(){}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
 get textContent(){return this._text+this.children.map(x=>x.textContent).join('')}
 set textContent(v){this._text=String(v);this.children=[]}
 get firstChild(){return this.children[0]}
 querySelectorAll(q){const key=q==='[data-view]'?'view':q==='[data-map-fed]'?'mapFed':null;return key?this.children.filter(x=>x.dataset[key]):[]}
}
const ids={};for(const id of ['clubs-grid','clubs-overview','clubs-detail','clubs-title','clubs-back','clubs-search','clubs-status','clubs-map-panel','clubs-map-status','clubs-map-results','clubs-map-tabs','clubs-fit','clubs-clear'])ids[id]=new Elem('div',id);
const root=new Elem();const vGrid=new Elem('button'),vMap=new Elem('button');vGrid.dataset.view='grid';vMap.dataset.view='map';root.append(vGrid,vMap);const tabs={};for(const f of ['HC','HE','WS']){tabs[f]=new Elem('button');tabs[f].dataset.mapFed=f;root.append(tabs[f]);}
const rows=JSON.parse(fs.readFileSync(process.argv[2]||'zonaok-clubs.json')).clubs;
const doc={querySelector:q=>root,getElementById:id=>ids[id],createElement:t=>new Elem(t),createElementNS:(ns,t)=>new Elem(t),documentElement:{dataset:{}},head:new Elem('head')};
const location={href:'https://example.test/ZonaOK/clubs.html'};
const handlers={};let currentMap=null;const tile={on(){return this},addTo(){return this}};
const window={L:{map(){currentMap={markers:[],views:[],setView(...a){this.views.push(a);return this},fitBounds(...a){this.views.push(a);return this},invalidateSize(){},remove(){this.removed=true}};return currentMap},tileLayer(url,options){assert.equal(url,'https://tile.openstreetmap.org/{z}/{x}/{y}.png');assert.match(options.attribution,/OpenStreetMap/);return tile},layerGroup(){return {addTo(m){this._map=m;return this},clearLayers(){this._map.markers=[]},addLayer(m){this._map.markers.push(m)}}},divIcon(o){return o},marker(lat,options){return {lat,options,bindPopup(el){this.pop=el;return this}}}},scrollTo(){},addEventListener(k,f){(handlers[k]??=[]).push(f)},ZonaOKFederacions:{mode:'all'},scrollY:0};
const history={state:null,stack:[],pushState(s,t,u){this.stack.push(location.href);this.replaceState(s,t,u)},replaceState(s,t,u){this.state=s;location.href=String(u)},back(){location.href=this.stack.pop()||'https://example.test/ZonaOK/clubs.html';for(const f of handlers.popstate||[])f()}};
const ctx={document:doc,window,history,location,URL,Intl,Number,Boolean,String,Array,Set,Map,console,fetch:async()=>({ok:true,json:async()=>({schema:'zonaok-clubs-v1',clubs:rows})}),requestAnimationFrame:fn=>fn(),setTimeout,clearTimeout};
vm.runInNewContext(fs.readFileSync('zonaok-clubs.js','utf8'),ctx);
const flush=()=>new Promise(r=>setImmediate(r));
(async()=>{
 await flush();
 const groupKeys=new Set(rows.map(r=>r.canonicalId||r.federation+':'+r.id));
 assert.equal(ids['clubs-grid'].children.length,groupKeys.size);
 const barca=rows.filter(x=>x.name==='BARÇA');
 if(barca.length>1)assert.equal(new Set(barca.map(x=>x.canonicalId)).size,1,'Barça must be unified');
 const target=rows.find(x=>x.federation==='HC'&&x.name.includes('SANT CELONI'));
 assert(target);
 const targetId=target.canonicalId||target.federation+':'+target.id;
 ids['clubs-search'].value='sant celoni';ids['clubs-search'].emit('input');
 assert(ids['clubs-grid'].children.some(x=>x.dataset.clubId===targetId));
 assert(ids['clubs-grid'].children.length<groupKeys.size);assert.equal(ids['clubs-clear'].hidden,false);ids['clubs-clear'].click();assert.equal(ids['clubs-search'].value,'');assert.equal(ids['clubs-clear'].hidden,true);assert.equal(ids['clubs-grid'].children.length,groupKeys.size);ids['clubs-search'].value='sant celoni';ids['clubs-search'].emit('input');
 const card=ids['clubs-grid'].children.find(x=>x.dataset.clubId===targetId);card.click();
 assert.equal(ids['clubs-overview'].hidden,true);assert.match(ids['clubs-detail'].textContent,/SANT CELONI/);assert.match(location.href,/club=/);
 assert.match(ids['clubs-detail'].textContent,/PISTA/);
 ids['clubs-back'].click();assert.equal(ids['clubs-overview'].hidden,false);
 assert(ids['clubs-grid'].children.some(x=>x.dataset.clubId===targetId));
 ids['clubs-search'].value='';ids['clubs-search'].emit('input');
 vMap.click();await flush();
 function expected(f){
   const keys=new Set(rows.filter(r=>r.federation===f).map(r=>r.canonicalId||r.federation+':'+r.id));
   const seen=new Set(), co=new Set();let n=0;
   for(const r of rows.filter(r=>keys.has(r.canonicalId||r.federation+':'+r.id)))for(const v of (r.venues||[])){
    if(!Number.isFinite(v.lat)||!Number.isFinite(v.lon)||/seu social|oficina|oficina administrativa|sede social/i.test(v.locationType||v.kind||''))continue;
    const k=(r.canonicalId||r.federation+':'+r.id)+'|'+(v.id||v.venueId||v.name+'|'+(v.location||v.venueLocation||v.address||''));
    if(seen.has(k))continue;seen.add(k);n++;co.add(v.lat.toFixed(5)+','+v.lon.toFixed(5));
   }
   return [n,co.size,keys.size]
 }
 for(const fed of ['HC','HE','WS']){
  tabs[fed].click();await flush();
  const [n,pins]=expected(fed);
  assert.equal(currentMap.markers.length,pins);
  assert(ids['clubs-map-status'].textContent.includes(n+' pistes al mapa'));
  if(pins){const c=currentMap.markers[0].pop.children[0];c.click();assert.equal(ids['clubs-detail'].hidden,false);assert(ids['clubs-detail'].textContent.includes(c._text));ids['clubs-back'].click();await flush()}
 }
 window.ZonaOKFederacions.mode='esp';for(const f of handlers['zonaok:federacio-canvi']||[])f();await flush();
 assert.equal(ids['clubs-map-tabs'].hidden,true);
 assert.equal(currentMap.markers.length,expected('HE')[1]);
 vGrid.click();assert.equal(ids['clubs-grid'].children.length,expected('HE')[2]);
 assert(currentMap.removed);
 console.log('PASS unified directory, search, details, browser back, three maps, all verified piste pins, federation filter, map cleanup');
})().catch(e=>{console.error(e);process.exit(1)});
