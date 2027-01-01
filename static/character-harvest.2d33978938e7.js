/* Local character tool. A carcass and its item snapshots belong to one sheet.
 * The catalogue is fetched only on first opening this tab; saved work and the
 * GM's own table remain usable even when the network is unavailable.
 */
(function(root,factory){const ui=factory();if(typeof module==="object"&&module.exports)module.exports=ui;else root.AlloriaHarvestUI=ui;})(typeof window!=="undefined"?window:globalThis,function(){
"use strict";
const views=new WeakMap(),catalogues=new Map(),sessionForms=new WeakMap();
const E=v=>String(v??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const own=(o,k)=>o&&Object.hasOwn(o,k),num=v=>v==null||String(v).trim()===""?null:Number(v),normalize=v=>String(v||"").toLocaleLowerCase("ru").replace(/ё/g,"е").trim(),arr=v=>Array.isArray(v)?v:[];
const field=(label,key,value,extra="")=>'<label class="field"><span>'+E(label)+'</span><input data-harvest-field="'+E(key)+'" value="'+E(value)+'" '+extra+'></label>';
const select=(label,key,value,options,extra="")=>'<label class="field"><span>'+E(label)+'</span><select data-harvest-field="'+E(key)+'" '+extra+'>'+options.map(([v,n])=>'<option value="'+E(v)+'" '+(String(value)===String(v)?"selected":"")+'>'+E(n)+'</option>').join("")+'</select></label>';
const check=(label,key,on,extra="")=>'<label class="check"><input type="checkbox" data-harvest-field="'+E(key)+'" '+(on?"checked ":"")+extra+'>'+E(label)+'</label>';
const btn=(label,action,attrs="",kind="")=>'<button type="button" class="'+E(kind)+'" data-harvest-action="'+E(action)+'" '+attrs+'>'+E(label)+'</button>';
const aId=id=>'data-id="'+E(id)+'"', whole='type="number" step="1"', numQty=whole+' min="1" max="9999"', money=n=>new Intl.NumberFormat("ru",{maximumFractionDigits:4}).format(n);
const types={aberration:"Аберрация",beast:"Зверь",celestial:"Небожитель",construct:"Конструкт",dragon:"Дракон",elemental:"Элементаль",fey:"Фея",fiend:"Исчадие",giant:"Великан",humanoid:"Гуманоид",monstrosity:"Монстр",ooze:"Слизь",plant:"Растение",undead:"Нежить"};
const sizes={tiny:"Крошечный",small:"Маленький",medium:"Средний",large:"Большой",huge:"Огромный",gargantuan:"Громадный / гигантский"};
const modes=[["normal","Обычный"],["adv","Преимущество"],["dis","Помеха"]];
const actorOpts=[["self","Этот персонаж"],["partner","Напарник (готовый итог)"]];
const fresh=()=>({monster:null,custom:false,query:"",volume:"",limit:12,type:"",cr:"",size:"",age:"",condition:"0",book:false,helper:true,decay:false,danger:false,spoiled:{},gear:{},overrides:{},assessor:"self",harvester:"self",assessMode:"normal",harvestMode:"normal",paperMode:"normal",tool:false,bonus:"0",rollInputs:{},take:{},quantities:{},replacing:false,second:false,manualSteps:null,manualGear:null});
function uiState(c){let s=sessionForms.get(c);if(!s){s=fresh();sessionForms.set(c,s);}return s;}
function source(m){return m.volume?'Том '+m.volume+(m.page?' · с. '+m.page:''):'Таблица мастера';}
function textLines(v){return Array.isArray(v)?v.join("; "):String(v??"");}
function metaRow(r){
 const value=r.priceText||((r.priceGp!=null)?money(r.priceGp)+" зм":"Не указана"),weight=r.weightText||((r.weightLb!=null)?money(r.weightLb)+" фнт":"Не указан");
 return '<p class="tiny muted">За единицу: цена '+E(value)+' · вес '+E(weight)+'</p>'+
 [ ["Эффект",r.effect],["Требования",r.requirements],["Можно изготовить",r.craft] ].filter(([,v])=>textLines(v).trim()).map(([k,v])=>'<p class="harvest-text"><b>'+k+':</b> '+E(textLines(v))+'</p>').join("");
}
const rowQty=r=>r.quantityText||((r.quantity!=null?r.quantity:"По решению мастера")+" "+(r.unit||"шт."));
const live=x=>views.get(x.root)===x&&x.host.isConnected&&x.root.querySelector("[data-harvest-view]")===x.host;
function notice(x,msg){x.notice=String(msg||"");const n=x.host.querySelector("[data-harvest-notice]");if(n){n.textContent=x.notice;n.tabIndex=-1;n.focus({preventScroll:true});n.scrollIntoView({block:"nearest"});}}
function store(x,s){x.c.harvest=s;x.save();}
function resetEntry(x){const f=x.f;f.prep=null;f.rollInputs={};f.take={};f.quantities={};f.second=false;f.manualSteps=null;f.manualGear=null;}
function state(x){return x.c.harvest||x.H.normalize(null);}
function lookupPanel(x){const f=x.f;
 return '<div class="harvest-fieldset">'+field("Найти чудовище","query",f.query,'type="search" maxlength="160" placeholder="Например, балханнот"')+select("Руководство","volume",f.volume,[["","Все тома"],["1","Том 1"],["2","Том 2"],["3","Том 3"]])+'</div><div data-harvest-results>'+resultList(x)+'</div><div class="harvest-actions">'+(f.monster?.unharvestable===true?btn("Снять выбор чудовища","clear-choice"):btn("Своя таблица мастера","custom"))+'</div>';
}
function resultList(x){const f=x.f;
 if(x.error)return '<p class="warning">Справочник не загрузился. Можно продолжить по своей таблице или открыть сохранённую попытку.</p>'+btn("Загрузить ещё раз","retry");
 if(!x.catalog)return '<p class="muted" role="status">Загрузка справочника…</p>';
 const q=normalize(f.query),list=x.catalog.monsters.filter(m=>(!f.volume||String(m.volume)===f.volume)&&(!q||normalize(m.name).includes(q)));
 return '<p class="tiny muted" aria-live="polite">Найдено: '+list.length+'</p>'+(list.length?'<div class="harvest-results">'+list.slice(0,f.limit).map(m=>btn(m.name+" · т. "+m.volume+(m.unharvestable===true?" · без добычи":m.manualHarvest===true?" · особая разделка":""),"pick",aId(m.id)+' aria-pressed="'+(f.monster?.id===m.id)+'"',f.monster?.id===m.id?"active":"")).join("")+'</div>'+(list.length>f.limit?btn("Показать ещё","more"):""):'<p class="muted">Нет совпадений. Попробуйте другое написание или внесите трофеи вручную.</p>');
}
function emptyRow(index){return {id:"gm-part-"+index,name:"",dc:null,dcText:"",quantity:1,quantityText:"",unit:"шт.",priceGp:null,priceText:"",weightLb:null,weightText:"",effect:"",craft:"",requirements:"",page:null};}
function customEditor(x){const f=x.f,m=f.monster;
 return '<div class="harvest-checks">'+field("Название чудовища","monsterName",m.name,'maxlength="240" required')+m.rows.map((r,i)=>'<div class="harvest-step"><div class="harvest-fieldset">'+field("Часть "+(i+1),"r:"+i+":name",r.name,'maxlength="240"')+field("СЛ добычи","r:"+i+":dc",r.dc,whole+' min="0" max="99"')+field("Количество","r:"+i+":quantity",r.quantity,numQty)+field("Единица","r:"+i+":unit",r.unit,'maxlength="100"')+'</div><details><summary>Эффект, применение и стоимость</summary><div class="harvest-fieldset">'+field("Эффект","r:"+i+":effect",r.effect,'maxlength="1500"')+field("Ремесло","r:"+i+":craft",r.craft,'maxlength="300"')+field("Цена за единицу, зм","r:"+i+":priceGp",r.priceGp,'type="number" min="0" step="any"')+field("Вес за единицу, фнт","r:"+i+":weightLb",r.weightLb,'type="number" min="0" step="any"')+'</div></details>'+btn("Убрать часть","drop-part",'data-index="'+i+'"',"quiet")+'</div>').join("")+'<div class="harvest-actions">'+btn("Добавить часть","add-part")+'</div><details class="harvest-card"><summary>Универсальная таблица трофеев (с разрешения мастера)</summary><p class="tiny muted">Том 3, PDF с. 134. Сначала укажите размер туши ниже. Согласуйте, пригоден ли этот трофей; его эффект и цену таблица не назначает.</p><div class="harvest-fieldset"><label class="field"><span>Вид трофея</span><select data-harvest-preset>'+x.H.genericParts.map(v=>'<option value="'+E(v.id)+'">'+E(v.name)+' · СЛ '+E(v.dc)+'</option>').join("")+'</select></label>'+btn("Добавить по таблице","add-preset")+'</div></details></div>';
}
function rulesPanel(){return '<details class="panel harvest-card"><summary><b>Как работает разделка</b></summary><p>Оценка необязательна: 1 минута и проверка Интеллекта. СЛ равна 8 + ПО (для ПО ниже 1 прибавьте 0). При успехе оценщик узнаёт полезные части, их пороги и риски. Его преимущество действует, если он разделывает сам или помогает до конца.</p><p>Разделка — одна проверка Ловкости на тушу. Два результата не складываются: итог разделки сравнивается с порогом каждой части. Можно взять несколько частей или отказаться от них. Безделушки и особые проверки обрабатываются отдельно. Время определяется отдельно по каждой добываемой части и размеру существа.</p><p>Обычная туша не меняет СЛ. По решению мастера повреждённая даёт +5 к порогам, а идеально сохранённая −5. Испорченные части можно исключить. Разложение и опасная добыча — необязательные правила; лист не наносит урон, не тратит предметы и не начисляет деньги.</p></details>';}
function setup(x){const f=x.f,m=f.monster,idx=(m&&f.custom)?customEditor(x):"";
 return '<section class="panel harvest-panel" data-harvest-setup><div><small class="harvest-kicker">1 · ПОДГОТОВКА</small><h2>Выберите тушу</h2></div>'+lookupPanel(x)+(m?.unharvestable===true?'<div class="harvest-selected" data-harvest-no-loot><b>'+E(m.name)+'</b><small class="harvest-kicker">'+E(source(m))+' · Нет добычи</small><p>Разделка невозможна.</p>'+(m.notes?'<p>'+E(m.notes)+'</p>':'<p>В справочнике отмечено, что трофеев нет.</p>')+'</div>':m?.manualHarvest===true?'<div class="harvest-selected" data-harvest-manual-intro><b>'+E(m.name)+'</b><small class="harvest-kicker">'+E(source(m))+' · Особая разделка</small><p>Мастер подтверждает фактически выполненные работы, проверки d20 и СЛ не применяются.</p>'+(m.notes?'<p>'+E(m.notes)+'</p>':'')+'</div>'+btn("Зафиксировать особую разделку","start","","primary"):m?'<div class="harvest-selected"><b>'+E(m.name||"Своя таблица")+'</b><small class="harvest-kicker">'+E(source(m))+' · '+m.rows.length+' строк разделки'+(m.trinkets?.length?' · есть безделушки':'')+'</small></div>'+(m.notes?'<p class="harvest-selected">'+E(m.notes)+'</p>':'')+idx+
 '<div class="harvest-fieldset">'+select("Тип существа","type",f.type,[["","Выберите тип"],...Object.entries(types)])+field("Показатель опасности (ПО)","cr",f.cr,'maxlength="12" placeholder="Например, 1/2 или 5"')+select("Размер","size",f.size,[["","Выберите размер"],...Object.entries(sizes)])+select("Кто будет разделывать","harvester",f.harvester,actorOpts)+'</div><p class="tiny muted">Сверьте тип, ПО и размер со статблоком именно вашей встречи.</p>'+setupOptions(x)+btn("Зафиксировать тушу","start","","primary"):'')+(state(x).draft?btn("Вернуться к текущей попытке","back"):'')+'</section>';
}
function setupOptions(x,prepared=false){const f=x.f,rows=f.monster.rows,allRows=[...rows,...(f.monster.trinkets||[])];
 return '<details class="harvest-card" '+(prepared?'open':'')+'><summary>Параметры мастера: состояние, оснащение и скрытые строки таблицы</summary><div class="harvest-checks">'+select("Состояние туши","condition",f.condition,[["0","Обычная"],["5","Повреждённая: СЛ +5"],["-5","Идеальная: СЛ −5"]])+(prepared?"":check("Если оценщик не разделывает сам, он остаётся помогать до конца","helper",f.helper)+check("Есть подходящий справочник Хамунда для оценки","book",f.book))+
 field("Минут после смерти к началу извлечения","age",f.age,'type="number" min="0" max="9999999" step="any" placeholder="Для срочных частей"')+check("Учитывать разложение (опционально)","decay",f.decay)+check("Предупреждать об опасных материалах (опционально)","danger",f.danger)+
 allRows.map((r,i)=>'<div class="harvest-row"><b>'+E(r.name||("Часть "+(i+1)))+'</b>'+(r.requirements||r.requiresEnchantedVial||r.requiresSpiritPaper||r.requiresGm||f.monster.requiresGm?check((f.monster.requiresGm?"Мастер подтвердил общие условия чудовища и условия этой части: ":"Требования к добыче выполнены: ")+(textLines(r.requirements)||(r.requiresSpiritPaper?"есть духовная бумага":r.requiresEnchantedVial?"есть зачарованный флакон":"мастер согласовал")),"gear:"+i,!!f.gear[r.id]):'')+check("Мастер исключил эту часть","spoiled:"+i,!!f.spoiled[r.id])+((i<rows.length&&(r.dc==null||r.dcText&&num(r.dcText)==null))?field("СЛ по решению мастера","override:"+i,f.overrides[r.id],whole+' min="0" max="99"'):'')+'</div>').join("")+
 '</div></details>';
}
function assessmentDc(cfg){const cr=String(cfg.cr||0),n=cr.includes("/")?0:Number(cr);return 8+(n>=1?n:0);}
const skillNames={arcana:"Магия",medicine:"Медицина",nature:"Природа",investigation:"Анализ",religion:"Религия"};
function readableType(v){return types[v]||v||"Тип не указан";}
function scoreText(n){return n==null?"—":typeof n==="object"?String(n.total??"—")+(n.fail?" (автопровал)":""):String(n);}
const rollUsed=(d,stage,row)=>stage==="assessment"?arr(d.assessments).some(a=>a.actor===row):stage==="harvest"?d.harvestTotal!=null:own(d.paperTotals,row);
function rollBox(x,stage,rowId,actor,opts={}){
 const f=x.f,d=state(x).draft,cfg=d.config,k=stage+(rowId||"")+actor,manual=actor==="partner";
 const modeKey=stage==="assessment"?"assessMode":stage==="paper"?"paperMode":"harvestMode";
 let p;try{p=x.H.rollPlan(x.M,x.c,cfg,stage,{manual:f[modeKey],assessed:x.H.preview(state(x),actor).advantage,tool:stage==="harvest"&&f.tool,bonus:stage==="assessment"?0:(num(f.bonus)||0)});}catch(_){p=null;}
 const ability=stage==="assessment"?"Интеллект":stage==="paper"?"Мудрость":"Ловкость",skill=stage==="paper"?"Религия":skillNames[x.H.typeSkills?.[cfg.type]]||"Навык по типу";
 const attr='data-stage="'+stage+'" data-actor="'+actor+'" '+aId(rowId||"");
 return '<div class="harvest-step" data-harvest-check="'+stage+'">'+(opts.title?'<h3>'+E(opts.title)+'</h3>':'')+'<p class="tiny muted">'+E(ability+" ("+skill+")")+(manual?' · итог напарника уже включает все его бонусы и состояния.':' · характеристики этого листа'+(p?' · базовый бонус '+E(x.M.signed(p.bonus)):'')+'.')+'</p>'+
 (!manual?'<div class="harvest-fieldset">'+select("Режим броска",modeKey,f[modeKey],modes)+btn("Бросить d20 и записать","roll",attr,"primary")+'</div>':'')+
 '<div class="harvest-fieldset">'+field(manual?"Итог напарника":"Или полный итог за столом","total:"+k,f.rollInputs[k]??"",whole+' min="-999" max="999"')+btn("Записать итог","manual",attr)+'</div></div>';
}
function tableInfo(m){return '<div class="harvest-checks">'+arr(m.rows).map(r=>'<details class="harvest-card"><summary><b>'+E(r.name)+'</b><small>СЛ '+E(r.dc??r.dcText??"задаёт мастер")+' · '+E(rowQty(r))+'</small></summary>'+metaRow(r)+(r.requiresSpiritPaper?'<p class="tiny">Отдельная проверка Мудрости (Религия).</p>':'')+'</details>').join("")+(m.trinkets?.length?'<p class="tiny muted">Безделушек в таблице: '+m.trinkets.length+'. Они доступны только по решению мастера.</p>':'')+'</div>';}
function manualPanel(x,d){const cfg=d.config,m=cfg.monster,f=x.f,pr=x.H.preview(state(x));
 const title='<div class="harvest-heading"><div><small class="harvest-kicker">'+E(source(m))+' · Особая разделка</small><h2>'+E(m.name)+'</h2></div>'+btn("Другая туша","new","","quiet")+'</div>'+(m.notes?'<p class="harvest-selected">'+E(m.notes)+'</p>':'');
 let html=title;
 if(d.stage==="harvest"){
  const steps=f.manualSteps??cfg.manualSteps??0,gear=f.manualGear??Object.fromEntries(cfg.gearIds.map(k=>[k,true]));
  html+='<div class="harvest-step" data-harvest-manual-work><h3>Подтверждённая работа</h3><p>Фиксируются только завершённые шестидневные этапы, подтверждённые мастером. За один этап можно получить одну строку таблицы. Время не отсчитывается автоматически. Сохраните отметки, если работы продолжаются; окончательное подтверждение закрывает попытку.</p>'+
   select("Сколько шестидневных этапов завершено","manualSteps",steps,Array.from({length:6},(_,i)=>[String(i),i===0?"0 · работа не завершена":i+" · "+6*i+" дней"]))+
   '<div class="harvest-checks">'+[...m.rows,...m.trinkets].map((r,i)=>'<div class="harvest-row"><b>'+E(r.name)+'</b><p class="tiny muted">По таблице: '+E(rowQty(r))+'</p>'+check("Мастер подтверждает извлечение этой части","manual-gear:"+i,!!gear[r.id])+'</div>').join("")+'</div>'+
   '<div class="harvest-actions">'+btn("Сохранить отметки","manual-save")+btn("Подтвердить работу мастеров","manual-extract","","primary")+'</div></div>';
 }
 if(d.stage==="selection"){
  const choices=pr.rows.map((r,i)=>{if(!r.eligible)return "";
   const checked=f.take[r.id]??true,max=r.quantity==null?9999:Math.min(9999,r.quantity);
   return '<div class="harvest-row" data-harvest-loot="'+E(r.id)+'"><b>'+E(r.name)+'</b><p class="tiny muted">По таблице: '+E(rowQty(r))+'</p>'+
    check("Взять подтверждённый мастером трофей","take:"+i,checked)+
    (checked?field("Количество ("+(r.unit||"шт.")+")","qty:"+i,f.quantities[r.id]??"",whole+' min="1" max="'+E(max)+'" placeholder="Укажите количество"'):'')+
    '<details><summary>Свойства</summary>'+metaRow(r)+'</details></div>';
  }).join("");
  html+='<div class="harvest-step" data-harvest-selection><h3>Подтвердить трофеи</h3><p>Мастер подтвердил этапов: '+E(cfg.manualSteps)+'. Укажите вручную фактически полученное количество каждой выбранной части. После подтверждения добыча записывается один раз.</p>'+
   (choices||'<p class="muted">Нет подтверждённых трофеев.</p>')+
   btn("Подтвердить добычу","confirm","","primary")+'</div>';
 }
 if(d.stage==="done")html+='<div class="harvest-selected" data-harvest-done><b>Разделка завершена</b><p>Результат зафиксирован. Повторно получить добычу с этой туши нельзя.</p></div>';
 return '<section class="panel harvest-panel" data-harvest-current>'+html+'</section>';
}
function activePanel(x){const s=state(x),d=s.draft;if(d.config.monster.manualHarvest===true)return manualPanel(x,d);const cfg=d.config,m=cfg.monster,f=x.f,harvester=cfg.harvester||"self",pr=x.H.preview(s,harvester),assessments=arr(d.assessments),assessmentOpen=["assessment","harvest"].includes(d.stage)&&d.harvestTotal==null&&!Object.keys(d.paperTotals||{}).length;
 const top='<div class="harvest-heading"><div><small class="harvest-kicker">'+E(source(m))+'</small><h2>'+E(m.name)+'</h2><p class="tiny muted">'+E(readableType(cfg.type))+' · ПО '+E(cfg.cr)+' · '+E(sizes[cfg.size]||cfg.size)+'</p></div>'+btn("Другая туша","new","","quiet")+'</div>'+(m.notes?'<p class="harvest-selected">'+E(m.notes)+'</p>':'');
 const dc=pr.assessmentDc??assessmentDc(cfg);let html=top;
 const assessmentsHtml=assessments.map(a=>'<li>'+E(a.actor==="partner"?"Напарник":"Этот персонаж")+': <b>'+E(scoreText(a))+'</b> / '+dc+((!a.fail&&Number(a.total)>=dc)?' · успех'+(a.actor===harvester?' · разделывает сам':a.helps?' · помогает при разделке':' · не помогает'):' · неудача')+'</li>').join("");
 if(assessmentsHtml)html+='<ul data-harvest-assessments>'+assessmentsHtml+'</ul><p class="tiny muted">Проведено оценок: '+E(assessments.length)+', по 1 минуте на участника.</p>';
 const skill=skillNames[x.H.typeSkills?.[cfg.type]]||"по типу существа";
 if(d.stage==="assessment"||f.second&&assessmentOpen){
  const remaining=actorOpts.filter(([v])=>!rollUsed(d,"assessment",v));
  if(remaining.length){const actor=remaining.some(([v])=>v===f.assessor)?f.assessor:remaining[0][0];f.assessor=actor;
  html+='<div class="harvest-step"><small class="harvest-kicker">2 · НЕОБЯЗАТЕЛЬНО</small><h3>Оценить тушу · СЛ '+dc+'</h3><p>1 минута. Успех открывает сведения о трофеях и их условиях; два броска разных игроков не складываются.</p>'+select("Оценщик","assessor",actor,remaining)+check("Если разделывает другой, оценщик остаётся ему помогать","helpsNow",f.helpsNow!==false)+rollBox(x,"assessment","",actor)+btn(d.stage==="assessment"?"Пропустить оценку":"Вернуться к разделке","skip-assessment","","quiet")+'</div>';}
 }
 if(d.stage!=="assessment"){
  const canSecond=assessmentOpen&&assessments.length<2&&!f.second;
  if(canSecond)html+=btn(assessments.length?"Оценить другим участником":"Всё-таки оценить тушу","second","","quiet");
  if(d.stage==="harvest"&&assessmentOpen){
   if(f.prep)html+='<div class="harvest-step" data-harvest-adjust><h3>Подготовка до броска</h3><p class="tiny muted">Проведённые оценки сохранятся. После первого броска разделки условия зафиксируются.</p>'+setupOptions({f:f.prep},true)+'<div class="harvest-actions">'+btn("Сохранить условия","apply-conditions","","primary")+btn("Отмена","cancel-conditions")+'</div></div>';
   else html+=btn("Уточнить условия добычи","edit-conditions","","quiet");
  }
  if(assessments.some(a=>!a.fail&&a.total>=dc))html+='<details class="harvest-card"><summary><b>Результат оценки: части, СЛ и требования</b></summary>'+tableInfo(m)+'</details>';
 }
 if(d.stage==="harvest"&&!f.second&&!f.prep){
  html+='<div class="harvest-step"><small class="harvest-kicker">3 · ОДНА ПОПЫТКА</small><h3>Разделка</h3><p>'+(pr.advantage?'Успешная оценка даёт преимущество при разделке.':'Без преимущества от оценки.')+' Каждая доступная строка проверяется по своему порогу.</p>';
  const normal=arr(m.rows).some(r=>!r.requiresSpiritPaper);
  const papers=arr(m.rows).filter(r=>r.requiresSpiritPaper);
  if(normal||papers.length)html+='<p class="tiny muted">Разделывает: <b>'+(harvester==="self"?"этот персонаж":"напарник (введите его готовый итог)")+'</b>.</p>';
  if((normal||papers.length)&&harvester==="self")html+='<details class="harvest-card"><summary>Поправки к броску</summary>'+check("Мастер разрешил заменить владение навыком на владение подходящим инструментом","tool",f.tool)+field("Дополнительная поправка мастера","bonus",f.bonus,whole+' min="-99" max="99"')+'</details>';
  if(normal)html+=rollUsed(d,"harvest")?'<p data-harvest-total>Общий итог разделки: <b>'+E(scoreText({total:d.harvestTotal,fail:d.harvestFail}))+'</b> (зафиксирован).</p>':rollBox(x,"harvest","",harvester,{title:"Ловкость ("+skill+")"});
  if(papers.length&&!pr.assessSucceeded)html+='<details class="harvest-card"><summary>По указанию мастера: особое извлечение</summary>';
  for(const r of papers){const row=pr.rows.find(v=>v.id===r.id),recorded=rollUsed(d,"paper",r.id);
   if(recorded)html+='<p>'+E(r.name)+': <b>'+E(scoreText({total:d.paperTotals[r.id],fail:d.paperFails?.[r.id]}))+'</b> (зафиксировано).'+(r.repeatDcStep?' Успешных извлечений: '+E(row?.repeatCount||0)+'.':'')+'</p>';
   if(!recorded||row?.canRepeat){
    const why=row?.reason||"";
    if(!recorded&&!row?.paperAvailable)html+='<p class="tiny muted">'+E(r.name)+': '+E(why)+'</p>';
    else html+=rollBox(x,"paper",r.id,harvester,{title:r.name+" · духовная бумага"+(row?.canRepeat&&recorded?" · ещё одна попытка, СЛ "+row.nextThreshold:"")});
   }
  }
  if(papers.length&&!pr.assessSucceeded)html+="</details>";
  if(!normal&&!papers.length)html+='<p>В таблице нет частей для общей проверки. Безделушки выбирает мастер.</p>';
  html+=btn("Перейти к трофеям","extract","","primary")+'</div>';
 }
 if(d.stage==="selection")html+=chooseLoot(x,pr,m);
 if(d.stage==="done")html+='<div class="harvest-selected" data-harvest-done><b>Разделка завершена</b><p>Результат зафиксирован. Повторно получить добычу с этой туши нельзя.</p></div>';
 return '<section class="panel harvest-panel" data-harvest-current>'+html+'</section>';
}
function chooseLoot(x,pr,m){const f=x.f,rows=arr(pr.rows),eligible=rows.filter(r=>r.eligible),selected=eligible.filter(r=>f.take[r.id]??(r.kind!=="trinket"&&num(r.quantity)>0));
 const opt=(r,i)=>{
  const checked=f.take[r.id]??(r.eligible&&r.kind!=="trinket"&&num(r.quantity)>0);
  return '<div data-harvest-loot="'+E(r.id)+'" class="harvest-row"><div class="harvest-heading"><b>'+E(r.name)+'</b><small>'+E(r.kind==="trinket"?"Безделушка: решает мастер":r.threshold!=null?"СЛ "+r.threshold:r.dcText||"СЛ определяет мастер")+'</small></div>'+
  (r.eligible?check(r.kind==="trinket"?"Мастер разрешил взять безделушку":"Взять в сумку","take:"+i,checked):'<p class="muted">'+E(r.reason||"Недоступно")+'</p>')+
  (r.eligible&&checked?'<div class="harvest-fieldset">'+field("Количество ("+(r.unit||"шт.")+")","qty:"+i,f.quantities[r.id]??r.quantity??"",numQty)+'</div>':'')+
  (r.risk?'<p class="warning">Опасный материал: мастер решает, есть ли последствия. Хиты не меняются.</p>':'')+
  '<details><summary>Свойства и время</summary><p>Количество по таблице: '+E(rowQty(r))+(r.minutes!=null?' · время '+E(money(r.minutes))+' мин':'')+'</p>'+metaRow(r)+'</details></div>';
 };
 const known=pr.assessSucceeded,visible=rows.map((r,i)=>known||r.eligible?opt(r,i):"").join(""),hidden=known?"":rows.map((r,i)=>!r.eligible?opt(r,i):"").join("");
 const opts=(visible||'<p class="muted">Доступной добычи нет.</p>')+(hidden?'<details class="harvest-card"><summary>Мастеру: почему остальные строки недоступны</summary>'+hidden+'</details>':"");
 return '<div class="harvest-step" data-harvest-selection><small class="harvest-kicker">4 · ДОБЫЧА</small><h3>Что положить в сумку?</h3>'+
 '<p>Общий бросок: <b>'+E(scoreText({total:state(x).draft.harvestTotal,fail:state(x).draft.harvestFail}))+'</b>. За пределами своего порога часть не добывается. Изменяйте табличное количество только с разрешения мастера.</p>'+
 arr(pr.decayNotes).map(s=>'<p class="tiny warning">'+E(s)+'</p>').join("")+opts+'<div class="harvest-actions">'+btn(selected.length?"Подтвердить добычу":"Завершить без добычи","confirm","","primary")+'</div></div>';
}
function inventory(x){const s=state(x),rows=arr(s.inventory);
 return '<section class="panel harvest-panel" data-harvest-bag><div class="harvest-heading"><h2>Сумка трофеев</h2><span>'+rows.length+' видов</span></div>'+(rows.length?rows.map((item,i)=>{const r=item.row;return '<details class="harvest-card" data-harvest-stack="'+E(item.key)+'"><summary><b>'+E(r.name)+'</b><small>'+E(item.monsterName)+' · '+E(item.quantity)+' '+E(r.unit||"шт.")+'</small></summary><p class="tiny muted">'+E(source(item))+(r.page&&r.page!==item.page?' · строка, с. '+E(r.page):'')+'</p>'+metaRow(r)+'<div class="harvest-actions">'+field("Количество","bag:"+i,item.quantity,numQty)+btn("Сохранить количество","bag-set",'data-index="'+i+'"')+btn("Убрать из сумки","bag-remove",'data-index="'+i+'"',"danger")+'</div></details>';}).join(""):'<p class="muted">Здесь появятся выбранные части после подтверждения разделки. Золото, хиты и сумка трав не меняются.</p>')+'</section>';
}
function draw(x){if(!live(x))return;
 const opened=[...x.host.querySelectorAll("details[open]")].map(d=>d.dataset.harvestStack||d.firstElementChild?.textContent);
 const s=state(x);
 x.host.innerHTML='<div class="harvest-view"><section class="panel harvest-panel"><div class="harvest-heading"><div><small class="harvest-kicker">ПОЛЕВОЙ СПРАВОЧНИК</small><h2>Разделка чудовищ</h2></div><div class="harvest-actions">'+btn("К сумке трофеев","jump-bag")+'</div></div><p>Выберите чудовище, оцените его при желании и проведите одну разделку. Добыча хранится только у этого персонажа.</p></section><p role="status" aria-live="polite" class="harvest-status" data-harvest-notice>'+E(x.notice)+'</p>'+
 ((!s.draft||x.f.replacing)?setup(x):activePanel(x))+inventory(x)+rulesPanel()+'</div>';
 for(const d of x.host.querySelectorAll("details"))if(opened.includes(d.dataset.harvestStack||d.firstElementChild?.textContent))d.open=true;
}
function selectedSpec(x){const f=x.f,s=state(x),manual=s.draft.config.monster.manualHarvest===true;return x.H.preview(s).rows.filter(r=>r.eligible&&(f.take[r.id]??(manual||r.kind!=="trinket"&&num(r.quantity)>0))).map(r=>({id:r.id,quantity:num(manual?f.quantities[r.id]:f.quantities[r.id]??r.quantity)}));}
function configure(x){const f=x.f,m=f.monster;if(!m?.name?.trim())throw Error("Укажите название чудовища.");if(m.unharvestable===true)throw Error("Разделка этого чудовища невозможна.");if(m.manualHarvest===true)return {monster:m,manualSteps:0,gearIds:[]};
 return {monster:m,type:f.type,size:f.size,cr:f.cr,condition:num(f.condition),ageMinutes:num(f.age),harvester:f.harvester,decay:f.decay,danger:f.danger,helper:f.helper,book:f.book,spoiledIds:Object.keys(f.spoiled).filter(k=>f.spoiled[k]),excludedIds:[],gearIds:Object.keys(f.gear).filter(k=>f.gear[k]),dcOverrides:Object.fromEntries(Object.entries(f.overrides).filter(([,v])=>num(v)!=null).map(([k,v])=>[k,num(v)]))};
}
function load(x){if(x.loading)return;
 if(!x.url){x.error=true;draw(x);return;}
 x.loading=true;let p=catalogues.get(x.url);
 if(!p){p=fetch(x.url,{credentials:"same-origin"}).then(r=>{if(!r.ok)throw Error("HTTP "+r.status);return r.json();}).then(data=>{
 if(data?.schema!==1||!Array.isArray(data.monsters)||!data.monsters.length||!data.monsters.every(m=>m&&typeof m.id==="string"&&typeof m.name==="string"&&Array.isArray(m.rows)&&Array.isArray(m.trinkets)))throw Error("Некорректный справочник.");return data;});catalogues.set(x.url,p);}
 p.then(data=>{x.catalog=data;x.error=false;}).catch(()=>{catalogues.delete(x.url);x.error=true;}).finally(()=>{x.loading=false;if(live(x)){const box=x.host.querySelector("[data-harvest-results]");if(box)box.innerHTML=resultList(x);}});
}
function switchMonster(x,m,custom=false){const f=x.f;
 if(f.custom&&f.monster&&f.monster!==m&&(f.monster.name||f.monster.rows.some(r=>r.name))&&!x.win.confirm("Заменить введённую таблицу мастера?"))return false;
 f.monster=m;f.custom=custom;f.type=m.type&&own(types,m.type)?m.type:"";f.size=m.size&&own(sizes,m.size)?m.size:"";f.cr=m.cr??"";f.gear={};f.spoiled={};f.overrides={};f.age="";f.condition="0";resetEntry(x);draw(x);return true;}
function validatePaper(x,stage,rowId){
 if(stage!=="paper")return;const r=x.H.preview(state(x)).rows.find(i=>i.id===rowId&&i.requiresSpiritPaper);
 if(!r?.paperAvailable)throw Error(r?.reason||"Эта часть недоступна.");
}
function click(x,e){const b=e.target.closest?.("[data-harvest-action]");if(!b||!x.host.contains(b)||!live(x))return;
 const a=b.dataset.harvestAction,id=b.dataset.id,f=x.f,s=state(x),d=s.draft,idx=Number(b.dataset.index);x.notice="";
 try{
 if(a==="jump-bag"){x.host.querySelector("[data-harvest-bag]")?.scrollIntoView({block:"start"});return;}
 if(a==="retry"){x.error=false;draw(x);load(x);return;}
 if(a==="more"){const prior=f.limit;f.limit+=24;const box=x.host.querySelector("[data-harvest-results]");box.innerHTML=resultList(x);box.querySelectorAll('[data-harvest-action="pick"]')[prior]?.focus();return;}
 if(a==="new"){const held=s.draft;Object.assign(f,fresh());f.replacing=!!held;draw(x);x.host.querySelector('[data-harvest-field="query"]')?.focus();return;}
 if(a==="back"){f.replacing=false;draw(x);return;}
 if(a==="pick"){const m=x.catalog?.monsters.find(v=>v.id===id);if(!m)throw Error("Чудовище не найдено.");switchMonster(x,m);return;}
 if(a==="clear-choice"){Object.assign(f,{monster:null,custom:false,query:"",limit:12,type:"",cr:"",size:"",gear:{},spoiled:{},overrides:{},age:"",condition:"0"});resetEntry(x);draw(x);x.host.querySelector('[data-harvest-field="query"]')?.focus();return;}
 if(a==="custom"){switchMonster(x,{id:"gm-"+x.M.id(),name:"",volume:null,page:null,rows:[emptyRow(1)],trinkets:[]},true);return;}
 if(a==="drop-part"&&f.custom){f.monster.rows.splice(idx,1);draw(x);return;}
 if(a==="add-part"&&f.custom){if(f.monster.rows.length>=100)throw Error("Не больше 100 строк в таблице мастера.");let n=f.monster.rows.length+1;while(f.monster.rows.some(r=>r.id==="gm-part-"+n))n++;f.monster.rows.push(emptyRow(n));draw(x);return;}
 if(a==="add-preset"&&f.custom){if(!own(sizes,f.size))throw Error("Сначала укажите размер, чтобы рассчитать количество.");const part=x.host.querySelector('[data-harvest-preset]')?.value;if(!part)throw Error("Выберите вид трофея.");const r=x.H.genericRow(part,f.size);if(f.monster.rows.some(v=>v.id===r.id))throw Error("Такой трофей уже в таблице.");if(f.monster.rows.length>=100)throw Error("Не больше 100 строк.");f.monster.rows=f.monster.rows.filter(v=>v.name||v.dc!=null);f.monster.rows.push(r);draw(x);return;}
 if(a==="start"){const cfg=configure(x),next=x.H.start(s,cfg,!!d);
 if(d&&d.stage!=="done"&&!x.win.confirm("Заменить незавершённую тушу? Её попытка будет закрыта без новой добычи."))return;
 f.replacing=false;f.helpsNow=cfg.helper;resetEntry(x);store(x,next);draw(x);return;}
 if(a==="manual-extract"||a==="manual-save"){
  if(d?.config.monster.manualHarvest!==true||d.stage!=="harvest")return;
  const manualSteps=Number(f.manualSteps??d.config.manualSteps??0),gear=f.manualGear??Object.fromEntries(d.config.gearIds.map(k=>[k,true])),gearIds=Object.keys(gear).filter(k=>gear[k]);
  if(gearIds.length>manualSteps)throw Error("Подтверждённых частей не может быть больше, чем завершённых шестидневных этапов.");
  const prepared=x.H.prepare(s,{manualSteps,gearIds});
  if(a==="manual-save"){store(x,prepared);x.notice="Отметки сохранены. Разделка ещё не завершена.";draw(x);return;}
  if(!x.win.confirm("Зафиксировать число выполненных этапов и список подтверждённых мастером частей?"))return;
  store(x,x.H.extract(prepared));f.take={};f.quantities={};draw(x);return;}
 if(a==="edit-conditions"&&d.stage==="harvest"){
  const cfg=d.config;f.prep={...fresh(),monster:cfg.monster,type:cfg.type,cr:cfg.cr,size:cfg.size,harvester:cfg.harvester,age:cfg.ageMinutes??"",condition:String(cfg.condition),decay:cfg.decay,danger:cfg.danger,spoiled:Object.fromEntries(cfg.spoiledIds.map(k=>[k,true])),gear:Object.fromEntries(cfg.gearIds.map(k=>[k,true])),overrides:{...cfg.dcOverrides}};
  draw(x);return;}
 if(a==="cancel-conditions"){f.prep=null;draw(x);return;}
 if(a==="apply-conditions"&&f.prep){
  const cfg=configure({f:f.prep}),patch={};for(const k of ["ageMinutes","gearIds","spoiledIds","dcOverrides","condition","decay","danger"])patch[k]=cfg[k];
  store(x,x.H.prepare(s,patch));f.prep=null;x.notice="Условия сохранены; оценки не изменены.";draw(x);return;}
 if(a==="second"){f.second=true;const actor=actorOpts.find(([v])=>!rollUsed(d,"assessment",v));if(actor)f.assessor=actor[0];draw(x);return;}
 if(a==="skip-assessment"){if(d.stage==="assessment")store(x,x.H.assess(s,null));f.second=false;draw(x);return;}
 if(a==="roll"||a==="manual"){const stage=b.dataset.stage,actor=b.dataset.actor,k=stage+(id||"")+actor;
 if(!d||d.config.monster.manualHarvest===true||(["assessment","harvest"].includes(d.stage)===false)||(rollUsed(d,stage,stage==="assessment"?actor:id)&&!(stage==="paper"&&x.H.preview(s).rows.some(row=>row.id===id&&row.canRepeat))))throw Error("Эта проверка уже записана.");
 validatePaper(x,stage,id);let r;
 if(a==="roll"){if(actor!=="self")throw Error("Введите полный итог проверки напарника.");
 const mode=stage==="assessment"?f.assessMode:stage==="paper"?f.paperMode:f.harvestMode;
 const plan=x.H.rollPlan(x.M,x.c,d.config,stage,{manual:mode,assessed:x.H.preview(s,actor).advantage,tool:stage==="harvest"&&f.tool,bonus:stage==="assessment"?0:(num(f.bonus)||0)});
 r=x.roll(plan);if(!r||r.blocked)throw Error(r?.detail||"Проверка недоступна.");
 }else{r=num(f.rollInputs[k]);if(!Number.isInteger(r)||r< -999||r>999)throw Error("Введите целый итог, уже включающий все бонусы.");}
 store(x,stage==="assessment"?x.H.assess(s,r,actor,f.helpsNow!==false):x.H.recordRoll(s,stage,r,id));
 delete f.rollInputs[k];f.second=false;draw(x);return;}
 if(a==="extract"){if(!d||d.stage!=="harvest"||d.config.monster.manualHarvest===true)return;
 const skip=d.config.monster.rows.some(r=>r.requiresSpiritPaper?!own(d.paperTotals,r.id):d.harvestTotal==null);
 if(skip&&!x.win.confirm("Не все проверки записаны. Перейти к результату без пропущенных проверок? Повторить их на этой туше нельзя."))return;
 store(x,x.H.extract(s));f.take={};f.quantities={};draw(x);return;}
 if(a==="confirm"){const selection=selectedSpec(x),next=x.H.confirm(s,selection);
 if(!x.win.confirm(selection.length?"Завершить разделку и положить выбранные трофеи в сумку?":"Завершить разделку без добычи?"))return;
 store(x,next);draw(x);return;}
 if(a==="bag-set"||a==="bag-remove"){const item=s.inventory[idx];if(!item)return;
 let n=0;if(a==="bag-set"){n=num(x.host.querySelector('[data-harvest-field="bag:'+idx+'"]')?.value);if(!Number.isInteger(n)||n<1||n>9999)throw Error("Укажите целое количество 1–9999.");}
 else if(!x.win.confirm("Убрать всю стопку «"+item.row.name+"» из сумки этого персонажа?"))return;
 store(x,x.H.setQuantity(s,item.key,n));x.notice=n?"Количество изменено.":"Стопка убрана.";draw(x);return;}
 }catch(err){notice(x,err.message||err);}
}
function fieldEvent(x,e){if(!live(x))return;const target=e.target,key=target.dataset?.harvestField;if(!key)return;
 const choice=target.tagName==="SELECT"||target.type==="checkbox";if(choice&&e.type!=="change")return;
 const v=target.type==="checkbox"?target.checked:target.value,f=target.closest("[data-harvest-adjust]")&&x.f.prep?x.f.prep:x.f;const parts=key.split(":"),i=Number(parts[1]);
 if(key==="query"||key==="volume"){if(f[key]===v)return;f[key]=v;f.limit=12;const box=x.host.querySelector("[data-harvest-results]");if(box)box.innerHTML=resultList(x);return;}
 if(key==="monsterName"&&f.custom){f.monster.name=v;return;}
 if(parts[0]==="r"&&f.custom){const r=f.monster.rows[i],prop=parts[2];if(r&&["name","dc","quantity","unit","priceGp","weightLb","effect","craft"].includes(prop))r[prop]=["dc","quantity","priceGp","weightLb"].includes(prop)?num(v):v;return;}
 if(["gear","spoiled","override"].includes(parts[0])){const r=[...(f.monster?.rows||[]),...(f.monster?.trinkets||[])][i];if(r)f[parts[0]==="override"?"overrides":parts[0]][r.id]=v;return;}
 if(key==="manualSteps"){f.manualSteps=v;return;}
 if(parts[0]==="manual-gear"){
  const d=state(x).draft,cfg=d.config,r=[...cfg.monster.rows,...cfg.monster.trinkets][i];
  if(cfg.monster.manualHarvest===true&&d.stage==="harvest"&&r){f.manualGear??=Object.fromEntries(cfg.gearIds.map(k=>[k,true]));f.manualGear[r.id]=v;}return;}
 if(parts[0]==="total"){f.rollInputs[key.slice(6)]=v;return;}
 if(parts[0]==="take"||parts[0]==="qty"){const r=x.H.preview(state(x)).rows[i];if(!r)return;
 if(parts[0]==="take"){f.take[r.id]=v;draw(x);x.host.querySelector('[data-harvest-field="take:'+i+'"]')?.focus();}else f.quantities[r.id]=v;return;}
 if(["type","size","cr","age","condition","helper","book","decay","danger","assessor","harvester","assessMode","harvestMode","paperMode","helpsNow","tool","bonus"].includes(key)){f[key]=v;
 if(["assessor","harvester","tool"].includes(key)){draw(x);x.host.querySelector('[data-harvest-field="'+key+'"]')?.focus();}return;}
}
function mount({root,character:c,view,save,M,roll,url,H=root?.ownerDocument?.defaultView?.AlloriaHarvest}={}){
 if(!root)return;if(view!=="harvest"){views.delete(root);return;}
 const host=root.querySelector("[data-harvest-view]");if(!host)return;
 if(!H||!M){host.textContent="Не удалось загрузить механику разделки. Обновите страницу. Сохранённые данные не изменены.";return;}
 const x={root,host,c,H,M,roll,save,url,win:root.ownerDocument.defaultView,f:uiState(c),notice:"",catalog:null,loading:false,error:false};views.set(root,x);
 host.addEventListener("click",e=>click(x,e));host.addEventListener("input",e=>fieldEvent(x,e));host.addEventListener("change",e=>fieldEvent(x,e));draw(x);load(x);
}
return {mount};
});
