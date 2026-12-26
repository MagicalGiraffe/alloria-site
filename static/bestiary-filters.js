(() => {
  "use strict";

  const normalize = (value) => String(value || "").trim().toLocaleLowerCase("ru");
  const valuesFor = (entry, field) => (entry.getAttribute("data-creature-" + field) || "")
    .split("|").map((value) => value.trim()).filter(Boolean);
  const collator = new Intl.Collator("ru", { numeric: true, sensitivity: "base" });

  function challengeValue(value) {
    const raw = String(value || "").trim().replace(",", ".");
    if (/^\d+\s*\/\s*\d+$/.test(raw)) {
      const [numerator, denominator] = raw.split("/").map(Number);
      return denominator ? numerator / denominator : Number.POSITIVE_INFINITY;
    }
    const number = Number.parseFloat(raw);
    return Number.isFinite(number) ? number : Number.POSITIVE_INFINITY;
  }

  function initCatalog(catalog) {
    if (catalog.dataset.creatureReady === "true") return;
    catalog.dataset.creatureReady = "true";

    const list = catalog.querySelector("[data-creature-list]");
    const entries = Array.from(catalog.querySelectorAll("[data-creature-entry]"));
    const selects = Array.from(catalog.querySelectorAll("[data-creature-filter]"));
    const search = catalog.querySelector("[data-creature-search]");
    const reset = catalog.querySelector("[data-creature-reset]");
    const count = catalog.querySelector("[data-creature-count]");
    const empty = catalog.querySelector("[data-creature-empty]");
    if (!list) return;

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

    for (const select of selects) {
      const field = select.dataset.creatureFilter;
      const values = new Set(entries.flatMap((entry) => valuesFor(entry, field)));
      const firstOption = select.querySelector("option");
      const placeholder = firstOption ? firstOption.textContent : "Любое значение";
      select.replaceChildren(new Option(placeholder, ""));
      Array.from(values).sort(collator.compare)
        .forEach((value) => select.add(new Option(value, value)));
      const label = select.closest("label");
      if (label) label.hidden = values.size === 0;
      select.addEventListener("change", update);
    }

    function sortEntries() {
      const field = sort.value;
      const sorted = [...entries].sort((a, b) => {
        if (field === "challenge") {
          return challengeValue(valuesFor(a, "challenge")[0]) - challengeValue(valuesFor(b, "challenge")[0])
            || collator.compare(a.dataset.creatureName, b.dataset.creatureName);
        }
        const av = field === "type" ? valuesFor(a, "type")[0] || "" : a.dataset.creatureName || "";
        const bv = field === "type" ? valuesFor(b, "type")[0] || "" : b.dataset.creatureName || "";
        return collator.compare(av, bv) || collator.compare(a.dataset.creatureName, b.dataset.creatureName);
      });
      sorted.forEach((entry) => list.append(entry));
    }

    function update() {
      const query = normalize(search ? search.value : "");
      const chosen = Object.fromEntries(selects.map((select) => [select.dataset.creatureFilter, select.value]));
      let visible = 0;
      for (const entry of entries) {
        let matches = !query || normalize(entry.textContent).includes(query)
          || normalize(entry.dataset.creatureName).includes(query);
        for (const [field, selected] of Object.entries(chosen)) {
          if (!matches || !selected) continue;
          if (!valuesFor(entry, field).some((value) => normalize(value) === normalize(selected))) matches = false;
        }
        entry.hidden = !matches;
        if (matches) visible += 1;
      }
      if (count) count.textContent = "Показано " + visible + " из " + entries.length;
      if (empty) empty.hidden = visible > 0;
    }

    if (search) search.addEventListener("input", update);
    sort.addEventListener("change", sortEntries);
    if (reset) reset.addEventListener("click", () => {
      if (search) search.value = "";
      selects.forEach((select) => { select.value = ""; });
      sort.value = "name";
      sortEntries();
      update();
    });
    sortEntries();
    update();
  }

  function init() {
    document.querySelectorAll("[data-creature-catalog]").forEach(initCatalog);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
  document.addEventListener("nav", init);
})();
