# Sonara Desktop

A music player for your [Sonara](https://github.com/Open-Sonara/Sonara) server. Sign in to your server and listen: Home, Search, Your Library, albums, artists and playlists, the queue, synced lyrics, music videos, an equalizer, Sonara Connect and downloads for offline listening.

The desktop app is a player, not the Sonara website in a window. Managing the library (imports, downloads from sources, server settings, administration) stays in the web app; your own listening settings are in the app too.

**Platforms:** Windows now. macOS and Linux will be built from the same code; they aren't available yet.

<p align="center">
  <img src="docs/images/album.png" alt="Sonara Desktop: Your Library on the left, an album with its songs in the middle, the playing song's synced lyrics on the right and the player at the bottom" width="100%">
</p>

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/images/home.png" alt="Home: recently played albums and playlists, then mixes made for you"><br><sub><b>Home</b>: what you played lately and mixes made for you.</sub></td>
    <td width="50%"><img src="docs/images/now-playing.png" alt="Now Playing filling the window: the cover, the song and its synced lyrics"><br><sub><b>Now Playing</b> with synced lyrics; it fills the window, or the screen with F11.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/playlist.png" alt="A playlist with its picture, description and songs, and the queue beside it"><br><sub><b>Playlists</b> you can reorder by dragging, with the queue beside them.</sub></td>
    <td><img src="docs/images/settings.png" alt="Settings, Playback: speakers, autoplay, crossfade, volume normalization, playback speed and a ten-band equalizer"><br><sub><b>Settings</b>: the equalizer, speakers, crossfade and more.</sub></td>
  </tr>
</table>

<sub>The screenshots show a made-up library: the music, artists and covers are generated (see [Screenshots](#screenshots-1) under Development).</sub>

## Install (Windows)

Download `Sonara-Setup-<version>-x64.exe` (or `-arm64.exe` for Windows on Arm) from [Releases](https://github.com/Open-Sonara/Sonara-Desktop/releases) and run it. It installs for your Windows account only, without asking for administrator rights.

The installers aren't code-signed yet, so Windows SmartScreen may say it "protected your PC". Select **More info**, then **Run anyway**. Signing comes before the first stable release.

Installed copies update themselves: a new version downloads in the background and installs when you quit Sonara (or right away with **Restart to update** in the tray menu).

## Connecting and signing in

On first start, enter the address you open Sonara at in your browser:

- `music.example.com` connects over https.
- An address on your home network (`192.168.1.20:8080`, `nas.local`, `localhost:3000`) tries https first, then http.
- Type `http://` yourself to use http for any other address. The app marks such servers "Not encrypted".

Then sign in with your user name or e-mail and password (and your code, with two-factor sign-in). **Continue with** your identity provider (single sign-on) and **Try the demo** open the server's own sign-in page in a separate window; the app keeps the session once it's done. The app remembers the servers you've used: **Change server** in the account menu or the tray menu.

Servers with a certificate Windows doesn't trust (self-signed) can't be used over https. Use a certificate from a public authority such as Let's Encrypt, or the server's http address on your home network.

### Setting up computers for someone else

- **Installer option:** `Sonara-Setup-<version>-x64.exe /S /SERVER=https://music.example.com` installs silently and opens that server on first start.
- **Link:** `sonara://connect?server=https://music.example.com` opens the app with the address filled in. The person confirms it before the app connects.

## What's in it

| | |
|---|---|
| Browse | Home with your recently played and the server's recommendations and mixes, Search, Your Library with filters, Liked Songs, album, artist, playlist and mix pages. |
| Your Library | Create playlists, folders and dividers, drag entries into order, right-click for more; double-click to play. Drag songs onto a playlist or Liked Songs to add them, drag a playlist's songs into a new order, and edit its name, description and picture. |
| Play | The queue (play next, add to queue, radio; drag songs into a new order), shuffle and repeat, autoplay, crossfade, normalization and the streaming quality from your account. A song's menu also adds it to a playlist or Liked Songs. |
| Sound | A ten-band equalizer with presets, the playback speed, a sleep timer, and which speakers this computer plays on. |
| Lyrics | Timed lyrics that follow the music, word by word where the lyrics have word timings; select a line to jump there. In the side panel, in the middle (with Your Library and the queue beside them), or in Now Playing, which fills the window (or the screen with F11). Change a song’s lyrics: pick from the song file’s and LRCLIB’s, or write them. |
| Listening history | Every song you’ve played, on any device, newest first with when; play, shuffle or search it, or clear it. |
| Videos | A song's music video, when the server has one: Sonara's own files in the app, YouTube, Vimeo and Dailymotion in their players. |
| Sonara Connect | Play on your other devices, control them, and let them play here (the app shows up as this computer). |
| Downloads | Download albums, playlists and Liked Songs. They play from this computer, also without a connection to your server; the player opens offline with your downloads when the server can't be reached, and what you play meanwhile is added to your listening history once it's back. |
| Discord | The song, artist, cover and progress in your Discord status (turn it on in Settings), also for music you play on your other devices, the website included. |
| Windows | Media keys and the Windows media overlay, previous/play/next under the taskbar thumbnail, a tray icon (keep playing when the window is closed), open when you sign in. |
| Keyboard | Space plays and pauses, Ctrl+Up/Down change the volume, Ctrl+K searches, Ctrl+F searches in a playlist or Liked Songs, F11 goes full screen, Alt+Left/Right or the mouse's back/forward buttons go back and forward, Ctrl+= / Ctrl+- / Ctrl+0 zoom. The full list is in Settings. |

## Privacy and security

- The app talks to the servers you add and, for updates, to GitHub. Nothing else, apart from YouTube, Vimeo or Dailymotion when you watch a video from there. With the Discord status turned on, it tells the Discord app on this computer what’s playing (the song, artist and album) and, unless **Show the album cover** is off, a signed link to the cover on your server, which Discord loads through its image proxy, so that link (with your server’s address) is part of your status. The link opens that one cover and nothing else.
- The window only ever shows the app's own pages. Your session token stays in the app's main process (encrypted with Windows' data protection): it adds the token to requests to your server, and the pages never see it.
- Single sign-on and the demo use the server's sign-in page in a separate window with its own, throwaway storage.

Report security problems as described in [SECURITY.md](SECURITY.md). How the pieces fit together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Development

Requirements: Node.js 24 and pnpm (the version in `package.json`'s `packageManager`).

| Task | Command |
|------|---------|
| Install | `pnpm install` |
| Run | `pnpm start` |
| Lint, types, unit tests | `pnpm lint && pnpm typecheck && pnpm test` |
| End-to-end tests (Electron, against a fake Sonara server; muted, and off-screen on your computer, `E2E_VISIBLE=1` shows the window) | `pnpm e2e` |
| Package without an installer | `pnpm build:dir` → `release/win-unpacked/Sonara.exe` |
| Windows installers | `pnpm dist:win` → `release/` |
| Copy the modules shared with the web app | `pnpm sync:web` (needs a checkout of Open-Sonara/Sonara next to this one, or `SONARA_WEB_SRC`) |
| Redraw the icons | `pnpm icons` |
| Retake the README's screenshots | `pnpm screenshots` (see [Screenshots](#screenshots-1) below) |

See [AGENTS.md](AGENTS.md) for how the code is laid out.

### Screenshots

`pnpm screenshots` takes the pictures in `docs/images` from the built app against a real Sonara server. Use a server with the made-up demo library, so no real artists or covers end up in the README:

1. In the Sonara repository: `cd server && uv run python scripts/demo_library.py <folder>` writes the library (generated music, artists and covers, with synced lyrics for "Midnight Drive").
2. Add that folder as a library on the server and let it scan. Create a playlist named "Late Night Drive" and listen to a few albums, so Home has something to show.
3. `SONARA_SCREENSHOT_SERVER=http://127.0.0.1:8080 SONARA_SCREENSHOT_USER=<user> SONARA_SCREENSHOT_PASSWORD=<password> pnpm screenshots`

The app runs muted at 1440×900. It switches the account's equalizer to a preset for the Settings picture.

### CI runners

CI and releases run on our own runners when the repository variable `CI_RUNNER` is `self-hosted`. They use the Linux runners from Sonara's [.github/runner](https://github.com/Open-Sonara/Sonara/tree/main/.github/runner), registered for the whole Open-Sonara organization so this repository can use them too. Jobs ask for the labels `self-hosted`, `linux`, `x64` and `sonara`. On Linux, electron-builder cross-builds the Windows installers with a portable Wine it downloads, so the runner has to be x86_64, and the end-to-end tests run under a virtual display (`xvfb-run`). Pull requests from forks always run on GitHub's runners. Without the variable, jobs fall back to GitHub's Windows runner.

## License

AGPL-3.0-or-later, like Sonara. Copyright © 2026 Zoey Hart.
