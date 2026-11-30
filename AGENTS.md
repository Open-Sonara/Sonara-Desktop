# AGENTS.md

Guidance for automated coding agents (and humans) working on Sonara Desktop. The main project's rules ([Open-Sonara/Sonara AGENTS.md](https://github.com/Open-Sonara/Sonara/blob/main/AGENTS.md)) apply here too: no placeholder UI or features that look functional but aren't, no AI attribution in commits, keep `CHANGELOG.md` current in the same change.

## What this is
An Electron shell that shows a Sonara server's web UI and adds desktop features (tray, taskbar buttons, media keys through Media Session, updates). One codebase for every platform; Windows ships first, macOS and Linux follow.

## Layout
| Path | What |
|------|------|
| `src/main/index.ts` | Entry: single instance, the `sonara-app` scheme, autoplay switch. |
| `src/main/app.ts` | `DesktopApp`: the window, tray, IPC, session policies. Electron-dependent glue. |
| `src/main/server-address.ts`, `server-check.ts`, `settings.ts`, `navigation.ts`, `permissions.ts`, `window-state.ts`, `playback.ts`, `tray-menu.ts`, `context-menu.ts` | Pure logic, unit tested in `tests/unit`. Put new decisions here, not in `app.ts`. |
| `src/main/platform/windows.ts` | Windows-only pieces (taskbar buttons, installer preset, AppUserModelID). macOS and Linux get their own files next to it. |
| `src/preload/index.ts` | Exposes `window.sonaraPicker` on the picker and `window.sonaraDesktop` on the connected server. |
| `src/renderer/` | The server picker (served from `sonara-app://app/`). |
| `src/shared/ipc.ts` | Channels and payload types shared by main and preload. |
| `build/` | electron-builder resources: `icon.png`, `installer.nsh`. |
| `assets/` | Tray and taskbar icons (rendered by `scripts/icons.mjs`). |
| `docs/BRIDGE.md` | The contract with the web UI. Change it together with `web/src/lib/desktop/` in the main repo. |

## Rules
- **Security first.** Pages stay `sandbox: true`, `contextIsolation: true`, no Node. Every IPC handler checks its sender (`fromServer` / `fromPicker`). Permissions and the bridge are only for the connected server's origin. Never add `nodeIntegration`, `webviewTag`, or a bridge method that reaches the file system, shell or arbitrary URLs.
- **Never connect without the person.** Links and installer options can fill in an address; connecting to a new server is always the person's click.
- **Show controls only when they work.** Playback controls appear only after the web UI reports playback (older servers never do).
- Everything the app runs is bundled by `scripts/build.mjs`; keep runtime `dependencies` empty so packages contain no `node_modules`.
- Run `pnpm lint && pnpm typecheck && pnpm test && pnpm e2e` before committing.

## CI
Workflows run on the organization's own Linux runners when `CI_RUNNER` is `self-hosted` (Windows installers are cross-built there with electron-builder's portable Wine; e2e runs under `xvfb-run` with `--no-sandbox`), otherwise on GitHub's Windows runner. Keep every workflow step working in bash on both.

## Releases
Bump `version` in `package.json`, move the `[Unreleased]` entries in `CHANGELOG.md` under the new version, commit, then push a `vX.Y.Z` tag: `.github/workflows/release.yml` builds and publishes the installers. Only tag when the maintainer says so.
