(() => {
  "use strict";
  if (typeof document === "undefined" || window.__alloriaSecondaryCatalogInstalled) return;
  window.__alloriaSecondaryCatalogInstalled = true;
  function openRule(target) {
    if (!target || !target.matches('details.class-subclass')) return false;
    let node = target;
    while (node) {
      if (node.tagName === 'DETAILS') node.open = true;
      node = node.parentElement;
    }
    return true;
  }
  function initialize() {
    for (const article of document.querySelectorAll('article[data-secondary-catalog]')) {
      article.dataset.secondaryReady = '1';
      if (article.dataset.secondaryCatalog === 'feats') {
        const filterGrid=article.querySelector('.feat-filter-grid');
        const picker=article.querySelector('[data-alloria-grid-select]')?.closest('label');
        if (filterGrid && picker && !filterGrid.contains(picker)) filterGrid.append(picker);
      }
      const targetHash = location.hash ? location.hash.slice(1) : '';
      // Only our precise, generated links; existing deep links behave as before.
      if (targetHash && [...article.querySelectorAll('[data-secondary-rule-target]')].some(a => a.dataset.secondaryRuleTarget === targetHash)) {
        openRule(document.getElementById(targetHash));
      }
    }
  }
  document.addEventListener('click', event => {
    const link = event.target.closest?.('[data-secondary-rule-target]');
    if (!link || link.ownerDocument !== document || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.getAttribute('href') !== '#' + link.dataset.secondaryRuleTarget) return;
    const article = link.closest('article[data-secondary-catalog="subclass"]');
    const target = document.getElementById(link.dataset.secondaryRuleTarget);
    if (!article || !article.contains(target) || !openRule(target)) return;
    // Native fragment navigation is preserved. Focus the already existing
    // summary for keyboard users after the browser has scrolled to the section.
    requestAnimationFrame(() => { target.querySelector(':scope > summary')?.focus({preventScroll:true}); });
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, {once:true});
  else initialize();
  document.addEventListener('nav', initialize);
  window.addEventListener('pageshow', initialize);
  window.addEventListener('hashchange', initialize);
})();
