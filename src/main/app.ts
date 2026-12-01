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
  safeStorage,
  screen,
  session,
  shell,
  Tray,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type WebContents,
} from "electron";
import { Channels, type AppPreference, type AppState, type ConnectResult, type PlaybackCommand, type PlaybackState } from "../shared/ipc";
import { AccountStore } from "./accounts";
import { APP_ORIGIN, APP_URL, serveApp } from "./app-protocol";
import { contextMenuTemplate } from "./context-menu";
import { createLogger, type Logger } from "./log";
import { decideNavigation, decideNewWindow, originOf } from "./navigation";
import { OfflineStore, streamedTrackId, type SaveRequest } from "./offline-store";
import { allowPermission } from "./permissions";
import { readInstallerPreset, setAppUserModelId, setTaskbarButtons } from "./platform/windows";
import { parsePlayback, parsePresence, trayTooltip } from "./playback";
import { proxyToServer } from "./proxy";
import { findDeepLink, parseDeepLink, parseServerAddress } from "./server-address";
import { checkCandidates, type FetchLike } from "./server-check";
import { forgetServer, rememberServer, SettingsStore } from "./settings";
import { signInWithServerPage } from "./sign-in-window";
import { trayMenuTemplate } from "./tray-menu";
import { Updater } from "./updater";
import { readLimited, upstreamRequest } from "./upstream";
import { DiscordPresence, discordAppId } from "./discord";
import { initialBounds, MIN_SIZE } from "./window-state";

/**
 * End-to-end tests on a developer’s computer run the window out of sight: off-screen, never taking the focus, without a
 * taskbar button (installed builds never do).
 */
const IN_BACKGROUND = !app.isPackaged && process.env.SONARA_DESKTOP_E2E_BACKGROUND === "1";

const PLATFORM_NAMES: Partial<Record<NodeJS.Platform, string>> = { win32: "Windows", darwin: "macOS", linux: "Linux" };
const HIDDEN_ARG = "--hidden";
const ZOOM_STEP = 0.5;
const TITLE_BAR_HEIGHT = 48;

const fetchInfo: FetchLike = (url, init) => net.fetch(url, init);

/** The app: one window with the player, the API proxy and downloads behind it, a tray icon, updates. */
export class DesktopApp {
  private store!: SettingsStore;
  private accounts!: AccountStore;
  private offline!: OfflineStore;
  private log!: Logger;
  private updater!: Updater;
  private window: BrowserWindow | null = null;
  private tray: Tray | null = null;
  private playback: PlaybackState | null = null;
  private prefill: string | null = null;
  private quitting = false;
  private boundsTimer: NodeJS.Timeout | null = null;
  private offlineTimer: NodeJS.Timeout | null = null;
  private progressTimer: NodeJS.Timeout | null = null;
  private crashes: number[] = [];
  private readonly assetsDir = join(__dirname, "assets");
  private readonly platformName = PLATFORM_NAMES[process.platform] ?? process.platform;
  private startedWithAcceleration = true;
  private discord: DiscordPresence | null = null;

  start(argv: readonly string[]): void {
    const userData = app.getPath("userData");
    this.log = createLogger(join(userData, "logs"));
    this.store = new SettingsStore(join(userData, "settings.json"));
    this.startedWithAcceleration = this.store.get().hardwareAcceleration;
    this.accounts = new AccountStore(join(userData, "accounts.json"), {
      available: () => safeStorage.isEncryptionAvailable(),
      encrypt: (plain) => safeStorage.encryptString(plain).toString("base64"),
      decrypt: (stored) => safeStorage.decryptString(Buffer.from(stored, "base64")),
    });
    this.offline = new OfflineStore(
      join(userData, "offline"),
      () => this.offlineChangedSoon(),
      () => this.offlineProgressSoon(),
    );
    this.discord = new DiscordPresence(discordAppId(), () => this.emitChanged());
    if (discordAppId()) this.discord.setEnabled(this.store.get().discordPresence);
    this.log.info(`Sonara ${app.getVersion()} starting (Electron ${process.versions.electron})`);

    if (process.platform === "win32") setAppUserModelId();
    Menu.setApplicationMenu(null);
    serveApp({
      rendererDir: join(__dirname, "renderer"),
      api: (request, url) => this.handleApi(request, url),
      serverOrigin: () => this.serverOrigin,
    });
    this.installSessionPolicies();
    this.installIpc();
    this.applyInstallerPreset();
    if (app.isPackaged) app.setAsDefaultProtocolClient("sonara");
    this.useOfflineFor(this.serverOrigin);

    this.updater = new Updater(
      this.log,
      () => {
        this.refreshTray();
        this.emitChanged();
      },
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
    this.updater.start();
  }

  /** Someone started Sonara again (or clicked a `sonara://` link): bring this window forward instead. */
  secondInstance(argv: readonly string[]): void {
    const link = findDeepLink(argv);
    if (link) this.handleDeepLink(link);
    else this.show();
  }

  // ---- Servers and sign-in ----

  private get serverOrigin(): string | null {
    return this.store.get().current;
  }

  private appState(): AppState {
    const settings = this.store.get();
    const current = settings.servers.find((s) => s.origin === settings.current) ?? null;
    return {
      appVersion: app.getVersion(),
      platform: process.platform,
      platformName: this.platformName,
      deviceName: hostname().trim().slice(0, 64) || `Sonara for ${this.platformName}`,
      server: current ? { origin: current.origin, version: current.version } : null,
      signedIn: Boolean(current && this.accounts.token(current.origin)),
      servers: settings.servers,
      prefill: this.prefill,
      preferences: {
        closeToTray: settings.closeToTray,
        openAtLogin: this.openAtLogin(),
        openAtLoginSupported: app.isPackaged,
        hardwareAcceleration: settings.hardwareAcceleration,
        discordPresence: settings.discordPresence,
        discordCover: settings.discordCover,
      },
      discord: { available: Boolean(discordAppId()), status: this.discord?.status ?? "off" },
      restartNeeded: settings.hardwareAcceleration !== this.startedWithAcceleration,
      update: this.updater.state,
    };
  }

  private emitChanged(): void {
    const wc = this.window?.webContents;
    if (wc && !wc.isDestroyed()) wc.send(Channels.changed, this.appState());
  }

  /**
   * The server's downloads, open to the account signed in there as far as it's known (also without a connection), then
   * checked with the server.
   */
  private useOfflineFor(origin: string | null): void {
    this.offline.useServer(origin);
    this.offline.setAccount(origin ? this.accounts.user(origin) : null);
    if (origin) void this.confirmAccount(origin);
  }

  private readonly confirming = new Map<string, Promise<string | null>>();

  /**
   * Asks the server whose session the stored token is, and remembers it: downloads open only for the account that made
   * them. Without a connection, what was confirmed before stands.
   */
  private confirmAccount(origin: string): Promise<string | null> {
    const running = this.confirming.get(origin);
    if (running) return running;
    const check = (async () => {
      const token = this.accounts.token(origin);
      if (token) {
        try {
          const response = await upstreamRequest(`${origin}/api/v1/auth/me`, { method: "GET", headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
          const body = await readLimited(response.body, 1_000_000);
          if (response.status === 200) {
            const id = (JSON.parse(body) as { user?: { id?: unknown } }).user?.id;
            if (typeof id === "string" && id) this.accounts.setUser(origin, id, token);
          } else if (response.status === 401) {
            this.accounts.setUser(origin, null, token);
          }
        } catch {
          // The server can't be reached (or answered nonsense): what was confirmed before stands.
        }
      }
      if (origin === this.serverOrigin) this.offline.setAccount(this.accounts.user(origin));
      return this.accounts.user(origin);
    })().finally(() => this.confirming.delete(origin));
    this.confirming.set(origin, check);
    return check;
  }

  private selectServer(origin: string | null): void {
    this.useOfflineFor(origin);
    this.setPlayback(null);
    this.emitChanged();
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
    this.selectServer(result.origin);
    return result;
  }

  private onSessionToken(origin: string, token: string | null): void {
    const previous = this.accounts.token(origin);
    this.accounts.setToken(origin, token);
    if (token !== previous && origin === this.serverOrigin) {
      // Signed out, or a new session (perhaps someone else's): downloads close until the server says whose it is.
      this.offline.setAccount(this.accounts.user(origin));
      if (token) void this.confirmAccount(origin);
    }
    if (Boolean(previous) !== Boolean(token) && origin === this.serverOrigin) this.emitChanged();
  }

  private async handleApi(request: Request, url: URL): Promise<Response> {
    if (request.method === "GET") {
      // Downloads play from disk, also while the server is reachable.
      const trackId = streamedTrackId(url.pathname);
      if (trackId) {
        const local = this.offline.serveTrack(trackId, request.headers.get("range"));
        if (local) return local;
      }
      const art = this.offline.serveArt(`${url.pathname}${url.search}`);
      if (art) return art;
    }
    const origin = this.serverOrigin;
    if (!origin) {
      return new Response(JSON.stringify({ error: { code: "no_server", message: "Choose a Sonara server first." } }), {
        status: 503,
        headers: { "content-type": "application/json" },
      });
    }
    return proxyToServer(request, origin, this.accounts.token(origin), (token) => this.onSessionToken(origin, token));
  }

  private handleDeepLink(link: string): void {
    const parsed = parseDeepLink(link);
    if (!parsed) {
      this.log.warn("Ignored a sonara:// link it doesn't understand");
      this.show();
      return;
    }
    // Never connect straight away: the person sees the address and confirms it.
    this.prefill = parsed.server;
    this.emitChanged();
    this.navigate("/servers");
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
      // Tests running in the background: off-screen, without a taskbar button.
      ...(IN_BACKGROUND ? { x: -32000, y: -32000, skipTaskbar: true } : {}),
      width: bounds.width,
      height: bounds.height,
      minWidth: MIN_SIZE.width,
      minHeight: MIN_SIZE.height,
      show: false,
      title: "Sonara",
      backgroundColor: "#000000",
      ...(app.isPackaged ? {} : { icon: join(this.assetsDir, "icon.png") }),
      // The player draws its own title bar; Windows keeps its native minimize, maximize and close buttons over it.
      titleBarStyle: "hidden",
      ...(process.platform === "darwin"
        ? { trafficLightPosition: { x: 16, y: 16 } }
        : { titleBarOverlay: { color: "#000000", symbolColor: "#e8ecf1", height: TITLE_BAR_HEIGHT } }),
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
      if (IN_BACKGROUND) win.showInactive();
      else win.show();
    };
    win.once("ready-to-show", reveal);
    setTimeout(reveal, 2000);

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
    win.loadURL(APP_URL).catch((error: unknown) => this.log.error("Couldn't load the player", error));
  }

  private wireWebContents(wc: WebContents): void {
    wc.on("will-navigate", (event) => {
      const decision = decideNavigation(event.url);
      if (decision === "allow") return;
      event.preventDefault();
      if (decision === "external") this.openExternal(event.url);
    });
    wc.setWindowOpenHandler(({ url }) => {
      if (decideNewWindow(url) === "external") this.openExternal(url);
      return { action: "deny" };
    });
    wc.on("did-finish-load", () => wc.setZoomLevel(this.store.get().zoomLevel));
    wc.on("zoom-changed", (_event, direction) => this.zoom(direction === "in" ? ZOOM_STEP : -ZOOM_STEP));
    wc.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown") return;
      if (this.handleShortcut(input)) event.preventDefault();
    });
    wc.on("context-menu", (_event, params) => {
      // The player has its own menus for tracks and pages; this one covers text fields and selected text.
      const template = contextMenuTemplate(
        params,
        { canGoBack: false, canGoForward: false, offServer: false, onPicker: true },
        {
          replaceMisspelling: (word) => wc.replaceMisspelling(word),
          addToDictionary: (word) => wc.session.addWordToSpellCheckerDictionary(word),
          openExternal: (link) => this.openExternal(link),
          copyText: (text) => clipboard.writeText(text),
          back: () => this.goBack(),
          forward: () => this.goForward(),
          reload: () => wc.reload(),
          backToServer: () => undefined,
          changeServer: () => this.navigate("/servers"),
        },
      );
      if (template.length > 0 && this.window) Menu.buildFromTemplate(template).popup({ window: this.window });
    });
    wc.on("render-process-gone", (_event, details) => {
      this.log.error(`The player stopped: ${details.reason} (${details.exitCode})`);
      if (details.reason === "clean-exit") return;
      const now = Date.now();
      this.crashes = [...this.crashes.filter((t) => now - t < 60_000), now];
      if (this.crashes.length <= 3) wc.loadURL(APP_URL).catch(() => undefined);
    });
  }

  private handleShortcut(input: Electron.Input): boolean {
    const wc = this.window?.webContents;
    if (!wc) return false;
    const ctrl = input.control || input.meta;
    const key = input.key;
    if (ctrl && input.shift && key.toLowerCase() === "i") {
      wc.toggleDevTools();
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

  /** Opens a page of the player (`/servers`, `/settings`). */
  private navigate(route: string): void {
    const wc = this.window?.webContents;
    if (wc && !wc.isDestroyed()) wc.send(Channels.navigate, route);
  }

  private show(): void {
    const win = this.window;
    if (!win) return;
    if (IN_BACKGROUND) {
      win.showInactive();
      return;
    }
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
    wc.send(Channels.command, command);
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

  private setPreference(name: AppPreference, value: boolean): void {
    if (name === "closeToTray") this.store.update((s) => ({ ...s, closeToTray: value }));
    if (name === "openAtLogin" && app.isPackaged) app.setLoginItemSettings({ openAtLogin: value, args: [HIDDEN_ARG] });
    if (name === "hardwareAcceleration") this.store.update((s) => ({ ...s, hardwareAcceleration: value }));
    if (name === "discordPresence") {
      this.store.update((s) => ({ ...s, discordPresence: value }));
      this.discord?.setEnabled(value);
    }
    // The player sends the status again with or without the cover once it sees the change.
    if (name === "discordCover") this.store.update((s) => ({ ...s, discordCover: value }));
    this.refreshTray();
    this.emitChanged();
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
        changeServer: () => {
          this.navigate("/servers");
          this.show();
        },
        setCloseToTray: (value) => this.setPreference("closeToTray", value),
        setOpenAtLogin: (value) => this.setPreference("openAtLogin", value),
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

  /** A desktop notification for the song that just started, when the window isn't in front. */
  private notifyTrack(raw: unknown): void {
    if (!raw || typeof raw !== "object" || !Notification.isSupported()) return;
    const { title, body, icon } = raw as { title?: unknown; body?: unknown; icon?: unknown };
    if (typeof title !== "string" || !title.trim()) return;
    const win = this.window;
    if (win && win.isVisible() && win.isFocused()) return;
    // The cover, drawn small by the player as a PNG (the server's thumbnails are WebP, which notifications can't show).
    const image = typeof icon === "string" && icon.startsWith("data:image/png;base64,") && icon.length < 400_000 ? nativeImage.createFromDataURL(icon) : null;
    const notification = new Notification({
      title: title.slice(0, 120),
      body: typeof body === "string" ? body.slice(0, 200) : "",
      silent: true,
      ...(image && !image.isEmpty() ? { icon: image } : {}),
    });
    notification.on("click", () => this.show());
    notification.show();
  }

  // ---- Downloads ----

  /** How far each song in a running download is, for the rings in song lists (at most five times a second). */
  private offlineProgressSoon(): void {
    if (this.progressTimer) return;
    this.progressTimer = setTimeout(() => {
      this.progressTimer = null;
      const wc = this.window?.webContents;
      if (wc && !wc.isDestroyed()) wc.send(Channels.offlineProgress, this.offline.trackProgress());
    }, 200);
  }

  private offlineChangedSoon(): void {
    if (this.offlineTimer) return;
    this.offlineTimer = setTimeout(() => {
      this.offlineTimer = null;
      const wc = this.window?.webContents;
      if (wc && !wc.isDestroyed()) wc.send(Channels.offlineChanged, this.offline.state());
    }, 200);
  }

  private async saveOffline(raw: unknown): Promise<void> {
    const origin = this.serverOrigin;
    if (!origin || !raw || typeof raw !== "object") return;
    const request = raw as SaveRequest;
    if (!Array.isArray(request.tracks) || !request.user || typeof request.user.id !== "string") return;
    if (!["album", "playlist", "liked"].includes(request.kind)) return;
    // Downloads are made for the account the server says is signed in, never for one the page names.
    const account = this.accounts.user(origin) ?? (await this.confirmAccount(origin));
    if (!account || account !== request.user.id || origin !== this.serverOrigin) return;
    this.offline.save(request, (path, signal) => {
      const token = this.accounts.token(origin);
      return upstreamRequest(`${origin}${path}`, {
        method: "GET",
        headers: token ? { authorization: `Bearer ${token}` } : {},
        signal,
      });
    });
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
      callback(allowPermission(permission, APP_ORIGIN, { requestingOrigin: originOf(details.requestingUrl), isMainFrame: details.isMainFrame }));
    });
    ses.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) =>
      allowPermission(permission, APP_ORIGIN, { requestingOrigin: originOf(requestingOrigin), isMainFrame: details.isMainFrame }),
    );
    ses.setDevicePermissionHandler(() => false);
    // Sonara Connect's socket goes straight to the server: it gets the session token, and the server's own origin so
    // its origin check passes.
    ses.webRequest.onBeforeSendHeaders({ urls: ["ws://*/*", "wss://*/*"] }, (details, callback) => {
      const origin = this.serverOrigin;
      const token = origin ? this.accounts.token(origin) : null;
      const socketOrigin = origin?.replace(/^http/, "ws");
      if (!origin || !token || !socketOrigin || !details.url.startsWith(`${socketOrigin}/`)) {
        callback({ requestHeaders: details.requestHeaders });
        return;
      }
      const headers = { ...details.requestHeaders };
      for (const name of Object.keys(headers)) if (/^(cookie|origin|authorization)$/i.test(name)) delete headers[name];
      headers.Authorization = `Bearer ${token}`;
      headers.Origin = origin;
      callback({ requestHeaders: headers });
    });

    app.on("web-contents-created", (_event, contents) => {
      contents.on("will-attach-webview", (event) => event.preventDefault());
      contents.setWindowOpenHandler(() => ({ action: "deny" }));
    });
  }

  /** The sender is the player in the window's main frame. */
  private fromApp(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
    const frame = event.senderFrame;
    return Boolean(this.window && event.sender === this.window.webContents && frame && !frame.parent && originOf(frame.url) === APP_ORIGIN);
  }

  private installIpc(): void {
    const handle = (channel: string, run: (...args: unknown[]) => unknown) => {
      ipcMain.handle(channel, (event, ...args: unknown[]) => {
        if (!this.fromApp(event)) throw new Error("Not allowed");
        return run(...args);
      });
    };
    const on = (channel: string, run: (...args: unknown[]) => void) => {
      ipcMain.on(channel, (event, ...args: unknown[]) => {
        if (this.fromApp(event)) run(...args);
      });
    };

    handle(Channels.state, () => this.appState());
    handle(Channels.connect, (input) => this.connect(typeof input === "string" ? input : ""));
    handle(Channels.useServer, (origin) => {
      if (typeof origin === "string" && this.store.get().servers.some((s) => s.origin === origin)) {
        this.store.update((s) => ({ ...s, current: origin }));
        this.selectServer(origin);
      }
      return this.appState();
    });
    handle(Channels.removeServer, (origin) => {
      if (typeof origin === "string") {
        const wasCurrent = origin === this.serverOrigin;
        this.accounts.setToken(origin, null);
        this.store.update((s) => forgetServer(s, origin));
        if (wasCurrent) this.selectServer(null);
      }
      return this.appState();
    });
    handle(Channels.signInWithBrowser, async () => {
      const origin = this.serverOrigin;
      if (!origin) return { ok: false };
      const result = await signInWithServerPage(this.window, origin);
      if (result.ok) this.onSessionToken(origin, result.token);
      return { ok: result.ok };
    });
    handle(Channels.signOut, () => {
      const origin = this.serverOrigin;
      if (origin) this.onSessionToken(origin, null);
      this.setPlayback(null);
      return this.appState();
    });
    handle(Channels.setPreference, (name, value) => {
      if ((name === "closeToTray" || name === "openAtLogin" || name === "hardwareAcceleration" || name === "discordPresence" || name === "discordCover") && typeof value === "boolean") this.setPreference(name, value);
      return this.appState();
    });
    on(Channels.checkForUpdates, () => this.updater.check(true));
    on(Channels.setPlayback, (raw) => this.setPlayback(parsePlayback(raw)));
    on(Channels.setPresence, (raw) => {
      const presence = parsePresence(raw);
      this.discord?.update(presence && !this.store.get().discordCover ? { ...presence, imageUrl: null } : presence);
    });
    on(Channels.openExternal, (url) => {
      if (typeof url === "string") this.openExternal(url);
    });

    handle(Channels.offlineState, () => this.offline.state());
    on(Channels.offlineSave, (request) => void this.saveOffline(request));
    handle(Channels.offlineRemove, (key) => (typeof key === "string" ? this.offline.remove(key) : undefined));
    handle(Channels.offlineClear, () => this.offline.clear());
    on(Channels.offlineOpenFolder, () => {
      const folder = this.offline.state().folder;
      if (folder) void shell.openPath(folder);
    });
    on(Channels.notify, (raw) => this.notifyTrack(raw));
    on(Channels.relaunch, () => {
      this.quitting = true;
      app.relaunch();
      app.quit();
    });
  }
}
