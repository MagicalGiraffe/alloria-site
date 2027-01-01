(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.AlloriaWorkshop=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const KEY='alloria.workshop.v1', SCHEMA=1, MAX=500, MAX_TEXT=60000;
const types={creature:{label:'Существа',one:'Существо',prefix:'creature',folder:'Бестиарий'},item:{label:'Магические предметы',one:'Магический предмет',prefix:'magic-item',folder:''},spell:{label:'Заклинания',one:'Заклинание',prefix:'spell',folder:'Заклинания'},feat:{label:'Черты',one:'Черта',prefix:'feat',folder:'Черты'},class:{label:'Классы',one:'Класс',prefix:'class-homebrew',folder:'Классы/Homebrew'},race:{label:'Расы и виды',one:'Раса / вид',prefix:'race',folder:'Расы'},background:{label:'Предыстории',one:'Предыстория',prefix:'background',folder:'Предыстории'}};
const sizes=['Крошечный','Маленький','Средний','Большой','Огромный','Гигантский'];
const schools=['Воплощение','Вызов','Иллюзия','Некромантия','Ограждение','Очарование','Преобразование','Прорицание'];
const damage=['Кислота','Огонь','Холод','Электричество','Звук','Яд','Некротическая энергия','Излучение','Психическая энергия','Силовое поле','Дробящий','Колющий','Рубящий'];
const classes=['Варвар','Бард','Воин','Волшебник','Друид','Жрец','Изобретатель','Колдун','Монах','Паладин','Плут','Следопыт','Чародей'];
const epicClasses=['Архонт','Изначальный','Архимаг','Повелитель','Восходящий'];
const abilities=['Сила','Ловкость','Телосложение','Интеллект','Мудрость','Харизма'];

// Flat, additive v1 fields keep old text editable. No inference from prose.
const skillList=[['Акробатика',1],['Анализ',3],['Атлетика',0],['Внимательность',4],['Выживание',4],['Выступление',5],['Запугивание',5],['История',3],['Ловкость рук',1],['Магия',3],['Медицина',4],['Обман',5],['Природа',3],['Проницательность',4],['Религия',3],['Скрытность',1],['Убеждение',5],['Уход за животными',4]];
const speedKinds=['Ходьба','Полёт','Плавание','Лазание','Копание','Другое'];
const monsterKeys={movement:['kind','name','feet','note'],roll_profs:['kind','name','ability','rank','total'],attack_rows:['name','hit','ability','rank','damage','note']};
const statInt=(v,lo,hi)=>{const s=String(v??'').trim().replace(/^−/,'-');if(!/^[+-]?\d+$/.test(s))return null;const n=Number(s);return Number.isSafeInteger(n)&&n>=lo&&n<=hi?n:null;};
function effectivePB(d){const raw=d.data.proficiency.trim();if(raw)return statInt(raw,0,99);const cr=d.data.challenge_rating;if(!defs.creature[0].fields.find(x=>x.key==='challenge_rating').options.includes(cr))return null;const [n,den='1']=cr.split('/');return Math.max(2,Math.ceil(+n/+den/4)+1);}
function profName(r){return r.kind==='save'?abilities[statInt(r.ability,0,5)]||'':r.name.trim();}
function profTotal(d,r){
 if(!['save','skill'].includes(r.kind))return null;
 if(r.total.trim()!=='')return statInt(r.total,-999,999);
 const idx=statInt(r.ability,0,5),rank=statInt(r.rank,0,r.kind==='save'?1:2);
 if(idx===null||rank===null)return null;
 const score=statInt(d.data['ability'+idx],1,30),pb=effectivePB(d);
 if(score===null||(rank&&pb===null))return null;
 return Math.floor((score-10)/2)+rank*(pb||0);
}
function creatureInitiative(d){const a=d.data;if(a.initiative.trim()!=='')return statInt(a.initiative,-99,99);const dex=statInt(a.ability1,1,30);return dex===null?null:Math.floor((dex-10)/2);}
function attackTotal(d,r){return profTotal(d,{kind:'save',total:r.hit,ability:r.ability,rank:r.rank});}
function movementText(r){const kind=r.kind==='Другое'?r.name.trim():r.kind;const v=r.feet.trim();return [kind,v&&(/^\d+(?:[.,]\d+)?$/u.test(v)?v+' фт.':v),r.note.trim()].filter(Boolean).join(' ');}

const f=(key,label,type='text',options=null,placeholder='')=>({key,label,type,options,placeholder});
const t=(key,label,placeholder='')=>f(key,label,'area',null,placeholder);
const sel=(key,label,options)=>f(key,label,'select',options);
const multi=(key,label,options)=>f(key,label,'multi',options);
const num=(key,label,min,max)=>({...f(key,label,'number'),min,max});
const group=(label,fields,optional=false)=>({label,fields,optional});
const defs={
 creature:[group('Статблок',[sel('size','Размер',sizes),sel('creature_type','Тип',['Аберрация','Зверь','Гуманоид','Дракон','Исчадие','Конструкт','Монстр','Небожитель','Нежить','Растение','Слизь','Фея','Элементаль','Великан']),f('subtype','Подвид'),sel('alignment','Мировоззрение',['Законно-доброе','Нейтрально-доброе','Хаотично-доброе','Законно-нейтральное','Нейтральное','Хаотично-нейтральное','Законно-злое','Нейтрально-злое','Хаотично-злое','Без мировоззрения']),num('ac','Класс защиты',0,99),f('armor','Броня'),num('hp','Хиты',1,999999),f('hit_dice','Кости хитов','text',null,'Например, 12к10 + 36'),f('speed','Скорости · свободная запись','text',null,'30 фт., полёт 60 фт.'),f('movement','Скорости передвижения','monsterRows'),f('initiative','Инициатива · итоговый бонус','text',null,'Например, +3'),sel('challenge_rating','ПО',['0','1/8','1/4','1/2',...Array.from({length:30},(_,i)=>String(i+1))]),f('xp','Опыт'),f('proficiency','Бонус мастерства')]),group('Характеристики',abilities.map((label,i)=>num('ability'+i,label,1,30))),group('Защита и восприятие',[multi('vulnerabilities','Уязвимости',damage),multi('resistances','Сопротивления',damage),multi('immunities','Иммунитеты к урону',damage),multi('condition_immunities','Иммунитеты к состояниям',['Ослеплён','Очарован','Оглох','Испуган','Схвачен','Недееспособен','Невидим','Парализован','Окаменел','Отравлен','Сбит с ног','Опутан','Ошеломлён','Без сознания','Истощение']),f('saving_throws','Спасброски'),f('skills','Навыки'),f('roll_profs','Добавить спасброски или навыки','monsterRows'),f('defense_notes','Другие защиты и условия'),f('senses','Чувства'),f('languages','Языки'),f('terrain','Местность обитания')]),group('Особенности и бой',[t('traits','Особенности'),t('actions','Действия'),f('attack_rows','Атаки','monsterRows'),t('bonus_actions','Бонусные действия'),t('reactions','Реакции')]),group('Особые действия и логово',[t('legendary','Легендарные действия'),t('mythic','Мифические действия'),t('lair','Логово'),t('lair_actions','Действия логова'),t('regional','Местные эффекты'),t('tactics','Тактика')],true)],
 item:[group('Параметры предмета',[sel('item_type','Вид',['Оружие','Доспех','Щит','Зелье','Свиток','Кольцо','Жезл','Посох','Палочка','Чудесный предмет','Прочее']),sel('rarity','Редкость',['Обычный','Необычный','Редкий','Очень редкий','Легендарный','Экстраординарный','Мифический','Артефакт','Реликвия']),f('attunement','Настройка / требования'),f('weight','Вес'),f('price','Стоимость'),f('charges','Заряды'),f('recharge','Восстановление зарядов')]),group('Магические свойства',[t('properties','Свойства и эффекты'),t('activation','Активация'),t('curse','Проклятие'),t('lore','История предмета')])],
 spell:[group('Параметры заклинания',[sel('tier','Тип заклинания',['Обычное','Эпическое']),sel('level','Уровень',['0','1','2','3','4','5','6','7','8','9','10']),sel('rank','Эпический ранг',['1','2','3','Эпический ритуал']),sel('school','Школа',schools),multi('classes','Классы',classes.concat(epicClasses)),f('extra_classes','Другие классы / подклассы','text',null,'Например, Волшебник (Хрономантия)'),sel('casting_time','Время накладывания',['Действие','Атака','Бонусное действие','Реакция','1 минута','10 минут','1 час','8 часов','24 часа','Иное']),f('casting_other','Уточнение времени / условие реакции'),f('range','Дальность','text',null,'60 футов, касание, на себя'),multi('components','Компоненты',['V','S','M']),f('material','Материальные компоненты'),f('duration','Длительность'),f('concentration','Концентрация','check'),f('ritual','Ритуал','check'),multi('saving_throw','Спасбросок',abilities),multi('damage_type','Типы урона',damage.concat(['Фундаментальный','Праведный','Нечестивый']))]),group('Эффект',[t('effect','Описание эффекта'),t('higher','На больших уровнях / рангах'),t('special','Особые условия')])],
 feat:[group('Параметры черты',[sel('feat_type','Категория',['Обычная','Черта происхождения','Универсальная черта','Черта боевого стиля','Эпический дар D&D','Эпическая черта Epic Legacy']),f('prerequisite','Требования'),f('ability_increase','Повышение характеристик'),f('repeatable','Повторяемая','check')]),group('Преимущества',[t('benefits','Преимущества и умения'),t('limits','Ограничения')])],
 class:[group('Базовые параметры',[sel('die','Кость хитов',['d6','d8','d10','d12']),f('primary','Основные характеристики'),multi('saves','Спасброски',abilities),f('armor','Владение доспехами'),f('weapons','Владение оружием'),f('tools','Владение инструментами'),f('skills','Навыки'),t('equipment','Начальное снаряжение'),f('spell_ability','Заклинательная характеристика')]),group('Развитие класса',[f('levels','Таблица развития (1–20 уровни)','progression'),f('features','Умения класса','repeat'),f('subclasses','Подклассы','repeat'),t('spellcasting','Использование заклинаний и ресурсы'),t('multiclass','Мультиклассирование')])],
 race:[group('Параметры расы / вида',[sel('size','Размер',sizes),f('creature_type','Тип существа'),f('speed','Скорость'),f('age','Возраст'),f('ability_increase','Характеристики'),f('languages','Языки'),f('senses','Чувства'),f('proficiencies','Владения')]),group('Наследие',[t('traits','Расовые особенности'),f('lineages','Подрасы / наследия','repeat'),t('lore','Происхождение и культура')])],
 background:[group('Параметры предыстории',[f('ability_options','Характеристики'),f('skills','Владение навыками'),f('tools','Инструменты'),f('languages','Языки'),f('feat','Черта происхождения'),t('equipment','Снаряжение'),f('gold','Деньги')]),group('История персонажа',[t('feature','Умение / преимущество'),t('personality','Черты характера'),t('ideals','Идеалы'),t('bonds','Привязанности'),t('flaws','Слабости')])]
};
const common=[f('name','Название'),f('english','Название на английском'),sel('edition','Редакция правил',['2014','2024']),f('author','Автор / источник'),t('description','Введение / описание')];
const fields=kind=>common.concat(...defs[kind].map(g=>g.fields));
function id(){return globalThis.crypto?.randomUUID?.().replace(/-/g,'')||Date.now().toString(36)+Math.random().toString(36).slice(2,12);}
const str=v=>typeof v==='string'?v:'';
function make(kind){if(!Object.hasOwn(types,kind))throw Error('Неизвестный тип материала');const d={schema:SCHEMA,id:id(),kind,status:'draft',updated:Date.now(),data:{}};for(const x of fields(kind)){d.data[x.key]=x.type==='multi'||x.type==='repeat'||x.type==='monsterRows'?[]:x.type==='progression'?Array.from({length:20},(_,i)=>({level:i+1,features:'',resource:''})):x.type==='check'?false:'';}d.data.edition='2014';if(kind==='spell'){d.data.tier='Обычное';d.data.level='0';d.data.rank='1';}return d;}
function normalize(raw){if(!raw||raw.schema!==SCHEMA||!Object.hasOwn(types,raw.kind)||!raw.data||typeof raw.data!=='object')throw Error('Неверный формат материала');const d=make(raw.kind);if(typeof raw.id==='string'&&/^[a-z0-9]{8,64}$/i.test(raw.id))d.id=raw.id.toLowerCase();if(typeof raw.importSourceId==='string'&&/^[a-z0-9]{8,64}$/i.test(raw.importSourceId))d.importSourceId=raw.importSourceId.toLowerCase();d.status=raw.status==='library'?'library':'draft';d.updated=Number.isFinite(raw.updated)?raw.updated:Date.now();for(const x of fields(d.kind)){const v=raw.data[x.key];if(x.type==='check')d.data[x.key]=v===true;else if(x.type==='multi')d.data[x.key]=Array.isArray(v)?[...new Set(v.filter(y=>x.options.includes(y)))]:[];else if(x.type==='monsterRows'){const keys=monsterKeys[x.key];if(Array.isArray(v)&&v.length>100)throw Error('Слишком много строк статблока (максимум 100 в группе).');d.data[x.key]=Array.isArray(v)?v.filter(y=>y&&typeof y==='object').map(y=>Object.fromEntries(keys.map(k=>[k,str(y[k])]))):[];}else if(x.type==='repeat')d.data[x.key]=Array.isArray(v)?v.slice(0,100).filter(y=>y&&typeof y==='object').map(y=>({name:str(y.name),level:str(y.level),text:str(y.text)})):[];else if(x.type==='progression'){if(Array.isArray(v))d.data[x.key]=d.data[x.key].map((r,i)=>({...r,features:str(v[i]?.features),resource:str(v[i]?.resource)}));}else if(x.type==='select'){if(x.options.includes(v))d.data[x.key]=v;else if(v==='')d.data[x.key]='';}else if(x.type==='number'){if(v!==''&&v!=null&&Number.isInteger(Number(v))&&Number(v)>=x.min&&Number(v)<=x.max)d.data[x.key]=String(Number(v));else if(v==='')d.data[x.key]='';}else d.data[x.key]=str(v);}return d;}
function longTextWarnings(d){const out=[];const visit=(v,path,limit=MAX_TEXT)=>{if(typeof v==='string'){if(v.length>limit)out.push({path,length:v.length,limit});}else if(Array.isArray(v))v.forEach((item,i)=>{if(item&&typeof item==='object'){for(const k of Object.keys(item))visit(item[k],path+'.'+i+'.'+k,k==='name'?180:k==='level'?20:k==='features'||k==='resource'?1000:MAX_TEXT);}});};for(const [k,v] of Object.entries(d.data||{}))visit(v,k);return out;}
function decode(raw){if(raw===null)return [];const v=JSON.parse(raw);if(!v||v.schema!==SCHEMA||!Array.isArray(v.records)||v.records.length>MAX)throw Error('Некорректное хранилище мастерской');const list=v.records.map(normalize);if(new Set(list.map(x=>x.id)).size!==list.length)throw Error('Повтор идентификатора');return list;}
function load(storage){return decode(storage.getItem(KEY));}
function encode(records){if(records.length>MAX)throw Error('Достигнут лимит в '+MAX+' записей; сделайте резервную копию.');return JSON.stringify({schema:SCHEMA,records});}
function save(storage,records){storage.setItem(KEY,encode(records));}
// Apply only this tab’s changes. Never restore a remote deletion or replace
// another edit to the same record; the caller retains its in-memory copy.
function mergeWrite(base,desired,current){
 if(base===current||desired===current)return desired;
 const index=raw=>new Map(decode(raw).map(d=>[d.id,d]));
 const before=index(base),after=index(desired),latest=index(current);
 const equal=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b);
 for(const id of new Set([...before.keys(),...after.keys()])){
  const a=before.get(id),b=after.get(id),c=latest.get(id);
  if(equal(a,b)||equal(c,b))continue;
  if(!equal(c,a))throw Error('Эту же запись изменила другая вкладка. Сохранённая версия не затронута. Скачайте свою JSON-копию перед обновлением страницы.');
  if(b)latest.set(id,b);else latest.delete(id);
 }
 return encode([...latest.values()]);
}
// Provenance is optional: old backups and deliberately separate player-made
// copies do not acquire a guessed relationship merely because their text matches.
function merge(records,raw){
 const arr=Array.isArray(raw?.records)?raw.records:[raw];if(arr.length>MAX)throw Error('Слишком много записей');
 const out=records.slice(),byId=new Map(out.map(d=>[d.id,d]));
 const same=(a,b)=>a.kind===b.kind&&a.status===b.status&&JSON.stringify(a.data)===JSON.stringify(b.data);
 for(const item of arr){const d=normalize(item),old=byId.get(d.id);if(old){
  if(same(old,d)||out.some(v=>v.importSourceId===d.id&&same(v,d)))continue;
  d.importSourceId=d.id;do{d.id=id();}while(byId.has(d.id));
 }
 if(out.length>=MAX)throw Error('Слишком много записей');byId.set(d.id,d);out.push(d);
 }
 return out;
}
function valid(d){const a=d.data,errors=[];if(!a.name.trim())errors.push('Введите название.');if(!a.edition)errors.push('Выберите редакцию.');if(d.kind==='creature'){for(const k of ['size','creature_type','ac','hp','challenge_rating'])if(!String(a[k]).trim())errors.push('Заполните: '+fields(d.kind).find(x=>x.key===k).label+'.');for(let i=0;i<6;i++)if(!a['ability'+i])errors.push('Заполните: '+abilities[i]+'.');}if(d.kind==='spell'){for(const k of ['school','casting_time','range','duration','effect'])if(!String(a[k]).trim())errors.push('Заполните: '+fields(d.kind).find(x=>x.key===k).label+'.');if(!a.components.length)errors.push('Выберите компоненты.');if(!a.tier||(a.tier==='Эпическое'?!a.rank:!a.level))errors.push('Выберите тип и уровень или ранг.');if(a.casting_time==='Иное'&&!a.casting_other.trim())errors.push('Уточните время накладывания.');}if(d.kind==='item'&&(!a.rarity||!a.item_type||!a.properties.trim()))errors.push('Укажите вид, редкость и свойства предмета.');if(d.kind==='feat'&&(!a.feat_type||!a.benefits.trim()))errors.push('Укажите категорию и преимущества черты.');if(d.kind==='class'&&(!a.die||(!a.features.length&&!a.levels.some(x=>x.features.trim()))))errors.push('Укажите кость хитов и хотя бы одно умение класса.');if(d.kind==='race'&&(!a.size||!a.speed.trim()||!a.traits.trim()))errors.push('Укажите размер, скорость и особенности.');if(d.kind==='background'&&!a.skills.trim())errors.push('Укажите владение навыками предыстории.');return errors;}
const slug=d=>types[d.kind].prefix+'-workshop-'+d.id.toLowerCase();
const name=d=>d.data.name.trim().replace(/[\r\n]+/g,' ')||'Без названия';
const split=s=>s.split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean);
const simple=s=>String(s??'').replace(/[\r\n]+/g,' ').trim();
const safe=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\[/g,'&#91;').replace(/\]/g,'&#93;');
const mod=n=>Math.floor((Number(n)-10)/2),signed=n=>n>=0?'+'+n:String(n);
function title(d){return name(d)+(d.data.english.trim()?' ['+d.data.english.trim()+']':'');}
function metadata(d){const a=d.data,m={kind:'encyclopedia_entry',entry_type:d.kind==='spell'?'spell':'compendium',slug:slug(d),name:title(d),publication:'public',edition:a.edition,system:a.edition==='2024'?'D&D 2024':'D&D 5e',source:a.author.trim()||'Homebrew Alloria',source_book:'Homebrew Alloria',description:'Homebrew Alloria'+(a.author.trim()?' · '+simple(a.author):''),content_origin:'homebrew'};if(d.kind==='creature')Object.assign(m,{size:a.size,creature_type:a.creature_type.toLowerCase(),alignment:a.alignment,challenge_rating:a.challenge_rating,terrain:split(a.terrain),languages:split(a.languages),speed:[a.speed,...(a.movement||[]).map(movementText)].filter(Boolean).join('; ')});if(d.kind==='item')Object.assign(m,{rarity:a.rarity,item_type:a.item_type});if(d.kind==='class')m.class_origin='homebrew';if(d.kind==='feat'){m.option_category=a.feat_type;if(a.feat_type==='Эпическая черта Epic Legacy')m.mechanics_tier='epic';}if(d.kind==='spell'){const epic=a.tier==='Эпическое';if(epic){delete m.edition;m.system='Эпические заклинания';}const available=[...new Set([...a.classes,...split(a.extra_classes)])];Object.assign(m,{spell_level:epic?(a.rank==='Эпический ритуал'?a.rank:a.rank+' ранг'):Number(a.level),school:a.school,classes:available,casting_time:a.casting_time==='Иное'?a.casting_other:a.casting_time,range:a.range,components:a.components,duration:(a.concentration?'Концентрация, ':'')+a.duration,ritual:a.ritual||(epic&&a.rank==='Эпический ритуал'),concentration:a.concentration,saving_throw:a.saving_throw,damage_type:a.damage_type});}return m;}
function sections(d){let a=d.data,s=[];for(const g of defs[d.kind]){let rows=[];for(const x of g.fields){let v=a[x.key];if(d.kind==='spell'&&((x.key==='rank'&&a.tier!=='Эпическое')||(x.key==='level'&&a.tier==='Эпическое')))continue;if(x.type==='monsterRows'){for(const r of v||[]){if(!Object.values(r).some(Boolean))continue;if(x.key==='movement'){const value=movementText(r);if(value)rows.push({label:'Скорость',text:value});}else if(x.key==='roll_profs'){const total=profTotal(d,r),name=profName(r);if(!name)continue;const val=total===null?(r.total.trim()||'бонус не указан'):signed(total);rows.push({label:r.kind==='save'?'Спасбросок':'Навык',text:name+' '+val,formula:total===null?'':'1d20'+signed(total),rollLabel:name+' · '+(r.kind==='save'?'спасбросок':'навык')});}else{const hit=attackTotal(d,r),parts=[(r.hit.trim()||hit!==null)&&(hit===null?r.hit.trim():signed(hit))+' к попаданию',r.damage.trim()&&'Урон: '+r.damage.trim(),r.note.trim()].filter(Boolean);if(r.name.trim()||parts.length)rows.push({label:r.name.trim()||'Атака',text:parts.join('. '),attack:r});}}}else if(x.type==='progression'){if(v.some(y=>y.features||y.resource))rows.push({label:x.label,table:v});}else if(x.type==='repeat'){for(const entry of v){if(entry.name||entry.text)rows.push({label:(entry.level?'Уровень '+entry.level+' · ':'')+(entry.name||x.label),text:entry.text,rich:true});}}else if(x.type==='check'){if(v)rows.push({label:x.label,text:'Да'});}else if(x.type==='multi'){if(v.length)rows.push({label:x.label,text:v.join(', ')});}else if(v!=='')rows.push({label:x.label,text:String(v),rich:x.type==='area'});}if(rows.length)s.push({label:g.label,rows});}return s;}
function markdown(d){d=normalize(d);const err=valid(d);if(err.length)throw Error(err.join('\n'));const m=metadata(d),a=d.data,lines=['---',...Object.entries(m).map(([k,v])=>k+': '+JSON.stringify(v)),'---','','# '+safe(simple(title(d))), '', '> Авторский материал / Homebrew.', ''];if(a.description.trim())lines.push(safe(a.description),'');if(d.kind==='creature'){lines.push('| СИЛ | ЛОВ | ТЕЛ | ИНТ | МДР | ХАР |','| --- | --- | --- | --- | --- | --- |','| '+abilities.map((_,i)=>a['ability'+i]+' ('+signed(mod(a['ability'+i]))+')').join(' | ')+' |','');}if(d.kind==='spell'){lines.push('**Время накладывания:** '+safe(m.casting_time+(a.casting_time!=='Иное'&&a.casting_other?' ('+a.casting_other+')':'')),'**Дистанция:** '+safe(a.range),'**Компоненты:** '+a.components.join(', ')+(a.material?' ('+safe(a.material)+')':''),'**Длительность:** '+safe(m.duration),'');}for(const g of sections(d)){if(d.kind==='creature'&&g.label==='Характеристики')continue;lines.push('## '+g.label,'');for(const r of g.rows){if(r.table){lines.push('| Уровень | Бонус мастерства | Умения | Ресурс / ячейки |','| --- | --- | --- | --- |');for(const n of r.table){const cell=x=>safe(simple(x)).replace(/\|/g,'\\|');lines.push('| '+n.level+' | +'+(2+Math.floor((n.level-1)/4))+' | '+cell(n.features)+' | '+cell(n.resource)+' |');}lines.push('');}else if(r.rich)lines.push('### '+safe(simple(r.label)),'',safe(r.text),'');else lines.push('**'+safe(simple(r.label))+':** '+safe(r.text),'');}}return lines.join('\n')+'\n';}
function folder(d){let base='11_Игровой компендий',sub=types[d.kind].folder;if(d.kind==='feat'||d.kind==='background')sub+='/'+d.data.edition;return base+(sub?'/'+sub:'');}
/** Hints are advisory; clicking "apply" is the only way they write an editable field. */
function creatureHints(d){
 if(d.kind!=='creature')return [];
 const a=d.data,cr=a.challenge_rating,r=[];
 if(cr!==''&&fields('creature').find(f=>f.key==='challenge_rating').options.includes(cr)){
  const [n,den='1']=cr.split('/'),v=Math.max(2,Math.ceil(Number(n)/Number(den)/4)+1);
  r.push({key:'proficiency',label:'Бонус мастерства по ПО '+cr,value:signed(v)});
 }
 const m=String(a.hit_dice||'').trim().match(/^(\d{1,4})\s*[dкk]\s*(\d{1,3})(?:\s*([+\-−–])\s*(\d{1,6}))?$/iu);
 if(m&&+m[1]>0&&+m[2]>0){const mean=Math.floor((+m[1])*(+m[2]+1)/2+(m[3]==='+'?1:-1)*Number(m[4]||0));if(mean>=1&&mean<=999999)r.push({key:'hp',label:'Средние хиты по '+a.hit_dice,value:String(mean)});}
 return r;
}
function sheetTransfer(d){
 if(!['spell','item','feat'].includes(d.kind)||!d.data.name.trim()||!/^[a-z0-9]{8,64}$/i.test(d.id))throw Error('Для переноса нужен названный предмет, черта или заклинание.');
 const a=d.data;const details=[a.description,...sections(d).flatMap(g=>g.rows.map(r=>r.label+': '+r.text))].filter(Boolean).join('\n');
 const payload={version:1,kind:d.kind,id:d.id,name:name(d),edition:a.edition};
 if(d.kind==='spell'){
  if(a.tier!=='Обычное'||!/^\d$/.test(a.level)||!['2014','2024'].includes(a.edition))throw Error('Гримуар поддерживает обычные заклинания 0–9 уровня с указанной редакцией. Карточка осталась в Мастерской.');
  const desc=[a.description,a.effect,a.higher&&'На больших уровнях: '+a.higher,a.special&&'Особые условия: '+a.special,a.classes.length&&'Классы: '+a.classes.join(', '),a.extra_classes&&'Другие классы: '+a.extra_classes,a.saving_throw.length&&'Спасбросок: '+a.saving_throw.join(', '),a.damage_type.length&&'Типы урона: '+a.damage_type.join(', '),a.author&&'Автор / источник: '+a.author].filter(Boolean).join('\n');
  payload.spell={name:title(d),school:a.school,level:Number(a.level),castingTime:[a.casting_time,a.casting_other].filter(Boolean).join(' · '),range:a.range,components:[a.components.join(', '),a.material].filter(Boolean).join(': '),duration:a.duration,description:desc,concentration:a.concentration,ritual:a.ritual,edition:a.edition};
 }else payload.text=[title(d),a.edition&&'Редакция: '+a.edition,a.author&&'Автор / источник: '+a.author,details].filter(Boolean).join('\n');
 return payload;
}
const filename=d=>slug(d)+'.md';
return {skillList,speedKinds,statInt,effectivePB,profName,profTotal,attackTotal,movementText,creatureInitiative,monsterKeys,sheetTransfer,creatureHints,KEY,SCHEMA,MAX_TEXT,longTextWarnings,types,defs,common,fields,abilities,make,normalize,decode,encode,mergeWrite,load,save,merge,valid,name,title,slug,filename,folder,metadata,sections,markdown,mod,signed};
});
