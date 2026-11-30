# Changelog

All notable changes to Sonara Desktop. Versions follow [Semantic Versioning](https://semver.org/); they are independent of the Sonara server's versions.

## [Unreleased]

## [0.1.0] - 2026-11-30

First version, for Windows (x64 and Arm). The installers aren't code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**.

### Added
- Connect to a Sonara server by its address. The app checks the address is a Sonara server first, falls back to http for addresses on a home network, remembers the servers you've used, and explains what went wrong when a server can't be reached (with **Try again**).
- The connected server's web UI in a window that remembers its size and position.
- Media keys and the Windows media overlay, through the web UI's Media Session support.
- Tray icon: show the window, change server, keep running in the tray when the window is closed, open when you sign in, check for updates, quit.
- Taskbar thumbnail buttons and tray controls (previous, play/pause, next) with what's playing, for servers whose web UI has the desktop bridge ([docs/BRIDGE.md](docs/BRIDGE.md)).
- The web UI can register the app with Sonara Connect as a desktop device named after the computer; other devices can start playback on it.
- `sonara://connect?server=…` links fill in a server address for the person to confirm.
- The installer's `/SERVER=` option sets the server for first start.
- Automatic updates from GitHub releases (one installer per architecture).
- Right-click menu with spelling suggestions, editing, link and navigation actions; Alt+Left/Right, mouse back/forward buttons, F5, zoom shortcuts and F12.
- Sign-in pages (single sign-on, Spotify, TIDAL) open in the window with the site named in the title bar; other links open in the browser.
