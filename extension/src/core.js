/* Tagwatch: общая логика для фона, попапа и полной страницы. */
(() => {

/* Набор по умолчанию: его видит каждый, кто впервые ставит расширение. */
const DEF = {
  'Программы':['ImranR98/Obtainium','JunkFood02/Seal','yt-dlp/yt-dlp','localsend/localsend','obsproject/obs-studio','AdguardTeam/AdGuardHome'],
  'Примеры других источников':['https://codeberg.org/forgejo/forgejo/releases','https://github.com/github/gitignore/blob/main/Node.gitignore']
};
const PLAT = [
  ['Windows',n=>/\.(exe|msi|msix|msixbundle|appx|appxbundle)$/.test(n)||/(^|[-_. ])(win|windows|win32|win64|winx64)([-_. 0-9]|$)/.test(n)],
  ['macOS',n=>/\.(dmg|pkg)$/.test(n)||/(mac|macos|osx|darwin|apple)/.test(n)],
  ['Linux',n=>/\.(deb|rpm|appimage|flatpak|snap|pkg\.tar\.zst)$/.test(n)||/linux/.test(n)],
  ['Android',n=>/\.(apk|aab)$/.test(n)||/android/.test(n)],
  ['iOS',n=>/\.ipa$/.test(n)||/(^|[-_. ])ios([-_. ]|$)/.test(n)],
];
const ARCH = [['x64',/(x86[-_]?64|amd64|x64|win64)/],['arm64',/(arm[-_]?64|aarch64|arm64v8)/],['arm32',/(armv7|arm32|armeabi|armhf)/],['x86',/(i[3-6]86|x86(?![-_]?64)|win32)/],['universal',/universal/]];
const SKIP = /\.(sha256|sha512|sha1|md5|sig|asc|blockmap|txt|json|yml|yaml|sum)$|checksums?|sha256sums/;
const INTERVALS = [[0,'выкл'],[1,'каждую минуту'],[5,'каждые 5 мин'],[15,'каждые 15 мин'],[30,'каждые 30 мин'],[60,'каждый час'],[180,'каждые 3 ч'],[360,'каждые 6 ч'],[720,'каждые 12 ч'],[1440,'раз в сутки'],[2880,'раз в 2 суток'],[4320,'раз в 3 суток'],[10080,'раз в 7 суток']];

/* Любую ссылку превращаем в запись: gh (релизы или коммиты), ghpath (изменения файла/папки), gitea, link (закладка). */
function parse(raw, group) {
  const s = String(raw || '').trim(); if (!s) return null;
  const it = parseInner(s, group);
  if (it && !it.src) it.src = s;
  return it;
}
function parseInner(s, group) {
  const ob = s.match(/obtainium:\/\/(?:app|add)\/(.+)$/);
  if (ob) { try {
    const j = JSON.parse(decodeURIComponent(ob[1]));
    const st = typeof j.additionalSettings === 'string' ? JSON.parse(j.additionalSettings) : (j.additionalSettings || {});
    const it = parseInner(j.url, group);
    if (it) { it.src = s; it.pre = !!st.includePrereleases; if (st.apkFilterRegEx) it.filter = st.apkFilterRegEx; if (j.name) it.title = j.name; it.via = 'Obtainium'; }
    return it;
  } catch (e) { return null; } }
  const tp = Tagwatch4PDA.parseUrl(s);
  if (tp) return {kind:'4pda',topic:tp,url:Tagwatch4PDA.topicUrl(tp),group};
  let m = s.match(/raw\.githubusercontent\.com\/([^\/]+)\/([^\/]+)\/([^\/]+)\/(.+)$/);
  if (m) return {kind:'ghpath',repo:m[1]+'/'+m[2],path:m[4],url:'https://github.com/'+m[1]+'/'+m[2]+'/blob/'+m[3]+'/'+m[4],group};
  m = s.match(/github\.com\/([^\/\s]+)\/([^\/\s#?]+)\/(?:blob|tree)\/[^\/]+\/([^#?]+)/);
  if (m) return {kind:'ghpath',repo:m[1]+'/'+m[2],path:m[3].replace(/\/$/,''),url:s,group};
  m = s.match(/github\.com\/([^\/\s]+)\/([^\/\s#?]+)/) || s.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (m && !/^(orgs|settings|topics|marketplace|features|login|about|pricing|explore|notifications|sponsors|search)$/.test(m[1]))
    return {kind:'gh',repo:m[1]+'/'+m[2].replace(/\.git$/,''),group};
  m = s.match(/^https?:\/\/(git\.[^\/]+|gitea\.[^\/]+|codeberg\.org|forgejo\.[^\/]+)\/([^\/\s]+)\/([^\/\s#?]+)/);
  if (m) return {kind:'gitea',host:m[1],repo:m[2]+'/'+m[3].replace(/\.git$/,''),group};
  if (/^https?:\/\//.test(s)) return {kind:'link',url:s,group};
  return null;
}
const key = it => it.kind+':'+(it.host||'')+(it.repo||it.url)+(it.path?'/'+it.path:'');
const label = it => it.title || (it.kind==='4pda' ? '4PDA: тема '+it.topic : it.kind==='ghpath' ? it.repo+' / '+it.path.split('/').pop() : it.repo || it.url);
const home = it => it.kind==='ghpath' ? it.url : it.kind==='gitea' ? 'https://'+it.host+'/'+it.repo+'/releases' : it.kind==='gh' ? 'https://github.com/'+it.repo+'/releases' : it.url;
const source = it => it.src || (it.kind==='gh' ? 'https://github.com/'+it.repo : it.kind==='gitea' ? 'https://'+it.host+'/'+it.repo : it.url);
const originOf = it => it.kind==='gitea' ? 'https://'+it.host+'/*' : it.kind==='4pda' ? 'https://4pda.to/*' : null;
const group = it => it.group || 'Мои';

function defaults() {
  const out = [];
  for (const g in DEF) for (const s of DEF[g]) { const it = parse(s, g); if (it && !out.some(o => key(o) === key(it))) out.push(it); }
  return out;
}

/* Текст: строки-ссылки, строка «# Название» начинает группу. */
function fromText(text, fallbackGroup) {
  let g = fallbackGroup || 'Мои'; const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const l = line.trim(); if (!l) continue;
    if (l.startsWith('#')) { g = l.replace(/^#+/, '').trim() || g; continue; }
    for (const part of l.split(/\s+/)) { const it = parse(part, g); if (it) out.push(it); }
  }
  return out;
}
function toText(items) {
  const groups = [...new Set(items.map(group))];
  return groups.map(g => '# '+g+'\n'+items.filter(i => group(i) === g).map(source).join('\n')).join('\n\n') + '\n';
}

/* Хранилище */
const DEFAULTS = {items:null,seen:{},data:{},token:'',every:360,pre:false,notify:true,last:0,left:null,checking:0,lastResult:'',dl:{on:false,plats:['Windows','Android'],arch:'',mask:'',keep:3,folder:'Tagwatch'},dlHist:{},desc:{},stars:{on:false,user:'',group:'★ Избранное GitHub',remove:false,last:0,count:0,error:''}};
async function get(keys) {
  const ks = keys || Object.keys(DEFAULTS);
  const r = await chrome.storage.local.get(ks);
  for (const k of ks) if (r[k] === undefined) r[k] = structuredClone(DEFAULTS[k]);
  if (ks.includes('items') && !Array.isArray(r.items)) { r.items = defaults(); await chrome.storage.local.set({items:r.items}); }
  return r;
}
const set = obj => chrome.storage.local.set(obj);

function classify(assets) {
  const out = {};
  for (const a0 of assets) { const a = {...a0}; const n = a.name.toLowerCase();
    if (SKIP.test(n)) continue;
    for (const [p, t] of PLAT) {
      if (p === 'Windows' && /darwin/.test(n) && !/\.(exe|msi)$/.test(n)) continue;
      if (t(n)) { (out[p] ??= {files:[],arch:new Set()}).files.push(a); for (const [ar, r] of ARCH) if (r.test(n)) out[p].arch.add(ar); a.p = p; break; }
    }
    if (!a.p) (out['Другое'] ??= {files:[],arch:new Set()}).files.push(a);
  }
  return out;
}

async function api(url, gh, ctx) {
  const h = {};
  if (gh) { h.Accept = 'application/vnd.github+json'; if (ctx.token) h.Authorization = 'Bearer ' + ctx.token; }
  let r;
  try { r = await fetch(url, {headers:h, cache:'no-store'}); }
  catch (e) { throw new Error(gh ? 'нет связи с GitHub' : 'нет связи с сайтом или нет разрешения на доступ к нему'); }
  if (gh) { const left = r.headers.get('x-ratelimit-remaining'); if (left != null) ctx.left = +left; }
  if (r.status === 404) { const e = new Error('не найдено'); e.nf = 1; throw e; }
  if (r.status === 401) throw new Error('токен GitHub недействителен или истёк, обновите его');
  if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? 'превышен лимит запросов GitHub, добавьте токен или подождите' : 'ошибка ' + r.status);
  return r.json();
}
const commitInfo = c => ({tag:c.sha.slice(0,7),name:(c.commit.message||'').split('\n')[0],date:c.commit.committer.date,url:c.html_url,commit:true});
const relInfo = rel => ({tag:rel.tag_name,name:rel.name,date:rel.published_at||rel.created_at,url:rel.html_url,pre:rel.prerelease,assets:(rel.assets||[]).map(a=>({name:a.name,url:a.browser_download_url,size:a.size}))});

/* 4PDA: запросы идут с cookie браузера, то есть от имени аккаунта, под которым вы вошли на 4pda.to.
   Пароль Tagwatch не видит и не хранит. Страницы форума в windows-1251. */
async function pdaText(url) {
  let r;
  try { r = await fetch(url, {credentials:'include', cache:'no-store'}); }
  catch (e) { throw new Error('нет связи с 4PDA или нет разрешения на доступ к 4pda.to'); }
  const html = new TextDecoder('windows-1251').decode(await r.arrayBuffer());
  return {status:r.status, html};
}

async function fetchItem(it, ctx) {
  if (it.kind === '4pda') return Tagwatch4PDA.check(it.topic, pdaText);
  const G = 'https://api.github.com/repos/' + it.repo;
  if (it.kind === 'ghpath') {
    const c = await api(G+'/commits?per_page=1&path='+encodeURIComponent(it.path), 1, ctx);
    if (!c.length) throw new Error('файл не найден');
    return {...commitInfo(c[0]), note:'последнее изменение '+it.path};
  }
  if (it.kind === 'gitea') {
    const r = await api('https://'+it.host+'/api/v1/repos/'+it.repo+'/releases?limit=1', 0, ctx);
    if (!r.length) throw new Error('релизов нет');
    return relInfo({...r[0], html_url:r[0].html_url||'https://'+it.host+'/'+it.repo+'/releases'});
  }
  const pre = it.pre || ctx.pre;
  try {
    let rel;
    if (pre || it.filter) {
      const list = await api(G+'/releases?per_page='+(it.filter?10:1), 1, ctx);
      rel = list.filter(r => pre || !r.prerelease).find(r => !it.filter || r.assets.some(a => new RegExp(it.filter,'i').test(a.name)));
    } else rel = await api(G+'/releases/latest', 1, ctx);
    if (rel) { const d = relInfo(rel); if (it.filter) d.assets = d.assets.filter(a => new RegExp(it.filter,'i').test(a.name)); return d; }
  } catch (e) { if (!e.nf) throw e; }
  const c = await api(G+'/commits?per_page=1', 1, ctx);
  return {...commitInfo(c[0]), note:'релизов нет, показан последний коммит'};
}

/* Избранное GitHub: добавляет в список репозитории со звёздами аккаунта (и убирает снятые, если включено). */
async function syncStars(ctx, force) {
  const {stars} = await get(['stars']);
  const o = TagwatchStars.norm(stars);
  if (!o.on && !force) return null;
  try {
    const repos = await TagwatchStars.fetchStarred(o, ctx.token, u => api(u, 1, ctx));
    const cur = await get(['items','data','seen']);
    const r = TagwatchStars.merge(cur.items, repos, o, parse, key);
    for (const it of r.removed) { delete cur.data[key(it)]; delete cur.seen[key(it)]; }
    /* описания избранных репозиториев приходят вместе со списком звёзд */
    const {desc} = await get(['desc']), now = Date.now();
    if (repos.desc) for (const it of r.items) if (it.kind === 'gh' && repos.desc[it.repo.toLowerCase()] != null) desc[key(it)] = {t: TagwatchDesc.clip(repos.desc[it.repo.toLowerCase()]), at: now};
    await set({desc});
    await set({items: r.items, data: cur.data, seen: cur.seen, stars: {...o, last: Date.now(), count: repos.length, error: ''}});
    return {added: r.added.map(key), removed: r.removed.length, count: repos.length};
  } catch (e) {
    await set({stars: {...o, last: Date.now(), error: e.message}});
    return {error: e.message};
  }
}

/* Краткие описания: догружаем те, которых нет или они старше 30 дней. */
async function syncDesc(list, ctx) {
  const {desc} = await get(['desc']);
  const n = await TagwatchDesc.fill(list, desc, key, (u, gh) => api(u, gh ? 1 : 0, ctx), {left: () => ctx.left, max: 30});
  if (n) await set({desc});
}
async function setDesc(k, text) {
  const {items} = await get(['items']);
  const it = items.find(i => key(i) === k); if (!it) return;
  const t = TagwatchDesc.clip(text);
  if (t) it.desc = t; else delete it.desc;
  await set({items});
}

/* Проверка. only: ключи, которые проверить (для только что добавленных), без пометки «новое». */
let running = null;
function checkAll(opts = {}) {
  if (running && !opts.only) return running;
  const p = doCheck(opts).finally(() => { if (running === p) running = null; });
  if (!opts.only) running = p;
  return p;
}
async function doCheck({only} = {}) {
  let st = await get(['items','token','pre']);
  const ctx = {token:st.token, pre:st.pre, left:null};
  if (!only) { const sr = await syncStars(ctx); if (sr && sr.added && sr.added.length) st = {...st, ...(await get(['items']))}; }
  const list = st.items.filter(i => i.kind !== 'link' && (!only || only.includes(key(i))));
  if (!only) await set({checking:Date.now()});
  const fresh = [], results = {};
  for (let i = 0; i < list.length; i += 6) {
    await Promise.all(list.slice(i, i+6).map(async it => {
      try { results[key(it)] = {ok:await fetchItem(it, ctx)}; } catch (e) { results[key(it)] = {err:e.message}; }
    }));
    /* Пишем порциями и поверх свежего состояния, чтобы не затереть отметки «просмотрено». */
    const cur = await get(['items','data','seen']); let titled = false;
    const alive = new Set(cur.items.map(key));
    for (const it of list.slice(i, i+6)) {
      const k = key(it), r = results[k]; if (!alive.has(k)) continue;
      const old = cur.data[k];
      if (r.ok) {
        const d = r.ok; d.checked = Date.now();
        if (!only && cur.seen[k] && cur.seen[k] !== d.tag) { d.isNew = true; if (!old || old.tag !== d.tag) fresh.push({label:label(it), tag:d.tag, k}); }
        else d.isNew = !!(old && old.isNew && old.tag === d.tag);
        if (!cur.seen[k] || only) cur.seen[k] = d.tag;
        cur.data[k] = d;
        if (it.kind === '4pda' && d.name) { const ci = cur.items.find(x => key(x) === k); if (ci && !ci.title) { ci.title = d.name; titled = true; } }
      } else cur.data[k] = {...(old||{}), error:r.err};
    }
    await set(titled ? {data:cur.data, seen:cur.seen, items:cur.items} : {data:cur.data, seen:cur.seen});
  }
  try { await syncDesc(list, ctx); } catch (e) { console.warn('Tagwatch: описания', e); }
  const errors = list.filter(it => results[key(it)].err).length;
  const out = {left:ctx.left};
  if (!only) Object.assign(out, {checking:0, last:Date.now(), lastResult: fresh.length ? 'Новое: '+fresh.slice(0,5).map(f=>f.label+' → '+f.tag).join(', ')+(fresh.length>5?' и ещё '+(fresh.length-5):'') : 'Нового нет'+(errors?', ошибок: '+errors:'')});
  await set(out);
  return {fresh, errors, checked:list.length};
}

function countNew(items, data) { return items.filter(i => data[key(i)]?.isNew).length; }

/* Сколько запросов уходит на одну проверку и какой интервал безопасен без токена. */
function limitInfo(items, every, hasToken) {
  const n = items.filter(i => i.kind !== 'link' && i.kind !== '4pda').length, one = Math.round(n*1.3), lim = hasToken ? 5000 : 60;
  const perHour = every ? Math.round(one*60/every) : 0;
  const safe = [1,5,15,30,60,180,360,720,1440].find(v => one*60/v <= 60) || 1440;
  return {n, one, lim, perHour, safe, tooOften: !!every && perHour > lim};
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate = s => s ? new Date(s).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}) : '';
function ago(s) { const d = Math.floor((Date.now() - new Date(s)) / 864e5); return d < 1 ? 'сегодня' : d === 1 ? 'вчера' : d + ' дн. назад'; }
const size = b => b > 1e6 ? (b/1e6).toFixed(1)+' МБ' : Math.round(b/1e3)+' КБ';

globalThis.SM = {pdaText,setDesc,syncDesc,DEF,PLAT,INTERVALS,parse,key,label,home,source,originOf,group,defaults,fromText,toText,get,set,classify,fetchItem,checkAll,syncStars,countNew,limitInfo,esc,fmtDate,ago,size};
})();
