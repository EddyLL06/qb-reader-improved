// Personal drafts live on this device. Only Apply sends values to the room.
const presets = (() => {
  const key = 'qbl-presets-v1';
  const builtins = [
    ['General practice', [4, 5]],
    ['Middle school', [1]],
    ['High school', [2, 3, 4, 5]],
    ['College', [6, 7, 8, 9]],
    ['Open', [10]],
    ['Pop culture', [0]],
    ['All questions', Array.from({ length: 11 }, (_, i) => i)],
  ];
  let saved = [];
  let room;
  const menu = document.getElementById('presets');
  const info = document.getElementById('preset-info');
  const index = () => menu.value.startsWith('custom-') ? Number(menu.value.slice(7)) : -1;

  function render(value = '') {
    menu.replaceChildren(new Option('Room filters', ''));
    for (const [i, [name]] of builtins.entries()) menu.add(new Option(name, 'base-' + i));
    for (const [i, item] of saved.entries()) menu.add(new Option('My presets · ' + item.name, 'custom-' + i));
    menu.value = value;
    controls();
  }

  function controls() {
    $('preset-tools').hidden = index() < 0;
    info.textContent = 'Presets stay on this device. Apply shares the filters with the room.';
  }

  function load(s) {
    const year = new Date().getFullYear();
    minYearInput.replaceChildren();
    maxYearInput.replaceChildren(new Option('Latest', 'latest'));
    for (let n = year; n >= 2000; n--) {
      minYearInput.add(new Option(n, n));
      maxYearInput.add(new Option(n, n));
    }
    minYearInput.value = s.minYear;
    maxYearInput.value = s.maxYear;
    $('distribution').value = s.distribution;
    powermarkToggle.checked = s.powermarkOnly;
    standardToggle.checked = s.standardOnly;
    buildFilters(s);
  }

  menu.onchange = () => {
    controls();
    if (!menu.value) return load(room);
    if (index() >= 0) return load(saved[index()].filters);
    const [name, difficulties] = builtins[Number(menu.value.slice(5))];
    const categories = categoriesData.filter(c => {
      if (name === 'Pop culture') return c === 'Pop Culture';
      return ['General practice', 'All questions'].includes(name) || c !== 'Pop Culture';
    });
    load({ categories, difficulties, subcategories: categories.flatMap(c => subcategoriesData[c]),
      alternateSubcategories: [], distribution: 'random', minYear: 2005, maxYear: 'latest',
      powermarkOnly: false, standardOnly: false });
  };

  function commit(items, selected, message) {
    try { localStorage.setItem(key, JSON.stringify(items)); }
    catch { info.textContent = 'Browser storage unavailable. Preset changes were not saved.'; return; }
    saved = items;
    render(selected);
    info.textContent = message;
  }

  function nameFor(existing = -1) {
    const name = prompt('Preset name', saved[existing]?.name || '')?.trim();
    if (!name) return;
    if (name.length > 50 || saved.some((p, i) => i !== existing && p.name.toLowerCase() === name.toLowerCase())) {
      info.textContent = 'Choose a unique name up to 50 characters.';
      return;
    }
    return name;
  }

  document.getElementById('preset-save').onclick = () => {
    const name = nameFor();
    if (name) commit([...saved, { name, filters: collectFilterValues() }], 'custom-' + saved.length, 'Saved on this device.');
  };
  document.getElementById('preset-update').onclick = () => {
    const items = saved.slice();
    items[index()] = { ...items[index()], filters: collectFilterValues() };
    commit(items, menu.value, 'Updated on this device.');
  };
  document.getElementById('preset-rename').onclick = () => {
    const name = nameFor(index());
    if (!name) return;
    const items = saved.slice();
    items[index()] = { ...items[index()], name };
    commit(items, menu.value, 'Renamed.');
  };
  document.getElementById('preset-delete').onclick = () => {
    if (confirm('Delete “' + saved[index()].name + '” from this device?')) {
      commit(saved.filter((_, i) => i !== index()), '', 'Deleted. Your current draft is still open.');
    }
  };

  return { open(settings) {
    room = settings;
    try {
      const items = JSON.parse(localStorage.getItem(key) || '[]');
      saved = items.filter(item => typeof item?.name === 'string' &&
        ['categories', 'difficulties', 'subcategories', 'alternateSubcategories'].every(k => Array.isArray(item.filters?.[k])));
    } catch { saved = []; }
    render();
    load(room);
  } };
})();
