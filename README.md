**English** · [Русский](README.ru.md)

# Tagwatch

<p>
  <a href="https://github.com/anridro/tagwatch/releases"><img alt="Total downloads" src="https://img.shields.io/github/downloads/anridro/tagwatch/total?label=Downloads&color=2ea043"></a>
  <a href="https://github.com/anridro/tagwatch/releases/latest"><img alt="Latest release downloads" src="https://img.shields.io/github/downloads/anridro/tagwatch/latest/total?label=Latest"></a>
  <img alt="Page views" src="https://hits.sh/github.com/anridro/tagwatch.svg?label=Views&color=1f6feb">
</p>

Track software updates across GitHub, Gitea, Codeberg and 4PDA. See versions, release dates and available builds by platform. Tagwatch can notify you of changes and download selected files automatically. Previously called Softmonitor.

| Edition | Best for | Get started |
|---|---|---|
| Web | Quick checks without installation | [Open online](https://anridro.github.io/tagwatch/) or open [docs/index.html](docs/index.html) locally |
| Extension | Background checks, notifications and a badge | [Chrome, Edge, Yandex Browser, Opera and Firefox](https://github.com/anridro/tagwatch/releases/latest) |
| Docker | Always-on monitoring with Telegram, ntfy, Gotify or webhooks | `ghcr.io/anridro/tagwatch:latest` or a [release tarball](https://github.com/anridro/tagwatch/releases/latest) |

Lists and settings stay in your browser or the container's `data` folder. Requests go directly to the source services. No Tagwatch account or author-operated backend is required.

## What you can track

- GitHub repositories by URL or `owner/repo`. See the latest release and assets, or the latest commit for repositories without releases.
- Individual files and folders by repository link. See the latest change.
- Gitea and Codeberg releases at `https://host/owner/repo/releases`.
- Obtainium links such as `obtainium://app/...` with APK and pre-release filters.
- 4PDA topics, including versions, dates and downloads subject to the limitations below.
- Your GitHub stars. Other websites are stored as bookmarks.

## Sorting and layout

Sort by date added, latest update or name. Click again to reverse the order. Switch between your groups and platform sections for Android, Windows, Linux, macOS and Other. Multi-platform releases appear in each applicable section. Other includes commits and bookmarks.

## Import and export

Export all groups or selected groups as plain text, TXT or JSON. Paste text or import multiple files at once. Merge without duplicates or replace the list. All editions accept Tagwatch JSON, Obtainium backups, Obtainium links and plain text with one link per line. Start a group with `# Name`.

```text
# Android
ImranR98/Obtainium
https://github.com/JunkFood02/Seal
# Server
https://github.com/AdguardTeam/AdGuardHome
https://codeberg.org/forgejo/forgejo/releases
```

JSON example: `{"app":"tagwatch","version":1,"groups":{"Android":["https://github.com/ImranR98/Obtainium"]}}`. Exports exclude your token and settings. Move lists between editions or put `data/list.txt` or `data/list.json` in place before the first Docker launch.

## Automatic downloads

Select platforms, optional architectures such as x64 or arm64, and a filename pattern. Files are organized as `program/version/file`. Checksums and signatures are skipped. Each card also offers a manual download for the current version.

| Edition | Destination |
|---|---|
| Docker | NAS folder mounted at `/downloads`. Keeps the latest N versions and removes older ones. |
| Extension | Browser Downloads subfolder, normally `Tagwatch`. Also supports retention. |
| Web | Browser Downloads while the page is open. |

Use Docker for an arbitrary destination. Browser permissions restrict where the extension can write.

## Descriptions and GitHub stars

Descriptions come from repository metadata or the 4PDA topic header. They refresh every 30 days or arrive with the stars list. Edit the text to override it, or clear the field to restore the source description.

Enter a username under **GitHub Stars** and enable sync. Before each check, new stars are added to a group you can rename. Optional removal of unstarred repositories leaves manual additions alone. Public stars require no token. Docker uses `GITHUB_STARS_USER` and `GITHUB_STARS_REMOVE`.

## 4PDA

Add a topic URL such as `https://4pda.to/forum/index.php?showtopic=…`. The extension reads the version and update date from the header and looks for current files in the download section, excluding older and beta releases in collapsed sections.

Sign in on 4pda.to in the same browser. The extension uses your existing browser session. Version checks work without signing in, downloads require an account. Complete any site challenge in the browser and download manually if prompted for a CAPTCHA.

Docker checks may fail because of Cloudflare. The optional `FOURPDA_COOKIE` and `FOURPDA_UA` settings depend on a valid session. Keep cookies private. The extension is more reliable. The web edition saves these topics as bookmarks only.

## Optional GitHub token

Unauthenticated checks typically share 60 requests per IP per hour. For larger lists, create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) limited to read-only public repositories with no additional permissions. The usual authenticated allowance is 5,000 requests per hour.

## Web app

[Open Tagwatch](https://anridro.github.io/tagwatch/) or save [the standalone HTML file](docs/index.html). Each browser keeps its own list, settings and optional token in local storage. Clearing site data removes them. Export your list before switching devices. Checks and downloads stop when the page closes.

## Browser extension

Download the [latest archive](https://github.com/anridro/tagwatch/releases/latest).

- **Chromium** — extract `tagwatch-chrome-*.zip` to a permanent folder. Open `chrome://extensions`, `edge://extensions` or `browser://extensions`, enable Developer mode and choose Load unpacked. Also supports Opera, Brave and Vivaldi.
- **Firefox 140+** — in `about:debugging#/runtime/this-firefox`, load `tagwatch-firefox-*.zip` as a temporary add-on until restart. A permanent installation requires a signed build.

[Build and store submission guide in Russian](extension/README.md)

<a id="docker-nas-домашний-сервер"></a>

## Docker for NAS and home servers

```yaml
services:
  tagwatch:
    image: ghcr.io/anridro/tagwatch:latest
    container_name: tagwatch
    restart: unless-stopped
    ports:
      - "8080:8080"
    volumes:
      - ./data:/data
    environment:
      TZ: Europe/Moscow
      CHECK_INTERVAL: "360"   # minutes
      # GITHUB_TOKEN: ""
      # TELEGRAM_BOT_TOKEN: ""
      # TELEGRAM_CHAT_ID: ""
```

Run `docker compose up -d` and open `http://SERVER-IP:8080`. Images support amd64, arm64 and armv7. For an offline amd64 install, import `tagwatch-image-amd64.tar` from the release.

[Configuration and deployment for TerraMaster, Synology, QNAP, Unraid, TrueNAS and Portainer (Russian)](docker/README.md)

## Source layout

- `docs/` — single-file web app and GitHub Pages site.
- `extension/` — shared browser code in `src/` and Chrome/Firefox builds via `build.py`.
- `docker/` — dependency-free Node.js server, Dockerfile and Compose file.
- `shared/` — import/export in `io.js`, sorting in `view.js` and download selection in `dl.js`. Run `shared/sync.sh` to distribute shared files.

## Support the project

Tagwatch is free and ad-free. You can support it on [Boosty](https://boosty.to/anridro). For USDT donations, match the network and address exactly. Transfers to the wrong address or network may be lost.

| Network | Address |
|---|---|
| **TRON (TRC20)** | `TPWYFSkfRvgfuWxnu4uxaJnJhthtBYAEPG` |
| **Ethereum (ERC20)** | `0x0c62fCa2812d196F8502415bE695035ac796d2B2` |

## License

MIT
