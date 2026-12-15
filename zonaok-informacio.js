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
  const view = $('#info-view');
  const search = $('#info-search');
  const docDate = new Intl.DateTimeFormat('ca-ES', { dateStyle: 'long', timeZone: 'UTC' });
  const monthDate = new Intl.DateTimeFormat('ca-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const current = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit' })
    .formatToParts(new Date()).reduce((obj, part) => ({...obj, [part.type]: part.value}), {});
  let month = current.year + '-' + current.month;
  const dayText = (date) => docDate.format(new Date(date + 'T12:00:00Z'));
  const normalize = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const link = (href, label) => {
    const u = new URL(href);
    if (u.origin !== 'https://www.fcpatinatge.cat') throw new Error('Font no vàlida');
    const a = el('a', '', label);
    a.href = u.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  };
  const card = (title, detail, href, label) => {
    const box = el('article','zok-info-doc');
    box.append(el('h3','',title));
    if (detail) box.append(el('p','',detail));
    box.append(link(href,label));
    return box;
  };
  const read = async (path) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error('No es pot llegir el catàleg');
    return await response.json();
  };
  const more = (url, label = 'Consulta totes les publicacions a la FECAPA ↗') => {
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
      const rows = section.docs.filter((r) => normalize(r.title + ' ' + r.label + ' ' + (r.season || '')).includes(q));
      content.replaceChildren();
      status.textContent = rows.length ? rows.length + ' PDF disponibles al llistat'
        : q ? 'No hi ha coincidències.' : 'La pàgina oficial no mostra cap PDF al seu llistat inicial.';
      for (const row of rows) {
        const heading = row.title === row.label ? row.title : row.title + ' · ' + row.label;
        content.append(card(heading, [row.date ? dayText(row.date) : '', row.season || ''].filter(Boolean).join(' · '), row.url, 'Obre el PDF ↗'));
      }
      more(section.url);
    }
    search.addEventListener('input',render);
    area.addEventListener('change',render);
    render();
  }
  function renderArc(data, extra) {
    const listed = data.sections.calendari;
    const rows = data.sessions.concat(extra).sort((a,b) => (a.date+a.start).localeCompare(b.date+b.start));
    const territorialPDF = extra.find((r) => r.area === 'Barcelona Nord').url;
    const selected = (scope, group) => (!area.value || area.value === scope) &&
      (!category.value || category.value === group);
    function drawDocs() {
      const docs = listed.docs.filter((r) => selected(r.territorial ? 'Territorials' : 'Catalunya',r.category))
        .sort((a,b) => (b.date || '').localeCompare(a.date || ''));
      status.textContent = docs.length ? 'Convocatòries i documents publicats per la FECAPA.' : 'Cap document amb aquests filtres.';
      if (['','Territorials'].includes(area.value) && category.value !== 'Altres') {
        content.append(card('Tecnificació ARC · Barcelona Nord i Sud','Calendari territorial 2026–27 · Aleví, Infantil, FEM13 i FEM15',territorialPDF,'Obre el calendari (PDF) ↗'));
      }
      for (const doc of docs) {
        content.append(card(doc.label,[doc.territorial ? 'Territorials' : 'Catalunya', doc.season, doc.category !== 'Altres' ? doc.category : ''].filter(Boolean).join(' · '),doc.url,'Obre el PDF ↗'));
      }
      more(listed.url,'Consulta l’arxiu oficial complet ↗');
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
      const matching = rows.filter((r) => r.date.startsWith(month) && selected(r.area === 'Catalunya' ? 'Catalunya' : 'Territorials',r.category));
      if (!matching.length) content.append(el('p','','No hi ha sessions confirmades al llistat per a aquest mes i filtres.'));
      let previous;
      for (const item of matching) {
        if (item.date !== previous) {
          previous = item.date;
          content.append(el('h3','zok-info-date-label',dayText(item.date)));
        }
        const interval = item.start + (item.end ? '–' + item.end : '');
        const title = item.title === 'Control de preselecció' ? item.category + ' · ' + item.title : item.title;
        content.append(card(title,[interval,item.place,item.area].filter(Boolean).join(' · '),item.url,item.area === 'Catalunya' ? 'Obre la convocatòria (PDF) ↗' : 'Obre el calendari (PDF) ↗'));
      }
    }
    function render(focusDirection) {
      content.replaceChildren();
      if (view.value === 'docs') drawDocs();
      else drawMonth(focusDirection);
    }
    [area,category,view].forEach((control) => control.addEventListener('change',() => render()));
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
