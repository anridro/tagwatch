/* Софтмонитор: единый формат импорта и экспорта списка ссылок.
   Один и тот же код в веб-странице, расширении и Docker-версии (копии: docs/index.html, extension/src/io.js, docker/app/io.js).

   Форматы, которые понимает импорт:
   1. Текст: по ссылке в строке (можно несколько через пробел), строка «# Название» начинает группу.
      Подходят owner/repo, ссылки GitHub (репозиторий, релизы, файл или папка), Gitea/Codeberg, obtainium://, любые сайты.
   2. JSON Софтмонитора: {"app":"softmonitor","version":1,"groups":{"Группа":["ссылка",…]}}
      (старый вид {"items":[{"src","group"}]} тоже читается).
   3. Резервная копия Obtainium (Настройки → Экспорт): {"apps":[{id,url,name,additionalSettings,categories}]}.
   4. Просто JSON-массив ссылок или объектов {src|url, group}. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.SoftmonitorIO = factory;
})(typeof globalThis !== 'undefined' ? globalThis : this, function makeIO(parse, key, defaultGroup) {
  const DG = defaultGroup || 'Мои';
  const group = it => it.group || DG;

  /* Исходная ссылка записи: из неё запись восстанавливается без потерь. */
  function source(it) {
    if (it.src && !/^[\w.-]+\/[\w.-]+$/.test(it.src)) return it.src;   // owner/repo пишем полной ссылкой
    if (it.via === 'Obtainium') return obtainiumLink({ id: it.title || it.repo, url: repoUrl(it), name: it.title || it.repo,
      additionalSettings: { includePrereleases: !!it.pre, apkFilterRegEx: it.filter || '' } });
    return repoUrl(it);
  }
  function repoUrl(it) {
    return it.kind === 'ghpath' ? it.url : it.kind === 'gh' ? 'https://github.com/' + it.repo
      : it.kind === 'gitea' ? 'https://' + it.host + '/' + it.repo + '/releases' : it.url;
  }
  function obtainiumLink(app) {
    const st = typeof app.additionalSettings === 'string' ? app.additionalSettings : JSON.stringify(app.additionalSettings || {});
    return 'obtainium://app/' + encodeURIComponent(JSON.stringify({ id: app.id || app.url, url: app.url, author: app.author, name: app.name, additionalSettings: st }));
  }
  function add(out, s, g) { const it = parse(String(s || ''), g || DG); if (it && !out.some(o => key(o) === key(it))) out.push(it); }

  function fromText(text, fallbackGroup) {
    let g = fallbackGroup || DG; const out = [];
    for (const line of String(text).split(/\r?\n/)) {
      const l = line.trim(); if (!l) continue;
      if (l.startsWith('#')) { g = l.replace(/^#+/, '').trim() || g; continue; }
      for (const part of l.split(/\s+/)) add(out, part, g);
    }
    return out;
  }
  function fromJSON(j, fallbackGroup) {
    const fg = fallbackGroup || DG, out = [];
    const one = (x, g) => {
      if (typeof x === 'string') return add(out, x, g);
      if (!x || typeof x !== 'object') return;
      if (x.additionalSettings !== undefined && x.url) {              // приложение из Obtainium
        const cat = Array.isArray(x.categories) && x.categories[0];
        return add(out, obtainiumLink(x), cat || g);
      }
      add(out, x.src || x.url || x.link || (x.repo && x.kind === 'gh' ? x.repo : ''), x.group || g);
    };
    if (Array.isArray(j)) j.forEach(x => one(x, fg));
    else if (j && typeof j === 'object') {
      if (j.groups && typeof j.groups === 'object') for (const g in j.groups) (j.groups[g] || []).forEach(x => one(x, g));
      if (Array.isArray(j.items)) j.items.forEach(x => one(x, fg));
      if (Array.isArray(j.apps)) j.apps.forEach(x => one(x, 'Obtainium'));
    }
    return out;
  }
  /* Любой из форматов выше. */
  function fromAny(text, fallbackGroup) {
    const t = String(text || '').replace(/^﻿/, '').trim(); if (!t) return [];
    if (t[0] === '{' || t[0] === '[') { try { return fromJSON(JSON.parse(t), fallbackGroup); } catch (e) { /* не JSON: читаем как текст */ } }
    return fromText(t, fallbackGroup);
  }

  const pick = (items, groups) => groups && groups.length ? items.filter(i => groups.includes(group(i))) : items;
  const groupsOf = items => [...new Set(items.map(group))];
  function toText(items, groups) {
    const its = pick(items, groups);
    return groupsOf(its).map(g => '# ' + g + '\n' + its.filter(i => group(i) === g).map(source).join('\n')).join('\n\n') + '\n';
  }
  function toJSON(items, groups) {
    const its = pick(items, groups), out = {};
    for (const g of groupsOf(its)) out[g] = its.filter(i => group(i) === g).map(source);
    return JSON.stringify({ app: 'softmonitor', version: 1, exported: new Date().toISOString(), groups: out }, null, 2) + '\n';
  }
  /* Объединение без дублей (mode 'merge') или замена (mode 'replace'). Возвращает новый список и число добавленных. */
  function merge(current, incoming, mode) {
    const now = Date.now(), stamp = (it, n) => (it.added ? it : Object.assign({}, it, { added: now + n }));   // время добавления для сортировки
    if (mode === 'replace') return { items: incoming.map(stamp), added: incoming.length, skipped: 0 };
    const items = current.slice(); let added = 0;
    for (const it of incoming) if (!items.some(o => key(o) === key(it))) { items.push(stamp(it, added)); added++; }
    return { items, added, skipped: incoming.length - added };
  }
  const fileName = ext => 'softmonitor-' + new Date().toISOString().slice(0, 10) + '.' + ext;
  return { source, fromText, fromJSON, fromAny, toText, toJSON, merge, groupsOf, fileName };
});
