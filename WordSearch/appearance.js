(() => {
  'use strict';
  const key = 'wordSearch.appearance.v1';
  // Keep the stored "current" value compatible with earlier builds.
  const themes = new Map([['current', 'Default'], ['sea-glass', 'Sea Glass'], ['midnight-gold', 'Midnight Gold']]);
  const root = document.documentElement;
  const open = document.getElementById('settings-customize');
  const dialog = document.getElementById('appearance-dialog');
  const form = document.getElementById('appearance-form');
  const preview = document.getElementById('appearance-preview');
  const themeName = document.getElementById('settings-theme-name');
  let active = 'current';
  try {
    const saved = localStorage.getItem(key);
    if (themes.has(saved)) active = saved;
  } catch {}
  function paint() {
    root.dataset.appearance = active;
    if (themeName) themeName.textContent = themes.get(active);
  }
  function apply(theme) {
    if (!themes.has(theme)) return false;
    active = theme;
    paint();
    try { localStorage.setItem(key, theme); } catch {}
    document.dispatchEvent(new Event('wordsearch:appearance-changed'));
    return true;
  }
  paint();
  if (!open || !form || !dialog || !preview) return;

  function showPreview(theme) { preview.dataset.appearance = theme; }
  open.addEventListener('click', () => {
    form.elements.theme.value = active;
    showPreview(active);
    dialog.showModal();
  });
  form.addEventListener('change', () => showPreview(form.elements.theme.value));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (apply(form.elements.theme.value)) dialog.close();
  });
  document.getElementById('appearance-cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => open.focus());
})();
