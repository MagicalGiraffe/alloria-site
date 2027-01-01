(() => {
"use strict";
const M=window.AlloriaCharacter, app=document.querySelector("#app"), modal=document.querySelector("#modal"), modalBody=document.querySelector("#modal-body"), toastEl=document.querySelector("#toast");
const E=v=>String(v??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const attr=E, A=M.abilities, SK=M.skills;
const state={chars:[],active:null,view:"sheet",mode:"normal",catalog:[],catalogState:"loading",featureCatalog:[],featureState:"idle",picker:{cls:"",sub:"",q:"",max:9},db:null,persist:true,saveChain:Promise.resolve(),revisions:new Map(),pendingWrites:new Map(),journalLatest:new Map(),journalFailed:new Map(),journalUnrecovered:0,journalSequence:0,unloadArmed:false,stale:new Set(),conflicts:new Map(),unsaved:new Map(),unreadable:[],recoveryCount:0,longWarned:new Map(),tabId:M.id(),migration:null,storageChanged:false,theme:"dark",mobileDice:false,context:{},useInspiration:false,resolveLSS:null};
const rollToastTimers=new Map();
let toastTimer;
function notifyRoll(label,r){
 const stack=document.querySelector("#roll-toasts"); if(!stack||!document.createElement)return;
 const item=document.createElement("article");item.className="roll-toast";
 const name=document.createElement("b");name.className="roll-toast-label";name.textContent=label;
 const total=document.createElement("strong");total.className="roll-toast-total"+(r.kept===1?" natural-one":"");total.textContent=r.blocked||r.fail?"—":String(r.total);
 const formula=document.createElement("div");formula.className="roll-toast-detail";
 if(r.dice?.length&&r.kept!=null&&Array.isArray(r.terms)){
   formula.append("d20 (");
   const kept=Number.isInteger(r.keptIndex)?r.keptIndex:r.dice.indexOf(r.kept);
   r.dice.forEach((v,i)=>{if(i)formula.append(" / ");const die=document.createElement(i===kept?"strong":"span");if(i===kept)die.className="roll-kept";die.textContent=String(v);formula.append(die);});
   formula.append(")"+signedParts(r)+" = "+r.total);
  }else if(r.dice?.length&&r.kept!=null&&r.detail){
   // A custom formula can contain non-d20 dice, signs, or keep-high/low notation.
   // Preserve the model's complete arithmetic and mark only the retained positive d20.
   const source=r.detail;let at=0,offset=0;
   for(const match of source.matchAll(/([+-]?\d+d20 \[)([\d, ]+)(\])/g)){
    formula.append(source.slice(at,match.index)+match[1]);const values=match[2].split(", ");
    values.forEach((value,i)=>{if(i)formula.append(", ");if(!match[1].startsWith("-")&&offset+i===r.keptIndex){const kept=document.createElement("strong");kept.className="roll-kept";kept.textContent=value;formula.append(kept);}else formula.append(value);});
    if(!match[1].startsWith("-"))offset+=values.length;formula.append("]");at=match.index+match[0].length;
   }formula.append(source.slice(at));
 }else formula.textContent=r.detail? r.detail+(r.blocked||r.fail||/ [=→] -?\d+(?:$| ·)/.test(r.detail)?"":" = "+r.total):String(r.total);
 const progress=document.createElement("span");progress.className="roll-progress";progress.setAttribute("aria-hidden","true");item.append(name,total,formula);
 const extra=(r.explanation||[]).concat(r.reasons||[],r.outcome||[]).filter(Boolean);
 if(extra.length){const aside=document.createElement("small");aside.className="roll-toast-detail";aside.textContent=extra.join(" · ");item.append(aside);}
 item.append(progress);stack.append(item);
 const remove=n=>{clearTimeout(rollToastTimers.get(n));rollToastTimers.delete(n);n.remove();};
 while(stack.childElementCount>4)remove(stack.firstElementChild);
 rollToastTimers.set(item,setTimeout(()=>remove(item),6000));
}
function clearRollToasts(){for(const [item,timer] of rollToastTimers){clearTimeout(timer);item.remove();}rollToastTimers.clear();}
function signedParts(r){const parts=r.terms?r.terms.map(x=>Number(x[1])||0):[Number(r.bonus)||0];return parts.filter(n=>n!==0).map(n=>n<0?" − "+Math.abs(n):" + "+n).join("");}
function rollTerms(c,kind,id,base){
 let t=[];const m=(k)=>[A[k]||"Модификатор",M.mod(c,k)],p=(rank)=>[rank===2?"Компетенция":"Мастерство",rank*M.pb(c)];
 if(kind==="mod")t=[m(id)];
 else if(kind==="skill"||kind==="save"||kind==="concentration"){const sk=kind==="skill",k=kind==="concentration"?"con":id,row=sk?c.skills[k]:c.saves[k];t=[m(sk?SK[k][1]:k),p(row.rank),["Поправка",row.bonus]];}
 else if(kind==="initiative")t=[m("dex"),["Инициатива",c.initiativeBonus]];
 else if(kind==="attack"){const a=c.attacks[+id];t=[m(a.ability),p(a.proficient?1:0),["Поправка атаки",a.attackBonus]];}
 else if(kind==="magic"){const a=c.classes[+id];t=[m(a.magic),p(1),["Поправка атаки",a.spellAttackBonus]];}
 else if(base)t=[["Поправка",base]];
 return t;
}
function toast(message){toastEl.textContent=message;toastEl.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.classList.remove("show"),4000);}
function active(){return state.chars.find(c=>c.id===state.active);}
const S=M.storage, ACTIVE_KEY="alloria.sheet.active.v2", CHANNEL="alloria-character-sheets-v2";
let storageChannel=null,storagePointerDown=false,storageUIQueued=false,storageUIRefreshTimer=null;
const JOURNAL_PREFIX="alloria.sheet.pending.v2.", JOURNAL_MAX_CHARS=1500000;
const pendingDraft=d=>d.kind!=="migration-original"&&!d.recoveredId;
function localGet(k){try{return localStorage.getItem(k);}catch{return null;}}
function localSet(k,v){try{localStorage.setItem(k,v);}catch{}}
// Each write-ahead key is immutable and unique. A different browser tab
// can remove a recovered key only after its token has been durably
// acknowledged or copied into IndexedDB. This avoids get/remove races on
// mutable shared keys. A failed quota check keeps the preceding key intact.
function journalRows(){
 const rows=[];
 try{
  for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);if(!key?.startsWith(JOURNAL_PREFIX))continue;
   const raw=localStorage.getItem(key);if(raw===null)continue;
   let entry=null;
   try{
    const v=JSON.parse(raw);
    if(v?.format==="alloria-sheet-pending"&&v.version===1&&typeof v.tab==="string"&&typeof v.token==="string"&&
       key===JOURNAL_PREFIX+v.tab+"."+v.token&&typeof v.sourceId==="string"&&v.snapshot?.id===v.sourceId&&
       Number.isSafeInteger(v.sequence)&&v.sequence>0&&Number.isFinite(v.time)&&
       (v.expectedRevision===null||Number.isSafeInteger(v.expectedRevision)))entry=v;
   }catch{}
   rows.push({key,raw,entry});
  }
 }catch{}
 return rows;
}
function stageJournal(snapshot){
 const record={format:"alloria-sheet-pending",version:1,tab:state.tabId,sourceId:snapshot.id,
  sequence:++state.journalSequence,token:M.id(),expectedRevision:state.revisions.get(snapshot.id)??null,
  time:Date.now(),snapshot};
 const key=JOURNAL_PREFIX+record.tab+"."+record.token,previous=state.journalLatest.get(snapshot.id);
 try{
  const raw=JSON.stringify(record);
  // A bounded emergency copy, not a second primary database. The regular
  // IndexedDB/export path still supports larger validated sheets.
  if(raw.length>JOURNAL_MAX_CHARS)throw Error("Лист слишком велик для аварийной копии.");
  localStorage.setItem(key,raw);
  state.journalLatest.set(snapshot.id,{key,record});state.journalFailed.delete(snapshot.id);
  if(previous)try{localStorage.removeItem(previous.key);}catch{}
 }catch{state.journalFailed.set(snapshot.id,record.sequence);}
 return record;
}
function ackJournal(record){
 const latest=state.journalLatest.get(record.sourceId);
 if(latest&&latest.record.sequence<=record.sequence){
  try{localStorage.removeItem(latest.key);}catch{}
  state.journalLatest.delete(record.sourceId);
 }
 if((state.journalFailed.get(record.sourceId)||0)<=record.sequence)state.journalFailed.delete(record.sourceId);
}
async function recoverJournals(){
 const rows=journalRows(),groups=new Map();let remaining=0;
 for(const row of rows){
  if(!row.entry){remaining++;continue;}
  const group=row.entry.tab+"\u0000"+row.entry.sourceId;
  if(!groups.has(group))groups.set(group,[]);groups.get(group).push(row);
 }
 for(const group of groups.values()){
  group.sort((a,b)=>b.entry.sequence-a.entry.sequence);
  const latest=group[0];
  if(!state.db){remaining+=group.length;continue;}
  try{
   await S.recoverJournal(state.db,latest.entry);
   // Immutable keys cannot delete a new write. The later snapshot contains
   // all prior edits from this tab and character, and is now durable.
   for(const row of group)try{localStorage.removeItem(row.key);}catch{}
  }catch{remaining+=group.length;}
 }
 state.journalUnrecovered=remaining;
}
function protectUnload(event){event.preventDefault();event.returnValue="";}
function updateUnloadGuard(){
 const needed=!!(state.pendingWrites.size||state.unsaved.size||state.restoringBackup||state.externalRecovery?.length);
 if(needed&&!state.unloadArmed){window.addEventListener("beforeunload",protectUnload);state.unloadArmed=true;}
 else if(!needed&&state.unloadArmed){window.removeEventListener?.("beforeunload",protectUnload);state.unloadArmed=false;}
}
function activeStatus(c=active()){
 if(state.restoringBackup)return "Восстановление копии…";
 if((c&&state.unsaved.has(c.id))||!state.persist)
  return c&&state.journalLatest.has(c.id)&&!state.journalFailed.has(c.id)?"Не записано в лист — есть аварийная копия":"Не сохранено — сделайте JSON-копию";
 if(c&&state.pendingWrites.has(c.id))
  return state.journalFailed.has(c.id)?"Сохранение… аварийная копия недоступна":"Сохранение… есть аварийная копия";
 if(c&&state.conflicts.has(c.id))return "Конфликт — черновик сохранён отдельно";
 if(c&&state.stale.has(c.id))return "Лист изменён в другой вкладке";
 return "Сохранён в браузере";
}
function storageWarning(){
 if(state.unsaved.size||!state.persist||state.externalRecovery?.length)
  return state.journalFailed.size?"Последние правки НЕ сохранены: нет места или доступа для аварийной копии. Предыдущий черновик не содержит новых правок. Экспортируйте JSON до закрытия страницы.":"Есть данные, не записанные в основной лист. Аварийная копия, если она доступна, хранит их отдельно. Экспортируйте JSON до закрытия страницы.";
 if(state.pendingWrites.size&&state.journalFailed.size)return "Сохранение ещё выполняется; аварийная копия последних правок недоступна. Дождитесь подтверждения или скачайте JSON перед закрытием.";
 if(state.pendingWrites.size&&state.conflicts.size)return "Предыдущая конфликтная копия сохранена. Последние правки ещё записываются; дождитесь подтверждения.";
 if(state.journalUnrecovered)return "Есть аварийные записи, которые пока не удалось перенести в IndexedDB. Они не удалены. Скачайте аварийные копии в разделе восстановления.";
 if(state.conflicts.size)return "Обнаружен конфликт между вкладками. Актуальная запись не изменена, ваши правки сохранены отдельным черновиком.";
 if(state.stale.size||state.storageChanged)return "Сохранения изменились в другой вкладке. Ваш открытый лист не заменён; перечитайте актуальные данные или продолжайте с отдельной конфликтной копией.";
 if(state.unreadable.length||state.recoveryCount)return "Есть исходные или конфликтные записи для восстановления. Они не удалены.";
 return "";
}
// A field's change/blur can save synchronously between pointerdown and
// pointerup on a header action. Never move or hide action targets while
// the gesture is in progress. The unload guard is still updated immediately.
function holdStorageUI(){
 clearTimeout(storageUIRefreshTimer);storagePointerDown=true;
}
function releaseStorageUI(){
 if(!storagePointerDown)return;
 clearTimeout(storageUIRefreshTimer);
 storageUIRefreshTimer=setTimeout(()=>{
  storagePointerDown=false;
  if(storageUIQueued){storageUIQueued=false;syncStorageUI();}
 },0);
}
window.addEventListener("pointerdown",holdStorageUI,true);
window.addEventListener("pointerup",releaseStorageUI,true);
window.addEventListener("pointercancel",releaseStorageUI,true);
// Fallback for older engines or a gesture leaving the browser window.
window.addEventListener("mousedown",holdStorageUI,true);
window.addEventListener("mouseup",releaseStorageUI,true);
window.addEventListener("blur",releaseStorageUI);
function syncStorageUI(){
 updateUnloadGuard();if(storagePointerDown){storageUIQueued=true;return;}
 const c=active(),label=app.querySelector("#save-state"),message=storageWarning();
 if(label){label.textContent=activeStatus(c);if(message)label.classList?.add("warning");else label.classList?.remove("warning");}
 const banner=app.querySelector("#storage-alert");
 if(banner){banner.hidden=!message;const text=banner.querySelector?.("[data-storage-message]");if(text)text.textContent=message;}
}
function storageFailed(c=null,snapshot=null){
 if(c&&snapshot)state.unsaved.set(c.id,snapshot);else state.persist=false;
 syncStorageUI();toast("Автосохранение недоступно. Экспортируйте персонажа или исходные данные в JSON.");
}
function queueStorage(task){
 const queued=state.saveChain.catch(()=>{}).then(task);
 state.saveChain=queued.catch(()=>{});return queued;
}
function draftKey(id){return "tab:"+state.tabId+":"+id;}
function broadcast(ids,deleted=false){
 const message={tab:state.tabId,ids,deleted,revisions:Object.fromEntries(ids.map(id=>[id,state.revisions.get(id)])),stamp:M.id()};
 try{storageChannel?.postMessage(message);}catch{}
 // Old browser implementations without BroadcastChannel still learn of
 // changes through a storage event. The CAS never relies on this signal.
 if(!storageChannel)localSet("alloria.sheet.changed.v2",JSON.stringify(message));
}
function externalChange(message){
 if(!message||message.tab===state.tabId||!Array.isArray(message.ids))return;
 let changed=false;
 for(const id of message.ids)if(typeof id==="string"){
  const known=state.revisions.get(id),revision=message.revisions?.[id];
  if(Number.isSafeInteger(revision)&&Number.isSafeInteger(known)&&revision<=known)continue;
  if(state.chars.some(c=>c.id===id))state.stale.add(id);
  changed=true;
 }
 if(changed){state.storageChanged=true;syncStorageUI();}
}
function connectStorageNotifications(){
 if(typeof BroadcastChannel==="function")try{storageChannel=new BroadcastChannel(CHANNEL);storageChannel.onmessage=e=>externalChange(e.data);}catch{}
 window.addEventListener("storage",e=>{if(e.key==="alloria.sheet.changed.v2"&&e.newValue)try{externalChange(JSON.parse(e.newValue));}catch{}});
}
function markConflict(id,result){
 const first=!state.conflicts.has(id);state.conflicts.set(id,result.draft);state.stale.add(id);
 if(first){state.recoveryCount++;toast(result.deleted?"Лист удалён в другой вкладке. Правки сохранены отдельным черновиком.":"Другая вкладка сохранила изменения. Ваши правки сохранены отдельным черновиком.");}
 syncStorageUI();
}
function save(c=active()){
 if(!c)return;
 const long=M.longTextWarnings(c),previous=state.longWarned.get(c.id)||new Set(),next=new Set(long.map(x=>x.path));
 if(long.some(x=>!previous.has(x.path)))toast("Длинные текстовые поля превышают рекомендуемый объём, но сохраняются полностью.");
 state.longWarned.set(c.id,next);
 const snapshot=structuredClone(c),record=stageJournal(snapshot),id=c.id;
 if(state.unsaved.has(id))state.unsaved.set(id,snapshot);
 if(!state.db){state.unsaved.set(id,snapshot);if(state.persist)storageFailed(c,snapshot);else syncStorageUI();return;}
 // Coalesce bursts: one queued task per character and only the newest
 // not-yet-written snapshot. Hold a strong reference in the journal until
 // the exact IDB write (or conflict draft) has committed.
 const alreadyQueued=state.pendingWrites.has(id);state.pendingWrites.set(id,record);syncStorageUI();
 if(alreadyQueued)return state.saveChain;
 return queueStorage(async()=>{
  while(state.pendingWrites.has(id)){
   const current=state.pendingWrites.get(id);
   try{
    const result=await S.compareWrite(state.db,current.snapshot,state.revisions.get(id)??null,draftKey(id),false,current.token);
    if(result.ok){
     state.revisions.set(id,result.revision);state.conflicts.delete(id);state.stale.delete(id);state.persist=true;broadcast([id]);
    }else markConflict(id,result);
    ackJournal(current);
    if(state.pendingWrites.get(id)===current)state.unsaved.delete(id);
   }catch(err){
    // A previous conflict draft is not proof that this latest edit is
    // stored. Keep the latest in memory and the unacknowledged journal.
    const latest=state.pendingWrites.get(id)||current;
    storageFailed(latest.snapshot,latest.snapshot);
    if(err?.message)toast("Не сохранено: "+err.message+" Сделайте JSON-копию.");
   }finally{
    if(state.pendingWrites.get(id)===current)state.pendingWrites.delete(id);
    syncStorageUI();
   }
  }
 });
}
// Undo stores the exact changed fields, not a whole character snapshot. Row references
// survive changes in array order; an intervening replacement/deletion or conflicting edit blocks undo.
const inputUndo=new WeakMap(),undoActions=new Set(["damage","heal","hitdie","death-roll","spend-resource","restore-resource","slot-spend","slot-restore","pact-spend","pact-restore","confirm-short","confirm-long","slot-apply","cast-apply","equipment-apply","class-resource-use","class-resource-restore","class-special-apply"]);
const undoFields=/^(?:hp\.(?:current|max|temp)|slots\.\d+\.(?:used|max)|pact\.(?:used|max|level)|resources\.\d+\.(?:used|max)|classes\.\d+\.used)$/;
function undoSnapshot(c,{plan=false,stepId=null}={}){
 const entries=[],take=(get,key)=>{const owner=get();if(owner)entries.push({get,key,before:structuredClone(owner[key])});};
 for(const k of ["current","max","temp"])take(()=>c.hp,k);
 for(const k of ["success","fail"])take(()=>c.death,k);
 for(const k of ["optional","exhaustion","concentration","concentrationKey","activeEquipmentLoadout","reactionSpent","classJournal"])take(()=>c,k);
 for(const k of ["used","dash","dashCounts","override","speeds"])take(()=>c.movement,k);
 if(plan){take(()=>c.actionPlan,"turn");take(()=>c.actionPlan,"steps");}
 else if(stepId){const step=c.actionPlan?.steps?.find(x=>x.id===stepId);if(step)take(()=>c.actionPlan?.steps?.includes(step)?step:null,"status");}
 for(const k of ["used","max","level"])take(()=>c.pact,k);
 for(let i=0;i<c.slots.length;i++)for(const k of ["used","max"])take(()=>c.slots[i],k);
 for(const [group,keys] of [["resources",["used","max"]],["classes",["used"]],["effects",["used","enabled","turns"]]])for(const row of c[group]||[])for(const k of keys)take(()=>c[group]?.includes(row)?row:null,k);
 return entries;
}
function sameUndo(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function commitUndo(c,before,label){
 if(!before)return;const changed=[];
 for(const p of before){const owner=p.get();if(owner&&!sameUndo(owner[p.key],p.before))changed.push({...p,after:structuredClone(owner[p.key])});}
 if(changed.length){state.undo={id:c.id,label,changed};syncUndoButton(c);}
}
function syncUndoButton(c){const n=app.querySelector('[data-action="undo"]');if(n){const ok=state.undo?.id===c.id;n.disabled=!ok;n.title=ok?"Отменить: "+state.undo.label:"Нет последнего изменения";}}
function undoButton(c){const ok=state.undo?.id===c.id;return button("↶ Отменить","undo",(ok?'title="'+attr("Отменить: "+state.undo.label)+'"':'disabled title="Нет последнего изменения"')+' aria-label="Отменить последнее изменение ресурсов или здоровья"');}
function undoLast(c){
 const op=state.undo;if(op?.id!==c.id)return;
 if(op.changed.some(p=>!p.get()||!sameUndo(p.get()[p.key],p.after))){toast("Отмена недоступна: эти данные уже изменились. Остальные изменения сохранены.");state.undo=null;render();return;}
 for(const p of op.changed)p.get()[p.key]=structuredClone(p.before);
 const invalid=op.changed.some(p=>p.key==="activeEquipmentLoadout")&&!!c.activeEquipmentLoadout&&!M.activeLoadout(c)||c.hp.current>M.effectiveMaxHP(c)||c.slots.some(r=>r.used>r.max)||c.pact.used>c.pact.max||c.resources.some(r=>r.used>r.max)||c.classes.some(r=>r.used>r.level);
 if(invalid){for(const p of op.changed)p.get()[p.key]=structuredClone(p.after);state.undo=null;render();toast("Отмена недоступна: изменились текущие ограничения здоровья или ресурсов.");return;}
 // Editing the current character remains independent; a log entry is never rolled back.
 M.syncConcentration(c);state.undo=null;save(c);render();toast("Отменено: "+op.label);
}
function clearLoadoutDrafts(){state.prepSetForm=null;state.prepSetPending=null;state.equipmentDraft=null;state.equipmentPending=null;}
function clearCharacterDialogs(){
 closeSheetSearch();state.recoveryDialog=null;
 cancelPendingCast("Персонаж изменился. Применение отменено.");state.acDraft=null;state.effectsDraft=null;clearLoadoutDrafts();state.resolveLSS=null;state.picker={cls:"",sub:"",q:"",max:9};state.detailToken=null;
 if(modal.open)modal.close();modalBody.innerHTML="";
 if(spellDetail?.open)spellDetail.close();
 // The auxiliary editors are character-specific as well: discard unsaved drafts.
 for(const box of document.querySelectorAll?.("dialog.sheet-rich-dialog, dialog.action-step-dialog")||[]){if(box.open&&typeof box.close==="function")box.close();box.remove();}
}
async function deleteCharacter(c){
 if(!confirm("Удалить лист «"+c.name+"» из этого браузера?"))return;
 const snapshot=structuredClone(c),seq=state.journalSequence;
 if(state.db){
  try{
   const result=await queueStorage(()=>S.compareWrite(state.db,snapshot,state.revisions.get(c.id)??null,draftKey(c.id),true));
   if(!result.ok){markConflict(c.id,result);if(!state.pendingWrites.has(c.id)&&state.journalSequence===seq)state.unsaved.delete(c.id);
    // Explicit deletion conflict preserved this exact pre-delete snapshot.
    ackJournal({sourceId:c.id,sequence:seq});syncStorageUI();
    toast("Удаление отменено: в другой вкладке сохранена другая версия. Откройте восстановление данных.");return;}
   state.revisions.set(c.id,result.revision);state.stale.delete(c.id);state.conflicts.delete(c.id);if(!state.pendingWrites.has(c.id))state.unsaved.delete(c.id);
   ackJournal({sourceId:c.id,sequence:seq});broadcast([c.id],true);
  }catch{storageFailed(c,snapshot);toast("Удаление не выполнено. Сохранённая запись не изменена.");return;}
 }else if(state.revisions.has(c.id)){toast("Хранилище недоступно. Сохранённый лист не удалён.");return;}
 else {state.unsaved.delete(c.id);ackJournal({sourceId:c.id,sequence:seq});}
 state.chars=state.chars.filter(x=>x.id!==c.id);
 const next=state.active===c.id?(state.chars[0]?.id||null):state.active;
 if(state.active!==next){clearRollToasts();state.undo=null;clearCharacterDialogs();}
 state.active=next;localSet(ACTIVE_KEY,state.active||"");render();syncStorageUI();
}
function switchChar(id){if(!state.chars.some(c=>c.id===id))return;if(state.active!==id){clearRollToasts();state.undo=null;clearCharacterDialogs();}state.active=id;state.useInspiration=false;state.context={};localSet(ACTIVE_KEY,id);state.view="sheet";render();}
function newChar(){const c=M.blank();state.chars.push(c);switchChar(c.id);save(c);}
function button(label,action,extra="",klass=""){return '<button type="button" class="'+klass+'" data-action="'+action+'" '+extra+'>'+E(label)+'</button>';}
const path=(key)=>'data-path="'+key+'"';
function input(key,val,type="text",extra=""){return '<input type="'+type+'" '+path(key)+' value="'+attr(val)+'" '+extra+'>';}
function field(label,key,val,type="text",extra=""){return '<label class="field"><span>'+E(label)+'</span>'+input(key,val,type,'aria-label="'+attr(label)+'" '+extra)+'</label>';}
function numField(label,key,val,min,max){return field(label,key,val,"number",'min="'+min+'" max="'+max+'" data-number');}
function select(key,value,options,label=""){return '<select '+path(key)+' aria-label="'+E(label||key)+'">'+options.map(([v,t])=>'<option value="'+attr(v)+'"'+(String(value)===String(v)?" selected":"")+'>'+E(t)+'</option>').join("")+'</select>';}
function check(key,value,label){return '<label class="check"><input type="checkbox" '+path(key)+(value?' checked':'')+'>'+E(label)+'</label>';}
function area(label,key,value,rows=4){return '<label class="field textarea"><span>'+E(label)+'</span><textarea rows="'+rows+'" '+path(key)+' aria-label="'+attr(label)+'">'+E(value)+'</textarea></label>';}
function rollBtn(label,key,value,extra=""){return button(M.signed(value),"roll",'data-roll="'+key+'" aria-label="'+attr(label+": "+M.signed(value))+'" '+extra,'roll-chip');}
function metric(label,value,key,extra=""){return '<div class="metric"><span>'+E(label)+'</span><strong data-derived="'+key+'">'+E(value)+'</strong>'+extra+'</div>';}
function playHudContent(c){
 const fav=(c.favorites||[]).filter(f=>f.kind==="resource").map(f=>c.resources.find(r=>r.uid===f.ref)).filter(Boolean);
 const pinned=(fav.length?fav:c.resources).slice(0,2), hp=c.hp.current+"/"+M.effectiveMaxHP(c)+(c.hp.temp?" (+"+c.hp.temp+")":""),con=concentrationLabel(c);
 const chip=(cls,label,title,value)=>'<span class="play-hud-chip '+cls+'" title="'+attr(title)+': '+attr(value)+'"><span>'+E(label)+'</span><b>'+E(value)+'</b></span>';
 return '<div id="play-hud-values" class="play-hud-values"'+(c.playHudHidden?' hidden':'')+'>'+chip("hud-hp","Хиты","Хиты",hp)+chip("hud-ac","КД","Класс защиты",M.armorClass(c).total)+chip("hud-con","Конц.","Концентрация",con)+(pinned.length?'<div class="hud-resources" aria-label="Ключевые ресурсы">'+pinned.map(r=>chip("hud-resource",r.name,r.name,Math.max(0,r.max-r.used)+"/"+r.max)).join("")+'</div>':'')+'</div>'+button(c.playHudHidden?"Показать игровую панель":"Скрыть","play-hud-toggle",'aria-controls="play-hud-values" aria-expanded="'+(!c.playHudHidden)+'" aria-label="'+(c.playHudHidden?"Показать":"Скрыть")+' игровую панель"',"quiet hud-toggle");
}
function playHud(c){return '<aside data-play-hud aria-label="Игровая панель" class="play-hud no-print'+(c.playHudHidden?' is-closed':'')+'">'+playHudContent(c)+'</aside>';}
function refreshPlayHud(c){
 const n=app.querySelector("[data-play-hud]");if(!n)return;
 const html=playHudContent(c);if(n.dataset.cachedHud!==html){n.innerHTML=html;n.dataset.cachedHud=html;n.classList.toggle("is-closed",!!c.playHudHidden);}
}
function displayDerived(c){
 for(const el of app.querySelectorAll("[data-score]")){const k=el.dataset.score;el.textContent=M.score(c,k)===c.scores[k]?"":"Итог "+M.score(c,k);}
 syncRestControls(c);refreshPlayHud(c);refreshClassResources(c);for(const node of app.querySelectorAll("[data-derived]")){const k=node.dataset.derived,[kind,id]=k.split(":");let val;switch(kind){case"armor":val=M.armorClass(c).total;break;case"pb":val=M.signed(M.pb(c));break;case"level":val=M.level(c);break;case"mod":val=M.signed(M.mod(c,id));break;case"save":val=M.signed(M.save(c,id));break;case"skill":val=M.signed(M.skill(c,id));break;case"attack":val=M.signed(M.attack(c,c.attacks[+id]));break;case"damage":val=c.attacks[+id].damage+(M.damageBonus(c,c.attacks[+id])?M.signed(M.damageBonus(c,c.attacks[+id])):"");break;case"initiative":val=M.signed(M.initiative(c));break;case"passive":val=M.passive(c);break;case"magicAttack":val=M.magicAttack(c,c.classes[+id]);val=val===null?"—":M.signed(val);break;case"magicDC":val=M.magicDC(c,c.classes[+id])??"—";break;case"effectiveSpeed":val=M.effectiveSpeed(c);break;case"hp":val=c.hp.current+" / "+M.effectiveMaxHP(c);break;case"availableDice":val=c.classes[+id].level-c.classes[+id].used;break;case"slot":val=c.slots[+id].max-c.slots[+id].used;break;case"slotmax":val=" / "+c.slots[+id].max;break;case"pact":val=c.pact.max-c.pact.used;break;case"res":val=c.resources[+id].max-c.resources[+id].used;break;default:continue;}node.textContent=val;if(node.matches("button[data-roll]"))node.title=node.getAttribute("aria-label")?.split(":")[0]+": "+val;}
for(const node of app.querySelectorAll("[data-paper-name]"))node.textContent=c.name||"Без имени";const bar=app.querySelector(".health-fill");if(bar)bar.style.width=(100*c.hp.current/M.effectiveMaxHP(c))+"%";const char=app.querySelector("[data-current-name]");if(char)char.textContent=c.name||"Без имени";const roster=app.querySelector('[data-select="'+CSS.escape(c.id)+'"]');if(roster)roster.querySelector("strong").textContent=c.name||"Без имени"; }
function nav(){return '<aside class="roster no-print"><div class="roster-head"><h2>Мои персонажи</h2>'+button("+ Создать","new","","primary")+'</div><div class="roster-list">'+state.chars.map(c=>'<button class="character-card '+(c.id===state.active?"selected":"")+'" type="button" data-select="'+attr(c.id)+'">'+(c.portrait?'<img alt="" src="'+attr(c.portrait)+'">':'<span class="avatar">'+E((c.name||"?").slice(0,1).toUpperCase())+'</span>')+'<span><strong>'+E(c.name)+'</strong><small>'+E(c.classes.map(x=>x.name).filter(Boolean).join(" / ")||"Класс не выбран")+' · '+M.level(c)+' ур.</small></span></button>').join("")+'</div><div class="roster-bottom">'+button("Импорт JSON","import")+'<details class="roster-backup"><summary>Резервная копия персонажей</summary>'+button("Экспорт всех листов","backup")+button("Восстановить из копии","restore-backup")+button("Восстановление данных","storage-recovery")+'<p class="tiny muted">Пакетный импорт добавляет отдельные копии; существующие листы не заменяются.</p></details><p class="muted">Листы остаются в этом браузере. Для переноса используйте JSON.</p></div></aside>';}
function layout(){const warning=storageWarning();return '<div class="workspace">'+nav()+'<div class="sheet-main"><div class="storage-alert no-print" id="storage-alert" role="status"'+(warning?'':' hidden')+'><span data-storage-message>'+E(warning)+'</span>'+button("Восстановление данных","storage-recovery")+'</div><section id="sheet-content"></section></div></div><div id="print-sheet" class="print-only"></div>';}
// Search is a view over the active character, never a global catalogue or saved index.
// Discard references on close/character change; build once per opening, not per keystroke.
let sheetSearch=null;
const searchBox=document.querySelector("#character-search");
function closeSheetSearch(){
 sheetSearch=null;
 if(searchBox?.open)searchBox.close();
 if(searchBox)searchBox.replaceChildren();
}
function searchNorm(s){return String(s??"").normalize("NFKC").toLowerCase().replace(/ё/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim();}
function searchEntries(c){
 const rows=[],catalog=new Map(state.catalog.map(s=>[s.id,s]));
 const put=(group,name,view,at,detail="",other="",context="")=>{
  if(!name||!String(name).trim())return;
  rows.push({group,name,view,at,detail,context,words:searchNorm(name+" "+other),title:searchNorm(name)});
 };
 const byPath=k=>'[data-path="'+k+'"]', byKey=(k,v)=>'['+k+'="'+CSS.escape(String(v))+'"]';
 // Old and current sheets store equipment, feats and manual abilities as free text.
 for(const [key,group] of [["inventory","Снаряжение"],["features","Способности"],["feats","Черты"]]){
   for(const hit of String(c[key]||"").matchAll(/[^\r\n]+/g)){
    const line=hit[0].trim();if(line)put(group,line,"sheet",{selector:byPath(key),line:true},line);
   }
 }
 c.classes.forEach((cls,i)=>availableClassFeatures(c,cls,i).forEach(f=>put("Способности класса",f.name,"sheet",{selector:byKey("data-feature-id",f.key)},f.summary,[f.f.name_en,...(Array.isArray(f.f.aliases)?f.f.aliases:[])].filter(Boolean).join(" "),f.sourceLabel)));
 for(const [i,s] of c.spells.entries()){
  const meta=catalog.get(s.id),name=meta?.name||s.name;
  put("Заклинания",name,"spells",{selector:byKey("data-search-spell",i)},s.notes||"",[s.name,s.id,...(Array.isArray(meta?.aliases)?meta.aliases:[])].join(" "),[s.className,s.level?s.level+" ур.":"Заговор"].filter(Boolean).join(" · "));
 }
 for(const [i,s] of (c.unresolvedSpells||[]).entries())put("Несопоставленные заклинания",s.name||s.id,"spells",{selector:byKey("data-search-unresolved",i)},"Нет подтверждённого совпадения в справочнике.",s.id);
 c.attacks.forEach((a,i)=>put("Атаки",a.name,"sheet",{selector:byPath("attacks."+i+".name"),parent:".attack-card"},a.notes||"",a.type,a.damage));
 c.resources.forEach((r,i)=>put("Способности и ресурсы",r.name,"sheet",{selector:byPath("resources."+i+".name"),parent:".resource-row"},r.notes||"","",(r.max-r.used)+" / "+r.max));
 for(const p of c.alchemyProducts||[])put("Зелья и смеси",p.name,"alchemy",{selector:byKey("data-product-id",p.id)},[p.effect,p.recipe].filter(Boolean).join("\n"),"",p.quantity+" шт.");
 for(const r of c.alchemyRecipes||[])put("Рецепты",r.name,"alchemy",{selector:byKey("data-recipe-id",r.id),recipe:r.id},()=>[...(r.effects||[]).map(x=>x.description),...(r.items||[]).map(x=>x.name+" × "+x.quantity)].filter(Boolean).join("\n"),"",r.favorite?"Избранный рецепт":"Записанный рецепт");
 for(const x of c.alchemyInventory||[])put("Ингредиенты",x.name,"alchemy",{selector:byKey("data-ingredient-id",x.id)},x.description||"",Array.isArray(x.aliases)?x.aliases.join(" "):"",x.quantity+" шт.");
 return rows;
}
function drawSearch(){
 const session=sheetSearch;if(!session||!searchBox.open||active()!==session.c)return;
 const q=searchNorm(session.input.value),words=q.split(" "),cap=session.limit;
 const score=r=>r.title===q?0:r.title.startsWith(q)?1:r.title.includes(q)?2:3;
 session.results=q?session.entries.filter(r=>words.every(w=>r.words.includes(w))).sort((a,b)=>score(a)-score(b)):[];
 const shown=session.results.slice(0,cap),groups=new Map();
 shown.forEach((r,i)=>{if(!groups.has(r.group))groups.set(r.group,[]);groups.get(r.group).push([r,i]);});
 session.status.textContent=!q?"Введите название или его часть.":!shown.length?"Ничего не найдено у этого персонажа.":"Найдено: "+session.results.length+(shown.length<session.results.length?" · показано "+shown.length:"");
 session.list.innerHTML=[...groups].map(([group,entries])=>'<section><h3>'+E(group)+'</h3>'+entries.map(([r,i])=>'<button type="button" class="search-hit" data-search-hit="'+i+'"><b>'+E(r.name.length>200?r.name.slice(0,198)+"…":r.name)+'</b>'+(r.context?'<small>'+E(r.context)+'</small>':"")+'</button>').join("")+'</section>').join("")+(shown.length<session.results.length?'<button type="button" data-search-more>Показать ещё</button>':"");
}
function openSheetSearch(c){
 if(!searchBox)return;
 closeSheetSearch();
 searchBox.innerHTML='<header class="modal-head"><h2 id="character-search-title">Поиск по персонажу</h2><button type="button" data-search-close aria-label="Закрыть поиск">×</button></header><label class="field"><span>Поиск в листе «'+E(c.name)+'»</span><input type="search" maxlength="160" placeholder="Например: лечение" autocomplete="off"></label><p class="tiny muted" role="status"></p><div class="search-hits"></div>';
 const s=sheetSearch={c,entries:searchEntries(c),results:[],limit:30,input:searchBox.querySelector("input"),status:searchBox.querySelector("[role=status]"),list:searchBox.querySelector(".search-hits")};
 searchBox.showModal();s.input.focus();drawSearch();
 Promise.all([state.catalogPromise,ensureFeatureCatalog()]).then(()=>{
  if(sheetSearch!==s||active()!==c||!searchBox.open||s.preview)return;
  // Late catalogue names can reorder the matches. Keep the chosen *entry*,
  // not its former list index, when replacing the result buttons.
  const prev=document.activeElement,wasMore=prev?.hasAttribute("data-search-more");
  const keep=prev?.hasAttribute("data-search-hit")?s.results[Number(prev.dataset.searchHit)]:null;
  s.entries=searchEntries(c);drawSearch();
  if(keep){
   const index=s.results.findIndex(r=>r.group===keep.group&&r.at.selector===keep.at.selector&&(!keep.at.line||r.name===keep.name));
   if(index>=s.limit){s.limit=Math.ceil((index+1)/30)*30;drawSearch();}
   (s.list.querySelector('[data-search-hit="'+index+'"]')||s.input).focus();
  }else if(wasMore)(s.list.querySelector("[data-search-more]")||s.input).focus();
 });
}
function searchPreview(s,r){
 s.preview=true;s.status.textContent=r.group;s.list.innerHTML='<article class="search-preview"><h3 tabindex="-1">'+E(r.name)+'</h3><p>'+E(r.context)+'</p><p>'+E((typeof r.detail==="function"?r.detail():r.detail)||r.name)+'</p><button type="button" data-search-back>К результатам</button></article>';
 s.list.querySelector("h3").focus();
}
function selectSearchResult(i){
 const s=sheetSearch,r=s?.results[i];if(!r||active()!==s.c)return;
 if(state.view!==r.view){state.view=r.view;render();}
 const at=r.at;
 let node=app.querySelector(at.selector);
 if(!node&&at.recipe&&window.AlloriaAlchemy?.revealRecipe?.(app,at.recipe))node=app.querySelector(at.selector);
 if(node&&r.view==="sheet")window.AlloriaSheetLayout?.reveal?.(app,node);
 let dest=node&&at.parent?node.closest(at.parent):node;
 // A filtered/paginated recipe or a mobile folded block still has an exact,
 // read-only card. Never toggle the player's saved layout, filters, or preparation.
 if(!dest||dest.closest(".sheet-folded")){searchPreview(s,r);return;}
 for(let n=dest;n&&n!==app;n=n.parentElement)if(n.tagName==="DETAILS")n.open=true;
 if(dest.hidden)dest=dest.closest("label")?.querySelector(".rich-preview:not([hidden])")||dest;
 if(!dest.getClientRects().length){searchPreview(s,r);return;}
 closeSheetSearch();
 if(dest.tagName==="DETAILS")dest=dest.querySelector(":scope > summary")||dest;
 if(at.line){
  // Preserve actual caret and input value; viewing a result must not summon the soft keyboard.
  // Read the exact line in a non-editing card. This also handles long multi-line inventory.
  const textCard=document.createElement("aside");textCard.className="search-location";textCard.tabIndex=-1;
  textCard.textContent=r.name;
  app.querySelector(".search-location")?.remove();(node.closest("label")||node).before(textCard);dest=textCard;
 }
 if(!dest.matches("a,button,summary,input,textarea,select,[tabindex]"))dest.tabIndex=-1;
 dest.focus({preventScroll:true});dest.scrollIntoView({block:"center"});dest.classList.add("search-located");setTimeout(()=>dest.classList.remove("search-located"),2300);
}
searchBox?.addEventListener("input",e=>{if(sheetSearch&&e.target===sheetSearch.input){sheetSearch.preview=false;sheetSearch.limit=30;drawSearch();}});
searchBox?.addEventListener("keydown",e=>{
 const s=sheetSearch;if(!s||e.isComposing)return;
 // Search inputs may otherwise swallow Escape to clear their text before the dialog sees it.
 if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeSheetSearch();return;}
 if(s.preview)return;
 const hits=[...s.list.querySelectorAll("[data-search-hit]")],index=hits.indexOf(e.target);
 if(e.target!==s.input&&index===-1)return;
 if(e.key==="ArrowDown"&&hits.length){e.preventDefault();hits[Math.min(index+1,hits.length-1)].focus();}
 if(e.key==="ArrowUp"&&index>=0){e.preventDefault();(hits[index-1]||s.input).focus();}
 if(e.key==="Enter"&&e.target===s.input&&hits.length){e.preventDefault();selectSearchResult(+hits[0].dataset.searchHit);}
});
searchBox?.addEventListener("click",e=>{
 const b=e.target.closest("button"),s=sheetSearch;if(!b||!s)return;
 if(b.hasAttribute("data-search-hit"))selectSearchResult(+b.dataset.searchHit);
 else if(b.hasAttribute("data-search-more")){const first=s.limit;s.limit+=30;drawSearch();s.list.querySelector('[data-search-hit="'+first+'"]')?.focus();}
 else if(b.hasAttribute("data-search-back")){s.preview=false;drawSearch();s.input.focus();}
 else if(b.hasAttribute("data-search-close"))closeSheetSearch();
});
searchBox?.addEventListener("close",()=>{if(!searchBox.open){sheetSearch=null;searchBox.replaceChildren();if(!document.activeElement||document.activeElement===document.body)app.querySelector('[data-action="character-search"]')?.focus({preventScroll:true});}});

function header(c){return '<div class="sheet-heading"><div><p class="eyebrow">ЛИСТ ПЕРСОНАЖА</p><h1 data-current-name>'+E(c.name)+'</h1><p class="muted" data-class-summary>'+E(c.classes.map(x=>(x.name||"Класс")+" "+x.level).join(" / "))+'</p></div><div class="header-actions"><span id="save-state" class="'+(storageWarning()?"warning":"")+'">'+E(activeStatus(c))+'</span>'+button("Поиск по листу","character-search",'aria-haspopup="dialog" aria-controls="character-search"')+button("Экспорт JSON","export")+undoButton(c)+button("Печать / PDF","print","","primary")+button("Удалить","delete","","danger")+'</div></div><div class="sheet-tabs no-print" role="group" aria-label="Режим листа">'+[["sheet","Персонаж"],["combat","Боевой режим"],["spells","Заклинания"],["alchemy","Травы и Алхимия"],["harvest","Разделка чудовищ"],["actions","Карта действий"],["classic","Классический лист"]].map(([v,n])=>button(n,"view",'data-view="'+v+'" aria-pressed="'+(state.view===v)+'"',state.view===v?"active":"")).join("")+'</div>';}
// The generated catalog contains only the audience-filtered site. These read-only
// suggestions never write resources, attacks, proficiency, notes or saved features.
const featureNorm=v=>M.norm(v).replace(/[‐‑‒–—−]/g,"-").replace(/\s+/g," ");
function exactFeatureMatch(rows,name){
 const k=featureNorm(name);if(!k)return {row:null,ambiguous:false};
 const result=rows.filter(x=>[x.name,x.id,...(Array.isArray(x.aliases)?x.aliases:[])].some(v=>featureNorm(v)===k));
 return {row:result.length===1?result[0]:null,ambiguous:result.length>1};
}
function classNames(){return [...new Set([...M.classes,...state.catalog.flatMap(x=>x.profiles.flatMap(p=>p.base_classes||[])),...state.featureCatalog.map(x=>x.name).filter(Boolean)])].sort((a,b)=>a.localeCompare(b,"ru"));}
function classOptions(names,name){const exact=exactFeatureMatch(state.featureCatalog,name).row,selected=exact?.name||name;return names.map(n=>'<option value="'+attr(n)+'" '+(n===selected?"selected":"")+'>'+E(n)+'</option>').join("");}
function featureClass(row,edition){const match=exactFeatureMatch(state.featureCatalog,row.name),profile=match.row?.editions?.find(p=>p.edition===edition)||null;return {...match,profile};}
function subclassOptions(c,row){const profile=featureClass(row,c.edition).profile;return (profile?.subclasses||[]).map(x=>'<option value="'+attr(x.name)+'"></option>').join("");}
function subclassInput(c,row,i){return field("Подкласс","classes."+i+".subclass",row.subclass,"text",'list="class-subclasses-'+i+'" placeholder="Выберите или введите"')+'<datalist id="class-subclasses-'+i+'">'+subclassOptions(c,row)+'</datalist>';}
function featureHref(href){
 // Generator emits percent-encoded site-relative links with anchors only. Unsafe
 // URL schemes or network-path references from malformed data are not displayed.
 return typeof href==="string"&&/^\.\.\/(?!\/)[^\\<>\u0000-\u0020]+$/.test(href)?href:null;
}

let classLookup=null,classLookupEdition="",classLookupCatalog=null;
function featureEdit(c,id){return (c.classJournal||[]).find(x=>x.id===id)||{};}
function eligibleFeature(c,id){const rows=c.classes.flatMap((r,i)=>availableClassFeatures(c,r,i)).filter(x=>x.id===id);return rows.length&&rows.every(x=>x.className===rows[0].className&&x.subclassName===rows[0].subclassName&&x.level===rows[0].level)?rows[0]:null;}
function syncClassRules(c){
 if(state.featureState!=="ready"){M.syncOfflineResources(c);return;}
 let lookup=null;if(state.catalogState==="ready"){if(!classLookup||classLookupEdition!==c.edition||classLookupCatalog!==state.catalog){classLookup=M.grantSpellLookup(state.catalog,c.edition);classLookupEdition=c.edition;classLookupCatalog=state.catalog;}lookup=classLookup;}
 const all=c.classes.flatMap((r,i)=>availableClassFeatures(c,r,i).map(e=>({...e,ownerLevel:r.level,ownerSubclass:r.subclass})));
 const unique=new Map(),bad=new Set();for(const e of all){const p=unique.get(e.id);if(!p)unique.set(e.id,e);else if(p.className!==e.className||p.subclassName!==e.subclassName||p.level!==e.level||p.f.name!==e.f.name)bad.add(e.id);else if(p.ownerLevel<e.ownerLevel)unique.set(e.id,e);}
 M.classMechanics(c,[...unique.values()].filter(e=>!bad.has(e.id)),lookup);
}
// The asynchronous catalogs can arrive after the user's class edit was
// already saved. Persist the derived snapshots that genuinely changed, even
// if the player now closes the sheet without spending or editing anything.
// Other tabs' conflict protection remains the same as for an explicit edit.
function syncLoadedClassRules(c){
 const beforeResources=JSON.stringify(c.classResourceEvidence||[]),beforeSpells=JSON.stringify(c.spells.filter(s=>s.autoClass));
 syncClassRules(c);
 if(state.featureState==="ready"&&(beforeResources!==JSON.stringify(c.classResourceEvidence||[])||beforeSpells!==JSON.stringify(c.spells.filter(s=>s.autoClass)))&&!state.stale.has(c.id)&&!state.conflicts.has(c.id))save(c);
}
function featureEditor(c,id){
 const e=eligibleFeature(c,id);if(!e)return;const f=e.f,d=featureEdit(c,id),disclose=(d.title!==undefined||d.text!==undefined)?button("Вернуть исходный текст","class-feature-reset",'data-id="'+attr(id)+'"',"quiet"):"";
 modalBody.innerHTML='<div class="modal-head"><h2>Особенность класса</h2>'+button("×","close-modal",'aria-label="Закрыть"',"icon-button")+'</div><label class="field"><span>Название для этого героя</span><input id="cf-title" value="'+attr(d.title??f.name)+'"></label><label class="field"><span>Описание для этого героя</span><textarea rows="9" id="cf-text">'+E(d.text??f.summary??"")+'</textarea></label><p class="tiny muted">Правка текста не меняет правила расчёта. Исходник можно вернуть.</p>'+button("Сохранить","class-feature-save",'data-id="'+attr(id)+'"',"primary")+disclose+button("Отмена","close-modal");
 if(!modal.open)modal.showModal();
}
function classChoiceDialog(c,id,choiceId){
 const f=eligibleFeature(c,id)?.f,def=f?.choices?.find(x=>x.id===choiceId);if(!def||featureEdit(c,id).hidden)return;
 const ids=featureEdit(c,id).choices?.find(x=>x[0]===choiceId)?.[1]||[];
 modalBody.innerHTML='<div class="modal-head"><h2>'+E(def.label)+'</h2>'+button("×","close-modal",'aria-label="Закрыть"',"icon-button")+'</div><p>Выберите '+(def.min===def.max?E(def.min):E(def.min)+'–'+E(def.max))+'. Лист изменится только после подтверждения.</p>'+def.options.map(o=>'<label class="check"><input name="class-choice" type="'+(def.max===1?'radio':'checkbox')+'" value="'+attr(o.id)+'" '+(ids.includes(o.id)?'checked':'')+'>'+E(o.label)+'</label>').join("")+button("Применить выбор","class-choice-apply",'data-id="'+attr(id)+'" data-choice="'+attr(choiceId)+'"',"primary")+button("Снять выбор","class-choice-clear",'data-id="'+attr(id)+'" data-choice="'+attr(choiceId)+'"',"quiet")+button("Отмена","close-modal");
 if(!modal.open)modal.showModal();
}
function grantSpellInfo(c){
 const result=M.classResult(c),rows=result.special||[];
 if(!rows.length&&!result.unresolved.length)return "";
 return '<div class="class-spell-access"><h3>Заклинания от особенностей</h3>'+rows.map(g=>'<p><strong>'+spellName(g.spell,c)+'</strong> · '+E(g.source)+'<br><small>Особое применение, не входит в число подготовленных. '+E(g.note||"Стоимость и ограничения указаны в особенности.")+'</small> '+(g.castCosts?button("Применить особенность","class-special",'data-id="'+attr(g.featureId)+'" data-grant="'+attr(g.id)+'"',"quiet"):"")+'</p>').join("")+result.unresolved.map(g=>'<p class="muted">'+E(g.spellName)+' · '+E(g.source)+' (не удалось добавить однозначную карточку)</p>').join("")+'</div>';
}
function featureRuleControls(c,f){
 const d=featureEdit(c,f.id),r=M.classResult(c).grants.filter(g=>g.featureId===f.id),id=' data-id="'+attr(f.id)+'"';
 if(d.manual)return '<p class="tiny">Механика учтена вами вручную.</p>'+button("Включить авторасчёт","class-feature-auto",id,"quiet");
 return (f.grants?.length||f.choices?.length?button("Учитывать вручную","class-feature-manual",id,"quiet"):"")+(f.choices||[]).map(def=>{const selected=d.choices?.find(a=>a[0]===def.id)?.[1]||[];return '<p>'+button(def.label||"Выбор особенности","class-feature-choice",id+' data-choice="'+attr(def.id)+'"',"quiet")+' <small>'+E(def.options.filter(o=>selected.includes(o.id)).map(o=>o.label).join(", ")||"Не выбрано")+'</small></p>';}).join("")+r.map(g=>{const gid=id+' data-grant="'+attr(g.id)+'"';
 if(g.kind==="resource"&&M.classResourceMax(g,c)!=null)return classResourceRow(c,g,true);
 if(g.kind==="cantripChoice"){const pick=d.choices?.find(a=>a[0]==="cantrip:"+g.id)?.[1]?.[0],name=state.catalog.find(x=>x.id===pick)?.name||"Не выбран";return '<p>'+button("Выбрать заговор","class-cantrip",gid,"quiet")+' <small>'+E(name)+'</small></p>';}
 if(g.kind==="proficiency")return '<p>Владение: '+E(g.name)+'</p>';if(g.kind==="action")return '<p>'+E(g.name)+(g.note?' · '+E(g.note):'')+'</p>';if(g.kind==="spell")return '<p class="tiny">'+E(g.spellName)+' · '+E(({alwaysPrepared:"всегда подготовлено",specialAccess:"особый способ применения",known:"дополнительно известно",cantrip:"заговор"})[g.mode]||"из особенности")+'</p>';return "";}).join("");
}

function availableClassFeatures(c,row,i){
 const {row:cls,profile}=featureClass(row,c.edition);if(!cls||!profile)return [];
 const sub=exactFeatureMatch(Array.isArray(profile.subclasses)?profile.subclasses:[],row.subclass).row,entries=[];
 const origin={homebrew:"хоумбрю",ua:"UA / тестовый материал",setting:"материал сеттинга"};
 const collect=(items,source,scope,subclassName="")=>{for(const f of Array.isArray(items)?items:[])if(f&&typeof f.id==="string"&&f.id&&typeof f.name==="string"&&Number.isInteger(f.level)&&f.level>=1&&f.level<=row.level)entries.push({f,source,key:i+":"+scope+":"+f.id,id:f.id,name:featureEdit(c,f.id).title??f.name,label:featureEdit(c,f.id).title??f.name,level:f.level,edition:c.edition,className:cls.name,subclassName,summary:featureEdit(c,f.id).text??f.summary??"",href:featureHref(f.href),sourceLabel:source+" · "+f.level+" ур. · D&D "+c.edition});};
 collect(profile.features,cls.name,"class");if(sub)collect(sub.features,sub.name+(origin[sub.origin]?" · "+origin[sub.origin]:""),"subclass",sub.name);
 return entries;
}
function featureAvailability(c){
 if(state.featureState!=="ready")return null;
 const result=new Map(),ambiguous=new Set();
 c.classes.forEach((row,i)=>{for(const f of availableClassFeatures(c,row,i)){
  if(featureEdit(c,f.id).hidden||ambiguous.has(f.id))continue;const prior=result.get(f.id),owner={name:row.name,subclass:f.subclassName?row.subclass:""};
  if(prior&&(prior.name!==f.name||prior.className!==f.className||prior.subclassName!==f.subclassName||prior.level!==f.level||prior.edition!==f.edition)){result.delete(f.id);ambiguous.add(f.id);}
  else if(!prior)result.set(f.id,{owners:[owner],id:f.id,name:f.name,label:f.label,level:f.level,edition:f.edition,className:f.className,subclassName:f.subclassName,summary:f.summary,href:f.href,source:f.sourceLabel,actionType:M.classResult(c).grants.find(g=>g.featureId===f.id&&g.kind==="action")?.actionType});
  else if(!prior.owners.some(x=>x.name===owner.name&&x.subclass===owner.subclass))prior.owners.push(owner);
 }});
 return [...result.values()];
}
function renderAutoFeature(f,row,source,edition,key,available){
 const c=active(),d=featureEdit(c,f.id),href=featureHref(f.href),target=' data-id="'+attr(f.id)+'"';if(d.hidden)return '';
 return '<details class="auto-feature-item" data-feature-id="'+attr(key)+'"><summary><span>'+E(d.title??f.name)+'</span> <small class="muted">'+f.level+' ур. · '+E(source)+'</small></summary><p class="auto-feature-description" style="white-space:pre-wrap;overflow-wrap:anywhere">'+E(d.text??(f.summary||"В доступном источнике нет текстового описания."))+'</p><p class="tiny muted">D&amp;D '+E(edition)+' · '+E(row.name)+(href?' · <a href="'+attr(href)+'" target="_blank" rel="noopener noreferrer">Источник ↗</a>':'')+'</p>'+featureRuleControls(c,f)+button("Редактировать","class-feature-edit",target,"quiet")+button("Скрыть","class-feature-hide",target,"quiet")+(available?button("В карту","feature-to-plan",'data-id="'+attr(f.id)+'" aria-label="Добавить в карту: '+attr(f.name)+'"',"quiet"):"")+'</details>';
}
function autoFeatureContents(c){
 if(!c.classes.some(x=>x.name.trim()))return '<h3>Автоматические способности класса</h3><p class="muted tiny">Выберите класс и уровень, чтобы увидеть его способности.</p>';
 if(["idle","loading"].includes(state.featureState))return '<h3>Автоматические способности класса</h3><p class="muted tiny">Загрузка справочника…</p>';
 if(state.featureState!=="ready")return '<h3>Автоматические способности класса</h3><p class="warning tiny">Справочник способностей не загрузился. Ручные записи не затронуты.</p>';
 const available=new Set((featureAvailability(c)||[]).map(f=>f.id));return '<h3>Автоматические способности класса</h3><p class="muted tiny">D&amp;D '+E(c.edition)+'. По уровню каждого класса. Особенности открываются по уровню; выбор остаётся за вами. Ручные записи сохраняются. Если бонус уже внесён вручную, откройте особенность и выберите «Учитывать вручную».</p>'+c.classes.map((row,i)=>{
  if(!row.name.trim())return "";
  const {row:cls,profile,ambiguous}=featureClass(row,c.edition);const title='<h4>'+E(row.name)+' · '+row.level+' ур.</h4>';
  if(!cls)return '<div class="auto-feature-class">'+title+'<p class="muted tiny">'+(ambiguous?"Название неоднозначно. Выберите точный класс из справочника.":"Для этого класса нет подтверждённых данных в справочнике. Используйте ручные умения.")+'</p></div>';
  if(!profile)return '<div class="auto-feature-class">'+title+'<p class="muted tiny">Для редакции '+E(c.edition)+' нет подтверждённых данных. Другая редакция не подставляется.</p></div>';
  const subclasses=Array.isArray(profile.subclasses)?profile.subclasses:[],sub=exactFeatureMatch(subclasses,row.subclass),entries=availableClassFeatures(c,row,i);
  const notices=[],origin={homebrew:"хоумбрю",ua:"UA / тестовый материал",setting:"материал сеттинга"};
  if(profile.coverage==="partial")notices.push("Справочник извлечён частично; не все способности могли быть представлены.");
  if(profile.coverage==="unavailable")notices.push("В данной редакции нет извлечённых базовых способностей класса.");
  if(cls.id?.startsWith("class-homebrew-"))notices.push("Сторонний или тестовый класс. Проверьте согласованные правила партии.");
  if((profile.excluded?.optional||0)+(profile.excluded?.foreign||0)>0)notices.push("Вариантные и дополнительные способности проверяются вручную по источнику.");
  if(sub.row){if(sub.row.coverage==="partial")notices.push("Справочник подкласса извлечён частично.");if(origin[sub.row.origin])notices.push("Подкласс: "+origin[sub.row.origin]+".");}
  entries.sort((a,b)=>a.f.level-b.f.level||a.f.name.localeCompare(b.f.name,"ru"));
  let hint="";if(row.subclass&&!sub.row)hint=sub.ambiguous?"Подкласс неоднозначен. Выберите точное название.":"Для этого подкласса в данной редакции нет подтверждённых данных.";
  else if(sub.row&&!sub.row.features?.length)hint="В источнике подкласса не найдены структурированные способности.";
  else if(!row.subclass&&subclasses.length)hint="Выберите подкласс, чтобы увидеть и его способности.";
  return '<div class="auto-feature-class">'+title+notices.map(x=>'<p class="muted tiny">'+E(x)+'</p>').join("")+(entries.length?'<div class="auto-feature-list">'+entries.map(({f,source,key})=>renderAutoFeature(f,row,source,c.edition,key,available.has(f.id))).join("")+'</div>':'<p class="muted tiny">В доступном источнике нет структурированных способностей для указанного уровня.</p>')+(hint?'<p class="muted tiny">'+E(hint)+'</p>':"")+'</div>';
 }).join("")+(()=>{const hidden=c.classes.flatMap((r,i)=>availableClassFeatures(c,r,i)).filter(x=>featureEdit(c,x.id).hidden);return hidden.length?'<details><summary>Скрытые особенности ('+hidden.length+')</summary>'+hidden.map(x=>button("Вернуть: "+x.name,"class-feature-restore",'data-id="'+attr(x.id)+'"',"quiet")).join("")+'</details>':"";})();
}
function autoClassFeatures(c){return '<div class="auto-class-features" data-auto-features>'+autoFeatureContents(c)+'</div>';}
function refreshClassFeatures(c){
 for(const host of app.querySelectorAll("[data-auto-features]")){
  // Preserve already expanded descriptions when the same ability is still available.
  const opened=new Set([...host.querySelectorAll("details[open][data-feature-id]")].map(x=>x.dataset.featureId));
  host.innerHTML=autoFeatureContents(c);
  for(const d of host.querySelectorAll("details[data-feature-id]"))if(opened.has(d.dataset.featureId))d.open=true;
 }
 c.classes.forEach((row,i)=>{const list=app.querySelector("#class-subclasses-"+i);if(list)list.innerHTML=subclassOptions(c,row);});
}
function refreshClassChoices(c){const names=classNames();for(const n of app.querySelectorAll("select[data-class-index]")){const row=c.classes[+n.dataset.classIndex];if(row)n.innerHTML='<option value="">Выбрать…</option>'+classOptions(names,row.name);}refreshClassFeatures(c);}
function identity(c){const names=classNames();return '<section class="panel identity"><div class="panel-title"><h2>Основные сведения</h2><span class="level-pill">Уровень <strong data-derived="level">'+M.level(c)+'</strong></span></div><div class="identity-grid"><div class="portrait-box">'+(c.portrait?'<img src="'+attr(c.portrait)+'" alt="Портрет персонажа">':'<div class="portrait-placeholder">◇</div>')+button(c.portrait?"Заменить портрет":"Добавить портрет","portrait")+(c.portrait?button("Удалить портрет","clear-portrait","","quiet"):"")+'</div><div class="identity-data">'+field("Имя","name",c.name)+'<label class="field"><span>Редакция правил</span>'+select("edition",c.edition,[["2014","D&D 2014"],["2024","D&D 2024"]],"Редакция правил")+'</label>'+field("Раса / вид","race",c.race)+field("Предыстория","background",c.background)+field("Мировоззрение","alignment",c.alignment)+numField("Опыт","xp",c.xp,0,999999999)+'<div class="classes"><h3>Классы и уровни</h3>'+c.classes.map((x,i)=>'<div class="class-row">'+classInput(x,i,names)+subclassInput(c,x,i)+numField("Уровень","classes."+i+".level",x.level,1,20-M.level(c)+x.level)+'<label class="field"><span>Кость хитов</span>'+select("classes."+i+".die",x.die,[6,8,10,12].map(n=>[n,"d"+n]),"Кость хитов")+'</label>'+button("×","remove-class",'data-index="'+i+'" '+(c.classes.length===1?"disabled":""),"icon-button danger")+'</div>').join("")+button("+ Добавить класс","add-class",M.level(c)>=20?"disabled":"","quiet")+'</div></div></div></section>';}
function classInput(x,i,names){return '<div class="class-choice"><label class="field"><span>Класс из справочника</span><select data-class-index="'+i+'" aria-label="Выбрать класс"><option value="">Выбрать…</option>'+classOptions(names,x.name)+'</select></label>'+field("Название / хоумбрю","classes."+i+".name",x.name)+'</div>';}
function rankControl(kind,key,rank,label){const names=["Нет владения","Владение","Компетенция"],hint=label+": "+names[rank]+". Нажмите для изменения.";return '<button type="button" class="rank-control rank-'+rank+'" data-action="rank" data-rank-kind="'+kind+'" data-rank-key="'+attr(key)+'" aria-label="'+attr(hint)+'" title="'+attr(hint)+'"><span aria-hidden="true"></span></button>';}
function effectiveBadge(c,k){
 return (c.optional.injuries||M.score(c,k)!==c.scores[k])?'<small data-score="'+k+'">'+(M.score(c,k)===c.scores[k]?"":"Итог "+M.score(c,k))+'</small>':"";
}
function quickAbilities(c){return '<section class="panel quick-abilities"><div class="panel-title"><h2>Характеристики</h2><div class="proficiency"><span>Бонус мастерства</span><strong data-derived="pb">'+M.signed(M.pb(c))+'</strong>'+numField("Поправка","pbBonus",c.pbBonus,-20,20)+'</div></div><div class="quick-abilities-grid">'+Object.entries(A).map(([k,label])=>'<div class="quick-ability"><div class="ability-title"><h3>'+E(label)+'</h3>'+effectiveBadge(c,k)+input("scores."+k,c.scores[k],"number",'min="1" max="30" aria-label="'+attr(label)+' значение" data-number')+'</div><button type="button" class="ability-roll" data-action="roll" data-roll="mod:'+k+'" data-derived="mod:'+k+'" aria-label="Проверка '+E(label)+'">'+M.signed(M.mod(c,k))+'</button></div>').join("")+'</div></section>';}
function abilities(c){return '<section class="panel ability-section"><div class="panel-title"><h2>Навыки и спасброски</h2></div><div class="abilities-grid">'+Object.entries(A).map(([k,label])=>'<div class="ability-card"><h3 class="skill-heading">'+E(label)+' '+rollBtn("Обычная проверка: "+label,"mod:"+k,M.mod(c,k),'data-derived="mod:'+k+'"')+'</h3><div class="skill-row save-row"><span>Спасбросок</span>'+rankControl("saves",k,M.classRank(c,"saveRank",k,c.saves[k].rank),"Спасбросок: "+label)+input("saves."+k+".bonus",c.saves[k].bonus,"number",'min="-50" max="50" data-number aria-label="Поправка спасброска '+E(label)+'" title="Ручная поправка"')+button(M.signed(M.save(c,k)),"roll",'data-roll="save:'+k+'" data-derived="save:'+k+'" aria-label="Бросок спасброска '+E(label)+'"',"roll-chip")+'</div>'+Object.entries(SK).filter(([,v])=>v[1]===k).sort((a,b)=>a[1][0].localeCompare(b[1][0],"ru")).map(([s,v])=>'<div class="skill-row"><span>'+E(v[0])+'</span>'+rankControl("skills",s,M.classRank(c,"skillRank",s,c.skills[s].rank),v[0])+input("skills."+s+".bonus",c.skills[s].bonus,"number",'min="-50" max="50" data-number aria-label="Поправка '+E(v[0])+'" title="Ручная поправка"')+button(M.signed(M.skill(c,s)),"roll",'data-roll="skill:'+s+'" data-derived="skill:'+s+'" aria-label="Бросок '+E(v[0])+'"',"roll-chip")+'</div>').join("")+'</div>').join("")+'</div></section>';}
function acPreview(c){
 const v=M.armorClass({...c,acEffects:state.acDraft});const out=modalBody.querySelector("[data-ac-preview]");if(!out)return;
 out.textContent="Исходный КД "+v.base+(v.loadoutName?" → комплект "+v.loadoutName+(v.loadoutBase!=null?" ("+v.loadoutBase+")":""):"")+" → база "+v.selectedBase+" → сумма бонусов "+M.signed(v.bonus)+(v.floor!=null?" → минимум "+v.floor:"")+" → итог "+v.total+
 (v.errors.length?". "+v.errors.map(x=>(x.name||"Эффект")+": "+x.message).join("; "):"");
}
function readAC(el){const row=state.acDraft?.[Number(el.dataset.acIndex)],k=el.dataset.acKey;if(!row||!["name","kind","formula","enabled"].includes(k))return;row[k]=k==="enabled"?el.checked:el.value;const c=active();if(c)acPreview(c);}
function editAC(c){
 modalBody.innerHTML='<div class="modal-head"><h2>Эффекты класса защиты</h2>'+button("×","close-modal",'aria-label="Закрыть без сохранения"',"icon-button")+'</div><p>Последняя включённая замена задаёт базу. Затем складываются бонусы и штрафы; из минимумов применяется наибольший.</p><p class="muted tiny">Формула: числа и модификаторы str, dex, con, int, wis, cha с + или −. Например: 13 + dex. Исходный КД не меняется.</p><div class="ac-effects">'+state.acDraft.map((x,i)=>{const bind=k=>' data-ac-index="'+i+'" data-ac-key="'+k+'"';return '<fieldset class="ac-effect-row"><legend>Эффект '+(i+1)+'</legend><label class="check"><input type="checkbox"'+bind("enabled")+(x.enabled?' checked':'')+'>Включён</label>'+(!M.acEffectAvailable(c,x)?'<small class="warning">Не учитывается в активном комплекте; ручной флаг сохранён.</small>':"")+'<label class="field"><span>Название</span><input'+bind("name")+' value="'+attr(x.name)+'" maxlength="160"></label><label class="field"><span>Тип</span><select'+bind("kind")+'>'+[["add","Бонус или штраф"],["set","Заменить базовый КД"],["min","Минимальный итоговый КД"]].map(([v,n])=>'<option value="'+v+'" '+(v===x.kind?"selected":"")+'>'+n+'</option>').join("")+'</select></label><label class="field"><span>Значение / формула</span><input'+bind("formula")+' value="'+attr(x.formula)+'" maxlength="120"></label>'+button("Удалить","ac-remove",'data-index="'+i+'"',"danger")+'</fieldset>';}).join("")+'</div>'+button("+ Эффект","ac-add")+'<p data-ac-preview role="status"></p><p data-ac-error role="alert"></p>'+button("Сохранить","ac-save","","primary")+button("Отмена","close-modal");acPreview(c);if(!modal.open)modal.showModal();
}
function equipmentSummary(c){
 const kit=M.activeLoadout(c),n=(c.equipmentLoadouts||[]).length,activeMissing=!!c.activeEquipmentLoadout&&!kit,v=kit?M.previewEquipmentLoadout(c,kit.id):null;
 return '<div class="equipment-loadouts">'+button("Комплекты снаряжения"+(n?" ("+n+")":""),"equipment-open")+(kit?'<small>Активный: <b>'+E(kit.name)+'</b>'+(v?.base!=null?' · база КД '+v.base:'')+'</small>':activeMissing?'<small class="warning">Сохранённый комплект недоступен; обычные настройки.</small>':'<small class="muted">Обычные настройки, без комплекта.</small>')+(v?.warnings?.length?'<small class="warning">Есть замечания к комплекту.</small>':"")+'</div>';
}
const equipmentDescription="Комплект — ручная настройка базы КД, доступных атак и связей с эффектами. Ничего о доспехах, владениях, оружии и предметах не определяется автоматически.";
function equipmentList(c){
 const kits=c.equipmentLoadouts||[],active=M.activeLoadout(c);
 modalBody.innerHTML='<div class="modal-head"><h2>Комплекты снаряжения</h2>'+button("×","close-modal",'aria-label="Закрыть"',"icon-button")+'</div><p>'+E(equipmentDescription)+'</p><p class="tiny muted">Базовый КД персонажа, список атак и ручные флаги эффектов сохраняются. Без выбранного комплекта действуют обычные настройки.</p>'+(c.activeEquipmentLoadout&&!active?'<p class="warning">Ранее выбранный комплект отсутствует или неоднозначен. Сейчас применяются обычные настройки.</p>':"")+'<div class="equipment-loadout-list">'+kits.map(k=>{
 const p=M.previewEquipmentLoadout(c,k.id);
 return '<article class="loadout-card"><h3>'+E(k.name)+(active?.id===k.id?' <small class="active">· Активный</small>':'')+'</h3><p class="tiny muted">'+(p.base!=null?'База КД: '+p.base:'Обычная база КД')+' · '+(k.restrictAttacks?'Ограничение атак: '+p.availableAttackUids.length:'Все атаки')+' · связанных эффектов: '+(k.acEffectIds.length+k.effectIds.length)+(p.warnings.length?' · есть замечания':'')+'</p><div class="loadout-actions">'+button(active?.id===k.id?"Предпросмотр":"Выбрать","equipment-preview",'data-id="'+attr(k.id)+'"',"primary")+button("Редактировать","equipment-edit",'data-id="'+attr(k.id)+'"')+button("Переименовать","equipment-rename",'data-id="'+attr(k.id)+'"')+button("Копировать","equipment-copy",'data-id="'+attr(k.id)+'"')+button("Удалить","equipment-delete",'data-id="'+attr(k.id)+'"',"danger")+'</div></article>';
 }).join("")+(!kits.length?'<p class="muted">Комплектов пока нет.</p>':'')+'</div>'+button("+ Создать комплект","equipment-create","","primary")+button("Без комплекта","equipment-preview",'data-id="" '+(!c.activeEquipmentLoadout?"disabled":""))+button("Закрыть","close-modal");if(!modal.open)modal.showModal();
}
function equipmentForm(c,mode,id=""){
 const kit=id?(c.equipmentLoadouts||[]).find(x=>x.id===id):null;if(id&&!kit)throw Error("Комплект не найден.");
 const edit=mode==="create"||mode==="edit",draft=kit?structuredClone(kit):{name:"",baseFormula:"",restrictAttacks:false,attackRefs:[],acEffectIds:[],effectIds:[]};
 if(mode==="copy")draft.name=(draft.name+" — копия").slice(0,100);
 state.equipmentDraft={mode,id,draft};
 const title={create:"Создать комплект",edit:"Редактировать комплект",rename:"Переименовать комплект",copy:"Скопировать комплект"}[mode];
 const listHTML=(key,rows,idKey,label)=>{
  const present=rows.filter(x=>x[idKey]).map(x=>[x[idKey],x.name||"Без названия"]),missing=draft[key].filter(ref=>!present.some(([v])=>v===ref)).map(ref=>[ref,"Недоступная ссылка: "+ref]);
  return '<details class="equipment-members"><summary>'+E(label)+' <span data-equipment-count="'+key+'">('+draft[key].length+' выбрано)</span></summary>'+[...present,...missing].map(([v,n])=>'<label class="check"><input type="checkbox" data-equipment-list="'+key+'" value="'+attr(v)+'" '+(draft[key].includes(v)?"checked":"")+'>'+E(n)+'</label>').join("")+(!present.length&&!missing.length?'<p class="muted tiny">Нет созданных записей.</p>':'')+'</details>';
 };
 modalBody.innerHTML='<div class="modal-head"><h2>'+E(title)+'</h2>'+button("×","equipment-open",'aria-label="Назад"',"icon-button")+'</div><label class="field"><span>Название комплекта</span><input id="equipment-name" data-equipment-key="name" maxlength="100" value="'+attr(draft.name)+'"></label>'+(edit?'<div class="equipment-edit-fields"><label class="field"><span>База КД комплекта (необязательно)</span><input id="equipment-base" data-equipment-key="baseFormula" maxlength="120" value="'+attr(draft.baseFormula)+'" placeholder="Например 17 или 13 + dex"></label><p class="tiny muted">Пусто = обычная база персонажа. Число или формула на модификаторах характеристик; прочие действующие поправки КД применяются отдельно.</p><label class="check"><input type="checkbox" data-equipment-key="restrictAttacks" '+(draft.restrictAttacks?"checked":"")+'>Ограничивать боевые атаки выбранным списком</label>'+listHTML("attackRefs",c.attacks,"uid","Атаки")+listHTML("acEffectIds",c.acEffects,"id","Эффекты КД")+listHTML("effectIds",c.effects||[],"id","Временные эффекты")+'<p class="tiny muted">Эффект, не связанный ни с одним комплектом, работает независимо. Связанный эффект учитывается только в выбранном комплекте, если он вручную включён и не истёк. Без комплекта ограничения не действуют.</p><p data-equipment-draft-preview role="status"></p>'+(mode==="edit"&&c.activeEquipmentLoadout===id?'<p class="warning">Редактируется активный комплект. Сохранение сразу изменит применяемую конфигурацию.</p>':"")+'</div>':'<p class="muted tiny">База, ограничения и связи сохраняются без изменений.</p>')+'<p data-equipment-error role="alert"></p>'+button("Сохранить","equipment-form-save","","primary")+button("Отмена","equipment-open");if(edit)refreshEquipmentDraft(c);if(!modal.open)modal.showModal();
}
function refreshEquipmentDraft(c){
 const draft=state.equipmentDraft?.draft,out=modalBody.querySelector("[data-equipment-draft-preview]");if(!draft||!out)return;const p=M.previewEquipmentLoadout(c,draft);
 out.textContent=(p.base!=null?"База КД: "+p.base:"Обычная база КД")+" · доступно атак: "+p.availableAttackUids.length+" · связей КД: "+draft.acEffectIds.length+" · связей эффектов: "+draft.effectIds.length+(p.warnings.length?" · "+p.warnings.join(" "):"");
}
function readEquipment(el){
 const draft=state.equipmentDraft?.draft,key=el.dataset.equipmentKey,list=el.dataset.equipmentList;if(!draft)return;
 if(["name","baseFormula","restrictAttacks"].includes(key))draft[key]=el.type==="checkbox"?el.checked:el.value;
 if(["attackRefs","acEffectIds","effectIds"].includes(list)){draft[list]=el.checked?[...new Set([...draft[list],el.value])]:draft[list].filter(v=>v!==el.value);const count=modalBody.querySelector('[data-equipment-count="'+list+'"]');if(count)count.textContent="("+draft[list].length+" выбрано)";}
 const c=active();if(c)refreshEquipmentDraft(c);
}
function equipmentFormSave(c){
 const form=state.equipmentDraft;if(!form||!modal.open)throw Error("Форма устарела.");const draft=form.draft,name=(modalBody.querySelector("#equipment-name")?.value??draft.name).trim();if(!name)throw Error("Укажите название.");
 if(form.mode==="rename")guardManagerResult(M.renameEquipmentLoadout(c,form.id,name));else if(form.mode==="copy")guardManagerResult(M.copyEquipmentLoadout(c,form.id,name));else guardManagerResult(M.saveEquipmentLoadout(c,name,draft,form.mode==="edit"?form.id:null));
 state.equipmentDraft=null;save(c);render();equipmentList(c);toast("Комплект сохранён.");
}
// Compare effective membership by identity rather than by label or index.
function diffMembers(before,after,key){
 const a=new Set(before.map(key)),b=new Set(after.map(key));
 return {plus:after.filter(x=>!a.has(key(x))),minus:before.filter(x=>!b.has(key(x)))};
}
function diffGroup(label,rows){
 if(!rows.length)return "";
 const items=a=>a.map(x=>'<li>'+E(x)+'</li>').join("");
 return '<div class="play-diff-group"><strong>'+E(label)+' ('+rows.length+')</strong><ul>'+items(rows.slice(0,3))+'</ul>'+(rows.length>3?'<details><summary>Ещё '+(rows.length-3)+'</summary><ul>'+items(rows.slice(3))+'</ul></details>':'')+'</div>';
}
function activeKitRows(c){
 const ac=new Set(M.armorClass(c).steps.filter(x=>x.applied).map(x=>x.id));
 return {attacks:c.attacks.filter(a=>M.attackAvailable(c,a)),ac:c.acEffects.filter(x=>ac.has(x.id)),fx:(c.effects||[]).filter(x=>M.effectActive(x,c))};
}
function kitChanges(c,after){
 const before=activeKitRows(c),next=activeKitRows(after),groups=[];
 for(const [k,id,label] of [["attacks","uid","Атаки"],["ac","id","Эффекты КД"],["fx","id","Временные эффекты"]]){
  const d=diffMembers(before[k],next[k],r=>r[id]);if(!d.plus.length&&!d.minus.length)continue;
  groups.push('<section class="play-diff-category"><h4>'+label+'</h4>'+diffGroup("Станут доступны",d.plus.map(x=>x.name))+diffGroup("Перестанут действовать",d.minus.map(x=>x.name))+'</section>');
 }
 return '<div data-kit-diff class="play-diff"><h3>Что изменится</h3>'+(groups.join("")||'<p class="tiny muted">Состав доступных атак и действующих эффектов не изменится.</p>')+'</div>';
}
function equipmentPreview(c,id){
 const p=M.previewEquipmentLoadout(c,id);if(!p.ok){toast(p.warnings.join(" · ")||"Комплект недоступен.");return;}state.equipmentPending={id};
 const after={...c,activeEquipmentLoadout:id},current=M.armorClass(c).total,next=M.armorClass(after).total;
 const visible=c.attacks.filter(a=>p.availableAttackUids.includes(a.uid));
 const applied=new Set(M.armorClass(after).steps.filter(x=>x.applied).map(x=>x.id)),ac=c.acEffects.filter(x=>applied.has(x.id)),effects=(c.effects||[]).filter(x=>M.effectActive(x,after));
 modalBody.innerHTML='<div class="modal-head"><h2>'+(p.loadout?"Выбрать: "+E(p.loadout.name):"Обычные настройки")+'</h2>'+button("×","equipment-open",'aria-label="Назад"',"icon-button")+'</div><p>КД сейчас <b>'+current+'</b> → <b>'+next+'</b>. '+(p.base!=null?"База комплекта "+p.base+".":"Обычная база персонажа.")+'</p>'+kitChanges(c,after)+'<p>Доступно атак: '+visible.length+' из '+c.attacks.length+'.</p><details class="equipment-members"><summary>Доступные атаки</summary>'+visible.map(a=>'<p>'+E(a.name)+'</p>').join("")+(!visible.length?'<p class="muted">Нет атак.</p>':"")+'</details><details class="equipment-members"><summary>Действующие эффекты КД и временные эффекты</summary>'+[...ac,...effects].map(e=>'<p>'+E(e.name)+'</p>').join("")+(!ac.length&&!effects.length?'<p class="muted">Нет действующих эффектов.</p>':"")+'</details>'+p.warnings.map(x=>'<p class="warning">'+E(x)+'</p>').join("")+'<p class="tiny muted">Переключение не изменяет ручную базу КД, список атак, флаги включения, сроки и использованные применения эффектов.</p>'+button("Подтвердить выбор","equipment-apply",'data-id="'+attr(id)+'"',"primary")+button("Отмена","equipment-open");if(!modal.open)modal.showModal();
}
function attackGate(c,a){return M.attackAvailable(c,a)?"":" disabled";}
function acSummary(c){return '<div class="ac-summary">'+metric("Класс защиты",M.armorClass(c).total,"armor",button("Эффекты КД","ac-effects"))+numField("Базовый КД","ac",c.ac,0,99)+equipmentSummary(c)+'</div>';}
const deadRestMessage="Отдых недоступен: персонаж мёртв. Отдых не восстанавливает жизнь. Измените подтверждённое состояние только по решению мастера.";
// Per-character rules. Only confirmed model changes pass through undo + WAL.
const optionButton=(title,action,value="",primary=false)=>button(title,"opt-"+action,'data-value="'+attr(value)+'"',primary?"primary":"");
const optionCheck=(key,title,on=false)=>'<label class="check"><input type="checkbox" id="opt-'+key+'" '+(on?"checked":"")+'>'+E(title)+'</label>';
const optionNumber=(key,title,n,max=99999,min=0)=>'<label class="field">'+E(title)+'<input type="number" inputmode="numeric" id="opt-'+key+'" min="'+min+'" max="'+max+'" value="'+n+'"></label>';
const optionSelect=(key,title,values,selected)=>'<label class="field">'+E(title)+'<select id="opt-'+key+'">'+values.map(([k,v])=>'<option value="'+attr(k)+'" '+(String(k)===String(selected)?"selected":"")+'>'+E(v)+'</option>').join("")+'</select></label>';
const optionEl=k=>modalBody.querySelector("#opt-"+k),checked=k=>!!optionEl(k)?.checked,choiceOf=k=>optionEl(k)?.value||"";
function numberOf(k){
 const e=optionEl(k);
 if(!e?.value||!e.checkValidity())throw Error("Проверьте поле «"+e?.parentElement.textContent.trim()+"».");
 return Number(e.value);
}
const timeLabel=n=>Math.floor(n/60)+" ч "+n%60+" мин";
const woundInfo=r=>(r.major?M.maims:M.wounds)[r.n-1];
const injuryOffers=new WeakMap();
function offerMarkup(c){
 const event=injuryOffers.get(c);
 return event?optionButton("Подтвердить? "+events[event],"event",event)+optionButton("Пропустить","dismiss"):"";
}
function offerInjury(c,event){
 if(!c.optional.injuries)return;
 injuryOffers.set(c,event);
 for(const box of app.querySelectorAll(".injury-offer"))box.innerHTML=offerMarkup(c);
}
function ruleBar(c){
 const o=c.optional,pending=o.rows.filter(r=>r.pending).length;
 const stats=Object.keys(A).filter(k=>M.score(c,k)!==c.scores[k]).map(k=>A[k]+" "+M.score(c,k));
 return '<div class="rule-bar no-print">'+optionButton("Правила листа","settings")+
 (o.enhanced?optionButton("Часы · "+timeLabel(o.now),"clock")+(M.rested(c)?'<strong>Отдохнувший до '+timeLabel(o.restedUntil)+'</strong>':""):"")+
 (o.camp?optionButton("Завершить отдых · кости","dice","",true):"")+
 (o.injuries?'<span class="injury-offer">'+offerMarkup(c)+'</span>'+optionButton("По мне попали критом","event","crit",true)+
 optionButton("Травмы и увечья · "+o.rows.length+(pending?" (ждут "+pending+")":""),"injuries")+
 (o.fight?optionButton("Конец боя","finish")+(M.woundState(c).m[9]?optionButton("Проверка рёбер перед действием","ribs"):""):"")+
 '<small>'+E([o.fight?"В бою "+o.taken+" / "+(o.limit||"∞"):"",...stats,
 M.effectiveMaxHP(c)===0&&!M.dead(c)?"Максимум 0 после округления. Уточните последствия у мастера.":"",
 ...new Set(o.rows.filter(r=>!r.pending).map(r=>woundInfo(r)[0]))].filter(Boolean).join(" · "))+'</small>':"")+'</div>';
}
let ruleOwner=null;
function ruleDialog(c,title,body){
 ruleOwner=c;
 modalBody.innerHTML='<section class="optional-dialog"><div class="modal-head"><h2>'+E(title)+'</h2>'+button("×","close-modal",'aria-label="Закрыть"',"icon-button")+'</div>'+body+'<p class="warning" role="alert" id="opt-error"></p></section>';
 if(!modal.open)modal.showModal();modal.scrollTop=modalBody.scrollTop=0;
}
function rulesSettings(c){
 const o=c.optional;
 ruleDialog(c,"Правила листа",
 '<p>Только для '+E(c.name)+'. Отключение приостанавливает эффекты, записи сохраняются.</p>'+
 optionCheck("enhanced","Улучшенный отдых",o.enhanced)+optionCheck("injuries","Травмы и увечья",o.injuries)+
 optionNumber("limit","Травм за бой по решению мастера (0 — без лимита)",o.limit,999)+
 optionNumber("loss","Временная потеря максимума хитов при улучшенном отдыхе",o.maxLoss,99999)+
 '<small>Указывайте базовый максимум в листе. Здесь — только снимаемая отдыхом потеря. Не включайте травмы дважды.</small>'+
 optionButton("Сохранить правила","apply-settings","",true));
}
function clockDialog(c){
 const o=c.optional,due=o.now-o.watch>=1440;
 ruleDialog(c,"Игровое время",'<p>Отсчёт в минутах от начала кампании. Сейчас '+timeLabel(o.now)+'. Предыдущий долгий отдых: '+(o.last===null?"нет":timeLabel(o.last))+'.</p>'+
 optionNumber("now","Минута игры",o.now,1e10,o.now)+optionButton("Установить время","time")+
 '<p>Без долгого отдыха: Телосложение Сл '+(10+5*o.missed)+' на отметке '+timeLabel(o.watch+1440)+'.</p>'+
 (due?optionButton("Бросить спасбросок","watch","roll",true)+optionButton("Мастер: успех","watch","success")+optionButton("Мастер: провал","watch","fail"):"")+
 '<p>За каждые сутки подтвердите один результат. После долгого отдыха Сл снова 10.</p>');
}
function campInput(){
 const p={long:choiceOf("type")==="long",minutes:numberOf("minutes"),end:numberOf("end")};
 for(const k of ["heat","shelter","food","comfort","cook","gm","armor","restedShort"])p[k]=checked(k);
 if(p.long)for(const k of ["sleep","light","hard"])p[k]=numberOf(k);
 p.shortLevels=Array.from({length:9},(_,i)=>i+1).filter(n=>checked("tier"+n));
 return p;
}
function previewCamp(c){
 const box=optionEl("preview");if(!box)return;
 const long=choiceOf("type")==="long";
 optionEl("long-fields").hidden=!long;optionEl("short-fields").hidden=long;
 try{
  const v=M.campPlan(c,campInput()),slots=v.slots.map((n,i)=>c.slots[i].used>n?(i+1)+" ур. +"+(c.slots[i].used-n):"").filter(Boolean);
  const resources=c.resources.filter(r=>r.used&&(r.reset==="short"||long&&r.reset==="long")).map(r=>r.name+" +"+(!long&&r.shortRecover?Math.min(r.used,r.shortRecover):r.used)).concat(M.classResult(c).grants.filter(g=>g.kind==="resource"&&M.classResourceRecovery(c,g,long)).map(g=>g.name+" +"+M.classResourceRecovery(c,g,long)));
  box.textContent=["","Суровый","Неприятный","Приемлемый","Комфортный"][v.rank]+" · "+v.rank+"/4\n"+
   "Хиты "+c.hp.current+" → "+(long&&v.rank>=3?v.maxAfterCare:v.current)+" / "+v.maxAfterCare+(v.maxAfterCare!==v.max?" после лечения в конце отдыха":"")+" · временные "+v.temp+" · истощение "+v.exhaustion+
   (v.rested?" · Отдохнувший на 24 ч":"")+"\nЯчейки: "+(slots.join(", ")||"без изменений")+
   " · договор +"+(c.pact.used-v.pact)+(resources.length?"\nРесурсы: "+resources.join(", "):"")+
   (long?"\nПри полном восстановлении хиты, возвращённые лечением травм в конце отдыха, также заполнятся. Кости после бросков: "+(v.armor?"¼ использованных":"½ всех")+", вниз, минимум 1 из потраченных. Концентрация прекращается.":"");
  optionEl("start").disabled=false;
 }catch(e){box.textContent=e.message;optionEl("start").disabled=true;}
}
function campDialog(c,long){
 if(c.optional.camp)return diceDialog(c);
 const duration=long?480:30;
 ruleDialog(c,"Улучшенный отдых",
 optionSelect("type","Отдых",[["short","Короткий"],["long","Продолжительный"]],long?"long":"short")+
 '<div class="opt-grid">'+optionCheck("heat","Тепло")+optionCheck("shelter","Укрытие")+optionCheck("food","Еда")+optionCheck("comfort","Комфорт")+'</div>'+
 optionCheck("cook","Мастер разрешил считать еду повара за две потребности")+
 '<small>Песнь отдыха может дать комфорт на продолжительном отдыхе. Уточните у мастера, отдыхает ли сам бард. Короткий отдых — от 30 спокойных минут.</small>'+
 '<div class="opt-grid">'+optionNumber("minutes","Длительность, мин",duration)+optionNumber("end","Конец, мин от начала игры",c.optional.now+duration,1e10,c.optional.now)+'</div>'+
 '<div id="opt-long-fields"><div class="opt-grid">'+optionNumber("sleep","Сон ≥360 мин",360)+optionNumber("light","Лёгкая активность ≤120",120)+optionNumber("hard","Нагрузка <60 мин",0)+'</div>'+
 optionCheck("armor","Сон в средней или тяжёлой броне")+'</div>'+
 '<div id="opt-short-fields">'+optionCheck("restedShort","Мастер разрешил «Отдохнувший» за комфортный короткий отдых") +'Магия договора восстанавливается по таблице. Отметьте только уровни обычных ячеек, которые класс явно восстанавливает на коротком отдыхе.'+
 c.slots.map((s,i)=>s.max?optionCheck("tier"+(i+1),(i+1)+" ур."):"").join("")+'</div>'+
 optionCheck("gm","Мастер подтвердил исключение по длительности или активности")+
 '<div id="opt-preview" aria-live="polite"></div><small>Проверьте прогноз до подтверждения. Затем можно по одной потратить кости хитов.</small>'+
 button("Подтвердить отдых","opt-start",'id="opt-start"',"primary")+optionButton("Часы","clock"));
 previewCamp(c);
}
modal.addEventListener("input",e=>{
 if(!optionEl("preview")||active()!==ruleOwner)return;
 if(e.target===optionEl("type"))optionEl("minutes").value=choiceOf("type")==="long"?480:30;
 if([optionEl("minutes"),optionEl("type")].includes(e.target))optionEl("end").value=ruleOwner.optional.now+Number(choiceOf("minutes"));
 previewCamp(ruleOwner);
});
function diceDialog(c,message=""){
 ruleDialog(c,"Кости хитов",'<strong>'+E(message)+'</strong><p>Хиты '+c.hp.current+" / "+M.effectiveMaxHP(c)+" · Тел "+M.signed(M.mod(c,"con"))+'</p>'+
 c.classes.map((r,i)=>button((r.name||"Класс "+(i+1))+" · к"+r.die+" · осталось "+(r.level-r.used),"opt-die",'data-value="'+i+'" '+(r.used>=r.level||c.hp.current>=M.effectiveMaxHP(c)?"disabled":""))).join("")+
 '<p>При завершении вернётся костей: '+M.campRecovery(c)+'. Сначала восстанавливаются кости первого класса по порядку.</p>'+optionButton("Завершить отдых","end","",true));
}
const events={crit:"По мне попали критом",one:"Натуральная 1 на проверке или спасброске",half:"За раз потеряно не менее половины хитов",return:"Возврат с 0 хитов в бой",major:"Увечье по решению мастера"};
const sideFields=()=>optionSelect("side","Рука",[["L","Левая"],["R","Правая"]],"L")+optionNumber("finger","Палец (1–5)",1,5,1);
function eventDialog(c,event){
 const o=c.optional;
 ruleDialog(c,"Событие",optionSelect("event","Подтвердите причину",Object.entries(events),event)+
 (!o.fight?optionCheck("fight","Начать бой и отложить травмы",event==="crit"||event==="return"):'<p>Бой · травмы '+o.taken+' / '+(o.limit||"∞")+'. Увечья действуют сразу.</p>')+
 '<div class="opt-grid">'+optionNumber("d20","Результат к20","",20,1)+optionButton("Бросить к20","random")+'</div>'+
 '<div id="opt-result" aria-live="polite"></div><div id="opt-details"></div>'+
 optionButton("Подтвердить событие","take","",true)+optionButton("Назад","injuries"));
 eventPreview(c);
}
function eventPreview(c){
 const n=Number(choiceOf("d20")),ev=choiceOf("event"),major=["return","major"].includes(ev);
 const card=(major?M.maims:M.wounds)[n-1],prev=c.optional.rows.filter(r=>r.major===major&&r.n===n);
 optionEl("result").textContent=(ev==="return"?"Все ожидающие травмы вступят в силу. ":"")+(major?"Увечье":"Травма")+(card?" · "+card[0]+"\n"+card[2]+(prev.length?"\nУже получено: "+prev.length:"")+(card[1]&&prev.length>=card[1]?(major&&n!==5?[1,8].includes(n)?" · выберите другое":" · перебросьте":" · без новой записи"):""):" · введите 1–20 или бросьте кость.");
 optionEl("details").innerHTML=major?n===1?optionCheck("dex","К Ловкости вместо Силы (перенос к4+2)"):n===2&&prev.length?optionCheck("blind","Принимаю полную слепоту вместо переброса"):n===19?sideFields():[10,13].includes(n)?optionSelect("side",n===10?"Плечо":"Локоть",[["L","Левое"],["R","Правое"]],"L"):"":
 n===6&&!prev.length?optionCheck("shield","Запрет щита вместо помехи атак"):"";
}
for(const type of ["input","change"])modal.addEventListener(type,e=>{
 if(optionEl("result")&&active()===ruleOwner&&[optionEl("event"),optionEl("d20")].includes(e.target))eventPreview(ruleOwner);
});
function cardRules(card,major){
 const [name,cap,effect,extra,dc,failure]=card;
 return '<p>'+E(effect)+'</p><small>'+E("Предел: "+(cap||"по условиям")+" · "+(major?extra:dc?"Комплект целителя / "+(extra?extra+" / ":"")+"зелье лечения (кроме №1)":"Покой за долгий отдых")+
 (dc?" · Медицина Сл "+dc:"")+(failure?" → "+M.maims[failure-1][0]:!major&&dc?" · провал: решение мастера":""))+'</small>';
}
function injuryDialog(c,msg=""){
 const o=c.optional,w=M.woundState(c);
 const rows=o.rows.map((r,i)=>{
  const card=woundInfo(r);
  return '<article><strong>'+E((r.pending?"После боя · ":r.care?"Лечение · ":"")+(r.major?"У":"Т")+r.n+" · "+card[0])+'</strong>'+
   (r.major&&[10,13,19].includes(r.n)?(r.side==="L"?" левая":" правая")+(r.n===19?" №"+r.finger:""):"")+
   (r.major&&r.n===1?" · перенос "+r.loss+" к "+(r.dex?"Лов":"Сил"):"")+
   (r.major&&[5,11].includes(r.n)?" · успехи "+r.passes+" / 3 · "+(r.n===5?"провалы "+r.fails+" / 3":"потеря "+r.drain):"")+
   cardRules(card,r.major)+(r.pending?"":optionButton("Лечение","care",i))+
   (r.major&&[5,6,11].includes(r.n)?optionButton("Конец дня","day",i):"")+'</article>';
 }).join("");
 ruleDialog(c,"Травмы и увечья",'<strong role="status">'+E(msg)+'</strong><p>'+E(o.fight?"В бою · травм "+o.taken+" / "+(o.limit||"∞"):"Вне боя · травмы действуют сразу")+'</p>'+
 (o.fight?optionButton("Конец боя","finish"):optionButton("Начать бой","fight"))+
 optionButton("Добавить событие","event","crit",true)+optionButton("Возврат с 0 хитов","event","return")+
 '<details><summary>Каталог · к20 + к20</summary>'+[M.wounds,M.maims].map((list,i)=>'<h3>'+(i?"Увечья":"Травмы")+'</h3>'+list.map((r,j)=>'<details><summary>'+(j+1)+'. '+E(r[0])+'</summary>'+cardRules(r,i)+'</details>').join("")).join("")+'</details>'+
 '<details><summary>Экипировка и условия</summary><p>Для следующих атак до смены оружия. Ситуативные помехи отмечайте в условиях броска.</p>'+
 optionSelect("weapon","Оружие",[["","Не указано"],["melee","Ближнее"],["ranged","Дальнее"],["twoMelee","Двуручное ближнее"],["twoRanged","Двуручное дальнее"]],o.weapon)+
 optionSelect("hand","Рука",[["","Не указана"],["L","Левая"],["R","Правая"]],o.hand)+optionNumber("dexAC","Вклад Ловкости в ручной КД (в формулах автоматически)",o.dexAC,30)+
 optionCheck("aid","Есть трость или костыли",o.aid)+optionCheck("hidden","Все шрамы скрыты",o.hidden)+optionCheck("splint","Шина наложена, применение комплекта учтено",o.splint)+optionCheck("armorAC","КД от доспеха",o.armorAC)+
 optionButton("Применить условия","gear")+'</details>'+
 (w.shield?'<p>Снимите щит в комплекте снаряжения.</p>':"")+
 (w.m[9]?'<p>Перед действием в бою — Тел Сл '+(w.m[9]>1?15:10)+'.</p>':"")+
 (rows||'<p class="muted">Нет записей. События подтверждаются вручную.</p>')+
 '<small>† Лекарь не отдыхает и получает истощение. Сроки и действия других участников подтверждает мастер. Это игровые правила D&D.</small>');
}
function failedCareFields(c,target){
 const count=c.optional.rows.filter(r=>r.major&&r.n===target).length,cap=M.maims[target-1][1];
 const eye=target===2&&count===1,reroll=eye||target!==5&&cap&&count>=cap;
 const alternative=reroll?optionSelect("alternative",target===1?"Повтор, выберите другое увечье":"Укажите результат переброса к20",
  [["","—"],...M.maims.flatMap(([label],i)=>i+1===target?[]:[[i+1,(i+1)+" · "+label]])],""):"";
 const fields=(eye||reroll&&M.woundState(c).m[2]===1?optionCheck("blind","Принимаю полную слепоту при второй потере глаза"):"")+alternative+
  (target===1||reroll?optionCheck("dex","Повреждение мозга: перенос к Ловкости вместо Силы"):"")+
  (target===19||reroll?sideFields():target===13?optionSelect("side","Локоть",[["L","Левый"],["R","Правый"]],"L"):"");
 return fields?'<div id="opt-failure" hidden>'+fields+'</div>':"";
}
modal.addEventListener("change",e=>{
 if(e.target===optionEl("how")&&optionEl("failure"))optionEl("failure").hidden=choiceOf("how")!=="failed";
});
function careDialog(c,i){
 const r=c.optional.rows[i],info=woundInfo(r),methods=[];
 if(!r.major){
  if(r.care)methods.push(["cancel","Отменить назначение без возврата расхода"]);
  else methods.push(["long","Перед долгим отдыхом → снять по окончании"],["short","Зелье или малое восстановление → после отдыха"]);
 }else{
  if(r.n===13&&!c.optional.splint)methods.push(["splint","Наложить шину · 1 применение комплекта"]);
  methods.push(["regen","Регенерация"]);
 }
 methods.push(["heal","Курс завершён / мастер подтвердил лечение"]);
 if(info[4]&&(r.major||info[5]))methods.push(["failed",r.major?"Медицина: провал, увечье остаётся":"Медицина: провал, заменить на "+M.maims[info[5]-1][0]]);
 methods.push(["mass","Множественное полное исцеление · все записи"]);
 const pools=[["","Вручную / другой участник"],...c.resources.map((x,j)=>["resource:"+j,x.name+" · "+(x.max-x.used)]),
 ...c.slots.flatMap((s,j)=>s.used<s.max?[["slot:"+j,"Ячейка "+(j+1)+" ур."]]:[])];
 if(c.pact.used<c.pact.max)pools.push(["pact","Магия договора"]);
 ruleDialog(c,info[0],cardRules(info,r.major)+
 '<p>Травма требует покоя без ремесла. Зелье — на коротком отдыхе или перед долгим, малое восстановление — до отдыха. В пути только при отдыхе в повозке.</p>'+
 '<p>Операция за долгий отдых: хирург или сыщик для травм, комплект и хирург для увечий. Лекарь не отдыхает и получает истощение. Расход при неудаче сохраняется. Медицина с хирургическими инструментами +3, с комплектом временно +1. Подтвердите результат вручную.</p>'+
 optionSelect("how","Способ и результат",methods)+(!r.major&&info[5]?failedCareFields(c,info[5]):"")+
 optionSelect("pool","Списать одно применение",pools)+
 '<small>Остальные предметы и чужие расходы учтите отдельно. Обычная массовая магия не лечит несколько увечий.</small>'+
 optionCheck("confirm","Условия, длительность и расход подтверждены")+
 optionButton("Применить лечение","treat",i,true)+optionButton("Назад","injuries"));
}
function dayDialog(c,i){
 const r=c.optional.rows[i];
 ruleDialog(c,woundInfo(r)[0],cardRules(woundInfo(r),true)+
 optionNumber("injury-day","Игровой день (первый день = 1)",M.woundDay(c),c.optional.enhanced?M.woundDay(c):10000000,1)+
 '<p>Последний учтённый день: '+(c.optional.resolvedDays[r.n]||"ещё не было")+'. '+(c.optional.enhanced?"Текущий день определяют часы кампании.":"Без улучшенного отдыха номер дня указывает мастер.")+'</p>'+
 optionSelect("outcome","Результат спасброска Телосложения",[["roll","Бросить к20"],["success","Успех"],["fail","Провал"],["critical","Критический успех по решению мастера"]])+
 '<p>Один результат за игровой день. Для инфекций общая проверка. Если выпала 20, решение о критическом успехе принимает мастер.</p>'+
 optionButton("Подтвердить день","daily",i,true)+optionButton("Назад","injuries"));
}
function optionAction(c,a,v,inside){
 if(inside&&ruleOwner!==c)throw Error("Откройте правила текущего героя заново.");
 const o=c.optional,i=Number(v);
 switch(a){
 case "dismiss":injuryOffers.delete(c);render();return;
 case "settings":return rulesSettings(c);
 case "injuries":return injuryDialog(c);
 case "event":return eventDialog(c,v);
 case "care":return careDialog(c,i);
 case "day":return dayDialog(c,i);
 case "ribs":return ruleDialog(c,"Попытка действия в бою","<p>Телосложение Сл "+(M.woundState(c).m[9]>1?15:10)+". Бросайте при попытке совершить действие, не при планировании.</p>"+optionSelect("outcome","Проверка",[["roll","Бросить к20"],["success","Мастер: успех"],["fail","Мастер: провал"]])+optionButton("Подтвердить попытку","resolve-ribs","",true));
 case "clock":return clockDialog(c);
 case "dice":return diceDialog(c);
 case "random":optionEl("d20").value=M.rand(20);return eventPreview(c);
 }
 const before=undoSnapshot(c);let msg="",next="";
 switch(a){
 case "apply-settings":
  if(o.camp)throw Error("Сначала завершите отдых.");
  Object.assign(o,{limit:numberOf("limit"),maxLoss:numberOf("loss"),enhanced:checked("enhanced"),injuries:checked("injuries")});
  msg="Правила сохранены";break;
 case "gear":
  Object.assign(o,{dexAC:numberOf("dexAC"),aid:checked("aid"),splint:checked("splint"),hidden:checked("hidden"),armorAC:checked("armorAC"),weapon:choiceOf("weapon"),hand:choiceOf("hand")});
  msg="Условия применены";next="injuries";break;
 case "time":M.advanceClock(c,numberOf("now"));msg="Время: "+timeLabel(o.now);next="clock";break;
 case "watch":{
  const result=M.watchCheck(c,v);
  msg="Тел Сл "+result.dc+(result.r?" · "+result.r.detail:"")+" · "+(result.success?"успех":result.ignored?"Отдохнувший поглотил истощение":"истощение +1");break;
 }
 case "start":{
  const plan=M.startCamp(c,campInput());
  msg=(plan.long?"Продолжительный":"Короткий")+" отдых · уровень "+plan.rank;next="dice";break;
 }
 case "die":{
  const r=M.hitDie(c,i);msg=(c.classes[i].name||"Кость хитов")+" · "+r.detail+" → "+r.total;next="dice";break;
 }
 case "end":msg="Отдых завершён. Возвращено костей: "+M.endCamp(c);break;
 case "fight":o.fight=true;o.taken=0;msg="Начат бой";next="injuries";break;
 case "finish":
  if(!confirm("Завершить бой и активировать ожидающие травмы?"))return;
  M.activateWounds(c,true);msg="Бой завершён";next="injuries";break;
 case "take":{
  const event=choiceOf("event"),n=numberOf("d20");
  const opts={side:choiceOf("side"),finger:optionEl("finger")?numberOf("finger"):1,shield:checked("shield"),dex:checked("dex"),blind:checked("blind")};
  const was=o.fight;
  try{
   if(checked("fight"))o.fight=true;
   msg=M.addWound(c,event,n,opts);
   injuryOffers.delete(c);
  }catch(e){o.fight=was;throw e;}
  msg=events[event]+" · к20: "+n+" · "+msg;next="injuries";break;
 }
 case "treat":{
  const how=choiceOf("how"),title=woundInfo(o.rows[i])[0];
  if(how==="cancel"&&choiceOf("pool"))throw Error("Для отмены не выбирайте расход.");
  M.treat(c,i,how,{confirmed:checked("confirm"),replace:true,pool:choiceOf("pool"),side:choiceOf("side"),dex:checked("dex"),blind:checked("blind"),
   alternative:Number(choiceOf("alternative")),finger:how==="failed"&&optionEl("finger")?numberOf("finger"):1});
  msg=title+" · "+optionEl("how").selectedOptions[0].textContent+" · "+optionEl("pool").selectedOptions[0].textContent;next="injuries";break;
 }
 case "resolve-ribs":msg=M.ribsCheck(c,choiceOf("outcome"));next="injuries";break;
 case "daily":msg=M.dailyWound(c,i,choiceOf("outcome"),()=>confirm("Выпало 20. Мастер подтвердил критический успех?"),numberOf("injury-day"));next="injuries";break;
 default:return;
 }
 M.reconcile(c);commitUndo(c,before,msg);addCastLog(c,"Правила листа",msg);save(c);render();
 if(next==="injuries")injuryDialog(c,msg);
 else if(next==="dice")diceDialog(c,msg);
 else if(next==="clock")clockDialog(c);
 else{modal.close();toast(msg);}
}
function restButtons(c){const disabled=M.dead(c)?'disabled title="'+attr(deadRestMessage)+'"':"";return button("Короткий отдых","short-rest",disabled)+button("Продолжительный отдых","long-rest",disabled);}
function restWarning(c){return ruleBar(c)+'<p class="warning rest-blocked" role="status" '+(M.dead(c)?"":"hidden")+'>'+E(deadRestMessage)+'</p>';}
function syncRestControls(c){const dead=M.dead(c);for(const n of app.querySelectorAll('[data-action="short-rest"],[data-action="long-rest"]')){n.disabled=dead;n.title=dead?deadRestMessage:"";}for(const n of app.querySelectorAll(".rest-blocked"))n.hidden=!dead;}
function vitals(c){return '<section class="panel combat-panel priority-vitals"><div class="panel-title"><h2>Бой и здоровье</h2><div>'+restButtons(c)+'</div></div>'+restWarning(c)+'<div class="vital-grid"><div class="health"><div class="hp-display"><span>Хиты</span><strong data-derived="hp">'+c.hp.current+' / '+M.effectiveMaxHP(c)+'</strong><div class="health-track"><div class="health-fill" style="width:'+(100*c.hp.current/M.effectiveMaxHP(c))+'%"></div></div></div><div class="hp-inputs">'+numField("Текущие","hp.current",c.hp.current,0,c.hp.max)+numField("Максимум","hp.max",c.hp.max,1,9999)+numField("Временные","hp.temp",c.hp.temp,0,9999)+'</div><div class="hp-actions"><input id="hp-amount" type="number" min="0" max="99999" value="1" aria-label="Количество хитов (после сопротивлений и иммунитетов)" title="Урон после сопротивлений и иммунитетов">'+button("− Урон","damage","","danger")+button("+ Лечение","heal","","positive")+'</div></div><div class="combat-metrics">'+acSummary(c)+metric("Инициатива",M.signed(M.initiative(c)),"initiative",button("Бросок","roll",'data-roll="initiative"','quiet'))+numField("Скорость, фут.","speed",c.speed,0,999)+metric("Текущая скорость",M.effectiveSpeed(c),"effectiveSpeed")+metric("Пассивная внимательность",M.passive(c),"passive")+'</div></div></section>';}
function exhaustionSummary(c){const n=Number(c.exhaustion)||0;if(n>=6)return "6-й уровень: персонаж умирает.";if(n===0)return "Нет эффектов истощения.";if(c.edition==="2024")return "Штраф к испытаниям d20: −"+(n*2)+". Скорость уменьшена на "+(n*5)+" фут.";const effects=[];if(n>=1)effects.push("помеха проверкам характеристик");if(n>=2)effects.push("скорость уменьшена вдвое");if(n>=3)effects.push("помеха броскам атаки и спасброскам");if(n>=4)effects.push("максимум хитов уменьшен вдвое");if(n>=5)effects.push("скорость 0");return effects.join("; ")+".";}
function exhaustionControl(c){return '<div class="exhaustion-control"><label class="field"><span>Истощение <strong data-exhaustion-value>'+c.exhaustion+' / 6</strong></span><input type="range" min="0" max="6" step="1" data-path="exhaustion" value="'+c.exhaustion+'" aria-label="Уровень истощения"></label><p class="muted tiny" data-exhaustion-effect>'+exhaustionSummary(c)+'</p></div>';}
function combatDetails(c){return '<section class="panel combat-details-panel"><h2>Состояние и кости хитов</h2><details class="adjustments"><summary>Поправки к боевым параметрам</summary><div class="inline-fields">'+numField("Инициатива","initiativeBonus",c.initiativeBonus,-50,50)+numField("Пассивная внимательность","passiveBonus",c.passiveBonus,-50,50)+'</div></details><div class="combat-details"><div class="death"><h3>Спасброски от смерти</h3><div class="inline-fields">'+numField("Успехи","death.success",c.death.success,0,3)+numField("Провалы","death.fail",c.death.fail,0,3)+button("d20","death-roll")+'</div></div><div class="inspiration-control">'+check("inspiration",c.inspiration,c.edition==="2024"?"Героическое вдохновение":"Вдохновение")+'</div>'+concentrationControl(c)+conditionPanel(c)+area("Другие состояния / заметки","conditions",c.conditions,2)+'</div><div class="hitdice"><h3>Кости хитов</h3>'+c.classes.map((x,i)=>'<div class="hitdie-row"><span>'+E(x.name||"Класс")+' · d'+x.die+' <strong data-derived="availableDice:'+i+'">'+(x.level-x.used)+'</strong>/'+x.level+'</span>'+numField("Потрачено","classes."+i+".used",x.used,0,x.level)+button("Потратить и лечиться","hitdie",'data-index="'+i+'"')+'</div>').join("")+'</div></section>';}
function concentrationLabel(c,ref=M.concentrationRef(c)){
 if(!ref)return "Нет";if(ref.startsWith("spell:"))return c.spells.find(s=>M.spellKey(s)===ref.slice(6))?.name||"Ранее выбранное заклинание";return ref.startsWith("manual:")?ref.slice(7):ref;
}
function chooseConcentration(c,value){
 let ok;
 if(value.startsWith("spell:")){const s=c.spells.find(x=>M.spellKey(x)===value.slice(6));if(!s){toast("Заклинание больше недоступно.");return false;}ok=M.setConcentration(c,s.id,{spellKey:M.spellKey(s)});}
 else ok=M.setConcentration(c,value.startsWith("manual:")?value.slice(7):value,{spellKey:""});
 if(!ok)toast("Нельзя поддерживать концентрацию в текущем состоянии.");return ok;
}
function concentrationControl(c){const list=c.spells.filter(s=>M.spellReady(c,s)&&spellMeta(s,c).profile?.concentration?.includes("true")),selected=M.concentrationRef(c);const choices=[["","Нет"],...list.map(s=>["spell:"+M.spellKey(s),s.name+(s.className?" · "+s.className:"")])];if(selected&&!choices.some(([v])=>v===selected))choices.push([selected,concentrationLabel(c,selected)+" (ранее задано)"]);return '<div class="concentration-control"><label class="field"><span>Концентрация</span>'+select("concentration",selected,choices,"Концентрация")+'</label>'+button("Проверить","concentration-test",!c.concentration?"disabled":"")+button("Завершить","concentration-end",!c.concentration?"disabled":"")+'</div>';}
const effectScopes={d20:"Испытания d20",check:"Проверки характеристик",skill:"Навыки",save:"Спасброски",attack:"Атаки",damage:"Урон",dc:"Сложность заклинаний",speed:"Скорость",initiative:"Инициатива",concentration:"Концентрация",death:"Спасброски от смерти"};
function effectManagerButton(c){const n=(c.effects||[]).filter(e=>M.effectActive(e,c)).length;return button("Временные эффекты"+(n?" ("+n+")":""),"effects-open",'aria-label="Управлять временными эффектами"');}
function effectKeys(c,scope){
 if(scope==="skill")return Object.entries(SK).map(([k,v])=>[k,v[0]]);
 if(scope==="check"||scope==="save")return Object.entries(A);
 if(scope==="attack"||scope==="damage")return [...c.attacks.map(a=>[a.uid,a.name]),...(scope==="attack"?c.classes.filter(x=>M.magicAttack(c,x)!=null).map(x=>[x.name,"Заклинания: "+x.name]):[])];
 if(scope==="dc")return c.classes.filter(x=>M.magicDC(c,x)!=null).map(x=>[x.name,x.name]);
 return [];
}
function readEffect(el){
 const row=state.effectsDraft?.[Number(el.dataset.effectIndex)],key=el.dataset.effectKey;if(!row||!Object.hasOwn(row,key))return;
 row[key]=el.type==="checkbox"?el.checked:el.type==="number"?M.num(el.value,Number(el.min)||0,Number(el.max)||999,0):el.value;
 if(key==="scope"){row.key="";if(["dc","speed"].includes(row.scope)){row.kind="flat";row.maxUses=0;row.used=0;}editEffects(active());}
 if(["kind","duration"].includes(key))editEffects(active());
 if(key==="maxUses"){const used=modalBody.querySelector('[data-effect-index="'+el.dataset.effectIndex+'"][data-effect-key="used"]');if(used){used.max=row.maxUses;used.disabled=!row.maxUses;used.value=row.used;}}

}
function editEffects(c){
 const opened=new Set([...(modalBody.querySelectorAll?.("details[data-effect-advanced][open]")||[])].map(x=>x.dataset.effectAdvanced));
 const link=M.concentrationRef(c);
 const head='<div class="modal-head"><h2>Временные эффекты</h2>'+button("×","close-modal",'aria-label="Отменить"',"icon-button")+'</div><p>Настройте бонусы и штрафы. Они применяются только к выбранным броскам/параметрам. «Следующий ход» на карте действий обновляет срок; привязанные эффекты отключаются вместе с концентрацией. Остальные эффекты не затрагиваются.</p>';
 modalBody.innerHTML=head+'<div class="ac-effects">'+state.effectsDraft.map((x,i)=>{const bind=k=>' data-effect-index="'+i+'" data-effect-key="'+k+'"',str=(k,label)=>'<label class="field"><span>'+E(label)+'</span><input'+bind(k)+' value="'+attr(x[k])+'" maxlength="160"></label>',num=(k,label,min,max)=>'<label class="field"><span>'+E(label)+'</span><input type="number"'+bind(k)+' min="'+min+'" max="'+max+'" value="'+x[k]+'" '+(k==="used"&&!x.maxUses?"disabled":"")+'></label>',sel=(k,label,options)=>'<label class="field"><span>'+E(label)+'</span><select'+bind(k)+'>'+options.map(([v,n])=>'<option value="'+attr(v)+'" '+(x[k]===v?"selected":"")+'>'+E(n)+'</option>').join("")+'</select></label>',ck=(k,label)=>'<label class="check"><input type="checkbox"'+bind(k)+(x[k]?" checked":"")+'>'+E(label)+'</label>';
 const keys=effectKeys(c,x.scope);if(x.key&&!keys.some(([k])=>k===x.key))keys.push([x.key,"Недоступная ссылка: "+x.key]);
 const links=[["","Без привязки"]];if(link)links.push([link,"Текущая концентрация: "+concentrationLabel(c,link)]);if(x.concentrationRef&&!links.some(([r])=>r===x.concentrationRef))links.push([x.concentrationRef,"Прежняя связь (недоступна)"]);
 const advanced='<details class="effect-advanced" data-effect-advanced="'+attr(x.id)+'" '+(opened.has(x.id)||x.duration!=="manual"||x.source||x.concentrationRef?"open":"")+'><summary>Источник, концентрация и срок</summary>'+str("source","Источник: заклинание, предмет или особенность")+sel("concentrationRef","Привязать к концентрации",links)+(!link?'<p class="tiny muted">Текущей концентрации нет. Можно создать обычный эффект без привязки.</p>':'')+sel("duration","Действует",[["manual","До ручного отключения"],["turn","До начала хода"],["turnEnd","До конца хода"],["short","До короткого / длинного отдыха"],["long","До длинного отдыха"]])+(x.duration==="turn"||x.duration==="turnEnd"?num("turns",x.duration==="turn"?"Ходов до начала (1 = следующего)":"Ходов до конца (0 = текущего, 1 = следующего)",0,999):"")+'</details>';
 return '<fieldset class="ac-effect-row"><legend>Эффект '+(i+1)+'</legend>'+ck("enabled","Включён")+(!M.effectAvailable(c,x)?'<small class="warning">Не учитывается в активном комплекте; ручной флаг сохранён.</small>':"")+str("name","Название")+sel("scope","Применять к",Object.entries(effectScopes))+(keys.length?sel("key","Цель",[["","Все подходящие"],...keys]):"")+sel("kind","Поправка",["dc","speed"].includes(x.scope)?[["flat","Число"]]:[["flat","Число"],["dice","Кости"]])+(x.kind==="flat"?num("value","Бонус / штраф",-999,999):str("formula","Формула (например 1d4 или −1d4)"))+(x.kind==="dice"&&x.scope==="damage"?ck("criticalDice","Удваивать кости при критическом попадании"):"")+advanced+(["dc","speed"].includes(x.scope)?'<p class="tiny muted">Постоянные параметры не расходуют применения.</p>':num("maxUses","Использований всего (0 = безлимит)",0,999)+num("used","Уже использовано",0,x.maxUses))+button("Удалить","effects-remove",'data-index="'+i+'"',"danger")+'</fieldset>';}).join("")+'</div>'+button("+ Эффект","effects-add")+'<p data-effects-error role="alert"></p>'+button("Сохранить","effects-save","","primary")+button("Отмена","close-modal");if(!modal.open)modal.showModal();
}
function conditionPanel(c,slider=true){const active=M.activeSet(c);return '<div class="condition-panel"><h3>Состояния</h3>'+effectManagerButton(c)+(slider?exhaustionControl(c):"")+'<div class="condition-grid">'+Object.entries(M.conditions).map(([k,[name,desc]])=>button(name,"condition",'data-key="'+k+'" title="'+attr(desc)+'" aria-pressed="'+active.has(k)+'"',active.has(k)?"active":"")).join("")+'</div>'+[...active].map(k=>'<p class="condition-note"><b>'+E(M.conditions[k][0])+':</b> '+E(M.conditions[k][1])+'</p>').join("")+(c.exhaustion>=6?'<p class="warning">6 уровней истощения — смерть.</p>':"")+'</div>';}
function combat(c){return vitals(c)+combatDetails(c);}
function combatSaves(c){return '<section class="panel"><h2>Спасброски</h2><div class="combat-saves">'+Object.entries(A).map(([k,label])=>'<div class="metric"><span>'+E(label)+'</span>'+button(M.signed(M.save(c,k)),"roll",'data-roll="save:'+k+'" data-derived="save:'+k+'" aria-label="Спасбросок '+E(label)+'"',"roll-chip")+'</div>').join("")+'</div></section>';}
const attackModes=new Map();
function attackModeValue(c,key){return attackModes.get(c.id+":"+key)||state.mode;}
function attackMode(c,key){const v=attackModes.get(c.id+":"+key)||"";return '<label class="attack-mode"><span>Режим атаки</span><select data-attack-mode="'+attr(key)+'">'+[["","Как в окне кубов"],["normal","Обычный"],["adv","Преимущество"],["dis","Помеха"]].map(([k,n])=>'<option value="'+k+'" '+(v===k?"selected":"")+'>'+n+'</option>').join("")+'</select></label>';}
function attacks(c){const compact=state.view==="combat",restrict=!!M.activeLoadout(c)?.restrictAttacks,list=c.attacks.map((a,i)=>({a,i})).filter(({a})=>!compact||M.attackAvailable(c,a));return '<section class="panel"><div class="panel-title"><h2>Атаки и боевые заговоры</h2>'+(compact&&restrict?button("Редактировать все","edit-all-attacks","","quiet"):button("+ Атака","add-attack","","primary"))+'</div>'+(compact&&restrict?'<p class="tiny muted">Активный комплект: '+list.length+' из '+c.attacks.length+' атак. Все записи доступны для редактирования на основном листе.</p>':"")+'<div class="attacks">'+(list.length?list.map(({a,i})=>'<div class="attack-card"><div class="attack-top">'+field("Название","attacks."+i+".name",a.name)+button(M.signed(M.attack(c,a)),"roll",'data-roll="attack:'+i+'" data-derived="attack:'+i+'" title="Бросок атаки"'+attackGate(c,a),"roll-chip attack-roll")+button(a.damage+(M.damageBonus(c,a)?M.signed(M.damageBonus(c,a)):""),"roll",'data-roll="damage:'+i+'" data-derived="damage:'+i+'" title="Бросок урона"'+attackGate(c,a),"roll-chip damage-roll")+button("Крит","roll",'data-roll="critical:'+i+'"'+attackGate(c,a),"quiet")+button("×","remove-attack",'data-index="'+i+'"',"danger icon-button")+'</div>'+(!M.attackAvailable(c,a)?'<p class="tiny warning">Не входит в активный комплект. Броски недоступны; редактирование сохраняется.</p>':"")+attackMode(c,"attack:"+i)+'<details><summary>Настроить атаку</summary><div class="attack-settings"><label class="field"><span>Характеристика</span>'+select("attacks."+i+".ability",a.ability,[["none","Без характеристики"],...Object.entries(A)],"Характеристика атаки")+'</label>'+check("attacks."+i+".proficient",a.proficient,"Владение")+numField("Поправка атаки","attacks."+i+".attackBonus",a.attackBonus,-100,100)+field("Кости урона","attacks."+i+".damage",a.damage,"text",'placeholder="1d8"')+check("attacks."+i+".damageMod",a.damageMod,"Добавить модификатор к урону")+numField("Поправка урона","attacks."+i+".damageBonus",a.damageBonus,-100,100)+field("Тип урона","attacks."+i+".type",a.type)+area("Заметка","attacks."+i+".notes",a.notes,2)+'</div></details></div>').join(""):'<div class="empty">'+(compact&&restrict?"В активном комплекте нет доступных атак. Измените комплект или откройте основной лист.":"Добавьте оружие, заклинание или произвольную атаку.")+'</div>')+'</div></section>';}
function grantedProficiencies(c){const list=[...new Set(M.classResult(c).grants.filter(g=>g.kind==="proficiency").map(g=>g.name))];return list.length?'<p class="tiny">От класса: '+E(list.join(", "))+'</p>':"";}
function classResourceValue(c,g){const max=M.classResourceMax(g,c),n=M.resourceSpent(c,g);return max===Infinity?"Неограниченно":Math.max(0,max-n)+"/"+max;}
function classResourceRow(c,g,feature=false){
 const n=M.resourceSpent(c,g),max=M.classResourceMax(g,c),key=' data-id="'+attr(g.featureId)+'" data-grant="'+attr(g.id)+'"';
 const reset=M.classResourceReset(c,g),hint=(reset==="short"?"Короткий или долгий отдых":reset==="long"?(g.shortRecover?"Долгий отдых; +"+g.shortRecover+" после короткого":"Долгий отдых"):"Вручную")+(g.note?" · "+g.note:"");
 return '<div'+key+' data-class-resource-row><strong>'+E(g.name)+'</strong>'+(feature?' · ':' ')+'<span data-class-resource-value>'+E(classResourceValue(c,g))+'</span> '+(max===Infinity?'':button(feature?"Потратить":"−1","class-resource-use",key+(n>=max?' disabled':''),"quiet")+' '+button(feature?"Вернуть":"+1","class-resource-restore",key+(n<1?' disabled':''),"quiet"))+' <small class="muted" title="'+attr(hint)+'">'+(feature?'':E(g.className)+' · ')+E(hint)+'</small></div>';
}
function classResourceContents(c){
 const r=M.classResult(c),rows=r.grants.filter(g=>g.kind==="resource"&&M.classResourceMax(g,c)!=null);
 return rows.length?'<div class="class-resource-list"><h3>Ресурсы от класса</h3>'+(r.offline?'<p class="tiny muted">Справочник недоступен. Используются сохранённые данные ресурсов.</p>':'')+rows.map(g=>classResourceRow(c,g)).join("")+'</div>':"";
}
function classResourcePanel(c){const html=classResourceContents(c);return '<div data-class-resource-panel>'+html+'</div>';}
function refreshClassResources(c){
 const html=classResourceContents(c);
 for(const host of app.querySelectorAll("[data-class-resource-panel]")){if(host._classResourceHTML!==html){host.innerHTML=html;host._classResourceHTML=html;}}
 for(const node of app.querySelectorAll("[data-auto-features] [data-class-resource-row]")){
  const g=M.classResult(c).grants.find(g=>g.kind==="resource"&&g.featureId===node.dataset.id&&g.id===node.dataset.grant);if(!g)continue;
  const n=M.resourceSpent(c,g),max=M.classResourceMax(g,c),v=node.querySelector("[data-class-resource-value]");if(v)v.textContent=classResourceValue(c,g);
  const spend=node.querySelector('[data-action="class-resource-use"]'),restore=node.querySelector('[data-action="class-resource-restore"]');if(spend)spend.disabled=max==null||max===Infinity||n>=max;if(restore)restore.disabled=max==null||n<1;
 }
}
function resources(c){return '<section class="panel"><div class="panel-title"><h2>Способности и ресурсы</h2>'+button("+ Ресурс","add-resource","","primary")+'</div>'+c.resources.map((r,i)=>'<div class="resource-row">'+field("Способность","resources."+i+".name",r.name)+numField("Макс.","resources."+i+".max",r.max,0,999)+numField("Потрачено","resources."+i+".used",r.used,0,r.max)+'<span class="remaining"><strong data-derived="res:'+i+'">'+(r.max-r.used)+'</strong> доступно</span>'+button("−1","spend-resource",'data-index="'+i+'" aria-label="Потратить ресурс"')+button("+1","restore-resource",'data-index="'+i+'" aria-label="Восстановить ресурс"')+button("×","remove-resource",'data-index="'+i+'"',"icon-button danger")+'<div class="resource-extra"><label class="field"><span>Восстановление</span>'+select("resources."+i+".reset",r.reset,[["short","Короткий отдых"],["long","Продолжительный"],["manual","Вручную"]],"Восстановление")+'</label>'+(r.reset==="short"?numField("Вернуть за короткий отдых (0 = все)","resources."+i+".shortRecover",r.shortRecover||0,0,999):"")+area("Описание","resources."+i+".notes",r.notes,2)+'</div></div>').join("")+classResourcePanel(c)+(!c.resources.length&&!M.classResult(c).grants.some(g=>g.kind==="resource")?'<p class="muted">Добавьте ярость, вдохновение, ци или любой другой ресурс.</p>':'')+(state.view==="sheet"?autoClassFeatures(c):"")+area("Умения и способности","features",c.features)+'</section>';}
function ingredientSummary(c){
 const rows=c.alchemyInventory||[];return '<div class="ingredient-summary"><span><b>Алхимические ингредиенты:</b> '+rows.reduce((n,r)=>n+r.quantity,0)+' шт.</span>'+button("Открыть сумку","alchemy-open")+'</div>';
}
function textPanels(c){return '<section class="panel" data-block="proficiencies"><h2>Черты и владения</h2>'+area("Черты","feats",c.feats)+area("Владение снаряжением, инструменты и языки","proficiencies",c.proficiencies)+grantedProficiencies(c)+'</section><section class="panel" data-block="inventory"><h2>Снаряжение и деньги</h2><div class="money">'+[["cp","ММ"],["sp","СМ"],["ep","ЭМ"],["gp","ЗМ"],["pp","ПМ"]].map(([k,l])=>numField(l,"money."+k,c.money[k],0,999999999)).join("")+'</div>'+area("Инвентарь","inventory",c.inventory)+ingredientSummary(c)+'</section><section class="panel" data-block="notes"><h2>История и заметки</h2>'+area("Внешность","appearance",c.appearance)+area("Предыстория, личность и цели","story",c.story)+area("Заметки","notes",c.notes)+'<details class="adjustments"><summary>Дополнительные сведения классического листа</summary>'+[["player","Имя игрока"],["age","Возраст"],["height","Рост"],["weight","Вес"],["eyes","Глаза"],["skin","Кожа"],["hair","Волосы"],["traits","Черты характера"],["ideals","Идеалы"],["bonds","Привязанности"],["flaws","Слабости"],["goals","Цели и задачи"],["allies","Союзники и организации"],["extraFeatures","Дополнительные способности"],["treasure","Сокровища"],["combatNotes","Боевые заметки"],...Array.from({length:5},(_,i)=>["note"+(i+2),"Заметки "+(i+2)])].map(([k,l])=>area(l,"paper."+k,c.paper[k])).join("")+'</details></section>';}
const bookOption=(value,label,checked)=>'<option value="'+attr(value)+'" '+(checked?"selected":"")+'>'+E(label)+'</option>';
// Grimoire dialogs are renderer-only. All data belongs to the active character and
// is stored by the sheet's existing local save pipeline; no catalog/network writes.
const grimoireEdition=x=>x==="both"?"Обе редакции":"D&D "+x;
const grimoireLevel=x=>Number(x)===0?"Заговор":x+" ур.";
function bookHead(title,back=false){return '<div class="modal-head"><h2>'+E(title)+'</h2>'+button(back?"←":"×",back?"grimoire-open":"close-modal",'aria-label="'+(back?"Назад в гримуар":"Закрыть")+'"',"icon-button")+'</div>';}
function bookShow(html){modalBody.innerHTML='<div class="grimoire-dialog">'+html+'</div>';if(!modal.open)modal.showModal();}
function bookStats(x){return [grimoireLevel(x.level),grimoireEdition(x.edition),x.school,x.concentration?"Концентрация":"",x.ritual?"Ритуал":""].filter(Boolean).join(" · ");}
function openGrimoire(c){
 const b=(label,action,id,extra="")=>button(label,action,'data-id="'+attr(id)+'" '+extra);
 const owners=[...new Set(c.classes.map(x=>x.name).filter(Boolean))];
 bookShow(bookHead("Гримуар")+'<p class="muted">Личная книга '+E(c.name)+'. Карточки видны только в этом листе и не публикуются в справочнике. Хранение в этом браузере; для переноса сохраните JSON.</p><div class="grimoire-bar">'+button("+ Записать заклинание","grimoire-new","","primary")+button("Скачать заклинания и гримуар · JSON","grimoire-export")+button("Добавить из JSON","grimoire-import")+'<input type="file" accept=".json,application/json" id="grimoire-file" hidden></div><p class="muted tiny">В отдельный файл входят все авторские карточки, заклинания листа, их подготовка, классы, заметки и несопоставленные записи. Хиты, ячейки и другие сведения о персонаже не включаются.</p>'+
 '<div class="grimoire-filters"><label class="field"><span>Поиск в гримуаре</span><input id="grimoire-search" type="search" placeholder="Название, школа, описание"></label><label class="field"><span>Уровень</span><select id="grimoire-level"><option value="">Любой уровень</option>'+Array.from({length:10},(_,i)=>bookOption(String(i),grimoireLevel(i),false)).join("")+'</select></label><label class="field"><span>Редакция</span><select id="grimoire-edition"><option value="">Все редакции</option><option>2014</option><option>2024</option></select></label></div>'+
 '<p class="muted tiny" id="grimoire-count" role="status"></p><div class="grimoire-cards">'+c.grimoire.map(card=>{
 const id=card.id,learned=c.spells.filter(s=>s.id===id),compatible=card.edition==="both"||card.edition===c.edition;
 return '<section class="grimoire-row" data-grimoire-row="'+attr(id)+'"><h3>'+b(card.name,"grimoire-detail",id)+'</h3><div class="muted tiny">'+E(bookStats(card))+'</div>'+(learned.length?'<div class="tiny">В листе: '+E(learned.map(s=>s.className||"без класса").join(", "))+'</div>':'')+'<div class="grimoire-bar">'+b("Изменить","grimoire-edit",id)+b("Удалить карточку","grimoire-delete",id)+'</div>'+(compatible?'<div class="grimoire-bar"><label>В список класса <select data-grimoire-owner>'+owners.map(name=>bookOption(name,name,false)).join("")+bookOption("","Без класса",!owners.length)+'</select></label>'+b("Добавить в лист","grimoire-learn",id)+'</div>':'<p class="muted tiny">Нельзя добавить в лист другой редакции.</p>')+'</section>';
 }).join("")+'</div><p id="grimoire-empty" class="muted">Пока нет подходящих карточек.</p>');
 const q=modalBody.querySelector("#grimoire-search"),lv=modalBody.querySelector("#grimoire-level"),ed=modalBody.querySelector("#grimoire-edition");
 function filter(){let count=0;const byId=new Map(c.grimoire.map(x=>[x.id,x]));for(const row of modalBody.querySelectorAll("[data-grimoire-row]")){
  const x=byId.get(row.dataset.grimoireRow);row.hidden=!x||(lv.value!==""&&lv.value!==String(x.level))||!!(ed.value&&ed.value!==x.edition&&x.edition!=="both")||!M.norm([x.name,x.school,x.description,x.rolls].join(" ")).includes(M.norm(q.value));if(!row.hidden)count++;
 }modalBody.querySelector("#grimoire-count").textContent="Показано: "+count+" из "+c.grimoire.length;modalBody.querySelector("#grimoire-empty").hidden=!!count;}
 q.addEventListener("input",filter);lv.addEventListener("change",filter);ed.addEventListener("change",filter);filter();
 const fileInput=modalBody.querySelector("#grimoire-file");fileInput.addEventListener("change",async()=>{
 const file=fileInput.files[0];fileInput.value="";if(!file)return;
 try{if(file.size>6500000)throw Error("Файл гримуара должен быть не больше 6,5 МБ.");const raw=JSON.parse(await file.text());
 if(active()!==c||!modal.open||!fileInput.isConnected)return;
 const d=M.importGrimoire(c,raw);save(c);render();openGrimoire(c);toast("Добавлено: карточек "+d.cards+", заклинаний "+d.spells+", несопоставленных "+d.unresolved+".");
 }catch(err){if(active()===c)toast(err.message||"Не удалось прочитать файл гримуара.");}
 });
}
function grimoireEditor(c,card=null){
 const x=card||{level:0,edition:c.edition},field=(key,label,max,area=false)=>{const props=' data-book-field="'+key+'" data-book-label="'+attr(label)+'" data-book-max="'+max+'"';return '<label class="field"><span>'+E(label)+'</span>'+(area?'<textarea'+props+' rows="5">'+E(x[key]||"")+'</textarea>':'<input'+props+' value="'+attr(x[key]||"")+'">')+'</label>';};
 const sel=(k,label,options)=>'<label class="field"><span>'+label+'</span><select data-book-field="'+k+'">'+options.map(([v,n])=>bookOption(v,n,String(x[k])===v)).join("")+'</select></label>';
 bookShow(bookHead(card?"Редактировать заклинание":"Новое авторское заклинание",true)+'<div class="grimoire-form">'+field("name","Название",200)+sel("level","Уровень",Array.from({length:10},(_,i)=>[String(i),grimoireLevel(i)]))+sel("edition","Редакция",[["2014","2014"],["2024","2024"],["both","Обе редакции"]])+field("school","Школа",100)+field("castingTime","Время накладывания",150)+field("range","Дистанция",150)+field("components","Компоненты",300)+field("duration","Длительность",200)+'</div><div class="grimoire-bar">'+["concentration","ritual"].map(k=>'<label class="check"><input type="checkbox" data-book-field="'+k+'" '+(x[k]?"checked":"")+'>'+(k==="ritual"?"Ритуал":"Концентрация")+'</label>').join("")+'</div>'+field("description","Эффект заклинания",6000,true)+field("rolls","Бросок, урон или спасбросок (текст)",250)+'<p id="grimoire-error" class="warning" role="alert"></p>'+button("Сохранить карточку","grimoire-save",'data-id="'+attr(card?.id||"")+'"',"primary")+button("Отмена","grimoire-open"));
 modalBody.querySelector('[data-book-field="name"]').focus();
}
// A spell opened from the picker might not belong to this character. A
// multiclass or manually unassigned spell must never inherit an arbitrary mod.
function cardCastingMod(c,id){
 const learned=c.spells.filter(s=>s.id===id);
 if(!learned.length||learned.some(s=>!s.className))return null;
 const stats=new Set();
 for(const s of learned){const owners=c.classes.filter(x=>M.norm(x.name)===M.norm(s.className));
  if(owners.length!==1||!Object.hasOwn(A,owners[0].magic))return null;stats.add(owners[0].magic);}
 return stats.size===1?M.mod(c,[...stats][0]):null;
}
function grimoireDetails(c,id){
 const x=c.grimoire.find(s=>s.id===id);if(!x)return;
 const line=(l,v)=>v?'<p><b>'+E(l)+':</b> '+E(v)+'</p>':'';
 bookShow(bookHead(x.name,true)+'<p class="muted">Авторское заклинание · '+E(bookStats(x))+'</p>'+line("Время накладывания",x.castingTime)+line("Дистанция",x.range)+line("Компоненты",x.components)+line("Длительность",x.duration)+ '<div data-spell-prose><p class="grimoire-prose">' +E(x.description||"Описание не указано.")+'</p>'+line("Бросок, урон или спасбросок",x.rolls)+'</div>'+button("Изменить карточку","grimoire-edit",'data-id="'+attr(id)+'"')+button("Закрыть","close-modal"));
 globalThis.AlloriaMonsterRolls?.enhanceSpell(modalBody.querySelector("[data-spell-prose]"),cardCastingMod(c,id));
}
function grimoireAction(a,btn,c){
 const key=btn.dataset.id,card=c.grimoire.find(x=>x.id===key);
 switch(a){case"grimoire-open":openGrimoire(c);break;
 case"grimoire-new":grimoireEditor(c);break;
 case"grimoire-edit":if(card)grimoireEditor(c,card);break;
 case"grimoire-detail":grimoireDetails(c,key);break;
 case"grimoire-save":{const draft={};for(const n of modalBody.querySelectorAll("[data-book-field]")){
  // Keep the entire unsaved paste visible. HTML maxlength would silently cut prose.
  const limit=Number(n.dataset.bookMax);if(limit&&n.value.length>limit){modalBody.querySelector("#grimoire-error").textContent="Поле «"+n.dataset.bookLabel+"»: "+n.value.length+" знаков при максимуме "+limit+". Текст не обрезан; сократите его перед сохранением.";n.focus();return;}
  draft[n.dataset.bookField]=n.type==="checkbox"?n.checked:n.dataset.bookField==="level"?Number(n.value):n.value;}
 try{M.putGrimoire(c,draft,key||"");}catch(err){modalBody.querySelector("#grimoire-error").textContent=err.message;return;}save(c);render();openGrimoire(c);toast("Карточка сохранена.");break;}
 case"grimoire-learn":{const owner=btn.closest("[data-grimoire-row]")?.querySelector("[data-grimoire-owner]")?.value||"";
 if(!M.learnGrimoire(c,key,owner)){toast("Заклинание уже есть у этого класса.");return;}save(c);render();openGrimoire(c);toast("Заклинание добавлено в лист.");break;}
 case"grimoire-delete":if(!card)break;if(c.spells.some(x=>x.id===key)){toast("Сначала уберите заклинание из списка персонажа. Сама карточка останется в гримуаре.");break;}
 if(confirm("Удалить авторскую карточку «"+card.name+"» из гримуара этого персонажа?")){M.forgetGrimoire(c,key);save(c);render();openGrimoire(c);}break;
 case"grimoire-export":downloadJSON(M.exportGrimoire(c),"grimoire-"+(c.name||"character").replace(/[\\/:*?"<>|]/g,"_").slice(0,100)+".json",6500000);break;
 case"grimoire-import":modalBody.querySelector("#grimoire-file")?.click();break;}
}

function spellMeta(s,c){
 const home=c.grimoire?.find(x=>x.id===s.id);
 if(home)return {name:home.name,href:null,home:true,profile:{school:[home.school],"casting-time":[home.castingTime],range:[home.range],components:[home.components],duration:[home.duration],level:[String(home.level)],concentration:[String(home.concentration)],ritual:[String(home.ritual)]}};
 const card=state.catalog.find(x=>x.id===s.id);if(!card)return {name:s.name,href:null,profile:null};
 const owners=c.classes.filter(x=>M.classKey(x.name)===M.classKey(s.className));
 // An imported English class alias and its Russian spell owner are the same
 // class. Never borrow an arbitrary subclass or an unrelated spell level.
 const subs=[...new Set(owners.map(r=>M.norm(r.subclass)))],row=owners[0],sub=subs.length===1?row?.subclass||"":"";
 let profiles=M.spellAccess(card,s.className,sub,c.edition);
 if(!profiles.some(x=>x.level.includes(String(s.level)))&&sub&&row&&state.featureState==="ready"){
  const known=exactFeatureMatch(featureClass(row,c.edition).profile?.subclasses||[],sub).row;
  if(known&&M.norm(known.name)!==M.norm(sub))profiles=M.spellAccess(card,s.className,known.name,c.edition);
 }
 const p=profiles.find(x=>x.level.includes(String(s.level)))||null;return {name:card.name,href:card.href,profile:p};
}
function spellName(s,c){const meta=spellMeta(s,c);if(meta.home)return button(meta.name,"grimoire-detail",'data-id="'+attr(s.id)+'"',"spell-link")+' <small class="muted">авторское</small>';return meta.href?button(meta.name,"spell-detail",'data-id="'+attr(s.id)+'"',"spell-link"):'<span>'+E(meta.name)+'</span> <small class="warning">нет в текущем справочнике</small>';}
function unresolved(c){return c.unresolvedSpells.length?'<div class="unresolved"><h3>Заклинания из LSS: требуется сопоставление ('+c.unresolvedSpells.length+')</h3><p>Достоверного совпадения нет. Выберите заклинание из справочника или удалите только эту запись.</p>'+c.unresolvedSpells.map((x,i)=>'<div class="spell-row" data-search-unresolved="'+i+'"><span>'+E(x.name||x.id)+' '+(x.prepared?'· подготовлено':'')+'</span>'+button("Сопоставить","resolve-lss",'data-index="'+i+'"')+button("Удалить","remove-lss",'data-index="'+i+'"',"danger")+'</div>').join("")+'</div>':"";}
function slotPreview(c){
 const v=M.slotSuggestion(c);
 modalBody.innerHTML='<div class="modal-head"><h2>Расчёт ячеек</h2>'+button("×","close-modal",'aria-label="Закрыть"',"icon-button")+'</div><p>Редакция '+E(c.edition)+'. Расчёт: '+E(v.mode==="multiclass"?"мультиклассирование":v.mode==="single"?"один класс":"нет заклинательных классов")+'. Значения не меняются автоматически.</p><div class="slots-grid">'+v.slots.map((n,i)=>'<div class="slot"><span>'+(i+1)+' ур.</span><b>'+c.slots[i].max+' → '+n+'</b><small>Потрачено: '+c.slots[i].used+'</small></div>').join("")+'</div><p><b>Магия договора:</b> '+c.pact.max+' × '+c.pact.level+' ур. → '+v.pact.max+' × '+v.pact.level+' ур.</p>'+v.sources.map(r=>'<p class="tiny muted">'+E(r.name||"Класс")+' '+r.level+': '+E(r.contribution)+'</p>').join("")+v.warnings.map(x=>'<p class="warning">'+E(x)+'</p>').join("")+'<p class="muted tiny">Потраченные ячейки сохраняются, если новый максимум позволяет. Домашние правила редактируются вручную.</p>'+button("Применить расчёт","slot-apply","","primary")+button("Отмена","close-modal");if(!modal.open)modal.showModal();
}
function slots(c,compact=false){return '<div class="slots-grid">'+c.slots.map((s,i)=>'<div class="slot"><span>'+ (i+1)+' ур.</span><strong data-derived="slot:'+i+'">'+(s.max-s.used)+'</strong><span data-derived="slotmax:'+i+'"> / '+s.max+'</span>'+button("−","slot-spend",'data-index="'+i+'" aria-label="Потратить ячейку '+(i+1)+' уровня"')+button("+","slot-restore",'data-index="'+i+'" aria-label="Вернуть ячейку '+(i+1)+' уровня"')+(!compact?numField("Всего","slots."+i+".max",s.max,0,99):"")+'</div>').join("")+'</div><div class="pact"><span>Магия договора</span>'+numField("Ранг ячейки","pact.level",c.pact.level,1,9)+numField("Всего","pact.max",c.pact.max,0,99)+'<strong data-derived="pact">'+(c.pact.max-c.pact.used)+'</strong>'+button("−","pact-spend")+button("+","pact-restore")+'</div>';}
const prepLabels={inactiveGrant:"Особенность неактивна · запись сохранена",grantKnown:"Известно от особенности",cantrip:"Заговор",always:"Всегда подготовлено",prepared:"Подготовка",known:"Известные",fixed:"Подготовленный репертуар",manual:"Ручная подготовка"};
function prepTotals(c){
 const v=M.preparation(c),dailyExcess=v.classes.filter(x=>x.mode==="prepared").reduce((n,x)=>n+Math.max(0,x.current-x.max),0),hasDaily=v.classes.some(x=>x.mode==="prepared")||v.current>0||v.extra!==0;
 return (hasDaily?'<p>Подготовлено: <strong class="prep-limit'+(v.current>v.max?' over-limit':'')+'">'+v.current+'/'+v.max+'</strong> <small>(база '+v.base+', дополнительно '+M.signed(v.extra)+')</small></p>':'')+v.classes.filter(x=>["prepared","known","fixed"].includes(x.mode)).map(x=>'<p class="tiny">'+E(x.name)+' · '+E(prepLabels[x.mode])+': <b class="prep-limit'+(x.max!=null&&x.current>x.max&&(x.mode!=="prepared"||dailyExcess>Math.max(0,v.extra))?' over-limit':'')+'">'+x.current+(x.max!=null?'/'+x.max:'')+'</b>'+(x.always?' · всегда готово: '+x.always:'')+(x.cantrips?' · заговоры: '+x.cantrips:'')+'</p>').join("");
}
function namedScope(c,keys){const all=M.preparationSetScopes(c);return (keys||[]).map(k=>all.find(x=>x.key===k)?.name||k).join(", ")||"Не определена";}
function prepSetManagerButton(c){const n=(c.preparationSets||[]).length,eligible=M.preparationSetScopes(c).length;return eligible||n?'<div class="spell-loadouts">'+button("Наборы подготовки"+(n?" ("+n+")":""),"prep-sets-open")+'</div>':"";}
function prepSetList(c){
 const sets=c.preparationSets||[],scopes=M.preparationSetScopes(c);
 modalBody.innerHTML='<div class="modal-head"><h2>Наборы подготовки</h2>'+button("×","close-modal",'aria-label="Закрыть"',"icon-button")+'</div><p>Сохраняются только галочки ежедневной подготовки выбранных классов. Заговоры, известные, фиксированные и всегда подготовленные заклинания, ячейки, ресурсы и концентрация не меняются.</p><div class="spell-loadout-list">'+sets.map(set=>{
  const v=M.previewPreparationSet(c,set.id),warnings=(v.warnings||[]).length;
  return '<article class="loadout-card"><h3>'+E(set.name)+'</h3><p class="tiny muted">'+E(namedScope(c,set.classes))+' · '+set.spellKeys.length+' сохранено'+(warnings?' · есть замечания к доступности':'')+'</p><div class="loadout-actions">'+button("Предпросмотр","prep-set-preview",'data-id="'+attr(set.id)+'"',"primary")+button("Обновить из текущей","prep-set-update",'data-id="'+attr(set.id)+'"')+button("Переименовать","prep-set-rename",'data-id="'+attr(set.id)+'"')+button("Копировать","prep-set-copy",'data-id="'+attr(set.id)+'"')+button("Удалить","prep-set-delete",'data-id="'+attr(set.id)+'"',"danger")+'</div></article>';
 }).join("")+(!sets.length?'<p class="muted">Сохранённых наборов пока нет.</p>':"")+'</div>'+(!scopes.length?'<p class="warning">Нет классов с ежедневной подготовкой в текущей конфигурации.</p>':"")+button("Создать из текущей подготовки","prep-set-create",scopes.length?"":"disabled","primary")+button("Закрыть","close-modal");if(!modal.open)modal.showModal();
}
function prepSetScope(c,value,set){
 const scopes=M.preparationSetScopes(c);
 if(value==="all")return scopes.map(x=>x.key);
 if(value==="saved")return (set?.classes||[]).every(k=>scopes.some(x=>x.key===k))?set.classes.slice():[];
 return scopes.some(x=>x.key===value)?[value]:[];
}
function prepSetForm(c,mode,id=""){
 const set=id?(c.preparationSets||[]).find(x=>x.id===id):null;if(id&&!set)throw Error("Набор не найден.");
 const snapshot=mode==="create"||mode==="update",scopes=M.preparationSetScopes(c),keys=set?.classes||[],all=scopes.map(x=>x.key),valid=keys.length>0&&keys.every(k=>all.includes(k));
 state.prepSetForm={mode,id};
 let defaultScope=mode==="create"?"all":valid?(keys.length===all.length?"all":keys.length===1?keys[0]:"saved"):"";
 const title={create:"Сохранить текущую подготовку",update:"Обновить набор из текущей подготовки",rename:"Переименовать набор",copy:"Скопировать набор"}[mode];
 const option=(v,n)=>'<option value="'+attr(v)+'" '+(defaultScope===v?"selected":"")+'>'+E(n)+'</option>';
 modalBody.innerHTML='<div class="modal-head"><h2>'+E(title)+'</h2>'+button("×","prep-sets-open",'aria-label="Назад"',"icon-button")+'</div><label class="field"><span>Название набора</span><input id="prep-set-name" maxlength="100" value="'+attr(mode==="copy"?(set.name+" — копия").slice(0,100):set?.name||"")+'"></label>'+(snapshot?'<label class="field"><span>Область ежедневной подготовки</span><select id="prep-set-scope">'+option("","Выберите классы")+option("all","Все ежедневные классы")+scopes.map(x=>option(x.key,x.name)).join("")+(valid&&keys.length>1&&keys.length!==all.length?option("saved","Сохранённая область: "+namedScope(c,keys)):"")+'</select></label>'+(mode==="update"&&!valid?'<p class="warning">Прежняя область больше не доступна. Явно выберите новую.</p>':"")+'<p class="muted" data-prep-set-current></p><p class="tiny muted">Снимок берётся из текущих подготовленных заклинаний выбранной области. Состояние листа при сохранении не меняется.</p>':'<p class="muted tiny">Сохранённые ссылки на заклинания и область остаются прежними.</p>')+'<p data-prep-set-error role="alert"></p>'+button("Сохранить","prep-set-form-save","","primary")+button("Отмена","prep-sets-open");if(snapshot)refreshPrepSetForm(c);if(!modal.open)modal.showModal();
}
function refreshPrepSetForm(c){
 const form=state.prepSetForm,target=modalBody.querySelector("[data-prep-set-current]");if(!form||!target)return;
 const set=(c.preparationSets||[]).find(x=>x.id===form.id),keys=prepSetScope(c,modalBody.querySelector("#prep-set-scope")?.value||"",set);
 const count=c.spells.filter(s=>M.spellMode(c,s)==="prepared"&&s.prepared&&keys.includes(M.classKey(s.className))).length;
 target.textContent=keys.length?namedScope(c,keys)+" · сейчас подготовлено: "+count:"Нет доступной выбранной области.";
}
function guardManagerResult(result){if(result===false||result?.ok===false)throw Error(result?.reason||result?.error||"Операция недоступна.");return result;}
function prepSetFormSave(c){
 const form=state.prepSetForm;if(!form||!modal.open)throw Error("Форма устарела.");
 const name=modalBody.querySelector("#prep-set-name")?.value?.trim();if(!name)throw Error("Введите название.");
 const set=(c.preparationSets||[]).find(x=>x.id===form.id);
 if(form.mode==="rename")guardManagerResult(M.renamePreparationSet(c,form.id,name));
 else if(form.mode==="copy")guardManagerResult(M.copyPreparationSet(c,form.id,name));
 else{
  const keys=prepSetScope(c,modalBody.querySelector("#prep-set-scope")?.value||"",set);if(!keys.length)throw Error("Выберите доступную область ежедневной подготовки.");
  guardManagerResult(M.savePreparationSet(c,name,keys,null,form.mode==="update"?form.id:null));
 }
 state.prepSetForm=null;save(c);render();prepSetList(c);toast("Набор сохранён.");
}
function prepSetPreview(c,id){
 const set=(c.preparationSets||[]).find(x=>x.id===id);if(!set)throw Error("Набор не найден.");
 const p=M.previewPreparationSet(c,id);state.prepSetPending=id;
 modalBody.innerHTML='<div class="modal-head"><h2>Применить: '+E(set.name)+'</h2>'+button("×","prep-sets-open",'aria-label="Назад"',"icon-button")+'</div><p class="muted">Область: '+E(namedScope(c,set.classes))+'</p><p>Подготовлено в доступной области: '+E(p.counts?.before??0)+' → '+E(p.counts?.after??0)+'. Изменится '+(p.changes||[]).length+' галочек.</p>'+(p.warnings||[]).map(x=>'<p class="warning">'+E(x)+'</p>').join("")+((p.stale||[]).length?'<details><summary>Недоступные записи ('+p.stale.length+')</summary><ul>'+p.stale.map(x=>'<li>'+E(x.key)+': '+E(x.reason)+'</li>').join("")+'</ul></details>':"")+'<div data-prep-diff class="play-diff"><h3>Что изменится</h3>'+diffGroup("Подготовить",(p.changes||[]).filter(x=>x.to).map(x=>x.name+" · "+x.className))+diffGroup("Снять подготовку",(p.changes||[]).filter(x=>!x.to).map(x=>x.name+" · "+x.className))+(!(p.changes||[]).length?'<p class="tiny muted">Подготовка не изменится.</p>':'')+'</div><p class="warning">Применение изменит только ежедневную подготовку в доступной области. Иные классы, специальные заклинания, ячейки, ресурсы и концентрация не изменятся. Недоступные записи не заменяются догадками.</p>'+button("Подтвердить применение","prep-set-apply",p.ok?'data-id="'+attr(id)+'"':"disabled","primary")+button("Отмена","prep-sets-open");if(!modal.open)modal.showModal();
}
function preparationPanel(c){return '<div class="preparation-summary"><h3>Подготовка и репертуар</h3><div data-prep-totals>'+prepTotals(c)+'</div>'+numField("Дополнительные подготовленные заклинания","preparedExtra",c.preparedExtra||0,-99,99)+button("Подготовить все","prepare-all")+button("Отменить подготовку всех","unprepare-all")+prepSetManagerButton(c)+'</div>';}
function prepControl(c,s,j,extras=true){
 const mode=M.spellMode(c,s);let html=["prepared","manual"].includes(mode)?check("spells."+j+".prepared",s.prepared,"Готово"):'<small class="spell-prep-state">'+E(prepLabels[mode]||"")+'</small>';
 if(s.autoClass)return html+' <small class="muted">От особенности класса</small>';if(extras)html+='<details class="spell-options"><summary>Заметка и особенности</summary>'+area("Заметка заклинания","spells."+j+".notes",s.notes,2)+(s.level>0?check("spells."+j+".alwaysPrepared",s.alwaysPrepared,"Всегда подготовлено (особенность)"):"")+'</details>';return html;
}
function spellAttack(c,s,j){
 const rows=c.classes.map((x,i)=>({x,i})).filter(({x})=>M.magicAttack(c,x)!=null);
 if(!rows.length)return "";
 const own=rows.find(({x})=>s.className&&M.norm(x.name)===M.norm(s.className)),eligible=own?[own]:rows;
 return '<details class="spell-attack-controls"><summary>Бросок атаки</summary><p class="muted tiny">Только если описание требует бросок атаки. Не бросает урон и не тратит ячейку.</p>'+attackMode(c,"spell:"+j)+eligible.map(({x,i})=>button("Атака · "+(x.name||"Класс")+" "+M.signed(M.magicAttack(c,x)),"spell-attack",'data-index="'+j+'" data-caster="'+i+'"')).join("")+'</details>';
}
function spells(c,compact=false){return '<section class="panel spell-panel"><div class="panel-title"><h2>'+ (compact?"Заклинания в бою":"Заклинания")+'</h2>'+(!compact?button("Гримуар","grimoire-open"): "")+button("Выбрать заклинания","picker","","primary")+'</div>'+(!compact?unresolved(c)+grantSpellInfo(c):'')+(state.view==="spells"?concentrationControl(c):'')+(!compact?preparationPanel(c):'')+'<div class="magic-stats">'+c.classes.map((x,i)=>'<div class="magic-card"><h3>'+E(x.name||"Класс")+'</h3><label class="field"><span>Заклинательная характеристика</span>'+select("classes."+i+".magic",x.magic,[["","Нет"],...Object.entries(A)],"Заклинательная характеристика")+'</label>'+metric("СЛ спасброска",M.magicDC(c,x)??"—","magicDC:"+i)+metric("Бонус атаки",M.magicAttack(c,x)===null?"—":M.signed(M.magicAttack(c,x)),"magicAttack:"+i,button("Бросок","roll",'data-roll="magic:'+i+'"','quiet'))+attackMode(c,"magic:"+i)+'<details><summary>Ручные поправки</summary>'+numField("Атака","classes."+i+".spellAttackBonus",x.spellAttackBonus,-50,50)+numField("СЛ","classes."+i+".spellDcBonus",x.spellDcBonus,-50,50)+'</details></div>').join("")+'</div><h3>Ячейки заклинаний</h3><p class="muted tiny">Максимумы можно задавать вручную или рассчитать по классам.</p>'+button("Рассчитать ячейки","slot-preview")+slots(c,compact)+'<h3>'+(compact?"Подготовленные и заговоры":"Мои заклинания")+'</h3>'+Array.from({length:10},(_,i)=>{const list=c.spells.map((s,j)=>({s,j})).filter(({s})=>s.level===i&&(!compact||M.spellReady(c,s)));return list.length?'<div class="spell-group"><h4>'+(i===0?"Заговоры":i+"-й уровень")+'</h4>'+list.map(({s,j})=>{const p=spellMeta(s,c).profile;return '<div class="spell-row" data-search-spell="'+j+'"><div><strong>'+spellName(s,c)+'</strong><small>'+E([s.className,p?.["casting-time"]?.join(", "),p?.range?.join(", "),p?.components?.join(", "),p?.concentration?.includes("true")?"Концентрация":"",p?.ritual?.includes("true")?"Ритуал":""].filter(Boolean).join(" · "))+'</small></div>'+prepControl(c,s,j,!compact)+spellAttack(c,s,j)+button("Применить заклинание","cast-slot",'data-index="'+j+'"')+(s.autoClass?"":button("×","remove-spell",'data-index="'+j+'"',"icon-button danger"))+'</div>';}).join("")+'</div>':"";}).join("")+(!c.spells.length?'<div class="empty">Выберите заклинания из справочника сайта.</div>':'')+'</section>';}
function rollPanel(c){return '<button type="button" class="dice-fab no-print" data-action="toggle-dice" aria-expanded="'+state.mobileDice+'">⚄ Кубы</button><section class="roll-dock no-print '+(state.mobileDice?'mobile-open':'')+'"><div class="panel-title"><h2>Кубы</h2>'+'<div class="dice-window-actions">'+button("🧹","clear-log",'aria-label="Очистить журнал" title="Очистить журнал"',"quiet")+button("×","toggle-dice",'aria-label="Закрыть окно кубов" title="Закрыть"',"mobile-dice-close")+'</div></div><div class="roll-modes" role="group" aria-label="Режим броска">'+[["normal","Обычный"],["adv","Преимущество"],["dis","Помеха"]].map(([v,l])=>button(l,"roll-mode",'data-mode="'+v+'" aria-pressed="'+(state.mode===v)+'"',state.mode===v?"active":"")).join("")+'</div>'+rollContext(c)+'<div class="dice-buttons">'+[4,6,8,10,12,20,100].map(n=>button("d"+n,"die",'data-sides="'+n+'"')).join("")+'</div><div class="formula-row"><input id="dice-formula" value="1d20" placeholder="2d6+3" aria-label="Формула броска">'+button("Бросить","formula","","primary")+'</div><div id="roll-log" aria-live="polite">'+logHtml(c)+'</div></section>';}
function rollContext(c){const fields=[["fearVisible","Источник страха виден"],["targetSeesYou","Цель видит невидимого"],["otherTarget","Цель не схвативший"],["targetCharmer","Цель — очаровавший"],["charmedTarget","Социальная проверка: цель очарована вами"],["sight","Проверка зрения"],["hearing","Проверка слуха"],["targetGrantsAdv","Цель даёт преимущество"],["targetUnseen","Цель не видна"],["targetProne","Цель лежит"],["near","Дистанция до 5 футов"]];if(c.optional.injuries)fields.push(["smell","Обоняние"],["balance","Равновесие"],["dash","Акробатика на Рывке"],["ranged","Дальняя атака магией"],["bonusMelee","Рукопашная атака бонусным действием"],["dance","Выступление с движением"],["story","Рассказываю историю"],["fearSave","Страх или запугивание"],["mind","Магия разума"],["disarm","Обезоруживание"],["poison","Яд или болезнь"],["inhale","Вдыхаемый яд"]);
 const incoming=M.rollEffects(c,"incoming","",state.context);return '<details class="roll-context"><summary>Условия броска</summary>'+fields.map(([k,l])=>'<label class="check"><input type="checkbox" data-context="'+k+'" '+(state.context[k]?'checked':'')+'>'+E(l)+'</label>').join("")+'<p class="muted" id="incoming-hint">Входящие атаки: '+E(incoming.mode==="adv"?"преимущество":incoming.mode==="dis"?"помеха":"обычно")+(incoming.critical?" · попадание критическое":"")+'</p></details>'+ (c.inspiration?button(c.edition==="2014"?"Вдохновение: "+(state.useInspiration?"включено":"использовать"):"Героическое вдохновение: "+(state.useInspiration?"переброс включён":"переброс"),"arm-inspiration","",state.useInspiration?"active":""):"");}
function logHtml(c){return c.log.length?c.log.map((r,i)=>'<div class="log-row '+(i===0?"latest":"")+'"><strong>'+E(r.kind==="cast"?"✧":r.total)+'</strong><div><b>'+E(r.label)+'</b><small>'+E(r.detail)+'</small></div></div>').join(""):'<p class="muted">История бросков появится здесь.</p>';}
// The two folio layouts share the same editable data and roll handlers.
function paperEdition(c){return ["2014","2024"].includes(c.sheetEdition)?c.sheetEdition:c.edition;}
function paperBlock(title,body,cls=""){return '<section class="paper-block '+cls+'"><h3>'+E(title)+'</h3>'+body+'</section>';}
function paperText(label,key,value,rows=5){return '<label class="paper-writing"><span>'+E(label)+'</span><textarea rows="'+rows+'" '+path(key)+' aria-label="'+attr(label)+'">'+E(value)+'</textarea></label>';}
function paperExtra(c,key,label,rows=4){return paperText(label,"paper."+key,c.paper[key],rows);}
function paperRoll(label,key,value){return button(M.signed(value),"roll",'data-roll="'+key+'" data-derived="'+key+'" aria-label="'+attr(label)+'"',"paper-roll");}
function paperSkill(c,kind,k,label){const q=c[kind][k],roll=kind==="skills"?"skill":"save",value=kind==="skills"?M.skill(c,k):M.save(c,k);return '<div class="paper-skill">'+rankControl(kind,k,q.rank,label)+paperRoll(label,roll+":"+k,value)+'<span>'+E(label)+'</span>'+input(kind+"."+k+".bonus",q.bonus,"number",'min="-50" max="50" data-number aria-label="'+attr("Поправка: "+label)+'" title="Ручная поправка"')+'</div>';}
function paperScore(c,k,grouped){return '<div class="paper-score"><h4>'+E(A[k])+effectiveBadge(c,k)+'</h4><div class="paper-score-value">'+paperRoll("Проверка "+A[k],"mod:"+k,M.mod(c,k))+input("scores."+k,c.scores[k],"number",'min="1" max="30" aria-label="'+attr(A[k]+" значение")+'" data-number')+'</div>'+(grouped?'<div class="paper-group-skills">'+paperSkill(c,"saves",k,"Спасбросок")+Object.entries(SK).filter(([,v])=>v[1]===k).sort((a,b)=>a[1][0].localeCompare(b[1][0],"ru")).map(([s,v])=>paperSkill(c,"skills",s,v[0])).join("")+'</div>':"")+'</div>';}
function paperMastery(c){return '<div class="paper-mastery">'+metric("Бонус мастерства",M.signed(M.pb(c)),"pb")+numField("Поправка","pbBonus",c.pbBonus,-20,20)+check("inspiration",c.inspiration,c.edition==="2024"?"Героическое вдохновение":"Вдохновение")+'</div>';}
function paperIdentity(c){const names=classNames();return '<div class="paper-identity"><div class="paper-name">'+field("Имя персонажа","name",c.name)+'<div class="paper-level"><span>Уровень</span><strong data-derived="level">'+M.level(c)+'</strong></div></div><div class="paper-identity-fields">'+field("Раса / вид","race",c.race)+field("Предыстория","background",c.background)+field("Мировоззрение","alignment",c.alignment)+field("Имя игрока","paper.player",c.paper.player)+numField("Опыт","xp",c.xp,0,999999999)+'<label class="field"><span>Редакция правил</span>'+select("edition",c.edition,[["2014","D&D 2014"],["2024","D&D 2024"]],"Редакция правил")+'</label></div><div class="paper-classes">'+c.classes.map((x,i)=>'<div class="paper-class-row">'+classInput(x,i,names)+subclassInput(c,x,i)+numField("Ур.","classes."+i+".level",x.level,1,20-M.level(c)+x.level)+'<label class="field"><span>Кость</span>'+select("classes."+i+".die",x.die,[6,8,10,12].map(n=>[n,"d"+n]),"Кость хитов")+'</label>'+button("×","remove-class",'data-index="'+i+'" '+(c.classes.length===1?"disabled":""),"paper-edit danger")+'</div>').join("")+button("+ Класс","add-class",M.level(c)>=20?"disabled":"","paper-edit")+'</div></div>';}
function paperVitals(c){return '<div class="paper-vitals"><div class="paper-vital-metrics">'+acSummary(c)+metric("Инициатива",M.signed(M.initiative(c)),"initiative",button("Бросок","roll",'data-roll="initiative"',"paper-edit"))+numField("Скорость, фут.","speed",c.speed,0,999)+metric("Текущая скорость",M.effectiveSpeed(c),"effectiveSpeed")+metric("Пассивная внимательность",M.passive(c),"passive")+'</div><div class="paper-health"><div class="paper-hp-title">Хиты <strong data-derived="hp">'+c.hp.current+' / '+M.effectiveMaxHP(c)+'</strong></div><div class="paper-hp-fields">'+numField("Текущие","hp.current",c.hp.current,0,c.hp.max)+numField("Максимум","hp.max",c.hp.max,1,9999)+numField("Временные","hp.temp",c.hp.temp,0,9999)+'</div><div class="paper-health-actions paper-edit"><input id="hp-amount" type="number" min="0" max="99999" value="1" aria-label="Количество хитов">'+button("Урон","damage")+button("Лечение","heal")+'</div></div><div class="paper-recovery">'+paperBlock("Кости хитов",c.classes.map((x,i)=>'<div class="paper-die"><span>'+E(x.name||"Класс")+' d'+x.die+' · <b data-derived="availableDice:'+i+'">'+(x.level-x.used)+'</b>/'+x.level+'</span>'+numField("Потрачено","classes."+i+".used",x.used,0,x.level)+button("Бросок","hitdie",'data-index="'+i+'"',"paper-edit")+'</div>').join(""))+paperBlock("Спасброски от смерти",'<div class="paper-death">'+numField("Успехи","death.success",c.death.success,0,3)+numField("Провалы","death.fail",c.death.fail,0,3)+button("d20","death-roll","","paper-edit")+'</div>')+'</div><div class="paper-rest paper-edit">'+restButtons(c)+'</div>'+restWarning(c)+'</div>';}
function paperConditions(c){return paperBlock("Состояния",'<div class="paper-condition-head">'+exhaustionControl(c)+area("Другие состояния","conditions",c.conditions,2)+'</div><div class="paper-active-conditions">'+E([...M.activeSet(c)].map(k=>M.conditions[k][0]).join(" · ")||"Нет активных состояний")+'</div><details class="paper-details"><summary>Управление состояниями и поправками</summary>'+conditionPanel(c,false)+numField("Поправка инициативы","initiativeBonus",c.initiativeBonus,-50,50)+numField("Поправка пассивной внимательности","passiveBonus",c.passiveBonus,-50,50)+'</details>'+concentrationControl(c));}
function paperAttacks(c){return paperBlock("Атаки и боевые заговоры",'<div class="paper-attack-heading"><span>Название / тип</span><span>Атака</span><span>Урон</span></div>'+c.attacks.map((a,i)=>'<div class="paper-attack"><div class="paper-attack-row">'+input("attacks."+i+".name",a.name,"text",'aria-label="Название атаки"')+button(M.signed(M.attack(c,a)),"roll",'data-roll="attack:'+i+'" data-derived="attack:'+i+'" aria-label="Бросок атаки"'+attackGate(c,a),"paper-roll")+button(a.damage+(M.damageBonus(c,a)?M.signed(M.damageBonus(c,a)):""),"roll",'data-roll="damage:'+i+'" data-derived="damage:'+i+'" aria-label="Бросок урона"'+attackGate(c,a),"paper-roll")+'</div>'+(!M.attackAvailable(c,a)?'<small class="warning">Не в активном комплекте</small>':"")+attackMode(c,"attack:"+i)+'<details class="paper-details"><summary>'+E(a.type||"Настроить атаку")+'</summary><div class="paper-attack-settings">'+field("Тип урона","attacks."+i+".type",a.type)+'<label class="field"><span>Характеристика</span>'+select("attacks."+i+".ability",a.ability,[["none","Без характеристики"],...Object.entries(A)],"Характеристика атаки")+'</label>'+check("attacks."+i+".proficient",a.proficient,"Владение")+numField("Поправка атаки","attacks."+i+".attackBonus",a.attackBonus,-100,100)+field("Кости урона","attacks."+i+".damage",a.damage)+check("attacks."+i+".damageMod",a.damageMod,"Добавить модификатор")+numField("Поправка урона","attacks."+i+".damageBonus",a.damageBonus,-100,100)+area("Заметка","attacks."+i+".notes",a.notes,2)+button("Крит","roll",'data-roll="critical:'+i+'"'+attackGate(c,a),"paper-edit")+button("Удалить","remove-attack",'data-index="'+i+'"',"paper-edit danger")+'</div></details></div>').join("")+(!c.attacks.length?'<div class="paper-blank-lines" aria-hidden="true"></div>':"")+button("+ Атака","add-attack","","paper-edit"));}
function paperResources(c){return paperBlock("Ресурсы",c.resources.map((r,i)=>'<div class="paper-resource">'+field("Способность","resources."+i+".name",r.name)+numField("Макс.","resources."+i+".max",r.max,0,999)+numField("Потрачено","resources."+i+".used",r.used,0,r.max)+'<span data-derived="res:'+i+'">'+(r.max-r.used)+'</span>'+button("−","spend-resource",'data-index="'+i+'"',"paper-edit")+button("+","restore-resource",'data-index="'+i+'"',"paper-edit")+'<details class="paper-details"><summary>Настроить ресурс</summary><label class="field"><span>Восстановление</span>'+select("resources."+i+".reset",r.reset,[["short","Короткий отдых"],["long","Продолжительный"],["manual","Вручную"]],"Восстановление")+'</label>'+(r.reset==="short"?numField("Вернуть за короткий отдых (0 = все)","resources."+i+".shortRecover",r.shortRecover||0,0,999):"")+area("Описание","resources."+i+".notes",r.notes,2)+button("Удалить","remove-resource",'data-index="'+i+'"',"paper-edit danger")+'</details></div>').join("")+button("+ Ресурс","add-resource","","paper-edit")+classResourcePanel(c));}
function paperCoins(c){return '<div class="paper-money">'+[["cp","ММ"],["sp","СМ"],["ep","ЭМ"],["gp","ЗМ"],["pp","ПМ"]].map(([k,l])=>numField(l,"money."+k,c.money[k],0,999999999)).join("")+'</div>';}
function paperInventory(c){return paperBlock("Снаряжение и монеты",paperCoins(c)+paperText("Инвентарь","inventory",c.inventory,10));}
function paperPersonality(c){return paperBlock("Личность",paperExtra(c,"traits","Черты характера",3)+paperExtra(c,"ideals","Идеалы",3)+paperExtra(c,"bonds","Привязанности",3)+paperExtra(c,"flaws","Слабости",3));}
function paperPage(c,n,title,body){return '<article class="paper-page page-'+n+'" data-paper-page="'+n+'"><header class="paper-page-header"><span class="paper-brand">ALLORIA</span><span class="paper-page-name" data-paper-name>'+E(c.name)+'</span><span class="paper-section-name">'+E(title)+' · '+paperEdition(c)+'</span></header>'+body+'<footer class="paper-page-footer"><span>Лист персонажа</span><span>'+n+' / 4</span></footer></article>';}
function paperFront2014(c){return paperIdentity(c)+'<div class="paper-2014-grid"><div class="paper-2014-stats">'+paperBlock("Характеристики",Object.keys(A).map(k=>paperScore(c,k,false)).join(""))+'</div><div class="paper-2014-skills">'+paperMastery(c)+paperBlock("Спасброски",Object.keys(A).map(k=>paperSkill(c,"saves",k,A[k])).join(""))+paperBlock("Навыки",Object.entries(SK).sort((a,b)=>a[1][0].localeCompare(b[1][0],"ru")).map(([k,v])=>paperSkill(c,"skills",k,v[0])).join(""))+paperText("Владения и языки","proficiencies",c.proficiencies,7)+grantedProficiencies(c)+'</div><div class="paper-2014-combat">'+paperVitals(c)+paperAttacks(c)+paperConditions(c)+paperInventory(c)+'</div><div class="paper-2014-personality">'+paperPersonality(c)+paperText("Умения и способности","features",c.features,12)+paperResources(c)+'</div></div>';}
function paperFront2024(c){return '<div class="paper-2024-top">'+paperIdentity(c)+paperVitals(c)+'</div><div class="paper-2024-grid"><div class="paper-2024-left">'+paperMastery(c)+'<div class="paper-2024-abilities">'+Object.keys(A).map(k=>paperScore(c,k,true)).join("")+'</div>'+paperText("Владение снаряжением, инструменты и языки","proficiencies",c.proficiencies,9)+grantedProficiencies(c)+'</div><div class="paper-2024-right">'+paperAttacks(c)+paperConditions(c)+paperText("Умения и способности","features",c.features,8)+paperResources(c)+'<div class="paper-pair">'+paperText("Черты","feats",c.feats,8)+paperExtra(c,"combatNotes","Боевые заметки",8)+'</div></div></div>';}
function paperPortrait(c){return paperBlock("Портрет",'<div class="paper-portrait">'+(c.portrait?'<img src="'+attr(c.portrait)+'" alt="Портрет персонажа">':'<span>Портрет персонажа</span>')+'</div><div class="paper-edit">'+button(c.portrait?"Заменить портрет":"Добавить портрет","portrait")+(c.portrait?button("Удалить портрет","clear-portrait"):"")+'</div>');}
function paperBiography(c,y){return '<div class="paper-physical">'+[["age","Возраст"],["height","Рост"],["weight","Вес"],["eyes","Глаза"],["skin","Кожа"],["hair","Волосы"]].map(([k,l])=>field(l,"paper."+k,c.paper[k])).join("")+'</div><div class="paper-bio-grid"><div>'+paperPortrait(c)+paperText("Внешность","appearance",c.appearance,9)+paperExtra(c,"goals","Цели и задачи",10)+'</div><div>'+paperExtra(c,"allies","Союзники и организации",9)+paperText("Предыстория, личность и цели","story",c.story,13)+(y==="2014"?paperText("Черты","feats",c.feats,8):paperPersonality(c))+(y==="2014"?paperExtra(c,"combatNotes","Боевые заметки",5):"")+paperExtra(c,"extraFeatures","Дополнительные способности и умения",8)+paperExtra(c,"treasure","Сокровища",7)+'</div></div>';}
function paperJournal(c){return '<div class="paper-journal">'+paperText("Заметки","notes",c.notes,13)+[2,3,4,5,6].map(i=>paperExtra(c,"note"+i,"Заметки "+i,13)).join("")+'</div>';}
function paperSpellLevel(c,i){const list=c.spells.map((s,j)=>({s,j})).filter(({s})=>s.level===i);return '<section class="paper-spell-level"><h3>'+(i===0?"Заговоры":i+"-й уровень")+'</h3>'+(i?'<div class="paper-slot-row">'+numField("Всего","slots."+(i-1)+".max",c.slots[i-1].max,0,99)+'<span><b data-derived="slot:'+(i-1)+'">'+(c.slots[i-1].max-c.slots[i-1].used)+'</b> доступно</span>'+button("−","slot-spend",'data-index="'+(i-1)+'"',"paper-edit")+button("+","slot-restore",'data-index="'+(i-1)+'"',"paper-edit")+'</div>':"")+list.map(({s,j})=>'<div class="paper-spell-row">'+prepControl(c,s,j,false)+'<div>'+spellName(s,c)+'<small>'+E(s.className)+'</small>'+area("Заметка заклинания","spells."+j+".notes",s.notes,2)+'</div>'+button("Применить заклинание","cast-slot",'data-index="'+j+'"',"paper-edit")+button("×","remove-spell",'data-index="'+j+'"',"paper-edit danger")+'</div>').join("")+'<div class="paper-spell-lines" aria-hidden="true"></div></section>';}
function paperMagic(c,y){return '<div class="paper-magic-header">'+c.classes.map((x,i)=>'<div class="paper-magic-class"><b>'+E(x.name||"Класс")+'</b><label class="field"><span>Характеристика</span>'+select("classes."+i+".magic",x.magic,[["","Нет"],...Object.entries(A)],"Заклинательная характеристика")+'</label>'+metric("СЛ спасброска",M.magicDC(c,x)??"—","magicDC:"+i)+metric("Бонус атаки",M.magicAttack(c,x)===null?"—":M.signed(M.magicAttack(c,x)),"magicAttack:"+i,button("Бросок","roll",'data-roll="magic:'+i+'"',"paper-edit"))+attackMode(c,"magic:"+i)+'<details class="paper-details"><summary>Поправки</summary>'+numField("Атака","classes."+i+".spellAttackBonus",x.spellAttackBonus,-50,50)+numField("СЛ","classes."+i+".spellDcBonus",x.spellDcBonus,-50,50)+'</details></div>').join("")+'</div><div class="paper-spell-tools">'+button("Выбрать заклинания","picker","","primary paper-edit")+button("Рассчитать ячейки","slot-preview","","paper-edit")+'<div class="paper-pact"><b>Магия договора</b>'+numField("Ранг","pact.level",c.pact.level,1,9)+numField("Всего","pact.max",c.pact.max,0,99)+'<b data-derived="pact">'+(c.pact.max-c.pact.used)+'</b>'+button("−","pact-spend","","paper-edit")+button("+","pact-restore","","paper-edit")+'</div></div>'+preparationPanel(c)+unresolved(c)+'<div class="paper-spell-columns">'+[[0,1,2],[3,4,5],[6,7,8,9]].map(levels=>'<div>'+levels.map(i=>paperSpellLevel(c,i)).join("")+'</div>').join("")+'</div>'+(y==="2024"?paperInventory(c):"");}
function classic(c,print=false){const y=paperEdition(c);return (print?"":'<div class="paper-toolbar no-print"><label class="field"><span>Оформление классического листа</span>'+select("sheetEdition",c.sheetEdition,[["","Как редакция правил"],["2014","2014"],["2024","2024"]],"Оформление классического листа")+'</label><span>Переключение оформления не меняет правила и данные.</span></div>')+'<div class="classic-viewport"><div class="classic-paper paper-'+y+'">'+paperPage(c,1,"Основной лист",y==="2014"?paperFront2014(c):paperFront2024(c))+paperPage(c,2,"Биография",paperBiography(c,y))+paperPage(c,3,"Журнал",paperJournal(c))+paperPage(c,4,"Заклинания",paperMagic(c,y))+'</div></div>';}
function spellbookShortcut(c){const ready=c.spells.filter(x=>M.spellReady(c,x)&&x.level>0).length;return '<section class="panel" data-block="spellbook" hidden><h2>Заклинания</h2><p>В листе: '+c.spells.length+' · Готово к применению (без заговоров): '+ready+'</p>'+button("Открыть заклинания","layout-spells")+'</section>';}
function sheetBlocks(c){const block=(key,s)=>s.replace("<section ",'<section data-block="'+key+'" ');return '<div class="sheet-block-grid" data-sheet-grid>'+[["vitals",vitals(c)],["abilities",quickAbilities(c)],["identity",identity(c)],["skills",abilities(c)],["conditions",combatDetails(c)],["attacks",attacks(c)],["resources",resources(c)]].map(([k,v])=>block(k,v)).join("")+textPanels(c)+spellbookShortcut(c)+'</div>';}
function render(){const paperScroll=app.querySelector(".classic-viewport")?.scrollLeft||0;app.innerHTML=layout();const c=active(), content=app.querySelector("#sheet-content");if(!c){content.innerHTML='<div class="empty-state"><div class="empty-icon">◇</div><h1>Создай своего героя</h1><p>Храни характеристики, броски, заклинания и заметки в одном листе.</p>'+button("Создать персонажа","new","","primary")+button("Импортировать JSON","import")+'</div>';return;}
 syncLoadedClassRules(c);
 if((c.classes.some(x=>x.name.trim()))||state.view==="actions"&&(c.actionPlan?.steps||[]).some(x=>x.kind==="feature")||state.view==="combat"&&(c.favorites||[]).some(x=>x.kind==="feature"))ensureFeatureCatalog();
 let body=state.view==="sheet"?sheetBlocks(c):state.view==="combat"?'<section data-favorites-view></section><div class="combat-layout"><div>'+combat(c)+combatSaves(c)+attacks(c)+'</div><div>'+resources(c)+spells(c,true)+'</div></div>':state.view==="classic"?classic(c):state.view==="alchemy"?'<section data-alchemy-view></section>':state.view==="harvest"?'<section data-harvest-view></section>':state.view==="actions"?'<section class="panel actions-view" data-actions-view><h2>Карта действий</h2></section>':spells(c);
 content.innerHTML=header(c)+playHud(c)+'<div class="editor-layout '+(state.view==="classic"?"classic-editor":"")+'"><div class="editor-content">'+body+'</div>'+rollPanel(c)+'</div>';const paperViewport=app.querySelector('.classic-viewport');if(paperViewport)paperViewport.scrollLeft=paperScroll;window.AlloriaSheetLayout?.mount({root:app,character:c,view:state.view,save:()=>save(c),render});mountActions(c);
 window.AlloriaAlchemy?.mount({root:app,character:c,view:state.view,save:()=>save(c),M,
  roll:({kind,key,mode,proficient})=>{if(active()!==c||!(kind==="skill"&&Object.hasOwn(SK,key)||kind==="mod"&&Object.hasOwn(A,key)))return null;const bonus=kind==="skill"?M.skill(c,key):M.mod(c,key)+(proficient?M.pb(c):0),r=rollWithEffects(c,bonus,kind,key,mode);addLog(c,"Алхимия: "+(kind==="skill"?SK[key][0]:A[key]),r);return r;},
  url:document.body?.dataset.alchemyCatalog});
 window.AlloriaHarvestUI?.mount({root:app,character:c,view:state.view,save:()=>save(c),M,
  roll:plan=>{if(active()!==c)return null;const r=rollWithEffects(c,plan.bonus,plan.kind,plan.key,plan.mode,plan.context,plan.terms);addLog(c,plan.label,r);return r;},
  url:document.body?.dataset.harvestCatalog});
}
function mountActions(c){window.AlloriaCharacterActions?.mount({root:app,character:c,view:state.view,save:()=>{save(c);refreshPlayHud(c);},render,execute:executePlanStep,command:executePlannerCommand,spellMeta:s=>spellMeta(s,c),features:()=>featureAvailability(c),featureState:state.featureState});}
function setPath(c,k,v){const bits=k.split(".");if(bits.some(x=>["__proto__","constructor","prototype"].includes(x)))return;let node=c;for(const x of bits.slice(0,-1)){if(!Object.hasOwn(node,x))return;node=node[x];}const last=bits.at(-1);if(Object.hasOwn(node,last))node[last]=v;}
function updateInput(el,final=false){const c=active();if(!c)return;const k=el.dataset.path;if(!k)return;let val=el.type==="checkbox"?el.checked:el.value;
 if(el.type==="number"||el.type==="range"||el.tagName==="SELECT"&&(/^classes\.\d+\.die$|\.(rank)$/.test(k))){let lo=el.min!==""&&el.min!==undefined?Number(el.min):-999,hi=el.max!==""&&el.max!==undefined?Number(el.max):999;if(k==="hp.current")hi=M.effectiveMaxHP(c);if(/^classes\.\d+\.level$/.test(k)){const i=+k.split(".")[1];hi=20-M.level(c)+c.classes[i].level;lo=1;}if(val===""&&!final)return;val=M.num(val,lo,hi,lo>0?lo:0);}
 const undoTracked=undoFields.test(k),before=undoTracked?(inputUndo.get(el)||undoSnapshot(c)):null;if(undoTracked&&!final)inputUndo.set(el,before);
 if(k==="exhaustion"&&M.rested(c)&&val>c.exhaustion){
  if(!final)return;
  M.fatigue(c,val);el.value=val=c.exhaustion;toast("Отдохнувший: получение истощения отменено.");
 }else if(k==="concentration")chooseConcentration(c,String(val||""));else if(/^spells\.\d+\.prepared$/.test(k))M.setPrepared(c,c.spells[+k.split(".")[1]],val);else setPath(c,k,val);
 if(final&&k.startsWith("scores.")&&c.optional.injuries)M.reconcile(c);
 if(final&&["hp.max","exhaustion","edition"].includes(k)){c.hp.current=Math.min(c.hp.current,M.effectiveMaxHP(c));M.syncConcentration(c);}
 if(final&&/^classes\.\d+\.level$/.test(k)){const row=c.classes[+k.split(".")[1]];row.used=Math.min(row.used,row.level);}
 if(final&&/^slots\.\d+\.max$/.test(k)){const row=c.slots[+k.split(".")[1]];row.used=Math.min(row.used,row.max);}
 if(final&&/^resources\.\d+\.max$/.test(k)){const row=c.resources[+k.split(".")[1]];row.used=Math.min(row.used,row.max);}
 if(final&&k==="pact.max")c.pact.used=Math.min(c.pact.used,c.pact.max);
 if(final&&(el.type==="number"||el.type==="range"))el.value=val;if(k==="exhaustion"){const level=app.querySelector("[data-exhaustion-value]"),effect=app.querySelector("[data-exhaustion-effect]");if(level)level.textContent=val+" / 6";if(effect)effect.textContent=exhaustionSummary(c);}if(final&&["hp.current","death.fail","death.success"].includes(k))M.syncConcentration(c);
 if(final&&/^classes\.\d+\.name$/.test(k)){const row=c.classes[+k.split(".")[1]],canonical=featureClass(row,c.edition).row?.name||row.name;if(!row.magic&&M.casterDefaults[canonical])row.magic=M.casterDefaults[canonical];if(M.defaults[canonical])row.die=M.defaults[canonical];}
 if(undoTracked){commitUndo(c,before,"Редактирование здоровья или ресурсов");if(final)inputUndo.delete(el);}
 if(k==="edition"||/^classes\.\d+\.(?:name|subclass|level)$/.test(k))syncClassRules(c);displayDerived(c);if(k==="edition"||/^classes\.\d+\.(?:name|subclass|level)$/.test(k)){if(c.classes.some(x=>x.name.trim()))ensureFeatureCatalog();refreshClassChoices(c);}const prep=app.querySelector("[data-prep-totals]");if(prep)prep.innerHTML=prepTotals(c);save(c);
 if(final){
  // Synchronize dependent input bounds without replacing focused controls or swallowing clicks.
  const sync=(key,value,max)=>{const node=app.querySelector('[data-path="'+key+'"]');if(node&&node!==el){node.value=value;if(max!==undefined)node.max=max;}};
  c.classes.forEach((row,i)=>{sync("classes."+i+".level",row.level,20-M.level(c)+row.level);sync("classes."+i+".used",row.used,row.level);sync("classes."+i+".die",row.die);sync("classes."+i+".magic",row.magic);});
  sync("hp.current",c.hp.current,M.effectiveMaxHP(c));
  c.resources.forEach((r,i)=>sync("resources."+i+".used",r.used,r.max));
  const add=app.querySelector('[data-action="add-class"]');if(add)add.disabled=M.level(c)>=20;
  const descriptor=app.querySelector("[data-class-summary]");if(descriptor)descriptor.textContent=c.classes.map(x=>(x.name||"Класс")+" "+x.level).join(" / ");
  const roster=app.querySelector('[data-select="'+CSS.escape(c.id)+'"] small');if(roster)roster.textContent=(c.classes.map(x=>x.name).filter(Boolean).join(" / ")||"Класс не выбран")+" · "+M.level(c)+" ур.";
 }
}
app.addEventListener("focusin",e=>{const el=e.target;if(el.dataset?.classIndex!==undefined||/^classes\.\d+\.(?:name|subclass)$/.test(el.dataset?.path||""))ensureFeatureCatalog();});
app.addEventListener("input",e=>{const el=e.target;if(el.matches("[data-path]")&&el.tagName!=="SELECT"&&el.type!=="checkbox")updateInput(el);});
app.addEventListener("change",e=>{const el=e.target,c=active();if(!c)return;if(el.dataset.attackMode){if(el.value)attackModes.set(c.id+":"+el.dataset.attackMode,el.value);else attackModes.delete(c.id+":"+el.dataset.attackMode);return;}if(el.dataset.context){state.context[el.dataset.context]=el.checked;const hint=app.querySelector("#incoming-hint"),r=M.rollEffects(c,"incoming","",state.context);if(hint)hint.textContent="Входящие атаки: "+(r.mode==="adv"?"преимущество":r.mode==="dis"?"помеха":"обычно")+(r.critical?" · крит":"");return;}if(el.dataset.classIndex!==undefined&&el.value){const x=c.classes[+el.dataset.classIndex];x.name=el.value;x.die=M.defaults[x.name]||x.die;x.magic=M.casterDefaults[x.name]||"";save(c);render();return;}if(el.matches("[data-path]")){updateInput(el,true);if(["edition","sheetEdition","exhaustion","concentration","inspiration"].includes(el.dataset.path)||/^(?:spells\.\d+\.(?:prepared|alwaysPrepared)|resources\.\d+\.reset)$/.test(el.dataset.path)){render();}}});
function addCastLog(c,label,detail){c.log.unshift({kind:"cast",label,detail,time:new Date().toISOString()});c.log=c.log.slice(0,50);const box=document.querySelector("#roll-log");if(box)box.innerHTML=logHtml(c);}
function addLog(c,label,r){c.log.unshift({label,detail:r.detail,total:r.total,naturalOne:r.naturalOne===true||r.kept===1,time:new Date().toISOString()});c.log=c.log.slice(0,50);const box=document.querySelector("#roll-log");if(box)box.innerHTML=logHtml(c);save(c);notifyRoll(label,r);const effectsButton=app.querySelector('[data-action="effects-open"]');if(effectsButton){const n=(c.effects||[]).filter(e=>M.effectActive(e,c)).length;effectsButton.textContent="Временные эффекты"+(n?" ("+n+")":"");}displayDerived(c);}
function rollWithEffects(c,bonus,kind,id,mode=state.mode,extraContext=null,customTerms=null){let result=M.testRoll(c,bonus,kind,kind==="attack"?c.attacks[+id]?.uid||id:kind==="magic"?c.classes[+id]?.name||id:id,extraContext?{...state.context,...extraContext}:state.context,mode,M.rand,state.useInspiration);if(state.useInspiration&&c.edition==="2024"&&c.inspiration&&result.dice.length&&confirm("Выпало "+result.dice.join(" / ")+". Использовать героическое вдохновение?")){let index=0;if(result.dice.length>1)index=Number(prompt("Какую кость перебросить? 1 или 2","1"))-1;result=M.rerollTest(c,result,index);}if(!c.inspiration){state.useInspiration=false;}if(result.kept!=null){const terms=customTerms?customTerms.map(t=>[...t]):rollTerms(c,kind,id,bonus);const delta=bonus-terms.reduce((s,x)=>s+Number(x[1]||0),0);if(delta)terms.push(["Другие поправки",delta]);for(const e of result.effectTerms||[])terms.push([e.name,e.value]);
 const remaining=result.bonus-terms.reduce((s,x)=>s+Number(x[1]||0),0);if(remaining)terms.push(["Состояния / истощение",remaining]);result.terms=terms;result.explanation=terms.filter(x=>x[1]).map(([k,v])=>k+" "+M.signed(v)).concat((result.effectTerms||[]).filter(e=>/[dк]\d/i.test(e.detail)).map(e=>e.name+": "+e.detail));}
 if(result.kept===1&&["mod","skill","save","concentration","initiative","death"].includes(kind))offerInjury(c,"one");
 return result;}
function doRoll(c,key,mode=null,beforeLog=null){const [kind,id]=key.split(":");if(["attack","damage","critical"].includes(kind)&&!M.attackAvailable(c,c.attacks[+id]))throw Error("Атака недоступна в активном комплекте.");let r,label;switch(kind){case"mod":label=A[id];r=rollWithEffects(c,M.mod(c,id),kind,id,mode||state.mode);break;case"save":label="Спасбросок: "+A[id];r=rollWithEffects(c,M.save(c,id),kind,id,mode||state.mode);break;case"skill":label=SK[id][0];r=rollWithEffects(c,M.skill(c,id),kind,id,mode||state.mode);break;case"initiative":label="Инициатива";r=rollWithEffects(c,M.initiative(c),kind,id,mode||state.mode);break;case"attack":label=c.attacks[+id].name+" — атака";r=rollWithEffects(c,M.attack(c,c.attacks[+id]),kind,id,mode||attackModeValue(c,key));break;case"damage":case"critical":{const a=c.attacks[+id];label=a.name+(kind==="critical"?" — критический урон":" — урон");r=M.rollDamage(c,a.damage,kind==="critical",M.damageBonus(c,a),a.uid,M.rand);break;}case"magic":{const row=c.classes[+id],bonus=M.magicAttack(c,row);if(bonus===null)throw Error("Укажите заклинательную характеристику.");label="Атака заклинанием: "+(row.name||"класс");r=rollWithEffects(c,bonus,kind,id,mode||attackModeValue(c,key));break;}default:return;}if(!r.blocked)beforeLog?.();addLog(c,label,r);return {label,result:r};}
function completeRest(c,long){
 // Keep the guard even when disabled buttons cannot normally be activated:
 // the confirmation may have been opened before the state changed.
 if(M.dead(c)||M.rest(c,long,long?document.querySelector("#recover-dice")?.value:0)===false){if(modal.open)modal.close();toast(deadRestMessage);return false;}
 modal.close();toast(long?"Продолжительный отдых завершён.":"Короткий отдых завершён.");return true;
}
function confirmRest(c,long){if(c.optional.enhanced)return campDialog(c,long);if(M.dead(c)){toast(deadRestMessage);return;}modalBody.innerHTML='<div class="modal-head"><h2>'+(long?"Продолжительный отдых":"Короткий отдых")+'</h2>'+button("×","close-modal","","icon-button")+'</div><p>'+(long?"Хиты будут восстановлены до максимума, обычные ячейки и ресурсы короткого/продолжительного отдыха обновятся. Выберите количество восстанавливаемых костей хитов (по правилам вашей партии).":"Восстановятся ресурсы короткого отдыха и ячейки магии договора. Кости хитов можно тратить отдельно на листе.")+'</p>'+(long?'<label class="field"><span>Восстановить костей хитов</span><input id="recover-dice" type="number" min="0" max="'+M.level(c)+'" value="'+Math.max(1,Math.floor(M.level(c)/2))+'"></label>':'')+button("Завершить отдых",long?"confirm-long":"confirm-short","","primary");modal.showModal();}
function pickerFilter(key,title,options){return '<details class="spell-filters-group" id="picker-'+key+'"><summary>'+E(title)+' <small data-filter-count="'+key+'"></small></summary>'+options.map(([v,n])=>'<label class="check"><input type="checkbox" data-pick-filter="'+key+'" value="'+attr(v)+'">'+E(n)+'</label>').join("")+'</details>';}
function openPicker(c){
 state.picker={cls:"",sub:"",q:"",max:9,classes:[],exact:[],school:[],ritual:[],concentration:[],write:"auto"};
 const classes=[...new Set([...c.classes.map(x=>x.name).filter(Boolean),...state.catalog.flatMap(x=>x.profiles.flatMap(p=>[...(p.base_classes||[]),...Object.keys(p.subclasses||{})]))])].sort((a,b)=>a.localeCompare(b,"ru"));
 const schools=[...new Set(state.catalog.flatMap(x=>x.profiles.flatMap(p=>p.school||[])))].sort();const yesNo=[["true","Да"],["false","Нет"]];
 modalBody.innerHTML='<div class="modal-head"><div><h2>Справочник заклинаний</h2><p class="muted">Редакция '+E(c.edition)+'. В одной группе достаточно любого совпадения.</p></div>'+button("×","close-modal",'aria-label="Закрыть"',"icon-button")+'</div><div class="picker-filters"><label class="field"><span>Поиск</span><input id="picker-search" type="search" placeholder="Название или идентификатор"></label>'+pickerFilter("classes","Классы",classes.map(x=>[x,x]))+'<label class="field"><span>Подкласс для фильтра</span><input id="picker-sub" placeholder="Название подкласса"></label><label class="field"><span>Макс. уровень</span><select id="picker-level">'+Array.from({length:10},(_,i)=>'<option value="'+i+'" '+(i===9?"selected":"")+'>'+i+'</option>').join("")+'</select></label>'+pickerFilter("exact","Уровни",Array.from({length:10},(_,i)=>[i,i===0?"Заговоры":i]))+pickerFilter("school","Школы",schools.map(x=>[x,x]))+pickerFilter("concentration","Концентрация",yesNo)+pickerFilter("ritual","Ритуал",yesNo)+button("Сбросить фильтры","picker-reset")+'</div><label class="field"><span>Записать в класс персонажа</span><select id="picker-write"><option value="auto">Автоматически, если класс однозначен</option><option value="custom">Без класса / домашние правила</option>'+c.classes.map((x,i)=>x.name?'<option value="'+i+'">'+E(x.name)+'</option>':"").join("")+'</select></label><div id="picker-results"></div>';
 if(!modal.open)modal.showModal();renderPicker();
}
function pickProfiles(card,p,c){
 const wanted=p.classes?.length?p.classes:p.cls?[p.cls]:[],out=M.spellAccess(card,"","",c.edition);
 const match=(vs,xs)=>!vs?.length||xs.some(v=>vs.includes(String(v)));
 return out.filter(row=>{
  if(wanted.length&&!wanted.some(n=>M.spellAccess({profiles:[row]},n,p.sub||c.classes.find(x=>M.norm(x.name)===M.norm(n))?.subclass||"",c.edition).length))return false;
  if(p.sub&&!Object.values(row.subclasses||{}).flat().some(v=>M.norm(v)===M.norm(p.sub))&&!wanted.some(n=>M.norm(c.classes.find(x=>M.norm(x.name)===M.norm(n))?.subclass||"")===M.norm(p.sub)&&(row.base_classes||[]).some(k=>M.norm(k)===M.norm(n))))return false;
  return match(p.school,row.school||[])&&match(p.concentration,[String((row.concentration||[]).includes("true"))])&&match(p.ritual,[String((row.ritual||[]).includes("true"))]);
 });
}
function pickClass(card,level,p,c){
 if(p.write==="custom")return "";if(p.write!=="auto"&&p.write!=null){const chosen=c.classes[Number(p.write)];return chosen?.name||"";}
 const candidates=[...new Set(c.classes.filter(x=>x.name&&M.spellAccess(card,x.name,x.subclass,c.edition).some(v=>v.level.some(l=>Number(l)===level))).map(x=>x.name))];
 return candidates.length>1?null:candidates[0]||"";
}
function renderPicker(){
 const c=active(),p=state.picker,result=modalBody.querySelector("#picker-results");if(!result||!c)return;
 if(state.catalogState!=="ready"){result.innerHTML='<p class="empty">'+(state.catalogState==="loading"?"Загружаем справочник…":"Справочник не загрузился. Повторите после перезагрузки страницы.")+'</p>';return;}
 const available=[];for(const spell of state.catalog){if(p.q&&!M.norm([spell.name,spell.id,...(Array.isArray(spell.aliases)?spell.aliases:[])].join(" ")).includes(M.norm(p.q)))continue;
 const profiles=pickProfiles(spell,p,c),levels=[...new Set(profiles.flatMap(x=>x.level.map(Number)))].filter(n=>n<=p.max&&(!p.exact?.length||p.exact.includes(String(n))));
 for(const level of levels)available.push({spell,level,profile:profiles.find(x=>x.level.some(n=>Number(n)===level))});}
 result.innerHTML='<p class="muted">'+available.length+' результатов</p>'+Array.from({length:10},(_,i)=>{const list=available.filter(x=>x.level===i);return list.length?'<section class="spell-group"><h3>'+(i===0?"Заговоры":i+"-й уровень")+'</h3>'+list.map(({spell,level,profile})=>{
  const cls=pickClass(spell,level,p,c),selected=cls!==null&&c.spells.some(x=>x.id===spell.id&&M.norm(x.className)===M.norm(cls));
  return '<div class="spell-row"><div>'+button(spell.name,"spell-detail",'data-id="'+attr(spell.id)+'"',"spell-link")+'<small>'+E([profile.school?.join(", "),profile["casting-time"]?.join(", "),profile.range?.join(", "),profile.components?.join(", "),cls===null?"Выберите класс персонажа выше":cls||"Без класса"].filter(Boolean).join(" · "))+'</small></div>'+button(selected?"Добавлено":state.resolveLSS!=null?"Сопоставить":"+ Добавить","pick-spell",'data-id="'+attr(spell.id)+'" data-level="'+level+'" '+(cls===null||selected&&state.resolveLSS==null?"disabled":""),selected?"quiet":"primary")+'</div>';}).join("")+'</section>':"";}).join("")+(available.length?"":'<p class="empty">Нет подходящих заклинаний.</p>');}
modal.addEventListener("input",e=>{if(e.target.id==="picker-search"||e.target.id==="picker-sub"){state.picker[e.target.id==="picker-search"?"q":"sub"]=e.target.value;renderPicker();}if(e.target.dataset.equipmentKey||e.target.dataset.equipmentList)readEquipment(e.target);if(e.target.dataset.acKey)readAC(e.target);if(e.target.dataset.effectKey&&e.target.type!=="checkbox"&&e.target.tagName!=="SELECT")readEffect(e.target);});
modal.addEventListener("change",e=>{const el=e.target,k=el.dataset.pickFilter,p=state.picker;if(el.id==="prep-set-scope"){const c=active();if(c)refreshPrepSetForm(c);return;}if(el.dataset.equipmentKey||el.dataset.equipmentList){readEquipment(el);return;}if(el.dataset.acKey){readAC(el);return;}if(el.dataset.effectKey){readEffect(el);return;}if(k&&["classes","exact","school","concentration","ritual"].includes(k)){p[k]=el.checked?[...new Set([...p[k],el.value])]:p[k].filter(v=>v!==el.value);const badge=modalBody.querySelector('[data-filter-count="'+k+'"]');if(badge)badge.textContent=p[k].length?"("+p[k].length+")":"";renderPicker();}if(el.id==="picker-level"){p.max=Number(el.value);renderPicker();}if(el.id==="picker-write"){p.write=el.value;renderPicker();}});
function castMeta(c,s){const profile=spellMeta(s,c).profile;return {components:profile?.components,ritual:profile?.ritual?.includes("true")===true,concentration:profile?.concentration?.includes("true")===true};}
const castChoiceKey=x=>x.kind+(x.kind==="slot"?":"+x.index:"");
function cancelPendingCast(message="Применение отменено."){const p=state.pendingCast;state.pendingCast=null;if(p?.resolve)p.resolve({status:"cancelled",message});}
function attackCasters(c,s){const rows=c.classes.map((x,i)=>({x,i})).filter(({x})=>M.magicAttack(c,x)!=null),own=rows.filter(({x})=>M.classKey(x.name)===M.classKey(s.className));return own.length?own:rows;}
// Quick reactions are explicit uses. A planned/manual mark or a separate damage roll is not one.
function usesReaction(step){return !!step&&(step.quickReaction===true||step.phase==="reaction"&&(
 step.kind==="attack"&&step.roll==="attack"||step.kind==="spell"&&step.slot!=="none"||
 step.kind==="feature"&&(step.useBinding===true||!!step.resourceRef)||step.kind==="resource"));}
function quickReason(c,step){
 if(!step?.quickReaction)return "";
 const entry=window.AlloriaCharacterActions?.quickEntries?.(c,M,s=>spellMeta(s,c),featureAvailability(c)||[]).find(x=>x.kind===step.kind&&x.ref===step.ref);
 return entry?.ready?"":entry?.reason||"Эта реакция больше недоступна.";
}
function pendingStep(c,step){
 if(!step?.id)return null;
 const current=c.actionPlan?.steps?.find(x=>x.id===step.id);
 if(!current||current.status==="done"||["kind","ref","phase","roll","slot","resourceRef","amount","useBinding"].some(k=>current[k]!==step[k]))throw Error("Шаг устарел или уже выполнен.");
 return current;
}
function castSlot(c,i,step=null,resolve=null){
 const s=c.spells[i];if(!s){resolve?.({status:"blocked",message:"Заклинание удалено."});return;}
 cancelPendingCast();const meta=castMeta(c,s),v=M.castOptions(c,s,meta),rows=attackCasters(c,s);
 if(step?.quickReaction)v.choices=v.choices.filter(x=>["slot","pact","cantrip","free"].includes(x.kind));
 let wanted=step?.slot;if(wanted==="none")wanted=s.level===0?"cantrip":"free";if(/^[1-9]$/.test(wanted||""))wanted="slot:"+(Number(wanted)-1);
 const selected=v.choices.find(x=>castChoiceKey(x)===wanted),defaultChoice=selected?castChoiceKey(selected):!step&&v.choices.length===1?castChoiceKey(v.choices[0]):"";
 if(step&&wanted&&!selected){resolve?.({status:"blocked",message:"Выбранный способ применения больше недоступен. Измените шаг."});return;}
 if(step?.roll==="magic"&&rows.length!==1){resolve?.({status:"blocked",message:"Для броска атаки выберите однозначный класс заклинания на листе."});return;}
 if(!v.choices.length&&step){resolve?.({status:"blocked",message:v.errors.join(" · ")||"Применение недоступно."});return;}
 const choices=v.choices.map(x=>[castChoiceKey(x),x.kind==="slot"?"Ячейка "+x.level+" ур. ("+x.available+" доступно)":x.kind==="pact"?"Магия договора "+x.level+" ур. ("+x.available+" доступно)":x.kind==="ritual"?"Ритуал — без ячейки":x.kind==="free"?"Бесплатное применение (особенность)":x.kind==="cantrip"?"Заговор — без ячейки":x.kind]);
 const option=(value,label,checked)=>'<option value="'+attr(value)+'" '+(checked?"selected":"")+'>'+E(label)+'</option>';
 state.pendingCast={characterId:c.id,spellKey:M.spellKey(s),resolve,step,selected:defaultChoice};
 modalBody.innerHTML='<div class="modal-head"><h2>'+E(s.name)+'</h2>'+button("×","close-modal",'aria-label="Отменить"',"icon-button")+'</div><p>Проверьте описание: лист не определяет автоматически цель, эффект, урон и ограничения действия.</p>'+v.errors.map(x=>'<p class="warning">'+E(x)+'</p>').join("")+v.warnings.map(x=>'<p class="muted tiny">'+E(x)+'</p>').join("")+'<label class="field"><span>Способ применения</span><select id="cast-method">'+option("","Выберите способ",!defaultChoice)+choices.map(([k,n])=>option(k,n,k===defaultChoice)).join("")+'</select></label><div id="cast-free-settings" '+(defaultChoice==="free"?"":"hidden")+'><label class="field"><span>Расходуемая особенность (необязательно)</span><select id="cast-resource">'+option("","Без ресурса — подтвердите вручную",true)+c.resources.filter(r=>r.used<r.max).map(r=>option(r.uid,r.name+" · "+(r.max-r.used)+" доступно",false)).join("")+'</select></label><label class="check"><input id="cast-confirm-free" type="checkbox">Правила партии / особенность разрешают это бесплатное применение.</label></div>'+(meta.concentration?'<p class="warning">'+(c.concentration?"Текущая концентрация: "+E(c.spells.find(x=>x.id===c.concentration)?.name||c.concentration)+".":"Заклинание требует концентрации.")+'</p><label class="field"><span>Концентрация</span><select id="cast-concentration"><option value="">Подтвердите выбор</option><option value="replace">Начать / заменить текущую</option><option value="manual">Отслеживать вручную, не изменять текущую</option></select></label>':"")+'<label class="field"><span>Бросок после применения</span><select id="cast-roll">'+option("none","Не бросать (спасбросок цели / эффект вручную)",step?.roll!=="magic")+rows.map(({x,i})=>option(String(i),"Бросок атаки: "+(x.name||"Класс"),step?.roll==="magic"&&rows.length===1)).join("")+'</select></label><label class="field"><span>Режим броска атаки</span><select id="cast-mode">'+[["normal","Обычный"],["adv","Преимущество"],["dis","Помеха"]].map(([k,n])=>option(k,n,k===(step?.mode||state.mode))).join("")+'</select></label><p class="muted tiny">Не бросайте атаку, если описание требует только спасбросок или не требует броска. Цель и эффект разрешаются за столом.</p><p id="cast-error" role="alert"></p>'+button("Подтвердить применение","cast-apply",v.choices.length?"":"disabled","primary")+button("Отмена","close-modal");
 if(!modal.open)modal.showModal();
}
modal.addEventListener("change",e=>{if(e.target.id==="cast-method"){const div=modalBody.querySelector("#cast-free-settings");if(div)div.hidden=e.target.value!=="free";}});
modal.addEventListener("cancel",()=>{cancelPendingCast();clearLoadoutDrafts();});modal.addEventListener("close",()=>{if(!modal.open){cancelPendingCast();clearLoadoutDrafts();}});
function applyCast(c){
 const pending=state.pendingCast;if(!pending||pending.characterId!==c.id)throw Error("Подтверждение устарело.");const s=c.spells.find(x=>M.spellKey(x)===pending.spellKey);if(!s)throw Error("Заклинание удалено.");
 const get=id=>modalBody.querySelector("#"+id),value=id=>get(id)?.value||"",method=value("cast-method"),meta=castMeta(c,s);
 const step=pending.step,spend=usesReaction(step),current=spend?pendingStep(c,step):null;
 if(spend){const reason=M.reactionReason(c)||quickReason(c,step);if(reason)throw Error(reason);}
 const chosen=M.castOptions(c,s,meta).choices.find(x=>castChoiceKey(x)===method&&(!step?.quickReaction||["slot","pact","cantrip","free"].includes(x.kind)));if(!chosen)throw Error("Выберите доступный способ применения.");
 const caster=value("cast-roll"),roll=caster!==""&&caster!=="none",idx=Number(caster),row=c.classes[idx],mode=value("cast-mode")||"normal";
 if(roll&&(!row||!attackCasters(c,s).some(v=>v.i===idx)||M.magicAttack(c,row)==null))throw Error("Класс для броска недоступен.");if(roll){const e=M.rollEffects(c,"magic",row.name,state.context,mode);if(e.blocked)throw Error(e.reasons.join("; ")||"Бросок атаки недоступен.");}
 const before=undoSnapshot(c,{stepId:current?.id||null});
 const choice={kind:chosen.kind,index:chosen.index,concentration:value("cast-concentration"),resourceUid:value("cast-resource")||undefined,confirmFree:get("cast-confirm-free")?.checked===true};
 const result=M.castSpell(c,s,choice,meta);
 if(spend){M.spendReaction(c);if(current)current.status="done";}
 // Undo reverts only the application debit/concentration; a real attack and its spent
 // roll-effects remain part of the journal and are not silently refunded.
 commitUndo(c,before,"Применение: "+s.name);
 let message=result.detail;addCastLog(c,"Применение: "+s.name,[result.detail,...(result.warnings||[])].join(" · "));if(roll){const r=rollWithEffects(c,M.magicAttack(c,row),"magic",String(idx),mode);addLog(c,"Атака: "+s.name,r);message+=" · "+r.detail;}
 save(c);
 state.pendingCast=null;modal.close();toast(message);if(pending.resolve)pending.resolve({status:"done",message});else render();
 return true;
}
function movementResult(c,res,label){
 const m=label+" · использовано "+res.used+" фут., осталось "+res.remaining+" фут.";
 return m+(res.warnings?.length?" · "+res.warnings.join(" "):"");
}
function runMoveStep(c,step){
 const current=step.id?c.actionPlan?.steps?.find(x=>x.id===step.id):null;
 if(step.id&&(!current||current.status==="done"||["kind","ref","distance","movementMode","terrainMultiplier","movementOverride"].some(k=>current[k]!==step[k])))return {status:"blocked",message:"Шаг движения устарел или уже выполнен."};
 const before=undoSnapshot(c,{stepId:step.id||null}),isDash=step.ref==="dash";
 const mode=step.movementMode||"walk",distance=Number(step.distance)||0,allowOverride=step.movementOverride===true;
 if(!isDash&&distance<=0)return {status:"blocked",message:"Укажите положительное расстояние для учёта движения."};
 const result=isDash?M.addDash(c,mode,{allowOverride}):M.move(c,{mode,distance,terrainMultiplier:Number(step.terrainMultiplier)||1,allowOverride});
 if(!result.ok)return {status:"blocked",message:result.reason||"Движение недоступно."};
 if(current)current.status="done";
 const name=isDash?"Рывок: +"+result.added+" фут.":"Движение: "+distance+" фут. (потрачено "+result.cost+")";
 commitUndo(c,before,isDash?"Рывок":"Движение");save(c);
 const message=movementResult(c,result,name);toast(message);return {status:"done",message};
}
async function executePlannerCommand(command){
 const c=active(),k=command?.kind;if(!c)return {status:"blocked",message:"Персонаж не выбран."};
 try{
  const blocked=message=>({status:"blocked",message}),done=message=>({status:"done",message});
  if(k==="dash")return runMoveStep(c,{ref:"dash",movementMode:command.mode||"walk",movementOverride:command.allowOverride===true});
  const before=undoSnapshot(c,{plan:k==="next-turn"});
  let label,message;
  if(k==="reset-movement"){M.clearMovement(c);label="Сброс движения";message="Счётчики движения текущего хода сброшены. Настроенные скорости сохранены.";}
  else if(k==="movement-config"){
   const next=structuredClone(c.movement),nullable=(value,max)=>{if(value==null||value==="")return null;const n=Number(value);if(!Number.isInteger(n)||n<0||n>max)throw Error("Введите целое неотрицательное число до "+max+".");return n;};
   for(const mode of ["fly","swim","climb","burrow"])if(Object.hasOwn(command.speeds||{},mode))next.speeds[mode]=nullable(command.speeds[mode],9999);
   if(Object.hasOwn(command,"override"))next.override=nullable(command.override,99999);
   c.movement=M.normalizeMovement(next);label="Настройки движения";message="Скорости и ручной бюджет обновлены.";
  }else if(k==="next-turn"){
   const expired=M.advanceTurn(c),old=c.actionPlan;
   const steps=command.repeat===true?old.steps.map(s=>({...structuredClone(s),id:M.id(),status:"planned"})):[];
   c.actionPlan=M.normalizeActionPlan({turn:Math.min(999999,old.turn+1),steps});
   label="Следующий ход";message="Ход "+c.actionPlan.turn+". Движение сброшено."+(expired.length?" Завершены эффекты: "+expired.join(", ")+".":"");
  }else return blocked("Неизвестная команда карты действий.");
  commitUndo(c,before,label);save(c);return done(message);
 }catch(err){return {status:"blocked",message:err.message||"Не удалось выполнить команду."};}
}
async function executePlanStep(step){
 const c=active();if(!c||!step||step.status==="done")return {status:"blocked",message:"Шаг недоступен."};
 try{
  const blocked=message=>({status:"blocked",message}),done=message=>({status:"done",message});
  const incap=M.incapacitated(c),dead=M.dead(c),manualMessage=(name)=>"Отметка вручную: "+name+(incap?". Состояние ограничивает реальные действия; проверьте с мастером.":"");
  const spend=usesReaction(step),currentReaction=spend?pendingStep(c,step):null;
  if(spend){const reason=M.reactionReason(c)||quickReason(c,step);if(reason)return blocked(reason);}
  const finishReaction=()=>{if(spend){M.spendReaction(c);if(currentReaction)currentReaction.status="done";}};
  if(step.kind==="common"&&["move","dash"].includes(step.ref))return runMoveStep(c,step);
  const mode=["normal","adv","dis"].includes(step.mode)?step.mode:"normal";
  if(step.kind==="feature"){
   const f=featureAvailability(c)?.find(x=>x.id===step.ref);if(!f)return blocked(state.featureState==="ready"?"Способность недоступна при текущих классе, подклассе, уровне и редакции.":"Справочник способностей ещё не доступен.");
   const current=step.id?c.actionPlan?.steps?.find(x=>x.id===step.id):null;
   if(step.id&&(!current||current.status==="done"||["kind","ref","resourceRef","amount","phase","useBinding"].some(k=>current[k]!==step[k])))return blocked("Шаг способности устарел или уже выполнен.");
   if(!step.resourceRef&&!step.useBinding&&!spend)return done(manualMessage(f.name));
   if(dead||incap&&["action","bonus","reaction","extra"].includes(step.phase))return blocked("Персонаж не может явно выполнить это действие в текущем состоянии.");
   const before=undoSnapshot(c,{stepId:step.id||null});let detail="";
   if(step.useBinding){const available=featureAvailability(c)||[],p=M.previewFeatureBinding(c,f.id,available);
    if(!p.ok)return blocked(p.reason||"Привязка способности недоступна.");
    if(p.binding.phase!==step.phase)return blocked("Часть хода привязки изменилась. Уточните шаг перед исполнением.");
    M.useFeatureBinding(c,f.id,available);detail=" · применена привязка способности";
   }else if(step.resourceRef){const r=c.resources.find(x=>x.uid===step.resourceRef),amount=Number(step.amount);
    if(!r||!Number.isInteger(amount)||amount<1||r.max-r.used<amount)return blocked("Связанный ресурс удалён или не хватает зарядов.");
    r.used+=amount;detail=" · вручную потрачено "+amount+" ресурса "+r.name;
   }
   finishReaction();if(current)current.status="done";commitUndo(c,before,"Способность: "+f.name);save(c);
   const message="Отмечена способность: "+f.name+detail+(spend?" · реакция использована":"")+(incap?" · проверьте допустимость с мастером":"");toast(message);return done(message);
  }
  if(step.kind==="spell"){
   const i=c.spells.findIndex(s=>M.spellKey(s)===step.ref);if(i<0)return blocked("Заклинание удалено.");
   if(c.spells[i].level>0&&step.slot==="none")return done(manualMessage(c.spells[i].name+" (без списания)"));if(incap||dead)return blocked("Персонаж не может накладывать заклинания.");
   return await new Promise(resolve=>castSlot(c,i,step,resolve));
  }
  if(step.kind==="resource"){
   if(incap||dead)return blocked("Нельзя применять боевую способность в текущем состоянии.");const row=c.resources.find(r=>r.uid===step.ref),amount=Math.max(1,Number(step.amount)||1);
   if(!row||!Number.isInteger(amount)||row.max-row.used<amount)return blocked("Ресурс удалён или не хватает зарядов.");
   const before=undoSnapshot(c,{stepId:currentReaction?.id||null});row.used+=amount;finishReaction();commitUndo(c,before,"Расход ресурса: "+row.name);save(c);const message=row.name+": потрачено "+amount+", осталось "+(row.max-row.used);toast(message);return done(message);
  }
  let key=null;
  if(step.kind==="attack"){const i=c.attacks.findIndex(a=>a.uid===step.ref);if(i<0)return blocked("Атака удалена.");if(!M.attackAvailable(c,c.attacks[i]))return blocked("Атака недоступна в активном комплекте.");if(step.roll==="none")return done(manualMessage(c.attacks[i].name));if(incap||dead)return blocked("Персонаж не может атаковать.");const k=["attack","damage","critical"].includes(step.roll)?step.roll:"attack";key=k+":"+i;}
  else if(step.kind==="ability"&&Object.hasOwn(A,step.ref))key="mod:"+step.ref;
  else if(step.kind==="skill"&&Object.hasOwn(SK,step.ref))key="skill:"+step.ref;
  else if(step.kind==="save"&&Object.hasOwn(A,step.ref))key="save:"+step.ref;
  else if(["ability","skill","save"].includes(step.kind))return blocked("Проверка недоступна.");
  if(key){const [kind,id]=key.split(":");if(["attack","mod","skill","save"].includes(kind)){const check=M.rollEffects(c,kind,kind==="attack"?c.attacks[+id]?.uid:id,state.context,mode);if(check.blocked)return blocked(check.reasons.join("; ")||"Бросок недоступен.");}
   const out=doRoll(c,key,mode,spend?()=>{const before=undoSnapshot(c,{stepId:currentReaction?.id||null});finishReaction();commitUndo(c,before,"Использование реакции");}:null);if(!out)return blocked("Бросок недоступен.");return out.result.blocked?blocked(out.result.detail):done(out.label+": "+out.result.detail);}
  if(["common","custom"].includes(step.kind))return done(manualMessage(step.label||"действие"));
  return blocked("Неизвестный тип шага.");
 }catch(err){return {status:"blocked",message:err.message||"Не удалось выполнить шаг."};}
}
async function openSpellDetail(id,c){const card=state.catalog.find(x=>x.id===id);if(!card)return;const token={character:c.id,id};state.detailToken=token;const d=document.querySelector("#spell-detail"),body=d.querySelector(".spell-detail-body");const live=()=>state.detailToken===token&&state.active===c.id&&d.open;d.querySelector("h2").textContent=card.name;body.textContent="Загрузка…";d.showModal();try{const url=new URL(card.href,location.href);if(url.origin!==location.origin)throw Error();const response=await fetch(url,{credentials:"same-origin"});if(!response.ok)throw Error();const doc=new DOMParser().parseFromString(await response.text(),"text/html");if(!live())return;const article=doc.querySelector("article[data-spell-roll-card]")||doc.querySelector("article")||doc.querySelector("main");if(!article)throw Error();body.textContent="";// Build only inert text/list/table nodes; never import served HTML or handlers.
 const clean=(src,dest)=>{for(const child of src.childNodes){
  if(child.nodeType===3){dest.append(document.createTextNode(child.data));continue;}
  if(child.nodeType!==1||child.matches("script,style,svg,button,form,input,img,iframe,object,embed,template,nav,[hidden],.workshop-variant-entry,[aria-hidden=true]"))continue;
  const tag=child.localName;
  if(["p","ul","ol","li","blockquote","table","thead","tbody","tr","td","th","strong","b","em","i","br","h2","h3","h4","summary","details"].includes(tag)){
   const out=document.createElement(tag);if(tag==="details")out.open=child.classList.contains("spell-edition")?child.querySelector("summary")?.textContent.includes(c.edition):child.open;
   clean(child,out);dest.append(out);
  }else if(tag!=="h1"){clean(child,dest);}
 }};
 clean(article,body);globalThis.AlloriaMonsterRolls?.enhanceSpell(body,cardCastingMod(c,id));}catch{if(live())body.textContent="Описание не удалось загрузить. Повторите позже.";} }
const spellDetail=document.querySelector("#spell-detail");spellDetail?.addEventListener("click",e=>{if(e.target===spellDetail||e.target.closest("[data-detail-close]"))spellDetail.close();});
function downloadJSON(payload,filename,maxBytes=M.OWN_JSON_LIMIT,rawRecovery=false){
 const text=JSON.stringify(payload),blob=new Blob([text],{type:"application/json"});
 if(!rawRecovery&&blob.size>maxBytes){
  const limit=(maxBytes/1000000).toLocaleString("ru");
  toast("JSON превышает безопасный предел "+limit+" МБ. "+(maxBytes<M.OWN_JSON_LIMIT?"Экспортируйте полный JSON листа; данные не изменены.":"Экспортируйте отдельные листы или скачайте исходные данные в разделе восстановления."));
  return false;
 }
 const link=document.createElement("a"),url=URL.createObjectURL(blob);link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 return true;
}
function downloadBackup(){
 if(state.chars.length>2000){toast("Слишком много листов для одного архива. Экспортируйте некоторые отдельно.");return;}
 downloadJSON({format:"alloria-characters-backup",version:1,characters:state.chars}, "alloria-characters-"+new Date().toISOString().slice(0,10)+".json");
}
function normalizeCopies(rows){
 const ids=new Set(state.chars.map(c=>c.id));
 return rows.map(raw=>{
  const c=M.normalizeForStorage(raw);do{c.id=M.id();}while(ids.has(c.id));ids.add(c.id);return c;
 });
}
function informLongTexts(rows){
 const count=rows.reduce((n,c)=>n+M.longTextWarnings(c).length,0);
 return count?" Длинные текстовые поля ("+count+") сохранены полностью; рекомендуемый размер превышен.":"";
}
async function addCopies(rows){
 if(!state.db){state.persist=false;state.chars.push(...rows);for(const c of rows)save(c);switchChar(rows[0].id);return false;}
 await queueStorage(()=>S.addBatch(state.db,rows));
 for(const c of rows)state.revisions.set(c.id,1);
 state.persist=true;state.chars.push(...rows);broadcast(rows.map(c=>c.id));switchChar(rows[0].id);return true;
}
async function restoreBackup(raw){
 if(state.restoringBackup)throw Error("Восстановление уже выполняется.");
 if(raw.format!=="alloria-characters-backup"||raw.version!==1||!Array.isArray(raw.characters)||raw.characters.length>2000)throw Error("Некорректный архив листов.");
 if(!raw.characters.length)throw Error("В архиве нет персонажей.");
 const rows=normalizeCopies(raw.characters);
 if(!confirm("Добавить "+rows.length+" листов отдельными копиями? Уже сохранённые персонажи не будут заменены."))return false;
 state.restoringBackup=true;syncStorageUI();
 let persistent;
 try{persistent=await addCopies(rows);}
 catch{throw Error("Архив не восстановлен: браузер не смог сохранить все копии. Ни один новый лист не добавлен, старые данные не изменены. Проверьте свободное место и попробуйте снова.");}
 finally{state.restoringBackup=false;syncStorageUI();}
 toast((persistent?"Сохранено листов из копии: ":"Добавлено только в текущую сессию: ")+rows.length+(persistent?". Старые листы сохранены.":". Автосохранение недоступно; экспортируйте их до перезагрузки.")+informLongTexts(rows));return true;
}
function download(c){
 downloadJSON(c,(c.name||"character").replace(/[\\/:*?"<>|]/g,"_").slice(0,100)+".json");
}
async function readSaved(){
 const rows=await S.rows(state.db),characters=[],revisions=new Map(),unreadable=[];
 for(const raw of rows){
  try{
   if(!S.validEnvelope(raw))throw Error("Повреждённая оболочка записи.");
   if(raw.deleted)continue;
   const c=M.normalizeForStorage(raw.data);if(c.id!==raw.id)throw Error("Несовпадающий ID.");
   characters.push(c);revisions.set(c.id,raw.revision);
  }catch(err){unreadable.push({raw,reason:err.message||"Неизвестная версия записи."});}
 }
 return {characters,revisions,unreadable};
}
async function reloadSaved(){
 if(!state.db)throw Error("Хранилище недоступно. Скачайте исходные данные.");
 await state.saveChain;
 if(state.unsaved.size&&!confirm("Есть НЕСОХРАНЁННЫЕ изменения. Перед перечитыванием скачайте их JSON или исходные данные. Всё равно перечитать сохранённые листы?"))return;
 else if(!state.unsaved.size&&!confirm("Перечитать актуальные сохранённые листы? Конфликтные черновики останутся в разделе восстановления."))return;
 await recoverJournals();
 const saved=await readSaved();
 clearRollToasts();state.undo=null;clearCharacterDialogs();
 state.chars=saved.characters;state.revisions=saved.revisions;state.unreadable=saved.unreadable;
 state.stale.clear();state.conflicts.clear();state.unsaved.clear();state.storageChanged=false;state.persist=true;
 state.recoveryCount=(await S.drafts(state.db).catch(()=>[])).filter(pendingDraft).length;
 const id=state.chars.some(c=>c.id===state.active)?state.active:state.chars[0]?.id||null;
 state.active=id;localSet(ACTIVE_KEY,id||"");state.journalFailed.clear();render();syncStorageUI();toast("Актуальные сохранения загружены. Конфликтные черновики не удалены.");
}
function pendingRecovery(){
 return {unsaved:[...state.unsaved.values(),...Array.from(state.pendingWrites.values(),r=>r.snapshot)],
  journal:journalRows().map(r=>r.entry||{key:r.key,raw:r.raw}),external:state.externalRecovery||[]};
}
function exportPendingRecovery(){
 downloadJSON({format:"alloria-data-recovery",version:1,...pendingRecovery()},"alloria-аварийные-копии.json",Infinity,true);
 toast("Аварийные копии скачаны. Сохранённые листы не изменены.");
}
async function recoveryPayload(){
 const current=await S.readRaw(indexedDB,S.STORAGE_DB).catch(err=>({error:err.message}));
 const legacy=await S.legacyRows(indexedDB).catch(err=>({error:err.message}));
 return {format:"alloria-data-recovery",version:1,current,legacy,...pendingRecovery()};
}

async function restoreRawArchive(raw){
 if(raw.version!==1)throw Error("Неизвестная версия исходного архива. Файл не изменён.");
 let candidates=[];
 const take=list=>{if(Array.isArray(list)){if(candidates.length+list.length>2000)throw Error("В исходном архиве более 2000 записей. Восстанавливайте отдельные JSON; сам архив не изменён.");for(const row of list)candidates.push(row);}};
 take((Array.isArray(raw.current?.characters)?raw.current.characters:[]).filter(row=>!row?.deleted).map(row=>row?.data??row));
 take((Array.isArray(raw.current?.recovery)?raw.current.recovery:[]).map(row=>row?.snapshot));
 take(raw.legacy?.rows);take(raw.unsaved);take((Array.isArray(raw.journal)?raw.journal:[]).map(row=>row?.snapshot??row));take(raw.external);
 if(candidates.length>2000)throw Error("В исходном архиве более 2000 записей. Восстанавливайте отдельные JSON; сам архив не изменён.");
 const accepted=[],unknown=[],seen=new Set();
 for(const item of candidates){
  if(item===undefined)continue;
  const signature=JSON.stringify(item);if(seen.has(signature))continue;seen.add(signature);
  try{M.normalizeForStorage(item);accepted.push(item);}catch{unknown.push(item);}
 }
 if(!accepted.length&&!unknown.length)throw Error("В архиве нет записей.");
 if(!confirm("В исходном архиве "+accepted.length+" читаемых листов и "+unknown.length+" неподдерживаемых записей. Добавить читаемые листы отдельными копиями, а неподдерживаемые оставить как исходные данные для выгрузки? Текущие листы не изменятся."))return;
 if(accepted.length){
  const rows=normalizeCopies(accepted);await addCopies(rows);
 }
 // The source file remains unchanged. Keep unsupported rows independently
 // so they cannot make a readable character fail initialization.
 for(const item of unknown)if(state.db){
  try{await queueStorage(()=>S.preserveRaw(state.db,item));state.recoveryCount++;}
  catch{(state.externalRecovery ||= []).push(item);state.persist=false;}
 }else{(state.externalRecovery ||= []).push(item);state.persist=false;}
 syncStorageUI();toast("Добавлено копий: "+accepted.length+". Неподдерживаемые исходные записи: "+unknown.length+".");
}

async function rememberImportRaw(raw,reason){
 if(state.db)try{await queueStorage(()=>S.preserveRaw(state.db,raw,reason));state.recoveryCount++;syncStorageUI();return true;}catch{}
 (state.externalRecovery ||= []).push(raw);state.persist=false;syncStorageUI();return false;
}
async function exportRawRecovery(){
 const payload=await recoveryPayload();
 // A raw recovery file is deliberately not auto-imported. It retains
 // future/unknown rows and is not constrained by our normalized import size.
 downloadJSON(payload,"alloria-исходные-данные-"+new Date().toISOString().slice(0,10)+".json",Infinity,true);
 toast("Исходные данные скачаны без нормализации. Для восстановления обычных листов выберите отдельные копии.");
}
async function exportLegacy(){
 const legacy=await S.legacyRows(indexedDB);
 if(!legacy.rows.length){toast("Старое хранилище не содержит читаемых листов.");return;}
 // Never normalize the old raw export, including unknown schema.
 downloadJSON({format:"alloria-data-recovery",version:1,legacy}, "alloria-v1-исходная-копия.json",Infinity,true);
 toast("Скачана точная копия старых записей.");
}
async function importLegacyCopies(){
 const legacy=await S.legacyRows(indexedDB),valid=[];let skipped=0;
 for(const raw of legacy.rows)try{M.normalizeForStorage(raw);valid.push(raw);}catch{skipped++;}
 if(!valid.length){toast("Нет поддерживаемых листов. Непрочитанные оригиналы можно скачать отдельно.");return;}
 if(!confirm("Импортировать "+valid.length+" старых листов отдельными копиями? Актуальные листы не изменятся."+(skipped?" Неподдерживаемые записи ("+skipped+") останутся в исходном хранилище.":"")))return;
 if(modal.open)modal.close();const rows=normalizeCopies(valid),saved=await addCopies(rows);
 toast((saved?"Сохранено":"Добавлено временно")+" старых копий: "+rows.length+"."+informLongTexts(rows)+(skipped?" Неподдерживаемые записи можно выгрузить как исходные.":""));
}
async function restoreConflict(key,token){
 if(!state.db)throw Error("Хранилище недоступно.");
 const records=await S.drafts(state.db),draft=records.find(x=>x.id===key&&x.token===token);
 if(!draft||draft.recoveredId)throw Error("Черновик уже изменён или восстановлен. Откройте список заново.");
 if(!confirm("Сохранить конфликтный черновик отдельным персонажем? Актуальный лист не изменится."))return;
 const [c]=normalizeCopies([draft.snapshot]);
 await queueStorage(()=>S.restoreDraft(state.db,key,token,c));
 state.revisions.set(c.id,1);state.chars.push(c);broadcast([c.id]);if(draft.kind!=="migration-original")state.recoveryCount=Math.max(0,state.recoveryCount-1);
 if(modal.open)modal.close();switchChar(c.id);toast("Черновик сохранён как самостоятельный лист. Исходная версия тоже сохранена.");
}
async function openStorageRecovery(){
 const token=M.id();state.recoveryDialog=token;
 modalBody.innerHTML='<div class="modal-head"><h2>Восстановление данных</h2>'+button("Закрыть ×","close-modal")+'</div><p>Чтение локальных данных…</p>'+button("Скачать аварийные копии сейчас","storage-export-pending");
 if(!modal.open)modal.showModal();
 await state.saveChain;
 await recoverJournals();
 const drafts=state.db?await S.drafts(state.db).catch(()=>[]):[];
 if(!modal.open||state.recoveryDialog!==token)return;
 state.recoveryCount=drafts.filter(pendingDraft).length;
 const renderDraft=d=>{
  const name=typeof d.snapshot?.name==="string"?d.snapshot.name:(d.sourceId||"Исходная запись"),supported=M.ownSchema(d.snapshot?.schema);
  return '<li><strong>'+E(name)+'</strong><span> · '+E(d.recoveredId?"Уже сохранена копия":d.kind==="migration-original"?"Исходник первой миграции":d.kind==="unsupported"||d.kind==="legacy"?"Исходная запись":d.kind==="delete-conflict"?"Удаление отменено":d.kind==="interrupted"?"Аварийная копия":"Конфликтная копия")+'</span>'+
   (supported&&!d.recoveredId?button("Сохранить отдельным листом","storage-restore-draft",'data-id="'+attr(d.id)+'" data-token="'+attr(d.token)+'"'):"")+
   (d.reason?'<p>'+E(d.reason)+'</p>':"")+'</li>';
 };
 const rows=drafts.filter(d=>d.kind!=="migration-original").map(renderDraft).join(""),originals=drafts.filter(d=>d.kind==="migration-original");
 modalBody.innerHTML='<div class="modal-head"><h2>Восстановление данных</h2>'+button("Закрыть ×","close-modal")+'</div>'+
  '<p>Каждая вкладка сохраняет только известную ей версию. При конфликте ваши правки остаются отдельным черновиком, а сохранённая версия не перезаписывается. Аварийная копия при прерванном сохранении восстанавливается отдельно. Для очень больших листов или при заполнении памяти аварийная копия может быть недоступна; дождитесь подтверждения либо скачайте JSON.</p>'+
  '<div class="storage-tools">'+button("Перечитать актуальные листы","storage-reload")+button("Скачать исходные данные","storage-export-raw")+button("Скачать аварийные копии сейчас","storage-export-pending")+'</div>'+
  '<h3>Старая версия сайта (v1)</h3><p>Старое хранилище не удаляется. После первой миграции изменения, сделанные в старой версии сайта, не копируются автоматически. При необходимости импортируйте их отдельными листами.</p>'+
  '<div class="storage-tools">'+button("Скачать исходную копию v1","storage-export-legacy")+button("Импортировать сохранения v1 как копии","storage-import-legacy")+'</div>'+
  '<h3>Черновики и непрочитанные записи</h3>'+(rows?'<ul class="storage-recovery-list">'+rows+'</ul>':'<p>Конфликтных черновиков нет.</p>')+
  (originals.length?'<details><summary>Исходные версии первой миграции ('+originals.length+')</summary><ul class="storage-recovery-list">'+originals.map(renderDraft).join("")+'</ul></details>':"")+
  (state.unreadable.length?'<p>Непрочитанные записи: '+state.unreadable.length+'. Они сохранены в исходном виде; скачайте исходные данные.</p>':"")+
  (state.unsaved.size?'<p>Несохранённые изменения в текущей вкладке: '+state.unsaved.size+'. Последние правки могут отсутствовать в предыдущем черновике. Экспортируйте JSON перед закрытием.</p>':"")+(state.journalUnrecovered?'<p>Неперенесённые аварийные записи: '+state.journalUnrecovered+'. Скачайте аварийные копии.</p>':"");
 syncStorageUI();
}
function makePrint(c){const print=document.querySelector("#print-sheet");if(state.view==="classic"){print.innerHTML=classic(c,true);if(typeof print.querySelectorAll==="function"){for(const node of print.querySelectorAll("input,textarea,select")){if(node.closest(".paper-edit")||node.hasAttribute("data-class-index")){if(node.hasAttribute("data-class-index"))node.closest("label")?.remove();continue;}const span=document.createElement("span");span.className="paper-printed-value";span.textContent=node.type==="checkbox"?(node.checked?"✓":"□"):node.tagName==="SELECT"?(node.selectedOptions[0]?.textContent||""):node.value;if(node.tagName==="TEXTAREA"&&node.dataset.path)span.dataset.richPrint=node.dataset.path;node.replaceWith(span);}for(const node of print.querySelectorAll("button")){if(node.classList.contains("rank-control")){const span=document.createElement("span");span.className="paper-printed-rank";span.textContent=node.classList.contains("rank-2")?"◆":node.classList.contains("rank-1")?"●":"○";node.replaceWith(span);}else if(node.dataset.derived||node.classList.contains("spell-link")){const span=document.createElement("span");span.className="paper-printed-value";span.textContent=node.textContent;node.replaceWith(span);}else node.remove();}for(const d of print.querySelectorAll(".paper-details"))d.open=true;}window.AlloriaSheetLayout?.decoratePrint(print,c);return;}const pr=(k,v)=>'<span data-rich-print="'+attr(k)+'">'+E(v)+'</span>';const line=(n,v)=>'<div class="print-field"><b>'+E(n)+'</b><span>'+E(v)+'</span></div>';
 const block=(n,v,key)=>v?'<section class="print-block"><h3>'+E(n)+'</h3><p data-rich-print="'+attr(key)+'">'+E(v)+'</p></section>':"";
 print.innerHTML='<header class="print-heading"><div><h1>'+E(c.name)+'</h1><p>'+E(c.classes.map(x=>[x.name,x.subclass,x.level+" ур."].filter(Boolean).join(" · ")).join(" / "))+'</p></div>'+(c.portrait?'<img src="'+attr(c.portrait)+'" alt="Портрет">':"")+'</header><div class="print-grid">'+line("Раса",c.race)+line("Предыстория",c.background)+line("Мировоззрение",c.alignment)+line("Опыт",c.xp)+line("Уровень",M.level(c))+line("Мастерство",M.signed(M.pb(c)))+line("КД",M.armorClass(c).total)+line("Хиты",c.hp.current+"/"+M.effectiveMaxHP(c))+line("Временные хиты",c.hp.temp)+line("Скорость",M.effectiveSpeed(c))+line("Инициатива",M.signed(M.initiative(c)))+line("Пассивная внимательность",M.passive(c))+'</div><h2>Характеристики</h2><div class="print-abilities">'+Object.entries(A).map(([k,l])=>'<div class="print-block"><h3>'+E(l)+' '+M.score(c,k)+' ('+M.signed(M.mod(c,k))+')</h3>'+line("Спасбросок",M.signed(M.save(c,k)))+Object.entries(SK).filter(([,v])=>v[1]===k).map(([s,v])=>line(v[0],M.signed(M.skill(c,s))+(c.skills[s].rank===2?" (К)":c.skills[s].rank===1?" (В)":""))).join("")+'</div>').join("")+'</div><h2>Атаки</h2><table><thead><tr><th>Название</th><th>Атака</th><th>Урон</th><th>Тип / заметки</th></tr></thead><tbody>'+c.attacks.map((a,j)=>'<tr><td>'+E(a.name)+'</td><td>'+M.signed(M.attack(c,a))+'</td><td>'+E(a.damage+(M.damageBonus(c,a)?M.signed(M.damageBonus(c,a)):""))+'</td><td>'+E(a.type)+(a.type&&a.notes?" · ":"")+pr("attacks."+j+".notes",a.notes)+'</td></tr>').join("")+'</tbody></table><h2>Ресурсы и состояние</h2><div class="print-grid">'+block("Состояния",c.conditions,"conditions")+line("Концентрация",c.concentration)+line("Истощение",c.exhaustion)+line("Вдохновение",c.inspiration?"Да":"Нет")+line("Спасброски смерти",c.death.success+" успеха / "+c.death.fail+" провала")+line("Кости хитов",c.classes.map(x=>"d"+x.die+" "+(x.level-x.used)+"/"+x.level).join(", "))+'</div>'+c.resources.map((r,j)=>line(r.name,(r.max-r.used)+"/"+r.max)+pr("resources."+j+".notes",r.notes)).join("")+M.classResult(c).grants.filter(g=>g.kind==="resource"&&M.classResourceMax(g,c)!=null).map(g=>line(g.name+" · "+g.className,classResourceValue(c,g))).join("")+block("Умения и способности",c.features,"features")+block("Черты",c.feats,"feats")+block("Владения",c.proficiencies,"proficiencies")+grantedProficiencies(c)+'<h2>Заклинания</h2>'+c.classes.filter(x=>x.magic).map(x=>line(x.name,A[x.magic]+" · СЛ "+M.magicDC(c,x)+" · атака "+M.signed(M.magicAttack(c,x)))).join("")+'<div class="print-grid">'+c.slots.map((s,i)=>line((i+1)+" ур.",(s.max-s.used)+"/"+s.max)).join("")+line("Магия договора",(c.pact.max-c.pact.used)+"/"+c.pact.max+" ("+c.pact.level+" ур.)")+'</div>'+Array.from({length:10},(_,i)=>{const s=c.spells.map((x,j)=>({x,j})).filter(({x})=>x.level===i);return s.length?'<section class="print-block"><h3>'+(i===0?"Заговоры":i+" уровень")+'</h3><ul>'+s.map(({x,j})=>'<li>'+E(x.name)+(x.level>0&&M.spellReady(c,x)?" ("+E(prepLabels[M.spellMode(c,x)])+")":"")+' — '+E(x.className)+(x.notes?' · '+pr("spells."+j+".notes",x.notes):'')+'</li>').join("")+'</ul></section>':"";}).join("")+block("Инвентарь",c.inventory,"inventory")+line("Монеты",Object.entries(c.money).map(([k,v])=>k.toUpperCase()+" "+v).join(" · "))+block("Внешность",c.appearance,"appearance")+block("История и цели",c.story,"story")+block("Заметки",c.notes,"notes");window.AlloriaSheetLayout?.decoratePrint(print,c);}
// Per-row formatting belongs to the row, not to the numeric position left by a deletion.
function removeNotedRow(c,group,i){
 if(!["attacks","resources","spells"].includes(group)||!Number.isInteger(i)||i<0||i>=c[group].length)return;
 c[group].splice(i,1);if(!c.richText)return;
 const next={};for(const [k,v] of Object.entries(c.richText)){
  const [g,n,field]=k.split(".");if(g!==group||field!=="notes"||!/^\d+$/.test(n)){next[k]=v;continue;}
  if(+n!==i)next[g+"."+(+n>i?+n-1:+n)+".notes"]=v;
 }c.richText=next;for(const k of [...attackModes.keys()])if(k.startsWith(c.id+":"+(group==="attacks"?"attack":group==="spells"?"spell":"unused")+":"))attackModes.delete(k);
}
function action(e){const btn=e.target.closest("button");if(!btn)return;if(btn.dataset.select){switchChar(btn.dataset.select);return;}const a=btn.dataset.action;if(!a)return;const c=active(),i=Number(btn.dataset.index);try{if(a==="new"){newChar();return;}if(a==="import"){document.querySelector("#import-file").click();return;}if(a==="close-modal"){state.recoveryDialog=null;cancelPendingCast();clearLoadoutDrafts();modal.close();return;}if(a==="backup"){downloadBackup();return;}if(a==="restore-backup"){document.querySelector("#import-file").click();return;}
 if(a.startsWith("storage-")){
  const job=({"storage-recovery":()=>openStorageRecovery(),"storage-reload":()=>reloadSaved(),"storage-export-raw":()=>exportRawRecovery(),"storage-export-pending":()=>exportPendingRecovery(),"storage-export-legacy":()=>exportLegacy(),"storage-import-legacy":()=>importLegacyCopies(),"storage-restore-draft":()=>restoreConflict(btn.dataset.id,btn.dataset.token)})[a];
  if(job)Promise.resolve().then(job).catch(err=>toast(err.message||"Операция восстановления не выполнена."));return;
 }
 if(!c)return;
 if(a.startsWith("opt-")){
  try{optionAction(c,a.slice(4),btn.dataset.value,modalBody.contains(btn));}
  catch(err){const node=optionEl("error");if(modal.open&&node){node.textContent=err.message;node.scrollIntoView({block:"nearest"});}else toast(err.message);}
  return;
 }
 if(a.startsWith("grimoire-")){grimoireAction(a,btn,c);return;}
 const before=undoActions.has(a)?undoSnapshot(c):null;const undoLabel=a==="equipment-apply"?"Выбор комплекта снаряжения":btn.textContent?.trim()||({"confirm-short":"Короткий отдых","confirm-long":"Продолжительный отдых","damage":"Урон","heal":"Лечение","slot-apply":"Расчёт ячеек"}[a])||"Изменение ресурса";
 switch(a){
 case"character-search":openSheetSearch(c);return;
 case"play-hud-toggle":c.playHudHidden=!c.playHudHidden;refreshPlayHud(c);save(c);app.querySelector('[data-action="play-hud-toggle"]')?.focus({preventScroll:true});return;
  case"equipment-open":state.equipmentDraft=null;state.equipmentPending=null;equipmentList(c);return;
 case"equipment-create":case"equipment-edit":case"equipment-rename":case"equipment-copy":equipmentForm(c,a.slice("equipment-".length),btn.dataset.id||"");return;
 case"equipment-form-save":try{equipmentFormSave(c);}catch(err){const n=modalBody.querySelector("[data-equipment-error]");if(n)n.textContent=err.message;else toast(err.message);}return;
 case"equipment-delete":{const kit=(c.equipmentLoadouts||[]).find(x=>x.id===btn.dataset.id);if(!kit)return;if(!confirm("Удалить комплект «"+kit.name+"»?"+(c.activeEquipmentLoadout===kit.id?" Активный выбор будет сброшен.":"")+" Ручные настройки не удаляются."))return;guardManagerResult(M.deleteEquipmentLoadout(c,kit.id));save(c);render();equipmentList(c);return;}
 case"equipment-preview":equipmentPreview(c,btn.dataset.id||"");return;
 case"equipment-apply":{if(!state.equipmentPending||state.equipmentPending.id!==(btn.dataset.id||""))throw Error("Предпросмотр устарел.");guardManagerResult(M.applyEquipmentLoadout(c,state.equipmentPending.id));state.equipmentPending=null;modal.close();toast(M.activeLoadout(c)?"Выбран комплект: "+M.activeLoadout(c).name:"Обычные настройки восстановлены.");break;}
 case"prep-sets-open":state.prepSetPending=null;state.prepSetForm=null;prepSetList(c);return;
 case"prep-set-create":case"prep-set-update":case"prep-set-rename":case"prep-set-copy":prepSetForm(c,a.slice("prep-set-".length),btn.dataset.id||"");return;
 case"prep-set-form-save":try{prepSetFormSave(c);}catch(err){const n=modalBody.querySelector("[data-prep-set-error]");if(n)n.textContent=err.message;else toast(err.message);}return;
 case"prep-set-delete":{const set=(c.preparationSets||[]).find(x=>x.id===btn.dataset.id);if(!set)return;if(!confirm("Удалить сохранённый набор «"+set.name+"»? Текущая подготовка не изменится."))return;guardManagerResult(M.deletePreparationSet(c,set.id));save(c);render();prepSetList(c);return;}
 case"prep-set-preview":prepSetPreview(c,btn.dataset.id);return;
 case"prep-set-apply":{if(!state.prepSetPending||state.prepSetPending!==btn.dataset.id)throw Error("Предпросмотр устарел.");const out=M.applyPreparationSet(c,state.prepSetPending);if(!out.applied){toast((out.warnings||[]).join(" · ")||"Применение недоступно.");return;}state.prepSetPending=null;modal.close();toast("Набор применён: изменено "+(out.count??out.changes?.length??0)+" заклинаний.");break;}
 case"effects-open":state.effectsDraft=structuredClone(c.effects||[]);editEffects(c);return;
 case"effects-add":if(state.effectsDraft.length>=100){toast("Можно сохранить до 100 эффектов.");return;}state.effectsDraft.push(M.effectRow());editEffects(c);return;
 case"effects-remove":state.effectsDraft.splice(i,1);editEffects(c);return;
 case"effects-save":{for(const x of state.effectsDraft){try{if(!x.name.trim())throw Error("Укажите название.");x.formula=x.formula.replace(/−/g,"-");x.used=Math.min(x.used,x.maxUses);const error=M.effectError(x);if(error)throw Error(error);}catch(err){const node=modalBody.querySelector("[data-effects-error]");if(node)node.textContent=(x.name||"Эффект")+": "+err.message;return;}}c.effects=state.effectsDraft;state.effectsDraft=null;M.syncConcentration(c);modal.close();break;}
 case"slot-preview":slotPreview(c);return;
 case"slot-apply":{let result=M.applySlotSuggestion(c);if(result.requiresConfirmation){if(!confirm("Новый максимум меньше уже потраченных ячеек. Уменьшить число потраченных ячеек до нового максимума?"))return;result=M.applySlotSuggestion(c,{allowTrim:true});}if(!result.applied){toast((result.warnings||[]).join(" · ")||"Расчёт не применён.");return;}modal.close();toast("Ячейки рассчитаны. Проверьте числа для домашних правил.");break;}
 case"undo":undoLast(c);return;


 case"class-special":case"class-special-apply":{
  const fid=btn.dataset.id,gid=btn.dataset.grant,g=M.classResult(c).special?.find(x=>x.featureId===fid&&x.id===gid);if(!g)throw Error("Особенность недоступна.");
  const card=state.catalog.find(x=>x.id===g.spell.id),profiles=card?M.spellAccess(card,"","",c.edition).filter(p=>p.level.includes(String(g.spell.level))):[],profile=profiles.length===1?profiles[0]:null;
  const meta={unknownProfile:!profile,ritual:false,concentration:profile?.concentration?.includes("true"),components:profile?.components};
  if(a==="class-special"){const v=M.specialCasting(c,fid,gid,meta);modalBody.innerHTML='<h2>'+E(g.spell.name)+'</h2><p>'+E(g.note||g.source)+'</p>'+v.errors.map(x=>'<p class="warning">'+E(x)+'</p>').join("")+'<label>Расход <select id="cf-cost"><option value="">Выберите способ</option>'+v.choices.map(x=>'<option value="'+attr(x.kind+":"+(x.index??""))+'">'+E(x.kind==="wildShape"?v.charge.name:x.kind==="pact"?"Ячейка магии договора":"Ячейка "+x.level+" ур.")+' · '+x.available+'</option>').join("")+'</select></label>'+button("Подтвердить применение","class-special-apply",'data-id="'+attr(fid)+'" data-grant="'+attr(gid)+'" '+(!v.choices.length?'disabled':''),"primary")+button("Отмена","close-modal");if(!modal.open)modal.showModal();return;}
  const [kind,idx]=(modalBody.querySelector("#cf-cost").value||"").split(":");if(!kind)throw Error("Выберите способ.");const detail=M.spendSpecial(c,fid,gid,kind,idx===""?null:Number(idx),meta);addCastLog(c,g.spell.name,detail);modal.close();break;}
 case"class-feature-manual":case"class-feature-auto":{const id=btn.dataset.id;if(!eligibleFeature(c,id))throw Error("Особенность недоступна.");M.editClassFeature(c,id,d=>{if(a==="class-feature-manual")d.manual=true;else delete d.manual;});syncClassRules(c);break;}
 case"class-feature-edit":featureEditor(c,btn.dataset.id);return;
 case"class-feature-save":case"class-feature-reset":case"class-feature-hide":case"class-feature-restore":{
  const id=btn.dataset.id,f=eligibleFeature(c,id)?.f;if(!f)throw Error("Особенность больше недоступна.");
  M.editClassFeature(c,id,d=>{if(a==="class-feature-hide")d.hidden=true;else if(a==="class-feature-restore")delete d.hidden;else if(a==="class-feature-reset"){delete d.title;delete d.text;}else{const title=modalBody.querySelector("#cf-title").value.trim(),v=modalBody.querySelector("#cf-text").value;if(!title)throw Error("Укажите название.");if(title===f.name)delete d.title;else d.title=title;if(v===(f.summary||""))delete d.text;else d.text=v;}});if(modal.open)modal.close();syncClassRules(c);break;}
 case"class-feature-choice":classChoiceDialog(c,btn.dataset.id,btn.dataset.choice);return;
 case"class-choice-apply":case"class-choice-clear":{
  const id=btn.dataset.id,def=eligibleFeature(c,id)?.f.choices?.find(x=>x.id===btn.dataset.choice);if(!def||featureEdit(c,id).hidden)throw Error("Выбор устарел.");
  if(a==="class-choice-clear")M.editClassFeature(c,id,d=>{d.choices=(d.choices||[]).filter(x=>x[0]!==def.id);});
  else M.chooseFeature(c,id,def,[...modalBody.querySelectorAll('[name="class-choice"]:checked')].map(i=>i.value));modal.close();syncClassRules(c);break;}
 case"class-cantrip":case"class-cantrip-apply":{
  const g=M.classResult(c).grants.find(g=>g.featureId===btn.dataset.id&&g.id===btn.dataset.grant&&g.kind==="cantripChoice");if(!g)throw Error("Выбор устарел.");
  const list=state.catalog.filter(card=>M.spellAccess(card,g.className,"",c.edition).some(p=>p.level.some(v=>String(v)==="0"))),key="cantrip:"+g.id;
  if(!list.length)throw Error("Нет доступных заговоров в справочнике.");
  const current=featureEdit(c,g.featureId).choices?.find(x=>x[0]===key)?.[1]?.[0]||"";
  if(a==="class-cantrip"){modalBody.innerHTML='<h2>'+E(g.name)+'</h2><label>Заговор <select id="cf-cantrip"><option value="">Не выбран</option>'+list.map(x=>'<option value="'+attr(x.id)+'" '+(x.id===current?'selected':'')+'>'+E(x.name)+'</option>').join("")+'</select></label>'+button("Применить","class-cantrip-apply",'data-id="'+attr(g.featureId)+'" data-grant="'+attr(g.id)+'"',"primary")+button("Отмена","close-modal");if(!modal.open)modal.showModal();return;}
  const val=modalBody.querySelector("#cf-cantrip").value;if(val&&!list.some(x=>x.id===val))throw Error("Заговор недоступен.");M.editClassFeature(c,g.featureId,d=>{d.choices=(d.choices||[]).filter(x=>x[0]!==key);if(val)d.choices.push([key,[val]]);});modal.close();syncClassRules(c);break;}
 case"class-resource-use":case"class-resource-restore":{
  const g=M.classResult(c).grants.find(g=>g.featureId===btn.dataset.id&&g.id===btn.dataset.grant);if(!g)throw Error("Ресурс недоступен.");if(M.changeGrantResource(c,g,a==="class-resource-use"?1:-1))addCastLog(c,g.name,(a==="class-resource-use"?"Потрачено 1":"Возвращено 1")+" · "+classResourceValue(c,g));break;}
 case"feature-to-plan":{if(!featureAvailability(c)?.some(f=>f.id===btn.dataset.id)){toast("Способность недоступна на текущем уровне или в этой редакции.");return;}state.view="actions";render();if(!window.AlloriaCharacterActions?.openFeature(app,btn.dataset.id))toast("Не удалось открыть способность в карте.");return;}
 case"edit-all-attacks":state.view="sheet";render();return;
 case"alchemy-open":state.view="alchemy";render();return;
 case"layout-spells":state.view="spells";render();return;
 case"view":state.view=btn.dataset.view;render();return;
 case"rank":{const group=btn.dataset.rankKind,key=btn.dataset.rankKey;if(!["saves","skills"].includes(group)||!Object.hasOwn(c[group],key))return;c[group][key].rank=(c[group][key].rank+1)%3;break;}
 case"ac-effects":state.acDraft=structuredClone(c.acEffects||[]);editAC(c);return;
 case"ac-add":if(state.acDraft.length>=100){toast("Можно сохранить до 100 эффектов.");return;}state.acDraft.push({id:globalThis.crypto?.randomUUID?.()||"ac-"+Date.now().toString(36)+"-"+state.acDraft.length,name:"Новый эффект",kind:"add",formula:"0",enabled:true});editAC(c);return;
 case"ac-remove":state.acDraft.splice(i,1);editAC(c);return;
 case"ac-save":{for(const r of state.acDraft){try{if(!r.name.trim())throw Error("Укажите название эффекта.");M.acFormula(c,r.formula);}catch(err){const node=modalBody.querySelector("[data-ac-error]");if(node)node.textContent=(r.name||"Эффект")+": "+err.message;return;}}c.acEffects=structuredClone(state.acDraft);state.acDraft=null;modal.close();break;}
 case"prepare-all":case"unprepare-all":M.setAllPrepared(c,a==="prepare-all");break;
 case"spell-attack":{const n=Number(btn.dataset.caster),row=c.classes[n],s=c.spells[i],bonus=row?M.magicAttack(c,row):null;if(!s||bonus===null)return;addLog(c,"Атака: "+s.name,rollWithEffects(c,bonus,"magic",String(n),attackModeValue(c,"spell:"+i)));return;}
 case"roll-mode":state.mode=btn.dataset.mode;render();return;
 case"roll":doRoll(c,btn.dataset.roll);return;
 case"die":{const n=Number(btn.dataset.sides);addLog(c,"d"+n,n===20?rollWithEffects(c,0,"free",""):M.rollFormula("1d"+n));return;}
 case"formula":{const f=document.querySelector("#dice-formula").value,m=f.trim().match(/^1?d20\s*([+-]\s*\d+)?$/i);addLog(c,"Свободный бросок",m?rollWithEffects(c,Number((m[1]||"0").replace(/\s/g,"")),"free",""):M.rollFormula(f));return;}
 case"clear-log":c.log=[];break;
 case"export":download(c);return;
 case"print":makePrint(c);window.print();return;
 case"delete":deleteCharacter(c).catch(err=>toast(err.message||"Не удалось удалить лист."));return;
 case"portrait":document.querySelector("#portrait-file").click();return;
 case"clear-portrait":c.portrait="";break;
 case"add-class":if(M.level(c)<20)c.classes.push(M.classRow());break;
 case"remove-class":if(c.classes.length>1&&confirm("Удалить этот класс и его уровень?"))c.classes.splice(i,1);break;
 case"add-attack":c.attacks.push(M.attackRow());break;
 case"remove-attack":removeNotedRow(c,"attacks",i);break;
 case"add-resource":c.resources.push(M.resourceRow());break;
 case"remove-resource":removeNotedRow(c,"resources",i);break;
 case"spend-resource":c.resources[i].used=Math.min(c.resources[i].max,c.resources[i].used+1);break;
 case"restore-resource":c.resources[i].used=Math.max(0,c.resources[i].used-1);break;
 case"damage":{const amount=M.num(document.querySelector("#hp-amount").value,0,99999);const old=c.hp.current;M.damage(c,amount);M.syncConcentration(c);
 if(old>c.hp.current&&(old-c.hp.current)*2>=M.effectiveMaxHP(c))offerInjury(c,"half");if(c.concentration&&amount>0)toast("Получен урон. Проверьте концентрацию (СЛ "+M.concentrationDC(c,amount)+").");break;}
 case"heal":{const old=c.hp.current;M.heal(c,document.querySelector("#hp-amount").value);
  if(!old&&c.hp.current)offerInjury(c,"return");break;}
 case"death-roll":{const r=rollWithEffects(c,0,"death","");if(r.kept===null){addLog(c,"Спасбросок от смерти",r);break;}if(r.kept===20){M.heal(c,1);offerInjury(c,"return");c.death={success:0,fail:0};}else if(r.kept===1)c.death.fail=Math.min(3,c.death.fail+2);else if(r.total>=10)c.death.success=Math.min(3,c.death.success+1);else c.death.fail=Math.min(3,c.death.fail+1);if(c.death.success===3)offerInjury(c,"return");M.syncConcentration(c);addLog(c,"Спасбросок от смерти",r);break;}
 case"hitdie":if(c.optional.enhanced){if(c.optional.camp)diceDialog(c);else toast("Сначала подтвердите отдых.");return;}addLog(c,"Кость хитов: "+(c.classes[i].name||"класс"),M.hitDie(c,i));break;
 case"short-rest":confirmRest(c,false);return;
 case"long-rest":confirmRest(c,true);return;
 case"confirm-short":if(!completeRest(c,false))return;break;
 case"confirm-long":if(!completeRest(c,true))return;break;
 case"toggle-dice":state.mobileDice=!state.mobileDice;render();return;
 case"arm-inspiration":state.useInspiration=!state.useInspiration;render();return;
 case"condition":M.setCondition(c,btn.dataset.key,!c.activeConditions.includes(btn.dataset.key));c.hp.current=Math.min(c.hp.current,M.effectiveMaxHP(c));break;
 case"concentration-end":M.setConcentration(c,"");break;
 case"concentration-test":if(c.concentration){modalBody.innerHTML='<div class="modal-head"><h2>Проверка концентрации</h2>'+button("×","close-modal")+'</div><label class="field"><span>Полученный урон (после сопротивлений)</span><input id="conc-damage" type="number" min="0" value="10"></label><label class="field"><span>СЛ вручную (необязательно)</span><input id="conc-dc" type="number" min="1" max="99"></label>'+button("Бросок Телосложения","concentration-roll","","primary");modal.showModal();}return;
 case"concentration-roll":{const manual=document.querySelector("#conc-dc").value,dc=manual?M.num(manual,1,99):M.concentrationDC(c,document.querySelector("#conc-damage").value),r=rollWithEffects(c,M.save(c,"con"),"concentration","con");const ok=!r.fail&&!r.blocked&&r.total>=dc;if(!ok)M.setConcentration(c,"");r.outcome=["СЛ "+dc,ok?"Концентрация сохранена":"Концентрация потеряна"];r.detail+=" · "+r.outcome.join(" · ");addLog(c,"Концентрация",r);modal.close();break;}
 case"picker":state.resolveLSS=null;openPicker(c);return;
 case"remove-lss":c.unresolvedSpells.splice(i,1);break;
 case"resolve-lss":state.resolveLSS=i;openPicker(c);return;
 case"picker-reset":openPicker(c);return;
 case"spell-detail":openSpellDetail(btn.dataset.id,c);return;
 case"pick-spell":{const card=state.catalog.find(x=>x.id===btn.dataset.id),level=Number(btn.dataset.level);if(!card||!pickProfiles(card,state.picker,c).some(p=>p.level.some(v=>Number(v)===level)))return;const className=pickClass(card,level,state.picker,c);if(className==null)return;const resolve=state.resolveLSS!=null?c.unresolvedSpells[state.resolveLSS]:null,existing=c.spells.find(x=>x.id===card.id&&M.norm(x.className)===M.norm(className));if(!existing){const s=M.newSpell(c,{id:card.id,name:card.name,level,className,notes:resolve?.notes||""});if(resolve&&typeof resolve.prepared==="boolean")M.setPrepared(c,s,resolve.prepared);c.spells.push(s);}else if(resolve)M.claimImportedSpell(c,existing,resolve);if(resolve){c.unresolvedSpells.splice(state.resolveLSS,1);state.resolveLSS=null;modal.close();}save(c);if(modal.open)renderPicker();render();return;}
 case"remove-spell":{const spell=c.spells[i];if(spell?.autoClass)throw Error("Скройте особенность, предоставляющую заклинание.");if(spell&&(c.concentrationKey?c.concentrationKey===M.spellKey(spell):c.concentration===spell.id))M.setConcentration(c,"");removeNotedRow(c,"spells",i);break;}
 case"slot-spend":c.slots[i].used=Math.min(c.slots[i].max,c.slots[i].used+1);break;
 case"slot-restore":c.slots[i].used=Math.max(0,c.slots[i].used-1);break;
 case"pact-spend":c.pact.used=Math.min(c.pact.max,c.pact.used+1);break;
 case"pact-restore":c.pact.used=Math.max(0,c.pact.used-1);break;
 case"cast-slot":castSlot(c,i);return;
 case"cast-apply":try{applyCast(c);}catch(err){const node=modalBody.querySelector("#cast-error");if(node)node.textContent=err.message;else toast(err.message);}return;
 default:return;
 }
 commitUndo(c,before,undoLabel);save(c);render();
 }catch(err){toast(err.message||"Не удалось выполнить действие.");}}
app.addEventListener("click",action);modal.addEventListener("click",action);
document.querySelector("#import-file").addEventListener("change",async e=>{
 try{
  const file=e.target.files[0];if(!file)return;
  if(file.size>M.OWN_JSON_LIMIT)throw Error("Файл слишком большой (максимум 200 МБ).");
  const raw=JSON.parse(await file.text()),kind=M.importKind(raw,file.size);
  if(kind==="backup"){await restoreBackup(raw);return;}
  if(kind==="recovery"){await restoreRawArchive(raw);return;}
  if(kind==="unsupported"){
   const saved=await rememberImportRaw(raw,"Неподдерживаемая версия листа.");
   throw Error("Версия листа не поддерживается. "+(saved?"Исходный JSON сохранён без изменений в разделе восстановления.":"Исходный JSON удерживается в текущей вкладке; скачайте исходные данные до закрытия."));
  }
  if(kind==="lss"&&state.catalogState==="loading")await state.catalogPromise;
  let c;
  try{c=kind==="sheet"?M.normalizeForStorage(raw):M.importLSS(raw,state.catalog);}
  catch(err){if(kind==="sheet")await rememberImportRaw(raw,err.message||"Не удалось прочитать лист.");throw err;}
  c.id=M.id();state.chars.push(c);switchChar(c.id);save(c);
  toast("Персонаж импортирован как отдельный лист."+informLongTexts([c]));
 }catch(err){toast(err.message||"Не удалось прочитать JSON.");}
 finally{e.target.value="";}
});
document.querySelector("#portrait-file").addEventListener("change",async e=>{try{const c=active(),file=e.target.files[0];if(!c||!file)return;if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>15000000)throw Error("Выберите PNG, JPG или WebP до 15 МБ.");const bitmap=await createImageBitmap(file);const scale=Math.min(1,600/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();c.portrait=canvas.toDataURL("image/webp",.85);save(c);render();}catch(err){toast(err.message||"Не удалось загрузить портрет.");}finally{e.target.value="";}});
function theme(v){state.theme=v==="light"?"light":"dark";document.documentElement.dataset.theme=state.theme;document.querySelector("#theme").textContent=state.theme==="dark"?"Светлая тема":"Тёмная тема";localSet("alloria.sheet.theme",state.theme);}
document.querySelector("#theme").addEventListener("click",()=>{theme(state.theme==="dark"?"light":"dark");localSet("theme",state.theme)});
window.addEventListener("beforeprint",()=>{const c=active();if(c)makePrint(c);});
async function loadCatalog(){try{const response=await fetch(document.body.dataset.spellCatalog,{credentials:"same-origin"});if(!response.ok)throw Error("catalog");const data=await response.json();if(!Array.isArray(data))throw Error("catalog");state.catalog=data;state.catalogState="ready";}catch{state.catalogState="error";}}
async function loadFeatureCatalog(){
 try{const href=document.body.dataset.featureCatalog;if(!href)throw Error("catalog");const response=await fetch(href,{credentials:"same-origin"});if(!response.ok)throw Error("catalog");const data=await response.json();if(data?.version!==1||!Array.isArray(data.classes))throw Error("catalog");state.featureCatalog=data.classes.filter(x=>x&&typeof x.name==="string"&&Array.isArray(x.editions));state.featureState="ready";}catch{state.featureState="error";}
}
function ensureFeatureCatalog(){if(state.featurePromise||state.featureState==="ready"||state.featureState==="error")return state.featurePromise;state.featureState="loading";state.featurePromise=loadFeatureCatalog().then(()=>{const c=active();if(c){syncLoadedClassRules(c);if(['spells','combat','actions'].includes(state.view))render();else{refreshClassChoices(c);displayDerived(c);}}});return state.featurePromise;}
function workshopHandoff(){
 const token=(typeof location!=='undefined'&&location.hash.match(/^#workshop-([a-f0-9]{32})$/i)||[])[1];if(!token)return;
 let record;
 try{record=JSON.parse(sessionStorage.getItem('alloria.workshop.handoff.v1')||'null');}catch{}
 if(!record||record.token!==token||record.payload?.version!==1){toast('Предложение из Мастерской недоступно. Откройте его заново.');return;}
 const p=record.payload;if(!['item','feat','spell'].includes(p.kind))return;
 const result=document.createElement('p');result.setAttribute('role','status');
 const clean=()=>{try{const old=JSON.parse(sessionStorage.getItem('alloria.workshop.handoff.v1'));if(old?.token===token)sessionStorage.removeItem('alloria.workshop.handoff.v1');}catch{}history.replaceState(null,'',location.pathname+location.search);};
 modal.addEventListener('close',clean,{once:true});
 const title=document.createElement('h2');title.textContent='Из Мастерской: '+p.name;
 const msg=document.createElement('p');msg.textContent=p.kind==='spell'?'Добавится карточка в гримуар и заклинание в список выбранного героя.':'Добавится запись в '+(p.kind==='item'?'снаряжение':'черты')+'. Бонусы и эффекты автоматически не применяются.';
 const pick=document.createElement('select');pick.setAttribute('aria-label','Персонаж для материала');pick.add(new Option('Выберите персонажа',''));for(const c of state.chars)pick.add(new Option(c.name+' · '+c.edition,c.id));
 const cls=document.createElement('select');cls.setAttribute('aria-label','Класс заклинания');cls.hidden=p.kind!=='spell';
 const ok=document.createElement('button');ok.type='button';ok.textContent='Подтвердить добавление';ok.disabled=true;const refill=()=>{const c=state.chars.find(x=>x.id===pick.value);cls.replaceChildren(new Option('Без привязки к классу',''));for(const n of new Set((c?.classes||[]).map(x=>x.name).filter(Boolean)))cls.add(new Option(n,n));ok.disabled=!c||!state.db||state.stale.has(c.id)||state.conflicts.has(c.id)||state.unsaved.has(c.id);};
 pick.onchange=refill;refill();if(!state.db||!state.chars.length)result.textContent='Нужен сохранённый локальный персонаж. Создайте или импортируйте лист и повторите передачу.';
 const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Отмена';cancel.onclick=()=>{clean();modal.close();};
 ok.onclick=async()=>{if(ok.disabled)return;ok.disabled=true;const c=state.chars.find(x=>x.id===pick.value);
  try{if(!c||state.stale.has(c.id)||state.conflicts.has(c.id)||state.unsaved.has(c.id))throw Error('Лист изменился или не сохранён. Перечитайте лист, затем повторите.');
   if(!M.acceptWorkshop(c,p,cls.value)){result.textContent='Этот материал уже есть у персонажа. Дубль не создан.';return;}
   await save(c);await state.saveChain;
   if(state.unsaved.has(c.id)||state.conflicts.has(c.id))throw Error('Основная запись не подтверждена. Проверьте состояние сохранения и восстановления.');
   state.active=c.id;localSet(ACTIVE_KEY,c.id);clean();modal.close();render();toast('Добавлено персонажу «'+c.name+'».');
  }catch(e){result.textContent=e.message;}finally{refill();}
 };
 modalBody.replaceChildren(title,msg,pick,cls,ok,cancel,result);if(!modal.open)modal.showModal();
}
async function init(){
 state.catalogPromise=loadCatalog();theme(localGet("theme")||localGet("alloria.sheet.theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"));
 try{
  const opened=await S.initialize(indexedDB);state.db=opened.db;state.migration=opened.migration;
  await recoverJournals();
  const saved=await readSaved();state.chars=saved.characters;state.revisions=saved.revisions;state.unreadable=saved.unreadable;
  const list=await S.drafts(state.db);state.recoveryCount=list.filter(pendingDraft).length;
  connectStorageNotifications();
  for(const c of state.chars)state.longWarned.set(c.id,new Set(M.longTextWarnings(c).map(x=>x.path)));
  if(state.unreadable.length||state.recoveryCount)toast("Часть исходных или конфликтных записей требует восстановления. Они сохранены без изменений.");
  else if(state.chars.some(c=>M.longTextWarnings(c).length))toast("Длинные текстовые поля загружены полностью.");
 }catch{state.persist=false;state.journalUnrecovered=journalRows().length;toast("Локальное хранилище недоступно. Используйте JSON или скачайте исходные данные.");}
 const wanted=localGet(ACTIVE_KEY)||localGet("alloria.sheet.active");
 state.active=state.chars.find(x=>x.id===wanted)?.id||state.chars[0]?.id||null;render();
 await state.catalogPromise;
 if(typeof location!=="undefined"&&location.hash?.startsWith("#workshop-")){workshopHandoff();return;}
 if(modal.open)renderPicker();
 // No spell list is rendered in alchemy. Rebuilding the whole view now
 // would close a recipe, steal focus or interrupt a potion confirmation.
 else if(state.view==="alchemy"&&active())refreshPlayHud(active());
 else render();
}
init();
})();
