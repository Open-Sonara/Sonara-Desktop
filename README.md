# Sonara Desktop

Sonara in its own window: connect to your [Sonara](https://github.com/Open-Sonara/Sonara) server and listen with media keys, a tray icon and taskbar controls.

The app is a small shell around your server's web UI. Your library, playlists and settings stay on the server, and the UI always matches the server's version, so updating the server updates what you see. The app itself only adds what a browser tab can't do.

**Platforms:** Windows now. macOS and Linux will be built from the same code; they aren't available yet.

## Install (Windows)

Download `Sonara-Setup-<version>-x64.exe` (or `-arm64.exe` for Windows on Arm) from [Releases](https://github.com/Open-Sonara/Sonara-Desktop/releases) and run it. It installs for your Windows account only, without asking for administrator rights.

The installers aren't code-signed yet, so Windows SmartScreen may say it "protected your PC". Select **More info**, then **Run anyway**. Signing comes before the first stable release.

Installed copies update themselves: a new version downloads in the background and installs when you quit Sonara (or right away with **Restart to update** in the tray menu).

## Connecting

On first start, enter the address you open Sonara at in your browser:

- `music.example.com` connects over https.
- An address on your home network (`192.168.1.20:8080`, `nas.local`, `localhost:3000`) tries https first, then http.
- Type `http://` yourself to use http for any other address. The app marks such servers "Not encrypted".

The app checks that the address is a Sonara server (`GET /api/v1/system/info`) before connecting. It remembers the servers you've used; **Change server…** in the tray menu or the right-click menu takes you back to the list.

Servers with a certificate Windows doesn't trust (self-signed) can't be used over https. Use a certificate from a public authority such as Let's Encrypt, or the server's http address on your home network. Over plain http, browsers don't allow offline downloads or the microphone, so those Sonara features aren't available there.

### Setting up computers for someone else

- **Installer option:** `Sonara-Setup-<version>-x64.exe /S /SERVER=https://music.example.com` installs silently and opens that server on first start.
- **Link:** `sonara://connect?server=https://music.example.com` opens the app with the address filled in. The person confirms it before the app connects.

## What it adds to the web UI

| | |
|---|---|
| Media keys and the Windows media overlay | Works with any Sonara version (through the browser's Media Session support). |
| Tray icon | Show the window, change server, quit. Closing the window keeps Sonara and the music running in the tray (turn this off in the tray menu). |
| Taskbar buttons and tray controls | Previous, play/pause and next under the taskbar thumbnail and in the tray menu, with what's playing. Needs a Sonara server whose web UI has the desktop bridge ([docs/BRIDGE.md](docs/BRIDGE.md)). |
| Connect device | The app registers with Sonara Connect as a desktop app named after your computer, and other devices can start playback on it. Needs the desktop bridge for the name and type. |
| Open when you sign in | Starts Sonara in the tray when you sign in to Windows (tray menu). |
| Keyboard | Alt+Left/Right or the mouse's back/forward buttons go back and forward, F5 reloads, Ctrl+= / Ctrl+- / Ctrl+0 zoom, F12 opens the developer tools (for theme and module authors). |

## Privacy and security

- The app talks to the servers you add and, for updates, to GitHub. Nothing else.
- Pages run sandboxed with no access to your computer beyond what a browser allows. Only your server gets the microphone (song recognition), clipboard and full-screen permissions, and only its own pages get the desktop bridge.
- Signing in with a provider (single sign-on, Spotify, TIDAL) happens in the window so the sign-in reaches this app's session. While the window shows another site, its title bar names that site. Other links open in your browser.

Report security problems as described in [SECURITY.md](SECURITY.md).

## Development

Requirements: Node.js 24 and pnpm (the version in `package.json`'s `packageManager`).

| Task | Command |
|------|---------|
| Install | `pnpm install` |
| Run | `pnpm start` |
| Lint, types, unit tests | `pnpm lint && pnpm typecheck && pnpm test` |
| End-to-end tests (Electron) | `pnpm e2e` |
| Package without an installer | `pnpm build:dir` → `release/win-unpacked/Sonara.exe` |
| Windows installers | `pnpm dist:win` → `release/` |
| Redraw the icons | `pnpm icons` |

See [AGENTS.md](AGENTS.md) for how the code is laid out.

### CI runners

CI and releases run on our own runners when the repository variable `CI_RUNNER` is `self-hosted`. They use the Linux runners from Sonara's [.github/runner](https://github.com/Open-Sonara/Sonara/tree/main/.github/runner), registered for the whole Open-Sonara organization so this repository can use them too. Jobs ask for the labels `self-hosted`, `linux`, `x64` and `sonara`. On Linux, electron-builder cross-builds the Windows installers with a portable Wine it downloads, so the runner has to be x86_64, and the end-to-end tests run under a virtual display (`xvfb-run`). Pull requests from forks always run on GitHub's runners. Without the variable, jobs fall back to GitHub's Windows runner.

## License

AGPL-3.0-or-later, like Sonara. Copyright © 2026 Zoey Hart.
