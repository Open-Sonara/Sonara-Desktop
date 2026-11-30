import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test, type Page } from "@playwright/test";

/**
 * The README's screenshots (docs/images), taken from the built app against a real Sonara server with the made-up demo
 * library (the main repo's server/scripts/demo_library.py), so no real artists or covers. See README.md, Development.
 *
 *   SONARA_SCREENSHOT_SERVER=http://127.0.0.1:8091 SONARA_SCREENSHOT_USER=… SONARA_SCREENSHOT_PASSWORD=… pnpm screenshots
 *
 * Expects the demo library's albums (with the lyrics of "Midnight Drive"), a playlist named "Late Night Drive", and
 * some listening history so Home has recently played music and mixes.
 */

const ROOT = resolve(__dirname, "../..");
const OUT = join(ROOT, "docs", "images");
const SERVER = process.env.SONARA_SCREENSHOT_SERVER ?? "";
const USER = process.env.SONARA_SCREENSHOT_USER ?? "";
const PASSWORD = process.env.SONARA_SCREENSHOT_PASSWORD ?? "";

/** Waits for the page's content (no loading placeholders) and pictures, then a moment for transitions. */
async function settle(window: Page, ms = 1000): Promise<void> {
  await window.waitForFunction(() => !document.querySelector(".animate-pulse") && [...document.images].every((image) => image.complete), null, {
    timeout: 30_000,
  });
  // No focus ring left on the last button pressed.
  await window.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await window.waitForTimeout(ms);
}

async function shoot(window: Page, name: string): Promise<void> {
  await settle(window);
  await window.screenshot({ path: join(OUT, `${name}.png`) });
}

test("README screenshots", async () => {
  test.skip(!SERVER || !USER || !PASSWORD, "Set SONARA_SCREENSHOT_SERVER, SONARA_SCREENSHOT_USER and SONARA_SCREENSHOT_PASSWORD.");
  test.setTimeout(240_000);
  const userData = mkdtempSync(join(tmpdir(), "sonara-desktop-screenshots-"));
  // Muted: the songs play for the pictures, not for the person running this.
  const app = await electron.launch({ args: ["--mute-audio", ROOT], cwd: ROOT, env: { ...process.env, SONARA_DESKTOP_USER_DATA: userData } });
  try {
    const window = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      win?.setSize(1440, 900);
      win?.center();
    });
    await window.getByLabel("Server address").fill(SERVER);
    await window.getByRole("button", { name: "Connect" }).click();
    await window.getByLabel("User name or e-mail").fill(USER);
    await window.getByLabel("Password").fill(PASSWORD);
    await window.getByRole("button", { name: "Sign in", exact: true }).click();
    await window.getByRole("main", { name: "Main" }).waitFor();

    const albums: Record<string, string> = await window.evaluate(async () => {
      const response = await fetch("/api/v1/albums?limit=50");
      const body = (await response.json()) as { items: { id: string; title: string }[] };
      return Object.fromEntries(body.items.map((a) => [a.title, a.id]));
    });
    const openAlbum = async (title: string) => {
      await window.goto(`sonara-app://app/#/album/${albums[title]}`);
      await expect(window.getByRole("main").getByRole("heading", { name: title })).toBeVisible();
    };

    // "Midnight Drive" (with synced lyrics) plays during the rest, a minute in.
    await openAlbum("Night Signals");
    await window.getByRole("main").getByRole("row", { name: /Midnight Drive/ }).dblclick();
    await expect(window.getByRole("contentinfo", { name: "Player" }).getByText("Midnight Drive")).toBeVisible();
    await window.waitForTimeout(1500);
    await window.evaluate(() => {
      const audio = [...document.querySelectorAll("audio")].find((a) => !a.paused);
      if (audio) audio.currentTime = 62;
    });

    await window.getByRole("button", { name: "Home" }).click();
    await shoot(window, "home");

    await openAlbum("Night Signals");
    await window.getByRole("button", { name: "Lyrics" }).click();
    await shoot(window, "album");
    await window.getByRole("button", { name: "Lyrics" }).click();

    await window.getByRole("complementary", { name: "Your Library" }).getByRole("link", { name: /Late Night Drive/ }).click();
    await window.getByRole("button", { name: "Queue", exact: true }).click();
    await shoot(window, "playlist");
    await window.getByRole("button", { name: "Queue", exact: true }).click();

    await window.getByRole("button", { name: "Now Playing view" }).click();
    await shoot(window, "now-playing");
    await window.keyboard.press("Escape");

    // The equalizer with a preset (this changes the account's equalizer on the screenshot server).
    await window.goto("sonara-app://app/#/settings");
    await window.getByRole("combobox", { name: "Equalizer preset" }).selectOption({ label: "Electronic" });
    await window.getByRole("heading", { name: "Playback" }).evaluate((heading) => heading.scrollIntoView({ block: "start" }));
    await shoot(window, "settings");
  } finally {
    await app.close();
  }
});
