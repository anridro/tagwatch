/* Софтмонитор: сортировка и вид списка (по группам или «острова» по платформам).
   Один код в веб-странице, расширении и Docker-версии (копии: docs/index.html, extension/src/view.js, docker/app/public/view.js).
   Настройки вида хранятся в localStorage браузера. */
(function (root) {
  const SORTS = [['added', 'Дата добавления'], ['updated', 'Дата обновления'], ['name', 'Алфавит']];
  const ISLANDS = ['Android', 'Windows', 'Linux', 'macOS', 'Разное'];
  const LS = 'softmonitor.view';
  function load() { try { return Object.assign({ sort: 'added', dir: 'desc', mode: 'groups' }, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) { return { sort: 'added', dir: 'desc', mode: 'groups' }; } }
  function save(v) { try { localStorage.setItem(LS, JSON.stringify(v)); } catch (e) {} }

  /* o: {label(it), updated(it) → мс или 0, platforms(it) → ['Windows', …]} */
  function make(o) {
    let v = load();
    const val = (it, i) => v.sort === 'name' ? String(o.label(it)).toLowerCase() : v.sort === 'updated' ? (o.updated(it) || 0) : (it.added || 0);
    function sort(items) {
      const k = items.map((it, i) => ({ it, i, x: val(it, i) })), s = v.dir === 'asc' ? 1 : -1;
      k.sort((a, b) => {
        if (v.sort === 'name') { const c = a.x.localeCompare(b.x, 'ru', { numeric: true }); return c ? c * s : a.i - b.i; }
        if (a.x !== b.x) return (a.x - b.x) * s;
        return v.sort === 'added' ? (a.i - b.i) * (v.dir === 'asc' ? -1 : 1) : a.i - b.i;   // без даты: порядок списка
      });
      return k.map(e => e.it);
    }
    /* Секции для показа: [{title, items}] */
    function sections(items, groupOf) {
      const sorted = sort(items);
      if (v.mode !== 'islands') {
        const gs = [...new Set(items.map(groupOf))];
        return gs.map(g => ({ title: g, items: sorted.filter(i => groupOf(i) === g) }));
      }
      const by = Object.fromEntries(ISLANDS.map(t => [t, []]));
      for (const it of sorted) {
        const ps = it.kind === 'link' ? [] : o.platforms(it).filter(p => p !== 'Разное' && by[p]);
        if (!ps.length) by['Разное'].push(it); else for (const p of ps) by[p].push(it);
      }
      return ISLANDS.filter(t => by[t].length).map(t => ({ title: t, items: by[t], island: true }));
    }
    /* Панель кнопок: вставьте в элемент el, onChange перерисует список */
    function bar(el, onChange) {
      const draw = () => {
        el.innerHTML = '<span class="vlabel">Сортировка:</span>' + SORTS.map(([id, t]) => {
          const on = v.sort === id, arr = on ? (v.dir === 'asc' ? ' ↑' : ' ↓') : '';
          const hint = id === 'name' ? (on && v.dir === 'asc' ? 'Я→А' : 'А→Я') : (on && v.dir === 'desc' ? 'сначала старые' : 'сначала новые');
          return `<button type="button" data-sort="${id}" aria-pressed="${on}" title="Нажмите ещё раз: ${hint}">${t}${arr}</button>`;
        }).join('') + '<span class="vlabel">Показ:</span>' +
          `<button type="button" data-mode="groups" aria-pressed="${v.mode !== 'islands'}">По группам</button>` +
          `<button type="button" data-mode="islands" aria-pressed="${v.mode === 'islands'}" title="Android, Windows, Linux, macOS, Разное">По платформам</button>`;
      };
      el.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.sort) { if (v.sort === b.dataset.sort) v.dir = v.dir === 'asc' ? 'desc' : 'asc'; else { v.sort = b.dataset.sort; v.dir = b.dataset.sort === 'name' ? 'asc' : 'desc'; } }
        if (b.dataset.mode) v.mode = b.dataset.mode;
        save(v); draw(); onChange();
      });
      draw();
    }
    return { sort, sections, bar, get state() { return v; } };
  }
  const CSS = '.vbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px;font-size:14px}.vbar .vlabel{color:var(--mute);margin-left:4px}.vbar button{min-height:36px;padding:0 12px;font-size:14px;font-weight:600}.vbar button[aria-pressed=true]{background:var(--sky);color:var(--bg);border-color:transparent}';
  const api = { make, CSS, ISLANDS };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SoftmonitorView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
