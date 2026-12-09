const $ = id => document.getElementById(id);
const {esc, key} = SM;
let st = null, tabItem = null;

async function reload() {
  st = await SM.get();
  const newer = st.items.filter(i => st.data[key(i)]?.isNew);
  const errs = st.items.filter(i => i.kind !== 'link' && st.data[key(i)]?.error).length;
  const mon = st.items.filter(i => i.kind !== 'link').length;
  const checking = st.checking && Date.now() - st.checking < 18e4;
  $('status').textContent = checking ? 'Проверяю…' :
    (st.last ? 'Проверено ' + new Date(st.last).toLocaleString('ru-RU', {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : 'Ещё не проверялось') +
    ' · отслеживается ' + mon + (errs ? ' · ошибок: ' + errs : '');
  $('ackall').hidden = !newer.length;
  if (newer.length) {
    $('list').innerHTML = '<h4>Новые версии</h4>' + newer.map(it => { const d = st.data[key(it)];
      return `<div class="it new"><div><a href="${esc(d.url || SM.home(it))}" target="_blank">${esc(SM.label(it))}</a><br><span class="v">${esc(d.commit ? 'коммит ' + d.tag : d.tag)}</span> <span class="date">${SM.fmtDate(d.date)}</span></div><button class="ok" data-ack="${esc(key(it))}" title="Отметить как просмотренное">✓</button></div>`;
    }).join('');
  } else {
    const recent = st.items.filter(i => st.data[key(i)]?.date && !st.data[key(i)].commit).sort((a, b) => new Date(st.data[key(b)].date) - new Date(st.data[key(a)].date)).slice(0, 5);
    $('list').innerHTML = '<p class="empty">Новых версий нет.</p>' + (recent.length ? '<h4>Последние релизы</h4>' + recent.map(it => { const d = st.data[key(it)];
      return `<div class="it"><div><a href="${esc(d.url)}" target="_blank">${esc(SM.label(it))}</a><br><span class="v">${esc(d.tag)}</span> <span class="date">${SM.ago(d.date)}</span></div></div>`;
    }).join('') : '');
  }
  $('addtab').hidden = !tabItem || st.items.some(o => key(o) === key(tabItem));
}

$('list').addEventListener('click', async e => {
  const b = e.target.closest('[data-ack]'); if (!b) return;
  const cur = await SM.get(['data','seen']), k = b.dataset.ack;
  if (cur.data[k]) { cur.data[k].isNew = false; cur.seen[k] = cur.data[k].tag; }
  await SM.set(cur);
});
$('ackall').addEventListener('click', async () => {
  const cur = await SM.get(['data','seen']);
  for (const k in cur.data) if (cur.data[k].isNew) { cur.data[k].isNew = false; cur.seen[k] = cur.data[k].tag; }
  await SM.set(cur);
});
$('check').addEventListener('click', async () => {
  $('check').disabled = true; $('status').textContent = 'Проверяю…';
  try { await chrome.runtime.sendMessage({cmd:'check'}); } finally { $('check').disabled = false; reload(); }
});
$('open').addEventListener('click', () => { chrome.runtime.sendMessage({cmd:'open'}); window.close(); });
$('addtab').addEventListener('click', async () => {
  const it = tabItem, o = SM.originOf(it);
  const permP = o ? chrome.permissions.request({origins:[o]}).catch(() => false) : null;
  const cur = await SM.get(['items']);
  cur.items.unshift(it); await SM.set({items: cur.items}); if (permP) await permP;
  $('addmsg').hidden = false; $('addmsg').textContent = 'Добавлено: ' + SM.label(it) + '. Проверяю…';
  if (it.kind !== 'link') {
    await chrome.runtime.sendMessage({cmd:'check', only:[key(it)]});
    const d = (await SM.get(['data'])).data[key(it)] || {};
    $('addmsg').textContent = 'Добавлено: ' + SM.label(it) + (d.tag ? ', сейчас ' + d.tag : d.error ? ' (' + d.error + ')' : '') + '.';
  }
});

chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local') reload(); });
(async () => {
  try {
    const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
    const it = tab?.url && SM.parse(tab.url, 'Мои');
    if (it && it.kind !== 'link') tabItem = it;
  } catch (e) {}
  reload();
})();
