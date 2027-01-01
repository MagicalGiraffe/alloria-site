(() => {
  "use strict";
  const normalize = value => String(value ?? "").trim().toLocaleLowerCase("ru").replace(/ё/g, "е");
  const stateKey = "alloriaFeatFilters";
  const initialized = new WeakMap();

  function matchesFeat(text, edition, query, selectedEdition, mode) {
    return (!query || normalize(text).includes(normalize(query))) &&
      (mode === "epic" || !selectedEdition || edition === selectedEdition);
  }

  function activate(root, mode) {
    if (mode === "epic" && !root.querySelector('[data-epic-panel="epic"]')) mode = "ordinary";
    for (const button of root.querySelectorAll('[data-epic-mode]')) {
      button.setAttribute('aria-pressed', String(button.dataset.epicMode === mode));
    }
    for (const panel of root.querySelectorAll('[data-epic-panel]')) {
      panel.hidden = panel.dataset.epicPanel !== mode;
    }
  }

  function init(root) {
    if (initialized.has(root)) return;
    if (!root.matches("[data-feat-catalog]")) { initialized.set(root, { activate: mode => activate(root, mode) }); return; }
    const pathname = window.location.pathname;
    const search = root.querySelector("[data-feat-search]");
    const edition = root.querySelector("[data-feat-edition-filter]");
    const count = root.querySelector("[data-feat-count]");
    const onlyFull = root.closest('article[data-secondary-catalog="feats"]') ? root.querySelector('[data-secondary-full]') : null;
    if (onlyFull) {
      const label=onlyFull.closest('[data-secondary-control]'); if(label) label.hidden=false;
      const legend=root.querySelector('[data-secondary-legend]'); if(legend) legend.hidden=false;
    }
    const panels = Array.from(root.querySelectorAll("[data-epic-panel]"));
    let mode = "ordinary";

    function update() {
      const current = panels.find(p => p.dataset.epicPanel === mode);
      const rows = Array.from(current?.querySelectorAll("[data-feat-entry]") || []);
      if (edition) {
        edition.disabled = mode === "epic";
        const label = edition.closest("label");
        if (label) label.hidden = mode === "epic";
      }
      let visible = 0;
      for (const row of rows) {
        row.hidden = !matchesFeat(row.textContent, row.dataset.featEdition, search?.value, edition?.value, mode) || (!!onlyFull?.checked && row.dataset.secondaryStatus !== "full");
        if (!row.hidden) visible++;
      }
      // Hide empty book headings and edition sections, while preserving the original grouping.
      for (const list of current?.querySelectorAll("ul") || []) {
        const listed = Array.from(list.querySelectorAll("[data-feat-entry]"));
        list.hidden = listed.length > 0 && !listed.some(row => !row.hidden);
        const heading = list.previousElementSibling;
        if (heading?.tagName === "H3") heading.hidden = list.hidden;
      }
      for (const heading of current?.querySelectorAll("h2") || []) {
        let next = heading.nextElementSibling;
        let hasGroup = false, found = false;
        while (next && next.tagName !== "H2") {
          if (next.tagName === "UL") { hasGroup = true; if (!next.hidden) found = true; }
          next = next.nextElementSibling;
        }
        heading.hidden = hasGroup && !found;
      }
      if (count) count.textContent = "Показано " + visible + " из " + rows.length;
    }

    function save() {
      if (!root.isConnected || window.location.pathname !== pathname) return;
      try {
        const state = history.state;
        history.replaceState({
          ...(state && typeof state === "object" ? state : {}),
          [stateKey]: { pathname, mode, search: search?.value || "", edition: edition?.value || "", full: !!onlyFull?.checked }
        }, "");
      } catch {}
    }

    function restore() {
      if (!root.isConnected || window.location.pathname !== pathname) return;
      const state = history.state?.[stateKey];
      if (state?.pathname === pathname) {
        mode = state.mode === "epic" && panels.some(p => p.dataset.epicPanel === "epic") ? "epic" : "ordinary";
        if (search) search.value = typeof state.search === "string" ? state.search : "";
        if (edition) edition.value = ["2014", "2024", "unknown"].includes(state.edition) ? state.edition : "";
        if (onlyFull) onlyFull.checked = state.full === true;
      }
      activate(root, mode);
      update();
    }
    function changed() { update(); save(); }
    search?.addEventListener("input", changed);
    edition?.addEventListener("change", changed);
    onlyFull?.addEventListener("change", changed);
    root.querySelector("[data-feat-reset]")?.addEventListener("click", () => {
      if (search) search.value = "";
      if (edition) edition.value = "";
      if (onlyFull) onlyFull.checked = false;
      changed();
    });
    initialized.set(root, {
      activate(next) {
        mode = next === "epic" && panels.some(p => p.dataset.epicPanel === "epic") ? "epic" : "ordinary";
        activate(root, mode); changed();
      },
      restore
    });
    restore();
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { matchesFeat };
  if (typeof document === "undefined") return;
  if (window.__alloriaEpicCatalogInstalled) return;
  window.__alloriaEpicCatalogInstalled = true;
  function refresh() {
    document.querySelectorAll("[data-epic-catalog]").forEach(root => {
      init(root);
      initialized.get(root)?.restore?.();
    });
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-epic-mode]');
    if (!button) return;
    const root = button.closest('[data-epic-catalog]');
    if (root) { init(root); initialized.get(root).activate(button.dataset.epicMode); }
  });
  const onReturn = () => setTimeout(refresh, 0);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", refresh, {once:true});
  else refresh();
  window.addEventListener("pageshow", onReturn);
  window.addEventListener("popstate", onReturn);
  document.addEventListener("nav", onReturn);
})();
