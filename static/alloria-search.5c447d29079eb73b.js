/* Bridge first intent to Quartz's unmodified full-text matcher. Loaded in the
   head so the very first click/shortcut, even before Quartz nav, is usable. */
(() => {
  "use strict";
  if (window.alloriaFullSearchData) return;
  const root = window.quartzStaticUrl;
  const url = new URL(document.currentScript.dataset.alloriaSearchModule, root).href;
  let index, bundle, initialized = false, preparing, active;
  const manifestUrl = new URL(document.currentScript.dataset.searchManifest,root);
  const navUrl=new URL(document.currentScript.dataset.navigationIndex,root);
  const supported = typeof DecompressionStream === "function";
  let manifestPromise;
  const duplicateLabels = new Map();
  const titleKey = value => String(value).normalize("NFKC").trim().toLocaleLowerCase("ru");
  const sections = {"01_персонажи":"Персонажи", "02_локации":"География", "03_организации":"Организации",
    "04_божества":"Божества", "05_существа":"Существа", "08_миры-и-планы":"Миры и планы",
    "09_история":"История кампании", "10_лор-и-справочники":"Лор и справочники", "рулбук":"Рулбук"};
  function prepareLabels(data) {
    const groups = new Map();
    for (const [slug, entry] of Object.entries(data)) {
      const key = titleKey(entry.title || slug);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(slug);
    }
    duplicateLabels.clear();
    for (const slugs of groups.values()) {
      if (slugs.length < 2) continue;
      for (const slug of slugs) {
        const section = sections[slug.split("/")[0]] || "Статья";
        // If a future identical-title pair shares a section, include its public
        // route, not a guessed lore distinction. Today's four groups don't.
        duplicateLabels.set(slug, slugs.filter(other => (sections[other.split("/")[0]] || "Статья") === section).length > 1
          ? section + " · " + slug.split("/").at(-1) : section);
      }
    }
    return data;
  }
  // Both the cold title hints and Quartz's native results use the same label map.
  window.alloriaLabelSearchResult = (container, slug) => {
    const label = duplicateLabels.get(slug);
    if (!label || container.querySelector("[data-alloria-search-kind]")) return;
    const element = document.createElement("span");
    element.className = "alloria-search-kind";
    element.dataset.alloriaSearchKind = "";
    element.textContent = label;
    container.append(element);
  };
  const http = async url => { const r=await fetch(url); if(!r.ok)throw Error("HTTP "+r.status); return r; };
  const manifest = () => manifestPromise ||= http(manifestUrl).then(r=>r.json()).catch(e=>{manifestPromise=null;throw e;});
  // Old browsers without gzip streams retain Quartz's original full search.
  // Modern ones load only already-indexed postings required by the typed query.
  window.alloriaFullSearchData = () => supported ? (index ||= Promise.resolve(fetchData).then(data =>
    Object.keys(data||{}).length ? data : http(navUrl).then(r=>r.json())).then(prepareLabels).catch(e=>{index=null;throw e;})) :
    (index ||= http(new URL("contentIndex.json",root)).then(r=>r.json()).then(prepareLabels).catch(e=>{index=null;throw e;}));
  if (supported) {
    const imported = new Map(), pendingBodies = new Map();
    function memo(map,key,f) {
      if(!map.has(key))map.set(key,Promise.resolve().then(f).catch(e=>{map.delete(key);throw e;}));return map.get(key);
    }
    const binary = async name => {
      const buf = await (await http(new URL(name,manifestUrl))).arrayBuffer(), u=new Uint8Array(buf);
      if(u[0]!==31||u[1]!==139)return JSON.parse(new TextDecoder().decode(u));
      return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
    };
    const bucket = (term,n) => {
      let h=0,i=0;for(const c of term){h=(h*31+c.codePointAt(0))>>>0;if(++i===2)break;}return h%n;
    };
    window.alloriaLazySearch={
      async init(engine){
        const m=await manifest();
        if(m.v!==1)throw Error("Search manifest version");
        for(const [key,rows] of m.initial)await engine.import(key,rows);
      },
      async tokens(engine,terms){
        const m=await manifest();
        const groups=[...new Set(terms.map(t=>bucket(t,m.maps.length)))];
        await Promise.all(groups.map(group=>memo(imported,group,async()=>{
          for(const [key,rows] of await binary(m.maps[group]))await engine.import(key,rows);
        })));
      },
      async bodies(ids,slugs,meta){
        const m=await manifest();
        await Promise.all([...new Set(ids.map(id=>m.bodyGroup[id]))].map(group=>memo(pendingBodies,group,async()=>{
          for(const [id,body] of Object.entries(await binary(m.body[group])))meta[slugs[id]].content=body;
        })));
      },
      loading(input,show) {
        const box=input.closest(".search-prompt");
        box.querySelector("[data-query-loading]")?.remove();
        if(!show)return;
        const line=document.createElement("small");line.dataset.queryLoading="";line.setAttribute("role","status");
        line.textContent="Ищем в статьях…";box.append(line);
        input.addEventListener("input",()=>line.remove(),{once:true});
      },
      retry(input,error,snippets=false) {
        this.loading(input,false);
        console.warn("[Alloria search]",error);
        const box = input.closest(".search-prompt");
        box.querySelector("[data-retry-search]")?.remove();
        const p=document.createElement("p"),b=document.createElement("button");
        p.dataset.retrySearch="";p.setAttribute("role","status");
        p.textContent=snippets?"Ссылки доступны. Не удалось загрузить фрагменты текста. ":"Не удалось загрузить результаты. Запрос сохранён. ";
        b.type="button";b.textContent="Повторить";
        input.addEventListener("input",()=>p.remove(),{once:true});
        b.onclick=()=>input.dispatchEvent(new Event("input",{bubbles:true}));p.append(b);box.append(p);
      }
    };
  }
  const load = () => bundle ||= import(url).catch(e => { bundle = null; throw e; });
  const status = (view, text, retry = false) => {
    let line = view.querySelector("[data-alloria-search-status]");
    if (!text) { line?.remove(); return; }
    if (!line) {
      line = document.createElement("div");
      line.dataset.alloriaSearchStatus = "";
      line.setAttribute("role", "status");
      line.style.cssText = "padding:.4rem .8rem;font-size:.9em";
      view.querySelector(".search-prompt").append(line);
    }
    line.textContent = text;
    if (retry) {
      const button = document.createElement("button");
      button.type = "button"; button.textContent = "Повторить";
      button.addEventListener("click", () => open(view));
      line.append(" ", button);
    }
  };
  // Start with exact public titles/aliases already available to navigation.
  // Never present these as complete body matches: native search takes over.
  let titles;
  const normalized = value => String(value).normalize("NFKC").toLocaleLowerCase("ru").replace(/ё/g,"е");
  async function quick(view) {
    try {
      titles ||= Promise.resolve(fetchData).then(prepareLabels).then(data => Object.entries(data).map(([slug, entry]) =>
        ({slug, title:entry.title || slug, match:normalized(entry.title || slug)})));
      const entries = await titles;
      if (active !== view || initialized) return;
      const line = view.querySelector("[data-alloria-search-status]");
      if (!line || line.querySelector("button")) return;
      line.querySelector("[data-alloria-quick]")?.remove();
      const query = view.querySelector(".search-bar").value.trim();
      const key = normalized(query);
      if (key.length < 2 || key.startsWith("#")) return;
      const matches = entries.filter(row => row.match.includes(key)).slice(0,6);
      if (!matches.length) return;
      const list = document.createElement("ul");
      list.dataset.alloriaQuick = ""; list.setAttribute("aria-label","Совпадения в заголовках");
      for (const match of matches) {
        const li = document.createElement("li"), link = document.createElement("a");
        link.href = new URL(match.slug.split("/").map(encodeURIComponent).join("/") + ".html", new URL("../",root)).href;
        link.textContent = match.title;
        link.addEventListener("click", () => {try {sessionStorage.setItem("search-term",query);} catch {}});
        li.append(link); window.alloriaLabelSearchResult(li, match.slug); list.append(li);
      }
      line.append(list);
    } catch { /* full native search does not depend on the navigation index */ }
  }
  document.addEventListener("input", e => {
    if (active && e.target.matches(".search-bar")) quick(active);
  });
  function close() {
    if (!active) return;
    const view = active; active = null;
    view.querySelector(".search-container").classList.remove("active");
    const sidebar = view.closest(".sidebar"); if (sidebar) sidebar.style.zIndex = "";
    const button = view.querySelector(".search-button");
    button.setAttribute("aria-expanded", "false");
    view.querySelector(".search-bar").value = "";
    status(view, ""); button.focus();
  }
  async function open(view, tags = false) {
    if (active && active !== view) close();
    active = view;
    const bar = view.querySelector(".search-bar");
    view.querySelector(".search-container").classList.add("active");
    const sidebar = view.closest(".sidebar"); if (sidebar) sidebar.style.zIndex = "9999";
    view.querySelector(".search-button").setAttribute("aria-expanded", "true");
    if (tags) bar.value = "#";
    bar.focus();
    status(view, "Готовим полнотекстовый поиск. Запрос уже можно вводить…");
    quick(view);
    if (preparing) return;
    try {
      // Network in parallel with loading the on-demand search engine.
      preparing = Promise.all([load(), window.alloriaFullSearchData()]).then(([engine]) => engine.start());
      await preparing;
      initialized = true;
      if (active) {
        const current = active, input = current.querySelector(".search-bar");
        active = null;
        status(current, "");
        current.querySelector(".search-button").click();
        if (input.value) input.dispatchEvent(new Event("input", {bubbles:true}));
      }
    } catch (error) {
      console.warn("[Alloria search]", error);
      if (active) status(active, "Не удалось загрузить поиск. Запрос сохранён.", true);
    } finally { preparing = null; }
  }
  document.addEventListener("click", event => {
    if (initialized) return;
    const button = event.target.closest?.(".search .search-button");
    if (button) { event.preventDefault(); event.stopImmediatePropagation(); open(button.closest(".search")); return; }
    if (active && event.target === active.querySelector(".search-container")) close();
  }, true);
  document.addEventListener("keydown", event => {
    if (initialized || event.isComposing) return;
    if (active && event.key === "Escape") {event.preventDefault(); close(); return;}
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== "k") return;
    const view = [...document.querySelectorAll(".search")].find(el => el.getClientRects().length);
    if (!view) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (active && !event.shiftKey) close(); else open(view, event.shiftKey);
  }, true);
  // Current site uses full-document navigation. A selected search result
  // should still highlight its passage without loading the complete index.
  document.addEventListener("DOMContentLoaded", () => {
    try { if (sessionStorage.getItem("search-term")) load().then(m => m.highlight()).catch(console.warn); } catch {}
  }, {once:true});
})();
