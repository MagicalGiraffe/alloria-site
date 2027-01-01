/* Alloria character sheet: local, edition-neutral editable rules model. */
(function(root,factory){const api=factory(typeof module==="object"&&module.exports&&typeof require==="function"?require("./character-harvest-model.js"):root.AlloriaHarvest);if(typeof module==="object"&&module.exports)module.exports=api;else root.AlloriaCharacter=api;})(typeof globalThis!=="undefined"?globalThis:this,(Harvest)=>{
"use strict";
const abilities={str:"Сила",dex:"Ловкость",con:"Телосложение",int:"Интеллект",wis:"Мудрость",cha:"Харизма"};
const skills={athletics:["Атлетика","str"],acrobatics:["Акробатика","dex"],sleight:["Ловкость рук","dex"],stealth:["Скрытность","dex"],arcana:["Магия","int"],history:["История","int"],investigation:["Анализ","int"],nature:["Природа","int"],religion:["Религия","int"],animal:["Уход за животными","wis"],insight:["Проницательность","wis"],medicine:["Медицина","wis"],perception:["Внимательность","wis"],survival:["Выживание","wis"],deception:["Обман","cha"],intimidation:["Запугивание","cha"],performance:["Выступление","cha"],persuasion:["Убеждение","cha"]};
const classes=["Варвар","Бард","Воин","Волшебник","Друид","Жрец","Изобретатель","Колдун","Монах","Паладин","Плут","Следопыт","Чародей"];
const defaults={"Варвар":12,"Бард":8,"Воин":10,"Волшебник":6,"Друид":8,"Жрец":8,"Изобретатель":8,"Колдун":8,"Монах":8,"Паладин":10,"Плут":8,"Следопыт":10,"Чародей":6};
const casterDefaults={"Бард":"cha","Волшебник":"int","Друид":"wis","Жрец":"wis","Изобретатель":"int","Колдун":"cha","Паладин":"cha","Следопыт":"wis","Чародей":"cha"};
const num=(x,lo=-999,hi=999,fallback=0)=> {if(x===""||x===null||x===undefined)return fallback;const n=Number(x);return Number.isFinite(n)?Math.min(hi,Math.max(lo,Math.trunc(n))):fallback;};
const SCHEMA=2;
const str=(v,max=Infinity)=>typeof v==="string"?(v.length>max?v.slice(0,max).replace(/[\uD800-\uDBFF]$/,""):v):"";
const ownSchema=v=>v===1||v===SCHEMA;
const bool=v=>v===true;
const obj=x=>x&&typeof x==="object"&&!Array.isArray(x)?x:{};
const arr=(x,n=200)=>Array.isArray(x)?x.slice(0,n):[];
const ability=(x,fallback="str")=>Object.hasOwn(abilities,x)?x:fallback;
const norm=x=>String(x??"").normalize("NFC").trim().toLowerCase().replace(/ё/g,"е");
const id=()=>globalThis.crypto?.randomUUID?.()??("char-"+Date.now()+"-"+Math.random().toString(36).slice(2));
const classRow=(name="",level=1)=>({name,subclass:"",level,die:defaults[name]??8,used:0,magic:casterDefaults[name]??"",spellAttackBonus:0,spellDcBonus:0});
const attackRow=()=>({uid:id(),name:"Новая атака",opportunity:false,ability:"str",proficient:true,attackBonus:0,damage:"1d6",damageMod:true,damageBonus:0,type:"",notes:""});
const resourceRow=()=>({uid:id(),name:"Новая способность",max:1,used:0,reset:"long",shortRecover:0,notes:""});
const paperKeys=["player","age","height","weight","eyes","skin","hair","traits","ideals","bonds","flaws","goals","allies","extraFeatures","treasure","combatNotes","note2","note3","note4","note5","note6"];
const blank=()=>({schema:SCHEMA,workshopLinks:[],classJournal:[],classResourceEvidence:[],optional:optionalRules(),grimoire:[],harvest:Harvest?Harvest.normalize(null):{version:1,draft:null,inventory:[]},alchemyInventory:[],alchemyProducts:[],alchemyRecipes:[],alchemyDraft:null,featureBindings:[],reactionSpent:false,playHudHidden:false,effects:[],favorites:[],actionPlan:{turn:1,steps:[]},actionTemplates:[],preparationSets:[],equipmentLoadouts:[],activeEquipmentLoadout:"",movement:blankMovement(),layout:{order:[],widths:{},folded:{}},richText:{},acEffects:[],preparedExtra:0,edition:"2014",sheetEdition:"",paper:Object.fromEntries(paperKeys.map(k=>[k,""])),activeConditions:[],lssExtra:null,unresolvedSpells:[],id:id(),name:"Новый персонаж",race:"",background:"",alignment:"",xp:0,portrait:"",classes:[classRow()],scores:Object.fromEntries(Object.keys(abilities).map(k=>[k,10])),pbBonus:0,saves:Object.fromEntries(Object.keys(abilities).map(k=>[k,{rank:0,bonus:0}])),skills:Object.fromEntries(Object.keys(skills).map(k=>[k,{rank:0,bonus:0}])),hp:{max:1,current:1,temp:0},ac:10,initiativeBonus:0,speed:30,passiveBonus:0,death:{success:0,fail:0},exhaustion:0,inspiration:false,concentration:"",concentrationKey:"",conditions:"",attacks:[],resources:[],slots:Array.from({length:9},()=>({max:0,used:0})),pact:{level:1,max:0,used:0},spells:[],features:"",feats:"",inventory:"",proficiencies:"",appearance:"",story:"",notes:"",money:{cp:0,sp:0,ep:0,gp:0,pp:0},log:[]});

// Catalog mechanics never replace manual features, ability scores, or resource rows.
// Only player-authored overrides are authoritative in a save; all other effects are
// recomputed against the exact available edition/class/subclass catalog entries.
const featureStateId=x=>typeof x==="string"&&x.length>0&&x.length<=512&&!/[\x00-\x1f\x7f]/.test(x);
function classJournal(value){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>3000)throw Error("Некорректный архив особенностей.");
 const used=new Set();
 return value.map(x=>{
  if(!x||!featureStateId(x.id)||used.has(x.id))throw Error("Повтор или отсутствие ID особенности.");
  used.add(x.id);const row={id:x.id};
  if(x.hidden===true)row.hidden=true;if(x.manual===true)row.manual=true;
  for(const k of ["title","text"])if(typeof x[k]==="string")row[k]=x[k];
  if(x.id.startsWith("spell-note:")&&row.text&&Array.isArray(x.style)){const clean=normalizeRichText({notes:x.style},{notes:row.text,attacks:[],spells:[],resources:[]},{}).notes;if(clean)row.style=clean;}
  for(const k of ["choices","spent"])if(x[k]!=null){
   if(!Array.isArray(x[k])||x[k].length>256)throw Error("Некорректная запись особенности.");
   const keys=new Set();row[k]=x[k].map(a=>{
    if(!Array.isArray(a)||a.length!==2||!featureStateId(a[0])||keys.has(a[0]))throw Error("Неоднозначная запись особенности.");
    keys.add(a[0]);if(k==="spent"){if(!Number.isSafeInteger(a[1])||a[1]<0||a[1]>9999)throw Error("Некорректный расход ресурса.");return [a[0],a[1]];}
    if(!Array.isArray(a[1])||a[1].length>100||!a[1].every(featureStateId)||new Set(a[1]).size!==a[1].length)throw Error("Некорректный выбор особенности.");return [a[0],a[1].slice()];
   });
  }return row;
 });
}
function editClassFeature(c,id,change){
 if(!featureStateId(id))throw Error("Нет ID особенности.");
 const next=classJournal(c.classJournal),row=next.find(x=>x.id===id)||{id};
 if(!next.includes(row))next.push(row);
 change(row);c.classJournal=classJournal(next.filter(r=>Object.keys(r).some(k=>k!=="id")));
}
// A compact resource snapshot is only a fallback when the feature catalog
// cannot load. It is not a second editable resource or a second spent counter.
// Scope, level, selected option and manual suppression are checked on each use.
function normalizeResourceEvidence(raw){
 if(!Array.isArray(raw)||raw.length>256)return [];
 const seen=new Set(),out=[],int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
 for(const x of raw){
  if(!x||!featureStateId(x.featureId)||!featureStateId(x.id)||!featureStateId(x.name)||!featureStateId(x.className)||!["2014","2024"].includes(x.edition)||!int(x.minLevel,1,20)||typeof x.ownerSubclass!=="string"||x.ownerSubclass.length>300||!["short","long","manual"].includes(x.reset))continue;
  const key=JSON.stringify([x.edition,x.featureId,x.id]);if(seen.has(key))continue;
  const q={id:x.id,featureId:x.featureId,kind:"resource",name:x.name,className:x.className,source:typeof x.source==="string"?x.source.slice(0,512):x.name,edition:x.edition,minLevel:x.minLevel,ownerSubclass:x.ownerSubclass,reset:x.reset};
  if(x.maxByAbility){const b=x.maxByAbility;if(!Object.hasOwn(abilities,b.key)||!int(b.min,0,20)||!int(b.add,-20,20))continue;q.maxByAbility={key:b.key,min:b.min,add:b.add};}
  else if(Array.isArray(x.maxByLevel)){if(x.maxByLevel.length!==20||!x.maxByLevel.every(v=>int(v,0,999)))continue;q.maxByLevel=x.maxByLevel.slice();}
  else if(int(x.max,0,999))q.max=x.max;else continue;
  if(int(x.shortRecover,1,999))q.shortRecover=x.shortRecover;
  for(const field of ["shortResetAtLevel","unlimitedAtLevel"])if(int(x[field],1,20)){q[field]=x[field];if(featureStateId(x[field+"FeatureId"]))q[field+"FeatureId"]=x[field+"FeatureId"];}
  if(Array.isArray(x.requiresChoice)&&x.requiresChoice.length===2&&x.requiresChoice.every(featureStateId))q.requiresChoice=x.requiresChoice.slice();
  if(typeof x.note==="string")q.note=x.note.slice(0,2000);
  seen.add(key);out.push(q);
 }
 return out;
}
function resourceOwnerLevel(c,g){
 const edit=c.classJournal?.find(x=>x.id===g.featureId);
 if(g.edition!==c.edition||edit?.manual||edit?.hidden||g.requiresChoice&&!edit?.choices?.find(x=>x[0]===g.requiresChoice[0])?.[1]?.includes(g.requiresChoice[1]))return 0;
 const levels=c.classes.filter(x=>classKey(x.name)===classKey(g.className)&&(!g.ownerSubclass||norm(x.subclass)===g.ownerSubclass)&&x.level>=g.minLevel).map(x=>x.level);
 return levels.length?Math.max(...levels):0;
}
function syncOfflineResources(c){
 const grants=normalizeResourceEvidence(c.classResourceEvidence).flatMap(g=>{const ownerLevel=resourceOwnerLevel(c,g);return ownerLevel?[{...g,ownerLevel}]:[];});
 const result={grants,spells:new Map(),special:[],unresolved:[],offline:true};classCache.set(c,result);return result;
}
const classCache=new WeakMap(),emptyGrants=Object.freeze([]);
const classResult=c=>classCache.get(c)||{grants:emptyGrants,spells:new Map(),unresolved:emptyGrants};
function featureChoice(def,ids){
 if(!Array.isArray(def.options)||!Array.isArray(ids)||new Set(ids).size!==ids.length)return false;
 return Number.isInteger(def.min)&&Number.isInteger(def.max)&&ids.length>=def.min&&ids.length<=def.max&&ids.every(id=>def.options.filter(o=>o.id===id).length===1);
}
function chooseFeature(c,featureId,def,ids){
 if(!featureChoice(def,ids))throw Error("Выберите допустимое число разных вариантов.");
 editClassFeature(c,featureId,r=>{r.choices=(r.choices||[]).filter(a=>a[0]!==def.id).concat([[def.id,ids.slice()]]);});
}
const grantModes=["alwaysPrepared","known","cantrip"];
function normalizedEvidence(list){
 if(!Array.isArray(list)||list.length>100)return [];
 return list.filter(a=>Array.isArray(a)&&a.length===6&&["2014","2024"].includes(a[0])&&featureStateId(a[1])&&Number.isInteger(a[2])&&a[2]>=1&&a[2]<=20&&typeof a[3]==="string"&&a[3].length<=300&&grantModes.includes(a[4])&&Array.isArray(a[5])&&a[5].length<=2&&a[5].every(p=>Array.isArray(p)&&p.length===2&&p.every(featureStateId))).map(a=>[...a.slice(0,5),a[5].map(p=>p.slice())]);
}
function offlineGrantMode(c,s){
 if(!s.autoClass)return "";
 const owners=c.classes.filter(x=>classKey(x.name)===classKey(s.className));
 if(!owners.length)return "inactiveGrant";
 // Old records have no class/subclass evidence. Preserve the last known
 // access until a catalog is available; the missing owner above is definitive.
 if(!s.grantEvidence?.length)return s.autoClass;
 const modes=[];
 for(const [edition,id,min,sub,mode,requirements] of s.grantEvidence){
  const edit=c.classJournal?.find(x=>x.id===id);
  if(edition!==c.edition||edit?.manual||edit?.hidden||!owners.some(x=>x.level>=min&&(!sub||norm(x.subclass)===sub)))continue;
  if(requirements.some(([k,v])=>!edit?.choices?.find(pair=>pair[0]===k)?.[1]?.includes(v)))continue;
  modes.push(mode);
 }
 return modes.includes("alwaysPrepared")?"alwaysPrepared":modes[0]||"inactiveGrant";
}
function classMechanics(c,entries,lookup){
 const grants=[],special=[],unresolved=[],spells=new Map(),evidence=new Map(),featureIds=new Set(),edits=new Map((c.classJournal||[]).map(e=>[e.id,e]));
 for(const e of entries){
  const f=e.f||{},edit=edits.get(f.id);if(!featureStateId(f.id)||featureIds.has(f.id)||edit?.hidden||edit?.manual)continue;featureIds.add(f.id);
  const items=[...(f.grants||[])];
  for(const choice of f.choices||[]){
   const selected=edit?.choices?.find(x=>x[0]===choice.id)?.[1];if(!featureChoice(choice,selected))continue;
   for(const option of choice.options)if(selected.includes(option.id))items.push(...(option.grants||[]).map(g=>({...g,requiresChoice:[choice.id,option.id]})));
  }
  function witness(key,g,mode,extra){
   const requirements=[g.requiresChoice,extra].filter(Boolean);
   const sub=e.subclassName?norm(e.ownerSubclass||e.subclassName):"";
   const record=[c.edition,f.id,Math.max(f.level||e.level||1,g.minLevel||1),sub,mode,requirements];
   const list=evidence.get(key)||[];list.push(record);evidence.set(key,list);
  }
  const grantIds=new Set();for(const g of items){
   if(!featureStateId(g?.id)||grantIds.has(g.id)||(g.minLevel??0)>e.ownerLevel)continue;
   grantIds.add(g.id);const row={...g,featureId:f.id,source:f.name,className:e.className,ownerLevel:e.ownerLevel};grants.push(row);
   if(g.kind==="cantripChoice"&&lookup){const id=edit?.choices?.find(x=>x[0]==="cantrip:"+g.id)?.[1]?.[0];if(id){const picked=lookup({id},{name:e.className,subclass:e.subclassName||""});if(picked&&picked.id===id&&picked.level===0&&classKey(picked.className)===classKey(e.className)){const spell={...picked,className:e.className};witness(spellKey(spell),g,"cantrip",["cantrip:"+g.id,id]);spells.set(spellKey(spell),{...row,mode:"cantrip",spell});}}}
   if(g.kind!=="spell"||!["alwaysPrepared","known","cantrip","specialAccess"].includes(g.mode)||!lookup)continue;
   const found=lookup({id:g.spellId,name:g.spellName,nameEn:g.spellNameEn},{name:e.className,subclass:e.subclassName||""});
   if(!found){unresolved.push(row);continue;}
   const spell={...found,className:e.className},key=spellKey(spell);
   if(g.mode==="specialAccess"){special.push({...row,spell});continue;}
   if(g.mode==="cantrip"&&spell.level!==0){unresolved.push(row);continue;}
   if(spell.level===0)row.mode="cantrip";
   witness(key,g,row.mode);
   const old=spells.get(key);
   if(!old||row.mode==="alwaysPrepared")spells.set(key,{...row,spell});
  }
 }
 c.classResourceEvidence=normalizeResourceEvidence(grants.filter(g=>g.kind==="resource").map(g=>{
  const e=entries.find(x=>x.f?.id===g.featureId);
  return {...g,edition:c.edition,minLevel:Math.max(e?.f?.level||1,g.minLevel||1),ownerSubclass:e?.subclassName?norm(e.ownerSubclass||e.subclassName):""};
 }));
 const dst={grants,spells,special,unresolved,owners:new Set(entries.filter(e=>e.f?.textMode==="full").map(e=>classKey(e.className)))};classCache.set(c,dst);
 if(lookup){
  // Remove only rows explicitly marked as automatically owned. A duplicate
  // manual row remains the same object with its notes/preparation preserved.
  const manual=c.spells.filter(s=>!s.autoClass),same=(a,b)=>(a.id===b.id||a.id==="hunters-mark"&&b.id==="hunter-s-mark"&&classKey(a.className)==="следопыт")&&classKey(a.className)===classKey(b.className);
  const derived=[],recalled=new Map();for(const [key,g] of spells){if(manual.some(s=>same(s,g.spell)))continue;
   if(manual.length+derived.length>=500){unresolved.push(g);continue;}
   const prior=c.spells.find(s=>s.autoClass&&spellKey(s)===key);
   const memo=!prior&&edits.get("spell-note:"+key);
   if(memo)recalled.set(key,memo);
   derived.push({...g.spell,prepared:false,alwaysPrepared:false,notes:prior?.notes??memo?.text??"",autoClass:g.mode,grantEvidence:evidence.get(key)||[]});
  }
  const before=c.spells,byKey=new Map(derived.map(s=>[spellKey(s),s])),next=[];
  for(const s of before){if(!s.autoClass){next.push(s);continue;}const key=spellKey(s),row=byKey.get(key);if(row){next.push(row);byKey.delete(key);}}
  next.push(...byKey.values());
  const keys=new Set(next.map(spellKey));
  for(let i=0;i<before.length;i++){const old=before[i],key=spellKey(old);if(old.autoClass&&old.notes&&!keys.has(key)){
    editClassFeature(c,"spell-note:"+key,r=>{r.text=old.notes;r.style=c.richText?.["spells."+i+".notes"]||[];});
  }}
  c.spells=next;
  // Rich text uses indexed note paths. Removing one generated spell must not
  // shift formatting onto a different, manually recorded spell.
  if(before.some((v,i)=>!next[i]||spellKey(v)!==spellKey(next[i]))){
   const positions=new Map(next.map((v,i)=>[spellKey(v),i])),moves=[];
   for(const [k,v] of Object.entries(c.richText||{})){const m=/^spells\.(\d+)\.notes$/.exec(k);if(m){delete c.richText[k];const old=before[+m[1]],i=old&&positions.get(spellKey(old));if(i!=null)moves.push(["spells."+i+".notes",v]);}}
   for(const [k,v] of moves)c.richText[k]=v;
  }
  if(recalled.size){for(const [i,s] of next.entries()){const r=recalled.get(spellKey(s));if(r?.style?.length)c.richText["spells."+i+".notes"]=r.style;}c.classJournal=c.classJournal.filter(r=>!r.id.startsWith("spell-note:")||!recalled.has(r.id.slice("spell-note:".length)));}

 }
 return dst;
}
// A class grant is evidence for access, not for substituting a same-English-name
// homebrew alternative. Keep import heuristics separate from grant resolution.
function grantSpellLookup(catalog,edition){
 const index=new Map(),add=(k,v)=>{if(!k)return;const rows=index.get(k)||[];rows.push(v);index.set(k,rows);};
 for(const card of catalog||[]){const profiles=spellAccess(card,"","",edition);if(!profiles.length)continue;
  const title=String(card.name||""),m=/^(.*?)\s*\[([^\]]+)\]\s*$/.exec(title),ru=spellToken(m?m[1]:title),en=spellToken(m?m[2]:"");
  const row={card,profiles,ru,en,alt:/\(alt\)|(?:^|-)alt$|^laserllama-/i.test(title+" "+card.id)||/\(alt\)/i.test(title)};add("id:"+norm(card.id),row);add("ru:"+ru,row);if(en)add("en:"+en,row);
 }
 return (q,owner)=>{let candidates=q.id?(index.get("id:"+norm(q.id))||[]):[];
  if(!q.id){const ru=spellToken(q.name),en=spellToken(q.nameEn),a=index.get("ru:"+ru)||[],b=en?(index.get("en:"+en)||[]):[];
   candidates=a.length&&b.length?a.filter(r=>b.includes(r)):a.length?a:b.filter(r=>!r.alt);
  }
  if(candidates.length!==1)return null;const {card,profiles}=candidates[0],specific=spellAccess(card,owner.name,owner.subclass||"",edition),lv=new Set((specific.length?specific:profiles).flatMap(p=>p.level).map(Number));
  return lv.size===1?{id:card.id,name:card.name,level:[...lv][0],className:specific.length?owner.name:"",notes:""}:null;
 };
}
function classSpellMode(c,s){const rows=classResult(c).spells;const found=rows.get(spellKey(s))||[...rows.values()].find(x=>x.spell.id===s.id&&classKey(x.spell.className)===classKey(s.className));
 return found?.mode||offlineGrantMode(c,s);}
function resourceUpgrade(c,g,field){
 const lv=g[field],ownerLevel=c&&classResult(c).offline?resourceOwnerLevel(c,g):g.ownerLevel;if(!Number.isInteger(lv)||ownerLevel<lv)return false;
 const fid=g[field+"FeatureId"],edit=c?.classJournal?.find(x=>x.id===fid);
 return !edit?.hidden&&!edit?.manual;
}
function classResourceMax(g,c){
 if(c&&classResult(c).offline&&!resourceOwnerLevel(c,g))return null;
 if(resourceUpgrade(c,g,"unlimitedAtLevel"))return Infinity;
 const formula=g.maxByAbility;
 const ownerLevel=c&&classResult(c).offline?resourceOwnerLevel(c,g):g.ownerLevel;
 let n=Array.isArray(g.maxByLevel)?g.maxByLevel[ownerLevel-1]:g.max;
 if(formula&&c&&Object.hasOwn(abilities,formula.key)&&Number.isInteger(formula.min)&&Number.isInteger(formula.add))n=Math.max(formula.min,mod(c,formula.key)+formula.add);
 return Number.isInteger(n)&&n>=0&&n<=999?n:null;
}
function classResourceReset(c,g){
 return resourceUpgrade(c,g,"shortResetAtLevel")?"short":g.reset;
}
function resourceSpent(c,g){return c.classJournal?.find(x=>x.id===g.featureId)?.spent?.find(x=>x[0]===g.id)?.[1]||0;}
function changeGrantResource(c,g,delta){
 const max=classResourceMax(g,c);
 if(!classResult(c).grants.includes(g)||g.kind!=="resource"||max==null||!Number.isSafeInteger(delta))throw Error("Ресурс сейчас недоступен.");
 const prev=resourceSpent(c,g);
 if(!delta||delta>0&&(max===Infinity||prev+delta>max)||delta<0&&!prev)return false;
 const n=Math.max(0,Math.min(9999,prev+delta));editClassFeature(c,g.featureId,r=>{r.spent=(r.spent||[]).filter(a=>a[0]!==g.id).concat([[g.id,n]]);});return true;
}
function classResourceRecovery(c,g,long){
 const n=resourceSpent(c,g),reset=classResourceReset(c,g);
 if(!n||classResourceMax(g,c)==null)return 0;
 if(long&&["short","long"].includes(reset))return n;
 if(!long&&reset==="short")return g.shortRecover?Math.min(n,g.shortRecover):n;
 if(!long&&reset==="long"&&g.shortRecover>0)return Math.min(n,g.shortRecover);
 return 0;
}
function restGrants(c,long){for(const g of classResult(c).grants)if(g.kind==="resource"){
 const n=classResourceRecovery(c,g,long);if(n)changeGrantResource(c,g,-n);
}}

function specialCasting(c,featureId,grantId,meta={}){
 const rules=classResult(c),g=rules.special?.find(x=>x.featureId===featureId&&x.id===grantId);
 if(!g||!Array.isArray(g.castCosts))return {choices:[],errors:["Режим применения уточняется вручную."]};
 // Consult the standard state/trauma restrictions against a temporary projection,
 // never insert a special spell into the learned/prepared repertoire.
 const spell={...g.spell,prepared:true,alwaysPrepared:true},temp={...c,spells:[spell]},v=castOptions(temp,spell,meta);
 if(v.errors.length||meta.concentration||meta.unknownProfile)return {choices:[],errors:v.errors.length?v.errors:["Нужна ручная проверка условий применения."]};
 const list=g.castCosts.includes("slot")?v.choices.filter(x=>x.kind==="slot"||x.kind==="pact"):[];
 const charge=rules.grants.find(x=>x.kind==="resource"&&x.featureId===g.resourceFeatureId&&x.id===g.resourceGrantId);
 if(g.castCosts.includes("wildShape")&&charge&&resourceSpent(c,charge)<classResourceMax(charge,c))list.push({kind:"wildShape",available:classResourceMax(charge,c)-resourceSpent(c,charge)});
 return {choices:list,charge,errors:[],g};
}
function spendSpecial(c,fid,gid,kind,index,meta){
 const v=specialCasting(c,fid,gid,meta),x=v.choices.find(x=>x.kind===kind&&(kind!=="slot"||x.index===index));
 if(!x)throw Error(v.errors[0]||"Этот способ сейчас недоступен.");
 if(x.kind==="slot")c.slots[x.index].used++;else if(x.kind==="pact")c.pact.used++;else if(!changeGrantResource(c,v.charge,1))throw Error("Ресурс закончился.");
 return v.g.spell.name+" · "+(x.kind==="wildShape"?v.charge.name:(x.kind==="pact"?"Магия договора":"Ячейка")+" "+x.level+" ур.");
}
function classRank(c,kind,k,base){return classResult(c).grants.filter(g=>g.kind===kind&&g.key===k&&[1,2].includes(g.rank)).reduce((n,g)=>Math.max(n,g.rank),base);}
function classSkillBonus(c,k){return classResult(c).grants.filter(g=>g.kind==="skillBonus"&&g.key===k&&(!g.checkAbility||skills[k]?.[1]===g.checkAbility)&&Object.hasOwn(abilities,g.abilityKey)).reduce((n,g)=>n+Math.max(Number.isInteger(g.min)?g.min:0,mod(c,g.abilityKey)),0);}
function classScore(c,k,v){for(const g of classResult(c).grants)if(g.kind==="ability"&&g.key===k&&Number.isInteger(g.value)&&g.value>0&&g.value<=10&&Number.isInteger(g.cap)&&g.cap<=30)v=Math.max(v,Math.min(v+g.value,g.cap));return v;}

function normalize(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||!ownSchema(raw.schema))throw Error("Неподдерживаемая версия листа. Исходные данные не изменены.");
 const c=blank(), r=raw, noteUids={attacks:new Set(),resources:new Set()}, noteRows={attacks:[],resources:[],spells:[]};
 // Each surviving indexed notes row records its source index. A filtered or
 // duplicate spell must never shift its formatting onto the next valid spell.
 const noteList=(key,limit,clean)=>{
  const rows=[],input=arr(r[key],limit),reserved=noteUids[key],counts=new Map();
  // A repeated source UID is ambiguous, including one in a truncated row.
  // Reserve every valid candidate first; conflicting rows all receive fresh
  // identities so saved references cannot silently point to the wrong row.
  const sourceUid=value=>typeof value==="string"&&value.length<=100&&!/[\s\x00-\x1f\x7f]/.test(value)?value:"";
  if(reserved){
   for(const raw of input){const uid=sourceUid(raw?.uid);if(uid){counts.set(uid,0);reserved.add(uid);}}
   for(const raw of Array.isArray(r[key])?r[key]:[]){const uid=sourceUid(raw?.uid);if(counts.has(uid))counts.set(uid,counts.get(uid)+1);}
  }
  input.forEach((raw,i)=>{const row=clean(obj(raw));if(row===null)return;if(reserved){const uid=sourceUid(raw?.uid);row.uid=counts.get(uid)===1?uid:stableUid("",reserved);}noteRows[key].push(i);rows.push(row);});
  return rows;
 };
 c.workshopLinks=[...new Set(arr(r.workshopLinks,1000).filter(x=>typeof x==='string'&&/^(?:item|feat):[a-z0-9]{8,64}$/.test(x)))];
 c.classJournal=classJournal(r.classJournal);c.classResourceEvidence=normalizeResourceEvidence(r.classResourceEvidence);c.optional=optionalRules(r.optional);c.id=str(r.id,100)||id();
 c.edition=r.edition==="2024"?"2024":"2014";c.sheetEdition=["2014","2024"].includes(r.sheetEdition)?r.sheetEdition:"";for(const k of paperKeys)c.paper[k]=str(obj(r.paper)[k]);
 if(Harvest)c.harvest=Harvest.normalize(r.harvest);else if(r.harvest&&(r.harvest.draft||r.harvest.inventory?.length))throw Error("Не загружен модуль разделки. Данные не изменены; перезагрузите страницу.");
 c.layout=normalizeLayout(r.layout);c.alchemyInventory=normalizeAlchemyInventory(r.alchemyInventory);c.alchemyProducts=normalizeAlchemyProducts(r.alchemyProducts);c.alchemyRecipes=normalizeAlchemyRecipes(r.alchemyRecipes);c.alchemyDraft=normalizeAlchemyDraft(r.alchemyDraft);
 c.featureBindings=normalizeFeatureBindings(r.featureBindings);c.reactionSpent=bool(r.reactionSpent);c.playHudHidden=bool(r.playHudHidden);
 c.effects=normalizeEffects(r.effects);c.favorites=normalizeFavorites(r.favorites);c.actionPlan=normalizeActionPlan(r.actionPlan);c.actionTemplates=normalizeActionTemplates(r.actionTemplates);c.preparationSets=normalizePreparationSets(r.preparationSets);c.equipmentLoadouts=normalizeEquipmentLoadouts(r.equipmentLoadouts);c.activeEquipmentLoadout=str(r.activeEquipmentLoadout,100);c.movement=normalizeMovement(r.movement);
 c.preparedExtra=num(r.preparedExtra,-99,99);
 const acId=rowIdAllocator(r.acEffects,100,true);c.acEffects=arr(r.acEffects,100).map(e=>{e=obj(e);return {id:acId(e.id),name:str(e.name),kind:["set","min","add"].includes(e.kind)?e.kind:"add",formula:str(String(e.formula??0),120),enabled:bool(e.enabled)};});
 c.activeConditions=[...new Set(arr(r.activeConditions,30).filter(x=>Object.hasOwn(conditions,x)))];
 c.lssExtra=r.lssExtra&&typeof r.lssExtra==="object"?JSON.parse(JSON.stringify(r.lssExtra)):null;
 c.unresolvedSpells=arr(r.unresolvedSpells,500).map(obj).map(x=>({id:str(x.id,200)||str(x.name,200),prepared:bool(x.prepared),name:str(x.name)})).filter(x=>x.id);

 for(const k of ["name","race","background","alignment","concentration","conditions","features","feats","inventory","proficiencies","appearance","story","notes"])c[k]=str(r[k]);
 c.name=c.name||"Без имени"; c.portrait=typeof r.portrait==="string"&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(r.portrait)&&r.portrait.length<=3500000?r.portrait:"";
 c.xp=num(r.xp,0,999999999); c.pbBonus=num(r.pbBonus,-20,20);
 let remaining=20;c.classes=[];
 for(const a of arr(r.classes,20)){if(remaining<=0)break;const x=obj(a),name=str(x.name),row=classRow(name,num(x.level,1,remaining,1));remaining-=row.level;row.subclass=str(x.subclass);row.die=[6,8,10,12].includes(Number(x.die))?Number(x.die):row.die;row.used=num(x.used,0,row.level);row.magic=x.magic===""?"":ability(x.magic,row.magic);row.spellAttackBonus=num(x.spellAttackBonus,-50,50);row.spellDcBonus=num(x.spellDcBonus,-50,50);c.classes.push(row);}
 if(!c.classes.length)c.classes=[classRow()];
 for(const k of Object.keys(abilities)){c.scores[k]=num(obj(r.scores)[k],1,30,10); const a=obj(obj(r.saves)[k]);c.saves[k]={rank:num(a.rank,0,2),bonus:num(a.bonus,-50,50)};}
 for(const k of Object.keys(skills)){const a=obj(obj(r.skills)[k]);c.skills[k]={rank:num(a.rank,0,2),bonus:num(a.bonus,-50,50)};}
 const hp=obj(r.hp);c.hp={max:num(hp.max,1,9999,1),current:0,temp:num(hp.temp,0,9999)};c.hp.current=num(hp.current,0,c.hp.max,c.hp.max);
 c.ac=num(r.ac,0,99,10);c.initiativeBonus=num(r.initiativeBonus,-50,50);c.speed=num(r.speed,0,999,30);c.passiveBonus=num(r.passiveBonus,-50,50);c.exhaustion=num(r.exhaustion,0,6);c.inspiration=bool(r.inspiration);
 c.death={success:num(obj(r.death).success,0,3),fail:num(obj(r.death).fail,0,3)};
 c.attacks=noteList("attacks",100,x=>{return {name:str(x.name),opportunity:bool(x.opportunity),ability:x.ability==="none"?"none":ability(x.ability),proficient:bool(x.proficient),attackBonus:num(x.attackBonus,-100,100),damage:str(x.damage,80)||"1d6",damageMod:bool(x.damageMod),damageBonus:num(x.damageBonus,-100,100),type:str(x.type,100),notes:str(x.notes)};});
 c.resources=noteList("resources",100,x=>{const max=num(x.max,0,999);return {name:str(x.name),max,used:num(x.used,0,max),reset:["short","long","manual"].includes(x.reset)?x.reset:"long",shortRecover:num(x.shortRecover,0,999),notes:str(x.notes)};});
 c.slots=Array.from({length:9},(_,i)=>{const x=obj(arr(r.slots,9)[i]),max=num(x.max,0,99);return {max,used:num(x.used,0,max)};});
 const p=obj(r.pact);c.pact={level:num(p.level,1,9,1),max:num(p.max,0,99),used:0};c.pact.used=num(p.used,0,c.pact.max);
 c.grimoire=r.grimoire===undefined?[]:grimoireCards(r.grimoire);
 const seen=new Set();c.spells=noteList("spells",500,x=>{const row={id:str(x.id,200),name:str(x.name),level:num(x.level,0,9),prepared:bool(x.prepared),alwaysPrepared:bool(x.alwaysPrepared),className:str(x.className),notes:str(x.notes)};
 if(grantModes.includes(x.autoClass)){row.autoClass=x.autoClass;const evidence=normalizedEvidence(x.grantEvidence);if(evidence.length)row.grantEvidence=evidence;}
 const key=spellKey(row);if(!row.id||!row.name||seen.has(key))return null;seen.add(key);return row;});
 for(const k of Object.keys(c.money))c.money[k]=num(obj(r.money)[k],0,999999999);
 c.concentrationKey=typeof r.concentrationKey==="string"&&validConcentrationSpell(c,c.concentration,r.concentrationKey)?r.concentrationKey:!Object.hasOwn(r,"concentrationKey")?uniqueConcentrationSpell(c,c.concentration):"";
 c.hp.current=Math.min(c.hp.current,effectiveMaxHP(c));syncConcentration(c);
 c.log=arr(r.log,50).map(y=>{const x=obj(y),entry={label:str(x.label),detail:str(x.detail),time:str(x.time,50)};return x.kind==="cast"?{kind:"cast",...entry}:{...entry,...(x.naturalOne===true?{naturalOne:true}:{}),total:num(x.total,-999999,999999)};});
 c.richText=normalizeRichText(r.richText,c,noteRows);
 return c;
}

function stableUid(value,seen){let uid=str(value,100);if(!uid||/[\s\x00-\x1f\x7f]/.test(uid)||seen.has(uid)){do{uid=id();}while(seen.has(uid));}seen.add(uid);return uid;}
// URI escaping keeps the class-qualified identity unambiguous in DOM/data attributes.
// Replace isolated UTF-16 surrogates from malformed imports before encoding.
const uriKey=x=>encodeURIComponent(String(x??"").replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g,v=>v.length===2?v:"\uFFFD"));
const spellKey=s=>uriKey(s?.id)+"/"+uriKey(norm(s?.className));
// Grimoire cards are local to a single sheet. Their opaque IDs never derive from a title
// or overlap official catalog slugs. Import is an additive transaction, not a restore.
const GRIMOIRE_LIMIT=150, GRIMOIRE_ID=/^grimoire:[A-Za-z0-9_-]{1,100}$/;
const grimoireFields={name:200,school:100,castingTime:150,range:150,components:300,duration:200,description:6000,rolls:250};
const bookText=(v,limit,preserve=false)=>{if(v===undefined)return "";if(typeof v!=="string"||v.length>limit)throw Error("Некорректное или слишком длинное текстовое поле.");return preserve?v:v.trim();};
const bookBool=v=>{if(v!==undefined&&typeof v!=="boolean")throw Error("Некорректное логическое поле.");return v===true;};
const bookInt=(v,lo,hi)=>{if(!Number.isInteger(v)||v<lo||v>hi)throw Error("Некорректный уровень заклинания.");return v;};
const bookObject=v=>{if(!v||Array.isArray(v)||typeof v!=="object")throw Error("Ожидалась запись заклинания.");return v;};
const bookId=()=>"grimoire:"+id();
function grimoireCard(raw){
 const r=bookObject(raw),card={id:r.id};
 if(typeof r.id!=="string"||!GRIMOIRE_ID.test(r.id))throw Error("Некорректный идентификатор авторского заклинания.");
 for(const [key,limit] of Object.entries(grimoireFields))card[key]=bookText(r[key],limit);
 if(!card.name)throw Error("Введите название заклинания.");
 if(!["2014","2024","both"].includes(r.edition))throw Error("Неизвестная редакция заклинания.");
 if(r.collisionOf!==undefined){if(typeof r.collisionOf!=="string"||!GRIMOIRE_ID.test(r.collisionOf))throw Error("Некорректная ссылка импортированной версии.");card.collisionOf=r.collisionOf;}
 card.edition=r.edition;card.level=bookInt(r.level,0,9);card.concentration=bookBool(r.concentration);card.ritual=bookBool(r.ritual);
 return card;
}
function grimoireCards(raw){
 if(!Array.isArray(raw)||raw.length>GRIMOIRE_LIMIT)throw Error("Не больше "+GRIMOIRE_LIMIT+" авторских заклинаний на лист.");
 const cards=raw.map(grimoireCard);if(new Set(cards.map(s=>s.id)).size!==cards.length)throw Error("В гримуаре повторяется идентификатор карточки.");return cards;
}
function putGrimoire(c,raw,editId=""){
 if(editId&&!c.grimoire.some(s=>s.id===editId))throw Error("Исходная карточка не найдена.");
 const existing=c.grimoire.find(s=>s.id===editId);const card=grimoireCard({...raw,...(existing?.collisionOf?{collisionOf:existing.collisionOf}:{}),id:editId||bookId()});
 if(!editId){if(c.grimoire.length>=GRIMOIRE_LIMIT)throw Error("Гримуар заполнен.");c.grimoire.push(card);}
 else {c.grimoire=c.grimoire.map(s=>s.id===editId?card:s);for(const row of c.spells)if(row.id===editId){row.name=card.name;row.level=card.level;}}
 return card;
}
function learnGrimoire(c,cardId,className=""){
 const card=c.grimoire.find(s=>s.id===cardId);if(!card)throw Error("Карточка не найдена.");
 if(card.edition!=="both"&&card.edition!==c.edition)throw Error("Карточка для другой редакции. Измените редакцию карточки, если это домашнее правило.");
 if(className&&!c.classes.some(x=>x.name===className))throw Error("Выберите класс этого персонажа.");
 const row=newSpell(c,{id:card.id,name:card.name,level:card.level,className,alwaysPrepared:false,notes:""});
 if(c.spells.some(x=>spellKey(x)===spellKey(row)))return false;
 if(c.spells.length>=500)throw Error("Список заклинаний заполнен.");c.spells.push(row);return true;
}
function forgetGrimoire(c,cardId){
 if(c.spells.some(s=>s.id===cardId))throw Error("Сначала уберите заклинание из списка персонажа. Это сохранит ваши заметки до явного удаления.");
 const i=c.grimoire.findIndex(s=>s.id===cardId);if(i<0)return false;c.grimoire.splice(i,1);return true;
}
function bookRow(raw){
 const r=bookObject(raw),s={id:bookText(r.id,200),name:bookText(r.name,300),level:bookInt(r.level,0,9),className:bookText(r.className,100),prepared:bookBool(r.prepared),alwaysPrepared:bookBool(r.alwaysPrepared),notes:bookText(r.notes,1000,true)};
 if(!s.id||!s.name)throw Error("Заклинание без идентификатора или названия.");return s;
}
// The workshop can propose content; the sheet owns validation, IPC and the single durable write.
// No URL-provided content is executed. Do not parse prose as a bonus or grant.
function acceptWorkshop(c,p,className=''){
 if(p?.version!==1||!['item','feat','spell'].includes(p.kind)||typeof p.id!=='string'||!/^[a-z0-9]{8,64}$/i.test(p.id)||typeof p.name!=='string'||!p.name.trim())throw Error('Неверный формат материала Мастерской.');
 const k=p.kind+':'+p.id.toLowerCase(),seen=c.workshopLinks||[];
 if(p.kind==='spell'){
  if(p.edition!==c.edition||p.spell?.edition!==p.edition)throw Error('Редакции заклинания и персонажа различаются. Карточка не изменена.');
  const sid='grimoire:ws-'+p.id.toLowerCase(),incoming=grimoireCard({...p.spell,id:sid});
  const signature=x=>JSON.stringify({...grimoireCard(x),id:'',collisionOf:undefined});
  let card=c.grimoire.find(x=>x.id===sid);
  if(card&&signature(card)!==signature(incoming))throw Error('Версия карточки в гримуаре уже отличается. Исходная сохранена: отредактируйте её вручную.');
  card=card||c.grimoire.find(x=>signature(x)===signature(incoming));
  const scratch={...c,grimoire:[...c.grimoire],spells:[...c.spells]};
  if(!card){if(scratch.grimoire.length>=GRIMOIRE_LIMIT)throw Error('Гримуар заполнен.');card=incoming;scratch.grimoire.push(card);}
  const learned=learnGrimoire(scratch,card.id,className);
  if(!learned&&scratch.grimoire.length===c.grimoire.length)return false;
  c.grimoire=scratch.grimoire;c.spells=scratch.spells;return true;
 }
 if(typeof p.text!=='string'||!p.text.trim()||p.text.length>1000000)throw Error('Неверный или слишком большой текст материала.');
 if(seen.includes(k))return false;
 if(seen.length>=1000)throw Error('Достигнут лимит связанных материалов.');
 const field=p.kind==='item'?'inventory':'feats';
 c[field]=(c[field]?c[field]+'\n\n':'')+p.text;
 c.workshopLinks=[...seen,k];return true;
}
function bookUnknown(raw){const r=bookObject(raw),x={id:bookText(r.id,200),name:bookText(r.name,300),prepared:bookBool(r.prepared)};if(!x.id)throw Error("Нет идентификатора у несопоставленного заклинания.");return x;}
function exportGrimoire(c){return {format:"alloria-spell-grimoire",version:1,grimoire:c.grimoire.map(s=>({...s})),spells:c.spells.map(bookRow),unresolvedSpells:c.unresolvedSpells.map(bookUnknown)};}
function importGrimoire(c,raw){
 const r=bookObject(raw);if(r.format!=="alloria-spell-grimoire"||r.version!==1)throw Error("Это не JSON гримуара Аллории версии 1.");
 const incoming=grimoireCards(r.grimoire);
 const list=(a,clean)=>{if(!Array.isArray(a)||a.length>500)throw Error("Некорректный список заклинаний (максимум 500).");return a.map(clean);};
 const rows=list(r.spells,bookRow),unknown=list(r.unresolvedSpells,bookUnknown);
 const cards=[...c.grimoire],spells=[...c.spells],unresolved=[...c.unresolvedSpells],byId=new Map(cards.map(x=>[x.id,x])),keyed=new Set(spells.map(spellKey)),remap=new Map();
 // Conflicting card content is preserved under a new ID. Only look for an exact
 // content match after a real ID collision: distinct author creations may have identical names.
 const signature=x=>JSON.stringify({...grimoireCard(x),id:"",collisionOf:undefined});
 const reserved=new Set(incoming.map(x=>x.id));
 for(const card of incoming){let target=byId.get(card.id);if(target&&signature(target)!==signature(card)){
   target=cards.find(o=>o.collisionOf===card.id&&signature(o)===signature(card));if(!target){let fresh;do{fresh=bookId();}while(byId.has(fresh)||reserved.has(fresh));target={...card,id:fresh,collisionOf:card.id};}
  }else if(!target)target=card;
  remap.set(card.id,target);if(!byId.has(target.id)){cards.push(target);byId.set(target.id,target);}
 }
 for(const s of rows){
  if(s.id.startsWith("grimoire:")){const card=remap.get(s.id);if(!card)throw Error("В файле нет авторской карточки для заклинания в листе.");s.id=card.id;s.name=card.name;s.level=card.level;}
  const key=spellKey(s);if(keyed.has(key))continue;keyed.add(key);spells.push(s);
 }
 const unknownKey=x=>JSON.stringify([x.id,x.name||""]),unknownSeen=new Set(unresolved.map(unknownKey));
 for(const x of unknown){const key=unknownKey(x);if(!unknownSeen.has(key)){unknownSeen.add(key);unresolved.push(x);}}
 if(cards.length>GRIMOIRE_LIMIT||spells.length>500||unresolved.length>500)throw Error("Импорт превысит размер листа. Ничего не изменено.");
 const delta={cards:cards.length-c.grimoire.length,spells:spells.length-c.spells.length,unresolved:unresolved.length-c.unresolvedSpells.length};
 c.grimoire=cards;c.spells=spells;c.unresolvedSpells=unresolved;return delta;
}

const plannedKinds=["attack","spell","resource","feature","ability","skill","save","common","custom"];
function normalizeActionPlan(raw){
 const x=obj(raw),seen=new Set(),choice=(v,values,fallback)=>values.includes(v)?v:fallback;
 return {turn:num(x.turn,1,999999,1),steps:arr(x.steps,80).map(obj).map(a=>({
 id:stableUid(a.id,seen),phase:choice(a.phase,["action","bonus","free","movement","reaction","extra"],"action"),
 kind:choice(a.kind,plannedKinds,"custom"),...(a.kind==="feature"&&a.useBinding===true?{useBinding:true}:{}),ref:str(a.ref,3000),resourceRef:str(a.resourceRef,100),source:str(a.source),label:str(a.label),target:str(a.target),
 mode:choice(a.mode,["normal","adv","dis"],"normal"),roll:choice(a.roll,["attack","damage","critical","magic","none"],"none"),
 slot:choice(a.slot,["none","pact","ritual","free","1","2","3","4","5","6","7","8","9"],"none"),
 amount:num(a.amount,0,999,a.kind==="feature"?0:1),distance:num(a.distance,0,9999),movementMode:choice(a.movementMode,["walk","fly","swim","climb","burrow"],"walk"),terrainMultiplier:num(a.terrainMultiplier,1,3,1),movementOverride:bool(a.movementOverride),notes:str(a.notes),status:choice(a.status,["planned","done"],"planned")
 }))};
}
// An explicit per-character rule, never inferred from a feature name or prose.
// Store only stable row references. The UI supplies the current, already
// class/subclass/level/edition-filtered catalog on every save, preview and use.
const bindingPhases=["action","bonus","reaction","free","movement","extra"],BINDING_LIMIT=500;
const bindingId=(v,n)=>typeof v==="string"&&v.trim().length>0&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v);
function bindingFeature(c,ref,available){
 if(!bindingId(ref,3000)||!Array.isArray(available))return null;
 const matches=available.filter(f=>f?.id===ref);
 if(matches.length!==1)return null;const f=matches[0];
 if(f.edition!==c.edition||!Number.isInteger(f.level)||f.level<1||f.level>20||!bindingId(f.className,200))return null;
 // Each optional owner records the raw class/subclass name used by the catalog
 // resolver (which knows imported aliases). Never let a cached row survive a
 // class, subclass, edition or per-class level change merely by matching its id.
 const owners=Array.isArray(f.owners)?f.owners:[{name:f.className,subclass:f.subclassName||""}];
 const subKey=v=>norm(v).replace(/[‐‑‒–—−]/g,"-").replace(/\s+/g," ");
 return owners.some(o=>bindingId(o?.name,200)&&(!f.subclassName||bindingId(o.subclass,200))&&
   c.classes.some(row=>classKey(row.name)===classKey(o.name)&&row.level>=f.level&&(!f.subclassName||subKey(row.subclass)===subKey(o.subclass))))?f:null;
}
function bindingConfig(f,raw){
 const x=obj(raw),ids=x.effectIds??[],resource=x.resourceRef??"",phase=x.phase??"action",amount=x.amount??(resource?1:0);
 if(!bindingId(f,3000)||!bindingPhases.includes(phase)||resource!==""&&!bindingId(resource,100)||
    !Number.isInteger(amount)||amount<(resource?1:0)||amount>(resource?999:0)||
    !Array.isArray(ids)||ids.length>100||ids.some(v=>!bindingId(v,100)))return null;
 return {featureRef:f,resourceRef:resource,amount,phase,effectIds:[...new Set(ids)]};
}
function normalizedTiming(x,ids){
 if(x===undefined)return [];if(!Array.isArray(x)||x.length>100)return null;
 const out=[],seen=new Set();for(const t of x){
  if(!t||!ids.includes(t.id)||seen.has(t.id)||!["turn","turnEnd"].includes(t.duration)||
     !Number.isInteger(t.turns)||t.turns<(t.duration==="turn"?1:0)||t.turns>999)return null;
  out.push({id:t.id,duration:t.duration,turns:t.turns});seen.add(t.id);
 }return out;
}
function normalizeFeatureBindings(raw){
 const input=Array.isArray(raw)?raw:[],first=input.slice(0,BINDING_LIMIT),counts=new Map(first.map(x=>[x?.featureRef,0]));
 for(const row of input)if(counts.has(row?.featureRef))counts.set(row?.featureRef,counts.get(row?.featureRef)+1);
 const result=[];for(const x of first){
  const cfg=bindingConfig(x?.featureRef,x);if(!cfg||counts.get(cfg.featureRef)!==1)continue;
  const effectTiming=normalizedTiming(x.effectTiming,cfg.effectIds);if(effectTiming)result.push({...cfg,effectTiming});
 }return result;
}
function featureBinding(c,featureRef){
 const rows=(c.featureBindings||[]).filter(row=>row.featureRef===featureRef);return rows.length===1?rows[0]:null;
}
function bindingMember(rows,key,ref){const matches=rows.filter(x=>x[key]===ref);return matches.length===1?matches[0]:null;}
function saveFeatureBinding(c,featureRef,config,available){
 if(!bindingFeature(c,featureRef,available))throw Error("Способность недоступна для этого персонажа или справочник не загружен.");
 const cfg=bindingConfig(featureRef,config);if(!cfg)throw Error("Проверьте часть хода, расход и ссылки на эффекты.");
 const rows=c.featureBindings||[],former=featureBinding(c,featureRef);
 if(!former&&rows.some(x=>x.featureRef===featureRef))throw Error("Привязка неоднозначна; удалите её и настройте заново.");
 if(!former&&rows.length>=BINDING_LIMIT)throw Error("Допустимо до 500 привязок способностей.");
 if(cfg.resourceRef&&!bindingMember(c.resources,"uid",cfg.resourceRef))throw Error("Выбранный ресурс отсутствует или неоднозначен.");
 const effectTiming=[];
 for(const id of cfg.effectIds){
  const e=bindingMember(c.effects,"id",id);if(!e)throw Error("Выбранный эффект отсутствует или неоднозначен.");
  if(effectError(e))throw Error("Проверьте настройки эффекта «"+e.name+"».");
  if(e.duration==="turn"||e.duration==="turnEnd"){
   // Preserve the saved starting duration while the live counter counts down.
   const prev=former?.effectTiming?.find(t=>t.id===id&&t.duration===e.duration);
   const turns=prev?prev.turns:e.turns;
   if(!Number.isInteger(turns)||turns<(e.duration==="turn"?1:0)||turns>999)throw Error("Задайте исходное число ходов у эффекта «"+e.name+"».");
   effectTiming.push({id,duration:e.duration,turns});
  }
 }
 const rule={...cfg,effectTiming};
 if(former)rows[rows.indexOf(former)]=rule;else(c.featureBindings||(c.featureBindings=[])).push(rule);
 return rule;
}
function deleteFeatureBinding(c,featureRef){
 const rows=c.featureBindings||[],keep=rows.filter(b=>b.featureRef!==featureRef);if(keep.length===rows.length)return false;
 c.featureBindings=keep;return true;
}
function previewFeatureBinding(c,featureRef,available){
 const binding=featureBinding(c,featureRef),effects=[];let resource=null;
 const result=reason=>({ok:!reason,reason,binding,resource,effects});
 if(!bindingFeature(c,featureRef,available))return result("Способность недоступна для текущего класса, подкласса, уровня и редакции.");
 if(!binding)return result("Привязка отсутствует или неоднозначна. Настройте её заново.");
 if(!bindingConfig(featureRef,binding)||!normalizedTiming(binding.effectTiming,binding.effectIds))return result("Привязка повреждена. Настройте её заново.");
 if(dead(c)||incapacitated(c)&&["action","bonus","reaction","extra"].includes(binding.phase))return result("Текущее состояние не позволяет применить способность.");
 if(binding.resourceRef){
  resource=bindingMember(c.resources,"uid",binding.resourceRef);
  if(!resource)return result("Связанный ресурс отсутствует или неоднозначен.");
  if(resource.max-resource.used<binding.amount)return result("Не хватает зарядов ресурса «"+resource.name+"».");
 }
 for(const id of binding.effectIds){
  const e=bindingMember(c.effects,"id",id);if(!e)return result("Связанный эффект отсутствует или неоднозначен.");
  if(effectError(e))return result("Некорректный связанный эффект «"+e.name+"».");
  if(!generalEffectAvailable(c,e))return result("Для эффекта «"+e.name+"» нужен другой комплект.");
  if(e.concentrationRef&&(concentrationUnavailable(c)||concentrationRef(c)!==e.concentrationRef))return result("Для эффекта «"+e.name+"» нужна соответствующая концентрация.");
  const timing=binding.effectTiming?.find(t=>t.id===id);
  if((timing?.duration||"")!==(["turn","turnEnd"].includes(e.duration)?e.duration:""))return result("Срок эффекта «"+e.name+"» изменился. Сохраните привязку заново.");
  effects.push(e);
 }
 return result("");
}
function useFeatureBinding(c,featureRef,available){
 // Complete every check before debiting or touching the first bound effect.
 const p=previewFeatureBinding(c,featureRef,available);if(!p.ok)throw Error(p.reason);
 if(p.resource)p.resource.used+=p.binding.amount;
 for(const e of p.effects){e.enabled=true;if(e.maxUses>0)e.used=0;
  const start=p.binding.effectTiming?.find(t=>t.id===e.id);if(start)e.turns=start.turns;
 }return p;
}
// One reaction until the start of this character's next turn. Merely choosing
// a reaction or opening its confirmation dialog never spends it.
function reactionReason(c){
 return dead(c)||incapacitated(c)?"Персонаж не может использовать реакцию в этом состоянии.":c.reactionSpent?"Реакция уже использована до начала следующего хода.":"";
}
function spendReaction(c){
 const why=reactionReason(c);if(why)throw Error(why);c.reactionSpent=true;return true;
}

// Inventory stores plain-text ingredient snapshots, so an imported/offline sheet
// keeps its carried cards even without loading today's catalogue. No raw HTML.
function normalizeAlchemyProducts(raw){
 // Twenty 1000-character narrative effects plus separators/mishap text; an
 // adjusted product keeps its suffix even for a 300-character recipe name.
 const rows=[],seen=new Set();for(const x of arr(raw,500)){
  const uid=str(x?.id,200),name=str(x?.name),quantity=num(x?.quantity,0,9999,0);
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,199}$/.test(uid)||seen.has(uid)||!name.trim()||!quantity)continue;
  seen.add(uid);rows.push({id:uid,name,quantity,effect:str(x.effect),recipe:str(x.recipe)});
 }return rows;
}
function normalizeAlchemyInventory(raw){
 const input=arr(raw,1000),rows=new Map(),groups=new Map();
 const valid=k=>typeof k==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,199}$/.test(k);
 // Only a malformed/imported collision needs an extra local stack key.
 // Preserve the original card identity for exact known recipes and exports.
 const reserved=new Set(input.map(x=>x?.id).filter(valid));let suffix=0;
 for(const x of input){
  const key=str(x?.id,200),name=str(x?.name);
  if(!valid(key)||!name.trim())continue;
  const quantity=num(x.quantity,0,9999,0);if(!quantity)continue;
  const sourceCardId=valid(x.sourceCardId)&&x.sourceCardId!==key?x.sourceCardId:key;
  const price=typeof x.priceGp==="number"&&Number.isFinite(x.priceGp)&&x.priceGp>=0&&x.priceGp<=999999999?x.priceGp:null;
  const card={id:key,...(sourceCardId===key?{}:{sourceCardId}),name,quantity,biomes:[...new Set(arr(x.biomes,50).filter(v=>typeof v==="string"&&/^[a-z0-9-]{1,60}$/.test(v)))],
   special:bool(x.special),type:str(x.type,100),rarity:str(x.rarity,100),role:str(x.role,100),school:str(x.school,300),
   modifier:typeof x.modifier==="number"&&Number.isFinite(x.modifier)?x.modifier:str(x.modifier,1000),
   priceGp:price,description:str(x.description),location:str(x.location),sourcePage:num(x.sourcePage,0,9999),sourceSlot:num(x.sourceSlot,0,100),sourceNumber:num(x.sourceNumber,0,9999)};
  const variants=groups.get(sourceCardId);let signature;
  if(variants){
   if(!variants.byIdentity)variants.byIdentity=new Map([[alchemyCardIdentity(variants.first),variants.first]]);
   signature=alchemyCardIdentity(card);const same=variants.byIdentity.get(signature);
   if(same){same.quantity=Math.min(9999,same.quantity+quantity);continue;}
  }
  if(rows.size>=500)continue;
  if(rows.has(key)){
   let local;do{local="alch-variant-"+(++suffix);}while(reserved.has(local)||rows.has(local));
   card.id=local;card.sourceCardId=sourceCardId;
  }
  rows.set(card.id,card);
  if(variants)variants.byIdentity.set(signature,card);else groups.set(sourceCardId,{first:card});
 }
 return [...rows.values()];
}
// Stored knowledge describes the original agreed mixture, not equipment, rolls,
// or the brewed product. Snapshot comparisons never substitute a different card.
const alchemyRecipeLimit=200;
function alchemyCardIdentity(x){
 return JSON.stringify([x.sourceCardId||x.id,x.name,x.type,x.role,x.rarity,x.modifier,x.priceGp??null,x.description||"",x.location||"",x.school||"",x.special===true,x.sourceNumber||0,x.sourcePage||0,x.sourceSlot||0,[...(Array.isArray(x.biomes)?x.biomes:[])].sort()]);
}
function alchemyRecipeIdentity(items,effects){
 // Local stack keys may differ after importing colliding IDs. Resolve effect
 // support against the exact ingredient snapshot; order and favorite are not identity.
 const ordered=items.map(x=>[x.id,JSON.stringify([alchemyCardIdentity(x),x.quantity])]).sort((a,b)=>a[1]<b[1]?-1:a[1]>b[1]?1:0);
 const index=new Map(ordered.map(([id],i)=>[id,i]));
 return JSON.stringify([ordered.map(x=>x[1]),effects.map(e=>JSON.stringify([index.get(e.ingredientId),e.rarity,e.description])).sort()]);
}
function normalizeAlchemyRecipe(x){
 const key=v=>typeof v==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,199}$/.test(v);
 const text=(v,n)=>typeof v==="string"&&v.length<=n&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);
 const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
 const ranks=["common","uncommon","rare","very-rare","legendary"];
 if(!x||!key(x.id)||!text(x.name,300)||!x.name.trim()||!Array.isArray(x.items)||x.items.length<3||x.items.length>6||
  !Array.isArray(x.effects)||!x.effects.length||x.effects.length>20)return null;
 const ids=new Set(),roles={base:0,catalyst:0,stabilizer:0,modifier:0};
 for(const c of x.items){
  if(!c||!key(c.id)||(c.sourceCardId!==undefined&&!key(c.sourceCardId))||ids.has(c.id)||!text(c.name,300)||!c.name.trim()||!Object.hasOwn(roles,c.role)||
   !ranks.includes(c.rarity)||!["plant","fungus","mineral","animal","magical"].includes(c.type)||!integer(c.modifier,-100,100)||!integer(c.quantity,1,5)||
   (c.role==="base"&&c.quantity!==1)||(c.priceGp!=null&&(!Number.isFinite(c.priceGp)||c.priceGp<0||c.priceGp>999999999))||
   (c.special!==undefined&&typeof c.special!=="boolean")||(c.biomes!==undefined&&(!Array.isArray(c.biomes)||c.biomes.length>50||new Set(c.biomes).size!==c.biomes.length||c.biomes.some(b=>typeof b!=="string"||!/^[a-z0-9-]{1,60}$/.test(b))))||
   [["description",10000],["location",1000],["school",300]].some(([k,max])=>c[k]!==undefined&&!text(c[k],max))||
   [["sourcePage",9999],["sourceNumber",9999],["sourceSlot",100]].some(([k,max])=>c[k]!==undefined&&!integer(c[k],0,max)))return null;
  ids.add(c.id);roles[c.role]++;
 }
 if(roles.base!==1||roles.catalyst<1||roles.catalyst>2||roles.stabilizer<1||roles.stabilizer>2||roles.modifier>1)return null;
 const items=normalizeAlchemyInventory(x.items),effects=[];
 if(items.length!==x.items.length)return null;
 for(const e of x.effects){
  const card=items.find(c=>c.id===e?.ingredientId);
  if(!card||!ranks.includes(e.rarity)||ranks.indexOf(e.rarity)>ranks.indexOf(card.rarity)||!text(e.description,1000)||!e.description.trim())return null;
  effects.push({ingredientId:card.id,rarity:e.rarity,description:e.description.trim()});
 }
 return {id:x.id,name:x.name.trim(),items,effects,...(x.favorite===true?{favorite:true}:{})};
}
function normalizeAlchemyRecipes(raw){
 const candidates=arr(raw,alchemyRecipeLimit).map(normalizeAlchemyRecipe).filter(Boolean).map(row=>[row,alchemyRecipeIdentity(row.items,row.effects)]);
 const keysById=new Map(),seen=new Set(),out=[];
 for(const [x,k] of candidates){const old=keysById.get(x.id);
  keysById.set(x.id,old===undefined||old===k?k:null);}
 for(const [x] of candidates){const k=keysById.get(x.id);if(k!==null&&!seen.has(k)){seen.add(k);out.push(x);}}
 return out;
}
// Only bounded input and immutable transaction facts are saved. Derived DC,
// prices, card effects and displayed dice outcome are rebuilt by the alchemy
// engine; imported draft objects can never execute a transaction by themselves.
function normalizeAlchemyDraft(raw){
 if(raw==null)return null;
 if(raw.schema!==1)return {schema:1,gather:null,brew:null,invalidGather:true,invalidBrew:true};
 const choice=(v,allowed,fallback="")=>allowed.includes(v)?v:fallback;
 const ranks=["common","uncommon","rare","very-rare","legendary"],types=["plant","fungus","mineral","animal","magical"];
 const key=v=>typeof v==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,199}$/.test(v)?v:"";
 const text=(v,n)=>str(v,n).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,"");
 const numericInput=v=>typeof v==="number"&&Number.isFinite(v)?String(v):typeof v==="string"&&/^[\d+\-.]{0,12}$/.test(v)?v:"";
 const integer=(v,min,max)=>typeof v==="number"&&Number.isInteger(v)&&v>=min&&v<=max;
 const totals=v=>Array.isArray(v)&&v.length===2&&v.every(x=>integer(x,-999,999))?[...v]:null;
 const pair=(v,fn)=>[0,1].map(i=>fn(Array.isArray(v)?v[i]:undefined,i));
 const checks=x=>({totals:pair(x.totals,numericInput),localRole:choice(x.localRole,["0","1","manual"],"manual"),mode:pair(x.mode,v=>choice(v,["normal","adv","dis"],"normal")),ability:pair(x.ability,v=>choice(v,Object.keys(abilities),"wis")),proficient:pair(x.proficient,bool)});
 const result={schema:1,gather:null,brew:null,invalidGather:raw.invalidGather===true,invalidBrew:raw.invalidBrew===true};
 const g=obj(raw.gather);
 if(raw.gather){
  const requests=arr(g.requests,40).map(x=>({rarity:choice(x?.rarity,ranks.slice(0,4)),type:choice(x?.type,["",...types]),quantity:numericInput(x?.quantity),ingredientId:key(x?.ingredientId),specialApproved:bool(x?.specialApproved)}));
  const tools=arr(g.tools,4).filter(x=>types.includes(x));
  const finds=g.finds==null?null:arr(g.finds,1000).map(f=>({index:f?.index,id:key(f?.id),quantity:f?.quantity}));
  const face=g.failureRoll==null?null:g.failureRoll;
  const invalid=!requests.length||requests.some(x=>!x.rarity)||!Array.isArray(g.requests)||g.requests.length!==requests.length||
   g.done===true&&g.locked!==true||
   g.locked===true&&(requests.some((x,i)=>!integer(Number(x.quantity),1,100)||x.type!==g.requests[i]?.type||x.ingredientId!==(g.requests[i]?.ingredientId??""))||!key(g.biome)||!Array.isArray(g.tools)||g.tools.length!==tools.length||new Set(tools).size!==tools.length)||
   (finds!==null&&(!g.locked||g.done||!Array.isArray(g.finds)||g.finds.length!==finds.length||finds.some(x=>!integer(x.index,0,39)||!x.id||!integer(x.quantity,1,5))))||
   (face!==null&&(!integer(face,1,20)||finds===null||finds.length!==0));
  if(invalid)result.invalidGather=true;
  else result.gather={...checks(g),biome:key(g.biome)||"forest",requests,tools:[...new Set(tools)],fieldMode:bool(g.fieldMode),locked:bool(g.locked),done:bool(g.done),finds,failureRoll:face,failureFaceInput:numericInput(g.failureFaceInput),skill:pair(g.skill,(v,i)=>choice(v,Object.keys(skills),i?"nature":"survival")),skillsMode:pair(g.skillsMode,v=>choice(v,["skill","ability"],"skill"))};
 }
 const b=obj(raw.brew);
 if(raw.brew){
  const ingredients={};for(let i=0;i<6;i++)if(Object.hasOwn(obj(b.ingredients),String(i))){const x=obj(b.ingredients[i]);ingredients[i]={id:key(x.id),quantity:numericInput(x.quantity)};}
  const effects=arr(b.effects,20).map(x=>({rarity:choice(x?.rarity,ranks,"common"),ingredientId:key(x?.ingredientId),name:text(x?.name,1000)}));
  const lockedItems=normalizeAlchemyInventory(b.lockedItems);
  const retryCount=integer(b.retryCount,0,100)?b.retryCount:0,previousTotals=totals(b.retryPreviousTotals),previewTotals=totals(b.previewTotals);
  const mishapRoll=b.mishapRoll==null?null:b.mishapRoll;
  const invalid=!effects.length||!Array.isArray(b.effects)||effects.length!==b.effects.length||
   b.done===true&&b.locked!==true||
   (b.locked===true&&!b.done&&(!text(b.name,300).trim()||!Array.isArray(b.lockedItems)||lockedItems.length!==b.lockedItems.length||lockedItems.length<3||lockedItems.length>6||
    b.lockedItems.some((x,i)=>!integer(x?.quantity,1,5)||x.id!==lockedItems[i]?.id||x.quantity!==lockedItems[i]?.quantity||!ranks.includes(x.rarity)||!types.includes(x.type)||!["base","catalyst","stabilizer","modifier"].includes(x.role)||!integer(x.modifier,-100,100))))||
   (b.previewTotals!=null&&!previewTotals)||(b.retryPreviousTotals!=null&&!previousTotals)||(b.retryCount!=null&&!integer(b.retryCount,0,100))||
   ((retryCount>0||b.retryPending===true)&&!previousTotals)||(b.retryPending===true&&previewTotals!==null)||
   (previousTotals&&b.retryPending!==true&&!(retryCount>0&&previewTotals))||(retryCount>0&&b.retryPending!==true&&!previewTotals)||
   (mishapRoll!==null&&(!previewTotals||!integer(mishapRoll,1,20)))||
   ((previewTotals||previousTotals||b.retryPending===true||mishapRoll!==null)&&(!b.locked||b.done));
  if(invalid)result.invalidBrew=true;
  else result.brew={...checks(b),ingredients,effects,name:text(b.name,300),station:choice(b.station,["none","basic","chest","lab"],"basic"),toolCategories:[...new Set(arr(b.toolCategories,3).filter(v=>["light","medium","heavy"].includes(v)))],equipment:Object.fromEntries(["kettle","mortar","cube","discs","distiller"].map(k=>[k,bool(obj(b.equipment)[k])])),glassware:bool(b.glassware),etherConverter:bool(b.etherConverter),preparedIngredients:bool(b.preparedIngredients),missingGear:bool(b.missingGear),grindstones:bool(b.grindstones),distiller:bool(b.distiller),grindingHours:numericInput(b.grindingHours),distillationHours:numericInput(b.distillationHours),separateTools:bool(b.separateTools),legendaryApproved:bool(b.legendaryApproved),brewerDisadvantageConfirmed:bool(b.brewerDisadvantageConfirmed),locked:bool(b.locked),done:bool(b.done),lockedItems,previewTotals,mishapRoll,mishapFaceInput:numericInput(b.mishapFaceInput),retryCount,retryPending:bool(b.retryPending),retryPreviousTotals:previousTotals,substituteEffect:text(b.substituteEffect,1000)};
 }
 return result;
}

function normalizeFavorites(raw){const seen=new Set(),out=[];for(const value of arr(raw,100)){const r=obj(value),kind=r.kind,ref=str(r.ref,3000);if(!["attack","resource","spell","feature"].includes(kind)||!ref)continue;const key=kind+":"+ref;if(seen.has(key))continue;seen.add(key);out.push({kind,ref});}return out;}



 // References into an imported collection are only safe when the original id
 // uniquely identifies a supported row. All ambiguous ids become stale refs.
function rowIdAllocator(raw,limit,allowSpaces=false){
 const rows=Array.isArray(raw)?raw:[],counts=new Map(),reserved=new Set();
 const read=v=>typeof v==="string"&&v.length&&v.length<=100&&!/[\x00-\x1f\x7f]/.test(v)&&(allowSpaces||!/\s/.test(v))?v:"";
 for(const e of rows.slice(0,limit)){const v=read(e?.id);if(v){counts.set(v,0);reserved.add(v);}}
 for(const e of rows){const v=read(e?.id);if(counts.has(v))counts.set(v,counts.get(v)+1);}
 return value=>{const v=read(value);return counts.get(v)===1?v:stableUid("",reserved);};
}
const NAMED_SET_LIMIT=100;
function namedName(rows,name,except=""){
 const value=str(name).trim();if(!value)throw Error("Укажите название.");
 if(rows.some(r=>r.id!==except&&norm(r.name)===norm(value)))throw Error("Такое название уже используется.");
 return value;
}
function findUniqueSet(rows,id){const found=rows.filter(r=>r.id===id);return found.length===1?found[0]:null;}
function requireSet(rows,id){const found=findUniqueSet(rows,id);if(!found)throw Error("Набор не найден или его идентификатор неоднозначен.");return found;}
function keyList(raw,limit=500,maxLength=3000){return [...new Set(arr(raw,limit).map(x=>str(x,maxLength)).filter(Boolean))];}
function preparationScope(raw){return [...new Set(arr(raw,20).map(x=>typeof x==="string"?str(classKey(x),100):"").filter(Boolean))];}
function normalizePreparationSets(raw){
 const allocate=rowIdAllocator(raw,NAMED_SET_LIMIT),out=[];
 for(const rawSet of arr(raw,NAMED_SET_LIMIT)){const t=obj(rawSet),name=str(t.name).trim();if(!name)continue;out.push({id:allocate(t.id),name,classes:preparationScope(t.classes),spellKeys:keyList(t.spellKeys)});}
 return out;
}
function preparationSetScopes(c){const found=new Set(),out=[];for(const row of c.classes){const r=spellRules(c,row),key=classKey(row.name);if(key&&r.mode==="prepared"&&classSpellLevel(c,row)>0&&!found.has(key)){found.add(key);out.push({key,name:row.name,mode:r.mode,max:r.max});}}return out;}
function scopedDaily(c,scope){const unlocked=new Set(preparationSetScopes(c).map(r=>r.key));return c.spells.filter(s=>{const key=classKey(s.className);return scope.includes(key)&&unlocked.has(key)&&spellMode(c,s)==="prepared";});}
function savePreparationSet(c,name,classes,spellKeys=null,existingId=null){
 const rows=c.preparationSets||[],value=namedName(rows,name,existingId||""),scope=preparationScope(classes);
 if(!Array.isArray(classes)||classes.length>20)throw Error("Допустимо до 20 классов в наборе.");
 if(!scope.length)throw Error("Выберите хотя бы один класс подготовки.");
 const keys=spellKeys===null?scopedDaily(c,scope).filter(s=>s.prepared).map(spellKey):keyList(spellKeys);
 if(spellKeys!==null&&(!Array.isArray(spellKeys)||spellKeys.length>500))throw Error("В наборе допустимо до 500 заклинаний.");
 if(existingId!=null){const t=requireSet(rows,existingId);t.name=value;t.classes=scope;t.spellKeys=keys;return t;}
 if(rows.length>=NAMED_SET_LIMIT)throw Error("Допустимо до 100 наборов подготовки.");
 if(!Array.isArray(c.preparationSets))c.preparationSets=[];
 const t={id:stableUid("",new Set(rows.map(r=>r.id))),name:value,classes:scope,spellKeys:keys};c.preparationSets.push(t);return t;
}
function renamePreparationSet(c,id,name){const rows=c.preparationSets||[],t=requireSet(rows,id);t.name=namedName(rows,name,id);return t;}
function copyPreparationSet(c,id,name){const t=requireSet(c.preparationSets||[],id);return savePreparationSet(c,name,t.classes,t.spellKeys);}
function deletePreparationSet(c,id){const rows=c.preparationSets||[],t=findUniqueSet(rows,id);if(!t)return false;rows.splice(rows.indexOf(t),1);return true;}
function previewPreparationSet(c,idOrSet){
 const t=typeof idOrSet==="string"?findUniqueSet(c.preparationSets||[],idOrSet):idOrSet,scope=preparationScope(t?.classes),warnings=[],stale=[],selectedKeys=[],changes=[];
 if(!t||!scope.length)return {ok:false,scope,selectedKeys,changes,warnings:["Набор не найден или в нём не указаны классы."],stale,counts:{before:0,after:0}};
 const activeClasses=new Set(preparationSetScopes(c).map(row=>row.key));
 for(const key of scope)if(!activeClasses.has(key))warnings.push("Класс «"+key+"» сейчас не имеет обычной подготовки.");
 const selected=new Set(keyList(t.spellKeys)),eligible=scopedDaily(c,scope),eligibleKeys=new Set(eligible.map(spellKey));
 for(const key of selected)if(!eligibleKeys.has(key)){
 const s=c.spells.find(x=>spellKey(x)===key),reason=s?"Заклинание больше не относится к обычной подготовке выбранных классов.":"Заклинание не найдено в листе.";
 stale.push({key,reason});warnings.push((s?s.name:key)+": "+reason);}
 let before=0,after=0;for(const s of eligible){const key=spellKey(s),from=!!s.prepared,to=selected.has(key);if(from)before++;if(to){after++;selectedKeys.push(key);}if(from!==to)changes.push({key,name:s.name,className:s.className,from,to});}
 return {ok:true,scope,selectedKeys,changes,warnings,stale,counts:{before,after}};
}
function applyPreparationSet(c,id){
 if(typeof id!=="string")throw Error("Выберите сохранённый набор.");
 const p=previewPreparationSet(c,id);if(!p.ok)throw Error(p.warnings[0]);
 const changes=new Map(p.changes.map(x=>[x.key,x.to]));
 for(const s of scopedDaily(c,p.scope))if(changes.has(spellKey(s)))s.prepared=changes.get(spellKey(s));
 return {...p,applied:true,count:p.changes.length};
}
function loadoutFields(raw){
 const r=obj(raw),baseFormula=typeof r.baseFormula==="number"&&Number.isFinite(r.baseFormula)?String(r.baseFormula):str(r.baseFormula,120);
 return {baseFormula,restrictAttacks:bool(r.restrictAttacks),attackRefs:keyList(r.attackRefs,100,100),acEffectIds:keyList(r.acEffectIds,100,100),effectIds:keyList(r.effectIds,100,100)};
}
function normalizeEquipmentLoadouts(raw){
 const allocate=rowIdAllocator(raw,NAMED_SET_LIMIT),out=[];
 for(const rawKit of arr(raw,NAMED_SET_LIMIT)){const t=obj(rawKit),name=str(t.name).trim();if(!name)continue;out.push({id:allocate(t.id),name,...loadoutFields(t)});}
 return out;
}
function saveEquipmentLoadout(c,name,config={},existingId=null){
 const rows=c.equipmentLoadouts||[],value=namedName(rows,name,existingId||""),fields=loadoutFields(config);
 for(const field of ["attackRefs","acEffectIds","effectIds"])if(config?.[field]!==undefined&&(!Array.isArray(config[field])||config[field].length>100))throw Error("Допустимо до 100 ссылок каждого типа.");
 if(fields.baseFormula.trim())acFormula(c,fields.baseFormula);
 if(existingId!=null){const t=requireSet(rows,existingId);Object.assign(t,{name:value,...fields});return t;}
 if(rows.length>=NAMED_SET_LIMIT)throw Error("Допустимо до 100 комплектов.");
 if(!Array.isArray(c.equipmentLoadouts))c.equipmentLoadouts=[];
 const t={id:stableUid("",new Set(rows.map(r=>r.id))),name:value,...fields};c.equipmentLoadouts.push(t);return t;
}
function renameEquipmentLoadout(c,id,name){const rows=c.equipmentLoadouts||[],t=requireSet(rows,id);t.name=namedName(rows,name,id);return t;}
function copyEquipmentLoadout(c,id,name){const t=requireSet(c.equipmentLoadouts||[],id);return saveEquipmentLoadout(c,name,t);}
function deleteEquipmentLoadout(c,id){const rows=c.equipmentLoadouts||[],t=findUniqueSet(rows,id);if(!t)return false;rows.splice(rows.indexOf(t),1);if(c.activeEquipmentLoadout===id)c.activeEquipmentLoadout="";return true;}
function activeLoadout(c){return c.activeEquipmentLoadout?findUniqueSet(c.equipmentLoadouts||[],c.activeEquipmentLoadout):null;}
function equipmentEffectAvailable(c,id,field){
 const active=activeLoadout(c);if(!active)return true;
 return !(c.equipmentLoadouts||[]).some(t=>t[field]?.includes(id))||!!active[field]?.includes(id);
}
function acEffectAvailable(c,e){return equipmentEffectAvailable(c,e.id,"acEffectIds");}
function generalEffectAvailable(c,e){return equipmentEffectAvailable(c,e.id,"effectIds");}
function attackAvailable(c,rowOrUid){
 const uid=typeof rowOrUid==="string"?rowOrUid:rowOrUid?.uid;
 const row=uid?(c.attacks||[]).find(a=>a.uid===uid):c.attacks?.includes(rowOrUid)?rowOrUid:null;
 if(!row)return false;const active=activeLoadout(c);return !active?.restrictAttacks||!!active.attackRefs?.includes(uid);
}
function attackByRollKey(c,key){return c.attacks.find(a=>a.uid===key)||(/^\d+$/.test(String(key))?c.attacks[Number(key)]:null);}
function previewEquipmentLoadout(c,idOrKit=""){
 const clear=idOrKit==="",kit=typeof idOrKit==="string"?findUniqueSet(c.equipmentLoadouts||[],idOrKit):idOrKit,
 warnings=[],stale={attacks:[],acEffects:[],effects:[]};
 if(!clear&&!kit)return {ok:false,loadout:null,warnings:["Комплект отсутствует или его идентификатор неоднозначен."],stale,base:null,restrictAttacks:false,availableAttackUids:c.attacks.map(a=>a.uid).filter(Boolean)};
 if(!kit)return {ok:true,loadout:null,warnings,stale,base:null,restrictAttacks:false,availableAttackUids:c.attacks.map(a=>a.uid).filter(Boolean)};
 const f=loadoutFields(kit);let base=null;
 if(f.baseFormula.trim())try{base=acFormula(c,f.baseFormula);}catch(err){warnings.push("Базовый КД комплекта не применён: "+err.message);}
 for(const [k,refs,rows,idKey] of [["attacks",f.attackRefs,c.attacks,"uid"],["acEffects",f.acEffectIds,c.acEffects,"id"],["effects",f.effectIds,c.effects||[],"id"]]){
 stale[k]=refs.filter(ref=>rows.filter(r=>r[idKey]===ref).length!==1);
 if(stale[k].length)warnings.push((k==="attacks"?"Атаки":k==="acEffects"?"Эффекты КД":"Временные эффекты")+": отсутствуют или неоднозначны "+stale[k].length+" ссылки.");}
 const availableAttackUids=c.attacks.filter(a=>!f.restrictAttacks||f.attackRefs.includes(a.uid)&&!stale.attacks.includes(a.uid)).map(a=>a.uid).filter(Boolean);
 if(f.restrictAttacks&&!availableAttackUids.length)warnings.push("В комплекте нет доступных атак; другие атаки по-прежнему можно редактировать.");
 return {ok:true,loadout:kit,warnings,stale,base,restrictAttacks:f.restrictAttacks,availableAttackUids};
}
function applyEquipmentLoadout(c,id=""){if(typeof id!=="string")throw Error("Выберите сохранённый комплект.");const p=previewEquipmentLoadout(c,id);if(!p.ok)throw Error(p.warnings[0]);c.activeEquipmentLoadout=id;return {...p,applied:true};}
const TEMPLATE_LIMIT=100,PLAN_LIMIT=80;
function plannedSteps(steps,fresh=false,reserved=new Set()){
 const copy=normalizeActionPlan({steps}).steps.map(s=>({...s,status:"planned"}));
 if(fresh)for(const step of copy)step.id=stableUid("",reserved);
 return copy;
}
function normalizeActionTemplates(raw){
 const seen=new Set(),out=[];
 for(const rawTemplate of arr(raw,TEMPLATE_LIMIT)){const t=obj(rawTemplate),name=str(t.name).trim();if(!name)continue;out.push({id:stableUid(t.id,seen),name,steps:plannedSteps(t.steps)});}
 return out;
}
function templateName(c,name,except=""){
 const value=str(name).trim();if(!value)throw Error("Укажите название шаблона.");
 if((c.actionTemplates||[]).some(t=>t.id!==except&&norm(t.name)===norm(value)))throw Error("Шаблон с таким названием уже есть.");
 return value;
}
function templateById(c,id){const t=(c.actionTemplates||[]).find(t=>t.id===id);if(!t)throw Error("Шаблон не найден.");return t;}
function saveActionTemplate(c,name,steps=c.actionPlan?.steps||[],existingId=null){
 const value=templateName(c,name,existingId||"");
 if(!Array.isArray(steps)||steps.length>PLAN_LIMIT)throw Error("В шаблоне допустимо до 80 шагов.");
 const copy=plannedSteps(steps);
 if(existingId!=null){const t=templateById(c,existingId);t.name=value;t.steps=copy;return t;}
 if((c.actionTemplates||[]).length>=TEMPLATE_LIMIT)throw Error("Допустимо до 100 шаблонов.");
 if(!Array.isArray(c.actionTemplates))c.actionTemplates=[];
 const t={id:stableUid("",new Set(c.actionTemplates.map(t=>t.id))),name:value,steps:copy};c.actionTemplates.push(t);return t;
}
function renameActionTemplate(c,id,name){const t=templateById(c,id);t.name=templateName(c,name,id);return t;}
function updateActionTemplate(c,id,steps=c.actionPlan?.steps||[]){const t=templateById(c,id);return saveActionTemplate(c,t.name,steps,id);}
function copyActionTemplate(c,id,name){const t=templateById(c,id);return saveActionTemplate(c,name,t.steps);}
function deleteActionTemplate(c,id){const i=(c.actionTemplates||[]).findIndex(t=>t.id===id);if(i<0)return false;c.actionTemplates.splice(i,1);return true;}
function applyActionTemplate(c,id,mode="replace"){
 const t=templateById(c,id);if(!["replace","append"].includes(mode))throw Error("Выберите замену или добавление шагов.");
 const current=normalizeActionPlan(c.actionPlan),base=mode==="append"?current.steps:[];
 if(base.length+t.steps.length>PLAN_LIMIT)throw Error("На карте допустимо до 80 шагов; освободите место.");
 // Reserve the existing and saved step identities even on replace so a new
 // plan cannot be accidentally confused with an already executed step.
 const reserved=new Set([...current.steps,...t.steps].map(s=>s.id)),copy=plannedSteps(t.steps,true,reserved);
 c.actionPlan={turn:current.turn,steps:[...base,...copy]};return {ok:true,count:copy.length,mode,template:t};
}
const movementModes=["walk","fly","swim","climb","burrow"];
const blankDashCounts=()=>({walk:0,fly:0,swim:0,climb:0,burrow:0});
function blankMovement(){return {speeds:{fly:null,swim:null,climb:null,burrow:null},used:0,dash:0,dashCounts:blankDashCounts(),override:null};}
function nullableNumber(v,max){return v===null||v===undefined||v===""||!Number.isFinite(Number(v))?null:num(v,0,max);}
function normalizeMovement(raw){
 const r=obj(raw),o=blankMovement();for(const k of Object.keys(o.speeds))o.speeds[k]=nullableNumber(obj(r.speeds)[k],9999);
 o.used=num(r.used,0,99999);o.dash=num(r.dash,0,99999);for(const k of movementModes)o.dashCounts[k]=num(obj(r.dashCounts)[k],0,999);o.override=nullableNumber(r.override,99999);return o;
}
function modeSpeed(c,mode){
 const r=normalizeMovement(c.movement),valid=movementModes.includes(mode),configured=valid&&mode!=="walk"?r.speeds[mode]:null;
 const fallback=valid&&["swim","climb"].includes(mode)&&configured===null;
 const baseSpeed=valid&&(mode==="walk"||fallback)?c.speed:configured;
 return {baseSpeed:baseSpeed===null||baseSpeed===false?0:baseSpeed,configured:valid&&(mode==="walk"||configured!==null||fallback),fallback,effectiveSpeed:valid&&(mode==="walk"||fallback||configured!==null)?speedFromBase(c,baseSpeed):0};
}
function movementStatus(c,mode="walk",terrainMultiplier=1){
 const r=normalizeMovement(c.movement),speed=modeSpeed(c,mode),warnings=[],terrain=num(terrainMultiplier,1,3,1);
 if(speed.fallback)warnings.push("Отдельная скорость не задана: используется ходьба с дополнительной стоимостью за фут.");
 if(Object.values(r.speeds).some(v=>v!==null)||mode!=="walk")warnings.push("При смене способа из его бюджета вычитается всё ранее использованное движение. Особые правила Рывка проверяются игроком.");
 if(!speed.configured)warnings.push("Скорость этого способа не задана.");
 if(activeSet(c).has("prone"))warnings.push("Персонаж сбит с ног: ползание или подъём учитываются вручную при выборе стоимости.");
 if(r.override!==null)warnings.push("Действует ручной бюджет движения текущего хода.");
 // New Dash actions retain their selected speed and recalculate with current
 // modifiers. The legacy numeric grant has no proven source; keep it fixed.
 const dynamic=movementModes.reduce((n,k)=>n+r.dashCounts[k]*modeSpeed(c,k).effectiveSpeed,0),rawDash=r.dash+dynamic,dash=Math.min(99999,rawDash);
 if(r.dash)warnings.push("Старая или ручная прибавка движения "+r.dash+" фут. сохранена без предположения о её источнике.");
 if(rawDash>99999)warnings.push("Прибавка Рывков ограничена допустимым размером счётчика.");
 const total=r.override===null?speed.effectiveSpeed+dash:r.override;
 const costMultiplier=terrain+(speed.fallback?1:0)+(terrain>1&&woundState(c).t[15]>1?2:0),remaining=Math.max(0,total-r.used);
 if(r.used>total)warnings.push("Уже использованное движение превышает этот бюджет.");
 return {mode,...speed,used:r.used,dash,legacyDash:r.dash,dashCounts:{...r.dashCounts},total,remaining,costMultiplier,available:speed.configured&&speed.effectiveSpeed>0&&!dead(c),warnings};
}
function move(c,{mode="walk",distance=0,terrainMultiplier=1,allowOverride=false}={}){
 const before=movementStatus(c,mode,terrainMultiplier),n=Number(distance),fail=reason=>({ok:false,reason,cost:0,...before});
 if(!movementModes.includes(mode)||!Number.isInteger(n)||n<0||n>9999||![1,2,3].includes(Number(terrainMultiplier)))return fail("Некорректный способ, расстояние или стоимость движения.");
 if(dead(c))return fail("Персонаж мёртв.");
 if(n===0)return {ok:true,cost:0,...before};
 const cost=n*before.costMultiplier;
 if(!before.available&&!allowOverride)return fail("Скорость этого способа равна нулю или не задана.");
 if(cost>before.remaining&&!allowOverride)return fail("Недостаточно движения: нужно "+cost+", осталось "+before.remaining+".");
 if(before.used+cost>99999)return fail("Превышен допустимый размер счётчика движения.");
 if(!c.movement||typeof c.movement!=="object"||Array.isArray(c.movement))c.movement=blankMovement();
 c.movement.used=before.used+cost;
 const result=movementStatus(c,mode,terrainMultiplier);
 if(allowOverride&&(!before.available||cost>before.remaining))result.warnings.push("Движение отмечено по явному ручному разрешению.");
 return {ok:true,cost,...result};
}
function addDash(c,mode="walk",{allowOverride=false}={}){
 const before=movementStatus(c,mode),fail=reason=>({ok:false,reason,added:0,...before});
 if(!movementModes.includes(mode))return fail("Неизвестный способ движения.");
 const wounds=woundState(c);if(wounds.t[15]||wounds.m[15])return fail("Травма запрещает Рывок.");
 if(concentrationUnavailable(c))return fail("Нельзя совершить Рывок в этом состоянии.");
 const added=before.effectiveSpeed;
 if(!before.available||!added)return fail("Скорость для Рывка равна нулю или не задана.");
 if(before.dash+added>99999||before.dashCounts[mode]>=999)return fail("Превышен допустимый размер счётчика Рывка.");
 if(!c.movement||typeof c.movement!=="object"||Array.isArray(c.movement))c.movement=blankMovement();
 c.movement.dashCounts={...before.dashCounts,[mode]:before.dashCounts[mode]+1};
 // The manual override is a complete allowance, not a secretly increased one.
 // Explicit permission may choose to add Dash to this custom allowance.
 const manual=nullableNumber(c.movement.override,99999);if(manual!==null&&allowOverride)c.movement.override=Math.min(99999,manual+added);
 const result=movementStatus(c,mode);if(manual!==null&&!allowOverride)result.warnings.push("Рывок отмечен; ручной общий бюджет сохранён.");
 return {ok:true,added,...result};
}
function clearMovement(c){if(!c.movement||typeof c.movement!=="object"||Array.isArray(c.movement))c.movement=blankMovement();c.movement.used=0;c.movement.dash=0;c.movement.dashCounts=blankDashCounts();c.movement.override=null;}
const effectScopes=["d20","check","skill","save","attack","damage","dc","speed","initiative","concentration","death"];
const effectRow=()=>({id:id(),name:"Новый эффект",source:"",concentrationRef:"",enabled:true,scope:"d20",key:"",kind:"flat",value:0,formula:"1d4",duration:"manual",turns:1,maxUses:0,used:0,criticalDice:true});
function simpleEffectDice(formula){
 const f=str(formula,80).trim().toLowerCase().replace(/к/g,"d").replace(/−/g,"-").replace(/\s+/g,"");
 const m=/^([+-]?)(\d{0,2})d(\d{1,3})$/.exec(f);if(!m)return null;const count=Number(m[2]||1),sides=Number(m[3]);if(count<1||count>20||sides<2||sides>100)return null;return (m[1]==="-"?"-":"")+count+"d"+sides;
}
function effectError(e){
 if(!effectScopes.includes(e.scope))return "Неизвестная область эффекта.";
 if(!["flat","dice"].includes(e.kind))return "Неизвестный тип эффекта.";
 if(e.kind==="dice"&&["dc","speed"].includes(e.scope))return "Для скорости и СЛ используйте постоянное число.";
 if(["dc","speed"].includes(e.scope)&&Number(e.maxUses)>0)return "Для скорости и СЛ задайте срок или ручное отключение, а не число применений.";
 if(e.kind==="dice"&&!simpleEffectDice(e.formula))return "Формат кости: 1d4, -1d6 (до 20 костей, d2–d100).";
 if(e.kind==="flat"&&(!Number.isInteger(Number(e.value))||Math.abs(Number(e.value))>999))return "Введите целое число от -999 до 999.";
 if(!["manual","turn","turnEnd","short","long"].includes(e.duration))return "Неизвестный срок эффекта.";
 if(e.concentrationRef&&(!/^(?:spell|manual):[\s\S]+$/.test(e.concentrationRef)||e.concentrationRef.length>10032))return "Некорректная связь с концентрацией.";
 return "";
}
function normalizeEffects(raw){
 const allocate=rowIdAllocator(raw,100),out=[];
 for(const rawEffect of arr(raw,100)){const e=obj(rawEffect),maxUses=num(e.maxUses,0,999);
 const item={id:allocate(e.id),name:str(e.name),source:str(e.source),concentrationRef:str(e.concentrationRef,10032),enabled:bool(e.enabled),scope:effectScopes.includes(e.scope)?e.scope:"d20",key:str(e.key,3000),kind:["flat","dice"].includes(e.kind)?e.kind:"flat",value:num(e.value,-999,999),formula:str(e.formula,80)||"1d4",duration:["manual","turn","turnEnd","short","long"].includes(e.duration)?e.duration:"manual",turns:num(e.turns,0,999,1),maxUses,used:num(e.used,0,maxUses),criticalDice:e.criticalDice!==false};
 if(effectError(item)||e.scope!==undefined&&!effectScopes.includes(e.scope)||e.kind!==undefined&&!["flat","dice"].includes(e.kind)||e.duration!==undefined&&!["manual","turn","turnEnd","short","long"].includes(e.duration))item.enabled=false;
 out.push(item);}
 return out;
}
function effectActive(e,c){return !!e.enabled&&!effectError(e)&&!(e.duration==="turn"&&e.turns<=0)&&!(e.maxUses>0&&e.used>=e.maxUses)&&
 (!e.concentrationRef||!c||!ownSchema(c.schema)||!concentrationUnavailable(c)&&e.concentrationRef===concentrationRef(c))&&(!c||!ownSchema(c.schema)||generalEffectAvailable(c,e));}
function effectMatches(c,e,kind,key,ctx={}){
 let target="",abilityKey="";
 if(kind==="skill"){target=key;abilityKey=Object.hasOwn(abilities,ctx.harvestAbility)?ctx.harvestAbility:skills[key]?.[1]||"";}
 else if(kind==="mod"||kind==="save"){target=key;abilityKey=key;}
 else if(kind==="initiative"){target="dex";abilityKey="dex";}
 else if(kind==="concentration"){target="con";abilityKey="con";}
 else if(kind==="attack"){const row=c.attacks.find(a=>a.uid===key)||(/^\d+$/.test(String(key))?c.attacks[Number(key)]:null);target=row?.uid||String(key??"");abilityKey=row?.ability||"";}
 else if(kind==="magic"){const row=/^\d+$/.test(String(key))?c.classes[Number(key)]:c.classes.find(r=>norm(r.name)===norm(key));target=row?.name||key;abilityKey=row?.magic||"";}
 else target=key??"";
 const general=(value,exact=false)=>!e.key||e.key==="*"||(exact?e.key===value:norm(e.key)===norm(value));
 if(e.scope==="d20")return ["mod","skill","initiative","save","death","concentration","attack","magic"].includes(kind)&&general(target,kind==="attack");
 if(e.scope==="check")return ["mod","skill","initiative"].includes(kind)&&general(abilityKey);
 if(e.scope==="skill")return kind==="skill"&&general(target);
 if(e.scope==="save")return ["save","death","concentration"].includes(kind)&&general(abilityKey);
 if(e.scope==="attack")return ["attack","magic"].includes(kind)&&general(target,kind==="attack");
 if(e.scope==="damage")return kind==="damage"&&general(target,true);
 if(e.scope==="dc")return kind==="dc"&&general(target);
 if(e.scope==="speed")return kind==="speed"&&general(target);
 return e.scope===kind&&general(target);
}
function effectPreview(c,kind,key="",ctx={}){
 const effects=(c.effects||[]).filter(e=>effectActive(e,c)&&effectMatches(c,e,kind,key,ctx));
 return {flat:effects.reduce((n,e)=>n+(e.kind==="flat"?Number(e.value):0),0),dice:effects.filter(e=>e.kind==="dice").map(e=>({id:e.id,name:e.name,formula:simpleEffectDice(e.formula)})),effects};
}
function applyRollEffects(c,kind,key,random,critical=false,ctx={}){
 const effects=effectPreview(c,kind,key,ctx).effects;
 const effectTerms=effects.map(e=>{if(e.kind==="flat"){const value=Number(e.value);return {id:e.id,name:e.name||"Эффект",value,detail:signed(value)};}
 const rolled=rollFormula(simpleEffectDice(e.formula),critical&&e.criticalDice!==false,0,random);
 return {id:e.id,name:e.name||"Эффект",value:rolled.total,detail:rolled.detail};});
 // Debit uses only after a real, successful execution, exactly once per effect.
 effects.forEach(e=>{if(e.maxUses>0)e.used=Math.min(e.maxUses,(Number(e.used)||0)+1);});
 return effectTerms;
}

function advanceTurn(c){
 let expired=[];for(const e of c.effects||[])if(e.enabled&&(e.duration==="turn"||e.duration==="turnEnd")){
 // "turn" is legacy: N transitions until the start boundary. "turnEnd"
 // remains active through the last future turn; zero means this turn's end.
 if(e.duration==="turnEnd"&&num(e.turns,0,999)===0){e.enabled=false;expired.push(e.name);continue;}
 e.turns=Math.max(0,num(e.turns,0,999)-1);
 if(e.duration==="turn"&&e.turns===0){e.enabled=false;expired.push(e.name);}
 }
 clearMovement(c);c.reactionSpent=false;return expired;
}
function expireRestEffects(c,long){for(const e of c.effects||[])if(e.enabled&&(["turn","turnEnd","short"].includes(e.duration)||long&&e.duration==="long"))e.enabled=false;}
function validConcentrationSpell(c,value,key){return !!value&&typeof key==="string"&&!!key&&c.spells.some(s=>s.id===value&&spellKey(s)===key);}
function uniqueConcentrationSpell(c,value){if(!value)return "";const a=c.spells.filter(s=>s.id===value);return a.length===1?spellKey(a[0]):"";}
function dead(c){
 if(c.exhaustion>=6||c.hp.current<=0&&c.death.fail>=3)return true;
 if(!c.optional?.injuries)return false;
 const w=woundState(c);
 // Only infection makes a depleted maximum explicitly fatal. A fractional
 // reduction on a one-HP sheet can also round the cap to zero.
 return w.fatal||!!w.m[3]&&score(c,"con")===0||w.drain>0&&effectiveMaxHP(c)===0;
}
function concentrationUnavailable(c){return incapacitated(c)||dead(c);}
function concentrationRef(c){
 const value=c.concentration||"";if(!value)return "";
 return validConcentrationSpell(c,value,c.concentrationKey)?"spell:"+c.concentrationKey:"manual:"+value;
}
function syncConcentration(c){
 if(concentrationUnavailable(c)){c.concentration="";c.concentrationKey="";}
 else if(!validConcentrationSpell(c,c.concentration,c.concentrationKey))c.concentrationKey="";
 const current=concentrationRef(c);for(const e of c.effects||[])if(e.concentrationRef&&e.concentrationRef!==current)e.enabled=false;
 return current;
}
function setConcentration(c,newValue,{spellKey:key,restart=false}={}){
 const value=str(newValue),old=concentrationRef(c);
 // A caller can explicitly choose the class-qualified spell, even when two
 // instances share a catalog id. Unknown/manual descriptions remain text.
 if(key!==undefined&&key!==""&&!validConcentrationSpell(c,value,key))throw Error("Источник концентрации больше не найден.");
 if(value&&concentrationUnavailable(c)){c.concentration="";c.concentrationKey="";syncConcentration(c);return false;}
 const exact=key!==undefined?key:uniqueConcentrationSpell(c,value);
 const next=value?(exact?"spell:"+exact:"manual:"+value):"";
 if(restart||old!==next){syncConcentration(c);for(const e of c.effects||[])if(e.concentrationRef&&e.concentrationRef===old)e.enabled=false;}
 c.concentration=value;c.concentrationKey=value?exact:"";
 syncConcentration(c);return true;
}
function rollDamage(c,formula,critical=false,extra=0,key="",random=rand){
 const row=attackByRollKey(c,key);if(row&&!attackAvailable(c,row))throw Error("Атака не входит в активный комплект.");
 const rolled=rollFormula(formula,critical,extra,random),effectTerms=applyRollEffects(c,"damage",key,random,critical),total=rolled.total+effectTerms.reduce((n,t)=>n+t.value,0);
 const detail=effectTerms.length?rolled.detail+"; "+effectTerms.map(t=>t.name+" "+t.detail).join("; ")+" → "+total:rolled.detail;
 if(row&&woundState(c).t[9]&&["melee","twoMelee"].includes(c.optional.weapon)){
  const half=Math.ceil(total/2);return {...rolled,total:half,detail:detail+" · кисть ×½ → "+half,effectTerms};
 }
 return {...rolled,total,detail,effectTerms};
}
const layoutKeys=["vitals","abilities","identity","skills","conditions","attacks","resources","proficiencies","inventory","notes","spellbook"];
const defaultPins=["identity","abilities","skills"];
const foldKeys=[...layoutKeys,...Object.keys(abilities).map(k=>"skill:"+k)];
const layoutLimits={tabs:24,templates:60,name:56};
const layoutName=v=>str(v,layoutLimits.name*2).replace(/[\u0000-\u001f\u007f]+/g," ").trim().slice(0,layoutLimits.name);
const layoutId=v=>typeof v==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,68}$/.test(v)&&!["constructor","prototype","__proto__","home","all","new"].includes(v);
const uniqueBlocks=a=>[...new Set(arr(a,100).filter(k=>layoutKeys.includes(k)))];
function namedRows(raw,limit,extra){
 const out=[],seen=new Set();for(const z of arr(raw,limit*3)){const x=obj(z),n=layoutName(x.name);if(!layoutId(x.id)||!n||seen.has(x.id))continue;seen.add(x.id);out.push({id:x.id,name:n,...extra(x)});if(out.length>=limit)break;}return out;
}
function workspaceOf(raw){
 const x=obj(raw),tabs=namedRows(x.tabs,layoutLimits.tabs,()=>({})),ids=new Set(tabs.map(t=>t.id)),heights={},assignment={},labels={};
 for(const k of layoutKeys){const h=obj(x.heights)[k],t=obj(x.assignment)[k],label=layoutName(obj(x.labels)[k]);if(label)labels[k]=label;if(["small","medium","large"].includes(h))heights[k]=h;if(ids.has(t))assignment[k]=t;}
 return {pins:Array.isArray(x.pins)?uniqueBlocks(x.pins):[...defaultPins],heights,tabs,assignment,labels,active:ids.has(x.active)||x.active==="all"?x.active:"home",rail:x.rail===true,spellCard:x.spellCard===true};
}
function layoutPattern(raw){
 const x=obj(raw),o={order:uniqueBlocks(x.order),widths:{}};
 for(const k of layoutKeys){const v=obj(x.widths)[k];if(v===1||v===2)o.widths[k]=v;}
 if(x.workspace&&typeof x.workspace==="object")o.workspace=workspaceOf(x.workspace);return o;
}
function normalizeLayout(raw){
 const x=obj(raw),o={...layoutPattern(x),folded:{}};
 for(const [k,v] of Object.entries(obj(x.folded)).slice(0,100)){if((foldKeys.includes(k)||/^[\w:-]{1,60}$/.test(k)&&!["constructor","prototype","__proto__"].includes(k))&&typeof v==="boolean")o.folded[k]=v;}
 if(Array.isArray(x.templates))o.templates=namedRows(x.templates,layoutLimits.templates,z=>({pattern:layoutPattern(z.pattern)}));
 return o;
}
const defaultLayoutPresets=[["standard","Стандартный"],["battle","Боевой"],["caster","Заклинательский"],["explorer","Исследовательский"],["tabbed","С вкладками"]];
function predefinedLayout(key){
 const order={standard:layoutKeys,battle:["vitals","conditions","attacks","resources","abilities","skills","identity","inventory","notes"],caster:["vitals","spellbook","resources","conditions","abilities","skills","attacks","identity"],explorer:["identity","skills","inventory","notes","abilities","resources","vitals"]};
 if(key!=="tabbed"&&!Object.hasOwn(order,key))return null;
 const w=workspaceOf(null);w.spellCard=key==="caster"||key==="tabbed";
 if(key==="tabbed"){
   w.tabs=[["fight","Атаки"],["talents","Способности"],["gear","Снаряжение"],["story","Личность и заметки"],["magic","Заклинания"]].map(([id,name])=>({id,name}));
   w.assignment={attacks:"fight",conditions:"fight",resources:"talents",proficiencies:"talents",inventory:"gear",notes:"story",spellbook:"magic"};w.active="fight";w.rail=true;
 }
 return {order:uniqueBlocks([...(order[key]||layoutKeys),...layoutKeys]),widths:key==="battle"?{attacks:2}:key==="explorer"?{notes:2}:key==="caster"?{spellbook:2}:{},workspace:w};
}
// Only view metadata moves. Pinned cards retain their exact order slots.
function moveLayoutBlock(order,pins,key,target,after){
 const source=uniqueBlocks(order);if(key===target||!source.includes(key)||!source.includes(target)||pins.includes(key))return source;
 const slots=source.filter(k=>!pins.includes(k)),dist=source.indexOf(target);
 const remaining=slots.filter(k=>k!==key);
 const at=source.slice(0,dist+(after?1:0)).filter(k=>!pins.includes(k)&&k!==key).length;
 remaining.splice(at,0,key);let j=0;return source.map(k=>pins.includes(k)?k:remaining[j++]);
}
function normalizeRichText(input,c,noteRows){
 // Enumerate the actual supported fields, not arbitrary keys from the file:
 // invalid keys can neither use up a shared quota nor expand the amount of work.
 const source=obj(input),result={},paths=["features","feats","inventory","proficiencies","appearance","story","notes","conditions"];
 for(const k of paperKeys)paths.push("paper."+k);
 for(const k of ["attacks","resources","spells"])for(let i=0;i<c[k].length;i++)paths.push(k+"."+i+".notes");
 for(const path of paths){
 const parts=path.split("."),sourcePath=parts.length===3?parts[0]+"."+noteRows[parts[0]][Number(parts[1])]+".notes":path;
 if(!Object.hasOwn(source,sourcePath))continue;
 const ranges=source[sourcePath],text=parts.reduce((x,k)=>x?.[k],c);if(typeof text!=="string")continue;
 const clean=[],lines=new Map();let lastLine;
 for(const raw of arr(ranges,4096)){const r=obj(raw);
 if(Object.hasOwn(r,"line")){
   if(Number.isInteger(r.line)&&r.line>=0&&["h","sub","ul","ol"].includes(r.kind)){
     if(lastLine===undefined){lastLine=0;for(let i=text.indexOf("\n");i!==-1;i=text.indexOf("\n",i+1))lastLine++;}
     if(r.line<=lastLine)lines.set(r.line,r.kind);
   }
   continue;
 }
 const start=num(r.start,0,text.length),end=num(r.end,0,text.length);if(end<=start)continue;
 const out={start,end};for(const k of ["b","i","u"])if(r[k]===true)out[k]=true;
 if([12,14,16,20,24,32].includes(r.size))out.size=r.size;
 if(typeof r.href==="string"&&r.href.length<=2048&&!/[\x00-\x1f\x7f]/.test(r.href))try{const u=new URL(r.href);if(["https:","http:","mailto:"].includes(u.protocol))out.href=r.href;}catch{}
 if(Object.keys(out).length>2)clean.push(out);}
 for(const [line,kind] of [...lines].sort((a,b)=>a[0]-b[0]))clean.push({line,kind});
 if(clean.length)result[path]=clean;
 }return result;
}
const level=c=>c.classes.reduce((s,x)=>s+x.level,0);
const mod=(c,k)=>k==="none"?0:Math.floor((score(c,k)-10)/2);
const pb=c=>2+Math.floor((level(c)-1)/4)+c.pbBonus;
const skill=(c,k)=>mod(c,skills[k][1])+classRank(c,'skillRank',k,c.skills[k].rank)*pb(c)+c.skills[k].bonus+classSkillBonus(c,k);
const save=(c,k)=>mod(c,k)+classRank(c,'saveRank',k,c.saves[k].rank)*pb(c)+c.saves[k].bonus;
const attack=(c,a)=>mod(c,a.ability)+(a.proficient?pb(c):0)+a.attackBonus+woundState(c).hit;
const damageBonus=(c,a)=>(a.damageMod?mod(c,a.ability):0)+a.damageBonus;
const magicAttack=(c,row)=>row.magic?mod(c,row.magic)+pb(c)+row.spellAttackBonus+woundState(c).hit:null;
const magicDC=(c,row)=>row.magic?8+mod(c,row.magic)+pb(c)+row.spellDcBonus+effectPreview(c,"dc",row.name).flat:null;
const initiative=c=>mod(c,"dex")+c.initiativeBonus+woundState(c).init;
const passive=c=>{const effect=rollEffects(c,"skill","perception",{});return 10+skill(c,"perception")+c.passiveBonus+(effect.mode==="adv"?5:effect.mode==="dis"?-5:0);};
const signed=x=>x>=0?"+"+x:String(x);
const rand=s=>{const a=new Uint32Array(1);const limit=Math.floor(4294967296/s)*s;if(globalThis.crypto?.getRandomValues){do{globalThis.crypto.getRandomValues(a);}while(a[0]>=limit);return a[0]%s+1;}return 1+Math.floor(Math.random()*s);};
function diceResult(dice,bonus,mode,reasons=[],baseBonus=bonus,effectTerms=[],penalty=bonus-baseBonus-effectTerms.reduce((n,t)=>n+t.value,0)){
 const kept=mode==="adv"?Math.max(...dice):mode==="dis"?Math.min(...dice):dice[0],keptIndex=dice.indexOf(kept),total=kept+bonus;
 const add=n=>n<0?" − "+Math.abs(n):" + "+n;
 const detail="d20 ("+dice.join(" / ")+")"+(dice.length>1?" → "+kept:"")+(baseBonus||!penalty&&!effectTerms.length?add(baseBonus):"")+(penalty?add(penalty)+" (истощение)":"")+effectTerms.map(t=>add(t.value)+" ("+t.name+(t.detail!==signed(t.value)?": "+t.detail:"")+")").join("")+" = "+total+(reasons.length?" · "+reasons.join("; "):"");
 return {dice,mode,bonus,baseBonus,total,kept,keptIndex,reasons,effectTerms,naturalOne:kept===1,detail};
}
function d20(bonus,mode="normal",random=rand){return diceResult(mode==="normal"?[random(20)]:[random(20),random(20)],bonus,mode);}

function rollFormula(formula,critical=false,extra=0,random=rand){
 const f=String(formula).toLowerCase().replace(/[\s]/g,"").replace(/к/g,"d");
 if(!f||f.length>80||!/^[-+]?(?:\d*d\d+(?:k[hl]\d+)?|\d+)(?:[-+](?:\d*d\d+(?:k[hl]\d+)?|\d+))*$/.test(f))throw Error("Формат: 2d6+3, 2d20kh1, 1d4+1d6.");
 let total=extra,detail=[],count=0,d20s=[],selectedD20=[];
 for(const t of f.match(/[+-]?[^+-]+/g)){
  const sign=t.startsWith("-")?-1:1,part=t.replace(/^[+-]/,""),m=part.match(/^(\d*)d(\d+)(?:k([hl])(\d+))?$/);
  if(!m){const n=Number(part);if(!Number.isSafeInteger(n)||n>100000)throw Error("Слишком большой модификатор.");total+=sign*n;detail.push((sign===1?"+":"-")+n);continue;}
  let n=Number(m[1]||1),s=Number(m[2]),keep=m[4]?Number(m[4]):n;
  if(n<1||n>100||s<2||s>1000||keep<1||keep>n)throw Error("Допустимо до 100 кубов, от d2 до d1000.");
  if(critical){n*=2;keep*=2;}
  count+=n;if(count>200)throw Error("Слишком много кубов.");
  const dice=Array.from({length:n},()=>random(s)),sorted=[...dice].sort((a,b)=>m[3]==="l"?a-b:b-a),chosen=m[3]?sorted.slice(0,keep):dice;
  if(s===20&&sign>0){d20s.push(...dice);selectedD20.push(...chosen);}
  total+=sign*chosen.reduce((a,b)=>a+b,0);detail.push((sign===1?"+":"-")+n+"d"+s+" ["+dice.join(", ")+"]"+(m[3]?" → "+chosen.join(", "):""));
 }
 if(extra)detail.push(signed(extra));const kept=selectedD20.length===1?selectedD20[0]:null;return {total,detail:detail.join(" ")+" = "+total,kept,keptIndex:kept===null?-1:d20s.indexOf(kept),naturalOne:kept===1,dice:d20s};
}
function damage(c,n){n=num(n,0,99999);c.hp.current=Math.min(c.hp.current,effectiveMaxHP(c));const t=Math.min(c.hp.temp,n);c.hp.temp-=t;c.hp.current=Math.max(0,c.hp.current-(n-t));syncConcentration(c);}
function heal(c,n){c.hp.current=Math.min(effectiveMaxHP(c),c.hp.current+num(n,0,99999));if(c.hp.current>0)c.death={success:0,fail:0};}
function hitDie(c,i,random=rand){if(c.optional?.enhanced&&(!c.optional.camp||dead(c)||c.hp.current>=effectiveMaxHP(c)))throw Error("Кость доступна в конце отдыха при неполных хитах.");const row=c.classes[i];if(!row||row.used>=row.level)throw Error("Нет доступных костей хитов.");row.used++;const die=random(row.die),bonus=mod(c,"con"),total=Math.max(0,die+bonus);heal(c,total);return {total,detail:"d"+row.die+" ["+die+"] "+signed(bonus)};}
// Tuple: title, maximum occurrences (0 = no fixed cap), effect, treatment, Medicine DC,
// failure result. Only the mechanics are distributed, never the source document.
const wounds=[
 ["Тяжёлое сотрясение",1,"Инициатива −5. Помеха на проверки, инструменты и атаки. Без заклинаний.","Большое лечение",15,1],
 ["Глазница",2,"Дальность дальнобойных атак ×½. II: тёмное зрение ×½.","",20,2],
 ["Надрыв уха",2,"Слуховое Восприятие с помехой. Инициатива −1 за каждое.","Иголка с ниткой",10,18],
 ["Порез лица",1,"Атаки −1.","Иголка с ниткой",10,16],
 ["Порез шеи",1,"Минус четверть максимума хитов (потерю округляем вверх).","",15,5],
 ["Перелом руки",2,"Выберите помеху атак или запрет щита. II: оба ограничения.","",10,13],
 ["Раздробленная кисть",2,"Атаки −2. II: без двуручного оружия и соматики.","",15,19],
 ["Перелом ребра",1,"Нельзя нести громоздкое снаряжение.","",15,9],
 ["Рассечение кисти",2,"Урон оружием ближнего боя ×½ вверх. II: без двуручного оружия и соматики.","",10,19],
 ["Травма трахеи",1,"Инициатива −3. Без крика и вербальных компонентов.","Природа Сл 15",15,0],
 ["Ушиб почки",1,"Максимум хитов ×½ вверх.","",20,6],
 ["Прокол лёгкого",1,"Помеха на Скрытность.","Природа Сл 15",20,4],
 ["Рана груди",1,"Помеха на Атлетику.","Иголка с ниткой",10,16],
 ["Пробитая щека",1,"Помеха на проверки Харизмы.","Иголка с ниткой",10,16],
 ["Перелом ноги",2,"Нет Рывка. II: в трудной местности ещё 2 фт за фут.","",10,14],
 ["Вывих плеча",2,"Без рукопашной атаки бонусным действием. II: выроните всё из рук.","",5,20],
 ["Ушиб руки",1,"Помеха на Ловкость рук.","Покой",0,0],
 ["Перелом носа",1,"Харизма −1. Восприятие по запаху с помехой.","",5,16],
 ["Лодыжка",1,"Рывок: каждые 10 фт Акробатика Сл 10 с помехой, иначе падаете.","",10,15],
 ["Ушиб ноги",1,"Скорость −5 фт, минимум 5.","Покой",0,0]
];
const maims=[
 ["Повреждение мозга",1,"Инт −(к4+2), столько же к Сил или Лов. Инт нельзя повышать, проверки с помехой. Инициатива +5. Без заклинаний, иммунитет к страху и очарованию. Варвар того же уровня — по решению мастера.","Долгий: высшее восстановление / 5 благовоний и молебен III (решение божества, ритуал†)",20],
 ["Потеря глаза",2,"Помеха на зрительное Восприятие и дальние атаки, преимущество на слуховое. II: слепота только с согласия, иначе переброс.","Регенерация",0],
 ["Слабое сердце",0,"Телосложение −2 каждый раз. При 0 — смерть. Лечится всё за один курс.","Долгий: полное исцеление / комплект, благовония и лечение IV†",20],
 ["Повреждение лёгких",1,"Инициатива −3. Преимущество против вдыхаемого яда, задержка дыхания ×½.","Короткий: Чистый воздух и Бутилированное дыхание без выдоха / Природа Сл 15 и ингаляции минимум два долгих отдыха",15],
 ["Заражение крови",1,"Проверки характеристик, навыков и атаки с помехой. В конце дня Тел Сл 12. Три провала — смерть. Кровосос: Тел Сл 16, иначе обратный урон и отравление на минуту даже при иммунитете.","Эликсир здоровья / комплект + 3 антипатогена и сутки покоя / малое восстановление за долгий / 3 успеха или критический успех (кровь невкусна)",15],
 ["Внутренние органы",1,"Минус четверть максимума хитов вверх. Вечером Тел Сл 14, провал добавляет инфекцию.","Отличное лечение / короткий: комплект, антипатоген, антитоксин и хирург (он не отдыхает)",15],
 ["Расколотый череп",1,"Инициатива −3. Помеха на зрительное и слуховое Восприятие. Преимущество против магии разума. Нельзя накладывать новые заклинания с концентрацией.","Эликсир здоровья / долгий: комплект, хирург или сыщик, кузнец и зелье лечения† (штрафы ещё сутки, преимущество навсегда — отметьте вручную)",20],
 ["Потрясение психики",1,"Инициатива −2. Помеха на Убеждение и спасброски против страха и запугивания. Преимущество на Религию, Обман и спасброски от смерти.","4 долгих ритуала с благовониями и молебном (лекарь отдыхает без одной ячейки II) / Убеждение Сл 22 / по желанию через полгода",0],
 ["Открытые рёбра",2,"Перед действием в бою Тел Сл 10, II: 15. Провал отнимает действие и реакции до следующего хода.","Живучесть / долгий: малое восстановление или хирург/сыщик, комплект и зелье лечения†",10],
 ["Рассечение плеча",2,"Выбранная рука не держит оружие и щит. Без двуручного. II: обе руки, без соматики.","Живучесть / отличное лечение на коротком / долгий: комплект, лечение II, хирург или сыщик† / комплект и неделя отдыха",0],
 ["Инфекция раны",0,"Вечером Тел Сл 16. Провал: максимум хитов −1 за каждую инфекцию. Ноль — смерть.","Эликсир здоровья / большое лечение или малое восстановление на долгом / комплект + 3 антипатогена и сутки покоя / 3 успеха или критический успех",15],
 ["Утрата селезёнки",1,"Помеха на спасброски от яда и болезни.","Регенерация",0],
 ["Раздробленный локоть",1,"Рука не действует. С шиной (1 применение комплекта) действует, но КД доспеха −1.","Эликсир здоровья / долгий: комплект, хирург, зелье лечения† / лечение IV / неделя с шиной",15],
 ["Раздробленное колено",2,"Вклад Лов в КД ×½ вниз, II: 0 и без опоры скорость ×½ (мин. 5). Помеха на равновесие.","Эликсир здоровья / долгий: комплект, хирург, зелье лечения† / лечение IV / неделя с шиной",15],
 ["Искалеченная нога",2,"Скорость −10, II: −15 фт (мин. 5). Без Рывка. Выступление с движением с помехой.","Полное исцеление / с мастером: 1к8 урона, заменить на колено и отдельно добавить перелом ноги",20],
 ["Страшный шрам",0,"Видимый: помеха на Убеждение, преимущество на Запугивание. Без усиления.","Маскировка или грим скрывают, но не удаляют",0],
 ["Раздробленная челюсть",1,"Нет вербальных компонентов и твёрдой пищи.","Живучесть / 3 зелья лечения за короткий / большое лечение / лечение IV / комплект и неделя отдыха",20],
 ["Потеря уха",2,"Харизма −1 за ухо.","Регенерация сразу обоих",0],
 ["Потеря пальца",0,"Обезоруживание или выбивание щита: у противника преимущество, у вас помеха на этот спасбросок. Преимущество на рассказ. На руке: II без усиления, III помеха с оружием, IV+ без оружия и соматики.","Регенерация всех пальцев одной руки",0],
 ["Разрыв сухожилия",2,"Сила максимум 18, проверки с помехой. II: максимум 16 и автоматический провал только проверок Силы.","Эликсир здоровья / долгий: комплект, хирург, зелье лечения†",20]
];
function woundRow(x){
 if(!x||!Number.isInteger(x.n)||x.n<1||x.n>20||typeof x.major!=="boolean")throw Error("Некорректная запись травмы.");
 return {major:x.major,n:x.n,pending:!x.major&&bool(x.pending),side:x.side==="R"?"R":"L",
  finger:num(x.finger,1,5,1),dex:bool(x.dex),shield:bool(x.shield),loss:num(x.loss,3,6,3),ceiling:num(x.ceiling,0,30,30),
  care:!x.major&&["short","long"].includes(x.care)?x.care:"",drain:num(x.drain,0,9999),passes:num(x.passes,0,3),fails:num(x.fails,0,3)};
}
function woundState(c){
 const o=c.optional,t=[],m=[],hands={L:0,R:0},off=new Set();
 let arm=false,shield=false,brain=null,drain=0,fatal=false;
 if(o?.injuries)for(const r of o.rows){
  if(r.pending)continue;
  const a=r.major?m:t;a[r.n]=(a[r.n]||0)+1;
  if(!r.major&&r.n===6){if(r.shield)shield=true;else arm=true;}
  if(r.major){
   if(r.n===1)brain=r;
   if(r.n===19)hands[r.side]++;
   if(r.n===10||r.n===13&&!o.splint)off.add(r.side);
   if(r.n===11)drain+=r.drain;
   if(r.n===5&&r.fails>=3)fatal=true;
  }
 }
 if(t[6]>1)arm=shield=true;
 for(const side of ["L","R"])if(hands[side]>=4)off.add(side);
 return {t,m,arm,shield,brain,hands,off,drain,fatal,
  init:5*Number(!!brain)-5*Number(!!t[1])-(t[3]||0)-3*Number(!!t[10])-3*Number(!!m[4])-3*Number(!!m[7])-2*Number(!!m[8]),
  hit:-Number(!!t[4])-2*Number(!!t[7]),noCast:!!(brain||t[1]),noVoice:!!(t[10]||m[17]),
  noHands:off.size>=2||t[7]>1||t[9]>1||m[10]>1||hands.L>=4||hands.R>=4};
}
function score(c,k){
 let v=classScore(c,k,c.scores[k]);if(!c.optional?.injuries)return v;
 const {t,m,brain}=woundState(c);
 if(brain){
  if(k==="int")v=Math.min(v-brain.loss,brain.ceiling);
  if(k===(brain.dex?"dex":"str"))v+=brain.loss;
 }
 if(k==="cha")v-=(t[18]||0)+(m[18]||0);
 if(k==="con")v-=2*(m[3]||0);
 if(k==="str"&&m[20])v=Math.min(v,m[20]===2?16:18);
 return Math.max(0,v);
}
function reconcile(c){
 c.hp.current=Math.min(c.hp.current,effectiveMaxHP(c));
 syncConcentration(c);
}
function addWound(c,event,n,choice={},random=rand){
 const o=c.optional,major=["return","major","failed"].includes(event);
 if(!o.injuries||!["crit","one","half","return","major","failed"].includes(event)||!Number.isInteger(n)||n<1||n>20)throw Error("Выберите событие и результат к20 (1–20).");
 if(!major&&o.fight&&o.limit&&o.taken>=o.limit)throw Error("Лимит травм в этом бою исчерпан.");
 const same=o.rows.filter(r=>r.major===major&&r.n===n),cap=(major?maims:wounds)[n-1][1];
 if(cap&&same.length>=cap){
  if(!major||n===5){
   if(event==="return")activateWounds(c);
   return "Повтор не добавляет эффект. Можно оставить результат.";
  }
  throw Error([1,8].includes(n)?"Выберите другое увечье.":"Нужен переброс увечья.");
 }
 const r=woundRow({...choice,n,major,pending:!major&&o.fight,care:"",drain:0,passes:0,fails:0});
 if(major){
  if(n===1){r.loss=random(4)+2;r.ceiling=Math.max(0,c.scores.int-r.loss);}
  if(n===2&&same.length&&!choice.blind)throw Error("Подтвердите слепоту или перебросьте.");
  if(n===10&&same.some(x=>x.side===r.side))r.side=r.side==="L"?"R":"L";
  if(n===19&&same.some(x=>x.side===r.side&&x.finger===r.finger))throw Error("Этот палец уже утрачен.");
 }else{
  if(n===6&&same.length)r.shield=!same[0].shield;
  if(o.fight)o.taken++;
 }
 o.rows.push(r);if(event==="return")activateWounds(c);else reconcile(c);
 return (r.pending?"После боя: ":"Добавлено: ")+(major?maims:wounds)[n-1][0]+(major&&n===1?" · "+r.loss+" к "+abilities[r.dex?"dex":"str"]:"");
}
function activateWounds(c,end=false){
 for(const r of c.optional.rows)r.pending=false;
 if(end){c.optional.fight=false;c.optional.taken=0;}
 reconcile(c);
}
// Day numbers are campaign time, not the device date. When injuries alone are
// enabled the GM supplies the day; all simultaneous infections share one save.
function woundDay(c){return c.optional.enhanced?1+Math.floor(c.optional.now/1440):c.optional.injuryDay;}
function dailyWound(c,i,outcome,confirmCritical=()=>false,day=woundDay(c)){
 const o=c.optional,r=o.rows[i],dc=r?.major&&({5:12,6:14,11:16})[r.n];
 if(!o.injuries||!dc||dead(c))throw Error("Проверка недоступна.");
 if(!Number.isSafeInteger(day)||day<1||day>10000000||o.enhanced&&day>woundDay(c))throw Error("Проверьте номер игрового дня.");
 if(day<=o.resolvedDays[r.n])throw Error("Для этого увечья день уже учтён. Повторный бросок не нужен.");
 const roll=outcome==="roll"?testRoll(c,save(c,"con"),"save","con"):null;
 if(roll?.kept===null||!roll&&!["success","critical","fail"].includes(outcome))throw Error("Уточните исход.");
 const ok=roll?roll.total>=dc:outcome!=="fail";
 let msg="Тел Сл "+dc+(roll?" · "+roll.detail:"")+" · "+(ok?"успех":"провал");
 const rows=o.rows.filter(x=>x.major&&x.n===r.n);
 if(r.n===6){if(!ok)msg+=" · "+addWound(c,"major",11);}
 else if(ok){
  const crit=outcome==="critical"||roll?.kept===20&&confirmCritical(roll);
  for(const x of rows)x.passes=crit?3:x.passes+1;
  o.rows=o.rows.filter(x=>x.passes<3);
  if(!o.rows.includes(r))msg+=" · излечено";
 }else if(r.n===5)r.fails++;
 else for(const x of rows)x.drain++;
 o.resolvedDays[r.n]=day;o.injuryDay=Math.max(o.injuryDay,day);
 reconcile(c);return msg;
}
// The action owner declares an attempted action; planning and unrelated d20s
// must not roll or consume it, and third-party actions are never guessed.
function ribsCheck(c,outcome){
 const count=woundState(c).m[9];
 if(!c.optional.injuries||!c.optional.fight||!count||dead(c))throw Error("Проверка рёбер доступна только в бою.");
 const dc=count>1?15:10,r=outcome==="roll"?testRoll(c,save(c,"con"),"save","con"):null;
 if(r?.kept===null||!r&&!["success","fail"].includes(outcome))throw Error("Подтвердите исход с мастером.");
 const ok=r?r.total>=dc:outcome==="success";if(!ok)c.reactionSpent=true;
 return "Рёбра · Тел Сл "+dc+(r?" · "+r.detail:"")+(ok?" · можно действовать":" · это действие потеряно, реакции недоступны до следующего хода");
}
function rowsAfterCare(o,long){return o.rows.filter(r=>r.pending||r.major||!(r.care==="short"||long&&(r.care==="long"||[17,20].includes(r.n))));}
function endCare(c,long){
 const o=c.optional;if(!o.injuries)return;
 o.rows=rowsAfterCare(o,long);
 reconcile(c);
}
function treat(c,index,how,choice={}){
 const o=c.optional,r=o.rows[index];
 if(!o.injuries||!r||r.pending||!choice.confirmed)throw Error("Подтвердите способ, срок и расход.");
 const info=(r.major?maims:wounds)[r.n-1];
 if(r.care&&["short","long"].includes(how))throw Error("Лечение уже назначено.");
 if(how==="failed"&&r.major&&!info[4])throw Error("Для этого увечья не указана проверка Медицины.");
 let pool;
 if(choice.pool){
  const [type,i]=choice.pool.split(":");pool=type==="slot"?c.slots[i]:type==="resource"?c.resources[i]:type==="pact"?c.pact:null;
  if(!pool||pool.used>=pool.max)throw Error("Ресурс недоступен.");
 }
 if(how==="failed"){
  if(!info[4])throw Error("Нет проверки Медицины.");
  if(!r.major){
   if(!info[5])throw Error("Соответствие не задано. Решите с мастером.");
   if(!choice.replace)throw Error("Нужно подтвердить замену травмы.");
   // Some duplicate results require a choice or reroll under the table.
   // Keep the injury and the expense untouched until that result is known.
   const target=info[5],cap=maims[target-1][1],count=o.rows.filter(x=>x.major&&x.n===target).length;
   const reroll=target!==5&&cap&&count>=cap||target===2&&count===1&&!choice.blind;
   if(target===2&&count===1&&choice.blind&&choice.alternative)throw Error("Подтвердите либо слепоту, либо переброс.");
   if(reroll&&!choice.alternative)throw Error("Выберите другое увечье или перебросьте к20. Расход ещё не списан.");
   if(reroll&&choice.alternative===target)throw Error("Нужен другой результат.");
   addWound(c,"failed",reroll?choice.alternative:target,choice);
   o.rows.splice(index,1);
  }
 }else if(how==="mass")o.rows=[];
 else if(how==="regen"&&r.major&&[18,19].includes(r.n)||r.major&&r.n===3&&["heal","regen"].includes(how))
  o.rows=o.rows.filter(x=>!x.major||x.n!==r.n||r.n===19&&x.side!==r.side);
 else if(how==="heal"||how==="regen"&&r.major)o.rows.splice(index,1);
 else if(how==="cancel"&&r.care)r.care="";
 else if(how==="splint"&&r.major&&r.n===13&&!o.splint)o.splint=true;
 else if(!r.major&&["short","long"].includes(how))r.care=how;
 else throw Error("Выберите доступный способ.");
 if(!o.rows.some(x=>x.major&&x.n===13))o.splint=false;
 if(pool)pool.used++;
 reconcile(c);
}

// Optional rules are per sheet. Times are minutes on the GM's timeline.
function optionalRules(raw){
 const x=obj(raw);
 if(raw!==undefined&&x.version!==1)throw Error("Неизвестная версия дополнительных правил.");
 const time=v=>Number.isSafeInteger(v)&&v>=0?v:null;
 const camp=x.camp==null?null:{long:bool(x.camp.long),armor:bool(x.camp.armor),fullHP:bool(x.camp.fullHP)};
 const resolvedDays=Object.fromEntries([5,6,11].map(k=>[k,num(x.resolvedDays?.[k],0,10000000,0)]));
 const o={version:1,enhanced:bool(x.enhanced),injuries:bool(x.injuries),now:time(x.now)??0,last:time(x.last),
  restedUntil:time(x.restedUntil),watch:time(x.watch)??0,missed:time(x.missed)??0,
  maxLoss:num(x.maxLoss,0,99999),camp,lastCampEnd:time(x.lastCampEnd)??time(x.last),
  injuryDay:num(x.injuryDay,1,10000000,1),resolvedDays};
 if(x.rows!==undefined&&!Array.isArray(x.rows))throw Error("Некорректный список травм.");
 return {...o,rows:(x.rows||[]).map(woundRow),fight:bool(x.fight),taken:num(x.taken,0,999999),limit:num(x.limit,0,999,1),
  aid:bool(x.aid),hidden:bool(x.hidden),splint:bool(x.splint),dexAC:num(x.dexAC,0,30),hand:x.hand==="R"?"R":x.hand==="L"?"L":"",
  weapon:["melee","ranged","twoMelee","twoRanged"].includes(x.weapon)?x.weapon:"",armorAC:bool(x.armorAC)};
}
function rested(c){const o=c.optional;return !!o?.enhanced&&o.restedUntil>o.now;}
function fatigue(c,value){
 const n=num(value,0,6);
 if(n>c.exhaustion&&rested(c)){c.optional.restedUntil=null;return false;}
 c.exhaustion=n;c.hp.current=Math.min(c.hp.current,effectiveMaxHP(c));syncConcentration(c);return true;
}
function advanceClock(c,minute){
 const o=c.optional;
 if(!Number.isSafeInteger(minute)||minute<o.now||minute>1e10)throw Error("Укажите игровое время не раньше текущего.");
 o.now=minute;if(o.restedUntil<=minute)o.restedUntil=null;
}
function watchCheck(c,outcome){
 const o=c.optional;
 if(!o.enhanced||o.camp||o.now-o.watch<1440||dead(c))throw Error("Проверка за сутки недоступна.");
 const dc=10+5*o.missed;
 const r=outcome==="roll"?testRoll(c,save(c,"con"),"save","con"):null;
 if(r?.kept===null||(!r&&!["success","fail"].includes(outcome)))throw Error("Подтвердите результат с мастером.");
 const success=r?r.total>=dc:outcome==="success";
 o.watch+=1440;o.missed++;
 return {dc,r,success,ignored:!success&&!fatigue(c,c.exhaustion+1)};
}
function recoverDice(c,n){
 for(const row of c.classes){const count=Math.min(n,row.used);row.used-=count;n-=count;}
}
function refreshRest(c,long){
 restGrants(c,long);
 expireRestEffects(c,long);syncConcentration(c);clearMovement(c);c.reactionSpent=false;
 for(const r of c.resources){
  if(r.reset==="short")r.used=long||!r.shortRecover?0:Math.max(0,r.used-num(r.shortRecover,0,999));
  else if(long&&r.reset==="long")r.used=0;
 }
}
function campRecovery(c){
 const o=c.optional;if(!o.camp?.long)return 0;
 const used=c.classes.reduce((s,x)=>s+x.used,0);
 return Math.min(used,Math.max(1,Math.floor(o.camp.armor?used/4:level(c)/2)));
}
function campPlan(c,p){
 const o=c.optional,long=p.long===true;
 if(!o.enhanced||o.camp||dead(c))throw Error("Нельзя начать этот отдых.");
 if(!Number.isSafeInteger(p.minutes)||p.minutes<1)throw Error("Нужна положительная длительность отдыха.");
 const tier=["heat","shelter","food","comfort"].filter(k=>p[k]===true).length+(p.food&&p.cook?1:0);
 if(!tier)throw Error("Ноль потребностей — отдых не состоялся.");
 const rank=Math.min(4,tier),full=rank>=3,cozy=rank===4,armor=long&&p.armor===true;
 const end=p.end;
 if(!Number.isSafeInteger(end)||end<o.now||end<p.minutes||end>1e10)throw Error("Проверьте игровое время окончания.");
 if(o.lastCampEnd!==null&&end-p.minutes<o.lastCampEnd)throw Error("Этот период уже учтён: выберите время после предыдущего отдыха.");
 if(long&&(!c.hp.current||o.last!==null&&end-o.last<1440))throw Error("Нужен хотя бы 1 хит в начале и 24 часа между продолжительными отдыхами.");
 if(!p.gm&&(!Number.isInteger(p.minutes)||p.minutes<(long?480:30)||long&&
  (![p.sleep,p.light,p.hard].every(n=>Number.isInteger(n)&&n>=0)||p.sleep<360||p.light>120||p.hard>=60||p.sleep+p.light+p.hard>p.minutes)))
  throw Error("Проверьте длительность и активность. После часа нагрузки начните заново.");
 if(end-o.watch>(long?1440:1439))throw Error("Сначала отметьте пропущенные сутки и спасброски на часах.");
 const con=mod(c,"con"),bonus=Math.max(0,con+level(c));
 const restore=s=>full?0:s.max<=1?s.used:Math.max(0,s.used-(rank===1?Math.floor:Math.ceil)(s.max/2));
 const after={...c,optional:{...o,maxLoss:long&&full?0:o.maxLoss},
  exhaustion:Math.max(0,c.exhaustion-(long&&full&&!armor?rank-2:0))};
 const max=effectiveMaxHP(after);
 const maxAfterCare=o.injuries?effectiveMaxHP({...after,optional:{...after.optional,rows:rowsAfterCare(o,long)}}):max;
 return {rank,long,armor,end,max,maxAfterCare,exhaustion:after.exhaustion,loss:after.optional.maxLoss,
  current:long?(full?max:Math.min(max,c.hp.current+(rank===1?Math.max(0,con):bonus))):c.hp.current,
  temp:Math.max(long?0:c.hp.temp,cozy?bonus:0),rested:cozy&&(long||p.restedShort===true),
  slots:c.slots.map((s,i)=>long||p.shortLevels?.includes(i+1)?restore(s):s.used),pact:restore(c.pact)};
}
function startCamp(c,p){
 const v=campPlan(c,p),o=c.optional;
 advanceClock(c,v.end);refreshRest(c,v.long);
 if(v.long){
  o.last=o.watch=v.end;o.missed=0;o.maxLoss=v.loss;c.exhaustion=v.exhaustion;
  setConcentration(c,"");c.death={success:0,fail:0};
 }
 if(v.rested)o.restedUntil=v.end+1440;
 c.hp.current=v.current;c.hp.temp=v.temp;c.pact.used=v.pact;
 c.slots.forEach((s,i)=>s.used=v.slots[i]);
 o.lastCampEnd=v.end;o.camp={long:v.long,armor:v.armor,fullHP:v.long&&v.rank>=3};return v;
}
function endCamp(c){
 const o=c.optional;if(!o.camp)throw Error("Нет доступного отдыха.");
 if(dead(c)){o.camp=null;return 0;}
 const n=campRecovery(c),before=effectiveMaxHP(c),credit=o.camp.fullHP&&c.hp.current>0;
 recoverDice(c,n);endCare(c,o.camp.long);
 // Restore only the increase caused by treatment finishing with this full-heal
 // rest. Do not erase damage suffered while the dice stage was open.
 if(credit)c.hp.current=Math.min(effectiveMaxHP(c),c.hp.current+Math.max(0,effectiveMaxHP(c)-before));
 o.camp=null;return n;
}
function rest(c,long=false,recover=0){
 // Confirmed death (fatal exhaustion or three failed death saves at zero HP)
 // cannot be reversed by rest. Zero HP alone is not a death marker.
 if(dead(c)||c.optional?.enhanced||c.optional?.camp)return false;
 endCare(c,long);refreshRest(c,long);c.pact.used=0;
 if(long){
  c.exhaustion=Math.max(0,c.exhaustion-1);c.hp.current=effectiveMaxHP(c);c.hp.temp=0;
  c.death={success:0,fail:0};setConcentration(c,"");for(const s of c.slots)s.used=0;
  recoverDice(c,c.edition==="2024"?level(c):num(recover,0,level(c)));
 }
 return true;
}
// Derived condition effects. Source: D&D Basic Rules 2014 Appendix A and 2024 Rules Glossary.
const conditions={
 blinded:["Ослеплён","Не видит; зрительные проверки провалены; атаки с помехой, по нему — с преимуществом."],
 charmed:["Очарован","Нельзя атаковать или причинять вред очаровавшему; его социальные проверки с преимуществом."],
 deafened:["Оглох","Слуховые проверки автоматически провалены."],
 frightened:["Испуган","Пока источник виден, проверки и атаки с помехой; нельзя приближаться добровольно."],
 grappled:["Схвачен","Скорость 0; в 2024 атаки по другим целям с помехой."],
 incapacitated:["Недееспособен","Нет действий, бонусных действий и реакций; концентрация прекращается. В 2024 также нельзя говорить, инициатива с помехой."],
 invisible:["Невидим","Если противник не видит вас, атаки по нему с преимуществом, по вам с помехой; в 2024 инициатива с преимуществом."],
 paralyzed:["Парализован","Недееспособность, скорость 0, автоматический провал Силы/Ловкости; по вам преимущество и крит при попадании с 5 футов."],
 petrified:["Окаменел","Недееспособность, скорость 0, провалы Силы/Ловкости, атаки по вам с преимуществом; сопротивление урону, иммунитет к отравлению; вес ×10."],
 poisoned:["Отравлен","Атаки и проверки характеристик с помехой."],
 prone:["Сбит с ног","Атаки с помехой; по вам преимущество в 5 футах, иначе помеха. Ползание или подъём за половину скорости."],
 restrained:["Опутан","Скорость 0, атаки и спасброски Ловкости с помехой; по вам атаки с преимуществом."],
 stunned:["Ошеломлён","Недееспособность; автоматический провал Силы/Ловкости, по вам атаки с преимуществом; в 2014 нельзя двигаться."],
 unconscious:["Без сознания","Недееспособность, скорость 0, провалы Силы/Ловкости; по вам преимущество и крит в 5 футах; после пробуждения остаётесь сбиты с ног."]
};
function activeSet(c){const set=new Set(c.activeConditions||[]);
 const w=woundState(c);if(w.m[2]>=2)set.add("blinded");if(w.brain){set.delete("charmed");set.delete("frightened");}if(set.has("petrified"))set.delete("poisoned");if(["paralyzed","petrified","stunned","unconscious"].some(x=>set.has(x)))set.add("incapacitated");if(set.has("unconscious"))set.add("prone");return set;}
const incapacitated=c=>activeSet(c).has("incapacitated")||c.exhaustion>=6;
function speedFromBase(c,base){const a=activeSet(c);if(c.exhaustion>=6||["grappled","paralyzed","petrified","restrained","unconscious"].some(k=>a.has(k))||c.edition==="2014"&&(a.has("stunned")||c.exhaustion>=5))return 0;let speed=Math.max(0,Number(base||0)+effectPreview(c,"speed").flat);
 const {t,m}=woundState(c);
 if(speed>0&&(t[20]||m[15]||m[14]>1&&!c.optional.aid)){
  speed-= (t[20]?5:0)+(m[15]===1?10:m[15]>1?15:0);
  if(m[14]>1&&!c.optional.aid)speed=Math.floor(speed/2);
  speed=Math.max(5,speed);
 }return c.edition==="2024"?Math.max(0,speed-5*c.exhaustion):c.exhaustion>=2?Math.floor(speed/2):speed;}
const effectiveSpeed=c=>speedFromBase(c,c.speed);
function effectiveMaxHP(c){
 let cap=Math.max(1,c.hp.max-(c.optional?.enhanced?c.optional.maxLoss:0));
 if(c.optional?.injuries){
  const {t,m,drain}=woundState(c);
  if(t[5])cap-=Math.ceil(cap/4);
  if(t[11])cap=Math.ceil(cap/2);
  if(m[6])cap-=Math.ceil(cap/4);
  cap=Math.max(0,cap-drain);
 }
 return c.edition==="2014"&&c.exhaustion>=4&&cap?Math.max(1,Math.floor(cap/2)):cap;
}
function setCondition(c,key,on){if(!Object.hasOwn(conditions,key))return;const a=new Set(c.activeConditions);if(on)a.add(key);else{a.delete(key);if(key==="unconscious")a.add("prone");}c.activeConditions=[...a];c.hp.current=Math.min(c.hp.current,effectiveMaxHP(c));if(incapacitated(c))setConcentration(c,"");}
function rollEffects(c,kind,key,ctx={},manual="normal"){
 const a=activeSet(c),adv=new Set(),dis=new Set(),reasons=[];let fail=false,blocked=false,critical=false,penalty=0;
 const abilityCheck=["mod","skill","initiative"].includes(kind),attackRoll=["attack","magic"].includes(kind),saving=["save","death","concentration"].includes(kind),incoming=kind==="incoming";
 const yes=(s,label)=>{if(s)adv.add(label);},no=(s,label)=>{if(s)dis.add(label);};
 if(c.optional?.injuries){
  const {t,m,arm,brain,hands,off,noCast}=woundState(c),o=c.optional;
  const stat=ctx.harvestAbility||(kind==="mod"?key:kind==="initiative"?"dex":kind==="skill"?skills[key]?.[1]:"");
  no((abilityCheck||attackRoll)&&(t[1]||m[5]),t[1]?"сотрясение":"заражение крови");
  if(abilityCheck){
   no(stat==="cha"&&t[14],"щека");no(stat==="int"&&brain,"повреждение мозга");
   no(stat==="str"&&m[20],"сухожилие");
   if(stat==="str"&&m[20]>1){fail=true;reasons.push("второй разрыв сухожилия: провал проверки Силы");}
  }
  if(kind==="skill"){
   no(key==="stealth"&&t[12]||key==="athletics"&&t[13]||key==="sleight"&&t[17],"травма");
   no(key==="acrobatics"&&ctx.dash&&t[19],"лодыжка");
   no(key==="perception"&&(ctx.hearing&&(t[3]||m[7])||ctx.sight&&(m[2]||m[7])||ctx.smell&&t[18]),"повреждение органов чувств");
   yes(key==="perception"&&ctx.hearing&&m[2],"потеря глаза");
   no(key==="persuasion"&&(m[8]||m[16]&&!o.hidden),"психика или шрам");
   yes(key==="intimidation"&&m[16]&&!o.hidden,"видимый шрам");
   yes(["religion","deception"].includes(key)&&m[8],"психика");
   yes(key==="performance"&&ctx.story&&m[19],"история о пальце");
   no(key==="performance"&&ctx.dance&&m[15],"движение");
  }
  no(abilityCheck&&stat==="dex"&&ctx.balance&&m[14],"колено");
  if(attackRoll){
   if(t[16]&&ctx.bonusMelee){blocked=true;reasons.push("вывих плеча: рукопашная атака бонусным действием недоступна");}
   no(arm,"перелом руки");no(m[2]&&(kind==="attack"?["ranged","twoRanged"].includes(o.weapon):ctx.ranged),"нет глаза");
   if(kind==="magic"&&noCast){blocked=true;reasons.push("нельзя накладывать заклинания");}
   if(kind==="attack"){
    no(hands[o.hand]===3||o.weapon.startsWith("two")&&(hands.L===3||hands.R===3),"три пальца");
    if(off.has(o.hand)||off.size===2||o.weapon.startsWith("two")&&(off.size||t[7]>1||t[9]>1)){
     blocked=true;reasons.push("оружие нельзя удерживать");}
   }
  }
  yes(kind==="death"&&m[8],"психика");
  if(kind==="save"){
   no(m[8]&&ctx.fearSave,"психика");yes(m[7]&&ctx.mind,"магия разума");
   no(m[12]&&(ctx.poison||ctx.inhale),"селезёнка");yes(m[4]&&ctx.inhale,"лёгкие");
   no(m[19]&&ctx.disarm,"обезоруживание");
  }
 }
 yes(abilityCheck&&typeof ctx.harvestAdvantage==="string"&&ctx.harvestAdvantage,ctx.harvestAdvantage);
 yes(manual==="adv","выбрано преимущество");yes(ctx.inspiration2014,"вдохновение");no(manual==="dis","выбрана помеха");
 if(abilityCheck||attackRoll||saving){if(c.edition==="2024"&&c.exhaustion>0){penalty=-2*c.exhaustion;reasons.push("истощение "+penalty);}
 if(c.edition==="2014")no((abilityCheck&&c.exhaustion>=1)||((attackRoll||saving)&&c.exhaustion>=3),"истощение");}
 if(abilityCheck&&Object.hasOwn(abilities,ctx.harvestAbility)&&(dead(c)||incapacitated(c))){blocked=true;reasons.push("в этом состоянии персонаж не может проводить разделку");}
 if(c.optional?.injuries&&dead(c)&&c.exhaustion<6){blocked=true;reasons.push("персонаж мёртв");}
 if(c.exhaustion>=6){blocked=true;reasons.push("6 уровней истощения");}
 if(abilityCheck){if(a.has("blinded")&&ctx.sight||a.has("deafened")&&ctx.hearing){fail=true;reasons.push("недоступное чувство");}yes(ctx.charmedTarget,"цель очарована вами (социальная проверка)");no(a.has("poisoned"),"отравление");no(a.has("frightened")&&ctx.fearVisible,"источник страха виден");}
 if(kind==="initiative"&&c.edition==="2024"){yes(a.has("invisible"),"невидимость");no(a.has("incapacitated"),"недееспособность");}
 if(attackRoll){if(kind==="attack"&&activeLoadout(c)?.restrictAttacks&&!attackAvailable(c,attackByRollKey(c,key))){blocked=true;reasons.push("атака не входит в активный комплект");}if(incapacitated(c)){blocked=true;reasons.push("нельзя совершать атаки");}if(a.has("charmed")&&ctx.targetCharmer){blocked=true;reasons.push("цель — очаровавший");}for(const k of ["blinded","poisoned","prone","restrained"])no(a.has(k),conditions[k][0]);no(a.has("frightened")&&ctx.fearVisible,"источник страха виден");no(c.edition==="2024"&&a.has("grappled")&&ctx.otherTarget,"цель не схвативший");yes(a.has("invisible")&&!ctx.targetSeesYou,"невидимость");yes(ctx.targetGrantsAdv,"состояние цели");no(ctx.targetUnseen,"цель не видна");if(ctx.targetProne){yes(ctx.near,"цель лежит рядом");no(!ctx.near,"цель лежит далеко");}}
 if(saving){if(["str","dex"].includes(key)&&["paralyzed","petrified","stunned","unconscious"].some(k=>a.has(k))){fail=true;reasons.push("автоматический провал");}no(key==="dex"&&a.has("restrained"),"опутан");}
 if(incoming){for(const k of ["blinded","paralyzed","petrified","restrained","stunned","unconscious"])yes(a.has(k),conditions[k][0]);no(a.has("invisible")&&!ctx.targetSeesYou,"невидимость");if(a.has("prone")){yes(ctx.near,"сбит с ног, 5 футов");no(!ctx.near,"сбит с ног, дальше 5 футов");}critical=ctx.near&&["paralyzed","unconscious"].some(k=>a.has(k));}
 if(kind==="concentration"&&incapacitated(c)){fail=true;reasons.push("концентрация прекращена");}
 return {mode:adv.size&&dis.size?"normal":adv.size?"adv":dis.size?"dis":"normal",penalty,fail,blocked,critical,reasons:[...adv].map(x=>"Преимущество: "+x).concat([...dis].map(x=>"Помеха: "+x),reasons)};
}
function testRoll(c,bonus,kind,key,ctx={},manual="normal",random=rand,use2014=false){
 const inspire=use2014&&c.edition==="2014"&&c.inspiration&&["mod","skill","initiative","attack","magic","save","death","concentration"].includes(kind),e=rollEffects(c,kind,key,{...ctx,inspiration2014:inspire},manual);
 if(e.blocked||e.fail)return {...e,total:0,detail:e.reasons.join("; "),kept:null,keptIndex:-1,naturalOne:false,dice:[],baseBonus:bonus,bonus:bonus+e.penalty,effectTerms:[]};
 const dice=e.mode==="normal"?[random(20)]:[random(20),random(20)];
 const terms=applyRollEffects(c,kind,key,random,false,ctx),finalBonus=bonus+e.penalty+terms.reduce((n,t)=>n+t.value,0);
 if(inspire)c.inspiration=false;
 return {...diceResult(dice,finalBonus,e.mode,e.reasons,bonus,terms,e.penalty),...e};
}
function rerollTest(c,r,index,random=rand){if(c.edition!=="2024"||!c.inspiration||!r.dice?.length||!Number.isInteger(index)||index<0||index>=r.dice.length)return r;c.inspiration=false;const dice=[...r.dice];dice[index]=random(20);return {...r,...diceResult(dice,r.bonus,r.mode,[...r.reasons,"героическое вдохновение: переброс "+r.dice[index]+" → "+dice[index]],r.baseBonus??r.bonus,r.effectTerms||[],r.penalty)};}
function concentrationDC(c,damage){const dc=Math.max(10,Math.floor(Math.max(0,Number(damage)||0)/2));return c.edition==="2024"?Math.min(30,dc):dc;}
// Class armor formulas are alternatives, not bonuses. Last enabled valid replacement wins;
// then additive effects stack, and a floor cannot lower the result. The editable base remains untouched.
function acFormula(c,input,omitDex=false){
 const names={str:"str",dex:"dex",con:"con",int:"int",wis:"wis",cha:"cha",сила:"str",силы:"str",ловкость:"dex",ловкости:"dex",телосложение:"con",телосложения:"con",интеллект:"int",интеллекта:"int",мудрость:"wis",мудрости:"wis",харизма:"cha",харизмы:"cha"};
 const f=String(input??"");if(!f.trim()||f.length>120)throw Error("Пустая или слишком длинная формула КД.");
 const exp=f.toLowerCase().replace(/−/g,"-").replace(/модификатор\s+(?=[а-яё])/g,"").trim();
 const m=exp.match(/^([+-]?\s*(?:\d{1,3}|[a-zа-яё]+))(?:\s*([+-])\s*(?:\d{1,3}|[a-zа-яё]+))*$/u);if(!m)throw Error("Формат: 13 + dex или 10 + dex + cha.");
 let total=0;for(const match of exp.matchAll(/([+-]?)\s*(\d+|[a-zа-яё]+)/gu)){const token=match[2];if(!/^\d+$/.test(token)&&!Object.hasOwn(names,token))throw Error("Неизвестный модификатор: "+token);
 total+=(match[1]==="-"?-1:1)*(/^\d+$/.test(token)?Number(token):omitDex&&names[token]==="dex"?0:mod(c,names[token]));}return total;
}
function armorClass(c){let base=c.ac,replacement=null,bonus=0,floor=-Infinity,loadoutBase=null;const steps=[],errors=[],kit=activeLoadout(c);
 if(kit?.baseFormula?.trim())try{base=loadoutBase=acFormula(c,kit.baseFormula);}catch(err){errors.push({id:kit.id,name:kit.name,message:"КД комплекта: "+err.message});}
 for(const raw of c.acEffects||[]){const e=obj(raw);if(!e.enabled||!acEffectAvailable(c,e))continue;let value;try{value=acFormula(c,e.formula)}catch(err){errors.push({id:e.id,name:e.name,message:err.message});continue}
 const step={id:e.id,name:e.name,kind:e.kind,value,applied:true};steps.push(step);
 if(e.kind==="set"){if(replacement)replacement.applied=false;replacement=step;base=value;}else if(e.kind==="min")floor=Math.max(floor,value);else if(e.kind==="add")bonus+=value;
 }
 const {m}=woundState(c),o=c.optional;
 const formula=replacement?c.acEffects.find(e=>e.id===replacement.id)?.formula:loadoutBase!==null?kit?.baseFormula:null;
 const dex=formula&&m[14]?Math.max(0,base-acFormula(c,formula,true)):o?.dexAC||0;
 const loss=(m[13]&&o.splint&&o.armorAC?1:0)+(m[14]===1?Math.ceil(dex/2):m[14]>1?dex:0);
 if(loss){bonus-=loss;steps.push({id:"injury",name:"Увечье",kind:"add",value:-loss,applied:true});}
 return {base:c.ac,loadoutBase,loadoutName:kit?.name||"",selectedBase:base,bonus,floor:Number.isFinite(floor)?floor:null,total:Math.max(base+bonus,floor),steps,errors};
}
function spellAccess(spell,className,subclass="",edition=""){
 const c=classKey(className),s=norm(subclass);
 return (spell.profiles||[]).filter(p=>{const systems=(p.system||[]).map(norm),years=systems.flatMap(x=>[...(/2024/.test(x)?["2024"]:[]),...(/2014|5e(?!\s*2024)/.test(x)&&!/2024/.test(x)?["2014"]:[])]);
 return (p.level||[]).some(l=>/^\d$/.test(String(l)))&&!systems.some(x=>x.includes("эпическ"))&&(!edition||!years.length||years.includes(edition))
 &&(!c||(p.base_classes||[]).some(x=>classKey(x)===c)||Object.entries(p.subclasses||{}).some(([k,ss])=>classKey(k)===c&&s&&ss.some(x=>norm(x)===s)));});
}
// Tables of level 1+ spells from the 2014 Basic Rules and 2024 Free Rules, Character Classes.
// Never use combined slot progression for an individual class' repertoire.
const spellTables={
 full24:[4,5,6,7,9,10,11,12,14,15,16,16,17,17,18,18,19,20,21,22],
 wizard24:[4,5,6,7,9,10,11,12,14,15,16,16,17,18,19,21,22,23,24,25],
 sorc24:[2,4,6,7,9,10,11,12,14,15,16,16,17,17,18,18,19,20,21,22],
 half24:[2,3,4,5,6,6,7,7,9,9,10,10,11,11,12,12,14,14,15,15],
 warlock:[2,3,4,5,6,7,8,9,10,10,11,11,12,12,13,13,14,14,15,15],
 bard14:[4,5,6,7,8,9,10,11,12,14,15,15,16,18,19,19,20,22,22,22],
 ranger14:[0,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11],
 sorc14:[2,3,4,5,6,7,8,9,10,11,12,12,13,13,14,14,15,15,15,15],
 third:[0,0,3,4,4,4,5,6,6,7,8,8,9,10,10,11,11,11,12,13],
};
const classEnglish={fighter:"Воин",rogue:"Плут",sorcerer:"Чародей",ranger:"Следопыт",bard:"Бард",wizard:"Волшебник",druid:"Друид",cleric:"Жрец",paladin:"Паладин",warlock:"Колдун",artificer:"Изобретатель"};
function classKey(name){const key=norm(name);return norm(Object.hasOwn(classEnglish,key)?classEnglish[key]:key);}
// Spellcasting slot tables (2014 Basic Rules / 2024 Free Rules, multiclassing).
// Pact Magic is not a Spellcasting level; Mystic Arcanum uses are not spell slots.
const slotTable=[
[],[2],[3],[4,2],[4,3],[4,3,2],[4,3,3],[4,3,3,1],[4,3,3,2],[4,3,3,3,1],
[4,3,3,3,2],[4,3,3,3,2,1],[4,3,3,3,2,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1],
[4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1,1],
[4,3,3,3,3,1,1,1,1],[4,3,3,3,3,2,1,1,1],[4,3,3,3,3,2,2,1,1]];
const thirdCaster=row=>classKey(row.name)==="воин"&&/мистический рыцарь|eldritch knight/.test(norm(row.subclass))||classKey(row.name)==="плут"&&/мистический ловкач|магический ловкач|магический плут|мистический плут|arcane trickster/.test(norm(row.subclass));
function slotSuggestion(c){
 const sources=[],warnings=[],casters=[],pactRows=[];
 for(const row of c.classes){const k=classKey(row.name),level=num(row.level,1,20,1),base={name:row.name,level,contribution:0};let kind="";
 if(["бард","волшебник","друид","жрец","чародей"].includes(k))kind="full";
 else if(k==="изобретатель")kind="artificer";
 else if(["паладин","следопыт"].includes(k)&&(c.edition==="2024"||level>=2))kind="half";
 else if(thirdCaster(row)&&level>=3)kind="third";
 else if(k==="колдун"){pactRows.push({...base,kind:"pact"});continue;}
 if(kind)casters.push({...base,kind});
 else if(row.magic&&!casterDefaults[classes.find(n=>classKey(n)===k)]&&!thirdCaster(row))warnings.push("Для класса «"+(row.name||"Без названия")+"» прогрессия не определена: настройте вручную.");
 }
 const multi=casters.length>1;
 for(const row of casters){const l=row.level;
 // A character with only one Spellcasting source uses that class's own slot table.
 // Third-/half-class single progressions round up once Spellcasting is unlocked.
 row.contribution=row.kind==="full"?l:row.kind==="artificer"?Math.ceil(l/2):
 row.kind==="half"?(multi&&c.edition!=="2024"?Math.floor(l/2):Math.ceil(l/2)):(multi?Math.floor(l/3):Math.ceil(l/3));sources.push(row);}
 const casterLevel=num(casters.reduce((n,r)=>n+r.contribution,0),0,20);
 // No additional pact slots for Arcanum; duplicate class rows are a user input issue.
 const wl=num(pactRows.reduce((n,r)=>n+r.level,0),0,20);sources.push(...pactRows);
 const pact={level:wl?Math.min(5,Math.ceil(wl/2)):1,max:wl>=17?4:wl>=11?3:wl>=2?2:wl?1:0};
 if(pactRows.length>1)warnings.push("Несколько строк колдуна объединены; проверьте структуру классов.");
 const slots=Array.from({length:9},(_,i)=>slotTable[casterLevel][i]||0),reductions=[];
 if(c.slots.some((s,i)=>s.max!==slots[i])||c.pact.level!==pact.level||c.pact.max!==pact.max)warnings.push("Расчёт отличается от ручных ячеек; применяется только по вашему подтверждению.");
 for(let i=0;i<9;i++)if(c.slots[i].max>slots[i])reductions.push((i+1)+" ур. "+c.slots[i].max+" → "+slots[i]);
 if(c.pact.max>pact.max)reductions.push("магия договора "+c.pact.max+" → "+pact.max);
 if(reductions.length)warnings.push("Уменьшение максимума: "+reductions.join("; ")+".");
 if(c.pact.level!==pact.level&&c.pact.used)warnings.push("Ранг уже затраченных ячеек магии договора изменится.");
 const trim=c.slots.some((s,i)=>s.used>slots[i])||c.pact.used>pact.max;
 if(trim)warnings.push("Часть ранее потраченных ячеек превышает новый максимум; нужно отдельное подтверждение обрезки.");
 return {slots,pact,casterLevel,mode:multi?"multiclass":casters.length?"single":"none",sources,warnings,requiresConfirmation:trim};
}
function applySlotSuggestion(c,{allowTrim=false}={}){
 const suggestion=slotSuggestion(c),warnings=[...suggestion.warnings];
 if(suggestion.requiresConfirmation&&!allowTrim)return {applied:false,requiresConfirmation:true,warnings,suggestion};
 c.slots=c.slots.map((s,i)=>({...s,max:suggestion.slots[i],used:Math.min(s.used,suggestion.slots[i])}));
 c.pact={...suggestion.pact,used:Math.min(c.pact.used,suggestion.pact.max)};
 return {applied:true,requiresConfirmation:false,warnings,suggestion};
}
function spellRules(c,row){
 const k=classKey(row.name),l=num(row.level,1,20,1),y=c.edition==="2024",fixed=y?"fixed":"known";
 const primary=row.magic||casterDefaults[classes.find(x=>classKey(x)===k)],am=primary?mod(c,primary):0;
 let mode="manual",max=null;
 if(["волшебник","друид","жрец"].includes(k)){mode="prepared";max=y?(k==="волшебник"?spellTables.wizard24:spellTables.full24)[l-1]:Math.max(1,l+am);}
 else if(k==="паладин"||k==="изобретатель"){mode="prepared";max=y?spellTables.half24[l-1]:k==="паладин"&&l<2?0:Math.max(1,Math.floor(l/2)+am);}
 else if(k==="следопыт"){mode=y?"prepared":"known";max=(y?spellTables.half24:spellTables.ranger14)[l-1];}
 else if(["бард","чародей","колдун"].includes(k)){mode=fixed;max=(k==="колдун"?spellTables.warlock:k==="чародей"?(y?spellTables.sorc24:spellTables.sorc14):(y?spellTables.full24:spellTables.bard14))[l-1];}
 else if(k==="воин"&&/мистический рыцарь|eldritch knight/.test(norm(row.subclass))||k==="плут"&&/мистический ловкач|магический ловкач|магический плут|мистический плут|arcane trickster/.test(norm(row.subclass))){mode=fixed;max=spellTables.third[l-1];}
 return {name:row.name,mode,max};
}
// These exact legacy IDs also work with an old or unavailable catalog. Scope
// hide/manual to its granting feature. Another feature of the class is not a veto.
const legacyClassSpellRules=new Map([
 ["друид:speak-with-animals",[1,"feature-b581e47f40284867b450"]],
 ["колдун:contact-other-plane",[9,"feature-1249f9aab3934f9430e8"]],
 ...["power-word-heal","power-word-kill"].map(id=>["бард:"+id,[20,"feature-dc25cd4e92a8a27344a5"]]),
 ...["hunter-s-mark","hunters-mark"].map(id=>["следопыт:"+id,[1,"feature-f06901d9a9475311a63c"]]),
 ["паладин:divine-smite",[2,"feature-175663a271031751b51e"]],["паладин:find-steed",[5,"feature-e2a33b04b513f2b2297e"]]
]);
function featureAlways(c,s){
 if(s.alwaysPrepared||classSpellMode(c,s)==='alwaysPrepared')return true;
 // Explicit PHB 2024 class grants that are independent of subclass. Additional
 // subclass/feat/item spells can be marked alwaysPrepared; never infer that
 // a spell is granted just because a catalog lists it as accessible.
 if(c.edition!=="2024")return false;
 const k=classKey(s.className),r=legacyClassSpellRules.get(k+":"+s.id);
 return !!r&&c.classes.some(x=>classKey(x.name)===k&&x.level>=r[0])&&
   !(c.classJournal||[]).some(e=>e.id===r[1]&&(e.hidden||e.manual));

}
function spellMode(c,s){if(s.autoClass&&classSpellMode(c,s)==="inactiveGrant")return "inactiveGrant";if(Number(s.level)===0)return "cantrip";if(featureAlways(c,s))return "always";if(classSpellMode(c,s)==="known")return "grantKnown";
 const row=c.classes.find(r=>classKey(r.name)===classKey(s.className));return row?spellRules(c,row).mode:"manual";}
function spellReady(c,s){const mode=spellMode(c,s);return mode!=="inactiveGrant"&&(["cantrip","known","fixed","always","grantKnown"].includes(mode)||!!s.prepared);}
function newSpell(c,s){const x={...s},mode=spellMode(c,x);x.prepared=typeof s.prepared==="boolean"?s.prepared:mode==="prepared"||mode==="fixed"||mode==="always";return x;}
// Explicitly resolving an imported entry is a player-owned addition. It must
// not vanish when the feature that supplied the same spell is hidden or lost.
function claimImportedSpell(c,s,record){
 if(!s||!record||!c.spells.includes(s))throw Error("Не найдено заклинание для сопоставления.");
 const wasAuto=!!s.autoClass,old=s.notes||"",incoming=typeof record.notes==="string"?record.notes:"";
 const note=incoming&&incoming!==old?(old?old+"\n\n"+incoming:incoming):old;
 if(note!==old&&note.length>textLimit("spells.0.notes"))throw Error("Заметки слишком длинные для объединения. Сохраните их вручную перед сопоставлением.");
 if(wasAuto){delete s.autoClass;delete s.grantEvidence;if(typeof record.prepared==="boolean")s.prepared=record.prepared;}
 if(note!==old)s.notes=note;return s;
}
function setPrepared(c,s,on){if(!s||!["prepared","manual"].includes(spellMode(c,s)))return false;s.prepared=!!on;return true;}
function setAllPrepared(c,on){let n=0;for(const s of c.spells)if(setPrepared(c,s,on))n++;return n;}
function preparation(c){
 const rows=c.classes.map(row=>{const rules=spellRules(c,row),ss=c.spells.filter(s=>classKey(s.className)===classKey(row.name));
 return {...rules,current:ss.filter(s=>s.level>0&&!featureAlways(c,s)&&classSpellMode(c,s)!=='known'&&spellReady(c,s)).length,always:ss.filter(s=>s.level>0&&featureAlways(c,s)).length,cantrips:ss.filter(s=>s.level===0&&spellMode(c,s)!=="inactiveGrant").length};
 });
 const daily=rows.filter(r=>r.mode==="prepared"),base=daily.reduce((a,r)=>a+r.max,0),extra=num(c.preparedExtra,-99,99);
 return {current:daily.reduce((a,r)=>a+r.current,0),base,extra,max:Math.max(0,base+extra),classes:rows};
}
// Exact aliases only. Bilingual catalog display names, explicit aliases and stable IDs
// are indexed once per import. Never pick the first of several legitimate candidates.
const spellToken=v=>norm(v).replace(/[’‘\x27]/g,"").replace(/[\s_-]+/g," ").trim();
function aliases(value){
 const found=new Set();
 const add=x=>{if(typeof x!=="string")return;const full=x.trim();if(!full)return;found.add(spellToken(full));const b=/^(.*?)\s*\[([^\]]+)\]\s*$/.exec(full);if(b){found.add(spellToken(b[1]));found.add(spellToken(b[2]));}};
 if(typeof value==="string")add(value);
 else{const x=obj(value);for(const k of ["id","_id","slug","spellId","name","title","nameEn","englishName","nameEnglish","engName","enName","name_en","nameRu","ruName","name_ru","aliases","alternateNames","alternativeNames","names"]){
 const t=x[k];if(Array.isArray(t))t.slice(0,50).forEach(add);else if(t&&typeof t==="object"){for(const k of ["value","en","ru","english","russian"])add(t[k]);}else add(t);
 }}found.delete("");return found;
}
function spellLookup(catalog,edition){
 const index=new Map(),ids=new Map();
 for(const card of catalog||[]){if(!card||typeof card.id!=="string"||!spellAccess(card,"","",edition).length)continue;
 for(const [map,keys] of [[ids,[norm(card.id)]],[index,aliases(card)]])for(const k of keys){if(!map.has(k))map.set(k,new Set());map.get(k).add(card);}
 }
 return (item,row)=>{
 const exactId=typeof item==="string"?item:item?.id||item?.spellId,exact=ids.get(norm(exactId));
 let candidates=exact?[...exact]:[...new Set([...aliases(item)].flatMap(k=>[...(index.get(k)||[])]))];
 const forClass=candidates.filter(card=>spellAccess(card,row.name,row.subclass,edition).length);
 if(forClass.length)candidates=forClass;
 if(candidates.length!==1)return null;const card=candidates[0],specific=spellAccess(card,row.name,row.subclass,edition);
 const levels=new Set((specific.length?specific:spellAccess(card,"","",edition)).flatMap(p=>p.level).map(Number).filter(x=>Number.isInteger(x)&&x>=0&&x<=9));
 return levels.size===1?{id:card.id,name:card.name,level:[...levels][0],className:specific.length?row.name:"",notes:""}:null;
 };
}

function findKnownSpell(c,spellOrKey){const key=typeof spellOrKey==="string"?spellOrKey:spellKey(spellOrKey);return c.spells.find(s=>spellKey(s)===key)||null;}
function classSpellLevel(c,row){
 const k=classKey(row.name),level=num(row.level,1,20,1),y=c.edition==="2024";
 if(k==="колдун")return level>=17?9:level>=15?8:level>=13?7:level>=11?6:Math.min(5,Math.ceil(level/2));
 let casterLevel=0;if(["волшебник","бард","жрец","друид","чародей"].includes(k))casterLevel=level;
 else if(k==="изобретатель"||["паладин","следопыт"].includes(k)&&(y||level>=2))casterLevel=Math.ceil(level/2);
 else if(thirdCaster(row)&&level>=3)casterLevel=Math.ceil(level/3);
 return slotTable[casterLevel].length;
}
// Catalog flags describe the spell; they do not prove that a feat/resource grants
// a free cast. No simulated "automatic" charge and no implicit spell expenditure.
function castOptions(c,spellOrKey,meta={}){
 const s=findKnownSpell(c,spellOrKey),warnings=[],errors=[],choices=[];
 const concentration={required:meta.concentration===true,previous:c.concentration||"",next:s?.id||"",changes:meta.concentration===true&&(c.concentration||"")!==(s?.id||"")};
 if(!s){errors.push("Заклинание отсутствует в листе персонажа.");return {ready:false,choices,errors,warnings,concentration};}
 if(s.autoClass&&classSpellMode(c,s)==="inactiveGrant"){errors.push("Заклинание сохранено, но эта особенность больше не доступна персонажу.");return {ready:false,choices,errors,warnings,concentration};}
 const ready=spellReady(c,s),row=c.classes.find(r=>classKey(r.name)===classKey(s.className)),className=classKey(row?.name||"");
 const w=woundState(c),parts=String(meta.components||"").toUpperCase().split(/[^A-ZА-Я]+/);
 if(w.noCast||w.m[7]&&meta.concentration||w.noVoice&&parts.some(k=>["V","В","ВЕРБАЛЬНЫЙ"].includes(k))||w.noHands&&parts.some(k=>["S","С","СОМАТИЧЕСКИЙ"].includes(k)))
  errors.push("Травма запрещает это заклинание.");
 if(!String(meta.components||"").trim()&&(w.noVoice||w.noHands))warnings.push("Проверьте компоненты вручную: есть ограничения от травм.");
 if(concentrationUnavailable(c)){errors.push("Нельзя накладывать заклинания в этом состоянии.");return {ready,choices,errors,warnings,concentration};}
 if(row&&s.level>classSpellLevel(c,row))warnings.push("Уровень заклинания выше обычного доступа этого класса. Проверьте происхождение заклинания и домашние правила.");
 if(s.level===0){choices.push({kind:"cantrip",level:0});return {ready:true,choices,errors,warnings,concentration};}
 if(!ready)warnings.push("Заклинание не подготовлено. Обычная ячейка недоступна; особый/ритуальный способ требует соответствующих правил.");
 if(ready){
 for(let i=0;i<9;i++)if(i+1>=s.level&&c.slots[i].used<c.slots[i].max)choices.push({kind:"slot",index:i,level:i+1,available:c.slots[i].max-c.slots[i].used});
 if(c.pact.level>=s.level&&c.pact.used<c.pact.max)choices.push({kind:"pact",level:c.pact.level,available:c.pact.max-c.pact.used});
 }
 if(meta.ritual===true){
 const innate=className==="волшебник"||ready&&(c.edition==="2024"||["бард","жрец","друид","изобретатель"].includes(className));
 if(innate||meta.ritualAllowed===true)choices.push({kind:"ritual",level:s.level});
 }
 // An explicitly selected free grant/scroll/charge is allowed, but never inferred.
 choices.push({kind:"free",level:s.level,resources:c.resources.filter(r=>r.uid&&r.used<r.max).map(r=>({uid:r.uid,name:r.name,available:r.max-r.used}))});
 return {ready,choices,errors,warnings,concentration};
}
function castSpell(c,spellOrKey,choice,meta={}){
 const s=findKnownSpell(c,spellOrKey);const result=castOptions(c,spellOrKey,meta),warnings=[...result.warnings];
 if(result.errors.length)throw Error(result.errors[0]);const a=obj(choice);
 const selected=result.choices.find(v=>v.kind===a.kind&&(a.kind!=="slot"||Number.isInteger(Number(a.index))&&v.index===Number(a.index)&&a.index!==""&&a.index!=null));
 if(!selected)throw Error("Этот способ применения сейчас недоступен.");
 const prev=c.concentration||"";let next=prev,resource=null;
 if(result.concentration.required){
 if(a.concentration==="replace")next=s.id;
 else if(a.concentration==="manual")warnings.push("Концентрацию нужно обновить вручную в соответствии с правилами заклинания.");
 else throw Error("Подтвердите переход концентрации или выберите ручное управление.");}
 if(a.kind==="free"){if(a.resourceUid){resource=c.resources.find(r=>r.uid===a.resourceUid&&r.used<r.max);if(!resource)throw Error("Выбранный ресурс недоступен.");}
 else if(a.confirmFree!==true)throw Error("Подтвердите допустимое бесплатное применение.");}
 // All constraints passed: exactly one transaction, exactly one resource debit.
 if(selected.kind==="slot")c.slots[selected.index].used++;
 else if(selected.kind==="pact")c.pact.used++;
 else if(resource)resource.used++;
 if(result.concentration.required&&a.concentration==="replace")setConcentration(c,s.id,{spellKey:spellKey(s),restart:true});
 const desc=selected.kind==="slot"?"Ячейка "+selected.level+" ур.":selected.kind==="pact"?"Магия договора "+selected.level+" ур.":selected.kind==="ritual"?"Ритуал":selected.kind==="cantrip"?"Заговор":resource?"Ресурс: "+resource.name:"Бесплатное применение (подтверждено)";
 const detail=s.name+" · "+desc+(result.concentration.required&&a.concentration==="replace"?" · концентрация обновлена":"");
 return {ok:true,kind:selected.kind,level:selected.level,spellKey:spellKey(s),detail,warnings,concentration:{previous:prev,next},resourceUid:resource?.uid||null};
}
function importLSS(raw,catalog=[]){
 if(ownSchema(raw?.schema)&&raw?.jsonType!=="character")return normalize(raw);
 if(raw?.jsonType!=="character"||String(raw.version)!=="2")throw Error("Неподдерживаемый формат листа LSS.");
 let d;try{d=typeof raw.data==="string"?JSON.parse(raw.data):raw.data;}catch{throw Error("Повреждённые данные LSS.");}
 if(!d||typeof d!=="object"||!d.info||!d.stats)throw Error("В файле LSS отсутствуют данные персонажа.");
 const c=blank(),v=x=>x&&typeof x==="object"&&Object.hasOwn(x,"value")?x.value:x,txt=x=>typeof x==="string"?x:typeof x==="number"&&Number.isFinite(x)?String(x):"",ed=String(raw.edition??d.edition)==="2024"?"2024":"2014";c.edition=ed;c.sheetEdition=txt(raw.sheetEdition);
 c.lssExtra=JSON.parse(JSON.stringify(raw)); // Local original, not uploaded; retains every unsupported field.
 c.name=txt(v(d.name))||"Без имени";c.race=txt(v(d.info.race));c.background=txt(v(d.info.background));c.alignment=txt(v(d.info.alignment));c.xp=num(v(d.info.experience),0,999999999);
 const row=classRow(txt(v(d.info.charClass)),num(v(d.info.level),1,20,1));row.subclass=txt(v(d.info.charSubclass));row.die=num(String(v(d.vitality?.["hit-die"])||"").replace(/[^0-9]/g,""),6,12,row.die);if(![6,8,10,12].includes(row.die))row.die=8;row.used=num(row.level-Number(v(d.vitality?.["hp-dice-current"])??row.level),0,row.level);row.magic=ability(d.spellsInfo?.base?.code,row.magic);c.classes=[row];
 for(const k of Object.keys(abilities))c.scores[k]=num(d.stats[k]?.score,1,30,10);c.pbBonus=Number.isFinite(d.proficiency)?d.proficiency-pb(c):0;for(const k of Object.keys(abilities)){const q=d.saves?.[k]||{};c.saves[k]={rank:q.isProf===true?1:num(q.isProf,0,2),bonus:num(q.bonus,-50,50)};if(Number.isFinite(q.customModifier))c.saves[k].bonus=q.customModifier-mod(c,k)-c.saves[k].rank*pb(c);}
 for(const k of Object.keys(skills)){const src=k==="sleight"?"sleight of hand":k==="animal"?"animal handling":k;const q=d.skills?.[src]||{};c.skills[k]={rank:q.isProf===true?1:num(q.isProf,0,2),bonus:num(q.bonus,-50,50)};if(Number.isFinite(q.customModifier))c.skills[k].bonus=q.customModifier-mod(c,skills[k][1])-c.skills[k].rank*pb(c);}
 if(Number.isFinite(d.skills?.perception?.customPassive))c.passiveBonus=d.skills.perception.customPassive-10-skill(c,"perception");
 const h=d.vitality||{};c.hp={max:num(v(h["hp-max"]),1,9999,1),current:num(v(h["hp-current"]),0,9999,1),temp:num(v(h["hp-temp"]),0,9999)};c.ac=num(v(h.ac),0,99,10);c.speed=num(v(h.speed),0,999,30);c.initiativeBonus=Number.isFinite(v(h.initiative))?v(h.initiative)-mod(c,"dex"):0;c.death={success:num(h.deathSuccesses,0,3),fail:num(h.deathFails,0,3)};c.inspiration=!!d.inspiration;
 for(const k of Object.keys(c.money))c.money[k]=num(v(d.coins?.[k]),0,999999999);
 const fmt=node=>{if(!node)return "";if(typeof node==="string")return node;if(Array.isArray(node))return node.map(fmt).join("");if(node.type==="text")return txt(node.text);if(node.type==="hardBreak")return "\n";const inner=fmt(node.content);return ["paragraph","heading","listItem"].includes(node.type)?inner+"\n":inner;};
 const block=k=>{const t=v(d.text?.[k]);return fmt(t?.data??t).trim();};
 c.feats=block("feats");c.proficiencies=block("prof");c.inventory=block("equipment");c.features=block("features");c.appearance=block("appearance");
 c.story=["background","personality","traits","ideals","bonds","flaws"].map(block).filter(Boolean).join("\n\n");
 for(const k of ["traits","ideals","bonds","flaws"])c.paper[k]=block(k);
 c.paper.goals=block("quests");c.paper.combatNotes=block("attacks");c.paper.player=txt(v(d.info.playerName??d.info.player));
 for(const [k,x] of Object.entries(obj(d.subInfo))){const value=txt(v(x)).trim();if(!value)continue;const key=norm(k);
 if(["age","height","weight","eyes","skin","hair"].includes(key))c.paper[key]=value.replace(new RegExp("^"+key+"\\s*:\\s*","i"),"");
 else if(!["appearance","player","playername"].includes(key))c.appearance=[c.appearance,value].filter(Boolean).join("\n");
 else if(key==="appearance")c.appearance=[c.appearance,value].filter(Boolean).join("\n");else if(!c.paper.player)c.paper.player=value;
 }
 for(const [k,x] of Object.entries(obj(d.text))){const key=/^notes?[-_ ]?(\d+)?$/i.exec(k);if(!key)continue;
 const n=Number(key[1]||1),body=block(k).replace(new RegExp("^notes?[-_ ]?"+(key[1]||"")+"\\s*:\\s*","i"),"");
 const label=txt(x?.customLabel??x?.value?.customLabel).trim();
 const content=[label&&!/^notes?[-_ ]?\d*:?\s*$/i.test(label)?label:"",body].filter(Boolean).join("\n");
 if(!content)continue;if(n>=2&&n<=6){const path="note"+n;c.paper[path]=[c.paper[path],content].filter(Boolean).join("\n\n");}
 else c.notes=[c.notes,content].filter(Boolean).join("\n\n");
 }
 c.attacks=arr(d.weaponsList,100).map(w=>{const a=attackRow(),rawDamage=txt(v(w.dmg)),parts=rawDamage.split("/");a.name=txt(v(w.name))||"Атака";a.ability=ability(w.ability,"none");a.proficient=!!w.isProf;a.attackBonus=num(v(w.mod),-100,100);a.damageMod=/\[(STR|DEX|CON|INT|WIS|CHA)\]/i.test(parts[0]);a.damage=parts[0].replace(/[+-]\s*\[(STR|DEX|CON|INT|WIS|CHA)\]/gi,"").replace(/к/gi,"d").trim()||"1d4";a.type=(parts.slice(1).join("/")||"").trim();a.notes=txt(v(w.notes));try{rollFormula(a.damage,false,0,()=>1);}catch{a.notes+="\nИсходная формула: "+rawDamage;a.damage="0";}return a;});
 c.resources=Object.values(d.resources||{}).slice(0,100).map(r=>({name:txt(r.name),max:num(r.max,0,999),used:num(Number(r.max)-Number(r.current),0,num(r.max,0,999)),reset:r.isShortRest?"short":r.isLongRest?"long":"manual",shortRecover:num(r.shortRecover,0,999),notes:txt(r.notes)}));
 for(let i=1;i<=9;i++){const slot=d.spells?.["slots-"+i];if(slot)c.slots[i-1]={max:num(slot.value,0,99),used:num(slot.filled,0,num(slot.value,0,99))};}
 if(d.spellsPact?.value)c.pact={level:num(d.spellsPact.level,1,9,1),max:num(d.spellsPact.value,0,99),used:num(d.spellsPact.filled,0,99)};
 c.activeConditions=arr(d.conditions,30).map(x=>typeof x==="string"?x:x?.id).filter(x=>Object.hasOwn(conditions,x));c.exhaustion=num(d.exhaustion,0,6);c.conditions=arr(d.conditions,30).filter(x=>typeof x==="string"&&!Object.hasOwn(conditions,x)).join(", ");
 const lookup=spellLookup(catalog,ed),resolved=new Map(),unknown=new Map();
 const rawSpells=raw.spells||d.spells||{};
 for(const [items,isPrepared] of [[rawSpells.book,false],[rawSpells.prepared,true]]){
 for(const item of arr(items,500)){if(!item)continue;const t=obj(item),sid=txt(typeof item==="string"?item:v(t.id??t.spellId??t._id)),
 name=txt(v(t.name??t.title??t.englishName??t.nameEn))||txt(t.name?.ru??t.name?.en)||[...aliases(t)].find(x=>x!==spellToken(sid))||"";
 if(!sid&&!name)continue;const sourceClass=txt(v(t.className)),sourceRow=sourceClass?{name:sourceClass,subclass:txt(v(t.subclass))}:row;
 const match=lookup(item,sourceRow),key=match?match.id+"|"+classKey(match.className):norm(sid||name),map=match?resolved:unknown;
 const previous=map.get(key),entry=previous||(match?{...match,alwaysPrepared:t.alwaysPrepared===true}:{id:sid||name,name});
 entry.prepared=!!(entry.prepared||isPrepared||t.prepared===true);
 if(match&&t.alwaysPrepared===true)entry.alwaysPrepared=true;
 if(!match&&name&&!entry.name)entry.name=name;map.set(key,entry);
 }}
 // Reconcile ID-only references after processing both lists; ambiguous IDs stay unresolved.
 const cross=new Map();for(const item of [...arr(rawSpells.book,500),...arr(rawSpells.prepared,500)]){const sid=txt(v(item?.id??item?.spellId??item?._id));if(!sid)continue;
 const owner=txt(v(item.className)),r=lookup(item,owner?{name:owner,subclass:txt(v(item.subclass))}:row);if(!r)continue;const key=norm(sid);
 if(!cross.has(key))cross.set(key,new Set());cross.get(key).add(r.id+"|"+classKey(r.className));}
 for(const [sid,set] of cross){if(set.size!==1||!unknown.has(sid))continue;const entry=resolved.get([...set][0]);if(entry){entry.prepared ||= unknown.get(sid).prepared;unknown.delete(sid);}}
 c.spells=[...resolved.values()];c.unresolvedSpells=[...unknown.values()];
 return normalize(c);
}

// Soft limits are guidance only: text already stored/imported is not shortened.
// Browser inputs and rich-text ranges use UTF-16 offsets; no substring of a
// user's free-text field is taken, including when a surrogate pair crosses a limit.
const TEXT_LIMIT=10000, OWN_JSON_LIMIT=200000000, LSS_JSON_LIMIT=5000000;

function validateOwnRecord(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||!ownSchema(raw.schema))throw Error("Неподдерживаемая версия листа. Исходные данные не изменены.");
 const limits={workshopLinks:1000,classes:20,attacks:100,resources:100,spells:500,unresolvedSpells:500,slots:9,acEffects:100,
  activeConditions:30,log:50,effects:100,favorites:100,featureBindings:500,grimoire:GRIMOIRE_LIMIT,
  alchemyInventory:500,alchemyProducts:500,alchemyRecipes:alchemyRecipeLimit,actionTemplates:TEMPLATE_LIMIT,
  preparationSets:NAMED_SET_LIMIT,equipmentLoadouts:NAMED_SET_LIMIT};
 function list(v,max,path){
  if(v!=null&&(!Array.isArray(v)||v.length>max))throw Error("Некорректный или слишком большой список «"+path+"» (максимум "+max+"). Исходные данные сохранены для восстановления.");
 }
 for(const [key,max] of Object.entries(limits))list(raw[key],max,key);
 list(raw.actionPlan?.steps,PLAN_LIMIT,"actionPlan.steps");
 for(const [i,t] of (raw.actionTemplates||[]).entries())list(t?.steps,PLAN_LIMIT,"actionTemplates."+i+".steps");
 for(const [i,t] of (raw.preparationSets||[]).entries()){
  list(t?.classes,20,"preparationSets."+i+".classes");list(t?.spellKeys,500,"preparationSets."+i+".spellKeys");
 }
 for(const [key,ranges] of Object.entries(obj(raw.richText)))list(ranges,4096,"richText."+key);
 return raw;
}
function normalizeForStorage(raw){return normalize(validateOwnRecord(raw));}

function textLimit(path){
 if(/^attacks\.\d+\.notes$|^spells\.\d+\.notes$|^actionPlan\.steps\.\d+\.notes$/.test(path))return 1000;
 if(/^resources\.\d+\.notes$/.test(path))return 3000;
 return TEXT_LIMIT;
}
function longTextWarnings(c){
 const warnings=[];
 const check=(path,value)=>{if(typeof value==="string"&&value.length>textLimit(path))warnings.push({path,length:value.length,limit:textLimit(path)});};
 for(const k of ["name","race","background","alignment","concentration","conditions","features","feats","inventory","proficiencies","appearance","story","notes"])check(k,c[k]);
 for(const k of paperKeys)check("paper."+k,c.paper?.[k]);
 for(const group of ["attacks","resources","spells"])for(const [i,row] of (c[group]||[]).entries())check(group+"."+i+".notes",row.notes);
 for(const [i,row] of (c.actionPlan?.steps||[]).entries())check("actionPlan.steps."+i+".notes",row.notes);
 return warnings;
}
function importKind(raw,fileSize){
 if(!Number.isFinite(fileSize)||fileSize<0||fileSize>OWN_JSON_LIMIT)throw Error("Файл слишком большой (максимум 200 МБ).");
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Некорректный JSON листа.");
 if(raw.format==="alloria-characters-backup")return "backup";
 if(raw.format==="alloria-data-recovery")return "recovery";
 if(raw.jsonType==="character"&&String(raw.version)==="2"){
  if(fileSize>LSS_JSON_LIMIT)throw Error("Исходный файл LSS должен быть не больше 5 МБ.");
  return "lss";
 }
 if(ownSchema(raw.schema))return "sheet";
 if(Object.hasOwn(raw,"schema"))return "unsupported";
 throw Error("Неподдерживаемый формат листа. Исходный JSON не изменён.");
}

// Versioned storage, independent of the legacy application. A tab knows the
// revision of its *own* last committed snapshot; compare & write in the same
// transaction. Local drafts survive conflicts without modifying canonical data.
const STORAGE_DB="alloria-character-sheets-v2", LEGACY_DB="alloria-character-sheets-v1";
const storage=(()=>{
 const migrationKey="legacy-v1-import";
 const stores=["characters","recovery","meta"];
 const validRevision=n=>Number.isSafeInteger(n)&&n>=1;
 const validEnvelope=row=>!!row&&typeof row.id==="string"&&validRevision(row.revision)&&
   (row.deleted===true||row.data?.id===row.id);
 function transact(db,names,mode,run){
  return new Promise((resolve,reject)=>{
   let tx,result,failed=false;
   const fail=err=>{if(failed)return;failed=true;try{tx?.abort();}catch{}reject(err||Error("Операция с хранилищем прервана."));};
   try{
    tx=db.transaction(names,mode);
    tx.oncomplete=()=>{if(!failed)resolve(result);};
    tx.onabort=()=>fail(tx.error||Error("Операция с хранилищем прервана."));
    tx.onerror=()=>fail(tx.error||Error("Не удалось записать данные."));
    run(tx,value=>{result=value;},fail);
   }catch(err){fail(err);}
  });
 }
 function request(db,store,operation){
  return transact(db,[store],"readonly",(tx,done)=>{
   const req=operation(tx.objectStore(store));req.onsuccess=()=>done(req.result);
  });
 }
 // Existing databases are opened without initiating an upgrade. If the
 // name has never existed abort its creation, so no v1 store is created.
 function openExisting(idb,name){
  return new Promise((resolve,reject)=>{
   let empty=false,settled=false;
   const req=idb.open(name);
   req.onupgradeneeded=()=>{empty=true;req.transaction.abort();};
   req.onsuccess=()=>{if(settled)req.result.close();else{settled=true;resolve(req.result);}};
   req.onerror=()=>{if(settled)return;settled=true;if(empty)resolve(null);else reject(req.error||Error("Не удалось прочитать исходное хранилище."));};
   req.onblocked=()=>{if(!settled){settled=true;reject(Error("Исходное хранилище занято другой вкладкой."));}};
  });
 }
 function openNew(idb){
  return new Promise((resolve,reject)=>{
   const req=idb.open(STORAGE_DB,1);let settled=false;
   req.onupgradeneeded=()=>{for(const name of stores)if(!req.result.objectStoreNames.contains(name))req.result.createObjectStore(name,{keyPath:"id"});};
   req.onsuccess=()=>{if(settled)req.result.close();else{settled=true;const db=req.result;db.onversionchange=()=>db.close();resolve(db);}};
   req.onerror=()=>{if(!settled){settled=true;reject(req.error||Error("Не удалось открыть хранилище листов."));}};
   req.onblocked=()=>{if(!settled){settled=true;reject(Error("Хранилище занято другой вкладкой."));}};
  });
 }
 async function legacyRows(idb){
  const db=await openExisting(idb,LEGACY_DB);
  if(!db)return {exists:false,rows:[]};
  try{
   if(!db.objectStoreNames.contains("characters"))return {exists:true,rows:[],unsupported:true};
   return {exists:true,rows:await request(db,"characters",s=>s.getAll())};
  }finally{db.close();}
 }
 async function readRaw(idb,name){
  const db=await openExisting(idb,name);
  if(!db)return {name,exists:false};
  try{
   const result={name,exists:true,version:db.version};
   for(const store of stores)if(db.objectStoreNames.contains(store))result[store]=await request(db,store,s=>s.getAll());
   return result;
  }finally{db.close();}
 }
 async function migrate(idb,db){
  const initial=await request(db,"meta",s=>s.get(migrationKey));
  if(initial)return initial;
  const legacy=await legacyRows(idb);
  const prepared=legacy.rows.map(raw=>{
   try{
    const c=normalizeForStorage(raw);
    if(typeof raw.id!=="string"||!raw.id||raw.id!==c.id)throw Error("Исходный идентификатор не поддерживается.");
    return {raw,data:c};
   }catch(err){return {raw,error:err.message||"Не удалось прочитать исходный лист."};}
  });
  // Two tabs may read v1 simultaneously; the migration flag is compared
  // inside the same v2 transaction as every insert. No partial first run.
  return transact(db,stores,"readwrite",(tx,done,fail)=>{
   const meta=tx.objectStore("meta"),characters=tx.objectStore("characters"),recovery=tx.objectStore("recovery");
   const marker=meta.get(migrationKey);
   marker.onsuccess=()=>{
    if(marker.result){done(marker.result);return;}
    const keys=characters.getAllKeys();
    keys.onsuccess=()=>{
     try{
      const used=new Set(keys.result);let imported=0,recovered=0;
      for(const row of prepared){
       if(!row.data||used.has(row.data.id)){
        recovery.add({id:"legacy:"+id(),kind:"legacy",snapshot:row.raw,sourceId:row.raw?.id??"",reason:row.error||"Совпадающий ID уже существует.",time:Date.now(),token:id()});recovered++;continue;
       }
       characters.add({id:row.data.id,revision:1,data:row.data});
       // Retain the exact pre-migration row even if a rolled-back old app later edits v1.
       recovery.add({id:"original:"+id(),kind:"migration-original",snapshot:row.raw,sourceId:row.data.id,time:Date.now(),token:id()});
       used.add(row.data.id);imported++;
      }
      const result={id:migrationKey,sourceExists:legacy.exists,unsupported:legacy.unsupported===true,imported,recovered,time:Date.now()};
      meta.add(result);done(result);
     }catch(err){fail(err);}
    };
   };
  });
 }
 async function initialize(idb){
  const db=await openNew(idb);
  try{return {db,migration:await migrate(idb,db)};}catch(err){db.close();throw err;}
 }
 const rows=db=>request(db,"characters",s=>s.getAll());
 const drafts=db=>request(db,"recovery",s=>s.getAll());
 const get=(db,key)=>request(db,"characters",s=>s.get(key));
 function compareWrite(db,snapshot,expected,draftId,deleting=false,journalToken=null){
  return transact(db,["characters","recovery"],"readwrite",(tx,done,fail)=>{
   const chars=tx.objectStore("characters"),recovery=tx.objectStore("recovery");
   const req=chars.get(snapshot.id);
   req.onsuccess=()=>{
    try{
     const current=req.result,revision=current?.revision??null;
     const allowed=current===undefined?expected===null:validEnvelope(current)&&!current.deleted&&revision===expected&&revision<Number.MAX_SAFE_INTEGER;
     if(!allowed){
      const draft={id:draftId,kind:deleting?"delete-conflict":"conflict",sourceId:snapshot.id,snapshot,expectedRevision:expected,
       observedRevision:revision,deleted:current?.deleted===true,time:Date.now(),token:id(),journalToken};
      recovery.put(draft);done({ok:false,revision,deleted:draft.deleted,draft});return;
     }
     const next=(revision||0)+1;
     const record=deleting?{id:snapshot.id,revision:next,deleted:true,deletedAt:Date.now()}:{id:snapshot.id,revision:next,data:snapshot,writeToken:journalToken};
     if(!deleting){if(snapshot.schema!==SCHEMA)throw Error("Версия сохраняемого листа не поддерживается.");validateOwnRecord(snapshot);}
     chars.put(record);done({ok:true,revision:next,deleted:deleting});
    }catch(err){fail(err);}
   };
  });
 }
 // A page may die before the asynchronous IDB write commits. The bounded
 // localStorage journal is recovered only as an independent draft; it
 // can never write to the canonical characters store, even after deletion.
 // The immutable token makes recovery idempotent across concurrent tabs.
 function recoverJournal(db,entry){
  return transact(db,["characters","recovery"],"readwrite",(tx,done,fail)=>{
   const chars=tx.objectStore("characters"),rec=tx.objectStore("recovery"),key="journal:"+entry.token;
   const prior=rec.get(key);
   prior.onsuccess=()=>{
    if(prior.result){done({kind:"already"});return;}
    const getChar=chars.get(entry.sourceId);
    getChar.onsuccess=()=>{
     const current=getChar.result;
     if(current?.writeToken===entry.token&&!current.deleted&&validEnvelope(current)){done({kind:"acknowledged"});return;}
     const getConflict=rec.get("tab:"+entry.tab+":"+entry.sourceId);
     getConflict.onsuccess=()=>{
      try{
       if(getConflict.result?.journalToken===entry.token){done({kind:"acknowledged"});return;}
       let reason="Вкладка закрылась до подтверждения записи. Исходный лист не изменён.";
       try{validateOwnRecord(entry.snapshot);}catch(err){reason+=" "+err.message;}
       const draft={id:key,kind:"interrupted",sourceId:entry.sourceId,snapshot:entry.snapshot,expectedRevision:entry.expectedRevision,
         observedRevision:current?.revision??null,deleted:current?.deleted===true,time:entry.time,token:entry.token,reason};
       rec.add(draft);done({kind:"recovered",draft});
      }catch(err){fail(err);}
     };
    };
   };
  });
 }
 function addBatch(db,characters){
  return transact(db,["characters"],"readwrite",(tx,done)=>{
   const store=tx.objectStore("characters");
   for(const c of characters){if(c.schema!==SCHEMA)throw Error("Версия сохраняемого листа не поддерживается.");validateOwnRecord(c);store.add({id:c.id,revision:1,data:c});}
   done(characters.length);
  });
 }
 function restoreDraft(db,key,token,c){
  return transact(db,["characters","recovery"],"readwrite",(tx,done,fail)=>{
   const rec=tx.objectStore("recovery"),req=rec.get(key);
   req.onsuccess=()=>{
    try{
     const draft=req.result;if(!draft||draft.token!==token||draft.recoveredId)throw Error("Черновик уже изменён или восстановлен. Откройте список заново.");
     tx.objectStore("characters").add({id:c.id,revision:1,data:c});
     rec.put({...draft,recoveredId:c.id,recoveredAt:Date.now()});done(c.id);
    }catch(err){fail(err);}
   };
  });
 }
 function preserveRaw(db,raw,reason="Неподдерживаемая версия JSON."){
  return transact(db,["recovery"],"readwrite",(tx,done)=>{
   const draft={id:"raw:"+id(),kind:"unsupported",snapshot:raw,reason,time:Date.now(),token:id()};
   tx.objectStore("recovery").add(draft);done(draft);
  });
 }
 return {initialize,legacyRows,readRaw,rows,drafts,get,compareWrite,recoverJournal,addBatch,restoreDraft,preserveRaw,validEnvelope,STORAGE_DB,LEGACY_DB};
})();

return {acceptWorkshop,claimImportedSpell,grantSpellLookup,specialCasting,spendSpecial,classJournal,editClassFeature,chooseFeature,classMechanics,classResult,classSpellMode,syncOfflineResources,classResourceMax,classResourceReset,classResourceRecovery,resourceSpent,changeGrantResource,classRank,spellLookup,normalizeLayout,layoutPattern,workspaceOf,predefinedLayout,defaultLayoutPresets,layoutLimits,moveLayoutBlock,ribsCheck,woundDay,dailyWound,wounds,maims,woundState,score,reconcile,addWound,activateWounds,treat,rested,fatigue,advanceClock,watchCheck,campRecovery,campPlan,startCamp,endCamp,SCHEMA,ownSchema,validateOwnRecord,normalizeForStorage,TEXT_LIMIT,OWN_JSON_LIMIT,LSS_JSON_LIMIT,textLimit,longTextWarnings,importKind,storage,grimoireCard,putGrimoire,learnGrimoire,forgetGrimoire,exportGrimoire,importGrimoire,alchemyRecipeLimit,alchemyCardIdentity,alchemyRecipeIdentity,normalizeAlchemyRecipe,normalizeAlchemyRecipes,normalizeAlchemyInventory,normalizeAlchemyProducts,normalizeAlchemyDraft,featureBinding,saveFeatureBinding,deleteFeatureBinding,previewFeatureBinding,useFeatureBinding,reactionReason,spendReaction,classKey,preparationSetScopes,savePreparationSet,renamePreparationSet,copyPreparationSet,deletePreparationSet,previewPreparationSet,applyPreparationSet,normalizePreparationSets,activeLoadout,saveEquipmentLoadout,renameEquipmentLoadout,copyEquipmentLoadout,deleteEquipmentLoadout,previewEquipmentLoadout,applyEquipmentLoadout,normalizeEquipmentLoadouts,attackAvailable,acEffectAvailable,effectAvailable:generalEffectAvailable,dead,concentrationRef,setConcentration,syncConcentration,saveActionTemplate,renameActionTemplate,updateActionTemplate,copyActionTemplate,deleteActionTemplate,applyActionTemplate,normalizeActionTemplates,normalizeMovement,movementStatus,move,addDash,clearMovement,classSpellLevel,castOptions,castSpell,effectRow,effectError,effectActive,effectPreview,advanceTurn,rollDamage,spellKey,normalizeActionPlan,normalizeFavorites,slotSuggestion,applySlotSuggestion,proposedSlots:slotSuggestion,applySuggestedSlots:applySlotSuggestion,armorClass,acFormula,spellRules,spellMode,spellReady,featureAlways,newSpell,setPrepared,setAllPrepared,preparation,conditions,activeSet,incapacitated,effectiveSpeed,effectiveMaxHP,setCondition,rollEffects,testRoll,rerollTest,concentrationDC,importLSS,abilities,skills,classes,defaults,casterDefaults,num,norm,id,classRow,attackRow,resourceRow,blank,normalize,level,mod,pb,skill,save,attack,damageBonus,magicAttack,magicDC,initiative,passive,signed,rand,d20,rollFormula,damage,heal,hitDie,rest,spellAccess};
});
