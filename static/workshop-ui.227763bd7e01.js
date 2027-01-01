/* Standalone workshop shell. Use Quartz's shared preference, not a second store.
 * Load synchronously before CSS for the correct first paint; editor stays deferred. */
(function () {
  'use strict';
  const root = document.documentElement;
  // A direct record, a template link, or a category link opens the workspace.
  // Normal entry is the visual launchpad; it never creates an empty draft.
  const params = new URLSearchParams(location.search);
  const recordLink = location.hash.length > 1 && location.hash !== '#workshop-main';
  root.dataset.wsView = recordLink || ['kind','view','variant'].some(key => params.has(key)) ? 'workspace' : 'gate';
  const colors = window.matchMedia('(prefers-color-scheme: dark)');
  const compact = window.matchMedia('(max-width: 1050px)');
  const themeValue = (s) => s === 'dark' || s === 'light' ? s : null;
  let explicit = null;
  try { explicit = themeValue(localStorage.getItem('theme')); } catch { /* Optional. */ }
  function applyTheme() {
    const theme = explicit || (colors.matches ? 'dark' : 'light');
    root.setAttribute('saved-theme', theme);
    const toggle = document.querySelector('[data-workshop-theme]');
    if (toggle) {
      toggle.hidden = false;
      toggle.setAttribute('aria-pressed', String(theme === 'dark'));
    }
  }
  applyTheme();
  colors.addEventListener('change', applyTheme);
  window.addEventListener('storage', (event) => {
    if (event.key === 'theme' || event.key === null) {
      explicit = themeValue(event.newValue); applyTheme();
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.querySelector('[data-workshop-theme]');
    toggle.addEventListener('click', () => {
      explicit = root.getAttribute('saved-theme') === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('theme', explicit); } catch { /* Session toggle still works. */ }
      applyTheme();
    });
    applyTheme();
    const tabs = Array.from(document.querySelectorAll('#workshop-switcher [role=tab]'));
    const names = tabs.map((b) => b.dataset.wsPanel);
    const regions = tabs.map((b) => document.getElementById(b.getAttribute('aria-controls')));
    const switcher = document.getElementById('workshop-switcher');
    const hasRecord = () => Boolean(document.getElementById('ws-name'));
    const initial = () => names.includes(history.state?.wsPanel) ? history.state.wsPanel : hasRecord() ? 'editor' : 'collection';
    let selected = initial();
    function draw() {
      const narrow = compact.matches;
      const focus = document.activeElement;
      const focusedRegion = regions.findIndex((r) => r.contains(focus));
      if (narrow && focusedRegion !== -1) selected = names[focusedRegion];
      switcher.hidden = !narrow;
      tabs.forEach((b, i) => {
        const on = selected === names[i], panel = regions[i];
        b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
        panel.hidden = narrow && !on;
        if (narrow) {
          panel.setAttribute('role','tabpanel'); panel.setAttribute('aria-labelledby',b.id);
          panel.tabIndex = 0;
        } else {
          panel.removeAttribute('role'); panel.removeAttribute('aria-labelledby'); panel.removeAttribute('tabindex');
        }
      });
      if (!narrow && switcher.contains(focus)) regions[names.indexOf(selected)].querySelector('button,input,textarea,select')?.focus({preventScroll:true});
    }
    function select(name, {focus=false, push=false}={}) {
      if (!names.includes(name) || !compact.matches) return;
      if (push && name !== selected) history.pushState({...history.state,wsPanel:name},'');
      selected = name;
      // Move focus out of the panel about to be hidden before updating tab state.
      if (focus || regions.some((r) => r.contains(document.activeElement))) tabs[names.indexOf(name)].focus({preventScroll:true});
      draw();
      if (focus && switcher.getBoundingClientRect().top < 0) switcher.scrollIntoView({block:'start'});
    }
    if (compact.matches) history.replaceState({...history.state,wsPanel:selected},'');
    draw();
    compact.addEventListener('change', draw);
    tabs.forEach((b,i) => {
      b.addEventListener('click',()=>select(names[i],{focus:true,push:true}));
      b.addEventListener('keydown',(e)=>{
        const next={ArrowLeft:(i+2)%3, ArrowRight:(i+1)%3, Home:0, End:2}[e.key];
        if (next === undefined) return;
        e.preventDefault();select(names[next],{focus:true,push:true});
      });
    });
    window.addEventListener('popstate',()=>{
      window.dispatchEvent(new Event('alloria:workshop-restore'));
      select(initial(),{focus:true});
    });
    document.addEventListener('alloria:workshop-panel',(e)=>{
      const {panel,before,replace}=e.detail || {};
      if (!compact.matches || !names.includes(panel)) return;
      if (before) {
        const url=location.href;
        if (selected === 'collection' && panel === 'editor') {
          history.replaceState({...before.state,wsPanel:'collection'},'',before.url);
          history.pushState({wsPanel:'editor'},'',url);
        } else history.replaceState({...history.state,wsPanel:panel},'');
        select(panel,{focus:true});
      } else if (replace) {
        history.replaceState({...history.state,wsPanel:panel},'');
        select(panel,{focus:true});
      } else select(panel,{focus:true,push:true});
    });
    // Native trusted clicks may run microtasks between capture and target.
    // Take the old URL during capture and reconcile after the editor's target handler.
    const pending = new WeakMap();
    document.addEventListener('click',(e)=>{
      if (!compact.matches || !e.target.closest?.('button')) return;
      pending.set(e,{url:location.href,state:history.state,selected,has:hasRecord(),
        recordPick:Boolean(e.target.closest('#workshop-list .workshop-record'))});
    },true);
    document.addEventListener('click',(e)=>{
      const before=pending.get(e);
      if (!before) return;
      if (location.href === before.url && !(before.recordPick && before.selected === 'collection' && hasRecord())) return;
      // The editor chooses the record via replaceState. Preserve its selected
      // hash, but make choosing a record from the collection reversible.
      if (hasRecord() && location.hash) {
        if (before.selected === 'collection') {
          const url = location.href;
          history.replaceState({...before.state,wsPanel:'collection'},'',before.url);
          history.pushState({wsPanel:'editor'},'',url);
        } else history.replaceState({...history.state,wsPanel:'editor'},'');
        select('editor',{focus:true});
      } else if (before.has && !hasRecord()) {
        history.replaceState({...history.state,wsPanel:'collection'},'');
        select('collection',{focus:true});
      }
    });
  });
})();
