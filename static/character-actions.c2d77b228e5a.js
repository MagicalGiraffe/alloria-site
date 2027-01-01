/* Per-character, reversible turn planning. The planner stores intentions;
   only the explicit execution adapter may change game counters or make rolls. */
(function(host,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;else host.AlloriaCharacterActions=api;
})(typeof globalThis==="object"?globalThis:this,()=>{
"use strict";
const PHASES={action:"Основное действие",bonus:"Бонусное действие",free:"Свободное взаимодействие",movement:"Движение",reaction:"Реакция",extra:"Дополнительное действие"};
const KINDS={attack:"Атака персонажа",spell:"Заклинание персонажа",resource:"Ресурс / способность",feature:"Способность класса",ability:"Проверка характеристики",skill:"Проверка навыка",save:"Спасбросок",common:"Обычное действие",custom:"Свой шаг"};
const COMMON={attack:"Действие Атака (вручную)",dash:"Рывок",disengage:"Отход",dodge:"Уклонение",help:"Помощь",hide:"Засада / спрятаться",ready:"Подготовленное действие",search:"Поиск",object:"Взаимодействие с предметом",move:"Перемещение",speak:"Короткая реплика",other:"Иное действие"};
const EDITION24={study:"Изучение",influence:"Влияние",utilize:"Использование предмета",magic:"Магия (вручную)"};
const modes={normal:"Обычный",adv:"Преимущество",dis:"Помеха"};
const automatic=new Set(["attack","spell","resource","ability","skill","save"]);
const favoriteKinds=new Set(["attack","spell","resource","feature"]);
const contexts=new WeakMap();
const asText=(x,max=1000)=>typeof x==="string"?x.slice(0,max):"";
const int=(x,lo=0,hi=9999)=>Math.max(lo,Math.min(hi,Number.isFinite(+x)?Math.trunc(+x):lo));
const list=x=>Array.isArray(x)?x:[];
const phaseKey=x=>Object.hasOwn(PHASES,x)?x:"action";
const kindKey=x=>Object.hasOwn(KINDS,x)?x:"custom";
const uid=(M)=>M.id?.()||globalThis.crypto?.randomUUID?.()||"plan-"+Date.now()+"-"+Math.random().toString(36).slice(2);
const spellKey=(M,s)=>typeof M.spellKey==="function"?M.spellKey(s):encodeURIComponent(s.id)+"/"+encodeURIComponent(M.norm(s.className));
function planOf(c){
  if(!c.actionPlan || typeof c.actionPlan!=="object"||Array.isArray(c.actionPlan))c.actionPlan={turn:1,steps:[]};
  const p=c.actionPlan;p.turn=int(p.turn,1,999999);if(!Array.isArray(p.steps))p.steps=[];return p;
}
function availableFeatures(provider){
  try{const rows=typeof provider==="function"?provider():provider;
    return Array.isArray(rows)?rows.filter(x=>x&&typeof x.id==="string"&&x.id&&typeof x.name==="string"):null;
  }catch{return null;}
}
function featureSource(row){return row.source?[row.subclassName?row.className:"",row.source].filter(Boolean).join(" · "):[row.className,row.subclassName,row.level?row.level+" ур.":"",row.edition?"D&D "+row.edition:""].filter(Boolean).join(" · ");}
function attackEntry(c,M,row){
  const available=typeof M.attackAvailable==="function"?M.attackAvailable(c,row):true;
  return {ref:row.uid,label:row.name,info:"Атака "+M.signed(M.attack(c,row))+" · урон "+(row.damage||"—"),row,available};
}
function featureUnavailable(rows,state){
  return rows===null?(["idle","loading"].includes(state)?"Справочник способностей загружается.":"Справочник способностей недоступен. Повторите после загрузки."):"Способность недоступна с текущими классом, подклассом, уровнем или редакцией правил.";
}
function entries(c,M,kind,features=null){
  const signed=x=>M.signed?.(x)||String(x);
  if(kind==="attack")return list(c.attacks).filter(row=>row.uid).map(row=>attackEntry(c,M,row)).filter(x=>x.available);
  if(kind==="feature")return list(features).map(row=>({ref:row.id,label:row.label||row.name,info:featureSource(row),row,available:true}));
  if(kind==="spell")return list(c.spells).map(row=>({ref:spellKey(M,row),label:row.name+(row.className?" · "+row.className:""),info:(row.level?row.level+" ур.":"Заговор")+" · "+(M.spellReady(c,row)?"доступно":"не подготовлено"),row}));
  if(kind==="resource")return list(c.resources).filter(row=>row.uid).map(row=>({ref:row.uid,label:row.name,info:Math.max(0,row.max-row.used)+" / "+row.max+" доступно",row}));
  if(kind==="ability"||kind==="save")return Object.entries(M.abilities).map(([ref,label])=>({ref,label,info:signed(kind==="save"?M.save(c,ref):M.mod(c,ref))}));
  if(kind==="skill")return Object.entries(M.skills).map(([ref,row])=>({ref,label:row[0],info:signed(M.skill(c,ref))}));
  if(kind==="common")return Object.entries(c.edition==="2024"?{...COMMON,...EDITION24}:COMMON).map(([ref,label])=>({ref,label,info:ref==="move"||ref==="dash"?"Учёт движения после подтверждения":"Отметка вручную"}));
  return [];
}
function resolve(c,M,s,features=null){
  // Selection lists filter equipped attacks, but an existing reference resolves
  // its exact row even when the current kit makes that row unavailable.
  if(s.kind==="attack"){const row=list(c.attacks).find(x=>x.uid&&x.uid===s.ref);return row?attackEntry(c,M,row):null;}
  return entries(c,M,s.kind,features).find(e=>e.ref===s.ref)||null;
}
function currentLabel(c,M,s,features=null){return resolve(c,M,s,features)?.label||s.label||"Неназванный шаг";}
function makeStep(M,phase="action",kind="custom",ref="",label=""){
  return {id:uid(M),phase:phaseKey(phase),kind:kindKey(kind),ref,label,source:"",resourceRef:"",target:"",mode:"normal",roll:kind==="attack"?"attack":"none",slot:"none",amount:kind==="resource"?1:0,distance:0,movementMode:"walk",terrainMultiplier:1,movementOverride:false,notes:"",status:"planned"};
}
function ritualFlag(p){
  const r=p?.ritual;if(r===true||list(r).some(x=>["true","yes","да"].includes(String(x).toLowerCase())))return true;
  if(r===false||list(r).some(x=>["false","no","нет"].includes(String(x).toLowerCase())))return false;return null;
}
function detailsFor(c,M,s,spellMeta,features=null){
  const e=resolve(c,M,s,features);
  if(s.kind==="feature"){
    if(s.useBinding)return [e?.info||s.source,bindingInfo(c,M,s.ref,features)||"Привязка не найдена"].filter(Boolean).join(" · ");
    const r=s.resourceRef?list(c.resources).find(x=>x.uid===s.resourceRef):null;
    return [e?.info||s.source,s.resourceRef?"Ресурс: "+(r?r.name+" · "+Math.max(0,r.max-r.used)+" доступно":"не найден")+" · расход "+int(s.amount,1,999):"Ручная отметка эффекта"].filter(Boolean).join(" · ");
  }
  if(!e)return null;
  if(s.kind!=="spell")return [e.info,moveDetail(c,M,s),rollPreview(c,M,s)].filter(Boolean).join(" · ");
  const p=spellMeta?.(e.row)?.profile||null;
  const time=list(p?.["casting-time"]).filter(x=>typeof x==="string").join(", ");
  const range=list(p?.range).filter(x=>typeof x==="string").join(", ");
  return [e.info,time?"Время: "+time:"Время: уточнить по описанию",range?"Дистанция: "+range:"",ritualFlag(p)===true?"Ритуал по справочнику":"",list(p?.concentration).includes("true")?"Концентрация":"",rollPreview(c,M,s)].filter(Boolean).join(" · ");
}
function rollPreview(c,M,s){
  if(typeof M.rollEffects!=="function")return "";
  let kind=s.kind==="ability"?"mod":s.kind,key=s.ref,base=null;
  const e=resolve(c,M,s);
  if(!e)return "";
  if(s.kind==="attack"){
    if(e.available===false)return "Атака недоступна в текущем комплекте.";
    if(s.roll==="none")return "";
    if(["damage","critical"].includes(s.roll)){
      kind="damage";base=M.damageBonus(c,e.row);
    }else base=M.attack(c,e.row);
  }else if(s.kind==="spell"&&s.roll==="magic"){
    kind="magic";
    const own=c.classes.map((x,i)=>({x,i})).filter(({x})=>M.magicAttack(c,x)!=null&&(!e.row.className||M.norm(x.name)===M.norm(e.row.className)));
    if(own.length!==1)return "Бросок: уточните заклинательный класс.";
    key=String(own[0].i);base=M.magicAttack(c,own[0].x);
  }else if(s.kind==="skill")base=M.skill(c,s.ref);
  else if(s.kind==="save")base=M.save(c,s.ref);
  else if(s.kind==="ability")base=M.mod(c,s.ref);
  else return "";
  const fx=M.effectPreview?.(c,kind,key)||{flat:0,dice:[],effects:[]};
  const dice=fx.dice.map(x=>x.name+" "+x.formula),names=fx.effects?.filter(x=>x.kind==="flat").map(x=>x.name+" "+M.signed(x.value))||[];
  if(kind==="damage")return ["Поправка к урону сейчас "+M.signed(base+fx.flat),...names,...dice].join(", ");
  // No target or sensory assumptions: target-dependent modifiers and inspiration
  // are left to the actual roll, which uses the user's current dice context.
  const r=M.rollEffects(c,kind,key,{targetSeesYou:true},s.mode);
  return ["Расчёт без данных о цели: "+(r.blocked?"недоступно":r.fail?"автоматический провал":modes[r.mode].toLowerCase()),
    "поправка "+M.signed(base+r.penalty+fx.flat),...r.reasons,...names,...dice].join(", ");
}
function slotLabel(s){
  if(s.slot==="none")return "Без расхода (заговор / только план)";
  if(s.slot==="free")return "Бесплатное применение (проверьте основание)";
  if(s.slot==="ritual")return "Ритуал";
  if(s.slot==="pact")return "Магия договора";
  return s.slot+"-й уровень";
}
function needsExecution(c,M,s){
  if(s.kind==="feature")return s.useBinding===true||!!s.resourceRef;
  if(isDash(s)||isMove(s)&&Number(s.distance)>0)return true;
  if(s.kind==="spell"){
    const e=resolve(c,M,s);if(!e)return true;
    if(s.slot==="none"&&e.row.level>0)return false;
    return true;
  }
  if(s.kind==="attack"&&s.roll==="none")return false;
  return automatic.has(s.kind);
}
function blockedReason(c,M,s,spellMeta,features=null,featureState=""){
  if(s.status==="done")return "Уже выполнен";
  const e=resolve(c,M,s,features);
  if(s.kind==="feature"&&!e)return featureUnavailable(features,featureState);
  if(s.phase==="reaction"&&needsExecution(c,M,s)&&!(s.kind==="attack"&&["damage","critical"].includes(s.roll))){const why=M.reactionReason?.(c);if(why)return why;}
  if(s.kind==="feature"&&s.useBinding){const p=M.previewFeatureBinding?.(c,s.ref,features);if(!p?.ok)return p?.reason||"Механическая привязка способности недоступна.";if(p.binding.phase!==s.phase)return "Часть хода привязки изменилась. Уточните шаг перед исполнением."; }
  if(s.kind!=="custom"&&!e)return "Источник действия не найден. Выберите его заново или создайте свой шаг.";
  if(s.kind==="attack"&&e.available===false)return "Атака не входит в текущий комплект снаряжения. Выберите другой комплект либо отредактируйте шаг.";
  if(s.kind==="feature"&&!s.useBinding&&s.resourceRef){
    if(!Number.isInteger(s.amount)||s.amount<1)return "Укажите положительный расход связанного ресурса в редакторе шага.";
    const row=list(c.resources).find(x=>x.uid===s.resourceRef);
    if(!row)return "Связанный ресурс удалён. Выберите другой ресурс или ручную отметку.";
    if(row.max-row.used<int(s.amount,1,999))return "Недостаточно ресурса «"+row.name+"»: доступно "+Math.max(0,row.max-row.used)+", требуется "+int(s.amount,1,999)+".";
  }
  if(M.dead?.(c)&&needsExecution(c,M,s))return "Персонаж мёртв. Игровое исполнение недоступно.";
  if(M.incapacitated(c)&&needsExecution(c,M,s)&&(["attack","spell","resource"].includes(s.kind)||s.kind==="feature"&&["action","bonus","reaction","extra"].includes(s.phase)))
    return "Текущее состояние не позволяет выполнить это игровое действие.";
  if(movementStep(s)){
    const b=getMovement(c,M,selectedMode(s),multiplier(s));
    if(isDash(s)&&(M.incapacitated(c)||!b.available))return "Рывок в этом состоянии или режиме движения недоступен. Особую прибавку можно указать в ручном бюджете.";
    if(!s.movementOverride){
      if(!b.available&&s.distance>0)return "Режим движения сейчас недоступен. Для особого перемещения можно задать ручное разрешение.";
      if(isMove(s)&&int(s.distance)*b.costMultiplier>b.remaining)return "Сейчас недостаточно движения. Сначала выполните запланированный рывок либо уточните ручной бюджет.";
    }
  }
  if(s.kind==="resource"){
    const spent=int(s.amount,1,999);
    if(e.row.max-e.row.used<spent)return "Недостаточно ресурса: доступно "+Math.max(0,e.row.max-e.row.used)+", требуется "+spent+".";
  }
  if(s.kind==="spell"){
    const x=e.row,level=Number(x.level)||0,slot=s.slot;
    if(level>0&&slot==="none"&&s.roll==="magic")return "Для броска атаки заклинанием выберите ячейку, договор, ритуал или явно разрешённое бесплатное применение.";
    if(level===0&&slot!=="none")return "Заговор не требует ячейки или ритуала.";
    if(slot==="ritual"&&ritualFlag(spellMeta?.(x)?.profile)===false)return "Справочник не относит это заклинание к ритуалам. Проверьте план.";
    if(slot==="pact"){
      if(c.pact.level<level)return "Уровень ячейки магии договора ниже уровня заклинания.";
      if(c.pact.used>=c.pact.max)return "Нет доступной ячейки магии договора.";
    }
    if(/^[1-9]$/.test(slot)){
      const n=+slot,row=c.slots[n-1];
      if(n<level)return "Уровень выбранной ячейки ниже уровня заклинания.";
      if(!row||row.max<=row.used)return "Выбранная ячейка недоступна.";
    }
    if((slot==="pact"||/^[1-9]$/.test(slot))&&!M.spellReady(c,x))
      return "Заклинание не подготовлено. Проверьте доступность на вкладке заклинаний.";
  }
  return "";
}
function warnings(c,M,steps){
  const out=[],phaseCounts={};
  for(const s of steps)phaseCounts[s.phase]=(phaseCounts[s.phase]||0)+1;
  for(const p of ["action","bonus","reaction","free"])if((phaseCounts[p]||0)>1)out.push(PHASES[p]+": "+phaseCounts[p]+" шага. Проверьте число доступных действий и особенности персонажа.");
  const travel=steps.filter(s=>s.phase==="movement"&&!movementStep(s)).reduce((n,s)=>n+int(s.distance),0),speed=M.effectiveSpeed(c);
  if(travel>speed)out.push("План движения: "+travel+" фут., текущая скорость "+speed+" фут. Рывок, труднопроходимая местность и особые правила учитываются игроком.");
  if(M.incapacitated(c)&&steps.some(s=>["action","bonus","reaction","extra"].includes(s.phase)))out.push("Текущее состояние ограничивает действия. Ручная отметка фиксирует событие, но не отменяет игровые ограничения.");
  out.push(...movementPreview(c,M,steps).warnings);
  const wants={};
  for(const s of steps.filter(s=>s.status!=="done")){
    if(s.kind==="resource"||s.kind==="feature"&&s.resourceRef){
      const ref=s.kind==="feature"?s.resourceRef:s.ref,e=resolve(c,M,{kind:"resource",ref});if(!e)continue;
      const k="r:"+ref;wants[k]=(wants[k]||0)+int(s.amount,1,999);
      if(wants[k]>e.row.max-e.row.used&&!out.some(x=>x.startsWith("Ресурс «"+e.label+"»")))out.push("Ресурс «"+e.label+"»: суммарный план превышает доступный остаток.");
    }
    if(s.kind==="spell"&&(s.slot==="pact"||/^[1-9]$/.test(s.slot))){
      const k="s:"+s.slot;wants[k]=(wants[k]||0)+1;const row=s.slot==="pact"?c.pact:c.slots[+s.slot-1];
      if(row&&wants[k]===Math.max(0,row.max-row.used)+1)out.push("Ячейка "+slotLabel(s)+": план превышает оставшееся количество.");
    }
  }
  const spells=steps.filter(s=>s.kind==="spell"&&s.phase!=="reaction");
  const paid=spells.filter(s=>s.slot==="pact"||/^[1-9]$/.test(s.slot));
  if(c.edition==="2024"&&paid.length>1)out.push("2024: планируется расход нескольких ячеек за один ход. Обычно разрешена одна; проверьте исключения.");
  if(c.edition==="2014"&&spells.some(s=>s.phase==="bonus")&&spells.length>1){
    const others=spells.filter(s=>s.phase!=="bonus");
    if(others.some(s=>s.phase!=="action"||resolve(c,M,s)?.row?.level!==0))out.push("2014: после заклинания бонусным действием другое заклинание в этом ходу обычно должно быть заговором со временем накладывания «1 действие».");
  }
  return out;
}
function el(d,tag,cls,txt){const n=d.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;}
function button(d,txt,cls,fn,label){const b=el(d,"button",cls,txt);b.type="button";if(label)b.setAttribute("aria-label",label);if(fn)b.addEventListener("click",fn);return b;}
function textField(d,label,v,area=false,max=200){const i=el(d,area?"textarea":"input");if(!area)i.type="text";else i.rows=3;i.maxLength=max;i.value=v||"";return field(d,label,i);}
function field(d,label,i){const wrap=el(d,"label","field");const span=el(d,"span","",label);i.setAttribute("aria-label",label);wrap.append(span,i);return {wrap,input:i};}
function selectField(d,label,opts,val){const s=el(d,"select");for(const [v,t] of opts){const o=el(d,"option","",t);o.value=v;s.append(o);}s.value=val;return field(d,label,s);}
function numberField(d,label,value,max,min=0){const n=el(d,"input");n.type="number";n.inputMode="numeric";n.min=String(min);n.max=String(max);n.value=String(int(value,min,max));return field(d,label,n);}
function msg(ctx,txt){ctx.notice=txt;if(ctx.host)drawPlan(ctx);if(ctx.favoritesHost)drawFavorites(ctx);}
function setDisabled(container,state){if(!container)return;container.setAttribute("aria-busy",String(state));for(const b of container.querySelectorAll("button"))b.disabled=state||b.dataset.disabled==="true";}
function isFavorite(c,k,ref){return list(c.favorites).some(x=>x.kind===k&&x.ref===ref);}
function toggleFavorite(ctx,k,ref){
  if(!favoriteKinds.has(k)||!ref)return false;
  const c=ctx.c;if(!Array.isArray(c.favorites))c.favorites=[];
  const i=c.favorites.findIndex(x=>x.kind===k&&x.ref===ref);
  if(i>=0)c.favorites.splice(i,1);
  else if(c.favorites.length<100)c.favorites.push({kind:k,ref});
  else {ctx.notice="Можно сохранить до 100 избранных действий.";return false;}
  ctx.save();return true;
}

function featureDescription(d,row){
  if(!row)return null;
  const detail=el(d,"details","action-feature-description"),sum=el(d,"summary","","Описание способности");
  detail.append(sum);
  if(row.summary)detail.append(el(d,"p","",asText(row.summary,12000)));
  if(row.href){
    try{
      const url=new URL(row.href,d.baseURI),base=new URL(d.baseURI);
      if(["http:","https:"].includes(url.protocol)&&url.origin===base.origin&&!url.username&&!url.password){
        const a=el(d,"a","","Источник ↗");a.href=url.href;a.target="_blank";a.rel="noopener noreferrer";detail.append(a);
      }
    }catch{}
  }
  if(detail.childElementCount===1)detail.append(el(d,"p","muted tiny","Описание в справочнике недоступно."));
  return detail;
}

// Fast reactions are not an automatic trigger detector. Attack reach/weapon
// type isn't structured in legacy saves, so players explicitly tag melee rows.
function reactionTime(profile){
 const times=list(profile?.["casting-time"]).map(x=>String(x).trim());
 return !!times.length&&times.every(x=>/^(?:1\s+)?(?:реакция|reaction)(?:\s*$|\s*[,(:—])/iu.test(x));
}
function quickEntries(c,M,spellMeta,features=null){
 const out=[],reason=M.reactionReason?.(c)||"";
 for(const e of entries(c,M,"attack"))if(e.row.opportunity===true)
   out.push({kind:"attack",ref:e.ref,label:"Провоцированная атака: "+e.label,ready:!reason,reason,defaultSlot:"none"});
 for(const e of entries(c,M,"spell")){
   const x=e.row,meta=spellMeta?.(x)?.profile;
   if(!meta||!reactionTime(meta)||!M.spellReady(c,x))continue;
   if(x.className&&!c.classes.some(r=>M.classKey(r.name)===M.classKey(x.className)))continue;
   const opts=M.castOptions(c,x,{concentration:list(meta.concentration).includes("true")});
   const slots=opts.choices.filter(o=>["slot","cantrip","pact"].includes(o.kind));
   const specialOnly=!slots.length&&opts.choices.some(o=>o.kind==="free");
   const why=reason||opts.errors?.[0]||(!slots.length&&!specialOnly?"Нет подходящего способа применения.":"");
   const def=slots[0];out.push({kind:"spell",ref:e.ref,label:e.label,ready:!why,reason:why,specialOnly,defaultSlot:def?.kind==="slot"?String(def.level):def?.kind==="pact"?"pact":specialOnly?"free":"none"});
 }
 for(const e of entries(c,M,"feature",features)){
   const b=M.featureBinding?.(c,e.ref);
   // No action-time field exists in today's feature catalog. Do not infer a
   // trigger from a passing mention of another creature's reaction in prose.
   if(b?.phase!=="reaction")continue;
   const v=M.previewFeatureBinding(c,e.ref,features),why=reason||(!v.ok?v.reason:"");
   out.push({kind:"feature",ref:e.ref,label:e.label,ready:!why,reason:why,defaultSlot:"none"});
 }
 return out;
}
function makeDialog(ctx,cls,title){
 const d=ctx.doc,box=el(d,"dialog","action-step-dialog "+cls),head=el(d,"div","action-dialog-head");
 const close=()=>{if(box.open&&typeof box.close==="function")box.close();box.remove();};
 box.setAttribute("aria-label",title);head.append(el(d,"h2","",title),button(d,"Закрыть","quiet",close));
 const body=el(d,"div","action-template-dialog-body"),foot=el(d,"div","action-dialog-footer");
 box.append(head,body,foot);box.addEventListener("cancel",e=>{e.preventDefault();close();});
 d.body.append(box);if(typeof box.showModal==="function")box.showModal();else box.setAttribute("open","");
 return {box,body,foot,close};
}
function liveCtx(ctx){return !!ctx.root&&contexts.get(ctx.root)===ctx;}
function validHref(d,href){
 if(typeof href!=="string"||!href.trim())return null;
 try{const u=new URL(href,d.baseURI),base=new URL(d.baseURI);return ["http:","https:"].includes(u.protocol)&&u.origin===base.origin&&!u.username&&!u.password?u:null;}catch{return null;}
}
const spellTextCache=new Map();
async function spellArticle(d,href,edition){
 const url=validHref(d,href);if(!url)throw Error("Для этого заклинания нет ссылки на статью.");
 const key=edition+"|"+url.href;if(spellTextCache.has(key))return spellTextCache.get(key);
 const response=await d.defaultView.fetch(url.href,{credentials:"same-origin",redirect:"error"});
 if(!response.ok)throw Error("Не удалось загрузить статью.");
 const doc=new d.defaultView.DOMParser().parseFromString(await response.text(),"text/html"),article=doc.querySelector("article")||doc.querySelector("main");
 if(!article)throw Error("В статье не найдено описание.");
 const variants=Array.from(article.querySelectorAll("details.spell-edition"));
 const match=variants.filter(x=>new RegExp("(?:^|\\D)"+edition+"(?:\\D|$)").test(x.querySelector("summary")?.textContent||""));
 if(variants.length&&match.length!==1)throw Error("Нет однозначного текста для выбранной редакции.");
 const section=variants.length?match[0]:article;
 // Never insert source markup. Keep ordering, table rows, and distinct rules
 // paragraphs including reaction triggers, upcasting and higher-level effects.
 const blocks=Array.from(section.querySelectorAll("p,li,h2,h3,h4,table,blockquote")).filter(n=>!n.parentElement?.closest("li,blockquote,table"));
 const value=blocks.map(n=>n.tagName==="TABLE"?Array.from(n.querySelectorAll("tr")).map(r=>Array.from(r.cells,x=>x.textContent.trim()).join(" | ")).join("\n"):n.textContent.trim()).filter(Boolean).join("\n\n");
 if(!value)throw Error("Текст способности заклинания не найден.");
 if(spellTextCache.size>=64)spellTextCache.delete(spellTextCache.keys().next().value);
 spellTextCache.set(key,value);return value;
}
function bindingInfo(c,M,ref,features){
 const b=M.featureBinding?.(c,ref);if(!b)return "";
 const names=list(b.effectIds).map(id=>list(c.effects).find(x=>x.id===id)?.name||"удалённый эффект");
 const res=b.resourceRef?list(c.resources).find(x=>x.uid===b.resourceRef):null;
 return [PHASES[b.phase],b.resourceRef?"Расход: "+b.amount+" × "+(res?.name||"удалённый ресурс"):"Без расхода ресурса",names.length?"Включить эффекты: "+names.join(", ")+" (обновить связанные сроки и использования)":"",M.previewFeatureBinding&&features?M.previewFeatureBinding(c,ref,features)?.reason:""].filter(Boolean).join(" · ");
}
function bindingEditor(ctx,ref,onSaved){
 const {c,M,doc:d}=ctx,features=availableFeatures(ctx.features),entry=resolve(c,M,{kind:"feature",ref},features);
 if(!entry||!liveCtx(ctx))return;
 const prev=M.featureBinding(c,ref),dlg=makeDialog(ctx,"action-binding-editor","Механика: "+entry.label),{body,foot}=dlg;
 body.append(el(d,"p","muted","Один раз выберите стоимость и эффекты. Планирование не расходует ничего; привязка применяется при подтверждённом выполнении."));
 const phase=selectField(d,"Часть хода способности",Object.entries(PHASES),prev?.phase||"action");
 const choices=[["","Без расхода"],...list(c.resources).map(r=>[r.uid,r.name+" · "+Math.max(0,r.max-r.used)+"/"+r.max])];
 if(prev?.resourceRef&&!choices.some(x=>x[0]===prev.resourceRef))choices.push([prev.resourceRef,"Ранее выбранный ресурс удалён"]);
 const res=selectField(d,"Расходуемый ресурс",choices,prev?.resourceRef||"");
 const amount=numberField(d,"За одно применение",prev?.amount||1,999,1);
 amount.wrap.hidden=!res.input.value;res.input.addEventListener("change",()=>{amount.wrap.hidden=!res.input.value;});
 body.append(phase.wrap,res.wrap,amount.wrap);
 const group=el(d,"fieldset","action-bind-effects");group.append(el(d,"legend","","Включить существующие эффекты"));
 const inputs=[];for(const e of list(c.effects)){
   const inp=el(d,"input");inp.type="checkbox";inp.value=e.id;inp.checked=list(prev?.effectIds).includes(e.id);inp.dataset.boundEffect="";inputs.push(inp);
   const l=el(d,"label","action-choice");l.append(inp,el(d,"span","",e.name));group.append(l);
 }
 if(!inputs.length)group.append(el(d,"small","muted","Нужный эффект можно создать в блоке временных эффектов листа."));
 if(list(prev?.effectIds).some(id=>!inputs.some(x=>x.value===id)))group.append(el(d,"p","warning","Часть привязанных эффектов удалена. При сохранении останутся только явно выбранные."));
 body.append(group,el(d,"p","muted tiny","При применении связанные эффекты включаются заново, с восстановлением настроенного срока и числа использований. Остальные эффекты не меняются."));
 const err=el(d,"p","warning");err.setAttribute("role","status");body.append(err);
 const finish=()=>{ctx.save();dlg.close();onSaved?.();if(ctx.host)drawPlan(ctx);if(ctx.favoritesHost)drawFavorites(ctx);ctx.editorRefresh?.();};
 if(prev){const del=button(d,"Удалить привязку","danger",()=>{if(!liveCtx(ctx)||!d.defaultView.confirm("Удалить привязку? Сами ресурсы и эффекты сохранятся."))return;M.deleteFeatureBinding(c,ref);finish();});foot.append(del);}
 const save=button(d,"Сохранить привязку","primary",()=>{
   try{if(!liveCtx(ctx))throw Error("Лист сменился.");const n=Number(amount.input.value);if(res.input.value&&(!Number.isInteger(n)||n<1||n>999))throw Error("Укажите положительный целый расход до 999.");
     M.saveFeatureBinding(c,ref,{phase:phase.input.value,resourceRef:res.input.value,amount:res.input.value?n:0,effectIds:inputs.filter(x=>x.checked).map(x=>x.value)},availableFeatures(ctx.features));finish();
   }catch(e){err.textContent=e.message||"Не удалось сохранить привязку.";}
 });save.dataset.bindingSave="";foot.append(save);
}
function openCard(ctx,kind,ref,{add=true,phase="action",afterBinding=null}={}){
 const {c,M,doc:d}=ctx,features=availableFeatures(ctx.features),e=resolve(c,M,{kind,ref},features);
 if(!e||!liveCtx(ctx))return;
 const dlg=makeDialog(ctx,"action-detail-dialog",e.label),{body,foot}=dlg,meta=kind==="spell"?ctx.spellMeta?.(e.row):null;
 const tags=el(d,"p","muted tiny",["D&D "+c.edition,e.info].filter(Boolean).join(" · "));body.append(tags);
 const mechanics=el(d,"div","action-card-meta");body.append(mechanics);
 if(meta?.profile){
   const prof=meta.profile,props=[["Время","casting-time"],["Дистанция","range"],["Длительность","duration"],["Компоненты","components"],["Спасбросок","saving-throw"]];
   for(const [a,b] of props){const value=list(prof[b]).join(", ");if(value)mechanics.append(el(d,"p","",a+": "+value));}
   if(list(prof.concentration).includes("true"))mechanics.append(el(d,"p","","Требуется концентрация."));
 }
 const text=el(d,"div","action-card-text");text.dataset.cardText="";body.append(text);
 if(kind==="feature")text.textContent=e.row.summary||"Описание в справочнике недоступно.";
 else if(meta?.href&&meta?.profile){text.textContent="Загружаем описание этой редакции…";spellArticle(d,meta.href,c.edition).then(value=>{if(dlg.box.isConnected)text.textContent=value;}).catch(err=>{if(dlg.box.isConnected)text.textContent=err.message+" Можно открыть источник отдельно.";});}
 else text.textContent="В справочнике нет подтверждённого описания для этого класса и редакции.";
 if(kind==="spell"&&e.row.notes)body.append(el(d,"p","muted","Заметка игрока: "+e.row.notes));
 const href=validHref(d,kind==="feature"?e.row.href:meta?.href);
 if(href){const a=el(d,"a","","Открыть источник ↗");a.href=href.href;a.target="_blank";a.rel="noopener noreferrer";body.append(a);}
 const binding=el(d,"p","muted");if(kind==="feature"){body.append(binding);const refresh=()=>{binding.textContent=bindingInfo(c,M,ref,availableFeatures(ctx.features))||"Механика не привязана. Расход и эффекты не назначаются по названию.";};
   refresh();const btn=button(d,"Настроить механику","quiet",()=>bindingEditor(ctx,ref,()=>{refresh();afterBinding?.();}));btn.dataset.editBinding="";foot.append(btn);}
 if(kind==="spell")body.append(el(d,"p","muted",e.row.level?"Расход при обычном применении: ячейка не ниже "+e.row.level+"-го уровня. Особые способы выбираются отдельно.":"Заговор не требует ячейки."));
 if(add){const btn=button(d,"Добавить в план","primary",()=>{if(!liveCtx(ctx))return;const b=kind==="feature"?M.featureBinding?.(c,ref):null;const times=list(meta?.profile?.["casting-time"]).map(x=>M.norm(x)),spPhase=reactionTime(meta?.profile)?"reaction":times.length===1?({"действие":"action","1 действие":"action","бонусное действие":"bonus","1 бонусное действие":"bonus"})[times[0]]:null;
       dlg.close();openEditor(ctx,null,b?.phase||spPhase||phase,{kind,ref,label:e.label,useBinding:!!b});});btn.dataset.cardPlan="";foot.append(btn);}
}
function openCardLibrary(ctx){
 const {c,M,doc:d}=ctx,dlg=makeDialog(ctx,"action-source-library","Карточки персонажа"),q=textField(d,"Найти способность или заклинание","");
 const kind=selectField(d,"Вид карточки",[["all","Все"],["feature","Способности класса"],["spell","Заклинания"]],"all");
 const sel=field(d,"Карточка персонажа",el(d,"select")),hint=el(d,"p","muted tiny");let choices=[];
 const btn=button(d,"Открыть карточку","primary",()=>{const item=choices[Number(sel.input.value)];if(item){dlg.close();openCard(ctx,item.kind,item.ref);}});btn.dataset.showCard="";
 const refresh=()=>{
   const before=choices[Number(sel.input.value)],previous=before?before.kind+":"+before.ref:null;choices=[];
   const f=availableFeatures(ctx.features);for(const k of ["feature","spell"]){if(kind.input.value!=="all"&&kind.input.value!==k)continue;for(const x of entries(c,M,k,f))if(!q.input.value||M.norm(x.label+" "+x.info).includes(M.norm(q.input.value)))choices.push({...x,kind:k});}
   sel.input.replaceChildren();let index=0;choices.forEach((v,i)=>{const o=el(d,"option","",(v.kind==="spell"?"Заклинание: ":"Способность: ")+v.label);o.value=String(i);sel.input.append(o);if(v.kind+":"+v.ref===previous)index=i;});sel.input.selectedIndex=choices.length?index:-1;
   btn.disabled=!choices.length;hint.textContent=(choices.length?"Найдено: "+choices.length+".":"Нет совпадений.")+(f===null&&kind.input.value!=="spell"?" "+featureUnavailable(f,ctx.featureState):"");
 };
 q.input.addEventListener("input",refresh);kind.input.addEventListener("change",refresh);dlg.body.append(kind.wrap,q.wrap,sel.wrap,hint);dlg.foot.append(btn);refresh();
 ctx.cardLibraryRefresh=()=>{if(!dlg.box.isConnected){ctx.cardLibraryRefresh=null;return;}refresh();};
}
function drawQuick(ctx){
 const {c,M,doc:d}=ctx,box=el(d,"details","action-quick-reactions"),head=el(d,"summary","","Быстрые реакции"+(c.reactionSpent?" · использована":""));
 box.append(head);box.open=!!ctx.quickOpen;let built=false;
 function build(){if(built)return;built=true;
 const content=el(d,"div","action-template-body"),rows=quickEntries(c,M,ctx.spellMeta,availableFeatures(ctx.features));
 content.append(el(d,"p","muted tiny","Вне своего хода. Игрок проверяет триггер и цель; выбор ничего не расходует. Реакция вновь доступна в начале вашего следующего хода."));
 const sel=selectField(d,"Быстрая реакция",[["","Выберите реакцию…"],...rows.map((r,i)=>[String(i),r.label+(r.specialOnly?" · только особый способ":"")+(r.ready?"":" · "+r.reason)])],"");
 const desc=el(d,"p","muted tiny"),controls=el(d,"div","action-template-tools");
 const mode=selectField(d,"Режим броска реакции",Object.entries(modes),"normal");
 const card=button(d,"Подробнее","quiet",()=>{const x=selected();if(x&&x.kind!=="attack")openCard(ctx,x.kind,x.ref,{phase:"reaction"});});
 const use=button(d,"Использовать реакцию","primary",()=>run());use.dataset.quickUse="";
 const selected=()=>sel.input.value===""?null:rows[Number(sel.input.value)];
 const refresh=()=>{const r=selected();mode.wrap.hidden=r?.kind!=="attack";use.textContent=r?.specialOnly?"Выбрать особый способ":"Использовать реакцию";use.disabled=!r?.ready||ctx.busy;use.dataset.disabled=String(!r?.ready);card.hidden=!r||r.kind==="attack";card.disabled=!r;card.dataset.disabled=String(!r);
   desc.textContent=r?(r.reason||(r.kind==="attack"?"Убедитесь, что видите цель и что её движение вызывает провоцированную атаку. При подтверждении будет только бросок атаки.":r.kind==="spell"?(r.specialOnly?"Подходящих ячеек нет. Только если у персонажа есть отдельное право на применение: укажите источник или подтвердите основание в окне заклинания.":"Источник и расход проверяются при подтверждении применения."):bindingInfo(c,M,r.ref,availableFeatures(ctx.features)))):(!rows.length?"Нет настроенных реакций. Выберите рукопашные атаки ниже или привяжите способность с частью хода «Реакция».":"");};
 sel.input.addEventListener("change",refresh);controls.append(card,use);content.append(sel.wrap,mode.wrap,desc,controls);
 const config=el(d,"details","action-reaction-weapons");config.dataset.reactionWeapons="";config.append(el(d,"summary","","Рукопашные атаки для реакций"));
 config.append(el(d,"p","muted tiny","Отметьте только подходящие рукопашные атаки. Дальность, видимость и исключения определяются ситуацией. Дальний бой не определяется по названию."));
 for(const a of list(c.attacks)){const i=el(d,"input");i.type="checkbox";i.value=a.uid;i.checked=!!a.opportunity;const l=el(d,"label","action-choice");l.append(i,el(d,"span","",a.name));config.append(l);
   i.addEventListener("change",()=>{if(!liveCtx(ctx))return;a.opportunity=i.checked;ctx.save();ctx.quickOpen=true;ctx.quickWeaponsOpen=true;drawPlan(ctx);if(ctx.favoritesHost)drawFavorites(ctx);});}
 if(!list(c.attacks).length)config.append(el(d,"p","muted tiny","В листе нет атак."));config.open=!!ctx.quickWeaponsOpen;config.addEventListener("toggle",()=>{if(config.isConnected)ctx.quickWeaponsOpen=config.open;});
 content.append(config);
 const notice=el(d,"p","muted tiny");notice.setAttribute("role","status");content.append(notice);
 async function run(){
   const wanted=selected();if(!wanted||ctx.busy||!liveCtx(ctx))return;
   const now=quickEntries(c,M,ctx.spellMeta,availableFeatures(ctx.features)).find(r=>r.kind===wanted.kind&&r.ref===wanted.ref);
   if(!now?.ready){notice.textContent=now?.reason||"Эта реакция больше недоступна.";return;}
   const step={...makeStep(M,"reaction",now.kind,now.ref,now.label),id:"",quickReaction:true,mode:now.kind==="attack"?mode.input.value:"normal",slot:now.defaultSlot,useBinding:now.kind==="feature",roll:now.kind==="attack"?"attack":"none"};
   if(now.kind!=="spell"&&!d.defaultView.confirm("Применить реакцию: "+now.label+"?\n"+(now.kind==="feature"?bindingInfo(c,M,now.ref,availableFeatures(ctx.features)):"Совершить один бросок рукопашной атаки.")+"\nРеакция будет использована до начала вашего следующего хода."))return;
   ctx.busy=true;setDisabled(ctx.host,true);setDisabled(ctx.favoritesHost,true);
   try{const result=await ctx.execute(step);ctx.notice=result?.status==="done"?"Использована реакция: "+now.label:(result?.message||"Реакция не использована.");}
   catch(e){ctx.notice=e?.message||"Не удалось выполнить реакцию.";}
   finally{ctx.busy=false;ctx.quickOpen=true;if(liveCtx(ctx)){if(ctx.render)ctx.render();else{drawPlan(ctx);drawFavorites(ctx);}}}
 }
 box.append(content);refresh();}
 if(box.open)build();box.addEventListener("toggle",()=>{if(box.isConnected){ctx.quickOpen=box.open;if(box.open)build();}});
 return box;
}

function openEditor(ctx,source=null,phase="action",seed=null){
  if(ctx.busy)return;
  const {c,M}=ctx,doc=ctx.doc;
  if(!source&&seed?.kind==="feature"&&seed.useBinding!==false){const b=M.featureBinding?.(c,seed.ref);if(b){phase=b.phase;seed={...seed,useBinding:true};}}
  if(!source&&seed?.kind==="feature"&&!seed.useBinding){const f=availableFeatures(ctx.features)?.find(f=>f.id===seed.ref);if(["action","bonus","reaction"].includes(f?.actionType))phase=f.actionType;}
  if(!source&&!seed&&phase==="movement")seed={kind:"common",ref:"move",label:COMMON.move,movementMode:ctx.movementMode||"walk"};
  const draft=source?{...source}:{...makeStep(M,phase,seed?.kind||"custom",seed?.ref||"",seed?.label||""),movementMode:seed?.movementMode||ctx.movementMode||"walk",useBinding:seed?.useBinding===true};
  const box=el(doc,"dialog","action-step-dialog");box.setAttribute("aria-label",source?"Изменить шаг":"Добавить шаг");
  const head=el(doc,"div","action-dialog-head");head.append(el(doc,"h2","",source?"Изменить шаг":"Добавить шаг"));
  const body=el(doc,"div","action-edit-grid"),specific=el(doc,"div","action-specific-grid"),summary=el(doc,"p","muted action-editor-info"),err=el(doc,"p","warning action-editor-error");err.setAttribute("role","status");
  let phaseChosen=!!source||seed?.useBinding===true||phase!=="action",featureRows=availableFeatures(ctx.features),sourceFeatureSignature="";
  const featureSignature=rows=>JSON.stringify([ctx.featureState,rows?.map(x=>[x.id,x.label,x.source])??null]);
  const phaseF=selectField(doc,"Часть хода",[["","Выберите часть хода…"],...Object.entries(PHASES)],draft.kind==="feature"&&!phaseChosen?"":draft.phase);
  const kindF=selectField(doc,"Источник действия",Object.entries(KINDS),draft.kind);
  const search=textField(doc,"Поиск в листе","",false,200),sourceF=field(doc,"Действие",el(doc,"select")),labelF=textField(doc,"Название своего шага",draft.label);
  const noteF=textField(doc,"Детали, условия, порядок, эффект",draft.notes,true,1000),targetF=textField(doc,"Цель или место",draft.target);
  const distance=numberField(doc,"Дистанция / перемещение, фут.",draft.distance,9999);
  const modeF=selectField(doc,"Режим броска",Object.entries(modes),draft.mode);
  const amount=numberField(doc,"Расход ресурса",draft.amount||1,999,1);
  const featureResource=field(doc,"Связанный ресурс (необязательно)",el(doc,"select"));
  const boundInput=el(doc,"input");boundInput.type="checkbox";boundInput.checked=!!draft.useBinding;
  const boundF=field(doc,"Использовать сохранённую привязку",boundInput);
  const cardBtn=button(doc,"Карточка и механика","quiet",()=>{const k=kindF.input.value,r=sourceF.input.value;if(!r)return;
    openCard(ctx,k,r,{add:false,afterBinding:()=>{const b=k==="feature"?M.featureBinding(c,r):null;boundInput.checked=!!b;if(b){phaseF.input.value=b.phase;phaseChosen=true;}updateInfo();}});});cardBtn.dataset.editorCard="";
  const featureDescriptionBox=el(doc,"div","action-feature-editor-description");featureDescriptionBox.hidden=true;
  const rollF=field(doc,"Выполнение",el(doc,"select")),slotF=field(doc,"Предполагаемая трата",el(doc,"select"));
  const moveModeF=selectField(doc,"Режим движения",Object.entries(MOVE_MODES),selectedMode(draft));
  const terrainF=selectField(doc,"Условия поверхности",Object.entries(TERRAIN),String(multiplier(draft)));
  const overrideInput=el(doc,"input");overrideInput.type="checkbox";overrideInput.checked=!!draft.movementOverride;
  const overrideF=field(doc,"Разрешить вручную (особенность / решение мастера)",overrideInput);overrideF.wrap.classList.add("action-movement-override");
  const star=button(doc,"","action-favorite",()=>{
    if(!favoriteKinds.has(kindF.input.value)||!sourceF.input.value)return;
    const k=kindF.input.value,r=sourceF.input.value,entry=entries(c,M,k,availableFeatures(ctx.features)).find(x=>x.ref===r);
    if(!entry)return;
    toggleFavorite(ctx,k,r);updateInfo();
  });
  const favoriteRow=el(doc,"div","action-editor-favorite");favoriteRow.append(star);
  body.append(phaseF.wrap,kindF.wrap,search.wrap,sourceF.wrap,labelF.wrap,favoriteRow,specific,summary,cardBtn,featureDescriptionBox,targetF.wrap,distance.wrap,noteF.wrap,err);
  specific.append(modeF.wrap,rollF.wrap,slotF.wrap,boundF.wrap,featureResource.wrap,amount.wrap,moveModeF.wrap,terrainF.wrap,overrideF.wrap);
  const footer=el(doc,"div","action-dialog-footer");
  const cancel=button(doc,"Отмена","quiet",()=>close());
  const accept=button(doc,"Сохранить шаг","primary",()=>commit());footer.append(cancel,accept);box.append(head,body,footer);
  const opts=(node,items,chosen)=>{
    node.replaceChildren();for(const [v,t] of items){const x=el(doc,"option","",t);x.value=v;node.append(x);}
    node.value=chosen;if(node.selectedIndex<0)node.selectedIndex=0;
  };
  function sourceOptions(chosen=""){
    const k=kindF.input.value,q=M.norm(search.input.value);if(k==="feature"){featureRows=availableFeatures(ctx.features);sourceFeatureSignature=featureSignature(featureRows);}
    const all=entries(c,M,k,featureRows);
    const rows=all.filter(x=>x.ref===chosen||!q||M.norm(x.label+" "+x.info).includes(q));
    const values=[["",k==="feature"&&featureRows===null?featureUnavailable(featureRows,ctx.featureState):k==="feature"&&!featureRows?.length?"Нет доступных способностей":"Выберите действие…"],...rows.map(x=>[x.ref,x.label+" — "+x.info])];
    if(chosen&&!all.some(x=>x.ref===chosen))values.push([chosen,"Недоступно сейчас: "+(draft.label||chosen)]);
    opts(sourceF.input,values,chosen);
  }
  function draftNow(){
    const k=kindF.input.value,ref=k==="custom"?"":sourceF.input.value,row=resolve(c,M,{kind:k,ref},featureRows),useBinding=k==="feature"&&boundInput.checked,resourceRef=k==="feature"&&!useBinding?featureResource.input.value:"";
    return {...draft,phase:phaseF.input.value,kind:k,ref,resourceRef,useBinding,source:k==="feature"?asText(row?.info||draft.source||"",200):"",label:k==="custom"?labelF.input.value.trim():asText(row?.label||draft.label||"",200),target:targetF.input.value.trim(),distance:int(distance.input.value),notes:noteF.input.value,
      mode:(["ability","skill","save"].includes(k)||k==="attack"&&rollF.input.value==="attack"||k==="spell"&&rollF.input.value==="magic")?modeF.input.value:"normal",roll:["attack","spell"].includes(k)?rollF.input.value:"none",
      slot:k==="spell"?slotF.input.value:"none",amount:k==="resource"||k==="feature"&&resourceRef?int(amount.input.value,1,999):0,
      movementMode:k==="common"&&["move","dash"].includes(ref)?moveModeF.input.value:"walk",
      terrainMultiplier:k==="common"&&ref==="move"?Number(terrainF.input.value):1,
      movementOverride:k==="common"&&["move","dash"].includes(ref)&&overrideF.input.checked};
  }
  function updateInfo(){
    const k=kindF.input.value;if(k==="feature")featureRows=availableFeatures(ctx.features);
    const s=draftNow(),e=resolve(c,M,s,featureRows);
    const fav=favoriteKinds.has(k)&&!!e&&e.available!==false;
    favoriteRow.hidden=!fav;const favLabel=fav&&isFavorite(c,k,s.ref)?"★ Убрать из избранного":"☆ В избранное";
    // A native select/number change can fire on blur between pointer down/up.
    // Avoid replacing unchanged button child nodes during that click (WebKit).
    if(star.textContent!==favLabel)star.textContent=favLabel;
    star.setAttribute("aria-pressed",String(fav&&isFavorite(c,k,s.ref)));
    modeF.wrap.hidden=!(["ability","skill","save"].includes(k)||k==="attack"&&s.roll==="attack"||k==="spell"&&s.roll==="magic");
    moveModeF.wrap.hidden=overrideF.wrap.hidden=!movementStep(s);terrainF.wrap.hidden=!isMove(s);distance.wrap.hidden=isDash(s);
    const binding=k==="feature"&&s.ref?M.featureBinding?.(c,s.ref):null;
    boundF.wrap.hidden=k!=="feature"||!s.ref||(!binding&&!s.useBinding);featureResource.wrap.hidden=k!=="feature"||s.useBinding;amount.wrap.hidden=!(k==="resource"||k==="feature"&&!s.useBinding&&s.resourceRef);
    cardBtn.hidden=!(e&&["feature","spell"].includes(k));
    featureDescriptionBox.hidden=k!=="feature"||!e;if(k==="feature"&&e&&featureDescriptionBox.dataset.ref!==s.ref){featureDescriptionBox.dataset.ref=s.ref;featureDescriptionBox.replaceChildren(featureDescription(doc,e.row));}
    const overrideLabel=isDash(s)?"Прибавить Рывок к ручному общему бюджету":"Разрешить вручную (особенность / решение мастера)";if(overrideF.wrap.firstChild.textContent!==overrideLabel)overrideF.wrap.firstChild.textContent=overrideLabel;overrideF.input.setAttribute("aria-label",overrideLabel);
    let info=(e?detailsFor(c,M,s,ctx.spellMeta,featureRows):k==="custom"?"Нестандартное действие отмечается вручную.":k==="feature"?featureRows===null?featureUnavailable(featureRows,ctx.featureState):s.ref?featureUnavailable(featureRows,ctx.featureState):"Выберите доступную способность класса.":s.ref?"Источник не найден. Выберите доступное действие.":"Выберите действие из листа.")
      +(k==="spell"&&s.slot==="free"?" · Проверьте способность, дающую бесплатное применение.":k==="spell"&&s.slot==="ritual"?" · Время ритуала и право на его использование определяются правилами и описанием.":"");
    if(k==="spell"&&e){
      const ps=list(ctx.spellMeta?.(e.row)?.profile?.["casting-time"]).map(x=>M.norm(x));
      const known={"действие":"action","1 действие":"action","бонусное действие":"bonus","1 бонусное действие":"bonus","реакция":"reaction","1 реакция":"reaction"};
      const suggested=ps.length===1&&known[ps[0]];
      if(suggested && suggested!==s.phase)info+=" · По справочнику обычно: "+PHASES[suggested]+". При необходимости измените фазу.";
      if(!suggested)info+=" · Не удалось однозначно определить фазу: выберите её вручную по описанию, длительности и обстоятельствам.";
    }
    if(k==="feature"&&e&&!s.useBinding)info+=" · Часть хода и расход выбираете вы по правилам способности. Без привязки эффекты отмечаются вручную.";
    if(k==="spell"&&s.roll==="magic")info+=" · Бросок атаки только если этого требует описание заклинания.";
    if(summary.textContent!==info)summary.textContent=info;
    const block=s.ref||k==="custom"?blockedReason(c,M,s,ctx.spellMeta,featureRows,ctx.featureState):"";
    const message=block?block+" План можно сохранить, но выполнение недоступно до изменения условий.":"";
    if(err.textContent!==message)err.textContent=message;
  }
  function updateKind(reset=false){
    const k=kindF.input.value;if(reset)boundInput.checked=false;
    search.wrap.hidden=sourceF.wrap.hidden=k==="custom";labelF.wrap.hidden=k!=="custom";
    modeF.wrap.hidden=!["attack","spell","ability","skill","save"].includes(k);
    rollF.wrap.hidden=!["attack","spell"].includes(k);slotF.wrap.hidden=k!=="spell";amount.wrap.hidden=k!=="resource";
    if(k==="feature"){
      if(!phaseChosen)phaseF.input.value="";
      const chosen=reset?"":draft.resourceRef||"",items=[["","Без ресурса (ручная отметка)"],...list(c.resources).filter(x=>x.uid).map(x=>[x.uid,x.name+" · "+Math.max(0,x.max-x.used)+"/"+x.max])];
      if(chosen&&!items.some(x=>x[0]===chosen))items.push([chosen,"Недоступный ресурс"]);
      opts(featureResource.input,items,chosen);
    }else if(!phaseF.input.value)phaseF.input.value=draft.phase||"action";
    if(k==="attack")opts(rollF.input,[["attack","Бросок атаки"],["damage","Бросок урона"],["critical","Критический урон"],["none","Только отметить вручную"]],reset?"attack":draft.roll);
    else if(k==="spell"){
      opts(rollF.input,[["none","Без броска атаки / эффект вручную"],["magic","Бросок атаки заклинанием"]],reset?"none":draft.roll);
      opts(slotF.input,[["none","Без расхода (заговор / только план)"],...c.slots.map((x,i)=>[String(i+1),(i+1)+" ур. · "+Math.max(0,x.max-x.used)+"/"+x.max]),["pact","Магия договора · "+Math.max(0,c.pact.max-c.pact.used)+"/"+c.pact.max+" ("+c.pact.level+" ур.)"],["ritual","Ритуал"],["free","Бесплатное применение (особенность)"]],reset?"none":draft.slot);
    }
    sourceOptions(reset?"":draft.ref);updateInfo();
  }
  kindF.input.addEventListener("change",()=>{search.input.value="";updateKind(true);});
  search.input.addEventListener("input",()=>{sourceOptions(sourceF.input.value);updateInfo();});
  phaseF.input.addEventListener("change",()=>{phaseChosen=!!phaseF.input.value;});
  sourceF.input.addEventListener("change",()=>{const b=kindF.input.value==="feature"?M.featureBinding?.(c,sourceF.input.value):null;boundInput.checked=!!b;if(b){phaseF.input.value=b.phase;phaseChosen=true;}});
  boundInput.addEventListener("change",()=>{const b=M.featureBinding?.(c,sourceF.input.value);if(boundInput.checked&&b){phaseF.input.value=b.phase;phaseChosen=true;}updateInfo();});
  for(const f of [sourceF,slotF,rollF,amount,phaseF,modeF,distance,moveModeF,terrainF,overrideF,featureResource])f.input.addEventListener("change",updateInfo);
  const refreshEditor=()=>{
    if(!box.isConnected||kindF.input.value!=="feature")return;
    if(featureSignature(availableFeatures(ctx.features))!==sourceFeatureSignature){sourceOptions(sourceF.input.value);updateInfo();}
  };
  function close(){if(ctx.editorRefresh===refreshEditor)ctx.editorRefresh=null;if(box.open&&typeof box.close==="function")box.close();box.remove();if(ctx.host)drawPlan(ctx);if(ctx.favoritesHost)drawFavorites(ctx);}
  function commit(){
    const p=planOf(c);if(kindF.input.value==="feature")featureRows=availableFeatures(ctx.features);const s=draftNow();if(!s.useBinding)delete s.useBinding;
    if(!Object.hasOwn(PHASES,s.phase)){err.textContent="Выберите часть хода вручную по описанию способности.";phaseF.input.focus();return;}
    if(s.kind==="custom"&&!s.label){err.textContent="Укажите название своего шага.";labelF.input.focus();return;}
    if(s.kind!=="custom"&&!s.ref){err.textContent="Выберите действие.";sourceF.input.focus();return;}
    const i=p.steps.findIndex(x=>x.id===s.id);
    if(i>=0){if(p.steps[i].status==="done"){err.textContent="Выполненный шаг нельзя редактировать. Создайте копию.";return;}p.steps[i]=s;}
    else{if(p.steps.length>=80){err.textContent="В карте может быть до 80 шагов.";return;}p.steps.push(s);}
    ctx.save();ctx.notice=source?"Шаг обновлён.":"Шаг добавлен в карту.";close();
  }
  box.addEventListener("cancel",e=>{e.preventDefault();close();});
  doc.body.append(box);ctx.editorRefresh=refreshEditor;updateKind();
  if(typeof box.showModal==="function")box.showModal();else box.setAttribute("open","");
}
function favoritesContent(ctx,node,withHeading=true){
  const {c,M,doc:d}=ctx,fs=list(c.favorites),featureRows=availableFeatures(ctx.features);
  if(withHeading)node.append(el(d,"h3","","Избранные действия"));
  if(!fs.length){node.append(el(d,"p","muted tiny","Добавляйте в избранное атаки, заклинания, ресурсы и способности класса из редактора шага."));return;}
  const grid=el(d,"div","action-favorites-list");
  for(const f of fs){
    const e=resolve(c,M,f,featureRows),row=el(d,"div","action-favorite-item"),allowed=!!e&&e.available!==false;
    const label=e?.label||(f.kind==="feature"?"Способность класса недоступна":"Источник избранного удалён");
    const txt=el(d,"div","action-favorite-name",label);
    if(e)txt.append(el(d,"small","muted",e.info));
    if(!allowed)txt.append(el(d,"small","warning",e?.available===false?"Не входит в текущий комплект":f.kind==="feature"?featureUnavailable(featureRows,ctx.featureState):"Источник не найден"));
    row.append(txt);
    const add=button(d,"В план","quiet",()=>openEditor(ctx,null,"action",{kind:f.kind,ref:f.ref,label:e?.label||""}),"Добавить в карту: "+label);
    add.dataset.disabled=String(!allowed);add.disabled=!allowed||ctx.busy;row.append(add,button(d,"★","action-favorite-remove",()=>{toggleFavorite(ctx,f.kind,f.ref);if(ctx.host)drawPlan(ctx);if(ctx.favoritesHost)drawFavorites(ctx);},"Убрать из избранного: "+label));
    grid.append(row);
  }
  node.append(grid);
}
function drawFavorites(ctx){
  const node=ctx.favoritesHost;if(!node)return;
  const d=ctx.doc;node.replaceChildren();node.classList.add("panel","action-favorites");
  favoritesContent(ctx,node);node.append(drawQuick(ctx));
  if(ctx.notice)node.append(el(d,"p","muted tiny",ctx.notice));
  setDisabled(node,ctx.busy);
}
function runDescription(c,M,s){
  if(s.kind==="feature"&&s.useBinding)return bindingInfo(c,M,s.ref,null)||"Привязка недоступна";
  if(s.kind==="feature")return s.resourceRef?"потратить "+int(s.amount,1,999)+" ед. связанного ресурса «"+(list(c.resources).find(x=>x.uid===s.resourceRef)?.name||"неизвестный ресурс")+"»; эффект способности отметить вручную":"отметить применение способности вручную (без расходов или автоматического эффекта)";
  if(movementStep(s))return moveDetail(c,M,s)+(isMove(s)&&s.movementOverride?" · ручное разрешение подтверждается":"");
  if(s.kind==="attack")return s.roll==="none"?"только отметить выполнение вручную":s.roll==="critical"?"бросить критический урон":s.roll==="damage"?"бросить урон":"бросить атаку";
  if(s.kind==="resource")return "потратить "+int(s.amount,1,999)+" ед. ресурса";
  if(s.kind==="spell"){
    let a=[];if(s.slot==="pact"||/^[1-9]$/.test(s.slot))a.push("потратить выбранную ячейку");
    if(s.slot==="free")a.push("применить по указанному бесплатному основанию");
    if(s.slot==="ritual")a.push("использовать как ритуал");
    if(s.roll==="magic")a.push("бросить атаку заклинанием");
    return a.join(", ")||"отметить применение вручную";
  }
  return needsExecution(c,M,s)?"сделать бросок":"только отметить выполнение вручную";
}
async function runStep(ctx,s){
  const {c,M,doc:d}=ctx,p=planOf(c);
  if(ctx.busy||!p.steps.includes(s)||s.status==="done")return;
  const features=availableFeatures(ctx.features),why=blockedReason(c,M,s,ctx.spellMeta,features,ctx.featureState);if(why){msg(ctx,why);return;}
  const title=currentLabel(c,M,s,features),automatic=needsExecution(c,M,s);
  const note=title+"\n"+runDescription(c,M,s)+(s.target?"\nЦель: "+s.target:"")+
    (automatic?"\nДругие этапы хода не выполняются автоматически.":"\nСчётчики, хиты и журнал бросков не изменятся.");
  // A spell adapter has its own explicit cast confirmation including slot and roll.
  if(!(s.kind==="spell"&&automatic)&&!d.defaultView.confirm("Выполнить этот шаг?\n"+note))return;
  if(s.kind==="feature"){const check=blockedReason(c,M,s,ctx.spellMeta,availableFeatures(ctx.features),ctx.featureState);if(check){msg(ctx,check);return;}}
  ctx.busy=true;ctx.notice="";setDisabled(ctx.host,true);setDisabled(ctx.favoritesHost,true);
  try{
    if(automatic&&typeof ctx.execute!=="function")throw Error("Исполнение недоступно в этой версии листа.");
    const result=automatic?await ctx.execute({...s}):{status:"done"};
    if(result?.status==="done"){
      const current=planOf(c).steps.find(x=>x.id===s.id);
      if(current){current.status="done";ctx.save();}
      ctx.notice="Выполнено: "+title+(result.message?" · "+result.message:"");
    }else ctx.notice=result?.message||(result?.status==="cancelled"?"Шаг оставлен в плане.":"Выполнение недоступно. Шаг не отмечен.");
  }catch(e){ctx.notice=e?.message||"Не удалось выполнить шаг. Проверьте лист.";}
  finally{ctx.busy=false;if(typeof ctx.render==="function")ctx.render();else{drawPlan(ctx);drawFavorites(ctx);}}
}
function doMove(ctx,id,delta){
  const p=planOf(ctx.c),i=p.steps.findIndex(x=>x.id===id);if(i<0||ctx.busy)return;
  const visible=(s)=>ctx.filter==="all"||s.phase===ctx.filter;
  let j=i+delta;while(j>=0&&j<p.steps.length&&!visible(p.steps[j]))j+=delta;
  if(j<0||j>=p.steps.length)return;
  [p.steps[i],p.steps[j]]=[p.steps[j],p.steps[i]];ctx.save();drawPlan(ctx);
  const row=Array.from(ctx.host.querySelectorAll("[data-plan-step]")).find(n=>n.dataset.planStep===id);
  (row?.querySelector(delta<0?".action-step-up:not(:disabled)":".action-step-down:not(:disabled)")||row?.querySelector("button:not(:disabled)"))?.focus();
}
function resetPlan(ctx,next=false,repeat=false){
  if(ctx.busy)return;
  const p=planOf(ctx.c),d=ctx.doc;
  const question=next?(repeat?"Начать следующий ход с копией текущего плана?":"Начать следующий ход и очистить карту?"):"Очистить карту текущего хода?";
  if(!d.defaultView.confirm(question+"\nУже совершённые броски и расходы не отменяются."+(next?"\nЭффекты, рассчитанные на ходы, будут обновлены.":"")))return;
  if(next){plannerCommand(ctx,{kind:"next-turn",repeat});return;}
  p.steps=[];ctx.filter="all";ctx.notice="Карта очищена.";
  ctx.save();drawPlan(ctx);
}

const MOVE_MODES={walk:"Ходьба",fly:"Полёт",swim:"Плавание",climb:"Лазание",burrow:"Рытьё"};
const TERRAIN={1:"Обычная поверхность",2:"Труднопроходимая местность",3:"Особые условия (ручной множитель ×3)"};
const isMove=s=>s.kind==="common"&&s.ref==="move";
const isDash=s=>s.kind==="common"&&s.ref==="dash";
const movementStep=s=>isMove(s)||isDash(s);
const selectedMode=s=>Object.hasOwn(MOVE_MODES,s.movementMode)?s.movementMode:"walk";
const multiplier=s=>[1,2,3].includes(Number(s.terrainMultiplier))?Number(s.terrainMultiplier):1;
function getMovement(c,M,mode="walk",terrain=1){
  if(typeof M.movementStatus==="function")return M.movementStatus(c,mode,terrain);
  const speed=M.effectiveSpeed(c),used=c.movement?.used||0,dash=c.movement?.dash||0,total=c.movement?.override??speed+dash;
  return {mode,baseSpeed:c.speed,effectiveSpeed:speed,used,dash,total,remaining:Math.max(0,total-used),costMultiplier:terrain,available:mode==="walk"&&speed>0,warnings:[]};
}
// Project only the movement ledger. The original character and all game counters
// remain untouched; speculative dashed allowance is not available until executed.
function movementPreview(c,M,steps){
  if(!c.movement||typeof M.movementStatus!=="function")return {distance:0,cost:0,dash:0,warnings:[]};
  const shadow={...c,movement:{...c.movement,speeds:{...c.movement.speeds},dashCounts:{...c.movement.dashCounts}}};
  const result={distance:0,cost:0,dash:0,warnings:[]};
  for(const s of list(steps)){
    if(s.status==="done"||!movementStep(s))continue;
    const mode=selectedMode(s),status=getMovement(shadow,M,mode,multiplier(s));
    if(M.dead?.(c)){result.warnings.push("Движение недоступно: персонаж мёртв.");continue;}
    if(isDash(s)){
      if(M.incapacitated(c)){result.warnings.push("Рывок недоступен в текущем состоянии.");continue;}
      const added=M.addDash?.(shadow,mode,{allowOverride:!!s.movementOverride});
      if(!added?.ok){result.warnings.push("Рывок: "+(added?.reason||"скорость недоступна"));continue;}
      result.dash+=Number(added.added)||0;
    }else{
      const distance=int(s.distance),cost=distance*status.costMultiplier;
      result.distance+=distance;result.cost+=cost;
      if(distance>0&&!status.available&&!s.movementOverride)result.warnings.push(MOVE_MODES[mode]+": режим движения сейчас недоступен.");
      if(cost>status.remaining&&!s.movementOverride)result.warnings.push(MOVE_MODES[mode]+": движение "+distance+" фут. стоит "+cost+", в запланированном порядке остаётся "+status.remaining+".");
      shadow.movement.used+=cost;
    }
  }
  return result;
}
function moveDetail(c,M,s){
  if(!movementStep(s))return "";
  const mode=selectedMode(s),b=getMovement(c,M,mode,multiplier(s));
  if(isDash(s))return MOVE_MODES[mode]+" · Рывок: дополнительно до "+b.effectiveSpeed+" фут. по текущей скорости"+(c.movement?.override!=null?(s.movementOverride?" · прибавка к ручному общему бюджету":" · ручной общий бюджет имеет приоритет"):"");
  return MOVE_MODES[mode]+" · "+int(s.distance)+" фут. · стоимость "+(int(s.distance)*b.costMultiplier)+" (×"+b.costMultiplier+") · сейчас остаток "+b.remaining+" фут."+(b.fallback?" · без отдельной скорости, дополнительная стоимость":"")+(s.movementOverride?" · ручное разрешение превышения":"");
}
async function plannerCommand(ctx,command,confirmation){
  if(ctx.busy)return false;
  const d=ctx.doc;if(confirmation&&!d.defaultView.confirm(confirmation))return false;
  if(typeof ctx.command!=="function"){msg(ctx,"Команда движения недоступна в этой версии листа.");return false;}
  ctx.busy=true;setDisabled(ctx.host,true);
  try{
    const out=await ctx.command(command);
    if(out?.status==="done"||out?.ok===true){
      ctx.notice=out.message||"Сохранено.";
      if(command.kind==="next-turn")ctx.filter="all";
      return true;
    }
    ctx.notice=out?.message||out?.reason||"Операция отменена.";
    return false;
  }catch(e){ctx.notice=e?.message||"Операция недоступна.";return false;}
  finally{ctx.busy=false;if(typeof ctx.render==="function")ctx.render();else drawPlan(ctx);}
}
function movementConfig(ctx){
  if(ctx.busy)return;
  const {c,doc:d}=ctx,box=el(d,"dialog","action-step-dialog action-movement-dialog"),body=el(d,"div","action-edit-grid"),foot=el(d,"div","action-dialog-footer"),err=el(d,"p","warning action-editor-error");box.setAttribute("aria-label","Настройка движения");
  box.append(el(d,"h2","","Настройка движения"));box.append(el(d,"p","muted tiny","Ходьба берётся из основной скорости листа. Пустое поле — отдельной скорости нет; плавание и лазание тогда могут требовать дополнительную стоимость. Эти значения не делают предположений о способностях персонажа."));
  const fields={};for(const mode of ["fly","swim","climb","burrow"]){
    const n=numberField(d,MOVE_MODES[mode]+", фут.",c.movement?.speeds?.[mode],9999);
    n.input.value=c.movement?.speeds?.[mode]??"";n.input.placeholder="Не настроено";fields[mode]=n;body.append(n.wrap);
  }
  const override=numberField(d,"Ручной общий бюджет на этот ход",c.movement?.override,99999);
  override.input.value=c.movement?.override??"";override.input.placeholder="Автоматический";
  body.append(override.wrap,el(d,"p","muted action-editor-info","Ручной бюджет заменяет общий лимит текущего хода (включая рывки). Израсходованная дистанция не сбрасывается."),err);
  const close=()=>{if(box.open&&typeof box.close==="function")box.close();box.remove();};
  foot.append(button(d,"Отмена","quiet",close),button(d,"Сохранить","primary",async()=>{
    const speeds={};for(const [k,f] of Object.entries(fields))speeds[k]=f.input.value===""?null:int(f.input.value,0,9999);
    const total=override.input.value===""?null:int(override.input.value,0,99999);
    close();await plannerCommand(ctx,{kind:"movement-config",speeds,override:total});
  }));
  box.append(body,foot);box.addEventListener("cancel",e=>{e.preventDefault();close();});d.body.append(box);if(typeof box.showModal==="function")box.showModal();else box.setAttribute("open","");
}
function drawMovement(ctx){
  const {c,M,doc:d}=ctx,p=planOf(c),mode=ctx.movementMode||"walk",b=getMovement(c,M,mode),project=movementPreview(c,M,p.steps);
  const section=el(d,"section","action-movement"),head=el(d,"div","action-movement-head"),status=el(d,"div","action-movement-status");
  status.append(el(d,"b","","Движение · осталось "+b.remaining+" / "+b.total+" фут."));
  const meter=el(d,"progress","action-movement-bar");meter.max=Math.max(1,b.total);meter.value=Math.min(meter.max,Math.max(0,b.used));meter.setAttribute("aria-label","Израсходовано движения");status.append(meter);
  status.append(el(d,"small","muted","Потрачено: "+b.used+" · Рывки: +"+b.dash+(b.used>b.total?" · Превышение: "+(b.used-b.total):"")+(c.movement?.override!=null?" · Ручной бюджет":"")));
  const modeField=selectField(d,"Режим движения",Object.entries(MOVE_MODES).map(([k,v])=>[k,v+(k!=="walk"&&c.movement?.speeds?.[k]==null&&["fly","burrow"].includes(k)?" (нет скорости)":"")]),mode);
  modeField.input.addEventListener("change",()=>{ctx.movementMode=modeField.input.value;drawPlan(ctx);ctx.host.querySelector(".action-movement select")?.focus({preventScroll:true});});
  head.append(status,modeField.wrap);section.append(head);
  const projected=el(d,"p","muted action-movement-preview","В оставшемся плане: "+project.distance+" фут. · стоимость "+project.cost+" · ожидаемые рывки +"+project.dash+".");
  section.append(projected);
  if(!b.available||list(b.warnings).length)section.append(el(d,"p","warning tiny",list(b.warnings).join(" · ")||"Этот режим движения сейчас недоступен."));
  const tools=el(d,"div","action-movement-controls");
  const add=button(d,"+ Перемещение","quiet",()=>openEditor(ctx,null,"movement",{kind:"common",ref:"move",label:COMMON.move,movementMode:mode}));
  const dash=button(d,"+ Рывок сейчас","quiet",()=>plannerCommand(ctx,{kind:"dash",mode,allowOverride:false},"Добавить рывок к текущему бюджету движения ("+MOVE_MODES[mode]+")?\nЭто учёт уже совершённого действия. Другие части хода и ресурсы не изменятся."));
  dash.dataset.disabled=String(!b.available||M.incapacitated(c)||!!M.dead?.(c));
  tools.append(add,dash,button(d,"Настроить","quiet",()=>movementConfig(ctx)),button(d,"Сброс движения","quiet",()=>plannerCommand(ctx,{kind:"reset-movement"},"Сбросить потраченное движение, рывки и ручной бюджет?\nПлан, эффекты и остальные игровые счётчики не изменятся.")));
  section.append(tools);return section;
}

function templateRows(c){return list(c.actionTemplates);}
function missingTemplateSteps(c,M,t,features=null){return list(t.steps).filter(s=>{if(s.kind==="custom")return false;const e=resolve(c,M,s,features);return !e||e.available===false||s.kind==="feature"&&s.resourceRef&&!list(c.resources).some(x=>x.uid===s.resourceRef);}).length;}
function templateNotice(ctx,txt){ctx.notice=txt;ctx.save();ctx.templatesOpen=true;drawPlan(ctx);}
function openTemplateDialog(ctx,kind,t=null){
  if(ctx.busy)return;
  const {c,M,doc:d}=ctx,p=planOf(c),box=el(d,"dialog","action-step-dialog action-template-dialog");
  const title={current:"Сохранить текущую карту",empty:"Пустой шаблон",rename:"Переименовать шаблон",copy:"Копия шаблона",apply:"Применить шаблон"}[kind];
  box.setAttribute("aria-label",title);box.append(el(d,"h2","",title));
  const content=el(d,"div","action-template-dialog-body"),foot=el(d,"div","action-dialog-footer"),err=el(d,"p","warning action-editor-error");err.setAttribute("role","status");
  const close=()=>{if(box.open&&typeof box.close==="function")box.close();box.remove();};
  const finish=message=>{close();templateNotice(ctx,message);ctx.host?.querySelector(".action-template-summary")?.focus({preventScroll:true});};
  function perform(fn,message){try{fn();finish(message);}catch(e){err.textContent=e?.message||"Операция недоступна.";}
  }
  if(kind==="apply"){
    const missing=missingTemplateSteps(c,M,t,availableFeatures(ctx.features)),count=list(t.steps).length;
    content.append(el(d,"p","",t.name+" · "+count+" шаг."));
    if(missing)content.append(el(d,"p","warning","Недоступных источников: "+missing+". Ссылки не будут подменены; соответствующие шаги можно изменить в карте."));
    content.append(el(d,"p","muted",p.steps.length?"В текущей карте уже "+p.steps.length+" шаг. Выберите замену или добавление в конец.":"Текущая карта пуста."));
    content.append(el(d,"p","muted tiny","Создаются новые невыполненные шаги. Шаблон не связан с текущей картой и не тратит ресурсы. Уже совершённые броски, расходы и движение не отменяются."));
    foot.append(button(d,"Отмена","quiet",close));
    const append=button(d,"Добавить в конец","quiet",()=>perform(()=>{M.applyActionTemplate(c,t.id,"append");ctx.filter="all";},"Добавлены шаги из «"+t.name+"»."));
    append.disabled=p.steps.length+count>80;append.title=append.disabled?"В карте может быть до 80 шагов.":"";
    if(p.steps.length)foot.append(append);
    foot.append(button(d,p.steps.length?"Заменить текущую карту":"Применить","primary",()=>perform(()=>{M.applyActionTemplate(c,t.id,"replace");ctx.filter="all";},"Применён шаблон «"+t.name+"».")));
  }else{
    const initial=kind==="rename"?t.name:kind==="copy"?asText(t.name+" (копия)",100):"";
    const fieldName=textField(d,"Название шаблона",initial,false,100);content.append(fieldName.wrap);
    content.append(el(d,"p","muted tiny",kind==="current"?"Копируются "+p.steps.length+" шаг. Отметки выполнения не переносятся.":kind==="empty"?"Сохранится пустой шаблон. Позже наполните карту шагами и обновите его.":kind==="copy"?"Будет создан отдельный шаблон с теми же шагами.":"Шаги шаблона останутся прежними."));
    const commit=()=>{
      const name=fieldName.input.value.trim();if(!name){err.textContent="Укажите название.";fieldName.input.focus();return;}
      perform(()=>{
        if(kind==="rename")M.renameActionTemplate(c,t.id,name);
        else if(kind==="copy")M.copyActionTemplate(c,t.id,name);
        else M.saveActionTemplate(c,name,kind==="empty"?[]:p.steps);
      },kind==="rename"?"Название шаблона изменено.":"Шаблон «"+name+"» сохранён.");
    };
    foot.append(button(d,"Отмена","quiet",close),button(d,"Сохранить","primary",commit));
    fieldName.input.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();commit();}});
  }
  content.append(err);box.append(content,foot);box.addEventListener("cancel",e=>{e.preventDefault();close();});
  d.body.append(box);if(typeof box.showModal==="function")box.showModal();else box.setAttribute("open","");
}
function drawTemplates(ctx){
  const {c,M,doc:d}=ctx,p=planOf(c),ts=templateRows(c),features=availableFeatures(ctx.features);
  const aside=el(d,"aside","action-template-panel"),details=el(d,"details","action-template-details"),sum=el(d,"summary","action-template-summary","Шаблоны · "+ts.length);
  const body=el(d,"div","action-template-body");
  body.append(el(d,"p","muted tiny","Необязательные заготовки. Применение копирует шаги, не исполняя их."));
  const add=el(d,"div","action-template-add");
  const a=button(d,"Из текущей карты","quiet",()=>openTemplateDialog(ctx,"current")),b=button(d,"+ Пустой","quiet",()=>openTemplateDialog(ctx,"empty"));
  if(ts.length>=100){a.dataset.disabled=b.dataset.disabled="true";a.disabled=b.disabled=true;a.title=b.title="Не более 100 шаблонов.";}
  add.append(a,b);body.append(add);
  if(!ts.length)body.append(el(d,"p","muted tiny","Например: «Атаковать», «Похилить» или «Ярость»."));
  const items=el(d,"div","action-template-list");
  for(const t of ts){
    const row=el(d,"article","action-template-item");row.dataset.templateId=t.id;
    const label=el(d,"div","action-template-name");label.append(el(d,"strong","",t.name),el(d,"small","muted",list(t.steps).length+" шаг."));
    const missing=missingTemplateSteps(c,M,t,features);if(missing)label.append(el(d,"small","warning","Недоступно: "+missing));
    row.append(label,button(d,"Применить","quiet action-template-apply",()=>openTemplateDialog(ctx,"apply",t),"Применить шаблон: "+t.name));
    const manage=el(d,"details","action-template-manage"),actions=el(d,"div","action-template-tools");
    manage.append(el(d,"summary","","Управление"));actions.append(button(d,"Имя","quiet",()=>openTemplateDialog(ctx,"rename",t),"Переименовать шаблон: "+t.name),
      button(d,"Копия","quiet",()=>openTemplateDialog(ctx,"copy",t),"Скопировать шаблон: "+t.name),
      button(d,"Обновить из карты","quiet",()=>{
        if(!d.defaultView.confirm("Заменить содержимое шаблона «"+t.name+"» текущей картой ("+p.steps.length+" шаг.)?\nТекущая карта и игровые счётчики не изменятся."))return;
        try{M.saveActionTemplate(c,t.name,p.steps,t.id);templateNotice(ctx,"Шаблон обновлён.");}catch(e){msg(ctx,e?.message||"Не удалось обновить шаблон.");}
      },"Обновить шаблон из карты: "+t.name),
      button(d,"Удалить","danger",()=>{
        if(!d.defaultView.confirm("Удалить шаблон «"+t.name+"»?\nТекущая карта и игровые расходники сохранятся."))return;
        try{M.deleteActionTemplate(c,t.id);templateNotice(ctx,"Шаблон удалён.");}catch(e){msg(ctx,e?.message||"Не удалось удалить шаблон.");}
      },"Удалить шаблон: "+t.name));
    manage.append(actions);row.append(manage);items.append(row);
  }
  if(ts.length)body.append(items);details.append(sum,body);aside.append(details);
  details.open=ctx.templatesOpen??(d.defaultView.innerWidth>=1240);
  details.addEventListener("toggle",()=>{ctx.templatesOpen=details.open;});
  return aside;
}

function drawPlan(ctx){
  const host=ctx.host;if(!host)return;
  const {c,M,doc:d}=ctx,p=planOf(c),features=availableFeatures(ctx.features);host.replaceChildren();
  const head=el(d,"div","action-plan-head"),title=el(d,"div","action-plan-title");
  title.append(el(d,"h2","","Карта действий · ход "+p.turn),el(d,"p","muted","Спланируйте ход в своём порядке. Добавление и изменение шагов не тратят ресурсы и не бросают кубы."));
  const controls=el(d,"div","action-plan-controls");
  controls.append(button(d,"Следующий ход","primary",()=>resetPlan(ctx,true)),button(d,"Повторить на следующем","quiet",()=>resetPlan(ctx,true,true)),
    button(d,"Очистить карту","quiet",()=>resetPlan(ctx)));
  const cards=button(d,"Карточки персонажа","quiet",()=>openCardLibrary(ctx));cards.dataset.openCards="";controls.append(cards);
  head.append(title,controls);host.append(head);
  const state=el(d,"section","action-state"),stateHead=el(d,"div","action-state-summary");
  stateHead.append(el(d,"b","","Состояние и доступность"));
  const stateList=el(d,"div","action-state-list");
  for(const s of [...M.activeSet(c)].map(k=>M.conditions[k]?.[0]).filter(Boolean))stateList.append(el(d,"span","action-state-chip warning",s));
  if(c.exhaustion)stateList.append(el(d,"span","action-state-chip warning","Истощение "+c.exhaustion+"/6"));
  stateList.append(el(d,"span","action-state-chip","Скорость "+M.effectiveSpeed(c)+" фут."));
  if(typeof M.armorClass==="function")stateList.append(el(d,"span","action-state-chip","КД "+M.armorClass(c).total));
  const kit=M.activeLoadout?.(c);if(kit)stateList.append(el(d,"span","action-state-chip action-equipment-kit","Комплект: "+kit.name));
  if(c.concentration){
    const ref=M.concentrationRef?.(c)||"",spell=ref.startsWith("spell:")?c.spells.find(x=>M.spellKey?.(x)===ref.slice(6)):null;
    const label=spell?(spell.name+(spell.className?" · "+spell.className:"")):ref.startsWith("manual:")?ref.slice(7):c.concentration;
    stateList.append(el(d,"span","action-state-chip","Концентрация · "+label));
  }
  for(const e of list(c.effects).filter(x=>M.effectActive?.(x,c))){
    const duration=e.duration==="turn"?" · "+e.turns+" ход.":e.duration==="turnEnd"?(e.turns===0?" · до конца текущего хода":e.turns===1?" · до конца следующего хода":" · до конца через "+e.turns+" ход."):e.duration==="short"?" · до короткого отдыха":e.duration==="long"?" · до продолжительного отдыха":"";
    stateList.append(el(d,"span","action-state-chip",e.name+(e.source?" · "+e.source:"")+(e.concentrationRef?" · концентрация":"")+duration+(e.maxUses?" · "+(e.maxUses-e.used)+"/"+e.maxUses:"")));
  }
  stateHead.append(stateList);state.append(stateHead);
  const charge=el(d,"details","action-charge"),sum=el(d,"summary","","Ячейки, ресурсы и остатки");
  const values=el(d,"div","action-charge-list");
  for(const [i,row] of c.slots.entries())if(row.max>0)values.append(el(d,"span","action-state-chip",(i+1)+" ур. "+Math.max(0,row.max-row.used)+"/"+row.max));
  if(c.pact.max>0)values.append(el(d,"span","action-state-chip","Договор ("+c.pact.level+" ур.) "+Math.max(0,c.pact.max-c.pact.used)+"/"+c.pact.max));
  for(const row of c.resources)values.append(el(d,"span","action-state-chip",row.name+" "+Math.max(0,row.max-row.used)+"/"+row.max));
  if(!values.children.length)values.append(el(d,"span","muted tiny","Нет настроенных ячеек или ресурсов."));
  charge.append(sum,values);charge.open=!!ctx.chargeOpen;charge.addEventListener("toggle",()=>{ctx.chargeOpen=charge.open;});
  state.append(charge);host.append(state,drawQuick(ctx),drawMovement(ctx));
  const workspace=el(d,"div","action-workspace"),main=el(d,"div","action-plan-main");workspace.append(main,drawTemplates(ctx));host.append(workspace);
  const phasebar=el(d,"div","action-phases");phasebar.setAttribute("role","group");phasebar.setAttribute("aria-label","Фазы хода");
  const filterAll=button(d,"Все шаги · "+p.steps.filter(s=>s.status==="done").length+"/"+p.steps.length,"action-phase-all"+(ctx.filter==="all"?" active":""),()=>{ctx.filter="all";drawPlan(ctx);});filterAll.setAttribute("aria-pressed",String(ctx.filter==="all"));
  phasebar.append(filterAll);
  for(const [phase,name] of Object.entries(PHASES)){
    const row=el(d,"div","action-phase"+(ctx.filter===phase?" action-phase-selected":""));
    const steps=p.steps.filter(s=>s.phase===phase),count=steps.filter(s=>s.status==="done").length+"/"+steps.length,
      shortName={free:"Свободное",extra:"Доп. действие"}[phase]||name,
      chosen=button(d,shortName+" · "+count,"action-phase-filter",()=>{ctx.filter=ctx.filter===phase?"all":phase;drawPlan(ctx);},name+" · "+count);chosen.title=name;
    chosen.setAttribute("aria-pressed",String(ctx.filter===phase));row.append(chosen,button(d,"+","action-phase-add",()=>openEditor(ctx,null,phase),"Добавить: "+name));phasebar.append(row);
  }
  main.append(phasebar);
  const warn=warnings(c,M,p.steps);
  if(warn.length){const panel=el(d,"div","action-plan-warnings");panel.append(el(d,"b","","Проверьте план"));const ul=el(d,"ul");for(const w of warn)ul.append(el(d,"li","",w));panel.append(ul,el(d,"small","muted","Карта предупреждает, но не запрещает дополнительные действия, особенности и домашние правила."));main.append(panel);}
  const seq=el(d,"section","action-sequence"),seqHead=el(d,"div","action-sequence-head");
  seqHead.append(el(d,"h3","",ctx.filter==="all"?"Последовательность шагов":PHASES[ctx.filter]),button(d,"+ Шаг","primary",()=>openEditor(ctx,null,ctx.filter==="all"?"action":ctx.filter)));
  const live=el(d,"div","action-notice");live.setAttribute("role","status");live.textContent=ctx.notice||"";
  seq.append(seqHead,live);
  const shown=p.steps.filter(s=>ctx.filter==="all"||s.phase===ctx.filter);
  if(!shown.length)seq.append(el(d,"p","muted action-empty","Пока нет шагов. Выберите часть хода и добавьте действие из листа либо свой шаг."));
  const ol=el(d,"ol","action-step-list");ol.setAttribute("aria-label","Запланированный порядок");
  for(let i=0;i<shown.length;i++){
    const s=shown[i],entry=resolve(c,M,s,features),done=s.status==="done",row=el(d,"li","action-step"+(done?" action-step-done":""));
    row.dataset.planStep=s.id;
    const badge=el(d,"span","action-step-index",""+(p.steps.indexOf(s)+1));badge.setAttribute("aria-label","Позиция");
    const body=el(d,"div","action-step-body"),name=el(d,"div","action-step-name");
    name.append(el(d,"strong","",entry?.label||s.label||"Неназванный шаг"),el(d,"span","action-phase-tag",PHASES[s.phase]||PHASES.action));
    if(done)name.append(el(d,"span","action-done-tag","✓ Выполнен"));
    const info=el(d,"p","muted action-step-info",[KINDS[s.kind],s.target?"Цель: "+s.target:"",s.distance&&!movementStep(s)?s.distance+" фут.":"",s.kind==="resource"?"Расход: "+s.amount:"",s.kind==="spell"?slotLabel(s):"",s.kind==="attack"?({attack:"Бросок атаки",damage:"Урон",critical:"Критический урон",none:"Отметка вручную"}[s.roll]||"Бросок атаки"):s.kind==="spell"&&s.roll==="magic"?"Бросок атаки заклинанием":"",["ability","skill","save"].includes(s.kind)||s.kind==="attack"&&s.roll==="attack"||s.kind==="spell"&&s.roll==="magic"?modes[s.mode]:"",detailsFor(c,M,s,ctx.spellMeta,features)].filter(Boolean).join(" · "));
    body.append(name,info);
    if(s.kind==="feature"&&entry)body.append(featureDescription(d,entry.row));
    if(entry&&["feature","spell"].includes(s.kind))body.append(button(d,"Карточка","quiet action-step-card",()=>openCard(ctx,s.kind,s.ref,{phase:s.phase}),"Открыть карточку: "+entry.label));
    if(entry&&s.label&&s.label!==asText(entry.label,200))body.append(el(d,"small","muted","Текущее название в листе изменилось (было: "+s.label+")."));
    if(s.notes){const det=el(d,"details","action-step-notes");det.append(el(d,"summary","","Детали"),el(d,"p","",s.notes));body.append(det);}
    const why=done?"":blockedReason(c,M,s,ctx.spellMeta,features,ctx.featureState);if(why)body.append(el(d,"p","warning action-step-warning",why));
    const actions=el(d,"div","action-step-controls");
    const up=button(d,"↑","action-step-up",()=>doMove(ctx,s.id,-1),"Выше: "+currentLabel(c,M,s,features));
    const down=button(d,"↓","action-step-down",()=>doMove(ctx,s.id,1),"Ниже: "+currentLabel(c,M,s,features));
    up.dataset.disabled=String(i===0);down.dataset.disabled=String(i===shown.length-1);
    actions.append(up,down);
    if(!done)actions.append(button(d,"Изменить","quiet",()=>openEditor(ctx,s)));
    if(entry&&entry.available!==false&&favoriteKinds.has(s.kind)){const starred=isFavorite(c,s.kind,s.ref);
      const star=button(d,starred?"★":"☆","action-favorite",()=>{toggleFavorite(ctx,s.kind,s.ref);drawPlan(ctx);},"Избранное: "+entry.label);
      star.setAttribute("aria-pressed",String(starred));actions.append(star);
    }
    actions.append(button(d,"Копия","quiet",()=>{
      if(p.steps.length>=80){msg(ctx,"В карте может быть до 80 шагов.");return;}
      p.steps.splice(p.steps.indexOf(s)+1,0,{...s,id:uid(M),status:"planned"});ctx.save();drawPlan(ctx);
    }),button(d,"×","danger",()=>{
      if(done&&!d.defaultView.confirm("Удалить отметку выполненного шага? Игровые расходы и броски сохранятся."))return;
      p.steps=p.steps.filter(x=>x.id!==s.id);ctx.save();drawPlan(ctx);
    },"Удалить: "+currentLabel(c,M,s,features)));
    if(!done){const execute=button(d,needsExecution(c,M,s)?"Выполнить шаг":"Отметить выполненным","primary action-execute",()=>runStep(ctx,s));
      execute.dataset.disabled=String(!!why);if(why)execute.title=why;actions.append(execute);}
    row.append(badge,body,actions);ol.append(row);
  }
  seq.append(ol);main.append(seq);
  const favorites=el(d,"section","action-favorites action-plan-favorites");
  favoritesContent(ctx,favorites);main.append(favorites);setDisabled(host,ctx.busy);
}
function mount({root,character:c,view,save=()=>{},render,execute,command,spellMeta,features,featureState,M=root?.ownerDocument?.defaultView?.AlloriaCharacter}={}){
  if(!root?.ownerDocument||!c||!M)return;
  let ctx=contexts.get(root);
  if(!ctx||ctx.c.id!==c.id){ctx={filter:"all",chargeOpen:false,notice:"",busy:false,movementMode:"walk"};contexts.set(root,ctx);}
  Object.assign(ctx,{root,doc:root.ownerDocument,c,M,view,save,render,execute,command,spellMeta,features,featureState,
    host:view==="actions"?root.querySelector("[data-actions-view]"):null,
    favoritesHost:view==="combat"?root.querySelector("[data-favorites-view]"):null});
  if(ctx.host)drawPlan(ctx);
  if(ctx.favoritesHost)drawFavorites(ctx);
  ctx.editorRefresh?.();ctx.cardLibraryRefresh?.();
}
function openFeature(root,id){
  const ctx=contexts.get(root);if(!ctx||ctx.busy||!ctx.host)return false;
  const features=availableFeatures(ctx.features),e=entries(ctx.c,ctx.M,"feature",features).find(x=>x.ref===id);
  if(!e){msg(ctx,featureUnavailable(features,ctx.featureState));return false;}
  const b=ctx.M.featureBinding?.(ctx.c,id);openEditor(ctx,null,b?.phase||"action",{kind:"feature",ref:e.ref,label:e.label,useBinding:!!b});
  return true;
}
return {mount,openFeature,quickEntries,reactionTime,entries,resolve,makeStep,blockedReason,warnings,needsExecution,rollPreview,movementPreview,missingTemplateSteps};
});
