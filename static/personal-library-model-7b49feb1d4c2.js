/* Local-first Alloria personal article library. No account or network calls. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.AlloriaPersonalLibrary=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const FORMAT="alloria-personal-library",VERSION=1,MAX_ENTRIES=3000,MAX_NOTE=100000,MAX_VARIANTS=25,MAX_IMPORT_BYTES=20*1024*1024;
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const iso=()=>new Date().toISOString();
const clone=x=>JSON.parse(JSON.stringify(x));
function string(v,max,label,{allowEmpty=true}={}){
 if(typeof v!=="string"||v.length>max||(!allowEmpty&&!v.trim())||v.includes("\0"))throw Error("Некорректное поле: "+label);
 return v;
}
function route(input){
 if(typeof input!=="string"||input.length>2048||!input||/^[\/\\]|[\\?#:\x00-\x1f\x7f]/.test(input))throw Error("Некорректный адрес статьи.");
 let decoded;try{decoded=decodeURIComponent(input);}catch{throw Error("Некорректный адрес статьи.");}
 if(decoded.length>1024||/^[\/\\]|[\\?#:\x00-\x1f\x7f]/.test(decoded)||decoded.split("/").some(x=>!x||x==="."||x===".."||x.trim()!==x)||!/\.html$/i.test(decoded))throw Error("Некорректный адрес статьи.");
 // Each segment is separately encoded. Encoded paths cannot escape the site root.
 return decoded.split("/").map(encodeURIComponent).join("/");
}
function keyForPath(path){return "page:"+decodeURIComponent(route(path)).replace(/\.html$/i,"").normalize("NFC").toLowerCase();}
function page(raw){
 if(!raw||typeof raw!=="object")throw Error("Нет статьи.");
 const path=route(raw.path),key=keyForPath(path),title=string(raw.title,512,"название",{allowEmpty:false});
 if(raw.key!==undefined&&raw.key!==key)throw Error("Адрес и идентификатор статьи не совпадают.");
 return {key,path,title};
}
function time(v){return typeof v==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))?v:iso();}
function variant(x){
 if(!x||typeof x!=="object")throw Error("Некорректная версия заметки.");
 return {text:string(x.text,MAX_NOTE,"версия заметки",{allowEmpty:false}),date:time(x.date)};
}
function row(x){
 if(!x||typeof x!=="object"||Array.isArray(x))throw Error("Некорректная запись.");
 const p=page(x),note=string(x.note??"",MAX_NOTE,"заметка"),group=string(x.group??"",100,"папка"),bookmarked=x.bookmarked===true;
 if(x.bookmarked!==undefined&&typeof x.bookmarked!=="boolean")throw Error("Некорректная закладка.");
 const raw=x.variants??[];
 if(!Array.isArray(raw)||raw.length>MAX_VARIANTS)throw Error("Слишком много сохранённых версий заметки.");
 const variants=[],seen=new Set();for(const v of raw){const item=variant(v);if(item.text!==note&&!seen.has(item.text)){variants.push(item);seen.add(item.text);}}
 const revision=x.revision===undefined?0:x.revision;
 if(!Number.isSafeInteger(revision)||revision<0)throw Error("Некорректный номер версии.");
 return {...p,note,group,bookmarked,variants,revision,updatedAt:time(x.updatedAt)};
}
const visible=x=>!!x&&(x.bookmarked||!!x.note.trim()||x.variants.length>0);
function state(raw){
 if(raw==null)return {version:VERSION,entries:[]};
 if(!raw||raw.version!==VERSION||!Array.isArray(raw.entries)||raw.entries.length>MAX_ENTRIES)throw Error("Формат личной библиотеки не поддерживается. Исходные данные не изменены.");
 const used=new Set(),entries=[];
 for(const a of raw.entries){const r=row(a);if(used.has(r.key))throw Error("Повтор записи; исходные данные не изменены.");used.add(r.key);if(visible(r))entries.push(r);}
 return {version:VERSION,entries};
}
function get(s,key){return s.entries.find(x=>x.key===key)||null;}
function blank(p){return {...page(p),bookmarked:false,note:"",group:"",variants:[],revision:0,updatedAt:iso()};}
function storeRow(s,r){
 const n=row(r),index=s.entries.findIndex(x=>x.key===n.key);
 if(!visible(n)){if(index>=0)s.entries.splice(index,1);return n;}
 if(index<0&&s.entries.length>=MAX_ENTRIES)throw Error("Достигнут предел записей. Сначала экспортируйте библиотеку.");
 if(index<0)s.entries.push(n);else s.entries[index]=n;
 return n;
}
function touch(r){if(r.revision>=Number.MAX_SAFE_INTEGER-1)throw Error("Неизвестная версия записи.");r.revision++;r.updatedAt=iso();return r;}
function alter(s,p,fn){p=page(p);const old=get(s,p.key),r=old?{...old,...p,variants:old.variants.slice()}:blank(p);const changed=fn(r,old||null);if(changed===false)return old||r;return storeRow(s,touch(r));}
function toggleBookmark(s,p){return alter(s,p,r=>{r.bookmarked=!r.bookmarked;});}
function setBookmark(s,p,bookmarked){if(typeof bookmarked!=="boolean")throw Error("Некорректная закладка.");return alter(s,p,r=>{if(r.bookmarked===bookmarked)return false;r.bookmarked=bookmarked;});}
function setGroup(s,p,group){group=string(group,100,"папка").trim();return alter(s,p,r=>{if(group&&!visible(r))throw Error("Сначала добавьте закладку или сохраните заметку.");if(r.group===group)return false;r.group=group;});}
function sameVersions(a,b){return JSON.stringify(a||[])===JSON.stringify(b||[]);}
function preserve(r,text,date){
 if(!text.trim()||text===r.note||r.variants.some(x=>x.text===text))return;
 if(r.variants.length>=MAX_VARIANTS)throw Error("Слишком много версий заметки. Экспортируйте их перед продолжением.");
 r.variants.push(variant({text,date}));
}
function saveNote(s,p,text,baseNote){
 text=string(text,MAX_NOTE,"заметка");baseNote=string(baseNote??"",MAX_NOTE,"предыдущая заметка");
 let conflict=false;
 const value=alter(s,p,r=>{
  if(r.note===text)return false;
  if(r.note!==baseNote){
   // A concurrent edit must not erase the other tab's note. A concurrent
   // attempt at deletion is refused; a written note is kept as a version.
   if(!text.trim())throw Error("Заметка изменилась в другой вкладке. Откройте её снова.");
   preserve(r,text,iso());conflict=true;return;
  }
  r.note=text;r.variants=r.variants.filter(x=>x.text!==text);
 });
 return {row:value,conflict};
}
function deleteNote(s,p,expectedNote,expectedVariants){return alter(s,p,r=>{
 if(r.note!==expectedNote||!sameVersions(r.variants,expectedVariants))throw Error("Заметка обновилась. Откройте её снова перед удалением.");
 r.note="";r.variants=[];
 });}
function discardVariant(s,p,text){return alter(s,p,r=>{const before=r.variants.length;r.variants=r.variants.filter(v=>v.text!==text);return r.variants.length!==before;});}
function mergeInto(target,source){
 if(source.bookmarked)target.bookmarked=true;
 if(!target.group&&source.group)target.group=source.group;
 if(source.note.trim()){if(!target.note.trim())target.note=source.note;else preserve(target,source.note,source.updatedAt);}
 for(const v of source.variants)preserve(target,v.text,v.date);
 target.variants=target.variants.filter(v=>v.text!==target.note);
 return target;
}
function adopt(s,p,aliasPaths=[]){
 p=page(p);
 // Alias list may only come from generated redirect evidence, never from an imported note.
 const keys=new Set(aliasPaths.map(keyForPath));keys.delete(p.key);
 const old=get(s,p.key),aliases=s.entries.filter(x=>keys.has(x.key));
 if(!old&&!aliases.length)return null;
 if(!aliases.length){if(old.path===p.path&&old.title===p.title)return old;return alter(s,p,()=>true);}
 const target=old?{...clone(old),...p}:blank(p);for(const r of aliases)mergeInto(target,r);
 // Commit the migration as one state update. The caller operates inside one transaction.
 s.entries=s.entries.filter(x=>!keys.has(x.key));return storeRow(s,touch(target));
}
function makeExport(raw){const s=state(raw);return {format:FORMAT,version:VERSION,exportedAt:iso(),entries:s.entries};}
const utf8Bytes=s=>typeof TextEncoder==="function"?new TextEncoder().encode(s).length:s.length*3;
function parseImport(text){
 if(typeof text!=="string"||utf8Bytes(text)>MAX_IMPORT_BYTES)throw Error("Файл личной библиотеки слишком велик.");
 let x;try{x=JSON.parse(text);}catch{throw Error("Файл не является JSON.");}
 if(!x||x.format!==FORMAT||x.version!==VERSION)throw Error("Это не резервная копия закладок и заметок Аллории.");
 return state(x).entries;
}
function mergeImport(s,entries){
 // Validate the entire backup before modifying the transaction's working copy.
 entries=state({version:VERSION,entries}).entries;let added=0,merged=0,conflicts=0;
 for(const x of entries){
  const old=get(s,x.key);if(!old){storeRow(s,touch(clone(x)));added++;continue;}
  const target=clone(old),before=target.variants.length;mergeInto(target,x);
  if(JSON.stringify(target)!==JSON.stringify(old)){storeRow(s,touch(target));merged++;conflicts+=Math.max(0,target.variants.length-before);}
 }
 return {added,merged,conflicts};
}
function groups(s){return [...new Set(s.entries.filter(visible).map(x=>x.group).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ru"));}
const searchToken=x=>String(x).toLocaleLowerCase("ru").replace(/ё/g,"е");
function list(s,{mode="all",query="",group=""}={}){
 const q=searchToken(query.trim());
 return s.entries.filter(visible).filter(x=>mode==="bookmarks"?x.bookmarked:mode==="notes"?!!x.note.trim()||x.variants.length>0:true)
 .filter(x=>!group||x.group===group).filter(x=>!q||searchToken([x.title,x.group,x.note,...x.variants.map(v=>v.text)].join("\n")).includes(q))
 .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.title.localeCompare(b.title,"ru"));
}
function ensureSize(s){const result=state(s);if(utf8Bytes(JSON.stringify(makeExport(result)))>MAX_IMPORT_BYTES)throw Error("Личная библиотека достигла безопасного размера. Экспортируйте её и удалите ненужные записи.");return result;}
// Provider-neutral local storage interface. Mutators are synchronous and receive
// a transaction-local snapshot. Neither implementation ever reads character-sheet DBs.
function memoryStore(initial){
 let data=state(initial);
 return {persistent:false,read:async()=>clone(data),update:async fn=>{const temp=clone(data),value=fn(temp);if(value&&typeof value.then==="function")throw Error("Асинхронное изменение недопустимо.");data=ensureSize(temp);return {state:clone(data),value};},close(){}};
}
function indexedStore(factory,name){
 if(!factory)return memoryStore();
 let opened=null,closed=false;
 function open(){
  if(closed)return Promise.reject(Error("Хранилище закрыто. Перезагрузите страницу."));
  if(opened)return opened;
  opened=new Promise((resolve,reject)=>{
   let req;try{req=factory.open(name,1);}catch(e){reject(e);return;}
   req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains("library"))db.createObjectStore("library");};
   req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{closed=true;db.close();};resolve(db);};
   req.onerror=()=>reject(req.error||Error("Не удалось открыть хранилище."));
   req.onblocked=()=>reject(Error("Хранилище занято другой вкладкой. Закройте её и попробуйте снова."));
  });
  return opened;
 }
 async function transaction(fn){
  const db=await open();
  return new Promise((resolve,reject)=>{
   let tx,out,err;
   try{tx=db.transaction("library",fn?"readwrite":"readonly");}catch(e){reject(e);return;}
   tx.oncomplete=()=>resolve(out);
   tx.onerror=()=>reject(err||tx.error||Error("Ошибка хранилища."));
   tx.onabort=()=>reject(err||tx.error||Error("Сохранение не завершилось."));
   const object=tx.objectStore("library"),r=object.get("data");
   r.onsuccess=()=>{
    try{
     const current=state(r.result);
     if(!fn){out=current;return;}
     const value=fn(current);
     if(value&&typeof value.then==="function")throw Error("Асинхронное изменение недопустимо.");
     const normalized=ensureSize(current);
     out={state:normalized,value};object.put(normalized,"data");
    }catch(e){err=e;try{tx.abort();}catch{}}
   };
  });
 }
 return {persistent:true,read:()=>transaction(null),update:transaction,close(){closed=true;opened?.then(db=>db.close(),()=>{});}};
}
return {FORMAT,VERSION,MAX_NOTE,MAX_IMPORT_BYTES,route,keyForPath,page,state,row,get,visible,blank,toggleBookmark,setBookmark,setGroup,saveNote,deleteNote,discardVariant,adopt,makeExport,parseImport,mergeImport,groups,list,memoryStore,indexedStore};
});
