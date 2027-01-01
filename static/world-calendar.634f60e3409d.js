/* The game calendar is independent of Earth dates, DST, locale and a device clock. */
(() => {
  "use strict";
  const storageKey = "did-party.world-calendar.v1";
  const validYear = value => Number.isInteger(value) && value >= 1 && value <= 9999;
  const inRange = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  const cleanState = (rules, value) => {
    const s = value && typeof value === "object" ? value : {};
    return {
      era: rules.eras.includes(s.era) ? s.era : rules.example.era,
      year: validYear(s.year) ? s.year : rules.example.year,
      month: inRange(s.month, 0, 11) ? s.month : rules.yearStart,
      mode: s.mode === "year" ? "year" : "month"
    };
  };
  function stepMonth(state, delta) {
    const ordinal = (state.year - 1) * 12 + state.month + delta;
    const year = Math.floor(ordinal / 12) + 1;
    return validYear(year) ? {...state, year, month: ordinal % 12} : state;
  }
  function hasGodsDay(rules, year) {
    return Boolean(rules.gods && year % 2 === rules.gods.remainder && year % rules.gods.exceptEvery !== 0);
  }
  // 1 Гваерона is ordinal 0; spring's day is the closing boundary immediately before the next spring.
  function daysBeforeYear(rules, year) {
    const n=year-1;
    return n*340 + (rules.gods ? Math.floor(n/2)-Math.floor(n/rules.gods.exceptEvery) : 0);
  }
  function buildYear(rules, year) {
    if (!validYear(year)) throw new RangeError("Недопустимый год");
    const slots = [];
    function insert(key, month, day, title = "") {
      slots.push({key, month, day, title, events: []});
    }
    for (let month = 0; month < 12; month += 1) {
      if (month && month % 3 === 0) insert("s" + month, month, null, rules.seasons[month / 3].festival);
      for (let day = 1; day <= 28; day += 1) insert(month + ":" + day, month, day);
    }
    if (hasGodsDay(rules,year) && rules.gods.afterMonth===11) insert("gods",11,null,"Праздник богов");
    insert("s0",11,null,rules.seasons[0].festival);
    // An unplaced extra day counts in the total, but its storage position is not a date.
    if (hasGodsDay(rules,year) && rules.gods.afterMonth===null) insert("unplaced",null,null,"Праздник богов");
    const byKey = new Map(slots.map((slot, i) => [slot.key, i]));
    rules.events.forEach((event, id) => {
      const start = byKey.get(event.month + ":" + event.day);
      if (start === undefined) throw new RangeError("Событие за пределами месяца");
      const duration = event.duration || 1;
      let occurrence = 0;
      for (let i = start; i < slots.length && occurrence < duration; i += 1) {
        // Until the counting policy is known, mark only the documented start.
        if (i !== start && rules.festivalInFair == null) break;
        if (!slots[i].day && rules.festivalInFair === false) continue;
        slots[i].events.push({...event, id, occurrence: ++occurrence});
      }
    });
    return slots;
  }
  // This is a relative ephemeris for the sequence following the 377 observations;
  // it never assigns their unknown era to an era selected in the calendar.
  function forecast(rules, cycles) {
    if (!inRange(cycles,1,24)) throw new RangeError("От 1 до 24 циклов");
    const a=rules.astronomy, anchor=a.observations, [m,d]=anchor.fullMoons.at(-1);
    const t0 = daysBeforeYear(rules,anchor.year) + buildYear(rules,anchor.year).findIndex(s=>s.key===m+":"+d);
    const offset=cycles*a.lunarPeriod, findings=[], unresolved=new Set();
    // Source gives an observing day, not the instant within it. Bracket both possible civil dates.
    for(const n of new Set([Math.floor(t0+offset),Math.ceil(t0+offset)])) {
      let y=anchor.year;
      while(n>=daysBeforeYear(rules,y+1)) y++;
      const index=n-daysBeforeYear(rules,y), grid=buildYear(rules,y);
      if (hasGodsDay(rules,y) && rules.gods.afterMonth==null) {
        // An unplaced day may precede, coincide with or follow this instant.
        unresolved.add(y);
        for (const i of [index-1,index]) {
          const s=grid[i]; if(s && s.key!=="unplaced") findings.push({year:y, day:s.day, month:s.month,title:s.title});
        }
        continue;
      }
      const s=grid[index];
      if (!s) throw new RangeError("Невозможный календарный день");
      // Both days fall between Нинуй and the new year. Their internal order is not attested.
      if(hasGodsDay(rules,y) && (s.key==="gods" || s.key==="s0")) {
        for(const extra of grid.filter(v=>v.key==="gods" || v.key==="s0"))
          findings.push({year:y,day:null,month:extra.month,title:extra.title});
      } else findings.push({year:y, day:s.day, month:s.month,title:s.title});
    }
    return {offset,dates:Array.from(new Map(findings.map(s=>[JSON.stringify(s),s])).values()),unplacedYears:[...unresolved]};
  }
  if (typeof module !== "undefined" && module.exports)
    module.exports = {cleanState, stepMonth, validYear, buildYear, hasGodsDay, daysBeforeYear, forecast};
  if (typeof document === "undefined") return;
  const element = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  function button(label, action, selector, value) {
    const el = element("button", label); el.type = "button";
    if (action) el.dataset.action = action;
    if (selector) el.dataset[selector] = String(value);
    return el;
  }
  function labeled(label, control) {
    const wrap = element("label", undefined, "wc-field");
    wrap.append(element("span", label), control); return wrap;
  }
  function select(items, label) {
    const el = element("select");
    items.forEach(([value, name]) => el.add(new Option(name, String(value))));
    el.setAttribute("aria-label", label);
    return el;
  }
  function initialize(root) {
    if (root.dataset.wcReady) return;
    let rules;
    try { rules = JSON.parse(root.dataset.worldCalendar); } catch { return; }
    const app = root.querySelector(".wc-app");
    if (!app) return;
    let restored;
    try { restored = JSON.parse(localStorage.getItem(storageKey)); } catch {}
    let state = cleanState(rules, restored);
    let selected = null, slots = [], last = null;
    const view = element("div", undefined, "wc-view");
    const bar = element("div", undefined, "wc-controls");
    const date = element("div", undefined, "wc-fields");
    const year = element("input"); year.type = "number"; year.min = "1"; year.max = "9999"; year.inputMode = "numeric"; year.required = true;
    const era = select(rules.eras.map(x => [x, x]), "Эпоха");
    const month = select(rules.months.map((m,i) => [i,m.name]), "Месяц");
    const monthField = labeled("Месяц", month);
    date.append(labeled("Эпоха", era), labeled("Год", year), monthField);
    const switcher = element("div", undefined, "wc-switch");
    switcher.setAttribute("role","group"); switcher.setAttribute("aria-label","Вид календаря");
    const monthly = button("Месяц","month"), annual = button("Год","year");
    switcher.append(monthly, annual); bar.append(date, switcher);
    const nav = element("div", undefined, "wc-nav");
    const prev = button("‹","prev"), next = button("›","next");
    const heading = element("h2"); heading.tabIndex = -1; heading.setAttribute("aria-live","polite"); heading.setAttribute("aria-atomic","true");
    nav.append(prev, heading, next);
    const content = element("div", undefined, "wc-content");
    const details = element("div", undefined, "wc-details");
    const note = element("p", undefined, "wc-note");
    note.textContent = "378 год III эпохи приведён как пример, а не как текущая дата мира.";
    view.append(nav,content,details);
    const moon=element("details",undefined,"wc-reference wc-forecast");
    moon.append(element("summary","Прогноз от последнего полнолуния 377 года"));
    const cycles=select(Array.from({length:24},(_,i)=>[i+1,String(i+1)]),"Число лунных циклов");
    const result=element("p"); result.setAttribute("aria-live","polite");
    function refreshMoon(){
      const f=forecast(rules,Number(cycles.value)), fmt=v=>String(v.toFixed(4)).replace(".",",");
      const date=s=>(s.day?s.day+" "+rules.months[s.month].gen:s.title)+" ("+s.year+" г.)";
      result.textContent="Примерно через "+fmt(f.offset)+" суток после 10 Нинуя 377 года. "+
        "Возможные даты: "+f.dates.map(date).join(", ")+". Время наблюдения неизвестно."+
        (f.unplacedYears.length?" Пока не уточнено место Праздника богов в "+f.unplacedYears.join(", ")+" году; возможно также совпадение с этим днём.":"")+
        " Это расчёт, а не наблюдение; эпоха исходной записи не указана.";
    }
    cycles.value="1"; refreshMoon(); cycles.addEventListener("change",refreshMoon);
    moon.append(labeled("Через сколько лунных циклов",cycles),result);
    app.append(bar,view,note,moon); root.dataset.wcReady = "1";
    function save() { try { localStorage.setItem(storageKey,JSON.stringify(state)); } catch {} }
    function describe(slot) {
      return slot.day ? slot.day+" "+rules.months[slot.month].gen : slot.title;
    }
    function showDetails() {
      const list = slots.filter(s => s.month === state.month);
      details.replaceChildren();
      if (state.mode !== "month") return;
      if (selected !== null) {
        const s = list.find(x => x.key === selected);
        if (!s) return;
        const title = element("h3",describe(s)); title.tabIndex = -1;
        const hide = button("Все события месяца","clear");
        details.append(title);
        if (!s.day) details.append(element("p","Дополнительный день между месяцами."));
        if (!s.events.length && s.day) details.append(element("p","Нет отмеченных событий."));
        s.events.forEach(e=>details.append(eventCard(e,s,true)));
        details.append(hide);
        return;
      }
      const picks = [], seen = new Set();
      for (const s of list) {
        if (!s.day) {
          const card = element("details",undefined,"wc-event");
          card.append(element("summary",s.title),element("p","Дополнительный день между месяцами."));
          picks.push(card);
        }
        for (const e of s.events) {
          if (seen.has(e.id)) continue;
          seen.add(e.id); picks.push(eventCard(e,s,false));
        }
      }
      details.append(element("h3","В этом месяце"));
      if (!picks.length) details.append(element("p","Нет отмеченных событий."));
      else details.append(...picks);
    }
    function eventCard(e,s,open) {
      const card = element("details",undefined,"wc-event");
      const summary = element("summary");
      const prefix = open ? "" : describe(s)+" · ";
      summary.append(element("strong",prefix+e.title));
      card.append(summary); card.open=open;
      const kind = e.kind === "birthday" ? "День рождения персонажа" : "Праздник";
      const originalDate = e.day+" "+rules.months[e.month].gen;
      const parts = [kind+" · "+originalDate];
      if (e.info) parts.push(e.info);
      if (e.duration && rules.festivalInFair != null) {
        const end = slots.find(slot=>slot.events.some(v=>v.id===e.id && v.occurrence===e.duration));
        if (end && !(e.info||"").includes("по "+describe(end)+" включительно")) parts.push("До "+describe(end)+" включительно.");
        if (open) parts.push("День "+e.occurrence+" из "+e.duration+".");
      }
      if(e.kind==="birthday") parts.push("Отмечается дата рождения, не присутствие персонажа в выбранном году.");
      const body=element("p",parts.join(" "));
      if(e.article){const a=element("a","О персонаже");a.href="./"+e.article;body.append(" ",a);}
      card.append(body);
      return card;
    }
    function renderMonth() {
      const grid = element("div",undefined,"wc-grid");
      grid.setAttribute("role","group"); grid.setAttribute("aria-label","Дни месяца");
      if (rules.weekdayMode === "outside") rules.week.forEach(d => {
        const cell = element("abbr",d.short,"wc-weekday"); cell.title = d.accent; cell.setAttribute("aria-label",d.name); grid.append(cell);
      });
      else content.append(element("p","Даты приведены по порядку, без привязки к дням недели.","wc-note"));
      const list=slots.filter(s=>s.month===state.month);
      const extras=slot => {
        const b=button(slot.title,"slot","slot",slot.key);
        b.className="wc-extra"; b.setAttribute("aria-pressed",String(selected===slot.key));
        // A seasonal day remains its own festival even when a fair spans it.
        for(const e of slot.events) b.append(element("small"," · "+e.title+(e.duration?" ("+e.occurrence+"/"+e.duration+")":"")));
        return b;
      };
      list.filter(s=>s.key.startsWith("s") && s.key!=="s0").forEach(s=>content.append(extras(s)));
      for(const s of list.filter(s=>s.day)) {
        const b=button(String(s.day),"slot","slot",s.key);
        b.className="wc-day"+(s.events.length?" wc-marked":"")+(s.events.some(e=>e.kind==="birthday")?" wc-birthday":"");
        b.setAttribute("aria-pressed",String(selected===s.key));
        const weekday = rules.weekdayMode==="outside" ? ", "+rules.week[(s.day-1)%7].name : "";
        b.setAttribute("aria-label",describe(s)+weekday+(s.events.length?" · "+s.events.map(e=>e.title).join(", "):""));
        grid.append(b);
      }
      content.append(grid);
      const kinds = new Set(list.flatMap(s=>s.events.map(e=>e.kind)));
      if (kinds.size) {
        const legend = [];
        if (kinds.has("festival")) legend.push("● Праздник");
        if (kinds.has("birthday")) legend.push("◆ День рождения");
        content.append(element("p",legend.join("　")+" · Выберите дату, чтобы открыть подробности.","wc-note"));
      }
      if(state.month===11) content.append(element("p","После Нинуя, до следующего Нового года:","wc-note"));
      list.filter(s=>s.key==="gods" || s.key==="s0").forEach(s=>content.append(extras(s)));
    }
    function renderYear() {
      const seasons = element("div",undefined,"wc-seasons");
      rules.seasons.forEach((season, index)=>{
        const section=element("section",undefined,"wc-season");
        section.append(element("h3",season.name),element("p",season.festival,"wc-small"));
        for(let i=index*3;i<index*3+3;++i) {
          const dates=slots.filter(s=>s.month===i);
          const count = new Set(dates.flatMap(s=>s.events.map(e=>e.id))).size;
          const b=button("","jump","month",i);
          const monthName=element("span",rules.months[i].name), countText=element("small",count?"Событий: "+count:"Без событий");
          b.append(monthName,countText); section.append(b);
        }
        seasons.append(section);
      });
      content.append(seasons);
      content.append(element("p","Дней в году: "+(daysBeforeYear(rules,state.year+1)-daysBeforeYear(rules,state.year))+".","wc-note"));
      if(hasGodsDay(rules,state.year) && rules.gods.afterMonth==null) content.append(element("p","В этом году есть дополнительный день, Праздник богов. Его точное место пока не указано.","wc-note"));
      if (slots.some(s=>s.key==="gods")) content.append(element("p","После Нинуя: Праздник богов.","wc-note"));
      if (rules.gods===null) content.append(element("p","Праздник богов отмечают раз в два года. В сетке он пока не привязан к конкретному году.","wc-note"));
    }
    function render() {
      const byYear=state.mode==="year";
      if (state.year!==last) { slots=buildYear(rules,state.year); last=state.year; }
      heading.textContent=(byYear?"":rules.months[state.month].name+" · ")+state.year+" год "+state.era+" эпохи";
      year.value=String(state.year); era.value=state.era; month.value=String(state.month); monthField.hidden=byYear;
      monthly.setAttribute("aria-pressed",String(!byYear)); annual.setAttribute("aria-pressed",String(byYear));
      prev.setAttribute("aria-label",byYear?"Предыдущий год":"Предыдущий месяц");
      next.setAttribute("aria-label",byYear?"Следующий год":"Следующий месяц");
      prev.disabled=state.year===1 && (byYear||state.month===0);
      next.disabled=state.year===9999 && (byYear||state.month===11);
      content.replaceChildren(); if(byYear) renderYear(); else renderMonth();
      showDetails();
    }
    function change(nextState) { state=cleanState(rules,nextState); selected=null; save(); render(); }
    era.addEventListener("change",()=>change({...state,era:era.value}));
    month.addEventListener("change",()=>change({...state,month:Number(month.value)}));
    year.addEventListener("change",()=>{
      const n=year.valueAsNumber;
      if(!validYear(n)) { year.reportValidity(); year.value=String(state.year); return; }
      change({...state,year:n});
    });
    app.addEventListener("click",ev=>{
      const b=ev.target.closest("button[data-action]"); if(!b||!app.contains(b)||b.disabled) return;
      const a=b.dataset.action;
      if (a==="slot"||a==="clear") {
        selected=a==="slot"&&selected!==b.dataset.slot?b.dataset.slot:null;
        content.querySelectorAll("button[data-slot]").forEach(n=>n.setAttribute("aria-pressed",String(n.dataset.slot===selected)));
        showDetails();
        if (selected) details.querySelector("h3").focus({preventScroll:false});
        else if(a==="clear") heading.focus();
      } else if(a==="prev"||a==="next") {
        const delta=a==="prev"?-1:1;
        change(state.mode==="year"?{...state,year:state.year+delta}:stepMonth(state,delta));
      } else if (a==="month"||a==="year") change({...state,mode:a});
      else if(a==="jump") { change({...state,month:Number(b.dataset.month),mode:"month"}); heading.focus(); }
    });
    render();
  }
  function start() { document.querySelectorAll(".world-calendar-root[data-world-calendar]").forEach(initialize); }
  if (document.readyState==="loading") document.addEventListener("DOMContentLoaded",start,{once:true}); else start();
  document.addEventListener("nav",start);
})();
