# AGENTS.md

Guidance for automated coding agents (and humans) working on Sonara Desktop. The main project's rules ([Open-Sonara/Sonara AGENTS.md](https://github.com/Open-Sonara/Sonara/blob/main/AGENTS.md)) apply here too: no placeholder UI or features that look functional but aren't, no AI attribution in commits, keep `CHANGELOG.md` current in the same change.

## What this is
An Electron music player for a Sonara server: its own UI (a React app), talking to the server's API through the main process, which keeps the session token and the downloads. It is a player, not the website: library management, settings and administration stay in the web app. One codebase for every platform; Windows ships first, macOS and Linux follow. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first.

## Layout
| Path | What |
|------|------|
| `src/main/index.ts` | Entry: single instance, the `sonara-app` scheme, autoplay switch. |
| `src/main/app.ts` | `DesktopApp`: the window, tray, IPC, session policies, the API route. Electron glue. |
| `src/main/app-protocol.ts`, `proxy.ts`, `upstream.ts` | Serving the player and forwarding `/api/…` to the server with the token. |
| `src/main/accounts.ts`, `session-cookie.ts`, `sign-in-window.ts` | The session token: stored encrypted, read from `Set-Cookie`, single sign-on window. |
| `src/main/offline-store.ts` | Downloads on disk, served by the proxy. |
| `src/main/server-address.ts`, `server-check.ts`, `settings.ts`, `navigation.ts`, `permissions.ts`, `window-state.ts`, `playback.ts`, `tray-menu.ts`, `context-menu.ts` | Pure logic, unit tested in `tests/unit`. Put new decisions here, not in `app.ts`. |
| `src/main/platform/windows.ts` | Windows-only pieces (taskbar buttons, installer preset, AppUserModelID). macOS and Linux get their own files next to it. |
| `src/preload/index.ts` | Exposes `window.sonaraDesktop` (typed as `DesktopApi` in `src/renderer/desktop/api.ts`) on the player's own page. |
| `src/renderer/` | The player (Vite + React + Tailwind). `features/` and `pages/` are its UI; `desktop/` talks to the main process. |
| `src/renderer/lib/**`, `stores/**`, `components/player|connect/**` | Mostly **shared with the web app** and copied by `pnpm sync:web` (list in `scripts/web-files.json`, each file starts with a "Shared with the Sonara web app" header). Don't edit those copies: change the web app, then sync. The player's own files there: `lib/connect/connect-client.ts`, `lib/auth/auth-provider.tsx`, `lib/desktop/bridge.ts`, `lib/utils/index.ts`, `components/notifications/use-notifications.ts`. |
| `src/shared/ipc.ts` | Channels and payload types shared by main, preload and the player. |
| `build/`, `assets/` | electron-builder resources (`icon.png`, `installer.nsh`); tray and taskbar icons (`scripts/icons.mjs`). |
| `tests/e2e/fake-sonara.ts` | A minimal Sonara API for the end-to-end tests. Add the endpoints a new test needs. |

## Rules
- **Security first.** Pages stay `sandbox: true`, `contextIsolation: true`, no Node. The window only ever shows `sonara-app://app`. Every IPC handler checks its sender (`fromApp`). The session token never reaches a page and only goes to the connected server. Never add `nodeIntegration`, `webviewTag`, or a bridge method that reaches the file system, a shell or arbitrary URLs.
- **Never connect without the person.** Links and installer options can fill in an address; connecting to a new server is always the person's click.
- **A player, not the website.** Features that manage the library or the server belong in the web app.
- Everything the app runs is bundled by `scripts/build.mjs` (esbuild for main and preload, Vite for the player); keep runtime `dependencies` empty so packages contain no `node_modules`.
- Run `pnpm lint && pnpm typecheck && pnpm test && pnpm e2e` before committing.

## CI
Workflows run on the organization's own Linux runners when `CI_RUNNER` is `self-hosted` (Windows installers are cross-built there with electron-builder's portable Wine; e2e runs under `xvfb-run` with `--no-sandbox`), otherwise on GitHub's Windows runner. Keep every workflow step working in bash on both.

## Releases
Bump `version` in `package.json`, move the `[Unreleased]` entries in `CHANGELOG.md` under the new version, commit, then push a `vX.Y.Z` tag: `.github/workflows/release.yml` builds and publishes the installers. Only tag when the maintainer says so.
