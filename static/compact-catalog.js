(() => {
  "use strict";
  // Presentation only. The filter modules own canonical data, query, sort and history state.
  const MODES = new Set(["cards", "list"]);
  const KEYS = {spells:"alloria:compact-catalog:spells:v1", bestiary:"alloria:compact-catalog:bestiary:v1"};
  const COMPONENTS = {V:["В","вербальный"],S:["С","соматический"],M:["М","материальный"],L:["Л","место проведения"]};
  const SYSTEMS = {"D&D 5e":"5e","D&D 2024":"2024","Эпические заклинания":"Эпик"};
  const unique = values => [...new Set(values.filter(v => typeof v === "string" && v.trim()).map(v => v.trim()))];
  const values = (profiles, key) => unique(profiles.flatMap(p => Array.isArray(p?.[key]) ? p[key] : []));
  const splitName = name => {
    const full = String(name || "").trim();
    const m = /^(.*?)\s+\[([^\[\]]+)\]$/.exec(full);
    return {full, title:m ? m[1].trim() : full, original:m ? m[2].trim() : ""};
  };
  function levelLabel(value) {
    if (value === "0") return "Заговор";
    if (/^\d+$/.test(value)) return value + "-й уровень";
    return value;
  }
  function shortLevel(value) {
    if (value === "0") return "Заг.";
    if (/^\d+$/.test(value)) return value;
    if (/^[123]-й ранг$/.test(value)) return "Р" + value[0];
    if (value === "Эпический ритуал") return "ЭР";
    if (value === "10-й уровень (особый)") return "10";
    return value;
  }
  function statusFor(profiles, field, wanted) {
    const records = profiles.map(p => Array.isArray(p?.[field]) ? p[field] : []);
    const present = records.filter(v => v.includes(wanted)).length;
    if (!present) return null;
    const unknown=records.some(v => !v.length);
    // For booleans a single profile may explicitly contain both values.
    const boolean = field === "concentration" || field === "ritual";
    const mixed=records.some(v => v.length && (!v.includes(wanted) || (boolean && v.includes("false"))));
    return {suffix:unknown ? "?" : mixed ? "±" : "", mixed, unknown};
  }
  function variationLabel(status) {
    return [status.mixed ? "различается по редакциям/профилям" : "",status.unknown ? "часть данных не указана" : ""].filter(Boolean).join("; ");
  }
  function spellPresentation(profiles) {
    profiles=Array.isArray(profiles) ? profiles : [];
    const levels=values(profiles,"level");
    const systems=values(profiles,"system");
    const school=values(profiles,"school");
    const info={marker:levels.length ? {text:unique(levels.map(shortLevel)).join("/"), label:levels.map(levelLabel).join(" / ")} : null,
      school:school.join(" / "), badges:[], mixed:false, unknown:false};
    if (systems.length) info.badges.push({kind:"edition",text:systems.map(x=>SYSTEMS[x] || x).join(" · "),label:"Редакция или система: "+systems.join(", ")});
    const componentKeys=values(profiles,"components");
    const ordered=[...Object.keys(COMPONENTS).filter(k=>componentKeys.includes(k)), ...componentKeys.filter(k=>!(k in COMPONENTS))];
    if (ordered.length) {
      const shown=[], descriptions=[];
      for (const key of ordered) {
        const infoKey=COMPONENTS[key] || [key,key], status=statusFor(profiles,"components",key);
        if (!status) continue;
        shown.push(infoKey[0]+status.suffix);
        descriptions.push(infoKey[1]+(variationLabel(status) ? " ("+variationLabel(status)+")" : ""));
        info.mixed ||= status.mixed;info.unknown ||= status.unknown;
      }
      if (shown.length) info.badges.push({kind:"components",text:shown.join(" "),label:"Компоненты: "+descriptions.join(", ")});
    }
    for (const [field,short,long] of [["concentration","К","Концентрация"],["ritual","Р","Ритуал"]]) {
      const status=statusFor(profiles,field,"true");
      if (!status) continue;
      info.badges.push({kind:field,text:short+status.suffix,label:long+(variationLabel(status) ? ": "+variationLabel(status) : "")});
      info.mixed ||= status.mixed; info.unknown ||= status.unknown;
    }
    return info;
  }
  function creaturePresentation(fields) {
    const split=value=>unique(String(value || "").split("|"));
    const challenge=split(fields.challenge);
    const sizes=split(fields.size), types=split(fields.type);
    return {marker:challenge.length?{text:challenge.map(x=>x.replace(/^Мифический\s+/i,"Миф. ")).join("/"),label:"Показатель опасности: "+challenge.join(" / "),prefix:"ПО"}:null,
      school:[sizes.join(" / "),types.join(" / ")].filter(Boolean).join(" · "),
      schoolLabel:[sizes.length?"Размер: "+sizes.join(" / "):"",types.length?"Тип: "+types.join(" / "):""].filter(Boolean).join("; "),
      badges:[],mixed:false,unknown:false};
  }
  if (typeof module !== "undefined" && module.exports)
    module.exports={splitName,spellPresentation,creaturePresentation,statusFor,levelLabel,shortLevel};
  if (typeof document==="undefined") return;
  if (window.AlloriaCompactCatalog) return;

  const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el;};
  let catalogCounter=0;
  function mount(catalog,kind,entries,references=[]) {
    if (!KEYS[kind] || !catalog || catalog.dataset.compactReady === "true") return null;
    const all=[...entries,...references], primary=kind==="spells"?"[data-spell-list]":"[data-creature-list]";
    const list=catalog.querySelector(primary);
    if (!list) return null;
    catalog.dataset.compactReady="true";
    catalog.dataset.compactKind=kind;
    list.setAttribute("data-compact-list","");
    const id=++catalogCounter;
    const prepared=new Map();
    const lazy=kind==="bestiary" && catalog.hasAttribute("data-creature-fulltext");
    let nextIndex=0;
    function prepare(row){
      const index=nextIndex++;
      const el=row.el || row;
      if(prepared.has(el))return;
      const link=el.querySelector(":scope > a[href]");
      if (!link) return;
      const isReference=kind==="bestiary" && el.hasAttribute("data-creature-reference");
      if (isReference) {el.closest("ul")?.setAttribute("data-compact-list","");el.setAttribute("data-compact-reference","");}
      const name=kind==="spells" ? splitName(row.name || el.dataset.spellName || link.textContent)
        : {full:String(el.dataset.creatureName || link.textContent).trim(),title:String(el.dataset.creatureName || link.textContent).trim(),original:""};
      // Keep canonical anchor, attributes, URL and any legacy search text. The
      // visible long caption is only presentation and must not become a filter.
      for (const child of [...el.children]) {
        if (child===link) continue;
        if (child.tagName==="SPAN") {child.hidden=true;child.classList.add("compact-legacy-caption");}
      }
      const marker=node("span","compact-card-marker");
      marker.hidden=true;marker.setAttribute("aria-hidden","true");
      const content=node("span","compact-card-body");
      const names=node("span","compact-name");
      names.append(node("span","compact-title",name.title));
      if (name.original) names.append(node("span","compact-original",name.original));
      const meta=node("span","compact-card-meta");
      meta.setAttribute("aria-hidden","true");meta.hidden=true;
      content.append(names,meta);
      link.replaceChildren(marker,content);
      link.setAttribute("data-compact-card","");
      link.setAttribute("aria-label",name.full);
      if (!link.hasAttribute("title")) link.title=name.full;
      const accessible=node("span","compact-sr");
      accessible.id="compact-meta-"+id+"-"+index;
      el.append(accessible);
      const oldDescription=link.getAttribute("aria-describedby");
      link.setAttribute("aria-describedby",[oldDescription,accessible.id].filter(Boolean).join(" "));
      el.setAttribute("data-compact-entry","");
      prepared.set(el,{marker,meta,accessible,signature:null,mixed:false,unknown:false});
    }
    if(!lazy)all.forEach(prepare);
    function paint(el,info) {
      const row=prepared.get(el);if(!row)return;
      const signature=JSON.stringify(info);if(signature===row.signature)return;
      row.signature=signature;row.mixed=info.mixed;row.unknown=info.unknown;
      row.marker.replaceChildren();
      row.marker.hidden=!info.marker;el.toggleAttribute("data-compact-has-marker",!!info.marker);
      if (info.marker) {
        if (info.marker.prefix) row.marker.append(node("span","compact-marker-prefix",info.marker.prefix));
        row.marker.append(node("span","compact-marker-value",info.marker.text));
        row.marker.title=info.marker.label;
      } else row.marker.removeAttribute("title");
      row.meta.replaceChildren();
      if (info.school) {
        const school=node("span","compact-school",info.school);
        school.title=info.schoolLabel || info.school;row.meta.append(school);
      }
      for (const badge of info.badges) {
        const chip=node("span","compact-badge compact-badge-"+badge.kind,badge.text);
        chip.title=badge.label;row.meta.append(chip);
      }
      row.meta.hidden=!row.meta.children.length;
      row.accessible.textContent=[info.marker?.label,info.schoolLabel || (info.school?"Школа: "+info.school:""),...info.badges.map(b=>b.label)].filter(Boolean).join(". ");
    }
    function renderCreatures(creatures,refs){
      for(const el of creatures){
        prepare(el);
        paint(el,creaturePresentation({challenge:el.dataset.creatureChallenge,size:el.dataset.creatureSize,type:el.dataset.creatureType}));
      }
      for(const el of refs){
        prepare(el);
        paint(el,{marker:null,school:"",badges:[],mixed:false,unknown:false});
      }
    }
    if (kind==="bestiary" && !lazy) renderCreatures(entries,references);
    const bar=node("div","compact-catalog-actions");
    const count=catalog.querySelector(kind==="spells"?"[data-spell-count]":"[data-creature-count]");
    const group=node("div","compact-view-switch");
    group.setAttribute("role","group");
    group.setAttribute("aria-label","Вид каталога");
    const caption=node("span","compact-view-caption","Вид:");
    caption.setAttribute("aria-hidden","true");
    const buttons=[["cards","Блоки"],["list","Список"]].map(([mode,text])=>{
      const button=node("button","compact-view-button",text);
      button.type="button";button.setAttribute("data-compact-view-toggle",mode);return button;
    });
    group.append(caption,...buttons);
    const legend=node("span","compact-legend");legend.hidden=true;
    if(count){count.before(bar);bar.append(count);}else list.before(bar);
    bar.append(legend,group);
    let mode="cards";
    const setMode=(value,save=false)=>{
      mode=MODES.has(value)?value:"cards";
      catalog.dataset.compactView=mode;
      buttons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.compactViewToggle===mode)));
      if(save)try{localStorage.setItem(KEYS[kind],mode);}catch{/* current page still works */}
    };
    function restoreMode(){
      try {setMode(localStorage.getItem(KEYS[kind]) || mode);} catch {setMode(mode);}
    }
    buttons.forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.compactViewToggle,true)));
    const sync=event=>{if(event.key===KEYS[kind])restoreMode();};
    function onNavigate(){
      if(catalog.isConnected) {restoreMode();return;}
      window.removeEventListener("storage",sync);window.removeEventListener("pageshow",restoreMode);
      document.removeEventListener("nav",onNavigate);
    }
    window.addEventListener("storage",sync);window.addEventListener("pageshow",restoreMode);
    document.addEventListener("nav",onNavigate);restoreMode();
    return {
      renderCreatures,
      renderSpell(el,profiles){paint(el,spellPresentation(profiles));},
      finish(){
        if(kind!=="spells")return;
        let mixed=false,unknown=false;
        for(const [el,row] of prepared) if(!el.hidden){mixed ||= row.mixed;unknown ||= row.unknown;}
        legend.textContent=[mixed?"± — различается по редакциям":"",unknown?"? — часть данных не указана":""].filter(Boolean).join(" · ");
        legend.hidden=!legend.textContent;
      }
    };
  }
  window.AlloriaCompactCatalog={mount};
})();
