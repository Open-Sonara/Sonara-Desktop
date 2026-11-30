import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A document whose full screen arrives late, like Chromium's: the window is already full screen when
 * `requestFullscreen` is called, but `fullscreenElement` is set (and the promise resolves) only once it got there.
 */
function fakeDocument(enterMs: number) {
  const doc = {
    fullscreenElement: null as object | null,
    requests: 0,
    exits: 0,
    documentElement: {
      requestFullscreen: () => {
        doc.requests += 1;
        return new Promise<void>((resolve) =>
          setTimeout(() => {
            doc.fullscreenElement = doc.documentElement;
            resolve();
          }, enterMs),
        );
      },
    },
    exitFullscreen: () => {
      doc.exits += 1;
      if (!doc.fullscreenElement) return Promise.reject(new TypeError("Document not active"));
      doc.fullscreenElement = null;
      return Promise.resolve();
    },
  };
  return doc;
}

describe("toggleWindowFullScreen", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("F11 pressed again while the window is still going full screen takes it back out", async () => {
    const doc = fakeDocument(200);
    vi.stubGlobal("document", doc);
    const { toggleWindowFullScreen, fullScreenSettled } = await import("../../src/renderer/features/player/full-screen");
    toggleWindowFullScreen();
    toggleWindowFullScreen(); // before the page reports full screen
    await vi.advanceTimersByTimeAsync(250);
    await fullScreenSettled();
    expect(doc.requests).toBe(1);
    expect(doc.exits).toBe(1);
    expect(doc.fullscreenElement).toBeNull();
  });

  it("goes full screen and back one press at a time", async () => {
    const doc = fakeDocument(10);
    vi.stubGlobal("document", doc);
    const { toggleWindowFullScreen, fullScreenSettled } = await import("../../src/renderer/features/player/full-screen");
    toggleWindowFullScreen();
    await vi.advanceTimersByTimeAsync(20);
    await fullScreenSettled();
    expect(doc.fullscreenElement).not.toBeNull();
    toggleWindowFullScreen();
    await fullScreenSettled();
    expect(doc.fullscreenElement).toBeNull();
  });

  it("stops waiting for a change that never finishes", async () => {
    const doc = fakeDocument(60_000);
    vi.stubGlobal("document", doc);
    const { toggleWindowFullScreen, fullScreenSettled } = await import("../../src/renderer/features/player/full-screen");
    toggleWindowFullScreen();
    toggleWindowFullScreen();
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.advanceTimersByTimeAsync(3_000);
    await fullScreenSettled();
    // The second press didn't hang: it ran (the page still wasn't full screen, so it asked again).
    expect(doc.requests).toBe(2);
  });
});
