/* Tagwatch: краткое описание программы под названием.
   Один код в веб-странице, расширении и Docker-версии (копии: extension/src/desc.js, docker/app/public/desc.js,
   встроенная в docs/index.html; раскладывает shared/sync.sh).

   Откуда берётся описание:
   - GitHub (релизы, файл в репозитории): поле description репозитория, запрос /repos/owner/repo;
   - Gitea / Codeberg: то же поле через /api/v1/repos/owner/repo;
   - избранное GitHub: описание приходит вместе со списком звёзд, отдельный запрос не нужен;
   - 4PDA: строка «Краткое описание» из шапки темы (берёт fourpda.js при проверке).
   Описания хранятся отдельно от результатов проверки (map: ключ записи → {t: текст, at: время})
   и обновляются раз в 30 дней, чтобы не тратить лимит запросов GitHub. */
(function (root) {
  const TTL = 30 * 864e5;
  const clip = s => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > 300 ? s.slice(0, 297).replace(/\s+\S*$/, '') + '…' : s; };

  /* Адрес API с описанием для записи или null. */
  function apiUrl(it, ghApi) {
    if (it.kind === 'gh' || it.kind === 'ghpath') return { url: (ghApi || 'https://api.github.com').replace(/\/$/, '') + '/repos/' + it.repo, gh: true };
    if (it.kind === 'gitea') return { url: 'https://' + it.host + '/api/v1/repos/' + it.repo, gh: false };
    return null;
  }

  /* Записи, у которых описания нет или оно устарело. */
  const stale = (items, map, key, now) => items.filter(it => {
    if (!apiUrl(it)) return false;
    const e = map[key(it)]; return !e || (now || Date.now()) - (e.at || 0) > TTL;
  });

  /* Догружает описания. fetchJson(url, gh) → объект репозитория или ошибка.
     max — сколько запросов сделать за раз; left() — сколько запросов GitHub осталось (или null). */
  async function fill(items, map, key, fetchJson, opts) {
    const o = opts || {}, now = Date.now();
    const list = stale(items, map, key, now).slice(0, o.max == null ? 50 : o.max);
    let n = 0;
    for (let i = 0; i < list.length; i += 6) {
      const left = o.left ? o.left() : null;
      if (left != null && left < 15) break;          // запас запросов оставляем на проверку версий
      await Promise.all(list.slice(i, i + 6).map(async it => {
        const a = apiUrl(it, o.ghApi);
        try { const j = await fetchJson(a.url, a.gh); map[key(it)] = { t: clip(j && j.description), at: now }; n++; }
        catch (e) { if (e && e.nf) map[key(it)] = { t: '', at: now }; }
      }));
    }
    return n;
  }

  /* Описание для показа: своё у записи, из проверки (4PDA) или из кэша. */
  const text = (it, d, map, key) => clip(it.desc || (d && d.desc) || (map[key(it)] || {}).t || '');

  const api = { TTL, clip, apiUrl, stale, fill, text };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.TagwatchDesc = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
