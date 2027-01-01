/* GM screen: one local collection; no sign-in, API, or changes to a source creature. */
(function(){
  'use strict';
  const E=globalThis.DidPartyEncounters, W=globalThis.AlloriaWorkshop, $=id=>document.getElementById(id);
  const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
  const btn=(txt,fn,cls)=>{const b=el('button',txt,cls);b.type='button';b.addEventListener('click',fn);return b;};
  const opt=(s,v,t)=>{s.add(new Option(t,v));};
  const notify=(msg,bad=false)=>{$('message').textContent=msg;$('message').className=bad?'bad':'';};
  let saved=null,blocked=false,volatile=false,state=E.empty(),catalog=[],home=[],selected=null,templateChoice=null,panelPhase=null;
  try {saved=localStorage.getItem(E.KEY);if(saved!==null)state=E.decode(saved);}
  catch(e){if(saved!==null){blocked=true;notify('Копия встреч повреждена. Запись отключена; исходный JSON можно скачать без изменений.',true);}
    else{volatile=true;notify('Браузер не предоставляет хранилище. Данные только в памяти: перед выходом скачайте JSON.',true);}}
  const dark=matchMedia('(prefers-color-scheme: dark)');
  function theme(){let value;try{value=localStorage.getItem('theme');}catch{}document.documentElement.dataset.theme=['light','dark'].includes(value)?value:dark.matches?'dark':'light';}
  theme();dark.addEventListener('change',theme);
  $('theme').onclick=()=>{const v=document.documentElement.dataset.theme==='dark'?'light':'dark';try{localStorage.setItem('theme',v);}catch{}document.documentElement.dataset.theme=v;};
  function active(s=state){return s.sessions.find(r=>r.id===s.active);}
  function update(action,notice=''){
    if(blocked){notify('Запись заблокирована: скачайте резервную копию и обновите страницу.',true);return false;}
    try {const draft=E.clone(state);action(draft);const raw=E.encode(draft);
      if(!volatile){if(localStorage.getItem(E.KEY)!==saved){blocked=true;throw Error('Коллекция изменена в другой вкладке. Обновите страницу.');}
        localStorage.setItem(E.KEY,raw);saved=raw;}
      state=draft;render();notify((notice||'')+(volatile?' Изменения только в памяти — скачайте JSON.':''));return true;
    } catch(e){notify('Не сохранено: '+e.message,true);return false;}
  }
  window.addEventListener('storage',e=>{if(e.key==='theme')theme();
    if(e.key===E.KEY&&!blocked){if($('dialog').open){blocked=true;notify('Другая вкладка изменила встречи. Закройте диалог и обновите страницу.',true);return;}
      try{state=e.newValue===null?E.empty():E.decode(e.newValue);saved=e.newValue;render();notify('Коллекция обновлена из другой вкладки.');}
      catch{blocked=true;notify('Не удалось прочитать обновление другой вкладки. Запись отключена.',true);}}
    if(W&&e.key===W.KEY)refreshSources();});
  const getNum=(n,min,max,nul=true)=>{if(n.value===''){if(nul)return null;throw Error('Введите число.');}const v=n.valueAsNumber;if(!Number.isInteger(v)||v<min||v>max)throw Error('Введите целое число от '+min+' до '+max+'.');return v;};
  function field(parent,title,value,{number=false,min=0,max=999999,required=false,multiline=false}={}){
    const l=el('label',title),i=el(multiline?'textarea':'input');if(multiline)i.rows=3;
    if(number){i.type='number';i.min=min;i.max=max;i.step=1;}else i.maxLength=multiline?60000:160;
    i.value=value??'';i.required=required;l.append(i);parent.append(l);return i;
  }
  function dialog(title,build,action,ok='Сохранить'){
    const d=$('dialog'),f=$('dialog-form'),body=$('dialog-body');$('dialog-title').textContent=title;body.replaceChildren();
    const read=build(body),error=el('p','','error');error.setAttribute('role','alert');body.append(error);$('ok').textContent=ok;
    f.onsubmit=e=>{e.preventDefault();try{const result=action(read?.());if(result!==false)d.close();else error.textContent=$('message').textContent;}
      catch(ex){error.textContent=ex.message;}};d.showModal();
  }
  $('cancel').onclick=()=>$('dialog').close();
  function textDialog(title,initial,action){dialog(title,p=>{const i=field(p,'Название',initial,{required:true});return()=>i.value.trim();},value=>{
    if(!value)throw Error('Введите название.');return action(value);});}
  function confirmAction(title,text,action,ok){dialog(title,p=>{p.append(el('p',text));},action,ok);}
  const safeWNumber=(v,lo,hi)=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isSafeInteger(n)&&n>=lo&&n<=hi?n:null;};
  function refreshSources(){
    try{home=W?W.load(localStorage).filter(d=>d.kind==='creature').map(d=>{
      const a=d.data;
      return {name:W.name(d),source:'workshop',sourceKey:d.id,ac:safeWNumber(a.ac,0,999),maxHp:safeWNumber(a.hp,1,999999),
        initiativeMod:W.creatureInitiative(d),stat:[a.size,a.creature_type,a.challenge_rating?'ПО '+a.challenge_rating:'',W.metadata(d).speed,d.status==='draft'?'Черновик':'Мой справочник'].filter(Boolean).join(' · '),
        notes:[a.description,...W.sections(d).flatMap(group=>group.rows.filter(row=>row.text).map(row=>row.label+': '+row.text))].filter(Boolean).join('\n\n'), href:'../index.html#'+d.id};
    }):[];}catch{home=[];}
    fillChoices();
  }
  function fillChoices(){
    const mode=$('source').value,q=$('search').value.toLocaleLowerCase('ru').trim(),sel=$('creature'),prior=sel.value;
    $('lookup').hidden=mode==='manual';sel.replaceChildren();
    if(mode==='manual'){selected=null;copyToForm();return;}
    const source=mode==='catalog'?catalog:home;
    const matches=source.filter(x=>x.name.toLocaleLowerCase('ru').includes(q));
    for(const x of matches)opt(sel,x.sourceKey,x.name+(x.stat?' · '+x.stat:''));
    if(matches.some(x=>x.sourceKey===prior))sel.value=prior;
    selected=source.find(x=>x.sourceKey===sel.value)||null;
    $('source-hint').textContent=selected?selected.stat||'Известные параметры подставлены ниже.':(source.length?'Совпадений нет.':'Нет доступных записей. Участника можно ввести вручную.');
    copyToForm();
  }
  function copyToForm(){const s=selected;$('name').value=s?.name||'';$('maxhp').value=s?.maxHp??'';$('ac').value=s?.ac??'';$('mod').value=s?.initiativeMod??'';}
  $('source').onchange=()=>{$('search').value='';fillChoices();};$('search').oninput=fillChoices;
  $('creature').onchange=()=>{const list=$('source').value==='catalog'?catalog:home;selected=list.find(v=>v.sourceKey===$('creature').value)||null;
    $('source-hint').textContent=selected?.stat||'';copyToForm();};
  function render(){
    const list=$('sessions'),templates=$('templates'),r=active();list.replaceChildren();templates.replaceChildren();
    if(!state.sessions.length)list.append(el('p','Создайте встречу или откройте заготовку.','muted'));
    else {const l=el('label','Открыть встречу'),s=el('select');s.id='session-select';
      for(const x of state.sessions)opt(s,x.id,x.name+' · '+x.members.length+' уч.');s.value=state.active||'';
      s.onchange=()=>update(v=>{v.active=s.value;});l.append(s);list.append(l);}
    if(!state.templates.length)templates.append(el('p','Соберите участников и нажмите «В заготовки».','muted'));
    if(state.templates.length){const t=state.templates.find(x=>x.id===templateChoice)||state.templates[0];
      templateChoice=t.id;const box=el('div',undefined,'template-row'),label=el('label','Выбрать заготовку'),select=el('select');
      for(const x of state.templates)opt(select,x.id,x.name+' · '+x.members.length+' уч.'); select.value=t.id;
      select.onchange=()=>{templateChoice=select.value;render();};label.append(select);box.append(label);
      const actions=el('div',undefined,'row');actions.append(btn('Открыть как встречу',()=>textDialog('Новая встреча из заготовки',t.name,name=>update(s=>E.session(s,name,t),'Новая встреча создана.'))),
        btn('Копия',()=>textDialog('Копия заготовки',(t.name+' (копия)').slice(0,160),name=>update(s=>{templateChoice=E.saveTemplate(s,t,name).id;}))),
        btn('Переименовать',()=>textDialog('Переименовать заготовку',t.name,name=>update(s=>{s.templates.find(x=>x.id===t.id).name=name;}))),
        btn('Удалить',()=>confirmAction('Удалить заготовку?','«'+t.name+'». Уже созданные встречи останутся.',()=>update(s=>{s.templates=s.templates.filter(x=>x.id!==t.id);}), 'Удалить')));box.append(actions);templates.append(box);}
    $('active').hidden=!r;$('jump').hidden=!r||!r.members.length;if(!r){panelPhase=null;return;}
    const phase=r.id+(r.round?':battle':':prep');if(phase!==panelPhase){$('add-panel').open=!r.round;panelPhase=phase;}
    $('battle-title').textContent=r.name;$('round').textContent=r.round?'Раунд '+r.round:'Порядок ходов';
    $('next').textContent=r.round?'Следующий ход':'Начать бой';$('next').disabled=!r.members.length;
    $('roll').disabled=!r.members.some(x=>x.initiative===null&&x.initiativeMod!==null);
    const roster=$('roster');roster.replaceChildren();if(!r.members.length)roster.append(el('li','Участников пока нет.','muted'));
    for(const m of E.ordered(r)){const li=el('li');li.dataset.member=m.id;if(r.current===m.id)li.className='current';
      const head=el('div',undefined,'summary');if(r.current===m.id)head.append(el('span','Сейчас ходит','badge'));
      head.append(el('strong',m.name),el('small',({hero:'Герой',ally:'Союзник',enemy:'Противник'})[m.role]));
      li.append(head,el('div','Инициатива '+(m.initiative??'—')+' · Хиты '+(m.hp??'—')+'/'+(m.maxHp??'—')+' · КД '+(m.ac??'—'),'lifeline'));
      if(m.conditions.length)li.append(el('p',m.conditions.join(' · '),'token'));
      const row=el('div',undefined,'row actions');
      const modify=fn=>update(s=>{const cur=active(s);fn(cur.members.find(x=>x.id===m.id),cur);});
      const health=dir=>dialog(dir<0?'Получен урон':'Лечение',p=>{p.append(el('p',m.name+' · '+(m.hp??'—')+'/'+(m.maxHp??'—')+' хитов'));
        const i=field(p,'Количество','',{number:true,min:1,required:true});return()=>getNum(i,1,999999,false);},
        value=>modify(person=>E.hit(person,dir*value)),dir<0?'Нанести урон':'Восстановить');
      const hurt=btn('Урон',()=>health(-1)),heal=btn('Лечение',()=>health(1));hurt.disabled=heal.disabled=m.hp===null||m.maxHp===null;
      row.append(hurt,heal,btn('Инициатива',()=>initiativeDialog(m,modify)),btn('Состояния',()=>conditionDialog(m,modify)),btn('Изменить',()=>editDialog(m,modify)));
      li.append(row);const det=el('details');det.append(el('summary','Статблок и управление'));
      if(m.stat)det.append(el('p',m.stat));if(m.notes)det.append(el('p',m.notes,'notes'));
      const src=(m.source==='catalog'?catalog:m.source==='workshop'?home:[]).find(x=>x.sourceKey===m.sourceKey);
      if(src?.href){const a=el('a',m.source==='catalog'?'Статья бестиария':'Оригинал в Мастерской');a.href=src.href;a.target='_blank';a.rel='noopener noreferrer';det.append(a);}
      det.append(el('p','Модификатор инициативы: '+(m.initiativeMod===null?'не указан':signed(m.initiativeMod)),'muted'),
        btn('Убрать из встречи',()=>confirmAction('Убрать участника?',m.name+'. Исходный статблок останется.',()=>update(s=>E.remove(active(s),m.id)),'Убрать')));li.append(det);roster.append(li);}
  }
  const signed=n=>n>=0?'+'+n:String(n);
  function initiativeDialog(m,modify){dialog('Инициатива: '+m.name,p=>{const i=field(p,'Итог инициативы',m.initiative,{number:true,min:-99,max:199,required:true});
    const note=el('p','Модификатор: '+(m.initiativeMod===null?'не указан':signed(m.initiativeMod)), 'muted');
    const roll=btn('Бросить d20',()=>{const source={initiativeMod:m.initiativeMod};const die=E.roll(source);i.value=source.initiative;note.textContent='d20 ('+die+') '+signed(m.initiativeMod)+' = '+source.initiative;});roll.disabled=m.initiativeMod===null;p.append(roll,note);return()=>getNum(i,-99,199,false);},n=>modify(person=>{person.initiative=n;}));}
  function conditionDialog(m,modify){dialog('Состояния: '+m.name,p=>{const cs=el('div',undefined,'checks'),checks=[];
    for(const c of new Set([...E.conditions,...m.conditions])){const l=el('label'),i=el('input');i.type='checkbox';i.value=c;i.checked=m.conditions.includes(c);checks.push(i);l.append(i,document.createTextNode(c));cs.append(l);}p.append(cs);const f=field(p,'Другое состояние','');f.maxLength=80;
    return()=>[...new Set([...checks.filter(c=>c.checked).map(c=>c.value),...f.value.trim()?[f.value.trim()]:[]])];},cs=>modify(person=>{person.conditions=cs;}));}
  function editDialog(m,modify){dialog('Изменить участника',p=>{
    const n=field(p,'Имя',m.name,{required:true}), mx=field(p,'Максимум хитов',m.maxHp,{number:true,min:1}),hp=field(p,'Текущие хиты',m.hp,{number:true}),
      ac=field(p,'КД',m.ac,{number:true,max:999}),md=field(p,'Модификатор инициативы',m.initiativeMod,{number:true,min:-99,max:99}),no=field(p,'Заметки мастера',m.notes,{multiline:true});
    return()=>{const max=getNum(mx,1,999999),cur=getNum(hp,0,max??999999);return {name:n.value.trim(),maxHp:max,hp:cur,ac:getNum(ac,0,999),initiativeMod:getNum(md,-99,99),notes:no.value};};},data=>modify(person=>Object.assign(person,data)));}
  $('new').onclick=()=>textDialog('Новая встреча','',name=>update(s=>E.session(s,name)));
  $('rename').onclick=()=>textDialog('Переименовать встречу',active().name,name=>update(s=>{active(s).name=name;}));
  $('delete').onclick=()=>{const r=active();confirmAction('Удалить встречу?',r.name+'. Заготовки и статблоки не изменятся.',()=>update(s=>{s.sessions=s.sessions.filter(x=>x.id!==r.id);s.active=s.sessions.at(-1)?.id??null;}),'Удалить');};
  $('save-template').onclick=()=>{const r=active();if(!r.members.length)return notify('Сначала добавьте участников.',true);
    textDialog('Сохранить состав как заготовку',r.name,name=>update(s=>{templateChoice=E.saveTemplate(s,active(s),name).id;},'Состав сохранён. Раунд, ранения и состояния в заготовку не переносятся.'));};
  $('add').onclick=()=>{try{if($('source').value!=='manual'&&!selected)throw Error('Выберите статблок или ручной ввод.');
    const src={...(selected||{source:'manual',sourceKey:''}), name:$('name').value.trim(),maxHp:getNum($('maxhp'),1,999999),ac:getNum($('ac'),0,999),initiativeMod:getNum($('mod'),-99,99)};
    const count=getNum($('qty'),1,160,false);update(s=>E.add(active(s),src,$('role').value,count),'Добавлено участников: '+count+'.');}catch(e){notify(e.message,true);}};
  $('roll').onclick=()=>{const results=[];if(update(s=>{for(const m of active(s).members){if(m.initiative===null&&m.initiativeMod!==null){const die=E.roll(m);results.push(m.name+': d20 ('+die+') '+signed(m.initiativeMod)+' = '+m.initiative);}}}))notify(results.join('; '));};
  $('next').onclick=()=>update(s=>E.next(active(s)));
  function download(raw){const url=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=el('a');a.href=url;a.download='did-party-encounters.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
  $('export').onclick=()=>{try{download(blocked&&saved!==null?saved:E.encode(state));}catch(e){notify(e.message,true);}};
  $('import').onclick=()=>$('file').click();$('file').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;
    try{if(file.size>E.MAX_BYTES)throw Error('Максимальный размер файла 8 МБ.');const incoming=E.decode(await file.text()),plan=E.merge(state,incoming);
      if(!plan.added)return notify('Новых записей нет. Совпадающих: '+plan.skipped+'.');
      confirmAction('Добавить записи из JSON?','Добавится: '+plan.added+'. Совпадают: '+plan.skipped+'. Версии с одинаковым ID сохранятся отдельными копиями: '+plan.conflicts+'.',
        ()=>update(s=>Object.assign(s,E.merge(s,incoming).state),'Импорт завершён.'),'Добавить');}catch(ex){notify('Импорт не выполнен: '+ex.message,true);}};
  refreshSources();render();
  fetch(document.body.dataset.catalog,{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();}).then(rows=>{catalog=rows;if($('source').value==='catalog')fillChoices();render();})
    .catch(()=>{if(!blocked)notify('Бестиарий не загрузился. Доступны свои существа и ручной ввод.',true);});
})();
