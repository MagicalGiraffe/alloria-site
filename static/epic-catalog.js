(() => {
  function activate(root, mode) {
    for (const button of root.querySelectorAll('[data-epic-mode]')) {
      button.setAttribute('aria-pressed', String(button.dataset.epicMode === mode));
    }
    for (const panel of root.querySelectorAll('[data-epic-panel]')) {
      panel.hidden = panel.dataset.epicPanel !== mode;
    }
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-epic-mode]');
    if (!button) return;
    const root = button.closest('[data-epic-catalog]');
    if (root) activate(root, button.dataset.epicMode);
  });
})();
