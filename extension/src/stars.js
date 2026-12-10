/* Tagwatch: автоматическое отслеживание избранного (звёзд) аккаунта GitHub.
   Один код в веб-странице, расширении и Docker-версии (копии: docs/index.html, extension/src/stars.js,
   docker/app/public/stars.js; раскладывает shared/sync.sh).

   Настройки (opts):
     on     — синхронизировать избранное при каждой проверке;
     user   — ник на GitHub (звёзды публичны, токен не нужен). Пусто и есть токен — берутся звёзды владельца токена;
     group  — в какую группу класть репозитории (по умолчанию «★ Избранное GitHub»);
     remove — убирать из списка репозитории, с которых сняли звезду (только добавленные отсюда). */
(function (root) {
  const GROUP = '★ Избранное GitHub';
  const DEFAULTS = { on: false, user: '', group: GROUP, remove: false, last: 0, count: 0, error: '' };
  const MAX_PAGES = 30; // до 3000 звёзд

  function norm(o) {
    o = Object.assign({}, DEFAULTS, o || {});
    o.on = !!o.on; o.remove = !!o.remove;
    o.user = String(o.user || '').trim().replace(/^@/, '').replace(/^https?:\/\/github\.com\//i, '').replace(/\/.*$/, '');
    o.group = String(o.group || '').trim() || GROUP;
    return o;
  }

  /* Список «owner/repo» избранного. fetchJson(url) должен вернуть {json, headers?} или бросить ошибку. */
  async function fetchStarred(opts, token, fetchJson, api) {
    const o = norm(opts), base = (api || 'https://api.github.com').replace(/\/$/, '');
    if (!o.user && !token) throw new Error('укажите ник на GitHub или добавьте токен');
    const path = o.user ? '/users/' + encodeURIComponent(o.user) + '/starred' : '/user/starred';
    const out = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const list = await fetchJson(base + path + '?per_page=100&page=' + page);
      if (!Array.isArray(list)) throw new Error('GitHub вернул не список');
      for (const r of list) {
        const repo = r && (r.full_name || (r.repo && r.repo.full_name));
        if (repo) { out.push(repo); (out.desc ??= {})[repo.toLowerCase()] = (r.description || (r.repo && r.repo.description) || ''); }
      }
      if (list.length < 100) break;
    }
    return out;
  }

  /* Сливает избранное со списком. parse/key — функции Tagwatch. Возвращает новый список и что изменилось. */
  function merge(items, repos, opts, parse, key) {
    const o = norm(opts);
    const want = new Set(repos.map(r => r.toLowerCase()));
    const has = new Set(items.filter(i => i.kind === 'gh').map(i => i.repo.toLowerCase()));
    const added = [], removed = [];
    let next = items.slice();
    for (const repo of repos) {
      if (has.has(repo.toLowerCase())) continue;
      const it = parse(repo, o.group);
      if (!it) continue;
      it.star = true; it.added = Date.now() + added.length;
      added.push(it); has.add(repo.toLowerCase());
    }
    if (o.remove) {
      next = next.filter(i => {
        if (!i.star || i.kind !== 'gh' || want.has(i.repo.toLowerCase())) return true;
        removed.push(i); return false;
      });
    }
    return { items: added.concat(next), added, removed };
  }

  const api = { GROUP, DEFAULTS, norm, fetchStarred, merge };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.TagwatchStars = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
