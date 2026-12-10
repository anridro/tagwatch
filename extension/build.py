"""Собирает две версии расширения из src/: для Chrome/Edge/Яндекс/Opera и для Firefox."""
import json, shutil, zipfile, pathlib, sys
ROOT = pathlib.Path(__file__).parent
SRC, OUT = ROOT / 'src', ROOT / 'build'
VERSION = '1.3.0'
base = {
  "manifest_version": 3,
  "name": "Tagwatch",
  "short_name": "Tagwatch",
  "version": VERSION,
  "description": "Следит за новыми версиями программ на GitHub, Gitea, Codeberg и форуме 4PDA: версия, дата, сборки, автоскачивание. Уведомления и счётчик на иконке.",
  "icons": {s: f"icons/{s}.png" for s in ("16", "32", "48", "128")},
  "action": {"default_popup": "popup.html", "default_title": "Tagwatch",
             "default_icon": {s: f"icons/{s}.png" for s in ("16", "32", "48")}},
  "options_ui": {"page": "app.html", "open_in_tab": True},
  "permissions": ["storage", "alarms", "notifications", "contextMenus", "activeTab", "downloads"],
  "host_permissions": ["https://api.github.com/*", "https://codeberg.org/*"],
  "optional_host_permissions": ["https://*/*"],
}
targets = {
  'chrome': {**base, "background": {"service_worker": "background.js"}, "minimum_chrome_version": "123"},
  'firefox': {**base, "background": {"scripts": ["stars.js", "fourpda.js", "desc.js", "core.js", "dl.js", "background.js"]},
              "browser_specific_settings": {"gecko": {"id": "tagwatch@extension", "strict_min_version": "140.0",
                                                      "data_collection_permissions": {"required": ["none"]}},
                                                      "gecko_android": {"strict_min_version": "142.0"}}},
}
dist = ROOT / 'dist'; dist.mkdir(exist_ok=True)
for name, man in targets.items():
    d = OUT / name
    shutil.rmtree(d, ignore_errors=True); shutil.copytree(SRC, d)
    (d / 'manifest.json').write_text(json.dumps(man, ensure_ascii=False, indent=2), encoding='utf-8')
    z = dist / f'tagwatch-{name}-{VERSION}.zip'
    with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as zf:
        for f in sorted(d.rglob('*')):
            if f.is_file(): zf.write(f, f.relative_to(d).as_posix())
    print(z, z.stat().st_size)
