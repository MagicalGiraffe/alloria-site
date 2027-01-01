/* Local fictional D&D alchemy inventory, gathering and brewing. No network sync. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.AlloriaAlchemy=api;})(typeof globalThis!=="undefined"?globalThis:this,()=>{
"use strict";
const E=v=>String(v??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const roles={base:"Основа",catalyst:"Катализатор",stabilizer:"Стабилизатор",modifier:"Модификатор"};
const types={plant:"Растение",fungus:"Гриб",mineral:"Минерал",animal:"Животный",magical:"Магический"};
const rarities={common:"Обычный",uncommon:"Необычный",rare:"Редкий","very-rare":"Очень редкий",legendary:"Легендарный"};
const by=(list,id)=>list.find(x=>x.id===id);
const label=(map,k)=>Object.hasOwn(map,k)?map[k]:k||"Не указано";
const norm=v=>String(v??"").normalize("NFC").toLowerCase().replace(/ё/g,"е").trim();
const qty=v=>{if(typeof v!=="number"&&typeof v!=="string"||String(v).trim()===""||!Number.isInteger(Number(v))||Number(v)<1||Number(v)>9999)throw Error("Укажите количество от 1 до 9999.");return Number(v);};
const whole=v=>{if(typeof v!=="number"&&typeof v!=="string"||String(v).trim()===""||!Number.isInteger(Number(v))||Math.abs(Number(v))>999)throw Error("Укажите целый результат броска (от −999 до 999).");return Number(v);};
const list=x=>Array.isArray(x)?x:[];
const biomatch=(i,b)=>!i.special&&(i.biomes.includes(b)||i.biomes.includes("any"))&&b!=="any";
// Label only split imports. The local key (not position, quantity or sort
// order) keeps the same stack recognizable in the bag and both selectors.
function stackNames(rows){
 const split=new Set(rows.filter(x=>x.sourceCardId).map(x=>x.sourceCardId));
 return new Map(rows.map(x=>{
  const n=x.sourceCardId&&/^alch-variant-([1-9]\d*)$/.exec(x.id);
  const mark=x.sourceCardId?(n?"вариант "+n[1]:"стопка "+x.id):split.has(x.id)?"исходная стопка":"";
  return [x.id,x.name+(mark?" ("+mark+")":"")];
 }));
}
const contexts=new WeakMap();
let catalogPromise;
function fetchCatalog(url,M,A){if(!catalogPromise){catalogPromise=fetch(url,{credentials:"same-origin"}).then(r=>{if(!r.ok)throw Error("Не удалось загрузить справочник.");return r.json();}).then(r=>A.validateCatalog(r,M)).catch(e=>{catalogPromise=null;throw e;});}return catalogPromise;}
function live(ctx){return ctx.host?.isConnected&&contexts.get(ctx.root)===ctx;}
function button(text,action,attrs="",cls=""){return '<button type="button" class="'+cls+'" data-alchemy-action="'+action+'" '+attrs+'>'+E(text)+'</button>';}
const opt=(value,name,selected)=>'<option value="'+E(value)+'"'+(selected===value?" selected":"")+'>'+E(name)+'</option>';
function select(label,key,value,rows){return '<label class="field"><span>'+E(label)+'</span><select data-alchemy-field="'+key+'" aria-label="'+E(label)+'">'+rows.map(([v,n])=>opt(v,n,value)).join("")+'</select></label>';}
function input(label,key,value,type="text",extra=""){return '<label class="field"><span>'+E(label)+'</span><input type="'+type+'" data-alchemy-field="'+key+'" aria-label="'+E(label)+'" value="'+E(value)+'" '+extra+'></label>';}
function cardDetails(row,ctx){
 const group=ctx.A.catalogType(ctx.catalog,row),d100=/^fung-\d{3}$/.test(row.sourceCardId||row.id)&&row.type==="fungus";
 const base=d100&&ctx.catalog?.ingredients.find(x=>x.id===(row.sourceCardId||row.id));
 const source=d100?'«Сто волшебных грибов», d100 № '+E(row.sourceSlot)+', стр. '+E(row.sourcePage)+' PDF. DNDSpeak, перевод Korlag / «Хранители Бездны». Только игровые свойства D&D. Эффект — из таблицы; роль, модификатор, игровая редкость и местность поиска — адаптация Аллории.':row.sourcePage?'Карточка источника: стр. '+E(row.sourcePage)+(row.sourceSlot?', № '+E(row.sourceSlot):''):'';
 const extra=d100&&Array.isArray(base?.aliases)&&base.aliases.length?'<p class="tiny muted">'+base.aliases.map(E).join(' · ')+'</p>':'';
 const fields=[["Редкость",label(rarities,row.rarity)],["Тип",label(types,group)],["Роль",label(roles,row.role)],["Школа",row.school],["Модификатор",row.modifier],["Где найти",row.location||"Не указано"],["Цена",row.priceGp==null?"Не указана":row.priceGp+" зм"]];
 return '<dl class="alchemy-meta">'+fields.filter(([,v])=>v!==""&&v!==null&&v!==undefined).map(([k,v])=>'<div><dt>'+E(k)+'</dt><dd>'+E(v)+'</dd></div>').join("")+'</dl>'+(row.sourceCardId?'<p class="tiny muted">Отдельная стопка: в импортированном листе разные версии этой карточки имели один ID. В рецепте учитывается только точное совпадение.</p>':'')+(row.special?'<p class="tiny warning">Особый источник (не включается автоматически в обычный случайный поиск).</p>':"")+'<p class="alchemy-desc">'+E(row.description||"Эффект в карточке не указан.")+'</p>'+extra+(source?'<small class="muted">'+source+'</small>':"");
}
const gatherRarities=Object.entries(rarities).filter(([k])=>k!=="legendary");
const requestRow=()=>({rarity:"common",type:"plant",quantity:1,ingredientId:"",specialApproved:false});
function blankGather(){return {biome:"forest",requests:[requestRow()],tools:[],fieldMode:false,locked:false,done:false,preview:null,failureFaceInput:"",totals:["",""],localRole:"0",kind:"skill",skill:["survival","nature"],ability:["wis","wis"],proficient:[false,false],mode:["normal","normal"]};}
function blankBrew(){return {ingredients:{},effects:[{rarity:"common",ingredientId:""}],totals:["",""],localRole:"1",ability:["int","int"],proficient:[false,false],mode:["normal","normal"],station:"basic",toolCategories:[],equipment:{kettle:false,mortar:false,cube:false,discs:false,distiller:false},glassware:false,etherConverter:false,preparedIngredients:false,locked:false,preview:null,done:false,mishap:null,mishapFaceInput:"",retryCount:0,retryPending:false,retryPreviousTotals:null,lockedItems:[]};}
function checkbox(label,key,on,extra=""){return '<label class="check"><input type="checkbox" data-alchemy-field="'+key+'" '+(on?"checked ":"")+extra+'> '+E(label)+'</label>';}
const modeOptions=[["normal","Обычный"],["adv","Преимущество"],["dis","Помеха"]];
const toolLabels={plant:"Набор травника",mineral:"Инструменты каменщика",animal:"Уход за животными",magical:"Магия"};
function checkPair(ctx,kind,state,names){
 return '<div class="alchemy-grid">'+select("Этот лист персонажа —",kind+"-localRole",state.localRole,[["0",names[0]],["1",names[1]],["manual","Оба результата вручную"]])+'</div><p class="tiny muted">Введите полные результаты проверок обоих участников. На этом устройстве можно бросить только за текущего персонажа. Второй игрок может передать свой итог; данные не синхронизируются.</p>'+names.map((name,i)=>{
  const fixed=kind==="brew"&&state.retryBase&&i===0,local=!fixed&&state.localRole===String(i),skill=kind==="gather"&&state.skillsMode?.[i]!=="ability",prefix=kind+"-"+i+"-";
  const controls=skill?select("Навык",prefix+"skill",state.skill[i],Object.entries(ctx.M.skills).map(([k,v])=>[k,v[0]])):select("Характеристика",prefix+"ability",state.ability[i],Object.entries(ctx.M.abilities).filter(([a])=>kind==="gather"||["int","wis"].includes(a)))+checkbox("Владение инструментом / навык по правилам",prefix+"proficient",state.proficient[i]);
  return '<div class="alchemy-check"><b>'+E(name)+'</b><div class="alchemy-grid">'+input("Итог проверки "+(i+1),prefix+"total",state.totals[i],"number",'min="-999" max="999" step="1"'+(fixed?" disabled":""))+'</div>'+(local?'<div class="alchemy-grid">'+(kind==="gather"?select("Вид проверки",prefix+"skillsMode",state.skillsMode?.[i]||"skill",[["skill","Навык"],["ability","Характеристика + инструмент"]]):"")+controls+select("Режим броска",prefix+"mode",(kind==="brew"&&state.missingGear&&i===1?"dis":state.mode[i]),modeOptions)+button("Бросить d20","roll-participant",'data-kind="'+kind+'" data-player="'+i+'"',"primary")+'</div>':"")+'</div>';
 }).join("");
}
function specificRows(ctx,g,r){
 return ctx.catalog.ingredients.filter(x=>x.rarity===r.rarity&&ctx.A.gatherTypeMatches(ctx.catalog,x,r.type)&&x.biomes.length&&(x.biomes.includes(g.biome)||x.biomes.includes("any"))).sort((a,b)=>a.name.localeCompare(b.name,"ru"));
}
function requestedCost(ctx,g){return g.requests.reduce((sum,r)=>sum+(ctx.A.gatherCosts[r.rarity]||0)*(Number(r.quantity)||0),0);}
function gatherEstimateBody(ctx){
 const g=ctx.gather;try{
 const e=ctx.A.gatherEstimate(ctx.catalog,{...g,requests:g.requests.map(r=>({...r,quantity:Number(r.quantity)}))});
 return 'Допустимо '+e.validAttempts+' из '+e.attempts+' заявленных находок · '+e.cost+' оч. · '+(g.fieldMode?'Плановое время '+e.timeHours+' ч':'Время сцены согласуйте с мастером (табличный режим: '+e.timeHours+' ч)')+
 e.requests.map(r=>'<p class="'+(r.reason?'warning':'muted')+'">Заявка '+(r.index+1)+': '+(r.reason?E(r.reason):r.eligibleCount+' подходящих карточек')+'</p>').join("");
 }catch(e){return E(e.message||"Проверьте параметры заявок.");}
}
function refreshGatherEstimate(ctx){
 const n=ctx.host.querySelector("[data-gather-estimate]"),cost=ctx.host.querySelector("[data-gather-cost]");
 if(n)n.innerHTML=gatherEstimateBody(ctx);if(cost)cost.textContent=requestedCost(ctx,ctx.gather)+" оч.";
}
function gatherFailure(ctx,p){
 if(!p.failed)return "";
 if(!p.failureTools.length)return '<p class="tiny muted">Полная неудача. Физических инструментов в допустимых заявках не было; отдельный бросок поломки не нужен.</p>';
 if(p.failureRoll!=null)return '<p class="'+(p.possibleToolBreak.length?"warning":"muted")+'">Отдельный d20: '+p.failureRoll+(p.possibleToolBreak.length?' — мастер определяет, какой из использованных инструментов повреждён: '+E(p.possibleToolBreak.join(", "))+'. Инвентарь инструментов измените вручную.':' — инструменты не повреждены.')+'</p>';
 return '<p class="warning">Полная неудача с физическим инструментом: '+E(p.failureTools.join(", "))+'. Бросьте отдельный d20 (без бонусов); 1–2 — возможная поломка по решению мастера.</p>'+input("Результат отдельного d20","gather-failureFaceInput",ctx.gather.failureFaceInput,"number",'min="1" max="20" step="1"')+'<div class="alchemy-controls">'+button("Записать d20","gather-failure-manual")+button("Бросить d20 поломки","gather-failure-roll","","primary")+'</div>';
}
function gatherPanel(ctx){
 if(!ctx.catalog)return "";
 const g=ctx.gather,p=g.preview;
 const biomeRows=ctx.catalog.biomes.filter(x=>x.id!=="any").map(x=>[x.id,x.label]);
 const cost=requestedCost(ctx,g);
 const estimateHtml='<div class="tiny muted" data-gather-estimate aria-live="polite">'+gatherEstimateBody(ctx)+'</div>';
 const req=g.requests.map((r,i)=>{
  const candidates=specificRows(ctx,g,r),selected=candidates.find(x=>x.id===r.ingredientId);
  return '<div class="alchemy-request"><h4>Заявка '+(i+1)+'</h4><div class="alchemy-grid">'+select("Редкость","req-"+i+"-rarity",r.rarity,gatherRarities.map(([k,n])=>[k,n+" · "+ctx.A.gatherCosts[k]+" оч."]))+select("Тип","req-"+i+"-type",r.type,[["","Любой"],...Object.entries({...types,plant:"Травничество: растения и грибы",fungus:"Только грибы"})])+input("Количество находок","req-"+i+"-quantity",r.quantity,"number",'min="1" max="100" step="1"')+select("Конкретный компонент","req-"+i+"-ingredientId",r.ingredientId,[["","Случайный подходящий"],...candidates.map(x=>[x.id,x.name+(x.special?" (особая точка: "+x.location+")":"")])])+'</div>'+(selected?.special?checkbox("Мастер подтвердил точное особое место / условие","req-"+i+"-specialApproved",r.specialApproved):"")+'<div class="alchemy-controls">'+button("↑","move-request",'data-index="'+i+'" data-dir="-1" '+(!i?"disabled":""))+button("↓","move-request",'data-index="'+i+'" data-dir="1" '+(i===g.requests.length-1?"disabled":""))+button("Удалить заявку","remove-request",'data-index="'+i+'" '+(g.requests.length===1?"disabled":""),"danger")+'</div></div>';
 }).join("");
 const plan=g.locked?'<p class="muted">План зафиксирован до проверок: '+E((by(ctx.catalog.biomes,g.biome)||{}).label)+' · '+E(g.requests.map(r=>r.quantity+" × "+label(rarities,r.rarity)+(r.ingredientId?" — "+(by(ctx.catalog.ingredients,r.ingredientId)?.name||r.ingredientId):"")).join("; "))+'</p>'+estimateHtml:'<div class="alchemy-grid">'+select("Местность","gather-biome",g.biome,biomeRows)+'</div><p class="tiny muted">До бросков составьте список в порядке приоритета. Стоимость каждой находки списывается из общего результата двух проверок. Если не хватает очков или нет подходящих ингредиентов, заявка не подменяется другой редкостью.</p>'+req+button("+ Заявка","add-request",g.requests.length>=40?"disabled":"")+'<p>Запрошено: <b data-gather-cost>'+cost+' оч.</b></p><details class="adjustments"><summary>Инструменты и условия</summary>'+Object.entries(toolLabels).map(([k,n])=>checkbox(n,"gather-tool",g.tools.includes(k),'data-value="'+k+'"')).join("")+checkbox("Режим вылазки: время и количество порций по таблице","gather-fieldMode",g.fieldMode)+'</details>'+estimateHtml+'<p class="tiny muted">Легендарные компоненты выдаёт только мастер; добавляйте их вручную из справочника.</p>'+button("Зафиксировать план до бросков","lock-gather","","primary");
 const checks=g.locked&&!p&&!g.done?checkPair(ctx,"gather",g,["Поиск","Аккуратный сбор"])+button("Рассчитать и найти ингредиенты","gather-preview","","primary"):"";
 const result=p?'<div class="alchemy-preview" data-gather-preview><h3>Результат вылазки</h3><p>Общий бюджет <b>'+E(p.budget)+'</b> · потрачено '+E(p.spent)+' · остаток '+E(p.remaining)+'</p>'+(g.fieldMode?'<p>Время: '+E(p.timeHours)+' ч'+(p.gmTimeRequired?" + время особого поиска по решению мастера":"")+'</p>':"")+(p.items.length?'<div class="alchemy-cards">'+p.items.map(r=>'<details class="alchemy-card" data-preview-id="'+E(r.id)+'"><summary><b>'+E(r.name)+'</b> × '+r.quantity+'</summary>'+cardDetails(r,ctx)+'</details>').join("")+'</div>':'<p class="muted">Ничего не найдено.</p>')+(p.unfulfilled||[]).map(u=>'<p class="tiny warning">Заявка '+(u.index+1)+': '+E(u.reason)+' ('+E(u.quantity)+' шт.)</p>').join("")+gatherFailure(ctx,p)+(p.failed?button("Завершить вылазку","gather-finish",p.failureTools.length&&p.failureRoll==null?"disabled":"","primary"):button("Занести найденное в сумку","gather-add","","primary"))+'</div>':"";
 return '<section class="panel alchemy-panel" data-alchemy-gather><h2>Сбор вдвоём</h2>'+plan+checks+result+(g.done?'<p class="muted">Вылазка записана. Повторное начисление отключено.</p>':"")+(g.locked?button(g.done?"Новая вылазка":"Отменить / новая вылазка","reset-gather"):"")+'</section>';
}

const ingredientSlots=[["base","Основа"],["catalyst","Катализатор 1"],["catalyst","Катализатор 2"],["stabilizer","Стабилизатор 1"],["stabilizer","Стабилизатор 2"],["modifier","Модификатор"]];
const stations=[["none","Без набора: −1, ×1,5 времени"],["basic","Базовый набор: +0, ×1"],["chest","Сундук алхимика: +2, ×0,75"],["lab","Лаборатория: +5, ×0,5"]];
const brewTool={light:"Лёгкие инструменты (+1 ч)",medium:"Средние инструменты (+2 ч)",heavy:"Тяжёлые инструменты (+3 ч)"};
function brewIngredients(ctx,b){
 const map=new Map();for(const r of Object.values(b.ingredients)){if(!r.id)continue;const q=qty(r.quantity);map.set(r.id,(map.get(r.id)||0)+q);}
 return [...map].map(([id,quantity])=>({id,quantity}));
}
function brewConfig(ctx,b,totals){return {ingredients:brewIngredients(ctx,b),effects:b.effects.map(x=>({rarity:x.rarity,ingredientId:x.ingredientId,description:x.name})),totals,station:b.station,toolCategories:b.toolCategories,glassware:b.glassware,etherConverter:b.etherConverter,equipment:b.equipment,preparedIngredients:!!b.preparedIngredients,missingGear:!!b.missingGear,grindstones:!!b.grindstones,distiller:!!b.distiller,grindingHours:Number(b.grindingHours||0),distillationHours:Number(b.distillationHours||0),separateTools:!!b.separateTools,brewerDisadvantageConfirmed:!!b.brewerDisadvantageConfirmed,legendaryApproved:!!b.legendaryApproved};}
function brewPanel(ctx){
 const b=ctx.brew,bag=ctx.c.alchemyInventory||[],r=b.preview,names=stackNames(bag);
 const slotRows=ingredientSlots.map(([role,title],i)=>{
  const chosen=b.ingredients[i]||{id:"",quantity:1};
  return '<div class="alchemy-grid">'+select(title,"brew-ing-"+i+"-id",chosen.id,[["","Не выбрано"],...bag.filter(x=>x.role===role).map(x=>[x.id,names.get(x.id)+" · "+x.quantity+" шт."])])+((role!=="base"&&chosen.id)?input("Порций","brew-ing-"+i+"-quantity",chosen.quantity,"number",'min="1" max="5" step="1"'):"")+'</div>';
 }).join("");
 const selected=bag.filter(x=>Object.values(b.ingredients).some(i=>i.id===x.id));
 const requirements=ctx.A.equipmentRequirements(selected,b.preparedIngredients===true);
 const requirementsText=requirements.required.length?requirements.required.map(k=>ctx.A.equipmentLabels[k]).join(", "):"дополнительных инструментов не требуется";
 const quantities=Object.values(b.ingredients).filter(x=>x.id);
 const brewBag=b.locked?b.lockedItems:bag;
 const price=quantities.some(x=>by(brewBag,x.id)?.priceGp==null)?null:quantities.reduce((n,x)=>n+(by(brewBag,x.id)?.priceGp||0)*(Number(x.quantity)||0),0);
 const estimatePrice='<p class="tiny muted" data-brew-cost>Оценочная стоимость ингредиентов: '+(price==null?"неполная цена":E(price)+" зм")+'. Деньги не списываются.</p>';

 const effectRows=b.effects.map((f,i)=>{
  const support=by(selected,f.ingredientId);
  return '<div class="alchemy-request"><h4>Желаемый эффект '+(i+1)+'</h4>'+input("Эффект (согласуйте с мастером)","brew-effect-"+i+"-name",f.name||"","text",'maxlength="1000"')+select("Редкость эффекта","brew-effect-"+i+"-rarity",f.rarity,Object.entries(rarities).map(([k,n])=>[k,n+" · СЛ +"+ctx.A.costs[k]]))+select("Обосновывающий ингредиент","brew-effect-"+i+"-ingredientId",f.ingredientId,[["","Выберите из рецепта"],...selected.map(x=>[x.id,names.get(x.id)])])+(support?'<details class="alchemy-card"><summary>Эффект источника: '+E(names.get(support.id))+'</summary>'+cardDetails(support,ctx)+'</details>':"")+button("Удалить эффект","remove-effect",'data-index="'+i+'" '+(b.effects.length===1?"disabled":""),"danger")+'</div>';
 }).join("");
 const recipe=b.locked?estimatePrice+'<div class="alchemy-preview"><h3>'+E(b.name)+'</h3><p>Рецепт зафиксирован: '+E(b.lockedItems.map(x=>x.name+" × "+x.quantity).join("; "))+'</p><ul>'+b.effects.map(f=>'<li class="alchemy-desc">'+E(f.name)+'</li>').join("")+'</ul></div>':'<p class="tiny muted">База, 1–2 катализатора, 1–2 стабилизатора, необязательный модификатор. Доступны только компоненты из вашей сумки. Опишите задуманный эффект своими словами и согласуйте его и редкость с мастером. При точном совпадении ингредиентов, порций и эффектов с записью в книге СЛ автоматически снижается на 5 (минимум 1).</p>'+slotRows+input("Название зелья","brew-name",b.name||"","text",'maxlength="300"')+effectRows+button("+ Эффект","add-effect",b.effects.length>=20?"disabled":"")+'<details class="adjustments"><summary>Набор и инструменты</summary>'+select("Набор","brew-station",b.station,stations)+Object.entries(brewTool).map(([k,n])=>checkbox(n,"brew-toolCategories",b.toolCategories.includes(k),'data-value="'+k+'"')).join("")+'<p class="tiny muted">Нужны колбы; по составу рецепта: '+E(requirementsText)+'. Требуемые категории времени учитываются автоматически. Освоенная алхимия нужна для сундука, камней и дистиллятора, улучшенная — для лаборатории и преобразователя; доступ подтверждает мастер.</p>'+checkbox("Подходящие колбы и сосуды есть","brew-glassware",b.glassware)+checkbox("Обработка компонентов уже выполнена заранее (согласовано)","brew-preparedIngredients",b.preparedIngredients)+requirements.required.filter(k=>k!=="etherConverter").map(k=>checkbox("Есть: "+ctx.A.equipmentLabels[k],"brew-equipment",b.equipment[k],'data-value="'+k+'"')).join("")+(requirements.required.includes("etherConverter")?checkbox("Есть эфирный преобразователь (не заменяется)","brew-etherConverter",b.etherConverter):"")+checkbox("Мастер разрешил замену недостающего обычного инструмента: нужен модификатор, помеха при варке","brew-missingGear",b.missingGear)+checkbox("Отдельные улучшенные шлифовальные камни (+1 к итогу за нужный этап)","brew-grindstones",b.grindstones)+checkbox("Отдельный улучшенный дистиллятор (+1 к итогу за нужный этап)","brew-distiller",b.distiller)+(b.grindstones?input("Часов измельчения","brew-grindingHours",b.grindingHours||1,"number",'min="0" max="6" step=".25"'):"")+(b.distiller?input("Часов перегонки","brew-distillationHours",b.distillationHours||1,"number",'min="0" max="6" step=".25"'):"")+checkbox("Отдельные инструменты применяются даже в лаборатории (согласовано)","brew-separateTools",b.separateTools)+checkbox("Легендарный компонент или эффект согласован с мастером","brew-legendaryApproved",b.legendaryApproved)+'</details>'+estimatePrice+button("Зафиксировать рецепт до бросков","lock-brew","","primary");
 const discountText=r=>r?.knownDiscount?'<span class="tiny" data-known-discount> · Известный рецепт: СЛ '+(r.baseDc-5<1?'была '+E(r.baseDc)+', скидка −5; итог 1 (минимум)':E(r.baseDc)+' − 5 = '+E(r.dc))+'</span>':"";
 const checks=b.locked&&!r&&!b.done?'<p>СЛ рецепта: <b>'+E(b.estimate?.dc)+'</b>'+discountText(b.estimate)+' · базовое время '+E(b.estimate?.timeHours)+' ч</p>'+checkPair(ctx,"brew",b,["Составитель рецепта","Варщик"])+(b.missingGear?checkbox("Итог варщика учитывает обязательную помеху","brew-brewerDisadvantageConfirmed",b.brewerDisadvantageConfirmed):"")+button("Рассчитать варку","brew-preview","","primary"):"";
 const mishap=b.mishap;
 const outcome=r?'<div class="alchemy-preview" data-brew-preview><h3>'+(r.success||mishap?.kind==="success"?"Зелье готово":"Неудача варки")+'</h3><p>Общий итог <b>'+E(r.total)+'</b> / СЛ <b>'+E(r.dc)+'</b>'+discountText(r)+' · время '+E(r.timeHours)+' ч.</p>'+(r.success?'<p>Будет изготовлено одно зелье. При подтверждении варки порции спишутся, а новый рецепт появится в книге.</p>':mishap?'<p class="warning">d20: '+mishap.roll+' — '+E(mishap.text)+'</p>':'<label class="field"><span>Если d20 уже бросили</span><input type="number" min="1" max="20" data-mishap-face data-alchemy-field="brew-mishapFaceInput" value="'+E(b.mishapFaceInput)+'" aria-label="Результат d20 осложнения"></label>'+button("Применить введённый d20","brew-mishap-manual")+button("Бросить d20 осложнения","brew-mishap","","primary"))+(mishap?.retry?button("Повторить только проверку варщика (+1 ч)","brew-retry","","primary"):mishap?.kind==="recover-or-soup"?button("Вернуть ингредиенты","brew-recover")+button("Получить суп и потратить ингредиенты","brew-soup","","primary"):mishap?.kind==="substitute"?input("Иной эффект, подтверждённый мастером","brew-substituteEffect",b.substituteEffect||"")+button("Подтвердить иной эффект","brew-commit","","primary"):r.success||mishap?button(r.success?"Подтвердить варку, получить зелье":"Подтвердить исход варки","brew-commit","","primary"):"")+'</div>':"";
 return '<section class="panel alchemy-panel" data-alchemy-brew><h2>Варка вдвоём</h2>'+(!bag.length&&!b.locked?'<p class="muted">Сначала наполните сумку ингредиентов.</p>':recipe+checks+outcome+(b.done?'<p class="muted">Исход варки записан.</p>':"")+(b.locked?button(b.done?"Новый рецепт":b.retryBase||b.mishap?.retry?"Прервать варку (потерять партию)":"Отменить / новый рецепт","reset-brew"):""))+'</section>';
}
function recipeCard(ctx,row,supply,names,pending){
  const state=supply.ready?"Все ингредиенты есть":"Не хватает ингредиентов",key=E(row.id);
  return '<details class="alchemy-card" data-recipe-id="'+key+'"><summary><b>'+(row.favorite?'<span aria-label="Избранный рецепт">★</span> ':'')+E(row.name)+'</b><small>'+E(state)+' · <span data-recipe-batches="'+supply.batches+'">Полных варок: '+supply.batches+'</span></small></summary>'+
    '<h3>Эффекты</h3><ul>'+row.effects.map(f=>'<li class="alchemy-desc">'+E(f.description)+' <small class="muted">('+E(label(rarities,f.rarity))+', '+E(by(row.items,f.ingredientId)?.name||f.ingredientId)+')</small></li>').join("")+'</ul>'+
    '<h3>Ингредиенты</h3><ul>'+supply.items.map(x=>'<li data-recipe-ingredient="'+E(x.id)+'"><b>'+E(x.owned?names.get(x.stockId||x.id)||x.name:x.name)+'</b> · нужно '+E(x.required)+', в сумке '+E(x.owned)+(x.stale?' · <strong class="warning">другая карточка с таким же ID</strong>':x.missing?' · <strong class="warning">не хватает '+E(x.missing)+'</strong>':' · есть')+'</li>').join("")+'</ul>'+
    '<div class="alchemy-controls">'+button("Заполнить рецепт для варки","recipe-use",'data-id="'+key+'" '+(!supply.ready||pending?'disabled':''),"primary")+button(row.favorite?"★ В избранном":"☆ В избранное","recipe-favorite",'data-id="'+key+'" aria-label="Избранный рецепт: '+E(row.name)+'" aria-pressed="'+(row.favorite===true)+'"')+button("Забыть рецепт","recipe-forget",'data-id="'+key+'" '+(pending?'disabled':''),"danger")+'</div></details>';
}
// Read-only search navigation. A filtered/paginated match is shown separately;
// it never changes the player's filters, stock, active brew or known recipes.
function revealRecipe(root,id){
 const ctx=contexts.get(root);
 if(!ctx||!live(ctx)||!list(ctx.c.alchemyRecipes).some(r=>r.id===id))return false;
 ctx.revealedRecipe=id;updateRecipeBook(ctx);
 const d=[...ctx.host.querySelectorAll("details[data-recipe-id]")].find(el=>el.dataset.recipeId===id);
 if(!d)return false;d.open=true;d.scrollIntoView({block:"start"});d.querySelector("summary")?.focus({preventScroll:true});return true;
}
function recipeBook(ctx){
 const rows=list(ctx.c.alchemyRecipes),pending=ctx.brew.locked&&!ctx.brew.done;
 const limit=ctx.recipeLimit||20,stock=ctx.A.recipeStockLookup(ctx.c.alchemyInventory),names=stackNames(ctx.c.alchemyInventory);
 // Keep newest first within each group. Apply both filters to the entire
 // book before pagination; counting batches is read-only and per recipe.
 const ordered=rows.slice().reverse().sort((a,b)=>Number(b.favorite===true)-Number(a.favorite===true));
 const cards=[];let matches=0,revealedVisible=false;
 for(const row of ordered){
  if(ctx.recipeFavorites&&!row.favorite)continue;
  if(!ctx.recipeReady&&matches>=limit){matches++;continue;}
  const supply=stock(row);if(ctx.recipeReady&&!supply.ready)continue;
  if(++matches>limit)continue;
  if(row.id===ctx.revealedRecipe)revealedVisible=true;
  cards.push(recipeCard(ctx,row,supply,names,pending));
 }
 const filters=rows.length?'<div class="alchemy-controls">'+checkbox("Избранные","recipes-favorites",ctx.recipeFavorites)+checkbox("Могу сварить сейчас","recipes-ready",ctx.recipeReady)+'</div><p class="tiny muted">Счётчик учитывает только ингредиенты в сумке. Запас для каждого рецепта считается отдельно; время и оборудование проверяются при варке.</p>':'';
 let body;
 if(!rows.length)body='<p class="empty">Пока нет записей. Сварите первое зелье в разделе «Варка вдвоём». У старых готовых смесей нет полного состава, поэтому они не превращаются в рецепты автоматически.</p>';
 else if(!matches)body='<p class="empty">Нет рецептов по выбранным фильтрам.</p>'+button("Сбросить фильтры","recipes-clear");
 else body='<div class="alchemy-cards">'+cards.join("")+'</div>'+(matches>limit?button('Показать ещё рецепты','recipes-more'):'');
 const extra=!revealedVisible&&ctx.revealedRecipe&&by(rows,ctx.revealedRecipe);
 if(extra)body='<div data-found-recipe><p class="tiny muted">Открыто из поиска листа (вне текущей подборки):</p>'+recipeCard(ctx,extra,stock(extra),names,pending)+'</div>'+body;
 return '<section class="panel alchemy-panel" data-alchemy-recipes><div class="panel-title"><h2>Рецепты</h2><span class="muted">'+rows.length+' / '+E(ctx.M.alchemyRecipeLimit)+'</span></div><p class="tiny muted">После подтверждения задуманного зелья рецепт сохранится у этого персонажа. При повторной варке того же состава и эффектов СЛ на 5 ниже (минимум 1). Готовая смесь и запись в книге хранятся отдельно.</p>'+filters+(pending&&rows.length?'<p class="tiny">Сначала завершите или отмените зафиксированную варку.</p>':'')+body+'</section>';
}
// Book controls must not disturb another panel's input, focus or open state.
function updateRecipeBook(ctx){
 const section=ctx.host.querySelector("[data-alchemy-recipes]");if(!section)return;
 const opened=new Set([...section.querySelectorAll("details[open][data-recipe-id]")].map(d=>d.dataset.recipeId));
 section.outerHTML=recipeBook(ctx);
 for(const d of ctx.host.querySelectorAll("details[data-recipe-id]"))if(opened.has(d.dataset.recipeId))d.open=true;
}
function fillRecipe(ctx,id){
 const source=ctx.A.recipeDraft(ctx.c,id),w=blankBrew();
 w.name=source.name;w.effects=source.effects.map(f=>({rarity:f.rarity,ingredientId:f.ingredientId,name:f.description}));
 for(const x of source.ingredients){
  const card=by(ctx.c.alchemyInventory,x.id),index=ingredientSlots.findIndex(([role],i)=>role===card?.role&&!w.ingredients[i]);
  if(index<0)throw Error("Для ингредиента не нашлось подходящей позиции.");
  w.ingredients[index]={id:x.id,quantity:x.quantity};
 }
 // Compare canonical drafts: deserialized defaults and empty controls must not
 // hide an actual work in progress, including gear-only changes.
 const compact=b=>JSON.stringify(ctx.M.normalizeAlchemyDraft({schema:1,brew:b}).brew);
 if(!ctx.brew.done&&compact(ctx.brew)!==compact(blankBrew())&&!ctx.doc.defaultView.confirm("Заменить текущий черновик рецептом «"+source.name+"»? Введённые состав, эффекты и оборудование будут сброшены. Ингредиенты не спишутся."))return;
 ctx.brew=w;ctx.notice="Черновик заполнен. Выберите оборудование для этой варки; ничего не списано.";mutation(ctx);
 const heading=ctx.host.querySelector("[data-alchemy-brew] h2");if(heading){heading.tabIndex=-1;heading.focus();}
}
const effectText=r=>E(r.effect||"Эффект в карточке не указан.");
function receipt(ctx){
 const r=ctx.productReceipt;if(!r)return "";
 return '<div class="alchemy-preview" tabindex="-1" data-product-receipt><h3>Использовано: '+E(r.name)+'</h3><p>Списана 1 порция. В этой стопке осталось: '+r.left+'.</p><p class="alchemy-desc">'+effectText(r)+'</p><p class="tiny muted">Списано только зелье. Если эффект меняет хиты или состояние, внесите это в лист вручную.</p><div class="alchemy-controls"><button type="button" data-action="effects-open">Настроить временный эффект вручную</button>'+button("Закрыть","product-dismiss")+'</div></div>';
}
function productCard(ctx,r){
 const key='data-id="'+E(r.id)+'"',p=ctx.productPending,here=p?.row===r;
 const use=here?'<div class="alchemy-preview" role="group" aria-label="Подтверждение расхода"><b>Использовать «'+E(r.name)+'»?</b><p>Будет списана 1 порция из '+p.quantity+'. Описание эффекта останется на экране. Параметры персонажа автоматически не изменятся.</p><div class="alchemy-controls">'+button("Не использовать","product-cancel",key)+button("Подтвердить расход 1 порции","product-confirm",key,"primary")+'</div></div>':button("Использовать 1 порцию","product-use",key,"primary");
 return '<details class="alchemy-card" data-product-id="'+E(r.id)+'"><summary><b>'+E(r.name)+'</b> · '+r.quantity+' шт.</summary><p class="alchemy-desc">'+effectText(r)+'</p><p class="tiny muted">'+E(r.recipe)+'</p>'+use+'<div class="alchemy-controls"><label class="field"><span>Количество</span><input type="number" min="1" max="9999" aria-label="Количество: '+E(r.name)+'" data-product-quantity value="'+r.quantity+'"></label>'+button("Сохранить количество","product-quantity",key)+button("Удалить","product-remove",key,"danger")+'</div></details>';
}
function products(ctx){const rows=ctx.c.alchemyProducts||[];
 return '<section class="panel alchemy-panel" data-alchemy-products><h2 tabindex="-1">Готовые смеси при себе</h2>'+receipt(ctx)+(rows.length?rows.map(r=>productCard(ctx,r)).join(""):'<p class="muted">Приготовленные зелья и смеси будут здесь.</p>')+'</section>';
}
// Use/confirm and its receipt belong to this hero/view, not exported inventory.
// Replace only this section: other panels, filters, drafts and inputs are untouched.
function updateProducts(ctx,focus,id){
 const panel=ctx.host.querySelector("[data-alchemy-products]");if(!panel)return;
 const opened=new Set([...panel.querySelectorAll("details[open]")].map(d=>d.dataset.productId));
 panel.outerHTML=products(ctx);
 const next=ctx.host.querySelector("[data-alchemy-products]");
 let card;for(const d of next.querySelectorAll("details")){if(opened.has(d.dataset.productId))d.open=true;if(d.dataset.productId===id)card=d;}
 if(focus)(card?.querySelector(focus)||next.querySelector(focus)||next.querySelector("h2")).focus();
}
function productUse(ctx,a,id){
 if(a==="product-dismiss"){ctx.productReceipt=null;updateProducts(ctx,"h2");return;}
 if(a==="product-use"){const row=by(ctx.c.alchemyProducts,id);if(!row)return;
  ctx.productPending={owner:ctx.c,row,quantity:row.quantity,name:row.name,effect:row.effect,recipe:row.recipe};
  updateProducts(ctx,'[data-alchemy-action="product-cancel"]',id);return;}
 const p=ctx.productPending;if(!p||id!==p.row.id)return;
 ctx.productPending=null; // invalidate before any save or DOM action, even for double taps
 if(a==="product-cancel"){updateProducts(ctx,'[data-alchemy-action="product-use"]',id);return;}
 const row=by(ctx.c.alchemyProducts,id);
 if(ctx.c!==p.owner||row!==p.row||row.quantity!==p.quantity||row.name!==p.name||row.effect!==p.effect||row.recipe!==p.recipe||!Number.isInteger(row.quantity)||row.quantity<1){
  updateProducts(ctx,"h2");report(ctx,"Стопка изменилась. Ничего не списано; откройте карточку заново.");return;
 }
 const left=row.quantity-1;
 ctx.c.alchemyProducts=left?ctx.c.alchemyProducts.map(x=>x===row?{...row,quantity:left}:x):ctx.c.alchemyProducts.filter(x=>x!==row);
 ctx.productReceipt={name:row.name,effect:row.effect,left};ctx.save();updateProducts(ctx,"[data-product-receipt]");
}

function inventory(ctx){
 const rows=ctx.c.alchemyInventory||[],names=stackNames(rows);
 return '<section class="panel alchemy-panel" data-alchemy-inventory><div class="panel-title"><h2>Ингредиенты при себе</h2><span class="muted">'+rows.reduce((n,x)=>n+x.quantity,0)+' шт.</span></div>'+(!rows.length?'<p class="empty">Соберите ингредиенты или добавьте их вручную из справочника.</p>':'<div class="alchemy-cards">'+rows.map(r=>'<details class="alchemy-card" data-ingredient-id="'+E(r.id)+'"><summary><b>'+E(names.get(r.id))+'</b><small>'+E(label(rarities,r.rarity))+' · '+E(label(roles,r.role))+' · '+r.quantity+' шт.</small></summary>'+cardDetails(r,ctx)+'<div class="alchemy-controls"><label class="field"><span>Количество</span><input type="number" min="1" max="9999" aria-label="Количество: '+E(names.get(r.id))+'" data-quantity-id="'+E(r.id)+'" value="'+r.quantity+'"></label>'+button("Сохранить количество","quantity",'data-id="'+E(r.id)+'"')+button("Удалить","remove",'data-id="'+E(r.id)+'"',"danger")+'</div></details>').join("")+'</div>')+'</section>';
}
function filtered(ctx){
 const q=norm(ctx.query),b=ctx.filterBiome;
 return ctx.catalog.ingredients.filter(r=>(!q||norm([r.name,...list(r.aliases),r.location,r.description].join(" ")).includes(q))&&(!ctx.filterType||ctx.A.catalogType(ctx.catalog,r)===ctx.filterType)&&(!ctx.filterRarity||r.rarity===ctx.filterRarity)&&(!ctx.filterRole||r.role===ctx.filterRole)&&(!b||r.biomes.includes(b)||r.biomes.includes("any")));
}
function catalogList(ctx){const rows=filtered(ctx),more=rows.length>ctx.limit;
 return '<p class="tiny muted" aria-live="polite">Найдено: '+rows.length+'</p>'+(!rows.length?'<p class="empty">Нет подходящих карточек.</p>':rows.slice(0,ctx.limit).map(r=>'<details class="alchemy-card" data-catalog-id="'+E(r.id)+'"><summary><b>'+E(r.name)+'</b><small>'+E(label(rarities,r.rarity))+' · '+E(label(roles,r.role))+' · '+E(r.location||"Место не указано")+'</small></summary>'+cardDetails(r,ctx)+'<div class="alchemy-controls"><label class="field"><span>Количество для добавления</span><input type="number" aria-label="Добавить количество: '+E(r.name)+'" min="1" max="9999" data-add-id="'+E(r.id)+'" value="1"></label>'+button("Добавить в инвентарь","add-manual",'data-id="'+E(r.id)+'"',"primary")+'</div></details>').join("")+(more?button("Показать ещё","more"):""));
}
function catalogPanel(ctx){
 if(!ctx.catalog)return '<section class="panel"><h2>Справочник ингредиентов</h2><p class="'+(ctx.error?"warning":"muted")+'" role="status">'+E(ctx.error||"Загружаем справочник…")+'</p>'+(ctx.error?button("Повторить","retry"):"")+'</section>';
 return '<section class="panel" data-alchemy-catalog-panel><h2>Справочник ингредиентов</h2><div class="alchemy-grid">'+input("Поиск по названию, месту или эффекту","query",ctx.query)+select("Тип","filterType",ctx.filterType,[["","Все"],...Object.entries({...types,fungus:"Грибы"})])+select("Редкость","filterRarity",ctx.filterRarity,[["","Все"],...Object.entries(rarities)])+select("Роль","filterRole",ctx.filterRole,[["","Все"],...Object.entries(roles)])+select("Места","filterBiome",ctx.filterBiome,[["","Все"],...ctx.catalog.biomes.map(b=>[b.id,b.label])])+'</div><div class="alchemy-cards" data-alchemy-results>'+catalogList(ctx)+'</div></section>';
}
function updateCatalog(ctx){const out=ctx.host.querySelector("[data-alchemy-results]");if(out)out.innerHTML=catalogList(ctx);}
function report(ctx,txt){ctx.notice=txt;const n=ctx.host.querySelector("[data-alchemy-notice]");if(n)n.textContent=txt;}
function saveDraft(ctx){
 const g=ctx.gather,w=ctx.brew;
 const gather={...g,finds:g.preview?.finds??null,failureRoll:g.preview?.failureRoll??null};
 // Preserve a gather preview while the asynchronous catalog is loading, even
 // when the user edits another panel before it has been restored.
 if(ctx.pendingFinds!==undefined){gather.finds=ctx.pendingFinds;gather.failureRoll=ctx.pendingFace;}
 const brew={...w,previewTotals:w.preview?.totals??null,mishapRoll:w.mishap?.roll??null};
 ctx.c.alchemyDraft=ctx.M.normalizeAlchemyDraft({schema:1,gather,brew});
 ctx.save();
}
function mutation(ctx){saveDraft(ctx);draw(ctx);}
function frozenBrew(ctx,w,totals,disadvantage=w.brewerDisadvantageConfirmed){
 const result=ctx.A.evaluateBrew(w.lockedItems,{...brewConfig(ctx,w,totals),brewerDisadvantageConfirmed:disadvantage},ctx.c.alchemyRecipes);
 result.timeHours+=w.retryCount||0;return result;
}
function restoreDraft(ctx){
 const d=ctx.M.normalizeAlchemyDraft(ctx.c.alchemyDraft);
 if(!d)return;
 if(d.invalidGather)ctx.notice="Сохранённая заявка сбора недействительна (например, легендарный поиск больше не разрешён). Начните новую вылазку; сумка не изменена.";
 if(d.invalidBrew)ctx.notice+=(ctx.notice?" ":"")+"Не удалось восстановить повреждённый рецепт; сумка не изменена. Согласуйте незавершённую варку с мастером.";
 if(d.gather){
  ctx.gather={...blankGather(),...d.gather};
  if(d.gather.finds!==null){ctx.pendingFinds=d.gather.finds;ctx.pendingFace=d.gather.failureRoll;}
 }
 if(d.brew){
  const w={...blankBrew(),...d.brew};ctx.brew=w;
  if(w.locked&&!w.done)try{
   w.estimate=frozenBrew(ctx,w,null);
   if(w.retryPreviousTotals){
    w.retryBase=frozenBrew(ctx,w,w.retryPreviousTotals,true);
    if(w.retryBase.success)throw Error("Успешная варка не допускает повтор проверки.");
   }
   if(w.retryPending&&!w.retryBase)throw Error("Нет сохранённой оценки для повтора.");
   if(w.previewTotals){
    if(w.retryBase&&w.previewTotals[0]!==w.retryBase.totals[0])throw Error("При повторе итог оценщика не меняется.");
    w.preview=frozenBrew(ctx,w,w.previewTotals);
    if(w.mishapRoll!=null)w.mishap=ctx.A.brewMishap(w.preview,w.mishapRoll);
   }
  }catch(e){ctx.brew=blankBrew();ctx.notice+=(ctx.notice?" ":"")+"Не удалось восстановить рецепт: "+e.message+" Сумка не изменена; согласуйте исход незавершённой варки с мастером.";}
 }
}
function restoreGather(ctx){
 if(ctx.pendingFinds!==undefined){
  try{ctx.gather.preview=ctx.A.restoreGather(ctx.catalog,{...ctx.gather,totals:ctx.gather.totals.map(whole),requests:ctx.gather.requests.map(r=>({...r,quantity:qty(r.quantity)})),failureRoll:ctx.pendingFace},ctx.pendingFinds);}
  catch(e){ctx.gather=blankGather();ctx.notice+=(ctx.notice?" ":"")+"Не удалось восстановить находки: "+e.message+" Ничего не добавлено; согласуйте новую вылазку с мастером.";}
  delete ctx.pendingFinds;delete ctx.pendingFace;
 }
 if(ctx.gather.locked&&!ctx.gather.done&&!ctx.gather.preview){
  try{if(!ctx.A.gatherEstimate(ctx.catalog,{...ctx.gather,requests:ctx.gather.requests.map(r=>({...r,quantity:qty(r.quantity)}))}).validAttempts)throw Error("Нет допустимых целей.");}
  catch(e){ctx.gather=blankGather();ctx.notice+=(ctx.notice?" ":"")+"Сохранённый план сбора недействителен: "+e.message;}
 }
 if(ctx.gather.locked)ctx.gather.requests=ctx.gather.requests.map(r=>({...r,quantity:Number(r.quantity)}));
}
function load(ctx){ctx.error="";draw(ctx);fetchCatalog(ctx.url,ctx.M,ctx.A).then(data=>{ctx.catalog=data;if(live(ctx)){restoreGather(ctx);draw(ctx);}}).catch(e=>{ctx.error=e.message||"Не удалось загрузить справочник.";if(live(ctx))draw(ctx);});}
function handleClick(ctx,e){
 const b=e.target.closest("[data-alchemy-action]");if(!b||!live(ctx)||!ctx.host.contains(b))return;
 const a=b.dataset.alchemyAction,id=b.dataset.id,c=ctx.c,g=ctx.gather,w=ctx.brew,idx=Number(b.dataset.index);try{
  if(a==="add-request"&&!g.locked&&g.requests.length<40){g.requests.push(requestRow());mutation(ctx);return;}
  if(a==="move-request"&&!g.locked){const next=idx+Number(b.dataset.dir);if(g.requests[idx]&&g.requests[next]){[g.requests[idx],g.requests[next]]=[g.requests[next],g.requests[idx]];mutation(ctx);}return;}
  if(a==="remove-request"&&!g.locked&&g.requests.length>1){g.requests.splice(idx,1);mutation(ctx);return;}
  if(a==="lock-gather"&&!g.locked){
   g.requests=g.requests.map(r=>({...r,quantity:qty(r.quantity)}));const est=ctx.A.gatherEstimate(ctx.catalog,g);
   if(!est.attempts||est.requests.every(r=>!r.eligibleCount))throw Error("Нет доступных заявок. Проверьте биом, инструменты и особые условия.");
   g.locked=true;ctx.notice="План поиска зафиксирован; введите обе проверки.";mutation(ctx);return;
  }
  if(a==="gather-preview"&&g.locked&&!g.preview&&!g.done){
   const totals=g.totals.map(whole);g.preview=ctx.A.evaluateGather(ctx.catalog,{...g,totals});
   ctx.notice="Результат вылазки рассчитан. Инвентарь не изменён.";mutation(ctx);return;
  }
  if((a==="gather-failure-manual"||a==="gather-failure-roll")&&g.preview?.failed&&!g.done&&g.preview.failureRoll==null){
   g.preview=ctx.A.resolveGatherFailure(g.preview,a==="gather-failure-roll"?Math.floor(Math.random()*20)+1:whole(g.failureFaceInput));mutation(ctx);return;
  }
  if(a==="gather-finish"&&g.preview?.failed&&!g.done&&(!g.preview.failureTools.length||g.preview.failureRoll!=null)){
   g.done=true;g.preview=null;ctx.notice="Вылазка завершена; мастер отмечает возможную поломку отдельно.";mutation(ctx);return;
  }
  if(a==="gather-add"&&g.preview&&!g.done){
   ctx.A.addItems(c,g.preview.items,ctx.M);g.done=true;g.preview=null;ctx.notice="Найденное внесено в сумку один раз.";mutation(ctx);return;
  }
  if(a==="reset-gather"){if(g.locked&&!g.done&&!ctx.doc.defaultView.confirm("Отменить эту вылазку? Несохранённые находки не будут добавлены."))return;ctx.gather=blankGather();delete ctx.pendingFinds;delete ctx.pendingFace;ctx.notice="";mutation(ctx);return;}
  if(a==="roll-participant"){
   const st=b.dataset.kind==="brew"?w:g,i=Number(b.dataset.player);
   if(!st.locked||st.preview||st.done||st.localRole!==String(i)||i===0&&st.retryBase)return;
   if(st===w)ctx.A.verifyItems(c,w.lockedItems);
   const gather=st===g,useSkill=gather&&st.skillsMode?.[i]!=="ability",forced=!gather&&w.missingGear&&i===1;
   const r=ctx.roll?.({kind:useSkill?"skill":"mod",key:useSkill?st.skill[i]:st.ability[i],proficient:!useSkill&&st.proficient[i],mode:forced?"dis":st.mode[i]});
   if(!r||r.blocked||!Number.isInteger(r.total))throw Error(r?.detail||"Проверка недоступна.");
   st.totals[i]=String(r.total);if(forced)w.brewerDisadvantageConfirmed=true;mutation(ctx);return;
  }
  if(a==="add-effect"&&!w.locked&&w.effects.length<20){w.effects.push({rarity:"common",ingredientId:"",name:""});mutation(ctx);return;}
  if(a==="remove-effect"&&!w.locked&&w.effects.length>1){w.effects.splice(idx,1);mutation(ctx);return;}
  if(a==="recipes-more"){const from=ctx.recipeLimit||20;ctx.recipeLimit=Math.min(from+20,ctx.M.alchemyRecipeLimit);updateRecipeBook(ctx);ctx.host.querySelectorAll("[data-recipe-id] > summary")[from]?.focus();return;}
  if(a==="recipes-clear"){ctx.recipeReady=false;ctx.recipeFavorites=false;ctx.recipeLimit=20;updateRecipeBook(ctx);ctx.host.querySelector('[data-alchemy-field="recipes-favorites"]')?.focus();return;}
  if(a==="recipe-favorite"){
   const row=by(list(c.alchemyRecipes),id);if(!row)return;
   if(row.favorite)delete row.favorite;else row.favorite=true;
   ctx.save();updateRecipeBook(ctx);
   const toggles=ctx.host.querySelectorAll('[data-alchemy-action="recipe-favorite"]');
   ([...toggles].find(t=>t.dataset.id===id)||ctx.host.querySelector('[data-alchemy-field="recipes-favorites"]'))?.focus();return;
  }
  if(a==="recipe-use"&&(!w.locked||w.done)){fillRecipe(ctx,id);return;}
  if(a==="recipe-forget"&&(!w.locked||w.done)){
   const row=by(list(c.alchemyRecipes),id);
   if(row&&ctx.doc.defaultView.confirm("Забыть рецепт «"+row.name+"»? Готовые зелья, ингредиенты и черновик сохранятся. Для возврата скидки надо снова сварить это зелье.")){
    c.alchemyRecipes=c.alchemyRecipes.filter(r=>r.id!==id);ctx.notice="Рецепт удалён из книги.";mutation(ctx);
    const heading=ctx.host.querySelector("[data-alchemy-recipes] h2");if(heading){heading.tabIndex=-1;heading.focus();}
   }return;
  }
  if(a==="lock-brew"&&!w.locked){
   if(!w.name?.trim())throw Error("Укажите название зелья.");
   w.estimate=ctx.A.evaluateBrew(c.alchemyInventory,brewConfig(ctx,w,null),c.alchemyRecipes);
   if(!w.estimate.knownRecipeId&&list(c.alchemyRecipes).length>=ctx.M.alchemyRecipeLimit)throw Error("В книге уже "+ctx.M.alchemyRecipeLimit+" рецептов. Забудьте ненужную запись, прежде чем начинать новую варку.");
   w.lockedItems=w.estimate.items;w.locked=true;ctx.notice="Рецепт зафиксирован; ингредиенты пока не списаны.";mutation(ctx);return;
  }
  if(a==="brew-preview"&&w.locked&&!w.preview&&!w.done){
   const totals=w.totals.map(whole);ctx.A.verifyItems(c,w.lockedItems);
   if(w.retryPending){w.preview=ctx.A.retryBrew(w.retryBase,totals[1],{brewerDisadvantageConfirmed:!!w.brewerDisadvantageConfirmed});w.retryCount++;w.retryPending=false;}
   else w.preview=frozenBrew(ctx,w,totals);
   w.mishap=null;w.mishapFaceInput="";ctx.notice="Исход рассчитан; ингредиенты пока не списаны.";mutation(ctx);return;
  }
  if((a==="brew-mishap"||a==="brew-mishap-manual")&&w.preview&&!w.preview.success&&!w.mishap){w.mishap=ctx.A.brewMishap(w.preview,a==="brew-mishap"?Math.floor(Math.random()*20)+1:whole(w.mishapFaceInput));mutation(ctx);return;}
  if(a==="brew-retry"&&w.mishap?.retry){ctx.A.verifyItems(c,w.lockedItems);if(w.retryCount>=100)throw Error("Достигнут предел повторов. Прервите партию или согласуйте дальнейший исход с мастером.");
   w.retryBase=w.preview;w.retryPreviousTotals=[...w.preview.totals];w.retryPending=true;w.totals[0]=String(w.preview.totals[0]);w.totals[1]="";w.brewerDisadvantageConfirmed=false;w.preview=null;w.mishap=null;w.mishapFaceInput="";ctx.notice="Повторите только варку; заготовка оценки сохранена.";mutation(ctx);return;}
  if(a==="brew-recover"&&w.mishap?.kind==="recover-or-soup"){ctx.A.verifyItems(c,w.lockedItems);w.done=true;w.preview=null;w.mishap=null;w.retryPreviousTotals=null;w.retryBase=null;w.retryPending=false;w.retryCount=0;ctx.notice="Ингредиенты возвращены, расхода нет.";mutation(ctx);return;}
  if((a==="brew-commit"||a==="brew-soup")&&w.preview&&!w.done){
   const result=w.preview,m=w.mishap,success=result.success||m?.kind==="success"||m?.roll===20;
   if(!result.success&&!m||m?.retry||(m?.kind==="recover-or-soup")!==(a==="brew-soup"))return;
   if(m?.kind==="substitute"&&!w.substituteEffect?.trim())throw Error("Укажите подтверждённый мастером иной эффект.");
   const produce=success||a==="brew-soup"||["poison","half","substitute"].includes(m?.kind);
   if(produce&&c.alchemyProducts.length>=500)throw Error("В сумке уже 500 готовых смесей.");
   const recipe=result.items.map(x=>x.name+" × "+x.quantity).join("; ");
   const name=success?w.name:a==="brew-soup"?"Алхимический суп":m?.kind==="poison"?"Простой яд":w.name+" (изменённый эффект)";
   const effect=success?w.effects.map(x=>x.name).join("; "):m?.kind==="substitute"?w.substituteEffect:m?.kind==="half"?w.effects.map(x=>x.name).join("; ")+" — "+m.text:(m?.text||"");
   if(!ctx.doc.defaultView.confirm("Подтвердить исход варки? "+(produce?"Смесь будет записана в сумку. ":"")+"Указанные порции ингредиентов будут списаны."))return;
   const learned=ctx.A.prepareRecipeLearning(c,w.name,result,m),next={alchemyInventory:c.alchemyInventory};
   ctx.A.consumeItems(next,result.items,ctx.M);
   const nextProducts=produce?[...c.alchemyProducts,{id:ctx.M.id(),name,quantity:1,effect,recipe}]:c.alchemyProducts;
   Object.assign(c,{alchemyInventory:next.alchemyInventory,alchemyRecipes:learned.recipes,alchemyProducts:nextProducts});
   w.done=true;w.preview=null;w.mishap=null;w.retryPreviousTotals=null;w.retryBase=null;w.retryPending=false;w.retryCount=0;ctx.notice=learned.learned?"Зелье получено. Новый рецепт добавлен в книгу.":"Исход варки записан один раз.";mutation(ctx);return;
  }
  if(a==="reset-brew"){
   if((w.retryBase||w.mishap?.retry)&&!w.done){if(!ctx.doc.defaultView.confirm("Прервать варку после осложнения? Эта партия ингредиентов будет потеряна."))return;ctx.A.consumeItems(c,w.lockedItems,ctx.M);}
   else if(w.locked&&!w.done&&!ctx.doc.defaultView.confirm("Отменить рецепт и неподтверждённый исход?"))return;
   ctx.brew=blankBrew();ctx.notice="";mutation(ctx);return;
  }
  if(["product-use","product-cancel","product-confirm","product-dismiss"].includes(a)){productUse(ctx,a,id);return;}
  if(a==="product-quantity"){const row=by(c.alchemyProducts,id);if(!row)throw Error("Смесь не найдена.");row.quantity=qty(b.closest(".alchemy-card").querySelector("[data-product-quantity]").value);ctx.productPending=null;mutation(ctx);return;}
  if(a==="product-remove"){const row=by(c.alchemyProducts,id);if(row&&ctx.doc.defaultView.confirm("Убрать «"+row.name+"»?")){c.alchemyProducts=c.alchemyProducts.filter(x=>x.id!==id);ctx.productPending=null;mutation(ctx);}return;}
  if(a==="jump"){const target={gather:"[data-alchemy-gather]",brew:"[data-alchemy-brew]",inventory:"[data-alchemy-inventory]",recipes:"[data-alchemy-recipes]",catalog:"[data-alchemy-catalog-panel]"}[b.dataset.dest];if(target)ctx.host.querySelector(target)?.scrollIntoView({block:"start"});return;}
  if(a==="more"){ctx.limit+=30;updateCatalog(ctx);return;}
  if(a==="retry"){load(ctx);return;}
  if(a==="quantity"){const row=by(c.alchemyInventory,id);if(!row)throw Error("Карточка больше недоступна.");row.quantity=qty(b.closest(".alchemy-card").querySelector("[data-quantity-id]").value);ctx.notice="Количество сохранено.";mutation(ctx);return;}
  if(a==="remove"){const row=by(c.alchemyInventory,id);if(!row||!ctx.doc.defaultView.confirm("Убрать «"+row.name+"» из инвентаря?"))return;c.alchemyInventory=c.alchemyInventory.filter(x=>x.id!==id);ctx.notice="Карточка удалена.";mutation(ctx);return;}
  if(a==="add-manual"){const row=by(ctx.catalog.ingredients,id);if(!row)throw Error("Ингредиент больше недоступен.");
   const quantity=qty(b.closest(".alchemy-card").querySelector("[data-add-id]").value);
   if((row.special||row.rarity==="legendary")&&!ctx.doc.defaultView.confirm(row.rarity==="legendary"?"Легендарный ингредиент выдаёт только мастер. Вы уже получили его от мастера?":"Это ингредиент особого источника. Мастер подтвердил получение?"))return;
   ctx.A.addItems(c,[{...row,quantity}],ctx.M);ctx.notice="Добавлено: "+row.name+" × "+quantity;mutation(ctx);return;}
 }catch(err){report(ctx,err.message||"Не удалось выполнить действие.");}
}
function handleField(ctx,e){const key=e.target.dataset.alchemyField;if(!key||e.type==="input"&&(e.target.tagName==="SELECT"||e.target.type==="checkbox"))return;
 if(["query","filterType","filterRarity","filterRole","filterBiome"].includes(key)){if(ctx[key]===e.target.value)return;ctx[key]=e.target.value;ctx.limit=30;updateCatalog(ctx);return;}
 if(key==="recipes-ready"||key==="recipes-favorites"){
  ctx.revealedRecipe=null;ctx[key==="recipes-ready"?"recipeReady":"recipeFavorites"]=e.target.checked;
  ctx.recipeLimit=20;updateRecipeBook(ctx);ctx.host.querySelector('[data-alchemy-field="'+key+'"]')?.focus();return;
 }
 const g=ctx.gather,b=ctx.brew,val=e.target.type==="checkbox"?e.target.checked:e.target.value;
 try{
 if(key==="gather-failureFaceInput"&&g.preview?.failed&&g.preview.failureRoll==null){g.failureFaceInput=val;return;}
 if(key==="brew-mishapFaceInput"&&b.preview&&!b.preview.success&&!b.mishap){b.mishapFaceInput=val;return;}
 let hit=key.match(/^req-(\d+)-(rarity|type|quantity|ingredientId|specialApproved)$/);
 if(hit&&!g.locked){const row=g.requests[+hit[1]];if(!row)return;row[hit[2]]=val;
  if(["rarity","type"].includes(hit[2])){row.ingredientId="";row.specialApproved=false;}if(hit[2]==="ingredientId")row.specialApproved=false;
  if(e.type==="change"&&hit[2]!=="quantity")draw(ctx);else if(hit[2]==="quantity")refreshGatherEstimate(ctx);return;}
 hit=key.match(/^(gather|brew)-(\d+)-(total|skill|ability|proficient|mode|skillsMode)$/);
 if(hit){const st=hit[1]==="gather"?g:b,i=Number(hit[2]),field=hit[3];
  if(!st.locked||st.preview||st.done||field==="total"&&i===0&&st.retryBase)return;
  if(field==="total")st.totals[i]=val;else{if(field==="skillsMode"&&!st.skillsMode)st.skillsMode=["skill","skill"];st[field][i]=val;if(e.type==="change"&&field==="skillsMode")draw(ctx);}return;}
 if(key==="gather-localRole"&&g.locked&&!g.preview){g.localRole=val;if(e.type==="change")draw(ctx);return;}
 if(key==="brew-localRole"&&b.locked&&!b.preview){b.localRole=val;if(e.type==="change")draw(ctx);return;}
 if(key==="brew-substituteEffect"&&b.mishap?.kind==="substitute"){b.substituteEffect=val;return;}
 if(key==="brew-brewerDisadvantageConfirmed"&&b.locked&&!b.preview){b.brewerDisadvantageConfirmed=val;return;}
 if(key.startsWith("gather-")&&!g.locked){const k=key.slice(7);
  if(k==="tool"){const v=e.target.dataset.value;g.tools=val?[...new Set([...g.tools,v])]:g.tools.filter(x=>x!==v);if(e.type==="change")draw(ctx);}
  else if(["biome","fieldMode"].includes(k)){g[k]=val;if(k==="biome")g.requests.forEach(r=>{r.ingredientId="";r.specialApproved=false;});if(e.type==="change")draw(ctx);}return;}
 hit=key.match(/^brew-ing-(\d+)-(id|quantity)$/);
 if(hit&&!b.locked){const i=+hit[1],x=b.ingredients[i]||(b.ingredients[i]={id:"",quantity:1});x[hit[2]]=val;if(hit[2]==="id"&&e.type==="change"){if(!x.id)x.quantity=1;b.effects.forEach(f=>{if(!Object.values(b.ingredients).some(i=>i.id===f.ingredientId))f.ingredientId="";});draw(ctx);}return;}
 hit=key.match(/^brew-effect-(\d+)-(name|rarity|ingredientId)$/);
 if(hit&&!b.locked){const f=b.effects[+hit[1]];if(f){f[hit[2]]=val;if(hit[2]!=="name"&&e.type==="change")draw(ctx);}return;}
 if(key.startsWith("brew-")&&!b.locked){const k=key.slice(5);
  if(k==="equipment"){const v=e.target.dataset.value;if(Object.hasOwn(b.equipment,v))b.equipment[v]=val;}
  else if(k==="toolCategories"){const v=e.target.dataset.value;b.toolCategories=val?[...new Set([...b.toolCategories,v])]:b.toolCategories.filter(x=>x!==v);}
  else if(["name","station","glassware","etherConverter","preparedIngredients","missingGear","grindstones","distiller","grindingHours","distillationHours","separateTools","legendaryApproved"].includes(k)){b[k]=val;if(k==="grindstones"&&val&&!b.grindingHours)b.grindingHours="1";if(k==="distiller"&&val&&!b.distillationHours)b.distillationHours="1";if(["grindstones","distiller","preparedIngredients"].includes(k)&&e.type==="change")draw(ctx);}
 }
 }finally{saveDraft(ctx);}
}
function draw(ctx){
 if(!live(ctx))return;
 // The initial catalog fetch may finish after a search jump or confirmation.
 // Do not steal its keyboard focus when replacing the host contents.
 const active=ctx.doc.activeElement,card=active?.closest?.("details[data-product-id],details[data-recipe-id]");
 const focused=ctx.host.contains(active)&&card&&(active.tagName==="SUMMARY"||active.dataset.alchemyAction)?{product:card.dataset.productId,recipe:card.dataset.recipeId,action:active.dataset.alchemyAction}:null;
 const receiptFocused=ctx.host.contains(active)&&active?.hasAttribute("data-product-receipt");
 const openProd=new Set([...ctx.host.querySelectorAll("details[open][data-product-id]")].map(x=>x.dataset.productId));
 const openInv=[...ctx.host.querySelectorAll("details[open][data-ingredient-id]")].map(x=>x.dataset.ingredientId),openCat=[...ctx.host.querySelectorAll("details[open][data-catalog-id]")].map(x=>x.dataset.catalogId),openRecipes=new Set([...ctx.host.querySelectorAll("details[open][data-recipe-id]")].map(x=>x.dataset.recipeId)),openAdjust=[...ctx.host.querySelectorAll("details.adjustments")].map(x=>x.open);
 ctx.host.innerHTML='<div class="alchemy-view"><div class="panel alchemy-intro"><h2>Травы и Алхимия</h2><div class="alchemy-controls">'+[["gather","Сбор"],["brew","Варка"],["recipes","Рецепты"],["inventory","Сумка"],["catalog","Справочник"]].map(([key,title])=>button(title,"jump",'data-dest="'+key+'"')).join("")+'</div><p class="tiny muted">Игровой инвентарь. Данные хранятся только в этом листе персонажа.</p></div><p data-alchemy-notice role="status" class="alchemy-notice">'+E(ctx.notice||"")+'</p>'+gatherPanel(ctx)+brewPanel(ctx)+recipeBook(ctx)+inventory(ctx)+products(ctx)+catalogPanel(ctx)+'</div>';
 for(const d of ctx.host.querySelectorAll("details[data-recipe-id]"))if(openRecipes.has(d.dataset.recipeId))d.open=true;
 for(const d of ctx.host.querySelectorAll("details[data-product-id]"))if(openProd.has(d.dataset.productId))d.open=true;
 for(const d of ctx.host.querySelectorAll("details[data-ingredient-id]"))if(openInv.includes(d.dataset.ingredientId))d.open=true;
 for(const d of ctx.host.querySelectorAll("details[data-catalog-id]"))if(openCat.includes(d.dataset.catalogId))d.open=true;
 [...ctx.host.querySelectorAll("details.adjustments")].forEach((d,i)=>{if(openAdjust[i])d.open=true;});
 if(focused){
  const cards=ctx.host.querySelectorAll(focused.product?"details[data-product-id]":"details[data-recipe-id]");
  const item=[...cards].find(d=>focused.product?d.dataset.productId===focused.product:d.dataset.recipeId===focused.recipe);
  const target=focused.action?[...(item?.querySelectorAll("[data-alchemy-action]")||[])].find(el=>el.dataset.alchemyAction===focused.action):item?.querySelector("summary");
  target?.focus({preventScroll:true});
 }else if(receiptFocused)ctx.host.querySelector("[data-product-receipt]")?.focus({preventScroll:true});
}
function mount({root,character:c,view,save,M,roll,url,A=root?.ownerDocument?.defaultView?.AlloriaAlchemyModel}={}){
 let ctx=contexts.get(root);
 if(view!=="alchemy"){if(ctx){ctx.productPending=null;ctx.revealedRecipe=null;}if(ctx?.c.id!==c.id)contexts.delete(root);return;}
 const host=root.querySelector("[data-alchemy-view]");if(!host||!M||!A)return;
 if(!ctx||ctx.c!==c){ctx={root,c,host,doc:root.ownerDocument,save,M,A,roll,url,query:"",filterType:"",filterRarity:"",filterRole:"",filterBiome:"",limit:30,notice:"",catalog:null,error:"",gather:blankGather(),brew:blankBrew()};contexts.set(root,ctx);restoreDraft(ctx);}
 Object.assign(ctx,{c,host,save,M,A,roll,url});
 host.addEventListener("click",e=>handleClick(ctx,e));
 host.addEventListener("input",e=>handleField(ctx,e));
 host.addEventListener("change",e=>handleField(ctx,e));
 draw(ctx);if(!ctx.catalog&&!ctx.error)load(ctx);
}
return {mount,revealRecipe};
});
