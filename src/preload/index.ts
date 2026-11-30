/**
 * Runs before page scripts in the window's main frame (never in iframes), isolated from the page.
 *
 * - On the picker (`sonara-app://app`) it exposes `window.sonaraPicker`.
 * - On the connected server it exposes `window.sonaraDesktop`, the bridge the Sonara web UI uses for the tray menu,
 *   the taskbar buttons and its Connect device name (docs/BRIDGE.md). The main process decides whether this page is
 *   the connected server; on any other site (a sign-in page) the bridge isn't there.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import { Channels, type BridgeInfo, type ConnectResult, type PickerState, type PlaybackCommand, type PlaybackState } from "../shared/ipc";

/** Clicks on links to other sites open in the browser; sign-in redirects started by scripts stay in the window. */
function openOtherSitesInBrowser(serverOrigin: string): void {
  window.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    const anchor = target?.closest("a[href]");
    if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download")) return;
    if (anchor.target && anchor.target !== "_self") return; // New-window links already go to the browser.
    let url: URL;
    try {
      url = new URL(anchor.href);
    } catch {
      return;
    }
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.origin === serverOrigin) return;
    event.preventDefault();
    window.open(url.href, "_blank", "noopener");
  });
}

if (window.location.protocol === "sonara-app:") {
  contextBridge.exposeInMainWorld("sonaraPicker", {
    state: (): Promise<PickerState> => ipcRenderer.invoke(Channels.pickerState),
    connect: (input: string): Promise<ConnectResult> => ipcRenderer.invoke(Channels.pickerConnect, String(input)),
    remove: (origin: string): Promise<PickerState> => ipcRenderer.invoke(Channels.pickerRemove, String(origin)),
  });
} else if (window.location.protocol === "https:" || window.location.protocol === "http:") {
  const info = ipcRenderer.sendSync(Channels.bridgeInfo) as BridgeInfo | null;
  if (info) {
    contextBridge.exposeInMainWorld("sonaraDesktop", {
      version: info.version,
      platform: info.platform,
      appVersion: info.appVersion,
      deviceName: info.deviceName,
      clientName: info.clientName,
      setPlayback(state: PlaybackState): void {
        ipcRenderer.send(Channels.bridgePlayback, state);
      },
      onCommand(handler: (command: PlaybackCommand) => void): () => void {
        if (typeof handler !== "function") return () => {};
        const listener = (_event: IpcRendererEvent, command: PlaybackCommand) => handler(command);
        ipcRenderer.on(Channels.bridgeCommand, listener);
        return () => {
          ipcRenderer.removeListener(Channels.bridgeCommand, listener);
        };
      },
    });
    openOtherSitesInBrowser(window.location.origin);
  }
}
