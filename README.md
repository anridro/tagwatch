# Софтмонитор

Следит за выходом новых версий программ на GitHub (а также Gitea и Codeberg): показывает версию, дату релиза и для каких платформ есть сборки (Windows, macOS, Linux, Android и т. д.), отмечает новое и может присылать уведомления.

Три варианта, выбирайте удобный:

| Вариант | Для кого | Где |
|---|---|---|
| **Веб-страница** | попробовать без установки | [открыть онлайн](https://anridro.github.io/softmonitor/) или скачать [`docs/index.html`](docs/index.html) и открыть в браузере |
| **Расширение для браузера** | проверка в фоне, уведомления, счётчик на значке | Chrome / Edge / Яндекс / Opera и Firefox, архивы в [Releases](../../releases/latest) |
| **Docker для NAS / сервера** | работает круглосуточно, уведомления в Telegram, ntfy, Gotify, webhook | `ghcr.io/anridro/softmonitor:latest` или tar-образ в [Releases](../../releases/latest) |

Всё работает только у вас: список ссылок и настройки хранятся в браузере или в папке `data` контейнера, никаких серверов автора нет. Запросы идут напрямую к API GitHub/Gitea.

## Что можно отслеживать

- репозиторий GitHub: `owner/repo` или ссылка на него → последний релиз и его файлы;
- репозиторий без релизов → последний коммит;
- конкретный файл или папку в репозитории (ссылка `.../blob/...`) → последнее изменение;
- релизы Gitea / Codeberg (ссылка `https://сервер/owner/repo/releases`);
- ссылки Obtainium (`obtainium://app/...`) с фильтром APK и pre-release;
- любые другие сайты, как закладки.

## Сортировка и вид

- Сортировка кнопками: по дате добавления, по дате обновления (выхода последней версии) и по алфавиту. Повторное нажатие меняет направление (↑ / ↓).
- Показ по вашим группам или «островами» по платформам: Android, Windows, Linux, macOS и «Разное» (без явной платформы, коммиты, закладки). Программа со сборками под несколько систем видна в каждом своём острове.

## Импорт и экспорт

Во всех трёх версиях есть панель «Импорт и экспорт»:

- экспорт всего списка или отмеченных групп: текстом (скопировать или `.txt`) или в `.json`;
- импорт пачкой из вставленного текста или файлов (можно несколько сразу), с объединением без дублей или заменой всего списка;
- понимает текстовый список, JSON Софтмонитора, резервную копию Obtainium (Настройки → Экспорт) и ссылки `obtainium://`.

Текстовый формат: по ссылке в строке, строка `# Название` начинает группу.

```
# Android
ImranR98/Obtainium
https://github.com/JunkFood02/Seal
# Сервер
https://github.com/AdguardTeam/AdGuardHome
https://codeberg.org/forgejo/forgejo/releases
```

JSON: `{"app":"softmonitor","version":1,"groups":{"Android":["https://github.com/ImranR98/Obtainium", …]}}`. Токен и настройки в экспорт не попадают. Файл, выгруженный из одной версии, подходит для любой другой; в Docker его можно положить в `data/list.txt` или `data/list.json` перед первым запуском.

## Токен GitHub (по желанию)

Без токена GitHub даёт 60 запросов в час с одного IP. Если ссылок много, создайте [fine-grained токен](https://github.com/settings/personal-access-tokens/new) с доступом «Public repositories (read-only)», без каких-либо прав, и вставьте его в настройках. Лимит станет 5000 в час. Токен хранится только у вас.

## Веб-страница

Откройте https://anridro.github.io/softmonitor/ или сохраните [`docs/index.html`](docs/index.html) и откройте файл в любом браузере. Проверка идёт, пока страница открыта.

## Расширение

Скачайте архив для своего браузера из [последнего релиза](../../releases/latest):

- `softmonitor-chrome-*.zip`: Chrome, Edge, Яндекс Браузер, Opera, Brave, Vivaldi;
- `softmonitor-firefox-*.zip`: Firefox 140+.

**Chrome и похожие:** распакуйте архив в постоянную папку → откройте `chrome://extensions` (`edge://extensions`, `browser://extensions`) → включите «Режим разработчика» → «Загрузить распакованное расширение» → выберите папку.

**Firefox:** `about:debugging#/runtime/this-firefox` → «Загрузить временное дополнение» → выберите zip (до перезапуска браузера). Для постоянной установки нужна подписанная версия с addons.mozilla.org.

Подробности, сборка из исходников и публикация в магазинах: [extension/README.md](extension/README.md).

## Docker (NAS, домашний сервер)

```yaml
services:
  softmonitor:
    image: ghcr.io/anridro/softmonitor:latest
    container_name: softmonitor
    restart: unless-stopped
    ports:
      - "8080:8080"
    volumes:
      - ./data:/data
    environment:
      TZ: Europe/Moscow
      CHECK_INTERVAL: "360"   # минуты
      # GITHUB_TOKEN: ""
      # TELEGRAM_BOT_TOKEN: ""
      # TELEGRAM_CHAT_ID: ""
```

`docker compose up -d` и откройте `http://IP-сервера:8080`. Образ собран под amd64, arm64 и armv7. Без доступа к интернету можно импортировать `softmonitor-image-amd64.tar` из релиза.

Все переменные и инструкции для TerraMaster, Synology, QNAP, Unraid, TrueNAS и Portainer: [docker/README.md](docker/README.md).

## Структура

```
docs/        веб-страница (одним файлом), она же GitHub Pages
extension/   расширение: src/ общий код, build.py собирает версии для Chrome и Firefox
docker/      сервер на Node.js без зависимостей, Dockerfile, docker-compose.yml
shared/      общий код импорта/экспорта (io.js) и сортировки (view.js); копии лежат в каждой версии
```

## Лицензия

MIT
