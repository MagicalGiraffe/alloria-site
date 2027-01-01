/* Alloria personal bookmarks/notes UI. Data never leaves this browser. */
(function(){
"use strict";
const M=window.AlloriaPersonalLibrary;if(!M||window.__alloriaPersonalLibraryStarted)return;window.__alloriaPersonalLibraryStarted=true;
const state={store:null,site:null,page:null,snapshot:{version:M.VERSION,entries:[]},ready:false,error:"",dialog:null,panelTab:"all",query:"",group:"",editing:null,channel:null,queue:Promise.resolve(),generation:0};
const q=(sel,from=document)=>from.querySelector(sel);
function element(tag,attrs={},...children){
 const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(v==null||v===false)continue;if(k==="class")e.className=v;else if(k==="text")e.textContent=v;else if(k.startsWith("on")&&typeof v==="function")e.addEventListener(k.slice(2),v);else e.setAttribute(k,v===true?"":String(v));}
 for(const child of children.flat())if(child!=null)e.append(child instanceof Node?child:document.createTextNode(String(child)));return e;
}
function icon(name){
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");svg.setAttribute("focusable","false");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","1.8");svg.setAttribute("stroke-linejoin","round");svg.setAttribute("stroke-linecap","round");
 const path=document.createElementNS(svg.namespaceURI,"path");path.setAttribute("d",name==="bookmark"?"M6 4h12v17l-6-4-6 4z":"M5 4h14v16H5z M8 8h8 M8 12h8 M8 16h5");svg.append(path);return svg;
}
function button(label,handler,attrs={}){return element("button",{type:"button",class:"alloria-personal-button",onclick:handler,...attrs},label);}
function visibleHeading(){
 const hs=[...document.querySelectorAll("h1.article-title, article h1, main h1")];return hs.find(x=>x.getClientRects().length&&getComputedStyle(x).visibility!=="hidden"&&getComputedStyle(x).display!=="none")||hs[0]||null;
}
function currentMetadata(){
 const e=q("[data-alloria-personal-meta]");if(!e)return null;
 try{
  const path=M.route(e.dataset.articlePath),p=M.page({path,title:e.dataset.articleTitle,key:e.dataset.articleKey});
  let site=new URL(e.dataset.siteRoot,location.href);if(site.origin!==location.origin||!site.pathname.endsWith("/"))return null;
  const aliases=JSON.parse(e.dataset.articleAliases||"[]");if(!Array.isArray(aliases)||aliases.length>10000)return null;
  // Metadata is generated from verified same-site canonical routes. Confirm it
  // is the current article, including extensionless/directory aliases.
  const actual=new URL(location.href),target=new URL(p.path,site);
  const a=decodeURIComponent(actual.pathname).replace(/\/$/,"/index.html").replace(/\.html$/i,""),b=decodeURIComponent(target.pathname).replace(/\.html$/i,"");
  if(a!==b){
    // Quartz's navigation event may use an extensionless emitted slug.
    const expected=target.pathname.replace(/\.html$/i,"");
    if(actual.pathname!==expected)return null;
  }
  return {...p,site,aliases:aliases.map(M.route)};
 }catch{return null;}
}
function safeLink(entry){try{const u=new URL(M.route(entry.path),state.site);if(u.origin!==state.site.origin||!u.pathname.startsWith(state.site.pathname))return null;return u.href;}catch{return null;}}
function accessibleStatus(){
 if(state.error)return "Не удалось открыть личную библиотеку. Исходные данные не изменены. "+state.error;
 if(!state.ready)return "Загрузка локальной библиотеки…";
 return state.store?.persistent?"Локально, в этом браузере. Вход и синхронизация пока не подключены.":"Только на время этой страницы: браузер не предоставляет постоянное хранилище. Экспортируйте записи.";
}
let toastTimer;
function announce(value,error=false){
 state.message=value;state.messageError=error;const n=q(".alloria-personal-message",state.dialog||document);
 if(n){n.textContent=value||"";n.classList.toggle("is-error",error);}
 if(!state.dialog?.open&&value){let toast=q(".alloria-personal-toast");if(!toast){toast=element("div",{class:"alloria-personal-toast",role:"status","aria-live":"polite"});document.body.append(toast);}toast.textContent=value;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.textContent="";},5000);}
}
function readNow(){
 if(!state.store)return Promise.resolve();
 return enqueue(async()=>{try{state.snapshot=await state.store.read();state.ready=true;state.error="";refreshButtons();refreshDialog();}catch(e){state.ready=false;state.error=e.message||String(e);refreshButtons();refreshDialog();}});
}
function enqueue(fn){const run=state.queue.then(fn,fn);state.queue=run.catch(()=>{});return run;}
async function write(fn){
 if(!state.ready||!state.store)throw Error(state.error||"Хранилище ещё не готово.");
 return enqueue(async()=>{const out=await state.store.update(fn);state.snapshot=out.state;try{state.channel?.postMessage({type:"updated"});}catch{}refreshButtons();return out.value;});
}
function finishWrite(fn,{refresh=true,message=""}={}){
 return write(fn).then(v=>{if(message)announce(message);if(refresh)refreshDialog();return v;}).catch(e=>{announce(e.message||"Сохранение не выполнено. Запись не изменена.",true);return null;});
}
function mount(){
 const p=currentMetadata();if(!p){state.page=null;for(const e of document.querySelectorAll("[data-alloria-personal-actions]"))e.remove();return;}
 state.page=p;
 if(!state.site||state.site.href!==p.site.href){
  if(state.editing&&isDirty())return;
  state.channel?.close();state.store?.close();state.site=p.site;state.ready=false;state.error="";state.snapshot={version:M.VERSION,entries:[]};
  const name="alloria-personal-library-v1:"+p.site.pathname;state.store=M.indexedStore(window.indexedDB,name);
  if(typeof BroadcastChannel==="function"){try{state.channel=new BroadcastChannel(name);state.channel.onmessage=()=>readNow();}catch{}}
 }
 installButtons();
 // Standalone tools link here without putting any local note data in the URL.
 if(location.search==="?bookmarks"){
  history.replaceState(history.state,"",location.pathname+location.hash);
  openPanel();
 }
 const epoch=++state.generation;
 enqueue(async()=>{
  try{
   state.snapshot=await state.store.read();state.ready=true;state.error="";
   if(epoch!==state.generation)return;
   // The alias migration is atomic and only based on real generated redirects.
   const keys=new Set(p.aliases.map(M.keyForPath)),old=M.get(state.snapshot,p.key);
   if(state.snapshot.entries.some(e=>keys.has(e.key)&&e.key!==p.key)||old&&(old.path!==p.path||old.title!==p.title)){
    const out=await state.store.update(s=>M.adopt(s,p,p.aliases));state.snapshot=out.state;state.channel?.postMessage({type:"updated"});
   }
   refreshButtons();refreshDialog();
  }catch(e){state.error=e.message||String(e);state.ready=false;refreshButtons();refreshDialog();}
 });
}
function installButtons(){
 let toolbar=q("[data-alloria-toolbar-slot]")||q("[data-personal-sidebar]");
 if(!toolbar){const old=q("[data-alloria-personal-fallback-toolbar]");toolbar=old||element("div",{class:"alloria-personal-fallback-toolbar","data-alloria-personal-fallback-toolbar":""});if(!old){const nav=q("[data-alloria-navigation]");if(nav)nav.prepend(toolbar);else (visibleHeading()?.parentElement||document.body).prepend(toolbar);}}
 let top=q("[data-alloria-personal-toolbar]",toolbar);
 if(!top){top=element("span",{"data-alloria-personal-toolbar":"",class:"alloria-personal-toolbar"});const b=button("",()=>openPanel(),{"data-personal-open":"","aria-label":"Открыть закладки и личные заметки",title:"Закладки и заметки"});b.append(icon("bookmark"),element("span",{},"Закладки"));top.append(b);toolbar.append(top);}
 let title=q("[data-alloria-title-slot]")||q("[data-personal-article-actions]");
 if(!title){title=q("[data-alloria-personal-fallback-title]");if(!title){const h=visibleHeading();if(!h)return;title=element("div",{"data-alloria-personal-fallback-title":"",class:"alloria-personal-fallback-title"});h.after(title);}}
 let holder=q("[data-alloria-personal-actions]",title);if(!holder){
  holder=element("span",{"data-alloria-personal-actions":"",class:"alloria-personal-title-actions"});
  const mark=button("",()=>{const p=state.page;if(!p)return;const desired=!M.get(state.snapshot,p.key)?.bookmarked;finishWrite(s=>M.setBookmark(s,p,desired),{message:"Закладка обновлена."});},{"data-personal-bookmark":"","aria-label":"Добавить статью в закладки","aria-pressed":"false",title:"Добавить в закладки"});
  mark.append(icon("bookmark"));
  const note=button("",()=>{if(state.page)openEditor(state.page);},{"data-personal-note":"","aria-label":"Личная заметка к статье",title:"Личная заметка"});
  note.append(icon("note"),element("span",{},"Заметка"));
  holder.append(mark,note);title.append(holder);
 }
 // If an old page was mounted before the shared toolbar appeared, move rather than duplicate.
 for(const node of document.querySelectorAll("[data-alloria-personal-toolbar]"))if(node!==top)node.remove();
 for(const node of document.querySelectorAll("[data-alloria-personal-actions]"))if(node!==holder)node.remove();
 for(const node of document.querySelectorAll("[data-alloria-personal-fallback-toolbar], [data-alloria-personal-fallback-title]"))if(!node.children.length)node.remove();
 refreshButtons();
}
function refreshButtons(){
 const r=state.page&&M.get(state.snapshot,state.page.key),on=!!r?.bookmarked,hasNote=!!(r?.note.trim()||r?.variants.length);
 for(const b of document.querySelectorAll("[data-personal-bookmark]")){b.disabled=!state.ready;b.setAttribute("aria-pressed",String(on));b.setAttribute("aria-label",on?"Убрать статью из закладок":"Добавить статью в закладки");b.title=on?"Убрать из закладок":"Добавить в закладки";}
 for(const b of document.querySelectorAll("[data-personal-note]")){b.disabled=!state.ready;b.classList.toggle("has-note",hasNote);b.setAttribute("aria-label",hasNote?"Открыть личную заметку к статье":"Написать личную заметку");}
}
function noteDirty(){return !!state.editing&&state.editing.draft!==state.editing.base;}
function isDirty(){const e=state.editing;return !!e&&(e.draft!==e.base||e.groupDraft!==e.group);}
window.addEventListener("beforeunload",e=>{if(isDirty()){e.preventDefault();e.returnValue="";}});
function leaveEditor(){if(isDirty()&&!confirm("Заметка ещё не сохранена. Отменить несохранённый текст?"))return false;state.editing=null;return true;}
function closePanel(){if(!leaveEditor())return;state.dialog?.close();state.dialog?.remove();state.dialog=null;}
function ensureDialog(){
 if(state.dialog?.isConnected)return state.dialog;
 const d=element("dialog",{class:"alloria-personal-dialog","aria-labelledby":"alloria-personal-heading"});
 d.addEventListener("cancel",e=>{e.preventDefault();closePanel();});
 d.addEventListener("close",()=>{if(state.dialog===d){d.remove();state.dialog=null;}});
 document.body.append(d);state.dialog=d;return d;
}
function openPanel(){if(!leaveEditor())return;state.message="";state.panelTab="all";state.query="";state.group="";const d=ensureDialog();refreshDialog();if(!d.open)d.showModal();}
function openEditor(p){
 if(!state.ready)return;
 if(state.editing&&!leaveEditor())return;
 state.message="";const r=M.get(state.snapshot,p.key)||M.blank(p);
 state.editing={page:M.page(p),base:r.note,draft:r.note,variants:r.variants.map(x=>({...x})),group:r.group,groupDraft:r.group,bookmarked:r.bookmarked,pending:false};
 const d=ensureDialog();refreshDialog();if(!d.open)d.showModal();
 const input=q("[data-personal-note-input]",d);if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length);}
}
function head(title,back=false){
 const h=element("header",{class:"alloria-personal-modal-head"},back?button("← К библиотеке",()=>{if(leaveEditor()){announce("");refreshDialog();}},{"aria-label":"Вернуться в библиотеку"}):null,
 element("h2",{id:"alloria-personal-heading"},title),button("×",closePanel,{"aria-label":"Закрыть",class:"alloria-personal-button alloria-personal-close"}));
 return h;
}
function status(){return element("p",{class:"alloria-personal-status",role:"status"},accessibleStatus());}
function messages(){return element("p",{class:"alloria-personal-message"+(state.messageError?" is-error":""),role:"status","aria-live":"polite"},state.message||"");}
function noteExcerpt(note){return note.length>220?note.slice(0,217)+"…":note;}
function downloadBackup(){
 if(!state.ready)return;
 try{const data=JSON.stringify(M.makeExport(state.snapshot)),blob=new Blob([data],{type:"application/json"}),url=URL.createObjectURL(blob),a=element("a",{href:url,download:"alloria-personal-"+new Date().toISOString().slice(0,10)+".json"});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);announce("Резервная копия подготовлена. Храните её в личных файлах.");}catch(e){announce(e.message||"Не удалось экспортировать.",true);}
}
async function importBackup(file){
 if(!file||!state.ready)return;
 try{if(file.size>M.MAX_IMPORT_BYTES)throw Error("Файл слишком большой.");
  const entries=M.parseImport(await file.text());
  if(!confirm("Добавить "+entries.length+" записей из резервной копии? Текущие записи сохранятся; несовпадающие заметки останутся отдельными версиями."))return;
  const result=await write(s=>M.mergeImport(s,entries));announce("Импортировано: "+result.added+" новых, "+result.merged+" дополнено, "+result.conflicts+" версий заметок.");refreshDialog();
 }catch(e){announce(e.message||"Импорт не выполнен. Текущие данные сохранены.",true);}
}
function resultList(){
 const host=q("[data-personal-results]",state.dialog);if(!host)return;
 const rows=M.list(state.snapshot,{mode:state.panelTab,query:state.query,group:state.group});host.replaceChildren();
 if(!state.ready){host.append(element("p",{class:"alloria-personal-empty"},state.error?"Хранилище недоступно. Перезагрузите страницу и попробуйте снова.":"Загрузка…"));return;}
 if(!rows.length){host.append(element("p",{class:"alloria-personal-empty"},"Пока ничего нет. Сохраняйте статьи кнопкой-закладкой у заголовка или добавляйте личную заметку."));return;}
 for(const r of rows){
  const href=safeLink(r),title=href?element("a",{href,"data-no-spa":""},r.title):element("span",{},r.title);
  const tags=element("div",{class:"alloria-personal-tags"},r.bookmarked?"Закладка":null,r.group?" · "+r.group:null,r.note.trim()?" · Заметка":null,r.variants.length?" · Версий: "+r.variants.length:null);
  const actions=element("div",{class:"alloria-personal-row-actions"},button(r.bookmarked?"Убрать закладку":"В закладки",()=>finishWrite(s=>M.setBookmark(s,r,!r.bookmarked),{message:"Закладка обновлена."})),button(r.note.trim()||r.variants.length?"Заметка":"Добавить заметку",()=>openEditor(r)));
  const item=element("article",{class:"alloria-personal-row"},element("h3",{},title),tags,r.note.trim()?element("p",{class:"alloria-personal-preview"},noteExcerpt(r.note)):null,actions);
  host.append(item);
 }
}
function drawPanel(d){
 const search=element("input",{type:"search",placeholder:"Найти статью или заметку",value:state.query,"aria-label":"Поиск по личной библиотеке",oninput:e=>{state.query=e.target.value;resultList();}});
 const group=element("select",{"aria-label":"Группа закладок",onchange:e=>{state.group=e.target.value;resultList();}},element("option",{value:""},"Все группы"),...M.groups(state.snapshot).map(g=>element("option",{value:g},g)));
 if(M.groups(state.snapshot).includes(state.group))group.value=state.group;else state.group="";
 const tabs=element("div",{class:"alloria-personal-tabs",role:"group","aria-label":"Тип записей"},...[["all","Все"],["bookmarks","Закладки"],["notes","Заметки"]].map(([key,title])=>button(title,()=>{state.panelTab=key;for(const b of tabs.querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.mode===key));resultList();},{"aria-pressed":String(key===state.panelTab),"data-mode":key})));
 const input=element("input",{type:"file",accept:".json,application/json",hidden:true,onchange:e=>{const f=e.target.files?.[0];e.target.value="";importBackup(f);}});
 const actions=element("div",{class:"alloria-personal-backup"},button("Экспорт JSON",downloadBackup,{disabled:!state.ready}),button("Импорт JSON",()=>input.click(),{disabled:!state.ready}),input);
 d.replaceChildren(head("Закладки и заметки"),status(),tabs,element("div",{class:"alloria-personal-search"},search,group),messages(),element("div",{"data-personal-results":"",class:"alloria-personal-results"}),actions);resultList();
}
function saveEditor(){
 const ed=state.editing;if(!ed)return;
 if(ed.pending||!noteDirty())return;
 const base=ed.base,draft=ed.draft;ed.pending=true;
 const save=q("[data-personal-save]",state.dialog);if(save)save.disabled=true;
 write(s=>M.saveNote(s,ed.page,draft,base)).then(result=>{
  if(state.editing!==ed)return;
  // If a concurrent tab saved another note, the just-entered text is a separate
  // preserved version. Show the authoritative text and every preserved version.
  const r=result.row;
  const newDraft=ed.draft!==draft;
  ed.pending=false;ed.base=r.note;if(!newDraft)ed.draft=r.note;ed.variants=r.variants.map(x=>({...x}));ed.bookmarked=r.bookmarked;
  if(ed.groupDraft===ed.group)ed.groupDraft=r.group;ed.group=r.group;
  announce(result.conflict?"Другая вкладка изменила заметку. Ваш текст сохранён как отдельная версия.":state.store.persistent?"Заметка сохранена в браузере.":"Заметка сохранена временно. Экспортируйте её.");drawEditor(state.dialog);
 }).catch(e=>{ed.pending=false;const b=state.dialog&&q("[data-personal-save]",state.dialog);if(b)b.disabled=!noteDirty();announce(e.message||"Заметка не сохранена. Ваш текст остаётся в редакторе.",true);});
}
function drawEditor(d){
 const ed=state.editing;if(!ed)return drawPanel(d);
 const current=M.get(state.snapshot,ed.page.key)||M.blank(ed.page);
 const dirty=noteDirty(),area=element("textarea",{rows:8,maxlength:M.MAX_NOTE,"aria-label":"Личная заметка","data-personal-note-input":"","oninput":e=>{ed.draft=e.target.value;const n=q("[data-personal-dirty]",d);if(n)n.textContent=isDirty()?"Есть несохранённые изменения.":"Все изменения сохранены.";const b=q("[data-personal-save]",d);if(b)b.disabled=!noteDirty()||ed.pending;}});area.value=ed.draft;
 const group=element("input",{type:"text",maxlength:100,value:ed.groupDraft,placeholder:"Например: Моя партия","aria-label":"Группа статьи",oninput:e=>{ed.groupDraft=e.target.value;const n=q("[data-personal-dirty]",d);if(n)n.textContent=isDirty()?"Есть несохранённые изменения.":"Все изменения сохранены.";}});
 const editActions=element("div",{class:"alloria-personal-row-actions"},button("Сохранить заметку",saveEditor,{disabled:!dirty||ed.pending,"data-personal-save":"",class:"alloria-personal-button is-primary"}),button("Удалить заметку",()=>{
  if(!confirm("Удалить сохранённую заметку и её сохранённые версии? Закладка останется."))return;
  if(isDirty()&&!confirm("Также отбросить несохранённый текст?"))return;
  write(s=>M.deleteNote(s,ed.page,ed.base,ed.variants)).then(r=>{if(state.editing!==ed)return;ed.base="";ed.draft="";ed.variants=[];announce("Заметка удалена.");refreshDialog();}).catch(e=>announce(e.message,true));
 },{disabled:!ed.base.trim()&&!ed.variants.length}));
 const versions=element("div",{class:"alloria-personal-versions"});
 if(ed.variants.length){versions.append(element("h3",{},"Сохранённые версии заметки"),element("p",{},"Текст из импорта или другой вкладки сохранён отдельно, ничего не перезаписано."));for(const v of ed.variants){
  versions.append(element("details",{},element("summary",{},"Версия "+v.date.slice(0,10)),element("pre",{},v.text),element("div",{class:"alloria-personal-row-actions"},button("В редактор",()=>{if(isDirty()&&!confirm("Заменить несохранённый текст этой версией?"))return;ed.draft=v.text;drawEditor(d);}),button("Удалить версию",()=>{if(!confirm("Удалить только эту сохранённую версию?"))return;write(s=>M.discardVariant(s,ed.page,v.text)).then(r=>{ed.variants=r.variants.map(x=>({...x}));refreshDialog();}).catch(e=>announce(e.message,true));}))));
 }}
 const heading=element("p",{class:"alloria-personal-article-title"},ed.page.title);
 const bk=button(current.bookmarked?"Убрать закладку":"В закладки",()=>finishWrite(s=>M.setBookmark(s,ed.page,!current.bookmarked),{message:"Закладка обновлена."}));
 const settings=element("div",{class:"alloria-personal-group"},element("label",{},element("span",{},"Группа (необязательно)"),group),button("Сохранить группу",()=>{
  const text=ed.groupDraft;write(s=>M.setGroup(s,ed.page,text)).then(r=>{if(state.editing!==ed)return;if(ed.groupDraft===text)ed.groupDraft=r.group;ed.group=r.group;announce("Группа обновлена.");drawEditor(d);}).catch(e=>announce(e.message,true));
 }));
 d.replaceChildren(head("Личная заметка",true),heading,status(),messages(),bk,settings,element("label",{class:"alloria-personal-notebox"},element("span",{},"Ваш личный текст"),area),element("p",{"data-personal-dirty":"",class:"alloria-personal-status"},isDirty()?"Есть несохранённые изменения.":"Все изменения сохранены."),editActions,versions);
}
function refreshDialog(){
 const d=state.dialog;if(!d?.isConnected)return;
 if(state.editing){
  const ed=state.editing;
  if((isDirty()||ed.pending)&&q("[data-personal-note-input]",d)){
    // A broadcast or asynchronous write must never destroy the in-progress draft.
    const n=q("[data-personal-dirty]",d);if(n)n.textContent="Есть несохранённые изменения.";return;
  }
  const r=M.get(state.snapshot,ed.page.key)||M.blank(ed.page);
  ed.base=r.note;ed.draft=r.note;ed.variants=r.variants.map(x=>({...x}));ed.group=r.group;ed.groupDraft=r.group;ed.bookmarked=r.bookmarked;
  drawEditor(d);
 }else drawPanel(d);
}
document.addEventListener("nav",mount);document.addEventListener("visibilitychange",()=>{if(!document.hidden&&state.store)readNow();});window.addEventListener("focus",()=>{if(state.store)readNow();});
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount,{once:true});else mount();
})();
