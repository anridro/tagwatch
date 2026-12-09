/* Фон: расписание, проверка, уведомления, счётчик на иконке.
   Chrome запускает этот файл как service worker, Firefox как фоновую страницу (core.js уже подключён). */
if (typeof SM === 'undefined' && typeof importScripts === 'function') importScripts('core.js', 'dl.js');

const APP = chrome.runtime.getURL('app.html');

async function updateBadge() {
  const {items, data} = await SM.get(['items','data']);
  const n = SM.countNew(items, data);
  await chrome.action.setBadgeBackgroundColor({color:'#ff5c8a'});
  if (chrome.action.setBadgeTextColor) try { await chrome.action.setBadgeTextColor({color:'#ffffff'}); } catch (e) {}
  await chrome.action.setBadgeText({text: n ? String(n) : ''});
  await chrome.action.setTitle({title: n ? 'Tagwatch: новых версий ' + n : 'Tagwatch'});
}

async function ensureAlarm(force) {
  const {every, last} = await SM.get(['every','last']);
  const cur = await chrome.alarms.get('check');
  if (!every) { if (cur) await chrome.alarms.clear('check'); return; }
  if (cur && !force && cur.periodInMinutes === every) return;
  const due = Math.max(0, every - (Date.now() - last) / 6e4);
  await chrome.alarms.create('check', {delayInMinutes: Math.max(0.5, due), periodInMinutes: every});
}

/* Автоскачивание: chrome.downloads кладёт файлы в папку загрузок браузера, в подпапку
   <папка>/<программа>/<версия>/. Писать в произвольную папку диска расширениям браузер не даёт. */
const dlSafeFolder = f => String(f || 'Tagwatch').split(/[\\/]+/).map(TagwatchDL.safe).filter(s => s !== '_' && s !== '..').join('/') || 'Tagwatch';
async function downloadVersion(k, manual) {
  const {items, data, dl, dlHist} = await SM.get(['items', 'data', 'dl', 'dlHist']);
  const it = items.find(i => SM.key(i) === k), d = data[k];
  if (!it || !d || d.commit || !d.assets || !d.assets.length) return {n: 0, total: 0, error: 'у этой записи нет файлов релиза'};
  const o = TagwatchDL.norm(dl), files = TagwatchDL.pick(d.assets, o);
  if (!files.length) return {n: 0, total: 0};
  const [prog, ver] = TagwatchDL.relPath(SM.label(it), d.tag, '');
  const base = dlSafeFolder(dl.folder) + '/' + prog + '/' + ver + '/';
  const hist = dlHist[prog] || [];
  let entry = hist.find(h => h.tag === d.tag);
  if (entry && !manual) return {n: 0, total: files.length};          // эту версию уже скачивали
  if (!entry) { entry = {tag: d.tag, ids: [], at: Date.now()}; hist.unshift(entry); }
  let n = 0;
  for (const a of files) {
    try { const id = await chrome.downloads.download({url: a.url, filename: base + TagwatchDL.safe(a.name), conflictAction: 'overwrite', saveAs: false}); entry.ids.push(id); n++; }
    catch (e) { console.warn('Tagwatch: не удалось скачать', a.name, e); }
  }
  // храним только последние keep версий: старые файлы удаляем через тот же API
  if (o.keep) for (const old of hist.splice(o.keep)) for (const id of old.ids) {
    try { await chrome.downloads.removeFile(id); } catch (e) {}
    try { await chrome.downloads.erase({id}); } catch (e) {}
  }
  dlHist[prog] = hist;
  data[k] = {...d, downloaded: {tag: d.tag, files: files.map(f => f.name), at: Date.now()}};
  await SM.set({dlHist, data});
  return {n, total: files.length, folder: base};
}

async function runCheck() {
  const res = await SM.checkAll();
  const {notify, dl} = await SM.get(['notify', 'dl']);
  if (dl.on) for (const f of res.fresh) { const r = await downloadVersion(f.k); if (r.n) f.tag += ' (скачано файлов: ' + r.n + ')'; }
  if (notify && res.fresh.length) {
    const lines = res.fresh.map(f => f.label + ' → ' + f.tag);
    chrome.notifications.create('sm-new-' + Date.now(), {
      type: 'basic', iconUrl: 'icons/128.png',
      title: res.fresh.length === 1 ? 'Новая версия' : 'Новые версии: ' + res.fresh.length,
      message: lines.slice(0, 4).join('\n') + (lines.length > 4 ? '\nи ещё ' + (lines.length - 4) : '')
    });
  }
  await updateBadge();
  return res;
}

const openApp = () => chrome.runtime.openOptionsPage();

function setupMenu() {
  if (!chrome.contextMenus) return;   /* нет в Firefox для Android */
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({id:'sm-add-link', title:'Следить в Tagwatch', contexts:['link']});
    chrome.contextMenus.create({id:'sm-add-page', title:'Следить за этой страницей в Tagwatch', contexts:['page'],
      documentUrlPatterns:['https://github.com/*','https://codeberg.org/*']});
  });
}

async function addFromUrl(url) {
  const it = SM.parse(url, 'Мои');
  const st = await SM.get(['items']);
  const say = (title, message) => chrome.notifications.create('sm-add-' + Date.now(), {type:'basic', iconUrl:'icons/128.png', title, message});
  if (!it) return say('Не получилось добавить', 'Ссылка не похожа на репозиторий: ' + url);
  if (st.items.some(o => SM.key(o) === SM.key(it))) return say('Уже в списке', SM.label(it));
  st.items.unshift(it); await SM.set({items: st.items});
  if (it.kind !== 'link') { await SM.checkAll({only:[SM.key(it)]}); }
  const {data} = await SM.get(['data']); const d = data[SM.key(it)] || {};
  say('Добавлено в Tagwatch', SM.label(it) + (d.tag ? ': ' + d.tag : d.error ? ' (' + d.error + ')' : ''));
}

chrome.runtime.onInstalled.addListener(async ({reason}) => {
  setupMenu();
  await SM.get(['items']);      /* кладёт набор по умолчанию при первой установке */
  await ensureAlarm(true);
  await updateBadge();
  if (reason === 'install') { chrome.tabs.create({url: APP + '#welcome'}); runCheck(); }
});
chrome.runtime.onStartup.addListener(async () => { setupMenu(); await ensureAlarm(); await updateBadge(); });

chrome.alarms.onAlarm.addListener(a => { if (a.name === 'check') runCheck(); });

chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local') return;
  if (ch.every) ensureAlarm(true);
  if (ch.data || ch.items) updateBadge();
});

chrome.notifications.onClicked.addListener(id => { chrome.notifications.clear(id); openApp(); });
if (chrome.contextMenus) chrome.contextMenus.onClicked.addListener(info => addFromUrl(info.linkUrl || info.pageUrl));

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.cmd === 'check') { (msg.only ? SM.checkAll({only: msg.only}) : runCheck()).then(r => reply(r), e => reply({error: String(e)})); return true; }
  if (msg?.cmd === 'open') { openApp(); }
  if (msg?.cmd === 'download') { downloadVersion(msg.k, true).then(r => reply(r), e => reply({error: String(e)})); return true; }
});
