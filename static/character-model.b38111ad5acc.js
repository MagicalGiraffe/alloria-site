/* Alloria character sheet: local, edition-neutral editable rules model. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.AlloriaCharacter=api;})(typeof globalThis!=="undefined"?globalThis:this,()=>{
"use strict";
const abilities={str:"Сила",dex:"Ловкость",con:"Телосложение",int:"Интеллект",wis:"Мудрость",cha:"Харизма"};
const skills={athletics:["Атлетика","str"],acrobatics:["Акробатика","dex"],sleight:["Ловкость рук","dex"],stealth:["Скрытность","dex"],arcana:["Магия","int"],history:["История","int"],investigation:["Анализ","int"],nature:["Природа","int"],religion:["Религия","int"],animal:["Уход за животными","wis"],insight:["Проницательность","wis"],medicine:["Медицина","wis"],perception:["Внимательность","wis"],survival:["Выживание","wis"],deception:["Обман","cha"],intimidation:["Запугивание","cha"],performance:["Выступление","cha"],persuasion:["Убеждение","cha"]};
const classes=["Варвар","Бард","Воин","Волшебник","Друид","Жрец","Изобретатель","Колдун","Монах","Паладин","Плут","Следопыт","Чародей"];
const defaults={"Варвар":12,"Бард":8,"Воин":10,"Волшебник":6,"Друид":8,"Жрец":8,"Изобретатель":8,"Колдун":8,"Монах":8,"Паладин":10,"Плут":8,"Следопыт":10,"Чародей":6};
const casterDefaults={"Бард":"cha","Волшебник":"int","Друид":"wis","Жрец":"wis","Изобретатель":"int","Колдун":"cha","Паладин":"cha","Следопыт":"wis","Чародей":"cha"};
const num=(x,lo=-999,hi=999,fallback=0)=> {if(x===""||x===null||x===undefined)return fallback;const n=Number(x);return Number.isFinite(n)?Math.min(hi,Math.max(lo,Math.trunc(n))):fallback;};
const str=(v,max=10000)=>typeof v==="string"?v.slice(0,max):"";
const bool=v=>v===true;
const obj=x=>x&&typeof x==="object"&&!Array.isArray(x)?x:{};
const arr=(x,n=200)=>Array.isArray(x)?x.slice(0,n):[];
const ability=(x,fallback="str")=>Object.hasOwn(abilities,x)?x:fallback;
const norm=x=>String(x??"").normalize("NFC").trim().toLowerCase().replace(/ё/g,"е");
const id=()=>globalThis.crypto?.randomUUID?.()??("char-"+Date.now()+"-"+Math.random().toString(36).slice(2));
const classRow=(name="",level=1)=>({name,subclass:"",level,die:defaults[name]??8,used:0,magic:casterDefaults[name]??"",spellAttackBonus:0,spellDcBonus:0});
const attackRow=()=>({name:"Новая атака",ability:"str",proficient:true,attackBonus:0,damage:"1d6",damageMod:true,damageBonus:0,type:"",notes:""});
const resourceRow=()=>({name:"Новая способность",max:1,used:0,reset:"long",notes:""});
const paperKeys=["player","age","height","weight","eyes","skin","hair","traits","ideals","bonds","flaws","goals","allies","extraFeatures","treasure","combatNotes","note2","note3","note4","note5","note6"];
const blank=()=>({schema:1,edition:"2014",sheetEdition:"",paper:Object.fromEntries(paperKeys.map(k=>[k,""])),activeConditions:[],lssExtra:null,unresolvedSpells:[],id:id(),name:"Новый персонаж",race:"",background:"",alignment:"",xp:0,portrait:"",classes:[classRow()],scores:Object.fromEntries(Object.keys(abilities).map(k=>[k,10])),pbBonus:0,saves:Object.fromEntries(Object.keys(abilities).map(k=>[k,{rank:0,bonus:0}])),skills:Object.fromEntries(Object.keys(skills).map(k=>[k,{rank:0,bonus:0}])),hp:{max:1,current:1,temp:0},ac:10,initiativeBonus:0,speed:30,passiveBonus:0,death:{success:0,fail:0},exhaustion:0,inspiration:false,concentration:"",conditions:"",attacks:[],resources:[],slots:Array.from({length:9},()=>({max:0,used:0})),pact:{level:1,max:0,used:0},spells:[],features:"",feats:"",inventory:"",proficiencies:"",appearance:"",story:"",notes:"",money:{cp:0,sp:0,ep:0,gp:0,pp:0},log:[]});
function normalize(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||raw.schema!==1)throw Error("Неподдерживаемый формат листа.");
 const c=blank(), r=raw;
 c.id=str(r.id,100)||id();
 c.edition=r.edition==="2024"?"2024":"2014";c.sheetEdition=["2014","2024"].includes(r.sheetEdition)?r.sheetEdition:"";for(const k of paperKeys)c.paper[k]=str(obj(r.paper)[k]);
 c.activeConditions=[...new Set(arr(r.activeConditions,30).filter(x=>Object.hasOwn(conditions,x)))];
 c.lssExtra=r.lssExtra&&typeof r.lssExtra==="object"?JSON.parse(JSON.stringify(r.lssExtra)):null;
 c.unresolvedSpells=arr(r.unresolvedSpells,500).map(x=>({id:str(x.id,200),prepared:bool(x.prepared),name:str(x.name,300)})).filter(x=>x.id);

 for(const k of ["name","race","background","alignment","concentration","conditions","features","feats","inventory","proficiencies","appearance","story","notes"])c[k]=str(r[k]);
 c.name=c.name||"Без имени"; c.portrait=typeof r.portrait==="string"&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(r.portrait)&&r.portrait.length<=3500000?r.portrait:"";
 c.xp=num(r.xp,0,999999999); c.pbBonus=num(r.pbBonus,-20,20);
 let remaining=20;c.classes=[];
 for(const a of arr(r.classes,20)){if(remaining<=0)break;const x=obj(a),name=str(x.name,100),row=classRow(name,num(x.level,1,remaining,1));remaining-=row.level;row.subclass=str(x.subclass,200);row.die=[6,8,10,12].includes(Number(x.die))?Number(x.die):row.die;row.used=num(x.used,0,row.level);row.magic=x.magic===""?"":ability(x.magic,row.magic);row.spellAttackBonus=num(x.spellAttackBonus,-50,50);row.spellDcBonus=num(x.spellDcBonus,-50,50);c.classes.push(row);}
 if(!c.classes.length)c.classes=[classRow()];
 for(const k of Object.keys(abilities)){c.scores[k]=num(obj(r.scores)[k],1,30,10); const a=obj(obj(r.saves)[k]);c.saves[k]={rank:num(a.rank,0,2),bonus:num(a.bonus,-50,50)};}
 for(const k of Object.keys(skills)){const a=obj(obj(r.skills)[k]);c.skills[k]={rank:num(a.rank,0,2),bonus:num(a.bonus,-50,50)};}
 const hp=obj(r.hp);c.hp={max:num(hp.max,1,9999,1),current:0,temp:num(hp.temp,0,9999)};c.hp.current=num(hp.current,0,c.hp.max,c.hp.max);
 c.ac=num(r.ac,0,99,10);c.initiativeBonus=num(r.initiativeBonus,-50,50);c.speed=num(r.speed,0,999,30);c.passiveBonus=num(r.passiveBonus,-50,50);c.exhaustion=num(r.exhaustion,0,6);c.inspiration=bool(r.inspiration);
 c.death={success:num(obj(r.death).success,0,3),fail:num(obj(r.death).fail,0,3)};
 c.attacks=arr(r.attacks,100).map(y=>{const x=obj(y);return {name:str(x.name,200),ability:x.ability==="none"?"none":ability(x.ability),proficient:bool(x.proficient),attackBonus:num(x.attackBonus,-100,100),damage:str(x.damage,80)||"1d6",damageMod:bool(x.damageMod),damageBonus:num(x.damageBonus,-100,100),type:str(x.type,100),notes:str(x.notes,1000)};});
 c.resources=arr(r.resources,100).map(y=>{const x=obj(y),max=num(x.max,0,999);return {name:str(x.name,200),max,used:num(x.used,0,max),reset:["short","long","manual"].includes(x.reset)?x.reset:"long",notes:str(x.notes,3000)};});
 c.slots=Array.from({length:9},(_,i)=>{const x=obj(arr(r.slots,9)[i]),max=num(x.max,0,99);return {max,used:num(x.used,0,max)};});
 const p=obj(r.pact);c.pact={level:num(p.level,1,9,1),max:num(p.max,0,99),used:0};c.pact.used=num(p.used,0,c.pact.max);
 c.spells=arr(r.spells,500).map(y=>{const x=obj(y);return {id:str(x.id,200),name:str(x.name,300),level:num(x.level,0,9),prepared:bool(x.prepared),className:str(x.className,100),notes:str(x.notes,1000)};}).filter(x=>x.id&&x.name);
 const seen=new Set();c.spells=c.spells.filter(x=>{const key=x.id+"|"+norm(x.className);return !seen.has(key)&&seen.add(key);});
 for(const k of Object.keys(c.money))c.money[k]=num(obj(r.money)[k],0,999999999);
 if(incapacitated(c))c.concentration="";c.hp.current=Math.min(c.hp.current,effectiveMaxHP(c));
 c.log=arr(r.log,50).map(y=>{const x=obj(y);return {label:str(x.label,200),detail:str(x.detail,400),total:num(x.total,-999999,999999),time:str(x.time,50)};});
 return c;
}
const level=c=>c.classes.reduce((s,x)=>s+x.level,0);
const mod=(c,k)=>k==="none"?0:Math.floor((c.scores[k]-10)/2);
const pb=c=>2+Math.floor((level(c)-1)/4)+c.pbBonus;
const skill=(c,k)=>mod(c,skills[k][1])+c.skills[k].rank*pb(c)+c.skills[k].bonus;
const save=(c,k)=>mod(c,k)+c.saves[k].rank*pb(c)+c.saves[k].bonus;
const attack=(c,a)=>mod(c,a.ability)+(a.proficient?pb(c):0)+a.attackBonus;
const damageBonus=(c,a)=>(a.damageMod?mod(c,a.ability):0)+a.damageBonus;
const magicAttack=(c,row)=>row.magic?mod(c,row.magic)+pb(c)+row.spellAttackBonus:null;
const magicDC=(c,row)=>row.magic?8+mod(c,row.magic)+pb(c)+row.spellDcBonus:null;
const initiative=c=>mod(c,"dex")+c.initiativeBonus;
const passive=c=>{const effect=rollEffects(c,"skill","perception",{});return 10+skill(c,"perception")+c.passiveBonus+effect.penalty+(effect.mode==="adv"?5:effect.mode==="dis"?-5:0);};
const signed=x=>x>=0?"+"+x:String(x);
const rand=s=>{const a=new Uint32Array(1);const limit=Math.floor(4294967296/s)*s;if(globalThis.crypto?.getRandomValues){do{globalThis.crypto.getRandomValues(a);}while(a[0]>=limit);return a[0]%s+1;}return 1+Math.floor(Math.random()*s);};
function diceResult(dice,bonus,mode,reasons=[]){const kept=mode==="adv"?Math.max(...dice):mode==="dis"?Math.min(...dice):dice[0];return {dice,mode,bonus,total:kept+bonus,detail:dice.join(" / ")+" → "+kept+" "+signed(bonus)+(reasons.length?" · "+reasons.join("; "):""),kept};}
function d20(bonus,mode="normal",random=rand){return diceResult(mode==="normal"?[random(20)]:[random(20),random(20)],bonus,mode);}

function rollFormula(formula,critical=false,extra=0,random=rand){
 const f=String(formula).toLowerCase().replace(/[\s]/g,"").replace(/к/g,"d");
 if(!f||f.length>80||!/^[-+]?(?:\d*d\d+(?:k[hl]\d+)?|\d+)(?:[-+](?:\d*d\d+(?:k[hl]\d+)?|\d+))*$/.test(f))throw Error("Формат: 2d6+3, 2d20kh1, 1d4+1d6.");
 let total=extra,detail=[],count=0;
 for(const t of f.match(/[+-]?[^+-]+/g)){
  const sign=t.startsWith("-")?-1:1,part=t.replace(/^[+-]/,""),m=part.match(/^(\d*)d(\d+)(?:k([hl])(\d+))?$/);
  if(!m){const n=Number(part);if(!Number.isSafeInteger(n)||n>100000)throw Error("Слишком большой модификатор.");total+=sign*n;detail.push((sign===1?"+":"-")+n);continue;}
  let n=Number(m[1]||1),s=Number(m[2]),keep=m[4]?Number(m[4]):n;
  if(n<1||n>100||s<2||s>1000||keep<1||keep>n)throw Error("Допустимо до 100 кубов, от d2 до d1000.");
  if(critical){n*=2;keep*=2;}
  count+=n;if(count>200)throw Error("Слишком много кубов.");
  const dice=Array.from({length:n},()=>random(s)),sorted=[...dice].sort((a,b)=>m[3]==="l"?a-b:b-a),chosen=m[3]?sorted.slice(0,keep):dice;
  total+=sign*chosen.reduce((a,b)=>a+b,0);detail.push((sign===1?"+":"-")+n+"d"+s+" ["+dice.join(", ")+"]"+(m[3]?" → "+chosen.join(", "):""));
 }
 if(extra)detail.push(signed(extra));return {total,detail:detail.join(" ")};
}
function damage(c,n){n=num(n,0,99999);c.hp.current=Math.min(c.hp.current,effectiveMaxHP(c));const t=Math.min(c.hp.temp,n);c.hp.temp-=t;c.hp.current=Math.max(0,c.hp.current-(n-t));}
function heal(c,n){c.hp.current=Math.min(effectiveMaxHP(c),c.hp.current+num(n,0,99999));if(c.hp.current>0)c.death={success:0,fail:0};}
function hitDie(c,i,random=rand){const row=c.classes[i];if(!row||row.used>=row.level)throw Error("Нет доступных костей хитов.");row.used++;const die=random(row.die),bonus=mod(c,"con"),total=Math.max(0,die+bonus);heal(c,total);return {total,detail:"d"+row.die+" ["+die+"] "+signed(bonus)};}
function rest(c,long=false,recover=0){for(const r of c.resources)if(r.reset==="short"||(long&&r.reset==="long"))r.used=0;c.pact.used=0;if(long){c.exhaustion=Math.max(0,c.exhaustion-1);c.hp.current=effectiveMaxHP(c);c.hp.temp=0;c.death={success:0,fail:0};c.concentration="";for(const s of c.slots)s.used=0;let left=c.edition==="2024"?level(c):num(recover,0,level(c));for(const row of c.classes){const n=Math.min(left,row.used);row.used-=n;left-=n;} } }
// Derived condition effects. Source: D&D Basic Rules 2014 Appendix A and 2024 Rules Glossary.
const conditions={
 blinded:["Ослеплён","Не видит; зрительные проверки провалены; атаки с помехой, по нему — с преимуществом."],
 charmed:["Очарован","Нельзя атаковать или причинять вред очаровавшему; его социальные проверки с преимуществом."],
 deafened:["Оглох","Слуховые проверки автоматически провалены."],
 frightened:["Испуган","Пока источник виден, проверки и атаки с помехой; нельзя приближаться добровольно."],
 grappled:["Схвачен","Скорость 0; в 2024 атаки по другим целям с помехой."],
 incapacitated:["Недееспособен","Нет действий, бонусных действий и реакций; концентрация прекращается. В 2024 также нельзя говорить, инициатива с помехой."],
 invisible:["Невидим","Если противник не видит вас, атаки по нему с преимуществом, по вам с помехой; в 2024 инициатива с преимуществом."],
 paralyzed:["Парализован","Недееспособность, скорость 0, автоматический провал Силы/Ловкости; по вам преимущество и крит при попадании с 5 футов."],
 petrified:["Окаменел","Недееспособность, скорость 0, провалы Силы/Ловкости, атаки по вам с преимуществом; сопротивление урону, иммунитет к отравлению; вес ×10."],
 poisoned:["Отравлен","Атаки и проверки характеристик с помехой."],
 prone:["Сбит с ног","Атаки с помехой; по вам преимущество в 5 футах, иначе помеха. Ползание или подъём за половину скорости."],
 restrained:["Опутан","Скорость 0, атаки и спасброски Ловкости с помехой; по вам атаки с преимуществом."],
 stunned:["Ошеломлён","Недееспособность; автоматический провал Силы/Ловкости, по вам атаки с преимуществом; в 2014 нельзя двигаться."],
 unconscious:["Без сознания","Недееспособность, скорость 0, провалы Силы/Ловкости; по вам преимущество и крит в 5 футах; после пробуждения остаётесь сбиты с ног."]
};
function activeSet(c){const set=new Set(c.activeConditions||[]);if(set.has("petrified"))set.delete("poisoned");if(["paralyzed","petrified","stunned","unconscious"].some(x=>set.has(x)))set.add("incapacitated");if(set.has("unconscious"))set.add("prone");return set;}
const incapacitated=c=>activeSet(c).has("incapacitated")||c.exhaustion>=6;
const effectiveSpeed=c=>{const a=activeSet(c);if(c.exhaustion>=6||["grappled","paralyzed","petrified","restrained","unconscious"].some(k=>a.has(k))||c.edition==="2014"&&(a.has("stunned")||c.exhaustion>=5))return 0;return c.edition==="2024"?Math.max(0,c.speed-5*c.exhaustion):c.exhaustion>=2?Math.floor(c.speed/2):c.speed;};
const effectiveMaxHP=c=>c.edition==="2014"&&c.exhaustion>=4?Math.max(1,Math.floor(c.hp.max/2)):c.hp.max;
function setCondition(c,key,on){if(!Object.hasOwn(conditions,key))return;const a=new Set(c.activeConditions);if(on)a.add(key);else{a.delete(key);if(key==="unconscious")a.add("prone");}c.activeConditions=[...a];c.hp.current=Math.min(c.hp.current,effectiveMaxHP(c));if(incapacitated(c))c.concentration="";}
function rollEffects(c,kind,key,ctx={},manual="normal"){
 const a=activeSet(c),adv=new Set(),dis=new Set(),reasons=[];let fail=false,blocked=false,critical=false,penalty=0;
 const abilityCheck=["mod","skill","initiative"].includes(kind),attackRoll=["attack","magic"].includes(kind),saving=["save","death","concentration"].includes(kind),incoming=kind==="incoming";
 const yes=(s,label)=>{if(s)adv.add(label);},no=(s,label)=>{if(s)dis.add(label);};
 yes(manual==="adv","выбрано преимущество");yes(ctx.inspiration2014,"вдохновение");no(manual==="dis","выбрана помеха");
 if(abilityCheck||attackRoll||saving){if(c.edition==="2024"&&c.exhaustion>0){penalty=-2*c.exhaustion;reasons.push("истощение "+penalty);}
 if(c.edition==="2014")no((abilityCheck&&c.exhaustion>=1)||((attackRoll||saving)&&c.exhaustion>=3),"истощение");}
 if(c.exhaustion>=6){blocked=true;reasons.push("6 уровней истощения");}
 if(abilityCheck){if(a.has("blinded")&&ctx.sight||a.has("deafened")&&ctx.hearing){fail=true;reasons.push("недоступное чувство");}yes(ctx.charmedTarget,"цель очарована вами (социальная проверка)");no(a.has("poisoned"),"отравление");no(a.has("frightened")&&ctx.fearVisible,"источник страха виден");}
 if(kind==="initiative"&&c.edition==="2024"){yes(a.has("invisible"),"невидимость");no(a.has("incapacitated"),"недееспособность");}
 if(attackRoll){if(incapacitated(c)){blocked=true;reasons.push("нельзя совершать атаки");}if(a.has("charmed")&&ctx.targetCharmer){blocked=true;reasons.push("цель — очаровавший");}for(const k of ["blinded","poisoned","prone","restrained"])no(a.has(k),conditions[k][0]);no(a.has("frightened")&&ctx.fearVisible,"источник страха виден");no(c.edition==="2024"&&a.has("grappled")&&ctx.otherTarget,"цель не схвативший");yes(a.has("invisible")&&!ctx.targetSeesYou,"невидимость");yes(ctx.targetGrantsAdv,"состояние цели");no(ctx.targetUnseen,"цель не видна");if(ctx.targetProne){yes(ctx.near,"цель лежит рядом");no(!ctx.near,"цель лежит далеко");}}
 if(saving){if(["str","dex"].includes(key)&&["paralyzed","petrified","stunned","unconscious"].some(k=>a.has(k))){fail=true;reasons.push("автоматический провал");}no(key==="dex"&&a.has("restrained"),"опутан");}
 if(incoming){for(const k of ["blinded","paralyzed","petrified","restrained","stunned","unconscious"])yes(a.has(k),conditions[k][0]);no(a.has("invisible")&&!ctx.targetSeesYou,"невидимость");if(a.has("prone")){yes(ctx.near,"сбит с ног, 5 футов");no(!ctx.near,"сбит с ног, дальше 5 футов");}critical=ctx.near&&["paralyzed","unconscious"].some(k=>a.has(k));}
 if(kind==="concentration"&&incapacitated(c)){fail=true;reasons.push("концентрация прекращена");}
 return {mode:adv.size&&dis.size?"normal":adv.size?"adv":dis.size?"dis":"normal",penalty,fail,blocked,critical,reasons:[...adv].map(x=>"Преимущество: "+x).concat([...dis].map(x=>"Помеха: "+x),reasons)};
}
function testRoll(c,bonus,kind,key,ctx={},manual="normal",random=rand,use2014=false){const inspire=use2014&&c.edition==="2014"&&c.inspiration&&["mod","skill","initiative","attack","magic","save","death","concentration"].includes(kind);const e=rollEffects(c,kind,key,{...ctx,inspiration2014:inspire},manual);if(inspire&&!e.blocked&&!e.fail)c.inspiration=false;if(e.blocked||e.fail)return {...e,total:0,detail:e.reasons.join("; "),kept:null,dice:[],bonus:bonus+e.penalty};return {...diceResult(e.mode==="normal"?[random(20)]:[random(20),random(20)],bonus+e.penalty,e.mode,e.reasons),...e};}
function rerollTest(c,r,index,random=rand){if(c.edition!=="2024"||!c.inspiration||!r.dice?.length||!Number.isInteger(index)||index<0||index>=r.dice.length)return r;c.inspiration=false;const dice=[...r.dice];dice[index]=random(20);return {...r,...diceResult(dice,r.bonus,r.mode,[...r.reasons,"героическое вдохновение: переброс "+r.dice[index]+" → "+dice[index]])};}
function concentrationDC(c,damage){const dc=Math.max(10,Math.floor(Math.max(0,Number(damage)||0)/2));return c.edition==="2024"?Math.min(30,dc):dc;}
function spellAccess(spell,className,subclass="",edition=""){const c=norm(className),s=norm(subclass);return (spell.profiles||[]).filter(p=>(p.level||[]).some(l=>/^[0-9]$/.test(String(l)))&&(!(p.system||[]).some(x=>norm(x).includes("эпическ")))&&(!edition||!(p.system||[]).some(x=>/D&D (5e|2024)/i.test(x))||(p.system||[]).some(x=>edition==="2024"?/2024/.test(x):/5e|2014/.test(x)))&&(!c||(p.base_classes||[]).some(x=>norm(x)===c)||Object.entries(p.subclasses||{}).some(([k,ss])=>norm(k)===c&&s&&ss.some(x=>norm(x)===s))));}
function importLSS(raw,catalog=[]){
 if(raw?.schema===1)return normalize(raw);
 if(raw?.jsonType!=="character"||String(raw.version)!=="2")throw Error("Неподдерживаемый формат листа LSS.");
 let d;try{d=typeof raw.data==="string"?JSON.parse(raw.data):raw.data;}catch{throw Error("Повреждённые данные LSS.");}
 if(!d||typeof d!=="object"||!d.info||!d.stats)throw Error("В файле LSS отсутствуют данные персонажа.");
 const c=blank(),v=x=>x?.value,txt=x=>typeof x==="string"?x:"",ed=raw.edition==="2024"?"2024":"2014";c.edition=ed;c.sheetEdition=txt(raw.sheetEdition);
 c.lssExtra=JSON.parse(JSON.stringify(raw)); // Local original, not uploaded; retains every unsupported field.
 c.name=txt(v(d.name))||"Без имени";c.race=txt(v(d.info.race));c.background=txt(v(d.info.background));c.alignment=txt(v(d.info.alignment));c.xp=num(v(d.info.experience),0,999999999);
 const row=classRow(txt(v(d.info.charClass)),num(v(d.info.level),1,20,1));row.subclass=txt(v(d.info.charSubclass));row.die=num(String(v(d.vitality?.["hit-die"])||"").replace(/[^0-9]/g,""),6,12,row.die);if(![6,8,10,12].includes(row.die))row.die=8;row.used=num(row.level-Number(v(d.vitality?.["hp-dice-current"])??row.level),0,row.level);row.magic=ability(d.spellsInfo?.base?.code,row.magic);c.classes=[row];
 for(const k of Object.keys(abilities))c.scores[k]=num(d.stats[k]?.score,1,30,10);c.pbBonus=Number.isFinite(d.proficiency)?d.proficiency-pb(c):0;for(const k of Object.keys(abilities)){const q=d.saves?.[k]||{};c.saves[k]={rank:q.isProf===true?1:num(q.isProf,0,2),bonus:num(q.bonus,-50,50)};if(Number.isFinite(q.customModifier))c.saves[k].bonus=q.customModifier-mod(c,k)-c.saves[k].rank*pb(c);}
 for(const k of Object.keys(skills)){const src=k==="sleight"?"sleight of hand":k==="animal"?"animal handling":k;const q=d.skills?.[src]||{};c.skills[k]={rank:q.isProf===true?1:num(q.isProf,0,2),bonus:num(q.bonus,-50,50)};if(Number.isFinite(q.customModifier))c.skills[k].bonus=q.customModifier-mod(c,skills[k][1])-c.skills[k].rank*pb(c);}
 if(Number.isFinite(d.skills?.perception?.customPassive))c.passiveBonus=d.skills.perception.customPassive-10-skill(c,"perception");
 const h=d.vitality||{};c.hp={max:num(v(h["hp-max"]),1,9999,1),current:num(v(h["hp-current"]),0,9999,1),temp:num(v(h["hp-temp"]),0,9999)};c.ac=num(v(h.ac),0,99,10);c.speed=num(v(h.speed),0,999,30);c.initiativeBonus=Number.isFinite(v(h.initiative))?v(h.initiative)-mod(c,"dex"):0;c.death={success:num(h.deathSuccesses,0,3),fail:num(h.deathFails,0,3)};c.inspiration=!!d.inspiration;
 for(const k of Object.keys(c.money))c.money[k]=num(v(d.coins?.[k]),0,999999999);
 const fmt=node=>{if(!node)return "";if(typeof node==="string")return node;if(Array.isArray(node))return node.map(fmt).join("");if(node.type==="text")return txt(node.text);if(node.type==="hardBreak")return "\n";const inner=fmt(node.content);return ["paragraph","heading","listItem"].includes(node.type)?inner+"\n":inner;};
 const block=k=>fmt(d.text?.[k]?.value?.data).trim();c.feats=block("feats");c.proficiencies=block("prof");c.inventory=block("equipment");c.features=block("features");c.appearance=[block("appearance"),...Object.entries(d.subInfo||{}).map(([k,x])=>k+": "+v(x))].filter(Boolean).join("\n");c.story=["background","personality","traits","ideals","bonds","flaws"].map(block).filter(Boolean).join("\n\n");for(const k of ["traits","ideals","bonds","flaws"])c.paper[k]=block(k);c.notes=Object.keys(d.text||{}).filter(k=>k.startsWith("notes-")||["quests","attacks"].includes(k)).map(k=>[d.text[k]?.customLabel||k,block(k)].join(":\n")).join("\n\n");
 c.attacks=arr(d.weaponsList,100).map(w=>{const a=attackRow(),rawDamage=txt(v(w.dmg)),parts=rawDamage.split("/");a.name=txt(v(w.name))||"Атака";a.ability=ability(w.ability,"none");a.proficient=!!w.isProf;a.attackBonus=num(v(w.mod),-100,100);a.damageMod=/\[(STR|DEX|CON|INT|WIS|CHA)\]/i.test(parts[0]);a.damage=parts[0].replace(/[+-]\s*\[(STR|DEX|CON|INT|WIS|CHA)\]/gi,"").replace(/к/gi,"d").trim()||"1d4";a.type=(parts.slice(1).join("/")||"").trim();a.notes=txt(v(w.notes));try{rollFormula(a.damage,false,0,()=>1);}catch{a.notes+="\nИсходная формула: "+rawDamage;a.damage="0";}return a;});
 c.resources=Object.values(d.resources||{}).slice(0,100).map(r=>({name:txt(r.name),max:num(r.max,0,999),used:num(Number(r.max)-Number(r.current),0,num(r.max,0,999)),reset:r.isShortRest?"short":r.isLongRest?"long":"manual",notes:txt(r.notes)}));
 for(let i=1;i<=9;i++){const slot=d.spells?.["slots-"+i];if(slot)c.slots[i-1]={max:num(slot.value,0,99),used:num(slot.filled,0,num(slot.value,0,99))};}
 if(d.spellsPact?.value)c.pact={level:num(d.spellsPact.level,1,9,1),max:num(d.spellsPact.value,0,99),used:num(d.spellsPact.filled,0,99)};
 c.activeConditions=arr(d.conditions,30).map(x=>typeof x==="string"?x:x?.id).filter(x=>Object.hasOwn(conditions,x));c.exhaustion=num(d.exhaustion,0,6);c.conditions=arr(d.conditions,30).filter(x=>typeof x==="string"&&!Object.hasOwn(conditions,x)).join(", ");
 const prep=new Set(arr(raw.spells?.prepared,500).map(x=>typeof x==="string"?x:x?.id)),book=[...new Set([...arr(raw.spells?.book,500),...prep])];
 for(const item of book){const sid=typeof item==="string"?item:item?.id;if(!sid)continue;const name=typeof item==="object"?txt(item.name):"";const match=catalog.find(x=>x.id===sid||name&&norm(x.name)===norm(name));const profile=match&&spellAccess(match,row.name,row.subclass,ed)[0];if(profile)c.spells.push({id:match.id,name:match.name,level:Number(profile.level[0]),prepared:prep.has(sid),className:row.name,notes:""});else c.unresolvedSpells.push({id:sid,name,prepared:prep.has(sid)});}
 return normalize(c);
}
return {conditions,activeSet,incapacitated,effectiveSpeed,effectiveMaxHP,setCondition,rollEffects,testRoll,rerollTest,concentrationDC,importLSS,abilities,skills,classes,defaults,casterDefaults,num,norm,id,classRow,attackRow,resourceRow,blank,normalize,level,mod,pb,skill,save,attack,damageBonus,magicAttack,magicDC,initiative,passive,signed,rand,d20,rollFormula,damage,heal,hitDie,rest,spellAccess};
});
