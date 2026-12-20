import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ALBUM_ID, PUBLIC_COVER, startFakeSonara, TOKEN, TRACK_IDS } from "./fake-sonara";
import { audioState, IN_BACKGROUND, launchApp, readJson, signIn } from "./fixtures";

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

    await window.getByRole("button", { name: "Lyrics", exact: true }).click();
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

test("songs played without the server are counted once it's back, and the music goes on meanwhile", async () => {
  test.setTimeout(120_000);
  let server = await startFakeSonara(0, { audioSeconds: 60 });
  const port = Number(new URL(server.origin).port);
  const first = await launchApp();
  await signIn(first.window, server.origin);
  await first.window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
  await first.window.getByRole("button", { name: "Download City Lights" }).click();
  await first.window.goto("sonara-app://app/#/downloads");
  await expect(first.window.getByText(/2 of 2 songs/)).toBeVisible({ timeout: 20_000 });
  await first.app.close();
  await server.close();

  // Started without the server, which then can't say who is signed in.
  const { app, window } = await launchApp(first.userData);
  const offline = window.getByRole("status").filter({ hasText: "Offline" });
  const comesBack = async () => {
    server = await startFakeSonara(port, { audioSeconds: 60 });
    await window.evaluate(() => {
      globalThis.dispatchEvent(new Event("blur"));
      globalThis.dispatchEvent(new Event("focus"));
    });
    await expect(offline).toHaveCount(0);
  };
  const player = window.getByRole("contentinfo", { name: "Player" });
  try {
    await expect(offline).toBeVisible({ timeout: 20_000 });
    await window.goto("sonara-app://app/#/downloads");
    await window.getByRole("button", { name: "Play City Lights" }).click();
    await expect.poll(async () => (await audioState(window)).time, { timeout: 15_000 }).toBeGreaterThan(2);
    await window.getByRole("button", { name: "Next" }).click();
    await expect(player.getByText("Neon Rain")).toBeVisible();

    // The server is back: the app notices by itself, the song goes on, and the first one is reported.
    const times = await window.evaluate(() => {
      const seen: number[] = [];
      const paused: string[] = [];
      (globalThis as unknown as { heard: { seen: number[]; paused: string[] } }).heard = { seen, paused };
      for (const audio of document.querySelectorAll("audio")) {
        audio.addEventListener("pause", () => paused.push("pause"));
        audio.addEventListener("emptied", () => paused.push("emptied"));
        audio.addEventListener("timeupdate", () => seen.push(audio.currentTime));
      }
      return document.querySelectorAll("audio").length;
    });
    expect(times).toBeGreaterThan(0);
    await comesBack();
    await expect.poll(() => server.reports().filter((r) => r.late)).toMatchObject([{ track_id: TRACK_IDS[0], final: true, client: "desktop", offline: true, source_kind: "library" }]);
    expect(server.reports()[0]!.played_ms).toBeGreaterThan(1500);
    const heard = () => window.evaluate(() => (globalThis as unknown as { heard: { seen: number[]; paused: string[] } }).heard);
    const before = (await heard()).seen.length;
    await expect.poll(async () => (await heard()).seen.length).toBeGreaterThan(before + 4);
    expect((await heard()).paused).toEqual([]);
    await expect(player.getByText("Neon Rain")).toBeVisible();

    // Gone again while the app is open: a page that can't load says so, and the play waits again.
    await server.close();
    await window.goto("sonara-app://app/#/history");
    await expect(offline).toBeVisible({ timeout: 20_000 });
    await window.getByRole("button", { name: "Previous" }).click();
    await window.getByRole("button", { name: "Previous" }).click();
    await expect(player.getByText("Night Drive")).toBeVisible();
    await comesBack();
    await expect.poll(() => server.reports().filter((r) => r.late && r.final)).toMatchObject([{ track_id: TRACK_IDS[1], client: "desktop", source_kind: "library" }]);
    // What couldn't load then loads by itself.
    await expect(window.getByRole("heading", { name: "Listening history", level: 1 })).toBeVisible();
  } finally {
    await app.close();
    await server.close();
  }
});

test("a play says where it was started, and signing out reports the one under way first", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.getByRole("button", { name: "Play Daily Mix 1" }).click({ force: true });
    await expect.poll(async () => (await audioState(window)).time, { timeout: 15_000 }).toBeGreaterThan(1);
    await window.getByRole("button", { name: "Next" }).click();
    await expect.poll(() => server.reports()).toMatchObject([{ track_id: TRACK_IDS[0], final: true, client: "desktop", offline: false, source_kind: "mix", source_ref: "daily-1" }]);

    await expect(window.getByRole("contentinfo", { name: "Player" }).getByText("Neon Rain")).toBeVisible();
    await window.waitForTimeout(1500);
    await window.getByRole("button", { name: /^Account:/ }).click();
    await window.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(window.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
    expect(server.reports().at(-1)).toMatchObject({ track_id: TRACK_IDS[1], final: true });
    const paths = server.seen.map((r) => r.path);
    expect(paths.lastIndexOf("POST /api/v1/playback/events")).toBeLessThan(paths.indexOf("POST /api/v1/auth/logout"));
    expect(await window.evaluate(() => localStorage.getItem("sonara.desktop.listeners"))).toBe("{}");
  } finally {
    await app.close();
    await server.close();
  }
});

test("downloads stay with the account that made them: not after signing out, not for someone else on the same server", async () => {
  test.setTimeout(90_000);
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  // Where the player's song comes from: this computer's downloads, or the server (which wants a session).
  const streamFrom = () =>
    window.evaluate(async (id) => {
      const response = await fetch(`/api/v1/tracks/${id}/stream`, { headers: { range: "bytes=0-1" } });
      await response.arrayBuffer();
      return response.headers.get("x-sonara-offline") ? "downloads" : response.status === 401 ? "signed out" : "server";
    }, TRACK_IDS[0]!);
  const signInAs = async (username: string) => {
    await window.getByLabel("User name or e-mail").fill(username);
    await window.getByLabel("Password").fill("secret");
    await window.getByRole("button", { name: "Sign in", exact: true }).click();
    await window.getByRole("main", { name: "Main" }).waitFor();
  };
  const signOut = async () => {
    await window.getByRole("button", { name: /^Account:/ }).click();
    await window.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(window.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  };
  try {
    await signIn(window, server.origin);
    await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
    await window.getByRole("button", { name: "Download City Lights" }).click();
    await window.goto("sonara-app://app/#/downloads");
    await expect(window.getByText(/2 of 2 songs/)).toBeVisible({ timeout: 20_000 });
    expect(await streamFrom()).toBe("downloads");

    await signOut();
    expect(await streamFrom()).toBe("signed out");

    // Someone else signing in on the same server sees none of them and streams from the server.
    await signInAs("sam");
    await window.goto("sonara-app://app/#/downloads");
    await expect(window.getByText("Nothing downloaded yet")).toBeVisible();
    await expect.poll(streamFrom).toBe("server");

    // They're still there for the person who downloaded them.
    await signOut();
    await signInAs("zoey");
    await window.goto("sonara-app://app/#/downloads");
    await expect(window.getByText(/2 of 2 songs/)).toBeVisible({ timeout: 10_000 });
    await expect.poll(streamFrom).toBe("downloads");
  } finally {
    await app.close();
    await server.close();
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

test("fills a playlist: songs dropped on it, found from its page, dragged into order; edits its details", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    const library = window.getByRole("complementary", { name: "Your Library" });
    await library.getByRole("button", { name: "Create" }).click();
    await window.getByRole("menuitem", { name: "Playlist" }).click();
    await window.getByRole("dialog").getByLabel("Name").fill("Mix");
    await window.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    await expect(window.getByRole("heading", { name: "Mix", level: 1 })).toBeVisible();

    // A song dragged from an album onto the playlist in Your Library.
    await window.goto("sonara-app://app/#/album/22222222-2222-4222-8222-222222222222");
    await window.getByRole("row", { name: /Night Drive/ }).dragTo(library.getByRole("link", { name: /Mix/ }));
    await expect.poll(() => server.playlistTitles("Mix")).toEqual(["Night Drive"]);

    // Another found from the playlist's page.
    await library.getByRole("link", { name: /Mix/ }).click();
    await expect(window.getByRole("table", { name: "Songs in Mix" }).getByRole("row", { name: /Night Drive/ })).toBeVisible();
    // The finder is open when the page first showed the playlist empty, otherwise behind "Find more".
    const finder = window.getByRole("searchbox", { name: "Search for songs to add" });
    const findMore = window.getByRole("button", { name: "Find more" });
    await expect(finder.or(findMore)).toBeVisible();
    if (await findMore.isVisible()) await findMore.click();
    await finder.fill("neon");
    await window.getByRole("button", { name: "Add Neon Rain" }).click();
    await expect(window.getByRole("table", { name: "Songs in Mix" }).getByRole("row", { name: /Neon Rain/ })).toBeVisible();
    expect(server.playlistTitles("Mix")).toEqual(["Night Drive", "Neon Rain"]);

    // Dragged above the first song.
    const songs = window.getByRole("table", { name: "Songs in Mix" });
    await songs.getByRole("row", { name: /Neon Rain/ }).dragTo(songs.getByRole("row", { name: /Night Drive/ }), { targetPosition: { x: 200, y: 4 } });
    await expect.poll(() => server.playlistTitles("Mix")).toEqual(["Neon Rain", "Night Drive"]);
    await expect(songs.getByRole("row").nth(1)).toContainText("Neon Rain");

    // Edit details from the title.
    await window.getByRole("button", { name: "Mix", exact: true }).click();
    const details = window.getByRole("dialog", { name: "Edit details" });
    await details.getByLabel("Description").fill("For the long way home");
    await details.getByRole("button", { name: "Save" }).click();
    await expect(details).toBeHidden();
    await expect(window.getByText("For the long way home")).toBeVisible();
    expect(server.playlistDescription("Mix")).toBe("For the long way home");

    // Ctrl+F searches in the playlist; Esc shows every song again.
    await window.getByRole("main").click({ position: { x: 5, y: 5 } });
    await window.keyboard.press("Control+f");
    await window.getByRole("searchbox", { name: "Search in playlist" }).fill("neon");
    await expect(songs.getByRole("row")).toHaveCount(2);
    await expect(songs.getByRole("row").nth(1)).toContainText("Neon Rain");
    await window.keyboard.press("Escape");
    await expect(songs.getByRole("row")).toHaveCount(3);
  } finally {
    await app.close();
    await server.close();
  }
});

test("drags the songs coming up in the queue into another order", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto("sonara-app://app/#/album/22222222-2222-4222-8222-222222222222");
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await window.getByRole("main").getByRole("row", { name: /Night Drive/ }).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Add to queue" }).click();
    await window.getByRole("button", { name: "Queue", exact: true }).click();
    const upNext = window.getByRole("list", { name: "Next up" });
    await expect(upNext.getByRole("listitem")).toHaveText([/Neon Rain/, /Night Drive/]);
    await upNext.getByRole("listitem").nth(1).dragTo(upNext.getByRole("listitem").nth(0), { targetPosition: { x: 60, y: 4 } });
    await expect(upNext.getByRole("listitem")).toHaveText([/Night Drive/, /Neon Rain/]);
  } finally {
    await app.close();
    await server.close();
  }
});

test("Ctrl+↑/↓ and the mouse wheel change the volume", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    const volume = window.getByRole("contentinfo", { name: "Player" }).getByRole("slider", { name: "Volume" });
    const level = async () => Number(await volume.getAttribute("aria-valuenow"));
    await volume.focus();
    await window.keyboard.press("End");
    await window.getByRole("main").click({ position: { x: 5, y: 5 } });
    expect(await level()).toBe(1);
    await window.keyboard.press("Control+ArrowDown");
    await expect.poll(level).toBeCloseTo(0.9, 5);
    await window.keyboard.press("Control+ArrowDown");
    await expect.poll(level).toBeCloseTo(0.8, 5);
    await volume.hover();
    await window.mouse.wheel(0, -100);
    await expect.poll(level).toBeCloseTo(0.85, 5);
  } finally {
    await app.close();
    await server.close();
  }
});

test("notifies a new song while the window is in the background, when that's turned on", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    test.skip(!(await app.evaluate(({ Notification }) => Notification.isSupported())), "This system has no desktop notifications.");
    await signIn(window, server.origin);
    await window.goto("sonara-app://app/#/settings");
    await window.getByRole("main").getByRole("switch", { name: "When the song changes" }).click();
    await window.goto("sonara-app://app/#/album/22222222-2222-4222-8222-222222222222");
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await expect.poll(async () => (await audioState(window)).time, { timeout: 15_000 }).toBeGreaterThan(0.3);
    // Record notifications instead of showing them, and put the window behind.
    await app.evaluate(({ BrowserWindow, Notification }) => {
      const shown: { title: string; body: string }[] = [];
      (globalThis as unknown as { shown: typeof shown }).shown = shown;
      Notification.prototype.show = function (this: Electron.Notification) {
        shown.push({ title: this.title, body: this.body });
      };
      BrowserWindow.getAllWindows()[0]!.hide();
    });
    await window.getByRole("button", { name: "Next" }).click();
    await expect
      .poll(() => app.evaluate(() => (globalThis as unknown as { shown: { title: string; body: string }[] }).shown))
      .toEqual([{ title: "Neon Rain", body: "Aurora Lane" }]);
  } finally {
    await app.close();
    await server.close();
  }
});

test("the Now Playing button opens Now Playing in the window; full screen is its own button (and F11)", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  const windowFull = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isFullScreen()));
  try {
    await signIn(window, server.origin);
    await window.goto("sonara-app://app/#/album/22222222-2222-4222-8222-222222222222");
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await window.getByRole("button", { name: "Now Playing view" }).click();
    const nowPlaying = window.getByRole("dialog", { name: "Now Playing" });
    await expect(nowPlaying).toBeVisible();
    await window.waitForTimeout(500);
    expect(await windowFull()).toBe(false);

    // Real full screen would cover the screen of whoever runs the tests in the background: checked where the window
    // is shown (CI, or E2E_VISIBLE=1).
    if (!IN_BACKGROUND) {
      await nowPlaying.getByRole("button", { name: "Full screen", exact: true }).click();
      await expect.poll(windowFull).toBe(true);
      await nowPlaying.getByRole("button", { name: "Exit full screen" }).click();
      await expect.poll(windowFull).toBe(false);
      await expect(nowPlaying).toBeVisible();
    } else {
      await expect(nowPlaying.getByRole("button", { name: "Full screen", exact: true })).toBeVisible();
    }

    await nowPlaying.getByRole("button", { name: "Close the Now Playing view" }).click();
    await expect(nowPlaying).toBeHidden();
    expect(await windowFull()).toBe(false);

    if (!IN_BACKGROUND) {
      await window.keyboard.press("F11");
      await expect.poll(windowFull).toBe(true);
      await window.keyboard.press("F11");
      await expect.poll(windowFull).toBe(false);
    }
  } finally {
    await app.close();
    await server.close();
  }
});

test("the queue's last song ends and playback stops, without looping", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto("sonara-app://app/#/album/22222222-2222-4222-8222-222222222222");
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await window.getByRole("button", { name: "Next" }).click();
    await expect(window.getByRole("contentinfo", { name: "Player" }).getByText("Neon Rain")).toBeVisible();
    await expect.poll(async () => (await audioState(window)).time, { timeout: 15_000 }).toBeGreaterThan(0.5);
    // Jump to two seconds before the end of the last song and count play/pause events from there.
    await window.evaluate(() => {
      const w = window as unknown as { __flips: number };
      w.__flips = 0;
      const audio = [...document.querySelectorAll("audio")].find((a) => !a.paused)!;
      for (const event of ["play", "pause"]) audio.addEventListener(event, () => (w.__flips += 1));
      audio.currentTime = audio.duration - 2;
    });
    await window.waitForTimeout(5000);
    const flips = await window.evaluate(() => (window as unknown as { __flips: number }).__flips);
    expect(flips).toBeLessThan(6);
    expect(await window.evaluate(() => [...document.querySelectorAll("audio")].every((a) => a.paused))).toBe(true);
    await expect(window.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  } finally {
    await app.close();
    await server.close();
  }
});

/** The tracks the app's audio elements are playing (not paused), by id. */
function playingTracks(window: Page): Promise<string[]> {
  return window.evaluate(() =>
    [...document.querySelectorAll("audio")].filter((a) => !a.paused).map((a) => a.currentSrc.match(/tracks\/([0-9a-f-]+)\//)?.[1] ?? a.currentSrc),
  );
}

/** Jumps the playing song to `before` seconds from its end. */
async function nearTheEnd(window: Page, before: number): Promise<void> {
  await expect.poll(async () => (await audioState(window)).time, { timeout: 15_000 }).toBeGreaterThan(0.5);
  await window.evaluate((seconds) => {
    const audio = [...document.querySelectorAll("audio")].find((a) => !a.paused)!;
    audio.currentTime = audio.duration - seconds;
  }, before);
}

test("when a song ends, only the next one plays (without crossfade)", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await nearTheEnd(window, 1.5);
    await expect(window.getByRole("contentinfo", { name: "Player" }).getByText("Neon Rain")).toBeVisible({ timeout: 10_000 });
    // The finished song used to start over on its deck, playing next to the next song.
    for (let i = 0; i < 6; i += 1) {
      expect(await playingTracks(window)).toEqual([TRACK_IDS[1]]);
      await window.waitForTimeout(250);
    }
  } finally {
    await app.close();
    await server.close();
  }
});

test("repeat all and repeat one start a one-song queue over", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await window.getByRole("button", { name: "Queue", exact: true }).click();
    const upNext = window.getByRole("list", { name: "Next up" });
    await upNext.getByRole("listitem").filter({ hasText: "Neon Rain" }).hover();
    await window.getByRole("button", { name: "Remove Neon Rain from the queue" }).click();
    await expect(window.getByText("Nothing after this song.")).toBeVisible();
    await window.getByRole("button", { name: "Enable repeat", exact: true }).click();
    await expect(window.getByRole("button", { name: "Enable repeat one" })).toBeVisible();
    await nearTheEnd(window, 1.5);
    await expect.poll(async () => (await audioState(window)).time, { timeout: 10_000 }).toBeLessThan(5);
    await expect.poll(async () => (await audioState(window)).time).toBeGreaterThan(0.5);
    expect(await playingTracks(window)).toEqual([TRACK_IDS[0]]);

    await window.getByRole("button", { name: "Enable repeat one" }).click();
    await expect(window.getByRole("button", { name: "Disable repeat" })).toBeVisible();
    await nearTheEnd(window, 1.5);
    await expect.poll(async () => (await audioState(window)).time, { timeout: 10_000 }).toBeLessThan(5);
    await expect.poll(async () => (await audioState(window)).time).toBeGreaterThan(0.5);
    expect(await playingTracks(window)).toEqual([TRACK_IDS[0]]);
  } finally {
    await app.close();
    await server.close();
  }
});

test("right-click on Home: a mix, a recently played album and a song", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    const main = window.getByRole("main");
    const library = window.getByRole("complementary", { name: "Your Library" });

    // A mix: the menu, then saved as a playlist and played.
    await main.getByRole("link", { name: "Daily Mix 1" }).click({ button: "right" });
    for (const item of ["Play", "Shuffle play", "Play next", "Add to queue", "Add to playlist", "Save as playlist"]) {
      await expect(window.getByRole("menuitem", { name: item, exact: true })).toBeVisible();
    }
    await window.getByRole("menuitem", { name: "Save as playlist" }).click();
    await expect(window.getByText("Saved as “Daily Mix 1”")).toBeVisible();
    await expect(library.getByRole("link", { name: /Daily Mix 1/ })).toBeVisible();
    expect(server.playlistTitles("Daily Mix 1")).toEqual(["Night Drive", "Neon Rain"]);
    await main.getByRole("link", { name: "Daily Mix 1" }).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Play", exact: true }).click();
    await expect(window.getByRole("contentinfo", { name: "Player" }).getByText("Night Drive")).toBeVisible();

    // A recently played album: its songs go to the queue and into a new playlist named after it.
    await main.getByRole("link", { name: "City Lights" }).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Add to queue" }).click();
    await window.getByRole("button", { name: "Queue", exact: true }).click();
    await expect(window.getByRole("list", { name: "Next up" }).getByRole("listitem")).toHaveText([/Neon Rain/, /Night Drive/, /Neon Rain/]);
    await main.getByRole("link", { name: "City Lights" }).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Add to playlist" }).hover();
    await window.getByRole("menuitem", { name: "New playlist…" }).click();
    const dialog = window.getByRole("dialog");
    await expect(dialog.getByText("The songs are added to it.")).toBeVisible();
    await expect(dialog.getByLabel("Name")).toHaveValue("City Lights");
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect.poll(() => server.playlistTitles("City Lights")).toEqual(["Night Drive", "Neon Rain"]);

    // A recommended song has the song menu; Your Library's menu queues whole collections too.
    await main.getByRole("button", { name: "Play Neon Rain" }).click({ button: "right" });
    await expect(window.getByRole("menuitem", { name: "Go to album" })).toBeVisible();
    await window.keyboard.press("Escape");
    await library.getByRole("link").filter({ hasText: "City Lights" }).filter({ hasText: "Album" }).click({ button: "right" });
    await expect(window.getByRole("menuitem", { name: "Add to queue" })).toBeVisible();
    await expect(window.getByRole("menuitem", { name: "Add to playlist" })).toBeVisible();
  } finally {
    await app.close();
    await server.close();
  }
});

test("selects several songs with Ctrl and Shift, then adds, likes, moves and removes them together", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    const library = window.getByRole("complementary", { name: "Your Library" });
    await library.getByRole("button", { name: "Create" }).click();
    await window.getByRole("menuitem", { name: "Playlist" }).click();
    await window.getByRole("dialog").getByLabel("Name").fill("Mixtape");
    await window.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    await expect(window.getByRole("heading", { name: "Mixtape", level: 1 })).toBeVisible();

    await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
    const album = window.getByRole("table", { name: "Songs on City Lights" });
    const title = (name: string) => album.getByText(name, { exact: true });
    const selected = album.locator('[role="row"][aria-selected="true"]');
    const addTo = async (playlist: string) => {
      await window.getByRole("menuitem", { name: "Add to playlist" }).hover();
      // With the keyboard: the last toast can cover the submenu at the bottom of the small test window.
      await window.getByRole("menuitem", { name: playlist }).press("Enter");
    };

    // One song, then a range with Shift: the menu is for both.
    await title("Neon Rain").click();
    await title("Neon Rain").click({ button: "right" });
    await addTo("Mixtape");
    await expect.poll(() => server.playlistTitles("Mixtape")).toEqual(["Neon Rain"]);
    await title("Night Drive").click();
    await title("Neon Rain").click({ modifiers: ["Shift"] });
    await expect(selected).toHaveCount(2);
    await title("Night Drive").click({ button: "right" });
    await expect(window.getByText("2 songs selected")).toBeVisible();
    await expect(window.getByRole("menuitem", { name: "Play next" })).toBeVisible();
    await addTo("Mixtape");
    await expect.poll(() => server.playlistTitles("Mixtape")).toEqual(["Neon Rain", "Night Drive", "Neon Rain"]);

    // Ctrl+click takes a song out (and puts it back); Esc clears.
    await title("Night Drive").click({ modifiers: ["Control"] });
    await expect(selected).toHaveCount(1);
    await window.keyboard.press("Escape");
    await expect(selected).toHaveCount(0);
    await title("Night Drive").click({ modifiers: ["Control"] });
    await title("Neon Rain").click({ modifiers: ["Control"] });
    await title("Neon Rain").click({ button: "right" });
    await window.getByRole("menuitem", { name: "Save to Liked Songs" }).click();
    await expect.poll(() => server.likedTracks().sort()).toEqual([...TRACK_IDS].sort());

    // In the playlist: drag two selected songs to the top, then remove two with Delete.
    await library.getByRole("link", { name: /Mixtape/ }).click();
    const playlist = window.getByRole("table", { name: "Songs in Mixtape" });
    const rows = playlist.locator('[role="row"][aria-selected]');
    await expect(rows).toHaveCount(3);
    await rows.nth(1).getByText("Night Drive", { exact: true }).click();
    await rows.nth(2).getByText("Neon Rain", { exact: true }).click({ modifiers: ["Shift"] });
    await rows.nth(1).dragTo(rows.nth(0), { targetPosition: { x: 60, y: 4 } });
    await expect.poll(() => server.playlistTitles("Mixtape")).toEqual(["Night Drive", "Neon Rain", "Neon Rain"]);
    await expect(rows.nth(0)).toContainText("Night Drive");
    // The moved songs stay selected, so they can be moved again.
    await expect(playlist.locator('[role="row"][aria-selected="true"]')).toHaveCount(2);
    await expect(rows.nth(0)).toHaveAttribute("aria-selected", "true");
    await expect(rows.nth(1)).toHaveAttribute("aria-selected", "true");
    await rows.nth(0).dragTo(rows.nth(2), { targetPosition: { x: 60, y: 52 } });
    await expect.poll(() => server.playlistTitles("Mixtape")).toEqual(["Neon Rain", "Night Drive", "Neon Rain"]);
    await expect(rows.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(rows.nth(2)).toHaveAttribute("aria-selected", "true");
    await rows.nth(0).getByText("Neon Rain", { exact: true }).click();
    await rows.nth(2).getByText("Neon Rain", { exact: true }).click({ modifiers: ["Control"] });
    await window.keyboard.press("Delete");
    await expect.poll(() => server.playlistTitles("Mixtape")).toEqual(["Night Drive"]);
  } finally {
    await app.close();
    await server.close();
  }
});

test("selects songs coming up in the queue to play them next or remove them", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await window.getByRole("complementary", { name: "Your Library" }).getByRole("link", { name: /City Lights/ }).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Add to queue" }).click();
    await window.getByRole("button", { name: "Queue", exact: true }).click();
    const upNext = window.getByRole("list", { name: "Next up" });
    const items = upNext.getByRole("listitem");
    await expect(items).toHaveText([/Neon Rain/, /Night Drive/, /Neon Rain/]);

    await items.nth(1).click();
    await items.nth(2).click({ modifiers: ["Shift"] });
    await expect(upNext.locator('li[aria-selected="true"]')).toHaveCount(2);
    await items.nth(2).click({ button: "right" });
    await expect(window.getByText("2 songs selected")).toBeVisible();
    await window.getByRole("menuitem", { name: "Play next" }).click();
    await expect(items).toHaveText([/Night Drive/, /Neon Rain/, /Neon Rain/]);
    // They stay selected where they went.
    await expect(upNext.locator('li[aria-selected="true"]')).toHaveCount(2);
    await expect(items.nth(0)).toHaveAttribute("aria-selected", "true");

    await items.nth(0).click();
    await items.nth(2).click({ modifiers: ["Control"] });
    await window.keyboard.press("Delete");
    await expect(items).toHaveText([/Neon Rain/]);
    await items.nth(0).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Remove from queue" }).click();
    await expect(window.getByText("Nothing after this song.")).toBeVisible();
  } finally {
    await app.close();
    await server.close();
  }
});

test("undo and redo: songs added to and removed from a playlist, a move, a like, a cleared queue", async () => {
  // Changes take a moment to save, as on a slower machine: Ctrl+Z and Ctrl+Y right after them still act on them.
  const server = await startFakeSonara(0, { writeDelayMs: 400 });
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    const library = window.getByRole("complementary", { name: "Your Library" });
    // The toast whose message starts with this (not "Redone: …" saying the same).
    const undoIn = (message: string) =>
      window
        .locator("[data-sonner-toast]")
        .filter({ has: window.locator("[data-title]", { hasText: message }) })
        .filter({ hasNotText: "Redone:" })
        .getByRole("button", { name: "Undo" });
    await library.getByRole("button", { name: "Create" }).click();
    await window.getByRole("menuitem", { name: "Playlist" }).click();
    await window.getByRole("dialog").getByLabel("Name").fill("Undo me");
    await window.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    await expect(window.getByRole("heading", { name: "Undo me", level: 1 })).toBeVisible();

    // Added songs: the toast's Undo removes them, Ctrl+Y adds them again.
    await library.getByRole("link").filter({ hasText: "City Lights" }).filter({ hasText: "Album" }).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Add to playlist" }).hover();
    await window.getByRole("menuitem", { name: "Undo me" }).press("Enter");
    await expect.poll(() => server.playlistTitles("Undo me")).toEqual(["Night Drive", "Neon Rain"]);
    await undoIn("Added 2 songs to Undo me").click();
    await expect.poll(() => server.playlistTitles("Undo me")).toEqual([]);
    await window.keyboard.press("Control+y");
    await expect.poll(() => server.playlistTitles("Undo me")).toEqual(["Night Drive", "Neon Rain"]);
    // A closing toast gives the keyboard back to what had it before; let it close before using the keyboard here.
    await expect(undoIn("Added 2 songs to Undo me")).toHaveCount(0);

    // A removed song goes back to its place.
    const songs = window.getByRole("table", { name: "Songs in Undo me" });
    await songs.getByText("Night Drive", { exact: true }).click();
    await window.keyboard.press("Delete");
    await expect.poll(() => server.playlistTitles("Undo me")).toEqual(["Neon Rain"]);
    await undoIn("Removed “Night Drive” from Undo me").click();
    await expect.poll(() => server.playlistTitles("Undo me")).toEqual(["Night Drive", "Neon Rain"]);
    await expect(undoIn("Removed “Night Drive” from Undo me")).toHaveCount(0);
    await expect(songs.locator('[role="row"][aria-selected]').first()).toContainText("Night Drive");

    // A move, undone with Ctrl+Z (once the toasts are gone: they cover the rows in the small test window).
    await window.mouse.move(5, 5);
    await expect(window.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 15_000 });
    const rows = songs.locator('[role="row"][aria-selected]');
    await rows.nth(1).dragTo(rows.nth(0), { targetPosition: { x: 60, y: 4 } });
    await expect.poll(() => server.playlistTitles("Undo me")).toEqual(["Neon Rain", "Night Drive"]);
    await window.keyboard.press("Control+z");
    await expect.poll(() => server.playlistTitles("Undo me")).toEqual(["Night Drive", "Neon Rain"]);

    // A like, undone with Ctrl+Z.
    await rows.nth(0).hover();
    await rows.nth(0).getByRole("button", { name: "Save Night Drive to Liked Songs" }).click();
    await expect.poll(() => server.likedTracks()).toEqual([TRACK_IDS[0]]);
    await window.keyboard.press("Control+z");
    await expect.poll(() => server.likedTracks()).toEqual([]);

    // Clear queue clears what's up next (the song playing goes on), and comes back.
    await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await window.getByRole("button", { name: "Queue", exact: true }).click();
    await window.getByRole("button", { name: "Clear queue" }).click();
    await expect(window.getByText("Nothing after this song.")).toBeVisible();
    await expect(window.getByRole("contentinfo", { name: "Player" }).getByText("Night Drive")).toBeVisible();
    await expect.poll(async () => (await audioState(window)).paused).toBe(false);
    await expect(window.getByRole("button", { name: "Clear queue" })).toHaveCount(0);
    await undoIn("Cleared the queue").click();
    await expect(window.getByRole("list", { name: "Next up" }).getByRole("listitem")).toHaveText([/Neon Rain/]);
  } finally {
    await app.close();
    await server.close();
  }
});

test("a playlist shows songs it's waiting for, greyed out, and a finished download without reopening it", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    const library = window.getByRole("complementary", { name: "Your Library" });
    await library.getByRole("button", { name: "Create" }).click();
    await window.getByRole("menuitem", { name: "Playlist" }).click();
    await window.getByRole("dialog").getByLabel("Name").fill("Fresh");
    await window.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    await expect(window.getByRole("heading", { name: "Fresh", level: 1 })).toBeVisible();

    // A song the playlist has but the library doesn't, and a download into it (started elsewhere).
    server.addMissing("Fresh", "Lost Song", "Someone");
    const download = server.addDownload("Fresh", "Neon Rain", "Aurora Lane");
    const songs = window.getByRole("table", { name: "Songs in Fresh" });
    await expect(songs.getByRole("row", { name: "Lost Song, Not in your library" })).toBeVisible({ timeout: 15_000 });
    await expect(songs.getByRole("row", { name: "Neon Rain, Downloading 42%" })).toBeVisible({ timeout: 15_000 });
    await expect(songs.locator('[role="row"][aria-selected]')).toHaveCount(0);

    // The download finishes: the song shows up, playable, without leaving the page.
    server.finishDownload(download);
    await expect(songs.locator('[role="row"][aria-selected]').filter({ hasText: "Neon Rain" })).toBeVisible({ timeout: 15_000 });
    await expect(songs.getByRole("row", { name: "Neon Rain, Downloading 42%" })).toHaveCount(0);

    // A song that isn't in the library can be taken out of the playlist.
    await songs.getByRole("row", { name: "Lost Song, Not in your library" }).hover();
    await window.getByRole("button", { name: "Remove Lost Song from this playlist" }).click();
    await expect.poll(() => server.playlistTitles("Fresh")).toEqual(["Neon Rain"]);
  } finally {
    await app.close();
    await server.close();
  }
});

test("changes a song's lyrics: ones found, ones written, then the song file's again", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await window.getByRole("button", { name: "Lyrics", exact: true }).click();
    await expect(window.getByText("Headlights on the highway")).toBeVisible();

    // Found lyrics: LRCLIB's record replaces the ones in use.
    await window.getByRole("button", { name: "Change lyrics" }).click();
    const dialog = window.getByRole("dialog", { name: "Lyrics for “Night Drive”" });
    await expect(dialog.getByRole("listitem", { name: /^In use now/ })).toBeVisible();
    await dialog.getByRole("button", { name: "Use the lyrics from LRCLIB" }).click();
    await expect(dialog).toBeHidden();
    await expect(window.getByText("Different words here", { exact: false })).toBeVisible();

    // Written by hand, from the song's menu: timed lines follow the music.
    await window.getByRole("main").getByRole("row", { name: /Night Drive/ }).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Change lyrics…" }).click();
    await dialog.getByRole("tab", { name: "Write lyrics" }).click();
    await dialog.getByLabel("Lyrics", { exact: true }).fill("[00:00.00] Typed by hand\n[00:05.00] A second line");
    await expect(dialog.getByText("Timed lyrics: they’ll follow the music.")).toBeVisible();
    await dialog.getByRole("button", { name: "Save lyrics" }).click();
    await expect(window.getByText("Typed by hand")).toBeVisible();

    // Back to the song file's own lyrics.
    await window.getByRole("button", { name: "Change lyrics" }).click();
    await dialog.getByRole("button", { name: "Use the song file’s lyrics again" }).click();
    await expect(window.getByText("Headlights on the highway")).toBeVisible();
  } finally {
    await app.close();
    await server.close();
  }
});

test("lyrics move to the middle with Your Library and the queue beside them, and the Lyrics button remembers where", async () => {
  const server = await startFakeSonara();
  // Long lyrics, so following the song scrolls them.
  server.setLyrics(TRACK_IDS[0]!, ["Headlights on the highway", ...Array.from({ length: 39 }, (_, i) => `Line ${i + 2} of the song`)], 400);
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    const player = window.getByRole("contentinfo", { name: "Player" });
    const lyricsButton = player.getByRole("button", { name: "Lyrics", exact: true });
    const main = window.getByRole("main");
    const side = window.getByRole("complementary", { name: "Side panel" });
    await lyricsButton.click();
    await expect(side.getByRole("button", { name: "Headlights on the highway" })).toBeVisible();

    await side.getByRole("button", { name: "Show lyrics in the middle" }).click();
    const middle = main.getByRole("region", { name: "Lyrics" });
    await expect(middle.getByRole("button", { name: "Headlights on the highway" })).toBeVisible();
    await expect(middle.getByRole("heading", { name: "Night Drive", level: 1 })).toBeVisible();
    // Your Library and the side panel stay; the side panel shows the queue rather than the same lyrics twice.
    await expect(window.getByRole("complementary", { name: "Your Library" })).toBeVisible();
    await expect(side.getByRole("tab", { name: "Queue" })).toHaveAttribute("aria-selected", "true");
    await expect(lyricsButton).toHaveAttribute("aria-pressed", "true");

    // The Lyrics button goes back to the page before, and now opens the lyrics in the middle.
    await lyricsButton.click();
    await expect(main.getByRole("heading", { name: "City Lights", level: 1 })).toBeVisible();
    await expect(lyricsButton).toHaveAttribute("aria-pressed", "false");
    await lyricsButton.click();
    await expect(middle.getByRole("button", { name: "Headlights on the highway" })).toBeVisible();
    await expect(side.getByRole("tab", { name: "Queue" })).toHaveAttribute("aria-selected", "true");

    // Following the song scrolls only the lyrics: the song above them stays in place.
    await middle.getByRole("button", { name: "Line 30 of the song" }).click();
    await expect(middle.locator("[data-selectable]")).not.toHaveJSProperty("scrollTop", 0);
    expect(await middle.evaluate((section) => section.scrollTop)).toBe(0);
    const heading = await middle.getByRole("heading", { level: 1 }).boundingBox();
    const page = await middle.boundingBox();
    expect(heading!.y).toBeGreaterThanOrEqual(page!.y);

    // And back to the side panel, which the Lyrics button uses again.
    await middle.getByRole("button", { name: "Show lyrics in the side panel" }).click();
    await expect(side.getByRole("button", { name: "Headlights on the highway" })).toBeVisible();
    await expect(main.getByRole("heading", { name: "City Lights", level: 1 })).toBeVisible();
    await lyricsButton.click();
    await expect(side).toHaveCount(0);
    await expect(middle).toHaveCount(0);
  } finally {
    await app.close();
    await server.close();
  }
});

test("lyrics changed on the website show up when the app's window comes back to the front", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await window.getByRole("button", { name: "Lyrics", exact: true }).click();
    await expect(window.getByText("Headlights on the highway")).toBeVisible();
    server.setLyrics(TRACK_IDS[0]!, ["Changed on the website", "And another line"]);
    // The person switches to the browser and back.
    await window.evaluate(() => {
      globalThis.dispatchEvent(new Event("blur"));
      globalThis.dispatchEvent(new Event("focus"));
    });
    await expect(window.getByText("Changed on the website")).toBeVisible({ timeout: 5_000 });
  } finally {
    await app.close();
    await server.close();
  }
});

test("listening history: newest first with when each song played, plays from there, keeps up, and clears after asking", async () => {
  const server = await startFakeSonara(0, { historyOff: true });
  server.addPlay(TRACK_IDS[1]!, 60 * 30);
  server.addPlay(TRACK_IDS[0]!, 5);
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.getByRole("complementary", { name: "Your Library" }).getByRole("link", { name: /Listening history/ }).click();
    await expect(window.getByRole("heading", { name: "Listening history", level: 1 })).toBeVisible();
    const rows = window.getByRole("table", { name: "Listening history" }).locator('[role="row"][aria-selected]');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Night Drive");
    await expect(rows.nth(0)).toContainText("5 minutes ago");
    await expect(rows.nth(1)).toContainText("Neon Rain");

    // History is off: new plays aren't recorded until it's turned on.
    await expect(window.getByText(/Listening history is off/)).toBeVisible();
    await window.getByRole("button", { name: "Turn it on" }).click();
    await expect(window.getByText(/Listening history is off/)).toHaveCount(0);
    expect(server.historyEnabled()).toBe(true);

    // A play recorded on another device shows up when the window comes back to the front.
    server.addPlay(TRACK_IDS[1]!, 0);
    await window.evaluate(() => {
      globalThis.dispatchEvent(new Event("blur"));
      globalThis.dispatchEvent(new Event("focus"));
    });
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Neon Rain");
    await expect(rows.nth(0)).toContainText("just now");

    // Double-click plays from that song.
    await rows.nth(1).getByText("Night Drive", { exact: true }).dblclick();
    await expect(window.getByRole("contentinfo", { name: "Player" }).getByText("Night Drive")).toBeVisible();

    // Clearing asks first.
    await window.getByRole("button", { name: "Clear history" }).click();
    const dialog = window.getByRole("dialog", { name: "Clear your listening history?" });
    await dialog.getByRole("button", { name: "Clear history" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(window.getByText("Nothing played yet")).toBeVisible();
  } finally {
    await app.close();
    await server.close();
  }
});

test("shows what's playing on Discord with its cover when that's turned on, and clears it when paused", async () => {
  // A stand-in for the Discord app on this computer, on a pipe of its own (never the real Discord).
  const pipe = process.platform === "win32" ? `\\\\?\\pipe\\sonara-e2e-discord-${process.pid}-${Date.now()}` : join(tmpdir(), `sonara-e2e-discord-${process.pid}-${Date.now()}`);
  const frames: { op: number; data: { cmd?: string; client_id?: string; args?: { activity: Record<string, unknown> | null } } }[] = [];
  const discord = createServer((socket) => {
    let buffer: Buffer = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 8 && buffer.length >= 8 + buffer.readInt32LE(4)) {
        const length = buffer.readInt32LE(4);
        const frame = { op: buffer.readInt32LE(0), data: JSON.parse(buffer.subarray(8, 8 + length).toString("utf8")) };
        buffer = buffer.subarray(8 + length);
        frames.push(frame);
        if (frame.op === 0) {
          const ready = Buffer.from(JSON.stringify({ cmd: "DISPATCH", evt: "READY", data: {} }));
          const header = Buffer.alloc(8);
          header.writeInt32LE(1, 0);
          header.writeInt32LE(ready.length, 4);
          socket.write(Buffer.concat([header, ready]));
        }
      }
    });
  });
  await new Promise<void>((done) => discord.listen(pipe, () => done()));
  const server = await startFakeSonara();
  const { app, window } = await launchApp(undefined, { SONARA_DESKTOP_DISCORD_APP_ID: "e2e-app", SONARA_DESKTOP_DISCORD_IPC: pipe });
  const activities = () => frames.filter((f) => f.data.cmd === "SET_ACTIVITY").map((f) => f.data.args?.activity ?? null);
  try {
    await signIn(window, server.origin);
    await window.goto("sonara-app://app/#/settings");
    await window.getByRole("main").getByRole("switch", { name: "Show what you’re listening to on Discord" }).click();
    await expect(window.getByTestId("discord-status")).toHaveText("Connected to Discord.");
    expect(frames[0]).toMatchObject({ op: 0, data: { client_id: "e2e-app" } });

    await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    // The album cover by the server's public link, with Sonara's icon as a badge.
    await expect
      .poll(() => activities().at(-1))
      .toMatchObject({ type: 2, status_display_type: 2, details: "Night Drive", state: "Aurora Lane", assets: { large_image: PUBLIC_COVER, large_text: "City Lights", small_text: "Sonara" } });
    expect(activities().at(-1)?.timestamps).toBeTruthy();

    // Without the cover, Sonara's icon again.
    await window.goto("sonara-app://app/#/settings");
    await window.getByRole("main").getByRole("switch", { name: "Show the album cover" }).click();
    await expect.poll(() => (activities().at(-1)?.assets as { large_image?: string } | undefined)?.large_image).toMatch(/icon\.png$/);

    await window.getByRole("contentinfo", { name: "Player" }).getByRole("button", { name: "Pause", exact: true }).click();
    await expect.poll(() => activities().at(-1)).toBeNull();
  } finally {
    await app.close();
    await server.close();
    await new Promise<void>((done) => discord.close(() => done()));
  }
});

test("a downloaded playlist downloads a song added to it, with a ring in place of its number, then marks it downloaded", async () => {
  test.setTimeout(120_000);
  const server = await startFakeSonara(0, { audioSeconds: 30, slowAudioMs: 40 });
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    const library = window.getByRole("complementary", { name: "Your Library" });
    await library.getByRole("button", { name: "Create" }).click();
    await window.getByRole("menuitem", { name: "Playlist" }).click();
    await window.getByRole("dialog").getByLabel("Name").fill("Offline mix");
    await window.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    await expect(window.getByRole("heading", { name: "Offline mix", level: 1 })).toBeVisible();
    const addToMix = async (title: string) => {
      await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
      await window.getByRole("table", { name: "Songs on City Lights" }).getByText(title, { exact: true }).click({ button: "right" });
      // The keyboard opens the submenu even when the pointer is already where it would be.
      await window.getByRole("menuitem", { name: "Add to playlist" }).press("ArrowRight");
      await window.getByRole("menuitem", { name: "Offline mix" }).press("Enter");
      await expect.poll(() => server.playlistTitles("Offline mix")).toContain(title);
    };
    await addToMix("Night Drive");
    await library.getByRole("link", { name: /Offline mix/ }).click();
    const songs = window.getByRole("table", { name: "Songs in Offline mix" });
    const row = (title: string) => songs.locator('[role="row"][aria-selected]').filter({ hasText: title });

    // Downloading the playlist: the song's number gives way to a ring until it's done.
    await window.getByRole("button", { name: "Download Offline mix" }).click();
    await expect(row("Night Drive").getByRole("img", { name: /^Downloading/ })).toBeVisible();
    await expect(row("Night Drive").getByRole("img", { name: "Downloaded" })).toBeVisible({ timeout: 30_000 });
    await expect(row("Night Drive").getByRole("img", { name: /^Downloading/ })).toHaveCount(0);
    await expect(row("Night Drive")).toContainText("1");

    // A song added later downloads by itself.
    await addToMix("Neon Rain");
    await library.getByRole("link", { name: /Offline mix/ }).click();
    await expect(row("Neon Rain").getByRole("img", { name: /^(Downloading|Waiting to download)/ })).toBeVisible({ timeout: 15_000 });
    await expect(row("Neon Rain").getByRole("img", { name: "Downloaded" })).toBeVisible({ timeout: 30_000 });
    // Explicit songs say so next to the artist.
    await expect(row("Neon Rain").getByLabel("Explicit")).toBeVisible();
  } finally {
    await app.close();
    await server.close();
  }
});

test("a server error on a page names its reference, for the server log", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto("sonara-app://app/#/search?q=boom");
    await expect(window.getByText("Search results couldn’t be loaded")).toBeVisible();
    await expect(window.getByText("An unexpected error occurred.")).toBeVisible();
    await expect(window.getByText("Reference: req-boom-1")).toBeVisible();
  } finally {
    await app.close();
    await server.close();
  }
});

test("search shows the server's top result, a song here, and plays it", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto("sonara-app://app/#/search?q=night%20drive");
    const top = window.locator("section").filter({ has: window.getByRole("heading", { name: "Top result" }) });
    await expect(top.getByRole("link", { name: "Night Drive" })).toBeVisible();
    await expect(top.getByText("Song · Aurora Lane")).toBeVisible();
    await top.getByRole("button", { name: "Play Night Drive" }).click();
    await expect(window.getByRole("contentinfo", { name: "Player" }).getByText("Night Drive")).toBeVisible();
  } finally {
    await app.close();
    await server.close();
  }
});

test("double-clicking an entry in Your Library plays it", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    const entry = window.getByRole("complementary", { name: "Your Library" }).getByRole("link", { name: /City Lights/ });
    await entry.click();
    await expect(window.getByRole("main").getByRole("heading", { name: "City Lights" })).toBeVisible();
    expect(await playingTracks(window)).toEqual([]);
    await entry.dblclick();
    await expect(window.getByRole("contentinfo", { name: "Player" }).getByText("Night Drive")).toBeVisible();
    await expect.poll(() => playingTracks(window), { timeout: 15_000 }).toEqual([TRACK_IDS[0]]);
  } finally {
    await app.close();
    await server.close();
  }
});

test("songs the player stops loading free their connection to the server", async () => {
  test.setTimeout(120_000);
  // Long songs, so each is still arriving when the player moves on. Chromium allows six connections per server: songs
  // left loading used to take them all, and then nothing played until the app restarted.
  const server = await startFakeSonara(0, { audioSeconds: 300 });
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    await window.goto(`sonara-app://app/#/album/${ALBUM_ID}`);
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await expect.poll(async () => (await audioState(window)).time, { timeout: 15_000 }).toBeGreaterThan(0.5);
    for (let i = 0; i < 10; i += 1) {
      await window.getByRole("main").getByRole("row", { name: i % 2 ? /Night Drive/ : /Neon Rain/ }).dblclick();
      await window.waitForTimeout(700);
      await window.evaluate(() => {
        const audio = [...document.querySelectorAll("audio")].find((a) => !a.paused);
        if (audio) audio.currentTime = 100 + Math.random() * 150;
      });
      await window.waitForTimeout(700);
    }
    await expect.poll(() => server.openStreams(), { timeout: 5_000 }).toBeLessThanOrEqual(2);
    const playing = () => window.evaluate(() => [...document.querySelectorAll("audio")].find((a) => !a.paused)?.currentTime ?? -1);
    const before = await playing();
    await expect.poll(playing, { timeout: 10_000 }).toBeGreaterThan(before + 1);
  } finally {
    await app.close();
    await server.close();
  }
});

test("the equalizer picks presets saved on the website, plays an advanced one as it is, and turns off", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  type Eq = { enabled: boolean; bands: unknown[]; preamp_db: number };
  const playback = () => (server.preferences().preferences as { playback?: { eq_preset?: string; eq?: Eq } }).playback;
  try {
    await signIn(window, server.origin);
    await window.goto("sonara-app://app/#/settings");
    const main = window.getByRole("main");

    // A preset made in the website's advanced editor: it plays as it is, and the sliders say they don't show it.
    await main.getByRole("combobox", { name: "Equalizer preset" }).selectOption({ label: "Late night" });
    await expect.poll(() => playback()?.eq?.bands.length).toBe(3);
    expect(playback()?.eq_preset).toMatch(/^saved:/);
    expect(playback()?.eq?.preamp_db).toBe(-2);
    await expect(main.getByText(/made in the advanced editor on the website \(3 bands\)/)).toBeVisible();

    // Moving a slider switches to the 10 bands.
    await main.getByRole("slider", { name: "1 kHz", exact: true }).press("ArrowUp");
    await expect.poll(() => playback()?.eq?.bands.length).toBe(10);
    expect(playback()?.eq_preset).toBe("custom");
    await expect(main.getByText(/made in the advanced editor/)).toHaveCount(0);

    // Off, to compare.
    await main.getByRole("switch", { name: "Equalizer", exact: true }).click();
    await expect.poll(() => playback()?.eq?.enabled).toBe(false);
  } finally {
    await app.close();
    await server.close();
  }
});

test("Settings: account settings save to the server, this computer's apply at once", async () => {
  const server = await startFakeSonara();
  const { app, window, userData } = await launchApp();
  type Saved = { playback?: { eq_preset?: string; autoplay?: boolean; speed?: number; preload_next?: string }; lyrics?: { size?: string } };
  const saved = () => server.preferences().preferences as Saved;
  try {
    await signIn(window, server.origin);
    await window.goto("sonara-app://app/#/settings");
    await expect(window.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    const main = window.getByRole("main");

    // The equalizer, autoplay, streaming quality and lyrics are the account's.
    await main.getByRole("combobox", { name: "Equalizer preset" }).selectOption("bass");
    await expect.poll(() => saved().playback?.eq_preset).toBe("bass");
    await main.getByRole("switch", { name: "Autoplay" }).click();
    await expect.poll(() => saved().playback?.autoplay).toBe(false);
    await main.getByRole("combobox", { name: "Streaming quality" }).selectOption("high");
    await expect.poll(() => server.preferences().streaming_quality).toBe("high");
    // "Lossless only" is offered by servers that know it; this one doesn't.
    await expect(main.getByRole("combobox", { name: "Streaming quality" }).locator("option", { hasText: "Lossless only" })).toHaveCount(0);
    await main.getByRole("combobox", { name: "Buffer the next song" }).selectOption("off");
    await expect.poll(() => saved().playback?.preload_next).toBe("off");
    await main.getByRole("combobox", { name: "Text size" }).selectOption("xl");
    await expect.poll(() => saved().lyrics?.size).toBe("xl");
    await main.getByRole("switch", { name: "Switch to videos automatically" }).click();
    await expect.poll(() => server.videoPreferences().prefer_video).toBe(true);

    // The player's sound button shows the same equalizer, and sets the speed.
    await window.getByRole("button", { name: "Sound: equalizer, speed and sleep timer" }).click();
    const sound = window.getByRole("dialog");
    await expect(sound.getByRole("combobox", { name: "Equalizer preset" })).toHaveValue("bass");
    await sound.getByRole("combobox", { name: "Playback speed" }).selectOption("1.5");
    await expect.poll(() => saved().playback?.speed).toBe(1.5);
    await window.keyboard.press("Escape");

    // This computer's: a compact Your Library, and hardware acceleration (which asks for a restart).
    await main.getByRole("switch", { name: "Compact layout" }).click();
    await expect(window.getByRole("complementary", { name: "Your Library" })).toHaveClass(/library-compact/);
    await main.getByRole("switch", { name: "Hardware acceleration" }).click();
    await expect(main.getByRole("button", { name: "Restart now" })).toBeVisible();
    expect(readJson(userData, "settings.json").hardwareAcceleration).toBe(false);
    await main.getByRole("switch", { name: "Hardware acceleration" }).click();
    await expect(main.getByRole("button", { name: "Restart now" })).toBeHidden();

    // With explicit content off, explicit songs are dimmed and skipped.
    await main.getByRole("switch", { name: "Allow explicit content" }).click();
    await window.goto("sonara-app://app/#/album/22222222-2222-4222-8222-222222222222");
    const explicitRow = window.getByRole("row", { name: /Neon Rain/ });
    await expect(explicitRow).toHaveAttribute("title", "Explicit content is off in Settings");
    await explicitRow.dblclick();
    const player = window.getByRole("contentinfo", { name: "Player" });
    await expect(player.getByText("Night Drive")).toBeVisible();
    await expect(player.getByText("Neon Rain")).toHaveCount(0);
  } finally {
    await app.close();
    await server.close();
  }
});

test("plays on the speakers chosen in Settings", async () => {
  const server = await startFakeSonara();
  const { app, window } = await launchApp();
  try {
    await signIn(window, server.origin);
    const outputs = await window.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput" && d.deviceId && !["default", "communications"].includes(d.deviceId) && d.label).map((d) => d.deviceId));
    test.skip(outputs.length === 0, "This machine has no audio outputs to choose from.");
    await window.goto("sonara-app://app/#/settings");
    await window.getByRole("main").getByRole("combobox", { name: "Speakers" }).selectOption(outputs[0]!);
    await window.goto("sonara-app://app/#/album/22222222-2222-4222-8222-222222222222");
    await window.getByRole("main").getByRole("button", { name: "Play City Lights" }).click();
    await expect.poll(() => window.evaluate(() => [...document.querySelectorAll("audio")].map((a) => (a as HTMLAudioElement & { sinkId: string }).sinkId))).toEqual([outputs[0], outputs[0]]);
    // The same choice is in the Connect menu.
    await window.getByRole("button", { name: "Connect to a device" }).click();
    await expect(window.getByRole("dialog").getByRole("combobox", { name: "Speakers" })).toHaveValue(outputs[0]!);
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

test("runs out of sight on a developer's computer", async () => {
  test.skip(!IN_BACKGROUND, "The window is shown on CI and with E2E_VISIBLE=1.");
  const { app, window } = await launchApp();
  try {
    await window.getByLabel("Server address").waitFor();
    const state = () =>
      app.evaluate(({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows()[0]!;
        return { x: win.getBounds().x, visible: win.isVisible(), focused: win.isFocused() };
      });
    // Shown (off-screen) once it has drawn, which can take a moment on a busy machine.
    await expect.poll(async () => (await state()).visible).toBe(true);
    expect((await state()).x).toBeLessThan(-10_000);
    expect((await state()).focused).toBe(false);
  } finally {
    await app.close();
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
