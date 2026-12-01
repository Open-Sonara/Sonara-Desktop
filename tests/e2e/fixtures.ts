import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "@playwright/test";

const ROOT = resolve(__dirname, "../..");

/** Whether the app runs out of sight (off-screen, not focused): locally, unless E2E_VISIBLE is set. */
export const IN_BACKGROUND = !process.env.CI && !process.env.E2E_VISIBLE;

export interface LaunchedApp {
  app: ElectronApplication;
  window: Page;
  userData: string;
}

/** Starts the built app (dist/) with its own data folder; pass `userData` again to simulate a restart. */
export async function launchApp(userData = mkdtempSync(join(tmpdir(), "sonara-desktop-e2e-")), extraEnv: Record<string, string> = {}): Promise<LaunchedApp> {
  // Linux CI runners often run jobs as root or without user namespaces, where Chromium's sandbox can't start.
  const linuxCi = process.platform === "linux" && Boolean(process.env.CI);
  const app = await electron.launch({
    // Muted: the test songs play (and are checked) without sounding through the speakers.
    args: ["--mute-audio", ...(linuxCi ? ["--no-sandbox", "--disable-dev-shm-usage"] : []), ROOT],
    cwd: ROOT,
    env: {
      ...process.env,
      SONARA_DESKTOP_USER_DATA: userData,
      SONARA_DESKTOP_E2E_EXTERNAL_LOG: join(userData, "external-links.txt"),
      // On a developer’s computer the window stays out of sight (E2E_VISIBLE=1 shows it); CI shows it as usual.
      ...(IN_BACKGROUND ? { SONARA_DESKTOP_E2E_BACKGROUND: "1" } : {}),
      // Never the real Discord: a test that wants one passes its own stand-in.
      SONARA_DESKTOP_DISCORD_IPC: process.platform === "win32" ? "\\\\?\\pipe\\sonara-e2e-no-discord" : join(tmpdir(), "sonara-e2e-no-discord"),
      ...extraEnv,
    },
  });
  const window = await app.firstWindow();
  return { app, window, userData };
}

export function readJson(userData: string, file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(userData, file), "utf8")) as Record<string, unknown>;
}

/** Connects to the server and signs in as the test user. */
export async function signIn(window: Page, origin: string): Promise<void> {
  await window.getByLabel("Server address").fill(origin);
  await window.getByRole("button", { name: "Connect" }).click();
  await window.getByLabel("User name or e-mail").fill("zoey");
  await window.getByLabel("Password").fill("secret");
  await window.getByRole("button", { name: "Sign in", exact: true }).click();
  await window.getByRole("main", { name: "Main" }).waitFor();
}

/** The player's first audio deck: its position and whether it plays. */
export function audioState(window: Page): Promise<{ time: number; paused: boolean; src: string }> {
  return window.evaluate(() => {
    const audio = document.querySelector("audio");
    return { time: audio?.currentTime ?? 0, paused: audio?.paused ?? true, src: audio?.currentSrc ?? "" };
  });
}
