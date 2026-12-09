/* Tagwatch: какие файлы релиза скачивать автоматически и куда класть.
   Один код в веб-странице, расширении и Docker-версии (копии: docs/index.html, extension/src/dl.js, docker/app/public/dl.js).

   Настройки (opts):
     on     — скачивать новые версии автоматически;
     plats  — платформы: Windows, macOS, Linux, Android, iOS, Другое (файлы без явной платформы);
     arch   — архитектуры через запятую (x64, arm64, arm32, x86, universal); пусто — любые.
              Файл без пометки архитектуры подходит всегда;
     mask   — регулярное выражение для имени файла (например \.apk$|\.exe$); пусто — любое;
     keep   — сколько последних версий хранить в папке программы (0 — все; только Docker).
   Раскладка: <папка>/<программа>/<версия>/<файл>. */
(function (root) {
  const PLATS = ['Windows', 'macOS', 'Linux', 'Android', 'iOS', 'Другое'];
  const PLAT = [
    ['Windows', n => /\.(exe|msi|msix|msixbundle|appx|appxbundle)$/.test(n) || /(^|[-_. ])(win|windows|win32|win64|winx64)([-_. 0-9]|$)/.test(n)],
    ['macOS', n => /\.(dmg|pkg)$/.test(n) || /(mac|macos|osx|darwin|apple)/.test(n)],
    ['Linux', n => /\.(deb|rpm|appimage|flatpak|snap|pkg\.tar\.zst)$/.test(n) || /linux/.test(n)],
    ['Android', n => /\.(apk|aab)$/.test(n) || /android/.test(n)],
    ['iOS', n => /\.ipa$/.test(n) || /(^|[-_. ])ios([-_. ]|$)/.test(n)],
  ];
  const ARCH = [['x64', /(x86[-_]?64|amd64|x64|win64)/], ['arm64', /(arm[-_]?64|aarch64|arm64v8)/], ['arm32', /(armv7|arm32|armeabi|armhf)/], ['x86', /(i[3-6]86|x86(?![-_]?64)|win32)/], ['universal', /universal/]];
  const SKIP = /\.(sha256|sha512|sha1|md5|sig|asc|blockmap|txt|json|yml|yaml|sum)$|checksums?|sha256sums/;
  const DEFAULTS = { on: false, plats: ['Windows', 'Android'], arch: '', mask: '', keep: 3 };

  function platformOf(name) {
    const n = name.toLowerCase();
    for (const [p, t] of PLAT) { if (p === 'Windows' && /darwin/.test(n) && !/\.(exe|msi)$/.test(n)) continue; if (t(n)) return p; }
    return 'Другое';
  }
  const archOf = name => ARCH.filter(([, r]) => r.test(name.toLowerCase())).map(([a]) => a);
  function norm(o) {
    o = Object.assign({}, DEFAULTS, o || {});
    o.plats = (Array.isArray(o.plats) ? o.plats : String(o.plats || '').split(/[,\s]+/)).filter(p => PLATS.includes(p));
    o.keep = Math.max(0, Math.floor(+o.keep || 0)); o.on = !!o.on;
    o.arch = String(o.arch || '').trim(); o.mask = String(o.mask || '').trim();
    return o;
  }
  /* Файлы релиза, подходящие под настройки. assets: [{name, url, size, id?}] */
  function pick(assets, opts) {
    const o = norm(opts), want = o.arch.toLowerCase().split(/[,\s]+/).filter(Boolean);
    let rx = null; if (o.mask) try { rx = new RegExp(o.mask, 'i'); } catch (e) { rx = /$^/; }
    return (assets || []).filter(a => {
      const n = String(a.name || ''); if (!n || SKIP.test(n.toLowerCase())) return false;
      if (!o.plats.includes(platformOf(n))) return false;
      if (want.length) { const has = archOf(n); if (has.length && !has.some(h => want.includes(h)) && !has.includes('universal')) return false; }
      return !rx || rx.test(n);
    });
  }
  const safe = s => String(s == null ? '' : s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 100) || '_';
  /* Относительный путь файла: программа/версия/файл */
  const relPath = (label, tag, name) => [safe(label), safe(tag), safe(name)];
  const api = { PLATS, DEFAULTS, norm, pick, platformOf, archOf, safe, relPath };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.TagwatchDL = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
