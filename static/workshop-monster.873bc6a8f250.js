/* Workshop-specific fields and view. All dice execution belongs to monster-rolls.js. */
(function(root){
'use strict';
const W=root.AlloriaWorkshop;if(!W)return;
const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const B=(text,click)=>{const b=E('button',text);b.type='button';b.addEventListener('click',click);return b;};
function control(parent,label,value,options,update,opts={}){
 const wrap=E('label',null,'ws-monster-control'),title=E('span',label);
 const input=E(options?'select':'input');if(options){for(const [v,t] of options){const o=E('option',t);o.value=v;input.append(o);}}
 else{input.type='text';if(opts.numeric)input.inputMode='text';if(opts.placeholder)input.placeholder=opts.placeholder;}
 input.value=value;input.dataset.rowField=opts.key||'';input.addEventListener(options?'change':'input',()=>update(input.value));
 wrap.append(title,input);parent.append(wrap);return input;
}
const entries=a=>a.map(x=>[x,x]);
const abilityOpts=[['','Не выбрана'],...W.abilities.map((n,i)=>[String(i),n])];
// Hints are derived views, never saved fields. Repaint descriptions, not focused inputs.
function hintView(box,input,id,apply){
 const wrap=E('div',null,'ws-field-hint'),msg=E('span'),action=apply?B('Применить',()=>apply(current)):null;
 let current=null;msg.id=id;input.setAttribute('aria-describedby',id);wrap.append(msg);
 if(action){action.setAttribute('aria-label',apply.label);wrap.append(action);}
 wrap.hidden=true;box.append(wrap);
 return (text='',warn=false,suggestion=null)=>{
  msg.setAttribute('aria-live',document.activeElement===input?'polite':'off');
  if(msg.textContent!==text)msg.textContent=text;
  wrap.hidden=!text;wrap.dataset.warning=warn?'true':'false';current=suggestion;
  if(action)action.hidden=suggestion===null;
 };
}
function bonusHint(d,r,attack){
 const key=attack?'hit':'total',manual=r[key].trim(),calc=attack?W.attackTotal(d,{...r,hit:''}):W.profTotal(d,{...r,total:''});
 if(manual){
  const n=attack?W.attackTotal(d,r):W.profTotal(d,r);
  if(n===null)return ['Ручной бонус не распознан. Запись останется текстом; автозамены нет.',true];
  return ['Вручную '+W.signed(n)+(calc===null?'':'; вместо расчёта '+W.signed(calc))+'.'];
 }
 if(calc!==null){
  const rank=Number(r.rank),pb=W.effectivePB(d),mod=W.mod(d.data['ability'+r.ability]);
  return ['Итого '+W.signed(calc)+' = мод. '+W.signed(mod)+(rank?' + '+(rank===2?'2 × ':'')+'БМ '+pb:'')+'.'];
 }
 if(r.ability!==''){
  const missing=[];
  if(W.statInt(d.data['ability'+r.ability],1,30)===null)missing.push('значение характеристики');
  if(W.statInt(r.rank,0,r.kind==='skill'?2:1)===null)missing.push('владение');
  if(r.rank!=='0'&&W.effectivePB(d)===null)missing.push('БМ или ПО');
  return ['Для расчёта укажите '+(missing.join(' и ')||'характеристику и владение')+'.'];
 }
 return [];
}
function damageHint(value){
 const raw=value.trim(),rolls=root.AlloriaMonsterRolls;
 if(!raw||!rolls?.tokens)return [];
 // Avoid parsing unbounded imported prose on every edit. Keep the text untouched.
 if(raw.length>1000)return ['Длинная запись: проверьте броски в предпросмотре.'];
 const found=rolls.tokens(raw).filter(t=>t.l==='Бросок костей');let rest='',end=0;
 for(const t of found){rest+=raw.slice(end,t.i)+' ';end=t.i+t.v.length;}rest+=raw.slice(end);
 const looksLikeDice=/(?:\d+\s*[кdkд](?!\p{L})|(?:^|[^\p{L}\p{N}])[кdkд]\s*\d|^[кdkд]$)/iu;
 if(looksLikeDice.test(rest)||/[+−–*/×÷^-]\s*$/u.test(rest))return ['Формула неполная или не поддерживается. Проверьте запись: например, 2к6 + 5.',true];
 if(!found.length)return ['Без броска: фиксированный урон или свободный текст.'];
 return [];
}
function createHints(d,change){
 const observers=new Map();
 function watch(key,update){observers.set(key,update);update();}
 function scalar(box,x,input){
  if(x.key!=='proficiency'&&x.key!=='hit_dice')return;
  const target=x.key==='hit_dice'?'hp':'proficiency';
  const apply=value=>{if(value===null)return;const field=document.getElementById('ws-'+target);if(field)field.value=value;change(target,value);field?.focus();};
  apply.label=target==='hp'?'Применить средние хиты':'Записать бонус мастерства вручную';
  const paint=hintView(box,input,'ws-'+x.key+'-hint',apply);
  watch(x.key,changed=>{
   if(changed&&!['hp','hit_dice','challenge_rating','proficiency'].includes(changed))return;
   const candidate=W.creatureHints(d).find(h=>h.key===target),raw=d.data[x.key].trim();
   if(target==='proficiency'){
    const pb=W.effectivePB(d);
    if(raw&&pb===null)return paint('БМ не распознан. Введите целое число от 0 до 99 для автобросков.',true);
    if(raw)return paint('Вручную '+W.signed(pb)+(candidate?' · по ПО '+candidate.value:'')+'.',false,candidate&&candidate.value!==raw?candidate.value:null);
    return candidate?paint('Авто по ПО: '+candidate.value+'.',false,candidate.value):paint();
   }
   if(!raw)return paint();
   const terms=root.AlloriaMonsterRolls?.parse?.(raw);
   let mean=candidate?Number(candidate.value):null;
   if(mean===null&&terms){mean=Math.floor(terms.reduce((s,t)=>s+t.sign*(t.sides?t.n*(t.sides+1)/2:t.fixed),0));}
   if(mean===null||mean<1||mean>999999)return paint('Среднее не рассчитано. Проверьте формулу (например, 2к8 + 3) или задайте хиты вручную.',true);
   const rollUnavailable=!!root.AlloriaMonsterRolls?.parse&&!terms;
   paint('Средние хиты: '+mean+'.'+(rollUnavailable?' Бросок по этой записи не поддерживается.':''),rollUnavailable,String(mean)!==d.data.hp?String(mean):null);
  });
 }
 return {scalar,watch,refresh:key=>{for(const update of observers.values())update(key);}};
}
function editRows(container,x,d,change,status,hints){
 if(x.key!=='movement')container.append(E('small',x.key==='roll_profs'?'Авто: модификатор характеристики и выбранное владение. Бонус мастерства берётся из поля БМ или по ПО. Итог вручную заменяет весь расчёт.':'Укажите готовый бонус попадания или выберите характеристику и владение. Урон бросается ровно как записан.', 'workshop-muted'));
 const list=E('div',null,'ws-monster-rows');let paints=[];const render=()=>{list.replaceChildren();paints=[];
 d.data[x.key].forEach((r,idx)=>{
 const row=E('fieldset',null,'ws-monster-row'),legend=E('legend',(x.key==='movement'?'Перемещение':x.key==='attack_rows'?'Атака':r.kind==='save'?'Спасбросок':'Навык')+' '+(idx+1));
 row.append(legend);const controls=E('div',null,'ws-monster-fields');row.append(controls);list.append(row);
 const field=(k,title,choices,opts={})=>control(controls,title,r[k]||'',choices,v=>{r[k]=v;change(x.key,d.data[x.key]);},{...opts,key:k});
 const show=(input,compute)=>{
  const id='ws-'+x.key+'-'+idx+'-'+input.dataset.rowField,title=input.parentElement.firstElementChild;
  title.id=id+'-label';input.setAttribute('aria-labelledby',title.id);
  const paint=hintView(input.parentElement,input,id+'-hint');const update=()=>paint(...compute());paints.push(update);update();
 };
 if(x.key==='movement'){
  const k=field('kind','Способ',entries(W.speedKinds)), n=field('name','Свой способ',null,{placeholder:'Например, скольжение'});const toggle=()=>{n.parentElement.hidden=k.value!=='Другое';};k.addEventListener('change',toggle);toggle();
  field('feet','Дальность (футы)',null,{placeholder:'30'});field('note','Условие',null,{placeholder:'Например, парение'});
 }else if(x.key==='roll_profs'){
  if(r.kind==='skill'){
   const v=field('name','Навык',null,{placeholder:'Название или свой навык'});
   const id='ws-monster-skills-'+idx,dl=E('datalist');dl.id=id;for(const [name] of W.skillList){const o=E('option');o.value=name;dl.append(o);}controls.append(dl);v.setAttribute('list',id);
   v.addEventListener('change',()=>{const found=W.skillList.find(([name])=>name===r.name.trim());if(found&&r.ability===''){r.ability=String(found[1]);controls.querySelector('[data-row-field="ability"]').value=r.ability;change(x.key,d.data[x.key]);}});
  }
  field('ability','Характеристика',abilityOpts);
  field('rank','Владение',[['0','Без владения'],['1','Владение'],...(r.kind==='skill'?[['2','Компетентность']]:[])]);
  show(field('total','Итог вручную',null,{placeholder:'Например, +7 (вместо расчёта)'}),()=>bonusHint(d,r,false));
 }else{
  field('name','Название атаки',null,{placeholder:'Щупальце'});
  show(field('hit','Попадание · итог вручную',null,{placeholder:'+9'}),()=>bonusHint(d,r,true));
  field('ability','Или рассчитать по характеристике',abilityOpts);field('rank','Владение атакой',[['0','Без владения'],['1','Владение']]);
  let checkedDamage,damageResult=[];
  show(field('damage','Урон · полная формула',null,{placeholder:'2к6 + 5 дробящего'}),()=>{if(checkedDamage!==r.damage){checkedDamage=r.damage;damageResult=damageHint(r.damage);}return damageResult;});
  field('note','Условия и эффекты',null,{placeholder:'Дистанция, цель, дополнительные эффекты'});
 }
 row.append(B('Убрать строку',()=>{if(!confirm('Убрать эту строку из статблока?'))return;d.data[x.key].splice(idx,1);change(x.key,d.data[x.key]);render();}));
 });};
 render();container.append(list);
 if(x.key!=='movement')hints.watch(x.key,key=>{if(key&&(key===x.key||key==='proficiency'||key==='challenge_rating'||/^ability[0-5]$/.test(key)))for(const update of paints)update();});
 const actions=E('div',null,'workshop-actions');container.append(actions);
 const add=(label,seed)=>actions.append(B(label,()=>{if(d.data[x.key].length>=100){status('Максимум 100 строк в группе.',true);return;}const r=Object.fromEntries(W.monsterKeys[x.key].map(k=>[k,'']));Object.assign(r,seed);d.data[x.key].push(r);change(x.key,d.data[x.key]);render();list.lastElementChild?.querySelector('input,select')?.focus();}));
 if(x.key==='movement')add('+ Скорость',{kind:'Ходьба'});else if(x.key==='attack_rows')add('+ Атака',{rank:'1'});else{add('+ Спасбросок',{kind:'save',rank:'1'});add('+ Навык',{kind:'skill',rank:'1'});}
}
const signed=W.signed;
function token(text,formula,label){
 const el=E('button',text,'ws-monster-roll');el.type='button';el.dataset.monsterRoll=formula;el.dataset.monsterRollLabel=label;el.setAttribute('aria-label','Бросить: '+label+' ('+formula+')');return el;
}
function legacy(parent,text,label){
 for(const seg of text.split(/([;,\n])/u)){
 const m=seg.match(/^(\s*)([^\d,:;=\n]{1,60}?)\s+([+−–-]\s*\d{1,3})(\s*)$/u);
 if(!m){parent.append(document.createTextNode(seg));continue;}
 const v=Number(m[3].replace(/\s/g,'').replace(/[−–]/g,'-'));parent.append(document.createTextNode(m[1]),token(m[2]+' '+m[3],'1d20'+signed(v),label+' · '+m[2].trim()),document.createTextNode(m[4]));
 }
}
function scores(card,d){const box=E('div',null,'workshop-scores');for(const [i,n] of W.abilities.entries()){
 const s=W.statInt(d.data['ability'+i],1,30),v=s===null?null:W.mod(s),cell=E('div');
 cell.append(E('small',n.slice(0,3).toUpperCase()));if(v===null)cell.append(E('span','—'));else cell.append(token(s+' ('+signed(v)+')','1d20'+signed(v),'Проверка: '+n));box.append(cell);
 }card.append(box);}
function rowContent(parent,d,row){
 if(row.formula){parent.append(token(row.text,row.formula,row.rollLabel));return true;}
 if(row.label==='Инициатива · итоговый бонус'){const v=W.creatureInitiative(d);if(v!==null){parent.append(token(signed(v),'1d20'+signed(v),'Инициатива'));return true;}}
 if(['Спасброски','Навыки'].includes(row.label)){legacy(parent,row.text,row.label);return true;}
 if(row.attack){const a=row.attack,hit=W.attackTotal(d,a);if(hit!==null)parent.append(token(signed(hit)+' к попаданию','1d20'+signed(hit),'Атака: '+row.label));
 else if(a.hit.trim())parent.append(document.createTextNode(a.hit+' к попаданию'));
 if(a.damage.trim()){const amount=E('span',a.damage.trim());amount.dataset.mrAttackDamage='';parent.append(document.createTextNode((hit!==null||a.hit.trim()?'. ':'')+'Урон: '),amount);}
 if(a.note.trim())parent.append(document.createTextNode((parent.textContent.endsWith(': ')?'':'. ')+a.note.trim()));return true;}
 return false;
}
root.AlloriaWorkshopMonster={createHints,editRows,scores,rowContent};
})(globalThis);
