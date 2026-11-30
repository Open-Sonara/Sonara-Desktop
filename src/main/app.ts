import { appendFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  Notification,
  screen,
  session,
  shell,
  Tray,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type MediaAccessPermissionRequest,
  type WebContents,
} from "electron";
import {
  BRIDGE_VERSION,
  Channels,
  type BridgeInfo,
  type ConnectResult,
  type PickerState,
  type PlaybackCommand,
  type PlaybackState,
} from "../shared/ipc";
import { PICKER_URL, serveAppScheme } from "./app-protocol";
import { contextMenuTemplate } from "./context-menu";
import { createLogger, type Logger } from "./log";
import { APP_ORIGIN, decideNavigation, decideNewWindow, offServerHost, originOf } from "./navigation";
import { allowPermission } from "./permissions";
import { readInstallerPreset, setAppUserModelId, setTaskbarButtons } from "./platform/windows";
import { parsePlayback, trayTooltip } from "./playback";
import { findDeepLink, parseDeepLink, parseServerAddress } from "./server-address";
import { checkCandidates, classifyNetworkError, type FetchLike } from "./server-check";
import { forgetServer, rememberServer, SettingsStore } from "./settings";
import { trayMenuTemplate } from "./tray-menu";
import { Updater } from "./updater";
import { initialBounds, MIN_SIZE } from "./window-state";

const PLATFORM_NAMES: Partial<Record<NodeJS.Platform, string>> = { win32: "Windows", darwin: "macOS", linux: "Linux" };
const CLIENT_NAME = "Sonara Desktop";
const HIDDEN_ARG = "--hidden";
const ZOOM_STEP = 0.5;

const fetchInfo: FetchLike = (url, init) => net.fetch(url, init);

/** The app: one window that shows the picker or the connected server, a tray icon, updates. */
export class DesktopApp {
  private store!: SettingsStore;
  private log!: Logger;
  private updater!: Updater;
  private window: BrowserWindow | null = null;
  private tray: Tray | null = null;
  private playback: PlaybackState | null = null;
  private failure: PickerState["failure"] = null;
  private prefill: string | null = null;
  private quitting = false;
  private boundsTimer: NodeJS.Timeout | null = null;
  private crashes: number[] = [];
  private readonly assetsDir = join(__dirname, "assets");
  private readonly platformName = PLATFORM_NAMES[process.platform] ?? process.platform;

  start(argv: readonly string[]): void {
    const userData = app.getPath("userData");
    this.log = createLogger(join(userData, "logs"));
    this.store = new SettingsStore(join(userData, "settings.json"));
    this.log.info(`Sonara ${app.getVersion()} starting (Electron ${process.versions.electron})`);

    if (process.platform === "win32") setAppUserModelId();
    Menu.setApplicationMenu(null);
    serveAppScheme(join(__dirname, "renderer"));
    this.installSessionPolicies();
    this.installIpc();
    this.applyInstallerPreset();
    if (app.isPackaged) app.setAsDefaultProtocolClient("sonara");

    this.updater = new Updater(
      this.log,
      () => this.refreshTray(),
      () => {
        this.quitting = true;
      },
    );
    app.on("before-quit", () => {
      this.quitting = true;
      this.saveBounds();
    });
    app.on("window-all-closed", () => app.quit());

    this.createWindow(!argv.includes(HIDDEN_ARG));
    this.createTray();
    const link = findDeepLink(argv);
    if (link) this.handleDeepLink(link);
    else this.openStart();
    this.updater.start();
  }

  /** Someone started Sonara again (or clicked a `sonara://` link): bring this window forward instead. */
  secondInstance(argv: readonly string[]): void {
    const link = findDeepLink(argv);
    if (link) this.handleDeepLink(link);
    else this.show();
  }

  // ---- Servers ----

  private get serverOrigin(): string | null {
    return this.store.get().current;
  }

  private openStart(): void {
    const current = this.serverOrigin;
    if (current) this.openServer(current);
    else this.showPicker();
  }

  private openServer(origin: string): void {
    const win = this.window;
    if (!win) return;
    this.failure = null;
    this.setPlayback(null);
    this.log.info(`Opening ${origin}`);
    // Failures arrive as did-fail-load, which shows the picker with what went wrong.
    win.loadURL(`${origin}/`).catch(() => {});
  }

  private showPicker(): void {
    const win = this.window;
    if (!win) return;
    this.setPlayback(null);
    win.loadURL(PICKER_URL).catch((error: unknown) => this.log.error("Couldn't show the server picker", error));
  }

  private changeServer(): void {
    this.failure = null;
    this.showPicker();
    this.show();
  }

  private async connect(input: string): Promise<ConnectResult> {
    const parsed = parseServerAddress(input);
    if (!parsed.ok) return { ok: false, kind: "invalid", message: parsed.message };
    const result = await checkCandidates(parsed.candidates, fetchInfo);
    if (!result.ok) {
      this.log.info(`Connecting to ${parsed.candidates.join(" / ")} failed: ${result.kind}`);
      return result;
    }
    this.store.update((s) => rememberServer(s, result.origin, result.version, new Date()));
    this.prefill = null;
    // After the picker has its answer; loading the server replaces the picker page.
    setImmediate(() => this.openServer(result.origin));
    return result;
  }

  private pickerState(): PickerState {
    const settings = this.store.get();
    return {
      appVersion: app.getVersion(),
      platformName: this.platformName,
      servers: settings.servers,
      current: settings.current,
      failure: this.failure,
      prefill: this.prefill,
    };
  }

  private handleDeepLink(link: string): void {
    const parsed = parseDeepLink(link);
    if (!parsed) {
      this.log.warn("Ignored a sonara:// link it doesn't understand");
      this.show();
      return;
    }
    // Never connect straight away: the person sees the address in the picker and confirms it.
    this.prefill = parsed.server;
    this.failure = null;
    this.showPicker();
    this.show();
  }

  private applyInstallerPreset(): void {
    const preset = process.platform === "win32" ? readInstallerPreset() : null;
    if (!preset || preset === this.store.get().presetApplied) return;
    const parsed = parseServerAddress(preset);
    if (!parsed.ok) {
      this.log.warn(`The installer's server address isn't valid: ${parsed.message}`);
      return;
    }
    const origin = parsed.candidates[0]!;
    this.store.update((s) => ({ ...rememberServer(s, origin, null, new Date()), presetApplied: preset }));
    this.log.info(`Added ${origin} from the installer`);
  }

  // ---- Window ----

  private createWindow(visible: boolean): void {
    const primary = screen.getPrimaryDisplay();
    const areas = [primary.workArea, ...screen.getAllDisplays().filter((d) => d.id !== primary.id).map((d) => d.workArea)];
    const bounds = initialBounds(this.store.get().window, areas);
    const win = new BrowserWindow({
      ...(bounds.x !== undefined && bounds.y !== undefined ? { x: bounds.x, y: bounds.y } : {}),
      width: bounds.width,
      height: bounds.height,
      minWidth: MIN_SIZE.width,
      minHeight: MIN_SIZE.height,
      show: false,
      title: "Sonara",
      backgroundColor: nativeTheme.shouldUseDarkColors ? "#0b0d10" : "#f6f7f9",
      ...(app.isPackaged ? {} : { icon: join(this.assetsDir, "icon.png") }),
      autoHideMenuBar: true,
      webPreferences: {
        preload: join(__dirname, "preload.js"),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webviewTag: false,
        spellcheck: true,
        safeDialogs: true,
        navigateOnDragDrop: false,
        // Crossfades, gapless changes and the sleep timer run on timers; keep them on time while the window is hidden.
        backgroundThrottling: false,
      },
    });
    this.window = win;
    if (bounds.maximized) win.maximize();

    let shown = false;
    const reveal = () => {
      if (shown || !visible || win.isDestroyed()) return;
      shown = true;
      win.show();
    };
    win.once("ready-to-show", reveal);
    setTimeout(reveal, 1500);

    win.on("close", (event) => {
      this.saveBounds();
      if (this.quitting || !this.store.get().closeToTray) return;
      event.preventDefault();
      win.hide();
      this.showTrayHintOnce();
    });
    win.on("closed", () => {
      this.window = null;
    });
    win.on("resize", () => this.saveBoundsSoon());
    win.on("move", () => this.saveBoundsSoon());
    win.on("maximize", () => this.saveBoundsSoon());
    win.on("unmaximize", () => this.saveBoundsSoon());
    const refreshButtons = () => setTaskbarButtons(win, this.playback, this.assetsDir, (c) => this.command(c));
    // Windows forgets the buttons while the window is hidden, and the glyphs follow the taskbar's light or dark theme.
    win.on("show", refreshButtons);
    nativeTheme.on("updated", () => {
      if (!win.isDestroyed()) refreshButtons();
    });
    win.on("app-command", (_event, command) => {
      if (command === "browser-backward") this.goBack();
      else if (command === "browser-forward") this.goForward();
    });

    this.wireWebContents(win.webContents);
  }

  private wireWebContents(wc: WebContents): void {
    wc.on("will-navigate", (event) => {
      const decision = decideNavigation(event.url, this.serverOrigin, wc.getURL());
      if (decision === "allow") return;
      event.preventDefault();
      if (decision === "external") this.openExternal(event.url);
    });
    wc.setWindowOpenHandler(({ url }) => {
      if (decideNewWindow(url) === "external") this.openExternal(url);
      return { action: "deny" };
    });

    wc.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      // -3 is ERR_ABORTED: another navigation replaced this one.
      if (!isMainFrame || errorCode === -3) return;
      const origin = originOf(validatedURL);
      this.log.warn(`Loading ${origin ?? "a page"} failed: ${errorDescription} (${errorCode})`);
      if (origin && origin === this.serverOrigin) {
        const failure = classifyNetworkError(new Error(errorDescription));
        this.failure = { origin, kind: failure.kind, message: failure.message };
        this.showPicker();
      }
    });
    wc.on("did-navigate", (_event, url, httpResponseCode) => {
      // A new page: whatever the last one reported about playback is gone with it.
      this.setPlayback(null);
      const origin = originOf(url);
      if (origin && origin === this.serverOrigin && httpResponseCode >= 500) {
        this.log.warn(`${origin} answered ${httpResponseCode}`);
        this.failure = {
          origin,
          kind: "server-error",
          message: `The server answered with an error (${httpResponseCode}). If Sonara is starting or updating, try again in a minute.`,
        };
        this.showPicker();
      }
      this.updateTitleForSite();
    });
    wc.on("page-title-updated", (event) => {
      if (offServerHost(wc.getURL(), this.serverOrigin)) {
        event.preventDefault();
        this.updateTitleForSite();
      }
    });
    wc.on("did-finish-load", () => wc.setZoomLevel(this.store.get().zoomLevel));
    wc.on("zoom-changed", (_event, direction) => this.zoom(direction === "in" ? ZOOM_STEP : -ZOOM_STEP));
    wc.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown") return;
      if (this.handleShortcut(input)) event.preventDefault();
    });
    wc.on("context-menu", (_event, params) => {
      const url = wc.getURL();
      const template = contextMenuTemplate(
        params,
        {
          canGoBack: wc.navigationHistory.canGoBack(),
          canGoForward: wc.navigationHistory.canGoForward(),
          offServer: offServerHost(url, this.serverOrigin) !== null,
          onPicker: originOf(url) === APP_ORIGIN,
        },
        {
          replaceMisspelling: (word) => wc.replaceMisspelling(word),
          addToDictionary: (word) => wc.session.addWordToSpellCheckerDictionary(word),
          openExternal: (link) => this.openExternal(link),
          copyText: (text) => clipboard.writeText(text),
          back: () => this.goBack(),
          forward: () => this.goForward(),
          reload: () => wc.reload(),
          backToServer: () => this.backToServer(),
          changeServer: () => this.changeServer(),
        },
      );
      if (template.length > 0 && this.window) Menu.buildFromTemplate(template).popup({ window: this.window });
    });
    wc.on("render-process-gone", (_event, details) => {
      this.log.error(`The page stopped: ${details.reason} (${details.exitCode})`);
      if (details.reason === "clean-exit") return;
      const now = Date.now();
      this.crashes = [...this.crashes.filter((t) => now - t < 60_000), now];
      if (this.crashes.length > 3) {
        this.failure = null;
        this.showPicker();
      } else if (this.serverOrigin) {
        this.openServer(this.serverOrigin);
      } else {
        this.showPicker();
      }
    });
  }

  /** On a sign-in page the title names that site, so it's always clear when the window isn't the server. */
  private updateTitleForSite(): void {
    const win = this.window;
    if (!win) return;
    const host = offServerHost(win.webContents.getURL(), this.serverOrigin);
    if (host) win.setTitle(`${host} — Sonara`);
  }

  private handleShortcut(input: Electron.Input): boolean {
    const wc = this.window?.webContents;
    if (!wc) return false;
    const ctrl = input.control || input.meta;
    const key = input.key;
    if (key === "F12" || (ctrl && input.shift && key.toLowerCase() === "i")) {
      wc.toggleDevTools();
      return true;
    }
    if (key === "F5" || (ctrl && key.toLowerCase() === "r")) {
      if (input.shift || (ctrl && key === "F5")) wc.reloadIgnoringCache();
      else wc.reload();
      return true;
    }
    if ((input.alt && key === "ArrowLeft") || key === "BrowserBack") {
      this.goBack();
      return true;
    }
    if ((input.alt && key === "ArrowRight") || key === "BrowserForward") {
      this.goForward();
      return true;
    }
    if (ctrl && (key === "=" || key === "+")) {
      this.zoom(ZOOM_STEP);
      return true;
    }
    if (ctrl && key === "-") {
      this.zoom(-ZOOM_STEP);
      return true;
    }
    if (ctrl && key === "0") {
      this.zoom(null);
      return true;
    }
    return false;
  }

  private zoom(step: number | null): void {
    const wc = this.window?.webContents;
    if (!wc) return;
    const level = step === null ? 0 : Math.min(Math.max(wc.getZoomLevel() + step, -3), 5);
    wc.setZoomLevel(level);
    this.store.update((s) => ({ ...s, zoomLevel: level }));
  }

  private goBack(): void {
    const history = this.window?.webContents.navigationHistory;
    if (history?.canGoBack()) history.goBack();
  }

  private goForward(): void {
    const history = this.window?.webContents.navigationHistory;
    if (history?.canGoForward()) history.goForward();
  }

  private backToServer(): void {
    if (this.serverOrigin) this.openServer(this.serverOrigin);
    else this.showPicker();
  }

  private show(): void {
    const win = this.window;
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }

  private saveBoundsSoon(): void {
    if (this.boundsTimer) clearTimeout(this.boundsTimer);
    this.boundsTimer = setTimeout(() => this.saveBounds(), 500);
  }

  private saveBounds(): void {
    const win = this.window;
    if (!win || win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    const b = win.getNormalBounds();
    this.store.update((s) => ({ ...s, window: { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() } }));
  }

  private showTrayHintOnce(): void {
    if (this.store.get().trayHintShown || !Notification.isSupported()) return;
    this.store.update((s) => ({ ...s, trayHintShown: true }));
    new Notification({
      title: "Sonara is still running",
      body: "Music keeps playing. Open Sonara or quit it from its icon in the taskbar’s notification area.",
    }).show();
  }

  // ---- Playback, tray, taskbar ----

  private setPlayback(state: PlaybackState | null): void {
    this.playback = state;
    this.refreshTray();
    if (this.window) setTaskbarButtons(this.window, state, this.assetsDir, (c) => this.command(c));
  }

  private command(command: PlaybackCommand): void {
    const wc = this.window?.webContents;
    if (!wc || !this.playback?.available) return;
    wc.send(Channels.bridgeCommand, command);
  }

  private createTray(): void {
    const tray = new Tray(nativeImage.createFromPath(join(this.assetsDir, "tray.png")));
    tray.on("click", () => this.show());
    this.tray = tray;
    this.refreshTray();
  }

  private openAtLogin(): boolean {
    return app.isPackaged && app.getLoginItemSettings({ args: [HIDDEN_ARG] }).openAtLogin;
  }

  private refreshTray(): void {
    const tray = this.tray;
    if (!tray || tray.isDestroyed()) return;
    tray.setToolTip(trayTooltip(this.playback));
    const template = trayMenuTemplate(
      {
        playback: this.playback,
        closeToTray: this.store.get().closeToTray,
        openAtLogin: this.openAtLogin(),
        openAtLoginSupported: app.isPackaged,
        update: this.updater.state,
      },
      {
        show: () => this.show(),
        command: (c) => this.command(c),
        changeServer: () => this.changeServer(),
        setCloseToTray: (value) => {
          this.store.update((s) => ({ ...s, closeToTray: value }));
          this.refreshTray();
        },
        setOpenAtLogin: (value) => {
          app.setLoginItemSettings({ openAtLogin: value, args: [HIDDEN_ARG] });
          this.refreshTray();
        },
        checkForUpdates: () => this.updater.check(true),
        restartToUpdate: () => this.updater.restartToUpdate(),
        quit: () => {
          this.quitting = true;
          app.quit();
        },
      },
    );
    tray.setContextMenu(Menu.buildFromTemplate(template));
  }

  // ---- Security ----

  private openExternal(url: string): void {
    if (decideNewWindow(url) !== "external") return;
    const log = !app.isPackaged ? process.env.SONARA_DESKTOP_E2E_EXTERNAL_LOG : undefined;
    if (log) {
      // End-to-end tests record links instead of opening a browser.
      appendFileSync(log, `${url}\n`, "utf8");
      return;
    }
    shell.openExternal(url).catch((error: unknown) => this.log.warn("Couldn't open a link in the browser", error));
  }

  private installSessionPolicies(): void {
    const ses = session.defaultSession;
    ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
      const media = details as MediaAccessPermissionRequest;
      callback(
        allowPermission(permission, this.serverOrigin, {
          requestingOrigin: originOf(details.requestingUrl),
          isMainFrame: details.isMainFrame,
          mediaTypes: media.mediaTypes ?? [],
        }),
      );
    });
    ses.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) =>
      allowPermission(permission, this.serverOrigin, {
        requestingOrigin: originOf(requestingOrigin),
        isMainFrame: details.isMainFrame,
        mediaTypes: details.mediaType ? [details.mediaType] : [],
      }),
    );
    ses.setDevicePermissionHandler(() => false);

    app.on("web-contents-created", (_event, contents) => {
      contents.on("will-attach-webview", (event) => event.preventDefault());
      contents.setWindowOpenHandler(() => ({ action: "deny" }));
    });
  }

  /** The sender is the connected server's page in the window's main frame. */
  private fromServer(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
    const frame = event.senderFrame;
    const current = this.serverOrigin;
    return Boolean(this.window && event.sender === this.window.webContents && frame && !frame.parent && current && originOf(frame.url) === current);
  }

  private fromPicker(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
    const frame = event.senderFrame;
    return Boolean(this.window && event.sender === this.window.webContents && frame && !frame.parent && originOf(frame.url) === APP_ORIGIN);
  }

  private installIpc(): void {
    ipcMain.on(Channels.bridgeInfo, (event) => {
      const info: BridgeInfo = {
        version: BRIDGE_VERSION,
        platform: process.platform,
        appVersion: app.getVersion(),
        deviceName: hostname().trim().slice(0, 80) || `Sonara for ${this.platformName}`,
        clientName: CLIENT_NAME,
      };
      event.returnValue = this.fromServer(event) ? info : null;
    });
    ipcMain.on(Channels.bridgePlayback, (event, raw: unknown) => {
      if (this.fromServer(event)) this.setPlayback(parsePlayback(raw));
    });

    ipcMain.handle(Channels.pickerState, (event) => {
      if (!this.fromPicker(event)) throw new Error("Not allowed");
      return this.pickerState();
    });
    ipcMain.handle(Channels.pickerConnect, (event, input: unknown) => {
      if (!this.fromPicker(event)) throw new Error("Not allowed");
      return this.connect(typeof input === "string" ? input : "");
    });
    ipcMain.handle(Channels.pickerRemove, (event, origin: unknown) => {
      if (!this.fromPicker(event)) throw new Error("Not allowed");
      if (typeof origin === "string") {
        this.store.update((s) => forgetServer(s, origin));
        if (this.failure?.origin === origin) this.failure = null;
      }
      return this.pickerState();
    });
  }
}

