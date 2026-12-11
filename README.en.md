# Sol — clock and focus

[한국어](README.md) | **English**

A fullscreen digital clock and Pomodoro timer for macOS Safari, built with TypeScript, Vite, HTML and CSS. It runs from a small local server on your Mac and needs no internet connection, external time API or backend.

> **Note:** The interface is in Korean only, and the clock always shows Seoul time (Asia/Seoul). The Korean [README.md](README.md) is the full documentation; this page is a summary. The Korean README reads well through a browser translator or an AI assistant.

## Features

- Current time to the second and the date on the left, Pomodoro timer on the right. Below 800 px wide, they stack vertically.
- Defaults: 50-minute focus, 10-minute break, daily goal of 12 sessions (600 minutes). Focus and break repeat automatically; this can be turned off in settings.
- Only completed focus sessions are recorded. Records are kept in the browser's `localStorage`.
- Study records view: a 12-week calendar, totals, streak, and JSON export/import for backups, with a reminder when no backup has been made in 7 days.
- A recorded digital-watch beep marks the end of each focus and break.
- The screen stays awake while the timer runs.
- The footer shows how far the Mac's clock is from Apple's time server (`time.apple.com`). This is display only: the shown time is never adjusted.
- Works offline after the first visit, via a service worker.

## Requirements

- macOS with Safari. Other browsers can open the page, but Safari's "Add to Dock" web app is the intended setup.
- Node.js `^20.19.0` or `>=22.12.0`. The login item uses Homebrew's Node (`/opt/homebrew/bin/node` or `/usr/local/bin/node`) when present, otherwise the Node that ran the install. If you later remove that Node, install again.

## Install

1. Clone the repository, then build:
   ```sh
   npm ci
   npm run build
   ```
2. Install the local server. It registers a LaunchAgent, starts the server at `http://127.0.0.1:4173/` and runs it again at each login. No administrator rights are needed.
   ```sh
   npm run service -- install
   ```
   Or double-click `macos/설치.command` ("install") in Finder.
3. Open `http://127.0.0.1:4173/` in Safari, wait for the offline-ready status in the footer, then choose **File → Add to Dock**.

Do not change the address to `localhost` or another port: browser storage is per address, so records would not follow.

To stop, restart or remove the server, use `npm run service -- stop|start|restart|status|uninstall`, or double-click `macos/서버관리.command` ("server management"). `uninstall` removes the login item only; your records stay in the browser.

## Keyboard shortcuts

| Key | Action |
|---|---|
| Space | Start, pause or resume |
| F | Fullscreen |
| S | Settings |
| H | Study records |
| R | Reset |
| Esc | Close dialog |

## Development

```sh
npm run dev           # development server; no service worker
npm test              # unit tests (Vitest)
npx playwright install webkit chromium
npm run test:browser  # browser tests on the project build, port 4175
npm run format:check  # Prettier check
```

To update an installed copy after a build without restarting the server: `node scripts/update-local.mjs`. If the server script itself changed, run `npm run service -- install` again.

## Working with an AI agent

AI coding agents can set up and change this project by following [AGENTS.md](AGENTS.md), which lists the commands and the rules that are easy to break.

## License

MIT, see [LICENSE](LICENSE). The beep sound is a trimmed CC0 recording from BigSoundBank; its source and the notice for Vite's code in built files are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
