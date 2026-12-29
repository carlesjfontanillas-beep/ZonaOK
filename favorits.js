/* Favorits ZonaOK · seleccions independents sobre els catàlegs ja publicats. */
(() => {
  'use strict';
  const STORAGE_KEY = 'ZONAOK_FAVORITS_V1';
  const GROUPS = [
    ['clubs', 'Clubs'],
    ['teams', 'Equips'],
    ['categories', 'Categories'],
    ['competitions', 'Competicions']
  ];
  const norm = value => String(value ?? '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim().toUpperCase();
  const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ');
  const sorted = values => [...new Set(values.map(clean).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'ca', {sensitivity: 'base'}));
  const programIdValid=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,59}$/i.test(v);
  const categoryIdValid=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(v);
  function programSelection(values){
    const byProgram=new Map();
    for(const entry of Array.isArray(values)?values:[]){
      if(!programIdValid(entry?.programId)||entry.categoryId!==null&&!categoryIdValid(entry.categoryId))continue;
      const teamName=typeof entry.teamName==='string'?clean(entry.teamName).slice(0,120):'';
      const {programId,categoryId}=entry;
      if(!byProgram.has(programId))byProgram.set(programId,{whole:false,categories:new Map()});
      const p=byProgram.get(programId);
      if(categoryId===null){p.whole=true;p.categories.clear();continue;}
      if(p.whole)continue;
      if(!p.categories.has(categoryId))p.categories.set(categoryId,{whole:false,teams:new Map()});
      const c=p.categories.get(categoryId);
      if(!teamName){c.whole=true;c.teams.clear();}
      else if(!c.whole)c.teams.set(norm(teamName),teamName);
    }
    return [...byProgram].flatMap(([programId,p])=>p.whole?[{programId,categoryId:null}]:
      [...p.categories].flatMap(([categoryId,c])=>c.whole?[{programId,categoryId}]:
        [...c.teams.values()].map(teamName=>({programId,categoryId,teamName}))));
  }
  const trainingTypes=()=>window.ZonaOKFriendlies?.trainingTypeChoices?.()||[];
  const trainingSelection=value=>window.ZonaOKFriendlies?.trainingFavoriteTypes?.(value)??(Array.isArray(value?.trainingTypes)?value.trainingTypes.filter(x=>typeof x==='string'):[]);
  const emptySelection = () => ({...Object.fromEntries(GROUPS.map(([key]) => [key, []])), teamNames: {}, clubLogoUrls: {}, teamLogoUrls: {}, clubColors: {}, teamColors: {}, teamLeagueIds: {}, playerIds: {}, programs:[], trainingTypes:[]});
  const nodes = {
    status: document.getElementById('favorites-status'),
    count: document.getElementById('favorites-count'),
    groups: document.getElementById('favorites-groups'),
    clear: document.getElementById('favorites-clear'),
    scope: document.getElementById('favorites-scope-toggle'),
    scopeAll: document.getElementById('favorites-scope-all'),
    scopeNote: document.getElementById('favorites-scope-note')
  };
  const catalogOnly = !nodes.groups && !!document.getElementById('zok-push-settings');
  let catalog = {clubs: [], teams: [], categories: [], competitions: [], teamRecords: [], agendaRows: [], clubLogos: {}, clubNameLookup: new Map()};
  let fullCatalog=null;
  const emptyCatalog=catalog;
  const catalogsEarly=new Map(),clubsRequest=new Map();
  let standingsRequest=null,catalogFailed=false,playersActivated=false,hcStarted=false;
  const persistentPlayerSection=document.getElementById('jugadors-favorits');
  const federationMode=()=>window.ZonaOKFederacions?.mode||'all';
  function categoryInMode(value,mode=federationMode()){
    const F=window.ZonaOKFederacions;
    if(F?.hiddenCompetition?.(value))return false;
    if(mode==='all')return true;
    const ws=F?.isWSName?.(value)??/^WSE\b/i.test(clean(value));
    const he=F?.isState?.(value)??/^(?:OK\s+LIGA|IBERDROLA)\b/i.test(clean(value));
    return mode==='ws'?ws:mode==='esp'?he&&!ws:!he&&!ws;
  }
  function teamInMode(id,mode=federationMode()){
    if(mode==='all')return true;
    const [scope,...parts]=String(id).split('|');
    const exact={HC:'cat',HE:'esp',WS:'ws'}[scope.toUpperCase()];
    return exact?exact===mode:categoryInMode(parts.slice(1).join('|'),mode);
  }
  function deadline(promise,limit=7000){
    let timer;
    return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Font sense resposta')),limit);})]).finally(()=>clearTimeout(timer));
  }
  const fallbackClubResolver=()=>record=>clean(record?.club||'');
  let selected = readSelection();
  let showAllOptions = new URLSearchParams(location.search).get('zokQuickPick')==='teams';

  function readSelection() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {...(value&&typeof value==='object'&&!Array.isArray(value)?value:{}),...Object.fromEntries(GROUPS.map(([key]) => [key,
        Array.isArray(value[key]) ? value[key].map(clean).filter(Boolean) : []])),
        teamNames: value.teamNames && typeof value.teamNames === 'object' ? value.teamNames : {},
        clubLogoUrls: value.clubLogoUrls && typeof value.clubLogoUrls === 'object' ? value.clubLogoUrls : {},
        teamLogoUrls: value.teamLogoUrls && typeof value.teamLogoUrls === 'object' ? value.teamLogoUrls : {},
        clubColors: value.clubColors && typeof value.clubColors === 'object' ? value.clubColors : {},
        teamColors: value.teamColors && typeof value.teamColors === 'object' ? value.teamColors : {},
        teamLeagueIds: value.teamLeagueIds && typeof value.teamLeagueIds === 'object' ? value.teamLeagueIds : {},
        playerIds: value.playerIds && typeof value.playerIds === 'object' ? value.playerIds : {},
        programs:programSelection(value.programs), trainingTypes:trainingSelection(value)};
    } catch (_) {
      return emptySelection();
    }
  }
  function save({editPrograms=false,editTrainings=false}={}) {
    try {
      // Catalogue/crest/player updates may finish after another document
      // changed the tournament preferences. Only an explicit tournament
      // selection or Clear action can write that field from this view.
      const latest=readSelection();
      if(!editPrograms)selected.programs=latest.programs;
      if(!editTrainings)selected.trainingTypes=latest.trainingTypes;
      const serialized = JSON.stringify(selected);
      const changed = localStorage.getItem(STORAGE_KEY) !== serialized;
      localStorage.setItem(STORAGE_KEY, serialized);
      if (localStorage.getItem(STORAGE_KEY) !== serialized) throw new Error('Storage verification failed');
      // Inici reads the saved selections directly. Do not interrupt this
      // transition with a background app-shell navigation on iOS.
      if(changed)try{sessionStorage.setItem('zok.favorites.saved-at.v1',String(Date.now()));}catch{}
      nodes.status.textContent = location.protocol === 'file:'
        ? 'Desades a la previsualització local. Safari pot no compartir-les amb Inici; prova l’adreça web de ZonaOK.'
        : 'Seleccions desades en aquest navegador.';
    } catch (_) {
      nodes.status.textContent = 'No s’han pogut desar les seleccions en aquest navegador.';
    }
    renderCount();
    window.dispatchEvent(new CustomEvent('zonaok:favorites-updated'));
  }
  function competitionName(value) {
    // Preserva els nivells i grups que formen part del nom FECAPA.
    return clean(value);
  }
  function teamKey(team, category) {
    return ['team', team, category].map(norm).join('|');
  }
  function shortTeamName(value) {
    const name = norm(value);
    return clean(value);
  }
  const isVenue = name => /^(?:PAVELLO|POLIESPORTIU|PISTA\s+\d|MUNICIPAL D ESPORTS)/.test(norm(name));
  const clubCatalog = () => import('./zonaok-club-catalog.mjs?v=20261215-club-id1');
  function hcStandings(){
    if(!standingsRequest)standingsRequest=fetch('zonaok-classificacions.json',{cache:'no-cache'}).then(r=>r.ok?r.json():{}).catch(()=>({}));
    return standingsRequest;
  }
  async function primeClubs(mode){
    if(fullCatalog)return;
    const F=window.ZonaOKFederacions;
    const modes=mode==='all'?['cat','esp','ws']:[mode];
    await Promise.allSettled(modes.map(which=>{
      if(!clubsRequest.has(which))clubsRequest.set(which,(async()=>{
        const [packet,{makeClubResolver}]=await Promise.all([
          deadline(which==='esp'?F?.load?.('classificacions'):which==='ws'?F?.loadWS?.('classificacions'):hcStandings()),deadline(clubCatalog()).catch(()=>({makeClubResolver:fallbackClubResolver}))
        ]);
        if(fullCatalog)return;
        const groups=which==='ws'?F?.wsStandings():packet?.competitions||packet?.leagues;
        const records=Object.values(groups||{}).flatMap(g=>(Array.isArray(g.standings)?g.standings:[]).filter(r=>r?.team&&!isVenue(r.team)).map(r=>({team:r.team,category:g.name||g.category,competition:g.competition||g.name,leagueId:g.leagueId})));
        if(!records.length)return;
        const logos=which==='cat'?Object.fromEntries(Object.values(groups||{}).flatMap(g=>(Array.isArray(g.standings)?g.standings:[]).filter(r=>r?.team&&/\/fecapa\/images\/logos_clubes\//i.test(String(r.teamLogo||''))).map(r=>[r.team,r.teamLogo]))):{};
        // Standings independently provide clubs, teams and competitions.
        catalogsEarly.set(which,assembleCatalog([],{competitions:groups},logos,makeClubResolver));
        if(federationMode()===which||federationMode()==='all'){
          render();
          if(!catalogFailed&&nodes.status)nodes.status.textContent='Carregant la resta d’opcions…';
        }
      })().catch(()=>{}));
      return clubsRequest.get(which);
    }));
  }
  function progressiveCatalog(){
    const mode=federationMode();
    const sources=mode==='all'?[...catalogsEarly.values()]:[catalogsEarly.get(mode)].filter(Boolean);
    const records=[...new Map(sources.flatMap(c=>c.teamRecords).map(r=>[r.key,r])).values()];
    const clubs=sorted([...sources.flatMap(c=>c.clubs),...(mode==='all'?selected.clubs:[])]);
    const clubNameLookup=new Map([...clubs.map(c=>[norm(c),c]),...sources.flatMap(c=>[...c.clubNameLookup])]);
    return {...emptyCatalog,clubs,clubNameLookup,teamRecords:records,
      teams:[...new Map(sources.flatMap(c=>c.teams).map(t=>[t.id,t])).values()],
      categories:sorted(sources.flatMap(c=>c.categories)),competitions:sorted(sources.flatMap(c=>c.competitions)),
      clubLogos:Object.assign({},...sources.map(c=>c.clubLogos))};
  }
  function activatePlayers(){
    playersActivated=true;
    const mode=federationMode();
    if((mode==='all'||mode==='cat')&&!hcStarted){
      const refresh=window.ZonaOKRefreshPlayers;
      if(typeof refresh==='function'){hcStarted=true;void Promise.resolve(refresh()).then(ok=>{if(!ok)hcStarted=false},()=>{hcStarted=false});}
    }
    window.dispatchEvent(new Event('zonaok:favorites-load-player-catalog'));
  }
  const afterPaint=handler=>requestAnimationFrame(()=>requestAnimationFrame(handler));
  function assembleCatalog(agenda, classifications, clubLogos = {}, makeClubResolver) {
    const teamRecords = new Map();
    const categories = [];
    const competitions = [];
    const entries = classifications && typeof classifications === 'object'
      ? Object.values(classifications.competitions || classifications.leagues || {}) : [];
    const classificationByKey = new Map();
    const classificationByName = new Map();
    for (const item of entries) {
      if (!item || typeof item !== 'object') continue;
      const exactName = clean(item.name || item.category || item.competition);
      const league = clean(item.leagueId);
      const descriptor = {category: exactName, competition: clean(item.competition) || exactName};
      if (exactName) {
        if (league) classificationByKey.set(`${norm(league)}|${norm(exactName)}`, descriptor);
        const nameKey = norm(exactName);
        if (!classificationByName.has(nameKey)) classificationByName.set(nameKey, descriptor);
        else classificationByName.set(nameKey, null);
      }
    }
    const addTeam = (team, category, competition, leagueId, clubCode) => {
      team = clean(team);
      if (!team || isVenue(team)) return;
      category = clean(category) || competitionName(competition);
      competition = clean(competition) || competitionName(category);
      const key = teamKey(team, category);
      const record = {key, team, category, competition, leagueId: clean(leagueId), clubCode: clean(clubCode)};
      const previous = teamRecords.get(key);
      teamRecords.set(key, previous ? {...previous, ...record, clubCode: record.clubCode || previous.clubCode} : record);
      categories.push(category);
      competitions.push(competition);
    };

    for (const row of agenda) {
      if (!row || typeof row !== 'object') continue;
      const exactName = clean(row.competition || row.category || row.categoria);
      const leagueId = clean(row.leagueId || row.league || '');
      const descriptor = classificationByKey.get(`${norm(leagueId)}|${norm(exactName)}`) ||
        classificationByName.get(norm(exactName));
      const category = descriptor?.category || exactName;
      const competition = descriptor?.competition || exactName;
      addTeam(row.home, category, competition, leagueId, row.homeClub);
      addTeam(row.away, category, competition, leagueId, row.awayClub);
    }

    for (const item of entries) {
      if (!item || typeof item !== 'object') continue;
      const category = clean(item.name || item.category || item.competition);
      const competition = clean(item.competition) || category;
      for (const row of Array.isArray(item.standings) ? item.standings : []) {
        addTeam(row && row.team, category, competition, item.leagueId || '', '');
      }
      categories.push(category);
      competitions.push(competition);
    }

    const records = [...teamRecords.values()];
    const resolveClub = makeClubResolver(records, clubLogos);
    const enrichedRecords = records.map(record => ({...record, club: resolveClub(record)}));
    const result = {
      clubs: sorted(enrichedRecords.map(record => record.club)),
      teams: enrichedRecords.sort((a, b) => a.team.localeCompare(b.team, 'ca', {sensitivity: 'base'}) ||
        a.category.localeCompare(b.category, 'ca', {sensitivity: 'base'})).map(record => ({
          id: record.key,
          label: record.category ? `${record.category} · ${shortTeamName(record.team)}` : shortTeamName(record.team),
          club: record.club
        })),
      categories: sorted(categories),
      competitions: sorted(competitions),
      teamRecords: enrichedRecords,
      agendaRows: agenda,
      clubLogos: clubLogos && typeof clubLogos === 'object' ? clubLogos : {}
    };
    const clubsByName = new Map(result.clubs.map(club => [norm(club), club]));
    result.clubNameLookup=new Map(clubsByName);
    for(const record of enrichedRecords)if(record.club&&!result.clubNameLookup.has(norm(record.team)))result.clubNameLookup.set(norm(record.team),record.club);
    for(const name of Object.keys(clubLogos||{})){
      const canonical=clubsByName.get(norm(resolveClub({team:name})));
      if(canonical&&!result.clubNameLookup.has(norm(name)))result.clubNameLookup.set(norm(name),canonical);
    }
    return result;
  }
  function buildCatalog(agenda,classifications,clubLogos={},makeClubResolver,partial=false){
    catalog=assembleCatalog(agenda,classifications,clubLogos,makeClubResolver);
    if(!catalog.teamRecords.length)throw Error('Cap equip disponible en el catàleg');
    if(catalogOnly){fullCatalog=catalog;window.dispatchEvent(new CustomEvent('zonaok:push-catalog-ready'));return;}
    if(partial){fullCatalog=catalog;render();return;}
    const clubsByName=new Map(catalog.clubs.map(club=>[norm(club),club]));
    const resolveClub=makeClubResolver(catalog.teamRecords,clubLogos);
    const clubAliases = new Map(), migratedClubs = [];
    for (const oldClub of selected.clubs || []) {
      const canonical = catalog.clubNameLookup.get(norm(oldClub)) || clubsByName.get(norm(resolveClub({team: oldClub})));
      if (canonical) { clubAliases.set(oldClub, canonical); migratedClubs.push(canonical); }
      else migratedClubs.push(oldClub);
    }
    const migrateClubMap = source => {
      const result = {...(source || {})};
      for (const [oldClub, canonical] of clubAliases) {
        if (oldClub === canonical) continue;
        if (!result[canonical] && result[oldClub]) result[canonical] = result[oldClub];
        delete result[oldClub];
      }
      return result;
    };
    const migratedLogoMap = migrateClubMap(selected.clubLogoUrls);
    for (const [name,url] of Object.entries(clubLogos || {})) {
      const canonical = catalog.clubNameLookup.get(norm(name));
      if (canonical && migratedClubs.includes(canonical) && /\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(String(url||''))) migratedLogoMap[canonical] = url;
    }
    const favoriteClubSet = new Set(migratedClubs);
    const favoriteClubLogos = Object.fromEntries(Object.entries(migratedLogoMap).filter(([club]) => favoriteClubSet.has(club)));
    selected = {...selected,...Object.fromEntries(GROUPS.map(([key]) => {
      const values = key === 'clubs' ? [...new Set(migratedClubs)] : selected[key];
      return [key, values];
    })), teamNames: selected.teamNames || {}, clubLogoUrls: favoriteClubLogos, teamLogoUrls: selected.teamLogoUrls||{}, clubColors: migrateClubMap(selected.clubColors), teamColors: selected.teamColors || {}, teamLeagueIds: {...(selected.teamLeagueIds||{}), ...Object.fromEntries(selected.teams.map(id=>{const record=catalog.teamRecords.find(item=>item.key===id);return [id,record?.leagueId||selected.teamLeagueIds?.[id]||'']}))}, playerIds: selected.playerIds || {},programs:programSelection(selected.programs)};
    fullCatalog=catalog;
    save();
    render();
  }
  function projectCatalog(source,mode){
    if(!source||mode==='all')return source;
    const F=window.ZonaOKFederacions;
    const records=source.teamRecords.filter(r=>teamInMode(r.key,mode)&&!F?.hiddenCompetition?.(r.category));
    const ids=new Set(records.map(r=>r.key)),clubs=sorted(records.map(r=>r.club)),clubSet=new Set(clubs);
    return {...source,teamRecords:records,clubs,teams:source.teams.filter(o=>ids.has(o.id)),categories:sorted(records.map(r=>r.category)),competitions:sorted(records.map(r=>r.competition)),clubNameLookup:new Map([...(source.clubNameLookup||new Map())].filter(([,club])=>clubSet.has(club))),agendaRows:source.agendaRows.filter(r=>F?.allowRow?.(r,mode)!==false)};
  }
  function scopedOptions(key, matchingClubs = new Set()) {
    if (key === 'clubs') return catalog.clubs;
    if (showAllOptions) return catalog[key];

    let records = catalog.teamRecords;
    const activeClubs = selected.clubs.filter(club => catalog.clubs.includes(club));
    const matches = activeClubs.filter(club => matchingClubs.has(norm(club)));
    let clubSearchScope = matches.length > 0;

    if (activeClubs.length) {
      const allowed = new Set(clubSearchScope ? matches : activeClubs);
      records = records.filter(record => allowed.has(record.club));
    } else if (matchingClubs.size) {
      records = records.filter(record => matchingClubs.has(norm(record.club)));
      clubSearchScope = records.length > 0;
    }

    if (key === 'teams') {
      const available = new Set(records.map(record => record.key));
      return catalog.teams.filter(option => available.has(option.id));
    }
    if (key === 'categories') return sorted(records.map(record => record.category));
    if (key === 'competitions') {
      if (!clubSearchScope) {
        const selectedTeams = new Set(selected.teams);
        const selectedCategories = new Set(selected.categories.map(norm));
        const selectedCompetitions = new Set(selected.competitions.map(norm));
        if (selectedTeams.size || selectedCategories.size || selectedCompetitions.size) {
          records = records.filter(record =>
            selectedTeams.has(record.key) ||
            selectedCategories.has(norm(record.category)) ||
            selectedCompetitions.has(norm(record.competition)));
        }
      }
      return sorted(records.map(record => record.competition));
    }
    return catalog[key];
  }
  function keepSavedOptions(key,options){
    const byId=new Map(options.map(x=>[optionId(x),x]));
    const mode=federationMode();
    for(const id of selected[key]||[]){
      if(byId.has(id))continue;
      if(key==='clubs'){
        if(mode==='all'||catalog.clubs.includes(id))byId.set(id,id);
      }else if(key==='teams'&&teamInMode(id,mode)){
        const [,name,...category]=id.split('|');
        if(!name||!category.length)continue;
        const known=catalog.teams.find(x=>x.id===id);
        const wanted=teamKey(name,category.join('|')),prefix=id.split('|')[0].toUpperCase();
        const mappedMode={HC:'cat',HE:'esp',WS:'ws'}[prefix];
        const equivalent=catalog.teamRecords.filter(record=>teamKey(record.team,record.category)===wanted&&(!mappedMode||categoryInMode(record.category,mappedMode)));
        const linked=equivalent.length===1?catalog.teams.find(x=>x.id===equivalent[0].key):null;
        if(!known&&linked&&!selected.teams.includes(linked.id))byId.delete(linked.id);
        byId.set(id,known||(linked?{...linked,id,leagueId:equivalent[0].leagueId}:{id,label:[category.join('|'),shortTeamName(name)].filter(Boolean).join(' · '),club:'',unavailable:true}));
      }
    }
    return [...byId.values()];
  }
  function optionId(option) {
    return typeof option === 'string' ? option : option.id;
  }
  function optionLabel(option) {
    return typeof option === 'string' ? option : option.label;
  }
  // Read-only catalog shared with push settings. Never expose personal aliases as team labels.
  window.ZonaOKPushFavoriteCatalog = () => {
    const view=projectCatalog(fullCatalog||catalog,federationMode());
    return {clubs:[...view.clubs],teams:view.teams.map(option=>({id:option.id,label:option.label})),categories:[...view.categories],competitions:[...view.competitions]};
  };
  window.ZonaOKPushWSLeagueIds = () => Object.fromEntries(
    (fullCatalog || catalog).teamRecords
      .filter(record => /^WS:(339|342|351|352)$/.test(record.leagueId))
      .map(record => [record.key, record.leagueId])
  );
  function optionMatchesSearch(key, option, label, query, matchingClubs) {
    if (!query || norm(label).includes(query)) return true;
    if (!matchingClubs.size) return false;
    const clubMatches = record => matchingClubs.has(norm(record.club));
    if (key === 'clubs') return matchingClubs.has(norm(option));
    if (key === 'teams') return matchingClubs.has(norm(option.club));
    if (key === 'categories') return catalog.teamRecords.some(record =>
      norm(record.category) === norm(option) && clubMatches(record));
    if (key === 'competitions') return catalog.teamRecords.some(record =>
      norm(record.competition) === norm(option) && clubMatches(record));
    return false;
  }
  // A single visual group; retain the existing preference fields.
  const categoryKey = value => norm(value).replace(/\bFASE\s*(\d+)\b/g,'FASE $1');
  const categoryFamily = value => clean(value)
    .replace(/\s+(?:GRUP|GRUPO)\s+[A-Z0-9]+$/i,'')
    .replace(/\b(OR|PLATA|BRONZE|BRONCE)\s+\d+$/i,'$1')
    .replace(/\b(PB[- ]INICIACI[ÓO]|PREBENJAM[IÍ]|BENJAM[IÍ])\s+\d+$/i,'$1')
    .replace(/\bFASE\s*(\d+)\b/gi,'FASE $1').trim();
  const categorySort=(a,b)=>a.localeCompare(b,'ca',{numeric:true,sensitivity:'base'});
  function hierarchy(values, selection){
    const marked=new Set([...selection.categories,...selection.competitions].map(categoryKey));
    const groups=new Map();
    for(const raw of values){
      const label=clean(raw);if(!label)continue;
      const family=categoryFamily(label),fk=categoryKey(family),key=categoryKey(label);
      if(!groups.has(fk))groups.set(fk,{label:family,key:fk,children:new Map()});
      if(key!==fk&&!groups.get(fk).children.has(key))groups.get(fk).children.set(key,label);
    }
    const selectedGroup=g=>marked.has(g.key)||[...g.children.keys()].some(k=>marked.has(k));
    return [...groups.values()].sort((a,b)=>Number(selectedGroup(b))-Number(selectedGroup(a))||categorySort(a.label,b.label)).map(g=>({
      label:g.label,key:g.key,checked:marked.has(g.key),
      children:[...g.children.entries()].sort((a,b)=>Number(marked.has(b[0]))-Number(marked.has(a[0]))||categorySort(a[1],b[1])).map(([key,label])=>({key,label,checked:marked.has(key)}))
    }));
  }
  function toggleCategory(selection,option,isFamily,checked){
    const key=categoryKey(option.label);
    for(const field of ['categories','competitions'])selection[field]=selection[field].filter(value=>categoryKey(value)!==key);
    if(checked)selection[isFamily?'competitions':'categories'].push(option.label);
  }
  let categorySearch='';
  const boxSearch={clubs:'',teams:''};
  function clearSearchAfterSelection(){
    boxSearch.clubs='';boxSearch.teams='';categorySearch='';
    if(document.activeElement?.classList.contains('zok-favorite-category-search'))document.activeElement.blur();
  }
  window.addEventListener('zonaok:favorites-selection-added',()=>{if(!nodes.groups)return;clearSearchAfterSelection();render();});
  function renderCategoryGroup(matchingClubs,globalQuery){
    const section=document.createElement('section');section.className='zok-favorite-group';
    const heading=document.createElement('h2');heading.textContent='Competició/Categories';
    const amount=document.createElement('small');heading.append(amount);section.append(heading);
    const input=document.createElement('input');input.type='search';input.className='zok-favorite-category-search';
    input.placeholder='Cerca competicions o grups…';input.setAttribute('aria-label','Cerca competicions o grups');input.autocomplete='off';input.value=categorySearch;section.append(input);
    const list=document.createElement('div');list.className='zok-favorite-list zok-favorite-category-list';section.append(list);
    const scoped=scopedOptions('categories',matchingClubs);
    const inMode=value=>categoryInMode(value);
    const groups=hierarchy([...scoped,...selected.categories.filter(inMode),...selected.competitions.filter(inMode)],selected);
    const clubScopedKeys=new Set(scoped.map(categoryKey));
    const shown=groups.filter(g=>!globalQuery||g.key.includes(globalQuery)||g.children.some(c=>c.key.includes(globalQuery))||matchingClubs.size&&
      (clubScopedKeys.has(g.key)||g.children.some(c=>clubScopedKeys.has(c.key)))||g.checked||g.children.some(c=>c.checked));
    const total=groups.reduce((sum,g)=>sum+1+g.children.length,0);
    const selectedCount=groups.reduce((sum,g)=>sum+Number(g.checked)+g.children.filter(c=>c.checked).length,0);
    amount.textContent=selectedCount+' / '+total;
    function rowFor(option,isFamily){
      const row=document.createElement('label');row.className='zok-favorite-option '+(isFamily?'zok-favorite-category-family':'zok-favorite-category-child');
      const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=option.checked;
      checkbox.addEventListener('change',()=>{toggleCategory(selected,option,isFamily,checkbox.checked);if(checkbox.checked)clearSearchAfterSelection();save();render();});
      const label=document.createElement('span');label.className='zok-favorite-option-label';label.textContent=option.label;
      row.append(checkbox,label);return row;
    }
    function draw(){
      const q=categoryKey(categorySearch);
      const fragment=document.createDocumentFragment();
      for(const family of shown){
        const familyMatches=!q||family.key.includes(q);
        const children=family.children.filter(c=>familyMatches||c.key.includes(q));
        if(!familyMatches&&!children.length)continue;
        fragment.append(rowFor(family,true));
        for(const child of children)fragment.append(rowFor(child,false));
      }
      if(!fragment.childNodes.length){const empty=document.createElement('p');empty.className='zok-favorite-empty';empty.textContent='No hi ha competicions o grups que coincideixin.';fragment.append(empty);}
      list.replaceChildren(fragment);
    }
    input.addEventListener('input',()=>{categorySearch=input.value;draw();});
    section.addEventListener('zonaok:favorite-fold-open',draw,{once:true});return section;
  }
  function renderCount() {
    const mode=federationMode(),inMode=value=>categoryInMode(value,mode);
    const count = (mode==='all'?selected.clubs.length:selected.clubs.filter(c=>catalog.clubs.includes(c)).length)+(mode==='all'?selected.teams.length:selected.teams.filter(id=>teamInMode(id,mode)).length)+new Set([...selected.categories,...selected.competitions].filter(inMode).map(categoryKey)).size+programSelection(selected.programs).length+(mode==='all'?trainingSelection(selected).length:0);
    nodes.count.textContent = `${count} ${count === 1 ? 'seleccionat' : 'seleccionats'}`;
  }
  function programCategoryAge(c){
    const label=norm(c.label).toLowerCase();
    if(/\b(veterans?|masters?|lcv)\b/.test(label))return 40;
    const age=label.match(/\b(?:u|sub|fem(?:eni|enina)?)[ ]*(\d{1,2})\b/);
    if(age&&+age[1]>=4&&+age[1]<=28)return +age[1];
    if(/\b(escoleta|escola)\b/.test(label))return 5;
    if(/\biniciacio\b/.test(label))return 6;
    if(/\b(pre ?benjami|minifem)\b/.test(label))return 8;
    if(/\bbenjami\b/.test(label))return 10;
    if(/\balevi\b/.test(label))return 12;
    if(/\binfantil\b/.test(label))return 14;
    if(/\bjuvenil\b/.test(label))return 16;
    if(/\bjunior\b/.test(label))return 18;
    if(/\b(senior|ok (lliga|liga)|nacional catalana|[123]a catalana)\b/.test(label))return 30;
    return 99;
  }
  let programSection=null;
  let programCatalog=null,programCatalogFailed=false,programRequest=null;
  function showPrograms(){
    let state=programSection;
    if(!state){
      const section=document.createElement('section'),heading=document.createElement('h2'),count=document.createElement('small'),list=document.createElement('div');
      heading.textContent='Torneigs';
      heading.append(count);section.className='zok-favorite-group zok-favorite-program-group';
      list.className='zok-favorite-program-list';
      section.append(heading,list);
      state=programSection={section,count,list};
    }
    const {section,count,list}=state;
    const available=(programCatalog||[]).slice().sort((a,b)=>b.startDate.localeCompare(a.startDate)||b.endDate.localeCompare(a.endDate)||a.name.localeCompare(b.name,'ca',{sensitivity:'base'}));
    const marked=programSelection(selected.programs);
    const missingFavorites=new Set(marked.filter(x=>!available.some(p=>p.id===x.programId)).map(x=>x.programId));
    count.textContent=`${available.filter(p=>marked.some(x=>x.programId===p.id)).length} / ${available.length}`;
    const open=new Set([...list.querySelectorAll('details[open]')].map(d=>d.dataset.openKey));
    list.replaceChildren();
    if(!available.length){
      const empty=document.createElement('p');empty.className='zok-favorite-empty';
      empty.textContent=programCatalog===null&&!programCatalogFailed?'Carregant programes públics…':programCatalogFailed?'Ara no es poden consultar els programes públics. Les seleccions desades es conserven.':'No hi ha programes públics disponibles.';
      list.append(empty);if(missingFavorites.size){const note=document.createElement('p');note.className='zok-favorite-empty';note.textContent='Les seleccions de torneigs desades es conserven.';list.append(note);}return section;
    }
    if(missingFavorites.size){const note=document.createElement('p');note.className='zok-favorite-empty';note.textContent='Alguns torneigs desats no estan disponibles ara. Les seleccions es conserven.';list.append(note);}
    for(const p of available){
      const picks=marked.filter(x=>x.programId===p.id),whole=picks.some(x=>x.categoryId===null);
      const details=document.createElement('details'),label=document.createElement('summary'),head=document.createElement('span'),name=document.createElement('strong'),meta=document.createElement('span'),badge=document.createElement('small');
      details.className='zok-favorite-program';details.dataset.programKind=p.kind;details.dataset.programId=p.id;details.dataset.openKey=p.id;details.open=open.has(p.id);
      name.textContent=p.name;badge.textContent=whole?'Tot':picks.length?`${picks.length} seleccionat${picks.length===1?'':'s'}`:'';
      head.className='zok-favorite-program-head';meta.className='zok-favorite-program-meta';
      const dates=document.createElement('span'),place=document.createElement('span');
      dates.className='zok-favorite-program-date';place.className='zok-favorite-program-place';
      const format=date=>date.split('-').reverse().join('/');
      dates.textContent=p.startDate?(p.endDate&&p.endDate!==p.startDate?format(p.startDate)+' – '+format(p.endDate):format(p.startDate)):'Data per confirmar';
      place.textContent=p.location||'Ubicació per confirmar';
      meta.append(dates,place);head.append(name,meta);
      label.append(head,badge);details.append(label);
      const body=document.createElement('div');body.className='zok-favorite-program-options';
      function checkbox(categoryId,title,teamName=''){
        const row=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span');
        const teamKey=norm(teamName);
        input.type='checkbox';
        input.checked=picks.some(x=>x.categoryId===categoryId&&norm(x.teamName)===teamKey);
        input.disabled=categoryId!==null&&whole;
        input.dataset.categoryId=categoryId??'';input.dataset.teamName=teamName;
        input.setAttribute('aria-label',title+' · '+p.name+(teamName?' · '+p.categories.find(c=>c.id===categoryId)?.label:''));
        input.addEventListener('change',()=>{
          selected.programs=readSelection().programs;
          const retained=selected.programs.filter(x=>{
            if(x.programId!==p.id)return true;
            if(categoryId===null||x.categoryId===null)return false;
            if(x.categoryId!==categoryId)return true;
            if(!teamName||!x.teamName)return false;
            return norm(x.teamName)!==teamKey;
          });
          const next={programId:p.id,categoryId,...(teamName?{teamName}:{})};
          selected.programs=programSelection([...retained,...(input.checked?[next]:[])]);
          save({editPrograms:true});showPrograms();
          [...list.querySelectorAll('details[data-program-id]')].find(e=>e.dataset.programId===p.id)?.querySelectorAll('input').forEach(e=>{
            if(e.dataset.categoryId===(categoryId??'')&&e.dataset.teamName===teamName)e.focus({preventScroll:true});
          });
        });
        text.textContent=teamName?title.toLocaleUpperCase('ca'):title;if(teamName)text.classList.add('zok-team-display-name');row.append(input,text);return row;
      }
      body.append(checkbox(null,'Tot el torneig'));
      for(const c of p.categories.slice().sort((a,b)=>programCategoryAge(a)-programCategoryAge(b))){
        const scope=picks.filter(x=>x.categoryId===c.id),all=scope.some(x=>!x.teamName);
        const category=document.createElement('details'),summary=document.createElement('summary'),title=document.createElement('span'),status=document.createElement('small');
        category.className='zok-favorite-program-category';category.dataset.openKey=p.id+'|'+c.id;category.open=open.has(category.dataset.openKey);
        title.textContent=c.label;status.textContent=whole||all?'Tota':scope.length?`${scope.length} equip${scope.length===1?'':'s'}`:'';
        summary.append(title,status);category.append(summary);
        const teams=document.createElement('div');teams.className='zok-favorite-program-teams';
        teams.append(checkbox(c.id,'Tota la categoria'));
        const options=sorted([...c.teams,...scope.map(x=>x.teamName).filter(Boolean)]);
        for(const t of options)teams.append(checkbox(c.id,t,t));
        if(!options.length){const pending=document.createElement('small');pending.className='zok-favorite-empty';pending.textContent='Equips pendents de publicar.';teams.append(pending);}
        category.append(teams);body.append(category);
      }
      details.append(body);list.append(details);
    }
    return section;
  }
  function programDay(value){
    if(typeof value!=='string'||!/^20\d\d-\d\d-\d\d$/.test(value))return '';
    const d=new Date(value+'T00:00:00Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value?value:'';
  }
  function loadPrograms(){
    if(programRequest)return programRequest;
    const catalog=window.ZonaOKFriendlies?.publicPrograms;
    if(!catalog){programCatalogFailed=true;showPrograms();return;}
    programRequest=Promise.resolve().then(()=>catalog()).then(rows=>{
      if(!Array.isArray(rows))throw Error('Catàleg no disponible');
      programCatalog=[...new Map(rows.filter(p=>programIdValid(p?.id)&&typeof p.name==='string').map(p=>[p.id,p])).values()].map(p=>({...p,startDate:programDay(p.startDate)||programDay(p.endDate),endDate:programDay(p.endDate),location:clean(p.location).slice(0,180),categories:(Array.isArray(p.categories)?p.categories:[]).filter(c=>categoryIdValid(c?.id)&&typeof c.label==='string').map(c=>({...c,teams:sorted((Array.isArray(c.teams)?c.teams:[]).filter(t=>typeof t==='string'&&t.trim()&&!t.startsWith('@')).map(t=>t.slice(0,120))) }))}));
      programCatalogFailed=false;
    }).catch(()=>{programCatalogFailed=true;}).finally(()=>{programRequest=null;showPrograms();});
    return programRequest;
  }
  const openTrainingTypes=new Set(),openCampuses=new Set();
  let campusCatalog=null,campusRequest=null,campusPartial=false;
  function loadCampusFavorites(){
    if(campusRequest)return campusRequest;
    const source=window.ZonaOKFriendlies?.publicCampusFavorites;
    if(!source){campusCatalog=[];campusPartial=true;return;}
    campusRequest=Promise.resolve().then(source).then(result=>{
      campusCatalog=result.campuses;campusPartial=result.partial;
    }).catch(()=>{campusPartial=true;if(campusCatalog===null)campusCatalog=[];}).finally(()=>{
      campusRequest=null;
      // Preserve current selections and all open accordions on a late response.
      selected=readSelection();render();
    });
    return campusRequest;
  }
  function showTrainingTypes(){
    const section=document.createElement('section'), heading=document.createElement('h2'), count=document.createElement('small'),list=document.createElement('div');
    section.className='zok-favorite-group';section.id='zok-training-favorites';
    heading.textContent='Entrenaments';heading.append(count);list.className='zok-favorite-list';
    const choices=trainingTypes(), categories=window.ZonaOKFriendlies?.trainingCategoryChoices?.()||[], marked=new Set(trainingSelection(selected)), checks=new Map();
    const makeCheck=(label,id)=>{
      const row=document.createElement('label'),input=document.createElement('input'),name=document.createElement('span');
      row.className='zok-favorite-option';input.type='checkbox';input.dataset.trainingChoice=id;
      name.className='zok-favorite-option-label';name.textContent=label;row.append(input,name);
      return {row,input,name};
    };
    const allCheck=makeCheck('Tots els entrenaments','all'),all=allCheck.input;
    all.id='zok-training-favorites-all';allCheck.name.style.fontWeight='700';
    list.append(allCheck.row);
    const key=(type,id)=>type+'|'+id;
    const groupKeys=type=>categories.map(c=>key(type,c.id));
    const territories=type=>window.ZonaOKFriendlies?.trainingTerritoryChoices?.(type)||[];
    const regionKey=(type,id)=>type+'|territory-exclude:'+id;
    const regionKeys=type=>territories(type).map(c=>regionKey(type,c.id));
    const resetType=type=>{marked.delete(type);for(const k of groupKeys(type))marked.delete(k);};
    const api=window.ZonaOKFriendlies;
    const campusGroups=campusCatalog||[];
    const campusChecks=[];
    const getCampusChoice=g=>c=>api.campusChoiceKey(g.scope,g.id,c);
    const clearCampusGroup=(g,dimension='all')=>{for(const k of [...marked]){const v=api.campusChoiceInfo?.(k);if(v&&v.scope===g.scope&&v.id===g.id&&(dimension==='all'||(dimension==='dates')===v.choice.startsWith('day-')))marked.delete(k);}};
    const clearAllCampus=()=>{resetType('Campus');for(const k of [...marked])if(api.campusChoiceInfo?.(k))marked.delete(k);};
    const campusCategorySelected=(g,id)=>api.campusCategoryFollowed({type:'Campus',campusId:g.id},id,[...marked],g.scope);
    const resetCampusChoice=(g,ids)=>{clearCampusGroup(g,'categories');const key=getCampusChoice(g);if(!ids.length)marked.add(key('none'));else if(ids.length===g.categories.length)marked.add(key('all'));else for(const id of ids)marked.add(key(id));};
    const campusHasCategory=g=>g.categories.some(c=>campusCategorySelected(g,c.id));
    const campusDateSelected=(g,date)=>campusHasCategory(g)&&api.campusDateFollowed({type:'Campus',campusId:g.id},date,[...marked],g.scope);
    const resetCampusDates=(g,dates)=>{clearCampusGroup(g,'dates');const key=getCampusChoice(g);if(!dates.length)marked.add(key('day-none'));else if(dates.length!==g.dates.length)for(const d of dates)marked.add(key('day-'+d));};
    const campusTotal=()=>campusGroups.filter(g=>g.dates.some(d=>campusDateSelected(g,d))).length;
    const sync=()=>{
      let any=0,whole=0;
      for(const [type,{input,children,status,regionChecks,regionAll}] of checks){
        const full=marked.has(type),num=groupKeys(type).filter(k=>marked.has(k)).length;
        const excluded=regionKeys(type).filter(k=>marked.has(k)).length,regionCount=regionChecks.size-excluded;
        if(type==='Campus'){
          const total=campusTotal(),hasSaved=[...marked].some(k=>api.campusChoiceInfo?.(k)?.choice!=='none'&&api.campusChoiceInfo?.(k));
          const enabled=full||num>0||hasSaved||total>0;
          const complete=campusGroups.every(g=>g.categories.every(c=>campusCategorySelected(g,c.id))&&g.dates.every(d=>campusDateSelected(g,d)));
          const override=[...marked].some(k=>api.campusChoiceInfo?.(k)?.choice==='none');
          input.checked=campusGroups.length?complete&&enabled:full&&!override;
          input.indeterminate=enabled&&!input.checked;
          if(enabled)any++;if(full&&complete&&!override)whole++;
          status.textContent=campusGroups.length?total+'/'+campusGroups.length:enabled?'Desat':'';
          for(const {g,control,rows,dateRows,dateAll,badge} of campusChecks){
            const n=g.categories.filter(c=>campusCategorySelected(g,c.id)).length,d=g.dates.filter(x=>campusDateSelected(g,x)).length;
            control.checked=n===g.categories.length&&d===g.dates.length;control.indeterminate=d>0&&!control.checked;
            badge.textContent=(g.scope==='l'?'Privat · ':'')+d+'/'+g.dates.length+' dies';
            for(const [id,el] of rows)el.checked=campusCategorySelected(g,id);
            for(const [date,el] of dateRows)el.checked=campusDateSelected(g,date);
            dateAll.checked=d>0&&d===g.dates.length;dateAll.indeterminate=d>0&&!dateAll.checked;
          }
          continue;
        }
        const enabled=full||num>0,allRegions=excluded===0;
        if(enabled)any++;if(full&&allRegions)whole++;
        input.checked=full&&allRegions;input.indeterminate=enabled&&!input.checked;
        status.textContent=enabled?(full?(allRegions?'Totes':regionCount+'/'+regionChecks.size+' terr.'):num+'/'+categories.length+(allRegions?'':' · '+regionCount+'/'+regionChecks.size)):'';
        for(const [id,child] of children)child.checked=full||marked.has(key(type,id));
        for(const [id,child] of regionChecks)child.checked=!marked.has(regionKey(type,id));
        if(regionAll){regionAll.checked=allRegions;regionAll.indeterminate=!allRegions&&regionCount>0;}
      }
      count.textContent=any+' / '+choices.length;all.checked=choices.length>0&&whole===choices.length;
      all.indeterminate=any>0&&!all.checked;all.disabled=!choices.length;
    };
    const commit=()=>{selected.trainingTypes=trainingSelection({trainingTypes:[...marked]});sync();save({editTrainings:true});};
    all.addEventListener('change',()=>{marked.clear();if(all.checked)for(const choice of choices)marked.add(choice.id);commit();});
    for(const choice of choices){
      const type=choice.id,parent=makeCheck(choice.label,type),wrap=document.createElement('div'),line=document.createElement('div'),expand=document.createElement('button'),status=document.createElement('small'),body=document.createElement('div'),children=new Map();
      wrap.className='zok-training-favorite-type';line.className='zok-training-favorite-line';body.className='zok-training-favorite-categories';
      expand.type='button';expand.className='zok-training-favorite-expand';expand.setAttribute('aria-label','Categories · '+choice.label);
      const caret=document.createElement('span');caret.setAttribute('aria-hidden','true');expand.append(status,caret);
      const display=()=>{const open=openTrainingTypes.has(type);body.hidden=!open;expand.setAttribute('aria-expanded',String(open));caret.textContent=open?'⌃':'⌄';};
      expand.addEventListener('click',()=>{if(openTrainingTypes.has(type))openTrainingTypes.delete(type);else {openTrainingTypes.add(type);if(type==='Campus'&&campusCatalog===null)void loadCampusFavorites();}display();});
      parent.input.addEventListener('change',()=>{
        if(type==='Campus'){
          const checked=parent.input.checked;clearAllCampus();
          if(checked)marked.add(type);else for(const g of campusGroups)if(g.scope==='l')marked.add(getCampusChoice(g)('none'));
        }else{resetType(type);for(const k of regionKeys(type))marked.delete(k);if(parent.input.checked)marked.add(type);}
        commit();
      });
      const regionChecks=new Map();let regionAll=null;
      if(territories(type).length){
        const block=document.createElement('div'),title=document.createElement('strong'),grid=document.createElement('div');
        block.className='zok-training-territory-block';title.textContent='Territorials';title.className='zok-training-territory-heading';
        grid.className='zok-training-territory-grid';
        const master=makeCheck('Totes les territorials',type+'|territory-all');regionAll=master.input;
        regionAll.setAttribute('aria-label',choice.label+' · Totes les territorials');
        regionAll.addEventListener('change',()=>{for(const k of regionKeys(type)){if(regionAll.checked)marked.delete(k);else marked.add(k);}commit();});
        for(const t of territories(type)){
          const child=makeCheck(t.label,regionKey(type,t.id));regionChecks.set(t.id,child.input);
          child.input.setAttribute('aria-label',choice.label+' · Territorial '+t.label);
          child.input.addEventListener('change',()=>{const k=regionKey(type,t.id);if(child.input.checked){marked.delete(k);if(!marked.has(type)&&!groupKeys(type).some(x=>marked.has(x)))marked.add(type);}else marked.add(k);commit();});
          grid.append(child.row);
        }
        block.append(title,master.row,grid);body.append(block);
        const categoryTitle=document.createElement('strong');categoryTitle.className='zok-training-territory-heading';categoryTitle.textContent='Categories';body.append(categoryTitle);
      }
      if(type==='Campus'){
        expand.setAttribute('aria-label','Campus disponibles');
        if(campusCatalog===null||campusPartial||!campusGroups.length){
          const note=document.createElement('p');note.className='zok-favorite-empty';
          note.textContent=campusCatalog===null?'Carregant campus…':campusPartial?'Catàleg parcial. Les seleccions desades es conserven.':'Encara no hi ha campus.';
          body.append(note);
        }
        for(const g of campusGroups){
          const groupId=g.scope+':'+g.id,wrap=document.createElement('div'),line=document.createElement('div'),detail=document.createElement('div'),expandCampus=document.createElement('button'),badge=document.createElement('small'),caret=document.createElement('span');
          const whole=makeCheck(g.name,getCampusChoice(g)('all')),rows=new Map(),dateRows=new Map();
          wrap.className='zok-training-campus-group';line.className='zok-training-favorite-line';detail.className='zok-training-favorite-categories';
          whole.input.setAttribute('aria-label',g.name+(g.scope==='l'?' · Privat':''));
          whole.name.style.fontWeight='700';
          const format=d=>d.split('-').reverse().join('/');
          whole.row.title=format(g.startDate)+(g.endDate===g.startDate?'':' – '+format(g.endDate));
          expandCampus.type='button';expandCampus.className='zok-training-favorite-expand';expandCampus.setAttribute('aria-label','Categories i dies · '+g.name);
          caret.setAttribute('aria-hidden','true');expandCampus.append(badge,caret);
          const toggle=()=>{detail.hidden=!openCampuses.has(groupId);expandCampus.setAttribute('aria-expanded',String(!detail.hidden));caret.textContent=detail.hidden?'⌄':'⌃';};
          expandCampus.addEventListener('click',()=>{if(openCampuses.has(groupId))openCampuses.delete(groupId);else openCampuses.add(groupId);toggle();});
          whole.input.addEventListener('change',()=>{clearCampusGroup(g);resetCampusChoice(g,whole.input.checked?g.categories.map(c=>c.id):[]);commit();});
          if(g.categories.some(c=>c.id!=='unspecified')||g.categories.length>1){const label=document.createElement('strong');label.className='zok-training-territory-heading';label.textContent='Categories';detail.append(label);}
          for(const c of g.categories){
            if(c.id==='unspecified'&&g.categories.length===1)continue;
            const child=makeCheck(c.label,getCampusChoice(g)(c.id));rows.set(c.id,child.input);
            child.input.setAttribute('aria-label',g.name+' · '+c.label);
            child.input.addEventListener('change',()=>{
              const ids=g.categories.filter(x=>x.id===c.id?child.input.checked:campusCategorySelected(g,x.id)).map(x=>x.id);
              const previouslyFollowed=campusHasCategory(g);resetCampusChoice(g,ids);if(!previouslyFollowed&&ids.length&&!g.dates.some(d=>api.campusDateFollowed({type:'Campus',campusId:g.id},d,[...marked],g.scope)))clearCampusGroup(g,'dates');commit();
            });detail.append(child.row);
          }
          const datesHeading=document.createElement('strong');datesHeading.className='zok-training-territory-heading';datesHeading.textContent='Dies del campus';detail.append(datesHeading);
          const master=makeCheck('Tots els dies',getCampusChoice(g)('day-all'));master.name.style.fontWeight='700';
          master.input.setAttribute('aria-label',g.name+' · Tots els dies');detail.append(master.row);
          master.input.addEventListener('change',()=>{
            if(master.input.checked&&!campusHasCategory(g))resetCampusChoice(g,g.categories.map(c=>c.id));
            resetCampusDates(g,master.input.checked?g.dates:[]);commit();
          });
          const dateFormat=new Intl.DateTimeFormat('ca-ES',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
          for(const date of g.dates){
            const label=dateFormat.format(new Date(date+'T12:00:00Z')),child=makeCheck(label,getCampusChoice(g)('day-'+date));
            child.input.setAttribute('aria-label',g.name+' · '+label);dateRows.set(date,child.input);
            child.input.addEventListener('change',()=>{
              const dates=g.dates.filter(d=>d===date?child.input.checked:campusDateSelected(g,d));
              if(child.input.checked&&!campusHasCategory(g))resetCampusChoice(g,g.categories.map(c=>c.id));
              resetCampusDates(g,dates);commit();
            });detail.append(child.row);
          }
          line.append(whole.row,expandCampus);
          wrap.append(line,detail);body.append(wrap);campusChecks.push({g,control:whole.input,rows,dateRows,dateAll:master.input,badge});toggle();
        }
      }else for(const c of categories){
        const child=makeCheck(c.label,key(type,c.id));children.set(c.id,child.input);
        child.input.setAttribute('aria-label',choice.label+' · '+c.label);
        child.input.addEventListener('change',()=>{
          if(marked.has(type)){marked.delete(type);for(const k of groupKeys(type))marked.add(k);}
          const k=key(type,c.id);if(child.input.checked)marked.add(k);else marked.delete(k);
          if(groupKeys(type).every(k=>marked.has(k))){resetType(type);marked.add(type);}
          commit();
        });body.append(child.row);
      }
      checks.set(type,{input:parent.input,children,status,regionChecks,regionAll});
      line.append(parent.row,expand);wrap.append(line,body);list.append(wrap);display();
    }
    sync();section.append(heading,list);return section;
  }
  function render() {
    catalog=fullCatalog?projectCatalog(fullCatalog,federationMode()):progressiveCatalog();
    nodes.clear.disabled=(!fullCatalog||catalogFailed)&&federationMode()!=='all';
    const query='';const matchingClubs=new Set();
    const hasClubScope = selected.clubs.some(club => catalog.clubs.includes(club));
    const allActive = showAllOptions || !hasClubScope;
    nodes.scope.disabled = !hasClubScope;
    nodes.scope.setAttribute('aria-pressed',String(!allActive));
    nodes.scopeAll.setAttribute('aria-pressed',String(allActive));
    nodes.scopeNote.textContent = hasClubScope && !showAllOptions
      ? 'Equips, categories i competicions filtrats pels clubs marcats. Les seleccions desades es conserven.'
      : hasClubScope ? 'Mostrant totes les opcions; les seleccions desades es conserven.'
      : 'Marca un club per limitar els equips, les categories i les competicions disponibles.';
    const playerSection = persistentPlayerSection;
    const nextGroups=document.createDocumentFragment();
    for (const [key, title] of GROUPS) {
      if(key==='competitions')continue;
      if(key==='categories'){nextGroups.append(renderCategoryGroup(matchingClubs,query));continue;}
      const section = document.createElement('section');
      section.className = 'zok-favorite-group';
      const heading = document.createElement('h2');
      heading.textContent = title;
      const amount = document.createElement('small');
      amount.textContent = `${selected[key].length} / ${catalog[key].length}`;
      heading.append(amount);
      section.append(heading);
      const input=document.createElement('input');input.type='search';input.className='zok-favorite-category-search';input.placeholder=key==='clubs'?'Cerca clubs…':'Cerca equips…';input.setAttribute('aria-label',input.placeholder);input.autocomplete='off';input.value=boxSearch[key]||'';section.append(input);
      const list = document.createElement('div');
      list.className = 'zok-favorite-list';
      const filterRows=[];
      function filterBox(){const q=norm(input.value),clubs=new Set();if(q)for(const [alias,club] of catalog.clubNameLookup)if(alias.includes(q))clubs.add(norm(club));for(const {row,option,label} of filterRows)row.hidden=!!q&&!optionMatchesSearch(key,option,label,q,clubs);}
      input.addEventListener('input',()=>{boxSearch[key]=input.value;filterBox()});
      const chosen = new Set(selected[key]);
      const options = keepSavedOptions(key,scopedOptions(key, matchingClubs)).sort((a, b) => {
        const selectedFirst = Number(chosen.has(optionId(b))) - Number(chosen.has(optionId(a)));
        if (selectedFirst) return selectedFirst;
        if (key === 'teams') {
          const clubA = typeof a === 'string' ? '' : a.club || '';
          const clubB = typeof b === 'string' ? '' : b.club || '';
          const byClub = clubA.localeCompare(clubB, 'ca', {sensitivity: 'base'});
          if (byClub) return byClub;
        }
        return optionLabel(a).localeCompare(optionLabel(b), 'ca', {sensitivity: 'base'});
      });
      const availableIds = new Set(options.map(optionId));
      amount.textContent = `${selected[key].filter(id => availableIds.has(id)).length} / ${options.length}`;
      function paintOptions(){
      for (const option of options) {
        const id = optionId(option);
        const label = optionLabel(option);
        const teamRow = key === 'teams';
        const row = document.createElement(teamRow ? 'div' : 'label');
        row.className = 'zok-favorite-option' + (teamRow ? ' zok-jp-team-row' : '');
        filterRows.push({row,option,label});
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = selected[key].includes(id);
        checkbox.addEventListener('change', () => {
          selected[key] = checkbox.checked
            ? [...selected[key], id]
            : selected[key].filter(value => value !== id);
          if (key === 'clubs' && !checkbox.checked) delete selected.clubLogoUrls[id];
          if (checkbox.checked) clearSearchAfterSelection();
          save();
          render();
          if (key === 'clubs') void discoverClubLogos();
        });
        const logoUrl = key === 'clubs' ? selected.clubLogoUrls[id] : '';
        if (logoUrl && /^https:\/\/sidgad\.cloud\/fecapa\/images\/logos_clubes\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(logoUrl)) {
          const crest = document.createElement('img'); crest.className='zok-favorite-option-crest';
          crest.src=logoUrl; crest.alt=''; crest.loading='lazy'; crest.decoding='async';
          crest.onerror=()=>crest.remove(); row.append(crest);
        }
        const text = document.createElement(teamRow ? 'label' : 'span');
        if(teamRow){checkbox.id='zok-team-'+encodeURIComponent(id);text.htmlFor=checkbox.id;checkbox.setAttribute('aria-label',label)}
        text.className='zok-favorite-option-label'+(key==='clubs'||key==='teams'?' zok-team-display-name':'');
        text.textContent = key==='clubs'||key==='teams'?label.toLocaleUpperCase('ca'):label;
        row.append(checkbox, text);
        if(option?.unavailable){
          const saved=document.createElement('small');saved.className='zok-favorite-empty';saved.textContent='Desat · pendent de dades';row.append(saved);
        }
        if (checkbox.checked && (key === 'clubs' || key === 'teams')) {
          const colors = key === 'clubs' ? selected.clubColors : selected.teamColors;
          const picker = document.createElement('input');
          picker.type='color'; picker.className='zok-favorite-color';
          picker.value=/^#[0-9a-f]{6}$/i.test(colors[id]||'')?colors[id]:'#ffffff';
          picker.setAttribute('aria-label','Color de '+label);
          picker.title='Color de '+label;
          picker.addEventListener('input',()=>{colors[id]=picker.value;save();window.dispatchEvent(new CustomEvent('zonaok:favorites-updated'))});
          const colorWrap=document.createElement('span');colorWrap.className='zok-favorite-color-wrap';
          const hint=document.createElement('span');hint.className='zok-favorite-color-hint';hint.textContent='* Tria color!';
          hint.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();picker.click()});
          colorWrap.append(hint,picker);row.append(colorWrap);
        }
        if (key === 'teams' && checkbox.checked&&!option?.unavailable) {
          if(!window.ZonaOKJugadors?.loaded){
          const name = document.createElement('input');
          name.type = 'text'; name.className = 'zok-favorite-child-name';
          name.maxLength = 32; name.autocomplete = 'given-name';
          name.placeholder = 'Nom del fill o la filla';
          name.setAttribute('aria-label', `Nom personalitzat per a ${label}`);
          name.value = clean(selected.teamNames[id] || '');
          name.addEventListener('input', () => { selected.teamNames[id] = name.value.slice(0, 32); save(); });
          row.append(name);
          }
          const pickerHost=document.createElement('div');pickerHost.className='zok-jp-team-picker';pickerHost.dataset.teamId=id;pickerHost.dataset.teamLabel=label;pickerHost.dataset.leagueId=catalog.teamRecords.find(r=>r.key===id)?.leagueId||option?.leagueId||selected.teamLeagueIds[id]||'';pickerHost.dataset.originalName=clean(selected.teamNames[id]||'');row.append(pickerHost);
        }
        list.append(row);
      }
      if (!options.length) {
        const empty = document.createElement('p');
        empty.className = 'zok-favorite-empty';
        empty.textContent = !fullCatalog&&!catalogFailed?'Carregant opcions…':'No hi ha dades disponibles en els JSON publicats.';
        list.append(empty);
      }
      filterBox();
      if(key==='teams')window.dispatchEvent(new CustomEvent('zonaok:team-pickers-rendered'));
      }
      section.append(list);
      if(key==='clubs')paintOptions();
      else section.addEventListener('zonaok:favorite-fold-open',paintOptions,{once:true});
      nextGroups.append(section);
      // Move the existing player section with its event listeners intact.
      if(key==='teams'&&playerSection){playerSection.hidden=false;nextGroups.append(playerSection);}
    }
    if(playerSection&&!nextGroups.contains(playerSection)){playerSection.hidden=false;nextGroups.append(playerSection);}
    nextGroups.append(showPrograms());
    if(federationMode()==='all')nextGroups.append(showTrainingTypes());
    nodes.groups.replaceChildren(nextGroups);
    renderCount();
    window.dispatchEvent(new CustomEvent('zonaok:team-pickers-rendered'));
  }
  async function discoverClubLogos() {
    const safeLogo = value => /^https:\/\/sidgad\.cloud\/fecapa\/images\/logos_clubes\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(String(value||''));
    const source=fullCatalog||catalog;
    const clubKey = value => {
      return norm(source.clubNameLookup.get(norm(value)) || value);
    };
    const missing = new Map(selected.clubs
      .filter(club => !selected.clubLogoUrls[club])
      .map(club => [clubKey(club), club]));
    if (!missing.size) return;
    let changed = false;
    // Només desem els escuts dels clubs que l'usuari ha triat.
    for (const [rawName, logo] of Object.entries(source.clubLogos || {})) {
      const club = missing.get(clubKey(rawName));
      if (!club || !safeLogo(logo)) continue;
      selected.clubLogoUrls[club] = logo;
      missing.delete(clubKey(rawName));
      changed = true;
      if (!missing.size) break;
    }
    // Fallback de l'agenda per als clubs que no surtin al catàleg de logos.
    if (missing.size) {
      for (const row of source.agendaRows || []) {
        for (const side of ['home', 'away']) {
          const club = missing.get(clubKey(row?.[side] || ''));
          const logo = row?.[side + 'Logo'] || '';
          if (!club || !safeLogo(logo)) continue;
          selected.clubLogoUrls[club] = logo;
          missing.delete(clubKey(row[side]));
          changed = true;
        }
        if (!missing.size) break;
      }
    }
    if (changed) { save(); render(); window.dispatchEvent(new CustomEvent('zonaok:favorites-updated')); }
  }
  async function load() {
    try {
      const F=window.ZonaOKFederacions;
      const agenda=fetch('zonaok-tots-partits.json',{cache:'no-cache'}).then(async response=>{
        if(!response.ok)throw Error('Agenda total: '+response.status);
        const raw=await response.json();
        if(raw?.schema!=='zonaok-partits-total-v1'||!Array.isArray(raw.matches)||!raw.matches.length)throw Error('Catàleg principal HC invàlid');
        return raw;
      });
      const federationRead=F?Promise.allSettled([()=>F.load('agenda'),()=>F.load('classificacions'),...['agenda','resultats','classificacions','clubs'].map(k=>()=>F.loadWS(k))].map(read=>deadline(Promise.resolve().then(read)))):Promise.resolve([]);
      const [agendaResult,standingsResult,clubResult] = await Promise.allSettled([deadline(agenda),deadline(hcStandings()),deadline(clubCatalog()),federationRead]);
      const raw=agendaResult.status==='fulfilled'?agendaResult.value:null;
      const standings=standingsResult.status==='fulfilled'?standingsResult.value||{}:{};
      const makeClubResolver=clubResult.value?.makeClubResolver||fallbackClubResolver;
      const groups=standings.competitions||standings.leagues||{};
      // A failure in the total agenda must not erase the standings catalog.
      let rows=raw?.matches||[],combined=groups;
      let partial=!raw||!Object.keys(groups).length||clubResult.status!=='fulfilled'||!F||(await federationRead).some(result=>result.status==='rejected'||!result.value);
      if(F){
        try{rows=F.agendaRows(rows,'all');}catch(error){partial=true;console.warn('Favorits: agenda federativa parcial',error);}
        try{combined=F.standings(groups,'all');}catch(error){partial=true;console.warn('Favorits: classificacions federatives parcials',error);}
      }
      catalogFailed=partial;
      buildCatalog(rows,{...standings,competitions:combined},raw?.clubLogos||{},makeClubResolver,partial);
      if (catalogOnly) return;
      nodes.status.textContent = location.protocol === 'file:'
        ? 'Previsualització local: Safari pot separar les seleccions de Favorits i Inici.'
        : partial?'Catàleg parcial. Es mantenen les opcions disponibles i les seleccions desades.':'';
      if(!partial)discoverClubLogos();
    } catch (error) {
      console.error('Favorits: error carregant catàleg', error);
      if (catalogOnly) {
        window.dispatchEvent(new CustomEvent('zonaok:push-catalog-error'));
        return;
      }
      catalogFailed=true;
      nodes.status.textContent = 'Catàleg parcial. Es mantenen les opcions disponibles i les seleccions desades.';
      render();
    } finally {
      // Player indexes are substantial. A visit just to follow a tournament
      // must not preload HC, HE and WS player records on a phone. Opening
      // Jugadors/Equips already invokes activatePlayers.
      if(!catalogOnly&&!window.ZonaOKDeferFavoritesPlayers)afterPaint(()=>window.requestIdleCallback?window.requestIdleCallback(activatePlayers,{timeout:1200}):setTimeout(activatePlayers,150));
    }
  }
  if (catalogOnly) {
    window.ZonaOKReloadPushCatalog = load;
    load();
    return;
  }
  nodes.scope.addEventListener('click', () => {
    showAllOptions = false;
    render();
  });
  nodes.scopeAll.addEventListener('click', () => {
    showAllOptions = true;
    render();
  });
  nodes.clear.addEventListener('click', () => {
    const mode=federationMode();
    if(mode==='all')selected=emptySelection();else{const inMode=v=>categoryInMode(v,mode);const clubs=new Set(selected.clubs.filter(c=>catalog.clubs.includes(c)&&!fullCatalog?.teamRecords.some(r=>r.club===c&&!inMode(r.category)))),teams=new Set(selected.teams.filter(id=>teamInMode(id,mode)));selected.clubs=selected.clubs.filter(c=>!clubs.has(c));selected.teams=selected.teams.filter(id=>!teams.has(id));for(const field of ['categories','competitions'])selected[field]=selected[field].filter(v=>!inMode(v));for(const field of ['clubColors','clubLogoUrls'])for(const id of clubs)delete selected[field][id];for(const field of ['teamNames','teamColors','teamLogoUrls','teamLeagueIds','playerIds'])for(const id of teams)delete selected[field][id];}
    save({editPrograms:mode==='all',editTrainings:mode==='all'});
    render();
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    selected = readSelection();
    render();
    if(openTrainingTypes.has('Campus'))void loadCampusFavorites();
  });
  window.addEventListener('storage', event => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    selected = readSelection();
    render();
  });
  window.addEventListener('zonaok:federacio-canvi',()=>{clearSearchAfterSelection();render();if(!fullCatalog)void primeClubs(federationMode());if(playersActivated)activatePlayers();});
  nodes.groups.addEventListener('zonaok:favorite-fold-open',e=>{if(['Jugadors','Equips'].includes(e.detail))activatePlayers();if(e.detail==='Torneigs'&&programCatalog===null)void loadPrograms();if(e.detail==='Entrenaments'&&campusCatalog===null)void loadCampusFavorites();});
  window.addEventListener('zonaok:jugadors-loaded',render);
  window.addEventListener('zonaok:jugador-equip',e=>{const {teamId,playerId,name}=e.detail||{};if(!selected.teams.includes(teamId))return;if(playerId){selected.playerIds[teamId]=playerId;selected.teamNames[teamId]=String(name).slice(0,80)}else{delete selected.playerIds[teamId];delete selected.teamNames[teamId]}save();render()});
  render();
  afterPaint(()=>{
    void loadPrograms();
    const early=primeClubs(federationMode());
    // The full agenda must not block first paint or wait forever for a small preview.
    Promise.race([early,new Promise(resolve=>setTimeout(resolve,900))]).then(()=>afterPaint(load));
  });
})();
