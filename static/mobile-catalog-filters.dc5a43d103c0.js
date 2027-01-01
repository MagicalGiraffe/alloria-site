/* Presentation only: keep native filters, listeners, sorting and history. */
(() => {
  "use strict";
  if (window.__alloriaMobileCatalogFilters) return;
  window.__alloriaMobileCatalogFilters = true;
  const mobile = matchMedia("(max-width: 800px)");
  const grids = "[data-spell-catalog] .spell-filter-grid,[data-creature-catalog] .bestiary-filter-grid,[data-feat-catalog] .feat-filter-grid,article[data-secondary-catalog] .alloria-toolbar";
  const resetSelector = "[data-spell-reset],[data-creature-reset],[data-feat-reset]";
  const pickSelector = ".spell-multi input[type=checkbox],[data-spell-component],[data-creature-filter],[data-feat-edition-filter],[data-secondary-full]";
  const mounted = new Map();
  let serial = 0;
  const make = (name, cls, text) => {
    const node = document.createElement(name);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    if (name === "button") node.type = "button";
    return node;
  };
  function mount(grid) {
    if (mounted.has(grid)) return;
    const search = grid.querySelector('input[type="search"]');
    const label = search?.closest("label");
    if (!label || label.parentElement !== grid || !grid.querySelector("select,.spell-multi,[data-secondary-full]")) return;
    const strip = make("div","mobile-filter-bar");
    const toggle = make("button","mobile-filter-toggle");
    const chips = make("div","mobile-filter-chips");
    chips.setAttribute("role","group");
    chips.setAttribute("aria-label","Выбранные фильтры");
    const reset = make("button","mobile-filter-clear","Сбросить");
    reset.setAttribute("aria-label","Сбросить поиск и фильтры");
    strip.append(toggle,reset); label.after(strip,chips);
    label.dataset.mobileFilterSearch = "";
    grid.dataset.mobileFilterReady = "true";
    const nativeReset = grid.querySelector(resetSelector);
    if (nativeReset) nativeReset.dataset.mobileFilterNativeReset = "";
    let open = false, previous = null;
    const change = (el,type="change") => el.dispatchEvent(new Event(type,{bubbles:true}));
    function sync() {
      const owned = Array.from(grid.children).filter(el => el !== strip && el !== label && el !== chips && el !== nativeReset && !el.matches(".alloria-count,[role=status]"));
      for (const el of owned) {
        el.dataset.mobileFilterExtra = "";
        if (!el.id) {
          do { el.id = "alloria-mobile-filter-" + (++serial); } while (document.getElementById(el.id) !== el);
        }
      }
      toggle.setAttribute("aria-controls",owned.map(el=>el.id).join(" "));
      const picks = [];
      for (const el of grid.querySelectorAll(pickSelector)) {
        if (el.disabled || el.closest("[hidden]")) continue;
        const isCheck = el.type === "checkbox";
        if (isCheck ? !el.checked : !el.value) continue;
        const text = (isCheck ? el.closest("label")?.textContent : el.selectedOptions[0]?.textContent)?.trim();
        if (!text) continue;
        const group = el.closest(".spell-multi")?.querySelector(".spell-multi-title")?.textContent?.trim() ||
          (!isCheck ? el.closest("label")?.firstChild?.textContent?.trim() : "");
        picks.push({el,text,group,field:el.closest(".spell-multi")?.dataset.spellFilter});
      }
      const signature = JSON.stringify(picks.map(x=>[x.group,x.text,x.el.value]));
      if (previous !== signature) {
        previous = signature;
        chips.replaceChildren(...picks.map(({el,text,group,field}) => {
          const btn = make("button","mobile-filter-chip",text);
          btn.setAttribute("aria-label","Убрать фильтр: " + (group ? group + ": " : "") + text);
          const x = make("span",null,"×");x.setAttribute("aria-hidden","true");btn.append(x);
          btn.addEventListener("click",() => {
            // Spell controls can be repopulated after a history restore. Resolve
            // the live node, never send a change to an orphaned checkbox.
            const live = el.isConnected ? el : [...grid.querySelectorAll(pickSelector)].find(node =>
              node.value === el.value && node.closest(".spell-multi")?.dataset.spellFilter === field);
            if (!live) return;
            if (live.type === "checkbox") live.checked = false; else live.value="";
            change(live);sync();(chips.querySelector("button") || toggle).focus();
          });
          return btn;
        }));
      }
      toggle.textContent = "Фильтры" + (picks.length ? " (" + picks.length + ")" : "");
      toggle.setAttribute("aria-expanded",String(open));
      grid.dataset.mobileFilterOpen = String(open);
      chips.hidden = !picks.length;
      const sort = grid.querySelector('[data-spell-sort],.bestiary-sort-control select,.alloria-toolbar > label:nth-child(2) select:not([data-alloria-grid-select])');
      reset.hidden = !picks.length && !search.value && !(sort && sort.selectedIndex > 0);
    }
    toggle.addEventListener("click",()=>{open=!open;sync();});
    reset.addEventListener("click",()=>{
      if (nativeReset) nativeReset.click();
      else {
        search.value="";change(search,"input");
        const full=grid.querySelector("[data-secondary-full]");
        if (full?.checked) {full.checked=false;change(full);}
        const sort=grid.querySelector('select:not([data-alloria-grid-select])');
        if (sort && sort.selectedIndex !== 0) {sort.selectedIndex=0;change(sort);}
      }
      sync();toggle.focus();
    });
    grid.addEventListener("keydown",ev=>{
      if (ev.key !== "Escape" || !mobile.matches || !open) return;
      if (grid.querySelector("details[open]")) return; // inner disclosure closes first
      open=false;sync();toggle.focus();
    });
    const owner=grid.closest("[data-spell-catalog],[data-creature-catalog],[data-epic-catalog],article");
    const counts=owner?.querySelector("[data-spell-count],[data-creature-count],[data-feat-count],.alloria-count");
    let pending=false;
    const later=()=>{if (!pending){pending=true;queueMicrotask(()=>{pending=false;if(grid.isConnected) sync();});}};
    grid.addEventListener("change",later);grid.addEventListener("input",later);
    // Sources restore history, mode and subclass options without form events.
    const watch=new MutationObserver(later);
    if(counts) watch.observe(counts,{childList:true,subtree:true,characterData:true});
    const layoutWatch=new MutationObserver(later);
    layoutWatch.observe(grid,{childList:true}); // dynamically mounted desktop layout picker
    mounted.set(grid,{sync,dispose:()=>{watch.disconnect();layoutWatch.disconnect();}});
    sync();
  }
  function reconcile() {
    for(const [grid,item] of mounted) {
      if (!grid.isConnected) {item.dispose();mounted.delete(grid);} else if(mobile.matches) item.sync();
    }
    if(mobile.matches) document.querySelectorAll(grids).forEach(mount);
  }
  function settled(){reconcile();requestAnimationFrame(reconcile);setTimeout(reconcile,0);}
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",settled,{once:true}); else settled();
  document.addEventListener("nav",settled);window.addEventListener("pageshow",settled);window.addEventListener("popstate",settled);
  mobile.addEventListener("change",settled);
})();
