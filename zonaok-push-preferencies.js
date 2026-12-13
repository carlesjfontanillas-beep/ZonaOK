/* ZonaOK · Preferències push: persistència local i sincronització explícita. */
(() => {
  'use strict';
  const root = document.getElementById('zok-push-settings');
  if (!root) return;
  const key = 'ZONAOK_PUSH_PREFS_V1';
  const groups = [['clubs','Clubs'],['teams','Equips'],['categoryTree','Competició/Categories']];
  const events = ['start','goal','card','directFoul','finish','scheduleChange'];
  const status = root.querySelector('[data-push-status]');
  const host = root.querySelector('[data-push-targets]');
  function read(key) { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (_) { return {}; } }
  function defaults() {
    const primary = read(key);
    const p = Array.isArray(primary.events) && Array.isArray(primary.targets)
      ? primary : read('ZONAOK_PUSH_PREFS_BACKUP_V1');
    return {events: Array.isArray(p.events) ? p.events.filter(v => events.includes(v)) : ['start','finish'],
      targets: Array.isArray(p.targets) ? p.targets.filter(v => typeof v === 'string') : []};
  }
  let prefs = defaults();
  // Seleccionats primer; dins de cada grup es conserva l'ordre habitual.
  const selectedFirst = (a,b) => Number(b.input.checked) - Number(a.input.checked) || a.rank - b.rank;
  function reorderRows(list, rows, end = null) {
    const ordered = [...rows].sort(selectedFirst);
    let next = end;
    for (let i = ordered.length - 1; i >= 0; i--) {
      const node = ordered[i].label;
      if (node.nextSibling !== next) list.insertBefore(node,next);
      next = node;
    }
  }
  function reorderEvents() {
    const rows = [...root.querySelectorAll('[data-push-event]')].map(input => ({
      input,label:input.closest('label'),rank:events.indexOf(input.dataset.pushEvent)
    })).filter(row=>row.label);
    if (rows.length) reorderRows(rows[0].label.parentElement,rows);
  }
  // Les preferències del servidor prevalen en aquest dispositiu quan la Push subscription es recupera.
  window.addEventListener('zonaok:push-preferences-restored', event => {
    const saved = event.detail && typeof event.detail === 'object' ? event.detail : {};
    prefs = {
      events: Array.isArray(saved.events) ? saved.events.filter(v => events.includes(v)) : prefs.events,
      targets: Array.isArray(saved.targets) ? saved.targets.filter(v => typeof v === 'string') : prefs.targets
    };
    root.querySelectorAll('[data-push-event]').forEach(input => { input.checked = prefs.events.includes(input.dataset.pushEvent); });
    reorderEvents();
    // La persistència i la marca de sincronització les gestiona el mòdul de notificacions.
    renderTargets();
  });
  const queries = Object.create(null);
  function clearSearchAfterSelection(group,search,card,checked){
    if(!checked)return;
    queries[group]='';
    search.value='';
    card.scrollTop=0;
  }
  const normalizeSearch = value => String(value ?? '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('ca')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const placeholders = {clubs:'Cerca un club…',teams:'Cerca un equip o categoria…',categories:'Cerca una categoria…',competitions:'Cerca una competició…',categoryTree:'Cerca competicions o grups…'};
  function confirmRemoval(input, label, event) {
    if (input.checked) return true;
    if (window.confirm('Vols deixar de rebre aquest avís?\n' + label) &&
        window.confirm('Confirma definitivament que vols eliminar aquest avís.\n' + label)) return true;
    input.checked = true;
    event.stopPropagation();
    return false;
  }
  function save() {
    const snapshot = {events:[...prefs.events],targets:[...prefs.targets],pendingSync:true};
    try { localStorage.setItem(key, JSON.stringify(snapshot)); status.textContent = 'Preferències desades en aquest dispositiu.'; }
    catch (_) { status.textContent = 'No s’han pogut desar localment les preferències.'; }
    root.dispatchEvent(new CustomEvent('zonaok:push-preferences-changed', {detail:snapshot}));
  }
  // Mateixa jerarquia que Favorits, sense modificar el format dels avisos desats.
  const categoryKey = value => normalizeSearch(value).replace(/\bfase\s*(\d+)\b/g,'fase $1');
  const categoryFamily = value => String(value || '').trim()
    .replace(/\s+(?:GRUP|GRUPO)\s+[A-Z0-9]+$/i,'')
    .replace(/\b(OR|PLATA|BRONZE|BRONCE)\s+\d+$/i,'$1')
    .replace(/\b(PB[- ]INICIACI[ÓO]|PREBENJAM[IÍ]|BENJAM[IÍ])\s+\d+$/i,'$1')
    .replace(/\bFASE\s*(\d+)\b/gi,'FASE $1').trim();
  const categorySort=(a,b)=>a.localeCompare(b,'ca',{numeric:true,sensitivity:'base'});
  function categoryOptions(fav,catalog) {
    const families=new Map(), F=window.ZonaOKFederacions,mode=F?.mode||'all';
    const known=new Set([...(catalog.categories||[]),...(catalog.competitions||[])].map(categoryKey));
    const add=(kind,id,retained=false)=>{
      if(typeof id!=='string'||!id.trim()||F?.hiddenCompetition(id)||(!retained&&!known.has(categoryKey(id)))||(mode==='esp'&&!F.isState(id))||(mode==='cat'&&F.isState(id)))return;
      const label=id.trim(), family=categoryFamily(label), fk=categoryKey(family), k=categoryKey(label);
      if(!families.has(fk))families.set(fk,{label:family,key:fk,targets:new Set(),children:new Map()});
      const g=families.get(fk);
      let item=g;
      if(k!==fk){if(!g.children.has(k))g.children.set(k,{label,key:k,targets:new Set()});item=g.children.get(k);}
      item.targets.add(JSON.stringify([kind,id]));
    };
    for(const kind of ['categories','competitions']){
      for(const id of [...(Array.isArray(fav[kind])?fav[kind]:[]),...(catalog[kind]||[])])add(kind,typeof id==='string'?id:id?.id);
    }
    for(const raw of prefs.targets){try{const [kind,id]=JSON.parse(raw);if(['categories','competitions'].includes(kind))add(kind,id,true);}catch(_){}}
    const preferred=(item,kind)=>[...item.targets].find(raw=>JSON.parse(raw)[0]===kind)||[...item.targets][0];
    const checked=item=>item.targets.size?[...item.targets].some(t=>prefs.targets.includes(t)):
      item.children.size>0&&[...item.children.values()].every(checked);
    const marked=g=>checked(g)||[...g.children.values()].some(checked);
    return [...families.values()].sort((a,b)=>Number(marked(b))-Number(marked(a))||categorySort(a.label,b.label)).map(g=>{
      const children=[...g.children.values()].sort((a,b)=>Number(checked(b))-Number(checked(a))||categorySort(a.label,b.label));
      const childDefaults=children.map(c=>preferred(c,'categories')).filter(Boolean);
      return {family:{...g,checked:checked(g),defaults:g.targets.size?[preferred(g,'competitions')]:childDefaults,remove:g.targets.size?[...g.targets]:children.flatMap(c=>[...c.targets])},children:children.map(c=>({...c,checked:checked(c),defaults:[preferred(c,'categories')],remove:[...c.targets]}))};
    });
  }
  function renderTargets() {
    const fav = read('ZONAOK_FAVORITS_V1');
    const focusedGroup = document.activeElement?.dataset?.pushSearch;
    const cursor = focusedGroup ? document.activeElement.value.length : null;
    const previousCards = new Map([...host.querySelectorAll('details[data-push-group]')].map(card => [card.dataset.pushGroup,{open:card.open,scrollTop:card.scrollTop}]));
    host.replaceChildren();
    const catalog = window.ZonaOKPushFavoriteCatalog?.() || {};
    // La selecció d'àmbit només modifica la vista, no les preferències guardades.
    const teamLabels = new Map((catalog.teams || []).map(option => [option.id, option.label]));
    for (const [group,title] of groups) {
      const saved = Array.isArray(fav[group]) ? fav[group] : [];
      const available = (catalog[group] || []).map(option => typeof option === 'string' ? option : option?.id);
      const previous = prefs.targets.flatMap(value => { try { const [kind,id] = JSON.parse(value); return kind === group && typeof id === 'string' ? [id] : []; } catch (_) { return []; } });
      const favoriteIds = new Set(saved);
      const displayName = id => group === 'teams' ? (teamLabels.get(id) || id.split('|').slice(1).reverse().join(' · ')) : id;
      const availableSet=new Set(available);
      const values = [...new Set([...saved, ...available, ...previous].filter(v => typeof v === 'string' && v && !window.ZonaOKFederacions?.hiddenCompetition(v) && (group==='categoryTree'||availableSet.has(v)||((window.ZonaOKFederacions?.mode||'all')==='all'&&previous.includes(v)))))].sort((a,b) =>
        Number(favoriteIds.has(b)) - Number(favoriteIds.has(a)) ||
        displayName(a).localeCompare(displayName(b),'ca',{sensitivity:'base',numeric:true}));
      const card = document.createElement('details'); card.className = 'zok-favorite-group zok-push-card zok-push-foldable';
      card.dataset.pushGroup = group; card.open = previousCards.get(group)?.open || false;
      const heading = document.createElement('summary'); heading.className = 'zok-push-fold-summary'; heading.textContent = title;
      const arrow = document.createElement('span'); arrow.className = 'zok-push-fold-arrow'; arrow.setAttribute('aria-hidden','true'); heading.append(arrow); card.append(heading);
      const searchWrap = document.createElement('div'); searchWrap.className = 'zok-push-search-wrap';
      const search = document.createElement('input');
      search.type = 'search'; search.className = 'zok-push-search'; search.placeholder = placeholders[group];
      search.setAttribute('aria-label', placeholders[group].replace('…','')); search.autocomplete = 'off';
      search.dataset.pushSearch = group; search.value = queries[group] || '';
      const counter = document.createElement('small'); counter.className = 'zok-push-search-count';
      counter.setAttribute('aria-live','polite');
      searchWrap.append(search,counter); card.append(searchWrap);
      const list = document.createElement('div'); list.className = 'zok-favorite-list zok-push-list';
      const rows = [];
      card.append(list); host.append(card);
      if(group==='categoryTree'){
        const noMatches=document.createElement('p');noMatches.className='zok-favorite-empty';noMatches.textContent='No s’ha trobat cap coincidència.';
        function draw(){
          const tokens=normalizeSearch(search.value).split(' ').filter(Boolean);
          const matches=item=>tokens.every(token=>normalizeSearch(item.label).includes(token));
          const current=categoryOptions(fav,catalog);
          let visible=0,total=0;
          list.replaceChildren();
          function append(item,isFamily){
            const label=document.createElement('label');label.className='zok-favorite-option zok-push-choice '+(isFamily?'zok-push-category-family':'zok-push-category-child');
            const input=document.createElement('input');input.type='checkbox';input.checked=item.checked;
            const span=document.createElement('span');span.className='zok-favorite-option-label';span.textContent=item.label;
            input.addEventListener('change',event=>{
              if (!confirmRemoval(input,item.label,event)) return;
              if (!input.checked) prefs.targets=prefs.targets.filter(t=>!item.remove.includes(t));
              else for(const t of item.defaults)if(t&&!prefs.targets.includes(t))prefs.targets.push(t);
              save();
              clearSearchAfterSelection(group,search,card,input.checked);
              // El canvi ha de propagar-se fins al listener de sincronització push abans de redibuixar.
              queueMicrotask(draw);
            });
            label.append(input,span);list.append(label);visible++;
          }
          for(const {family,children} of current){
            total+=1+children.length;
            const familyMatches=matches(family), shown=children.filter(c=>familyMatches||matches(c));
            if(!familyMatches&&!shown.length)continue;
            append(family,true);for(const child of shown)append(child,false);
          }
          counter.textContent=visible+' / '+total;noMatches.hidden=visible>0;list.append(noMatches);
        }
        search.addEventListener('input',()=>{queries[group]=search.value;draw();card.scrollTop=0;});
        draw();
        if(card.open)card.scrollTop=previousCards.get(group)?.scrollTop||0;
        if(focusedGroup===group&&card.open){search.focus({preventScroll:true});try{search.setSelectionRange(cursor,cursor);}catch(_){}}
        continue;
      }
      if (!values.length) {
        const empty = document.createElement('p'); empty.className = 'zok-favorite-empty';
        empty.textContent = 'Encara no hi ha dades del catàleg disponibles.';
        list.append(empty);
      }
      for (const [rank,id] of values.entries()) {
        const target = JSON.stringify([group,id]);
        const label = document.createElement('label'); label.className = 'zok-favorite-option zok-push-choice';
        const input = document.createElement('input'); input.type = 'checkbox'; input.checked = prefs.targets.includes(target);
        const parts = id.split('|');
        const name = group === 'teams' ? (teamLabels.get(id) || (parts.length >= 3 ? parts.slice(2).join(' · ') + ' · ' + parts[1] : id)) : id;
        const span = document.createElement('span'); span.className = 'zok-favorite-option-label'; span.textContent = name;
        input.addEventListener('change', event => {
          if (!confirmRemoval(input,name,event)) return;
          prefs.targets = prefs.targets.filter(v => v !== target);
          if (input.checked) prefs.targets.push(target);
          save();
          clearSearchAfterSelection(group,search,card,input.checked);
          // Conserva l'esdeveniment change fins que el servidor l'hagi rebut.
          queueMicrotask(()=>{reorderRows(list,rows,noMatches);applyFilter();});
        });
        label.append(input,span); list.append(label);
        rows.push({label,input,rank,text: normalizeSearch(name + ' ' + id)});
      }
      const noMatches = document.createElement('p'); noMatches.className = 'zok-favorite-empty';
      noMatches.textContent = 'No s’ha trobat cap coincidència.'; noMatches.hidden = true; list.append(noMatches);
      function applyFilter() {
        const tokens = normalizeSearch(search.value).split(' ').filter(Boolean);
        let visible = 0;
        for (const row of rows) {
          const match = tokens.every(token => row.text.includes(token));
          row.label.hidden = !match;
          if (match) visible++;
        }
        counter.textContent = visible + ' / ' + rows.length;
        noMatches.hidden = !rows.length || visible > 0;
      }
      search.addEventListener('input', () => {
        queries[group] = search.value; applyFilter(); card.scrollTop = 0;
      });
      reorderRows(list,rows,noMatches);
      applyFilter();
      if (card.open) card.scrollTop = previousCards.get(group)?.scrollTop || 0;
      if (focusedGroup === group && card.open) {
        search.focus({preventScroll:true});
        try { search.setSelectionRange(cursor,cursor); } catch (_) {}
      }
    }
  }
  const capability = root.querySelector('[data-push-capability]');
  const supported = window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  capability.textContent = supported ? 'Aquest navegador declara compatibilitat amb Web Push. Encara no s’ha provat el lliurament.' : 'Web Push no està disponible en aquesta vista. A l’iPhone, obre ZonaOK des de la pantalla d’inici (iOS 16.4 o posterior).';
  root.querySelectorAll('[data-push-event]').forEach(input => {
    const event = input.dataset.pushEvent;
    input.checked = prefs.events.includes(event);
    input.addEventListener('change', change => {
      if (!confirmRemoval(input,input.closest('label')?.textContent.trim() || event,change)) return;
      prefs.events = prefs.events.filter(v => v !== event);
      if (input.checked) prefs.events.push(event);
      save();
      reorderEvents();
    });
  });
  reorderEvents();
  // Només en obrir manualment un bloc: mostrar la capçalera sota la barra fixa.
  root.addEventListener('click', event => {
    const heading = event.target.closest('.zok-push-fold-summary');
    if (!heading) return;
    const card = heading.parentElement;
    requestAnimationFrame(() => {
      if (card.open) card.scrollIntoView({block:'start',behavior:'auto'});
      else card.scrollTop = 0;
    });
  });
  function refresh() { renderTargets(); }
  const catalogStatus = root.querySelector('[data-push-catalog-status]');
  const refreshButton = root.querySelector('[data-push-refresh]');
  window.addEventListener('zonaok:push-catalog-ready', () => {
    if (catalogStatus) catalogStatus.textContent = 'Catàleg complet carregat.';
    refreshButton.disabled = false;
    refresh();
  });
  window.addEventListener('zonaok:push-catalog-error', () => {
    if (catalogStatus) catalogStatus.textContent = 'No s’ha pogut carregar el catàleg. Torna-ho a provar.';
    refreshButton.disabled = false;
  });
  refreshButton.addEventListener('click', () => {
    if (typeof window.ZonaOKReloadPushCatalog !== 'function') return refresh();
    if (catalogStatus) catalogStatus.textContent = 'Carregant el catàleg…';
    refreshButton.disabled = true;
    window.ZonaOKReloadPushCatalog();
  });
  window.addEventListener('zonaok:federacio-canvi',()=>{for(const key of Object.keys(queries))queries[key]='';refresh();});
  window.addEventListener('zonaok:favorites-updated', refresh);
  window.addEventListener('zonaok:team-pickers-rendered', refresh);
  window.addEventListener('pageshow', refresh);
  window.addEventListener('storage', event => {
    if (event.key === 'ZONAOK_FAVORITS_V1') refresh();
  });
  renderTargets();
})();
