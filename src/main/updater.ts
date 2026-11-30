import { app, dialog, Notification } from "electron";
import { autoUpdater } from "electron-updater";
import type { Logger } from "./log";
import type { UpdateStatus } from "./tray-menu";

const FIRST_CHECK_MS = 30_000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * Updates from the GitHub releases of Open-Sonara/Sonara-Desktop (electron-updater reads `latest.yml` there). A new
 * version downloads in the background and installs when Sonara quits, or right away from the tray menu. Development
 * builds don't update.
 */
export class Updater {
  private status: UpdateStatus;
  private manual = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly log: Logger,
    private readonly onChange: () => void,
    private readonly beforeQuit: () => void,
  ) {
    this.status = app.isPackaged ? { status: "idle" } : { status: "unsupported" };
  }

  get state(): UpdateStatus {
    return this.status;
  }

  start(): void {
    if (this.status.status === "unsupported") return;
    autoUpdater.logger = this.log;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on("checking-for-update", () => this.set({ status: "checking" }));
    autoUpdater.on("update-not-available", () => {
      this.set({ status: "idle" });
      if (this.manual) void dialog.showMessageBox({ type: "info", message: "Sonara is up to date", detail: `You have version ${app.getVersion()}.` });
      this.manual = false;
    });
    autoUpdater.on("update-available", (info) => this.set({ status: "downloading", version: info.version }));
    autoUpdater.on("update-downloaded", (info) => {
      this.set({ status: "ready", version: info.version });
      this.manual = false;
      if (Notification.isSupported()) {
        new Notification({ title: `Sonara ${info.version} is ready`, body: "It installs when you quit Sonara, or restart from the tray menu now." }).show();
      }
    });
    autoUpdater.on("error", (error) => {
      this.log.warn("Update check failed", error);
      // Keep a finished download; otherwise go back to offering a check.
      if (this.status.status !== "ready") this.set({ status: "idle" });
      if (this.manual) {
        void dialog.showMessageBox({
          type: "warning",
          message: "Couldn’t check for updates",
          detail: "Check your internet connection and try again. Updates come from github.com/Open-Sonara/Sonara-Desktop.",
        });
      }
      this.manual = false;
    });
    this.timer = setTimeout(() => this.check(false), FIRST_CHECK_MS);
    setInterval(() => this.check(false), CHECK_EVERY_MS).unref();
  }

  check(manual: boolean): void {
    if (this.status.status === "unsupported" || this.status.status === "checking" || this.status.status === "downloading") return;
    if (this.status.status === "ready") return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.manual = manual;
    autoUpdater.checkForUpdates().catch((error: unknown) => this.log.warn("Update check failed", error));
  }

  restartToUpdate(): void {
    if (this.status.status !== "ready") return;
    this.beforeQuit();
    autoUpdater.quitAndInstall(false, true);
  }

  private set(status: UpdateStatus): void {
    this.status = status;
    this.onChange();
  }
}
