'use strict';
// Tagwatch для NAS: сервер без внешних зависимостей (только Node.js).
// Сам проверяет релизы по расписанию, хранит всё в DATA_DIR/state.json,
// отдаёт веб-интерфейс и шлёт уведомления (Telegram, ntfy, Gotify, webhook).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const env = process.env;
const PORT = +env.PORT || 8080;
const DATA_DIR = env.DATA_DIR || '/data';
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const DL_DIR = env.DOWNLOAD_DIR || '/downloads';
const DL = require('./public/dl.js');
const STARS = require('./public/stars.js');
const PDA = require('./public/fourpda.js');
const DESC = require('./public/desc.js');
const GH_API = (env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
const PUBLIC = path.join(__dirname, 'public');
const INTERVALS = [0, 1, 5, 15, 30, 60, 180, 360, 720, 1440, 2880, 4320, 10080];
const log = (...a) => console.log(new Date().toISOString(), ...a);

/* ---------- права: под root готовим /data и сбрасываем привилегии до PUID:PGID ---------- */
function dropPrivileges() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (typeof process.getuid !== 'function' || process.getuid() !== 0) return;
  const uid = env.PUID != null && env.PUID !== '' ? +env.PUID : 1000;
  const gid = env.PGID != null && env.PGID !== '' ? +env.PGID : uid;
  if (uid === 0) return; // PUID=0: осознанно работаем под root
  try {
    for (const f of [DATA_DIR, ...fs.readdirSync(DATA_DIR).map(n => path.join(DATA_DIR, n))]) {
      try { fs.chownSync(f, uid, gid); } catch (e) { /* например, сетевой том без chown */ }
    }
    // папка загрузок: только её корень, содержимое не трогаем (там могут быть чужие файлы)
    try { fs.mkdirSync(DL_DIR, { recursive: true }); if (fs.statSync(DL_DIR).uid === 0) fs.chownSync(DL_DIR, uid, gid); } catch (e) { }
    process.setgid(gid); process.setuid(uid);
    log(`работаю от пользователя ${uid}:${gid}`);
  } catch (e) { log('не удалось сменить пользователя, остаюсь root:', e.message); }
}
dropPrivileges();

/* ---------- список по умолчанию (как в tagwatch.html) ---------- */
const DEF = {
  'Программы': ['ImranR98/Obtainium', 'JunkFood02/Seal', 'yt-dlp/yt-dlp', 'localsend/localsend', 'obsproject/obs-studio', 'AdguardTeam/AdGuardHome'],
  'Примеры других источников': ['https://codeberg.org/forgejo/forgejo/releases', 'https://github.com/github/gitignore/blob/main/Node.gitignore']
};

/* Любую ссылку превращаем в запись: gh, ghpath, gitea, link */
function parse(raw, group) {
  const s = String(raw || '').trim(); if (!s) return null;
  const ob = s.match(/obtainium:\/\/(?:app|add)\/(.+)$/);
  if (ob) {
    try {
      const j = JSON.parse(decodeURIComponent(ob[1]));
      const st = typeof j.additionalSettings === 'string' ? JSON.parse(j.additionalSettings) : (j.additionalSettings || {});
      const it = parse(j.url, group);
      if (it) { it.pre = !!st.includePrereleases; if (st.apkFilterRegEx) it.filter = st.apkFilterRegEx; if (j.name) it.title = j.name; it.via = 'Obtainium'; it.src = s; }
      return it;
    } catch (e) { return null; }
  }
  const tp = PDA.parseUrl(s);
  if (tp) return { kind: '4pda', topic: tp, url: PDA.topicUrl(tp), group, src: s };
  let m = s.match(/raw\.githubusercontent\.com\/([^\/]+)\/([^\/]+)\/([^\/]+)\/(.+)$/);
  if (m) return { kind: 'ghpath', repo: m[1] + '/' + m[2], path: m[4], url: 'https://github.com/' + m[1] + '/' + m[2] + '/blob/' + m[3] + '/' + m[4], group };
  m = s.match(/github\.com\/([^\/\s]+)\/([^\/\s#?]+)\/(?:blob|tree)\/[^\/]+\/([^#?]+)/);
  if (m) return { kind: 'ghpath', repo: m[1] + '/' + m[2], path: m[3].replace(/\/$/, ''), url: s, group };
  m = s.match(/github\.com\/([^\/\s]+)\/([^\/\s#?]+)/) || s.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (m) return { kind: 'gh', repo: m[1] + '/' + m[2].replace(/\.git$/, ''), group };
  m = s.match(/^https?:\/\/(git\.[^\/]+|gitea\.[^\/]+|codeberg\.org)\/([^\/\s]+)\/([^\/\s#?]+)/);
  if (m) return { kind: 'gitea', host: m[1], repo: m[2] + '/' + m[3], group };
  if (/^https?:\/\//.test(s)) return { kind: 'link', url: s, group };
  return null;
}
const key = it => it.kind + ':' + (it.host || '') + (it.repo || it.url) + (it.path ? '/' + it.path : '');
const label = it => it.title || (it.kind === '4pda' ? '4PDA: тема ' + it.topic : it.kind === 'ghpath' ? it.repo + ' / ' + it.path.split('/').pop() : it.repo || it.url);
const home = it => it.kind === 'ghpath' ? it.url : it.kind === 'gitea' ? 'https://' + it.host + '/' + it.repo + '/releases' : it.kind === 'gh' ? 'https://github.com/' + it.repo + '/releases' : it.url;
const IO = require('./public/io.js')(parse, key);
function defaults() { const out = []; for (const g in DEF) for (const s of DEF[g]) { const it = parse(s, g); if (it && !out.some(o => key(o) === key(it))) out.push(it); } return out; }

/* ---------- состояние в томе ---------- */
const envBool = v => /^(1|true|yes|on|да)$/i.test(String(v || '').trim());
function envInterval() {
  const raw = String(env.CHECK_INTERVAL || '').trim().toLowerCase();
  if (!raw) return 360;
  const m = raw.match(/^(\d+(?:\.\d+)?)\s*(m|min|h|d)?$/);
  if (!m) return 360;
  const n = +m[1] * ({ h: 60, d: 1440 }[m[2]] || 1);
  return Math.max(0, Math.round(n));
}
let S = {
  items: null, seen: {}, data: {}, desc: {}, last: 0, left: null, lastResult: '',
  settings: { every: envInterval(), pre: envBool(env.INCLUDE_PRERELEASE), token: '', notify: {},
    stars: STARS.norm({ on: !!env.GITHUB_STARS_USER, user: env.GITHUB_STARS_USER || '', remove: envBool(env.GITHUB_STARS_REMOVE) }),
    dl: DL.norm({ on: envBool(env.DOWNLOAD_ENABLED), plats: env.DOWNLOAD_PLATFORMS || DL.DEFAULTS.plats, arch: env.DOWNLOAD_ARCH || '', mask: env.DOWNLOAD_MASK || '', keep: env.DOWNLOAD_KEEP != null && env.DOWNLOAD_KEEP !== '' ? +env.DOWNLOAD_KEEP : 3 }) },
};
try {
  const loaded = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  S = { ...S, ...loaded, settings: { ...S.settings, ...(loaded.settings || {}), notify: { ...(loaded.settings || {}).notify }, dl: DL.norm({ ...S.settings.dl, ...((loaded.settings || {}).dl || {}) }), stars: STARS.norm({ ...S.settings.stars, ...((loaded.settings || {}).stars || {}) }) } };
  log(`состояние загружено: ${(S.items || []).length} записей`);
} catch (e) { if (e.code !== 'ENOENT') log('state.json не прочитан, начинаю заново:', e.message); }
if (!Array.isArray(S.items)) {
  // Можно положить свой список в /data/list.txt (по ссылке в строке, «# Группа» начинает группу)
  const lf = ['list.txt', 'list.json'].map(f => path.join(DATA_DIR, f)).find(f => fs.existsSync(f));
  if (lf) { S.items = importText(fs.readFileSync(lf, 'utf8'), 'Мои'); log(`список взят из ${path.basename(lf)}: ${S.items.length}`); }
  else S.items = defaults();
}
let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { const tmp = STATE_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(S, null, 1)); fs.renameSync(tmp, STATE_FILE); }
    catch (e) { log('ОШИБКА записи state.json (проверьте права на папку /data):', e.message); }
  }, 300);
}
persist();
function importText(text, group) { return IO.fromAny(text, group); }

/* ---------- эффективные настройки: из интерфейса, иначе из переменных окружения ---------- */
const NOTIFY_FIELDS = {
  tgToken: 'TELEGRAM_BOT_TOKEN', tgChat: 'TELEGRAM_CHAT_ID',
  ntfyUrl: 'NTFY_URL', ntfyToken: 'NTFY_TOKEN',
  gotifyUrl: 'GOTIFY_URL', gotifyToken: 'GOTIFY_TOKEN',
  webhook: 'WEBHOOK_URL',
};
const SECRET = new Set(['tgToken', 'ntfyToken', 'gotifyToken']);
const tokenNow = () => S.settings.token || env.GITHUB_TOKEN || '';
const nf = k => (S.settings.notify[k] ?? '') !== '' ? S.settings.notify[k] : (env[NOTIFY_FIELDS[k]] || '');

/* ---------- запросы ---------- */
async function api(url, gh) {
  const h = { 'User-Agent': 'tagwatch-docker' };
  if (gh) { h.Accept = 'application/vnd.github+json'; const t = tokenNow(); if (t) h.Authorization = 'Bearer ' + t; }
  let r;
  try { r = await fetch(url, { headers: h, signal: AbortSignal.timeout(25000) }); }
  catch (e) { throw new Error('нет связи с ' + new URL(url).host + ' (' + (e.cause?.code || e.name) + ')'); }
  if (gh) { const left = r.headers.get('x-ratelimit-remaining'); if (left != null) S.left = +left; }
  if (r.status === 404) { const e = new Error('не найдено'); e.nf = 1; throw e; }
  if (r.status === 401) throw new Error('GitHub отклонил токен (401): проверьте или удалите его');
  if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? 'превышен лимит запросов GitHub, добавьте токен или подождите' : 'ошибка ' + r.status);
  return r.json();
}
const commitInfo = c => ({ tag: c.sha.slice(0, 7), name: (c.commit.message || '').split('\n')[0], date: c.commit.committer.date, url: c.html_url, commit: true });
const relInfo = rel => ({ tag: rel.tag_name, name: rel.name, date: rel.published_at || rel.created_at, url: rel.html_url, pre: rel.prerelease, assets: (rel.assets || []).map(a => ({ name: a.name, url: a.browser_download_url, size: a.size })) });
function rx(s) { try { return new RegExp(s, 'i'); } catch (e) { return /.*/; } }
/* 4PDA: сервер ходит на форум с cookie, которые вы скопировали из своего браузера (FOURPDA_COOKIE)
   и с тем же User-Agent (FOURPDA_UA). Без них 4PDA обычно отвечает проверкой «Кто здесь?». */
const pdaHeaders = () => {
  const h = { 'User-Agent': env.FOURPDA_UA || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' };
  if (env.FOURPDA_COOKIE) h.Cookie = env.FOURPDA_COOKIE;
  return h;
};
async function pdaText(url) {
  let r;
  try { r = await fetch(url, { headers: pdaHeaders(), signal: AbortSignal.timeout(25000) }); }
  catch (e) { throw new Error('нет связи с 4pda.to (' + (e.cause?.code || e.name) + ')'); }
  return { status: r.status, html: new TextDecoder('windows-1251').decode(await r.arrayBuffer()) };
}
async function fetchItem(it) {
  if (it.kind === '4pda') {
    try { return await PDA.check(it.topic, pdaText); }
    catch (e) { if (/Кто здесь/.test(e.message) && !env.FOURPDA_COOKIE) throw new Error('4PDA не пускает сервер без проверки браузера: следите за этой темой в расширении Tagwatch или задайте FOURPDA_COOKIE и FOURPDA_UA (см. README)'); throw e; }
  }
  const G = GH_API + '/repos/' + it.repo;
  if (it.kind === 'ghpath') {
    const c = await api(G + '/commits?per_page=1&path=' + encodeURIComponent(it.path), 1);
    if (!c.length) throw new Error('файл не найден');
    return { ...commitInfo(c[0]), note: 'последнее изменение ' + it.path };
  }
  if (it.kind === 'gitea') {
    const r = await api('https://' + it.host + '/api/v1/repos/' + it.repo + '/releases?limit=1');
    if (!r.length) throw new Error('релизов нет');
    return relInfo({ ...r[0], html_url: r[0].html_url || 'https://' + it.host + '/' + it.repo + '/releases' });
  }
  const pre = it.pre || S.settings.pre;
  try {
    let rel;
    if (pre || it.filter) {
      const list = await api(G + '/releases?per_page=' + (it.filter ? 10 : 1), 1);
      rel = list.filter(r => pre || !r.prerelease).find(r => !it.filter || r.assets.some(a => rx(it.filter).test(a.name)));
    } else rel = await api(G + '/releases/latest', 1);
    if (rel) { const d = relInfo(rel); if (it.filter) d.assets = d.assets.filter(a => rx(it.filter).test(a.name)); return d; }
  } catch (e) { if (!e.nf) throw e; }
  const c = await api(G + '/commits?per_page=1', 1);
  return { ...commitInfo(c[0]), note: 'релизов нет, показан последний коммит' };
}

/* ---------- избранное GitHub ---------- */
async function syncStars(force) {
  const o = STARS.norm(S.settings.stars);
  if (!o.on && !force) return null;
  try {
    const repos = await STARS.fetchStarred(o, tokenNow(), u => api(u, 1), GH_API);
    const r = STARS.merge(S.items, repos, o, parse, key);
    for (const it of r.removed) { delete S.data[key(it)]; delete S.seen[key(it)]; delete S.desc[key(it)]; }
    S.items = r.items;
    if (repos.desc) for (const it of S.items) if (it.kind === 'gh' && repos.desc[it.repo.toLowerCase()] != null) S.desc[key(it)] = { t: DESC.clip(repos.desc[it.repo.toLowerCase()]), at: Date.now() };
    S.settings.stars = { ...o, last: Date.now(), count: repos.length, error: '' };
    if (r.added.length || r.removed.length) log(`избранное GitHub: добавлено ${r.added.length}, убрано ${r.removed.length}`);
    persist();
    return { added: r.added.length, removed: r.removed.length, count: repos.length };
  } catch (e) {
    S.settings.stars = { ...o, last: Date.now(), error: e.message };
    log('избранное GitHub: ошибка', e.message); persist();
    return { error: e.message };
  }
}

/* ---------- проверка ---------- */
let running = null, progress = null;
function checkAll(reason) {
  if (running) return running;
  running = (async () => {
    await syncStars();
    const list = S.items.filter(i => i.kind !== 'link');
    progress = { done: 0, total: list.length };
    log(`проверка (${reason}): ${list.length} источников`);
    const fresh = [];
    for (let i = 0; i < list.length; i += 6) await Promise.all(list.slice(i, i + 6).map(async it => {
      const k = key(it);
      try {
        const d = await fetchItem(it); const old = S.data[k]; d.checked = Date.now();
        if (S.seen[k] && S.seen[k] !== d.tag) { d.isNew = true; if (!old || old.tag !== d.tag) fresh.push({ it, d }); }
        else d.isNew = !!(old && old.isNew && old.tag === d.tag);
        if (!S.seen[k]) { S.seen[k] = d.tag; d.isNew = false; }
        S.data[k] = d;
        if (it.kind === '4pda' && d.name && !it.title) it.title = d.name;
      } catch (e) { S.data[k] = { ...(S.data[k] || {}), error: e.message, checked: Date.now() }; }
      progress.done++;
    }));
    try { const n = await DESC.fill(list, S.desc, key, (u, gh) => api(u, gh ? 1 : 0), { left: () => S.left, ghApi: GH_API, max: 30 }); if (n) log(`описания: загружено ${n}`); }
    catch (e) { log('описания: ошибка', e.message); }
    const errs = list.filter(it => S.data[key(it)]?.error).length;
    S.last = Date.now();
    const names = fresh.map(f => label(f.it) + ' → ' + f.d.tag);
    S.lastResult = (fresh.length ? 'Новое: ' + (names.length > 5 ? names.length + ' (' + names.slice(0, 4).join(', ') + ' и ещё ' + (names.length - 4) + ')' : names.join(', ')) : 'Нового нет') + (errs ? `. Ошибок: ${errs}` : '');
    log('готово.', S.lastResult, S.left != null ? `Осталось запросов GitHub: ${S.left}` : '');
    persist();
    if (fresh.length && S.settings.dl.on) await downloadFresh(fresh);
    if (fresh.length) await notifyAll(fresh);
  })().finally(() => { running = null; progress = null; schedule(); });
  return running;
}

/* ---------- автоскачивание новых версий в DL_DIR/<программа>/<версия>/ ---------- */
let dlRunning = 0;
async function downloadFile(url, dest, headers) {
  const tmp = dest + '.part';
  const h = headers || { 'User-Agent': 'tagwatch' };
  const r = await fetch(url, { headers: h, redirect: 'follow' });
  if (!r.ok || !r.body) throw new Error('ошибка ' + r.status);
  const { Readable } = require('node:stream'); const { pipeline } = require('node:stream/promises');
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(tmp));
  fs.renameSync(tmp, dest);
}
function prune(dir, keep) {
  if (!keep) return;
  let vs = []; try { vs = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => ({ n: e.name, t: fs.statSync(path.join(dir, e.name)).mtimeMs })); } catch (e) { return; }
  vs.sort((a, b) => b.t - a.t);
  for (const v of vs.slice(keep)) { try { fs.rmSync(path.join(dir, v.n), { recursive: true, force: true }); log(`загрузки: удалена старая версия ${path.basename(dir)}/${v.n}`); } catch (e) { } }
}
/* Скачивает подходящие файлы версии d программы it. Возвращает число скачанных файлов. */
async function downloadItem(it, d, opts) {
  const o = DL.norm(opts || S.settings.dl);
  const files = DL.pick(d.assets, o); if (!files.length) return 0;
  const [prog, ver] = DL.relPath(label(it), d.tag, '');
  const dir = path.join(DL_DIR, prog, ver); fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const a of files) {
    const dest = path.join(dir, DL.safe(a.name));
    if (fs.existsSync(dest) && (!a.size || fs.statSync(dest).size === a.size)) continue;
    try {
      if (it.kind === '4pda') await downloadFile(await PDA.resolve(a.url, pdaText), dest, pdaHeaders());
      else await downloadFile(a.url, dest);
      n++; log(`загрузки: ${prog}/${ver}/${a.name}`); }
    catch (e) { log(`загрузки: не удалось скачать ${a.name}: ${e.message}`); try { fs.rmSync(dest + '.part', { force: true }); } catch (x) { } }
  }
  const k = key(it); if (S.data[k]) S.data[k].downloaded = { tag: d.tag, files: files.map(f => f.name), at: Date.now() };
  prune(path.join(DL_DIR, prog), o.keep); persist();
  return n;
}
async function downloadFresh(fresh) {
  dlRunning++;
  try { for (const { it, d } of fresh) if (!d.commit && d.assets) { const n = await downloadItem(it, d); if (n) d.dlCount = n; } }
  finally { dlRunning--; }
}

/* ---------- расписание ---------- */
let timer = null, nextAt = 0;
function schedule() {
  clearTimeout(timer); nextAt = 0;
  const m = +S.settings.every; if (!m) return;
  nextAt = Math.max(Date.now() + 5000, (S.last || 0) + m * 60000);
  // setTimeout не любит задержки больше ~24,8 суток; будим не реже раза в час
  timer = setTimeout(() => Date.now() >= nextAt - 1000 ? checkAll('по расписанию') : schedule(), Math.min(nextAt - Date.now(), 3600000));
}

/* ---------- уведомления ---------- */
function message(fresh) {
  const title = fresh.length === 1 ? 'Новая версия: ' + label(fresh[0].it) : 'Новые версии: ' + fresh.length;
  const lines = fresh.map(({ it, d }) => `• ${label(it)} → ${d.commit ? 'коммит ' + d.tag : d.tag}${d.dlCount ? ` (скачано файлов: ${d.dlCount})` : ''}\n  ${d.url || home(it)}`);
  return { title, text: lines.join('\n'), items: fresh.map(({ it, d }) => ({ name: label(it), group: it.group || '', version: d.tag, commit: !!d.commit, prerelease: !!d.pre, date: d.date, url: d.url || home(it) })) };
}
async function post(url, body, headers = {}) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'tagwatch-docker', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 200));
}
async function notifyAll(fresh) {
  const { title, text, items } = message(fresh);
  const jobs = [];
  if (nf('tgToken') && nf('tgChat')) jobs.push(['Telegram', () => post('https://api.telegram.org/bot' + nf('tgToken') + '/sendMessage', { chat_id: nf('tgChat'), text: (title + '\n\n' + text).slice(0, 4000), disable_web_page_preview: true })]);
  if (nf('ntfyUrl')) jobs.push(['ntfy', () => {
    const u = new URL(nf('ntfyUrl')); const parts = u.pathname.split('/').filter(Boolean); const topic = parts.pop();
    u.pathname = '/' + parts.join('/');
    return post(u.toString().replace(/\/$/, ''), { topic, title, message: text, tags: ['package'], click: items[0]?.url }, nf('ntfyToken') ? { Authorization: 'Bearer ' + nf('ntfyToken') } : {});
  }]);
  if (nf('gotifyUrl') && nf('gotifyToken')) jobs.push(['Gotify', () => post(nf('gotifyUrl').replace(/\/$/, '') + '/message', { title, message: text, priority: 5 }, { 'X-Gotify-Key': nf('gotifyToken') })]);
  if (nf('webhook')) jobs.push(['webhook', () => post(nf('webhook'), { title, text: title + '\n' + text, content: (title + '\n' + text).slice(0, 1900), items })]);
  const res = [];
  for (const [name, fn] of jobs) {
    try { await fn(); res.push(name + ': отправлено'); }
    catch (e) { res.push(name + ': ошибка ' + (e.cause?.code || e.message)); log('уведомление', name, 'не отправлено:', e.cause?.code || e.message); }
  }
  return res;
}

/* ---------- HTTP ---------- */
function publicState() {
  const n = {}; for (const k in NOTIFY_FIELDS) {
    const own = (S.settings.notify[k] ?? '') !== '', envv = !!env[NOTIFY_FIELDS[k]];
    n[k] = SECRET.has(k) ? { set: own || envv, env: !own && envv } : { value: own ? S.settings.notify[k] : '', env: envv ? env[NOTIFY_FIELDS[k]] : '' };
  }
  return {
    items: S.items.map((it, i) => ({ ...it, i, k: key(it), label: label(it), home: home(it), descText: DESC.text(it, S.data[key(it)], S.desc, key) })),
    data: S.data, last: S.last, left: S.left, lastResult: S.lastResult, nextAt, running: progress,
    downloading: dlRunning > 0, dlDir: DL_DIR,
    settings: { dl: S.settings.dl, stars: S.settings.stars, every: S.settings.every, pre: S.settings.pre, token: S.settings.token ? 'ui' : env.GITHUB_TOKEN ? 'env' : '', notify: n },
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}
const AUTH_USER = env.AUTH_USER || '', AUTH_PASSWORD = env.AUTH_PASSWORD || '';
function authed(req) {
  if (!AUTH_PASSWORD) return true;
  const m = (req.headers.authorization || '').match(/^Basic (.+)$/); if (!m) return false;
  const [u, ...p] = Buffer.from(m[1], 'base64').toString().split(':');
  const eq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  return eq(u, AUTH_USER || 'admin') & eq(p.join(':'), AUTH_PASSWORD);
}
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((ok, bad) => {
    let b = ''; req.on('data', c => { b += c; if (b.length > 2e6) { bad(new Error('слишком большой запрос')); req.destroy(); } });
    req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { bad(new Error('неверный JSON')); } });
  });
}
const routes = {
  'GET /healthz': () => ({ ok: true }),
  'GET /api/state': () => publicState(),
  'POST /api/check': () => { checkAll('вручную'); return publicState(); },
  'POST /api/items': async b => {
    const g = String(b.group || 'Мои').trim() || 'Мои';
    const added = importText(String(b.text || ''), g).filter(it => !S.items.some(o => key(o) === key(it)));
    added.forEach((it, n) => { it.added = Date.now() + n; });
    S.items.unshift(...added); persist();
    for (const it of added) if (it.kind !== 'link') {
      try { const d = await fetchItem(it); d.checked = Date.now(); S.data[key(it)] = d; S.seen[key(it)] = d.tag; }
      catch (e) { S.data[key(it)] = { error: e.message }; }
    }
    persist(); return { added: added.length, ...publicState() };
  },
  'POST /api/download': async b => {
    const it = S.items.find(x => key(x) === b.k), d = it && S.data[b.k];
    if (!d || !d.assets || d.commit) throw new Error('у этой записи нет файлов релиза');
    dlRunning++;
    try { const n = await downloadItem(it, d); const all = DL.pick(d.assets, S.settings.dl).length;
      return { result: all ? `Скачано файлов: ${n}` + (all > n ? `, уже были: ${all - n}` : '') + `. Папка: ${path.join(DL_DIR, DL.relPath(label(it), d.tag, '')[0], DL.relPath(label(it), d.tag, '')[1])}` : 'Нет файлов под выбранные платформы, архитектуры и маску.', ...publicState() }; }
    finally { dlRunning--; }
  },
  'POST /api/delete': b => {
    const i = S.items.findIndex(it => key(it) === b.k);
    if (i >= 0) { S.items.splice(i, 1); delete S.data[b.k]; delete S.seen[b.k]; delete S.desc[b.k]; persist(); }
    return publicState();
  },
  'POST /api/desc': b => {
    const it = S.items.find(x => key(x) === b.k); if (!it) throw new Error('запись не найдена');
    const t = DESC.clip(b.text); if (t) it.desc = t; else delete it.desc;
    persist(); return publicState();
  },
  'POST /api/ack': b => {
    for (const k of b.all ? Object.keys(S.data) : [b.k]) if (S.data[k]) { S.data[k].isNew = false; if (S.data[k].tag) S.seen[k] = S.data[k].tag; }
    persist(); return publicState();
  },
  'POST /api/settings': b => {
    if (b.every != null && INTERVALS.includes(+b.every)) S.settings.every = +b.every;
    if (b.pre != null) S.settings.pre = !!b.pre;
    if (typeof b.token === 'string') S.settings.token = b.token.trim();
    if (b.dl && typeof b.dl === 'object') S.settings.dl = DL.norm({ ...S.settings.dl, ...b.dl });
    if (b.stars && typeof b.stars === 'object') S.settings.stars = STARS.norm({ ...S.settings.stars, ...b.stars });
    if (b.notify) for (const k in NOTIFY_FIELDS) if (typeof b.notify[k] === 'string') S.settings.notify[k] = b.notify[k].trim();
    persist(); schedule(); return publicState();
  },
  'POST /api/stars': async () => {
    const r = await syncStars(true);
    if (r && !r.error && r.added) checkAll('избранное GitHub');
    return { result: r.error ? 'Ошибка: ' + r.error : `В избранном ${r.count}, добавлено ${r.added}` + (r.removed ? `, убрано ${r.removed}` : ''), ...publicState() };
  },
  'POST /api/test-notify': async () => {
    const res = await notifyAll([{ it: { title: 'Tagwatch (тест)' }, d: { tag: 'v1.0', url: 'https://github.com/' } }]);
    return { result: res.length ? res.join('; ') : 'Ни один канал уведомлений не настроен.' };
  },
  'POST /api/import': b => {
    const incoming = IO.fromAny(String(b.text || ''), String(b.group || 'Мои').trim() || 'Мои');
    if (!incoming.length) throw new Error('в тексте не нашлось ссылок');
    const r = IO.merge(S.items, incoming, b.mode === 'replace' ? 'replace' : 'merge');
    S.items = r.items;
    if (b.mode === 'replace') { const keep = new Set(S.items.map(key)); for (const k in S.data) if (!keep.has(k)) delete S.data[k]; for (const k in S.seen) if (!keep.has(k)) delete S.seen[k]; }
    persist(); log(`импорт (${b.mode === 'replace' ? 'замена' : 'без дублей'}): добавлено ${r.added}, пропущено ${r.skipped}`);
    const fresh = S.items.filter(it => it.kind !== 'link' && !S.data[key(it)]);
    if (fresh.length) checkAll('после импорта');
    return { added: r.added, skipped: r.skipped, total: incoming.length, ...publicState() };
  },
  // ?format=txt|json&groups=Группа1,Группа2 (без groups: весь список)
  'GET /api/export': q => {
    const groups = q.groups ? String(q.groups).split(',').map(s => s.trim()).filter(Boolean) : null;
    const json = q.format === 'json';
    return { raw: json ? IO.toJSON(S.items, groups) : IO.toText(S.items, groups), type: json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', file: IO.fileName(json ? 'json' : 'txt') };
  },
};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/healthz' && !authed(req)) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Tagwatch", charset="UTF-8"' }); return res.end('Нужен вход');
  }
  const r = routes[req.method + ' ' + url.pathname];
  if (r) {
    try {
      // защита от CSRF: изменяющие запросы только из нашего же интерфейса
      if (req.method === 'POST' && req.headers['x-tagwatch'] !== '1') return send(res, 403, { error: 'запрос не из интерфейса' });
      const out = await r(req.method === 'POST' ? await readBody(req) : Object.fromEntries(url.searchParams));
      if (out && out.raw != null) { res.setHeader('Content-Disposition', `attachment; filename="${out.file}"`); return send(res, 200, out.raw, out.type); }
      return typeof out === 'string' ? send(res, 200, out, 'text/plain; charset=utf-8') : send(res, 200, out);
    } catch (e) { return send(res, 400, { error: e.message }); }
  }
  if (req.method !== 'GET') return send(res, 405, { error: 'метод не поддерживается' });
  const f = path.join(PUBLIC, path.normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[\/\\])+/, ''));
  if (!f.startsWith(PUBLIC)) return send(res, 404, 'нет', 'text/plain');
  fs.readFile(f, (e, buf) => e ? send(res, 404, 'Не найдено', 'text/plain; charset=utf-8') : send(res, 200, buf, MIME[path.extname(f)] || 'application/octet-stream'));
});
server.listen(PORT, () => {
  log(`Tagwatch слушает порт ${PORT}, данные в ${DATA_DIR}, интервал ${S.settings.every} мин, токен GitHub: ${tokenNow() ? 'есть' : 'нет'}, вход по паролю: ${AUTH_PASSWORD ? 'да' : 'нет'}`);
  const m = +S.settings.every;
  if (m && Date.now() - (S.last || 0) > Math.min(m, 30) * 60000) checkAll('при запуске'); else schedule();
});
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => {
  log('остановка'); clearTimeout(saveTimer);
  try { fs.writeFileSync(STATE_FILE, JSON.stringify(S, null, 1)); } catch (e) { }
  process.exit(0);
});
