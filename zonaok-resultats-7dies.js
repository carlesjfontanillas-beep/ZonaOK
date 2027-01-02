/*
 * ZonaOK — Resultats dels darrers 7 dies · V8 · NOMS COMPLETS DELS CLUBS + TARGETES COMPACTES + ACTES TOTAL (24/11/2026)
 * Instal·lació: <script defer src="zonaok-resultats-7dies.js?v=20261124-club-names-r8"></script>
 * al final de <body> d'index.html, després dels scripts existents.
 *
 * Font principal: zonaok-data.json / data.agenda.rows. Els scoreUpdates i live
 * només complementen marcadors d'un partit d'Agenda inequívocament relacionat.
 * No modifica les dreceres, les dades importades, ni el render de les altres pestanyes.
 */
(() => {
  'use strict';
  const ID = 'zok-resultats-7dies';
  const NAV_ID = 'zok-nav-resultats-7dies';
  let notificationMode = '';
  const resultsMode = () => notificationMode || window.ZonaOKFederacions?.mode || 'cat';
  const allowResult = row => window.ZonaOKFederacions?.allowRow(row, resultsMode()) !== false;
  const CLUBS = [
    ['barca', 'Barça'],
    ['celoni', 'CP Sant Celoni']
  ];
  const norm = s => String(s ?? '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, ' ')
    .trim().toUpperCase();
  const make = (tag, className, value) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (value !== undefined) el.textContent = value;
    return el;
  };
  function periodIcon(name){
    const paths={season:'<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M7 2v4m10-4v4M3 9h18M7 13h2m3 0h2m3 0h1M7 17h2m3 0h2m3 0h1"/>',history:'<path d="M3 12a9 9 0 1 1 3 6.7M3 4v8h8M12 7v5l3 2"/>',live:'<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M12 13v4l3 1"/>',shield:'<path d="M12 22S4 18 4 10V5l8-3 8 3v5c0 8-8 12-8 12Z"/>',trophy:'<path d="M8 3h8v8a4 4 0 0 1-8 0V3ZM8 5H4v3a5 5 0 0 0 5 5m7-8h4v3a5 5 0 0 1-5 5m-3 2v5m-5 0h10"/>',result:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 12h3m4 0h3"/>',file:'<path d="M13 3H5v18h9M13 3v5h5v3M13 3l5 5"/><circle cx="17" cy="16" r="4"/><path d="m20 19 3 3"/>'};
    const span=make('span','zok-period-icon');span.dataset.icon=name;span.setAttribute('aria-hidden','true');span.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>';return span;
  }
  const hasScore = s => s !== '' && s !== null && s !== undefined &&
    Number.isInteger(Number(s)) && Number(s) >= 0 && Number(s) < 200;
  const validResult = r => hasScore(r.homeScore) && hasScore(r.awayScore);
  const clubOf = name => {
    const s = norm(name);
    if (/^(?:BAR|BARCA|FC BARCELONA|F C BARCELONA|FCBETERANS|FCBETRANS)(?: [A-Z0-9]+)?$/.test(s)) return 'barca';
    if (/^CPSC(?:[AB]| [AB])?$/.test(s) || /\bSANT CELONI\b/.test(s)) return 'celoni';
    return '';
  };
  const baseClubName = name => String(name || '').trim().replace(/\s+[A-D]$/i, '').trim();
  // Les sigles de resultats es poden mostrar amb el nom complet d'Agenda quan
  // una altra fila del mateix paquet n'aporta una equivalència inequívoca.
  let teamAliases = new Map();
  let rowTeamAliases = new WeakMap();
  const aliasCandidates = name => {
    const variants = [String(name || '').trim(), baseClubName(name)];
    const candidates = [];
    for (const variant of new Set(variants)) {
      const words = norm(variant).split(' ').filter(Boolean);
      if (words.length < 2) continue;
      const last = words[words.length - 1];
      candidates.push(words.map(word => word[0]).join(''));
      if (last.length >= 2 && last.length <= 5) {
        candidates.push(words.slice(0, -1).map(word => word[0]).join('') + last);
        candidates.push(last);
      }
    }
    return [...new Set(candidates)].filter(value => value.length >= 2 && value.length <= 6);
  };
  const aliasCompatible = (a, b) => {
    if (norm(a) === norm(b)) return true;
    const aa = norm(a).replace(/ /g, ''), bb = norm(b).replace(/ /g, '');
    if (aa.length <= 6 && bb.length > 6) return aliasCandidates(b).includes(aa);
    if (bb.length <= 6 && aa.length > 6) return aliasCandidates(a).includes(bb);
    return false;
  };
  const setTeamAliases = (rows, references = []) => {
    const candidates = new Map();
    const sources = [...new Set([...rows, ...references])], bySlot = new Map();
    const slot = r => r.iso+'|'+String(r.time||'').padStart(5,'0');
    for(const r of sources){if(!r?.iso||!r?.time)continue;const k=slot(r);if(!bySlot.has(k))bySlot.set(k,[]);bySlot.get(k).push(r)}
    rowTeamAliases = new WeakMap();
    for (const row of rows) {
      if (!row?.iso || !row?.time || [row.home,row.away].every(n=>norm(n).replace(/ /g,'').length>6)) continue;
      const perRow = {};
      for (const other of (bySlot.get(slot(row))||[])) {
        if (other === row || other.iso !== row.iso || String(other.time || '').padStart(5, '0') !== String(row.time || '').padStart(5, '0') ||
            !aliasCompatible(row.home, other.home) || !aliasCompatible(row.away, other.away)) continue;
        for (const side of ['home', 'away']) {
          const short = String(row[side] || '');
          const full = String(other[side] || '').trim();
          const shortKey = norm(short).replace(/ /g, '');
          if (shortKey.length > 6 || norm(full).replace(/ /g, '').length <= 6) continue;
          if (!perRow[side]) perRow[side] = new Set();
          perRow[side].add(full);
          if (!candidates.has(shortKey)) candidates.set(shortKey, new Set());
          candidates.get(shortKey).add(full);
        }
      }
      rowTeamAliases.set(row, perRow);
    }
    teamAliases = new Map([...candidates].filter(([, values]) => values.size === 1)
      .map(([alias, values]) => [alias, [...values][0]]));
  };
  // El nom del partit conserva el sufix oficial; només els filtres el treuen.
  const displayTeamName = (name, row, side) => {
    const full = String(name || '').trim();
    if(row?.federation==='HE')return full;
    const stateName = window.ZonaOKStateTeamName?.(full, row, side);
    if (stateName !== undefined && stateName !== null) return stateName;
    const key = norm(full).replace(/ /g, '');
    const contextual = row && rowTeamAliases.get(row)?.[side];
    if (contextual?.size === 1) return [...contextual][0];
    return teamAliases.get(key) || full;
  };
  const teamKey = (name, logo, row, side) => {
    const known = clubOf(name);
    if (known) return known;
    const base = norm(baseClubName(displayTeamName(name, row, side)));
    if (base) return 'team:' + base;
    const match = String(logo || '').match(/^https:\/\/sidgad\.cloud\/fecapa\/images\/logos_clubes\/(\d+)\.png$/);
    return match ? 'logo:' + match[1] : 'team:' + norm(name);
  };
  const teamLabel = (name, key, row, side) => {
    if (key === 'barca') return 'Barça';
    if (key === 'celoni') return 'CP Sant Celoni';
    return baseClubName(displayTeamName(name, row, side));
  };
  const canonical = name => {
    const raw = norm(name);
    const club = clubOf(name);
    const suffix = raw.match(/(?:^| )([AB])$/)?.[1] || raw.match(/^CPSC([AB])$/)?.[1] || '';
    if (club === 'barca') return 'BARCA' + (suffix ? ' ' + suffix : '');
    if (club === 'celoni') return 'SANT CELONI' + (suffix ? ' ' + suffix : '');
    return raw;
  };
  const categoryCore = text => norm(text).replace(/\s+\d+$/, '').replace(/\s+(?:GRUP|GRUPO)\s+[A-Z0-9]+$/, '');
  const categoryLabelOf = text => String(text || 'Categoria no informada').trim().replace(/\s+/g,' ');
  const competitionGroup = text => categoryLabelOf(text)
    .replace(/\s+(?:GRUP|GRUPO)\s+[A-Z0-9]+$/i,'')
    .replace(/\b(OR|PLATA|BRONZE|BRONCE)\s+\d+$/i,'$1')
    .replace(/\b(PB[- ]INICIACI[ÓO]|PREBENJAM[IÍ]|BENJAM[IÍ])\s+\d+$/i,'$1')
    .replace(/\bFASE\s*(\d+)\b/gi,'FASE $1').trim();
  const catKey = text => norm(categoryLabelOf(text)).replace(/\bFASE\s*(\d+)\b/g,'FASE $1');
  const categorySort = (a,b) => a.localeCompare(b,'ca',{numeric:true,sensitivity:'base'});
  function categoryChoices(rows){
    const groups=new Map();
    for(const row of rows){
      const label=categoryLabelOf(row.competition),family=competitionGroup(label),key=catKey(family),groupKey=catKey(label);
      if(!groups.has(key))groups.set(key,{label:family,key,children:new Map()});
      if(groupKey!==key&&!groups.get(key).children.has(groupKey))groups.get(key).children.set(groupKey,label);
    }
    return [...groups.values()].sort((a,b)=>categorySort(a.label,b.label)).flatMap(g=>[
      {label:g.label,key:g.key,family:g.key,kind:'family'},
      ...[...g.children.entries()].sort((a,b)=>categorySort(a[1],b[1])).map(([key,label])=>({label,key,family:g.key,kind:'group'}))
    ]);
  }
  function categoryMatches(row,query,choices,selected){
    if(isAllChoice(query,'Totes les competicions'))return true;
    if(isFavoriteChoice(query))return favoriteMatch(row);
    const q=catKey(query),group=catKey(row.competition),family=catKey(competitionGroup(row.competition));
    const exact=selected&&selected.key===q?selected:choices.find(x=>x.key===q);
    if(exact)return exact.kind==='group'?group===exact.key:family===exact.key;
    // A typed complete name is exact, even if the group has no matches in this period.
    if(group===q||family===q)return true;
    if(/(?:\b(?:OR|PLATA|BRONZE|BRONCE)\s+\d+|\b(?:GRUP|GRUPO)\s+[A-Z0-9]+|\bPB INICIACIO\s+\d+)$/i.test(q))return false;
    return group.includes(q)||family.includes(q);
  }
  const key = r => [r.iso, r.time, norm(r.competition), norm(r.home), norm(r.away)].join('|');

  function notificationRoute(search) {
    const params = new URLSearchParams(search);
    const federation = params.get('federation');
    if (params.get('tab') !== 'resultats' || !['HC', 'HE'].includes(federation) ||
        !['start', 'finish', 'goal', 'card', 'directFoul', 'penalty'].includes(params.get('push'))) return null;
    const route = {federation, event: params.get('push')};
    for (const field of ['iso', 'time', 'competition', 'home', 'away', 'leagueId', 'matchId']) {
      route[field] = (params.get(field) || '').slice(0, 160);
    }
    return route;
  }

  const officialNumber = value => String(value || '').replace(/^HE:/, '').match(/^\d{3,10}$/)?.[0] || '';
  const matchLeague = row => officialNumber(row.leagueId || row.league);
  const matchNumber = row => officialNumber(row.officialMatchId || row.matchId || row.idp);
  const sameFederation = (row, route) => (row.federation === 'HE' ? 'HE' : 'HC') === route.federation;

  function notificationMatch(rows, route) {
    const candidates = rows.filter(row => row && sameFederation(row, route));
    const league = matchLeague(route), id = matchNumber(route);
    if (league && id) {
      const byId = candidates.filter(row => matchLeague(row) === league && matchNumber(row) === id);
      if (byId.length === 1) return byId[0];
    }
    if (!/^20\d\d-\d\d-\d\d$/.test(route.iso) || !/^\d\d:\d\d$/.test(route.time) ||
        ![route.competition, route.home, route.away].every(norm)) return null;
    const byFixture = candidates.filter(row => key(row) === key(route) &&
      (!league || !matchLeague(row) || matchLeague(row) === league) &&
      (!id || !matchNumber(row) || matchNumber(row) === id));
    return byFixture.length === 1 ? byFixture[0] : null;
  }

  function notificationPeriod(row, route, now = new Date()) {
    if (route.event === 'finish') return 'past';
    if (!row) return 'live';
    for (const period of ['past', 'live', 'upcoming']) {
      if (rowsInPeriod([row], period, now).length) return period;
    }
    return confirmedFinish(row, madridTimeKey(now)) ? 'past' : 'live';
  }
  const pairsMatch = (agenda, score) => {
    if (agenda.iso !== score.iso || agenda.time !== score.time) return false;
    if (canonical(agenda.home) === canonical(score.home) &&
        canonical(agenda.away) === canonical(score.away)) return true;
    if (categoryCore(agenda.competition) && categoryCore(score.competition) &&
        categoryCore(agenda.competition) !== categoryCore(score.competition)) return false;
    // Les abreviatures només es relacionen si el club és al mateix costat.
    return Boolean((clubOf(agenda.home) && clubOf(agenda.home) === clubOf(score.home)) ||
      (clubOf(agenda.away) && clubOf(agenda.away) === clubOf(score.away)));
  };
  const madridFormatter=new Intl.DateTimeFormat('en-GB',{
    timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  });
  const madridTimeKey = instant => {
    const p = Object.fromEntries(madridFormatter.formatToParts(instant).filter(x => x.type !== 'literal').map(x => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  };
  const rowDateKey = r => `${r.iso}T${String(r.time || '').padStart(5, '0')}`;
  const prettyFormatter=new Intl.DateTimeFormat('ca-ES',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
  const prettyDateCache=new Map();
  const prettyDate = iso => {
    if(prettyDateCache.has(iso))return prettyDateCache.get(iso);
    try {const value=prettyFormatter.format(new Date(`${iso}T12:00:00Z`));prettyDateCache.set(iso,value);return value}
    catch (_) { return iso; }
  };
  const sameCategory = (a, b) => norm(a) === norm(b);
  const newest = (a, b) => String(b.capturedAt || b.scoreCapturedAt || '').localeCompare(String(a.capturedAt || a.scoreCapturedAt || ''));

  let matches = [], loadedRows = [], activePeriod = 'past', periodLoaded = false;
  let publishedAt = '', pendingLoad = null, periodTitle, periodNote, pastButton, liveButton, upcomingButton, seasonButton; let seasonJump=false, pageStart=0; const PAGE_SIZE=60;
  let panel, navButton, clubFilter, categoryFilter, content, counter, status, missingActaButton, missingResultButton;
  let availableCategories=[], selectedCategory=null;
  let onlyMissingActa = false, onlyMissingResult = false;
  const adminAllowed = () => window.ZonaOKAdminDevice?.allowed() === true;
  let heCompleteActaKeys=new Set();
  const hasHEActa=row=>window.ZonaOKFederacions?.hasActa(row)===true;
  let hcActaVerification=null,hcActaVerificationAt=0,hcActaVerificationPromise=null;
  function loadHCActaVerification(){
    if(hcActaVerificationPromise)return hcActaVerificationPromise;
    if(Date.now()-hcActaVerificationAt<300000)return Promise.resolve(hcActaVerification);
    hcActaVerificationAt=Date.now();
    hcActaVerificationPromise=optionalJson('imports/jugadors-maintenance-state.json').then(packet=>{
      if(packet?.matches&&typeof packet.matches==='object')hcActaVerification=packet.matches;
      return hcActaVerification;
    }).finally(()=>{hcActaVerificationPromise=null});
    return hcActaVerificationPromise;
  }
  const heActaKey=row=>String(row.leagueId||row.league||'').replace(/^HE:/,'')+'|'+String(row.officialMatchId||row.matchId||'').replace(/^HE:/,'');
  const recentActaUrl = row => row.federation==='HE'?'':(window.ZonaOKActaLinks?.savedUrl(row)||window.ZonaOKActes?.url(row,row.leagueId||'live')||'');
  // Només una acta VALIDADA deixa de ser pendent: IDP o URL sols no acrediten l'acta.
  function missingActa(row, heComplete=heCompleteActaKeys, federations=typeof window!=='undefined'?window.ZonaOKFederacions:null, hcState=hcActaVerification){
    if(norm(row.actaState)==='ADMINISTRATIVE')return false;
    if(row.federation==='HE'||row.federation==='WS')return !completeActa(row,heComplete,federations,hcState);
    if(/^OK\s*LIGA(?:\s|$)/.test(norm(row.competition)))return false;
    // Until the independent HC verification index arrives, use the published
    // availability flag. Once loaded, apply the same check as the Acta button.
    if(hcState===null)return norm(row.actaState)!=='AVAILABLE';
    return !completeActa(row,heComplete,federations,hcState);
  }
  const hcActasByMatch = new WeakMap();
  function hcActaFingerprint(entry){
    try{const f=JSON.parse(entry?.fingerprint);return Array.isArray(f)?f:null;}catch{return null;}
  }
  function hcActaAgrees(f,row){
    return !!f&&validResult(row)&&f[0]!=null&&f[1]!=null&&Number(f[0])===Number(row.homeScore)&&Number(f[1])===Number(row.awayScore);
  }
  // An official group can differ from the parent used to display the match.
  function hcActaAlias(state,id,row){
    if(!state||!/^\d+$/.test(id)||!row.actaUrl||norm(row.status)!=='FINAL')return false;
    let index=hcActasByMatch.get(state);
    if(!index){
      index=new Map();
      for(const [key,entry] of Object.entries(state)){
        const match=/^\d+\|(\d+)$/.exec(key);
        if(!match||entry?.status!=='verified'||entry.partial!==false)continue;
        const f=hcActaFingerprint(entry);
        if(!f||norm(f[2])!=='FINAL'||norm(f[3])!=='AVAILABLE'||typeof f[4]!=='string'||!f[4])continue;
        let entries=index.get(match[1]);if(!entries)index.set(match[1],entries=[]);
        entries.push(f);
      }
      hcActasByMatch.set(state,index);
    }
    return (index.get(id)||[]).filter(f=>f[4]===row.actaUrl&&hcActaAgrees(f,row)).length===1;
  }
  // A link or partial summary is not proof of a complete imported report.
  function completeActa(row, heComplete=heCompleteActaKeys, federations=typeof window!=='undefined'?window.ZonaOKFederacions:null, hcState=hcActaVerification){
    if(row.federation==='WS')return !!federations?.wsActa(row);
    if(row.federation==='HE')return heComplete.has(heActaKey(row));
    if(norm(row.actaState)!=='AVAILABLE')return false;
    const id=String(row.matchId||row.idp||'');
    const key=String(row.leagueId||row.league||'')+'|'+id;
    const entry=hcState?.[key];
    if(!entry)return key!=='4789|152687'&&hcActaAlias(hcState,id,row);
    if(entry.status!=='verified'||entry.partial===true)return false;
    if(key==='4789|152687'&&!(Date.parse(entry.checkedAt)>Date.parse('2026-12-12T20:15:00Z')))return false;
    if(entry.fingerprint){
      const f=hcActaFingerprint(entry);
      if(!f||(validResult(row)&&!hcActaAgrees(f,row))||(f[4]&&f[4]!==row.actaUrl))return false;
    }
    return true;
  }
  function syncMissingActa(){
    const enabled = adminAllowed() && activePeriod === 'past';
    if (!enabled) onlyMissingActa = onlyMissingResult = false;
    if(missingActaButton){missingActaButton.hidden = !enabled;missingActaButton.setAttribute('aria-pressed',String(onlyMissingActa));}
    if(missingResultButton){missingResultButton.hidden = !enabled;missingResultButton.setAttribute('aria-pressed',String(onlyMissingResult));}
  }

  function combinedAgenda(data) {
    const source = Array.isArray(data?.agenda?.rows) ? data.agenda.rows : [];
    // L'Agenda defineix els partits; ni En directe ni SCORE creen partits nous.
    const byKey = new Map();
    for (const r of source) {
      if (!r || !/^20\d\d-\d\d-\d\d$/.test(String(r.iso)) ||
          !/^\d{1,2}:\d\d$/.test(String(r.time)) || !r.home || !r.away) continue;
      const normalized = {...r, time: String(r.time).padStart(5, '0')};
      const k = key(normalized);
      if (!byKey.has(k) || newest(normalized, byKey.get(k)) < 0) byKey.set(k, normalized);
    }
    const agenda = [...byKey.values()];
    const scored = [...(Array.isArray(data?.scoreUpdates?.rows) ? data.scoreUpdates.rows : []),
      ...(Array.isArray(data?.live?.rows) ? data.live.rows : [])]
      .filter(s => s && validResult(s));
    const prepared = agenda.map(a => {
      const candidates = scored.filter(s => pairsMatch(a, {...s, time: String(s.time || '').padStart(5, '0')}))
        .filter(s => agenda.filter(other => pairsMatch(other, {...s, time: String(s.time || '').padStart(5, '0')})).length === 1)
        .sort(newest);
      if (!candidates.length) return a;
      const result = candidates[0];
      return {...a, homeScore: Number(result.homeScore), awayScore: Number(result.awayScore),
        scoreSource: 'En directe', scoreCapturedAt: result.capturedAt || ''};
    });
    const upper = madridTimeKey(new Date());
    const lower = madridTimeKey(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));
    return prepared.filter(r => {
      const dt = rowDateKey(r);
      return dt >= lower && dt <= upper &&
        !/EN JOC|EN DIRECTE|PLAYING|LIVE|IN PROGRESS/i.test(String(r.status || ''));
    }).sort((a, b) => rowDateKey(b).localeCompare(rowDateKey(a)) ||
      norm(a.competition).localeCompare(norm(b.competition), 'ca'));
  }

  // Tres estats excloents. Si FECAPA no informa l'estat en viu, només
  // inferim un partit en joc durant els primers 120 minuts des de l'hora prevista.
  // Sense resultat ni final confirmat, el partit surt del seguiment als 180 minuts.
  // Aquest canvi és només de visualització: no acredita un final oficial.
  const LIVE_ESTIMATE_MINUTES = 120;
  const PENDING_RESULT_LIMIT_MINUTES = 180;
  const cancelledStatus = /AJORNAT|APLAZADO|CANCEL|SUSPES|SUSPENDIDO|ANUL/;
  const liveStatus = /EN JOC|EN DIRECTE|(?:^| )LIVE(?: |$)|IN PROGRESS|PLAYING|DESCANS|PRIMERA PART|SEGONA PART|EN JUEGO|EN CURSO|DESCANSO|PRIMER TIEMPO|SEGUNDO TIEMPO/;
  const finalStatus = /(?:^| )(?:FINAL|FINALITZAT|FINALIZADO|ACABAT|TERMINAT|TERMINADO|FINISHED|FULL TIME)(?: |$)/;
  // Nacional Catalana publica gols i obre l'acta durant el partit.
  const isNacional = r => /\bNACIONAL CATALANA\b/.test(norm(r.competition));
  function confirmedFinish(r, current) {
    const state=norm(r.status), acta=norm(r.actaState);
    const explicitLive=liveStatus.test(state);
    if(finalStatus.test(state) || r.finalDetectedAt || finalStatus.test(acta)) return true;
    if(explicitLive) return false;
    if(r.federation==='HE')return validResult(r)&&(r.iso<current.slice(0,10)||((new Date(current+':00Z')-new Date(rowDateKey(r)+':00Z'))/60000)>=150);
    if(!isNacional(r)) return acta==='AVAILABLE' || validResult(r);
    // Compatibilitat amb actes històriques: marcador oficial d'Agenda,
    // acta disponible i comprovació feta en un dia posterior al partit.
    // Una acta oberta o un marcador d'En directe no demostren el final.
    const checked=new Date(r.actaCheckedAt || '');
    return !state && acta==='AVAILABLE' && validResult(r) &&
      norm(r.scoreSource)==='AGENDA' && Number.isFinite(checked.getTime()) &&
      madridTimeKey(checked).slice(0,10)>r.iso && r.iso<current.slice(0,10);
  }
  function rowsInPeriod(rows, period, now = new Date()) {
    const current = madridTimeKey(now);
    const civilNow = new Date(current + ':00Z');
    const localShift = days => {
      const d = new Date(civilNow);
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0,16);
    };
    const recentEdge = localShift(-7), futureEdge = localShift(7);
    // Reject out-of-range dates before consulting the incident archive. Overlay
    // scores/status can change period membership, but never fixture date/time.
    return rows.filter(r=>{
      if(!r||!/^20\d\d-\d\d-\d\d$/.test(String(r.iso))||!/^\d{2}:\d{2}$/.test(String(r.time))||!r.home||!r.away)return false;
      const dt=rowDateKey(r);
      return period==='past'?dt>=recentEdge&&dt<=current:period==='upcoming'?dt>current&&dt<=futureEdge:period==='live'?dt<=current:true;
    }).map(r=>typeof window!=='undefined'?(window.ZonaOKLiveIncidents?.overlayScore(r)||r):r).filter(r => {
      if (!r || !/^20\d\d-\d\d-\d\d$/.test(String(r.iso)) ||
          !/^\d{2}:\d{2}$/.test(String(r.time)) || !r.home || !r.away) return false;
      const dt = rowDateKey(r);
      if(period==='past'&&(dt<recentEdge||dt>current))return false;
      if(period==='upcoming'&&(dt<=current||dt>futureEdge))return false;
      if(period==='live'&&dt>current)return false;
      const state = norm(r.status);
      if (cancelledStatus.test(state)) return false;
      if(period==='season')return true;
      const explicitLive = liveStatus.test(state);
      const finished = confirmedFinish(r,current);
      if (period === 'upcoming') return dt > current && dt <= futureEdge && !finished && !explicitLive;
      const elapsed = (civilNow - new Date(dt + ':00Z')) / 60000;
      const expiredWithoutResult = !explicitLive && !validResult(r) && elapsed >= PENDING_RESULT_LIMIT_MINUTES;
      if (period === 'past') return dt >= recentEdge && dt <= current && (finished || expiredWithoutResult);
      if (period !== 'live' || finished || expiredWithoutResult || dt > current) return false;
      return elapsed >= 0 && (explicitLive || dt >= recentEdge);
    }).sort((a,b) => (period === 'past' ? rowDateKey(b).localeCompare(rowDateKey(a)) : rowDateKey(a).localeCompare(rowDateKey(b))) ||
      norm(a.competition).localeCompare(norm(b.competition),'ca'));
  }

  function missingResult(row, now=new Date()){
    if(!row||validResult(row)||liveStatus.test(norm(row.status))||cancelledStatus.test(norm(row.status))||/POSTPONED|ABANDONED|SUSPENDED|DEFERRED|NO DISPUTAD/.test(norm(row.status)))return false;
    return rowsInPeriod([row],'past',now).length>0;
  }
  function sharedMatchLiveLabel(row, now=new Date()){
    if(!rowsInPeriod([row],'live',now).length)return '';
    const confirmed=liveStatus.test(norm(row.status))||(isNacional(row)&&validResult(row));
    const elapsed=(new Date(madridTimeKey(now)+':00Z')-new Date(rowDateKey(row)+':00Z'))/60000;
    return confirmed?'LIVE':elapsed>=LIVE_ESTIMATE_MINUTES?'Pendent de resultat':'En joc';
  }
  if(typeof window!=='undefined')window.ZonaOKMatchLiveLabel=sharedMatchLiveLabel;

  function selectPeriod(period, focusRow) {
    const previous=activePeriod;activePeriod = ['past','live','upcoming','season'].includes(period) ? period : 'past';if(previous!==activePeriod){pageStart=0;seasonJump=activePeriod==='season';}
    const future = activePeriod === 'upcoming', live = activePeriod === 'live';
    pastButton.setAttribute('aria-pressed',String(activePeriod === 'past'));
    liveButton.setAttribute('aria-pressed',String(live));
    upcomingButton.setAttribute('aria-pressed',String(future));seasonButton.setAttribute('aria-pressed',String(activePeriod==='season'));
    periodTitle.textContent = activePeriod==='season'?'Temporada':future ? 'Pròxims partits' : live ? 'Partits en joc' : 'Partits';
    periodNote.textContent = activePeriod==='season'?'Tota l’agenda · Ordre cronològic':future ? 'Pròxims 7 dies · Més propers primer' :
      live ? 'Partits en curs i pendents de resultat oficial' :
      'Darrers 7 dies · Partits finalitzats i sense resultat';
    syncMissingActa();
    if(!periodLoaded){renderFriendlies(0);return;}
    matches = rowsInPeriod(loadedRows.filter(r=>allowResult(r)), activePeriod);
    updateClubOptions();
    updateCategoryOptions();
    return renderCards(focusRow);
  }

  async function readJson(path){
    const response=await fetch(path,{cache:'no-cache'});
    if(!response.ok)throw Error('No s’ha pogut llegir '+path);
    return response.json();
  }
  async function optionalJson(path){try{return await readJson(path)}catch{return null}}
  function mergeHELive(rows,packet){
    if(packet?.source!=='RFEP'||!Array.isArray(packet.rows))return rows;
    const league=r=>String(r.leagueId||'').replace(/^HE:/,'');
    const mid=r=>String(r.officialMatchId||r.matchId||'').replace(/^HE:/,'');
    const id=r=>/^\d{3,10}$/.test(league(r))&&/^\d{3,10}$/.test(mid(r))?league(r)+'|'+mid(r):'';
    const slot=r=>/^\d{3,10}$/.test(league(r))&&/^20\d\d-\d\d-\d\d$/.test(String(r.iso))&&/^\d{2}:\d{2}$/.test(String(r.time))&&norm(r.home)&&norm(r.away)?
      [league(r),r.iso,r.time,norm(r.home),norm(r.away)].join('|'):'';
    const ids=new Map(),slots=new Map(),agendaSlots=new Map();
    const insert=(m,k,r)=>{if(k)m.set(k,m.has(k)?null:r)};
    for(const r of packet.rows){if(!r)continue;insert(ids,id(r),r);insert(slots,slot(r),r);}
    for(const r of rows)if(r?.federation==='HE')insert(agendaSlots,slot(r),r);
    return rows.map(a=>{
      if(a?.federation!=='HE')return a;
      const aid=id(a),key=slot(a);
      let r=aid?ids.get(aid):undefined;
      if(aid&&ids.has(aid)&&!r)return a;
      if(!r){
        // No ID is not a license to guess: both sides must identify exactly
        // one fixture by the league, date, kickoff and complete team names.
        if(!key||agendaSlots.get(key)!==a)return a;
        r=slots.get(key);
        if(!r||(mid(a)&&mid(r)&&mid(a)!==mid(r))||(id(r)&&ids.get(id(r))!==r))return a;
      }
      if(a.iso!==r.iso||norm(a.home)!==norm(r.home)||norm(a.away)!==norm(r.away))return a;
      const state=norm(r.status),final=finalStatus.test(state),playing=liveStatus.test(state);
      if(!final&&!playing&&!cancelledStatus.test(state))return a;
      if(!final&&(finalStatus.test(norm(a.status))||a.finalDetectedAt))return a;
      const observed=r.scoreUpdatedAt||r.capturedAt||packet.capturedAt||'';
      const previous=a.scoreCapturedAt||a.scoreUpdatedAt||'';
      if(Number.isFinite(Date.parse(observed))&&Number.isFinite(Date.parse(previous))&&Date.parse(observed)<Date.parse(previous))return a;
      return {...a,...(!mid(a)&&id(r)?{officialMatchId:mid(r),matchId:'HE:'+mid(r),id:'HE:'+mid(r)}:{}),status:r.status,...(validResult(r)?{homeScore:Number(r.homeScore),awayScore:Number(r.awayScore),scoreSource:'HE directe',scoreCapturedAt:observed}:{})};
    });
  }
  function mergeHEPublished(rows,results,live){
    if(results?.source==='RFEP'&&Array.isArray(results.rows)){
      rows=mergeHELive(rows,{...results,rows:[...results.rows,...(Array.isArray(results.finalsSenseId)?results.finalsSenseId:[])]});
    }
    return mergeHELive(rows,live);
  }
  async function loadData(force=false) {
    const F=window.ZonaOKFederacions,mode=resultsMode();
    const espPromise=mode==='cat'?Promise.resolve(null):F.load('agenda',true);
    const livePromise=mode==='cat'?Promise.resolve(null):F.load('directe',true);
    const resultPromise=mode==='cat'?Promise.resolve(null):F.load('resultats',true);
    if(mode==='esp'){
      const [he,livePacket,resultPacket]=await Promise.all([espPromise,livePromise,resultPromise]);if(!he)throw Error('No s’ha pogut llegir el calendari HE.');
      publishedAt=[he.capturedAt||he.reconciledAt,livePacket?.capturedAt,resultPacket?.capturedAt,resultPacket?.finalsSenseIdCapturedAt].filter(Boolean).sort().at(-1)||'';
      const rows=mergeHEPublished(he.rows,resultPacket,livePacket);
      return {__all:true,rows,agendaRows:rows};
    }
    const [packet,,livePacket,resultPacket]=await Promise.all([typeof window.ZonaOKReadAgendaPacket==='function'?window.ZonaOKReadAgendaPacket(force):readJson('zonaok-tots-partits.json').then(raw=>{if(raw?.schema!=='zonaok-partits-total-v1'||!Array.isArray(raw.matches))throw Error('Catàleg principal HC invàlid');return {...raw,schema:'zonaok-all-v1',kind:'agenda',rows:raw.matches,capturedAt:raw.updatedAt,publishedAt:raw.updatedAt};}),espPromise,livePromise,resultPromise]);
    if(packet?.schema!=='zonaok-all-v1'||packet?.kind!=='agenda'||!Array.isArray(packet.rows)||!packet.rows.length)throw Error('L’agenda total no té el format esperat.');
    publishedAt=[packet.capturedAt||packet.publishedAt,livePacket?.capturedAt,resultPacket?.capturedAt,resultPacket?.finalsSenseIdCapturedAt].filter(Boolean).sort().at(-1)||'';
    const rows=mergeHEPublished(F?.agendaRows(packet.rows,mode)||packet.rows,resultPacket,livePacket);
    return {__all:true,rows,agendaRows:rows};
  }

  // Enllaços d'acta independents de l'Agenda. No modifiquen marcadors ni filtres.
  function enrichActes(rows,data) {
    if (data?.schema !== 'zonaok-actes-total-v1' || data?.kind !== 'actes-total' || !Array.isArray(data.rows)) return rows;
    const linked = new Map();
    const ambiguous = new Set();
    for (const f of data.rows) {
      if (!f || typeof f.key !== 'string' || !/^\d{3,10}$/.test(String(f.leagueId || '')) ||
          !/^\d{4,10}$/.test(String(f.matchId || ''))) continue;
      try {
        const u = new URL(String(f.actaUrl || ''));
        if (u.protocol !== 'https:' || !['www.hoqueipatins.fecapa.cat','hoqueipatins.fecapa.cat'].includes(u.hostname) ||
            u.searchParams.get('liga') !== String(f.leagueId) || u.searchParams.get('partido') !== String(f.matchId)) continue;
      } catch (_) { continue; }
      if (linked.has(f.key) && linked.get(f.key).matchId !== String(f.matchId)) ambiguous.add(f.key);
      else linked.set(f.key, f);
    }
    return rows.map(row => {
      if(row.federation==='HE')return row;
      const k = key(row), f = linked.get(k);
      if (!f || ambiguous.has(k) || (row.matchId && String(row.matchId) !== String(f.matchId)) ||
          (row.leagueId && String(row.leagueId) !== String(f.leagueId)) ||
          (row.actaUrl && row.actaUrl !== f.actaUrl)) return row;
      return {...row, matchId: String(f.matchId), id: row.id || String(f.matchId),
        leagueId: row.leagueId || String(f.leagueId), actaUrl: f.actaUrl};
    });
  }

  // IDP recuperats pel flux d'incidències. No modifiquen l'estat ni el marcador.
  function mergeLiveIds(rows, packet) {
    if(packet?.schema!=='zonaok-live-idp-v1'||packet?.season!=='2026/2027'||!Array.isArray(packet.rows))return rows;
    const entries=new Map(), conflicts=new Set(), byId=new Map();
    for(const f of packet.rows){
      const league=norm(f?.competition)==='NACIONAL CATALANA MASCULINA'?'4774':norm(f?.competition)==='NACIONAL CATALANA FEMENINA'?'4775':'';
      const mid=String(f?.matchId||'');
      if(!league||String(f.leagueId)!==league||!/^\d{4,10}$/.test(mid)||f.actaUrl!=='https://www.hoqueipatins.fecapa.cat/?partido='+mid)continue;
      const k=key(f), pair=league+'|'+mid;
      if(entries.has(k)&&entries.get(k).matchId!==mid)conflicts.add(k);
      if(byId.has(pair)&&byId.get(pair)!==k){conflicts.add(k);conflicts.add(byId.get(pair));}
      entries.set(k,{leagueId:league,matchId:mid});byId.set(pair,k);
    }
    const counts=new Map();
    for(const row of rows){const k=key(row);if(entries.has(k))counts.set(k,(counts.get(k)||0)+1);}
    return rows.map(row=>{
      if(row.federation==='HE')return row;
      const k=key(row), f=entries.get(k);
      if(!f||conflicts.has(k)||counts.get(k)!==1||(row.matchId&&String(row.matchId)!==f.matchId)||(row.leagueId&&String(row.leagueId)!==f.leagueId))return row;
      return {...row,...f,actaUrl:row.actaUrl||'https://www.hoqueipatins.fecapa.cat/?liga='+f.leagueId+'&vista=calendar&partido='+f.matchId};
    });
  }


  function buildTeam(name, importedLogo, row, side) {
    const team = make('div', 'side');
    const crest = make('div', 'crest');
    const catalog=row?.[side+'Catalog'];
    const club = clubOf(catalog?.name||name);
    const logo = club === 'barca' ? '234' : club === 'celoni' ? '281' : '';
    const trusted = /^https:\/\/sidgad\.cloud\/(?:fecapa|rfep|fep)\/images\/logos_clubes\/[a-z0-9][a-z0-9_-]*\.(?:png|gif)$/i.test(String(importedLogo||'')) ? importedLogo : '';
    if (logo || trusted) {
      const image = make('img');
      image.src = trusted || `https://sidgad.cloud/fecapa/images/logos_clubes/${logo}.png`;
      image.alt = '';
      image.loading = 'lazy';
      image.onerror = () => crest.replaceChildren(make('span', 'crest-fallback', name.charAt(0)));
      crest.append(image);
    } else crest.append(make('span', 'crest-fallback', String(name).charAt(0).toUpperCase()));
    const label=catalog?name:displayTeamName(name,row,side);
    const nameNode=make('strong','',label);
    team.append(crest,nameNode);
    const exact=catalog?{...row,[side]:catalog.name,competition:catalog.category,federation:catalog.scope,
      ...(catalog.teamId?{[side+'TeamId']:catalog.teamId}:{})}:row;
    if (window.ZonaOKCompactFavoriteSide?.(exact,side) || row?.[side+'Followed']===true) nameNode.classList.add('zok-followed-team-name');
    if(catalog||!row?.followedTournament)window.ZonaOKTeamLink?.bind(team,exact,side,label);
    return team;
  }

  function heVideoPlatform(url){
  if(/^https:\/\/www\.okliga\.tv\/player\/\d+$/.test(url))return 'OK Liga TV';
  if(/^https:\/\/www\.youtube\.com\/(?:watch\?v=|live\/)[A-Za-z0-9_-]{11}$/.test(url))return 'YouTube';
  if(/^https:\/\/www\.siroko\.com\/tv\/es\/video\/[a-z0-9-]+$/.test(url))return 'Siroko';
  if(/^https:\/\/tiivii\.tv\/(?:videodetail|player)\/\d+(?:\/[A-Za-z0-9_%.-]+)?$/.test(url))return 'Tiivii';
  if(/^https:\/\/laxarxames\.cat\/movie-details\/\d+$/.test(url))return 'La Xarxa+';
  if(/^https:\/\/www\.esportplus\.tv\/stream\/\d+$/.test(url))return 'EsportPlus';
  if(/^https:\/\/sites\.google\.com\/view\/chp-tv\/player\/[^/?#\\]+$/.test(url)){
    try{const slug=decodeURIComponent(url.substring(url.lastIndexOf('/')+1));if(/^[\p{L}\p{N} _.-]+$/u.test(slug)&&slug.trim()&&slug!=='.'&&slug!=='..')return 'CHP TV'}catch{}
  }
  return '';
}
  function videoLink(row){
    const url=String(row.videoUrl||''),ws=row.federation==='WS',he=row.federation==='HE';
    const platform=ws?(/^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/.test(url)?'WSE Rink Hockey TV':''):he?heVideoPlatform(url):(/^https:\/\/www\.okliga\.tv\/player\/\d+$/.test(url)?'OK Liga TV':'');
    if(!platform)return null;
    const link=make('a','zok-video-link');const camera=document.createElementNS('http://www.w3.org/2000/svg','svg');camera.setAttribute('viewBox','0 0 24 24');camera.setAttribute('fill','currentColor');camera.setAttribute('aria-hidden','true');camera.innerHTML='<rect x="2" y="5" width="14" height="14" rx="3"/><path d="M17 9l5-3v12l-5-3z"/>';link.append(camera,document.createTextNode('Vídeo'));link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.title='Veure el partit a '+platform;link.setAttribute('aria-label',link.title);
    return link;
  }
  function buildCard(row, friendlyBadge, friendlyMore, friendlyActions) {
    if(activePeriod==='live'&&!friendlyBadge)row=window.ZonaOKLiveIncidents?.overlayScore(row)||row;
    const card = make('article', 'match gray');
    card.classList.add('zok-recent-card');
    window.ZonaOKApplyFavoriteCardColor?.(card,row);

    // Disseny compacte de la versió facilitada: només dues línies per partit.
    // Capçalera: categoria, hora, data i Acta (sense pista ni «Marcador Agenda»).
    const top = make('div', 'match-top');
    const category = make('span', 'pill', row.competition || 'Categoria no informada');
    category.title = row.competition || 'Categoria no informada';
    const time = make('strong', 'zok-recent-time', row.time);
    const date = make('small', 'zok-recent-day', prettyDate(row.iso));
    top.append(category, time, date);
    if(friendlyBadge){
      card.classList.add('zok-friendly-card','zok-friendly-results-card');
      const extra=make('div','zok-friendly-header-extra');extra.append(friendlyBadge,friendlyMore);top.append(extra);
      const teams=make('div','teams'),center=make('div','middle');
      center.append(make('strong','score',validResult(row)?Number(row.homeScore)+' : '+Number(row.awayScore):'– : –'));
      if(row.friendlyLive){card.classList.add('zok-live-card');if(validResult(row))card.classList.add('zok-live-score');const status=make('small','zok-recent-live is-live'),dot=make('span','zok-live-dot');dot.setAttribute('aria-hidden','true');status.append(dot,make('span','',row.friendlyLive.phaseLabel==='Descans'?'Descans':'En joc'));status.title=row.friendlyLive.official?'Marcador provisional · UE Horta':'Partit en joc';center.append(status);}
      else if(row.friendlyFinal)center.append(make('small','score-note','Final'));
      teams.append(buildTeam(row.home,row.homeLogo,row,'home'),center,buildTeam(row.away,row.awayLogo,row,'away'));
      card.append(top,teams);if(friendlyActions)card.append(friendlyActions);return card;
    }
    const primary=make('div','zok-recent-primary');
    top.append(primary);
    const hc=row.federation!=='HE'&&row.federation!=='WS';
    const heLive=activePeriod==='live'&&row.federation==='HE';
    const liveActa=activePeriod==='live' && (isNacional(row)||heLive);
    const nacionalLeague=norm(row.competition)==='NACIONAL CATALANA MASCULINA'?'4774':norm(row.competition)==='NACIONAL CATALANA FEMENINA'?'4775':'';
    const actaUrl=recentActaUrl(row)||(liveActa&&nacionalLeague?window.ZonaOKActes?.url(row,nacionalLeague)||'':'');
    const heActa=row.federation==='HE'&&hasHEActa(row);
    const wsActa=row.federation==='WS'&&window.ZonaOKFederacions?.hasActa(row)===true;
    const wsPartial=wsActa&&!window.ZonaOKFederacions?.wsActa(row)&&!!window.ZonaOKFederacions?.wsPartial(row);
    if(wsActa || heLive || heActa || actaUrl || (liveActa&&nacionalLeague)){
      const acta=make('button','zok-recent-acta'+(liveActa?' zok-recent-acta-live':heActa?' zok-recent-acta-he':''),wsPartial?'Resum':liveActa?'ACTA':'Acta');
      acta.type='button';
      const incomplete=activePeriod==='past'&&!completeActa(row);
      if(incomplete){acta.classList.add('zok-recent-acta-incomplete');acta.title='Acta parcial o pendent de verificació completa';}
      acta.setAttribute('aria-label',incomplete?'Obrir l’acta · parcial o pendent de verificació':liveActa?'Obrir les incidències del partit a ZonaOK':'Veure la fitxa i l’acta del partit');
      acta.onclick=()=>{if(wsActa){window.ZonaOKWSActa?.open(row);return;}if(heLive){window.ZonaOKLiveIncidents?.open(row,'',row.leagueId);return;}if(heActa){window.ZonaOKActaFitxa?.open(row);return;}if(liveActa){if(!window.ZonaOKLiveIncidents?.open(row,actaUrl,nacionalLeague))alert('No s’ha pogut obrir el registre de ZonaOK. Recarrega l’aplicació i torna-ho a provar.');}else window.ZonaOKActaFitxa.open(row,actaUrl);};
      primary.append(acta);
    }

    // Segona línia: escuts (inclosos els clubs nous), equips i marcador.
    const teams = make('div', 'teams');
    const center = make('div', 'middle');
    const score = activePeriod !== 'upcoming' && (activePeriod!=='season'||rowDateKey(row)<=madridTimeKey(new Date())) && validResult(row) ? `${Number(row.homeScore)} : ${Number(row.awayScore)}` : '– : –';
    const community=activePeriod==='live'&&!validResult(row)?window.ZonaOKCommunity?.communityScore?.(row):null;
    center.append(make('strong', 'score', community?community.home+' : '+community.away:score));
    if(activePeriod==='live'){
      const liveScore=validResult(row);
      const confirmed=liveStatus.test(norm(row.status)) || (isNacional(row)&&liveScore);
      card.classList.add('zok-live-card');
      if(liveScore)card.classList.add('zok-live-score');
      const overdue=!confirmed && (new Date(madridTimeKey(new Date())+':00Z')-new Date(rowDateKey(row)+':00Z'))/60000>=LIVE_ESTIMATE_MINUTES;
      const label=make('small','zok-recent-live'+(confirmed?' is-live':overdue?' is-pending-result':' is-estimated'));
      const dot=make('span','zok-live-dot');
      dot.setAttribute('aria-hidden','true');
      label.append(dot,make('span','',confirmed?'LIVE':overdue?'Pendent de resultat':'En joc'));
      label.title=confirmed?(liveScore?'Marcador provisional de '+(row.federation==='HE'?'RFEP':'FECAPA'):'Partit en directe'):overdue?'Hora prevista superada · pendent de resultat oficial':'Hora d’inici prevista · pendent de confirmar';
      label.setAttribute('aria-label',label.title);
      if(community){label.className='zok-recent-live is-community';label.replaceChildren(make('span','','Usuaris · prov.'));label.title='Marcador provisional anotat pels usuaris; no és oficial de FECAPA';label.setAttribute('aria-label',label.title);}
      center.append(label);
    } else if((activePeriod==='past'||activePeriod==='season'&&rowDateKey(row)<madridTimeKey(new Date())&&confirmedFinish(row,madridTimeKey(new Date()))) && !validResult(row)){
      const label=make('small','zok-recent-live is-pending-result','Sense resultat');
      label.title='Sense marcador oficial publicat; no implica que el partit s’hagi jugat.';
      center.append(label);
    }
    teams.append(buildTeam(row.home, row.homeLogo, row, 'home'), center, buildTeam(row.away, row.awayLogo, row, 'away'));
    card.append(top, teams);
    const nacional=row.federation!=='HE'&&isNacional(row);
    const video=nacional?null:videoLink(row);
    const acta=primary.querySelector('.zok-recent-acta');
    if(activePeriod==='live')window.ZonaOKCommunity?.attach(primary,row);
    const annotation=primary.querySelector('.zok-community-trigger');
    const moveActa=Boolean(acta&&(wsActa||(!hc&&video)||(hc&&activePeriod==='live'&&(nacional||annotation))));
    if(video||moveActa){
      card.classList.add('zok-with-video');
      const actions=make('div','zok-video-actions');
      if(moveActa){acta.textContent='';const doc=document.createElementNS('http://www.w3.org/2000/svg','svg');doc.setAttribute('viewBox','0 0 24 24');doc.setAttribute('fill','none');doc.setAttribute('stroke','currentColor');doc.setAttribute('stroke-width','1.8');doc.setAttribute('aria-hidden','true');doc.innerHTML='<path d="M5 2h9l5 5v15H5z"/><path d="M14 2v6h5M8 12h8M8 16h8"/>';acta.append(doc,document.createTextNode('Acta'));actions.append(acta);}
      if(video)actions.append(video);card.append(actions);
    }
    window.ZonaOKFederacions?.markMatch(card,row,top);
    return card;
  }

  function updateClubOptions() {
    const clubs = new Map();
    for (const r of [...matches,...(activePeriod==='live'?(window.ZonaOKFriendlies?.liveResultFixtures?.()||[]):[])]) for (const [name, logo] of [[r.home,r.homeLogo],[r.away,r.awayLogo]]) {
      const k=teamKey(name,logo,r,name===r.home?'home':'away');
      const label = teamLabel(name,k,r,name===r.home?'home':'away');
      const isUnresolvedCode = /^[A-Z0-9]{2,6}$/.test(norm(label)) && !clubOf(label);
      if (!isUnresolvedCode && !clubs.has(k)) clubs.set(k,label);
    }
    const options = [...clubs.entries()].sort((a,b)=>a[1].localeCompare(b[1],'ca',{sensitivity:'base'})).map(([,label])=>label);
    setSuggestions(clubFilter, options);
  }

  const FAVORITES_CHOICE='Tots els favorits';
  const isFavoriteChoice=value=>norm(value)===norm(FAVORITES_CHOICE);
  const isAllChoice=(value,label)=>!String(value||'').trim()||norm(value)===norm(label);
  function favoriteMatch(row){
    if(row.followedTournament===true)return true;
    let state;try{state=JSON.parse(localStorage.getItem('ZONAOK_FAVORITS_V1')||'{}')}catch(_){return false}
    const sides=['home','away'];
    const names=side=>[row[side],displayTeamName(row[side],row,side)];
    const clubMatch=club=>sides.some(side=>{
      const chosenLogo=state.clubLogoUrls?.[club],logo=row[side+'Logo'];
      if(chosenLogo&&logo&&String(chosenLogo).toLowerCase()===String(logo).toLowerCase())return true;
      return names(side).some(name=>{const known=clubOf(club);return known?clubOf(name)===known:norm(baseClubName(name))===norm(club)});
    });
    if((state.clubs||[]).some(clubMatch))return true;
    return (state.teams||[]).some(id=>{
      if(typeof id!=='string')return false;
      const parts=id.split('|');if(parts.length<3)return false;
      const federation=norm(parts[0]);
      if((federation==='HC'||federation==='HE')&&federation!==(row.federation==='HE'?'HE':'HC'))return false;
      if(catKey(parts.slice(2).join('|'))!==catKey(row.competition))return false;
      return sides.some(side=>names(side).some(name=>canonical(name)===canonical(parts[1])));
    });
  }
  function clubMatches(row,query){
    if(isAllChoice(query,'Tots els clubs'))return true;
    if(isFavoriteChoice(query))return favoriteMatch(row);
    if(row.organizerRosterOnly===true)return false;
    return ['home','away'].some(side=>queryMatches(teamLabel(row[side],teamKey(row[side],row[side+'Logo'],row,side),row,side),query));
  }
  function mountSuggestions(input) {
    const wrap=make('div','zok-suggest-wrap'),menu=make('div','zok-suggestions');
    menu.setAttribute('role','listbox'); input.removeAttribute('list'); input.parentNode.insertBefore(wrap,input); wrap.append(input,menu); input._zokOptions=[];
    const draw=()=>{const q=isAllChoice(input.value,'Tots els clubs')||isFavoriteChoice(input.value)?'':input.value,values=['Tots els clubs',FAVORITES_CHOICE,...input._zokOptions.filter(v=>!q||norm(v).includes(norm(q))).slice(0,40)];menu.replaceChildren(...values.map(value=>{const b=make('button','',value);b.type='button';b.setAttribute('role','option');b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',()=>{input.value=value==='Tots els clubs'?'':value;input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();menu.classList.remove('open')});return b}));menu.classList.toggle('open',document.activeElement===input&&values.length>0)};
    input.addEventListener('focus',draw);input.addEventListener('input',draw);input.addEventListener('keydown',e=>{if(e.key==='Escape')menu.classList.remove('open')});input.addEventListener('blur',()=>setTimeout(()=>menu.classList.remove('open'),130));input._zokDraw=draw;
  }
  function setSuggestions(input, values) { input._zokOptions=[...new Set(values)]; input._zokDraw?.(); }
  const queryMatches = (value, query) => !query || norm(value).includes(norm(query));

  function mountCategorySuggestions(input) {
    const wrap=make('div','zok-suggest-wrap'),menu=make('div','zok-suggestions zok-category-suggestions');
    menu.setAttribute('role','listbox');input.parentNode.insertBefore(wrap,input);wrap.append(input,menu);
    let suppress=false;
    const draw=()=>{
      const q=isAllChoice(input.value,'Totes les competicions')||isFavoriteChoice(input.value)?'':catKey(input.value);
      const families=new Set(availableCategories.filter(x=>!q||x.key.includes(q)).map(x=>x.family));
      const options=[{label:'Totes les competicions',key:'',kind:'special'},{label:FAVORITES_CHOICE,key:catKey(FAVORITES_CHOICE),kind:'special'},...availableCategories.filter(x=>!q||(families.has(x.family)&&(x.kind==='family'||x.key.includes(q)||x.family.includes(q))))];
      menu.replaceChildren(...options.map(option=>{
        const button=make('button',option.kind==='group'?'zok-category-group':'zok-category-family',option.label);
        button.type='button';button.setAttribute('role','option');button.setAttribute('aria-selected',String(selectedCategory?.key===option.key));
        button.addEventListener('mousedown',e=>e.preventDefault());
        button.addEventListener('click',()=>{selectedCategory=option.kind==='special'?null:option;input.value=option.key?option.label:'';suppress=true;menu.classList.remove('open');pageStart=0;if(activePeriod==='season')seasonJump=true;renderCards();});
        return button;
      }));
      menu.classList.toggle('open',!suppress&&document.activeElement===input&&options.length>0);
    };
    input.addEventListener('focus',()=>{suppress=false;draw()});
    input.addEventListener('click',()=>{suppress=false;draw()});
    input.addEventListener('input',()=>{suppress=false;selectedCategory=null;draw();pageStart=0;if(activePeriod==='season')seasonJump=true;renderCards()});
    input.addEventListener('keydown',e=>{if(e.key==='Escape'){suppress=true;menu.classList.remove('open')}});
    input.addEventListener('blur',()=>setTimeout(()=>menu.classList.remove('open'),130));input._zokDraw=draw;
  }
  function updateCategoryOptions(){
    const club=clubFilter.value;
    availableCategories=categoryChoices([...matches,...(activePeriod==='live'?(window.ZonaOKFriendlies?.liveResultFixtures?.()||[]):[])].filter(r=>clubMatches(r,club)));
    categoryFilter._zokDraw?.();
  }

  function renderFriendlies(officialCount=null,pageWindow=null){
    if(content)window.ZonaOKFriendlies?.renderResults(content,{counter,officialCount,period:activePeriod,seasonWindow:activePeriod==='season'?{hasPrevious:pageStart>0,hasNext:pageStart+PAGE_SIZE<officialCount}:null,pageWindow,missing:onlyMissingActa||onlyMissingResult,renderCard:buildCard,matches:r=>clubMatches(r,clubFilter.value)&&categoryMatches(r,categoryFilter.value,availableCategories,selectedCategory)});
  }
  function navigateResultsPage(start){
    pageStart=Math.max(0,start);
    renderCards();
    // Return to the top of the list, retaining the filters and chosen period.
    panel.scrollIntoView({block:'start',behavior:'instant'});
  }
  function pageControl(text,start,next=false){
    const button=make('button','zok-season-more',text);button.type='button';
    if(next)button.dataset.zokSeasonNext='1';
    button.onclick=()=>navigateResultsPage(start);
    return button;
  }
  function renderCards(focusRow) {
    const club = clubFilter.value, category = categoryFilter.value;
    syncMissingActa();
    const now=new Date();
    const selected = matches.filter(r =>
      (!onlyMissingActa || missingActa(r)) &&
      (!onlyMissingResult || missingResult(r,now)) &&
      clubMatches(r,club) &&
      categoryMatches(r,category,availableCategories,selectedCategory));
    const sameFixture = row => focusRow && (row.federation === 'HE') === (focusRow.federation === 'HE') &&
      key(row) === key(focusRow) && matchNumber(row) === matchNumber(focusRow);
    const visibleMatch = focusRow && (selected.find(sameFixture) || (!onlyMissingResult&&focusRow));
    if (visibleMatch && !selected.includes(visibleMatch)) selected.unshift(visibleMatch);
    let focusCard,pageWindow=null;
    counter.textContent = `${selected.length} ${selected.length === 1 ? 'partit' : 'partits'}`;
    content.replaceChildren();
    if (!selected.length) {
      if(activePeriod==='live'){
        const current=madridTimeKey(new Date());
        const upcoming=loadedRows.filter(r=>r&&allowResult(r)&&/^20\d\d-\d\d-\d\d$/.test(String(r.iso))&&/^\d{2}:\d{2}$/.test(String(r.time))&&r.home&&r.away&&rowDateKey(r)>current&&!cancelledStatus.test(norm(r.status))&&!liveStatus.test(norm(r.status))&&!confirmedFinish(r,current)&&clubMatches(r,club)&&categoryMatches(r,category,availableCategories,selectedCategory)).sort((a,b)=>rowDateKey(a).localeCompare(rowDateKey(b))||norm(a.competition).localeCompare(norm(b.competition),'ca'));
        const box=make('div','empty');
        box.append(make('div','',club||category?'Ara no hi ha cap partit en joc amb aquests filtres.':'Ara no hi ha cap partit en joc.'));
        const next=upcoming[0];
        if(next){
          const info=make('div','zok-next-fixture');
          const heading=make('strong','zok-next-heading','El pròxim partit programat és:');
          const card=make('article','zok-next-card');
          card.dataset.zokFederation=next.federation==='HE'?'HE':'HC';
          const top=make('div','zok-next-top');
          top.append(make('span','zok-next-category',next.competition||'Categoria no informada'),make('span','zok-next-fed',next.federation==='HE'?'HE':'HC'));
          const schedule=make('div','zok-next-schedule');
          schedule.append(make('strong','',next.time+' h'),make('span','',prettyDate(next.iso)));
          const teams=make('div','zok-next-teams');
          const center=make('div','zok-next-center');
          center.append(make('strong','','– : –'),make('small','','Programat'));
          teams.append(buildTeam(next.home,next.homeLogo,next,'home'),center,buildTeam(next.away,next.awayLogo,next,'away'));
          card.append(top,schedule,teams);
          if(next.venue)card.append(make('div','zok-next-venue','📍 '+(window.ZonaOKVenueLabel?.(next.venue)??next.venue)));
          const video=videoLink(next);if(video)card.append(video);
          info.append(heading,card);
          box.append(info);
        }else box.append(make('div','','No consta cap pròxim partit programat amb les dades i filtres disponibles.'));
        content.append(box);
      }else{
      const period = activePeriod==='season'?'la temporada':activePeriod === 'upcoming' ? 'els pròxims 7 dies' : 'els darrers 7 dies';
      content.append(make('div', 'empty', activePeriod === 'live' ?
        (window.ZonaOKFederacions?.mode==='esp'?'Encara no tenim informació HE en temps real.':matches.length ? 'No hi ha partits en joc amb aquests filtres.' : 'No hi ha partits HC en joc ara mateix.') :
        (onlyMissingResult?'No hi ha partits sense resultat amb aquests filtres.':matches.length ? 'No hi ha partits amb aquests filtres durant '+period+'.' :
        'No hi ha partits '+(activePeriod === 'past' ? 'finalitzats' : 'programats')+' durant '+period+'.')));
      }
    } else {
    // Avoid creating hundreds (or thousands) of cards at once on iOS.
    // The full count and filters still operate on every match, and each
    // notification can jump directly to the page containing its own match.
    if(activePeriod==='season'&&seasonJump){
      const today=madridTimeKey(new Date()).slice(0,10),i=selected.findIndex(r=>r.iso>=today),pivot=i<0?selected.length-1:i;
      pageStart=Math.floor(Math.max(0,pivot-1)/PAGE_SIZE)*PAGE_SIZE;seasonJump=false;
    }
    if(visibleMatch){const i=selected.indexOf(visibleMatch);if(i>=0&&(i<pageStart||i>=pageStart+PAGE_SIZE))pageStart=Math.floor(i/PAGE_SIZE)*PAGE_SIZE;}
    if(pageStart>=selected.length)pageStart=Math.floor((selected.length-1)/PAGE_SIZE)*PAGE_SIZE;
    const end=Math.min(pageStart+PAGE_SIZE,selected.length),shown=selected.slice(pageStart,end);
    pageWindow={after:pageStart>0?rowDateKey(selected[pageStart-1]):null,through:end<selected.length?rowDateKey(selected[end-1]):null,descending:activePeriod==='past'};
    if(pageStart>0)content.append(pageControl('↑ Partits anteriors',Math.max(0,pageStart-PAGE_SIZE)));
    let lastDay='';for(const row of shown){
      if(activePeriod==='season'&&row.iso!==lastDay){lastDay=row.iso;const heading=make('h3','zok-season-day',prettyDate(row.iso)+(row.iso===madridTimeKey(new Date()).slice(0,10)?' · Avui':''));heading.dataset.zokSeasonDay=row.iso;content.append(heading)}
      const card = buildCard(row);
      card.dataset.zokAgendaTime=rowDateKey(row);
      if (row === visibleMatch) focusCard = card;
      content.append(card);
      if(activePeriod==='past'&&club)window.ZonaOKPaintResult?.(content.lastElementChild,row,()=>{
        if(!clubFilter._zokOptions?.some(v=>norm(v)===norm(club)))return [false,false];
        return ['home','away'].map(side=>norm(teamLabel(row[side],teamKey(row[side],row[side+'Logo'],row,side),row,side))===norm(club));
      });
    }
    if(end<selected.length)content.append(pageControl('Més partits ↓ ('+(selected.length-end)+')',end,true));
    }
    renderFriendlies(selected.length,pageWindow);
    if (publishedAt) {
      try {
        const stamp = new Intl.DateTimeFormat('ca-ES', {
          timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short'
        }).format(new Date(publishedAt));
        status.textContent = `Actualització: ${stamp}`;
      } catch (_) { status.textContent = 'Actualització no disponible'; }
    }
    return focusCard;
  }

  function openNotificationDetails(row) {
    const withTimeline = row.federation === 'HE' || isNacional(row);
    const hcActa = recentActaUrl(row);
    const heActa = row.federation === 'HE' && hasHEActa(row);
    if (withTimeline && activePeriod === 'live') {
      const league = matchLeague(row) || (row.federation !== 'HE' ?
        (norm(row.competition) === 'NACIONAL CATALANA MASCULINA' ? '4774' : '4775') : '');
      if (matchNumber(row) || hcActa) {
        if (window.ZonaOKLiveIncidents?.open(row, hcActa, league)) return;
      }
    }
    if (hcActa || heActa) window.ZonaOKActaFitxa?.open(row, hcActa, withTimeline ? 'Incidències' : 'Resum');
  }

  async function followNotification(route) {
    selectPeriod(notificationPeriod(null, route));
    if (!await openResults(true)) return;
    const row = notificationMatch(loadedRows.filter(allowResult), route);
    const card = selectPeriod(notificationPeriod(row, route), row);
    if (card) card.scrollIntoView({block: 'center', behavior: 'auto'});
    else panel.scrollIntoView({block: 'start', behavior: 'auto'});
    if (row) openNotificationDetails(row);
  }

  async function openResults(preserve=false) {
    document.body.classList.add('zok-recent-mode');
    panel.hidden = false;
    if(!preserve){pageStart=0;selectPeriod('past');} // Sempre obrir els darrers set dies en entrar al menú.
    document.querySelectorAll('.bottom .navbtn').forEach(button =>
      button.classList.toggle('active', button === navButton));
    if(!preserve){
      window.scrollTo({top:0,behavior:'instant'});
      requestAnimationFrame(()=>{if(document.body.classList.contains('zok-recent-mode')&&!panel.hidden)window.scrollTo({top:0,behavior:'instant'})});
    }
    if(pendingLoad)return pendingLoad;
    status.textContent = 'Carregant dades de GitHub…';
    pendingLoad=(async()=>{
      try {
        const mode=resultsMode(),onlyHE=mode==='esp';
        const [data,actes,liveIds,heIndex]=await Promise.all([loadData(preserve),onlyHE?null:optionalJson('zonaok-tots-actes.json'),onlyHE?null:optionalJson('zonaok-live-idp.json'),(mode==='all'||mode==='esp')?window.ZonaOKFederacions?.load('actes-parcials',true):null]);
        if(mode==='cat'||mode==='all')void loadHCActaVerification().then(()=>{if(periodLoaded&&activePeriod==='past'&&!panel.hidden)renderCards()});
        // Mateix ordre de conciliació; lectures de xarxa simultànies.
        const combined=mergeLiveIds(enrichActes(data.rows,actes),liveIds);
        if(mode==='all'||mode==='esp'){
          const F=window.ZonaOKFederacions;
          await F?.ensureActes(combined.filter(row=>row.federation==='HE'&&validResult(row)&&finalStatus.test(norm(row.status))),false);
          heCompleteActaKeys=new Set([...(heIndex?.rows||[]),...(F?.get('actes')?.rows||[])].filter(a=>a.officialValidated===true).map(heActaKey));
        }
        loadedRows=combined;
        setTeamAliases(combined.filter(r=>!cancelledStatus.test(norm(r.status))),data.agendaRows||[]);
        periodLoaded=true;
        if(!panel.hidden)selectPeriod(activePeriod);
        return true;
      } catch (error) {
        if(!periodLoaded){matches=[];content.replaceChildren(make('div','empty',error.message||'No s’han pogut carregar els partits.'));counter.textContent='0 partits'}
        status.textContent = periodLoaded?'No s’han pogut actualitzar els JSON · Dades anteriors conservades':'No s’han pogut llegir els JSON publicats';
        return false;
      } finally {pendingLoad=null}
    })();
    return pendingLoad;
  }

  function install() {
    const grid = document.querySelector('.zok-nav-fixed') || document.querySelector('.bottom .navgrid');
    const bottomNav = document.querySelector('.zok-bottom-nav') || grid;
    const main = document.querySelector('main.app');
    if (!grid || !main || document.getElementById(ID)) return;
    const route = notificationRoute(window.location.search);
    if (route) notificationMode = route.federation === 'HE' ? 'esp' : 'cat';
    const stylesheet = make('style');
    stylesheet.textContent = `
      /* V2 · SET botons compactes en UNA fila, també a l'iPhone. */
      .bottom{padding:6px 5px calc(env(safe-area-inset-bottom) + 6px)}
      .bottom .bottom-title{display:none}
      .bottom .navgrid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;align-items:stretch}
      .bottom .navbtn{min-width:0;width:100%;min-height:57px;height:57px;padding:5px 1px;gap:3px;border-radius:10px}
      .bottom .navbtn > span{font-size:19px;line-height:1;display:grid;place-items:center;max-width:100%;min-width:0;min-height:24px}
      .bottom .navbtn > .club-icon{width:28px;height:28px;padding:1px;border-radius:8px;overflow:hidden}
      .bottom .navbtn > .club-icon img{display:block;width:26px;height:26px;max-width:100%;max-height:100%;object-fit:contain}
      .bottom .navbtn strong{width:100%;min-width:0;font-size:9px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:clip;text-align:center}
      .bottom .navbtn small{display:none}
      /* Etiquetes curtes només a la barra: mantenim els noms accessibles originals. */
      .bottom .navbtn[data-tab="celoni"] strong,
      .bottom .navbtn[data-tab="classificacions"] strong,
      .bottom .navbtn[data-tab="home"] strong{font-size:0}
      .bottom .navbtn[data-tab="celoni"] strong::after{content:"Celoni";font-size:9px}
      .bottom .navbtn[data-tab="classificacions"] strong::after{content:"Class.";font-size:9px}
      .bottom .navbtn[data-tab="home"] strong::after{content:"Inici";font-size:9px}
      .bottom .navbtn[data-tab="grupalevi"] strong,
      .bottom .navbtn[data-tab="grupinfantil"] strong{display:none}
      .bottom .navbtn > .nav-name{font-size:13px;font-weight:850;color:#ffc17c}
      @media(max-width:370px){
        .bottom{padding-left:3px;padding-right:3px}
        .bottom .navgrid{gap:2px}
        .bottom .navbtn{height:54px;min-height:54px;padding:4px 0}
        .bottom .navbtn strong,
        .bottom .navbtn[data-tab="celoni"] strong::after,
        .bottom .navbtn[data-tab="classificacions"] strong::after,
        .bottom .navbtn[data-tab="home"] strong::after{font-size:8px}
        #zok-nav-resultats-7dies strong{font-size:8px}
      }
      #${ID}{display:none!important}
      body.zok-recent-mode main.app > :not(.mast):not(#${ID}){display:none!important}
      body.zok-recent-mode #${ID}{display:block!important}
      body.zok-recent-mode #${ID} .zok-recent-filters{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;margin:5px 0 7px}
      #${ID} .zok-recent-filters label{display:grid;gap:5px;font-size:12px;font-weight:850;color:#b9dbec;min-width:0}
      #${ID} .zok-filter-heading{display:flex;align-items:center;gap:5px;min-width:0;font-size:clamp(10px,2.9vw,12px);line-height:1.2;white-space:nowrap}
      #${ID} .zok-filter-heading .zok-period-icon{width:14px;height:14px;margin:0;flex:none}
      @media(max-width:370px){#${ID} .zok-filter-heading{gap:3px;font-size:9.5px}#${ID} .zok-filter-heading .zok-period-icon{width:12px;height:12px}}
      #${ID} .zok-recent-filters input{width:100%;min-width:0;padding:12px 8px;border:1px solid #7597b0;border-radius:11px;background:#183d5b;color:#fff;font:inherit;font-size:12px}
      body main.app #${ID} .zok-recent-filters input{font-family:inherit!important;font-size:16px!important;font-weight:400!important;letter-spacing:0;color:#edf6ff!important;padding-inline:7px!important}
      body main.app #${ID} .zok-recent-filters input::placeholder{font-size:inherit!important;font-weight:400!important;color:#b6d2e5!important;opacity:1}
      #${ID} .zok-recent-admin-filter{align-self:end;min-height:40px;padding:8px 10px;border:1px solid #7597b0;border-radius:11px;background:#183d5b;color:#fbc252;font:inherit;font-size:12px;font-weight:800;cursor:pointer}
      #${ID} .zok-recent-admin-filter[aria-pressed=true]{background:#fbc252;color:#10283c;border-color:#fbc252}
      html:not(.zok-admin-device) #${ID} .zok-recent-admin-filter,#${ID} .zok-recent-admin-filter[hidden]{display:none!important}
      #${ID} .zok-suggest-wrap{position:relative;min-width:0}
      #${ID} .zok-suggestions{display:none;position:absolute;z-index:30;top:calc(100% + 4px);left:0;right:0;max-height:220px;overflow:auto;padding:4px;border:1px solid #7597b0;border-radius:10px;background:#183d5b;box-shadow:0 8px 24px #001522aa}
      #${ID} .zok-suggestions.open{display:grid}
      #${ID} .zok-category-suggestions{min-width:min(280px,86vw);left:auto;right:0;max-height:min(350px,48vh)}
      #${ID} .zok-category-suggestions button.zok-category-family{font-weight:850;color:#fbc252}
      #${ID} .zok-category-suggestions button.zok-category-group{font-weight:400;padding-left:22px}
      #${ID} .zok-category-suggestions button[aria-selected=true]{background:#2869c7}
      #${ID} .zok-suggestions button{padding:9px 10px;border:0;border-radius:7px;background:transparent;color:#fff;text-align:left;font:inherit;font-size:12px;cursor:pointer}
      #${ID} .zok-suggestions button:hover,#${ID} .zok-suggestions button:focus{background:#2869c7;outline:0}
      #${ID} .zok-recent-period{font-size:12px;color:#b3cee1;margin:7px 0 14px}
      #${ID} .zok-period-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:8px 0 10px}
      body main.app #${ID} .zok-period-tabs.zok-scope-switch{grid-template-columns:repeat(4,minmax(0,1fr))!important}
      body main.app #${ID} .zok-period-tabs.zok-scope-switch button{font-size:clamp(10px,3.2vw,13px)!important}
      #${ID} .zok-period-tabs button{min-width:0;min-height:37px;padding:8px 4px;border:1px solid #719cba88;border-radius:11px;background:#173b55;color:#edf6ff;font:inherit;font-size:13px;font-weight:750;cursor:pointer}
      #${ID} .zok-period-tabs button[aria-pressed=true]{background:#fbc252;border-color:#fbc252;color:#10283c}
      #${ID} .zok-period-icon{display:inline-flex;vertical-align:middle;width:16px;height:16px;margin-right:4px;color:#b6d2e5;flex:none}
      #${ID} .zok-period-icon svg{width:100%;height:100%;display:block}
      body main.app #${ID} .zok-period-tabs.zok-scope-switch button{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:5px!important;height:auto!important;min-height:64px!important;padding:8px 5px!important;line-height:1.2!important;white-space:normal!important;text-align:center;box-sizing:border-box;font-size:clamp(10px,2.85vw,13px)!important}
      #${ID} .zok-period-tabs button .zok-period-icon{width:clamp(15px,4.2vw,22px);height:clamp(15px,4.2vw,22px);margin:0;color:#fbc252;flex:0 0 auto}
      #${ID} .zok-period-tabs button .zok-period-label{min-width:0;line-height:1.2;overflow-wrap:normal}
      #${ID} .zok-season-day{color:#fbc252;font-size:15px;margin:12px 0 6px}#${ID} .zok-season-more{width:100%;padding:10px;border:1px solid #7597b0;border-radius:9px;background:#173b55;color:#fbc252;font-weight:700;margin:7px 0}body main.app #${ID} .zok-period-tabs.zok-scope-switch button{font-size:clamp(9px,2.4vw,12px)!important;gap:3px!important;padding:7px 3px!important}#${ID} .zok-period-tabs .zok-period-icon{width:clamp(13px,3.3vw,20px);height:clamp(13px,3.3vw,20px)}
      @media(max-width:370px){body main.app #${ID} .zok-period-tabs.zok-scope-switch button{gap:3px!important;padding:7px 3px!important;font-size:10px!important}}
      #${ID} .zok-period-tabs button .zok-period-icon[data-icon=live]{color:#52cf85}
      #${ID} .zok-period-tabs button[aria-pressed=true] .zok-period-icon{color:#10283c}
      #${ID} .zok-recent-admin-filter .zok-period-icon{color:inherit}
      body main.app #${ID} .zok-period-tabs.zok-scope-switch button{gap:5px!important;padding:9px 2px!important;font-size:clamp(9px,2.65vw,12px)!important;min-height:64px!important}
      body main.app #${ID} .zok-period-tabs.zok-scope-switch .zok-period-icon{display:block;width:22px;height:22px;flex:0 0 22px}
      body main.app #${ID} .zok-period-tabs.zok-scope-switch .zok-period-label{display:block;width:100%;text-align:center;line-height:1.15;overflow-wrap:normal;white-space:normal}
      #${ID} .zok-period-tabs button:focus-visible{outline:2px solid #fff;outline-offset:2px}
      /* V4 · Dues línies i sense franja inferior: només menú Resultats. */
      #${ID} .cards{display:grid;grid-template-columns:minmax(0,1fr);gap:5px}
      #${ID} .zok-recent-card{width:100%;min-width:0;max-width:100%;min-height:0;height:auto;box-sizing:border-box;padding:5px 8px;border-radius:12px;display:flex;flex-direction:column;gap:3px}
      #${ID} .zok-recent-card::before{pointer-events:none}
      #${ID} .zok-recent-card .match-top{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;align-items:center;column-gap:6px;min-width:0;min-height:0;margin:0;padding:0;flex-wrap:nowrap}
      body main.app #${ID} .zok-recent-card:not(.zok-friendly-results-card) .match-top{grid-template-columns:minmax(0,1fr) max-content max-content max-content max-content}
      body main.app #${ID} .zok-recent-card .match-top>.zok-recent-primary{grid-column:4;grid-row:1;display:flex;align-items:center;justify-content:flex-end;min-width:0;gap:4px;}
      body main.app #${ID} .zok-recent-card:not(.zok-friendly-results-card) .match-top>.zok-fed-label{position:static!important;grid-column:5;grid-row:1;justify-self:end;width:auto!important;min-width:27px!important;max-width:none!important;margin:0!important;text-align:center;padding:3px 4px!important;line-height:1!important;white-space:nowrap;}
      body main.app #${ID} .zok-recent-primary>.zok-community-trigger{align-items:center;justify-content:center;height:24px;min-height:24px;padding:3px 7px;font-size:10px;font-weight:800;line-height:1;border:1px solid #163e5d;border-radius:7px;white-space:nowrap;background:#08743a!important;color:#fff!important;border-color:#08743a!important;}
      #${ID} .zok-recent-card .pill{display:block;min-width:0;max-width:100%;padding:3px 6px;font-size:9px;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #${ID} .zok-recent-card .zok-recent-time{font-size:12px;line-height:1.1;white-space:nowrap;color:#17324a}
      #${ID} .zok-recent-card .zok-recent-day{font-size:10px;line-height:1.1;white-space:nowrap;color:#526d85}
      #${ID} .zok-recent-card .zok-recent-acta{display:inline-flex;align-items:center;justify-content:center;min-width:0;min-height:24px;width:auto;height:24px;max-width:none;margin:0;padding:3px 8px;flex:0 0 auto;font-size:10px;line-height:1;border-radius:7px;background:#163e5d;color:#fff;white-space:nowrap}
      body main.app #${ID} .zok-recent-card .zok-recent-acta-he{background:#fbc252!important;border-color:#e5a331!important;color:#10283c!important;font-weight:800}
      body main.app #${ID} .zok-recent-card .zok-recent-acta-live{background:#087b3b!important;border-color:#087b3b!important;color:#fff!important;font-weight:850}
      #${ID} .zok-recent-card .teams{display:grid;grid-template-columns:minmax(0,1fr) 52px minmax(0,1fr);align-items:center;gap:4px;min-width:0;min-height:32px;height:auto;margin:0;padding:0}
      #${ID} .zok-recent-card .side{width:auto;min-width:0;max-width:100%;display:flex;flex-direction:row;align-items:center;justify-content:flex-start;gap:4px;text-align:left}
      #${ID} .zok-recent-card .side:last-child{flex-direction:row-reverse;text-align:right}
      #${ID} .zok-recent-card .side strong{flex:1 1 auto;min-width:0;max-width:100%;font-size:10px;line-height:1.12;overflow-wrap:break-word;word-break:normal;text-align:left}
      #${ID} .zok-recent-card .side:last-child strong{text-align:right}
      #${ID} .zok-recent-card .crest{flex:0 0 26px;width:26px;height:26px;min-width:26px;max-width:26px;border-radius:7px}
      #${ID} .zok-recent-card .crest img{width:23px;height:23px;object-fit:contain}
      #${ID} .zok-recent-card .middle{min-width:0;max-width:52px;width:52px;align-self:center;justify-items:center;gap:0}
      #${ID} .zok-recent-card .score{font-size:19px;line-height:1.1;white-space:nowrap}
      body main.app #${ID} .zok-recent-card.zok-live-score .middle .score{color:#087b3b!important;font-variant-numeric:tabular-nums}
      #${ID} .zok-recent-card .zok-recent-live{display:inline-flex;align-items:center;justify-content:center;gap:3px;max-width:100%;font-size:9px;font-weight:850;line-height:1.2;color:#087b3b;text-align:center;white-space:nowrap}
      #${ID} .zok-recent-card .zok-recent-live.is-live{background:#e2f5e8;border-radius:4px;padding:2px 3px;letter-spacing:.3px}
      #${ID} .zok-recent-card .zok-live-dot{display:inline-block;flex:0 0 6px;width:6px;height:6px;border-radius:50%;background:#159447}
      #${ID} .zok-recent-card .zok-recent-live.is-estimated{font-size:8px;color:#087b3b}
      #${ID} .zok-recent-card .zok-recent-live.is-community{color:#7a4c00;white-space:normal;line-height:1.04;}
      #${ID} .zok-recent-card .zok-recent-live.is-pending-result{color:#946000;font-size:9px;white-space:normal;text-align:center;line-height:1.15}
      #${ID} .zok-recent-card .is-pending-result .zok-live-dot{background:#d99a25}
      #${ID} .zok-recent-card .is-estimated .zok-live-dot{background:#159447}
      #${ID} .zok-recent-status-row{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:0 0 10px}
      #${ID} .zok-video-link{display:inline-flex;align-self:flex-end;justify-self:end;align-items:center;justify-content:center;padding:5px 10px;border-radius:8px;background:#fbc252;color:#16334b;font-size:12px;font-weight:850;text-decoration:none}
      #${ID} .zok-video-link svg{width:17px;height:17px;flex:none;margin-right:5px}
      body main.app #${ID} .zok-recent-card.zok-with-video{padding:7px 8px!important;gap:5px}
      body main.app #${ID} .zok-with-video .match-top{grid-template-columns:minmax(0,1fr) auto auto auto}
      body main.app #${ID} .zok-with-video .teams{grid-template-columns:minmax(0,1fr) 58px minmax(0,1fr);gap:4px;padding:2px 0}
      body main.app #${ID} .zok-with-video .side{flex-direction:row;align-items:center;gap:4px;text-align:left}
      body main.app #${ID} .zok-with-video .side:last-child{flex-direction:row-reverse;text-align:right}
      body main.app #${ID} .zok-with-video .side strong{font-size:10px;line-height:1.15;text-align:left}
      body main.app #${ID} .zok-with-video .side:last-child strong{text-align:right}
      body main.app #${ID} .zok-with-video .crest{flex:0 0 30px;width:30px;height:30px;min-width:30px;max-width:30px}
      body main.app #${ID} .zok-with-video .crest img{width:26px;height:26px}
      body main.app #${ID} .zok-with-video .middle{width:58px;max-width:58px}
      body main.app #${ID} .zok-with-video .score{font-size:22px}
      body main.app #${ID} .zok-with-video .zok-recent-live{font-size:10px}
      #${ID} .zok-video-actions{box-sizing:border-box;display:flex;gap:0;width:88%;align-self:center;margin:3px auto 0;border:2px solid #fff;border-radius:99px;overflow:hidden;box-shadow:0 2px 5px #0002}
      body main.app #${ID} .zok-video-actions > :is(a,button){box-sizing:border-box;flex:1;min-width:0;width:auto;height:28px;min-height:28px;align-self:stretch;border-radius:0!important;display:flex;align-items:center;justify-content:center;gap:4px;font-size:12px;font-weight:850;margin:0;padding:3px 6px;box-shadow:none;border:0!important}
      body main.app #${ID} .zok-video-actions .zok-recent-acta{background:#123d60!important;color:#fff!important}
      body main.app #${ID} .zok-recent-card .zok-recent-acta.zok-recent-acta-incomplete,
      body main.app #${ID} .zok-video-actions .zok-recent-acta.zok-recent-acta-incomplete{background:linear-gradient(115deg,#123d60 0%,#123d60 45%,#876020 78%,#a66e16 100%)!important;color:#fff!important;border-color:#a66e16!important}
      body main.app #${ID} .zok-video-actions .zok-recent-acta + .zok-video-link{border-left:2px solid #fff!important}
      #${ID} .zok-video-actions svg{width:15px;height:15px;margin:0;flex:none}
      #${ID} .zok-next-fixture{display:grid;gap:10px;margin-top:14px;font-size:13px}
      #${ID} .zok-next-heading{color:#fbc252}
      #${ID} .zok-next-card{box-sizing:border-box;width:100%;min-width:0;display:grid;gap:9px;padding:12px;border-radius:14px;border-left:5px solid #29b6e4;background:linear-gradient(125deg,#d4e7fc,#b8d5f7);color:#16334b;box-shadow:0 4px 12px #0002;text-align:left}
      #${ID} .zok-next-card[data-zok-federation="HE"]{border-left-color:#e5a331;background:linear-gradient(125deg,#fff1ce,#ffe3a2)}
      #${ID} .zok-next-top,#${ID} .zok-next-schedule{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}
      #${ID} .zok-next-category{font-size:11px;font-weight:850;line-height:1.2;color:#fff;background:#315b83;border-radius:99px;padding:5px 8px;overflow-wrap:anywhere}
      #${ID} .zok-next-card[data-zok-federation="HE"] .zok-next-category{background:#887637}
      #${ID} .zok-next-fed{font-size:11px;font-weight:900;background:#29b6e4;border-radius:5px;padding:3px 6px}
      #${ID} .zok-next-card[data-zok-federation="HE"] .zok-next-fed{background:#e5a331}
      #${ID} .zok-next-schedule strong{font-size:19px;color:#16334b}
      #${ID} .zok-next-schedule span{font-size:13px;font-weight:750;color:#526d85}
      #${ID} .zok-next-teams{display:grid;grid-template-columns:minmax(0,1fr) 65px minmax(0,1fr);align-items:center;gap:6px;padding:10px 0}
      #${ID} .zok-next-teams .side{display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0;width:100%;text-align:center}
      #${ID} .zok-next-teams .side strong{font-size:12px;line-height:1.2;overflow-wrap:anywhere;color:#16334b;text-align:center}
      #${ID} .zok-next-teams .crest{display:grid;place-items:center;width:42px;height:42px;min-width:42px;max-width:42px;background:#ffffffa8;border-radius:10px}
      #${ID} .zok-next-teams .crest img{width:36px;height:36px;object-fit:contain}
      #${ID} .zok-next-center{display:grid;justify-items:center;gap:3px;text-align:center}
      #${ID} .zok-next-center strong{font-size:23px;white-space:nowrap;color:#16334b}
      #${ID} .zok-next-center small{font-size:10px;color:#526d85}
      #${ID} .zok-next-venue{border-top:1px solid #16334b30;padding-top:4px;font-size:10px;font-weight:400;color:#526a7d;text-transform:none;overflow-wrap:anywhere}
      #${ID} .zok-recent-stamp{font-size:11px;color:#b6d2e5;margin:0;line-height:1.35;flex:1;min-width:0}
      @media(max-width:370px){
        #${ID} .zok-recent-card{padding:4px 6px}
        #${ID} .zok-recent-card .match-top{column-gap:4px}
        #${ID} .zok-recent-card .pill{padding:3px 4px;font-size:8px}
        #${ID} .zok-recent-card .zok-recent-time{font-size:11px}
        #${ID} .zok-recent-card .zok-recent-day{font-size:9px}
        #${ID} .zok-recent-card .zok-recent-acta{padding:3px 6px;font-size:9px}
        #${ID} .zok-recent-card .teams{grid-template-columns:minmax(0,1fr) 44px minmax(0,1fr);gap:3px}
        #${ID} .zok-recent-card .crest{flex-basis:24px;min-width:24px;max-width:24px;width:24px;height:24px}
        #${ID} .zok-recent-card .crest img{width:21px;height:21px}
        #${ID} .zok-recent-card .side strong{font-size:9px}
        #${ID} .zok-recent-card .middle{width:44px;max-width:44px}
        #${ID} .zok-recent-card .score{font-size:17px}
      }
    `;
    document.head.append(stylesheet);
    // La botonera compartida es dimensiona exclusivament a zonaok-disseny.css.

    navButton = make('button', 'navbtn');
    navButton.type = 'button';
    navButton.id = NAV_ID;
    navButton.setAttribute('aria-label', 'Resultats dels darrers set dies');
    const navIcon=make('span');navIcon.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="32" height="32" style="display:block;margin:auto" fill="none" aria-hidden="true"><rect x="8" y="6" width="48" height="52" rx="6" stroke="#fbc252" stroke-width="3"/><path d="M15 19l4 4 7-8M33 19h15" stroke="#9ab6cf" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="20" cy="33" r="5" fill="#52cf85"/><path d="M33 33h15" stroke="#52cf85" stroke-width="3" stroke-linecap="round"/><circle cx="20" cy="47" r="5" stroke="#fbc252" stroke-width="2"/><path d="M20 43v4l3 2M33 47h15" stroke="#fbc252" stroke-width="2.5" stroke-linecap="round"/></svg>';navButton.append(navIcon, make('strong', '', 'Resultats'), make('small', '', 'Últims 7 dies'));
    grid.append(navButton);

    panel = make('section', 'section');
    panel.id = ID;
    panel.hidden = true;
    const header = make('div', 'section-head');
    const left = make('div');
    periodTitle=make('h2','','Partits');
    left.append(make('span', 'overline', 'AGENDA · MARCADORS'), periodTitle);
    counter = make('span', 'section-tag', '0 partits');
    header.append(left, counter);
    const filterRow = make('div', 'zok-recent-filters');
    const clubLabel = make('label');
    clubFilter = make('input');
    clubFilter.type = 'search'; clubFilter.placeholder = 'Filtre clubs…'; clubFilter.setAttribute('aria-label','Filtre de clubs'); clubFilter.setAttribute('list','zok-results-clubs');
    clubFilter.setAttribute('aria-label', 'Filtra els resultats per club');
    clubLabel.append(clubFilter); mountSuggestions(clubFilter);
    const categoryLabel = make('label');
    categoryFilter = make('input');
    categoryFilter.type='search'; categoryFilter.placeholder='Filtre competició / categoria…'; categoryFilter.setAttribute('aria-label','Filtre de competició o categoria');
    categoryFilter.setAttribute('aria-label','Filtra per competició o grup');
    categoryLabel.append(categoryFilter); mountCategorySuggestions(categoryFilter);
    missingActaButton = make('button','zok-recent-admin-filter','Sense acta');missingActaButton.prepend(periodIcon('file'));
    missingActaButton.type='button';missingActaButton.hidden=true;
    missingActaButton.setAttribute('aria-label','Mostra només els partits sense acta');
    missingActaButton.setAttribute('aria-pressed','false');
    missingActaButton.onclick=()=>{if(!adminAllowed()||activePeriod!=='past')return;onlyMissingActa=!onlyMissingActa;if(onlyMissingActa)onlyMissingResult=false;pageStart=0;renderCards();};
    missingResultButton=make('button','zok-recent-admin-filter','Sense resultat');
    missingResultButton.id='zok-recent-missing-result';
    missingResultButton.prepend(periodIcon('result'));
    missingResultButton.type='button';missingResultButton.hidden=true;
    missingResultButton.setAttribute('aria-label','Mostra només els partits sense resultat');
    missingResultButton.setAttribute('aria-pressed','false');
    missingResultButton.onclick=()=>{if(!adminAllowed()||activePeriod!=='past')return;onlyMissingResult=!onlyMissingResult;if(onlyMissingResult)onlyMissingActa=false;pageStart=0;renderCards();};
    filterRow.append(clubLabel, categoryLabel, missingActaButton, missingResultButton);
    new MutationObserver(()=>{const was=onlyMissingActa||onlyMissingResult;syncMissingActa();if(was&&!(onlyMissingActa||onlyMissingResult)&&periodLoaded&&!panel.hidden){pageStart=0;renderCards();}}).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
    content = make('div', 'cards');
    const statusRow=make('div','zok-recent-status-row');
    status = make('p', 'zok-recent-stamp', '');
    const federationLinks=make('span','zok-week-federation-links');
    const fecapa=make('a','','FECAPA'),rfep=make('a','','RFEP');
    fecapa.href='https://www.hoqueipatins.fecapa.cat/ag/';
    rfep.href='https://www.hockeypatines.fep.es/';
    fecapa.style.cssText='border-color:#29b6e4;color:#9ce1ff';
    rfep.style.cssText='border-color:#e5a331;color:#fbc252';
    for(const a of [fecapa,rfep]){a.target='_blank';a.rel='noopener noreferrer';federationLinks.append(a);}
    const syncFederationLinks=()=>{const mode=resultsMode();fecapa.hidden=mode==='esp';rfep.hidden=mode==='cat';};
    syncFederationLinks();
    window.addEventListener('zonaok:federacio-canvi',()=>{notificationMode='';syncFederationLinks();});
    statusRow.append(status,federationLinks);
    const tabs=make('div','zok-period-tabs zok-scope-switch');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Període dels partits');
    pastButton=make('button');liveButton=make('button');upcomingButton=make('button');seasonButton=make('button');for(const [button,icon,label] of [[pastButton,'history','Darrers 7 dies'],[liveButton,'live','En JOC'],[upcomingButton,'calendar','Pròximament'],[seasonButton,'season','Temporada']])button.append(periodIcon(icon),make('span','zok-period-label',label));
    for(const button of [pastButton,liveButton,upcomingButton,seasonButton])button.type='button';
    pastButton.onclick=()=>selectPeriod('past');liveButton.onclick=()=>{selectPeriod('live');void openResults(true);};upcomingButton.onclick=()=>selectPeriod('upcoming');
    seasonButton.onclick=()=>{seasonJump=true;selectPeriod('season')};tabs.append(pastButton,liveButton,upcomingButton,seasonButton);
    periodNote=make('p','zok-recent-period');
    panel.append(header,tabs,filterRow,statusRow,content);
    selectPeriod('past');
    const footer = main.querySelector('.footer');
    main.insertBefore(panel, footer || null);

    // El botó nou no té data-tab: no interfereix amb el selectSection d'app.js.
    window.ZonaOKRefreshRecent=()=>openResults(true);
    window.ZonaOKRecentViewState={
      read:()=>({period:activePeriod,club:clubFilter.value,category:categoryFilter.value,pageStart}),
      async restore(value,valid=()=>true){
        if(!value||panel.hidden)return false;
        if(pendingLoad)await pendingLoad;
        if(!valid()||panel.hidden)return false;
        clubFilter.value=typeof value.club==='string'?value.club.slice(0,120):'';
        categoryFilter.value=typeof value.category==='string'?value.category.slice(0,120):'';
        if(['past','live','upcoming','season'].includes(value.period)){activePeriod=value.period;pageStart=Number.isSafeInteger(value.pageStart)&&value.pageStart>=0?value.pageStart:0;seasonJump=false;}selectPeriod(value.period);return true;
      }
    };
    // Hidden cards are recreated from the retained data on return; don't retain
    // thousands of DOM nodes during other views.
    new MutationObserver(()=>{if(panel.hidden)content.replaceChildren()}).observe(panel,{attributes:true,attributeFilter:['hidden']});

    window.addEventListener('zonaok:incident-scores',()=>{if(!panel.hidden&&periodLoaded)selectPeriod(activePeriod)});
    let communityFrame=0;
    window.addEventListener('zonaok:community-score',()=>{if(!panel.hidden&&periodLoaded&&activePeriod==='live'&&!communityFrame)communityFrame=requestAnimationFrame(()=>{communityFrame=0;if(!panel.hidden&&activePeriod==='live')renderCards();});});
    window.addEventListener('zonaok:federacio-canvi',async()=>{if(!document.body.classList.contains('zok-recent-mode')||panel.hidden)return;clubFilter.value='';categoryFilter.value='';onlyMissingActa=onlyMissingResult=false;pageStart=0;matches=[];loadedRows=[];periodLoaded=false;content.replaceChildren();if(pendingLoad)await pendingLoad;if(document.body.classList.contains('zok-recent-mode')&&!panel.hidden)await openResults(true)});
    // Reclassificació local mentre el menú és visible, sense activar importacions.
    let lastMinute = '', lastRead = Date.now();
    setInterval(()=>{
      if(document.hidden || !document.body.classList.contains('zok-recent-mode') || panel.hidden)return;
      const minute=madridTimeKey(new Date());
      if(periodLoaded && minute!==lastMinute && activePeriod!=='season'){
        lastMinute=minute;
        const next=rowsInPeriod(loadedRows.filter(r=>allowResult(r)),activePeriod);
        if(next.length!==matches.length || next.some((row,i)=>row!==matches[i]))selectPeriod(activePeriod);
      }
      const interval=activePeriod==='live'?30000:300000;
      if(Date.now()-lastRead>=interval && !pendingLoad){lastRead=Date.now();void openResults(true);}
    },10000);
    navButton.addEventListener('click', event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      notificationMode='';
      syncFederationLinks();
      void openResults();
    });
    bottomNav.addEventListener('click', event => {
      const other = event.target.closest('.navbtn');
      if (other && other !== navButton) {
        document.body.classList.remove('zok-recent-mode');
        panel.hidden = true;
      }
    }, true);
    clubFilter.addEventListener('input', () => { pageStart=0;if(activePeriod==='season')seasonJump=true;updateCategoryOptions(); renderCards(); });
    if (route) void followNotification(route);
  }

  if(typeof module!=='undefined'&&module.exports){module.exports={completeActa,sharedMatchLiveLabel,missingActa,missingResult,rowsInPeriod,mergeHELive,mergeHEPublished,mergeLiveIds,categoryChoices,categoryMatches,notificationRoute,notificationMatch,notificationPeriod};return}
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, {once: true});
  else install();
})();
