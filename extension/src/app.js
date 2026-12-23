/* Полная страница Tagwatch. Проверку делает фон; страница только читает и меняет хранилище. */
const $ = id => document.getElementById(id);
const {esc, key, label} = SM;
let st = null, granted = new Set();

for (const [v, t] of SM.INTERVALS) $('every').add(new Option(t, v));
if (location.hash === '#welcome') $('welcome').hidden = false;

async function refreshPerms() {
  granted = new Set();
  for (const it of st.items) { const o = SM.originOf(it); if (o && await chrome.permissions.contains({origins:[o]})) granted.add(o); }
}
async function reload() {
  st = await SM.get();
  await refreshPerms();
  $('every').value = String(st.every); $('pre').checked = st.pre; $('notify').checked = st.notify;
  $('groups').innerHTML = [...new Set(st.items.map(SM.group))].map(g => `<option value="${esc(g)}">`).join('');
  render(); warn(); status();
  if (!$('io').hidden) { ioGroups(); ioPreview(); }
}

let note = null;
function status(msg) {
  if (msg) { note = {msg, t: Date.now()}; $('status').textContent = msg; return; }
  if (note && Date.now() - note.t < 8000) return;
  if (st.checking && Date.now() - st.checking < 18e4) { $('status').textContent = 'Проверяю…'; return; }
  const parts = [];
  if (st.last) parts.push('Последняя проверка: ' + new Date(st.last).toLocaleString('ru-RU', {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) + '.');
  if (st.lastResult) parts.push(st.lastResult + '.');
  if (st.left != null) parts.push('Осталось запросов GitHub: ' + st.left + '.');
  $('status').textContent = parts.join(' ') || 'Ещё не проверялось.';
}

function card(it) {
  const i = st.items.indexOf(it), k = key(it), d = st.data[k] || {}, dsc = TagwatchDesc.text(it, d, st.desc || {}, key);
  const pl = d.assets ? SM.classify(d.assets) : {};
  const chips = d.commit ? '' : SM.PLAT.map(([p]) => pl[p] ? `<span class="plat">${p}<small>${esc([...pl[p].arch].join(', '))}</small></span>` : `<span class="plat off">${p}</span>`).join('')
    + (pl['Другое'] ? `<span class="plat off" title="${esc(pl['Другое'].files.map(f => f.name).join(', '))}">без явной платформы: ${pl['Другое'].files.length}</span>` : '');
  const files = d.assets && d.assets.length
    ? `<details><summary>Файлы релиза (${d.assets.length})</summary><ul>${d.assets.map(a => `<li><a href="${esc(a.url)}">${esc(a.name)}</a> <span class="date">${SM.size(a.size)}</span></li>`).join('')}</ul></details>`
    : (d.tag && !d.commit && it.kind !== '4pda' ? '<p class="date">В релизе нет прикреплённых сборок, только исходный код.</p>' : '');
  const kind = [it.kind === 'gitea' ? 'не GitHub: ' + it.host : '', it.kind === '4pda' ? 'форум 4PDA, версия из шапки темы' : '', it.via ? 'из ссылки ' + it.via + (it.pre ? ', с pre-release' : '') + (it.filter ? ', файлы: ' + it.filter : '') : '', d.note || '', d.commit && d.name ? '«' + d.name + '»' : ''].filter(Boolean).join(' · ');
  const origin = SM.originOf(it), needPerm = origin && !granted.has(origin);
  return `<article class="card${d.isNew ? ' new' : ''}">
    <div class="top"><a class="repo" href="${esc(SM.home(it))}" target="_blank" rel="noopener">${esc(label(it))}</a>
    ${d.tag ? `<a class="ver" href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.commit ? 'коммит ' + d.tag : d.tag)}</a><span class="date">${SM.fmtDate(d.date)}, ${SM.ago(d.date)}</span>` : '<span class="date">ещё не проверялся</span>'}
    ${d.pre ? '<span class="pre">pre-release</span>' : ''}${d.isNew ? `<button class="badge" data-ack="${i}" title="Отметить как просмотренное">новое</button>` : ''}
    ${d.assets && d.assets.length && !d.commit ? `<button class="x" data-dl="${esc(k)}" title="Скачать файлы этой версии">Скачать</button>` : ''}<button class="x" data-del="${i}" aria-label="Удалить ${esc(label(it))}"${d.assets && d.assets.length && !d.commit ? ' style="margin-left:0"' : ''}>Удалить</button></div>
    ${dsc ? `<p class="desc">${esc(dsc)} <button class="link" data-desc="${i}" title="Своё описание">изменить</button></p>` : `<p class="desc none"><button class="link" data-desc="${i}">добавить описание</button></p>`}
    ${kind ? `<p class="kind">${esc(kind)}</p>` : ''}${chips ? `<div class="plats">${chips}</div>` : ''}${d.downloaded ? `<p class="kind">Скачано: ${esc(d.downloaded.tag)}, файлов ${d.downloaded.files.length}, ${new Date(d.downloaded.at).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</p>` : ''}${files}
    ${needPerm ? `<p class="err">Нужно разрешение на доступ к ${esc(it.host)}. <button class="link" data-perm="${i}">Разрешить</button></p>` : d.error ? `<p class="err">${esc(d.error)}</p>` : ''}</article>`;
}

function render() {
  const items = st.items;
  if (!items.length) { $('list').innerHTML = '<p class="empty">Список пуст. Добавьте ссылку выше или откройте «Импорт и экспорт».</p>'; return; }
  const secs=V.sections(items,SM.group);
  $('list').innerHTML=secs.map(({title:g,items:its,island})=>{
    const mon = its.filter(i => i.kind !== 'link'), bm = its.filter(i => i.kind === 'link');
    return `<h2>${esc(g)}</h2>${mon.map(card).join('')}${bm.length ? `<div class="card"><b>Закладки</b> <span class="date">(сайты, версии не отслеживаются)</span><ul class="bm">${bm.map(b => `<li><a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.url.replace(/^https?:\/\//, ''))}</a> <button class="x" data-del="${items.indexOf(b)}" style="min-height:28px">Удалить</button></li>`).join('')}</ul></div>` : ''}`;
  }).join('');
}

function warn() {
  const L = SM.limitInfo(st.items, +st.every, !!st.token);
  $('limit').textContent = 'Про лимит GitHub. На ваш список (' + L.n + ' источников) одна проверка тратит около ' + L.one + ' запросов. Без токена GitHub разрешает 60 запросов в час, поэтому без токена безопасен интервал ' + (L.safe >= 60 ? 'от ' + (L.safe / 60) + ' ч' : 'от ' + L.safe + ' мин') + ' и реже. С токеном лимит 5000 в час, и подходит любой интервал. ' + (st.token ? 'Токен добавлен.' : 'Токен сейчас не добавлен.');
  $('warn').hidden = !L.tooOften;
  if (L.tooOften) $('warn').textContent = 'Слишком часто: при таком интервале нужно около ' + L.perHour + ' запросов в час, а GitHub ' + (st.token ? 'даёт с токеном' : 'без токена даёт') + ' ' + L.lim + '. Часть проверок будет падать с ошибкой лимита. ' + (st.token ? 'Выберите интервал побольше.' : 'Добавьте токен или выберите интервал побольше.');
}

/* Разрешения на сторонние хосты Gitea нужно спрашивать прямо в обработчике клика. */
function askOrigins(items) {
  const need = [...new Set(items.map(SM.originOf).filter(o => o && !granted.has(o)))];
  return need.length ? chrome.permissions.request({origins: need}).catch(() => false) : Promise.resolve(true);
}

async function addItems(newItems, replace) {
  const permP = askOrigins(newItems);
  const cur = await SM.get(['items','data','seen']);
  let items = replace ? [] : cur.items; const added = [];
  for (const it of newItems) { if (items.some(o => key(o) === key(it)) || added.some(o => key(o) === key(it))) continue; added.push(it.added ? it : {...it, added: Date.now() + added.length}); }
  items = replace ? added : [...added, ...items];
  const upd = {items};
  if (replace) { const keep = new Set(items.map(key)); upd.data = {}; upd.seen = {}; for (const k of keep) { if (cur.data[k]) upd.data[k] = cur.data[k]; if (cur.seen[k]) upd.seen[k] = cur.seen[k]; } }
  await SM.set(upd); await permP;
  const toCheck = added.filter(i => i.kind !== 'link').map(key);
  status(added.length ? 'Добавлено: ' + added.length + (toCheck.length ? '. Проверяю…' : '.') : 'Ничего нового: ссылки не распознаны или уже в списке.');
  if (toCheck.length) { await chrome.runtime.sendMessage({cmd:'check', only:toCheck}); status('Добавлено: ' + added.length + '.'); }
  return added.length;
}

$('add').addEventListener('submit', e => {
  e.preventDefault();
  const g = $('grp').value.trim() || 'Мои';
  const its = $('inp').value.split(/\s+/).filter(Boolean).map(l => SM.parse(l, g)).filter(Boolean);
  if (!its.length) { status('Ссылка не распознана.'); return; }
  $('inp').value = '';
  addItems(its);
});
$('refresh').addEventListener('click', async () => {
  $('refresh').disabled = true; status('Проверяю…');
  try { await chrome.runtime.sendMessage({cmd:'check'}); } finally { $('refresh').disabled = false; }
});
$('every').addEventListener('change', () => SM.set({every: +$('every').value}));
$('pre').addEventListener('change', () => { SM.set({pre: $('pre').checked}); chrome.runtime.sendMessage({cmd:'check'}); });
$('notify').addEventListener('change', () => SM.set({notify: $('notify').checked}));

$('list').addEventListener('click', async e => {
  const dlb = e.target.closest('[data-dl]');
  if (dlb) { dlb.disabled = true; status('Скачиваю…');
    const r = await chrome.runtime.sendMessage({cmd: 'download', k: dlb.dataset.dl});
    status(r.error ? r.error : r.total ? 'Отправлено в загрузки: ' + r.n + ' из ' + r.total + ' файлов, папка «' + r.folder + '».' : 'Нет файлов под выбранные платформы, архитектуры и маску (настройки в «Автоскачивании»).');
    dlb.disabled = false; return; }
  const db = e.target.closest('[data-desc]');
  if (db) { const it = st.items[+db.dataset.desc], cur = TagwatchDesc.text(it, st.data[key(it)], st.desc || {}, key);
    const t = prompt('Краткое описание программы (пусто — взять с сайта):', it.desc || cur);
    if (t !== null) await SM.setDesc(key(it), t); return; }
  const del = e.target.closest('[data-del]'), ack = e.target.closest('[data-ack]'), perm = e.target.closest('[data-perm]');
  if (perm) { const it = st.items[+perm.dataset.perm]; if (await askOrigins([it])) chrome.runtime.sendMessage({cmd:'check', only:[key(it)]}); else reload(); return; }
  const cur = await SM.get(['items','data','seen']);
  if (del) { const it = st.items[+del.dataset.del], k = key(it); cur.items = cur.items.filter(o => key(o) !== k); delete cur.data[k]; delete cur.seen[k]; await SM.set(cur); }
  if (ack) { const k = key(st.items[+ack.dataset.ack]); if (cur.data[k]) { cur.data[k].isNew = false; cur.seen[k] = cur.data[k].tag; } await SM.set({data:cur.data, seen:cur.seen}); }
});
$('ackall').addEventListener('click', async () => {
  const cur = await SM.get(['data','seen']);
  for (const k in cur.data) if (cur.data[k].isNew) { cur.data[k].isNew = false; cur.seen[k] = cur.data[k].tag; }
  await SM.set(cur);
});

/* Токен */
$('tokbtn').addEventListener('click', () => { $('tokform').hidden = !$('tokform').hidden; $('tok').value = st.token; if (!$('tokform').hidden) $('tok').focus(); });
$('tokcancel').addEventListener('click', () => { $('tokform').hidden = true; });
$('tokform').addEventListener('submit', async e => {
  e.preventDefault(); const t = $('tok').value.trim();
  await SM.set({token: t}); $('tokform').hidden = true;
  status(t ? 'Токен сохранён в этом браузере.' : 'Токен удалён.');
});

/* Импорт и экспорт (общий формат: io.js) */
const IO = TagwatchIO(SM.parse, SM.key);
$('iobtn').addEventListener('click', () => { $('io').hidden = !$('io').hidden; if (!$('io').hidden) ioGroups(); });
function ioGroups() {
  const box = $('iogroups'), was = new Set([...box.querySelectorAll('input:not(:checked)')].map(c => c.value));
  box.innerHTML = IO.groupsOf(st.items).map(g => `<label class="row" style="gap:6px"><input type="checkbox" value="${SM.esc(g)}" ${was.has(g) ? '' : 'checked'} style="min-height:auto"> ${SM.esc(g)} <span class="mute">(${st.items.filter(i => SM.group(i) === g).length})</span></label>`).join('') || '<span class="mute">Список пуст.</span>';
}
const ioSel = () => [...$('iogroups').querySelectorAll('input:checked')].map(c => c.value);
function ioExport(fmt) {
  const g = ioSel(); if (!g.length) { status('Отметьте хотя бы одну группу.'); return null; }
  return fmt === 'json' ? IO.toJSON(st.items, g) : IO.toText(st.items, g);
}
function ioSave(fmt) {
  const body = ioExport(fmt); if (body == null) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], {type: fmt === 'json' ? 'application/json' : 'text/plain;charset=utf-8'}));
  a.download = IO.fileName(fmt); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$('ioshow').addEventListener('click', () => { const t = ioExport('txt'); if (t != null) $('iotext').value = t; });
$('iocopy').addEventListener('click', async () => {
  const t = ioExport('txt'); if (t == null) return; $('iotext').value = t;
  try { await navigator.clipboard.writeText(t); status('Скопировано: ' + IO.fromText(t).length + ' ссылок.'); } catch (e) { status('Список в поле ниже, скопируйте его вручную.'); }
});
$('iotxt').addEventListener('click', () => ioSave('txt'));
$('iojson').addEventListener('click', () => ioSave('json'));
const ioParse = () => IO.fromAny($('iotext').value, $('iogroup').value.trim() || 'Мои');
function ioPreview() {
  const its = ioParse(); if (!$('iotext').value.trim()) { $('iopreview').textContent = ''; return; }
  const fresh = its.filter(i => !st.items.some(o => SM.key(o) === SM.key(i))).length;
  $('iopreview').textContent = its.length ? 'Распознано ссылок: ' + its.length + ', из них новых: ' + fresh + ' (групп: ' + IO.groupsOf(its).length + ').' : 'Ссылок не распознано.';
}
$('iotext').addEventListener('input', ioPreview);
$('iogroup').addEventListener('input', ioPreview);
$('ioadd').addEventListener('click', async () => {
  const its = ioParse(); if (!its.length) return status('В тексте не нашлось ссылок.');
  const n = await addItems(its);
  status('Импорт: добавлено ' + n + ' из ' + its.length + (its.length > n ? ', остальные уже были в списке.' : '.'));
});
$('ioreplace').addEventListener('click', () => {
  const its = ioParse(); if (!its.length) return status('В тексте не нашлось ссылок.');
  if (confirm('Заменить весь список (' + st.items.length + ') на ' + its.length + ' ссылок из поля?')) addItems(its, true);
});
$('iofilebtn').addEventListener('click', () => $('iofile').click());
$('iofile').addEventListener('change', async () => {
  const fs = [...$('iofile').files]; if (!fs.length) return;
  const parts = await Promise.all(fs.map(f => f.text())); $('iofile').value = '';
  // несколько файлов склеиваем в один текстовый список
  $('iotext').value = parts.length === 1 ? parts[0] : parts.map(p => IO.toText(IO.fromAny(p, $('iogroup').value.trim() || 'Мои'))).join('\n');
  ioPreview(); status('Файл загружен в поле. Нажмите «Добавить без дублей» или «Заменить весь список».');
});
$('defaults').addEventListener('click', () => addItems(SM.defaults()));
async function wipe() { if (confirm('Удалить все ' + st.items.length + ' записей из списка?')) { await SM.set({items:[], data:{}, seen:{}}); $('welcome').hidden = true; } }
$('wipe').addEventListener('click', wipe);
$('wipe2').addEventListener('click', wipe);
$('hidewelcome').addEventListener('click', () => { $('welcome').hidden = true; history.replaceState(null, '', location.pathname); });

chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local') reload(); });
/* Автоскачивание */
$('dlbtn').addEventListener('click', () => { $('dlp').hidden = !$('dlp').hidden; if (!$('dlp').hidden) { dlFill(); dlMsg(''); } });
function dlFill() {
  const o = {...TagwatchDL.norm(st.dl), folder: st.dl.folder || 'Tagwatch'};
  $('dlon').checked = o.on; $('dlarch').value = o.arch; $('dlmask').value = o.mask; $('dlkeep').value = o.keep; $('dlfolder').value = o.folder;
  $('dlplats').innerHTML = TagwatchDL.PLATS.map(p => `<label><input type="checkbox" value="${p}" ${o.plats.includes(p) ? 'checked' : ''}> ${p === 'Другое' ? 'Другое (без явной платформы)' : p}</label>`).join('');
}
/* Ответ на «Сохранить» показываем рядом с кнопкой: общая строка статуса ниже и часто не видна. */
function dlMsg(text, bad) { $('dlmsg').textContent = text; $('dlmsg').style.color = bad ? 'var(--pink)' : 'var(--sky)'; }
$('dlp').addEventListener('input', () => dlMsg(''));
$('dlsave').addEventListener('click', async () => {
  const dl = {on: $('dlon').checked, arch: $('dlarch').value, mask: $('dlmask').value, keep: +$('dlkeep').value, plats: [...$('dlplats').querySelectorAll('input:checked')].map(c => c.value), folder: $('dlfolder').value.trim() || 'Tagwatch'};
  if (dl.mask) try { new RegExp(dl.mask); } catch (e) { return dlMsg('Не сохранено: в маске файла ошибка. Пример правильной маски: \\.apk$|\\.exe$. Или оставьте поле пустым.', true); }
  try { await SM.set({dl: {...TagwatchDL.norm(dl), folder: dl.folder}}); } catch (e) { return dlMsg('Не сохранено: ' + e.message, true); }
  dlMsg('✓ Сохранено' + (dl.on ? '. Новые версии будут скачиваться автоматически.' : '. Автоскачивание выключено.'));
});
const V = TagwatchView.make({label: SM.label, updated: it => { const d = st.data[SM.key(it)]; return d && d.date ? Date.parse(d.date) : 0; }, platforms: it => { const d = st.data[SM.key(it)]; return d && d.assets ? Object.keys(SM.classify(d.assets)) : []; }});
V.bar($('vbar'), render);
reload();

/* Избранное GitHub */
$('starbtn').addEventListener('click', () => { $('starp').hidden = !$('starp').hidden; if (!$('starp').hidden) starFill(); });
function starInfo() {
  const o = TagwatchStars.norm(st.stars);
  $('starinfo').textContent = o.error ? 'Ошибка: ' + o.error
    : o.last ? 'Синхронизировано ' + new Date(o.last).toLocaleString('ru-RU', {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) + ', в избранном ' + o.count + ' репозиториев.'
    : 'Ещё не синхронизировалось.';
}
function starFill() {
  const o = TagwatchStars.norm(st.stars);
  $('staruser').value = o.user; $('stargroup').value = o.group; $('staron').checked = o.on; $('starremove').checked = o.remove;
  starInfo();
}
$('starsave').addEventListener('click', async () => {
  const o = TagwatchStars.norm({...st.stars, user: $('staruser').value, group: $('stargroup').value, on: $('staron').checked, remove: $('starremove').checked});
  if (!o.user && !st.token) return status('Укажите ник на GitHub.');
  await SM.set({stars: o});
  $('starsave').disabled = true; status('Загружаю избранное GitHub…');
  const r = await chrome.runtime.sendMessage({cmd: 'stars'});
  $('starsave').disabled = false;
  status(r && r.error ? 'Избранное: ' + r.error : 'Избранное: ' + (r ? r.count : 0) + ' репозиториев, добавлено новых: ' + (r && r.added ? r.added.length : 0) + (r && r.removed ? ', убрано: ' + r.removed : '') + '.');
  st = await SM.get(); starInfo();
});
