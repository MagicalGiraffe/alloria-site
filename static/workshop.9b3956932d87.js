(function(){'use strict';const W=globalThis.AlloriaWorkshop;if(!W)return;
const $=id=>document.getElementById(id);const el=(tag,cls,text)=>{let e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};const button=(text,handler,cls='')=>{let b=el('button',cls,text);b.type='button';b.addEventListener('click',handler);return b;};
let monsterHints=null;
let planned=null,pending=0,failed=false,tail=Promise.resolve();
let records=[],kind='creature',active=null,query='',filter='',blocked=false;
const status=(msg,err=false)=>{const n=$('workshop-status');n.textContent=msg;n.className=err?'error':'';};
try{planned=localStorage.getItem(W.KEY);records=W.decode(planned);const long=records.reduce((n,d)=>n+W.longTextWarnings(d).length,0);if(long)status('Длинные текстовые поля ('+long+') сохранены полностью; рекомендуемый размер превышен.');}catch(e){blocked=true;status('Не удалось прочитать локальные данные. Запись отключена, чтобы не потерять прежнюю коллекцию. '+e.message,true);}
// A storage event arrives asynchronously; it is not a write lock.
function exclusive(fn){
 if(globalThis.navigator?.locks)return navigator.locks.request(W.KEY,fn);
 // Older browsers: serialize only the critical section using a separate
 // empty IndexedDB store. Existing character databases are never opened.
 if(!globalThis.indexedDB)throw Error('Защищённая запись недоступна в этом браузере.');
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('alloria.workshop.writer.v1',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('gate');
  req.onerror=()=>reject(req.error);req.onsuccess=()=>{
   const db=req.result;let error;
   try{const tx=db.transaction('gate','readwrite');
    tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(error||tx.error||Error('Не удалось записать коллекцию.'));};
    tx.objectStore('gate').get('write').onsuccess=()=>{try{fn();}catch(e){error=e;tx.abort();}};
   }catch(e){db.close();reject(e);}
  };
 });
}
function refreshCollection(){
 if(pending||failed||blocked)return;
 try{const current=localStorage.getItem(W.KEY);if(current===planned)return;
  records=W.decode(current);planned=current;active=records.find(d=>d.id===active?.id)||null;render();status('Коллекция обновилась в другой вкладке.');
 }catch(e){blocked=true;status('Не удалось прочитать коллекцию. Запись отключена; исходный JSON можно скачать без изменений.',true);}
}
async function commit(next){
 if(blocked||failed)throw Error('Запись остановлена. Экспортируйте JSON и обновите страницу.');
 const base=planned,raw=W.encode(next);records=next;planned=raw;++pending;
 const op=tail.then(()=>{if(failed)throw Error('Скачайте JSON-копию и обновите страницу.');return exclusive(()=>{
  const current=localStorage.getItem(W.KEY),merged=W.mergeWrite(base,raw,current);
  if(current!==merged)localStorage.setItem(W.KEY,merged);
 });});
 tail=op.catch(()=>{failed=true;});
 try{await op;}finally{--pending;refreshCollection();}
}
window.addEventListener('beforeunload',e=>{if(pending||failed){e.preventDefault();e.returnValue='';}});
async function persist(d,notice=false){d.updated=Date.now();try{await commit(records.slice());const warnings=W.longTextWarnings(d);if(warnings.length)status('Длинные текстовые поля ('+warnings.length+') превышают рекомендуемый размер, но сохранены полностью.');else if(notice)status('Сохранено в этом браузере.');return true;}catch(e){status('Не сохранено: '+e.message+' Не закрывайте страницу; скачайте JSON-копию.',true);return false;}}
function open(d){active=d;kind=d.kind;history.replaceState(null,'','#'+d.id);render();}
// Async writes finish after the triggering click has bubbled. Reconcile the
// mobile panel and history only when the durable change was successful.
function openSaved(d){const before={url:location.href,state:history.state};open(d);document.dispatchEvent(new CustomEvent('alloria:workshop-panel',{detail:{panel:'editor',before}}));}
function setKind(k){kind=k;active=null;history.replaceState(null,'',location.pathname+location.search);render();}
async function newRecord(){try{const d=W.make(kind);await commit([...records,d]);openSaved(records.find(x=>x.id===d.id)||d);status('Создан черновик.');}catch(e){status(e.message,true);}}
function renderTypes(){const root=$('workshop-types');root.replaceChildren();for(const [k,v] of Object.entries(W.types)){const b=button(v.label+' · '+records.filter(x=>x.kind===k).length,()=>setKind(k),'workshop-type'+(k===kind?' current':''));b.setAttribute('aria-pressed',String(k===kind));root.append(b);}$('workshop-new').textContent='+ Создать: '+W.types[kind].one.toLowerCase();}
function renderList(){const root=$('workshop-list');root.replaceChildren();const list=records.filter(x=>x.kind===kind&&(!filter||x.status===filter)&&W.title(x).toLowerCase().includes(query.toLowerCase())).sort((a,b)=>b.updated-a.updated);if(!list.length){root.append(el('p','workshop-muted','Нет материалов по этим параметрам.'));return;}for(const d of list){const b=button('',()=>open(d),'workshop-record'+(active?.id===d.id?' current':''));b.append(el('strong','',W.name(d)),el('small','',d.status==='library'?'В моём справочнике':'Черновик'));root.append(b);}}
function change(key,value){if(!active)return;active.data[key]=value;if(active.status==='library'&&W.valid(active).length)active.status='draft';persist(active);renderPreview();renderList();renderHints();monsterHints?.refresh(key);if(key==='tier')toggleSpellFields();if(key==='edition'){const target=$('workshop-target'),link=$('workshop-github');if(target&&link){target.textContent=W.folder(active);link.href=githubFolder(active);}}}
function field(x,d){const box=el('div','workshop-field'+(['area','multi','repeat','progression','monsterRows'].includes(x.type)?' wide':''));box.dataset.field=x.key;const label=el('label','',x.label);const ident='ws-'+x.key;label.htmlFor=ident;box.append(label);const value=d.data[x.key];let input;
 if(x.type==='monsterRows'){label.removeAttribute('for');globalThis.AlloriaWorkshopMonster.editRows(box,x,d,change,status,monsterHints);return box;}
 if(x.type==='area'){const toolbar=el('div','workshop-format');input=el('textarea');input.id=ident;input.rows=5;input.value=value;input.placeholder=x.placeholder||'Введите текст';for(const [name,left,right] of [['Жирный','**','**'],['Курсив','*','*'],['Список','- ',''],['Подзаголовок','#### ','']])toolbar.append(button(name,()=>{const start=input.selectionStart,end=input.selectionEnd,text=input.value.slice(start,end);input.setRangeText(left+text+right,start,end,'end');change(x.key,input.value);input.focus();}));box.append(toolbar,input);input.addEventListener('input',()=>change(x.key,input.value));return box;}
 if(x.type==='multi'){const opts=el('div','workshop-chips');opts.id=ident;for(const opt of x.options){const l=el('label','workshop-chip');const c=el('input');c.type='checkbox';c.checked=value.includes(opt);c.addEventListener('change',()=>{let set=new Set(d.data[x.key]);c.checked?set.add(opt):set.delete(opt);change(x.key,[...set]);});l.append(c,document.createTextNode(opt));opts.append(l);}box.append(opts);return box;}
 if(x.type==='repeat'){label.removeAttribute('for');const rows=el('div','workshop-repeat');const repaint=()=>{rows.replaceChildren();d.data[x.key].forEach((r,i)=>{const item=el('div','workshop-repeat-row');const name=el('input');name.placeholder='Название умения / варианта';name.value=r.name;name.setAttribute('aria-label','Название');const level=el('input');level.placeholder='Уровень (если нужен)';level.value=r.level;level.setAttribute('aria-label','Уровень');const desc=el('textarea');desc.rows=4;desc.placeholder='Описание';desc.value=r.text;desc.setAttribute('aria-label','Описание');for(const [input,key] of [[name,'name'],[level,'level'],[desc,'text']])input.addEventListener('input',()=>{r[key]=input.value;change(x.key,d.data[x.key]);});item.append(name,level,button('Удалить',()=>{if(confirm('Удалить этот блок?')){d.data[x.key].splice(i,1);change(x.key,d.data[x.key]);repaint();}},'workshop-danger'),desc);rows.append(item);});};repaint();box.append(rows,button('+ Добавить блок',()=>{if(d.data[x.key].length>=100){status('Максимум 100 блоков.',true);return;}d.data[x.key].push({name:'',level:'',text:''});change(x.key,d.data[x.key]);repaint();}));return box;}
 if(x.type==='progression'){label.removeAttribute('for');const scroll=el('div','workshop-table-scroll');const table=el('table');const th=el('tr');for(const h of ['Ур.','БМ','Умения','Ресурс / ячейки'])th.append(el('th','',h));table.append(th);for(const r of value){const row=el('tr');row.append(el('td','',r.level),el('td','','+'+(2+Math.floor((r.level-1)/4))));for(const key of ['features','resource']){const cell=el('td'),i=el('input');i.value=r[key];i.setAttribute('aria-label',(key==='features'?'Умения':'Ресурс')+' уровня '+r.level);i.addEventListener('input',()=>{r[key]=i.value;change(x.key,value);});cell.append(i);row.append(cell);}table.append(row);}scroll.append(table);box.append(scroll);return box;}
 if(x.type==='select'){input=el('select');input.append(new Option('— Выберите —',''));for(const opt of x.options)input.append(new Option(opt,opt));input.value=value;}
 else {input=el('input');input.type=x.type==='check'?'checkbox':x.type==='number'?'number':'text';if(x.type==='check')input.checked=value;else input.value=value;if(x.type==='number'){input.min=x.min;input.max=x.max;input.step=1;}input.placeholder=x.placeholder||'';}
 input.id=ident;input.addEventListener(input.type==='checkbox'||x.type==='select'?'change':'input',()=>{if(x.type==='number'&&input.value!==''&&!input.validity.valid)return;change(x.key,x.type==='check'?input.checked:input.value);});box.append(input);monsterHints?.scalar(box,x,input);return box;
}
function toggleSpellFields(){if(active?.kind!=='spell')return;const epic=active.data.tier==='Эпическое';for(const k of ['rank','level']){const n=$('workshop-editor').querySelector('[data-field="'+k+'"]');if(n)n.hidden=k==='rank'?!epic:epic;}}
function githubFolder(d){return 'https://github.com/MagicalGiraffe/alloria/tree/main/'+W.folder(d).split('/').map(encodeURIComponent).join('/');}
function renderHints(){
 const box=$('workshop-hints');if(!box||!active)return;
 const errors=W.valid(active),children=[];
 if(active.kind==='creature'){
  const mods=W.abilities.map((n,i)=>n.slice(0,3)+' '+(active.data['ability'+i]!==''?W.signed(W.mod(active.data['ability'+i])):'—')).join(' · ');
  children.push(el('p','workshop-muted','Модификаторы: '+mods));
 }
 if(errors.length){const det=el('details');det.append(el('summary','','Что заполнить для справочника ('+errors.length+')'));for(const e of errors)det.append(el('p','',e));children.push(det);}
 box.replaceChildren(...children);
}
async function sendToSheet(d){
 try{await tail;if(failed||blocked)throw Error('Сначала скачайте JSON-копию и обновите страницу.');const p=W.sheetTransfer(d),dest=new URL(document.body.dataset.wsCharacters,location.href);
  if(dest.origin!==location.origin)throw Error('Недопустимый адрес листа.');
  const token=crypto.randomUUID().replace(/-/g,'');const raw=JSON.stringify(p);
  if(raw.length>1000000)throw Error('Материал слишком велик для передачи; скачайте JSON.');
  sessionStorage.setItem('alloria.workshop.handoff.v1',JSON.stringify({token,payload:p}));
  dest.hash='workshop-'+token;location.assign(dest.href);
 }catch(e){status('Передача не выполнена: '+e.message,true);}
}
async function offerVariant(){
 const id=new URLSearchParams(location.search).get('variant');if(!id||selected)return;
 try{const choices=await globalThis.AlloriaWorkshopVariants.load(id);
  const root=$('workshop-editor');const box=el('section','workshop-group');
  box.append(el('h2','','Свой вариант из Рулбука'),el('p','workshop-muted','Копируется опубликованный текст. Неопределённые поля оставлены для проверки; оригинал не изменится.'));
  choices.forEach(c=>{const b=button('Создать черновик'+(c.label?' · '+c.label:''),async()=>{try{const d=c.make();await commit([...records,d]);history.replaceState(null,'',location.pathname);open(records.find(x=>x.id===d.id)||d);document.dispatchEvent(new CustomEvent('alloria:workshop-panel',{detail:{panel:'editor'}}));status('Создан отдельный черновик. Проверьте редакцию и параметры.');}catch(e){status(e.message,true);}},'workshop-primary');box.append(b);});
  root.replaceChildren(box);document.dispatchEvent(new CustomEvent('alloria:workshop-panel',{detail:{panel:'editor'}}));
 }catch(e){status('Не удалось подготовить вариант: '+e.message,true);}
}
function renderEditor(){monsterHints=active?.kind==='creature'?globalThis.AlloriaWorkshopMonster.createHints(active,change):null;const root=$('workshop-editor');root.replaceChildren();if(!active){const empty=el('div','workshop-empty');empty.append(el('h2','',W.types[kind].label),el('p','','Создайте новый материал или откройте существующий в коллекции.'),button('+ Создать материал',newRecord,'workshop-primary'));root.append(empty);return;}const d=active;const top=el('div','workshop-editor-top');top.append(el('h2','',W.types[d.kind].one),button('Дублировать',async()=>{try{const copy=W.normalize(d);delete copy.importSourceId;copy.id=W.make(d.kind).id;copy.data.name+=' (копия)';copy.status='draft';await commit([...records,copy]);openSaved(records.find(x=>x.id===copy.id)||copy);status('Создана отдельная копия.');}catch(e){status(e.message,true);}}),button('Удалить',async()=>{if(!confirm('Удалить «'+W.name(d)+'» из браузера?'))return;try{await commit(records.filter(x=>x.id!==d.id));setKind(kind);document.dispatchEvent(new CustomEvent('alloria:workshop-panel',{detail:{panel:'collection',replace:true}}));status('Материал удалён.');}catch(e){status(e.message,true);}},'workshop-danger'));root.append(top);
 const intro=el('section','workshop-group');intro.append(el('h3','','Основное'));const common=el('div','workshop-fields');for(const f of W.common)common.append(field(f,d));intro.append(common);root.append(intro);
 for(const g of W.defs[d.kind]){const group=el(g.optional?'details':'section','workshop-group');if(g.optional)group.append(el('summary','',g.label));else group.append(el('h3','',g.label));const fields=el('div','workshop-fields');if(d.kind==='creature'&&g.label==='Характеристики')fields.classList.add('ws-ability-fields');for(const f of g.fields)fields.append(field(f,d));group.append(fields);root.append(group);}
 const info=el('section','workshop-group');info.id='workshop-hints';info.dataset.wsHints='';root.append(info);renderHints();
 const actions=el('div','workshop-actions');if(['spell','item','feat'].includes(d.kind)){const dest=button('Передать персонажу…',()=>sendToSheet(d));dest.dataset.wsSendToSheet='';actions.append(dest);}actions.append(button('Сохранить',async()=>{if(await persist(d,true)){renderList();renderPreview();}},'workshop-primary'),button('Добавить в мой справочник',async()=>{const errors=W.valid(d);if(errors.length){status(errors.join(' '),true);return;}const old=d.status;d.status='library';if(await persist(d)){status('Материал виден в соответствующем разделе только в вашем браузере.');render();}else d.status=old;}),button('Вернуть в черновики',async()=>{const old=d.status;d.status='draft';if(await persist(d)){status('Перемещено в черновики.');render();}else d.status=old;}),button('JSON материала',()=>download(W.filename(d).replace(/\.md$/,'.json'),JSON.stringify({schema:W.SCHEMA,records:[d]}),'application/json')),button('Экспорт Markdown',()=>{try{const content=W.markdown(d);if(!confirm('Файл подготовлен для общей публикации. Он содержит только поля этого материала. Продолжить?'))return;download(W.filename(d),content,'text/markdown;charset=utf-8');status('Файл готов. Папка в репозитории: '+W.folder(d)+' — откройте GitHub и загрузите файл.');}catch(e){status(e.message,true);}}));root.append(actions);
 const publish=el('div','workshop-publish');publish.append(el('h3','','Общая публикация'),el('p','','Скачайте Markdown и загрузите его в указанную папку репозитория через GitHub. Только участники с правом записи могут отправить изменения. Для проверки создайте отдельную ветку и Pull Request; объединение в main запускает сборку. Не загружайте приватные черновики.'));const target=el('code','',W.folder(d));target.id='workshop-target';publish.append(target);const link=el('a','workshop-link','Открыть папку GitHub');link.id='workshop-github';link.href=githubFolder(d);link.target='_blank';link.rel='noopener noreferrer';publish.append(link);root.append(publish);toggleSpellFields();
}
function rich(parent,value){for(const line of value.split('\n')){const p=el(/^#{1,6}\s/.test(line)?'h4':'p');let text=line.replace(/^#{1,6}\s+/,'');let parts=text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);for(const part of parts){if(part.startsWith('**')&&part.endsWith('**')&&part.length>4)p.append(el('strong','',part.slice(2,-2)));else if(part.startsWith('*')&&part.endsWith('*')&&part.length>2)p.append(el('em','',part.slice(1,-1)));else p.append(document.createTextNode(part));}parent.append(p);}}
// The responsive preview is deliberately hidden while editing on a phone.
// The shared enhancer skips hidden ancestors; run again when this panel opens,
// including Back/Forward, keyboard navigation and a desktop breakpoint change.
const previewPanel=$('ws-panel-preview');
function enhanceMonsterPreview(){
 if(previewPanel.hidden)return;
 const card=previewPanel.querySelector('[data-ws-monster-statblock]');
 if(card)globalThis.AlloriaMonsterRolls?.enhance(card);
}
new MutationObserver(enhanceMonsterPreview).observe(previewPanel,{attributes:true,attributeFilter:['hidden']});
function renderPreview(){const root=$('workshop-preview');root.replaceChildren();if(!active){root.append(el('p','workshop-muted','Предпросмотр появится после создания материала.'));return;}const d=active,a=d.data;const card=el('article','workshop-card');card.append(el('span','workshop-eyebrow','Homebrew · '+a.edition),el('h3','',W.title(d)),el('p','workshop-card-status',d.status==='library'?'В моём справочнике':'Черновик'));if(a.author)card.append(el('p','workshop-muted',a.author));const prose=(text,rolls)=>{if(!rolls){rich(card,text);return;}const body=el('div');rich(body,text);card.append(body);globalThis.AlloriaMonsterRolls?.enhanceSpell(body);};if(a.description)prose(a.description,d.kind==='spell');if(d.kind==='creature'){card.dataset.wsMonsterStatblock='';globalThis.AlloriaWorkshopMonster.scores(card,d);}for(const g of W.sections(d)){if(d.kind==='creature'&&g.label==='Характеристики')continue;card.append(el('h4','',g.label));for(const r of g.rows){if(r.table){const list=el('div','workshop-prog-preview');for(const x of r.table.filter(x=>x.features||x.resource))list.append(el('p','','Ур. '+x.level+' · '+x.features+(x.resource?' · '+x.resource:'')));card.append(list);}else{let p=el('p');p.append(el('strong','',r.label+': '));if(r.rich){card.append(p);prose(r.text,d.kind==='spell'&&g.label==='Эффект');}else{if(d.kind!=='creature'||!globalThis.AlloriaWorkshopMonster.rowContent(p,d,r))p.append(document.createTextNode(r.text));card.append(p);}}}}root.append(card);if(d.kind==='creature')enhanceMonsterPreview();}
function render(){renderTypes();renderList();renderEditor();renderPreview();}
const JSON_LIMIT=20*1024*1024;
function download(name,value,mime,raw=false){const blob=new Blob([value],{type:mime});if(!raw&&mime==='application/json'&&blob.size>JSON_LIMIT){status('JSON больше 20 МБ. Экспортируйте отдельные материалы.',true);return false;}const url=URL.createObjectURL(blob);const a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);return true;}
function safeBackup(){try{const data=blocked?localStorage.getItem(W.KEY):JSON.stringify({schema:W.SCHEMA,records});if(!data){status('Нет данных для экспорта.');return;}if(download('alloria-workshop.json',data,'application/json',blocked))status(blocked?'Скачаны исходные данные без изменений.':'Резервная копия скачана.');}catch(e){status(e.message,true);}}
$('workshop-search').addEventListener('input',e=>{query=e.target.value;renderList();});$('workshop-filter').addEventListener('change',e=>{filter=e.target.value;renderList();});$('workshop-new').addEventListener('click',newRecord);document.querySelector('[data-action="backup"]').addEventListener('click',safeBackup);document.querySelector('[data-action="import"]').addEventListener('click',()=>$('workshop-import').click());$('workshop-import').addEventListener('change',async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{if(file.size>JSON_LIMIT)throw Error('Файл слишком большой (максимум 20 МБ).');const parsed=JSON.parse(await file.text());if(!parsed||parsed.schema!==W.SCHEMA)throw Error('Неверная версия JSON');const before=records.length,next=W.merge(records,parsed);await commit(next);render();const long=next.reduce((n,d)=>n+W.longTextWarnings(d).length,0);status('Импортировано '+(next.length-before)+' записей; коллекция сохранена.'+(long?' Длинные текстовые поля ('+long+') сохранены полностью.':''));}catch(error){status('Импорт отклонён: '+error.message,true);}});
window.addEventListener('storage',e=>{if(e.key===W.KEY||e.key===null)refreshCollection();});
// History navigation never mutates the collection or writes to storage.
window.addEventListener('alloria:workshop-restore',()=>{const d=records.find(r=>r.id===location.hash.slice(1))||null;if(d?.id===active?.id)return;active=d;if(d)kind=d.kind;render();});
const selected=records.find(d=>d.id===location.hash.slice(1));if(selected){active=selected;kind=selected.kind;}else{const requested=new URLSearchParams(location.search).get('kind');if(Object.hasOwn(W.types,requested))kind=requested;}render();offerVariant();
})();
