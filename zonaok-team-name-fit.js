/* Keep team names intact in match cards, standings and team views. */
(() => {
  "use strict";
  if (document.getElementById("zok-team-name-fit")) return;
  const compactSelector = [
    '#results-list .match.zok-compact .teams .side strong',
    '#results-list .match.zok-friendly-compact .teams .side strong',
    '#zok-resultats-7dies .zok-recent-card .teams .side strong',
    '#zok-resultats-7dies .zok-next-teams .side strong',
    '#home-cards[data-visors="4"] .match .teams .side strong',
    '#home-cards[data-visors="2"] .match .teams .side strong',
    '#home-cards[data-visors="1"] .match .teams .side strong',
    '#home-cards[data-visors="8"] .match .teams .side strong'
  ].join(',');
  const selector = [compactSelector,
    "#home-cards .teams .side strong", ".match .teams .side strong",
    ".zok-standing-team-link", ".zok-standing-team-name",
    ".zok-eq-teamhead > strong",
    ".zok-eq-teamline .zok-eq-open > span",
    ".zok-ranking-team-link", ".zok-match-sim-team-name", ".zok-jp-rank-club", "label.zok-favorite-option-label",
    ".zok-friendly-live-side > strong", ".zok-li-team-name"
  ].join(",");
  const style = document.createElement("style");
  style.id = "zok-team-name-fit";
  // A fixed specificity bump overrides legacy match-card modes, including visor 1.
  style.textContent = `
    :is(#zok-team-fit-a#zok-team-fit-b,body) :is(${selector}) {
      word-break:normal!important;overflow-wrap:normal!important;
      -webkit-hyphens:none!important;hyphens:none!important;min-inline-size:0;
    }
    :is(#zok-team-fit-a#zok-team-fit-b,body) :is(${selector}).zok-team-fit-short {
      display:block!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;
    }
    :is(#zok-team-fit-a#zok-team-fit-b,body) :is(${compactSelector}) {
      font-size:13px!important;line-height:1.08!important;letter-spacing:normal!important;
      max-width:100%;min-width:0;word-break:normal!important;overflow-wrap:normal!important;hyphens:none!important;
      max-height:2.16em!important;overflow:hidden!important;display:-webkit-box!important;-webkit-box-orient:vertical;-webkit-line-clamp:2;
    }
    :is(#zok-team-fit-a#zok-team-fit-b,body) :is(${compactSelector}).zok-followed-team-name {
      font-size:14px!important;font-weight:900!important;
    }
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards[data-visors="8"] .match .teams .side strong {font-size:clamp(10px,2.8vw,12px)!important;max-width:100%!important;width:100%!important;text-align:center!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards[data-visors="8"] .match .teams .side strong.zok-followed-team-name {font-size:clamp(11px,3vw,13px)!important;font-weight:900!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards[data-visors="2"] .match .teams .side strong {font-size:16px!important;margin-top:4px!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards[data-visors="2"] .match .teams .side strong.zok-followed-team-name {font-size:18px!important;font-weight:900!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards[data-visors="1"] .match .teams .side strong {font-size:20px!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards[data-visors="1"] .match .teams .side strong.zok-followed-team-name {font-size:22px!important;font-weight:900!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards:is([data-visors="1"],[data-visors="2"]) .match .teams .side strong {width:var(--zok-name-wide,100%)!important;max-width:none!important;align-self:flex-start!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards:is([data-visors="1"],[data-visors="2"]) .match .teams .side:last-child strong {align-self:flex-end!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards:is([data-visors="1"],[data-visors="2"]) .match .teams .side > .crest {transform:translateX(var(--zok-crest-shift,0px))!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards:is([data-visors="1"],[data-visors="2"]) .match .teams .middle {align-self:start!important;margin-top:var(--zok-score-top,0px)!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards[data-visors="2"] .match.zok-home-official {--zok-two-score-size:clamp(33.35px,9.2575vw,50.6px);}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards[data-visors="2"] .match.zok-home-official.zok-visor-tight {--zok-two-score-size:clamp(28.75px,8.05vw,43.7px);}
    /* The score and its status are one block centred against both complete
       crest/name columns, rather than centring the score alone. */
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards[data-visors="2"] .match.zok-home-official .teams .middle {align-self:center!important;margin-top:0!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards[data-visors="2"] .match .teams {grid-template-columns:minmax(0,1fr) var(--zok-two-score-width,68px) minmax(0,1fr)!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) #home-cards[data-visors="4"] .match .teams[data-zok-name-grid] {grid-template-columns:minmax(0,var(--zok-name-left)) var(--zok-name-score) minmax(0,var(--zok-name-right))!important;}
    :is(#zok-team-fit-a#zok-team-fit-b,body) :is(${compactSelector})[data-zok-compact-lines] {
      display:block!important;white-space:pre!important;overflow:hidden!important;
      max-height:2.16em!important;position:relative;text-overflow:clip!important;
    }
    :is(${compactSelector})[data-zok-compact-lines]::before {content:attr(data-zok-compact-lines);display:block;white-space:pre;}
    :is(${compactSelector}) .zok-full-team-name {position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip-path:inset(50%);white-space:nowrap!important;}
    /* On very narrow lists, a long unbreakable club name may use the whole side.
       Home keeps the crests inline to preserve the four-card pager height. */
    :is(#results-list,#zok-resultats-7dies) .side.zok-compact-name-room {flex-direction:column!important;gap:2px!important;}
    :is(#results-list,#zok-resultats-7dies) .side.zok-compact-name-room > strong {width:100%!important;flex:0 0 auto!important;text-align:center!important;}
    :is(#results-list,#zok-resultats-7dies) .side.zok-compact-name-room > .crest {flex:0 0 auto!important;}
    `;
  document.head.append(style);
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return;
  const tracked = new Set(), pending = new Set(), widths = new WeakMap(), original = new WeakMap();
  const measured = new Map();
  let frame = 0;
  function enqueue(el) {
    pending.add(el);
    if (!frame) frame = requestAnimationFrame(flush);
  }
  function restore(el) {
    if (!original.has(el)) return;
    const [value, priority] = original.get(el);
    if (value) el.style.setProperty("font-size", value, priority);
    else el.style.removeProperty("font-size");
    original.delete(el);
  }
  function textMeasure(el) {
    const css=getComputedStyle(el), px=parseFloat(css.fontSize);
    context.font=`${css.fontStyle} ${css.fontWeight} ${px}px ${css.fontFamily}`;
    return v=>context.measureText(css.textTransform==='uppercase'?v.toLocaleUpperCase():css.textTransform==='lowercase'?v.toLocaleLowerCase():v).width;
  }
  function homeNameLayout(el) {
    const teams=el.closest('.teams'), home=el.closest('#home-cards');if(!teams||!home)return;
    const sides=[...teams.querySelectorAll(':scope > .side')],names=sides.map(s=>s.querySelector(':scope > strong'));
    if(names.length!==2||names.some(n=>!n))return;
    const mode=home.dataset.visors, middle=teams.querySelector(':scope > .middle');
    const gap=parseFloat(getComputedStyle(teams).columnGap)||0, w=teams.clientWidth;if(!w||!middle)return;
    const widest=names.map(n=>{const m=textMeasure(n);return Math.max(0,...n.textContent.trim().split(/\s+/).map(m));});
    if(mode==='1'||mode==='2'){
      if(mode==='2'){
        const score=middle.querySelector(':scope > .score');
        const mid=Math.min(w-2*gap-116,Math.max(68,w*.245,score?Math.ceil(textMeasure(score)(score.textContent.trim())+8):68));
        if(mid>0){
          const val=Math.ceil(mid)+'px';
          if(teams.style.getPropertyValue('--zok-two-score-width')!==val)teams.style.setProperty('--zok-two-score-width',val);
        }
      }
      // Each club name stays entirely within its own column. The centre
      // column remains clear underneath the score, including on narrow phones.
      sides.forEach((side,i)=>{
        const val=Math.floor(side.clientWidth)+'px';
        if(names[i].style.getPropertyValue('--zok-name-wide')!==val)names[i].style.setProperty('--zok-name-wide',val);
      });
      sides.forEach((side,i)=>{
        const crest=side.querySelector(':scope > .crest');if(!crest)return;
        const nr=names[i].getBoundingClientRect(), sr=side.getBoundingClientRect();
        const shift=(nr.left+nr.width/2)-(sr.left+sr.width/2);
        const value=(Math.round(shift*10)/10)+'px';
        if(crest.style.getPropertyValue('--zok-crest-shift')!==value)crest.style.setProperty('--zok-crest-shift',value);
      });
      const crestH=Math.min(...sides.map(n=>n.querySelector('.crest')?.getBoundingClientRect().height||0));
      let offset=(crestH-middle.getBoundingClientRect().height)/2;
      const top=Math.round(offset*10)/10+'px';
      if(teams.style.getPropertyValue('--zok-score-top')!==top)teams.style.setProperty('--zok-score-top',top);
      delete teams.dataset.zokNameGrid;
    }else if(mode==='4'){
      const currentMid=middle.getBoundingClientRect().width;
      const score=middle.querySelector('.score'), state=middle.querySelector('.zok-duel-state');
      const scoreWidth=score?textMeasure(score)(score.textContent.trim())+8:54;
      const chipWidth=state?textMeasure(state)(state.textContent.trim())+14:0;
      const mid=Math.min(w-2*gap-120,Math.max(54,Math.ceil(scoreWidth),Math.ceil(chipWidth)));
      const available=w-mid-2*gap, base=available/2;
      if(base<=0)return;
      const need=widest.map((v,i)=>v+(sides[i].querySelector('.crest')?.getBoundingClientRect().width||0)+(parseFloat(getComputedStyle(sides[i]).columnGap)||0)+4);
      let left=base,right=base;
      if(need[0]>base && need[1]<base){left=Math.min(available-need[1],need[0]);right=available-left;}
      else if(need[1]>base && need[0]<base){right=Math.min(available-need[0],need[1]);left=available-right;}
      if(Math.abs(left-base)>1||Math.abs(currentMid-mid)>1){
        for(const [prop,val] of [['--zok-name-left',left],['--zok-name-right',right],['--zok-name-score',mid]]){
          const px=Math.floor(val)+'px';if(teams.style.getPropertyValue(prop)!==px)teams.style.setProperty(prop,px);
        }
        teams.dataset.zokNameGrid='1';
      }else delete teams.dataset.zokNameGrid;
    }
  }
  function compactLabel(el) {
    const parent=el.parentElement, label=(el.textContent||'').trim(), words=label.split(/\s+/).filter(Boolean);
    if (!parent || !words.length) return;
    homeNameLayout(el);
    const measure=textMeasure(el);
    const crest=parent.querySelector(':scope > .crest'), pc=getComputedStyle(parent);
    const gap=parseFloat(pc.columnGap)||0, sideWidth=parent.clientWidth;
    const normalWidth=sideWidth-(crest?.getBoundingClientRect().width||0)-gap-4;
    const biggest=Math.max(...words.map(measure));
    if (!el.closest('#home-cards') && !el.closest('.zok-next-teams')) {
      parent.classList.toggle('zok-compact-name-room',biggest>normalWidth && biggest<=sideWidth-2);
    }
    const width=el.clientWidth-2;
    if (width<3) {
      // The card may briefly have zero width during a pager transition. Never
      // retain an old ellipsis-only label while waiting for ResizeObserver.
      if(el.hasAttribute('data-zok-compact-lines'))el.dataset.zokCompactLines=label;
      return;
    }
    const basePx=parseFloat(getComputedStyle(el).fontSize)||14;
    const homeLarge=!!el.closest('#home-cards:is([data-visors="1"],[data-visors="2"])');
    // Keep a small safety margin for WebKit font rounding and inherited
    // letter-spacing. Measure consistently at the base size, then scale.
    const spacing=Math.max(0,parseFloat(getComputedStyle(el).letterSpacing)||0);
    const widthFor=(v,px)=>(measure(v)+spacing*v.length)*px/basePx;
    function pack(tokens,px=basePx){
      const lines=[''];for(const word of tokens){const i=lines.length-1, candidate=lines[i]?lines[i]+' '+word:word;
        if(widthFor(candidate,px)<=width-.5){lines[i]=candidate;continue;}
        if(lines.length===1&&lines[0]&&widthFor(word,px)<=width-.5){lines.push(word);continue;}
        return null;
      }return lines.filter(Boolean);
    }
    let chosenPx=basePx;
    function fit(tokens,minPx){
      let hi=Math.floor(basePx*10),lo=Math.max(1,Math.ceil(minPx*10)),best=null,bestPx=basePx;
      // Find the largest font that fits the complete label in at most two lines.
      while(lo<=hi){
        const m=Math.floor((lo+hi)/2),px=m/10,lines=pack(tokens,px);
        if(lines){best=lines;bestPx=px;lo=m+1;}else hi=m-1;
      }
      if(best)chosenPx=bestPx;
      return best;
    }
    let lines=pack(words);
    // On the large home cards retain even long complete names before trying
    // club-prefix abbreviations. A single word must be shown as a whole.
    if(!lines&&homeLarge)lines=fit(words,Math.min(basePx,10));
    const abbreviated=label.replace(/^CLUB PAT[IÍ]\s+/i,'CP ').replace(/^CLUB HOQUEI\s+/i,'CH ').replace(/^HOQUEI CLUB\s+/i,'HC ');
    if(!lines&&abbreviated!==label)lines=pack(abbreviated.split(/\s+/))||fit(abbreviated.split(/\s+/),Math.min(basePx,10));
    if(!lines&&words.length>1){
      for(let i=1;!lines&&i<words.length;i++){
        const tail=words.slice(i);if(tail.length===1&&tail[0].length===1)break;
        lines=pack(tail)||fit(tail,Math.min(basePx,10));
      }
    }
    if(!lines){
      // Never replace a club with "…". Fit the most informative whole word,
      // including single-word clubs such as CAPELLADES or RIUDEBITLLES.
      const informative=[...words].sort((a,b)=>b.length-a.length)[0]||label;
      lines=fit([informative],Math.min(basePx,5))||[informative];
      if(widthFor(informative,chosenPx)>width-.5)chosenPx=Math.max(.1,Math.floor(basePx*(width-.5)/Math.max(1,widthFor(informative,basePx))*10)/10);
    }
    if(chosenPx<basePx){
      original.set(el,[el.style.getPropertyValue('font-size'),el.style.getPropertyPriority('font-size')]);
      el.style.setProperty('font-size',chosenPx+'px','important');
    }
    if(!el.querySelector(':scope > .zok-full-team-name')){
      const full=document.createElement('span');full.className='zok-full-team-name';full.textContent=label;el.replaceChildren(full);
    }
    const display=lines.filter(Boolean).join('\n');
    if(el.dataset.zokCompactLines!==display)el.dataset.zokCompactLines=display;
    el.dataset.zokCompactMode=el.closest('#home-cards')?.dataset.visors||'list';
    if(!el.hasAttribute('title'))el.title=label;
    el.setAttribute('aria-label',label);
  }
  function clearCompact(el){
    if(!el.hasAttribute('data-zok-compact-lines'))return;
    const full=el.querySelector(':scope > .zok-full-team-name');
    if(full)el.textContent=full.textContent;
    delete el.dataset.zokCompactLines;delete el.dataset.zokCompactMode;
    el.parentElement?.classList.remove('zok-compact-name-room');
  }
  function flush() {
    frame = 0;
    const batch = [...pending];
    pending.clear();
    for (const el of batch) {
      restore(el);
      el.classList.remove("zok-team-fit-short");
    }
    const updates = [];
    for (const el of batch) {
      if (!el.isConnected) continue;
      if(!el.matches(compactSelector))clearCompact(el);
      if(!el.getClientRects().length)continue;
      if(el.closest(".zok-favorites-app"))continue;
      if(el.matches(compactSelector)){compactLabel(el);continue;}
      // For a table cell with a team button, measure the button rather than its parent too.
      if (el.firstElementChild && el.querySelector(selector)) continue;
      const css = getComputedStyle(el), parent = el.parentElement;
      if (!parent || css.display === "none") continue;
      const px = parseFloat(css.fontSize);
      if (!px) continue;
      const pad = (parseFloat(css.paddingLeft) || 0) + (parseFloat(css.paddingRight) || 0);
      const width = (el.clientWidth || el.getBoundingClientRect().width) - pad;
      if (width < 2) continue;
      const label = (el.textContent || "").trim();
      const words = css.whiteSpace === "nowrap" ? [label] : label.split(/\s+/);
      const font = `${css.fontStyle} ${css.fontWeight} ${px}px ${css.fontFamily}`;
      const spacing = parseFloat(css.letterSpacing) || 0;
      const key = `${font}|${spacing}|${css.textTransform}|${words.length}|${words.join(" ")}`;
      let longest = measured.get(key);
      if (longest === undefined) {
        context.font = font;
        longest = Math.max(0, ...words.map(word => {
          if (css.textTransform === "uppercase") word = word.toLocaleUpperCase();
          if (css.textTransform === "lowercase") word = word.toLocaleLowerCase();
          return context.measureText(word).width + spacing * word.length;
        }));
        if (measured.size >= 3000) measured.clear();
        measured.set(key, longest);
      }
      if (longest <= width) continue;
      const wanted = Math.floor(px * Math.max(0, width - .5) / longest * 10) / 10;
      const min = el.closest(".zok-eq-dialog,.zok-ranking-dialog,.zok-standing-card,.zok-jp-standing-table") ? 12 : 8;
      const floor = Math.min(px, Math.max(min, px * .7));
      updates.push([el, wanted >= floor ? wanted : floor, wanted < floor, label]);
    }
    for (const [el, px, shortened, label] of updates) {
      original.set(el, [el.style.getPropertyValue("font-size"), el.style.getPropertyPriority("font-size")]);
      el.style.setProperty("font-size", px + "px", "important");
      if (shortened) {
        el.classList.add("zok-team-fit-short");
        if (!el.hasAttribute("title")) el.title = label;
      }
    }
  }
  const sizes = typeof ResizeObserver === "function" ? new ResizeObserver(entries => {
    for (const {target, contentRect} of entries) {
      const width = Math.round(contentRect.width * 4);
      if (width !== widths.get(target)) {
        widths.set(target, width);
        enqueue(target);
      }
    }
  }) : null;
  function track(el) {
    if (tracked.has(el)) return;
    tracked.add(el);
    sizes?.observe(el);
    enqueue(el);
  }
  function scan(root) {
    if (root.nodeType !== 1) return;
    if (root.matches(selector)) track(root);
    for (const el of root.querySelectorAll(selector)) track(el);
  }
  function untrack(root) {
    if (root.nodeType !== 1 || root.isConnected) return;
    const remove = el => {
      if (!tracked.delete(el)) return;
      pending.delete(el);
      sizes?.unobserve(el);
    };
    if (root.matches(selector)) remove(root);
    for (const el of root.querySelectorAll(selector)) remove(el);
  }
  function start() {
    scan(document.body);
    const changes = new MutationObserver(records => {
      for (const record of records) {
        const container = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        const name = container?.closest(selector);
        if (name) enqueue(name);
        if (record.type === "attributes") {
          for (const label of container.querySelectorAll(selector)) enqueue(label);
        }
        for (const el of record.addedNodes) scan(el);
        for (const el of record.removedNodes) untrack(el);
      }
    });
    changes.observe(document.body, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:["data-visors"]});
    const refresh = () => { for (const el of tracked) enqueue(el); };
    window.addEventListener("resize", refresh, {passive:true});
    document.fonts?.ready.then(() => { measured.clear(); refresh(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, {once:true});
  else start();
})();
