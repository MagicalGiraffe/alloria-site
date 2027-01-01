/* Pure, local model for the fictional Alloria alchemy rules.
   No DOM, storage, network calls, real-world chemistry, or effect application.
   The player chooses ingredient targets, recipe effects and tool conditions
   before rolling; random draws are testable with an injected RNG. */
(function(host,factory){
 const api=factory();
 if(typeof module==="object"&&module.exports)module.exports=api;else host.AlloriaAlchemyModel=api;
})(typeof globalThis==="object"?globalThis:this,()=>{
"use strict";
const ranks=["common","uncommon","rare","very-rare","legendary"];
const costs=Object.freeze(Object.fromEntries(ranks.map((r,i)=>[r,(i+1)*5]))); // Эффекты варки.
const gatherCosts=Object.freeze({common:5,uncommon:10,rare:20,"very-rare":30});
const searchHours={common:1,uncommon:4,rare:6,"very-rare":8,legendary:null};
const prepHours={common:.5,uncommon:1,rare:2,"very-rare":3,legendary:4};
const types=["plant","fungus","mineral","animal","magical"];
// Mushrooms use herbalism proficiency and plant processing. In the catalogue
// they have a distinct type; legacy snapshots/recipes stay byte-compatible.
const mechanicalType=t=>t==="fungus"?"plant":t;
function catalogType(catalog,row){
 return row.type==="plant"&&catalog?.existingFungi?.includes(row.sourceCardId||row.id)?"fungus":row.type;
}
function gatherTypeMatches(catalog,row,type){
 return !type||(type==="fungus"?catalogType(catalog,row)==="fungus":type==="plant"?mechanicalType(row.type)==="plant":row.type===type);
}
const roles=["base","catalyst","stabilizer","modifier"];
const stations={none:{bonus:-1,multiplier:1.5},basic:{bonus:0,multiplier:1},chest:{bonus:2,multiplier:.75},lab:{bonus:5,multiplier:.5}};
const toolHours={light:1,medium:2,heavy:3};
const TOOL_LABELS={plant:"набор травника",mineral:"инструменты каменщика",animal:"Уход за животными",magical:"Магия (Аркана)"};
const positive=(v,min,max)=>typeof v==="number"&&Number.isInteger(v)&&v>=min&&v<=max;
const numberIn=(v,min,max)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
const stringIn=(v,max=1000)=>typeof v==="string"&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);
const idOK=v=>typeof v==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,199}$/.test(v);
const arr=x=>Array.isArray(x)?x:[];
const clone=o=>JSON.parse(JSON.stringify(o));
const check=(condition,message)=>{if(!condition)throw Error(message);};
function uniqueSet(raw,allowed,message){
 check(Array.isArray(raw)&&raw.length<=allowed.length&&raw.every(v=>allowed.includes(v))&&new Set(raw).size===raw.length,message);
 return new Set(raw);
}
function catalogEntry(x,biomes){
 return !!x&&idOK(x.id)&&stringIn(x.name,300)&&x.name.trim()&&types.includes(x.type)&&roles.includes(x.role)&&ranks.includes(x.rarity)
  &&typeof x.special==="boolean"&&Array.isArray(x.biomes)&&x.biomes.length<=50&&new Set(x.biomes).size===x.biomes.length&&x.biomes.every(b=>biomes.has(b))
  &&positive(x.modifier,-100,100)&&stringIn(x.school,300)&&stringIn(x.description,10000)&&stringIn(x.location,1000)
  &&(x.priceGp===null||numberIn(x.priceGp,0,999999999))
  &&positive(x.sourceNumber,1,9999)&&positive(x.sourcePage,1,9999)&&positive(x.sourceSlot,1,100);
}
function validateCatalog(raw){
 check(raw?.schema===1&&Array.isArray(raw.ingredients)&&raw.ingredients.length>0&&raw.ingredients.length<=500
  &&Array.isArray(raw.biomes)&&raw.biomes.length>1&&raw.biomes.length<=50&&Array.isArray(raw.rarities),"Справочник повреждён.");
 const labels=rows=>rows.every(x=>x&&idOK(x.id)&&stringIn(x.label,300)&&x.label.trim())&&new Set(rows.map(x=>x.id)).size===rows.length;
 check(labels(raw.biomes)&&labels(raw.rarities)&&raw.rarities.length===ranks.length&&ranks.every(r=>raw.rarities.some(x=>x.id===r)),"Неверные категории справочника.");
 const biomes=new Set(raw.biomes.map(x=>x.id));
 check(biomes.has("any")&&raw.ingredients.every(x=>catalogEntry(x,biomes)),"Некорректная карточка в справочнике.");
 check(new Set(raw.ingredients.map(x=>x.id)).size===raw.ingredients.length&&new Set(raw.ingredients.map(x=>x.sourceNumber)).size===raw.ingredients.length,"Неоднозначные карточки справочника.");
 if(raw.existingFungi!==undefined){
  const legacy=raw.existingFungi;
  check(Array.isArray(legacy)&&legacy.length<=500&&new Set(legacy).size===legacy.length&&legacy.every(id=>raw.ingredients.some(x=>x.id===id&&x.type==="plant")),"Некорректная группа старых грибных карточек.");
 }
 return clone(raw);
}
function ordinaryBiome(i,b){return b!=="any"&&(i.biomes.includes(b)||i.biomes.includes("any"));}
function validBiome(catalog,biome){return biome!=="any"&&catalog?.biomes?.some(x=>x.id===biome);}
function eligible(catalog,biome,rarity,type=""){
 if(!validBiome(catalog,biome)||!ranks.includes(rarity)||type&&!types.includes(type)||rarity==="legendary")return [];
 return catalog.ingredients.filter(i=>i.rarity===rarity&&gatherTypeMatches(catalog,i,type)&&!i.special&&ordinaryBiome(i,biome));
}
function rnd(rng){const n=rng();check(typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<1,"Некорректный случайный выбор.");return n;}
function die(sides,rng){return 1+Math.floor(rnd(rng)*sides);}
function tally(map,card,quantity){
 const prior=map.get(card.id);if(prior)prior.quantity+=quantity;else map.set(card.id,{...clone(card),quantity});
}
function sample(catalog,biome,rarity,count,rng=Math.random,type=""){
 check(positive(count,0,1000),"Недопустимое количество найденных ингредиентов.");
 const pool=eligible(catalog,biome,rarity,type),items=new Map();if(!pool.length)return {items:[],missing:count};
 for(let i=0;i<count;i++)tally(items,pool[Math.floor(rnd(rng)*pool.length)],1);
 return {items:[...items.values()],missing:0};
}
function gatherRequest(catalog,config){
 const {biome,requests}=config||{};
 check(validBiome(catalog,biome),"Выберите конкретную местность, а не «Повсеместно».");
 check(Array.isArray(requests)&&requests.length>0&&requests.length<=100,"Укажите от 1 до 100 целей поиска.");
 const tools=uniqueSet(config.tools??[],Object.keys(TOOL_LABELS),"Выберите действительные категории инструментов поиска.");
 let attempts=0,validAttempts=0,requestedCost=0,cost=0,timeHours=0,gmTimeRequired=false;
 const rows=requests.map((r,index)=>{
   check(r&&Object.hasOwn(gatherCosts,r.rarity)&&positive(r.quantity,1,100)&&(!r.type||types.includes(r.type))&&(!r.ingredientId||idOK(r.ingredientId)),"Проверьте редакцию цели "+(index+1)+": редкость, количество 1–100, тип и выбранную карточку.");
   attempts+=r.quantity;check(attempts<=1000,"Не больше 1000 попыток за один расчёт.");
   const rarity=r.rarity,price=gatherCosts[rarity];requestedCost+=r.quantity*price;const named=r.ingredientId?catalog.ingredients.find(x=>x.id===r.ingredientId):null;
   let pool=[],reason="";
   if(r.ingredientId){
    if(!named||named.rarity!==rarity||!gatherTypeMatches(catalog,named,r.type)||!ordinaryBiome(named,biome))reason="Ингредиент не соответствует выбранной местности, редкости или типу.";
    else if(named.special&&r.specialApproved!==true)reason="Мастер должен подтвердить особый источник для выбранной карточки.";
    else pool=[named];
   } else pool=eligible(catalog,biome,rarity,r.type||"");
   if(pool.length&&ranks.indexOf(rarity)>=2){
    const original=pool;pool=pool.filter(x=>tools.has(mechanicalType(x.type)));if(!pool.length)reason="Требуется: "+[...new Set(original.map(x=>TOOL_LABELS[mechanicalType(x.type)]))].join(" / ")+".";
   }
   if(!pool.length&&!reason)reason="Нет подходящих карточек.";
   if(pool.length){validAttempts+=r.quantity;cost+=r.quantity*price;const t=searchHours[rarity];if(t===null)gmTimeRequired=true;else timeHours+=r.quantity*t;}
   return {index,rarity,quantity:r.quantity,type:r.type||"",ingredientId:r.ingredientId||"",price,pool,eligibleCount:pool.length,reason};
 });
 return {rows,attempts,validAttempts,requestedCost,cost,timeHours,gmTimeRequired};
}
function gatherEstimate(catalog,config){
 const {rows,...g}=gatherRequest(catalog,config);return {...g,requests:rows.map(({pool,...row})=>row)};
}
function readTotals(totals){check(Array.isArray(totals)&&totals.length===2&&totals.every(t=>positive(t,-999,999)),"Укажите два итоговых целых результата проверок (−999…999).");return [...totals];}
function evaluateGather(catalog,config,rng=Math.random,replay=null){
 const g=gatherRequest(catalog,config);check(g.rows.some(r=>r.pool.length),"Нет допустимых целей поиска. Проверьте биом, инструменты и карточки.");
 const totals=readTotals(config.totals),budget=Math.max(0,totals[0]+totals[1]),fieldMode=config.fieldMode===true,items=new Map(),unfulfilled=[],finds=[];
 let remaining=budget,spent=0;
 for(const r of g.rows){
   let found=0;
   // Order is binding; skip unaffordable or empty lines, without substituting a
   // different rarity or type. Later cheap requests can use the remainder.
   if(r.pool.length)for(let k=0;k<r.quantity;k++){
    if(r.price>remaining)break;
    let card,quantity;
    if(replay!==null){
     const f=replay[finds.length];card=f&&r.pool.find(x=>x.id===f.id);
     const bounds=fieldMode?{common:[2,5],uncommon:[1,4],rare:[1,2],"very-rare":[1,1]}[r.rarity]:[1,1];
     check(card&&f.index===r.index&&positive(f.quantity,...bounds),"Не удалось восстановить найденный ингредиент. План или справочник изменился.");
     quantity=f.quantity;
    }else{
     card=r.ingredientId?r.pool[0]:r.pool[Math.floor(rnd(rng)*r.pool.length)];
     quantity=fieldMode?(r.rarity==="common"?die(4,rng)+1:r.rarity==="uncommon"?die(4,rng):r.rarity==="rare"?die(2,rng):1):1;
    }
    remaining-=r.price;spent+=r.price;found++;tally(items,card,quantity);finds.push({index:r.index,id:card.id,quantity,cost:r.price});
   }
   if(found<r.quantity)unfulfilled.push({index:r.index,rarity:r.rarity,quantity:r.quantity-found,reason:r.reason||"Недостаточно очков поиска."});
 }
 if(replay!==null)check(Array.isArray(replay)&&replay.length===finds.length,"Сохранённые находки не соответствуют заявке и результатам.");
 const failed=finds.length===0;
 // A separate d20 after a failed expedition, never a natural 1/2 inferred
 // from the two gathering checks. Even then breakage is only a GM hint.
 const failureTools=failed?[...new Set(g.rows.flatMap(r=>r.pool.filter(x=>["plant","mineral"].includes(mechanicalType(x.type))&&arr(config.tools).includes(mechanicalType(x.type))).map(x=>TOOL_LABELS[mechanicalType(x.type)])))]:[];
 const result={items:[...items.values()],budget,totals,spent,remaining,unfulfilled,finds,timeHours:g.timeHours,gmTimeRequired:g.gmTimeRequired,failed,failureTools,possibleToolBreak:[],failureRoll:null};
 return config.failureRoll==null?result:resolveGatherFailure(result,config.failureRoll);
}
function restoreGather(catalog,config,finds){
 check(Array.isArray(finds)&&finds.length<=1000,"Повреждён сохранённый результат вылазки.");
 return evaluateGather(catalog,config,()=>{throw Error("Повторный случайный выбор запрещён.");},finds);
}
function resolveGatherFailure(result,d20){
 check(result?.failed&&result.failureTools?.length&&result.failureRoll==null&&positive(d20,1,20),"Отдельный d20 нужен только при полном провале с физическим инструментом; результат 1–20.");
 return {...result,failureRoll:d20,possibleToolBreak:d20<=2?[...result.failureTools]:[]};
}
function checkInventoryRows(rows){
 check(Array.isArray(rows)&&rows.length<=500&&new Set(rows.map(x=>x?.id)).size===rows.length&&rows.every(x=>x&&idOK(x.id)&&stringIn(x.name,300)&&x.name.trim()&&positive(x.quantity,1,9999)),"Повреждён инвентарь ингредиентов.");
}
function normalizedCard(row,qty,M){
 // M also normalizes imported/offline snapshots. Exact card data (including
 // signed modifier and source identity) must survive any proposed transfer.
 check(row&&idOK(row.id)&&positive(qty,1,9999)&&stringIn(row.name,300)&&row.name.trim()&&roles.includes(row.role)&&types.includes(row.type)&&ranks.includes(row.rarity)&&positive(row.modifier,-100,100),"Некорректная карточка ингредиента.");
 const copy={...clone(row),quantity:qty};
 if(!M)return copy;
 check(typeof M.normalizeAlchemyInventory==="function","Недоступен обработчик инвентаря.");
 const result=M.normalizeAlchemyInventory([copy]);
 check(result.length===1&&result[0].id===copy.id&&result[0].quantity===qty&&String(result[0].modifier)===String(copy.modifier),"Не удалось сохранить карточку без потерь.");
 return result[0];
}
function addItems(c,items,M){
 checkInventoryRows(c.alchemyInventory);
 check(Array.isArray(items)&&items.length>0&&items.length<=1000,"Не найдено ингредиентов для добавления.");
 const next=clone(c.alchemyInventory),byId=new Map(next.map(x=>[x.id,x]));
 for(const r of items){
   const card=normalizedCard(r,r?.quantity,M),original=card.sourceCardId||card.id,atKey=byId.get(card.id);
   const old=next.find(item=>(item.sourceCardId||item.id)===original&&cardIdentity(item)===cardIdentity(card))||atKey;
   if(old){check(cardIdentity(old)===cardIdentity(card),"Карточка «"+old.name+"» в сумке отличается от полученной «"+card.name+"», хотя идентификатор совпадает. Ничего не добавлено; уточните карточку с мастером.");check(old.quantity+card.quantity<=9999,"Слишком много ингредиента «"+card.name+"» (макс. 9999).");old.quantity+=card.quantity;}
   else{check(next.length<500,"Не больше 500 различных карточек.");next.push(card);byId.set(card.id,card);}
 }
 c.alchemyInventory=next;return next;
}
function verifyItems(c,items){
 checkInventoryRows(c.alchemyInventory);
 check(Array.isArray(items)&&items.length>0&&items.length<=500,"Нет ингредиентов для расхода.");
 const needed=new Map();
 for(const x of items){check(x&&idOK(x.id)&&positive(x.quantity,1,9999),"Некорректное количество ингредиента для расхода.");
  const local=c.alchemyInventory.find(i=>i.id===x.id);
  // A locked legacy draft can refer to an original ID whose exact snapshot
  // is now in a separated imported stack. Never debit a same-ID impostor.
  const signature=x.role===undefined?null:cardIdentity(x);
  const current=signature===null?local:c.alchemyInventory.find(i=>(i.sourceCardId||i.id)===(x.sourceCardId||x.id)&&cardIdentity(i)===signature);
  if(!current&&x.role!==undefined&&c.alchemyInventory.some(i=>(i.sourceCardId||i.id)===(x.sourceCardId||x.id)))throw Error("Карточка ингредиента изменилась после подготовки рецепта.");
  if(current&&x.sourceNumber&&current.sourceNumber)check(current.sourceNumber===x.sourceNumber,"Карточка ингредиента изменилась после подготовки рецепта.");
  const debit=current?.id||x.id;
  check(current||!local,"Карточка ингредиента изменилась после подготовки рецепта.");
  needed.set(debit,(needed.get(debit)||0)+x.quantity);
 }
 for(const [id,n] of needed){const x=c.alchemyInventory.find(r=>r.id===id);check(x&&x.quantity>=n,"Запасы изменились: не хватает "+(x?.name||id)+".");}
 return needed;
}
function cardIdentity(x){
 return JSON.stringify([x.sourceCardId||x.id,x.name,x.type,x.role,x.rarity,x.modifier,x.priceGp??null,x.description||"",x.location||"",x.school||"",x.special===true,x.sourceNumber||0,x.sourcePage||0,x.sourceSlot||0,[...arr(x.biomes)].sort()]);
}
function consumeItems(c,items){
 const needed=verifyItems(c,items);
 const next=c.alchemyInventory.map(x=>({...clone(x),quantity:x.quantity-(needed.get(x.id)||0)})).filter(x=>x.quantity>0);
 c.alchemyInventory=next;return next;
}
function recipeRows(inventory,ingredients){
 checkInventoryRows(inventory);
 check(Array.isArray(ingredients)&&ingredients.length>=3&&ingredients.length<=6&&new Set(ingredients.map(x=>x?.id)).size===ingredients.length,"Рецепт должен включать 3–6 различных карточек без дублей.");
 const selected=ingredients.map(x=>{
  const card=inventory.find(i=>i.id===x.id);check(card&&positive(x.quantity,1,5)&&x.quantity<=card.quantity,"Выбранный ингредиент отсутствует или не хватает количества (макс. 5 порций одной карточки).");
  check(roles.includes(card.role)&&ranks.includes(card.rarity)&&types.includes(card.type)&&positive(card.modifier,-100,100),"Карточка не содержит полной информации о роли, редкости или модификаторе.");
  return {...clone(card),quantity:x.quantity};
 });
 const count=r=>selected.filter(x=>x.role===r).length,base=selected.find(x=>x.role==="base");
 check(count("base")===1&&base.quantity===1,"Нужна ровно одна основа в количестве 1.");
 check(count("catalyst")>=1&&count("catalyst")<=2,"Нужны 1–2 различных катализатора.");
 check(count("stabilizer")>=1&&count("stabilizer")<=2,"Нужны 1–2 различных стабилизатора.");
 check(count("modifier")<=1,"Допустим максимум один модификатор.");
 return selected;
}
const equipmentLabels={kettle:"котелок",mortar:"ступка",cube:"перегонный куб",discs:"шлифовальные диски",distiller:"дистиллятор",etherConverter:"эфирный преобразователь"};
function equipmentRequirements(items,prepared=false){
 const required=new Set(),categories=new Set();
 for(const x of items){
  const rank=ranks.indexOf(x.rarity);
  if(rank>=1)required.add("kettle");
  if(!prepared&&rank>=1&&rank<=2){required.add(["plant","mineral"].includes(mechanicalType(x.type))?"mortar":"cube");categories.add("light");}
  if(!prepared&&rank>=3){required.add(x.type==="mineral"?"discs":"distiller");categories.add("medium");}
  if(rank===4){required.add("etherConverter");categories.add("heavy");}
 }
 return {required:[...required],categories:[...categories]};
}
// The sheet loads its character schema before this module. Resolve lazily to
// preserve the standalone gathering engine and the existing CommonJS tests.
function recipeModel(){return typeof module==="object"&&module.exports?require("./character-model.js"):globalThis.AlloriaCharacter;}
function knownRecipe(book,items,effects){
 if(!Array.isArray(book)||!book.length)return null;
 const M=recipeModel(),key=M.alchemyRecipeIdentity(items,effects);
 return M.normalizeAlchemyRecipes(book).find(r=>M.alchemyRecipeIdentity(r.items,r.effects)===key)||null;
}
function readRecipe(c,id){
 const M=recipeModel(),matches=arr(c?.alchemyRecipes).slice(0,M.alchemyRecipeLimit).filter(x=>x?.id===id);
 const recipe=M.normalizeAlchemyRecipes(matches)[0];
 check(recipe,"Рецепт отсутствует в книге этого персонажа.");return recipe;
}
// One index per render, never retained across inventory mutations. Call with
// a validated recipe (the character model normalizes all book entries).
function recipeStockLookup(inventory){
 checkInventoryRows(inventory);
 const stock=new Map();
 for(const card of inventory){
  const original=card.sourceCardId||card.id;
  const group=stock.get(original);if(group)group.cards.push(card);else stock.set(original,{cards:[card]});
 }
 return recipe=>{
  const items=recipe.items.map(want=>{
   const candidates=stock.get(want.sourceCardId||want.id);
   if(candidates&&!candidates.byIdentity)candidates.byIdentity=new Map(candidates.cards.map(c=>[cardIdentity(c),c]));
   const card=candidates?.byIdentity.get(cardIdentity(want));
   const stale=!!candidates&&!card,owned=card?card.quantity:0,required=want.quantity;
   return {id:want.id,...(card&&card.id!==want.id?{stockId:card.id}:{}),name:want.name,required,owned,missing:Math.max(0,required-owned),stale};
  });
  const batches=items.length?Math.min(...items.map(r=>Math.floor(r.owned/r.required))):0;
  return {ready:batches>0,batches,items};
 };
}
function recipeAvailability(c,id){
 const recipe=readRecipe(c,id);
 return recipeStockLookup(c.alchemyInventory)(recipe);
}
function recipeDraft(c,id){
 const recipe=readRecipe(c,id),a=recipeAvailability(c,id);
 check(a.ready,"Для этого рецепта не хватает подходящих ингредиентов: "+a.items.filter(x=>x.missing||x.stale).map(x=>x.name).join(", ")+".");
 const keys=new Map(a.items.map(x=>[x.id,x.stockId||x.id]));
 return {name:recipe.name,ingredients:recipe.items.map(({id,quantity})=>({id:keys.get(id),quantity})),effects:recipe.effects.map(e=>({...e,ingredientId:keys.get(e.ingredientId)}))};
}
// Pure preflight for an explicit, confirmed transaction. UI commits the
// returned book alongside the staged inventory and product, never on a preview.
function prepareRecipeLearning(c,name,result,mishap=null){
 const M=recipeModel(),book=M.normalizeAlchemyRecipes(c?.alchemyRecipes);
 check(Array.isArray(result?.totals)&&result.totals.length===2&&Number.isFinite(result.total)&&Number.isInteger(result.dc)&&result.dc>=1&&result.success===(result.total>=result.dc),"Получение рецепта требует завершённой проверки варки.");
 const original=result.success===true||(mishap?.roll===20&&mishap?.kind===brewMishap(result,20).kind);
 if(!original)return {recipes:book,recipe:null,learned:false};
 const known=knownRecipe(book,result.items,result.effects);
 if(known)return {recipes:book,recipe:known,learned:false};
 check(book.length<M.alchemyRecipeLimit,"Книга рецептов заполнена (максимум "+M.alchemyRecipeLimit+"). Освободите место перед подтверждением.");
 // An old UI reference must not accidentally address a new mixture after a deletion.
 const ids=new Set(book.map(r=>r.id)),prefix="recipe-"+M.id();let recipeId=prefix,n=1;
 while(ids.has(recipeId))recipeId=prefix+"-"+n++;
 const recipe=M.normalizeAlchemyRecipe({id:recipeId,name,items:result.items,effects:result.effects});
 check(recipe,"Не удалось без потерь записать рецепт. Ингредиенты не списаны.");
 return {recipes:[...book,recipe],recipe,learned:true};
}
function evaluateBrew(inventory,config,knownRecipes=[]){
 const {ingredients,effects,station}=config||{},items=recipeRows(inventory,ingredients);
 check(Array.isArray(effects)&&effects.length>0&&effects.length<=20,"Укажите хотя бы один предполагаемый эффект (максимум 20).");
 const effectRows=effects.map((e,i)=>{
   const card=items.find(x=>x.id===e?.ingredientId);
   check(e&&ranks.includes(e.rarity)&&card&&ranks.indexOf(card.rarity)>=ranks.indexOf(e.rarity),"У эффекта "+(i+1)+" нет выбранного поддерживающего ингредиента достаточной редкости.");
   check(stringIn(e.description,1000)&&e.description.trim(),"Опишите предполагаемый эффект "+(i+1)+", согласованный с мастером.");
   return {ingredientId:card.id,rarity:e.rarity,description:e.description.trim(),cost:costs[e.rarity]};
 });
 check(Object.hasOwn(stations,station),"Выберите рабочую станцию.");
 check(config.glassware===true,"Нужны подходящие ёмкости для варки.");
 const hasLegend=items.some(x=>x.rarity==="legendary");
 check(!(hasLegend||effectRows.some(x=>x.rarity==="legendary"))||config.legendaryApproved===true,"Легендарный ингредиент или эффект требует предварительного разрешения мастера.");
 check(!hasLegend||config.etherConverter===true,"Для легендарного ингредиента необходим эфирный конвертер.");
 const requirements=equipmentRequirements(items,config.preparedIngredients===true);
 const gear=config.equipment||{},absent=requirements.required.filter(k=>k!=="etherConverter"&&gear[k]!==true);
 const missingGear=config.missingGear===true;
 check((!absent.length&&station!=="none")||missingGear,"Не подтверждено оборудование: "+(absent.map(k=>equipmentLabels[k]).join(", ")||"рабочий набор")+". Отметьте наличие или согласованную мастером замену.");
 check(!missingGear||items.some(x=>x.role==="modifier"),"Для варки без обычного нужного инструмента требуется ингредиент-модификатор и помеха при проверке варки.");
 const toolSet=uniqueSet(config.toolCategories??[],Object.keys(toolHours),"Выберите используемые категории инструментов без повторов.");
 for(const category of requirements.categories)toolSet.add(category);
 const ingredientHours=items.reduce((sum,x)=>sum+prepHours[x.rarity]*x.quantity,0),gearHours=[...toolSet].reduce((sum,k)=>sum+toolHours[k],0);
 let grindingHours=0,distillationHours=0,toolBonus=0;
 // Distinct explicitly measured preparation segments; lab-integrated tools
 // aren't double-counted. The UI can leave optional bonuses unclaimed.
 if(config.grindstones===true){grindingHours=config.grindingHours;check(numberIn(grindingHours,0.01,ingredientHours),"Укажите реальный сегмент измельчения в пределах времени подготовки.");toolBonus++;}
 if(config.distiller===true){distillationHours=config.distillationHours;check(numberIn(distillationHours,0.01,ingredientHours),"Укажите реальный сегмент перегонки в пределах времени подготовки.");toolBonus++;}
 check(grindingHours+distillationHours<=ingredientHours,"Сегменты подготовки не должны пересекаться или превышать время ингредиентов.");
 check(station!=="lab"||!toolBonus||config.separateTools===true,"Не учитывайте оборудование, уже входящее в лабораторию, дважды.");
 const savedTime=grindingHours/2+Math.min(distillationHours,1),stationBonus=stations[station].bonus,stationMultiplier=stations[station].multiplier;
 const timeHours=(ingredientHours+gearHours-savedTime)*stationMultiplier;
 const effectCosts=effectRows.reduce((n,e)=>n+e.cost,0),ingredientModifiers=items.reduce((n,i)=>n+i.modifier,0);
 const complexity={distinct:items.length>=4?1:0,types:new Set(items.map(x=>mechanicalType(x.type))).size>=3?1:0,highRanks:hasLegend&&items.some(x=>x.rarity==="very-rare")?1:0};
 const baseDc=Math.max(1,8+effectCosts+ingredientModifiers+Object.values(complexity).reduce((a,b)=>a+b,0));
 const known=knownRecipe(knownRecipes,items,effectRows),knownDiscount=known?5:0,dc=Math.max(1,baseDc-knownDiscount);
 const totals=config.totals===undefined||config.totals===null?null:readTotals(config.totals);
 if(totals)check(!missingGear||config.brewerDisadvantageConfirmed===true,"Подтвердите, что итог проверки варки уже учитывает помеху из-за недостающего инструмента.");
 const total=totals===null?null:totals[0]+totals[1]+stationBonus+toolBonus;
 const materialValueGp=items.reduce((sum,x)=>sum+(numberIn(x.priceGp,0,999999999)?x.priceGp*x.quantity:0),0),unpricedItems=items.filter(x=>!numberIn(x.priceGp,0,999999999)).map(x=>x.id);
 return {dc,baseDc,knownDiscount,knownRecipeId:known?.id??null,total,success:total===null?null:total>=dc,items,effects:effectRows,totals,stationBonus,toolBonus,timeHours,missingGear,station,materialValueGp,unpricedItems,
   breakdown:{base:8,effectCosts,ingredientModifiers,complexity,ingredientHours,gearHours,savedTime,stationMultiplier}};
}
function brewMishap(result,d20){
 check(result?.success===false&&positive(d20,1,20),"Таблица неудач применяется только после провала варки; введите результат отдельного d20 (1–20).");
 let kind,text,consume=true,extraHours=0,retry=false,choiceRequired=false;
 if(d20===1){kind="explosion";text="Взрыв: ингредиенты утрачены. Варящий получает 1d6 урона огнём и ошеломлён на 1 час.";}
 else if(d20<=3){kind="fumes";text="Испарения: варящий совершает спасбросок Телосложения СЛ 10; при провале отравлен (1 час по принятому регламенту) и получает 1d4 урона ядом.";}
 else if(d20<=5){kind="glassware";text="Посуда уничтожена. Мастер отмечает потерю оборудования вручную.";}
 else if(d20<=7){kind="poison";text="Получился простой яд вместо задуманного зелья.";}
 else if(d20<=9){kind="half";text="Зелье вполовину слабее и действует вполовину меньше; числовые величины округляются вниз, качественные эффекты определяет мастер.";}
 else if(d20<=11){kind="ooze";text="Серая слизь: варящий совершает проверку Ловкости СЛ 10. Успех — ингредиент «Слизь» (10 зм), провал — серая слизь нападает. Мастер определяет результат.";}
 else if(d20<=13){kind="substitute";text="Получился иной тематически подходящий эффект не сильнее запланированного; точный эффект выбирает мастер.";choiceRequired=true;}
 else if(d20<=15){kind="odor";text="Запах: следующая проверка варки на этой станции с помехой (однократно по принятому регламенту).";}
 else if(d20<=17){kind="retry";text="Добавьте 1 час и заново выполните только проверку варки, сохранив оценку и тот же рецепт. При отказе от продолжения партия утрачивается.";consume=false;extraHours=1;retry=true;}
 else if(d20<=19){kind="recover-or-soup";text="Выберите: вернуть исходные порции ИЛИ получить суп. Оба исхода одновременно невозможны.";consume=null;choiceRequired=true;}
 else{kind="success";text="Несмотря на провал проверки, получено задуманное зелье.";}
 return {roll:d20,kind,text,consume,extraHours,retry,choiceRequired};
}
function retryBrew(result,brewerTotal,{brewerDisadvantageConfirmed=false}={}){
 check(result?.success===false&&Array.isArray(result.totals)&&positive(brewerTotal,-999,999),"Недопустимый повтор проверки варки.");
 check(!result.missingGear||brewerDisadvantageConfirmed,"Подтвердите, что повторная проверка также учитывает помеху.");
 const next=clone(result);next.totals=[result.totals[0],brewerTotal];next.total=next.totals[0]+brewerTotal+result.stationBonus+result.toolBonus;next.success=next.total>=next.dc;next.timeHours+=1;return next;
}
return {catalogType,gatherTypeMatches,costs,gatherCosts,searchHours,prepHours,equipmentLabels,equipmentRequirements,validateCatalog,eligible,sample,gatherEstimate,evaluateGather,restoreGather,resolveGatherFailure,addItems,verifyItems,consumeItems,recipeStockLookup,recipeAvailability,recipeDraft,prepareRecipeLearning,evaluateBrew,brewMishap,retryBrew};
});

