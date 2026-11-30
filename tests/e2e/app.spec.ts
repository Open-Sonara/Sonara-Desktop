import { expect, test } from "@playwright/test";
import { startFakeSonara, TOKEN } from "./fake-sonara";
import { audioState, launchApp, readJson, signIn } from "./fixtures";

test("signs in with the app's own form; the token stays in the main process", async () => {
  const server = await startFakeSonara();
  const { app, window, userData } = await launchApp();
  try {
    await expect(window.getByRole("heading", { name: "Connect to your Sonara server" })).toBeVisible();
    await window.getByLabel("Server address").fill(server.origin);
    await window.getByRole("button", { name: "Connect" }).click();
    await expect(window.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();

    await window.getByLabel("User name or e-mail").fill("zoey");
    await window.getByLabel("Password").fill("wrong");
    await window.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(window.getByRole("alert")).toContainText("Wrong user name or password.");

    await window.getByLabel("Password").fill("secret");
    await window.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(window.getByRole("heading", { name: /Zoey$/ })).toBeVisible();
    await expect(window.getByRole("complementary", { name: "Your Library" }).getByText("City Lights")).toBeVisible();

    // The page never sees the token or a cookie; the main process adds it to API calls.
    expect(await window.evaluate(() => document.cookie)).toBe("");
    expect(server.seen.some((r) => r.path === "GET /api/v1/auth/me" && r.authorized)).toBe(true);
    expect(JSON.stringify(readJson(userData, "accounts.json"))).not.toContain(TOKEN);
  } finally {
    await app.close();
    await server.close();
  }
});

test("plays an album through the proxy and shows its synced lyrics", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.getByRole("complementary", { name: "Your Library" }).getByRole("link", { name: /City Lights/ }).click();
    await expect(window.getByRole("heading", { name: "City Lights", level: 1 })).toBeVisible();
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();

    await expect.poll(async () => (await audioState(window)).time, { timeout: 15_000 }).toBeGreaterThan(1);
    const audio = await audioState(window);
    expect(audio.paused).toBe(false);
    expect(audio.src).toMatch(/^sonara-app:\/\/app\/api\/v1\/tracks\/.+\/stream/);
    await expect(window.getByRole("contentinfo", { name: "Player" }).getByText("Night Drive")).toBeVisible();

    await window.getByRole("button", { name: "Lyrics" }).click();
    await expect(window.getByRole("button", { name: "Headlights on the highway" })).toBeVisible();
    // One line at a time follows the music.
    await expect(window.locator("ol button[aria-current='true']")).toHaveCount(1);

    await window.getByRole("button", { name: "Next" }).click();
    await expect(window.getByRole("contentinfo", { name: "Player" }).getByText("Neon Rain")).toBeVisible();
  } finally {
    await app.close();
    await server.close();
  }
});

test("downloads an album and plays it with the server gone", async () => {
  const server = await startFakeSonara();
  const first = await launchApp();
  await signIn(first.window, server.origin);
  await first.window.goto("sonara-app://app/#/album/22222222-2222-4222-8222-222222222222");
  await first.window.getByRole("button", { name: "Download City Lights" }).click();
  await first.window.goto("sonara-app://app/#/downloads");
  await expect(first.window.getByText(/2 of 2 songs/)).toBeVisible({ timeout: 20_000 });
  await first.app.close();
  await server.close();

  // Restart with the server unreachable: the player opens offline, and the download plays from disk.
  const second = await launchApp(first.userData);
  try {
    await expect(second.window.getByRole("status").filter({ hasText: "Offline" })).toBeVisible({ timeout: 20_000 });
    await second.window.goto("sonara-app://app/#/downloads");
    await second.window.getByRole("button", { name: "Play City Lights" }).click();
    await expect.poll(async () => (await audioState(second.window)).time, { timeout: 15_000 }).toBeGreaterThan(1);
  } finally {
    await second.app.close();
  }
});

test("creates, renames and deletes a playlist, and adds a divider, from Your Library", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    const library = window.getByRole("complementary", { name: "Your Library" });

    await library.getByRole("button", { name: "Create" }).click();
    await window.getByRole("menuitem", { name: "Playlist" }).click();
    await window.getByRole("dialog").getByLabel("Name").fill("Road trip");
    await window.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    await expect(window.getByRole("heading", { name: "Road trip", level: 1 })).toBeVisible();
    await expect(library.getByRole("link", { name: /Road trip/ })).toBeVisible();

    await library.getByRole("button", { name: "Create" }).click();
    await window.getByRole("menuitem", { name: "Divider" }).click();
    await expect(library.getByRole("listitem", { name: "Divider" })).toHaveCount(1);

    await library.getByRole("link", { name: /Road trip/ }).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Rename" }).click();
    await window.getByRole("dialog").getByLabel("Name").fill("Road trip 2026");
    await window.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(library.getByRole("link", { name: /Road trip 2026/ })).toBeVisible();

    await library.getByRole("link", { name: /Road trip 2026/ }).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Delete" }).click();
    await window.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(library.getByRole("link", { name: /Road trip/ })).toHaveCount(0);

    await library.getByRole("listitem", { name: "Divider" }).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Remove divider" }).click();
    await expect(library.getByRole("listitem", { name: "Divider" })).toHaveCount(0);
  } finally {
    await app.close();
    await server.close();
  }
});

test("the full-screen button opens Now Playing and closes it again", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto("sonara-app://app/#/album/22222222-2222-4222-8222-222222222222");
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await window.getByRole("button", { name: "Now Playing, full screen" }).click();
    await expect(window.getByRole("dialog", { name: "Now Playing" })).toBeVisible();
    await window.getByRole("dialog", { name: "Now Playing" }).getByRole("button", { name: "Exit full screen" }).click();
    await expect(window.getByRole("dialog", { name: "Now Playing" })).toBeHidden();
  } finally {
    await app.close();
    await server.close();
  }
});

test("signing out forgets the session", async () => {
  const server = await startFakeSonara();
  const { app, window, userData } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.getByRole("button", { name: /^Account:/ }).click();
    await window.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(window.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
    expect(readJson(userData, "accounts.json")).toEqual({ accounts: {} });
    expect(server.seen.some((r) => r.path === "POST /api/v1/auth/logout")).toBe(true);
  } finally {
    await app.close();
    await server.close();
  }
});

test("explains server addresses it can't use", async () => {
  const { app, window } = await launchApp();
  try {
    await window.getByLabel("Server address").fill("ftp://music.example.com");
    await window.getByRole("button", { name: "Connect" }).click();
    await expect(window.getByText("Use an address that starts with https:// or http://.")).toBeVisible();
    await expect(window.getByLabel("Server address")).toHaveAttribute("aria-invalid", "true");

    await window.getByLabel("Server address").fill("http://127.0.0.1:9");
    await window.getByRole("button", { name: "Connect" }).click();
    await expect(window.getByRole("alert")).toContainText("Couldn’t connect to 127.0.0.1:9");
  } finally {
    await app.close();
  }
});
