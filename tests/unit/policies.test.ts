import { describe, expect, it } from "vitest";
import { decideNavigation, decideNewWindow, offServerHost, originOf } from "../../src/main/navigation";
import { allowPermission } from "../../src/main/permissions";
import { initialBounds } from "../../src/main/window-state";

const SERVER = "https://music.example.com";
const PICKER = "sonara-app://app/index.html";

describe("decideNavigation", () => {
  it("allows the server", () => {
    expect(decideNavigation(`${SERVER}/library`, SERVER, `${SERVER}/`)).toBe("allow");
  });

  it("lets the server send the window to a sign-in page and back", () => {
    expect(decideNavigation("https://accounts.spotify.com/authorize?x=1", SERVER, `${SERVER}/settings/integrations`)).toBe("allow");
    expect(decideNavigation("https://accounts.spotify.com/login", SERVER, "https://accounts.spotify.com/authorize")).toBe("allow");
    expect(decideNavigation(`${SERVER}/api/v1/integrations/spotify/callback`, SERVER, "https://accounts.spotify.com/login")).toBe("allow");
  });

  it("blocks other schemes and anything from the picker", () => {
    expect(decideNavigation("file:///C:/Windows/win.ini", SERVER, `${SERVER}/`)).toBe("block");
    expect(decideNavigation("javascript:alert(1)", SERVER, `${SERVER}/`)).toBe("block");
    expect(decideNavigation(PICKER, SERVER, `${SERVER}/`)).toBe("block");
    expect(decideNavigation("https://evil.example", SERVER, PICKER)).toBe("block");
    expect(decideNavigation("https://evil.example", null, `${SERVER}/`)).toBe("block");
  });

  it("sends e-mail links to the mail app", () => {
    expect(decideNavigation("mailto:hi@example.com", SERVER, `${SERVER}/`)).toBe("external");
  });
});

describe("decideNewWindow", () => {
  it("opens web and mail links in the browser, nothing else", () => {
    expect(decideNewWindow("https://musicbrainz.org/recording/1")).toBe("external");
    expect(decideNewWindow(`${SERVER}/api/docs`)).toBe("external");
    expect(decideNewWindow("mailto:hi@example.com")).toBe("external");
    expect(decideNewWindow("file:///C:/")).toBe("block");
    expect(decideNewWindow("sonara-app://app/index.html")).toBe("block");
  });
});

describe("offServerHost / originOf", () => {
  it("names the site only when it isn't the server", () => {
    expect(offServerHost(`${SERVER}/home`, SERVER)).toBeNull();
    expect(offServerHost("https://accounts.spotify.com/login", SERVER)).toBe("accounts.spotify.com");
    expect(offServerHost(PICKER, SERVER)).toBeNull();
  });

  it("gives the picker its own origin", () => {
    expect(originOf(PICKER)).toBe("sonara-app://app");
    expect(originOf(`${SERVER}/x?y`)).toBe(SERVER);
    expect(originOf("about:blank")).toBeNull();
  });
});

describe("allowPermission", () => {
  const main = { requestingOrigin: SERVER, isMainFrame: true };

  it("grants the server what the web UI uses", () => {
    expect(allowPermission("media", SERVER, { ...main, mediaTypes: ["audio"] })).toBe(true);
    expect(allowPermission("clipboard-read", SERVER, main)).toBe(true);
    expect(allowPermission("fullscreen", SERVER, { ...main, isMainFrame: false })).toBe(true);
    expect(allowPermission("speaker-selection", SERVER, main)).toBe(true);
  });

  it("refuses cameras, other permissions, frames and other sites", () => {
    expect(allowPermission("media", SERVER, { ...main, mediaTypes: ["audio", "video"] })).toBe(false);
    expect(allowPermission("media", SERVER, { ...main, mediaTypes: [] })).toBe(false);
    expect(allowPermission("media", SERVER, { ...main, isMainFrame: false, mediaTypes: ["audio"] })).toBe(false);
    expect(allowPermission("geolocation", SERVER, main)).toBe(false);
    expect(allowPermission("notifications", SERVER, main)).toBe(false);
    expect(allowPermission("fullscreen", SERVER, { requestingOrigin: "https://accounts.spotify.com", isMainFrame: true })).toBe(false);
    expect(allowPermission("fullscreen", SERVER, { requestingOrigin: null, isMainFrame: false })).toBe(false);
    expect(allowPermission("fullscreen", null, main)).toBe(false);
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
