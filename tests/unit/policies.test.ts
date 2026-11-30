import { describe, expect, it } from "vitest";
import { decideNavigation, decideNewWindow, originOf } from "../../src/main/navigation";
import { allowPermission } from "../../src/main/permissions";
import { initialBounds } from "../../src/main/window-state";

const APP = "sonara-app://app";

describe("decideNavigation", () => {
  it("keeps the window on the player", () => {
    expect(decideNavigation("sonara-app://app/#/album/1")).toBe("allow");
  });

  it("sends web and e-mail links to the browser", () => {
    expect(decideNavigation("https://musicbrainz.org/recording/1")).toBe("external");
    expect(decideNavigation("mailto:hi@example.com")).toBe("external");
  });

  it("blocks everything else", () => {
    expect(decideNavigation("file:///C:/Windows/win.ini")).toBe("block");
    expect(decideNavigation("javascript:alert(1)")).toBe("block");
    expect(decideNavigation("sonara-app://other/")).toBe("block");
    expect(decideNavigation("not a url")).toBe("block");
  });
});

describe("decideNewWindow", () => {
  it("opens web and mail links in the browser, nothing else", () => {
    expect(decideNewWindow("https://musicbrainz.org/recording/1")).toBe("external");
    expect(decideNewWindow("mailto:hi@example.com")).toBe("external");
    expect(decideNewWindow("file:///C:/")).toBe("block");
    expect(decideNewWindow("sonara-app://app/#/")).toBe("block");
  });
});

describe("originOf", () => {
  it("gives the player its own origin", () => {
    expect(originOf("sonara-app://app/index.html")).toBe("sonara-app://app");
    expect(originOf("https://music.example.com/x?y")).toBe("https://music.example.com");
    expect(originOf("about:blank")).toBeNull();
  });
});

describe("allowPermission", () => {
  const app = { requestingOrigin: APP, isMainFrame: true };

  it("grants the player what it uses", () => {
    expect(allowPermission("fullscreen", APP, app)).toBe(true);
    expect(allowPermission("clipboard-sanitized-write", APP, app)).toBe(true);
    expect(allowPermission("speaker-selection", APP, app)).toBe(true);
  });

  it("refuses everything else, and anything for embedded players", () => {
    expect(allowPermission("media", APP, app)).toBe(false);
    expect(allowPermission("geolocation", APP, app)).toBe(false);
    expect(allowPermission("notifications", APP, app)).toBe(false);
    expect(allowPermission("fullscreen", APP, { requestingOrigin: "https://www.youtube-nocookie.com", isMainFrame: false })).toBe(false);
    expect(allowPermission("fullscreen", APP, { requestingOrigin: null, isMainFrame: true })).toBe(false);
  });
});

describe("initialBounds", () => {
  const primary = { x: 0, y: 0, width: 1920, height: 1040 };
  const right = { x: 1920, y: 0, width: 2560, height: 1400 };

  it("uses a default size the first time", () => {
    expect(initialBounds(null, [primary])).toEqual({ width: 1280, height: 820, maximized: false });
    expect(initialBounds(null, [{ x: 0, y: 0, width: 1280, height: 680 }])).toEqual({ width: 1152, height: 612, maximized: false });
  });

  it("restores a position that is still on a screen", () => {
    expect(initialBounds({ x: 2000, y: 100, width: 1400, height: 900, maximized: true }, [primary, right])).toEqual({
      x: 2000,
      y: 100,
      width: 1400,
      height: 900,
      maximized: true,
    });
  });

  it("centres the window when its screen is gone", () => {
    expect(initialBounds({ x: 2000, y: 100, width: 2400, height: 1300, maximized: false }, [primary])).toEqual({
      width: 1920,
      height: 1040,
      maximized: false,
    });
  });
});
