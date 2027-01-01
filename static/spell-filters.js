(() => {
  "use strict";
  const normalize = value => String(value ?? "").trim().toLocaleLowerCase("ru").replace(/ё/g, "е");
  const collator = new Intl.Collator("ru", { numeric: true, sensitivity: "base" });
  const epicSystem = "Эпические заклинания";
  const epicClasses = ["Архонт","Изначальный","Архимаг","Повелитель","Восходящий"];
  const ordinaryLevels = [...Array.from({length: 10}, (_, i) => String(i)), "10-й уровень (особый)"];
  const epicLevels = ["1-й ранг","2-й ранг","3-й ранг","Эпический ритуал"];
  const levels = [...ordinaryLevels,...epicLevels];
  const fixed = {
    school: ["Воплощение","Вызов","Иллюзия","Некромантия","Ограждение","Очарование","Преобразование","Прорицание"],
    system: ["D&D 5e","D&D 2024"],
    "casting-time": ["Действие","Атака","При попадании","Бонусное действие","Реакция"],
    "saving-throw": ["Сила","Ловкость","Телосложение","Интеллект","Мудрость","Харизма"],
    "damage-type": ["Дробящий","Колющий","Рубящий","Кислота","Холод","Огонь","Силовое поле","Электричество","Некротическая энергия","Яд","Психическая энергия","Излучение","Звук"],
    ritual: ["true","false"], concentration: ["true","false"]
  };
  const has = (values, value) => (values || []).some(v => normalize(v) === normalize(value));
  const valuesFor = (profiles, field) => [...new Set(profiles.flatMap(p => p[field] || []))];
  const inMode = (profile, mode) => has(profile.system,epicSystem) === (mode === "epic");
  const SUB = "::";
  const listOf = value => (Array.isArray(value) ? value : [value]).filter(Boolean);
  // Values inside one filter are alternatives (OR); different filters and
  // the component checkboxes must all match (AND).
  function matchesProfile(profile, chosen, components, mode) {
    if (mode && !inMode(profile,mode)) return false;
    for (const [field, value] of Object.entries(chosen)) {
      if (field === "class" || field === "subclass" || (mode === "epic" && field === "system")) continue;
      const wanted = listOf(value);
      if (wanted.length && !wanted.some(v => has(profile[field], v))) return false;
    }
    const classes = listOf(chosen.class);
    // "Class::Subclass" narrows one class; a bare name narrows every chosen class.
    const subclasses = mode === "epic" ? [] : listOf(chosen.subclass).map(v => v.includes(SUB) ? v.split(SUB) : [null, v]);
    if (classes.length && !classes.some(parent => {
      if (!has(profile.class, parent)) return false;
      const mine = subclasses.filter(([c]) => c === null || c === parent).map(([, name]) => name);
      return !mine.length || has(profile.base_classes, parent) || mine.some(name => has(profile.subclasses?.[parent], name));
    })) return false;
    return components.every(component => has(profile.components, component));
  }
  function optionLabel(field, value) {
    if (field === "level") return value === "0" ? "Заговор" : /^\d+$/.test(value) ? value + "-й уровень" : value;
    if (field === "ritual" || field === "concentration") return value === "true" ? "Да" : "Нет";
    return value;
  }
  function parseJSON(raw, fallback) {
    try { return JSON.parse(raw); } catch { return fallback; }
  }
  function initCatalog(catalog) {
    if (catalog.dataset.spellReady === "true") return;
    const list = catalog.querySelector("[data-spell-list]");
    if (!list) return;
    catalog.dataset.spellReady = "true";
    // Build-time data dictionary; old pages and individual standalone fixtures
    // still provide full profiles in the original per-card attribute.
    const pool = parseJSON(catalog.ownerDocument?.getElementById?.("alloria-spell-profiles")?.textContent, null);
    function profilesFor(el) {
      if (!pool || el.dataset.spellProfileId == null) return parseJSON(el.dataset.spellProfiles, []);
      const [keys, values, rows] = pool;
      return rows[Number(el.dataset.spellProfileId)].map(pairs => {
        const profile = Object.create(null);
        for (let i=0; i<pairs.length; i+=2) profile[keys[pairs[i]]] = values[pairs[i+1]];
        return profile;
      });
    }
    const entries = Array.from(list.querySelectorAll("[data-spell-entry]")).map(el => ({
      el, profiles: profilesFor(el), name: el.dataset.spellName || el.textContent, searchText: normalize(el.textContent)
    }));
    const allProfiles = entries.flatMap(row => row.profiles);
    const registry = parseJSON(catalog.dataset.spellSubclasses, {});
    const selects = Array.from(catalog.querySelectorAll("[data-spell-filter]"));
    const checks = Array.from(catalog.querySelectorAll("[data-spell-component]"));
    const search = catalog.querySelector("[data-spell-search]");
    const sort = catalog.querySelector("[data-spell-sort]");
    const reset = catalog.querySelector("[data-spell-reset]");
    const count = catalog.querySelector("[data-spell-count]");
    const empty = catalog.querySelector("[data-spell-empty]");
    const switches = Array.from(catalog.querySelectorAll("[data-spell-mode]"));
    let mode = "ordinary";
    const pathname = window.location.pathname;
    const stateKey = "alloriaSpellFilters";
    const compact = window.AlloriaCompactCatalog?.mount(catalog,"spells",entries);
    // Each <select> from the page becomes a drop-down list of checkboxes.
    const groups = new Map();
    function buildGroup(select) {
      const field = select.dataset.spellFilter;
      const placeholder = select.options[0]?.textContent || "Любое значение";
      const wrapper = select.closest("[data-spell-field]") || select.closest("label");
      const title = (wrapper?.querySelector("[data-spell-field-label]") || wrapper?.firstChild)?.textContent.trim() || field;
      const box = document.createElement("div");
      box.className = "spell-multi";
      box.dataset.spellFilter = field;
      box.dataset.spellField = field;
      const caption = document.createElement("span");
      caption.className = "spell-multi-title";
      caption.textContent = title;
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.setAttribute("aria-label", title);
      const options = document.createElement("div");
      options.className = "spell-multi-options";
      options.setAttribute("role", "group");
      options.setAttribute("aria-label", title);
      details.append(summary, options);
      box.append(caption, details);
      (wrapper || select).replaceWith(box);
      const group = {
        box, details, summary, options, placeholder,
        setTitle(text) {
          caption.textContent = text;
          summary.setAttribute("aria-label", text);
          options.setAttribute("aria-label", text);
        },
        values: () => Array.from(options.querySelectorAll("input:checked"), i => i.value),
        refreshSummary() {
          const picked = Array.from(options.querySelectorAll("input:checked"), i => i.parentElement.textContent);
          summary.textContent = !picked.length ? group.placeholder : picked.length < 3 ? picked.join(", ") : "Выбрано: " + picked.length;
          box.classList.toggle("is-active", picked.length > 0);
        },
        fill(entries, emptyText, anyText) {
          const previous = new Set(group.values());
          options.replaceChildren(...entries.map(([value, text]) => {
            const label = document.createElement("label");
            const input = document.createElement("input");
            input.type = "checkbox";
            input.value = value;
            input.checked = previous.has(value);
            label.append(input, document.createTextNode(text));
            return label;
          }));
          group.placeholder = emptyText || anyText || placeholder;
          box.classList.toggle("is-disabled", !entries.length);
          if (!entries.length) details.open = false;
          group.refreshSummary();
        }
      };
      summary.addEventListener("click", event => { if (!options.children.length) event.preventDefault(); });
      details.addEventListener("toggle", () => {
        if (details.open) groups.forEach(other => { if (other !== group) other.details.open = false; });
      });
      groups.set(field, group);
      return group;
    }
    selects.forEach(buildGroup);
    const toEntries = (field, values) => values.map(v => [v, optionLabel(field, v)]);
    function refreshSubclasses() {
      const group = groups.get("subclass");
      if (!group) return;
      const parents = mode === "epic" ? [] : groups.get("class")?.values() || [];
      const entries = parents.flatMap(parent => [...(registry[parent] || [])].sort(collator.compare)
        .map(name => [parent + SUB + name, parents.length > 1 ? name + " (" + parent + ")" : name]));
      group.fill(entries, !parents.length ? "Сначала выберите класс" : entries.length ? "" : "Нет известных подклассов", "Любой подкласс");
    }
    function populate() {
      const epic = mode === "epic";
      const profiles = allProfiles.filter(p => inMode(p,mode));
      for (const [field, group] of groups) {
        const hide = epic && ["subclass","system"].includes(field);
        group.box.hidden=hide;
        if(hide) group.details.open=false;
        if(field === "subclass") continue;
        if(field === "class"){
          const values = epic ? epicClasses : [...new Set([...valuesFor(profiles,field),...Object.keys(registry)])].filter(v=>!epicClasses.includes(v)).sort(collator.compare);
          group.fill(toEntries(field,values));continue;
        }
        if(field === "level"){
          group.fill(toEntries(field,epic?epicLevels:ordinaryLevels),"",epic?"Любой ранг":"Любой уровень");
          group.setTitle(epic?"Ранг":"Уровень");
          continue;
        }
        let values = valuesFor(profiles, field);
        const preferred = fixed[field] || [];
        let rest = values.filter(v => !preferred.includes(v)).sort(collator.compare);
        if (field === "casting-time" || field === "duration") {
          const unit = v => {const m=v.match(/^(\d+)\s+(\S+)/); if (!m) return Infinity; return Number(m[1])*(m[2].startsWith("год")||m[2]==="лет"?31536000:m[2].startsWith("месяц")?2592000:m[2].startsWith("недел")?604800:m[2].startsWith("час")?3600:m[2].startsWith("минут")?60:m[2].startsWith("д")?86400:m[2].startsWith("раунд")?6:1);};
          rest.sort((a,b)=>unit(a)-unit(b)||collator.compare(a,b));
        }
        group.fill(toEntries(field,[...preferred,...rest]));
      }
      checks.forEach(c => {
        if(c.dataset.spellComponent==="L"){
          c.disabled=!epic;c.checked=false;
          const wrapper=c.closest("[data-spell-epic-component]");if(wrapper)wrapper.hidden=!epic;
        }
      });
      refreshSubclasses();
    }
    function update() {
      const chosen = Object.fromEntries(Array.from(groups).filter(([,g]) => !g.box.hidden).map(([field,g]) => [field, g.values()]));
      const components = checks.filter(c => c.checked && !c.disabled).map(c => c.dataset.spellComponent);
      const query = normalize(search?.value);
      let visible = 0, total = 0;
      for (const row of entries) {
        if (row.profiles.some(p=>inMode(p,mode))) total++;
        row.matched = row.profiles.filter(p => matchesProfile(p,chosen,components,mode));
        const matched = (!query || normalize(row.name).includes(query) || row.searchText.includes(query)) && row.matched.length > 0;
        row.el.hidden = !matched;
        if (matched) { visible++; compact?.renderSpell(row.el,row.matched); }
      }
      compact?.finish();
      if (count) count.textContent = "Показано " + visible + " из " + total;
      if (empty) empty.hidden = visible > 0;
      const field = sort?.value || "name";
      const chosenDamage = chosen["damage-type"] || [];
      function key(row) {
        const values = valuesFor(row.matched?.length ? row.matched : row.profiles.filter(p=>inMode(p,mode)), field);
        if (field === "level") return Math.min(...values.map(v => levels.indexOf(v) < 0 ? 99 : levels.indexOf(v)),99);
        if (field === "damage-type") {
          const picked = values.filter(v => chosenDamage.includes(v));
          return (picked.length ? picked : [...values]).sort(collator.compare)[0] || "\uffff";
        }
        return field === "school" ? [...values].sort(collator.compare)[0] || "\uffff" : row.name;
      }
      [...entries].sort((a,b)=>(field === "level" ? key(a)-key(b) : collator.compare(key(a),key(b))) || collator.compare(a.name,b.name)).forEach(row => list.append(row.el));
    }
    function resetControls() {
      if (search) search.value="";
      groups.forEach(group => {
        group.options.querySelectorAll("input").forEach(i => i.checked=false);
        group.details.open=false;
        group.refreshSummary();
      });
      checks.forEach(c => c.checked=false);
      if (sort) sort.value="name";
    }
    function changeMode(next) {
      if(next!=="ordinary" && next!=="epic")return;
      mode=next;
      catalog.dataset.spellModeCurrent=mode;
      switches.forEach(btn=>btn.setAttribute("aria-pressed",String(btn.dataset.spellMode===mode)));
      resetControls();populate();update();
    }
    function save() {
      if (!catalog.isConnected || window.location.pathname !== pathname) return;
      try {
        const state = history.state;
        history.replaceState({
          ...(state && typeof state === "object" ? state : {}),
          [stateKey]: {
            pathname, mode, search: search?.value || "", sort: sort?.value || "name",
            chosen: Object.fromEntries(Array.from(groups).map(([field, group]) => [field, group.values()])),
            components: checks.filter(c => c.checked && !c.disabled).map(c => c.dataset.spellComponent)
          }
        }, "");
      } catch { /* filtering remains usable without the browser history API */ }
    }
    function restore() {
      if (!catalog.isConnected || window.location.pathname !== pathname) return;
      const state = history.state?.[stateKey];
      if (state?.pathname !== pathname) { update(); return; }
      // Mode and class choices determine which subclass options can exist.
      changeMode(state.mode === "epic" ? "epic" : "ordinary");
      function restoreGroup(field, group) {
        const chosen = Array.isArray(state.chosen?.[field]) ? state.chosen[field] : [];
        group.options.querySelectorAll("input").forEach(i => { i.checked = chosen.includes(i.value); });
        group.refreshSummary();
      }
      for (const [field, group] of groups) if (field !== "subclass") restoreGroup(field, group);
      refreshSubclasses();
      const subclass = groups.get("subclass");
      if (subclass) restoreGroup("subclass", subclass);
      checks.forEach(c => { c.checked = !c.disabled && Array.isArray(state.components) && state.components.includes(c.dataset.spellComponent); });
      if (search) search.value = typeof state.search === "string" ? state.search : "";
      if (sort) sort.value = Array.from(sort.options).some(option => option.value === state.sort) ? state.sort : "name";
      update();
    }
    const changed = () => { update(); save(); };
    function onReturn() {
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
        document.removeEventListener("click", closeOutside);
      }
    }
    document.addEventListener("nav", navigation);
    switches.forEach(btn=>btn.addEventListener("click",()=>{
      if (btn.dataset.spellMode === mode) return;
      changeMode(btn.dataset.spellMode);
      save();
    }));
    groups.forEach((group, field) => group.options.addEventListener("change", () => {
      group.refreshSummary();
      if (field === "class") refreshSubclasses();
      changed();
    }));
    catalog.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      groups.forEach(group => {
        if (!group.details.open) return;
        group.details.open = false;
        group.summary.focus();
      });
    });
    function closeOutside(event) {
      groups.forEach(group => { if (!group.box.contains(event.target)) group.details.open = false; });
    }
    document.addEventListener("click", closeOutside);
    checks.forEach(c => c.addEventListener("change", changed));
    search?.addEventListener("input", changed);
    sort?.addEventListener("change", changed);
    reset?.addEventListener("click", () => {resetControls();refreshSubclasses();changed();});
    changeMode("ordinary");
    restore();
    onReturn();
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { matchesProfile, normalize, optionLabel, inMode, epicClasses, epicLevels, ordinaryLevels };
  if (typeof document === "undefined") return;
  if (window.__alloriaSpellFiltersInstalled) return;
  window.__alloriaSpellFiltersInstalled = true;
  const init = () => document.querySelectorAll("[data-spell-catalog]").forEach(initCatalog);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once:true});
  else init();
  document.addEventListener("nav", init);
})();
