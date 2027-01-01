/* Alloria. Hamund I–III: a character's harvesting session; no server or clock dependency. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.AlloriaHarvest=api;})(typeof globalThis!=="undefined"?globalThis:this,()=>{
"use strict";
const typeSkills=Object.freeze({aberration:"arcana",celestial:"arcana",elemental:"arcana",fey:"arcana",fiend:"arcana",undead:"arcana",giant:"medicine",humanoid:"medicine",dragon:"nature",beast:"nature",monstrosity:"nature",plant:"nature",construct:"investigation",ooze:"investigation"});
const sizes=["tiny","small","medium","large","huge","gargantuan"];
const genericParts=Object.freeze([["blood","Кровь или жидкость",5],["soft","Мягкая ткань",5],["hard","Плотная ткань",5],["bone","Кость",10],["eye","Глаз",10],["organ","Внутренний орган",10],["limb","Простая конечность",15],["hide","Шкура или панцирь",15],["wing","Сложная конечность",20],["brain","Мозг",20]].map(([id,name,dc])=>Object.freeze({id,name,dc})));
const ok=(v,m)=>{if(!v)throw Error(m);};
const own=(o,k)=>Object.hasOwn(o,k),obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const safeId=x=>typeof x==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,199}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);
const str=(v,n=300)=>typeof v==="string"?v.slice(0,n).trim():"";
const record=x=>obj(x)?x:{};
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const numberOrNull=(v,limit)=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=limit?v:null;
function crValue(raw){const parts={"1/8":0.125,"1/4":0.25,"1/2":0.5};
 if(typeof raw==="string"&&own(parts,raw.trim()))return parts[raw.trim()];
 const v=typeof raw==="string"&&/^\d+(?:[.,]\d+)?$/.test(raw.trim())?Number(raw.trim().replace(",",".")):raw;
 ok([0.125,0.25,0.5].includes(v)||integer(v,0,100),"Укажите показатель опасности: 0, 1/8, 1/4, 1/2 или целое число.");return v;
}
const assessDC=cr=>8+Math.floor(crValue(cr));
function genericRow(partId,size){const part=genericParts.find(x=>x.id===partId);ok(part&&sizes.includes(size),"Выберите вид трофея и размер существа.");
 return {id:"generic-"+part.id,name:part.name,dc:part.dc,dcText:String(part.dc),quantity:part.id==="blood"?[1,2,3,5,7,9][sizes.indexOf(size)]:1,unit:part.id==="blood"?"фл.":"шт.",quantityText:"",priceGp:null,priceText:"Нет установленной цены",weightLb:null,weightText:"",craft:"",effect:"",requirements:"",requiresSpiritPaper:false,requiresEnchantedVial:false,hazardousUse:false,page:134,sourceVolume:3};
}
function cleanRow(o,kind){ok(obj(o)&&safeId(o.id)&&str(o.name),"Некорректная строка трофея.");
 const row={id:o.id,name:str(o.name,400),dc:integer(o.dc,0,999)?o.dc:null,dcText:str(o.dcText,300),quantity:integer(o.quantity,1,9999)?o.quantity:null,unit:str(o.unit,100),quantityText:str(o.quantityText,300),priceGp:numberOrNull(o.priceGp,1e15),priceText:str(o.priceText,300),weightLb:numberOrNull(o.weightLb,1e12),weightText:str(o.weightText,300),craft:str(o.craft,1200),effect:str(o.effect,10000),requirements:str(o.requirements,4000),requiresSpiritPaper:o.requiresSpiritPaper===true,requiresEnchantedVial:o.requiresEnchantedVial===true,hazardousUse:o.hazardousUse===true,page:integer(o.page,1,9999)?o.page:null};
 if(row.requiresSpiritPaper&&o.repeatDcStep===2)row.repeatDcStep=2;
 if([1,2,3].includes(o.sourceVolume))row.sourceVolume=o.sourceVolume;
 if(kind==="trinket")row.roll=str(String(o.roll??""),100);
 if(o.requiresGm===true||o.manual===true)row.requiresGm=true;
 return row;
}
function cleanMonster(o){ok(obj(o)&&safeId(o.id)&&str(o.name),"Не выбрано чудовище.");
 const rows=[],trinkets=[],seen=new Set();for(const [kind,input,output] of [["part",o.rows,rows],["trinket",o.trinkets,trinkets]]){
 ok(input==null||(Array.isArray(input)&&input.length<=200),"Слишком много строк у одной туши.");
 for(const raw of input||[]){const x=cleanRow(raw,kind);ok(!seen.has(x.id),"В таблице повторяется ID строки.");seen.add(x.id);output.push(x);}}
 ok(rows.length+trinkets.length>0,"Добавьте хотя бы одну подтверждённую мастером строку.");
 return {id:o.id,name:str(o.name,400),notes:str(o.notes,10000),requiresGm:o.requiresGm===true,...(o.manualHarvest===true?{manualHarvest:true}:{}),volume:[1,2,3].includes(o.volume)?o.volume:null,page:integer(o.page,1,9999)?o.page:null,rows,trinkets};
}
const ids=(x,legal)=>[...new Set((Array.isArray(x)?x:[]).filter(k=>legal.has(k)))];
function cleanConfig(o){ok(obj(o),"Не задана туша.");const monster=cleanMonster(o.monster);
 const manual=monster.manualHarvest===true;
 ok(manual||own(typeSkills,o.type)&&sizes.includes(o.size),"Укажите тип и размер чудовища.");const cr=manual&&(o.cr==null||o.cr==="")?null:crValue(o.cr);
 const manualSteps=manual?o.manualSteps??0:0;ok(integer(manualSteps,0,5),"Подтвердите от 0 до 5 завершённых этапов работ.");
 const condition=o.condition??0;ok([-5,0,5].includes(condition),"Неизвестное состояние туши.");
 const age=o.ageMinutes==null||o.ageMinutes===""?null:Number(o.ageMinutes);ok(age===null||Number.isFinite(age)&&age>=0&&age<=1e9,"Некорректное время после смерти.");
 const legal=new Set([...monster.rows,...monster.trinkets].map(x=>x.id)),dcOverrides={};
 ok(!manual||!Object.keys(record(o.dcOverrides)).length,"Для этой особой разделки СЛ не устанавливается.");
 for(const [k,v] of Object.entries(record(o.dcOverrides))){ok(legal.has(k)&&integer(v,0,999),"Недопустимая СЛ строки.");dcOverrides[k]=v;}
 return {monster,type:manual&&!own(typeSkills,o.type)?null:o.type,size:manual&&!sizes.includes(o.size)?null:o.size,cr,condition,harvester:o.harvester==="partner"?"partner":"self",ageMinutes:age,decay:!manual&&o.decay===true,danger:!manual&&o.danger===true,...(manual?{manualSteps}:{}),helper:o.helper===true,book:o.book===true,spoiledIds:ids(o.spoiledIds,legal),excludedIds:ids(o.excludedIds,legal),gearIds:ids(o.gearIds,legal),dcOverrides};
}
function rollValue(o){if(typeof o==="number")o={total:o};ok(obj(o)&&integer(o.total,-99999,99999),"Введите целый итог проверки с учётом всех бонусов.");ok(o.blocked!==true,"Эта проверка недоступна.");return {total:o.total,fail:o.fail===true};}
const blank=()=>({version:1,draft:null,inventory:[]});
function fresh(config){const c=cleanConfig(config);return {stage:c.monster.manualHarvest?"harvest":"assessment",config:c,assessmentTotal:null,assessmentFail:false,assessments:[],harvestTotal:null,harvestFail:false,paperTotals:{},paperFails:{},paperAttempts:{},selected:[]};}
function start(state,config,replace=false){ok(state?.version===1&&Array.isArray(state.inventory),"Некорректное состояние разделки.");
 ok(!state.draft||state.draft.stage==="done"||replace===true,"Подтвердите замену незавершённой туши.");return {...state,draft:fresh(config)};
}
function assess(s,total=null,actor="self",helps=s.draft?.config?.helper===true){const d=s.draft;
 ok(d&&["assessment","harvest"].includes(d.stage)&&d.harvestTotal===null&&!Object.keys(d.paperTotals).length,"Оценка уже завершена.");ok(!d.config.monster.manualHarvest,"Эта особая разделка проводится без проверок.");
 ok(actor==="self"||actor==="partner","Выберите оценщика.");ok(!d.assessments.some(x=>x.actor===actor),"Этот персонаж уже оценивал данную тушу.");
 if(total===null){ok(d.stage==="assessment","Этап оценки уже пройден.");return {...s,draft:{...d,stage:"harvest"}};}
 const v=rollValue(total),assessments=[...d.assessments,{actor,...v,helps:helps===true}];
 return {...s,draft:{...d,stage:"harvest",assessmentTotal:v.total,assessmentFail:v.fail,assessments}};
}
// Assessment can reveal a requirement the table did not yet know. Refine the
// physical conditions once known, before any extraction result has been recorded.
function prepare(s,patch){const d=s.draft;
 ok(d?.stage==="harvest"&&d.harvestTotal===null&&!Object.keys(d.paperTotals).length,"После начала разделки изменять условия нельзя.");
 ok(obj(patch),"Некорректные условия добычи.");
 const allowed=["condition","ageMinutes","decay","danger","spoiledIds","excludedIds","dcOverrides","gearIds",...(d.config.monster.manualHarvest?["manualSteps"]:[])];
 for(const k of Object.keys(patch))ok(allowed.includes(k),"После оценки нельзя менять чудовище, участников или результаты проверок.");
 return {...s,draft:{...d,config:cleanConfig({...d.config,...patch})}};
}
function minutes(dc,size){ok(typeof dc==="number"&&Number.isFinite(dc)&&sizes.includes(size),"Не определено время сбора.");return Math.max(0,dc)*(size==="gargantuan"?2:size==="huge"?1:.2);}
function decayNotes(age,on){if(!on||age===null||!Number.isFinite(age))return [];const notes=[];
 if(age>=60)notes.push("Мастер проверяет пригодность шкуры.");
 if(age>=1440)notes.push("Мастер проверяет кровь и мягкие ткани, в том числе глаза.");
 if(age>=4320)notes.push("Мастер проверяет внутренние органы.");
 if(age>=10080)notes.push("Мягкие ткани обычно непригодны. Кости, когти и зубы могут сохраниться.");
 return notes;
}
function rowCondition(c,r){if(c.excludedIds.includes(r.id))return "Пропущено игроком или мастером.";
 if(c.spoiledIds.includes(r.id))return "Мастер признал материал непригодным.";
 if((r.requiresSpiritPaper||r.requiresEnchantedVial)&&(c.ageMinutes===null||c.ageMinutes>1))return "Начать извлечение нужно не позже минуты после смерти.";
 if((r.requiresSpiritPaper||r.requiresEnchantedVial||r.requirements||r.requiresGm||c.monster.requiresGm)&&!c.gearIds.includes(r.id))return "Не подтверждены условия добычи.";
 return "";
}
const target=(c,r)=>{const base=own(c.dcOverrides,r.id)?c.dcOverrides[r.id]:r.dc;return base===null?null:base+c.condition;};
function recordRoll(s,kind,total,rowId){const d=s.draft;ok(d&&d.stage==="harvest","Перейдите к этапу разделки.");ok(!d.config.monster.manualHarvest,"Эта особая разделка проводится без проверок.");const v=rollValue(total);
 if(kind==="harvest"){ok(d.harvestTotal===null,"Общая проверка уже записана.");return {...s,draft:{...d,harvestTotal:v.total,harvestFail:v.fail}};}
 ok(kind==="paper"&&safeId(rowId),"Неизвестная проверка.");const r=d.config.monster.rows.find(x=>x.id===rowId);
 ok(r?.requiresSpiritPaper,"Материал не требует духовной бумаги.");const past=d.paperAttempts[rowId]||[];
 if(past.length){ok(r.repeatDcStep===2,"Для этого материала проверка уже записана.");const last=past[past.length-1];ok(!last.fail&&last.total>=target(d.config,r)+2*(past.length-1),"После провала извлечь ещё одно воспоминание нельзя.");}
 ok(past.length<500,"Достигнут предел записей для этой части.");
 const why=rowCondition(d.config,r);ok(!why,why);ok(target(d.config,r)!==null,"Сначала должна быть определена СЛ этой части.");
 return {...s,draft:{...d,paperTotals:{...d.paperTotals,[rowId]:v.total},paperFails:{...d.paperFails,[rowId]:v.fail},paperAttempts:{...d.paperAttempts,[rowId]:[...past,v]}}};
}
function extract(s,total=null,paperTotals={}){ok(s.draft?.stage==="harvest","Попытка разделки уже завершена или не начата.");
 if(s.draft.config.monster.manualHarvest)ok(total===null&&!Object.keys(record(paperTotals)).length,"Эта особая разделка проводится без проверок.");
 let t=total===null?s:recordRoll(s,"harvest",total);for(const [k,v] of Object.entries(record(paperTotals))){if(v!==null)t=recordRoll(t,"paper",v,k);}
 return {...t,draft:{...t.draft,stage:"selection"}};
}
function preview(s,actor=s.draft?.config?.harvester){const d=s.draft;ok(d&&d.config,"Сначала выберите тушу.");const c=d.config;
 // A source-tagged Tarrasque is a separate labor schedule, not an ordinary row
 // whose unknown DC can be set to zero. Master confirms actual completed stages.
 if(c.monster.manualHarvest){const rows=[];for(const [kind,input] of [["part",c.monster.rows],["trinket",c.monster.trinkets]])for(const r of input){
  const reason=c.excludedIds.includes(r.id)||c.spoiledIds.includes(r.id)?"Недоступно по решению мастера.":!c.manualSteps?"Не подтверждён завершённый этап работ.":!c.gearIds.includes(r.id)?"Мастер должен подтвердить добычу этой части.":"";
  rows.push({...r,kind,threshold:null,eligible:!reason,reason,minutes:null,risk:false,paperAvailable:false});}
 return {assessmentDc:null,assessSucceeded:false,advantage:false,assessmentMinutes:0,manualSteps:c.manualSteps,rows,decayNotes:[]};}
 const assessmentDc=assessDC(c.cr);
 const assessSucceeded=d.assessments.some(x=>!x.fail&&x.total>=assessmentDc);
 const rows=c.monster.rows.map(r=>{const threshold=target(c,r),total=r.requiresSpiritPaper?(d.paperTotals[r.id]??null):d.harvestTotal,fail=r.requiresSpiritPaper?d.paperFails[r.id]===true:d.harvestFail;
 const excluded=rowCondition(c,r),attempts=d.paperAttempts[r.id]||[],repeat=r.repeatDcStep===2,repeatCount=repeat?attempts.filter((a,i)=>!a.fail&&a.total>=threshold+2*i).length:0,canRepeat=repeat&&!excluded&&threshold!==null&&attempts.length===repeatCount&&attempts.length<500&&d.stage==="harvest";
 const reason=excluded||(threshold===null?"Мастер должен указать порог.":repeat&&repeatCount>0?"":total===null?r.requiresSpiritPaper?"Нужна отдельная проверка Мудрости (Религия).":"Общая проверка не выполнена.":fail?"Проверка провалена.":total<threshold?"Не достигнута СЛ.":"");
 return {...r,kind:"part",threshold,eligible:!reason,reason,paperAvailable:r.requiresSpiritPaper&&!excluded&&threshold!==null&&d.stage==="harvest"&&(!own(d.paperTotals,r.id)||canRepeat),...(repeat?{repeatCount,canRepeat,nextThreshold:threshold===null?null:threshold+2*repeatCount,quantity:repeatCount||r.quantity}:{}),minutes:r.requiresSpiritPaper?10*(repeat&&repeatCount?repeatCount:1):threshold===null?null:minutes(threshold,c.size),risk:!excluded&&c.danger&&r.hazardousUse&&threshold!==null&&total!==null&&(fail||total<threshold)};});
 for(const r of c.monster.trinkets){const reason=c.excludedIds.includes(r.id)||c.spoiledIds.includes(r.id)?"Недоступно по решению мастера.":(c.monster.requiresGm||r.requiresGm)&&!c.gearIds.includes(r.id)?"Сначала подтвердите условия мастера.":"";
 rows.push({...r,kind:"trinket",threshold:null,eligible:!reason,reason,minutes:0,risk:false});}
 return {assessmentDc,assessSucceeded,advantage:d.assessments.some(x=>(x.helps||x.actor===actor)&&!x.fail&&x.total>=assessmentDc),assessmentMinutes:d.assessments.length,rows,decayNotes:decayNotes(c.ageMinutes,c.decay)};
}
function selection(d,spec,rows){ok(Array.isArray(spec)&&spec.length<=400,"Некорректный выбор добычи.");const seen=new Set(),out=[];
 for(const raw of spec){ok(obj(raw)&&safeId(raw.id)&&!seen.has(raw.id),"Повтор или ошибка в выборе добычи.");seen.add(raw.id);
 const x=rows.find(y=>y.id===raw.id);ok(x&&x.eligible,"Этот трофей недоступен.");
 if(d.config.monster.manualHarvest)ok(raw.quantity!==undefined,"Мастер должен указать количество каждой выбранной части.");
 const q=raw.quantity===undefined?x.quantity:raw.quantity;ok(integer(q,1,9999),"Количество согласует мастер: укажите целое число от 1 до 9999.");if(d.config.monster.manualHarvest&&x.quantity!==null)ok(q<=x.quantity,"Нельзя принять больше количества из таблицы.");if(!d.config.monster.manualHarvest&&x.repeatDcStep===2)ok(q<=x.repeatCount,"Нельзя принять больше воспоминаний, чем успешно извлечено.");out.push({id:x.id,quantity:q});}
 if(d.config.monster.manualHarvest)ok(out.length<=d.config.manualSteps,"Число выбранных частей превышает число завершённых этапов работ.");return out;
}
function entrySignature(v){return JSON.stringify([v.monsterId,v.monsterName,v.volume,v.kind,v.row]);}
function confirm(s,spec){const d=s.draft;ok(d?.stage==="selection","Сначала зафиксируйте проверку; уже принятую добычу нельзя получить дважды.");
 const c=d.config,view=preview(s),selected=selection(d,spec,view.rows);const inventory=s.inventory.map(x=>({...x})),groups=new Map(inventory.map(x=>[entrySignature(x),x])),keys=new Set(inventory.map(x=>x.key));
 let n=1;for(const x of selected){const kind=c.monster.rows.some(y=>y.id===x.id)?"part":"trinket",row=(kind==="part"?c.monster.rows:c.monster.trinkets).find(y=>y.id===x.id);
 const entry={monsterId:c.monster.id,monsterName:c.monster.name,volume:row.sourceVolume??c.monster.volume,page:row.page??c.monster.page,kind,row,quantity:x.quantity},sig=entrySignature(entry),old=groups.get(sig);
 if(old){ok(old.quantity+entry.quantity<=9999,"Слишком много единиц в одной стопке (9999).");old.quantity+=entry.quantity;}
 else{ok(inventory.length<1000,"В сумке максимум 1000 разных трофеев.");while(keys.has("trophy-"+n))n++;entry.key="trophy-"+n++;keys.add(entry.key);inventory.push(entry);groups.set(sig,entry);}}
 return {...s,inventory,draft:{...d,stage:"done",selected}};
}
function setQuantity(s,key,n){ok(s.inventory.some(x=>x.key===key)&&integer(n,0,9999),"Выберите трофей и целое количество 0–9999.");
 return {...s,inventory:n===0?s.inventory.filter(x=>x.key!==key):s.inventory.map(x=>x.key===key?{...x,quantity:n}:x)};}
function normalize(raw){const s=blank();if(!obj(raw)||raw.version!==1)return s;
 const seen=new Set();for(const x of (Array.isArray(raw.inventory)?raw.inventory:[]).slice(0,1000)){
 try{ok(obj(x)&&safeId(x.key)&&!seen.has(x.key)&&safeId(x.monsterId)&&str(x.monsterName)&&["part","trinket"].includes(x.kind)&&integer(x.quantity,1,9999),"");
 const row=cleanRow(x.row,x.kind);seen.add(x.key);s.inventory.push({monsterId:x.monsterId,monsterName:str(x.monsterName,400),volume:[1,2,3].includes(x.volume)?x.volume:null,page:integer(x.page,1,9999)?x.page:null,kind:x.kind,row,quantity:x.quantity,key:x.key});}catch{}}
 if(!raw.draft)return s;const d=raw.draft;
 try{let t=start(s,d.config);ok(["assessment","harvest","selection","done"].includes(d.stage),"");
 if(t.draft.config.monster.manualHarvest){
 ok(d.stage!=="assessment"&&d.assessmentTotal==null&&d.harvestTotal==null&&!Object.keys(record(d.paperTotals)).length&&!Object.keys(record(d.paperAttempts)).length&&(!Array.isArray(d.assessments)||!d.assessments.length),"");
 if(d.stage==="selection"||d.stage==="done")t=extract(t);
 if(d.stage==="done")t.draft={...t.draft,stage:"done",selected:selection(t.draft,d.selected,preview(t).rows)};
 }else if(d.stage!=="assessment"){
 const assessments=Array.isArray(d.assessments)?d.assessments:(d.assessmentTotal==null?[]:[{actor:"self",total:d.assessmentTotal,fail:d.assessmentFail}]);
 ok(assessments.length<=2,"");if(!assessments.length)t=assess(t,null);
 for(const a of assessments)t=assess(t,a,a.actor,a.helps??d.config.helper);
 if(d.harvestTotal!=null)t=recordRoll(t,"harvest",{total:d.harvestTotal,fail:d.harvestFail});
 if(obj(d.paperAttempts)){for(const [id,a] of Object.entries(d.paperAttempts)){ok(Array.isArray(a)&&a.length<=500,"");for(const v of a)t=recordRoll(t,"paper",v,id);}}
 else {for(const [id,v] of Object.entries(record(d.paperTotals)))t=recordRoll(t,"paper",{total:v,fail:d.paperFails?.[id]},id);}
 if(d.stage==="selection"||d.stage==="done")t=extract(t);
 if(d.stage==="done")t.draft={...t.draft,stage:"done",selected:selection(t.draft,d.selected,preview(t).rows)};
 }s.draft=t.draft;
 }catch{s.draft=null;}return s;
}
function rollPlan(M,c,config,stage,options={}){ok(["assessment","harvest","paper"].includes(stage)&&own(typeSkills,config.type),"Неизвестная проверка.");ok(!config.monster?.manualHarvest,"Эта особая разделка проводится без проверок.");
 const ability=stage==="assessment"?"int":stage==="paper"?"wis":"dex",skill=stage==="paper"?"religion":typeSkills[config.type],tool=stage==="harvest"&&options.tool===true;
 const rank=tool?1:(c.skills?.[skill]?.rank??0),extra=(tool?0:c.skills?.[skill]?.bonus??0)+(Number(options.bonus)||0);ok(Number.isInteger(extra)&&Math.abs(extra)<=1998,"Некорректный бонус проверки.");
 const a=M.mod(c,ability),p=rank*M.pb(c);const adv=stage==="assessment"&&config.book?"справочник Хамунда":stage!=="assessment"&&options.assessed?"успешная оценка":"";
 return {bonus:a+p+extra,kind:tool?"mod":"skill",key:tool?ability:skill,mode:["normal","adv","dis"].includes(options.manual)?options.manual:"normal",context:{harvestAbility:ability,harvestAdvantage:adv},terms:[[M.abilities[ability],a],[tool?"Владение инструментом":"Владение: "+M.skills[skill][0],p],["Другие бонусы",extra]],label:(stage==="assessment"?"Оценка":stage==="paper"?"Духовная бумага":"Разделка")+": "+M.abilities[ability]+" ("+(tool?"инструмент":M.skills[skill][0])+")"};
}
function roll(M,c,spec,random){const p=rollPlan(M,c,{type:spec.type,book:spec.book,helper:spec.helper!==false,monster:spec.monster},spec.stage,spec);
 return {...M.testRoll(c,p.bonus,p.kind,p.key,{...(spec.context||{}),...p.context},p.mode,random,spec.useInspiration===true),ability:p.context.harvestAbility,skill:p.key,label:p.label};}
return {typeSkills,sizes,genericParts,genericRow,assessDC,minutes,decayNotes,normalize,start,assess,prepare,recordRoll,extract,preview,confirm,setQuantity,rollPlan,roll};
});
