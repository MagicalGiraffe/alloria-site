/* Per-character layout and rich notes. Plain text remains the source of truth. */
(function(host, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else host.AlloriaSheetLayout = api;
})(typeof globalThis === "object" ? globalThis : this, () => {
  "use strict";
  const SIZES = [12,14,16,20,24,32];
  const FIELDS = /^(?:features|feats|inventory|proficiencies|appearance|story|notes|conditions|(?:attacks|resources|spells)\.\d{1,3}\.notes|paper\.[a-z][A-Za-z0-9]{0,30})$/;
  const BLOCKS = ["vitals","abilities","identity","skills","conditions","attacks","resources","proficiencies","inventory","notes","spellbook"];
  const WIDE = new Set(["vitals","abilities","identity"]);
  const sessions = new WeakMap();
  function safeHref(x) {
    if (typeof x !== "string" || !x.trim() || x.length > 2000 || /[\u0000-\u001f\u007f]/.test(x)) return "";
    try {
      const url = new URL(x.trim());
      return ["http:","https:","mailto:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
    } catch { return ""; }
  }
  function cleanStyle(x) {
    const s = {};
    if (!x || typeof x !== "object") return s;
    for (const k of ["b","i","u"]) if (x[k] === true) s[k]=true;
    if (SIZES.includes(x.size)) s.size=x.size;
    const url=safeHref(x.href); if (url) s.href=url;
    return s;
  }
  const eq = (a,b) => ["b","i","u","size","href"].every(k => a[k]===b[k]);
  function push(out, start, end, style) {
    const s=cleanStyle(style);
    if (start>=end || !Object.keys(s).length) return;
    const last=out.at(-1);
    if(last && last.end===start && eq(last,s)) last.end=end;
    else out.push({start,end,...s});
  }
  function runsOf(list, len) {
    if (!Array.isArray(list)) return [];
    const items=list.slice(0,4096).filter(r=>r && Number.isInteger(r.start) && Number.isInteger(r.end) && r.end>r.start)
      .sort((a,b)=>a.start-b.start||a.end-b.end);
    const out=[]; let cursor=0;
    for (const r of items) {
      const start=Math.max(cursor,0,r.start), end=Math.min(len,r.end);
      if (end<=start || !Object.keys(cleanStyle(r)).length) continue;
      push(out,start,end,r); cursor=end;
    }
    return out;
  }
  function parts(text,runs) {
    let pos=0; const result=[];
    for(const r of runsOf(runs,text.length)){
      if(r.start>pos) result.push([pos,r.start,{}]);
      result.push([r.start,r.end,cleanStyle(r)]); pos=r.end;
    }
    if(pos<text.length)result.push([pos,text.length,{}]);
    return result;
  }
  function styleAt(runs,pos) {
    return cleanStyle(runs.find(r=>r.start<=pos&&pos<r.end));
  }
  function applyFormat(text,runs,start,end,k,value) {
    const out=[];
    for(const [a,b,s] of parts(text,runs)) {
      if(b<=start || a>=end) {push(out,a,b,s);continue;}
      push(out,a,Math.max(a,start),s);
      const n={...s}; if(value===false || value===null || value==="") delete n[k]; else n[k]=value;
      push(out,Math.max(a,start),Math.min(b,end),n);
      push(out,Math.min(b,end),b,s);
    }
    return out;
  }
  function updatedRuns(oldText,newText,runs,typing,oldSelection) {
    if(oldText===newText) return runsOf(runs,newText.length);
    let a=0, b=oldText.length, e=newText.length;
    const selected=oldSelection && oldSelection[0]>=0 && oldSelection[1]<=b && oldSelection[0]<=oldSelection[1];
    if(selected && newText.startsWith(oldText.slice(0,oldSelection[0])) && newText.endsWith(oldText.slice(oldSelection[1])) &&
       newText.length>=oldSelection[0]+oldText.length-oldSelection[1]) {
      a=oldSelection[0];b=oldSelection[1];e=newText.length-(oldText.length-b);
    } else {
      while(a<b && a<e && oldText[a]===newText[a]) a++;
      while(b>a && e>a && oldText[b-1]===newText[e-1]) {b--;e--;}
    }
    const clean=runsOf(runs,oldText.length),out=[];
    for(const r of clean)push(out,r.start,Math.min(a,r.end),r);
    push(out,a,e,typing || styleAt(clean,a===b && a>0 ? a-1 : a));
    for(const r of clean)push(out,Math.max(b,r.start)+e-b,r.end+e-b,r);
    return out;
  }
  // Paragraph records share the per-field richText array with inline ranges, so
  // existing row deletion/remapping applies to both. No symbols enter plain text.
  const paragraphKinds=["h","sub","ul","ol"];
  function lineOf(s,i){let count=0;for(let j=s.indexOf("\n");j!==-1&&j<i;j=s.indexOf("\n",j+1))count++;return count;}
  function blockMap(records,maxLine){
    const map=new Map();
    for(const row of Array.isArray(records)?records.slice(0,4096):[])
      if(row&&Number.isInteger(row.line)&&row.line>=0&&row.line<=maxLine&&paragraphKinds.includes(row.kind))map.set(row.line,row.kind);
    return map;
  }
  function blockRecords(map){return [...map].sort((a,b)=>a[0]-b[0]).map(([line,kind])=>({line,kind}));}
  function selectedLines(text,[a,b]){
    return [lineOf(text,a),lineOf(text,b>a?b-1:b)];
  }
  function setBlockRange(map,first,last,kind){
    const next=new Map(map);
    for(let i=first;i<=last;i++)if(paragraphKinds.includes(kind))next.set(i,kind);else next.delete(i);
    return next;
  }
  function editSpan(oldText,next,sel){
    const [a,b]=sel||[];
    if(Number.isInteger(a)&&Number.isInteger(b)&&a>=0&&a<=b&&b<=oldText.length&&
        next.length>=a+oldText.length-b&&next.startsWith(oldText.slice(0,a))&&next.endsWith(oldText.slice(b)))
      return [a,b,next.length-oldText.length+b];
    let i=0,j=oldText.length,k=next.length;
    while(i<j&&i<k&&oldText[i]===next[i])i++;
    while(j>i&&k>i&&oldText[j-1]===next[k-1]){j--;k--;}
    return [i,j,k];
  }
  function updatedBlocks(oldText,next,map,sel){
    if(!map.size||oldText===next)return map;
    const [a,b,e]=editSpan(oldText,next,sel),first=lineOf(oldText,a),last=lineOf(oldText,b);
    const added=lineOf(next.slice(a,e),e-a),delta=added-(last-first);
    if(!added&&first===last)return map;
    const res=new Map(),initial=map.get(first),tail=map.get(last);
    for(const [line,kind] of map){
      if(line<first)res.set(line,kind);
      if(line>last)res.set(line+delta,kind);
    }
    if(initial)res.set(first,initial);
    if(initial==="ul"||initial==="ol")for(let j=1;j<=added;j++)res.set(first+j,initial);
    // Inserting before an untouched paragraph or deleting whole preceding
    // paragraphs must keep the original style with the surviving text.
    if((a===0||oldText[a-1]==="\n")&&(b===0||oldText[b-1]==="\n")&&
        (e===a||next[e-1]==="\n")&&(b>a||added)){
      if(added&&a===b&&(initial==="h"||initial==="sub"))res.delete(first);
      if(tail)res.set(first+added,tail);else res.delete(first+added);
    }
    return res;
  }
  function painted(node,text,runs,interactive=true,blocks=new Map()) {
    const d=node.ownerDocument,frag=d.createDocumentFragment();
    const pieces=parts(text,runs);let index=0;
    function segment(parent,start,end){
      while(index<pieces.length&&pieces[index][1]<=start)index++;
      while(index<pieces.length&&pieces[index][0]<end){
      const [from,to,s]=pieces[index],a=Math.max(from,start),b=Math.min(to,end);
      let el=parent;const wrap=(tag)=>{const x=d.createElement(tag);el.append(x);el=x;};
      if(s.href){wrap(interactive?"a":"span");if(interactive){el.href=s.href;el.target="_blank";el.rel="noopener noreferrer";}else el.className="rich-link-mark";}
      if(s.b)wrap("strong");if(s.i)wrap("em");if(s.u)wrap("u");
      if(s.size){wrap("span");el.className="rich-size-"+s.size;}
      el.append(d.createTextNode(text.slice(a,b)));
      if(to>end)break;index++;
      }
    }
    if(!blocks.size){segment(frag,0,text.length);node.replaceChildren(frag);return;}
    let offset=0,group=null,lastKind="",ordinal=0;
    const lines=text.split("\n");
    for(let i=0;i<lines.length;i++){
      const kind=blocks.get(i)||"p",end=offset+lines[i].length;
      const isList=kind==="ul"||kind==="ol";let line;
      if(interactive){
        if(isList){
          if(!group||kind!==lastKind){group=element(d,kind,"rich-paragraph-list");frag.append(group);}
          line=element(d,"li","rich-paragraph");group.append(line);
        }else{group=null;line=element(d,kind==="h"?"h3":kind==="sub"?"h4":"p","rich-paragraph");frag.append(line);}
      }else{
        // Keep real LF text nodes in contenteditable. Range offsets remain
        // UTF-16 offsets of plain text, including blank lines; glyphs are CSS.
        if(i)frag.append(d.createTextNode("\n"));
        line=element(d,"span","rich-edit-"+kind);
        if(isList){ordinal=lastKind===kind?ordinal+1:1;line.dataset.marker=kind==="ul"?"• ":ordinal+". ";}
        frag.append(line);
      }
      segment(line,offset,end);offset=end+1;lastKind=kind;
    }
    node.replaceChildren(frag);
  }
  function element(d,tag,cls,label) {
    const e=d.createElement(tag); if(cls)e.className=cls;if(label!==undefined)e.textContent=label;return e;
  }
  function btn(d,label,cls,title) {
    const b=element(d,"button",cls,label);b.type="button";if(title){b.title=title;b.setAttribute("aria-label",title);}return b;
  }
  function fieldText(c,k) {
    if(!FIELDS.test(k))return "";
    const v=k.split(".").reduce((o,part)=>o?.[part],c);return typeof v==="string"?v:"";
  }
  function decoratePrint(root,c) {
    if(!root || !c || !root.querySelectorAll) return;
    for(const n of root.querySelectorAll("[data-rich-print]")) {
      const k=n.dataset.richPrint;
      if(FIELDS.test(k) && c.richText?.[k]?.length){const t=fieldText(c,k);painted(n,t,c.richText[k],true,blockMap(c.richText[k],lineOf(t,t.length)));}
    }
  }
  function captureSelection(ed) {
    const sel=ed.ownerDocument.getSelection();
    if(!sel || !sel.rangeCount) return null;
    const r=sel.getRangeAt(0);
    if(!ed.contains(r.startContainer)||!ed.contains(r.endContainer)) return null;
    const p=r.cloneRange();p.selectNodeContents(ed);p.setEnd(r.startContainer,r.startOffset);
    const a=p.toString().length;p.setEnd(r.endContainer,r.endOffset);return [a,p.toString().length];
  }
  function restoreSelection(ed,[a,b]) {
    const d=ed.ownerDocument,w=d.createTreeWalker(ed,4),nodes=[];let n,total=0;
    while((n=w.nextNode())){nodes.push([n,total]);total+=n.length;}
    const at=i=>{i=Math.max(0,Math.min(i,total));for(const [n,p] of nodes)if(i<=p+n.length)return [n,i-p];return [ed,0];};
    const r=d.createRange();r.setStart(...at(a));r.setEnd(...at(b));const sel=d.getSelection();sel.removeAllRanges();sel.addRange(r);
  }
  function richDialog(source,c,k,notify,after) {
    const d=source.ownerDocument,w=d.defaultView;
    const label=source.getAttribute("aria-label")||"Текст";let text=source.value, runs=runsOf(c.richText?.[k],text.length);
    let blocks=blockMap(c.richText?.[k],lineOf(text,text.length));
    let box=element(d,"dialog","sheet-rich-dialog"), title=element(d,"h2","",label),bar=element(d,"div","rich-toolbar");
    box.setAttribute("aria-label","Редактор: "+label);bar.setAttribute("role","toolbar");bar.setAttribute("aria-label","Оформление текста");
    const ed=element(d,"div","rich-input");try{ed.contentEditable="plaintext-only";}catch{ed.contentEditable="true";}ed.spellcheck=true;
    ed.setAttribute("role","textbox");ed.setAttribute("aria-multiline","true");ed.setAttribute("aria-label",label+" — оформленный текст");
    const tip=element(d,"p","muted rich-tip","Выделите фрагмент для оформления или выберите стиль перед вводом.");
    const status=element(d,"span","rich-status");status.setAttribute("role","status");
    const links=element(d,"div","rich-link-box");links.hidden=true;
    const url=element(d,"input");url.type="url";url.setAttribute("aria-label","Адрес ссылки");url.placeholder="https://…";
    const apply=btn(d,"Вставить ссылку"),remove=btn(d,"Снять ссылку"),closeLink=btn(d,"Закрыть");links.append(url,apply,remove,closeLink);
    const footer=element(d,"div","rich-footer"),accept=btn(d,"Сохранить","primary"),cancel=btn(d,"Отмена");
    footer.append(status,cancel,accept);box.append(title,tip,bar,links,ed,footer);
    let selection=[0,0], pending=null, before=null, composing=false;
    const undo=[],redo=[],toggles={},snap=()=>({text,runs:runs.map(r=>({...r})),blocks:new Map(blocks),selection:selection.slice()});
    const remember=()=>{undo.push(snap());if(undo.length>60)undo.shift();redo.length=0;};
    const selectedStyle=(key)=>{
      const [a,b]=selection;
      if(a===b)return (pending||styleAt(runs,Math.max(a-1,0)))[key];
      const selected=parts(text,runs).filter(([x,y])=>x<b&&y>a);
      return selected.length && selected.every(([,,s])=>s[key]===selected[0][2][key]) ? selected[0][2][key]:null;
    };
    const updateBar=()=>{for(const key of ["b","i","u"])toggles[key].setAttribute("aria-pressed",String(selectedStyle(key)===true));font.value=String(selectedStyle("size")||"");const [a,b]=selectedLines(text,selection),kind=blocks.get(a)||"p";let same=true;for(let i=a+1;i<=b;i++)if((blocks.get(i)||"p")!==kind){same=false;break;}paragraph.value=same?kind:"mixed";};
    const rememberSelection=()=>{const r=captureSelection(ed);if(r){if(r[0]!==selection[0]||r[1]!==selection[1])pending=null;selection=r;}updateBar();};
    const draw=()=>{const scroll=ed.scrollTop;painted(ed,text,runs,false,blocks);ed.focus({preventScroll:true});restoreSelection(ed,selection);ed.scrollTop=scroll;updateBar();};
    const editStyle=(key,v)=>{
      const [a,b]=selection;
      if(a===b){pending={...(pending||styleAt(runs,Math.max(a-1,0)))};if(v)pending[key]=v;else delete pending[key];}
      else {remember();runs=applyFormat(text,runs,a,b,key,v);}
      status.textContent="";draw();
    };
    for(const [key,mark,name] of [["b","Ж","Полужирный"],["i","К","Курсив"],["u","Ч","Подчёркнутый"]]) {
      const t=btn(d,mark,"rich-style-"+key,name);toggles[key]=t;
      t.addEventListener("pointerdown",e=>e.preventDefault());t.addEventListener("click",()=>editStyle(key,!selectedStyle(key)));bar.append(t);
    }
    const font=element(d,"select");font.setAttribute("aria-label","Размер текста");
    for(const size of ["",...SIZES]){const opt=element(d,"option","",size?size+" пкс":"Обычный размер");opt.value=size;font.append(opt);}
    font.addEventListener("change",()=>editStyle("size",Number(font.value)||null));bar.append(font);
    const paragraph=element(d,"select");paragraph.setAttribute("aria-label","Тип абзаца");
    for(const [value,name] of [["p","Обычный текст"],["h","Заголовок"],["sub","Подзаголовок"],["ul","Маркированный список"],["ol","Нумерованный список"],["mixed","Разные типы"]]){
      const opt=element(d,"option","",name);opt.value=value;if(value==="mixed")opt.disabled=true;paragraph.append(opt);
    }
    paragraph.addEventListener("change",()=>{const [a,b]=selectedLines(text,selection);if(paragraph.value!=="p"&&b-a>=4096){status.textContent="Выберите не более 4096 абзацев.";updateBar();return;}remember();blocks=setBlockRange(blocks,a,b,paragraph.value);draw();});
    bar.prepend(paragraph);
    const link=btn(d,"Ссылка","","Гиперссылка");bar.append(link);
    link.addEventListener("pointerdown",e=>e.preventDefault());link.addEventListener("click",()=>{
      links.hidden=false;url.value=selectedStyle("href")||"";url.focus();status.textContent="";
    });
    function insertAtSelection(value,sty=pending) {
      const [a,b]=selection;remember();const next=text.slice(0,a)+value+text.slice(b);
      blocks=updatedBlocks(text,next,blocks,[a,b]);runs=updatedRuns(text,next,runs,sty,[a,b]);text=next;selection=[a+value.length,a+value.length];draw();
    }
    apply.addEventListener("click",()=>{const address=safeHref(url.value);if(!address){status.textContent="Введите адрес https://, http:// или mailto:.";url.focus();return;}
      links.hidden=true;
      if(selection[0]===selection[1]){insertAtSelection(address,{...(pending||styleAt(runs,Math.max(0,selection[0]-1))),href:address});pending=null;}
      else editStyle("href",address);
    });
    remove.addEventListener("click",()=>{links.hidden=true;editStyle("href",null);});
    closeLink.addEventListener("click",()=>{links.hidden=true;ed.focus();restoreSelection(ed,selection);});
    const history=back=>{const from=back?undo:redo,to=back?redo:undo;if(!from.length)return;to.push(snap());({text,runs,blocks,selection}=from.pop());pending=null;draw();};
    function onInput(){
      if(composing)return;
      const next=ed.innerText.replace(/\r\n?/g,"\n");
      if(next===text){before=null;return;}
      remember();const r=captureSelection(ed);
      blocks=updatedBlocks(text,next,blocks,before);runs=updatedRuns(text,next,runs,pending,before);
      const caret=r ? Math.min(next.length,r[1]) : Math.min(next.length,(before?.[0]||0)+Math.max(0,next.length-text.length));
      text=next;selection=[caret,caret];before=null;draw();
    }
    ed.addEventListener("beforeinput",e=>{
      if(composing||e.isComposing)return;
      before=captureSelection(ed)||selection;
      if(e.inputType==="insertText" && typeof e.data==="string"){e.preventDefault();selection=before;insertAtSelection(e.data);before=null;}
      else if(e.inputType==="insertParagraph"||e.inputType==="insertLineBreak"){
        e.preventDefault();selection=before;const line=lineOf(text,selection[0]),kind=blocks.get(line);
        if(selection[0]===selection[1]&&(kind==="ul"||kind==="ol")&&text.split("\n")[line]===""){
          remember();blocks.delete(line);draw();
        }else insertAtSelection("\n");
        before=null;
      }else if(e.inputType==="deleteContentBackward"&&before[0]===before[1]&&(before[0]===0||text[before[0]-1]==="\n")&&blocks.has(lineOf(text,before[0]))){
        e.preventDefault();selection=before;remember();blocks.delete(lineOf(text,before[0]));before=null;draw();
      }
      else if(e.inputType==="historyUndo"||e.inputType==="historyRedo"){e.preventDefault();history(e.inputType==="historyUndo");}
    });
    ed.addEventListener("compositionstart",()=>{composing=true;before=captureSelection(ed)||selection;});
    ed.addEventListener("compositionend",()=>{composing=false;onInput();});
    ed.addEventListener("input",onInput);
    ed.addEventListener("paste",e=>{e.preventDefault();selection=captureSelection(ed)||selection;insertAtSelection(e.clipboardData?.getData("text/plain")||"");});
    ed.addEventListener("drop",e=>e.preventDefault());
    for(const type of ["pointerup","keyup","blur"])ed.addEventListener(type,rememberSelection);
    ed.addEventListener("keydown",e=>{
      if(!(e.ctrlKey||e.metaKey)||e.altKey)return;
      const key=e.key.toLowerCase();if(["b","i","u"].includes(key)){e.preventDefault();rememberSelection();editStyle(key,!selectedStyle(key));}
      if(key==="z"||key==="y"){e.preventDefault();history(key==="z"&&!e.shiftKey);}
    });
    const close=()=>{if(box.open&&typeof box.close==="function")box.close();box.remove();after();};
    cancel.addEventListener("click",close);box.addEventListener("cancel",e=>{e.preventDefault();close();});
    accept.addEventListener("click",()=>{
      if(composing){composing=false;onInput();}
      const newRuns=[...runsOf(runs,text.length),...blockRecords(blocks)];
      if(runs.length>4096||newRuns.length>4096){status.textContent="Слишком много фрагментов оформления. Упростите стили или отмените правку; исходный текст не изменён.";return;}
      if(!c.richText || typeof c.richText!=="object")c.richText={};
      if(newRuns.length)c.richText[k]=newRuns;else delete c.richText[k];
      source.value=text;notify(text);close();
    });
    d.body.append(box);if(typeof box.showModal==="function")box.showModal();else box.setAttribute("open","");
    draw();
  }
  function richFields(root,c,save) {
    for(const source of root.querySelectorAll("textarea[data-path]")){
      const k=source.dataset.path;
      if(!FIELDS.test(k)||source.closest("#print-sheet")||source.dataset.richMounted)continue;
      source.dataset.richMounted="true";const d=source.ownerDocument;
      const tools=element(d,"div","rich-field-tools no-print"),open=btn(d,"Оформить текст","rich-open","Редактировать и оформить: "+(source.getAttribute("aria-label")||k));
      const preview=element(d,"div","rich-preview");tools.append(open);source.after(tools,preview);
      let prev=source.value;
      const show=()=>{
        const blocks=blockMap(c.richText?.[k],lineOf(source.value,source.value.length)),has=blocks.size>0||runsOf(c.richText?.[k],source.value.length).length>0;preview.hidden=!has;source.hidden=has;
        if(has){painted(preview,source.value,c.richText[k],true,blocks);open.textContent="Редактировать текст";}
        else {preview.replaceChildren();open.textContent="Оформить текст";}
      };
      open.addEventListener("click",e=>{e.preventDefault();richDialog(source,c,k,(value)=>{
        prev=value;
        // Remain fully compatible with the original input/save/derived-value pipeline.
        source.dispatchEvent(new d.defaultView.Event("input",{bubbles:true}));show();
      },()=>open.focus({preventScroll:true}));});
      source.addEventListener("input",()=>{if(prev!==source.value && c.richText?.[k]?.length) {
        const old=c.richText[k],r=[...updatedRuns(prev,source.value,old),...blockRecords(updatedBlocks(prev,source.value,blockMap(old,lineOf(prev,prev.length))))];if(r.length)c.richText[k]=r;else delete c.richText[k];
      }prev=source.value;});
      show();
    }
  }
  function initLayout(c){
    if(!c.layout || typeof c.layout!=="object"||Array.isArray(c.layout))c.layout={};
    const p=c.layout;
    if(!Array.isArray(p.order))p.order=[];
    for(const k of ["widths","folded"])if(!p[k]||typeof p[k]!=="object"||Array.isArray(p[k]))p[k]={};
    return p;
  }
  function setupGrid(root,c,save,session) {
    const grid=root.querySelector("[data-sheet-grid]");if(!grid)return;
    const d=grid.ownerDocument,win=d.defaultView,M=win.AlloriaCharacter,p=initLayout(c);
    const blocks=Array.from(grid.children).filter(n=>BLOCKS.includes(n.dataset.block));
    if(!M||!blocks.length)return;
    const byKey=new Map(blocks.map(n=>[n.dataset.block,n])),defaults=[...byKey.keys()];
    const titles=new Map(blocks.map(n=>[n.dataset.block,n.querySelector("h2")?.textContent.trim()||n.dataset.block]));
    const title=k=>ws.labels[k]||titles.get(k), order=()=>[...new Set([...p.order,...defaults])].filter(k=>byKey.has(k));
    let ws=M.workspaceOf(p.workspace),selected=session.selected,viewExpanded=session.expanded,drag=null;
    const pane=element(d,"div","layout-controls no-print"),toggle=btn(d,"","layout-toggle"),reset=btn(d,"Сбросить расположение","layout-reset");
    const help=element(d,"small","layout-help","Перетаскивайте карточки за ручку или используйте стрелки. Закреплённую карточку сначала открепите.");
    const announce=element(d,"span","sheet-sr-only");announce.setAttribute("role","status");announce.setAttribute("aria-live","polite");
    const toolsBox=element(d,"div","layout-workbench"),nav=element(d,"nav","layout-tabbar no-print"),empty=element(d,"p","muted layout-empty","Здесь пока нет блоков. Добавьте их в режиме настройки.");
    const board=element(d,"div","layout-board"),rail=element(d,"aside","layout-rail");rail.setAttribute("aria-label","Закреплённые характеристики и навыки");
    pane.append(toggle,announce,toolsBox);grid.before(pane,nav,empty,board);board.append(rail,grid);
    const make=(tag,cls,label)=>element(d,tag,cls,label);
    const button=(label,cls,fn)=>{const b=btn(d,label,cls);b.addEventListener("click",fn);return b;};
    const select=(label,cls)=>{const e=make("select",cls);e.setAttribute("aria-label",label);return e;};
    const inp=(label,cls)=>{const e=make("input",cls);e.setAttribute("aria-label",label);e.placeholder=label;e.maxLength=M.layoutLimits.name;return e;};
    const options=(s,rows,fallback)=>{const prior=s.value, sig=JSON.stringify(rows);if(s.dataset.items!==sig){s.replaceChildren(...rows.map(([v,t])=>{const o=make("option","",t);o.value=v;return o;}));s.dataset.items=sig;if(rows.some(([v])=>v===prior))s.value=prior;else if(fallback!==undefined)s.value=fallback;}};
    const area=(heading)=>{const e=make("details","layout-tool-area"),h=make("summary","",heading),body=make("div","layout-tool-row");e.append(h,body);toolsBox.append(e);return body;};
    const info=make("p","layout-status");info.setAttribute("role","status");const msg=t=>{info.textContent=t;announce.textContent=t;};
    function cleanName(input,rows,except){const name=input.value.replace(/[\u0000-\u001f\u007f]+/g," ").trim().slice(0,M.layoutLimits.name);if(!name){msg("Введите название.");input.focus();return "";}if(rows.some(t=>t.id!==except&&t.name.toLocaleLowerCase()===name.toLocaleLowerCase())){msg("Такое название уже есть.");input.focus();return "";}return name;}
    function snapshot(){return JSON.stringify({pattern:M.layoutPattern({...p,workspace:ws}),templates:p.templates||[]});}
    let anchor=snapshot();
    function commit(message,record=true){p.workspace=ws;const after=snapshot();if(record&&session.edit&&after!==anchor){session.history.push(anchor);if(session.history.length>20)session.history.shift();}anchor=after;save();refresh();if(message)msg(message);}
    const resetRow=make("div","layout-tool-row");resetRow.append(help,reset);toolsBox.append(resetRow);
    const presets=area("Шаблоны расположения"),preset=select("Шаблон расположения","layout-preset"),templateName=inp("Название своего шаблона","layout-template-name");
    function install(pattern){session.temporaryTab=null;const x=M.layoutPattern(pattern);p.order=x.order;p.widths=x.widths;ws=M.workspaceOf(x.workspace);selected.clear();viewExpanded.clear();}
    const apply=button("Применить","layout-apply",()=>{const id=preset.value,t=(p.templates||[]).find(x=>"user:"+x.id===id),v=t?t.pattern:M.predefinedLayout(id);if(!v)return;install(v);commit("Шаблон применён. Данные героя не изменены.");});
    function undoOnce(){if(!session.edit||!session.history.length)return;const x=JSON.parse(session.history.pop());install(x.pattern);p.templates=x.templates;commit("Последнее изменение расположения отменено.",false);}
    const undo=button("↶ Отменить","layout-undo",undoOnce);undo.title="Отменить последнее изменение расположения (Ctrl+Z или ⌘Z)";resetRow.insertBefore(undo,reset);
    root.addEventListener("keydown",ev=>{if(!session.edit||!session.history.length||ev.defaultPrevented||ev.isComposing||(!ev.ctrlKey&&!ev.metaKey)||ev.shiftKey||ev.altKey||ev.code!=="KeyZ"||ev.target.closest("input,textarea,select,[contenteditable]:not([contenteditable=false]),dialog"))return;ev.preventDefault();undoOnce();},{signal:session.ctrl.signal});
    const saveTemplate=button("Сохранить как новый","layout-save-template",()=>{const list=p.templates||[],n=cleanName(templateName,list);if(!n)return;if(list.length>=M.layoutLimits.templates){msg("Достигнут предел шаблонов: "+M.layoutLimits.templates);return;}const id=M.id();p.templates=[...list,{id,name:n,pattern:M.layoutPattern({...p,workspace:ws})}];commit("Сохранён шаблон «"+n+"».");preset.value="user:"+id;updatePreset();});
    function chosen(){return (p.templates||[]).find(t=>"user:"+t.id===preset.value);}
    const updateTemplate=button("Обновить выбранный","layout-update-template",()=>{const t=chosen();if(!t||!win.confirm("Сохранить текущее расположение поверх шаблона «"+t.name+"»?"))return;t.pattern=M.layoutPattern({...p,workspace:ws});commit("Шаблон обновлён.");});
    const renameTemplate=button("Переименовать","layout-rename-template",()=>{const t=chosen();if(!t)return;const n=cleanName(templateName,p.templates,t.id);if(n){t.name=n;commit("Шаблон переименован.");}});
    const delTemplate=button("Удалить шаблон","layout-del-template",()=>{const t=chosen();if(!t||!win.confirm("Удалить только шаблон «"+t.name+"»?"))return;p.templates=p.templates.filter(x=>x.id!==t.id);commit("Шаблон удалён. Текущий лист не изменён.");});
    function updatePreset(){const t=chosen();updateTemplate.hidden=renameTemplate.hidden=delTemplate.hidden=!t;}
    preset.addEventListener("change",()=>{updatePreset();templateName.value=chosen()?.name||"";});
    presets.append(preset,apply,templateName,saveTemplate,updateTemplate,renameTemplate,delTemplate);
    const batch=make("div","layout-tool-row"),count=make("span","layout-count"),dest=select("Перенести выбранные блоки во вкладку","layout-destination"),newName=inp("Название новой вкладки","layout-new-tab");
    const moveBatch=button("Перенести во вкладку","layout-transfer",()=>{const items=order().filter(k=>selected.has(k)&&!ws.pins.includes(k));if(!items.length){msg("Выберите хотя бы один незакреплённый блок.");return;}
      let id=dest.value;if(id==="new"){id=addTab(newName);if(!id)return;}if(id!=="home"&&!ws.tabs.some(t=>t.id===id))return;
      for(const k of items){if(id==="home")delete ws.assignment[k];else ws.assignment[k]=id;if(k==="spellbook")ws.spellCard=true;}ws.active=id;session.temporaryTab=null;selected.clear();commit("Перенесено блоков: "+items.length);dest.value=id;newName.hidden=true;});
    dest.addEventListener("change",()=>{newName.hidden=dest.value!=="new";if(!newName.hidden)newName.focus();});
    batch.append(count,dest,newName,moveBatch);toolsBox.append(batch);
    const tabTools=area("Управление вкладками"),managed=select("Редактируемая вкладка","layout-managed"),tabName=inp("Название вкладки","layout-tab-name");
    function addTab(input){const n=cleanName(input,ws.tabs);if(!n)return "";if(ws.tabs.length>=M.layoutLimits.tabs){msg("Достигнут предел вкладок: "+M.layoutLimits.tabs);return "";}const id=M.id();ws.tabs.push({id,name:n});input.value="";return id;}
    const add=button("Создать вкладку","layout-add-tab",()=>{const id=addTab(tabName);if(id){ws.active=id;session.temporaryTab=null;commit("Вкладка создана.");managed.value=id;}});
    const activeManaged=()=>ws.tabs.find(t=>t.id===managed.value);
    const rename=button("Переименовать","layout-rename-tab",()=>{const t=activeManaged();if(!t)return;const n=cleanName(tabName,ws.tabs,t.id);if(n){t.name=n;commit("Вкладка переименована.");}});
    function shift(dir){const i=ws.tabs.findIndex(t=>t.id===managed.value),j=i+dir;if(i<0||j<0||j>=ws.tabs.length)return;[ws.tabs[i],ws.tabs[j]]=[ws.tabs[j],ws.tabs[i]];commit("Порядок вкладок изменён.");}
    const left=button("←","layout-tab-prev",()=>shift(-1)),right=button("→","layout-tab-next",()=>shift(1));left.setAttribute("aria-label","Переместить вкладку левее");right.setAttribute("aria-label","Переместить вкладку правее");
    const del=button("Удалить вкладку","layout-del-tab",()=>{const t=activeManaged();if(!t||!win.confirm("Удалить вкладку «"+t.name+"»? Все её блоки вернутся в «Основное»."))return;ws.tabs=ws.tabs.filter(x=>x.id!==t.id);for(const k of defaults)if(ws.assignment[k]===t.id)delete ws.assignment[k];if(ws.active===t.id)ws.active="home";if(session.temporaryTab===t.id)session.temporaryTab=null;commit("Блоки сохранены в основном листе.");});
    const side=button("Колонка характеристик","layout-rail-toggle",()=>{ws.rail=!ws.rail;commit("Настройка широкой версии сохранена.");});
    managed.addEventListener("change",()=>{tabName.value=activeManaged()?.name||"";manageState();});
    function manageState(){const i=ws.tabs.findIndex(t=>t.id===managed.value);left.disabled=i<=0;right.disabled=i<0||i===ws.tabs.length-1;rename.disabled=del.disabled=i<0;}
    tabTools.append(tabName,add,managed,left,right,rename,del,side);toolsBox.append(info);
    const tools=new Map(), getWidth=k=>[1,2].includes(p.widths[k])?p.widths[k]:WIDE.has(k)?2:1;
    const activeTab=()=>session.temporaryTab||ws.active;
    const useRail=()=>!session.edit&&ws.tabs.length&&ws.rail&&activeTab()!=="all"&&board.clientWidth>=730&&win.matchMedia("(min-width:861px)").matches&&ws.pins.some(k=>k==="abilities"||k==="skills");
    const inRail=(k)=>ws.pins.includes(k)&&(k==="abilities"||k==="skills");
    function place(parent,nodes){let anchor=parent.firstElementChild;for(const n of nodes){if(anchor!==n)parent.insertBefore(n,anchor);anchor=n.nextElementSibling;}}
    function tabLabel(id){return id==="home"?"Основное":id==="all"?"Все блоки":ws.tabs.find(t=>t.id===id)?.name||"Основное";}
    function drawTabs(){const rows=[["home","Основное"],...ws.tabs.map(t=>[t.id,t.name]),["all","Все блоки"]],sig=JSON.stringify(rows);
      if(nav.dataset.items!==sig){nav.replaceChildren();for(const [id,n] of rows){const b=button(n,"layout-tab",()=>{session.temporaryTab=null;ws.active=id;commit("");});b.dataset.layoutTab=id;nav.append(b);}nav.dataset.items=sig;}
      nav.setAttribute("aria-label","Вкладки внутри листа персонажа");nav.hidden=session.edit||!ws.tabs.length;
      for(const b of nav.children)b.setAttribute("aria-pressed",String(b.dataset.layoutTab===activeTab()));
      if(!nav.hidden){const b=[...nav.children].find(b=>b.dataset.layoutTab===activeTab());if(b){const a=b.getBoundingClientRect(),r=nav.getBoundingClientRect();if(a.right>r.right)nav.scrollLeft+=a.right-r.right;else if(a.left<r.left)nav.scrollLeft-=r.left-a.left;}}
    }
    function refresh(){
      grid.classList.toggle("layout-editing",session.edit);toggle.textContent=session.edit?"Завершить настройку":"Настроить расположение";toggle.setAttribute("aria-pressed",String(session.edit));toolsBox.hidden=!session.edit;
      const keys=order(),movable=keys.filter(k=>!ws.pins.includes(k));drawTabs();
      options(preset,[...M.defaultLayoutPresets,...(p.templates||[]).map(t=>["user:"+t.id,t.name])]);updatePreset();undo.disabled=!session.history.length;
      options(dest,[["home","Основное"],...ws.tabs.map(t=>[t.id,t.name]),["new","＋ Создать вкладку…"]]);newName.hidden=dest.value!=="new";
      options(managed,ws.tabs.map(t=>[t.id,t.name]));manageState();side.setAttribute("aria-pressed",String(ws.rail));side.title="Закреплённые характеристики и навыки слева на широком экране";
      count.textContent="Выбрано: "+selected.size;moveBatch.disabled=!selected.size;
      const split=!!useRail(),rails=split?keys.filter(inRail):[],remaining=keys.filter(k=>!rails.includes(k));
      board.classList.toggle("with-rail",split);rail.hidden=!split;place(rail,rails.map(k=>byKey.get(k)));place(grid,remaining.map(k=>byKey.get(k)));
      let visible=0;
      for(const k of keys){const n=byKey.get(k),t=tools.get(k),pinned=ws.pins.includes(k),group=ws.assignment[k]||"home",isRail=rails.includes(k);
        const show=session.edit||((k!=="spellbook"||ws.spellCard)&&(isRail||!ws.tabs.length||activeTab()==="all"||activeTab()===group));
        n.hidden=!show;if(show&&!isRail)visible++;n.dataset.span=String(getWidth(k));t.wrap.hidden=!session.edit;
        const h2=n.querySelector("h2");if(h2?.firstChild?.nodeType===3)h2.firstChild.nodeValue=title(k);if(t.name!==d.activeElement)t.name.value=ws.labels[k]||"";
        if(k==="spellbook")t.wrap.querySelector(".layout-include-spells").setAttribute("aria-pressed",String(ws.spellCard));
        const i=movable.indexOf(k);t.previous.disabled=pinned||i<=0;t.next.disabled=pinned||i===movable.length-1;t.handle.disabled=t.width.disabled=t.check.disabled=pinned;
        t.check.checked=selected.has(k);t.pin.textContent=pinned?"Открепить":"Закрепить";t.pin.setAttribute("aria-pressed",String(pinned));
        t.width.textContent=getWidth(k)===2?"Ширина: вся":"Ширина: ½";t.width.setAttribute("aria-label",title(k)+": "+t.width.textContent+"; изменить");
        const h=ws.heights[k]||"auto";n.dataset.mobileHeight=session.edit||viewExpanded.has(k)?"auto":h;t.size.value=h;t.full.hidden=!show||h==="auto"||session.edit;t.full.textContent=viewExpanded.has(k)?"Вернуть заданную высоту":"Развернуть полностью";t.full.setAttribute("aria-expanded",String(viewExpanded.has(k)));t.group.textContent=ws.tabs.length?"Вкладка: "+tabLabel(group):"";
      }
      empty.hidden=visible!==0||session.edit;
    }
    function performMove(k,target,after){if(!session.edit||!target||ws.pins.includes(k))return;p.order=M.moveLayoutBlock(order(),ws.pins,k,target,after);commit(title(k)+": позиция "+(order().indexOf(k)+1));}
    function move(k,dir){const klist=order().filter(x=>!ws.pins.includes(x)),i=klist.indexOf(k);if(i<0)return;performMove(k,klist[i+dir],dir>0);const t=tools.get(k);(dir<0?t.previous.disabled?t.next:t.previous:t.next.disabled?t.previous:t.next).focus({preventScroll:true});}
    function stop(commit){
      if(!drag)return;
      const {k,target,after,handle,id,frame}=drag;drag=null;
      if(frame)d.defaultView.cancelAnimationFrame(frame);
      if(handle.hasPointerCapture?.(id))handle.releasePointerCapture(id);
      grid.classList.remove("layout-dragging");for(const n of blocks)n.classList.remove("drop-before","drop-after","dragging-block");
      if(commit&&target&&target!==byKey.get(k)){performMove(k,target.dataset.block,after);handle.focus({preventScroll:true});}
    }
    function targetAt(x,y){
      if(!drag)return;
      const n=d.elementFromPoint(x,y)?.closest("[data-block]");const rect=n?.getBoundingClientRect();
      let after=false;
      if(rect){const horizontal=rect.width<grid.clientWidth*.8 && Math.abs(y-rect.top-rect.height/2)<Math.min(60,rect.height/3);
        after=horizontal?x>rect.left+rect.width/2:y>rect.top+rect.height/2;}
      const valid=n&&n.parentElement===grid&&n.dataset.block!==drag.k?n:null;
      if(drag.target===valid && drag.after===after)return;
      drag.target?.classList.remove("drop-before","drop-after");drag.target=valid;drag.after=after;
      if(valid)valid.classList.add(after?"drop-after":"drop-before");
    }
    function autoScroll(){
      if(!drag || !drag.moving)return;
      const h=d.defaultView.innerHeight,y=drag.y,gap=65,step=y<gap?-Math.ceil((gap-y)/4):y>h-gap?Math.ceil((y-h+gap)/4):0;
      if(step){d.defaultView.scrollBy(0,Math.max(-24,Math.min(24,step)));targetAt(drag.x,y);}
      drag.frame=d.defaultView.requestAnimationFrame(autoScroll);
    }
    for(const [k,n] of byKey){
      const wrap=element(d,"div","block-controls no-print"),handle=btn(d,"⠿","block-grip","Перетащить: "+title(k));
      const previous=btn(d,"↑","","Переместить выше: "+title(k)),next=btn(d,"↓","","Переместить ниже: "+title(k)),width=btn(d,"","block-width"),group=make("small","layout-group-label");
      const check=make("input","block-select");check.type="checkbox";const cb=make("label","block-select-label");cb.append(check,d.createTextNode("Выбрать"));check.setAttribute("aria-label","Выбрать блок: "+title(k));
      check.addEventListener("change",()=>{if(check.checked)selected.add(k);else selected.delete(k);refresh();});
      const pin=button("","block-pin",()=>{if(ws.pins.includes(k))ws.pins=ws.pins.filter(x=>x!==k);else{ws.pins.push(k);selected.delete(k);}commit(title(k)+(ws.pins.includes(k)?": закреплён.":": откреплён."));});
      const extra=make("details","layout-block-options"),summary=make("summary","","Параметры"),box=make("div","layout-tool-row");
      const szLabel=make("label","","Высота на телефоне "),size=select("Высота на телефоне: "+title(k),"block-height");options(size,[["auto","По содержимому"],["small","Компактная"],["medium","Средняя"],["large","Большая"]]);szLabel.append(size);
      size.addEventListener("change",()=>{if(size.value==="auto")delete ws.heights[k];else ws.heights[k]=size.value;viewExpanded.delete(k);commit("Высота блока сохранена.");});
      const name=inp("Своё название блока","block-name");name.placeholder=titles.get(k);name.setAttribute("aria-label","Название блока: "+titles.get(k));
      const nameBtn=button("Сохранить название","block-name-save",()=>{const v=name.value.replace(/[\u0000-\u001f\u007f]+/g," ").trim().slice(0,M.layoutLimits.name);if(v)ws.labels[k]=v;else delete ws.labels[k];commit("Название блока сохранено.");});
      box.append(szLabel,name,nameBtn);if(k==="spellbook"){const inc=button("Показывать карточку заклинаний","layout-include-spells",()=>{ws.spellCard=!ws.spellCard;commit("Видимость карточки сохранена.");});box.append(inc);}extra.append(summary,box);
      const full=button("Развернуть полностью","block-expand-height no-print",()=>{if(viewExpanded.has(k))viewExpanded.delete(k);else viewExpanded.add(k);refresh();});
      wrap.append(cb,handle,previous,next,width,pin,extra,group);n.prepend(wrap,full);tools.set(k,{wrap,previous,next,width,handle,check,pin,size,full,name,group});
      previous.addEventListener("click",()=>move(k,-1));next.addEventListener("click",()=>move(k,1));width.addEventListener("click",()=>{if(ws.pins.includes(k))return;p.widths[k]=getWidth(k)===2?1:2;commit("Ширина сохранена.");});
      handle.addEventListener("keydown",e=>{if(session.edit&&["ArrowUp","ArrowDown"].includes(e.key)){e.preventDefault();move(k,e.key==="ArrowUp"?-1:1);}});
      handle.addEventListener("pointerdown",e=>{
        if(!session.edit||ws.pins.includes(k)||drag||e.button!==0||!e.isPrimary)return;
        e.preventDefault();drag={k,handle,id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,target:null,moving:false,frame:0};
        handle.setPointerCapture?.(e.pointerId);
      });
      handle.addEventListener("pointermove",e=>{
        if(!drag||drag.handle!==handle||e.pointerId!==drag.id)return;
        drag.x=e.clientX;drag.y=e.clientY;
        if(!drag.moving&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<6)return;
        if(!drag.moving){drag.moving=true;n.classList.add("dragging-block");grid.classList.add("layout-dragging");autoScroll();}
        targetAt(drag.x,drag.y);
      });
      handle.addEventListener("pointerup",e=>{if(drag?.id===e.pointerId)stop(true);});
      for(const ev of ["pointercancel","lostpointercapture"])handle.addEventListener(ev,e=>{if(drag?.id===e.pointerId)stop(false);});
    }
    session.ctrl.signal.addEventListener("abort",()=>stop(false),{once:true});
    toggle.addEventListener("click",()=>{stop(false);session.edit=!session.edit;session.history.length=0;anchor=snapshot();if(!session.edit)selected.clear();refresh();});
    reset.addEventListener("click",()=>{stop(false);install({order:[],widths:{}});commit("Стандартное расположение восстановлено. Сохранённые шаблоны оставлены.");});
    session.reveal=node=>{const panel=node?.closest("[data-block]");if(!panel||!byKey.has(panel.dataset.block)||session.edit||!ws.tabs.length)return;const k=panel.dataset.block;if(k==="spellbook"&&!ws.spellCard)return;if(ws.tabs.length&&panel.hidden)session.temporaryTab=ws.assignment[k]||"home";if(ws.heights[k])viewExpanded.add(k);refresh();for(let x=node;x&&x!==root;x=x.parentElement)session.foldOpen.get(x)?.();};
    refresh();
    const ro=typeof win.ResizeObserver==="function"?new win.ResizeObserver(()=>{if(board.classList.contains("with-rail")!==!!useRail())refresh();}):null;
    win.matchMedia("(min-width:861px)").addEventListener("change",refresh,{signal:session.ctrl.signal});
    ro?.observe(board);session.ctrl.signal.addEventListener("abort",()=>ro?.disconnect(),{once:true});
  }
  function folds(root,c,view,session,save) {
    const p=initLayout(c),d=root.ownerDocument,mq=d.defaultView.matchMedia("screen and (max-width: 860px)");
    const nodes=[];
    const candidates=root.querySelectorAll(".roster,.editor-content .panel,.editor-content .ability-card,.editor-content .spell-group,.editor-content .classes,.editor-content .hitdice");
    for(const node of candidates){
      if(node.closest(".classic-editor")||node.closest("#print-sheet"))continue;
      const h=node.querySelector(":scope > .panel-title > h2,:scope > .roster-head > h2,:scope > h2,:scope > h3,:scope > h4");
      if(!h)continue;
      const name=h.firstChild?.textContent?.trim()||h.textContent.trim();
      const skill=node.querySelector(":scope > .save-row [data-roll^='save:']")?.dataset.roll?.split(":")[1];
      // Use a stable ASCII token for translated headings; model/import restricts keys to safe ASCII.
      const headingId=Array.from(name).reduce((h,ch)=>(Math.imul(h,31)+ch.codePointAt(0))>>>0,0).toString(36);
      const key=node.classList.contains("roster")?"roster":node.dataset.block|| (skill ? "skill:"+skill : view+":group:"+headingId);
      const legacy="alloria.fold."+JSON.stringify([c.id,view,name,1]);
      // Existing per-character states are consumed without clearing the old store.
      if(!Object.hasOwn(p.folded,key)){try{if(d.defaultView.localStorage.getItem(legacy)==="1")p.folded[key]=true;}catch{}}
      const t=btn(d,"▾","sheet-fold-toggle");h.classList.add("sheet-fold-heading");h.append(t);
      const header=h.parentElement===node?h:h.parentElement;header.classList.add("sheet-fold-head");
      let peek=false;function update(){const shut=!!(mq.matches&&p.folded[key]&&!peek);node.classList.toggle("sheet-folded",shut);
        t.hidden=!mq.matches;t.setAttribute("aria-expanded",String(!shut));t.setAttribute("aria-label",(shut?"Развернуть: ":"Свернуть: ")+name);t.textContent=shut?"▸":"▾";}
      h.addEventListener("click",e=>{if(!mq.matches||e.target.closest("button,a,input,select,textarea")&&!t.contains(e.target))return;
        e.preventDefault();p.folded[key]=peek?true:!p.folded[key];peek=false;update();save();
      });
      session.foldOpen.set(node,()=>{if(mq.matches&&p.folded[key]){peek=true;update();}});nodes.push(update);update();
    }
    mq.addEventListener("change",()=>nodes.forEach(fn=>fn()),{signal:session.ctrl.signal});
  }
  // Timers and history remain owned by character-sheet.js. Display only a complete
  // suffix of the stack that fits, rather than clipping the formula of every card.
  // Hidden older toasts keep their original timers and can reappear when space grows.
  const rollStacks=new WeakSet();
  function installRollStack(doc) {
    const stack=doc.getElementById("roll-toasts");
    if(!stack||rollStacks.has(stack))return;
    rollStacks.add(stack);const w=doc.defaultView;
    const fit=()=>{
      const items=Array.from(stack.children).filter(n=>n.classList.contains("roll-toast"));
      if(!items.length)return;
      const style=w.getComputedStyle(stack),limit=parseFloat(style.maxHeight),gap=parseFloat(style.rowGap)||0;
      if(!Number.isFinite(limit)||limit<=0)return;
      // Measure all cards at their actual width and natural (non-flex-shrunk) height.
      items.forEach(item=>{item.hidden=false;item.classList.remove("roll-toast-scrollable");
        const label=item.querySelector(".roll-toast-label");if(label)label.title=label.textContent;
      });
      let used=0,stopped=false;
      for(let i=items.length-1;i>=0;i--){
        const item=items[i],height=item.getBoundingClientRect().height,required=height+(used?gap:0);
        if(i===items.length-1 || (!stopped && used+required<=limit+0.5)){
          used+=required;
          // Exceptional, very large formulas (many dice) remain readable by scrolling.
          item.classList.toggle("roll-toast-scrollable",item.scrollHeight>item.clientHeight+1);
        }else{stopped=true;item.hidden=true;}
      }
    };
    new w.MutationObserver(fit).observe(stack,{childList:true});
    w.addEventListener("resize",fit);
    w.visualViewport?.addEventListener("resize",fit);
    fit();
  }
  function mount({root,character:c,view,save=()=>{}}) {
    if(!root?.ownerDocument || !c || !root.querySelectorAll)return;
    installRollStack(root.ownerDocument);
    const old=sessions.get(root);old?.ctrl.abort();
    const session={id:c.id,edit:old?.id===c.id && view==="sheet" && old?.edit || false,temporaryTab:old?.id===c.id&&view==="sheet"?old.temporaryTab:null,selected:old?.id===c.id&&view==="sheet"?old.selected:new Set(),expanded:old?.id===c.id?old.expanded:new Set(),history:old?.id===c.id&&view==="sheet"?old.history:[],foldOpen:new Map(),ctrl:new root.ownerDocument.defaultView.AbortController()};
    sessions.set(root,session);
    if(view==="sheet")setupGrid(root,c,save,session);
    folds(root,c,view,session,save);
    richFields(root,c,save);decoratePrint(root,c);
  }
  return {mount,reveal:(root,node)=>sessions.get(root)?.reveal?.(node),decoratePrint,safeHref,runsOf,applyFormat,updatedRuns,blockMap,blockRecords,selectedLines,setBlockRange,updatedBlocks};
});
