/* Local-only encounter state. Snapshots never reference mutable Workshop objects. */
(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DidPartyEncounters = api;
})(globalThis, function() {
  'use strict';
  const FORMAT = 'did-party.encounters', KEY = 'didparty.encounters.v1', SCHEMA = 1;
  const MAX_RECORDS = 100, MAX_MEMBERS = 160, MAX_BYTES = 8 * 1024 * 1024;
  const conditions = ['Ослеплён', 'Очарован', 'Оглох', 'Испуган', 'Схвачен', 'Недееспособен', 'Невидим',
    'Парализован', 'Окаменел', 'Отравлен', 'Сбит с ног', 'Опутан', 'Ошеломлён', 'Без сознания', 'Истощение'];
  const fail = msg => { throw Error(msg); };
  const id = () => globalThis.crypto?.randomUUID?.() || ('e'+Date.now().toString(36)+Math.random().toString(36).slice(2));
  const clone = obj => JSON.parse(JSON.stringify(obj));
  const isID = v => typeof v === 'string' && /^[a-z0-9-]{8,80}$/i.test(v);
  function string(v,max=160,required=false) {
    if (typeof v !== 'string' || v.length>max || (required&&!v.trim())) fail('Недопустимый или слишком длинный текст.');
    return v;
  }
  function integer(v,min,max,nullable=false) {
    if(v===null && nullable) return null;
    if(!Number.isSafeInteger(v) || v<min || v>max) fail('Число вне допустимого диапазона.');
    return v;
  }
  function items(v,limit) {if(!Array.isArray(v)||v.length>limit) fail('Некорректный список или превышен лимит записей.');return v;}
  function unique(v) {if(new Set(v.map(x=>x.id)).size!==v.length) fail('Повторяющийся идентификатор.');return v;}
  function identifier(v) {if(!isID(v))fail('Некорректный идентификатор.');return v;}
  function snapshot(v) {
    if(!v || !['manual','catalog','workshop'].includes(v.source)) fail('Некорректный источник участника.');
    const sid=string(v.sourceKey??'',180);
    if(v.source==='catalog'&&!/^[a-f0-9]{20}$/.test(sid) || v.source==='workshop'&&!/^[a-z0-9]{8,64}$/i.test(sid))fail('Некорректная ссылка на статблок.');
    return {name:string(v.name,160,true),source:v.source,sourceKey:sid,ac:integer(v.ac,0,999,true),
      maxHp:integer(v.maxHp,1,999999,true),initiativeMod:integer(v.initiativeMod,-99,99,true),
      stat:string(v.stat??'',2000),notes:string(v.notes??'',60000)};
  }
  function member(v,isTemplate) {
    const s=snapshot(v), result={...s,id:identifier(v.id),role:v.role};
    if(!['enemy','ally','hero'].includes(result.role)) fail('Некорректная сторона участника.');
    if(isTemplate)return result;
    result.hp=integer(v.hp,0,s.maxHp??999999,true);
    result.initiative=integer(v.initiative,-99,199,true);
    result.conditions=items(v.conditions,32).map(t=>string(t,80,true));
    if(new Set(result.conditions).size!==result.conditions.length)fail('Повтор состояния.');
    return result;
  }
  function record(v,isTemplate) {
    if(!v)fail('Нет записи.');
    const out={id:identifier(v.id),name:string(v.name,160,true),members:unique(items(v.members,MAX_MEMBERS).map(x=>member(x,isTemplate)))};
    if(v.importSource!==undefined){const src=v.importSource;out.importSource={id:identifier(src?.id),name:string(src?.name,160,true)};}
    if(!isTemplate){
      out.round=integer(v.round,0,99999);
      out.current=v.current===null?null:identifier(v.current);
      if(out.current!==null&&!out.members.some(x=>x.id===out.current) || (out.round===0)!==(out.current===null))fail('Некорректное состояние очереди ходов.');
    }
    return out;
  }
  const empty=()=>({format:FORMAT,schema:SCHEMA,templates:[],sessions:[],active:null});
  function validate(v) {
    if(!v||v.format!==FORMAT||v.schema!==SCHEMA)fail('Неизвестный формат или версия файла.');
    const state=empty();state.templates=unique(items(v.templates,MAX_RECORDS).map(x=>record(x,true)));
    state.sessions=unique(items(v.sessions,MAX_RECORDS).map(x=>record(x,false)));
    state.active=v.active===null?null:identifier(v.active);
    if(state.active!==null&&!state.sessions.some(x=>x.id===state.active))fail('Указана отсутствующая встреча.');
    return state;
  }
  function decode(raw) {
    if(typeof raw!=='string'||new Blob([raw]).size>MAX_BYTES)fail('Размер файла превышает 8 МБ.');
    return validate(JSON.parse(raw));
  }
  function encode(s) {const raw=JSON.stringify(validate(s));if(new Blob([raw]).size>MAX_BYTES)fail('Превышен размер коллекции 8 МБ.');return raw;}
  function session(s,name,t) {
    if(s.sessions.length>=MAX_RECORDS)fail('Слишком много сохранённых встреч.');
    const r={id:id(),name:string(name,160,true),round:0,current:null,members:[]};
    if(t)r.members=t.members.map(m=>({...member(m,true),id:id(),hp:m.maxHp,initiative:null,conditions:[]}));
    s.sessions.push(r);s.active=r.id;return r;
  }
  function add(r,src,role='enemy',count=1) {
    const base=snapshot(src);integer(count,1,MAX_MEMBERS);
    if(r.members.length+count>MAX_MEMBERS)fail('Во встрече может быть не более 160 участников.');
    const names=new Set(r.members.map(x=>x.name)), added=[];
    for(let i=0;i<count;i++){
      let name=base.name,n=1;
      if(names.has(name)||count>1){do{name=base.name.slice(0,151)+' '+n++;}while(names.has(name));}
      names.add(name);added.push(member({...base,name,id:id(),role,hp:base.maxHp,initiative:null,conditions:[]},false));
    }
    r.members.push(...added);return added;
  }
  function saveTemplate(s,r,name){if(s.templates.length>=MAX_RECORDS)fail('Слишком много заготовок.');
    const tpl={id:id(),name:string(name,160,true),members:r.members.map(m=>({...member(m,true),id:id()}))};s.templates.push(tpl);return tpl;}
  const ordered=r=>r.members.slice().sort((a,b)=>(b.initiative??-100)-(a.initiative??-100));
  function roll(m,random=Math.random){if(m.initiativeMod===null)fail('Введите модификатор инициативы или итог вручную.');
    const die=Math.floor(random()*20)+1;integer(die,1,20);m.initiative=die+m.initiativeMod;return die;}
  function next(r) {
    const order=ordered(r);if(!order.length)fail('Добавьте участников.');
    if(order.some(x=>x.initiative===null))fail('Введите инициативу или бросьте кость для каждого участника.');
    if(r.round===0){r.current=order[0].id;r.round=1;return;}
    const idx=order.findIndex(x=>x.id===r.current), j=(idx+1)%order.length;
    if(j===0)r.round=integer(r.round+1,1,99999);r.current=order[j].id;
  }
  function remove(r,mid) {
    const order=ordered(r), i=order.findIndex(x=>x.id===mid);if(i<0)fail('Участник не найден.');
    if(r.current===mid){if(order.length===1){r.round=0;r.current=null;}else{
      const j=(i+1)%order.length;if(j===0)r.round=integer(r.round+1,1,99999);r.current=order[j].id;}}
    r.members=r.members.filter(x=>x.id!==mid);
  }
  function hit(m,delta){integer(delta,-999999,999999);if(m.maxHp===null||m.hp===null)fail('Сначала введите максимум и текущие хиты.');
    m.hp=Math.min(m.maxHp,Math.max(0,m.hp+delta));return m.hp;}
  // Validate whole backup first; on collision preserve both independent versions rather than overwriting either.
  function merge(old, incoming){
    const out=validate(old), src=validate(incoming),restoreActive=!out.sessions.length;let added=0,skipped=0,conflicts=0;
    const label=name=>name.slice(0,146)+' (импорт)';
    const content=(r,name)=>{const {id,importSource,...fields}=r;return JSON.stringify({...fields,name});};
    let selected=null;
    for(const k of ['templates','sessions']){for(const r of src[k]){
      const prev=out[k].find(v=>v.id===r.id);let dest=null;
      if(prev){
        if(content(prev,prev.name)===content(r,r.name))dest=prev;
        else dest=out[k].find(v=>v.importSource?.id===r.id&&v.importSource.name===r.name&&v.name===label(r.name)&&content(v,r.name)===content(r,r.name));
      }
      if(dest)skipped++;
      else{
        const cp=clone(r);if(prev){do{cp.id=id();}while(out[k].some(v=>v.id===cp.id));cp.name=label(r.name);cp.importSource={id:r.id,name:r.name};conflicts++;}
        if(out[k].length>=MAX_RECORDS)fail('Недостаточно места в коллекции.');
        out[k].push(cp);added++;dest=cp;
      }
      if(k==='sessions'&&r.id===src.active)selected=dest.id;
    }}
    if(restoreActive)out.active=selected;
    return {state:validate(out),added,skipped,conflicts};
  }
  return {FORMAT,KEY,SCHEMA,MAX_BYTES,conditions,id,clone,empty,validate,decode,encode,snapshot,member,session,add,saveTemplate,ordered,roll,next,remove,hit,merge};
});
