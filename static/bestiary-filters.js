(() => {
  "use strict";

  const normalize = value => String(value ?? "").trim().toLocaleLowerCase("ru")
    .replace(/ё/g, "е").replace(/\s+/g, " ");
  const valuesFor = (entry, field) => (entry.getAttribute("data-creature-" + field) || "")
    .split("|").map(value => value.trim()).filter(Boolean);
  const collator = new Intl.Collator("ru", { numeric: true, sensitivity: "base" });
  const stateKey = "alloriaBestiaryFilters";

  function challengeValue(value) {
    const raw = String(value ?? "").trim().replace(",", ".");
    if (/^\d+\s*\/\s*\d+$/.test(raw)) {
      const [numerator, denominator] = raw.split("/").map(Number);
      return denominator ? numerator / denominator : Number.POSITIVE_INFINITY;
    }
    const number = /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
    return Number.isFinite(number) ? number : Number.POSITIVE_INFINITY;
  }

  function compareChallenge(a, b) {
    return challengeValue(a) - challengeValue(b) || collator.compare(a, b);
  }

  function choiceValues(values, field) {
    const seen = new Map();
    for (const value of values) {
      const key = normalize(value);
      if (key && !seen.has(key)) seen.set(key, value);
    }
    return [...seen.values()].sort(field === "challenge" ? compareChallenge : collator.compare);
  }

  function matchesEntry(text, fields, query, chosen) {
    return (!query || normalize(text).includes(normalize(query))) &&
      Object.entries(chosen).every(([field, value]) => !value ||
        (fields[field] || []).some(candidate => normalize(candidate) === normalize(value)));
  }

  function initCatalog(catalog) {
    if (catalog.dataset.creatureReady === "true") return;
    const list = catalog.querySelector("[data-creature-list]");
    if (!list) return;
    catalog.dataset.creatureReady = "true";

    const entries = Array.from(list.querySelectorAll("[data-creature-entry]"));
    const references = Array.from(catalog.querySelectorAll("[data-creature-reference]"));
    const referenceSection = catalog.querySelector("[data-creature-reference-section]");
    const referenceCount = catalog.querySelector("[data-creature-reference-count]");
    const selects = Array.from(catalog.querySelectorAll("[data-creature-filter]"));
    const search = catalog.querySelector("[data-creature-search]");
    const reset = catalog.querySelector("[data-creature-reset]");
    const count = catalog.querySelector("[data-creature-count]");
    const empty = catalog.querySelector("[data-creature-empty]");
    const pathname = window.location.pathname;

    const toolbar = catalog.querySelector(".bestiary-filter-grid");
    const sortLabel = document.createElement("label");
    sortLabel.className = "bestiary-sort-control";
    sortLabel.textContent = "Сортировка";
    const sort = document.createElement("select");
    sort.setAttribute("aria-label", "Сортировка существ");
    [["name", "По названию"], ["challenge", "По показателю опасности"], ["type", "По типу существа"]]
      .forEach(([value, label]) => sort.add(new Option(label, value)));
    sortLabel.append(sort);
    if (toolbar) toolbar.insertBefore(sortLabel, reset || null);

    const large = catalog.hasAttribute("data-creature-fulltext");
    const pageSize = 72, referencePageSize = 48;
    const fullControls=catalog.querySelector("[data-creature-fulltext-controls]");
    const fullToggle=catalog.querySelector("[data-creature-fulltext-toggle]");
    const fullStatus=catalog.querySelector("[data-creature-fulltext-status]");
    const fullRetry=catalog.querySelector("[data-creature-fulltext-retry]");
    const referenceList=referenceSection?.querySelector("ul");
    if (fullControls) fullControls.hidden=false;

    function cacheRow(el,withFields){
      const fields=withFields ? Object.fromEntries(selects.map(select => [select.dataset.creatureFilter, valuesFor(el, select.dataset.creatureFilter)])) : {};
      return {el, name:el.dataset.creatureName || "", id:Number(el.dataset.creatureTextId),
        text: normalize([el.dataset.creatureName || "", el.textContent, el.dataset.creatureSearchText || "",
                         ...(large ? Object.values(fields).flat() : [])].join(" ")),
        fields, normalized: Object.fromEntries(Object.entries(fields).map(([field,values])=>[field,new Set(values.map(normalize))]))};
    }
    const data=entries.map(el=>cacheRow(el,true));
    const refData=references.map(el=>cacheRow(el,false));
    const allRows=[...data,...refData];
    const compact=window.AlloriaCompactCatalog?.mount(catalog,"bestiary",entries,references);
    // Keep every genuine static anchor for no-JS readers, but detach unused
    // rows as soon as the enhanced large catalogue has cached its metadata.
    if(large){list.replaceChildren();referenceList?.replaceChildren();}
    let page=1, refPage=1, sortedKey=null, sorted=data;
    let fullIndex=null, pending=null, loadFailed=false;

    function fullState(){
      return !!(large && fullToggle?.checked && normalize(search?.value));
    }
    function showFullStatus(message){
      if(fullStatus)fullStatus.textContent=message;
      if(fullRetry)fullRetry.hidden=!loadFailed || !fullState();
    }
    async function fetchFullText(){
      if(fullIndex || pending || loadFailed || !fullState())return;
      showFullStatus("Загружаем индекс полных текстов. Пока показаны совпадения по названию и описанию.");
      pending=Promise.resolve().then(async()=>{
        try{
          if(typeof DecompressionStream==="undefined")throw Error("gzip unsupported");
          const url=new URL(catalog.dataset.creatureFulltext,window.location.href);
          if(url.origin!==window.location.origin)throw Error("unexpected index origin");
          const response=await fetch(url,{credentials:"same-origin"});
          if(!response.ok)throw Error("index unavailable");
          const bytes=new Uint8Array(await response.arrayBuffer());
          let raw;
          if(bytes[0]===31 && bytes[1]===139){
            if(typeof DecompressionStream==="undefined")throw Error("gzip unsupported");
            const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
            raw=await new Response(stream).json();
          }else raw=JSON.parse(new TextDecoder().decode(bytes));
          if(!Array.isArray(raw) || raw.length!==allRows.length || raw.some(v=>typeof v!=="string")
            ||new Set(allRows.map(r=>r.id)).size!==raw.length || allRows.some(r=>!Number.isInteger(r.id)||r.id<0||r.id>=raw.length))
            throw Error("index shape mismatch");
          // Normalize once, yielding between chunks so a slower phone can
          // still navigate or disable full-text mode during the initial load.
          for(let offset=0;offset<raw.length;offset+=256){
            for(let i=offset;i<Math.min(offset+256,raw.length);i++)raw[i]=normalize(raw[i]);
            await new Promise(resolve=>setTimeout(resolve,0));
          }
          fullIndex=raw;
          loadFailed=false;
        }catch(error){loadFailed=true;console.warn("[Alloria bestiary]",error);}
        finally{
          pending=null;
          if(catalog.isConnected && window.location.pathname===pathname)update();
        }
      });
    }

    function pager(target, before, names, getPage, setPage) {
      if(!large || !target)return null;
      const bar=document.createElement("nav");bar.className="bestiary-pager";bar.hidden=true;
      bar.setAttribute("aria-label",names);
      const previous=document.createElement("button"), next=document.createElement("button");
      previous.type=next.type="button";previous.textContent="‹ Назад";next.textContent="Далее ›";
      const label=document.createElement("label"), pick=document.createElement("select");
      label.textContent="Страница "; pick.setAttribute("aria-label",names+": страница");label.append(pick);
      bar.append(previous,label,next);
      if(before)target.before(bar);else target.after(bar);
      function move(value){
        setPage(value);update();save();
        if(!before)target.querySelector("a")?.focus({preventScroll:false});
      }
      previous.addEventListener("click",()=>move(getPage()-1));
      next.addEventListener("click",()=>move(getPage()+1));
      pick.addEventListener("change",()=>move(Number(pick.value)));
      return (current,max)=>{
        bar.hidden=max<=1 || (fullState()&&!fullIndex&&!loadFailed);
        if(pick.options.length!==max)pick.replaceChildren(...Array.from({length:max},(_,i)=>new Option((i+1)+" / "+max,String(i+1))));
        pick.value=String(current);previous.disabled=current<=1;next.disabled=current>=max;
      };
    }
    const creaturePagers=[pager(list,true,"Существа",()=>page,v=>{page=v}),pager(list,false,"Существа",()=>page,v=>{page=v})];
    const refPagers=[pager(referenceList,true,"Справочные материалы",()=>refPage,v=>{refPage=v}),pager(referenceList,false,"Справочные материалы",()=>refPage,v=>{refPage=v})];

    for (const select of selects) {
      const field = select.dataset.creatureFilter;
      const values = choiceValues(data.flatMap(row => row.fields[field]), field);
      const firstOption = select.querySelector("option");
      const placeholder = firstOption ? firstOption.textContent : "Любое значение";
      select.replaceChildren(new Option(placeholder, ""));
      values.forEach(value => select.add(new Option(value, value)));
      const label = select.closest("label");
      if (label) label.hidden = values.length === 0;
      select.addEventListener("change", changed);
    }

    function sortEntries() {
      const field=sort.value;
      if(sortedKey===field)return;
      sortedKey=field;
      sorted=[...data].sort((a,b)=>{
        if(field==="challenge")return challengeValue(a.fields.challenge?.[0])-challengeValue(b.fields.challenge?.[0]) || collator.compare(a.name,b.name);
        const av=field==="type"?a.fields.type?.[0]||"":a.name, bv=field==="type"?b.fields.type?.[0]||"":b.name;
        return collator.compare(av,bv)||collator.compare(a.name,b.name);
      });
      if(!large)list.append(...sorted.map(row=>row.el));
    }
    function chosenValues() {
      return Object.fromEntries(selects.map(select=>[select.dataset.creatureFilter,select.value]));
    }
    function update() {
      if (!catalog.isConnected) return;
      sortEntries();
      const query=normalize(search?.value);
      const chosen=Object.entries(chosenValues()).filter(([,value])=>value).map(([field,value])=>[field,normalize(value)]);
      const useFull=fullState();
      if(useFull && !fullIndex && !pending && !loadFailed)fetchFullText();
      if(!useFull)showFullStatus(large&&query ? "Поиск по названию, псевдониму и краткому описанию. Для поиска всех эффектов включите «Искать по полным текстам»." : "");
      else if(fullIndex)showFullStatus("Поиск по полным текстам включён.");
      else if(loadFailed)showFullStatus("Не удалось загрузить полные тексты. Результаты по названиям и описаниям; доступен также общий поиск в шапке сайта.");
      const textMatches=row=>!query || row.text.includes(query) || (useFull && !!fullIndex && fullIndex[row.id].includes(query));
      const matched=sorted.filter(row=>textMatches(row)&&chosen.every(([field,value])=>row.normalized[field]?.has(value)));
      const matchedRefs=chosen.length?[]:refData.filter(textMatches);
      const visible=matched.length, visibleReferences=matchedRefs.length;
      if(large){
        const max=Math.max(1,Math.ceil(visible/pageSize)), refMax=Math.max(1,Math.ceil(visibleReferences/referencePageSize));
        const displayPage=Math.min(max,Math.max(1,page)), displayRefPage=Math.min(refMax,Math.max(1,refPage));
        // A restored full-text history page may not exist in the temporary
        // metadata-only result set. Preserve it until the exact index loads.
        if(!useFull || fullIndex || loadFailed){page=displayPage;refPage=displayRefPage;}
        const first=(displayPage-1)*pageSize, refFirst=(displayRefPage-1)*referencePageSize;
        const shown=matched.slice(first,first+pageSize).map(r=>r.el), shownRefs=matchedRefs.slice(refFirst,refFirst+referencePageSize).map(r=>r.el);
        list.replaceChildren(...shown);referenceList?.replaceChildren(...shownRefs);
        compact?.renderCreatures(shown,shownRefs);
        creaturePagers.forEach(render=>render?.(displayPage,max));refPagers.forEach(render=>render?.(displayRefPage,refMax));
        if(count)count.textContent="Найдено "+visible+" из "+entries.length+(visible?" · показано "+(first+1)+"–"+(first+shown.length):"");
        if(referenceCount)referenceCount.textContent="Найдено "+visibleReferences+" из "+references.length+(visibleReferences?" · показано "+(refFirst+1)+"–"+(refFirst+shownRefs.length):"");
      }else{
        const keep=new Set(matched.map(row=>row.el)), keepRefs=new Set(matchedRefs.map(row=>row.el));
        for(const row of data)row.el.hidden=!keep.has(row.el);
        for(const row of refData)row.el.hidden=!keepRefs.has(row.el);
        if(count)count.textContent="Показано "+visible+" из "+entries.length;
        if(referenceCount)referenceCount.textContent="Показано "+visibleReferences+" из "+references.length;
      }
      catalog.dataset.creatureMatched=String(visible);
      catalog.dataset.creatureReferenceMatched=String(visibleReferences);
      if(referenceSection)referenceSection.hidden=!visibleReferences;
      if(empty)empty.hidden=visible>0 || visibleReferences>0 || (useFull&&!fullIndex&&!loadFailed);
    }

    // Filters belong to this browser-history entry, not to the catalog URL,
    // a global preference, or the user's saved character.
    function save() {
      if (!catalog.isConnected || window.location.pathname !== pathname) return;
      try {
        const state = history.state;
        history.replaceState({
          ...(state && typeof state === "object" ? state : {}),
          [stateKey]: { pathname, search: search?.value || "", selected: chosenValues(), sort: sort.value, page, refPage, full:!!fullToggle?.checked }
        }, "");
      } catch { /* filters still work if history is unavailable */ }
    }

    function restore() {
      if (!catalog.isConnected || window.location.pathname !== pathname) return;
      const state = history.state?.[stateKey];
      if (state?.pathname === pathname) {
        if (search) search.value = typeof state.search === "string" ? state.search : "";
        for (const select of selects) {
          const value = state.selected?.[select.dataset.creatureFilter] || "";
          select.value = Array.from(select.options).some(option => option.value === value) ? value : "";
        }
        sort.value = ["name", "challenge", "type"].includes(state.sort) ? state.sort : "name";
        page=Number.isInteger(state.page)?state.page:1;
        refPage=Number.isInteger(state.refPage)?state.refPage:1;
        if(fullToggle)fullToggle.checked=!!state.full;
      }
      update();
    }

    let searchTimer=null;
    function changed() { clearTimeout(searchTimer);searchTimer=null;page=refPage=1;update();save(); }
    function onReturn() {
      // Browsers may restore form fields after popstate; reconcile after the event.
      setTimeout(() => { if (catalog.isConnected) restore(); }, 0);
    }
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("popstate", onReturn);
    function navigation() {
      if (catalog.isConnected) onReturn();
      else {
        window.removeEventListener("pageshow", onReturn);
        window.removeEventListener("popstate", onReturn);
        document.removeEventListener("nav", navigation);
      }
    }
    document.addEventListener("nav", navigation);
    if (search) search.addEventListener("input", ()=>{
      if(large && fullToggle?.checked && fullIndex){
        clearTimeout(searchTimer);page=refPage=1;save();
        searchTimer=setTimeout(changed,120);
      }else changed();
    });
    sort.addEventListener("change", changed);
    fullToggle?.addEventListener("change",()=>{loadFailed=false;changed();});
    fullRetry?.addEventListener("click",()=>{loadFailed=false;update();});
    if (reset) reset.addEventListener("click", () => {
      if (search) search.value = "";
      selects.forEach(select => { select.value = ""; });
      sort.value = "name";
      if(fullToggle)fullToggle.checked=false;
      loadFailed=false;
      changed();
    });
    restore();
    onReturn();
  }

  if (typeof module !== "undefined" && module.exports)
    module.exports = { challengeValue, compareChallenge, choiceValues, matchesEntry };
  if (typeof document === "undefined") return;
  // Quartz's persistent head asset and the legacy direct-page asset can coexist.
  if (window.__alloriaBestiaryFiltersInstalled) return;
  window.__alloriaBestiaryFiltersInstalled = true;
  const init = () => document.querySelectorAll("[data-creature-catalog]").forEach(initCatalog);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
  document.addEventListener("nav", init);
})();
