/* Tagwatch: темы форума 4PDA — версия из шапки темы и файлы новой версии.
   Один код в расширении и Docker-версии (копии: extension/src/fourpda.js, docker/app/public/fourpda.js;
   раскладывает shared/sync.sh). Без DOM: работает и в service worker, и в Node.

   Как устроена тема 4PDA:
   - первое сообщение («шапка») содержит «Версия: 1.7.5» и «Последнее обновление программы в шапке: 24.11.2026»;
   - в разделе «Скачать:» у каждой версии ссылка на сообщение с файлами (view=findpost&p=ID),
     иногда файлы прикреплены прямо к шапке;
   - ссылка на файл /forum/dl/post/ID/имя открывает страницу с отсчётом, на ней настоящая ссылка
     index.php?act=attach&id=ID&dlsess=… (работает только для вошедшего пользователя).
   Страницы форума в кодировке windows-1251. */
(function (root) {
  const BASE = 'https://4pda.to/forum/index.php';
  const IMG = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;

  const topicUrl = id => BASE + '?showtopic=' + id;
  function parseUrl(s) {
    const m = String(s || '').match(/4pda\.(?:to|ru)\/forum\/index\.php\?(?:[^#\s]*&)?showtopic=(\d+)/i);
    return m ? m[1] : null;
  }

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ', apos: "'" };
  const unent = s => String(s).replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1));
    return ENT[e.toLowerCase()] ?? m;
  });
  const text = html => unent(String(html).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<br\s*\/?>|<\/(p|div|li|b|span|td|tr)>/gi, '\n').replace(/<[^>]+>/g, ''))
    .replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();

  /* Проверка «Кто здесь? / Один момент…» (Cloudflare) или страница входа. */
  function problem(html, status) {
    const h = String(html || '');
    if (status === 403 || status === 503 || /<title>\s*Один момент|cf-chl|challenge-platform/i.test(h)) return 'challenge';
    return '';
  }
  const loggedIn = html => /act=logout|Вошли как:/i.test(String(html || ''));

  /* HTML сообщения с id (без хвоста страницы). */
  function postHtml(html, id) {
    const h = String(html || '');
    const re = id ? new RegExp('id="post-' + id + '"') : /class="postcolor[^"]*"\s+id="post-\d+"|id="post-\d+"[^>]*class="postcolor/;
    const m = re.exec(h); if (!m) return '';
    const start = Math.max(0, h.lastIndexOf('<', m.index));
    const next = h.indexOf('data-post="', start + 20);
    return h.slice(start, next > 0 ? next : start + 300000);
  }

  function dlLinks(html) {
    const out = [], seen = new Set();
    for (const m of String(html).matchAll(/href="((?:https?:\/\/4pda\.(?:to|ru))?\/forum\/dl\/post\/(\d+)\/([^"?#]+))"/gi)) {
      let name; try { name = decodeURIComponent(m[3].replace(/\+/g, ' ')); } catch (e) { name = m[3]; }
      if (IMG.test(name) || seen.has(m[2])) continue;
      seen.add(m[2]);
      out.push({ name, url: 'https://4pda.to/forum/dl/post/' + m[2] + '/' + m[3], id: m[2] });
    }
    return out;
  }

  /* Шапка темы: название, версия, дата, где брать файлы. */
  function parseTopic(html) {
    const h = String(html || '');
    const title = unent(((h.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/\s*-\s*4PDA\s*$/i, '').trim());
    const first = postHtml(h);
    if (!first) throw new Error('не найдена шапка темы (тема закрыта или изменилась разметка 4PDA)');
    const t = text(first);
    const ver = (t.match(/Версия\s*(?:программы)?\s*:\s*([^\n]{1,60})/i) || [])[1];
    const dm = t.match(/Последнее обновление[^:\n]*:\s*(\d{1,2})\.(\d{1,2})\.(\d{2,4})/i);
    const date = dm ? new Date(Date.UTC(+(dm[3].length === 2 ? '20' + dm[3] : dm[3]), +dm[2] - 1, +dm[1], 12)).toISOString() : null;
    // раздел «Скачать»: первая ссылка на сообщение с файлами и прямые вложения
    // старые и бета-версии (спойлеры «Прошлые версии», «Beta») не берём
    const si = first.search(/Скачать\s*:?/i);
    let dlPart = si >= 0 ? first.slice(si) : '';
    const old = dlPart.search(/Прошлые верси|Предыдущие верси|Старые верси|Архив верси|Beta[- ]?верси|Бета[- ]?верси/i);
    if (old > 0) dlPart = dlPart.slice(0, old);
    const fp = dlPart.match(/view=findpost&(?:amp;)?p=(\d+)/), dp = dlPart.search(/\/forum\/dl\/post\/\d+\//);
    let post = null, direct = [];
    if (fp && (dp < 0 || fp.index < dp)) post = fp[1];
    else if (dp >= 0) direct = dlLinks(dlPart);
    if (!ver) throw new Error('в шапке темы не нашлась строка «Версия: …»');
    const v = ver.trim().split(/\s+/)[0].replace(/[А-Яа-яЁё].*$/, '');
    if (!v) throw new Error('в шапке темы не нашлась строка «Версия: …»');
    const dsc = (t.match(/Краткое описание\s*:?\s*\n?([^\n]{3,400})/i) || [])[1] || '';
    return { title, version: v.slice(0, 40), date, post, direct, desc: dsc.trim() };
  }

  /* Файлы из сообщения с новой версией. */
  const parsePost = (html, id) => dlLinks(postHtml(html, id));

  /* Настоящая ссылка на файл со страницы отсчёта. */
  function parseDlPage(html) {
    const m = String(html || '').match(/href="([^"]*act=attach&(?:amp;)?id=\d+&(?:amp;)?dlsess=[^"]+)"/i);
    if (!m) return null;
    const u = unent(m[1]);
    return /^https?:/.test(u) ? u : 'https://4pda.to/forum/' + u.replace(/^\/?(forum\/)?/, '');
  }

  /* Полная проверка темы. getText(url) → {status, html}. */
  async function check(id, getText) {
    const r = await getText(topicUrl(id));
    if (problem(r.html, r.status)) throw new Error('4PDA просит пройти проверку «Кто здесь?»: откройте 4pda.to в браузере и пройдите её');
    if (r.status === 404) throw new Error('тема 4PDA не найдена или скрыта');
    if (r.status >= 400) throw new Error('4PDA: ошибка ' + r.status);
    const t = parseTopic(r.html);
    const logged = loggedIn(r.html);
    let assets = t.direct;
    if (!assets.length && t.post && logged) {
      try {
        const p = await getText(BASE + '?showtopic=' + id + '&view=findpost&p=' + t.post);
        if (!problem(p.html, p.status)) assets = parsePost(p.html, t.post);
      } catch (e) { /* без файлов, но версия есть */ }
    }
    return {
      tag: t.version, name: t.title, desc: t.desc, date: t.date, url: topicUrl(id), assets: assets.map(a => ({ name: a.name, url: a.url })),
      note: logged ? (assets.length ? '' : 'файлы новой версии в теме не найдены') : 'вы не вошли в 4PDA: версия видна, а файлы скачиваются только после входа',
      fourpda: true,
    };
  }

  /* Ссылка на сам файл (через страницу отсчёта). */
  async function resolve(url, getText) {
    const r = await getText(url);
    if (problem(r.html, r.status)) throw new Error('4PDA просит пройти проверку «Кто здесь?»');
    if (/<title>[^<]*Вход/i.test(r.html) || !loggedIn(r.html) && !parseDlPage(r.html)) throw new Error('войдите в 4PDA, чтобы скачивать файлы');
    const u = parseDlPage(r.html);
    if (!u) throw new Error('4PDA просит капчу для скачивания: скачайте этот файл вручную');
    return u;
  }

  const api = { BASE, topicUrl, parseUrl, parseTopic, parsePost, parseDlPage, problem, loggedIn, check, resolve, text };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Tagwatch4PDA = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
