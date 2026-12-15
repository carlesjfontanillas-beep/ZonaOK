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
    if (row.season) return row.season === '2026-2027';
    const title = normalize(row.title + ' ' + row.label);
    // Explicit season in official titles takes precedence over upload metadata.
    if (/\b(?:2026|26)\s*[-_–/]\s*(?:2027|27)\b/.test(title)) return true;
    if (/\b(?:20)?2[0-9]\s*[-_–/]\s*(?:20)?2[0-9]\b/.test(title)) return false;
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
    if (/convocatoria|pre.?seleccio/.test(words)) return 'convocatoria';
    if (/calendari|pauta horaria|programa horari/.test(words)) return 'calendari';
    if (/campionat|sistema de competicio|eliminator|ascens|descens|supercopa|copa|lliga/.test(words)) return 'competicio';
    return /comunicat|nota informativa/.test(words) ? 'comunicat' : 'circular';
  }
  const link = (href, label) => {
    const u = new URL(href);
    if (u.origin !== 'https://www.fcpatinatge.cat') throw new Error('Font no vàlida');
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
  const more = (url, label = 'Consulta la font oficial de la FECAPA ↗') => {
    const wrap = el('div','zok-info-sources');
    wrap.append(link(url,label));
    content.append(wrap);
  };
  function renderFecapa(sections) {
    for (const key of ['cat','bcn','girona','lleida','tgn','rules']) {
      const o = el('option','',sections[key].title);
      o.value = key;
      area.append(o);
    }
    function render() {
      const section = sections[area.value];
      const q = normalize(search.value.trim());
      const rows = section.docs.filter((r) => currentSeason(r) && normalize(r.title + ' ' + r.label + ' ' + (r.season || '')).includes(q)).sort(recentFirst);
      content.replaceChildren();
      status.textContent = rows.length ? rows.length + ' PDF disponibles al llistat'
        : q ? 'No hi ha coincidències.' : 'No hi ha documents de la temporada 2026/27 confirmats en aquest àmbit.';
      for (const row of rows) {
        const heading = row.title === row.label ? row.title : row.title + ' · ' + row.label;
        content.append(card(heading, row.season || '', row.url,theme(row, area.value),row.date));
      }
      more(section.url);
    }
    search.addEventListener('input',render);
    area.addEventListener('change',render);
    render();
  }
  function renderArc(data, extra) {
    const listed = data.sections.calendari;
    const rows = data.sessions.concat(extra).filter((r) => r.date >= '2026-07-01' && r.date < '2027-07-01').sort((a,b) => b.date.localeCompare(a.date) || b.start.localeCompare(a.start));
    const territorialPDF = extra.find((r) => r.area === 'Barcelona Nord')?.url;
    const zoneButtons = [...document.querySelectorAll('[data-arc-zone]')];
    const viewButtons = [...document.querySelectorAll('[data-arc-view]')];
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
    let view = 'calendar';
    try {
      const saved = localStorage.getItem(storageKey);
      if (zoneButtons.some((b) => b.dataset.arcZone === saved)) zone = saved;
    } catch {}
    const selected = (zones, group) => (zone === 'all' || zones.includes(zone)) &&
      (!category.value || category.value === group);
    function drawDocs() {
      const docs = listed.docs.filter(currentSeason).map((r) => {
        const label = normalize(r.label);
        const seasonTitle = normalize(r.title);
        const zones = !r.territorial ? ['cat']
          : /\bbarcelona nord i sud\b/.test(label) ? ['nord','sud']
          : /\b(barcelona nord|barcelona sud|girona|lleida|tarragona)\b/.test(label) ? [zoneOf(label)]
          : /\b(barcelona nord|barcelona sud|girona|lleida|tarragona)\b/.test(seasonTitle) ? [zoneOf(seasonTitle)]
          : ['territorial'];
        return {...r,zones};
      }).filter((r) => selected(r.zones,r.category)).map((r) => ({
        ...r, title:r.label, topic:theme(r,'calendari'),
        detail:[r.zones.map((z) => zoneLabels[z]).join(' i '),r.season,r.category !== 'Altres' ? r.category : ''].filter(Boolean).join(' · ')
      }));
      if (territorialPDF && ['all','nord','sud'].includes(zone) && category.value !== 'Altres') {
        docs.push({title:'Tecnificació ARC · Barcelona Nord i Sud',season:'2026-2027',
          detail:'Calendari territorial 2026–27 · Aleví, Infantil, FEM13 i FEM15',
          url:territorialPDF,topic:'tecnificacio'});
      }
      docs.sort(recentFirst);
      status.textContent = docs.length ? 'Convocatòries i documents publicats per la FECAPA.' : 'Cap document de la temporada 2026/27 amb aquests filtres.';
      for (const doc of docs) content.append(card(doc.title,doc.detail,doc.url,doc.topic));
      more(listed.url,'Consulta la font oficial ↗');
    }
    function drawMonth(focusDirection) {
      status.textContent = 'Sessions amb data publicada. Consulta el PDF oficial abans d’anar-hi.';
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
      const matching = rows.filter((r) => r.date.startsWith(month) && selected([zoneOf(r.area)],r.category));
      if (!matching.length) content.append(el('p','','No hi ha sessions confirmades al llistat per a aquest mes i filtres.'));
      let previous;
      for (const item of matching) {
        if (item.date !== previous) {
          previous = item.date;
          const label = el('h3','zok-info-date-label');
          const time = el('time','',dayText(item.date));
          time.dateTime = item.date;
          label.append(time);
          content.append(label);
        }
        const interval = item.start + (item.end ? '–' + item.end : '');
        const title = item.title === 'Control de preselecció' ? item.category + ' · ' + item.title : item.title;
        content.append(card(title,[interval,item.place,item.area].filter(Boolean).join(' · '),item.url,item.area === 'Catalunya' ? 'convocatoria' : 'tecnificacio'));
      }
    }
    function render(focusDirection) {
      content.replaceChildren();
      viewButtons.forEach((b) => b.setAttribute('aria-pressed',String(b.dataset.arcView === view)));
      zoneButtons.forEach((b) => b.setAttribute('aria-pressed',String(b.dataset.arcZone === zone)));
      if (view === 'docs') drawDocs();
      else drawMonth(focusDirection);
    }
    zoneButtons.forEach((b) => b.addEventListener('click',() => {
      zone = b.dataset.arcZone;
      try { localStorage.setItem(storageKey,zone); } catch {}
      render();
    }));
    viewButtons.forEach((b) => b.addEventListener('click',() => { view = b.dataset.arcView; render(); }));
    category.addEventListener('change',() => render());
    render();
  }
  (async () => {
    try {
      if (page === 'arc') {
        const [catalog, extra] = await Promise.all([read('zonaok-circulars.json'),read('zonaok-arc-sessions.json')]);
        renderArc(catalog,extra);
      } else {
        const catalog = await read('zonaok-circulars.json');
        renderFecapa(catalog.sections);
      }
      $('.zok-info-controls').hidden = false;
    } catch (error) {
      content.replaceChildren();
      status.textContent = 'No s’ha pogut carregar el llistat. Els enllaços oficials de dalt continuen disponibles.';
      console.warn('ZonaOK informació:',error);
    }
  })();
})();
