(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value) n.textContent = value;
    return n;
  };
  const nav = $('.zok-bottom-nav');
  const footer = $('#zok-nav-favorites');
  const refresh = $('#refresh-home');
  const prefs = () => window.ZonaOKSharedNav?.render(footer);
  prefs();
  addEventListener('pageshow', prefs);
  addEventListener('storage', (event) => {
    if (!event.key || event.key === 'ZONAOK_FAVORITS_V1') prefs();
  });
  const updateAdmin = () => { refresh.hidden = !window.ZonaOKAdminDevice?.allowed(); };
  updateAdmin();
  new MutationObserver(updateAdmin).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  nav.addEventListener('click', (event) => {
    const b = event.target.closest('button[data-tab], button[data-destination]');
    if (b) location.href = 'index.html?tab=' + encodeURIComponent(b.dataset.destination || b.dataset.tab);
  });

  const page = $('.zok-info').dataset.info;
  if (page === 'about') return;
  const content = $('#info-content');
  const status = $('#info-status');
  const area = $('#info-area');
  const category = $('#info-category');
  const search = $('#info-search');
  const docDate = new Intl.DateTimeFormat('ca-ES', { dateStyle: 'long', timeZone: 'UTC' });
  const monthDate = new Intl.DateTimeFormat('ca-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const current = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit' })
    .formatToParts(new Date()).reduce((obj, part) => ({...obj, [part.type]: part.value}), {});
  let month = current.year + '-' + current.month;
  const dayText = (date) => docDate.format(new Date(date + 'T12:00:00Z'));
  const normalize = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // Prefer official dates. When only the PDF upload month is known, use it for
  // ordering within the catalogue, never as a displayed publication date.
  const recency = (row) => row.date || (row.url.match(/\/uploads\/(20\d{2})\/(\d{2})\//)?.slice(1).join('-') || '') + '-00';
  function currentSeason(row) {
    const title = normalize(row.title + ' ' + row.label);
    // Explicit season in official titles takes precedence over upload metadata.
    if (/\b(?:2026|26)\s*[-_–/]\s*(?:2027|27)\b/.test(title)) return true;
    if (/\b(?:20)?2[0-9]\s*[-_–/]\s*(?:20)?2[0-9]\b/.test(title)) return false;
    if (row.season) return row.season === '2026-2027';
    const date = recency(row);
    return date >= '2026-07' && date < '2027-07';
  }
  const recentFirst = (a,b) => recency(b).localeCompare(recency(a));
  const topics = {
    normativa:'Normativa', competicio:'Competició', convocatoria:'Convocatòria',
    tecnificacio:'Tecnificació ARC', circular:'Circular', comunicat:'Comunicat',
    calendari:'Calendari i horaris'
  };
  function theme(row, section) {
    const words = normalize(row.title + ' ' + row.label);
    if (section === 'rules' || /reglament|protocol|normativa|especificacions a les bases/.test(words)) return 'normativa';
    if (/tecnificacio/.test(words)) return 'tecnificacio';
    if (/convocatoria|pre.?seleccio|\bconv\./.test(words)) return 'convocatoria';
    if (/calendari|pauta horaria|programa horari/.test(words)) return 'calendari';
    if (/campionat|sistema de competicio|eliminator|ascens|descens|supercopa|copa|lliga/.test(words)) return 'competicio';
    return /comunicat|nota informativa/.test(words) ? 'comunicat' : 'circular';
  }
  const link = (href, label) => {
    const u = new URL(href);
    if (!['https://www.fcpatinatge.cat','https://fep.es'].includes(u.origin)) throw new Error('Font no vàlida');
    const a = el('a', '', label);
    a.href = u.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  };
  const card = (title, detail, href, topic, date) => {
    const box = el('article','zok-info-doc');
    box.dataset.topic = topic;
    const top = el('div','zok-info-doc-top');
    const open = link(href,'Obrir');
    open.className = 'zok-info-doc-open';
    open.setAttribute('aria-label','Obrir PDF: ' + title);
    top.append(el('span','zok-info-topic',topics[topic]),open);
    box.append(top,el('h3','',title));
    if (detail) box.append(el('p','',detail));
    if (date) {
      const time = el('time','zok-info-doc-date',dayText(date));
      time.dateTime = date;
      box.append(time);
    }
    return box;
  };
  const read = async (path) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error('No es pot llegir el catàleg');
    return await response.json();
  };
  function renderCirculars(sections, keys) {
    for (const key of keys) {
      const o = el('option','',sections[key].title);
      o.value = key;
      area.append(o);
    }
    const fulltextURL = page === 'rfep' ? 'zonaok-pdf-search-rfep.json' : 'zonaok-pdf-search-fecapa.json';
    const encoder = new TextEncoder();
    const lookupHash = new Map();
    const ignored = new Set(['amb','com','del','dels','les','per','una','uns','que','con','los','las','por','para','una','unos','unas','sus','este','esta','son','segons','desde']);
    const tokenise = (text) => [...new Set((normalize(text).match(/[a-z0-9]{2,}/g) || []).filter(w => !ignored.has(w)))];
    async function hash(word) {
      if (!lookupHash.has(word)) {
        if (lookupHash.size >= 256) lookupHash.clear();
        lookupHash.set(word,crypto.subtle.digest('SHA-256',encoder.encode(word)).then((raw) =>
          Array.from(new Uint8Array(raw).slice(0,8),n=>n.toString(16).padStart(2,'0')).join('')));
      }
      return lookupHash.get(word);
    }
    let pdfIndex;
    let latest = 0;
    function loadIndex() {
      if (!pdfIndex) pdfIndex = read(fulltextURL).then((data) => {
        if (data.version !== 1 || typeof data.docs !== 'object') throw new Error('Índex PDF no vàlid');
        return new Map(Object.entries(data.docs).map(([url,words]) => [url,new Set(words.split(' '))]));
      });
      return pdfIndex;
    }
    function draw(rows, query, unavailable) {
      content.replaceChildren();
      status.hidden = rows.length > 0;
      status.textContent = rows.length ? ''
        : unavailable ? 'No s’ha pogut cercar dins dels PDF. Cap coincidència al títol.'
        : query ? 'No hi ha coincidències.' : 'No hi ha documents de la temporada 2026/27 confirmats en aquest àmbit.';
      for (const row of rows) {
        const heading = row.title === row.label ? row.title : row.title + ' · ' + row.label;
        const detail = [row.season, row.fromPdf ? 'Trobat dins del PDF' : ''].filter(Boolean).join(' · ');
        content.append(card(heading, detail, row.url,theme(row, area.value),row.date));
      }
    }
    async function render() {
      const request = ++latest;
      const section = sections[area.value];
      const q = normalize(search.value.trim());
      const documents = section.docs.filter((r) =>
        currentSeason(r) || (page === 'rfep' && area.value === 'rules' && r.general));
      const inTitle = (r) => normalize(r.title + ' ' + r.label + ' ' + (r.season || '')).includes(q);
      const titleMatches = documents.filter(inTitle).sort(recentFirst);
      search.placeholder = area.value === 'rules' ? 'Títol o text del PDF' : 'Títol o paraula clau';
      const words = q.length >= 3 && area.value === 'rules' ? tokenise(q).slice(0,20) : [];
      if (!words.length) {
        draw(titleMatches,q);
        return;
      }
      draw(titleMatches,q);
      if (!titleMatches.length) status.textContent = 'Cercant dins dels PDF…';
      try {
        const [index, hashes] = await Promise.all([loadIndex(),Promise.all(words.map(hash))]);
        if (request !== latest) return;
        const result = documents.flatMap((row) => {
          if (inTitle(row)) return [row];
          const terms = index.get(row.url);
          return terms && hashes.every((key)=>terms.has(key)) ? [{...row,fromPdf:true}] : [];
        });
        draw(result.sort(recentFirst),q);
      } catch {
        if (request === latest) draw(titleMatches,q,true);
      }
    }
    search.addEventListener('input',render);
    area.addEventListener('change',render);
    render();
  }
  function renderArc(data, extra) {
    const listed = data.sections.calendari;
    const rows = data.sessions.concat(extra).filter((r) => r.date >= '2026-07-01' && r.date < '2027-07-01').sort((a,b) => b.date.localeCompare(a.date) || b.start.localeCompare(a.start));
    const territorialPDF = extra.find((r) => r.area === 'Barcelona Nord')?.url;
    let arcIndex, latestRender = 0;
    const zoneButtons = [...document.querySelectorAll('[data-arc-zone]')];
    const zoneLabels = {nord:'Barcelona Nord',sud:'Barcelona Sud',cat:'Catalunya',girona:'Girona',lleida:'Lleida',tgn:'Tarragona',territorial:'Territorials'};
    const zoneOf = (value) => {
      const t = normalize(value);
      if (/\bbarcelona nord\b/.test(t)) return 'nord';
      if (/\bbarcelona sud\b/.test(t)) return 'sud';
      if (/\bgirona\b/.test(t)) return 'girona';
      if (/\blleida\b/.test(t)) return 'lleida';
      if (/\btarragona\b/.test(t)) return 'tgn';
      if (t === 'catalunya') return 'cat';
      return 'territorial';
    };
    const storageKey = 'zonaok_arc_zona_v1';
    let zone = 'all';
    try {
      const saved = localStorage.getItem(storageKey);
      if (zoneButtons.some((b) => b.dataset.arcZone === saved)) zone = saved;
    } catch {}
    const selected = (zones, row) => (zone === 'all' || zones.includes(zone)) &&
      (!category.value || (row.categories || [row.category]).includes(category.value));
    function drawDocuments(query, index = {}, unavailable = false) {
      const docs = listed.docs.filter(currentSeason).map((r) => {
        const label = normalize(r.label);
        const heading = normalize(r.title);
        const zones = !r.territorial ? ['cat']
          : /\bbarcelona nord i sud\b/.test(label) ? ['nord','sud']
          : /\b(barcelona nord|barcelona sud|girona|lleida|tarragona)\b/.test(label) ? [zoneOf(label)]
          : /\b(barcelona nord|barcelona sud|girona|lleida|tarragona)\b/.test(heading) ? [zoneOf(heading)]
          : ['territorial'];
        return {...r,zones};
      }).filter((r) => selected(r.zones,r));
      if (territorialPDF && ['all','nord','sud'].includes(zone) && category.value !== 'Altres') {
        docs.push({title:'Tecnificació ARC · Barcelona Nord i Sud',label:'Calendari de tecnificació ARC · Barcelona Nord i Sud',
          season:'2026-2027', zones:['nord','sud'], category:'Aleví, Infantil, FEM13 i FEM15',url:territorialPDF});
      }
      const words = query.match(/[a-z0-9]+/g) || [];
      const list = el('div','zok-info-arc-doc-list');
      for (const row of docs.sort(recentFirst)) {
        const meta = index[row.url] || {};
        const inside = normalize(meta.terms || '');
        const title = normalize([row.label,(row.categories || [row.category]).join(' '),row.season,row.zones.map(z=>zoneLabels[z]).join(' '),row.date].filter(Boolean).join(' '));
        if (words.length && !words.every(w => title.includes(w) || inside.includes(w))) continue;
        const pdfMatch = words.some(w => !title.includes(w) && inside.includes(w));
        const detail = [row.zones.map((z)=>zoneLabels[z]).join(' i '),row.category !== 'Altres' ? row.category : '',
          meta.schedule, pdfMatch ? 'Trobat dins del PDF' : ''].filter(Boolean).join(' · ');
        list.append(card(row.label,detail,row.url,theme(row,'calendari'),row.date));
      }
      const panel = el('section','zok-info-arc-docs');
      panel.append(el('h2','zok-info-arc-doc-title','Documents 2026/27'));
      if (list.childElementCount) panel.append(list);
      else panel.append(el('p','',words.length ? 'No hi ha coincidències.' : 'No he trobat documents d’aquesta zona i categoria per al 2026/27.'));
      if (unavailable) panel.append(el('p','','No s’ha pogut carregar la cerca dins dels PDF. Els títols es poden cercar igualment.'));
      content.append(panel);
    }
    function drawMonth(focusDirection) {
      status.hidden = true;
      status.textContent = '';
      const controls = el('div','zok-info-month');
      for (const change of [-1,0,1]) {
        if (!change) {
          const title = el('h2','',monthDate.format(new Date(month+'-01T12:00:00Z')));
          title.setAttribute('aria-live','polite');
          controls.append(title);
          continue;
        }
        const b = el('button','',change < 0 ? '‹' : '›');
        b.type = 'button';
        b.setAttribute('aria-label',change < 0 ? 'Mes anterior' : 'Mes següent');
        b.addEventListener('click', () => {
          const d = new Date(month+'-01T12:00:00Z');
          d.setUTCMonth(d.getUTCMonth()+change);
          month = d.toISOString().slice(0,7);
          render(change);
        });
        controls.append(b);
        if (focusDirection === change) requestAnimationFrame(() => b.focus());
      }
      content.append(controls);
      const matching = rows.filter((r) => r.date.startsWith(month) && selected([zoneOf(r.area)],r));
      if (!matching.length) content.append(el('p','','No hi ha sessions confirmades al llistat per a aquest mes i filtres.'));
      for (const item of matching) {
        const interval = item.start + (item.end ? '–' + item.end : '');
        const title = item.title === 'Control de preselecció' ? item.category + ' · ' + item.title : item.title;
        content.append(card(title,[interval,item.place,item.area].filter(Boolean).join(' · '),item.url,item.area === 'Catalunya' || /^preselecció/i.test(item.title) ? 'convocatoria' : 'tecnificacio',item.date));
      }
    }
    function render(focusDirection) {
      const id = ++latestRender;
      const query = normalize(search.value.trim());
      content.replaceChildren();
      zoneButtons.forEach((b) => b.setAttribute('aria-pressed',String(b.dataset.arcZone === zone)));
      status.hidden = true;
      status.textContent = '';
      if (!query) drawMonth(focusDirection);
      // Start with titles and catalogue metadata, then add public PDF keywords.
      drawDocuments(query);
      if (!arcIndex) arcIndex = read('zonaok-arc-pdf-search.json?v=2').then((index) => index.docs);
      arcIndex.then(index => {
        if (id !== latestRender) return;
        content.querySelector('.zok-info-arc-docs')?.remove();
        drawDocuments(query,index);
      }).catch(() => {
        if (id !== latestRender || !query) return;
        content.querySelector('.zok-info-arc-docs')?.remove();
        drawDocuments(query,{},true);
      });
    }
    zoneButtons.forEach((b) => b.addEventListener('click',() => {
      zone = b.dataset.arcZone;
      try { localStorage.setItem(storageKey,zone); } catch {}
      render();
    }));
    category.addEventListener('change',() => render());
    search.addEventListener('input',() => render());
    render();
  }
  (async () => {
    try {
      if (page === 'arc') {
        const [catalog, extra] = await Promise.all([read('zonaok-circulars.json?v=arc-territoris1'),read('zonaok-arc-sessions.json?v=arc-territoris1')]);
        renderArc(catalog,extra);
      } else {
        const isRfep = page === 'rfep';
        const catalog = await read(isRfep ? 'zonaok-circulars-rfep.json' : 'zonaok-circulars.json');
        renderCirculars(catalog.sections,isRfep ? ['rf-circulars','rules'] : ['cat','bcn','girona','lleida','tgn','rules']);
      }
      $('.zok-info-controls').hidden = false;
    } catch (error) {
      status.hidden = false;
      content.replaceChildren();
      status.textContent = 'No s’ha pogut carregar el llistat. Els enllaços oficials de dalt continuen disponibles.';
      console.warn('ZonaOK informació:',error);
    }
  })();
})();
