# Софтмонитор для NAS (Docker)

Тот же Софтмонитор, но работает на NAS круглосуточно: сам проверяет релизы по расписанию (страницу держать открытой не нужно), хранит список и настройки в папке `data`, показывает веб-интерфейс на порту 8080 и присылает уведомления в Telegram, ntfy, Gotify или на webhook.

Внутри только Node.js из официального образа `node:22-alpine`, без сторонних пакетов. Образ около 60 МБ, памяти нужно примерно 40–60 МБ.

## Что в папке

| Файл | Зачем |
|---|---|
| `docker-compose.yml` | Готовый проект для Docker Manager / Portainer / `docker compose` |
| `softmonitor-image-amd64.tar` (в [Releases](../../../releases/latest)) | Готовый образ для x86-64 NAS (TerraMaster F4-424 Max, большинство Synology «+», QNAP на Intel/AMD). Импортируется без интернета и без сборки |
| `Dockerfile`, `app/` | Исходники, если хотите собрать образ на месте |
| `build-multiarch.sh` | Сборка сразу под amd64, arm64 и armv7 (для ARM-NAS или публикации в реестр) |

## TerraMaster F4-424 Max (TOS 6 / TOS 7)

1. В «File Manager» создайте папку, например `docker/softmonitor`, и загрузите в неё всё содержимое этой папки (главное — `docker-compose.yml` и `softmonitor-image-amd64.tar`; `Dockerfile` и `app/` пригодятся, если импорт образа не получится).
2. Откройте **Docker Manager** (в TOS 7 он называется **Container Manager**). Если его нет, установите из App Center.
3. **Images → Local Images → Import**, выберите `softmonitor-image-amd64.tar` на NAS. Появится образ `softmonitor:latest`.
4. **Projects → Add**. Имя `softmonitor`, путь проекта — папка из шага 1. Источник: **Local TNAS** → `docker-compose.yml` (или «Create YAML file» и вставьте содержимое файла). Нажмите **Apply**.
5. Откройте `http://IP-NAS:8080`.

Если в Docker Manager нет вкладки Projects (старый TOS), создайте контейнер из образа `softmonitor:latest` вручную: порт 8080 → 8080, папка `docker/softmonitor/data` → `/data`, переменные из таблицы ниже, автозапуск включить.

Вариант через SSH (Control Panel → Terminal & SNMP → включить SSH):

```sh
cd /Volume1/docker/softmonitor   # ваш путь к папке
docker load -i softmonitor-image-amd64.tar
docker compose up -d
```

Если образ не импортирован, но в папке лежат `Dockerfile` и `app/`, команда `docker compose up -d --build` соберёт его на самом NAS.

## Настройки (переменные окружения)

Всё, кроме пароля входа, можно поменять и в веб-интерфейсе (раздел «Настройки»). Заданное в интерфейсе важнее переменных.

| Переменная | По умолчанию | Что делает |
|---|---|---|
| `TZ` | `Asia/Tashkent` | Часовой пояс для логов и времени проверок |
| `CHECK_INTERVAL` | `360` | Интервал проверки в минутах (`30m`, `6h`, `1d` тоже понимает); `0` — только вручную |
| `GITHUB_TOKEN` | пусто | Fine-grained токен «Public repositories (read-only)». Поднимает лимит с 60 до 5000 запросов в час |
| `INCLUDE_PRERELEASE` | `false` | Учитывать pre-release |
| `AUTH_USER`, `AUTH_PASSWORD` | пусто | Вход по логину и паролю. Обязательно, если порт открыт в интернет |
| `PUID`, `PGID` | `1000` | От какого пользователя контейнер пишет в `data` (права на папку он выставит сам). `PUID=0` — работать от root |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | | Уведомления в Telegram |
| `NTFY_URL`, `NTFY_TOKEN` | | Адрес темы ntfy целиком, например `https://ntfy.sh/моя-тема` |
| `GOTIFY_URL`, `GOTIFY_TOKEN` | | Сервер Gotify и токен приложения |
| `WEBHOOK_URL` | | POST с JSON `{title, text, content, items[]}`: подходит для Discord, Slack, Home Assistant, n8n |
| `PORT` | `8080` | Порт внутри контейнера (снаружи меняйте левое число в `ports`) |

Свой список при первом запуске: положите в `data/list.txt` по ссылке в строке, строка `# Название` начинает группу. Без него берётся небольшой набор примеров. Кнопка «Скачать список ссылок» в настройках выгружает список в том же формате.

## Другие NAS

**Synology (DSM 7.2+, Container Manager).** Загрузите файлы в `docker/softmonitor`. Container Manager → Образ → Импорт → из файла `softmonitor-image-amd64.tar` (только для моделей на Intel/AMD; для ARM-моделей соберите образ через `build-multiarch.sh` или `docker compose up -d --build` по SSH). Затем Проект → Создать → путь `docker/softmonitor`, источник «Использовать существующий docker-compose.yml».

**QNAP (Container Station 3).** Images → Import → tar-файл. Затем Applications → Create, вставьте `docker-compose.yml`. Путь `./data` замените на абсолютный, например `/share/Container/softmonitor/data`.

**Unraid.** Docker → Add Container: Repository `softmonitor:latest` (образ загрузите по SSH: `docker load -i …tar`), порт 8080, Path `/data` → `/mnt/user/appdata/softmonitor`, переменные из таблицы. Поставьте `PUID=99`, `PGID=100`, как принято в Unraid.

**TrueNAS SCALE (24.10+).** Apps → Discover → три точки → Install via YAML, вставьте `docker-compose.yml`, `./data` замените на путь в датасете, например `/mnt/pool/apps/softmonitor`. Образ предварительно загрузите по SSH через `docker load`.

**Portainer.** Images → Import → tar-файл. Stacks → Add stack → Web editor, вставьте `docker-compose.yml`, строку `build: .` удалите, `./data` замените на абсолютный путь на хосте.

## Проверка и обслуживание

- Здоровье: `http://IP-NAS:8080/healthz` отвечает `{"ok":true}`, Docker видит статус healthy.
- Логи (Docker Manager → контейнер → Log) показывают каждую проверку и найденные новые версии.
- Обновление: импортируйте новый tar и пересоздайте проект/контейнер. Данные в `data` сохраняются.
- Резервная копия: достаточно папки `data` (файл `state.json`; в нём есть токены, храните аккуратно).
