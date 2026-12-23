/* Keep team names intact in match cards, standings and team views. */
(() => {
  "use strict";
  if (document.getElementById("zok-team-name-fit")) return;
  const selector = [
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
    }`;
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
      if (!el.isConnected || !el.getClientRects().length) continue;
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
