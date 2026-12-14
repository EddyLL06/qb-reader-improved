(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  let preference = 'system';
  try { preference = localStorage.getItem('qbl-theme') || 'system'; } catch {}
  function render() {
    document.documentElement.dataset.theme = preference === 'system'
      ? (system.matches ? 'dark' : 'light') : preference;
    for (const select of document.querySelectorAll('.theme-select')) select.value = preference;
  }
  render();
  system.addEventListener('change', render);
  document.addEventListener('DOMContentLoaded', () => {
    render();
    for (const select of document.querySelectorAll('.theme-select')) {
      select.onchange = () => {
        preference = select.value;
        try { localStorage.setItem('qbl-theme', preference); } catch {}
        render();
      };
    }
  });
})();
