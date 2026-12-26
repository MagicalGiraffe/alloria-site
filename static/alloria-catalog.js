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
    toolbar.append(label, sortLabel, count);
    const wrapper = groups[0].closest(".el-ul") || groups[0]; wrapper.before(toolbar);
    function update() {
      const query = normalize(input.value.trim());
      let visible = 0;
      for (const row of rows) {
        row.hidden = !!query && !normalize(row.textContent).includes(query);
        if (!row.hidden) visible++;
      }
      count.textContent = visible ? "Показано: " + visible + " из " + rows.length : "Ничего не найдено";
    }
    function order() {
      for (const group of groups) {
        [...group.children].sort((a,b)=>collator.compare(a.querySelector("a")?.textContent || "", b.querySelector("a")?.textContent || "")*(sort.value==="desc"?-1:1)).forEach(row=>group.append(row));
      }
    }
    input.addEventListener("input", update);
    sort.addEventListener("change", order);
    update();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once:true}); else init();
  document.addEventListener("nav", init);
})();
