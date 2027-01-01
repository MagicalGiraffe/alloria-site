/* Progressive, local rolls for confirmed creature statblocks and Workshop previews. */
(function (host) {
  'use strict';
  const dash = s => s.replace(/[−–]/g, '-');
  const dice = '(?:\\d{0,3}[dDкК]\\d{1,4})';
  const atom = '(?:' + dice + '|\\d{1,5})';
  const scoreNames = ['Сила','Ловкость','Телосложение','Интеллект','Мудрость','Харизма'];
  const names = ['сил','лов','тел','инт','муд','хар'];
  const heading = s => s.toLowerCase().trim().replace(/\.$/, '').replace(/^мдр$/, 'муд');
  function parse(expression) {
    if (typeof expression !== 'string' || expression.length > 100) return null;
    const s = dash(expression.trim()).replace(/[кКD]/g, 'd');
    if (!/^[+-]?\s*(?:\d{0,3}d\d{1,4}|\d{1,5})(?:\s*[+-]\s*(?:\d{0,3}d\d{1,4}|\d{1,5}))*$/.test(s)) return null;
    const terms = []; let count = 0;
    for (const match of s.replace(/\s+/g,'').matchAll(/([+-]?)(?:(\d{0,3})d(\d+)|(\d+))/g)) {
      const sign = match[1] === '-' ? -1 : 1;
      if (match[3]) {
        const n = Number(match[2] || 1), sides = Number(match[3]);
        if (n < 1 || sides < 2 || sides > 1000 || (count += n) > 256) return null;
        terms.push({sign, n, sides});
      } else terms.push({sign, fixed: Number(match[4])});
    }
    return count && terms.length <= 20 ? terms : null;
  }
  function roll(expression, rng = Math.random) {
    const terms = parse(expression); if (!terms) return null;
    let total = 0; const detail = [];
    for (const t of terms) {
      const values = t.sides ? Array.from({length:t.n}, () => 1 + Math.floor(rng() * t.sides)) : [t.fixed];
      for (const v of values) {
        total += t.sign * v;
        detail.push((t.sign < 0 ? '− ' : detail.length ? '+ ' : '') + v);
      }
    }
    return {total, detail:detail.join(' ') + ' = ' + total};
  }
  // Keep the original API and ordinary outcome intact. Never infer a d20 test
  // merely from the shape of the dice (e.g. random 1d20 rounds or damage).
  const isD20 = s => /^1d20[+-]\d+$/i.test(s);
  function rollWithMode(expr, kind, mode='normal', critical=false, rng=Math.random) {
    const terms=parse(expr); if(!terms)return null;
    if(kind==='d20' && isD20(expr) && (mode==='adv'||mode==='dis')) {
      const first=1+Math.floor(rng()*20), second=1+Math.floor(rng()*20);
      const picked=mode==='adv'?Math.max(first,second):Math.min(first,second);
      const mod=terms[1].sign*terms[1].fixed, total=picked+mod;
      const prefix=(mode==='adv'?'Преимущество':'Помеха')+': d20 ('+first+', '+second+') → ';
      return {total,picked,prefix,tail:(mod<0?' − ':' + ')+Math.abs(mod)+' = '+total};
    }
    if(kind==='damage' && critical) {
      // Only dice are doubled. Validate the original expression first; never
      // re-parse a truncated expression, or double a printed average.
      let total=0; const detail=[], notation=[];
      for(const t of terms) {
        const sign=t.sign<0?'−':notation.length?'+':'';
        notation.push(sign+(t.sides?(2*t.n)+'d'+t.sides:t.fixed));
        for(let i=0;i<(t.sides?2*t.n:1);i++) {
          const value=t.sides?1+Math.floor(rng()*t.sides):t.fixed;
          total+=t.sign*value; detail.push((t.sign<0?'− ':detail.length?'+ ':'')+value);
        }
      }
      return {total,critical:true,detail:'Крит: '+notation.join(' ')+' → '+detail.join(' ')+' = '+total};
    }
    return roll(expr,rng);
  }
  const d20 = mod => '1d20' + (mod < 0 ? '-' : '+') + Math.abs(mod);
  const blocked = 'a,button,input,textarea,select,script,style,pre,code,svg,math,summary,output,.mr-controls,[contenteditable]:not([contenteditable=false]),[hidden],[data-monster-roll],.mr-result,.popover,.workshop-variant-entry';
  function button(doc, value, expr, label) {
    const b = doc.createElement('button'); b.type='button'; b.className='mr-roll';
    b.textContent=value; b.dataset.monsterRoll=expr; b.dataset.monsterRollLabel=label;
    b.setAttribute('aria-label', label + ': ' + expr); b.title=label+' · '+expr; return b;
  }
  function click(e) {
    const detail=e.target.closest?.('button.mr-detail-toggle');
    if(detail){if(handled.has(e))return;handled.add(e);const text=detail.nextElementSibling;if(text?.classList.contains('mr-calculation')){text.hidden=!text.hidden;detail.setAttribute('aria-expanded',String(!text.hidden));}return;}
    const b=e.target.closest?.('button[data-monster-roll]'); if (!b || b.disabled || e.defaultPrevented) return;
    if (handled.has(e)) return;
    const group=owner.get(b), kind=b.dataset.mrKind||'dice';
    const result=rollWithMode(b.dataset.monsterRoll,kind,group?.mode.value,!!group?.armed);
    if(!result)return; handled.add(e);
    if(group?.armed)setArmed(group,false);
    let out=b.nextElementSibling;
    if (!out?.classList.contains('mr-result')) {
      out=b.ownerDocument.createElement('output'); out.className='mr-result';
      out.setAttribute('aria-live','polite'); b.after(out);
    }
    const doc=b.ownerDocument, toggle=doc.createElement('button'), formula=doc.createElement('span');
    toggle.type='button';toggle.className='mr-detail-toggle';toggle.textContent='(='+result.total+')';
    toggle.setAttribute('aria-label','Итого '+result.total+'. Показать расчёт');const special=result.picked!=null||!!result.critical;
    toggle.setAttribute('aria-expanded',String(special));
    formula.className='mr-calculation';formula.hidden=!special;
    if(result.picked!=null){const kept=doc.createElement('strong');kept.textContent=String(result.picked);formula.append(' '+result.prefix,kept,result.tail);}
    else formula.textContent=' '+(result.critical?'':b.dataset.monsterRoll+': ')+result.detail;
    out.replaceChildren(' ',toggle,formula); out.title=formula.textContent.trim();
    b.title=out.title;
  }
  const owner=new WeakMap(), controls=new WeakMap();
  function setArmed(group,yes) {
    group.armed=yes;group.crit.setAttribute('aria-pressed',String(yes));
    group.crit.textContent=yes?'Выберите урон · отменить':'Крит. урон';
    for(const b of group.damage)b.toggleAttribute('data-mr-armed',yes);
  }
  // One set of controls per physical statblock; never share toggle state
  // between creatures on omnibus pages or after a Workshop preview rebuild.
  function connect(root,key,buttons,marker) {
    if(!buttons.some(b=>['d20','damage'].includes(b.dataset.mrKind)))return;
    let group=controls.get(key);
    if(!group||!root.contains(group.bar)){
      const doc=root.ownerDocument, bar=doc.createElement('div'),lab=doc.createElement('label'),mode=doc.createElement('select'),crit=doc.createElement('button');
      bar.className='mr-controls';bar.setAttribute('role','group');bar.setAttribute('aria-label','Броски этого существа');
      lab.append('d20 ',mode);mode.setAttribute('aria-label','Режим бросков d20 этого существа');
      for(const [v,s] of [['normal','Обычный'],['adv','Преимущество'],['dis','Помеха']]){const o=doc.createElement('option');o.value=v;o.textContent=s;mode.append(o);}
      crit.type='button';crit.title='Следующий бросок отмеченного урона атаки: удвоить кости, но не постоянные бонусы';
      bar.append(lab,crit);group={bar,lab,mode,crit,damage:[],armed:false};controls.set(key,group);
      const g=group;crit.addEventListener('click',()=>setArmed(g,!g.armed));
      mode.addEventListener('change',()=>setArmed(g,false));
      if(marker)marker.after(bar);else {const scores=root.querySelector('.workshop-scores');if(scores)scores.before(bar);else root.prepend(bar);}
      setArmed(g,false);
    }
    group.damage=buttons.filter(b=>b.dataset.mrKind==='damage');
    group.lab.hidden=!buttons.some(b=>b.dataset.mrKind==='d20');group.crit.hidden=!group.damage.length;
    for(const b of buttons)owner.set(b,group);
    if(group.armed)setArmed(group,group.damage.length>0);
  }
  const bound=new WeakSet(), handled=new WeakSet();
  const sameHeaders = list => list.length===6 && list.every((s,i)=>heading(s)===names[i]||heading(s)===scoreNames[i].toLowerCase());
  const pair=/^(\d{1,2})\s*\(\s*([+\-−–]?\s*\d{1,2})\s*\)$/;
  function integer(s) {return Number(dash(s).replace(/\s/g,''));}
  function setupScores(root, allowed) {
    const doc=root.ownerDocument;
    for(const table of root.querySelectorAll('table:not(.mr-abilities)')) {
      if(!allowed(table)||table.rows.length!==2)continue;
      const headers=[...table.rows[0].cells], cells=[...table.rows[1].cells];
      // Quartz may emit a seventh empty cell for a terminal Markdown pipe.
      const tail=headers.length===7 && cells.length===7 && [headers[6],cells[6]].every(c=>!c.textContent.trim() && !c.children.length);
      const extra=tail?[headers.pop(),cells.pop()]:[];
      const hdr=headers.map(x=>x.textContent);
      if(!sameHeaders(hdr)||cells.length!==6)continue;
      if(cells.some(c=>c.querySelector('a,button,table') || !pair.test(c.textContent.trim())))continue;
      extra.forEach(c=>c.remove());table.classList.add('mr-abilities');
      for(const [i,c] of cells.entries()){
        const value=c.textContent.trim(), mod=integer(pair.exec(value)[2]);
        c.dataset.mrAbbr=hdr[i]; c.replaceChildren(button(doc,value,d20(mod),'Проверка: '+scoreNames[i]));
      }
    }
    // Older homebrew: six labels in a header/paragraph, followed by six printed pairs.
    for(const h of root.querySelectorAll('h2,h3,h4,h5,h6,p')) {
      if(!allowed(h)||h.classList.contains('mr-old-labels'))continue;
      const hdr=h.textContent.trim().split(/\s+/);
      if(!sameHeaders(hdr))continue;
      let p=h.nextElementSibling;
      if(!p && h.parentElement?.matches('.heading-wrapper,.el-p,.el-h2,.el-h3,.el-h4,.el-h5,.el-h6')){
        p=h.parentElement.nextElementSibling;
        if(p?.matches('.el-p'))p=p.querySelector(':scope > p');
      }
      if(!p || p.tagName!=='P' || !allowed(p) || p.querySelector('a,button,table'))continue;
      const pat=/\d{1,2}\s*\(\s*[+\-−–]?\s*\d{1,2}\s*\)/g;
      const value=p.textContent.trim(), matches=value.match(pat);
      if(matches?.length!==6||value.replace(pat,'').trim())continue;
      h.classList.add('mr-old-labels');p.classList.add('mr-old-scores');p.replaceChildren();
      matches.forEach((v,i)=>{const span=doc.createElement('span'), tag=doc.createElement('strong');
        tag.textContent=hdr[i];span.append(tag,button(doc,v,d20(integer(pair.exec(v)[2])),'Проверка: '+scoreNames[i]));p.append(span);
      });
    }
  }
  // Some omnibus statblocks print six separate paragraphs ("СИЛ 22 (+6)", etc.).
  // Require all six, in order, within the same verified range. Keep unknown text untouched.
  function setupVertical(root,allowed) {
    const doc=root.ownerDocument, pattern=/^([^\s]+)\s+(\d{1,2}\s*\(\s*[+\-−–]?\s*\d{1,2}\s*\))$/;
    for(const start of root.querySelectorAll('p')){
      if(!allowed(start)||start.querySelector(':not(strong):not(em):not(b):not(i)')||!/^СИЛ(?:А)?\s/iu.test(start.textContent.trim()))continue;
      let p=start;const rows=[];
      for(let i=0;i<6;i++) {
        if(!p||!allowed(p)||p.tagName!=='P'||p.querySelector(':not(strong):not(em):not(b):not(i)'))break;
        const m=pattern.exec(p.textContent.trim());
        if(!m || ![names[i],scoreNames[i].toLowerCase()].includes(heading(m[1])))break;
        rows.push({p,m});
        const wrap=p.parentElement;p=p.nextElementSibling || (wrap?.matches('.el-p')?wrap.nextElementSibling?.querySelector(':scope > p'):null);
      }
      if(rows.length!==6)continue;
      const group=doc.createElement('span');group.className='mr-old-scores';
      rows.forEach(({p,m},i)=>{const cell=doc.createElement('span'), tag=doc.createElement('strong');tag.textContent=m[1];
        cell.append(tag,button(doc,m[2],d20(integer(pair.exec(m[2])[2])),'Проверка: '+scoreNames[i]));group.append(cell);
        if(i>0){const wrap=p.parentElement;p.remove();if(wrap?.matches('.el-p')&&!wrap.children.length)wrap.remove();}
      });
      start.replaceChildren(group);
    }
  }
  const saveNames='Сил(?:а|ы)?|Лов(?:кость|кости)?|Тел(?:осложение|осложения)?|Инт(?:еллект|еллекта)?|Муд(?:рость|рости)?|Мдр|Хар(?:изма|измы)?';
  const skillNames='Акробатика|Атлетика|Внимательность|Восприятие|Выживание|Выступление|Запугивание|История|Ловкость рук|Магия(?:\\s*\\(Аркана\\))?|Анализ|Расследование|Медицина|Обман|Природа|Проницательность|Религия|Скрытность|Убеждение|Уход за животными|Обращение с животными';
  // A candidate must not be a fragment of a larger, unsupported expression.
  // Peel matching enclosing parentheses to inspect outside operators, but leave
  // conventional damage notation "12 (2к6+5)" and prose punctuation alone.
  function completeDice(value, index, expression, adjacentAverage=false) {
    let before=value.slice(0,index), after=value.slice(index+expression.length);
    const operator=/[*/×÷+−–\-^%]/, unaryContext=before.trimEnd();
    while (/\(\s*$/.test(before) && /^\s*\)/.test(after)) {
      before=before.replace(/\(\s*$/,''); after=after.replace(/^\s*\)/,'');
      // "2(1d6)" is implicit multiplication; "12 (2d6+5)" is an average.
      if (/\d$/.test(before) && !adjacentAverage) return false;
    }
    const left=before.replace(/(?:\(\s*)+$/,'').trimEnd(), right=after.replace(/^(?:\s*\))+/,'').trimStart();
    if (operator.test(left.slice(-1)) || operator.test(right[0]||'') || /\d\s*[xх]$/iu.test(left) || /^[xх]\s*(?:\d|\()/iu.test(right)) return false;
    // Decimal fragments, not a dot/comma followed by a new sentence or list item.
    if (/\d[.,]$/.test(before) || /^[.,]\d/.test(after)) return false;
    // A unary sign is valid at an expression boundary, not the trailing
    // operator of an unsupported variable or an overlong preceding number.
    if (/^[+\-−–]/.test(expression) && /[\p{L}\p{N})\]]$/u.test(unaryContext)) return false;
    return !!parse(expression);
  }
  // The compact 2024 SRD form prints an actual attack bonus, then the
  // reach/range and a full stop before its on-hit damage. Match the entire
  // header, not a bare "+5" or a DC/description of a check.
  const compactAttacks=line=>[...line.matchAll(/(?:^|[\s.;])(?:Рукопашная|Дальнобойная)\s+атака\s*:[^\S\r\n]*([+\-−–][^\S\r\n]*\d{1,2})(?:[^\S\r\n]*\([^()\r\n]{1,120}\))?[^\S\r\n]*,[^\S\r\n]*(?:досягаемость|дистанция)[^\S\r\n]+\d+(?:\/\d+)?[^\S\r\n]+фут(?:ов|а)?\.[^\S\r\n]*/giu)];
  // The compact sources use several explicit bonus/target/reach notations in
  // addition to "+N к попаданию". Match local attack headers, not arbitrary
  // signed numbers, passive spellcasting bonuses, or situational modifiers.
  const hitBonus=/([+\-−–][^\S\r\n]*\d{1,2})(?![\p{L}\p{N}]|[.,]\d|[^\S\r\n]*[+−–*/×÷^%\-])/gu;
  const targetSpec='(?:(?:по|против)\\s+)?(?:(?:один|одн(?:а|ой|о|ому|у|ого)|единственн(?:ая|ой|ому)|1)\\s+)?(?:(?:захваченн[а-яё]*|схваченн[а-яё]*|удерживаем[а-яё]*)\\s+(?:[а-яё-]+\\s+)?|(?:лежащ[а-яё]*|недееспособн[а-яё]*)\\s+)?(?:цел[ьииею]|существ[оуа]|гуманоид[ау]?|объект[уае]?|враг[уае]|противник[уае])';
  const reachSpec='(?:(?:рукопашн[а-яё]*|дальнобойн[а-яё]*|ближн[а-яё]*|дальн[а-яё]*|(?:с\\s+)?досягаемост(?:ь|ью)|(?:указанная\\s+)?дистанци[яеию]|дальность|в\\s+пределах|на\\s+(?:расстоянии|дистанции)(?:\\s+до)?|вблизи(?:,|\\s+(?:в|до|на))?|вдали|вдаль|издали|в|на|до|бросок|броском)\\s+)?\\d{1,4}(?:\\s*/\\s*\\d{1,4})?\\s*(?:фут(?:ов|ах|а)?|фт\\.?)(?![\\p{L}\\p{N}])';
  const targetAt=new RegExp('^(?:'+targetSpec+'|цель\\s+одна)(?![\\p{L}\\p{N}])','iu');
  const rangeAt=new RegExp('^(?:(?:вблизи|рукопашная)\\s+\\d{1,4}\\s+(?:или|либо)\\s+(?:вдали|вдаль|издали|дальнобойная)\\s+\\d{1,4}(?:/\\d{1,4})?\\s*(?:фут(?:ов|ах|а)?|фт\\.?)(?![\\p{L}\\p{N}])|'+reachSpec+')','iu');
  const targetBehind=new RegExp('(?:'+targetSpec+'(?:\\s+'+reachSpec+')?|'+reachSpec+')[\\s,;:]*(?:бросок\\s*)?$','iu');
  const attackType='(?:рукопашн[а-яё]*|дальнобойн[а-яё]*|дистанционн[а-яё]*|ближн[а-яё]*|дальн[а-яё]*)(?:\\s+(?:или|и)\\s+(?:рукопашн[а-яё]*|дальнобойн[а-яё]*|дистанционн[а-яё]*|ближн[а-яё]*|дальн[а-яё]*))?';
  const attackBefore=new RegExp('(?:^|[^\\p{L}\\p{N}])(?:(?:'+attackType+'\\s+)?(?:магическая\\s+|оружейная\\s+)?атака(?:\\s+(?:оружием|заклинанием|в\\s+(?:ближнем|дальнем)\\s+бою|дальнего\\s+боя))?(?:\\s+или\\s+атака\\s+дальнего\\s+боя)?|(?:бонус|модификатор)\\s+(?:броска\\s+)?атаки|бросок)\\s*(?:\\([^()\\r\\n]{1,120}\\))?\\s*[:.]?\\s*$','iu');
  const attackHeading=/(?:^|[.:;])\s*[\p{L}][\p{L}\d\s()«»\-]{0,90}[.:]\s*$/u;
  const nonAttackHeading=/(?:^|[.;])\s*(?:скорость|КД|КЗ|хиты|временные хиты|лечение|исцеление|сопротивления?|уязвимости?|иммунитет[а-яё]*|инициатива|бонус\s+(?:мастерства|к\s+проверке)|модификатор\s+характеристики|ресурс[а-яё]*|пассивная\s+внимательность|спасброск[а-яё]*|навык[а-яё]*)\s*[:.]?\s*$/iu;
  const bonusProse=/(?:бонус(?:ом)?|штраф(?:ом)?|модификатор(?:ом)?|добавляет|прибавляет|увеличивает|снижает|получает|да[её]т)\s*$/iu;
  const attackWords=/(?:атак[а-яё]*|удар[а-яё]*|укус[а-яё]*|оружи[а-яё]*|когт[а-яё]*|лук[а-яё]*|меч[а-яё]*|копь[а-яё]*|кулак[а-яё]*|щупальц[а-яё]*|хвост[а-яё]*|клы[а-яё]*|клешн[а-яё]*|жало|рапи[а-яё]*|кинжал[а-яё]*|растаптыван[а-яё]*)/iu;
  const hitIntro=/^(?:попадание\s*[:—–-]?\s*(?:наносит\s+)?|(?:урон\s+)?при\s+попадании\s*[:—–-]?\s*(?:цель\s+получает\s+|наносит\s+)?|урон\s*:\s*|наносит\s+)/iu;
  const parseSpecs=(line,start,parenthesized=false)=>{
    let at=start,hasTarget=false,hasRange=false;
    const skip=()=>{const m=/^[^\S\r\n,;:.]*(?:[,;:.][^\S\r\n]*)*/u.exec(line.slice(at));at+=m[0].length;};
    skip();
    const directed=/^и\s+направлена\s+/iu.exec(line.slice(at));if(directed&&targetAt.test(line.slice(at+directed[0].length)))at+=directed[0].length;
    const combat=/^(?:ближний|дальний)\s+бой\s*[,;.]\s*/iu.exec(line.slice(at));if(combat&&rangeAt.test(line.slice(at+combat[0].length)))at+=combat[0].length;
    for(let i=0;i<5;i++){
      const part=line.slice(at), tg=targetAt.exec(part),rg=rangeAt.exec(part),m=tg||rg;
      if(!m)break;
      hasTarget||=!!tg;hasRange||=!!rg;at+=m[0].length;skip();
      if(parenthesized&&hasRange&&line[at]===')'){at++;skip();parenthesized=false;}
      const join=/^(?:или|либо)\s+/iu.exec(line.slice(at));
      if(join && (rangeAt.test(line.slice(at+join[0].length))||targetAt.test(line.slice(at+join[0].length))))at+=join[0].length;
    }
    const hit=hitIntro.exec(line.slice(at));if(hit)at+=hit[0].length;
    return {at,hasTarget,hasRange,hit:!!hit};
  };
  const damageSoon=/^(?:(?:урон[а-яё]*(?:\s+[а-яё]+)?|(?:колющ|рубящ|дробящ)[а-яё]*\s+урон[а-яё]*)\s*[:]?\s*)?(?:\d{1,5}\s*)?\(?\s*\d{1,3}[dDкК]\d{1,4}/iu;
  function immediatePrintedDamage(tail){
    if(!damageSoon.test(tail))return false;
    // A compact numeric/dice pair is an attack clue only when its adjacent
    // wording actually identifies damage, not healing, time or another roll.
    const diceStart=tail.search(/\d{1,3}[dDкК]\d{1,4}/u);
    if(diceStart<0)return false;
    const token=new RegExp('^'+dice+'(?:\\s*[+−–-]\\s*'+atom+')*','u').exec(tail.slice(diceStart));
    if(!token)return false;
    const prefix=tail.slice(0,diceStart),after=tail.slice(diceStart+token[0].length);
    return damageBefore.test(prefix)||damageAfter.test(after)||printedDamageType.test(after);
  }
  function additionalAttackHeaders(line,table=false){
    if(/[\r\n]/.test(line)||/^\s*>/.test(line))return [];
    const result=[];
    for(const m of line.matchAll(hitBonus)){
      const i=m.index, v=m[0], left=line.slice(0,i), right=line.slice(i+v.length);
      // A signed printed average "+14 (4к6)" is damage, never a d20 bonus.
      // Keep all of its dice available to the original formula parser.
      if(/^\s*\(\s*\d{0,3}[dDкК]\d{1,4}/u.test(right))continue;
      if(/[\p{L}\p{N}+)\]−–-]$/u.test(left)||/[\d+−–*/×÷^%\-]\s+$/u.test(left)||/\d[.,]$/.test(left))continue;
      // The old recognizer handles this exact stable format independently.
      if(/^\s+(?:к\s+попаданию|к\s+броску\s+атаки|to\s+hit)/iu.test(right))continue;
      const toAttack=/^\s+к\s+атак[еи](?![\p{L}])(?:\s+заклинанием)?/iu.exec(right);
      const note=/^\s*\((?:так в этом профиле|так напечатано[^()]{0,100}|(?:с\s+)?(?:преимуществ(?:ом|о)|помех(?:ой|а))(?:\s+[^()\r\n]{1,100})?)\)/iu.exec(right);
      const start=i+v.length+(toAttack?.[0].length||note?.[0].length||0);
      const spec=parseSpecs(line,start,/\(\s*$/.test(left));
      const hasDamage=immediatePrintedDamage(line.slice(spec.at));
      const typed=attackBefore.test(left), behind=targetBehind.test(left);
      if(!typed&&!behind&&nonAttackHeading.test(left))continue;
      // Magic weapon quality is not its attack bonus. In the compact
      // "Молот +1: ... +9" form, only the separately printed +9 is a roll.
      const quality=integer(v)>=1&&integer(v)<=3&&/(?:меч|молот|посох|кинжал|рапир|топор|копь|дубин|лук|арбалет|сабл|скимитар|жезл)[а-яё]*\s*$/iu.test(left);
      if(quality&&!typed&&!behind&&!toAttack&&(/^[^\S\r\n]*:/u.test(right)||/^[^\S\r\n]*[,.;]/u.test(right)&&/(?:мечом|молотом|посохом|кинжалом|рапирой|топором|копьём|луком|арбалетом|дубиной|скимитаром)\s*$/iu.test(left)))continue;
      const lastClause=left.slice(Math.max(left.lastIndexOf('. '),left.lastIndexOf('; '),left.lastIndexOf(': '))+1);
      if(/(?:в источнике|печатн[а-яё]* бонус|вычислил|указанн[а-яё]* бонус|получает бонус|получит бонус|предоставляет бонус|если выберет|до броска выбрать)/iu.test(lastClause))continue;
      const heading=attackHeading.test(left.trimEnd()), attacks=attackWords.test(left.slice(-110));
      if(bonusProse.test(left) && !(spec.hasRange&&(spec.hit||hasDamage)))continue;
      const afterTarget=spec.hasTarget, afterRange=spec.hasRange;
      // A printed target/range or explicitly adjacent damage is required.
      // Mere spellcasting stats ("Сл 19, атака заклинанием +11") fail.
      const explicit=table && /^\s*[+\-−–]\s*\d{1,2}\s*$/.test(line)
        || afterTarget&&(afterRange||typed||attacks||hasDamage||spec.hit||!!toAttack)
        || afterRange&&(typed||attacks||hasDamage||spec.hit||behind||table||heading&&/(?:досягаемост|дистанци|дальность|бросок)/iu.test(right))
        || (typed||behind||attacks||heading||table)&&(spec.hit||hasDamage)
        || !!toAttack&&behind;
      if(!explicit)continue;
      // A heading/target without an explicit attack component cannot make
      // some later unrelated dice critical; only this immediate suffix can.
      result.push({i,v,x:d20(integer(v)),l:'Бросок атаки',damageStart:spec.at});
    }
    return result;
  }
  function confirmedAttackAverage(line,index,expression) {
    // Compressed source notation "17(2к10+6) колющего" is distinguishable
    // from implicit multiplication only in an explicit attack component,
    // with an arithmetically correct printed mean and a named damage type.
    const m=/(\d{1,5})\($/.exec(line.slice(0,index));if(!m)return false;
    const tail=line.slice(index+expression.length);
    if(!/^\s*\)\s*/u.test(tail)||!printedDamageType.test(tail)&&!damageAfter.test(tail))return false;
    const terms=parse(expression);if(!terms)return false;
    const expected=Math.floor(terms.reduce((n,t)=>n+t.sign*(t.sides?t.n*(t.sides+1)/2:t.fixed),0));
    if(Number(m[1])!==expected)return false;
    return additionalAttackHeaders(line).some(h=>h.damageStart===m.index);
  }
  function tokens(value, field='', additional=true, table=false) {
    const found=[];
    const search=(re, fn)=>{for(const m of value.matchAll(re)) {const t=fn(m);if(t)found.push(t);}};
    if(field) search(new RegExp('(?<![\\p{L}\\p{N}])('+ (field==='save'?saveNames:skillNames)+')\\.?\\s*([+\\-−–]\\s*\\d{1,2})(?!\\d|[.,]\\d|\\s*[-+−–*/×÷^%])','giu'),m=>({i:m.index,v:m[0],x:d20(integer(m[2])),l:(field==='save'?'Спасбросок: ':'Навык: ')+m[1]}));
    search(/(?<![\p{L}\d+\-−–])([+\-−–]\s*\d{1,2})(?=\s+(?:к\s+попаданию|к\s+броску\s+атаки|to\s+hit))/giu,m=>({i:m.index,v:m[0],x:d20(integer(m[1])),l:'Бросок атаки'}));
    for(const m of compactAttacks(value))found.push({i:m.index+m[0].indexOf(m[1]),v:m[1],x:d20(integer(m[1])),l:'Бросок атаки'});
    if(additional&&!field)for(const t of additionalAttackHeaders(value,table))found.push(t);
    search(new RegExp('(?<![\\p{L}\\p{N}_])(?:[+\\-−–]\\s*)?(?:\\d{1,5}\\s*[+\\-−–]\\s*){0,19}'+dice+'(?:\\s*[+\\-−–]\\s*'+atom+'){0,19}(?![\\p{L}\\p{N}_])','gu'),m=>{
      if(!completeDice(value,m.index,m[0],additional&&!field&&confirmedAttackAverage(value,m.index,m[0])))return null;
      return {i:m.index,v:m[0],x:m[0],l:'Бросок костей'};
    });
    return found.sort((a,b)=>a.i-b.i).filter((t,i,arr)=>!i||t.i>=arr[i-1].i+arr[i-1].v.length);
  }
  // Only an explicit on-hit damage clause, or the Workshop's structured
  // attack-damage field, can acquire a critical action. Other dice still roll
  // normally. In particular a secondary save, duration or ability loss is not
  // attack damage, even within the same paragraph as the attack roll.
  const dmgWord=/^(?:урон[а-яё]*|колющ[а-яё]*|рубящ[а-яё]*|дробящ[а-яё]*|огн[а-яё]*|холод[а-яё]*|кислот[а-яё]*|электрич[а-яё]*|некротич[а-яё]*|некроти[а-яё]*|излучени[а-яё]*|психич[а-яё]*|психическ[а-яё]*|звуко[а-яё]*|громо[а-яё]*|силов[а-яё]*|яд[а-яё]*|энерги[а-яё]*|молни[а-яё]*|силой|сила|полем|ед|единиц[а-яё]*|плюс|или|и)$/iu;
  const damageType='(?:колющ|рубящ|дробящ|огн|холод|кислот|электрич|некрот|излучени|психич|звуко|громо|силов|яд|энерги|молни)[а-яё]*';
  const typedDamage='(?:силов[а-яё]*\\s+пол(?:е|ем|я)|некротической\\s+энергией|'+damageType+')';
  const damageAfter=new RegExp('^\\s*\\)?\\s*(?:ед(?:\\.|иниц[а-яё]*)\\s+)?(?:урон[а-яё]*(?![\\p{L}])|'+damageType+'\\s+урон[а-яё]*)','iu');
  const damageBefore=new RegExp('(?:^|\\s)(?:урон[а-яё]*(?:\\s+'+typedDamage+')?|'+damageType+'\\s+урон[а-яё]*)\\s*:?\\s*(?:\\d{1,5}\\s*)?\\(?\\s*$','iu');
  // Read the WHOLE local damage component, not just up to its first comma
  // (or the dot in "ед."). Unknown continuations are ordinary dice. Only
  // unambiguous boundaries let subsequent, independent effects stay separate:
  // a sentence, another damage expression, or an explicit second predicate.
  const damageDescriptor=new RegExp('^(?:урон[а-яё]*|'+damageType+'|энерги[а-яё]*|силой|сила|полем|ед|единиц[а-яё]*)(?![\\p{L}])','iu');
  const nextDamage=new RegExp('^(?:[,\\s]*)(?:(?:и|или|плюс)\\s+|\\+\\s*)?(?:урон[а-яё]*(?:\\s+'+typedDamage+')?|'+damageType+'\\s+урон[а-яё]*)?\\s*(?:\\d{1,5}\\s*)?\\(?\\s*'+dice,'iu');
  const independentRider=/^\s*,?\s*(?:и|а)\s+(?:(?:цель|существо)\s+(?:должн[ао]|схвачен[ао]?|считается|становится|тратит|теряет|отталкивается|сбивается|страдает|получает|лишается|может|не\s+может)|(?:сила|ловкость|телосложение|интеллект|мудрость|харизма|скорость)\s+цели\s+(?:уменьшается|снижается|увеличивается))/iu;
  // These riders describe a separate effect or a resistance exception.
  // Never treat an arbitrary comma as the end of unconditional damage.
  const spellEnds=/^,\s*и одно заклинание \d+-го уровня или ниже, действующее на цель, мгновенно оканчивается(?:[.!]|$)/iu;
  const resistanceRule=/^,\s*этот урон ядом рассматривает иммунитет к урону ядом,? как сопротивление(?:[.!]|$)/iu;
  const pureTypeParen=new RegExp('^\\(\\s*'+typedDamage+'(?:\\s+урон[а-яё]*)?\\s*\\)\\s*','iu');
  function directSuffix(after) {
    // Decimal fragments are already rejected by completeDice. Here only
    // skip the conventional unit abbreviation, never an actual stop/comma.
    let tail=after.replace(/ед\.(?=\s)/giu,'ед').replace(/^\s*\)\s*/u,'').trimStart();
    if(/^,\s*/.test(tail)&&damageDescriptor.test(tail.replace(/^,\s*/,'')))tail=tail.replace(/^,\s*/,'');
    const type=pureTypeParen.exec(tail);if(type)tail=tail.slice(type[0].length).trimStart();
    let m;
    while ((m=damageDescriptor.exec(tail)))tail=tail.slice(m[0].length).trimStart();
    return !tail||/^[.;!?]/u.test(tail)||nextDamage.test(tail)||independentRider.test(tail)
      ||spellEnds.test(tail)||resistanceRule.test(tail);
  }
  const printedDamageType=new RegExp('^\\s*\\)?\\s*,?\\s*(?:'+typedDamage+'(?![\\p{L}])|'+pureTypeParen.source.slice(1)+')','iu');
  function attackDamage(line,t,structured=false,additional=true) {
    if(t.l!=='Бросок костей')return false;
    let before=line.slice(0,t.i), after=line.slice(t.i+t.v.length),typedOnly=structured;
    if(!structured){
      const markers=[...before.matchAll(/(?:^|[\s.;])(?:попадание|hit)\s*:\s*|(?:^|[\s.;])урон\s*:\s*/giu)];
      const m=markers.at(-1);
      if(m){
        if(/урон/iu.test(m[0])&&!/(?:к\s+попаданию|к\s+броску\s+атаки|to\s+hit)/iu.test(before.slice(0,m.index))&&!(additional&&additionalAttackHeaders(line).some(h=>h.i<m.index)))return false;
        typedOnly=additional&&additionalAttackHeaders(line).some(h=>h.i<m.index);
        before=before.slice(m.index+m[0].length);
      }else{
        const header=compactAttacks(before).at(-1);
        if(header)before=before.slice(header.index+header[0].length);
        else {
          const h=additional&&additionalAttackHeaders(line).filter(v=>v.i<t.i&&v.damageStart<=t.i).at(-1);
          if(!h)return false;before=before.slice(h.damageStart);typedOnly=true;
        }
        // Alternative damage amounts ("or … if bloodied/charged") depend
        // on the target/attacker's state. Do not select or arm either
        // alternative automatically. They remain ordinary dice.
        const first=(before+t.v+after).replace(/ед\./giu,'ед').split(/[.!?;\r\n]/)[0];
        if(/(?:^|[^\p{L}])(?:или|если|когда|при|через)(?!\p{L})/iu.test(first))return false;
      }
    }
    const lead=before.replace(/\d*[dк]\d+/giu,' ').replace(/ед\./giu,'ед');
    if(/[^\p{L}\d\s(),+\-−–]/u.test(lead)|| (lead.match(/\p{L}+/gu)||[]).some(w=>!dmgWord.test(w)))return false;
    if(damageBefore.test(before)||damageAfter.test(after)||typedOnly&&printedDamageType.test(after))return directSuffix(after);
    if(!structured)return false;
    // A structured single "2к6+5 дробящего" needs no printed word "урон".
    return /^\s*(?:\d+\s*)?\(?\s*$/u.test(before) && new RegExp('^\\s*\\)?\\s*(?:'+damageType+'(?:\\s+урон[а-яё]*)?)?\\s*[.]?\\s*$','iu').test(after);
  }
  const d20Label=s=>/^(?:Проверка:|Бросок атаки$|Атака:|Спасброс(?:ок|ки)(?:[: ·]|$)|Навык(?:и)?(?:[: ·]|$)|Инициатива$)| · (?:спасбросок|навык)$/iu.test(s||'');
  // Spell cards are not statblocks. Parse only printed dice, not d20 bonuses,
  // card metadata, or range/duration. Keep unsupported calculations as prose.
  const castingMod=/(?:ваш(?:его|ей|ему)?\s+модификатор(?:а|у)?\s+(?:базовой\s+характеристики\s+(?:заклинателя|заклинаний)|заклинательной\s+характеристики)|модификатор(?:а|у)?\s+вашей\s+(?:характеристики\s+заклинателя|заклинательной\s+характеристики|базовой\s+характеристики(?:\s+заклинателя)?))(?![\p{L}\p{N}_])/giu;
  const spellMeta=/^(?:время накладывания|дистанция|дальность|длительность|продолжительность|компоненты|материалы|уровень|ранг|классы|школа|источник)\s*:/iu;
  const directRoll=/(?:^|[^\p{L}])(?:брось(?:те)?|бросить|брос(?:ать|ай(?:те)?|ает|ают|аете|аешь|ая|ит)|кинь(?:те)?|кинуть|кида(?:ть|й(?:те)?|ет|ют|ете|я)|roll)(?:\s+(?:ещ[ёе]|одну?|один|дополнительн[а-яё]*|кость|кубик|куб|a|an|another))*\s*$/iu;
  const wordMath=/^(?:умнож[а-яё]*|помнож[а-яё]*|раздел[а-яё]*|подел[а-яё]*|дел[ёе]н[а-яё]*|делить|кратн[а-яё]*|вдвое|удво[а-яё]*|multipl(?:y|ied)|divid(?:e|ed)|times)(?![\p{L}])/iu;
  function spellTokens(line, mod=null) {
    // A personal grimoire can store several different fields in one paragraph.
    // A printed hard line break is a formula boundary, never arithmetic whitespace.
    if(/[\r\n]/.test(line)){
      const found=[];
      for(const row of line.matchAll(/[^\r\n]+/g))
        for(const t of spellTokens(row[0],mod))found.push({...t,i:row.index+t.i});
      return found;
    }
    if (spellMeta.test(line.trimStart())) return [];
    // Preserve offsets back to the original prose, including spelled-out operators.
    const normalized=[], spans=[];
    const put=(s,i,end)=>{for(const ch of s){normalized.push(ch);spans.push([i,end]);}};
    const re=new RegExp(castingMod.source+'|(?<![\\p{L}\\p{N}_])(?:плюс|минус)(?![\\p{L}\\p{N}_])','giu');
    let end=0;
    for(const m of line.matchAll(re)){
      while(end<m.index){put(line[end],end,end+1);end++;}
      const word=m[0].toLowerCase();
      if(word==='плюс' && /(?:^|\s)урон[а-яё]*(?:\s+(?:огн[а-яё]*|сил[а-яё]*|холод[а-яё]*|яд[а-яё]*|кислот[а-яё]*|молни[а-яё]*|излучени[а-яё]*))?\s*$/iu.test(line.slice(0,m.index))
          && /^\s*\d+[кd]\d+(?:\s*[+−–-]\s*\d+)?\s+(?:[а-яё]+\s+)?урон[а-яё]*(?!\p{L})/iu.test(line.slice(m.index+m[0].length))){
        put(',',m.index,m.index+m[0].length);end=m.index+m[0].length;continue;
      }
      // Entire unresolved expressions stay visible but unclickable.
      let replacement=word==='плюс'?'+':word==='минус'?'-':'?';
      if(replacement==='?' && Number.isInteger(mod) && Math.abs(mod)<=99) {
        const op=normalized.join('').match(/([+\-−–])\s*$/);
        if(op){if(mod<0){const j=normalized.length-op[0].length;normalized[j]=op[1]==='+'?'-':'+';}replacement=String(Math.abs(mod));}
      }
      put(replacement,m.index,m.index+m[0].length);end=m.index+m[0].length;
    }
    while(end<line.length){put(line[end],end,end+1);end++;}
    const plain=normalized.join('');
    return tokens(plain,'',false).filter(t=>t.l==='Бросок костей').flatMap(t=>{
      const i=spans[t.i][0],j=spans[t.i+t.v.length-1][1],after=line.slice(j);
      if(/^\s*(?:фут[\p{L}]*|минут[\p{L}]*|час(?:а|ов)?|дн(?:я|ей)|раунд[\p{L}]*|недел[\p{L}]*|миль|метр[\p{L}]*|процент[\p{L}]*)(?!\p{L})/iu.test(after))return [];
      const before=line.slice(0,i).trimEnd();
      if(/^\s*,\s*(?:[+−–-]|(?:плюс|минус)(?!\p{L}))/iu.test(after))return [];
      if(wordMath.test(after.replace(/^\s*[,;]?\s*(?:\)\s*)?/,'')) ||
         /(?:умнож[а-яё]*|делить|раздел[а-яё]*|подел[а-яё]*|multipl(?:y|ied)|divid(?:e|ed))\s+(?:на|by)\s*(?:\(\s*)*$/iu.test(before))return [];
      // An unnumbered die often names a rule rather than asking for a roll:
      // checks with disadvantage, natural thresholds, Hit Dice, matching d8s.
      // Let the printed direction ("бросьте к20") or explicit damage/healing
      // decide. Mechanical mentions of 1d20 aren't stand-alone checks either.
      const bare=/^(?:[dк]\d+|1[dк]20)$/iu.test(t.x.trim());
      if(bare && (before||after.trim()) && !directRoll.test(before)
          && !/^(?:Бросок|Бросок костей|Формула|Урон|Лечение|Бросок, урон или спасбросок)\s*:\s*$/iu.test(before)
          && !/^\s*(?:единиц[а-яё]*\s+)?(?:урон[а-яё]*|хит(?:а|ов)?)(?!\p{L})/iu.test(after))return [];
      return [{i,v:line.slice(i,j),x:t.x,l:'Бросок костей заклинания'}];
    });
  }
  function enhanceSpell(root, mod=null) {
    if(!root)return;
    enhance(root,n=>!!(n.parentElement?.closest('p,li,td,dd') || n.matches?.('p,li,td,dd')),null,{mod});
  }
  function attackTableField(n) {
    const cell=n.parentElement.closest('td'),row=cell?.parentElement,table=row?.closest('table');
    if(!row||!table||!table.rows.length||!row.cells.length)return '';
    const head=[...table.rows[0].cells].map(c=>c.textContent.trim().toLowerCase());
    if(head.length!==row.cells.length||!/(?:атака|оружие|вариант|способ)/u.test(head[0]))return '';
    const damage=head.findIndex((h,i)=>i>0&&/(?:урон|при попадании|^эффект$)/u.test(h)),bonus=head.findIndex((h,i)=>i>0&&i!==damage&&/^(?:бонус|попадание|бросок|параметры)/u.test(h));
    if(bonus<0||damage<0||!row.cells[bonus]||!additionalAttackHeaders(row.cells[bonus].textContent,true).length)return '';
    if(cell.cellIndex===bonus)return 'bonus';
    if(cell.cellIndex===damage&&(/урон/u.test(head[damage])||/урон[а-яё]*(?![\p{L}])/iu.test(cell.textContent)))return 'damage';
    return '';
  }
  // The compact sources can begin a single prose paragraph "Спасброски
  // против магии …" and then print real attacks. Only an explicit field
  // label or an immediate named numeric list is a personal modifier field.
  const personalSaveStart=new RegExp('^(?:'+saveNames+')\\.?\\s*[+−–-]?\\s*\\d{1,2}(?!\\d|[.,]\\d)','iu');
  const personalSkillStart=new RegExp('^(?:'+skillNames+')\\.?\\s*[+−–-]?\\s*\\d{1,2}(?!\\d|[.,]\\d)','iu');
  function personalField(line) {
    const value=line.trimStart();
    const h=/^(?:владение\s+)?(спасброск(?:и|ом|ами)?|навык(?:и|ами|ом)?)(?=[:\s])/iu.exec(value);
    if(!h)return '';
    const rest=value.slice(h[0].length).trimStart(),save=/^спас/iu.test(h[1]);
    return (rest.startsWith(':')||(save?personalSaveStart:personalSkillStart).test(rest))?(save?'save':'skill'):'';
  }
  function enhance(root, allowed=()=>true, ranges=null, spell=null) {
    if (!root || !root.querySelectorAll || !root.ownerDocument) return;
    if(!bound.has(root)){root.addEventListener('click',click);bound.add(root);}
    const doc=root.ownerDocument;
    if(!spell)for(const el of root.querySelectorAll('[data-monster-roll]')){
      if(!allowed(el)||el.closest('a,textarea,[contenteditable=true]')||!parse(el.dataset.monsterRoll))continue;
      if(el.tagName==='BUTTON'){el.type='button';el.classList.add('mr-roll'); if(!el.hasAttribute('aria-label'))el.setAttribute('aria-label',(el.dataset.monsterRollLabel||'Бросок')+': '+el.dataset.monsterRoll);}
      else if(!el.children.length)el.replaceWith(button(doc,el.textContent,el.dataset.monsterRoll,el.dataset.monsterRollLabel||'Бросок'));
    }
    if(!spell){setupScores(root,allowed);setupVertical(root,allowed);}
    const walker=doc.createTreeWalker(root,4);const nodes=[];
    while(walker.nextNode()){const n=walker.currentNode;
      if(!n.parentElement.closest(blocked+',h1,h2,h3,h4,h5,h6,th') && allowed(n) && /[0-9]/.test(n.data))nodes.push(n);
    }
    for(const n of nodes){
      const p=n.parentElement.closest('p,li,td,dd');
      // Stop at the current hard line break: a target's save DC in later prose isn't a personal save.
      let prefix='',suffix='';
      if(p){
        const range=doc.createRange(),plain=()=>{const f=range.cloneContents();f.querySelectorAll('br').forEach(x=>x.replaceWith('\n'));return f.textContent||'';};
        range.setStart(p,0);range.setEnd(n,0);prefix=plain().split('\n').pop();
        range.setStart(n,n.length);range.setEnd(p,p.childNodes.length);suffix=plain().split('\n')[0];
      }
      // Quartz emits a formatting newline in the text node immediately
      // following <br>. Ignore only that adjacent whitespace for monster
      // logical-line recognition, keeping offsets into the original node.
      // Never join internal lines or change the spell-card token path.
      const leading=!spell&&n.previousSibling?.nodeName==='BR'
        ? (/^[\t ]*[\r\n][\t \r\n]*/u.exec(n.data)?.[0].length||0):0;
      const trailing=!spell&&n.nextSibling?.nodeName==='BR'
        ? (/[\t \r\n]*[\r\n][\t ]*$/u.exec(n.data)?.[0].length||0):0;
      const body=n.data.slice(leading,n.length-trailing);
      const line=(prefix+body+suffix),kind=personalField(line);
      // Look across inline formatting before deciding whether the formula ends.
      // Do not change formats or links by moving a token across text-node boundaries.
      const offset=prefix.length;
      const allowNew=!n.parentElement.closest('blockquote,.callout,.workshop-variant-entry'),tableField=!spell&&allowNew?attackTableField(n):'';
      const changes=(spell?spellTokens(line,spell.mod):tokens(line,kind,allowNew,tableField==='bonus')).filter(t=>t.i>=offset&&t.i+t.v.length<=offset+body.length).map(t=>({...t,i:t.i-offset+leading}));
      if(!changes.length)continue;
      const frag=doc.createDocumentFragment(); let end=0;
      for(const t of changes){
        const b=button(doc,t.v,t.x,t.l), typed=n.parentElement.closest('[data-mr-attack-damage]');
        if(!spell&&typed){
          const range=doc.createRange();range.setStart(typed,0);range.setEnd(n,0);
          if(attackDamage(typed.textContent,{...t,i:range.toString().length+t.i},true))b.dataset.mrKind='damage';
        }else if(!spell&&attackDamage(line,{...t,i:t.i+offset-leading},tableField==='damage',allowNew))b.dataset.mrKind='damage';
        frag.append(n.data.slice(end,t.i),b);end=t.i+t.v.length;
      }
      frag.append(n.data.slice(end));n.replaceWith(frag);
    }
    if(spell)return;
    const buttons=[...root.querySelectorAll('button[data-monster-roll]')].filter(allowed);
    for(const b of buttons)if(isD20(b.dataset.monsterRoll)&&d20Label(b.dataset.monsterRollLabel))b.dataset.mrKind='d20';
    if(ranges){for(const [a,b] of ranges)connect(root,a,buttons.filter(n=>(a.compareDocumentPosition(n)&4)&&(b.compareDocumentPosition(n)&2)),a);}
    else connect(root,root,buttons,null);
  }
  function init() {
    for(const card of host.document.querySelectorAll('article[data-spell-roll-card]'))enhanceSpell(card);
    const article=host.document.querySelector('[data-mr-boundary]')?.closest('article');
    if(!article)return;
    const marks=[...article.querySelectorAll('[data-mr-boundary]')]; if(!marks.length)return;
    const ranges=[];let first=null;
    for(const m of marks){if(m.dataset.mrBoundary==='start') first=m;else if(first){ranges.push([first,m]);first=null;}}
    enhance(article,n=>ranges.some(([a,b])=>(a.compareDocumentPosition(n)&4)&&(b.compareDocumentPosition(n)&2)),ranges);
  }
  if (host && host.AlloriaMonsterRolls) return;
  const api={parse,roll,tokens,enhance,rollWithMode,attackDamage,spellTokens,enhanceSpell};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  if(host){host.AlloriaMonsterRolls=api;host.document.addEventListener('nav',init);
    if(host.document.readyState==='loading')host.document.addEventListener('DOMContentLoaded',init,{once:true});else init();}
})(typeof window==='undefined'?null:window);
