(() => {
  'use strict';
  const key = 'wordSearch.appearance.v1';
  const themes = new Map([['current', 'Current'], ['sea-glass', 'Sea Glass'], ['midnight-gold', 'Midnight Gold']]);
  const root = document.documentElement;
  const open = document.getElementById('home-customize');
  const dialog = document.getElementById('appearance-dialog');
  const form = document.getElementById('appearance-form');
  const preview = document.getElementById('appearance-preview');
  let active = 'current';
  try {
    const saved = localStorage.getItem(key);
    if (themes.has(saved)) active = saved;
  } catch {}
  function apply(theme) {
    root.dataset.appearance = theme;
    if (open) open.textContent = theme === 'current' ? 'Customize' : 'Customize: ' + themes.get(theme);
  }
  apply(active);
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
    const theme = form.elements.theme.value;
    if (!themes.has(theme)) return;
    active = theme;
    apply(theme);
    try { localStorage.setItem(key, theme); } catch {}
    dialog.close();
  });
  document.getElementById('appearance-cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => open.focus());
})();
