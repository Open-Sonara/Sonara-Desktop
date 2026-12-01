/**
 * Runs before the player's scripts, isolated from them, and only in the window's main frame. On the player's own page
 * (`sonara-app://app`) it exposes `window.sonaraDesktop`; anything else (the video players' frames never get a
 * preload) sees nothing. The main process checks the sender of every message as well.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import { Channels, type AppPreference, type AppState, type ConnectResult, type PlaybackCommand, type PlaybackState, type PresenceState } from "../shared/ipc";

function subscribe<T>(channel: string, handler: (value: T) => void): () => void {
  if (typeof handler !== "function") return () => {};
  const listener = (_event: IpcRendererEvent, value: T) => handler(value);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

if (window.location.protocol === "sonara-app:" && window.location.host === "app") {
  contextBridge.exposeInMainWorld("sonaraDesktop", {
    state: (): Promise<AppState> => ipcRenderer.invoke(Channels.state),
    onChanged: (handler: (state: AppState) => void) => subscribe(Channels.changed, handler),
    onNavigate: (handler: (route: string) => void) => subscribe(Channels.navigate, handler),
    connect: (input: string): Promise<ConnectResult> => ipcRenderer.invoke(Channels.connect, String(input)),
    useServer: (origin: string): Promise<AppState> => ipcRenderer.invoke(Channels.useServer, String(origin)),
    removeServer: (origin: string): Promise<AppState> => ipcRenderer.invoke(Channels.removeServer, String(origin)),
    signInWithBrowser: (): Promise<{ ok: boolean }> => ipcRenderer.invoke(Channels.signInWithBrowser),
    signOut: (): Promise<AppState> => ipcRenderer.invoke(Channels.signOut),
    setPlayback: (state: PlaybackState) => ipcRenderer.send(Channels.setPlayback, state),
    setPresence: (state: PresenceState | null) => ipcRenderer.send(Channels.setPresence, state),
    onCommand: (handler: (command: PlaybackCommand) => void) => subscribe(Channels.command, handler),
    openExternal: (url: string) => ipcRenderer.send(Channels.openExternal, String(url)),
    setPreference: (name: AppPreference, value: boolean): Promise<AppState> => ipcRenderer.invoke(Channels.setPreference, name, Boolean(value)),
    checkForUpdates: () => ipcRenderer.send(Channels.checkForUpdates),
    notify: (title: string, body: string, icon?: string | null) => ipcRenderer.send(Channels.notify, { title: String(title), body: String(body), icon: typeof icon === "string" ? icon : null }),
    relaunch: () => ipcRenderer.send(Channels.relaunch),
    offline: {
      state: () => ipcRenderer.invoke(Channels.offlineState),
      onChanged: (handler: (state: unknown) => void) => subscribe(Channels.offlineChanged, handler),
      onProgress: (handler: (progress: unknown) => void) => subscribe(Channels.offlineProgress, handler),
      save: (request: unknown) => ipcRenderer.send(Channels.offlineSave, request),
      remove: (key: string) => ipcRenderer.invoke(Channels.offlineRemove, String(key)),
      clear: () => ipcRenderer.invoke(Channels.offlineClear),
      openFolder: () => ipcRenderer.send(Channels.offlineOpenFolder),
    },
  });
}
