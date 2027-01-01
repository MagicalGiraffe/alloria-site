(() => {
  'use strict';
  // Full-document navigation; only intercept an ordinary same-tab trip back
  // from a catalogue. Native history retains the catalogue's filter state.
  const canonical = path => path.replace(/(?:\/index)?\.html$/i, '').replace(/\/$/, '');
  function sameRoute(a, b) {
    try {
      const x = new URL(a, location.href), y = new URL(b, location.href);
      return x.origin === y.origin && canonical(decodeURIComponent(x.pathname)) === canonical(decodeURIComponent(y.pathname));
    } catch { return false; }
  }
  for (const link of document.querySelectorAll('[data-alloria-catalog-return]')) {
    link.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.altKey || event.shiftKey || event.metaKey || event.ctrlKey) return;
      if (document.referrer && history.length > 1 && sameRoute(document.referrer, link.href)) {
        event.preventDefault(); history.back();
      }
    });
  }

  const resume = document.querySelector('[data-alloria-chapter-resume]');
  if (!resume) return;
  const article = resume.closest('article') || document.querySelector('main article');
  const headings = [...(article?.querySelectorAll('h2[data-heading][id],h3[data-heading][id]') || [])];
  if (!headings.length) return;
  const byId = new Map(headings.map(h => [h.id, h]));
  // No query, personal notes or history contents are saved, only known chapter ID.
  // The key is scoped to the site's actual path (including the Pages project).
  let pagePath = location.pathname;
  try { pagePath = decodeURIComponent(pagePath); } catch {}
  // Quartz wiki links are extensionless, while the homepage shortcut uses
  // .html. Both are the same published story and must share one bookmark.
  const key = 'didparty:chapter:v1:' + canonical(pagePath);
  const link = resume.querySelector('a');
  function refreshResume() {
    let saved;
    try { saved = localStorage.getItem(key); } catch {}
    const existing = byId.get(saved);
    resume.hidden = !existing || !!location.hash;
    if (!resume.hidden) {
      link.href = '#' + encodeURIComponent(existing.id);
      link.textContent = 'Продолжить: ' + existing.dataset.heading;
    }
  }
  refreshResume();
  // Direct links can change the hash without a new document. Update only the UI,
  // not the hash or scroll position, and keep the browser's own anchor behavior.
  window.addEventListener('hashchange', refreshResume);
  // Never scroll on load. Save only after a scroll, not a mere visit to page top.
  let timer, moved = false;
  function remember() {
    if (!moved) return;
    const threshold = Math.min(180, innerHeight * 0.25);
    let last = null, bestTop = -Infinity;
    for (const heading of headings) {
      if (!heading.getClientRects().length) continue;
      const rect = heading.getBoundingClientRect();
      // Content-visibility, lazy images and collapsed groups may temporarily
      // make the measured order non-monotonic; choose the nearest real heading.
      if (rect.height > 0 && rect.top <= threshold && rect.top >= bestTop) {
        last = heading; bestTop = rect.top;
      }
    }
    if (!last) return;
    try { localStorage.setItem(key, last.id); } catch {}
  }
  window.addEventListener('scroll', () => {
    moved = true;
    clearTimeout(timer);
    timer = setTimeout(remember, 240);
  }, {passive:true});
  window.addEventListener('pagehide', () => { clearTimeout(timer); remember(); });
})();
