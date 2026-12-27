/* Revalida la interfície restaurada per iOS sense tocar dades locals. */
((root, doc) => {
  'use strict';
  const marker = /<meta name="zonaok-app-shell" content="([a-z0-9-]{1,48})">/;
  const interval = 30000;
  const standalone = () => root.navigator.standalone || root.matchMedia?.('(display-mode: standalone)').matches;
  const current = doc.querySelector('meta[name="zonaok-app-shell"]')?.content;
  if (!current) return;
  let hiddenAt = 0, lastCheck = -Infinity, checking = false, navigating = false;
  const idleHome = () => {
    const b=doc.body;
    if(!b?.classList.contains('zok-ui-home')||b.classList.contains('zok-eq-mode')||b.classList.contains('zok-recent-mode')||b.classList.contains('zok-tournament-in-app')||b.classList.contains('zok-profile-hub-open')||root.ZonaOKViewResume?.restoring) return false;
    if(root.scrollY>10||(doc.getElementById('home-cards')?.scrollTop||0)>10)return false;
    const params=new URLSearchParams(root.location.search);
    return !params.has('tab')&&!params.has('match')&&!params.has('playerId')&&!params.has('promo');
  };
  const recentFavoriteSave=()=>{try{const at=Number(root.sessionStorage.getItem('zok.favorites.saved-at.v1'));return at>0&&Date.now()-at>=0&&Date.now()-at<120000;}catch{return false;}};
  const editing = () => !idleHome() || doc.hidden || root.location.hash || recentFavoriteSave() ||
    doc.querySelector('dialog[open], [aria-modal="true"], input:focus, select:focus, textarea:focus, [contenteditable]:focus');
  // Friendly URLs remove transient version query parameters. Persist the
  // attempted shell transition in this tab, so a stale cache cannot create
  // repeated navigation/reload cycles even after history.replaceState.
  function claimShellTransition(next){
    try{
      const key='zok.app.shell.attempts.v1',id=current+'>'+next;
      const parsed=JSON.parse(root.sessionStorage.getItem(key)||'[]');
      const attempts=Array.isArray(parsed)?parsed:[];
      if(attempts.includes(id))return false;
      root.sessionStorage.setItem(key,JSON.stringify([...attempts.slice(-7),id]));
      return true;
    }catch{return false;}
  }
  async function check() {
    if (checking || navigating || editing() || root.navigator.onLine === false ||
        Date.now() - lastCheck < 60000) return;
    if (!/\/(?:index\.html|inici)?$/.test(root.location.pathname)) return;
    checking = true;
    lastCheck = Date.now();
    const ctrl = new AbortController();
    const timer = root.setTimeout(() => ctrl.abort(), 4500);
    try {
      const probe = new URL('./index.html', root.location.href);
      probe.searchParams.set('shell-check', String(lastCheck));
      const response = await root.fetch(probe.href, {cache:'no-store', credentials:'same-origin', redirect:'error', signal:ctrl.signal});
      if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return;
      const next = marker.exec(await response.text())?.[1];
      if (!next || next === current || editing()) return;
      const target = new URL(root.location.href);
      target.searchParams.set('zok-app', next);
      if (target.href === root.location.href || !claimShellTransition(next)) return;
      root.ZonaOKViewResume?.save();
      navigating = true;
      root.location.replace(target.href);
    } catch { /* Offline o servidor temporalment indisponible: conserva la vista. */ }
    finally { root.clearTimeout(timer); checking = false; }
  }
  root.addEventListener('pageshow', event => { if (event.persisted) void check(); });
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) { hiddenAt = Date.now(); return; }
    const elapsed = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    if (elapsed >= interval && standalone()) void check();
  });
})(window, document);
