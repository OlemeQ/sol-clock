# AGENTS.md

Guidance for AI coding agents working in this repository. People should start with [README.md](README.md) (Korean, full) or [README.en.md](README.en.md) (English summary).

## What this is

A fullscreen clock and Pomodoro web app for macOS Safari: TypeScript, Vite, plain HTML and CSS, no framework and no runtime dependencies. A small Node server (`scripts/local-server.mjs`) serves the built `dist/` on `http://127.0.0.1:4173/`, run at login by a user LaunchAgent. The UI text is Korean; keep new UI text in Korean.

## Setup and commands

Node `^20.19.0 || >=22.12.0`. Dev dependencies are pinned to exact versions; change a version only on purpose and run the tests again.

```sh
npm ci
npm run build                          # typecheck + vite build + service worker (scripts/build-sw.mjs)
npm test                               # unit tests (Vitest)
npx playwright install webkit chromium # once, for browser tests
npm run test:browser                   # serves the project dist on port 4175; never the installed 4173 server
npm run format:check                   # Prettier; `npm run format` to fix
```

Install or update the local app on macOS:

```sh
npm run service -- install                  # copy build and server, register LaunchAgent, (re)start server
npm run build && node scripts/update-local.mjs  # update the installed dist only, server keeps running
```

`update-local.mjs` warns when the installed `server.mjs` differs from `scripts/local-server.mjs`; then run `npm run service -- install`.

## Where things are

- `src/clock.ts`: system time, Seoul date, second boundaries
- `src/timer.ts`: elapsed time (`performance.now()`), state transitions, session records
- `src/storage.ts`: validation, reading and atomic writing of the stored document
- `src/records.ts`: export, import, 12-week calendar, backup reminder
- `src/offset.ts`: wording for the clock-offset display
- `src/sound.ts`, `src/assets/watch-beep.wav`: end-of-session beep
- `src/main.ts`: UI, events, wake lock, fullscreen, wiring
- `scripts/local-service.mjs`: launchd install, start, stop, restart, status, uninstall
- `tests/*.test.ts`: unit tests; `tests/browser/*.spec.ts`: Playwright tests (WebKit and Chromium)

## Rules that are easy to break

- **Keep the address `127.0.0.1:4173`.** Browser storage is per origin; another host name or port loses the user's records.
- **Stored data must stay readable.** Everything lives in one JSON document under the `localStorage` key `sol-clock-v1`, validated strictly in `src/storage.ts`. Add fields as optional, never rename or remove, and never overwrite data that fails validation. Records are deduplicated by session ID.
- **Times:** the display is fixed to `Asia/Seoul`. The timer measures with `performance.now()`, not wall-clock differences.
- **Clock offset is display only.** The server runs `/usr/bin/sntp` and reports at `/clock-offset`; the app never adjusts the shown time. Do not add NTP or HTTPS time APIs to the app.
- **Out of scope** (see `REQUIREMENTS.ko.md` 2.2): backend, accounts, databases, cloud or multi-device sync, external study services, Electron or Tauri packaging, native macOS features, complex statistics dashboards. Automatic focus/break cycling was added later on purpose and stays.
- **One writer window:** Web Locks (`sol-clock-writer`) allow one window to change state; others show the clock only.
- **Server security:** the local server answers only on 127.0.0.1, only GET and HEAD, and refuses path traversal and symlinks. Keep it that way.

## Before committing

GitHub Actions (`.github/workflows/ci.yml`) runs `format:check`, the unit tests and the build (with the type check) on every push to `main` and on pull requests. Browser tests run locally only.


- Run `npm run format:check`, `npm run typecheck`, `npm test` and, if UI or app code changed, `npm run test:browser`.
- Do not commit `dist/`, `node_modules/`, test output or `.deploy-backups/` (see `.gitignore`).
- Saved logs or JSON in `verification/` must not contain absolute paths of the machine. Run `node scripts/redact-paths.mjs` before committing them.
- Each change of substance gets a `docs/*-VERIFICATION.md` note, with evidence in `verification/<topic>/`. Say what was verified and what was not.
- Regenerate `SHA256SUMS` after changing files, from the project root:

  ```sh
  find . -type f -not -path "./node_modules/*" -not -path "./test-results/*" -not -path "./playwright-report/*" -not -path "./.deploy-backups/*" -not -path "./.git/*" -not -name .DS_Store -not -name SHA256SUMS | sed 's#^\./##' | LC_ALL=C sort | tr '\n' '\0' | xargs -0 shasum -a 256 > SHA256SUMS
  ```

- Release ZIPs (GitHub Releases) contain the project with a built `dist/` and without `node_modules/`, `test-results/`, `playwright-report/`, `.deploy-backups/`, `.git/` and `.DS_Store`. Build and regenerate `SHA256SUMS` first, then check the unzipped copy with `shasum -a 256 -c SHA256SUMS`.
- New third-party code or assets need a license that allows redistribution and an entry in `THIRD_PARTY_NOTICES.md`. Do not commit copies of third-party web pages.
