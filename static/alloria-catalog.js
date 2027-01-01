(() => {
  "use strict";
  const normalize = value => String(value || "").toLocaleLowerCase("ru").replace(/ё/g,"е");
  const collator = new Intl.Collator("ru", {numeric:true,sensitivity:"base"});
  function init() {
    const menu = document.querySelector(".alloria-menu");
    if (menu && !menu.dataset.ready) {
      menu.dataset.ready = "1";
      if (window.matchMedia("(max-width: 800px)").matches) menu.open = false;
    }
    const article = document.querySelector('body[data-alloria-page="catalog"] main article');
    if (!article || article.dataset.catalogReady || article.querySelector('[data-spell-catalog]')) return;
    const groups = Array.from(article.querySelectorAll(".markdown-preview-view > ul, .markdown-preview-view > .el-ul > ul"));
    const rows = groups.flatMap(group => [...group.children].filter(el=>el.tagName==="LI" && el.querySelector("a[href]")));
    if (rows.length < 6) return;
    article.dataset.catalogReady = "1";
    const toolbar = document.createElement("div"); toolbar.className = "alloria-toolbar";
    const label = document.createElement("label"); label.textContent = "Поиск в разделе";
    const input = document.createElement("input"); input.type = "search"; input.placeholder = "Название или описание";
    label.append(input);
    const sortLabel = document.createElement("label"); sortLabel.textContent = "Сортировка";
    const sort = document.createElement("select");
    sort.add(new Option("По названию", "asc")); sort.add(new Option("В обратном порядке","desc")); sortLabel.append(sort);
    const count = document.createElement("p"); count.className = "alloria-count"; count.setAttribute("role","status"); count.setAttribute("aria-live","polite");
    const onlyFull = article.dataset.secondaryCatalog === "backgrounds" ? article.querySelector('[data-secondary-full]') : null;
    const fullLabel = onlyFull?.closest('[data-secondary-control]');
    const legend = article.querySelector('[data-secondary-legend]');
    toolbar.append(label, sortLabel);
    if (fullLabel) { fullLabel.hidden = false; toolbar.append(fullLabel); if (legend) legend.hidden = false; }
    toolbar.append(count);
    const wrapper = groups[0].closest(".el-ul") || groups[0];
    if (onlyFull && legend) legend.before(toolbar); else wrapper.before(toolbar);
    function update() {
      const query = normalize(input.value.trim());
      let visible = 0;
      for (const row of rows) {
        row.hidden = (!!query && !normalize(row.textContent).includes(query)) || (!!onlyFull?.checked && row.dataset.secondaryStatus !== "full");
        if (!row.hidden) visible++;
      }
      // Only the background catalogue has edition/book groups and this new
      // status filter. Keep empty groups hidden without losing original order.
      if (onlyFull) {
        for (const group of groups) {
          const listed = [...group.children].filter(row => row.matches('[data-secondary-row]'));
          if (!listed.length) continue;
          const hidden = !listed.some(row => !row.hidden);
          const wrapper = group.closest('.el-ul') || group;
          wrapper.hidden = hidden;
          let prev = wrapper.previousElementSibling;
          while (prev && (prev.matches('.alloria-toolbar') || prev.hasAttribute('data-secondary-legend'))) prev = prev.previousElementSibling;
          if (prev?.matches('.el-h3,h3')) prev.hidden = hidden;
        }
        for (const heading of article.querySelectorAll('.markdown-preview-view > .el-h2, .markdown-preview-view > h2')) {
          let next=heading.nextElementSibling, seen=false, found=false;
          while(next && !next.matches('.el-h2,h2')) {
            if(next.matches('.el-ul,ul') && (next.matches('[data-secondary-list]') || next.querySelector('[data-secondary-list]'))) { seen=true; if(!next.hidden) found=true; }
            next=next.nextElementSibling;
          }
          heading.hidden=seen&&!found;
        }
      }
      count.textContent = visible ? "Показано: " + visible + " из " + rows.length : "Ничего не найдено";
    }
    function order() {
      for (const group of groups) {
        [...group.children].sort((a,b)=>collator.compare(a.querySelector("a")?.textContent || "", b.querySelector("a")?.textContent || "")*(sort.value==="desc"?-1:1)).forEach(row=>group.append(row));
      }
    }
    // The background page's native controls own their history entry. Do not
    // change the global layout setting, URLs, other catalogs or user storage.
    const pathname = window.location.pathname;
    const stateKey = "alloriaBackgroundFilters";
    function save() {
      if (!onlyFull || !article.isConnected || location.pathname !== pathname) return;
      try {
        const previous = history.state;
        history.replaceState({
          ...(previous && typeof previous === "object" ? previous : {}),
          [stateKey]: {pathname, search: input.value, sort: sort.value, full: onlyFull.checked}
        }, "");
      } catch {} // Filtering still works if browser history writes are disabled.
    }
    function restore() {
      const state = history.state?.[stateKey];
      if (!onlyFull || state?.pathname !== pathname) return false;
      input.value = typeof state.search === "string" ? state.search : "";
      sort.value = state.sort === "desc" ? "desc" : "asc";
      onlyFull.checked = state.full === true;
      order();
      return true;
    }
    input.addEventListener("input", () => { update(); save(); });
    onlyFull?.addEventListener("change", () => { update(); save(); });
    sort.addEventListener("change", () => { order(); save(); });
    restore();
    update();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once:true}); else init();
  document.addEventListener("nav", init);
})();
