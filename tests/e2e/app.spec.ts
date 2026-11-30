import { expect, test } from "@playwright/test";
import { fakeSonara, launchApp, readExternalLinks, readSettings } from "./fixtures";

test("connects to a server, which gets the desktop bridge (its frames don't)", async () => {
  const server = await fakeSonara();
  const { app, userData, externalLog } = await launchApp();
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole("heading", { name: "Connect to your Sonara server" })).toBeVisible();

    // No scheme: https is tried first, then http because the address is on this computer.
    await window.getByLabel("Server address").fill(server.origin.replace("http://", ""));
    await window.getByRole("button", { name: "Connect" }).click();
    await window.waitForURL(`${server.origin}/`);
    await expect(window.getByRole("heading", { name: "Fake Sonara" })).toBeVisible();

    const bridge = await window.evaluate(() => {
      const d = (window as unknown as { sonaraDesktop?: Record<string, unknown> }).sonaraDesktop;
      return d && { version: d.version, deviceName: d.deviceName, clientName: d.clientName, setPlayback: typeof d.setPlayback };
    });
    expect(bridge).toMatchObject({ version: 1, clientName: "Sonara Desktop", setPlayback: "function" });
    expect(String(bridge?.deviceName)).not.toBe("");
    const frameHasBridge = await window.evaluate(
      () => "sonaraDesktop" in ((document.getElementById("frame") as HTMLIFrameElement).contentWindow ?? {}),
    );
    expect(frameHasBridge).toBe(false);

    // Commands from the tray and taskbar reach the page.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.send("desktop:command", "next"));
    await expect.poll(() => window.evaluate(() => (window as unknown as { received: string[] }).received)).toEqual(["next"]);

    expect(readSettings(userData)).toMatchObject({ current: server.origin });

    // A link to another site opens in the browser; the window stays on the server.
    await window.locator("#external").click();
    await expect.poll(() => readExternalLinks(externalLog)).toEqual(["https://example.org/somewhere"]);
    expect(window.url()).toBe(`${server.origin}/`);
    await window.locator("#internal").click();
    await window.waitForURL(`${server.origin}/?page=2`);
  } finally {
    await app.close();
    await server.close();
  }
});

test("explains addresses it can't use", async () => {
  const other = await fakeSonara({ name: "Something else" });
  const { app } = await launchApp();
  try {
    const window = await app.firstWindow();
    const address = window.getByLabel("Server address");

    await address.fill("ftp://music.example.com");
    await window.getByRole("button", { name: "Connect" }).click();
    await expect(window.locator("#address-error")).toHaveText("Use an address that starts with https:// or http://.");
    await expect(address).toHaveAttribute("aria-invalid", "true");

    await address.fill(other.origin);
    await window.getByRole("button", { name: "Connect" }).click();
    await expect(window.getByRole("alert")).toContainText("isn’t a Sonara server");
    await expect(window.getByRole("button", { name: "Try again" })).toBeFocused();
  } finally {
    await app.close();
    await other.close();
  }
});

test("reopens the last server, lists saved servers and says when one is gone", async () => {
  const server = await fakeSonara();
  const first = await launchApp();
  const window = await first.app.firstWindow();
  await window.getByLabel("Server address").fill(server.origin);
  await window.getByRole("button", { name: "Connect" }).click();
  await window.waitForURL(`${server.origin}/`);
  await first.app.close();

  // Restart: straight to the server.
  const second = await launchApp(first.userData);
  try {
    const page = await second.app.firstWindow();
    await page.waitForURL(`${server.origin}/`);
    await expect(page.getByRole("heading", { name: "Fake Sonara" })).toBeVisible();
  } finally {
    await second.app.close();
  }

  // The server is gone: the picker says so and offers to try again.
  await server.close();
  const third = await launchApp(first.userData);
  try {
    const page = await third.app.firstWindow();
    const host = server.origin.replace("http://", "");
    await expect(page.getByRole("alert")).toContainText(`Couldn’t open ${host}`);
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    const saved = page.getByRole("list");
    await expect(saved.getByRole("button", { name: new RegExp(host.replace(/\./g, "\\.")) }).first()).toBeVisible();
    await expect(saved).toContainText("Not encrypted");

    await page.getByRole("button", { name: `Remove ${host}` }).click();
    await expect(page.getByRole("heading", { name: "Your servers" })).toBeHidden();
    await expect(page.getByRole("alert")).toBeHidden();
    expect(readSettings(first.userData)).toMatchObject({ servers: [], current: null });
  } finally {
    await third.app.close();
  }
});
