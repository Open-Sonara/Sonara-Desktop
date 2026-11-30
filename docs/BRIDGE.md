# The desktop bridge (`window.sonaraDesktop`)

The desktop app shows the Sonara web UI from the server someone connected to. On that server's pages, and only there, the preload script adds `window.sonaraDesktop`. The web UI uses it to:

- register with Sonara Connect as a desktop app (`device_type: "desktop"`) with the computer's name;
- report playback, so the tray menu and the taskbar buttons show what's playing and can control it;
- receive play/pause, next and previous from the tray menu and taskbar buttons.

Everything else the app does (media keys, the Windows media overlay) works through the browser's own Media Session API and needs no bridge.

The web UI side lives in the main repository: `web/src/lib/desktop/bridge.ts` and `web/src/components/desktop/desktop-integration.tsx`.

## Version 1

```ts
interface SonaraDesktopBridge {
  version: 1;
  platform: "win32" | "darwin" | "linux";
  /** The desktop app's version, e.g. "0.1.0". */
  appVersion: string;
  /** The computer's name, for the Connect device. */
  deviceName: string;
  /** "Sonara Desktop", for the Connect device's client_name. */
  clientName: string;
  setPlayback(state: PlaybackState): void;
  /** Returns a function that removes the handler. */
  onCommand(handler: (command: "toggle" | "next" | "previous") => void): () => void;
}

interface PlaybackState {
  /** There is something to play: a queue here, or a track on the device this window controls. */
  available: boolean;
  playing: boolean;
  canPrevious: boolean;
  canNext: boolean;
  title: string | null;
  artist: string | null;
  /** The other device's name while this window works as a remote for it. */
  device: string | null;
}
```

The web UI checks `version === 1` before using the bridge. A change the web UI has to know about gets a new version; additions that older web UIs can ignore don't.

## Rules

- **Only the connected server.** The main process answers a bridge message only when it comes from the window's main frame and that frame's origin is the server the person connected to. Iframes (including the sandboxed frames modules use) and other sites (a sign-in page the server sent the window to) don't get the bridge.
- **Reports are checked.** `setPlayback` fields are type-checked, text is trimmed to 200 characters and control characters are removed. Anything else in the object is dropped.
- **No controls without a report.** The tray menu and the taskbar only show playback controls after the page has reported playback. A server whose web UI predates the bridge never reports, so the app never shows controls that would do nothing. The report is cleared whenever the window loads a new page.
- **Commands are suggestions.** The web UI decides what a command does: on this device it uses the local player, while controlling another device it sends a Connect command, exactly like its own buttons.
