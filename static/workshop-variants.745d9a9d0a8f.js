/* Parse only the already published article selected from the build's audience-scoped manifest.
   An inert template never mounts source HTML. Only text and known scalar metadata enter a draft. */
(function(root){'use strict';
const W=root.AlloriaWorkshop;if(!W)return;
const tidy=s=>String(s||'').replace(/\u00a0/g,' ').trim();
const folded=s=>tidy(s).toLocaleLowerCase('ru');
const one=v=>Array.isArray(v)&&v.length===1?v[0]:'';
const opt=(d,k,v)=>{const x=W.fields(d.kind).find(f=>f.key===k);return x?.options?.find(s=>folded(s)===folded(v))||'';};
function snapshot(root){
 const copy=root.cloneNode(true);
 // If the source HTML already contains interactive rolls, preserve original operands, never the transient total.
 copy.querySelectorAll('.mr-result,[data-monster-roll-result]').forEach(n=>n.remove());
 copy.querySelectorAll('button[data-monster-roll]').forEach(n=>n.replaceWith(document.createTextNode(n.textContent)));
 copy.querySelectorAll('script,style,svg,noscript,button,nav,figure,[role=anchor],[hidden],.workshop-variant-entry,.workshop-personal-catalog,.history-chapters,.reader-gallery,template').forEach(n=>n.remove());
 copy.querySelectorAll('br').forEach(n=>n.replaceWith('\n'));
 copy.querySelectorAll('td,th').forEach(n=>n.append(' | '));
 copy.querySelectorAll('p,summary,li,h1,h2,h3,h4,h5,h6,tr,blockquote').forEach(n=>{n.prepend('\n');n.append('\n');});
 return tidy(copy.textContent).split(/\n+/).map(tidy).filter(Boolean).join('\n');
}
function draft(meta,scope,edition,profile){
 const d=W.make(meta.kind),a=d.data;const text=snapshot(scope);
 if(!text)throw Error('В исходной статье нет читаемого текста.');const name=tidy(meta.name);
 a.name=name+' (вариант)';a.author='На основе: '+name;a.edition=edition||'';
 // Keep verbatim source text as a fallback for every unmapped field; never guess missing stats.
 a.description=text;const lines=text.split('\n'),m=(re)=>lines.find(v=>re.test(v))?.match(re);
 if(d.kind==='creature'){
  for(let i=0;i<6;i++)a['ability'+i]='';
  for(const [key,val] of Object.entries(meta.fields||{})){
   if(['size','creature_type','alignment','challenge_rating'].includes(key))a[key]=opt(d,key,val);
   else if(['speed','languages','terrain'].includes(key))a[key]=val;
  }
  const ac=m(/^Класс (?:защиты|доспеха|брони)\s*[:.]?\s*(\d{1,2})\b(?:\s*\(([^)]+)\))?/iu);
  const hp=m(/^Хиты\s*[:.]?\s*(\d{1,6})\b(?:\s*\(([^)]+)\))?/iu);
  if(ac){a.ac=ac[1];a.armor=ac[2]||'';}if(hp){a.hp=hp[1];a.hit_dice=hp[2]||'';}
  const stats=lines.findIndex(x=>/СИЛ\s*(?:\|\s*)?ЛОВ\s*(?:\|\s*)?ТЕЛ\s*(?:\|\s*)?ИНТ\s*(?:\|\s*)?МУД\s*(?:\|\s*)?ХАР/iu.test(x));
  if(stats>=0){const ns=[...(lines[stats+1]||'').matchAll(/(\d{1,2})\s*\([+−–-]?\d+\)/g)];if(ns.length===6&&ns.every(n=>+n[1]>=1&&+n[1]<=30))ns.forEach((n,i)=>a['ability'+i]=n[1]);}
  for(const [key,re] of [['saving_throws',/^Спасброски\s*:?\s+(.+)/iu],['skills',/^Навыки\s*:?\s+(.+)/iu],['senses',/^Чувства\s*:?\s+(.+)/iu],['proficiency',/^Бонус мастерства\s*:?\s+([+-]?\d+)/iu]]){const row=m(re);if(row)a[key]=row[1];}
  const sectionKeys={'действия':'actions','реакции':'reactions','бонусные действия':'bonus_actions','легендарные действия':'legendary','мифические действия':'mythic','действия логова':'lair_actions'};
  for(const h of scope.querySelectorAll('h2[data-heading],h3[data-heading]')){const k=sectionKeys[folded(h.dataset.heading)];if(!k)continue;const n=lines.findIndex(l=>folded(l)===folded(h.dataset.heading));if(n<0)continue;const heads=new Set([...scope.querySelectorAll('h2[data-heading],h3[data-heading]')].map(e=>folded(e.dataset.heading)));const b=[];for(let i=n+1;i<lines.length&&!heads.has(folded(lines[i]));i++)b.push(lines[i]);a[k]=b.join('\n');}
 }else if(d.kind==='spell'){
  a.level='';a.rank='';a.tier='';if(!profile){a.effect=text;a.description='';return d;}const p=profile;
  if(p.system?.some(s=>s.includes('Эпическ'))){a.tier='Эпическое';const r=one(p.level);a.rank=opt(d,'rank',r==='Эпический ритуал'?r:(String(r).match(/^([123])(?:-й)?\s+ранг/u)||[])[1]);}
  else {a.tier='Обычное';a.level=opt(d,'level',String(one(p.level)));}
  for(const [k,pk] of [['school','school'],['casting_time','casting-time']])a[k]=opt(d,k,one(p[pk]));
  for(const [k,pk] of [['range','range'],['duration','duration']])a[k]=(p[pk]||[]).join(' / ');
  for(const [k,pk] of [['components','components'],['classes','base_classes'],['saving_throw','saving-throw'],['damage_type','damage-type']])a[k]=(p[pk]||[]).map(v=>opt(d,k,v)).filter(Boolean);
  for(const k of ['concentration','ritual'])a[k]=one(p[k])==='true';
  a.description='';a.effect=text;a.casting_other=!a.casting_time?(p['casting-time']||[]).join(' / '):'';
 }else if(d.kind==='feat'){a.benefits=text;a.description='';}
 else if(d.kind==='item'){a.properties=text;a.description='';}
 return d;
}
function editionOf(p){const sys=p.system||[];if(sys.length!==1)return '';if(sys[0]==='D&D 2024')return '2024';if(sys[0]==='D&D 5e')return '2014';return '';}
async function load(id){
 if(!/^[a-f0-9]{20}$/.test(id))throw Error('Неизвестный шаблон.');
 const manifest=new URL(document.body.dataset.wsVariants,location.href);
 if(manifest.origin!==location.origin)throw Error('Недопустимый каталог шаблонов.');
 const get=async(u)=>{const r=await fetch(u,{credentials:'same-origin',redirect:'error'});if(!r.ok)throw Error('Не удалось открыть опубликованный материал.');return r;};
 const index=await(await get(manifest)).json(),meta=Object.hasOwn(index,id)?index[id]:null;
 if(!meta||!Object.hasOwn(W.types,meta.kind))throw Error('Этот материал не найден в текущей версии справочника.');
 const u=new URL(meta.href,location.href);if(u.origin!==location.origin||!u.pathname.endsWith('.html'))throw Error('Недопустимый адрес материала.');
 const txt=await(await get(u)).text(),el=document.createElement('template');el.innerHTML=txt;
 const body=el.content.querySelector('article .markdown-preview-view');if(!body)throw Error('Не найден текст исходной статьи.');
 const profiles=meta.profiles||[],scopes=[...body.querySelectorAll('details.spell-edition')];
 if(meta.kind==='spell'&&profiles.length){const picks=profiles.flatMap((profile,i)=>{
   const ed=editionOf(profile);const matches=scopes.filter(n=>ed&&n.querySelector('summary')?.textContent.includes(ed));
   const scope=matches.length===1?matches[0]:profiles.length===1&&!scopes.length?body:null;
   if(!scope)return []; // Never silently copy another edition's rules into this profile.
   return [{label:ed||one(profile.system)||('Профиль '+(i+1)),make:()=>draft(meta,scope,ed,profile)}];
 });if(picks.length===profiles.length)return picks;return [...picks,{label:'Полный источник (редакцию уточнить)',make:()=>draft(meta,body,'',null)}];}
 return [{label:meta.edition||'',make:()=>draft(meta,body,meta.edition,null)}];
}
root.AlloriaWorkshopVariants={load};
})(globalThis);
