# How Sonara Desktop fits together

```
┌──────────── window (sonara-app://app/) ────────────┐        ┌──────── main process ─────────┐        ┌── Sonara server ──┐
│ the player: React, served from dist/renderer       │        │ sonara-app:// protocol         │        │                   │
│                                                    │ fetch  │   /           → player files   │        │                   │
│  fetch("/api/v1/…"), <audio src="/api/v1/…/stream">├───────►│   /api/v1/…   → downloads, or  ├───────►│ /api/v1/…         │
│                                                    │        │                 proxy + token  │ https  │                   │
│  window.sonaraDesktop (preload) ──── IPC ─────────►│        │ accounts.json (token, DPAPI)   │        │                   │
│                                                    │        │ offline/ (downloaded files)    │        │                   │
│  new WebSocket("wss://server/ws/connect") ─────────┼────────┼── webRequest adds the token ───┼───────►│ /ws/connect       │
└────────────────────────────────────────────────────┘        └────────────────────────────────┘        └───────────────────┘
```

## The player

`src/renderer` is a React app built by Vite into `dist/renderer` and served from `sonara-app://app/` (a privileged, secure custom scheme with fetch and media streaming). Pages are routed by the URL hash (`#/album/…`), so the window's history works with back/forward buttons.

Much of the player's logic is the Sonara web app's own: the API client and types, the player store, the audio engine (two decks, gapless, crossfade, normalization, EQ), the queue's sync with the server, Sonara Connect, lyrics timing. `scripts/sync-web.mjs` copies those files (listed in `scripts/web-files.json`) from a checkout of Open-Sonara/Sonara into `src/renderer` at the same paths, with a header saying so. Change them in the web app, then sync; don't edit the copies. A few files the player needs differently are its own: `lib/connect/connect-client.ts` (the socket goes to the server, not the page's origin), `lib/auth/auth-provider.tsx`, `lib/desktop/bridge.ts`, `components/notifications/use-notifications.ts`.

The UI itself (`components/`, `features/`, `pages/`) is the player's own, made for a desktop music player.

Settings come in two kinds. The account's (streaming quality, autoplay, crossfade, normalization, the equalizer, speed, how lyrics look, switching to videos) are saved to the server through the shared `usePlaybackPrefs` and `useLyricsPrefs`, so they follow the person to Sonara's other players. This computer's (explicit content, a compact Your Library, song-change notifications, music videos) are in `features/settings/app-prefs.ts`, kept in the page's storage; the speakers are in the shared `lib/player/output-device.ts`; tray, startup and hardware acceleration are the main process's (`settings.json`, hardware acceleration applied before the app is ready, so it asks for a restart).

## API calls and the session token

The player calls `/api/v1/…` on its own origin, exactly like the web app, so there's no CORS and no cookie. The protocol handler (`src/main/app-protocol.ts`) sends those requests to the API proxy (`src/main/proxy.ts`), which forwards them to the connected server through Chromium's network stack with `Authorization: Bearer <token>`, without the browser's cookie jar.

The server signs people in with a `sonara_session` cookie whose value is the session token. The proxy reads that cookie from responses (sign-in, the second sign-in step, the demo, refresh) and stores the token in `accounts.json`, encrypted with Electron's safeStorage (DPAPI on Windows); a cleared cookie (sign-out) removes it. The page never sees the token. Single sign-on and the demo run the server's own sign-in page in a separate window with a throwaway session (`src/main/sign-in-window.ts`); the app takes the cookie from there and closes it.

Sonara Connect's socket can't go through a protocol handler, so the player opens it straight to the server (`wss://server/ws/connect`); `session.webRequest` adds the token and the server's own `Origin` to that request only. The page's Content Security Policy allows exactly that socket.

When the server can't be reached, the proxy answers with the API's error envelope (`503`, code `offline`); the player then opens offline with the downloads. The auth provider asks every 30 seconds (and when the window gets the focus) whether the server is back. It asks with a query of its own: the session's query has no answer yet when the app started offline, and asking that one again would show the loading screen and stop the music. A request that fails this way while the app is open makes it check too (`createQueryClient` in `app.tsx`).

## Reporting plays

The shared `ListeningReporter` and `PlayOutbox` (`lib/player/play-reporting.ts`) report what plays to `POST /playback/events`; what can't be sent waits in the page's IndexedDB, for the account it belongs to, and goes out when the server answers again. `features/player/offline-plays.tsx` adds what only this app knows: that the server is away, and who was signed in last on it (`known-listener.ts`, ids only), because a server that can't be reached can't say whose plays these are. `features/player/play-source.ts` says what music was started from. Signing out reports the play under way while the session still works, then forgets what's left; clearing the listening history forgets waiting plays as well.

## Downloads

`src/main/offline-store.ts` keeps downloaded tracks and their artwork as files under the app's data folder, one folder per server, with an index of which album, playlist or Liked Songs each belongs to (the web app's bookkeeping rules, shared). The proxy serves a downloaded track (with Range requests) and saved artwork from disk before asking the server, so the player has no separate offline path: it plays the same `/api/v1/tracks/…/stream` URL either way. Someone else signing in on the same server clears the previous person's downloads.

## The preload bridge (`window.sonaraDesktop`)

The preload script runs only in the window's main frame and only exposes the bridge on `sonara-app://app`; the main process also checks every IPC message's sender. Its shape is `DesktopApi` in `src/renderer/desktop/api.ts`: the app state (server, signed in, saved servers, preferences, updates) and its change events; connecting, switching and removing servers; signing in with the server's page and signing out; playback reports for the tray and taskbar and their commands; opening links in the browser; app preferences; checking for updates; song-change notifications; restarting the app; and downloads (state, progress events, save, remove, clear, show the folder).

## Security rules

- The window only shows the player. Navigations elsewhere are blocked; web links open in the browser. Video players are the only remote frames (YouTube's privacy-enhanced host, Vimeo, Dailymotion) and get no permissions.
- Pages are sandboxed with context isolation and no Node. Permissions are limited to full screen, writing to the clipboard and choosing the audio output, for the player's own origin.
- The token is never handed to a page, and only the connected server gets it.
- Connecting to a new server is always the person's click: links and the installer only fill in the address.
